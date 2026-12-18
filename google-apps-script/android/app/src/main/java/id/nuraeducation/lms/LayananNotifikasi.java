package id.nuraeducation.lms;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Notifikasi HP: memeriksa notifikasi baru di server kira-kira setiap 15 menit (hanya saat ada internet),
 * termasuk ketika aplikasi ditutup, lalu menampilkannya di bilah notifikasi.
 *
 * Memakai JobScheduler bawaan Android, tanpa Firebase/Google Play Services: server Apps Script tidak dapat
 * "mendorong" pesan ke HP, jadi aplikasi yang bertanya (aksi notif.ringkas, sama dengan tampilan web).
 * Token sesi dan alamat server dibaca dari halaman LMS di WebView (MainActivity#sinkronSesi) dan disimpan
 * di penyimpanan pribadi aplikasi. Keluar dari LMS atau sesi berakhir menghentikan pemeriksaan.
 */
public class LayananNotifikasi extends JobService {

    private static final int JOB_BERKALA = 1001;
    private static final int JOB_AWAL = 1002;
    private static final int JOB_UJI = 1003;
    private static final long JEDA_UJI_MS = 60 * 1000L;
    private static final String ID_UJI_LATAR = "uji-latar-belakang";
    private static final long JEDA_MS = 15 * 60 * 1000L; // batas terkecil yang diizinkan Android
    private static final long KELONGGARAN_MS = 5 * 60 * 1000L;
    private static final int MAKS_JAWABAN = 512 * 1024;
    private static final String BERKAS = "notifikasi";
    private static final String K_TOKEN = "token";
    private static final String K_API = "api";
    private static final String K_TERAKHIR = "terakhir";
    private static final String K_SIAP = "siap";
    private static final String K_SUDAH_TANYA = "sudahTanyaIzin";
    static final String K_SUDAH_TANYA_LATAR = "sudahTanyaLatar";
    static final String K_SUDAH_TANYA_OTOMATIS = "sudahTanyaOtomatis";
    // Catatan pemeriksaan terakhir, ditampilkan di daftar periksa halaman Notifikasi (lihat PengaturHp#status).
    static final String K_CEK_WAKTU = "cekWaktu";
    static final String K_CEK_TUTUP = "cekTutup"; // pemeriksaan terakhir yang berjalan saat aplikasi ditutup
    static final String K_CEK_HASIL = "cekHasil";
    static final String K_CEK_KET = "cekKet";
    /** Hasil {@link #periksa}: belum login / sesi berakhir (selain itu = jumlah notifikasi yang ditampilkan). */
    static final int TANPA_SESI = -1;
    static final int SESI_BERAKHIR = -2;

    /** true selama layar aplikasi terbuka: notifikasi sudah tampil di halaman, tidak perlu di bilah notifikasi. */
    static volatile boolean aplikasiTerbuka;

    private Thread kerja;

    @Override
    public boolean onStartJob(JobParameters p) {
        kerja = new Thread(() -> {
            boolean ulang = false;
            try {
                Context c = getApplicationContext();
                boolean tertutup = !aplikasiTerbuka;
                String sebab;
                try {
                    int hasil = periksa(c);
                    sebab = hasil == TANPA_SESI ? c.getString(R.string.cek_tanpa_sesi)
                            : hasil == SESI_BERAKHIR ? c.getString(R.string.cek_sesi_berakhir) : null;
                } catch (IOException | RuntimeException | LinkageError e) {
                    // LinkageError: API yang berbeda di sebagian ROM HP; pemeriksaan tidak boleh menutup aplikasi.
                    sebab = sebabGalat(c, e);
                    ulang = p.getJobId() == JOB_AWAL; // pemeriksaan berkala cukup menunggu putaran berikutnya
                }
                catat(c, tertutup, sebab);
                if (p.getJobId() == JOB_UJI) tampilkanHasilUji(c, sebab);
            } catch (RuntimeException | LinkageError e) {
                // catatan & hasil uji hanya keterangan tambahan
            } finally {
                jobFinished(p, ulang);
            }
        }, "nura-notifikasi");
        kerja.start();
        return true;
    }

    /** Catat waktu & hasil pemeriksaan (galat = null bila berhasil) untuk daftar periksa di halaman Notifikasi. */
    private static void catat(Context c, boolean tertutup, String galat) {
        long kini = System.currentTimeMillis();
        SharedPreferences.Editor e = simpanan(c).edit()
                .putLong(K_CEK_WAKTU, kini)
                .putString(K_CEK_HASIL, galat == null ? "ok" : "galat")
                .putString(K_CEK_KET, galat == null ? "" : galat);
        if (tertutup) e.putLong(K_CEK_TUTUP, kini);
        e.apply();
    }

    static SharedPreferences catatan(Context c) {
        return simpanan(c);
    }

    /** Keterangan singkat galat pemeriksaan untuk pengguna. */
    private static String sebabGalat(Context c, Throwable e) {
        if (e instanceof UnknownHostException || e instanceof ConnectException || e instanceof SocketTimeoutException) {
            return c.getString(R.string.cek_tanpa_internet);
        }
        String pesan = e.getMessage();
        return LaporanGalat.potong(pesan == null || pesan.isEmpty() ? e.getClass().getSimpleName() : pesan, 160);
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        if (kerja != null) kerja.interrupt();
        return true;
    }

    // ------------------------------------------------------------------ Pemeriksaan

    private static SharedPreferences simpanan(Context c) {
        return c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
    }

    /** @return jumlah notifikasi yang ditampilkan, atau {@link #TANPA_SESI} / {@link #SESI_BERAKHIR} */
    static int periksa(Context c) throws IOException {
        SharedPreferences sp = simpanan(c);
        String token = sp.getString(K_TOKEN, "");
        String api = sp.getString(K_API, "");
        String terakhir = sp.getString(K_TERAKHIR, "");
        boolean siap = sp.getBoolean(K_SIAP, false);
        if (!Notifikasi.tokenSah(token) || !Notifikasi.alamatApiSah(api)) {
            hentikan(c);
            return TANPA_SESI;
        }
        JSONObject jawaban;
        try {
            jawaban = new JSONObject(minta(api, Notifikasi.badanPermintaan(token, terakhir)));
        } catch (JSONException e) {
            throw new IOException("Jawaban server tidak terbaca", e);
        }
        if (!token.equals(simpanan(c).getString(K_TOKEN, ""))) return 0; // sesi berganti selama menunggu jawaban
        if (!jawaban.optBoolean("ok")) {
            if ("AUTH".equals(jawaban.optString("kode"))) {
                lupakanSesi(c); // sesi berakhir: berhenti sampai login lagi
                return SESI_BERAKHIR;
            }
            throw new IOException(LaporanGalat.potong(jawaban.optString("error", "Server menolak permintaan"), 160));
        }
        JSONObject data = jawaban.optJSONObject("data");
        if (data == null) throw new IOException("Jawaban server tidak lengkap");
        JSONArray item = data.optJSONArray("item");
        int tampil = 0;
        // Pemeriksaan pertama setelah login hanya mencatat titik awal: pesan lama sudah terlihat di aplikasi.
        if (siap && !aplikasiTerbuka && item != null && bolehTampil(c)) {
            for (int i = item.length() - 1; i >= 0; i--) {
                if (tampilkan(c, item.optJSONObject(i))) tampil++;
            }
        }
        String baru = data.optString("terakhir", "");
        SharedPreferences.Editor e = simpanan(c).edit().putBoolean(K_SIAP, true);
        if (Notifikasi.waktuSah(baru)) e.putString(K_TERAKHIR, baru);
        e.apply();
        return tampil;
    }

    /** POST ke /exec Apps Script, lalu ikuti pengalihan ke script.googleusercontent.com untuk mengambil jawaban. */
    private static String minta(String api, String badan) throws IOException {
        HttpURLConnection k = buka(api);
        k.setRequestMethod("POST");
        k.setDoOutput(true);
        k.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
        byte[] isi = badan.getBytes(StandardCharsets.UTF_8);
        k.setFixedLengthStreamingMode(isi.length);
        try (OutputStream o = k.getOutputStream()) {
            o.write(isi);
        }
        int kode = k.getResponseCode();
        for (int lompat = 0; kode >= 300 && kode < 400 && lompat < 3; lompat++) {
            String tujuan = k.getHeaderField("Location");
            k.disconnect();
            if (!Notifikasi.alihanSah(tujuan)) throw new IOException("Pengalihan tidak dikenal");
            k = buka(tujuan);
            kode = k.getResponseCode();
        }
        try {
            if (kode != 200) throw new IOException("HTTP " + kode);
            return baca(k.getInputStream());
        } finally {
            k.disconnect();
        }
    }

    private static HttpURLConnection buka(String alamat) throws IOException {
        HttpURLConnection k = (HttpURLConnection) new URL(alamat).openConnection();
        k.setInstanceFollowRedirects(false);
        k.setConnectTimeout(15000);
        k.setReadTimeout(30000);
        k.setUseCaches(false);
        return k;
    }

    private static String baca(InputStream in) throws IOException {
        try (InputStream masuk = in) {
            ByteArrayOutputStream hasil = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = masuk.read(buf)) > 0) {
                hasil.write(buf, 0, n);
                if (hasil.size() > MAKS_JAWABAN) throw new IOException("Jawaban terlalu besar");
            }
            return hasil.toString("UTF-8");
        }
    }

    // ------------------------------------------------------------------ Tampilkan

    /** Android 13+: perlu izin notifikasi; semua versi: notifikasi aplikasi tidak dimatikan di Setelan. */
    static boolean bolehTampil(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        return nm != null && (Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled());
    }

    /**
     * Android 8+: kanal "Pesan & pemberitahuan" dan "Pengingat les", keduanya berbunyi (nada notifikasi HP), bergetar,
     * dan muncul di atas layar. Pengguna tetap dapat mengganti nada atau membisukannya di Setelan → Aplikasi → Nura LMS.
     */
    static void siapkanKanal(Context c, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26 || nm == null) return;
        Uri nada = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes audio = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        NotificationChannel pesan = new NotificationChannel(Notifikasi.KANAL_PESAN, c.getString(R.string.kanal_pesan), NotificationManager.IMPORTANCE_HIGH);
        pesan.setDescription(c.getString(R.string.kanal_pesan_ket));
        NotificationChannel pengingat = new NotificationChannel(Notifikasi.KANAL_PENGINGAT, c.getString(R.string.kanal_pengingat), NotificationManager.IMPORTANCE_HIGH);
        pengingat.setDescription(c.getString(R.string.kanal_pengingat_ket));
        for (NotificationChannel k : Arrays.asList(pesan, pengingat)) {
            k.setSound(nada, audio);
            k.enableVibration(true);
            k.setVibrationPattern(Notifikasi.getarUntuk(k == pengingat ? "PENGINGAT" : ""));
            k.enableLights(true);
            k.setLightColor(c.getColor(R.color.merek));
            k.setShowBadge(true);
        }
        nm.createNotificationChannels(Arrays.asList(pesan, pengingat));
        if (nm.getNotificationChannel(Notifikasi.KANAL_LAMA) != null) nm.deleteNotificationChannel(Notifikasi.KANAL_LAMA);
    }

    @SuppressWarnings("deprecation") // Notification.Builder tanpa kanal & prioritas: Android 6–7
    private static boolean tampilkan(Context c, JSONObject n) {
        if (n == null) return false;
        String id = n.optString("id", "");
        String judul = n.optString("judul", "");
        String pesan = n.optString("pesan", "");
        if (id.isEmpty() || judul.isEmpty()) return false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        siapkanKanal(c, nm);
        String jenis = n.optString("jenis", "");
        boolean pengingat = "PENGINGAT".equals(jenis);
        Intent buka = new Intent(c, MainActivity.class)
                .setAction(MainActivity.AKSI_NOTIFIKASI)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent ketuk = PendingIntent.getActivity(c, 0, buka, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        long waktu = Notifikasi.milidetik(n.optString("tampil", ""));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, Notifikasi.kanalUntuk(jenis)) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_notifikasi)
                .setColor(c.getColor(R.color.merek))
                .setContentTitle(judul)
                .setContentText(pesan)
                .setStyle(new Notification.BigTextStyle().bigText(pesan))
                .setSubText(n.optString("pengirim", ""))
                .setWhen(waktu > 0 ? waktu : System.currentTimeMillis())
                .setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(ketuk)
                .setCategory(pengingat ? Notification.CATEGORY_REMINDER : Notification.CATEGORY_MESSAGE);
        if (Build.VERSION.SDK_INT < 26) {
            // Android 6–7: bunyi, getar & lampu bawaan HP; prioritas tinggi = muncul di atas layar.
            b.setPriority(Notification.PRIORITY_HIGH)
                    .setDefaults(Notification.DEFAULT_SOUND | Notification.DEFAULT_LIGHTS)
                    .setVibrate(Notifikasi.getarUntuk(jenis));
        }
        nm.notify(Notifikasi.idTampil(id), b.build());
        return true;
    }

    // ------------------------------------------------------------------ Sesi & jadwal

    /**
     * Simpan sesi yang dibaca dari halaman LMS. Token kosong/tidak sah (keluar dari LMS) menghentikan pemeriksaan.
     * @return true bila ini sesi baru (baru login), agar aplikasi dapat meminta izin notifikasi.
     */
    static boolean simpanSesi(Context c, String token, String api) {
        SharedPreferences sp = simpanan(c);
        if (!Notifikasi.tokenSah(token) || !Notifikasi.alamatApiSah(api)) {
            if (!sp.getString(K_TOKEN, "").isEmpty()) lupakanSesi(c);
            return false;
        }
        boolean baru = !token.equals(sp.getString(K_TOKEN, "")) || !api.equals(sp.getString(K_API, ""));
        if (baru) {
            sp.edit().putString(K_TOKEN, token).putString(K_API, api).remove(K_TERAKHIR).putBoolean(K_SIAP, false).apply();
        }
        aktifkan(c, baru);
        return baru;
    }

    /** Jadwalkan pemeriksaan bila notifikasi boleh tampil; bila tidak, hentikan agar tidak membebani server. */
    static void aktifkan(Context c, boolean periksaSekarang) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null || !Notifikasi.tokenSah(simpanan(c).getString(K_TOKEN, ""))) return;
        if (!bolehTampil(c)) {
            hentikan(c);
            return;
        }
        ComponentName layanan = new ComponentName(c, LayananNotifikasi.class);
        if (!adaJob(js, JOB_BERKALA)) {
            JobInfo.Builder b = new JobInfo.Builder(JOB_BERKALA, layanan)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true); // tetap berjalan setelah HP dinyalakan ulang
            if (Build.VERSION.SDK_INT >= 24) b.setPeriodic(JEDA_MS, KELONGGARAN_MS);
            else b.setPeriodic(JEDA_MS);
            js.schedule(b.build());
        }
        if (periksaSekarang || !simpanan(c).getBoolean(K_SIAP, false)) {
            js.schedule(new JobInfo.Builder(JOB_AWAL, layanan).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        }
    }

    private static boolean adaJob(JobScheduler js, int id) {
        if (Build.VERSION.SDK_INT >= 24) return js.getPendingJob(id) != null;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == id) return true;
        return false;
    }

    private static void hentikan(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        js.cancel(JOB_BERKALA);
        js.cancel(JOB_AWAL);
        js.cancel(JOB_UJI);
    }

    /** Keluar dari LMS / sesi berakhir: hapus token, hentikan pemeriksaan, bersihkan notifikasi yang tampil. */
    private static void lupakanSesi(Context c) {
        simpanan(c).edit().remove(K_TOKEN).remove(K_API).remove(K_TERAKHIR).remove(K_SIAP)
                .remove(K_CEK_WAKTU).remove(K_CEK_TUTUP).remove(K_CEK_HASIL).remove(K_CEK_KET).apply();
        hentikan(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancelAll();
    }

    /** Izin notifikasi (Android 13+) cukup diminta sekali; selanjutnya pengguna mengaturnya di Setelan. */
    static boolean tandaiTanyaIzin(Context c) {
        return tandaiSekali(c, K_SUDAH_TANYA);
    }

    /** true hanya pada panggilan pertama untuk kunci ini (mis. tawaran izin latar belakang yang cukup sekali). */
    static boolean tandaiSekali(Context c, String kunci) {
        SharedPreferences sp = simpanan(c);
        if (sp.getBoolean(kunci, false)) return false;
        sp.edit().putBoolean(kunci, true).apply();
        return true;
    }

    static boolean sudahTanyaIzin(Context c) {
        return simpanan(c).getBoolean(K_SUDAH_TANYA, false);
    }

    /** Ada sesi login yang notifikasinya diperiksa di latar belakang. */
    static boolean adaSesi(Context c) {
        return Notifikasi.tokenSah(simpanan(c).getString(K_TOKEN, ""));
    }

    /**
     * Uji jalur latar belakang yang sebenarnya (tombol "Uji saat aplikasi ditutup"): sekitar 1 menit lagi Android
     * menjalankan pemeriksaan ke server seperti biasa, lalu hasilnya tampil sebagai notifikasi berbunyi. Bila HP
     * menghentikan Nura LMS di latar belakang, notifikasi uji tidak muncul: tanda pengaturan HP perlu diubah.
     * @return false bila penjadwal Android tidak tersedia
     */
    static boolean mulaiUji(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (js == null) return false;
        if (nm != null) nm.cancel(Notifikasi.idTampil(ID_UJI_LATAR));
        js.schedule(new JobInfo.Builder(JOB_UJI, new ComponentName(c, LayananNotifikasi.class))
                .setMinimumLatency(JEDA_UJI_MS)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build());
        aktifkan(c, false); // pastikan pemeriksaan berkala juga terjadwal
        return true;
    }

    private static void tampilkanHasilUji(Context c, String galat) {
        JSONObject n = new JSONObject();
        try {
            n.put("id", ID_UJI_LATAR);
            n.put("judul", c.getString(galat == null ? R.string.uji_latar_berhasil : R.string.uji_latar_gagal));
            n.put("pesan", galat == null ? c.getString(R.string.uji_latar_berhasil_ket) : c.getString(R.string.uji_latar_gagal_ket, galat));
            n.put("pengirim", c.getString(R.string.app_name));
        } catch (JSONException e) {
            return;
        }
        tampilkan(c, n);
    }

    /**
     * Notifikasi percobaan (tombol "Coba notifikasi HP" di halaman Notifikasi): bunyi, getar, dan tampilannya sama
     * dengan pesan baru yang datang saat aplikasi ditutup. false bila notifikasi tidak diizinkan.
     */
    static boolean tampilkanUji(Context c) {
        if (!bolehTampil(c)) return false;
        JSONObject n = new JSONObject();
        try {
            n.put("id", "uji-notifikasi-hp");
            n.put("judul", c.getString(R.string.uji_judul));
            n.put("pesan", c.getString(R.string.uji_pesan));
            n.put("pengirim", c.getString(R.string.app_name));
        } catch (JSONException e) {
            return false;
        }
        tampilkan(c, n);
        return true;
    }
}
