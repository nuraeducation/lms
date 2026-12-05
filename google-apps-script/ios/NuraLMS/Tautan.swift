import Foundation

/// Aturan tautan (sama dengan Tautan.java di aplikasi Android): halaman LMS dibuka di dalam aplikasi; tautan lain
/// (Google Drive, YouTube, WhatsApp, situs luar) dibuka di aplikasi lain; skema yang tidak dikenal diabaikan.
/// Hanya memakai Foundation agar dapat diuji tanpa simulator.
struct Tautan {

    enum Tujuan: Equatable { case dalam, luar, abaikan }

    let host: String
    let awalanJalur: String
    let hostTambahan: Set<String>

    /// - Parameters:
    ///   - webUrl: alamat tampilan LMS, mis. https://nuraeducation.github.io/lms/
    ///   - hostTambahan: host lain (dipisah koma) yang juga dibuka di dalam aplikasi, mis. domain sendiri
    init?(webUrl: String, hostTambahan: String = "") {
        guard Tautan.sahUntukDiurai(webUrl), let k = URLComponents(string: webUrl), k.scheme?.lowercased() == "https",
              let h = k.host, !h.isEmpty else { return nil }
        host = h.lowercased()
        let jalur = k.path.isEmpty ? "/" : k.path
        awalanJalur = jalur.hasSuffix("/") ? jalur : jalur + "/"
        self.hostTambahan = Set(hostTambahan.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces).lowercased() }
            .filter { !$0.isEmpty })
    }

    func tentukan(_ url: String?) -> Tujuan {
        guard let url = url?.trimmingCharacters(in: .whitespacesAndNewlines), !url.isEmpty else { return .abaikan }
        guard Tautan.sahUntukDiurai(url), let k = URLComponents(string: url), let skema = k.scheme?.lowercased() else {
            // Tautan web yang tidak dapat diurai tidak pernah dibuka di dalam aplikasi; biarkan Safari menanganinya.
            let kecil = url.lowercased()
            return kecil.hasPrefix("https://") || kecil.hasPrefix("http://") ? .luar : .abaikan
        }
        switch skema {
        case "https":
            return halamanSendiri(k) ? .dalam : .luar
        case "http", "mailto", "tel", "sms", "whatsapp":
            return .luar
        default:
            return .abaikan
        }
    }

    private func halamanSendiri(_ k: URLComponents) -> Bool {
        guard let h = k.host?.lowercased(), !h.isEmpty else { return false }
        if hostTambahan.contains(h) { return true }
        guard h == host else { return false }
        if let port = k.port, port != 443 { return false }
        // Jalur (sudah didekode) dinormalkan seperti browser ("/lms/../lain/" → "/lain/") agar halaman lain di host
        // yang sama (mis. situs GitHub Pages milik repositori lain) tidak ikut terbuka di dalam aplikasi.
        guard let normal = Tautan.normalkan(k.path.isEmpty ? "/" : k.path) else { return false }
        return normal.hasPrefix(awalanJalur) || normal + "/" == awalanJalur
    }

    /// Menghapus segmen "." dan ".." (RFC 3986); nil bila ".." melewati akar.
    static func normalkan(_ jalur: String) -> String? {
        var hasil: [Substring] = []
        let bagian = jalur.split(separator: "/", omittingEmptySubsequences: false).dropFirst()
        for (i, b) in bagian.enumerated() {
            let terakhir = i == bagian.count - 1
            switch b {
            case ".":
                if terakhir { hasil.append("") }
            case "..":
                if hasil.isEmpty { return nil }
                hasil.removeLast()
                if terakhir { hasil.append("") }
            default:
                hasil.append(b)
            }
        }
        return "/" + hasil.joined(separator: "/")
    }

    /// Hanya karakter URL yang sah (RFC 3986). Spasi, tanda kutip, "<", ">", dll. dianggap tidak dapat diurai,
    /// sama seperti java.net.URI, dan tidak bergantung pada versi Foundation yang memperbaiki URL secara otomatis.
    private static let karakterSah = CharacterSet(charactersIn:
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#[]@!$&'()*+,;=%")

    static func sahUntukDiurai(_ url: String) -> Bool {
        url.unicodeScalars.allSatisfy { karakterSah.contains($0) }
    }
}

/// Pengaturan dari Info.plist (diisi dari pengaturan build NURA_WEB_URL & NURA_HOST_TAMBAHAN).
struct Konfigurasi {
    static let alamatBawaan = "https://nuraeducation.github.io/lms/"

    let alamat: URL
    let tautan: Tautan

    static func muat(_ info: [String: Any] = Bundle.main.infoDictionary ?? [:]) -> Konfigurasi {
        var teks = ((info["NuraWebURL"] as? String) ?? "").trimmingCharacters(in: .whitespaces)
        if !teks.isEmpty && !teks.hasSuffix("/") { teks += "/" }
        let tambahan = (info["NuraHostTambahan"] as? String) ?? ""
        if let t = Tautan(webUrl: teks, hostTambahan: tambahan), let u = URL(string: teks), t.tentukan(teks) == .dalam {
            return Konfigurasi(alamat: u, tautan: t)
        }
        return Konfigurasi(alamat: URL(string: alamatBawaan)!, tautan: Tautan(webUrl: alamatBawaan, hostTambahan: tambahan)!)
    }

    /// Versi aplikasi, mis. "1.0.0", untuk penanda di User-Agent.
    static var versi: String {
        (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1.0"
    }
}
