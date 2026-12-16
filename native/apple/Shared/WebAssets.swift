import Foundation
import WebKit
import UniformTypeIdentifiers

/// The shell serves only its signed web bundle. All vehicle traffic is sent
/// directly by the same API client as the browser edition.
final class WebAssets: NSObject, WKURLSchemeHandler {
    static let entry = URL(string: "cyberui://app/index.html")!
    private let root: URL

    init(bundle: Bundle = .main) {
        guard let root = bundle.resourceURL?.appendingPathComponent("Web", isDirectory: true) else {
            preconditionFailure("Missing Web directory")
        }
        self.root = root.standardizedFileURL
        super.init()
    }

    static func local(_ url: URL?) -> Bool {
        url?.scheme == "cyberui" && url?.host == "app"
    }

    @MainActor
    static func configuration(platform: String, testing: Bool = false) -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        if testing { config.websiteDataStore = .nonPersistent() }
        config.applicationNameForUserAgent = "TeslaMateCyberUI/2.0"
        config.setURLSchemeHandler(WebAssets(), forURLScheme: "cyberui")
        config.userContentController.addUserScript(WKUserScript(
            source: "window.cyberNative='\(platform)';",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        return config
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, Self.local(url),
              task.request.httpMethod == "GET" else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let bytes = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let types = ["js":"application/javascript", "css":"text/css", "html":"text/html",
                     "glb":"model/gltf-binary", "webp":"image/webp", "json":"application/json"]
        let mime = types[file.pathExtension] ?? UTType(filenameExtension:file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let response = URLResponse(url: url, mimeType: mime, expectedContentLength: bytes.count,
                                   textEncodingName: mime.hasPrefix("text/") ? "utf-8" : nil)
        task.didReceive(response)
        task.didReceive(bytes)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
