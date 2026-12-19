import Foundation

// Explicit allowlist for WatchConnectivity. Distances and temperatures other than
// the displayed range remain in TeslaMate's metric units.
struct Glance: Codable {
    let connected: Bool
    var language, name, model, body, paint, paintHex, location, unit, state: String?
    var at, range, battery, odometer, cabin, outside, power, duration, added, etaHours: Double?
    var latitude, longitude: Double?
    var locked, charging, stale, empty, mapKeySaved, usingAmap, mock: Bool?
    var databaseBytes: Int64?
    var themeAccent: String?
    var wallpaper: Data?
    var drive, charge: Activity?

    struct Activity: Codable {
        var id: Int?
        var start, end, from, to, location: String?
        var min, distance, efficiency, energy, cost, before, after: Double?

        static func time(_ value: String?) -> Date? {
            guard let value else { return nil }
            return (try? Date(value, strategy: .iso8601)) ??
                (try? Date(value, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
        }
    }
    // Current iPhones send a resolved body and sRGB paint. Never forward a VIN
    // to identify a generation. Older snapshots only contain the TeslaMate model.
    var vehicleKey: String? {
        if let body {
            guard !body.isEmpty, body.utf8.count < 24,
                  body.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) }) else { return nil }
            return body
        }
        switch model?.lowercased().replacingOccurrences(of: " ", with: "") {
        case "3", "model3": return "highland"
        case "s", "models", "lychee": return "models"
        case "x", "modelx", "tamarind": return "modelx"
        case "y", "modely": return "modely"
        case "yl", "modelyl": return "modelyl"
        case "cybertruck", "ct": return "cybertruck"
        case "roadster": return "roadster"
        case "semi": return "semi"
        default: return nil
        }
    }
    var vehicleColor: String { paintHex ?? paint ?? (vehicleKey == "cybertruck" ? "#adafac" : "#8c9399") }

    var english: Bool {
        if let language { return language == "en" }
        return Bundle.main.preferredLocalizations.first?.hasPrefix("zh") != true
    }
    func label(_ zh:String,_ en:String) -> String { english ? en : zh }
    var updated: Date? { at.map { Date(timeIntervalSince1970:$0 / 1000) } }
    var eta: Date? {
        guard let h = etaHours, h > 0 else { return nil }
        return updated?.addingTimeInterval(h*3600)
    }
    func distance(_ km:Double?) -> Double? { km.map { unit == "mi" ? $0 * 0.621371 : $0 } }
    func temp(_ celsius:Double?) -> String {
        guard let celsius else { return "—" }
        return String(format:"%.0f°",unit == "mi" ? celsius*1.8+32 : celsius)
    }
    var databaseSize: String {
        guard let bytes = databaseBytes, bytes >= 0 else { return "—" }
        return ByteCountFormatter.string(fromByteCount:bytes,countStyle:.decimal)
    }
}
