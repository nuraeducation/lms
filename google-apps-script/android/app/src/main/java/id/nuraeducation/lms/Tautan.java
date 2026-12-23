package id.nuraeducation.lms;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Aturan tautan: halaman LMS dibuka di dalam aplikasi; tautan lain (Google Drive, YouTube, unduhan, situs luar)
 * dibuka di aplikasi lain; skema yang tidak dikenal (intent:, file:, javascript:, dll.) diabaikan.
 * Kelas Java murni (tanpa API Android) agar dapat diuji dengan tes unit biasa.
 */
final class Tautan {

    /** HP: tautan nurahp://… dari halaman LMS untuk membuka pengaturan notifikasi HP (lihat Notifikasi#aksiHp). */
    enum Tujuan { DALAM, LUAR, HP, ABAIKAN }

    private final String host;
    private final String awalanJalur;
    private final List<String> hostTambahan = new ArrayList<>();

    /**
     * @param webUrl       alamat tampilan LMS, mis. https://nuraeducation.github.io/lms/
     * @param hostTambahan host lain (dipisah koma) yang juga dibuka di dalam aplikasi, mis. domain sendiri
     */
    Tautan(String webUrl, String hostTambahan) {
        URI u = URI.create(webUrl);
        this.host = u.getHost().toLowerCase(Locale.ROOT);
        String jalur = u.getPath() == null || u.getPath().isEmpty() ? "/" : u.getPath();
        this.awalanJalur = jalur.endsWith("/") ? jalur : jalur + "/";
        if (hostTambahan != null) {
            for (String h : hostTambahan.split(",")) {
                String t = h.trim().toLowerCase(Locale.ROOT);
                if (!t.isEmpty()) this.hostTambahan.add(t);
            }
        }
    }

    Tujuan tentukan(String url) {
        if (url == null) return Tujuan.ABAIKAN;
        URI u;
        try {
            u = new URI(url.trim());
        } catch (URISyntaxException e) {
            // Tautan web yang tidak dapat diurai tidak pernah dibuka di dalam aplikasi; biarkan browser menanganinya.
            String kecil = url.trim().toLowerCase(Locale.ROOT);
            return kecil.startsWith("https://") || kecil.startsWith("http://") ? Tujuan.LUAR : Tujuan.ABAIKAN;
        }
        String skema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        switch (skema) {
            case "https":
                return halamanSendiri(u) ? Tujuan.DALAM : Tujuan.LUAR;
            case "http":
                return Notifikasi.alamatUji(u.toString()) ? Tujuan.DALAM : Tujuan.LUAR;
            case "mailto":
            case "tel":
            case "sms":
            case "whatsapp":
                return Tujuan.LUAR;
            case "nurahp":
                return Tujuan.HP;
            default:
                return Tujuan.ABAIKAN;
        }
    }

    private boolean halamanSendiri(URI u) {
        String h = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        if (hostTambahan.contains(h)) return true;
        if (!h.equals(host)) return false;
        if (u.getPort() != -1 && u.getPort() != 443) return false;
        // Jalur dinormalkan seperti browser ("/lms/../lain/" → "/lain/") agar halaman lain di host yang sama
        // (mis. situs GitHub Pages milik repositori lain) tidak ikut terbuka di dalam aplikasi.
        String jalur = u.getPath() == null || u.getPath().isEmpty() ? "/" : u.getPath();
        String normal;
        try {
            normal = new URI(null, null, jalur, null).normalize().getPath();
        } catch (URISyntaxException e) {
            return false;
        }
        if (normal == null || normal.startsWith("/..")) return false;
        return normal.startsWith(awalanJalur) || (normal + "/").equals(awalanJalur);
    }
}
