import AppKit
import WebKit
import UniformTypeIdentifiers

@main
@MainActor
final class CyberUI: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var web: WKWebView!
    private let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Watt a Drive"
    private let check = ProcessInfo.processInfo.arguments.contains("--verify-ui")
    private var step = 0
    private let launch = LaunchFleet()
    private weak var preview: MacPreview?

    private func show(_ value: DashboardPreview) {
        guard let container = window?.contentView else { return }
        preview?.removeFromSuperview()
        let view = MacPreview(value)
        view.frame = container.bounds
        view.autoresizingMask = [.width, .height]
        container.addSubview(view)
        preview = view
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, WebAssets.local(message.frameInfo.request.url),
              let fields = message.body as? [String: Any] else { return }
        if message.name == "openMap" {
            openExternalMap(fields)
            return
        }
        switch fields["action"] as? String {
        case "save":
            DashboardPreview.save(fields)
            preview?.removeFromSuperview()
        case "unavailable": preview?.unavailable()
        case "clear": launch.clear()
        default: break
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        preview?.unavailable()
    }

    static func main() {
        let app = NSApplication.shared
        let delegate = CyberUI()
        app.delegate = delegate
        app.setActivationPolicy(delegate.check ? .accessory : .regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if !check {
            launch.start(show: { [weak self] in self?.show($0) },
                         invalidate: { [weak self] in self?.preview?.removeFromSuperview() })
        }
        let config = WebAssets.configuration(platform: "mac", testing: check)
        if !check {
            config.userContentController.add(self, name: "dashboardPreview")
            config.userContentController.add(self, name: "openMap")
            config.userContentController.addScriptMessageHandler(launch, contentWorld: .page, name: "launchFleet")
        }
        window = NSWindow(contentRect: NSRect(x: 0,y: 0,width: 1250,height: 820),
                          styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        window.title = appName
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 790, height: 544)
        let container = window.contentView!
        if !check, let saved = DashboardPreview.read() { show(saved) }
        web = WKWebView(frame: container.bounds, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = .windowBackgroundColor
        web.autoresizingMask = [.width, .height]
        container.addSubview(web, positioned: .below, relativeTo: preview)
        if check {
            window.setFrameOrigin(NSPoint(x: -3600, y: -3600))
            window.orderFront(nil)
            DispatchQueue.main.asyncAfter(deadline: .now()+30) { [weak self] in
                if let self { self.fail("timeout at \(self.step)") }
            }
        } else {
            installMenu()
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        web.load(URLRequest(url: WebAssets.entry))
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func installMenu() {
        let main = NSMenu()
        func group(_ title: String) -> NSMenu {
            let child = NSMenu(title:title)
            let item = NSMenuItem()
            item.submenu = child
            main.addItem(item)
            return child
        }
        let chinese = Bundle.main.preferredLocalizations.first?.hasPrefix("zh") == true
        func label(_ zh: String, _ en: String) -> String { chinese ? zh : en }
        let app = group(appName)
        app.addItem(withTitle:label("退出", "Quit") + " " + appName, action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")
        let edit = group(label("编辑", "Edit"))
        edit.addItem(withTitle:label("撤销", "Undo"), action:Selector(("undo:")), keyEquivalent:"z")
        edit.addItem(withTitle:label("重做", "Redo"), action:Selector(("redo:")), keyEquivalent:"z").keyEquivalentModifierMask = [.command,.shift]
        edit.addItem(.separator())
        edit.addItem(withTitle:label("剪切", "Cut"), action:#selector(NSText.cut(_:)), keyEquivalent:"x")
        edit.addItem(withTitle:label("复制", "Copy"), action:#selector(NSText.copy(_:)), keyEquivalent:"c")
        edit.addItem(withTitle:label("粘贴", "Paste"), action:#selector(NSText.paste(_:)), keyEquivalent:"v")
        edit.addItem(withTitle:label("全选", "Select All"), action:#selector(NSText.selectAll(_:)), keyEquivalent:"a")
        let view = group(label("显示", "View"))
        view.addItem(withTitle:label("刷新车况", "Refresh Vehicle Status"), action:#selector(refresh), keyEquivalent:"r")
        let win = group(label("窗口", "Window"))
        win.addItem(withTitle:label("最小化", "Minimize"),action:#selector(NSWindow.miniaturize(_:)),keyEquivalent:"m")
        win.addItem(withTitle:label("关闭", "Close"),action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApp.mainMenu = main
    }

    @objc private func refresh() { web.evaluateJavaScript("window.cyberRefresh?.()") }

    private func openExternalMap(_ fields: [String: Any]) {
        guard let lat = (fields["lat"] as? NSNumber)?.doubleValue,
              let lon = (fields["lon"] as? NSNumber)?.doubleValue,
              lat.isFinite, lon.isFinite, abs(lat) <= 90, abs(lon) <= 180 else { return }
        let gcjLatNum = (fields["gcjLat"] as? NSNumber)?.doubleValue
        let gcjLonNum = (fields["gcjLon"] as? NSNumber)?.doubleValue
        let gcjLat = (gcjLatNum?.isFinite == true && abs(gcjLatNum!) <= 90) ? gcjLatNum! : lat
        let gcjLon = (gcjLonNum?.isFinite == true && abs(gcjLonNum!) <= 180) ? gcjLonNum! : lon
        let rawLabel = (fields["label"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let label = String(rawLabel.prefix(120))
        let fallbackName = String(format: "%.5f, %.5f", lat, lon)
        let name = label.isEmpty ? fallbackName : label
        let provider = fields["provider"] as? String

        if provider == "amap" {
            var web = URLComponents(string: "https://uri.amap.com/marker")
            web?.queryItems = [
                URLQueryItem(name: "position", value: String(format: "%.6f,%.6f", gcjLon, gcjLat)),
                URLQueryItem(name: "name", value: name),
                URLQueryItem(name: "src", value: appName),
                URLQueryItem(name: "coordinate", value: "gaode"),
                URLQueryItem(name: "callnative", value: "1")
            ]
            if let url = web?.url { NSWorkspace.shared.open(url) }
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
        if let nativeURL = native.url, NSWorkspace.shared.open(nativeURL) { return }
        if let fallback = web?.url { NSWorkspace.shared.open(fallback) }
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        let url = action.request.url
        if action.shouldPerformDownload && url?.scheme == "blob" { decisionHandler(.download); return }
        if WebAssets.local(url) && action.targetFrame?.isMainFrame == true { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated, let url, url.scheme == "https" {
            NSWorkspace.shared.open(url)
        }
        if WebAssets.local(url), url?.path == "/vehicle/CREDITS.txt",
           let credits = Bundle.main.url(forResource: "CREDITS", withExtension: "txt", subdirectory: "Web/vehicle") {
            NSWorkspace.shared.open(credits)
        }
        decisionHandler(.cancel)
    }
    func webView(_ view: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let picker = NSSavePanel()
        picker.nameFieldStringValue = suggestedFilename
        picker.allowedContentTypes = [.png]
        picker.beginSheetModal(for:window) { result in completionHandler(result == .OK ? picker.url : nil) }
    }
    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let picker = NSOpenPanel()
        picker.allowedContentTypes = [.image]
        picker.beginSheetModal(for:window) { result in completionHandler(result == .OK ? picker.urls : nil) }
    }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        if check { verify() }
    }
    private func fail(_ message: String) -> Never {
        FileHandle.standardError.write(Data("Verification failed at step \(step): \(message)\n".utf8))
        exit(1)
    }

    // This check uses an ephemeral web data store and a caller-provided local test server.
    private func verify() {
        let env = ProcessInfo.processInfo.environment
        guard let address = env["CYBERUI_TEST_URL"], let url = URL(string:address), url.host == "127.0.0.1" else {
            fail("Set CYBERUI_TEST_URL to a loopback test server")
        }
        let args = try! JSONSerialization.data(withJSONObject: [address,env["CYBERUI_TEST_KEY"] ?? ""])
        let script = """
        (() => {
          const el = s => document.querySelector(s);
          if (el('[role=alert]')) return 'error';
          switch (\(step)) {
          case 0:
            if (!el('#serverURL')) return 'wait';
            const args = \(String(decoding:args,as:UTF8.self));
            ['serverURL','serverKey'].forEach((id,i) => {
              const node = el('#'+id);
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,args[i]);
              node.dispatchEvent(new Event('input',{bubbles:true}));
            });
            el('.cfg-form .primary').click(); break;
          case 1:
            if (!el('.history-chart .chart-line') || !el('.vehicle-home.live canvas')) return 'wait';
            el('a[href="#/settings"]').click(); break;
          case 2:
            if (!el('.storage-size')?.textContent.match(/\\d/))return 'wait';
            el('.storage-size').click(); break;
          case 3: if (!el('.db-reading'))return 'wait';return 'done';
          }
          return 'advance';
        })()
        """
        web.evaluateJavaScript(script) { [weak self] result, error in
            guard let self else { return }
            if let error { self.fail(error.localizedDescription) }
            switch result as? String {
            case "done": print("PASS · WKWebView, authenticated server, WebGL, SOC chart, database size"); exit(0)
            case "advance": self.step += 1
            case "error": self.fail("web UI error")
            default: break
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+0.35) { self.verify() }
        }
    }
}

@MainActor
private final class MacPreview: NSView {
    private let message = NSTextField(labelWithString: "")
    private let connection = NSButton()
    private let english: Bool

    init(_ value: DashboardPreview) {
        english = value.english
        super.init(frame: .zero)
        appearance = NSAppearance(named: value.light ? .aqua : .darkAqua)
        wantsLayer = true
        layer?.backgroundColor = NSColor(white: value.light ? 0.96 : 0.07, alpha: 1).cgColor
        func label(_ text: String, _ size: CGFloat, _ weight: NSFont.Weight) -> NSTextField {
            let field = NSTextField(labelWithString: text)
            field.font = .systemFont(ofSize: size, weight: weight)
            field.lineBreakMode = .byTruncatingTail
            return field
        }
        let clock = value.date.formatted(date: .abbreviated, time: .shortened)
        let time = label((english ? "Last sync  " : "上次同步  ") + clock, 14, .regular)
        time.textColor = .secondaryLabelColor
        let unit = value.metric ? " km" : " mi"
        let degrees = value.metric ? " °C" : " °F"
        let range = (english ? "Range  " : "剩余续航  ") + value.range + unit
        let charge = value.battery.map { String(Int($0.rounded())) + "%" } ?? "—"
        let stats = [(english ? "Odometer  " : "总里程  ") + value.odometer + unit,
                     (english ? "Cabin  " : "车内  ") + value.cabin + degrees,
                     (english ? "Outside  " : "车外  ") + value.outside + degrees]
        let level = NSProgressIndicator()
        level.isIndeterminate = false
        level.doubleValue = value.battery ?? 0
        level.isHidden = value.battery == nil
        message.stringValue = english ? "Updating…" : "正在更新…"
        message.textColor = .secondaryLabelColor
        connection.title = english ? "View connection" : "查看连接"
        connection.bezelStyle = .rounded
        connection.target = self
        connection.action = #selector(close)
        connection.isHidden = true
        let stack = NSStackView(views: [
            label(value.name, 26, .semibold), time, label(charge, 64, .medium),
            level, label(range, 23, .medium), label(stats.joined(separator: "      "), 16, .regular),
            message, connection
        ])
        stack.spacing = 16
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -48),
            level.widthAnchor.constraint(equalToConstant: 490)
        ])
    }

    required init?(coder: NSCoder) { nil }
    func unavailable() {
        message.stringValue = english ? "Showing saved data" : "更新失败，显示上次数据"
        connection.isHidden = false
    }
    @objc private func close() { removeFromSuperview() }
}
