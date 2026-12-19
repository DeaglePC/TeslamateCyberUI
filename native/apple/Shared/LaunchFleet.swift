import Foundation
import WebKit
import Security

// A display-only snapshot. It never enters the API cache or the Watch context.
struct DashboardPreview: Codable {
    let at: Double
    let name: String
    let english, light, metric: Bool
    let battery: Double?
    let range, odometer, cabin, outside: String
    let body: String?
    let group, row, count: Int

    var date: Date { Date(timeIntervalSince1970: at / 1000) }
    private static let url: URL = {
        var folder = URL.cachesDirectory
        #if os(macOS)
        folder.appendPathComponent(Bundle.main.bundleIdentifier ?? "com.teslamate.cyberui.mac", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        #endif
        return folder.appendingPathComponent("dashboard-preview-v1.json")
    }()
    private var usable: Bool {
        (0..<86400).contains(-date.timeIntervalSinceNow) &&
        (battery.map { (0...100).contains($0) } ?? true)
    }

    static func read() -> DashboardPreview? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        guard data.count < 4096,
              let value = try? JSONDecoder().decode(Self.self, from: data), value.usable else {
            clear()
            return nil
        }
        return value
    }

    static func clear() { try? FileManager.default.removeItem(at: url) }

    static func save(_ fields: [String: Any]) {
        // Re-encode the allowlist so additional bridge fields can never leak to disk.
        guard let raw = try? JSONSerialization.data(withJSONObject: fields),
              let value = try? JSONDecoder().decode(Self.self, from: raw), value.usable,
              let data = try? JSONEncoder().encode(value), data.count < 4096 else {
            clear()
            return
        }
        do {
            #if os(macOS)
            try data.write(to: url, options: .atomic)
            #else
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            #endif
        } catch {
            clear()
        }
    }
}

// Stored separately from the short-lived display cache. No vehicle readings,
// identifiers other than the selected row ID, or location history go into Keychain.
private struct LaunchProfile: Codable, Equatable {
    let baseUrl, apiKey: String
    let selectedCarId: Int
    let english, metric, light: Bool
    let body: String?
    let group, row, count: Int

    var valid: Bool {
        guard let url = URL(string: baseUrl), ["http","https"].contains(url.scheme),
              url.host != nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              apiKey.rangeOfCharacter(from: .newlines) == nil else { return false }
        return (1...32767).contains(selectedCarId)
    }

    func matches(_ request: [String: Any]) -> Bool {
        request["baseUrl"] as? String == baseUrl && request["apiKey"] as? String == apiKey &&
        request["selectedCarId"] as? Int == selectedCarId
    }

    func reading(car: [String: Any], status: [String: Any]) -> DashboardPreview? {
        let name = car["name"] as? String ?? ""
        func number(_ field: String) -> Double? {
            guard let n = status[field] as? Double, n.isFinite else { return nil }
            return n
        }
        func format(_ n: Double?, temperature: Bool = false) -> String {
            guard let n else { return "—" }
            return n.formatted(.number.locale(Locale(identifier: "en_US"))
                .precision(.fractionLength(temperature ? 1 : 0)))
        }
        func temp(_ key: String) -> String {
            format(number(key).map { metric ? $0 : $0 * 1.8 + 32 }, temperature: true)
        }
        let battery = status["hasBattery"] as? Bool == false ? nil : number("batteryLevel")
        if let battery, !(0...100).contains(battery) { return nil }
        let scale = metric ? 1.0 : 0.621371
        let range = status["hasRange"] as? Bool == false ? nil : number("idealRange")
        let rangeScale = status["rangeUnit"] as? String == "mi" ? 0.621371 : 1
        return DashboardPreview(at: Date().timeIntervalSince1970 * 1000,
            name: name.isEmpty || name == car["vin"] as? String ? "Tesla" : String(name.prefix(80)),
            english: english, light: light, metric: metric, battery: battery,
            range: format(range.map { $0 / rangeScale * scale }),
            odometer: format(number("odometer").map { $0 * scale }),
            cabin: temp("insideTemp"), outside: temp("outsideTemp"), body: body,
            group: group, row: row, count: count)
    }
}

private enum ProfileStore {
    // The local marker prevents a retained Keychain item from signing a fresh
    // installation back in. Mutations run in order, off the UI thread.
    static let queue = DispatchQueue(label: "dashboard.credentials", qos: .userInitiated)
    static let marker = "dashboard.installation"
    static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: (Bundle.main.bundleIdentifier ?? "CyberUI") + ".launch.v1",
         kSecAttrAccount as String: "dashboard"]
    }
    static func read() async -> LaunchProfile? {
        guard let token = UserDefaults.standard.string(forKey: marker) else { return nil }
        return await withCheckedContinuation { reply in
            queue.async {
                var match = query
                match[kSecReturnData as String] = true
                match[kSecMatchLimit as String] = kSecMatchLimitOne
                var item: CFTypeRef?
                guard SecItemCopyMatching(match as CFDictionary, &item) == errSecSuccess,
                      let data = item as? Data, data.starts(with: token.utf8),
                      let profile = try? JSONDecoder().decode(LaunchProfile.self, from: data.dropFirst(token.utf8.count)),
                      profile.valid else { reply.resume(returning: nil); return }
                reply.resume(returning: profile)
            }
        }
    }
    static func save(_ profile: LaunchProfile?) {
        let token = UUID().uuidString
        if profile == nil { UserDefaults.standard.removeObject(forKey: marker) }
        else { UserDefaults.standard.set(token, forKey: marker) }
        queue.async {
            guard let profile, let data = try? JSONEncoder().encode(profile) else {
                SecItemDelete(query as CFDictionary)
                return
            }
            var fields: [String: Any] = [kSecValueData as String: Data(token.utf8) + data]
            #if os(iOS)
            fields[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            #endif
            if SecItemUpdate(query as CFDictionary, fields as CFDictionary) == errSecItemNotFound {
                SecItemAdd(query.merging(fields) { _, value in value } as CFDictionary, nil)
            }
        }
    }
}

private final class DirectRequest: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

private enum FleetResult {
    case denied, fallback
    case loaded([String: Any], DashboardPreview)
}

private func readFleet(_ profile: LaunchProfile) async -> FleetResult {
    let config = URLSessionConfiguration.ephemeral
    config.httpShouldSetCookies = false
    config.urlCache = nil
    config.timeoutIntervalForRequest = 1.8
    config.timeoutIntervalForResource = 2
    let session = URLSession(configuration: config, delegate: DirectRequest(), delegateQueue: nil)
    defer { session.invalidateAndCancel() }

    @Sendable func load(_ path: String) async throws -> (Int, Data) {
        guard let url = URL(string: profile.baseUrl + "/api/v1/" + path) else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        if !profile.apiKey.isEmpty { request.setValue(profile.apiKey, forHTTPHeaderField: "X-API-Key") }
        let (bytes, response) = try await session.data(for: request)
        return ((response as? HTTPURLResponse)?.statusCode ?? 0, bytes)
    }
    func payload(_ data: Data) -> Any? {
        guard data.count <= 524288,
              let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              value["code"] as? Int == 0 else { return nil }
        return value["data"]
    }
    let id = profile.selectedCarId
    async let fleet = try? load("cars")
    async let vehicle = try? load("cars/\(id)/status")
    let (list, reading) = await (fleet, vehicle)
    if [list?.0, reading?.0].contains(where: { [401, 403, 404].contains($0 ?? 0) }) { return .denied }
    guard let list, list.0 == 200, let cars = payload(list.1) as? [[String: Any]] else { return .fallback }
    guard let car = cars.first(where: { $0["id"] as? Int == id }) else { return .denied }
    guard let reading, reading.0 == 200, let status = payload(reading.1) as? [String: Any] else { return .fallback }
    guard status["carId"] as? Int == id else { return .denied }
    guard let board = profile.reading(car: car, status: status) else { return .fallback }
    return .loaded(["cars": cars, "status": status], board)
}

@MainActor
final class LaunchFleet: NSObject, WKScriptMessageHandlerWithReply {
    private var lookup: Task<(LaunchProfile?, FleetResult), Never>?
    private var profile: LaunchProfile?
    private var payload: [String: Any]?
    private var request: [String: Any]?
    private var reply: ((Any?) -> Void)?
    private var ready = false
    private var invalidate: (() -> Void)?

    func start(show: @escaping (DashboardPreview) -> Void, invalidate: @escaping () -> Void) {
        self.invalidate = invalidate
        // Start the key lookup and both reads without waiting for the main
        // thread to finish constructing WKWebView.
        let work = Task.detached(priority: .userInitiated) { () -> (LaunchProfile?, FleetResult) in
            guard let profile = await ProfileStore.read(), !Task.isCancelled else { return (nil, .fallback) }
            return (profile, await readFleet(profile))
        }
        lookup = work
        Task { [weak self] in
            let (profile, result) = await work.value
            guard let self, self.lookup != nil, !work.isCancelled else { return }
            self.lookup = nil
            self.profile = profile
            self.ready = true
            if let profile, let request, !profile.matches(request) { self.clear(); return }
            switch result {
            case .loaded(let fleet, let reading):
                self.payload = fleet
                show(reading)
            case .denied:
                self.clear()
            case .fallback: break
            }
            self.deliver()
        }
    }

    func clear() {
        lookup?.cancel()
        lookup = nil
        ready = true
        payload = nil
        profile = nil
        if UserDefaults.standard.string(forKey: ProfileStore.marker) != nil { ProfileStore.save(nil) }
        DashboardPreview.clear()
        invalidate?()
        deliver()
    }

    private func deliver() {
        guard ready, let reply, let request else { return }
        reply(profile?.matches(request) == true ? payload : nil)
        self.reply = nil
        self.request = nil
        payload = nil
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, WebAssets.local(message.frameInfo.request.url),
              let data = message.body as? [String: Any] else { replyHandler(nil, nil); return }
        switch data["action"] as? String {
        case "take" where reply == nil:
            request = data
            reply = { replyHandler($0 ?? NSNull(), nil) }
            if let profile, !profile.matches(data) { clear() } else { deliver() }
            return
        case "remember":
            if let raw = try? JSONSerialization.data(withJSONObject: data), raw.count <= 8192,
               let next = try? JSONDecoder().decode(LaunchProfile.self, from: raw), next.valid {
                lookup?.cancel()
                lookup = nil
                ready = true
                payload = nil
                deliver()
                if next != profile { ProfileStore.save(next) }
                profile = next
            } else { clear() }
        default: break
        }
        replyHandler(NSNull(), nil)
    }
}
