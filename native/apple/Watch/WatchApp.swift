import SwiftUI
import WatchConnectivity

// WCSession supplies the complete glance asynchronously. Until it activates,
// only show the last battery and range, explicitly marked as saved readings.
private struct WristReading: Codable {
    let at: Double
    let battery, range: Double?
    let unit, language: String?
    private static let file = URL.cachesDirectory.appendingPathComponent("launch-reading.json")

    private var valid: Bool {
        let age = Date().timeIntervalSince1970 - at / 1000
        return (0..<86400).contains(age) && (battery.map { (0...100).contains($0) } ?? true)
    }

    static func load() -> Glance {
        guard let data = try? Data(contentsOf: file), data.count < 1024,
              let saved = try? JSONDecoder().decode(Self.self, from: data), saved.valid else {
            try? FileManager.default.removeItem(at: file)
            return Glance(connected: false)
        }
        var glance = Glance(connected: true)
        glance.at = saved.at
        glance.battery = saved.battery
        glance.range = saved.range
        glance.language = saved.language
        glance.unit = saved.unit
        glance.stale = true
        return glance
    }

    static func save(_ value: Glance) {
        guard value.connected, value.empty != true, let at = value.at else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        let saved = Self(at: at, battery: value.battery, range: value.range,
                         unit: value.unit == "mi" ? "mi" : "km", language: value.english ? "en" : "zh")
        guard saved.valid, let data = try? JSONEncoder().encode(saved) else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        if (try? Data(contentsOf: file)) != data {
            try? data.write(to: file, options: [.atomic, .completeFileProtection])
        }
    }
}

final class WatchLink: NSObject, WCSessionDelegate, ObservableObject {
    @Published var glance = WristReading.load()
    private let writer = DispatchQueue(label: "watch.reading", qos: .utility)
    @Published var needsPhone = false
    private let session = WCSession.default

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        session.delegate = self
        session.activate()
    }
    private func receive(_ context:[String:Any]) {
        guard let data = context["glance"] as? Data,
              let value = try? JSONDecoder().decode(Glance.self,from:data) else { return }
        DispatchQueue.main.async {
            self.glance = value
            self.needsPhone = false
            self.writer.async { WristReading.save(value) }
        }
    }
    func refresh() {
        if session.activationState == .activated { receive(session.receivedApplicationContext) }
        guard session.isReachable else {
            DispatchQueue.main.async { self.needsPhone = true }
            return
        }
        needsPhone = false
        session.sendMessage(["action":"refresh"],replyHandler:nil) { [weak self] _ in
            DispatchQueue.main.async { self?.needsPhone = true }
        }
    }
    func openPricing(_ charge: Glance.Activity, completion: @escaping (Bool) -> Void) {
        guard let id = charge.id, let start = charge.start, session.isReachable else {
            completion(false)
            return
        }
        session.sendMessage(["action":"openPricing","id":id,"start":start],replyHandler:{ response in
            DispatchQueue.main.async { completion(response["opened"] as? Bool == true) }
        },errorHandler:{ _ in
            DispatchQueue.main.async { completion(false) }
        })
    }
    func session(_ session:WCSession, activationDidCompleteWith activationState: WCSessionActivationState,error: Error?) {
        if activationState == .activated { receive(session.receivedApplicationContext) }
    }
    func session(_ session:WCSession, didReceiveApplicationContext applicationContext: [String:Any]) {
        receive(applicationContext)
    }
}

@main
struct WatchApp: App {
    @StateObject private var link = WatchLink()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            NavigationStack {
                WristBoard(car:link.glance,needsPhone:link.needsPhone,refresh:link.refresh,openPricing:link.openPricing)
            }
            .onChange(of:phase) { _, newPhase in
                if newPhase == .active { link.refresh() }
            }
        }
    }
}
