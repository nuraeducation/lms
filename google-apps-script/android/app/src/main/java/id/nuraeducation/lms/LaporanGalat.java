package id.nuraeducation.lms;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Menyusun laporan singkat saat aplikasi tertutup sendiri, untuk ditampilkan ke pengguna pada pembukaan berikutnya
 * (lalu dikirim sebagai tangkapan layar ke pengelola). Kelas Java murni agar dapat diuji dengan tes unit biasa.
 * Laporan hanya berisi jenis galat & jejak kode, tanpa token sesi atau isi halaman.
 */
final class LaporanGalat {

    static final int MAKS_BARIS = 25;
    static final int MAKS_HURUF = 5000;

    private LaporanGalat() {}

    /**
     * @param perangkat keterangan HP & versi (mis. "Android 15 (API 35) · Xiaomi 2312 · WebView 131")
     * @param tempat    tempat galat terjadi (mis. nama thread)
     */
    static String susun(String perangkat, String tempat, Throwable e, long waktuMs) {
        SimpleDateFormat f = new SimpleDateFormat("d MMM yyyy HH:mm", new Locale("id", "ID"));
        f.setTimeZone(TimeZone.getTimeZone("Asia/Jakarta"));
        StringBuilder b = new StringBuilder();
        b.append(f.format(new Date(waktuMs))).append(" WIB");
        if (tempat != null && !tempat.isEmpty()) b.append(" · ").append(tempat);
        b.append('\n');
        if (perangkat != null && !perangkat.isEmpty()) b.append(perangkat).append('\n');
        b.append(jejak(e, MAKS_BARIS));
        return potong(b.toString(), MAKS_HURUF);
    }

    /** Jenis & pesan galat beserta penyebabnya, masing-masing dengan beberapa baris jejak kode. */
    static String jejak(Throwable e, int maksBaris) {
        if (e == null) return "(tanpa keterangan)";
        StringBuilder b = new StringBuilder();
        int baris = 0;
        Throwable t = e;
        for (int lapis = 0; t != null && lapis < 6 && baris < maksBaris; lapis++) {
            if (lapis > 0) b.append("Penyebab: ");
            b.append(ringkas(t)).append('\n');
            baris++;
            StackTraceElement[] jalur = t.getStackTrace();
            int per = lapis == 0 ? 8 : 5;
            for (int i = 0; i < jalur.length && i < per && baris < maksBaris; i++, baris++) {
                b.append("  di ").append(jalur[i]).append('\n');
            }
            t = t.getCause() == t ? null : t.getCause();
        }
        return b.toString().trim();
    }

    /** "jenis.Galat: pesan" (pesan dibatasi agar laporan tetap ringkas). */
    static String ringkas(Throwable t) {
        if (t == null) return "";
        String pesan = t.getMessage();
        String jenis = t.getClass().getName();
        return pesan == null || pesan.isEmpty() ? jenis : jenis + ": " + potong(pesan.replace('\n', ' '), 300);
    }

    static String potong(String s, int maks) {
        if (s == null) return "";
        return s.length() <= maks ? s : s.substring(0, maks - 1) + "…";
    }
}
