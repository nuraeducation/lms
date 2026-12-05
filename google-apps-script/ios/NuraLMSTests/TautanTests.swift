import XCTest
@testable import NuraLMS

/// Sama dengan TautanTest.java di aplikasi Android.
final class TautanTests: XCTestCase {

    private let t = Tautan(webUrl: "https://nuraeducation.github.io/lms/")!

    private func cek(_ harapan: Tautan.Tujuan, _ url: String?, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(t.tentukan(url), harapan, url ?? "nil", file: file, line: line)
    }

    func testHalamanLmsDibukaDiDalamAplikasi() {
        cek(.dalam, "https://nuraeducation.github.io/lms/")
        cek(.dalam, "https://nuraeducation.github.io/lms")
        cek(.dalam, "https://nuraeducation.github.io/lms/#materi")
        cek(.dalam, "https://nuraeducation.github.io/lms/index.html?x=1")
        cek(.dalam, "https://NuraEducation.GitHub.io/lms/")
        cek(.dalam, "https://nuraeducation.github.io:443/lms/")
    }

    func testTautanLuarDibukaDiAplikasiLain() {
        cek(.luar, "https://drive.google.com/file/d/abc/view")
        cek(.luar, "https://drive.google.com/uc?export=download&id=abc")
        cek(.luar, "https://www.youtube.com/watch?v=abc")
        cek(.luar, "https://docs.google.com/spreadsheets/d/abc")
        cek(.luar, "https://fonnte.com")
        cek(.luar, "http://nuraeducation.github.io/lms/")
        cek(.luar, "mailto:admin@contoh.id")
        cek(.luar, "tel:081234567890")
        cek(.luar, "https://wa.me/6281234567890")
        cek(.luar, "https://contoh.com/ada spasi")
        cek(.luar, "https://nuraeducation.github.io/lms/ada spasi")
    }

    func testSitusLainDiHostYangSamaTidakDibukaDiDalam() {
        cek(.luar, "https://nuraeducation.github.io/")
        cek(.luar, "https://nuraeducation.github.io/lain/")
        cek(.luar, "https://nuraeducation.github.io/lmsx/")
        cek(.luar, "https://nuraeducation.github.io/lms/../lain/")
        cek(.luar, "https://nuraeducation.github.io/lms/%2e%2e/lain/")
        cek(.luar, "https://nuraeducation.github.io:8443/lms/")
        cek(.luar, "https://nuraeducation.github.io@contoh.com/lms/")
        cek(.luar, "https://nuraeducation.github.io.contoh.com/lms/")
    }

    func testSkemaBerbahayaAtauTakDikenalDiabaikan() {
        cek(.abaikan, "javascript:alert(1)")
        cek(.abaikan, "file:///private/var/a.txt")
        cek(.abaikan, "data:text/html,<b>x</b>")
        cek(.abaikan, "itms-services://?action=download-manifest&url=https://contoh.com/a.plist")
        cek(.abaikan, "about:blank")
        cek(.abaikan, "bukan url sama sekali")
        cek(.abaikan, nil)
    }

    func testDomainSendiriDanAlamatAkar() {
        let d = Tautan(webUrl: "https://lms.nuraeducation.id/", hostTambahan: "nuraeducation.github.io, ")!
        XCTAssertEqual(d.tentukan("https://lms.nuraeducation.id/"), .dalam)
        XCTAssertEqual(d.tentukan("https://lms.nuraeducation.id/apa/saja"), .dalam)
        XCTAssertEqual(d.tentukan("https://nuraeducation.github.io/lms/"), .dalam)
        XCTAssertEqual(d.tentukan("https://nuraeducation.id/"), .luar)
    }

    func testNormalisasiJalur() {
        XCTAssertEqual(Tautan.normalkan("/lms/./a/../b/"), "/lms/b/")
        XCTAssertEqual(Tautan.normalkan("/lms/.."), "/")
        XCTAssertEqual(Tautan.normalkan("/"), "/")
        XCTAssertNil(Tautan.normalkan("/../lms/"))
    }

    func testKonfigurasiDariInfoPlist() {
        XCTAssertEqual(Konfigurasi.muat(["NuraWebURL": "https://lms.nuraeducation.id"]).alamat.absoluteString, "https://lms.nuraeducation.id/")
        XCTAssertEqual(Konfigurasi.muat(["NuraWebURL": "https://lms.nuraeducation.id/", "NuraHostTambahan": "contoh.id"]).tautan.tentukan("https://contoh.id/x"), .dalam)
        // Kosong atau tidak sah: kembali ke alamat bawaan.
        for salah in ["", "http://contoh.com/", "javascript:alert(1)", "https://contoh.com/ada spasi/"] {
            XCTAssertEqual(Konfigurasi.muat(["NuraWebURL": salah]).alamat.absoluteString, Konfigurasi.alamatBawaan, salah)
        }
        XCTAssertNil(Tautan(webUrl: "http://contoh.com/"))
    }
}
