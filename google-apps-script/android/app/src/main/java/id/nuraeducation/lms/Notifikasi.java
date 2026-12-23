package id.nuraeducation.lms;

import java.net.URI;
import java.net.URISyntaxException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.List;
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
    /** Kanal senyap untuk notifikasi kecil layanan "Pemantau pesan" (PemantauPesan). */
    static final String KANAL_PEMANTAU = "pemantau";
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
        return url != null && (API.matcher(url).matches() || alamatUji(url) && url.endsWith("/exec"));
    }

    /** Hanya build "uji" (uji otomatis di emulator): server di komputer yang menjalankan emulator. Selalu false di rilis. */
    static boolean alamatUji(String url) {
        return !BuildConfig.UJI_LOKAL.isEmpty() && url.startsWith(BuildConfig.UJI_LOKAL + "/");
    }

    static boolean tokenSah(String token) {
        return token != null && TOKEN.matcher(token).matches();
    }

    /** Keadaan login menurut halaman LMS yang dibuka di aplikasi (lihat JS_SESI di MainActivity). */
    enum Sesi { BELUM_TERBACA, MASUK, HABIS, KELUAR }

    /**
     * Tanpa alamat server, halamannya baru mulai dimuat (konfigurasinya belum dijalankan) atau bukan halaman LMS (mis.
     * halaman galat GitHub). Itu bukan tanda pengguna keluar dari akun: catatan yang tersimpan tidak boleh diubah.
     * @param habis sesi login berakhir sendiri, bukan karena pengguna menekan Keluar
     */
    static Sesi keadaanSesi(String token, String api, boolean habis) {
        if (!alamatApiSah(api)) return Sesi.BELUM_TERBACA;
        if (tokenSah(token)) return Sesi.MASUK;
        return habis ? Sesi.HABIS : Sesi.KELUAR;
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

    // ------------------------------------------------------------------ Pengaturan HP (lihat PengaturHp)

    /**
     * Aksi yang boleh diminta halaman LMS lewat tautan nurahp://&lt;aksi&gt;: izin notifikasi, nada kanal, bebas
     * pembatasan baterai, "Mulai otomatis" (HP merek tertentu), notifikasi percobaan, uji saat aplikasi ditutup,
     * pemantau pesan (nyala/mati), izin alarm tepat waktu, data latar belakang, serta notifikasi langsung (push:
     * daftarkan lagi, uji-push: kirim pesan uji lewat server).
     */
    static final List<String> AKSI_HP = Arrays.asList("izin", "bunyi", "latar", "otomatis", "coba", "uji",
            "pantau-nyala", "pantau-mati", "alarm", "data", "laporan", "rincian", "volume", "push", "uji-push");
    private static final String SKEMA_HP = "nurahp://";

    /** "nurahp://latar" → "latar"; tautan lain atau aksi tak dikenal → null. */
    static String aksiHp(String url) {
        if (url == null) return null;
        String s = url.trim();
        if (s.length() <= SKEMA_HP.length() || !s.regionMatches(true, 0, SKEMA_HP, 0, SKEMA_HP.length())) return null;
        String aksi = s.substring(SKEMA_HP.length()).toLowerCase(Locale.ROOT);
        if (aksi.endsWith("/")) aksi = aksi.substring(0, aksi.length() - 1);
        return AKSI_HP.contains(aksi) ? aksi : null;
    }

    /**
     * Halaman "Mulai otomatis" (Autostart) bawaan beberapa merek HP, berupa {paket, kelas}. Tanpa izin di halaman ini,
     * HP merek tersebut menghentikan pemeriksaan pesan begitu aplikasi ditutup. Urutan = yang dicoba lebih dulu.
     * Setiap paket juga harus tercantum di &lt;queries&gt; AndroidManifest.xml (Android 11+).
     */
    static String[][] halamanMulaiOtomatis(String pabrikan) {
        switch (pabrikan == null ? "" : pabrikan.trim().toLowerCase(Locale.ROOT)) {
            case "xiaomi":
            case "redmi":
            case "poco":
                return new String[][] {
                    {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
                };
            case "oppo":
            case "realme":
            case "oneplus":
                return new String[][] {
                    {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                    {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
                    {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
                    {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
                };
            case "vivo":
            case "iqoo":
                return new String[][] {
                    {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                    {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                    {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
                };
            case "huawei":
            case "honor":
                return new String[][] {
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"},
                };
            case "asus":
                return new String[][] {
                    {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
                    {"com.asus.mobilemanager", "com.asus.mobilemanager.entry.FunctionActivity"},
                };
            case "infinix":
            case "tecno":
            case "itel":
                return new String[][] {
                    {"com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity"},
                };
            case "letv":
            case "leeco":
                return new String[][] {
                    {"com.letv.android.letvsafe", "com.letv.android.letvsafe.AutobootManageActivity"},
                };
            default:
                return new String[0][];
        }
    }

    /** Nama merek untuk keterangan di layar: "XIAOMI" → "Xiaomi", "oneplus" → "OnePlus". */
    static String namaMerek(String pabrikan) {
        String p = pabrikan == null ? "" : pabrikan.trim().toLowerCase(Locale.ROOT);
        switch (p) {
            case "oneplus":
                return "OnePlus";
            case "iqoo":
                return "iQOO";
            case "poco":
                return "POCO";
            case "":
                return "";
            default:
                return Character.toUpperCase(p.charAt(0)) + p.substring(1);
        }
    }

    /**
     * Pemicu pemeriksaan (alarm ±10 menit & JobScheduler ±15 menit) dapat berbunyi berdekatan: cukup satu pemeriksaan
     * dalam jeda ini. Jam HP yang dimundurkan (kini &lt; lalu) dianggap perlu diperiksa.
     */
    static boolean perluPeriksa(long kini, long lalu, long jedaMin) {
        return lalu <= 0 || kini < lalu || kini - lalu >= jedaMin;
    }

    /** "Xiaomi", "Redmi Note 12", 34, "14" → "Xiaomi Redmi Note 12 · Android 14 (API 34)". */
    static String perangkat(String merek, String model, int api, String rilis) {
        String m = merek == null ? "" : merek.trim();
        String t = model == null ? "" : model.trim();
        String nama = namaMerek(m);
        String hp = t.toLowerCase(Locale.ROOT).startsWith(m.toLowerCase(Locale.ROOT)) && !m.isEmpty() ? t : (nama + " " + t).trim();
        return (hp.isEmpty() ? "HP Android" : hp) + " · Android " + (rilis == null || rilis.isEmpty() ? "?" : rilis) + " (API " + api + ")";
    }

    // ------------------------------------------------------------------ Riwayat & laporan notifikasi

    /**
     * Tambahkan satu kejadian ke riwayat (baris "milidetik&lt;TAB&gt;isi"), simpan paling banyak {@code maks} baris
     * terakhir. Teks tanpa ganti baris/tab agar setiap kejadian tetap satu baris.
     */
    static String tambahRiwayat(String lama, long waktu, String isi, int maks) {
        String baris = waktu + "\t" + (isi == null ? "" : isi.replace('\n', ' ').replace('\t', ' ').replace('\r', ' '));
        String[] ada = lama == null || lama.isEmpty() ? new String[0] : lama.split("\n");
        int mulai = Math.max(0, ada.length + 1 - maks);
        StringBuilder b = new StringBuilder();
        for (int i = mulai; i < ada.length; i++) b.append(ada[i]).append('\n');
        return b.append(baris).toString();
    }

    /** Riwayat untuk laporan: satu baris per kejadian, "18/12 10:02:05  isi" (zona waktu HP). */
    static String tampilRiwayat(String riwayat, TimeZone zona) {
        if (riwayat == null || riwayat.isEmpty()) return "  (belum ada)";
        SimpleDateFormat f = new SimpleDateFormat("dd/MM HH:mm:ss", Locale.ROOT);
        f.setTimeZone(zona);
        StringBuilder b = new StringBuilder();
        for (String baris : riwayat.split("\n")) {
            int tab = baris.indexOf('\t');
            if (tab <= 0) continue;
            long waktu;
            try {
                waktu = Long.parseLong(baris.substring(0, tab));
            } catch (NumberFormatException e) {
                continue;
            }
            if (b.length() > 0) b.append('\n');
            b.append("  ").append(f.format(waktu)).append("  ").append(baris.substring(tab + 1));
        }
        return b.length() == 0 ? "  (belum ada)" : b.toString();
    }

    /** Laporan tanpa alamat situs/server (mis. dari pesan galat jaringan): diganti "[alamat]". */
    static String tanpaAlamat(String teks) {
        return teks == null ? "" : teks.replaceAll("(?i)\\b(https?|wss?)://[^\\s\"'<>]+", "[alamat]");
    }

    /** Kepentingan kanal notifikasi (NotificationManager.IMPORTANCE_*). */
    static String namaKepentinganKanal(int nilai) {
        switch (nilai) {
            case 0: return "DIBLOKIR";
            case 1: return "minimum";
            case 2: return "rendah (tanpa bunyi)";
            case 3: return "sedang";
            case 4: return "tinggi";
            case 5: return "maksimum";
            default: return "tidak diketahui (" + nilai + ")";
        }
    }

    /** Kelompok standby aplikasi (UsageStatsManager#getAppStandbyBucket, Android 9+). */
    static String namaEmber(int ember) {
        if (ember <= 0) return "tidak diketahui";
        if (ember <= 5) return "dikecualikan (" + ember + ")";
        if (ember <= 10) return "aktif (" + ember + ")";
        if (ember <= 20) return "sering dipakai (" + ember + ")";
        if (ember <= 30) return "kadang dipakai (" + ember + ")";
        if (ember <= 40) return "jarang dipakai (" + ember + ")";
        return "DIBATASI (" + ember + ")";
    }

    /** Kelompok "dibatasi" (Android 12+): alarm & pemeriksaan hanya sekali sehari. */
    static boolean emberDibatasi(int ember) {
        return ember >= 45;
    }

    /** Alasan proses aplikasi berhenti (ApplicationExitInfo#getReason, Android 11+). */
    static String alasanKeluar(int alasan) {
        switch (alasan) {
            case 1: return "keluar sendiri";
            case 2: return "dihentikan sinyal sistem";
            case 3: return "memori HP penuh";
            case 4: return "galat aplikasi";
            case 5: return "galat aplikasi (native)";
            case 6: return "aplikasi tidak merespons";
            case 7: return "gagal dimulai";
            case 8: return "izin aplikasi diubah";
            case 9: return "dianggap boros baterai/sumber daya";
            case 10: return "dihentikan paksa (Paksa berhenti, digeser dari aplikasi terbaru, atau pembersih HP)";
            case 11: return "dihentikan pengguna";
            case 12: return "proses terkait berhenti";
            case 13: return "dihentikan sistem atau pengelola baterai HP";
            case 14: return "dibekukan sistem";
            case 15: return "status aplikasi berubah";
            case 16: return "aplikasi diperbarui";
            default: return "tidak diketahui (" + alasan + ")";
        }
    }

    /** Kepentingan proses saat berhenti (ActivityManager.RunningAppProcessInfo#importance). */
    static String kepentingan(int nilai) {
        if (nilai <= 100) return "sedang dibuka";
        if (nilai <= 125) return "Pemantau pesan berjalan";
        if (nilai <= 230) return "terlihat";
        if (nilai <= 300) return "layanan latar belakang";
        if (nilai <= 325) return "layar mati";
        if (nilai < 1000) return "di latar belakang";
        return "tidak berjalan";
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
