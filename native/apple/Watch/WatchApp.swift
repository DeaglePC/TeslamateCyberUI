import SwiftUI
import WatchConnectivity

final class WatchLink: NSObject, WCSessionDelegate, ObservableObject {
    @Published var glance = Glance(connected:false)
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
