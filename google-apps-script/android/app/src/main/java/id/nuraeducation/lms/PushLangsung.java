package id.nuraeducation.lms;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Notifikasi langsung: server LMS mengirim pesan ke HP ini lewat layanan push Google Play begitu pesan dibuat, juga saat
 * aplikasi ditutup atau HP tidur. Tanpa proyek Firebase: HP didaftarkan dengan kunci VAPID server ({@link PushGoogle}),
 * lalu alamat push dan kunci enkripsinya dicatat di server (push.daftar, sama dengan browser & iPhone).
 * <ol>
 *   <li>{@link #kerjakan}: mendaftar setelah login, setelah aplikasi diperbarui, dan mencocokkannya tiap hari;</li>
 *   <li>server membalas dengan push konfirmasi; HP yang dapat membukanya melapor (push.siap);</li>
 *   <li>{@link #terima}: sejak itu isi pesan ikut di dalam push, terenkripsi khusus untuk HP ini, dan langsung
 *       ditampilkan tanpa menghubungi server.</li>
 * </ol>
 * Pemeriksaan berkala ({@link Penjadwal}) tetap berjalan sebagai cadangan. Catatan push tersimpan di penyimpanan pribadi
 * aplikasi; token dan alamatnya tidak pernah ditulis ke riwayat atau laporan.
 */
final class PushLangsung {

    private static final String TAG = "NuraLMS";
    static final String BERKAS = "push";
    // Pendaftaran di layanan Google Play.
    private static final String K_SALURAN = "saluran";
    private static final String K_KUNCI = "kunci"; // kunci publik server yang dipakai mendaftar
    private static final String K_TOKEN = "token";
    private static final String K_TOKEN_WAKTU = "tokenWaktu";
    private static final String K_LEPAS = "lepas"; // pendaftaran lama yang belum berhasil dihapus: "saluran kunci" per baris
    private static final String K_LEPAS_KE = "lepasKe";
    private static final String K_LEPAS_LAGI = "lepasLagi";
    private static final int MAKS_LEPAS = 8;
    // Kunci enkripsi HP ini (PushKripto.Kunci).
    private static final String K_PRIVAT = "privat";
    private static final String K_PUBLIK = "publik";
    private static final String K_RAHASIA = "rahasia";
    // Pendaftaran di server LMS.
    private static final String K_UID = "uid"; // id pengguna pemilik pesan
    private static final String K_SIDIK = "sidik";
    private static final String K_VERSI = "versi";
    private static final String K_DAFTAR = "daftar";
    private static final String K_DIPERIKSA = "diperiksa";
    private static final String K_SIAP = "siap";
    private static final String K_SIAP_WAKTU = "siapWaktu";
    private static final String K_SIAP_ID = "siapId"; // push konfirmasi sudah dibuka, laporannya belum sampai ke server
    private static final String K_SIAP_UID = "siapUid";
    private static final String K_TUNGGU = "tunggu";
    // Percobaan terakhir.
    private static final String K_DICOBA = "dicoba";
    private static final String K_GAGAL = "gagal";
    static final String K_COBA_LAGI = "cobaLagi";
    private static final String K_SEBAB = "sebab"; // keterangan gagal yang aman ditampilkan
    private static final String K_TETAP = "tetap"; // TANPA_LAYANAN atau SERVER_LAMA
    // Push terakhir yang tiba.
    private static final String K_WAKTU = "waktu";
    private static final String K_JEDA = "jeda";
    private static final String K_UJI = "uji"; // waktu tombol "Uji notifikasi langsung" ditekan
    private static final String K_UJI_SEBAB = "ujiSebab"; // server/layanan push menolak uji itu

    /** Keadaan untuk daftar periksa di halaman Notifikasi (window.NuraHP.push). */
    static final String AKTIF = "aktif";
    static final String DAFTAR = "daftar"; // sedang didaftarkan, atau menunggu push konfirmasi
    static final String GAGAL = "gagal";
    static final String TANPA_LAYANAN = "tanpa-layanan";
    static final String SERVER_LAMA = "server-lama";
    static final String MATI = "mati"; // belum login

    private static final long BATAS_SERVER_MS = 45_000L;
    /** Bertanya ke server dari penerima push hanya bila sisa waktunya cukup; selain itu dilanjutkan JobScheduler. */
    private static final long SISA_MIN_MS = 2_500L;

    /** Satu pendaftaran pada satu waktu. */
    private static final ReentrantLock KERJA = new ReentrantLock();
    private static volatile boolean ulangi;

    private PushLangsung() {}

    private static SharedPreferences simpanan(Context c) {
        return c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------------ Keadaan

    /** Server mengenal HP ini (atau pernah), sehingga push masih dapat tiba. */
    static boolean terdaftar(Context c) {
        SharedPreferences sp = simpanan(c);
        return !sp.getString(K_TOKEN, "").isEmpty() && sp.getLong(K_DAFTAR, 0) > 0;
    }

    static String keadaan(Context c) {
        SharedPreferences sp = simpanan(c);
        boolean sesi = LayananNotifikasi.adaSesi(c);
        if (!sesi && !terdaftar(c)) return MATI;
        String tetap = sp.getString(K_TETAP, "");
        if (!tetap.isEmpty()) return tetap;
        long daftar = sp.getLong(K_DAFTAR, 0);
        if (terdaftar(c) && (!sesi || PushAturan.sidik(LayananNotifikasi.tokenSesi(c)).equals(sp.getString(K_SIDIK, "")))) {
            if (sp.getBoolean(K_SIAP, false) || sp.getLong(K_WAKTU, 0) >= daftar) return AKTIF;
            return PushAturan.konfirmasiGagal(sp.getInt(K_TUNGGU, 0), daftar, System.currentTimeMillis()) ? GAGAL : DAFTAR;
        }
        return sp.getInt(K_GAGAL, 0) > 0 ? GAGAL : DAFTAR;
    }

    /** Tambahkan keadaan push ke window.NuraHP. */
    static void status(Context c, JSONObject o) throws JSONException {
        SharedPreferences sp = simpanan(c);
        String k = keadaan(c);
        o.put("push", k);
        o.put("pushWaktu", sp.getLong(K_WAKTU, 0));
        o.put("pushJeda", sp.getLong(K_JEDA, -1));
        o.put("pushKet", GAGAL.equals(k) ? sebab(c, sp) : "");
        o.put("pushUji", sp.getLong(K_UJI, 0));
        o.put("pushUjiKet", sp.getString(K_UJI_SEBAB, ""));
    }

    private static String sebab(Context c, SharedPreferences sp) {
        String s = sp.getString(K_SEBAB, "");
        return s.isEmpty() ? c.getString(R.string.push_belum_konfirmasi) : s;
    }

    /** Baris untuk "Laporan notifikasi". */
    static String laporan(Context c) {
        SharedPreferences sp = simpanan(c);
        String k = keadaan(c);
        StringBuilder b = new StringBuilder(k);
        if (GAGAL.equals(k)) b.append(": ").append(sebab(c, sp));
        if (sp.getLong(K_DAFTAR, 0) > 0) b.append(", terdaftar ").append(Riwayat.jam(sp.getLong(K_DAFTAR, 0)));
        b.append(sp.getBoolean(K_SIAP, false) ? ", isi pesan ikut di dalam push" : ", isi pesan diambil dari server");
        if (sp.getInt(K_TUNGGU, 0) > 0) b.append(", menunggu push konfirmasi ke-").append(sp.getInt(K_TUNGGU, 0));
        if (sp.getInt(K_GAGAL, 0) > 0) b.append(", gagal ").append(sp.getInt(K_GAGAL, 0)).append("x, dicoba lagi ").append(Riwayat.jam(sp.getLong(K_COBA_LAGI, 0)));
        return b.toString();
    }

    static String laporanTerakhir(Context c) {
        SharedPreferences sp = simpanan(c);
        long waktu = sp.getLong(K_WAKTU, 0);
        return waktu <= 0 ? "-" : Riwayat.jam(waktu) + teksJeda(sp.getLong(K_JEDA, -1));
    }

    private static String teksJeda(long jeda) {
        return jeda < 0 ? "" : ", " + String.format(Locale.ROOT, "%.1f", jeda / 1000.0) + " dtk setelah dikirim server";
    }

    // ------------------------------------------------------------------ Akun

    /**
     * Pengguna yang sedang masuk menurut halaman LMS. Push untuk akun sebelumnya tidak ditampilkan lagi.
     * @return true bila akunnya berganti (sesi akun sebelumnya habis, lalu orang lain masuk di HP ini)
     */
    static synchronized boolean aturAkun(Context c, String uid) {
        if (!PushAturan.idPenggunaSah(uid)) return false;
        SharedPreferences sp = simpanan(c);
        String lama = sp.getString(K_UID, "");
        if (uid.equals(lama)) return false;
        SharedPreferences.Editor e = sp.edit().putString(K_UID, uid);
        if (!lama.isEmpty()) e.remove(K_SIDIK).remove(K_SIAP).remove(K_SIAP_ID).remove(K_SIAP_UID).remove(K_WAKTU).remove(K_JEDA).remove(K_UJI).remove(K_UJI_SEBAB);
        e.apply();
        return !lama.isEmpty();
    }

    /** Baru login: coba mendaftar sekarang juga, walau percobaan sebelumnya gagal dan masih menunggu gilirannya. */
    static synchronized void sesiBaru(Context c) {
        simpanan(c).edit().remove(K_GAGAL).remove(K_COBA_LAGI).remove(K_SEBAB).remove(K_TUNGGU).apply();
    }

    /** Keluar dari akun: kunci & alamat push dibuang saat itu juga, lalu pendaftarannya dihapus di layanan Google Play. */
    static synchronized void lupakan(Context c) {
        SharedPreferences sp = simpanan(c);
        String lepas = sp.getString(K_LEPAS, "");
        String saluran = sp.getString(K_SALURAN, "");
        if (!sp.getString(K_TOKEN, "").isEmpty()) lepas = tambahLepas(lepas, saluran, sp.getString(K_KUNCI, ""));
        SharedPreferences.Editor e = sp.edit().clear();
        if (!lepas.isEmpty()) e.putString(K_LEPAS, lepas);
        e.apply();
        if (!lepas.isEmpty()) mulai(c, false);
    }

    private static String tambahLepas(String lepas, String saluran, String kunci) {
        return saluran.isEmpty() || kunci.isEmpty() ? lepas : (lepas.isEmpty() ? "" : lepas + "\n") + saluran + " " + kunci;
    }

    // ------------------------------------------------------------------ Mendaftar

    /** Daftarkan bila perlu. Murah bila sudah terdaftar: hanya membaca catatan di HP. */
    static void pastikan(Context c) {
        if (perlu(c, LayananNotifikasi.aplikasiTerbuka)) mulai(c, false);
    }

    /** Dari alarm & JobScheduler (aplikasi ditutup): daftarkan lewat JobScheduler begitu ada internet. */
    static void berkala(Context c) {
        if (perlu(c, false)) LayananNotifikasi.jadwalkanPush(c, 0);
    }

    /** Tombol "Coba lagi" di halaman Notifikasi. */
    static void paksa(Context c) {
        mulai(c, true);
    }

    private static void mulai(Context c, boolean paksa) {
        Context a = c.getApplicationContext();
        if (!LayananNotifikasi.aplikasiTerbuka && !paksa) {
            LayananNotifikasi.jadwalkanPush(a, 0); // proses di latar belakang dapat dihentikan sebelum selesai
            return;
        }
        new Thread(() -> kerjakan(a, paksa), "nura-push").start();
    }

    private static boolean perlu(Context c, boolean terbuka) {
        SharedPreferences sp = simpanan(c);
        long kini = System.currentTimeMillis();
        if (perluLepas(sp, kini)) return true;
        return LayananNotifikasi.adaSesi(c) && (!sp.getString(K_SIAP_ID, "").isEmpty() || perluDaftar(c, kini))
                && PushAturan.bolehCoba(kini, sp.getLong(K_DICOBA, 0), sp.getLong(K_COBA_LAGI, 0), terbuka);
    }

    private static boolean perluLepas(SharedPreferences sp, long kini) {
        return !sp.getString(K_LEPAS, "").isEmpty() && kini >= sp.getLong(K_LEPAS_LAGI, 0);
    }

    private static boolean perluDaftar(Context c, long kini) {
        SharedPreferences sp = simpanan(c);
        PushAturan.Catatan d = new PushAturan.Catatan();
        d.token = sp.getString(K_TOKEN, "");
        d.sidik = sp.getString(K_SIDIK, "");
        d.versi = sp.getInt(K_VERSI, 0);
        d.daftar = sp.getLong(K_DAFTAR, 0);
        d.diperiksa = sp.getLong(K_DIPERIKSA, 0);
        d.siap = sp.getBoolean(K_SIAP, false);
        d.tunggu = sp.getInt(K_TUNGGU, 0);
        return PushAturan.perluDaftar(d, PushAturan.sidik(LayananNotifikasi.tokenSesi(c)), BuildConfig.VERSION_CODE, kini);
    }

    /**
     * Kerjakan yang tertunda: hapus pendaftaran lama, laporkan push konfirmasi, lalu daftar atau cocokkan pendaftaran.
     * Kegagalan dicatat dan dijadwalkan ulang. Memakan waktu: jangan dipanggil dari utas utama.
     */
    static void kerjakan(Context c, boolean paksa) {
        ulangi = true;
        while (ulangi && KERJA.tryLock()) {
            try {
                ulangi = false;
                sekali(c, paksa);
            } finally {
                KERJA.unlock();
            }
            paksa = false;
        }
    }

    private static void sekali(Context c, boolean paksa) {
        SharedPreferences sp = simpanan(c);
        if (!paksa && !perlu(c, LayananNotifikasi.aplikasiTerbuka)) return;
        long kini = System.currentTimeMillis();
        sp.edit().putLong(K_DICOBA, kini).apply();
        String sesi = LayananNotifikasi.tokenSesi(c);
        try {
            if (perluLepas(sp, kini)) lepasYangLama(c);
            if (LayananNotifikasi.adaSesi(c)) {
                if (!sp.getString(K_SIAP_ID, "").isEmpty()) laporSiap(c, BATAS_SERVER_MS);
                if (paksa || perluDaftar(c, kini)) daftar(c, sesi);
            }
            simpanan(c).edit().remove(K_GAGAL).remove(K_COBA_LAGI).remove(K_SEBAB).remove(K_TETAP).apply();
        } catch (IOException | GeneralSecurityException | JSONException | RuntimeException | LinkageError e) {
            if (!sesi.equals(LayananNotifikasi.tokenSesi(c))) {
                ulangi = LayananNotifikasi.adaSesi(c); // berganti akun di tengah jalan: mulai lagi dengan sesi yang baru
                return;
            }
            gagal(c, e);
        } finally {
            MainActivity.perbaruiStatus();
        }
    }

    private static void gagal(Context c, Throwable e) {
        SharedPreferences sp = simpanan(c);
        if (e instanceof Ditolak && ((Ditolak) e).sesiHabis) {
            LayananNotifikasi.sesiBerakhir(c);
            return;
        }
        int n = sp.getInt(K_GAGAL, 0) + 1;
        String tetap = e instanceof PushGoogle.Gagal && ((PushGoogle.Gagal) e).tetap ? TANPA_LAYANAN
                : e instanceof Ditolak && ((Ditolak) e).tidakDikenal ? SERVER_LAMA : "";
        String sebab = sebabGalat(c, e);
        long jeda = tetap.isEmpty() ? PushAturan.jedaCoba(n) : 12 * PushAturan.JAM;
        sp.edit().putInt(K_GAGAL, n).putLong(K_COBA_LAGI, System.currentTimeMillis() + jeda).putString(K_SEBAB, sebab).putString(K_TETAP, tetap).apply();
        LayananNotifikasi.jadwalkanPush(c, jeda);
        Riwayat.catat(c, "notifikasi langsung belum aktif: " + sebab + " (percobaan ke-" + n + ")");
        Log.w(TAG, "Pendaftaran push gagal: " + sebab, e instanceof IOException ? null : e);
    }

    private static String sebabGalat(Context c, Throwable e) {
        if (e instanceof UnknownHostException || e instanceof ConnectException || e instanceof SocketTimeoutException) {
            return c.getString(R.string.cek_tanpa_internet);
        }
        String pesan = e instanceof IOException ? e.getMessage() : null; // selain itu: galat tak terduga, cukup namanya
        return Notifikasi.tanpaAlamat(LaporanGalat.potong(pesan == null || pesan.isEmpty() ? e.getClass().getSimpleName() : pesan, 160));
    }

    private static void daftar(Context c, String sesi) throws IOException, GeneralSecurityException, JSONException {
        SharedPreferences sp = simpanan(c);
        long kini = System.currentTimeMillis();
        String sidik = PushAturan.sidik(sesi);
        String kunci = panggil(c, sesi, "push.kunci", new JSONObject(), BATAS_SERVER_MS).optString("kunci", "");
        if (kunci.length() < 80) throw new IOException("Kunci push server tidak terbaca");

        String saluran = sp.getString(K_SALURAN, "");
        String token = sp.getString(K_TOKEN, "");
        int tunggu = sp.getInt(K_TUNGGU, 0);
        boolean baru = token.isEmpty() || !kunci.equals(sp.getString(K_KUNCI, "")) || PushAturan.perluSaluranBaru(tunggu);
        if (baru || tunggu > 0 || sp.getInt(K_VERSI, 0) != BuildConfig.VERSION_CODE
                || Notifikasi.perluPeriksa(kini, sp.getLong(K_TOKEN_WAKTU, 0), PushAturan.UMUR_TOKEN_MS)) {
            if (baru) saluran = UUID.randomUUID().toString().replace("-", "");
            token = PushGoogle.daftar(c, saluran, kunci);
            simpanToken(c, sesi, saluran, kunci, token);
        }

        PushKripto.Kunci k = kunciHp(c);
        JSONObject r = panggil(c, sesi, "push.daftar", new JSONObject()
                .put("endpoint", PushAturan.alamat(token))
                .put("kunci", kunci)
                .put("p256dh", k.publik)
                .put("auth", k.rahasia)
                .put("perangkat", "Aplikasi Android, " + Notifikasi.perangkat(Build.MANUFACTURER, Build.MODEL, Build.VERSION.SDK_INT, Build.VERSION.RELEASE).split(" · ")[0])
                .put("asal", asal()), BATAS_SERVER_MS);
        if (!r.optBoolean("terdaftar")) throw new IOException("Server LMS belum menerima pendaftaran push");
        boolean siap;
        synchronized (PushLangsung.class) {
            if (!sesi.equals(LayananNotifikasi.tokenSesi(c))) throw new IOException("sesi berganti");
            // Server sebelum 1.12 tidak mengenal konfirmasi (push-nya tanpa isi). Push konfirmasi dapat tiba dan
            // dilaporkan sebelum jawaban push.daftar ini sampai.
            siap = r.optBoolean("siap", true) || sp.getLong(K_SIAP_WAKTU, 0) >= kini;
            tunggu = siap ? 0 : tunggu + 1;
            sp.edit().putString(K_SIDIK, sidik).putInt(K_VERSI, BuildConfig.VERSION_CODE).putLong(K_DAFTAR, kini).putLong(K_DIPERIKSA, kini)
                    .putBoolean(K_SIAP, siap).putInt(K_TUNGGU, tunggu).apply();
        }
        Riwayat.catat(c, "notifikasi langsung terdaftar" + (siap ? "" : ", menunggu push konfirmasi" + (tunggu > 1 ? " (ke-" + tunggu + ")" : "")));
        if (!siap) LayananNotifikasi.jadwalkanPush(c, PushAturan.jedaKonfirmasi(tunggu)); // langsung selesai bila sudah dikonfirmasi
    }

    /** Simpan token dari layanan Google Play. Pendaftaran lama yang digantikannya dihapus pada giliran berikutnya. */
    private static synchronized void simpanToken(Context c, String sesi, String saluran, String kunci, String token) throws IOException {
        if (!sesi.equals(LayananNotifikasi.tokenSesi(c))) throw new IOException("sesi berganti"); // sudah keluar dari akun
        SharedPreferences sp = simpanan(c);
        SharedPreferences.Editor e = sp.edit().putString(K_SALURAN, saluran).putString(K_KUNCI, kunci).putString(K_TOKEN, token)
                .putLong(K_TOKEN_WAKTU, System.currentTimeMillis());
        String lama = sp.getString(K_SALURAN, "");
        if (!sp.getString(K_TOKEN, "").isEmpty() && !lama.equals(saluran)) e.putString(K_LEPAS, tambahLepas(sp.getString(K_LEPAS, ""), lama, sp.getString(K_KUNCI, "")));
        e.apply();
    }

    private static synchronized PushKripto.Kunci kunciHp(Context c) throws GeneralSecurityException {
        PushKripto.Kunci k = kunciTersimpan(c);
        if (k != null) return k;
        k = PushKripto.buat();
        simpanan(c).edit().putString(K_PRIVAT, k.privat).putString(K_PUBLIK, k.publik).putString(K_RAHASIA, k.rahasia).apply();
        return k;
    }

    private static PushKripto.Kunci kunciTersimpan(Context c) {
        SharedPreferences sp = simpanan(c);
        String privat = sp.getString(K_PRIVAT, "");
        return privat.isEmpty() ? null : new PushKripto.Kunci(privat, sp.getString(K_PUBLIK, ""), sp.getString(K_RAHASIA, ""));
    }

    /** Alamat situs LMS (https://host), dipakai server sebagai kontak pengirim push. */
    private static String asal() {
        Uri u = Uri.parse(BuildConfig.WEB_URL);
        return u.getScheme() + "://" + u.getAuthority();
    }

    /** Hapus pendaftaran akun/kunci sebelumnya di layanan Google Play; yang gagal diulang, paling banyak MAKS_LEPAS kali. */
    private static void lepasYangLama(Context c) {
        SharedPreferences sp = simpanan(c);
        String lama = sp.getString(K_LEPAS, "");
        String sisa = "";
        for (String x : lama.split("\n")) {
            String[] b = x.split(" ");
            if (b.length != 2) continue;
            try {
                PushGoogle.lepas(c, b[0], b[1]);
            } catch (PushGoogle.Gagal e) {
                if (!e.tetap) sisa = tambahLepas(sisa, b[0], b[1]);
            } catch (IOException e) {
                sisa = tambahLepas(sisa, b[0], b[1]);
            }
        }
        int ke = sp.getInt(K_LEPAS_KE, 0) + 1;
        long jeda = PushAturan.jedaCoba(ke);
        synchronized (PushLangsung.class) {
            String kini = sp.getString(K_LEPAS, "");
            // Pendaftaran yang ditambahkan selama menunggu jawaban (keluar dari akun lagi) tetap disimpan.
            if (kini.length() > lama.length() && kini.startsWith(lama)) sisa = (sisa + "\n" + kini.substring(lama.length()).trim()).trim();
            if (sisa.isEmpty() || ke >= MAKS_LEPAS) sp.edit().remove(K_LEPAS).remove(K_LEPAS_KE).remove(K_LEPAS_LAGI).apply();
            else sp.edit().putString(K_LEPAS, sisa).putInt(K_LEPAS_KE, ke).putLong(K_LEPAS_LAGI, System.currentTimeMillis() + jeda).apply();
        }
        if (!sisa.isEmpty() && ke < MAKS_LEPAS) LayananNotifikasi.jadwalkanPush(c, jeda);
    }

    // ------------------------------------------------------------------ Server LMS

    /** Server menjawab, tetapi menolak permintaannya. */
    private static final class Ditolak extends IOException {
        private static final long serialVersionUID = 1L;
        final boolean sesiHabis;
        final boolean tidakDikenal; // server LMS lama

        Ditolak(String kode, String pesan) {
            super(pesan);
            sesiHabis = "AUTH".equals(kode);
            tidakDikenal = pesan.startsWith("Aksi tidak dikenal");
        }
    }

    private static JSONObject panggil(Context c, String sesi, String aksi, JSONObject isi, long batasMs) throws IOException, JSONException {
        String badan = new JSONObject().put("action", aksi).put("token", sesi).put("payload", isi).toString();
        JSONObject j;
        try {
            j = new JSONObject(LayananNotifikasi.minta(LayananNotifikasi.alamatApi(c), badan, batasMs));
        } catch (JSONException e) {
            throw new IOException("Jawaban server tidak terbaca");
        }
        if (!j.optBoolean("ok")) throw new Ditolak(j.optString("kode", ""), j.optString("error", "Server menolak permintaan"));
        JSONObject data = j.optJSONObject("data");
        return data == null ? new JSONObject() : data;
    }

    /** Beri tahu server bahwa push berisi dapat dibuka di HP ini; sejak itu isi pesan ikut di dalam push. */
    private static void laporSiap(Context c, long batasMs) throws IOException, JSONException {
        SharedPreferences sp = simpanan(c);
        String id = sp.getString(K_SIAP_ID, "");
        String uid = sp.getString(K_SIAP_UID, "");
        String sesi = LayananNotifikasi.tokenSesi(c);
        if (id.isEmpty() || sesi.isEmpty()) return;
        boolean siap = panggil(c, sesi, "push.siap", new JSONObject().put("id", id), batasMs).optBoolean("siap");
        synchronized (PushLangsung.class) {
            if (!sesi.equals(LayananNotifikasi.tokenSesi(c))) return;
            SharedPreferences.Editor e = sp.edit().remove(K_SIAP_ID).remove(K_SIAP_UID);
            if (siap) {
                e.putBoolean(K_SIAP, true).putLong(K_SIAP_WAKTU, System.currentTimeMillis()).remove(K_TUNGGU);
                // Server memastikan alamat ini milik akun yang sedang masuk, jadi penerima push itu adalah akun tersebut.
                if (sp.getString(K_UID, "").isEmpty() && PushAturan.idPenggunaSah(uid)) e.putString(K_UID, uid);
            }
            e.apply();
        }
        Riwayat.catat(c, siap ? "notifikasi langsung aktif: isi pesan ikut di dalam push" : "server tidak mengenali push konfirmasi");
    }

    // ------------------------------------------------------------------ Push tiba

    /** Layanan Google Play mengganti token push HP ini: server harus diberi tahu alamat yang baru. */
    static void tokenBerganti(Context c, String jawaban) {
        synchronized (PushLangsung.class) {
            SharedPreferences sp = simpanan(c);
            String token = PushAturan.tokenDari(jawaban, sp.getString(K_SALURAN, ""));
            if (token == null || token.equals(sp.getString(K_TOKEN, ""))) return;
            sp.edit().putString(K_TOKEN, token).putLong(K_TOKEN_WAKTU, System.currentTimeMillis()).remove(K_SIDIK).remove(K_COBA_LAGI).apply();
        }
        Riwayat.catat(c, "layanan Google Play mengganti token push");
        pastikan(c);
    }

    /**
     * Satu push tiba dari layanan Google Play. Dipanggil dari utas latar belakang.
     * @param batas waktu (SystemClock.elapsedRealtime) penerima push harus sudah selesai
     */
    static void terima(Context c, Bundle push, long batas) {
        SharedPreferences sp = simpanan(c);
        long kini = System.currentTimeMillis();
        String saluran = sp.getString(K_SALURAN, "");
        String subtipe = push.getString("subtype");
        String keadaan = LayananNotifikasi.aplikasiTerbuka ? "aplikasi terbuka" : "aplikasi ditutup";
        // "deleted_messages": HP lama tidak tersambung sehingga Google membuang push yang menumpuk; tanyakan ke server.
        boolean dibuang = subtipe == null && "deleted_messages".equals(push.getString("message_type"));
        if (saluran.isEmpty() || (!dibuang && !PushAturan.subtipe(saluran).equals(subtipe))) {
            Riwayat.catat(c, "push untuk pendaftaran lama diabaikan");
            return;
        }
        byte[] mentah = push.getByteArray("rawData");
        JSONObject isi = null;
        String rusak = "";
        if (mentah != null && mentah.length > 0) {
            try {
                PushKripto.Kunci k = kunciTersimpan(c);
                if (k == null) throw new GeneralSecurityException("tanpa kunci");
                isi = new JSONObject(new String(PushKripto.buka(mentah, k), StandardCharsets.UTF_8));
            } catch (GeneralSecurityException | JSONException | RuntimeException e) {
                rusak = " (isinya tidak dapat dibuka: " + e.getClass().getSimpleName() + ")";
            }
        }
        long jeda = isi == null ? -1 : PushAturan.jeda(isi.optLong("w", 0), kini);
        String u = isi == null ? "" : isi.optString("u", "");
        String uid = sp.getString(K_UID, "");
        if (isi != null && !uid.isEmpty() && !uid.equals(u)) {
            sp.edit().remove(K_SIDIK).apply(); // alamat ini masih tercatat atas nama akun lain: daftarkan ulang
            Riwayat.catat(c, "push untuk akun lain diabaikan");
            pastikan(c);
            return;
        }
        sp.edit().putLong(K_WAKTU, kini).putLong(K_JEDA, jeda).apply();
        String siapId = isi == null ? "" : isi.optString("siap", "");
        if (!siapId.isEmpty()) {
            Riwayat.catat(c, "push konfirmasi tiba (" + keadaan + teksJeda(jeda) + ")");
            sp.edit().putString(K_SIAP_ID, siapId).putString(K_SIAP_UID, u).apply();
            try {
                laporSiap(c, Math.max(SISA_MIN_MS, batas - SystemClock.elapsedRealtime()));
            } catch (IOException | JSONException e) {
                Riwayat.catat(c, "push konfirmasi belum dapat dilaporkan ke server: " + sebabGalat(c, e));
                LayananNotifikasi.jadwalkanPush(c, PushAturan.MENIT);
            }
            MainActivity.perbaruiStatus();
            return;
        }
        JSONArray item = isi == null ? null : isi.optJSONArray("item");
        if (item != null && item.length() > 0 && !uid.isEmpty()) {
            Riwayat.catat(c, "push tiba (" + keadaan + teksJeda(jeda) + ") → " + LayananNotifikasi.tampilkanPush(c, item, u));
        } else {
            Riwayat.catat(c, "push tanpa isi tiba (" + keadaan + ")" + rusak);
            ambilIsi(c, uid, batas);
        }
        MainActivity.perbaruiStatus();
    }

    /** Push tanpa isi (HP belum dikonfirmasi, atau layanan push menolak isinya): ambil pesannya dari server sekarang. */
    private static void ambilIsi(Context c, String uid, long batas) {
        if (LayananNotifikasi.aplikasiTerbuka && MainActivity.serahkan("[]", uid)) return; // halaman LMS yang memeriksa
        if (!LayananNotifikasi.adaSesi(c)) {
            LayananNotifikasi.tampilkanAdaPesan(c);
            return;
        }
        long sisa = batas - LayananNotifikasi.TUNGGU_PUSH_MS - SystemClock.elapsedRealtime();
        if (sisa < SISA_MIN_MS || LayananNotifikasi.jalankanPeriksa(c, LayananNotifikasi.SUMBER_PUSH, sisa) != null) LayananNotifikasi.jadwalkanPeriksa(c);
    }

    // ------------------------------------------------------------------ Uji

    static boolean aktif(Context c) {
        return AKTIF.equals(keadaan(c));
    }

    /** Tombol "Uji notifikasi langsung": server mengirim push uji 5 detik lagi, saat aplikasi sudah ditutup. */
    static void uji(Context konteks) {
        Context c = konteks.getApplicationContext();
        SharedPreferences sp = simpanan(c);
        sp.edit().putLong(K_UJI, System.currentTimeMillis()).remove(K_UJI_SEBAB).apply();
        Riwayat.catat(c, "uji notifikasi langsung diminta ke server");
        new Thread(() -> {
            String sebab = "";
            try {
                JSONObject r = panggil(c, LayananNotifikasi.tokenSesi(c), "push.uji", new JSONObject()
                        .put("endpoint", PushAturan.alamat(sp.getString(K_TOKEN, ""))).put("tunda", 5), BATAS_SERVER_MS);
                if (!r.optBoolean("ok")) sebab = r.optString("alasan", "ditolak layanan push");
            } catch (IOException | JSONException | RuntimeException e) {
                sebab = sebabGalat(c, e);
            }
            if (!sebab.isEmpty()) sp.edit().putString(K_UJI_SEBAB, sebab).apply();
            Riwayat.catat(c, "uji notifikasi langsung: " + (sebab.isEmpty() ? "diterima layanan push Google" : "gagal, " + sebab));
            MainActivity.perbaruiStatus();
        }, "nura-uji-push").start();
    }
}
