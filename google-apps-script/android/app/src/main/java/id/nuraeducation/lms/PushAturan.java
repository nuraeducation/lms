package id.nuraeducation.lms;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.regex.Pattern;

/**
 * Aturan push langsung yang tidak memakai API Android, agar dapat diuji di JVM (lihat PushAturanTest): bentuk
 * pendaftaran di layanan Google Play, kapan mendaftar ulang, dan pesan yang sudah pernah ditampilkan.
 * Pelaksanaannya ada di {@link PushLangsung} dan {@link PushGoogle}.
 */
final class PushAturan {

    private PushAturan() {}

    // ------------------------------------------------------------------ Pendaftaran di layanan Google Play

    /** Alamat push untuk token Google; server LMS mengirim ke sini seperti ke browser Chrome (Web Push + VAPID). */
    private static final String ALAMAT = "https://fcm.googleapis.com/fcm/send/";
    private static final Pattern TOKEN = Pattern.compile("^[A-Za-z0-9_:%=.~-]{60,900}$");
    /** Awalan jawaban untuk saluran mana pun milik aplikasi ini (lihat {@link #tanda}). */
    private static final Pattern BERTANDA = Pattern.compile("^[0-9]:[0-9a-f]{32}:");

    static String alamat(String token) {
        return token == null || token.isEmpty() ? "" : ALAMAT + token;
    }

    /** Nama pendaftaran ("subtype"): "wp:" menandai push bergaya web, yang ditandatangani kunci VAPID. saluran = 32 heksadesimal acak. */
    static String subtipe(String saluran) {
        return "wp:" + saluran;
    }

    /** Tanda permintaan yang ikut kembali di depan jawabannya. */
    static String tanda(String saluran, boolean lepas) {
        return (lepas ? "2:" : "0:") + saluran;
    }

    /** Jawaban "&lt;tanda&gt;:&lt;token&gt;" → token; null bila bukan untuk saluran ini atau bukan token push. */
    static String tokenDari(String jawaban, String saluran) {
        if (jawaban == null || saluran == null || saluran.isEmpty()) return null;
        String awalan = tanda(saluran, false) + ":";
        String t = jawaban;
        if (jawaban.startsWith(awalan)) t = jawaban.substring(awalan.length());
        else if (BERTANDA.matcher(jawaban).find()) return null; // jawaban untuk pendaftaran lain
        return TOKEN.matcher(t).matches() ? t : null;
    }

    // ------------------------------------------------------------------ Kapan mendaftar

    static final long MENIT = 60_000L;
    static final long JAM = 60 * MENIT;
    static final long HARI = 24 * JAM;
    /** Token diminta ulang ke layanan Google Play sesering ini, karena Google dapat menggantinya. */
    static final long UMUR_TOKEN_MS = 7 * HARI;
    /** Selang sebelum percobaan berikutnya setelah gagal n kali berturut-turut. */
    static long jedaCoba(int gagal) {
        if (gagal <= 1) return MENIT;
        if (gagal == 2) return 5 * MENIT;
        if (gagal == 3) return 15 * MENIT;
        if (gagal == 4) return JAM;
        return 6 * JAM;
    }

    /**
     * Push konfirmasi biasanya tiba dalam hitungan detik. Bila tidak (mis. layanan push Google belum mengenali token yang
     * baru dibuatnya), pendaftaran diulang setelah selang ini, makin lama makin jarang.
     * @param tunggu pendaftaran berturut-turut yang tidak dibalas push konfirmasi
     */
    static long jedaKonfirmasi(int tunggu) {
        if (tunggu <= 1) return MENIT / 2;
        if (tunggu == 2) return MENIT;
        return jedaCoba(tunggu - 1);
    }

    /** Untuk daftar periksa: konfirmasi yang tidak kunjung tiba dianggap gagal, walau tetap dicoba lagi. */
    static boolean konfirmasiGagal(int tunggu, long daftar, long kini) {
        return Notifikasi.perluPeriksa(kini, daftar, tunggu >= 3 ? MENIT : 10 * MENIT);
    }

    /**
     * Tiga kali mendaftar tanpa push konfirmasi: tokennya mungkin sudah mati di Google (mis. data layanan Google Play di
     * HP ini pernah dihapus), jadi mulai lagi dengan pendaftaran yang benar-benar baru.
     */
    static boolean perluSaluranBaru(int tunggu) {
        return tunggu > 0 && tunggu % 3 == 0;
    }

    /** Catatan pendaftaran yang tersimpan di HP. */
    static final class Catatan {
        String token = ""; // token push dari layanan Google Play
        String sidik = ""; // sesi login yang dipakai mendaftar ke server
        int versi; // versi aplikasi saat mendaftar
        long daftar; // waktu server mencatat pendaftaran
        long diperiksa; // waktu pendaftaran terakhir dicocokkan dengan server
        boolean siap; // push konfirmasi sudah diterima & dilaporkan
        int tunggu; // pendaftaran berturut-turut yang tidak dibalas push konfirmasi
    }

    /**
     * Perlu (men)daftar: belum terdaftar, baru login, aplikasi diperbarui, push konfirmasi tidak kunjung tiba, atau
     * sudah sehari tidak dicocokkan dengan server.
     */
    static boolean perluDaftar(Catatan d, String sidik, int versi, long kini) {
        if (d.token.isEmpty() || d.daftar <= 0 || !d.sidik.equals(sidik) || d.versi != versi) return true;
        if (!d.siap && Notifikasi.perluPeriksa(kini, d.daftar, jedaKonfirmasi(d.tunggu))) return true;
        return Notifikasi.perluPeriksa(kini, d.diperiksa, HARI);
    }

    /**
     * Setelah gagal, tunggu sampai cobaLagi. Saat aplikasi dibuka pengguna, cukup satu menit sejak percobaan terakhir.
     * Jadwal yang terlalu jauh (jam HP dimundurkan) diabaikan.
     */
    static boolean bolehCoba(long kini, long dicoba, long cobaLagi, boolean terbuka) {
        if (cobaLagi <= 0 || kini >= cobaLagi || cobaLagi - kini > HARI) return true;
        return terbuka && Notifikasi.perluPeriksa(kini, dicoba, MENIT);
    }

    /** Sidik jari token sesi: cukup untuk mengetahui sesinya berganti, tanpa menyimpan tokennya lagi. */
    static String sidik(String token) {
        if (token == null || token.isEmpty()) return "";
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder(24);
            for (int i = 0; i < 12; i++) s.append(Character.forDigit((h[i] >> 4) & 15, 16)).append(Character.forDigit(h[i] & 15, 16));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // SHA-256 selalu ada
        }
    }

    // ------------------------------------------------------------------ Push yang tiba

    /**
     * Selang (ms) antara server mengirim push dan HP menerimanya; -1 bila tidak diketahui atau jam HP tertinggal jauh
     * dari jam server. Selisih kecil karena jam yang tidak persis sama dianggap 0.
     */
    static long jeda(long dikirim, long tiba) {
        if (dikirim <= 0 || tiba < dikirim - 5 * MENIT) return -1;
        return Math.max(0, tiba - dikirim);
    }

    /** Pesan ini sudah ditampilkan (dari push, pemeriksaan berkala, atau halaman LMS yang terbuka). */
    static boolean sudahTampil(String daftar, String id) {
        return daftar != null && id != null && !id.isEmpty() && (" " + daftar + " ").contains(" " + id + " ");
    }

    /** Tambahkan id ke daftar pesan yang sudah ditampilkan; hanya {@code maks} terakhir yang disimpan. */
    static String tandaiTampil(String daftar, String id, int maks) {
        String ada = daftar == null ? "" : daftar;
        if (id == null || id.isEmpty() || id.indexOf(' ') >= 0 || sudahTampil(ada, id)) return ada;
        String[] lama = ada.isEmpty() ? new String[0] : ada.split(" ");
        StringBuilder b = new StringBuilder();
        for (int i = Math.max(0, lama.length + 1 - maks); i < lama.length; i++) b.append(lama[i]).append(' ');
        return b.append(id).toString();
    }

    private static final Pattern ID_PENGGUNA = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

    static boolean idPenggunaSah(String uid) {
        return uid != null && ID_PENGGUNA.matcher(uid).matches();
    }

    /**
     * JavaScript yang menyerahkan pesan dari push ke halaman LMS yang sedang terbuka (notifTiba di web/App.js; tampilan
     * yang lebih lama: memeriksa server saat itu juga). Hasilnya 1 bila halaman menampilkannya, 0 bila halaman belum
     * siap, terlambat menjawab, atau akunnya berbeda, sehingga pesan ditampilkan sebagai notifikasi HP.
     * @param item larik JSON pesan, "[]" bila push tidak berisi
     * @param sampai waktu (ms) terakhir halaman boleh menampilkannya: sesudah itu notifikasi HP sudah muncul
     */
    static String jsTiba(String item, String uid, long sampai) {
        String isi = item.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"); // bukan JavaScript sah di WebView lama
        return "(function(d,u){try{if(Date.now()>" + sampai + "||!window.S||!S.user||!document.getElementById('view')||(u&&String(S.user.id)!==u))return 0;"
                + "if(typeof notifTiba==='function'){notifTiba(d,u,true);return 1;}"
                + "if(typeof cekNotif==='function'){cekNotif(true);return 1;}}catch(e){}return 0;})("
                + isi + ",'" + (idPenggunaSah(uid) ? uid : "") + "')";
    }
}
