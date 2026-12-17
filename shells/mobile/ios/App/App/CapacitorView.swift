import SwiftUI
import UIKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The web app's window, with the phone's own tab bar floating over the bottom of it.
///
/// The bar is a system `UITabBar`, so it is drawn the way the phone draws every tab bar: Liquid
/// Glass where the system has it, and whatever the owner chose in Settings (tinted glass, reduced
/// transparency, increased contrast, larger text) without any work here. The web app says which
/// tabs to show and which is lit (see `TabBarPlugin`), and is told when one is tapped.
final class AppViewController: CAPBridgeViewController, UITabBarDelegate {
    private let tabBar = UITabBar()
    private var ids: [String] = []
    /// Called with the id of a tab the owner tapped.
    var onSelect: ((String) -> Void)?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TabBarPlugin(controller: self))
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        tabBar.delegate = self
        tabBar.isHidden = true
        // The app's yellow marks the tab in view.
        tabBar.tintColor = UIColor(red: 0xDF / 255, green: 0xFF / 255, blue: 0x22 / 255, alpha: 1)
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(tabBar)
        NSLayoutConstraint.activate([
            tabBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tabBar.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    /// Shows these tabs with one lit, or hides the bar. Returns how much of the screen's bottom
    /// edge the bar covers above the safe area, so the page can keep its last line clear of it.
    func showTabs(_ tabs: [(id: String, title: String, symbol: String)], selected: String?, hidden: Bool) -> CGFloat {
        if tabs.map(\.id) != ids || tabBar.items?.map({ $0.title ?? "" }) != tabs.map(\.title) {
            ids = tabs.map(\.id)
            tabBar.setItems(tabs.enumerated().map { index, tab in
                let item = UITabBarItem(title: tab.title, image: UIImage(systemName: tab.symbol), selectedImage: UIImage(systemName: tab.symbol + ".fill") ?? UIImage(systemName: tab.symbol))
                item.tag = index
                return item
            }, animated: false)
        }
        tabBar.selectedItem = selected.flatMap { ids.firstIndex(of: $0) }.flatMap { tabBar.items?[$0] }
        let hide = hidden || tabs.isEmpty
        if hide != tabBar.isHidden {
            if !hide { tabBar.isHidden = false }
            UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.2, animations: { self.tabBar.alpha = hide ? 0 : 1 }, completion: { _ in self.tabBar.isHidden = hide })
        }
        view.layoutIfNeeded()
        return max(0, tabBar.frame.height - view.safeAreaInsets.bottom)
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard ids.indices.contains(item.tag) else { return }
        onSelect?(ids[item.tag])
    }
}

/// What the page calls to drive the tab bar: `show` with the tabs and the one in view, and a
/// `select` event back when the owner taps one.
@objc(TabBarPlugin)
final class TabBarPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TabBarPlugin"
    let jsName = "TabBar"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise)]
    private weak var controller: AppViewController?

    init(controller: AppViewController) {
        self.controller = controller
        super.init()
        controller.onSelect = { [weak self] id in self?.notifyListeners("select", data: ["id": id]) }
    }

    @objc func show(_ call: CAPPluginCall) {
        let tabs = (call.getArray("tabs") ?? []).compactMap { $0 as? [String: Any] }.compactMap { tab -> (id: String, title: String, symbol: String)? in
            guard let id = tab["id"] as? String, let title = tab["title"] as? String, let symbol = tab["symbol"] as? String else { return nil }
            return (id, title, symbol)
        }
        let selected = call.getString("selected")
        let hidden = call.getBool("hidden") ?? false
        DispatchQueue.main.async {
            let room = self.controller?.showTabs(tabs, selected: selected, hidden: hidden) ?? 0
            call.resolve(["room": Double(room)])
        }
    }
}
