import UIKit
import WebKit

/// A local-only iPhone prototype. Build using the iOS 26 SDK to adopt system Liquid Glass.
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
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = PreviewTabs()
        self.window = window
        window.makeKeyAndVisible()
    }
}

@MainActor
private final class TabRelay: NSObject, WKScriptMessageHandler {
    weak var owner: PreviewTabs?
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let info = message.body as? [String: Any] else { return }
        owner?.sync(info)
    }
}

@MainActor
private final class PreviewTabs: UITabBarController, UITabBarControllerDelegate, WKNavigationDelegate {
    private let keys = ["home","drive","charge","settings"]
    private var web: WKWebView!
    private var wantsSolid = false
    private var isSolid: Bool?
    private var standard: UITabBarAppearance!
    private var scrollEdge: UITabBarAppearance?
    private var tabIsHidden = false
    private var originalTranslucency = true

    override func viewDidLoad() {
        super.viewDidLoad()
        let relay = TabRelay()
        relay.owner = self
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(relay, name:"cyberTabs")
        config.userContentController.addUserScript(WKUserScript(
            source:"window.cyberNative='ios';", injectionTime:.atDocumentStart, forMainFrameOnly:true))
        web = WKWebView(frame:.zero, configuration:config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        web.isOpaque = false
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
        guard let index = Bundle.main.url(forResource:"index",withExtension:"html") else {
            preconditionFailure("Missing local dashboard resources")
        }
        web.loadFileURL(index, allowingReadAccessTo:index.deletingLastPathComponent())
    }

    @objc private func updateMaterial() {
        let solid: Bool
        if #available(iOS 26.0, *) {
            solid = wantsSolid || UIAccessibility.isReduceTransparencyEnabled || UIAccessibility.isDarkerSystemColorsEnabled
        } else {
            solid = true
        }
        guard solid != isSolid else { return }
        if solid {
            let fallback = UITabBarAppearance()
            fallback.configureWithOpaqueBackground()
            fallback.backgroundColor = .systemBackground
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
    func sync(_ info: [String:Any]) {
        let hidden = info["show"] as? Bool != true
        if hidden != tabIsHidden {
            tabIsHidden = hidden
            setTabBarHidden(hidden, animated:!UIAccessibility.isReduceMotionEnabled)
        }
        if let key = info["active"] as? String, let index = keys.firstIndex(of:key), !hidden, selectedIndex != index {
            selectedIndex = index
            attachWebView()
        }
        let dark = info["appearance"] as? String == "dark"
        overrideUserInterfaceStyle = dark ? .dark : .light
        let background = dark
            ? UIColor(red:17/255.0,green:18/255.0,blue:19/255.0,alpha:1)
            : UIColor(red:244/255.0,green:246/255.0,blue:248/255.0,alpha:1)
        view.backgroundColor = background
        selectedViewController?.view.backgroundColor = background
        wantsSolid = info["solid"] as? Bool == true
        updateMaterial()
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
}
