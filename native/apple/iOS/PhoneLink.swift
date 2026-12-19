import Foundation
import WatchConnectivity

/// One latest snapshot replaces the last one even while the Watch is unreachable.
/// Raw server and map credentials never enter the application context.
final class PhoneLink: NSObject, WCSessionDelegate {
    static let shared = PhoneLink()
    private var refresh: (() -> Void)?
    var openPricing: ((Int, @escaping (Bool) -> Void) -> Void)?
    private var last: [String: Any] = [:]
    private let session = WCSession.default

    func activate(refresh: @escaping () -> Void) {
        guard WCSession.isSupported() else { return }
        self.refresh = refresh
        session.delegate = self
        session.activate()
    }

    func publish(_ fields: [String: Any]) {
        if fields["storageOnly"] as? Bool == true {
            if last["connected"] as? Bool == true {
                last["databaseBytes"] = fields["databaseBytes"]
                last["mock"] = fields["mock"]
            }
        } else {
            let connected = fields["connected"] as? Bool == true
            var next = fields
            // A missing or invalid thumbnail must never block vehicle updates.
            if let text = fields["wallpaper"] as? String, connected, text.utf8.count <= 16 * 1024,
               let bytes = Data(base64Encoded: text), bytes.starts(with: [0xff, 0xd8, 0xff]) {
                next["wallpaper"] = text
            } else {
                next.removeValue(forKey: "wallpaper")
            }
            if connected {
                next["databaseBytes"] = last["databaseBytes"]
                next["mock"] = last["mock"]
            }
            last = next
        }
        send()
    }

    private func send() {
        guard !last.isEmpty, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled,
              let encoded = try? JSONSerialization.data(withJSONObject: last),
              let glance = try? JSONDecoder().decode(Glance.self, from: encoded),
              let safe = try? JSONEncoder().encode(glance) else { return }
        try? session.updateApplicationContext(["glance":safe])
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async { self.send() }
    }
    func sessionWatchStateDidChange(_ session: WCSession) {
        DispatchQueue.main.async { self.send() }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any]) {
        if message["action"] as? String == "refresh" {
            DispatchQueue.main.async { self.send(); self.refresh?() }
        }
    }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                 replyHandler: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async {
            guard message["action"] as? String == "openPricing",
                  let id = message["id"] as? Int, id > 0,
                  let start = message["start"] as? String,
                  let charge = self.last["charge"] as? [String: Any],
                  charge["id"] as? Int == id, charge["start"] as? String == start,
                  let open = self.openPricing else {
                self.send()
                replyHandler(["opened": false])
                return
            }
            open(id) { opened in replyHandler(["opened": opened]) }
        }
    }
}
