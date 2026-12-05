import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        true
    }
}

/// Satu jendela berisi tampilan LMS (konfigurasi adegan ada di Info.plist).
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let adegan = scene as? UIWindowScene else { return }
        let jendela = UIWindow(windowScene: adegan)
        jendela.rootViewController = WebViewController()
        jendela.makeKeyAndVisible()
        window = jendela
    }
}
