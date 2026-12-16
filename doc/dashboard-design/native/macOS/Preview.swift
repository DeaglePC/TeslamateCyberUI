import AppKit
import WebKit

/// Keep ordinary button actions for assistive technology and for the opaque version.
@MainActor
private final class GlassButton: NSButton {
    var scrubbable = false
    private var trackingGlass = false
    override func mouseDown(with event: NSEvent) {
        guard scrubbable, let bar = superview as? Tabs else {
            super.mouseDown(with:event)
            return
        }
        trackingGlass = true
        bar.track(event)
    }
    override func mouseDragged(with event: NSEvent) {
        if trackingGlass { (superview as? Tabs)?.track(event) }
        else { super.mouseDragged(with:event) }
    }
    override func mouseUp(with event: NSEvent) {
        guard trackingGlass else { super.mouseUp(with:event);return }
        trackingGlass = false
        (superview as? Tabs)?.track(event)
    }
}

/// The macOS preview overlays the iPhone mockup with a real AppKit glass surface.
/// The page provides the bar's frame in viewport coordinates and owns the selected page.
@MainActor
final class Tabs: NSView {
    static let keys = ["home", "drive", "charge", "settings"]
    let names = ["车况", "驾驶", "充电", "设置"]
    let symbols = ["car.fill","steeringwheel","bolt.fill","gearshape.fill"]
    var onPick: ((String) -> Void)?
    private let indicator = NSView()
    private var buttons: [GlassButton] = []
    private var selected = 0
    private var lastSize: NSSize = .zero

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        indicator.wantsLayer = true
        addSubview(indicator)
        for i in Self.keys.indices {
            let b = GlassButton(title: names[i], target: self, action: #selector(selectTab(_:)))
            b.tag = i
            b.isBordered = false
            b.bezelStyle = .regularSquare
            b.imagePosition = .imageAbove
            b.imageScaling = .scaleNone
            b.focusRingType = .exterior
            b.setAccessibilityLabel(names[i])
            buttons.append(b)
            addSubview(b)
        }
    }
    required init?(coder: NSCoder) { fatalError("No nib") }
    @objc private func selectTab(_ sender: NSButton) {
        onPick?(Self.keys[sender.tag])
    }
    private func settle(_ frame: NSRect, animated: Bool) {
        indicator.layer?.borderWidth = 0
        indicator.layer?.cornerRadius = frame.height / 2
        if animated && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.235
                context.timingFunction = CAMediaTimingFunction(name:.easeInEaseOut)
                indicator.animator().frame = frame
            }
        } else { indicator.frame = frame }
    }
    func track(_ event: NSEvent) {
        let point = convert(event.locationInWindow, from:nil)
        let valid = bounds.insetBy(dx:-12,dy:-18).contains(point)
        let nearest = buttons.min { abs($0.frame.midX-point.x) < abs($1.frame.midX-point.x) }!
        if event.type == .leftMouseUp || !valid {
            settle(valid ? nearest.frame : buttons[selected].frame, animated:true)
            if valid && event.type == .leftMouseUp { selectTab(nearest) }
            return
        }
        let rect = nearest.frame
        let center = min(buttons.last!.frame.midX, max(buttons[0].frame.midX,point.x))
        let amount: CGFloat = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : rect.height * 0.065
        let lens = rect.offsetBy(dx:center-rect.midX,dy:0).insetBy(dx:-amount,dy:-amount)
        indicator.frame = lens
        indicator.layer?.cornerRadius = lens.height / 2
        indicator.layer?.borderColor = NSColor.white.withAlphaComponent(0.55).cgColor
        indicator.layer?.borderWidth = 1
    }
    func checkSelection(_ index: Int) -> Bool {
        let first = buttons[selected]
        guard first.scrubbable else { buttons[index].performClick(nil); return true }
        let start = first.frame.midX, end = buttons[index].frame.midX
        for (type,x) in [(NSEvent.EventType.leftMouseDown,start),(.leftMouseDragged,(start+end)/2),(.leftMouseUp,end)] {
            let point = convert(NSPoint(x:x,y:bounds.midY),to:nil)
            guard let event = NSEvent.mouseEvent(with:type,location:point,modifierFlags:[],timestamp:0,
                windowNumber:window!.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1) else { return false }
            switch type {
            case .leftMouseDown: first.mouseDown(with:event)
            case .leftMouseDragged:
                first.mouseDragged(with:event)
                if abs(indicator.frame.midX-x) > 1 { return false }
            default: first.mouseUp(with:event)
            }
        }
        return true
    }
    func update(_ key: String, size: NSSize, dark: Bool, glass: Bool) {
        let previous = selected
        selected = Self.keys.firstIndex(of: key) ?? 0
        let s = size.height / 62
        let w = (size.width - 10*s) / 4
        let h = size.height - 10*s
        // Use the same selected foreground as the web lens, above the real glass.
        let activeColor = dark ? NSColor(srgbRed:106/255.0,green:186/255.0,blue:1,alpha:1) :
            NSColor(srgbRed:7/255.0,green:79/255.0,blue:170/255.0,alpha:1)
        let idleColor = dark ? NSColor(srgbRed:205/255.0,green:208/255.0,blue:213/255.0,alpha:1) :
            NSColor(srgbRed:64/255.0,green:72/255.0,blue:84/255.0,alpha:1)
        for (i,button) in buttons.enumerated() {
            button.scrubbable = glass
            button.frame = NSRect(x:5*s + CGFloat(i)*w, y:5*s, width:w, height:h)
            let active = i == selected
            let style = NSImage.SymbolConfiguration(pointSize:max(10,18*s), weight: active ? .semibold : .regular)
            button.image = NSImage(systemSymbolName:symbols[i],accessibilityDescription:nil)?.withSymbolConfiguration(style)
            button.font = .systemFont(ofSize:max(8,11*s),weight:active ? .semibold : .medium)
            let color = active ? activeColor : idleColor
            button.contentTintColor = color
            button.attributedTitle = NSAttributedString(string:names[i],attributes:[
                .foregroundColor:color, .font:button.font ?? NSFont.systemFont(ofSize:11)
            ])
            button.setAccessibilityValue(active ? "已选中" : "")
        }
        indicator.layer?.backgroundColor = (dark ?
            NSColor(srgbRed:14/255.0,green:24/255.0,blue:35/255.0,alpha:0.55) :
            NSColor(srgbRed:27/255.0,green:91/255.0,blue:169/255.0,alpha:0.11)).cgColor
        settle(buttons[selected].frame, animated:previous != selected && size == lastSize)
        lastSize = size
    }
}

@MainActor
final class Preview: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private var window: NSWindow!
    private var content = NSView()
    private var web: WKWebView!
    private let tabs = Tabs()
    private var capsule: NSView?
    private var usesSystemGlass = false
    private let test = ProcessInfo.processInfo.arguments.contains("--verify-preview")
    private var modelReady = false
    private var stage = -1
    private var runGlass = false
    private let forcedSolid = ProcessInfo.processInfo.arguments.contains("--opaque")

    func applicationDidFinishLaunching(_ notification: Notification) {
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        let bridge=cfg.userContentController
        bridge.add(self,name:"cyberTabs")
        bridge.addUserScript(WKUserScript(source:"window.cyberNative='mac';",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let rect = NSRect(x:0,y:0,width:1170,height:855)
        window=NSWindow(contentRect:rect,styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        window.isReleasedWhenClosed=false
        window.title = "CyberUI · 车况预览"
        window.contentMinSize=NSSize(width:440,height:520)
        window.contentView=content
        web=WKWebView(frame:content.bounds,configuration:cfg)
        web.navigationDelegate=self
        web.autoresizingMask=[.width,.height]
        content.addSubview(web)
        tabs.onPick = { [weak self] key in
            self?.web.evaluateJavaScript("window.cyberNavigate('\(key)')")
        }
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(refresh),name:NSWorkspace.accessibilityDisplayOptionsDidChangeNotification,object:nil)
        if test {
            // Verify only our own local view. Never inspect other applications or screens.
            window.setFrameOrigin(NSPoint(x:-4200,y:-3900))
            window.orderFront(nil)
            DispatchQueue.main.asyncAfter(deadline:.now()+25){[weak self] in
                if let self { self.fail("timeout at step \(self.stage)") }
            }
        } else {
            menu()
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        guard let url=Bundle.main.url(forResource:"index",withExtension:"html",subdirectory:"Web") else {
            fail("Web/index.html not found")
        }
        web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    @objc private func refresh() { web.evaluateJavaScript("Glass.sync()") }
    private func menu() {
        let menu = NSMenu()
        let app = NSMenu()
        app.addItem(withTitle:"退出 CyberUI",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let first = NSMenuItem(); menu.addItem(first); first.submenu=app
        let edit=NSMenu(title:"编辑")
        edit.addItem(withTitle:"撤销",action:Selector(("undo:")),keyEquivalent:"z")
        let redo=edit.addItem(withTitle:"重做",action:Selector(("redo:")),keyEquivalent:"z")
        redo.keyEquivalentModifierMask = [.command,.shift]
        edit.addItem(.separator())
        edit.addItem(withTitle:"剪切",action:#selector(NSText.cut(_:)),keyEquivalent:"x")
        edit.addItem(withTitle:"复制",action:#selector(NSText.copy(_:)),keyEquivalent:"c")
        edit.addItem(withTitle:"粘贴",action:#selector(NSText.paste(_:)),keyEquivalent:"v")
        edit.addItem(withTitle:"全选",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a")
        let editor=NSMenuItem();menu.addItem(editor);editor.submenu=edit
        let win=NSMenu(title:"窗口")
        win.addItem(withTitle:"最小化",action:#selector(NSWindow.miniaturize(_:)),keyEquivalent:"m")
        win.addItem(withTitle:"关闭",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let second = NSMenuItem(); menu.addItem(second); second.submenu=win
        NSApp.mainMenu=menu
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    private func material(solid: Bool) -> NSView {
        let system: Bool
        if #available(macOS 26.0, *) { system = !solid } else { system = false }
        if let capsule, usesSystemGlass==system { return capsule }
        tabs.removeFromSuperview()
        capsule?.removeFromSuperview()
        let view: NSView
        if #available(macOS 26.0,*),system {
            let glass = NSGlassEffectView()
            glass.style = .regular
            glass.contentView=tabs
            view = glass
        }else{
            view = NSView()
            view.wantsLayer = true
            view.addSubview(tabs)
            view.layer?.borderWidth=0.65
        }
        content.addSubview(view,positioned:.above,relativeTo:web)
        capsule=view
        usesSystemGlass=system
        return view
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,message.frameInfo.request.url?.isFileURL==true,
              let info=message.body as? [String:Any] else{return}
        guard info["show"] as? Bool == true, let xywh=info["rect"] as? [Double],xywh.count==4 else{
            capsule?.isHidden=true
            if test && stage == -1 {
                stage=0
                let connect = """
                (() => {
                  if (!document.querySelector('.onboarding') || document.querySelector('.tabs') ||
                      document.querySelector('#url').value) return false;
                  document.querySelector('button[data-action="cfg:example"]').click();
                  document.querySelector('#cfgSubmit').click();
                  return document.querySelector('.cfg-form').getAttribute('aria-busy') === 'true';
                })()
                """
                web.evaluateJavaScript(connect) { [weak self] value,error in
                    if let error { self?.fail(error.localizedDescription) }
                    if value as? Bool != true { self?.fail("first-run connection did not start") }
                }
            } else if test && stage==3 {
                stage=4
                web.evaluateJavaScript("window.cyberNavigate('home')")
            }
            return
        }
        let prefs = NSWorkspace.shared
        let opaque = forcedSolid || prefs.accessibilityDisplayShouldReduceTransparency ||
            prefs.accessibilityDisplayShouldIncreaseContrast || (info["solid"] as? Bool == true)
        let plate=material(solid:opaque)
        let dark=info["appearance"] as? String == "dark"
        plate.appearance=NSAppearance(named:dark ? .darkAqua : .aqua)
        let rect=NSRect(x:xywh[0],y:web.bounds.height-xywh[1]-xywh[3],width:xywh[2],height:xywh[3])
        plate.frame=rect
        plate.isHidden=false
        tabs.frame=NSRect(origin:.zero,size:rect.size)
        if #available(macOS 26.0,*),let glass=plate as? NSGlassEffectView {
            glass.cornerRadius=rect.height/2
        }else{
            plate.layer?.cornerRadius=rect.height/2
            plate.layer?.backgroundColor=NSColor(white: dark ? 0.13 : 1,alpha:1).cgColor
            plate.layer?.borderColor=NSColor(white:dark ? 0.43 : 0.74,alpha:1).cgColor
        }
        let active = info["active"] as? String ?? "home"
        tabs.update(active,size:rect.size,dark:dark,glass:usesSystemGlass)
        if test { verify(active,rect:rect,opaque:opaque,dark:dark) }
    }
    private func fail(_ message:String) -> Never {
        FileHandle.standardError.write(Data("FAIL: \(message)\n".utf8));exit(1)
    }
    private func verify(_ page:String,rect:NSRect,opaque:Bool,dark:Bool){
        if #available(macOS 26.0,*), !opaque, !(capsule is NSGlassEffectView) { fail("no native material") }
        if opaque && usesSystemGlass { fail("opaque override ignored") }
        if !content.bounds.contains(rect) || rect.width<200 || rect.height<35 { fail("bad frame \(rect)") }
        if stage==0 && page=="home" {
            if !dark { fail("unexpected initial theme") }
            stage=1;runGlass=usesSystemGlass
            probeModel()
        }else if stage==2 && page=="drive"{
            stage=3
            // Test hiding the native bar during a drill-in, then restoring it.
            web.evaluateJavaScript("document.querySelector('[data-action=\"entry:16\"]').click()")
        }else if stage==4 && page=="home"{
            stage=5
            web.evaluateJavaScript("document.querySelector('#tools button[data-action=theme]').click()")
        }else if stage==5 && !dark {
            stage=6
            web.evaluateJavaScript("Glass.choose('off')")
        }else if stage==6 && opaque && !dark {
            print("PASS · \(runGlass ? "NSGlassEffectView" : "opaque") · WebGL: \(modelReady) · first run · tab switch · drill-in · dark to light · opacity fallback")
            exit(0)
        }
    }
    private func probeModel() {
        web.evaluateJavaScript("document.documentElement.dataset.modelState || 'waiting'"){[weak self] value,error in
            guard let self else{return}
            if let error { self.fail(error.localizedDescription) }
            if (value as? String)=="ready" {
                self.modelReady=true;self.stage=2
                if !self.tabs.checkSelection(1) { self.fail("indicator failed to track the pointer") }
            }else if (value as? String)=="poster"{self.fail("WebGL was not initialized")}
            else{DispatchQueue.main.asyncAfter(deadline:.now()+0.25){self.probeModel()}}
        }
    }
}

@main
struct Main {
    @MainActor static func main(){
        let app=NSApplication.shared
        let delegate=Preview()
        app.delegate=delegate
        app.setActivationPolicy(ProcessInfo.processInfo.arguments.contains("--verify-preview") ? .accessory : .regular)
        withExtendedLifetime(delegate){app.run()}
    }
}
