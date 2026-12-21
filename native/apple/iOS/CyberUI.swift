import UIKit
import WebKit

/// iPhone uses the system tab bar. Wide iPad layouts use the shared top tabs.
/// One WKWebView retains the selected vehicle, map, units and date range across tab changes.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let scene = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        scene.delegateClass = SceneDelegate.self
        return scene
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let launch = LaunchFleet()
    private weak var preview: PreviewBoard?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        launch.start(show: { [weak self] value in
            guard let self, let root = self.window?.rootViewController else { return }
            let board = PreviewBoard(value)
            if let tabs = root as? DashboardTabs {
                guard tabs.selectedIndex == 0 else { return }
                tabs.showPreview(board)
            } else {
                self.preview?.removeFromSuperview()
                board.frame = root.view.bounds
                board.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                root.view.addSubview(board)
                self.preview = board
            }
        }, invalidate: { [weak self] in
            self?.preview?.removeFromSuperview()
            (self?.window?.rootViewController as? DashboardTabs)?.hidePreview()
        })
        if let cached = DashboardPreview.read() {
            let holder = UIViewController()
            holder.overrideUserInterfaceStyle = cached.light ? .light : .dark
            let board = PreviewBoard(cached)
            board.frame = holder.view.bounds
            board.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            holder.view.addSubview(board)
            preview = board
            window.rootViewController = holder
            // Wait for the first display update before initializing tabs and WebKit.
            let firstFrame = CADisplayLink(target: self, selector: #selector(beginAfterDisplay(_:)))
            firstFrame.add(to: .main, forMode: .common)
        } else {
            window.rootViewController = DashboardTabs(launch: launch)
        }
        self.window = window
        window.makeKeyAndVisible()
    }

    @objc private func beginAfterDisplay(_ link: CADisplayLink) {
        link.invalidate()
        DispatchQueue.main.async { [weak self] in
            guard let self, let window else { return }
            let tabs = DashboardTabs(launch: self.launch)
            if let preview { tabs.showPreview(preview) }
            window.rootViewController = tabs
        }
    }
}

@MainActor
private final class TabRelay: NSObject, WKScriptMessageHandler {
    weak var owner: DashboardTabs?
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, WebAssets.local(message.frameInfo.request.url),
              let info = message.body as? [String: Any] else { return }
        if message.name == "vehicleSnapshot" { PhoneLink.shared.publish(info) }
        else if message.name == "dashboardPreview" { owner?.previewEvent(info) }
        else if message.name == "openMap" { owner?.openExternalMap(info) }
        else { owner?.sync(info) }
    }
}

@MainActor
private final class DashboardTabs: UITabBarController, UITabBarControllerDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private let launch: LaunchFleet

    init(launch: LaunchFleet) {
        self.launch = launch
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    private let keys = ["home","drive","charge","settings"]
    private var web: WKWebView!
    private weak var preview: PreviewBoard?
    private var wantsSolid = false
    private var isSolid: Bool?
    private var cardColor: UIColor = .systemBackground
    private var standard: UITabBarAppearance!
    private var scrollEdge: UITabBarAppearance?
    private var tabIsHidden = false
    private var originalTranslucency = true

    func hidePreview() {
        preview?.removeFromSuperview()
        preview = nil
    }

    func showPreview(_ board: PreviewBoard) {
        hidePreview()
        board.frame = view.bounds
        board.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        preview = board
        overrideUserInterfaceStyle = board.overrideUserInterfaceStyle
        view.addSubview(board)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let relay = TabRelay()
        relay.owner = self
        let platform = UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "ios"
        let config = WebAssets.configuration(platform:platform)
        config.userContentController.add(relay,name:"cyberTabs")
        config.userContentController.add(relay,name:"dashboardPreview")
        config.userContentController.add(relay,name:"openMap")
        config.userContentController.addScriptMessageHandler(launch, contentWorld: .page, name: "launchFleet")
        if platform == "ios" {
            config.userContentController.add(relay,name:"vehicleSnapshot")
        }
        web = WKWebView(frame:.zero, configuration:config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        web.isOpaque = false
        web.load(URLRequest(url:WebAssets.entry))
        let items = [("车况","car.fill"), ("驾驶","steeringwheel"), ("充电","bolt.fill"), ("设置","gearshape.fill")]
        viewControllers = items.enumerated().map { index, item in
            let vc = UIViewController()
            vc.tabBarItem = UITabBarItem(title:item.0,image:UIImage(systemName:item.1),tag:index)
            vc.view.backgroundColor = .systemBackground
            return vc
        }
        // The initial setup view has no reachable vehicle tabs.
        setTabBarHidden(true, animated:false)
        tabIsHidden = true
        delegate = self
        tabBar.tintColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red:106/255.0,green:186/255.0,blue:1,alpha:1)
                : UIColor(red:7/255.0,green:79/255.0,blue:170/255.0,alpha:1)
        }
        originalTranslucency = tabBar.isTranslucent
        standard = tabBar.standardAppearance
        scrollEdge = tabBar.scrollEdgeAppearance
        for change in [UIAccessibility.reduceTransparencyStatusDidChangeNotification,
                       UIAccessibility.darkerSystemColorsStatusDidChangeNotification] {
            NotificationCenter.default.addObserver(self,selector:#selector(updateMaterial),name:change,object:nil)
        }
        updateMaterial()
        attachWebView()
        if platform == "ios" {
            PhoneLink.shared.activate { [weak self] in
                self?.web?.evaluateJavaScript("window.cyberRefresh?.()")
            }
            PhoneLink.shared.openPricing = { [weak self] id, reply in
                guard let web = self?.web, web.window?.windowScene?.activationState == .foregroundActive else {
                    reply(false)
                    return
                }
                web.evaluateJavaScript("window.cyberOpenChargePricing?.(\(id))") { result, _ in
                    reply(result as? Bool == true)
                }
            }
        }
    }

    func previewEvent(_ fields: [String: Any]) {
        switch fields["action"] as? String {
        case "clear":
            launch.clear()
            hidePreview()
        case "unavailable":
            preview?.unavailable()
        case "save":
            DashboardPreview.save(fields)
            guard let preview else { return }
            self.preview = nil
            UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.15) {
                preview.alpha = 0
            } completion: { _ in preview.removeFromSuperview() }
        default: break
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        preview?.unavailable()
    }

    @objc private func updateMaterial() {
        let solid: Bool
        if #available(iOS 26.0, *) {
            solid = wantsSolid || UIAccessibility.isReduceTransparencyEnabled || UIAccessibility.isDarkerSystemColorsEnabled
        } else {
            solid = true
        }
        guard solid != isSolid || (solid && tabBar.standardAppearance.backgroundColor != cardColor) else { return }
        if solid {
            let fallback = UITabBarAppearance()
            fallback.configureWithOpaqueBackground()
            fallback.backgroundColor = cardColor
            tabBar.standardAppearance = fallback
            tabBar.scrollEdgeAppearance = fallback
            tabBar.isTranslucent = false
        } else if isSolid == true {
            tabBar.standardAppearance = standard
            tabBar.scrollEdgeAppearance = scrollEdge
            tabBar.isTranslucent = originalTranslucency
        }
        // On iOS 26 the automatic path leaves UIKit's standard tab bar untouched.
        isSolid = solid
    }
    private func attachWebView() {
        guard let host = selectedViewController?.view, web.superview !== host else { return }
        web.removeFromSuperview()
        host.addSubview(web)
        let safe = host.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo:safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo:safe.trailingAnchor),
            web.topAnchor.constraint(equalTo:safe.topAnchor),
            web.bottomAnchor.constraint(equalTo:host.bottomAnchor)
        ])
    }
    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        guard keys.indices.contains(selectedIndex) else { return }
        attachWebView()
        web.evaluateJavaScript("window.cyberNavigate && window.cyberNavigate('\(keys[selectedIndex])')")
    }
    private func themeColor(_ input: Any?) -> UIColor? {
        guard let hex = input as? String, hex.count == 7, hex.first == "#",
              let rgb = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        return UIColor(red: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                       blue: CGFloat(rgb & 255) / 255, alpha: 1)
    }
    func sync(_ info: [String:Any]) {
        let hidden = info["show"] as? Bool != true
        if info["active"] as? String != "home" { preview?.removeFromSuperview() }
        if hidden != tabIsHidden {
            tabIsHidden = hidden
            setTabBarHidden(hidden, animated:!UIAccessibility.isReduceMotionEnabled)
        }
        if let key = info["active"] as? String, let index = keys.firstIndex(of:key), !hidden, selectedIndex != index {
            selectedIndex = index
            attachWebView()
        }
        let labels = (info["language"] as? String == "en") ? ["Status","Drives","Charging","Settings"] : ["车况","驾驶","充电","设置"]
        for (index,vc) in (viewControllers ?? []).enumerated() {
            vc.tabBarItem.title = labels[index]
        }
        let dark = info["appearance"] as? String != "light"
        overrideUserInterfaceStyle = dark ? .dark : .light
        let background = themeColor(info["pageHex"]) ?? .systemBackground
        cardColor = themeColor(info["cardHex"]) ?? .systemBackground
        if let accent = themeColor(info["accentHex"]) { tabBar.tintColor = accent }
        view.backgroundColor = background
        selectedViewController?.view.backgroundColor = background
        wantsSolid = info["solid"] as? Bool == true
        updateMaterial()
    }
    func openExternalMap(_ info: [String: Any]) {
        guard let lat = (info["lat"] as? NSNumber)?.doubleValue,
              let lon = (info["lon"] as? NSNumber)?.doubleValue,
              lat.isFinite, lon.isFinite, abs(lat) <= 90, abs(lon) <= 180 else { return }
        let gcjLatNum = (info["gcjLat"] as? NSNumber)?.doubleValue
        let gcjLonNum = (info["gcjLon"] as? NSNumber)?.doubleValue
        let gcjLat = (gcjLatNum?.isFinite == true && abs(gcjLatNum!) <= 90) ? gcjLatNum! : lat
        let gcjLon = (gcjLonNum?.isFinite == true && abs(gcjLonNum!) <= 180) ? gcjLonNum! : lon
        let rawLabel = (info["label"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let label = String(rawLabel.prefix(120))
        let fallbackName = String(format: "%.5f, %.5f", lat, lon)
        let name = label.isEmpty ? fallbackName : label
        let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Watt a Drive"
        let provider = info["provider"] as? String

        if provider == "amap" {
            var native = URLComponents()
            native.scheme = "iosamap"
            native.host = "viewMap"
            native.queryItems = [
                URLQueryItem(name: "sourceApplication", value: appName),
                URLQueryItem(name: "poiname", value: name),
                URLQueryItem(name: "lat", value: String(format: "%.6f", gcjLat)),
                URLQueryItem(name: "lon", value: String(format: "%.6f", gcjLon)),
                URLQueryItem(name: "dev", value: "0")
            ]
            var web = URLComponents(string: "https://uri.amap.com/marker")
            web?.queryItems = [
                URLQueryItem(name: "position", value: String(format: "%.6f,%.6f", gcjLon, gcjLat)),
                URLQueryItem(name: "name", value: name),
                URLQueryItem(name: "src", value: appName),
                URLQueryItem(name: "coordinate", value: "gaode"),
                URLQueryItem(name: "callnative", value: "1")
            ]
            let fallback = web?.url
            if let nativeURL = native.url {
                UIApplication.shared.open(nativeURL, options: [:]) { opened in
                    if !opened, let fallback { UIApplication.shared.open(fallback) }
                }
            } else if let fallback {
                UIApplication.shared.open(fallback)
            }
            return
        }

        let ll = String(format: "%.6f,%.6f", lat, lon)
        var native = URLComponents()
        native.scheme = "maps"
        native.host = ""
        native.queryItems = [
            URLQueryItem(name: "ll", value: ll),
            URLQueryItem(name: "q", value: name)
        ]
        var web = URLComponents(string: "https://maps.apple.com/")
        web?.queryItems = native.queryItems
        let fallback = web?.url
        if let nativeURL = native.url {
            UIApplication.shared.open(nativeURL, options: [:]) { opened in
                if !opened, let fallback { UIApplication.shared.open(fallback) }
            }
        } else if let fallback {
            UIApplication.shared.open(fallback)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if action.shouldPerformDownload && url?.scheme == "blob" {
            decisionHandler(.download)
            return
        }
        if WebAssets.local(url), action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
            return
        }
        if action.navigationType == .linkActivated, let url, url.scheme == "https" {
            UIApplication.shared.open(url)
        } else if WebAssets.local(url), url?.path == "/vehicle/CREDITS.txt",
                  let credits = Bundle.main.url(forResource:"CREDITS",withExtension:"txt",subdirectory:"Web/vehicle"),
                  let text = try? String(contentsOf:credits,encoding:.utf8) {
            let popup = UIAlertController(title:"Model 3",message:text,preferredStyle:.alert)
            popup.addAction(UIAlertAction(title:"OK",style:.default))
            present(popup,animated:true)
        }
        decisionHandler(.cancel)
    }
    private var exports: [ObjectIdentifier: URL] = [:]
    func webView(_ view: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Watt a Drive"
        let destination = FileManager.default.temporaryDirectory.appendingPathComponent(appName + "-" + UUID().uuidString + ".png")
        exports[ObjectIdentifier(download)] = destination
        completionHandler(destination)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let url = exports.removeValue(forKey:ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems:[url],applicationActivities:nil)
        share.popoverPresentationController?.sourceView = web
        share.popoverPresentationController?.sourceRect = CGRect(x:web.bounds.midX,y:web.bounds.midY,width:1,height:1)
        share.completionWithItemsHandler = { _,_,_,_ in try? FileManager.default.removeItem(at:url) }
        present(share,animated:true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = exports.removeValue(forKey:ObjectIdentifier(download)) { try? FileManager.default.removeItem(at:url) }
    }
}
