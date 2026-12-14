import ExpoModulesCore
import UIKit

public class AnchoredChoiceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AnchoredChoice")
    View(AnchoredChoiceView.self) {
      Events("onSelect")
      Prop("backButton") { (view: AnchoredChoiceView, enabled: Bool) in
        if enabled { view.configureBack() }
      }
      Prop("dark") { (view: AnchoredChoiceView, dark: Bool) in
        view.overrideUserInterfaceStyle = dark ? .dark : .light
      }
      Prop("options") { (view: AnchoredChoiceView, options: [[String: String]]) in
        view.options = options
        view.updateMenu()
      }
      Prop("value") { (view: AnchoredChoiceView, value: String) in
        view.value = value
        view.updateMenu()
      }
      Prop("label") { (view: AnchoredChoiceView, label: String) in
        view.label = label
        view.updateMenu()
      }
    }
    View(MaterialPanel.self) {
      Prop("dark") { (view: MaterialPanel, dark: Bool) in
        view.overrideUserInterfaceStyle = dark ? .dark : .light
      }
      Prop("cornerRadius") { (view: MaterialPanel, radius: Double) in
        view.setCornerRadius(radius)
      }
    }
    View(FadeMaskView.self) {
      Prop("fadeHeight") { (view: FadeMaskView, height: Double) in
        view.fadeHeight = CGFloat(height)
      }
    }
  }
}

final class AnchoredChoiceView: ExpoView {
  let onSelect = EventDispatcher()
  let button = UIButton(type: .system)
  var options: [[String: String]] = []
  var value = ""
  var label = ""

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.showsMenuAsPrimaryAction = true
    addSubview(button)
  }

  private var backConfigured = false

  func configureBack() {
    guard !backConfigured else { return }
    backConfigured = true
    button.showsMenuAsPrimaryAction = false
    button.menu = nil
    var configuration: UIButton.Configuration
    if #available(iOS 26.0, *) { configuration = .glass() }
    else { configuration = .plain(); configuration.background.backgroundColor = UIColor.secondarySystemBackground.withAlphaComponent(0.7) }
    configuration.baseForegroundColor = .label
    button.tintColor = .label
    configuration.image = UIImage(systemName: "chevron.backward")
    configuration.cornerStyle = .capsule
    button.configuration = configuration
    button.accessibilityLabel = "Back to events"
    button.addAction(UIAction { [weak self] _ in self?.onSelect(["value": "back"]) }, for: .touchUpInside)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    button.frame = bounds
  }

  func updateMenu() {
    let selected = options.first { $0["value"] == value }?["label"] ?? "Choose"
    button.accessibilityLabel = "\(label): \(selected)"
    button.menu = UIMenu(title: label, children: options.compactMap { option -> UIAction? in
      guard let key = option["value"], let title = option["label"] else { return nil }
      let image = option["symbol"].flatMap { UIImage(systemName: $0) }
      return UIAction(title: title, image: image, state: key == value ? .on : .off) { [weak self] _ in
        self?.onSelect(["value": key])
      }
    })
  }
}

final class MaterialPanel: ExpoView {
  private let visualEffectView: UIVisualEffectView

  required init(appContext: AppContext? = nil) {
    if #available(iOS 26.0, *) {
      visualEffectView = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
    } else {
      visualEffectView = UIVisualEffectView(effect: UIBlurEffect(style: .systemUltraThinMaterial))
    }
    super.init(appContext: appContext)
    backgroundColor = .clear
    visualEffectView.frame = bounds
    visualEffectView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    visualEffectView.isUserInteractionEnabled = false
    addSubview(visualEffectView)
  }

  func setCornerRadius(_ radius: Double) {
    let clamped = max(0, CGFloat(radius))
    visualEffectView.layer.cornerRadius = clamped
    visualEffectView.layer.cornerCurve = .continuous
    visualEffectView.clipsToBounds = clamped > 0
  }
}

final class FadeMaskView: ExpoView {
  private let contentView = UIView()
  private let maskLayer = CAGradientLayer()
  var fadeHeight: CGFloat = 34 { didSet { updateMask() } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .clear
    contentView.backgroundColor = .clear
    maskLayer.colors = [UIColor.clear.cgColor, UIColor.clear.cgColor, UIColor.white.cgColor, UIColor.white.cgColor]
    maskLayer.startPoint = CGPoint(x: 0.5, y: 0)
    maskLayer.endPoint = CGPoint(x: 0.5, y: 1)
    // Apply the mask to a private child container so Fabric's RCTViewComponentView.invalidateLayer
    // (which clears self.layer.mask = nil) never strips the gradient mask.
    contentView.layer.mask = maskLayer
    addSubview(contentView)
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    contentView.insertSubview(childComponentView, at: index)
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    childComponentView.removeFromSuperview()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    contentView.frame = bounds
    maskLayer.frame = contentView.bounds
    updateMask()
    CATransaction.commit()
  }

  private func updateMask() {
    let h = bounds.height
    let stop = h > 0 ? min(0.55, Double(fadeHeight / h)) : 0.35
    let clearStop = h > 0 ? min(stop * 0.35, 24.0 / Double(h)) : 0.1
    maskLayer.locations = [0, NSNumber(value: clearStop), NSNumber(value: stop), 1]
  }
}
