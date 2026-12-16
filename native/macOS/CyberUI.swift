import AppKit
import WebKit
import UniformTypeIdentifiers

@main
@MainActor
final class CyberUI: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private let check = ProcessInfo.processInfo.arguments.contains("--verify-ui")
    private var step = 0

    static func main() {
        let app = NSApplication.shared
        let delegate = CyberUI()
        app.delegate = delegate
        app.setActivationPolicy(delegate.check ? .accessory : .regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WebAssets.configuration(platform: "mac", testing: check)
        window = NSWindow(contentRect: NSRect(x: 0,y: 0,width: 1250,height: 820),
                          styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        window.title = "TeslaMate CyberUI"
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 790, height: 544)
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = .windowBackgroundColor
        window.contentView = web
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
        let app = group("CyberUI")
        app.addItem(withTitle:"退出 CyberUI", action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")
        let edit = group("编辑")
        edit.addItem(withTitle:"撤销", action:Selector(("undo:")), keyEquivalent:"z")
        edit.addItem(withTitle:"重做", action:Selector(("redo:")), keyEquivalent:"z").keyEquivalentModifierMask = [.command,.shift]
        edit.addItem(.separator())
        edit.addItem(withTitle:"剪切", action:#selector(NSText.cut(_:)), keyEquivalent:"x")
        edit.addItem(withTitle:"复制", action:#selector(NSText.copy(_:)), keyEquivalent:"c")
        edit.addItem(withTitle:"粘贴", action:#selector(NSText.paste(_:)), keyEquivalent:"v")
        edit.addItem(withTitle:"全选", action:#selector(NSText.selectAll(_:)), keyEquivalent:"a")
        let view = group("显示")
        view.addItem(withTitle:"刷新车况", action:#selector(refresh), keyEquivalent:"r")
        let win = group("窗口")
        win.addItem(withTitle:"最小化",action:#selector(NSWindow.miniaturize(_:)),keyEquivalent:"m")
        win.addItem(withTitle:"关闭",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApp.mainMenu = main
    }

    @objc private func refresh() { web.evaluateJavaScript("window.cyberRefresh?.()") }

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
