package id.nuraeducation.lms;

import java.net.URI;
import java.net.URISyntaxException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * Aturan pemeriksaan notifikasi di latar belakang. Tidak memakai API Android agar dapat diuji di JVM
 * (lihat NotifikasiTest). Pemeriksaannya sendiri ada di {@link LayananNotifikasi}.
 */
final class Notifikasi {

    private Notifikasi() {}

    /**
     * Kanal notifikasi (Android 8+). Keduanya berbunyi, bergetar, dan muncul di atas layar. Setelan kanal tidak dapat
     * diubah aplikasi setelah dibuat, jadi kanal lama "pesan" (v1.6–1.10.0, tanpa muncul di atas layar) diganti.
     */
    static final String KANAL_PESAN = "pesan_berbunyi";
    static final String KANAL_PENGINGAT = "pengingat_les";
    static final String KANAL_LAMA = "pesan";
    /** Pola getar: jeda, getar, jeda, getar (milidetik). Pengingat les sedikit lebih panjang. */
    static final long[] GETAR_PESAN = {0, 200, 120, 200};
    static final long[] GETAR_PENGINGAT = {0, 300, 150, 300, 150, 500};

    /** Pengingat les memakai kanalnya sendiri agar nadanya dapat diatur terpisah di Setelan HP. */
    static String kanalUntuk(String jenis) {
        return "PENGINGAT".equals(jenis) ? KANAL_PENGINGAT : KANAL_PESAN;
    }

    static long[] getarUntuk(String jenis) {
        return "PENGINGAT".equals(jenis) ? GETAR_PENGINGAT : GETAR_PESAN;
    }

    /** Sama dengan POLA_GAS di tools/build-pages.mjs: hanya URL /exec aplikasi web Apps Script. */
    private static final Pattern API = Pattern.compile("^https://script\\.google\\.com/(?:a/macros/[A-Za-z0-9.-]+|macros)/s/[A-Za-z0-9_-]{20,}/exec$");
    /** Token sesi dari server (tokenBaru_ di src/01_Util.js): heksadesimal panjang. */
    private static final Pattern TOKEN = Pattern.compile("^[A-Za-z0-9]{32,128}$");
    /** Waktu ISO UTC dari Date.toISOString(), mis. 2026-12-11T12:00:00.000Z. */
    private static final Pattern WAKTU = Pattern.compile("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,3})?Z$");

    static boolean alamatApiSah(String url) {
        return url != null && API.matcher(url).matches();
    }

    static boolean tokenSah(String token) {
        return token != null && TOKEN.matcher(token).matches();
    }

    static boolean waktuSah(String waktu) {
        return waktu != null && WAKTU.matcher(waktu).matches();
    }

    /**
     * Apps Script menjawab POST dengan pengalihan ke script.googleusercontent.com (tempat jawaban JSON diambil).
     * Pengalihan ke alamat lain ditolak.
     */
    static boolean alihanSah(String url) {
        if (url == null) return false;
        try {
            URI u = new URI(url);
            return "https".equalsIgnoreCase(u.getScheme())
                    && "script.googleusercontent.com".equalsIgnoreCase(u.getHost())
                    && (u.getPort() == -1 || u.getPort() == 443)
                    && u.getRawUserInfo() == null;
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /**
     * Isi permintaan aksi notif.ringkas (format sama dengan tampilan web: {action, token, payload}).
     * Token dan waktu sudah dipastikan polanya, jadi tidak ada karakter yang perlu di-escape.
     */
    static String badanPermintaan(String token, String sejak) {
        if (!tokenSah(token)) throw new IllegalArgumentException("Token tidak sah");
        String payload = waktuSah(sejak) ? "{\"sejak\":\"" + sejak + "\"}" : "{}";
        return "{\"action\":\"notif.ringkas\",\"token\":\"" + token + "\",\"payload\":" + payload + "}";
    }

    /** ID notifikasi Android yang tetap untuk satu id notifikasi server (positif, bukan 0). */
    static int idTampil(String id) {
        int h = (id == null ? 0 : id.hashCode()) & 0x7fffffff;
        return h == 0 ? 1 : h;
    }

    /** Waktu ISO dari server dalam milidetik; 0 bila tidak terbaca. */
    static long milidetik(String iso) {
        if (!waktuSah(iso)) return 0;
        String s = iso.contains(".") ? iso : iso.replace("Z", ".000Z");
        String[] bagian = s.split("\\.");
        String pecahan = (bagian[1].replace("Z", "") + "00").substring(0, 3);
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        f.setLenient(false);
        try {
            return f.parse(bagian[0] + "." + pecahan + "Z").getTime();
        } catch (ParseException e) {
            return 0;
        }
    }
}
