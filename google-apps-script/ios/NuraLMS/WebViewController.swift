import UIKit
import WebKit

/// Layar utama aplikasi iPhone Nura LMS: membuka tampilan web Nura LMS (GitHub Pages) di WKWebView.
/// Server & data tetap di Google Apps Script; aplikasi hanya menyimpan sesi login di penyimpanan WebView.
final class WebViewController: UIViewController {

    private let konfigurasi = Konfigurasi.muat()
    private var web: WKWebView!
    private let progres = UIProgressView(progressViewStyle: .bar)
    private let panelOffline = UIView()
    private var amatiProgres: NSKeyValueObservation?

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Warna.latar
        siapkanWeb()
        siapkanProgres()
        siapkanPanelOffline()
        web.load(URLRequest(url: konfigurasi.alamat))
    }

    // MARK: - WebView

    private func siapkanWeb() {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default() // sesi login (localStorage) tetap tersimpan
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = [] // bunyi notifikasi baru di halaman LMS tanpa perlu diketuk dulu
        // Penanda agar halaman web tahu sedang dibuka dari aplikasi (mis. menyembunyikan tombol "Pasang di iPhone").
        c.applicationNameForUserAgent = "Mobile/15E148 NuraLMS-iOS/\(Konfigurasi.versi)"

        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true // geser dari tepi kiri untuk kembali
        web.isOpaque = false
        web.backgroundColor = Warna.latar
        web.accessibilityIdentifier = "web-lms"
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif

        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    private func siapkanProgres() {
        progres.progressTintColor = Warna.merek
        progres.trackTintColor = .clear
        progres.isHidden = true
        progres.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(progres)
        NSLayoutConstraint.activate([
            progres.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progres.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progres.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        amatiProgres = web.observe(\.estimatedProgress, options: [.new]) { [weak self] web, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.progres.setProgress(Float(web.estimatedProgress), animated: true)
                self.progres.isHidden = web.estimatedProgress >= 1
            }
        }
    }

    /// Membuka tautan di aplikasi lain (Safari, Google Drive, YouTube, WhatsApp, Telepon, ...).
    private func bukaDiLuar(_ url: URL) {
        guard konfigurasi.tautan.tentukan(url.absoluteString) == .luar else { return }
        UIApplication.shared.open(url) { [weak self] berhasil in
            if !berhasil { self?.pesan("Tidak ada aplikasi untuk membuka tautan ini.") }
        }
    }

    /// Navigasi ke `url`: halaman LMS dimuat di sini, tautan lain dibuka di aplikasinya.
    private func arahkan(_ url: URL) {
        switch konfigurasi.tautan.tentukan(url.absoluteString) {
        case .dalam: web.load(URLRequest(url: url))
        case .luar: bukaDiLuar(url)
        case .abaikan: break
        }
    }

    private func pesan(_ teks: String) {
        guard presentedViewController == nil else { return }
        let a = UIAlertController(title: nil, message: teks, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        present(a, animated: true)
    }

    // MARK: - Tidak ada koneksi

    private func siapkanPanelOffline() {
        let logo = UIImageView(image: UIImage(named: "Logo"))
        logo.contentMode = .scaleAspectFit
        logo.isAccessibilityElement = false
        logo.translatesAutoresizingMaskIntoConstraints = false
        logo.widthAnchor.constraint(equalToConstant: 150).isActive = true
        logo.heightAnchor.constraint(equalTo: logo.widthAnchor, multiplier: 155.0 / 150.0).isActive = true

        let judul = UILabel()
        judul.text = "Tidak dapat terhubung"
        judul.font = .systemFont(ofSize: 20, weight: .bold)
        judul.textColor = Warna.teks
        judul.textAlignment = .center
        judul.numberOfLines = 0

        let keterangan = UILabel()
        keterangan.text = "Periksa data seluler atau Wi-Fi, lalu coba lagi."
        keterangan.font = .systemFont(ofSize: 15)
        keterangan.textColor = Warna.redup
        keterangan.textAlignment = .center
        keterangan.numberOfLines = 0

        var gaya = UIButton.Configuration.filled()
        gaya.title = "Coba lagi"
        gaya.baseBackgroundColor = Warna.merek
        gaya.baseForegroundColor = .white
        gaya.cornerStyle = .medium
        gaya.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 36, bottom: 12, trailing: 36)
        let tombol = UIButton(configuration: gaya, primaryAction: UIAction { [weak self] _ in self?.cobaLagi() })
        tombol.accessibilityIdentifier = "coba-lagi"

        let susunan = UIStackView(arrangedSubviews: [logo, judul, keterangan, tombol])
        susunan.axis = .vertical
        susunan.alignment = .center
        susunan.spacing = 10
        susunan.setCustomSpacing(24, after: logo)
        susunan.setCustomSpacing(24, after: keterangan)
        susunan.translatesAutoresizingMaskIntoConstraints = false

        panelOffline.backgroundColor = Warna.latar
        panelOffline.isHidden = true
        panelOffline.translatesAutoresizingMaskIntoConstraints = false
        panelOffline.addSubview(susunan)
        view.addSubview(panelOffline)
        NSLayoutConstraint.activate([
            panelOffline.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            panelOffline.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            panelOffline.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            panelOffline.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            susunan.centerXAnchor.constraint(equalTo: panelOffline.centerXAnchor),
            susunan.centerYAnchor.constraint(equalTo: panelOffline.safeAreaLayoutGuide.centerYAnchor),
            susunan.leadingAnchor.constraint(greaterThanOrEqualTo: panelOffline.leadingAnchor, constant: 32),
            susunan.trailingAnchor.constraint(lessThanOrEqualTo: panelOffline.trailingAnchor, constant: -32),
        ])
    }

    private func cobaLagi() {
        panelOffline.isHidden = true
        if let url = web.url, konfigurasi.tautan.tentukan(url.absoluteString) == .dalam {
            web.reload()
        } else {
            web.load(URLRequest(url: konfigurasi.alamat))
        }
    }
}

// MARK: - Navigasi

extension WebViewController: WKNavigationDelegate {

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        guard let bingkai = action.targetFrame else {
            // target="_blank" (lampiran Drive, YouTube, dll.)
            arahkan(url)
            return decisionHandler(.cancel)
        }
        if !bingkai.isMainFrame { return decisionHandler(.allow) } // iframe pratinjau Drive/YouTube tetap di halaman
        switch konfigurasi.tautan.tentukan(url.absoluteString) {
        case .dalam:
            decisionHandler(.allow)
        case .luar:
            bukaDiLuar(url)
            decisionHandler(.cancel)
        case .abaikan:
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        progres.isHidden = false
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        panelOffline.isHidden = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        // Dibatalkan sendiri (tautan luar, navigasi baru) bukan masalah koneksi.
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && e.code == 102 { return } // frame load interrupted by policy change
        progres.isHidden = true
        panelOffline.isHidden = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // Mesin web berhenti (mis. memori HP penuh): muat ulang alih-alih menampilkan layar kosong.
        if webView.url == nil { webView.load(URLRequest(url: konfigurasi.alamat)) } else { webView.reload() }
    }
}

// MARK: - Jendela baru & dialog JavaScript

extension WebViewController: WKUIDelegate {

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { arahkan(url) } // window.open(...)
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard presentedViewController == nil else { return completionHandler() }
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard presentedViewController == nil else { return completionHandler(false) }
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Batal", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }
}

/// Warna yang sama dengan tampilan web (src/Styles.html).
enum Warna {
    static let merek = UIColor(red: 0x14 / 255, green: 0x6D / 255, blue: 0x5E / 255, alpha: 1)
    static let teks = UIColor(red: 0x1E / 255, green: 0x29 / 255, blue: 0x3B / 255, alpha: 1)
    static let redup = UIColor(red: 0x64 / 255, green: 0x74 / 255, blue: 0x8B / 255, alpha: 1)
    static let latar = UIColor.white
}
