import UIKit

extension DashboardPreview {
    // Crop the same paint row used by the web interface, off the main thread.
    func poster() -> UIImage? {
        guard let body, !body.isEmpty, body.utf8.count < 24,
              body.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) }),
              (0...3).contains(group), (1...16).contains(count), (0..<count).contains(row),
              let file = Bundle.main.url(forResource: "\(body)-\(group)", withExtension: "webp", subdirectory: "Web/vehicle"),
              let sheet = UIImage(contentsOfFile: file.path)?.cgImage else { return nil }
        let height = sheet.height / count
        guard let image = sheet.cropping(to: CGRect(x: 0, y: height * row, width: sheet.width, height: height)) else { return nil }
        return UIImage(cgImage: image).preparingForDisplay()
    }
}

@MainActor
final class PreviewBoard: UIView {
    private let spinner = UIActivityIndicatorView(style: .medium)
    private let message = UILabel()
    private let dismiss = UIButton(type: .system)
    private let english: Bool

    init(_ value: DashboardPreview) {
        english = value.english
        super.init(frame: .zero)
        overrideUserInterfaceStyle = value.light ? .light : .dark
        backgroundColor = value.light ? .systemBackground : UIColor(white: 0.07, alpha: 1)
        accessibilityIdentifier = "cached-dashboard"

        func label(_ text: String, _ size: CGFloat, _ weight: UIFont.Weight = .regular) -> UILabel {
            let item = UILabel()
            item.font = .systemFont(ofSize: size, weight: weight)
            item.text = text
            item.adjustsFontSizeToFitWidth = true
            item.minimumScaleFactor = 0.72
            return item
        }
        func row(_ views: UIView...) -> UIStackView {
            let line = UIStackView(arrangedSubviews: views)
            line.spacing = 8
            line.alignment = .center
            return line
        }
        let title = label(value.name, 23, .semibold)
        title.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let calendar = Calendar.current
        let time = String(format: "%02d:%02d", calendar.component(.hour, from: value.date),
                          calendar.component(.minute, from: value.date))
        let day = calendar.isDateInToday(value.date) ? "" : (english ? "yesterday " : "昨天 ")
        let clock = label((english ? "Last sync " : "上次同步 ") + day + time, 13)
        clock.textColor = .secondaryLabel
        message.text = english ? "Updating…" : "正在更新…"
        message.textColor = .secondaryLabel
        message.font = .systemFont(ofSize: 13)
        spinner.startAnimating()
        dismiss.setTitle(english ? "View connection" : "查看连接", for: .normal)
        dismiss.isHidden = true
        dismiss.addTarget(self, action: #selector(close), for: .touchUpInside)

        let picture = UIImageView()
        picture.contentMode = .scaleAspectFit
        picture.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        let height = picture.heightAnchor.constraint(equalTo: picture.widthAnchor, multiplier: 0.41)
        height.priority = .defaultHigh
        height.isActive = true
        let soc = label(value.battery.map { "\(Int($0.rounded()))%" } ?? "—", 49, .medium)
        let unit = value.metric ? "km" : "mi"
        let remaining = label((english ? "Range  " : "剩余续航  ") + value.range + " " + unit, 19, .medium)
        let level = UIProgressView(progressViewStyle: .bar)
        level.progressTintColor = .systemBlue
        level.progress = Float(value.battery ?? 0) / 100
        level.heightAnchor.constraint(equalToConstant: 6).isActive = true
        level.layer.cornerRadius = 3
        level.clipsToBounds = true

        func fact(_ title: String, _ text: String) -> UIStackView {
            let caption = label(title, 12)
            caption.textColor = .secondaryLabel
            let column = UIStackView(arrangedSubviews: [caption, label(text, 17, .medium)])
            column.axis = .vertical
            column.spacing = 7
            return column
        }
        let degrees = value.metric ? " °C" : " °F"
        let facts = row(fact(english ? "Odometer" : "总里程", value.odometer + " " + unit),
                        fact(english ? "Cabin" : "车内温度", value.cabin + degrees),
                        fact(english ? "Outside" : "车外温度", value.outside + degrees))
        facts.distribution = .fillEqually
        facts.isLayoutMarginsRelativeArrangement = true
        facts.directionalLayoutMargins = .init(top: 14, leading: 14, bottom: 14, trailing: 14)
        facts.backgroundColor = .secondarySystemBackground
        facts.layer.cornerRadius = 19

        let panel = UIStackView(arrangedSubviews: [
            row(title, clock), row(spinner, message, UIView(), dismiss), picture,
            row(soc, UIView(), remaining), level, facts
        ])
        panel.axis = .vertical
        panel.spacing = 12
        panel.translatesAutoresizingMaskIntoConstraints = false
        addSubview(panel)
        let width = panel.widthAnchor.constraint(equalTo: widthAnchor, constant: -36)
        width.priority = .defaultHigh
        NSLayoutConstraint.activate([
            panel.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor, constant: 10),
            panel.centerXAnchor.constraint(equalTo: centerXAnchor),
            panel.widthAnchor.constraint(lessThanOrEqualToConstant: 540), width,
            panel.bottomAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.bottomAnchor)
        ])
        Task { [weak picture] in
            let image = await Task.detached(priority: .userInitiated) { value.poster() }.value
            picture?.image = image
        }
    }
    required init?(coder: NSCoder) { nil }

    func unavailable() {
        spinner.stopAnimating()
        message.text = english ? "Showing saved data" : "更新失败，显示上次数据"
        dismiss.isHidden = false
    }
    @objc private func close() { removeFromSuperview() }
}
