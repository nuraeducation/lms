import XCTest

/// Uji menyeluruh di simulator: aplikasi membuka halaman Nura LMS (GitHub Pages) di dalam aplikasi.
final class NuraLMSUITests: XCTestCase {

    override func setUp() {
        continueAfterFailure = false
    }

    func testHalamanLmsTampilDiDalamAplikasi() {
        let app = XCUIApplication()
        app.launch()

        let web = app.webViews["web-lms"]
        XCTAssertTrue(web.waitForExistence(timeout: 30), "WebView tidak tampil")

        // Halaman masuk tampil (atau pesan dari LMS sendiri bila server Apps Script sedang tidak terjangkau).
        let masuk = web.buttons["Masuk"]
        let belumSiap = web.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Aplikasi belum siap'")).firstMatch
        let batas = Date().addingTimeInterval(60)
        while !masuk.exists && !belumSiap.exists && Date() < batas { _ = masuk.waitForExistence(timeout: 2) }

        let foto = XCTAttachment(screenshot: app.screenshot())
        foto.name = "halaman-masuk"
        foto.lifetime = .keepAlways
        add(foto)

        XCTAssertTrue(masuk.exists || belumSiap.exists, "Halaman LMS tidak termuat")
        XCTAssertFalse(app.buttons["coba-lagi"].exists, "Layar 'Tidak dapat terhubung' tampil")
        XCTAssertEqual(app.state, .runningForeground, "Aplikasi berpindah ke Safari")
        if masuk.exists {
            XCTAssertTrue(web.textFields.firstMatch.exists, "Kolom username tidak ada")
            XCTAssertTrue(web.secureTextFields.firstMatch.exists, "Kolom kata sandi tidak ada")
        }
    }
}
