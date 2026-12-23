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
import android.service.notification.StatusBarNotification;
import android.util.Log;
import android.util.SparseArray;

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
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Notifikasi HP: menampilkan pesan baru di bilah notifikasi, juga ketika aplikasi ditutup. Pesan tiba lewat dua jalan:
 * <ul>
 *   <li><b>push langsung</b> ({@link PushLangsung}): server mengirim pesan ke HP ini begitu pesan dibuat;</li>
 *   <li><b>pemeriksaan berkala</b> (cadangan, mis. HP tanpa layanan Google Play): aplikasi bertanya ke server (aksi
 *       notif.ringkas, sama dengan tampilan web) lewat alarm ±10 menit & Pemantau pesan ({@link Penjadwal}), dan
 *       JobScheduler ±15 menit (kelas ini).</li>
 * </ul>
 * Pesan yang datang lewat keduanya hanya ditampilkan sekali. Token sesi dan alamat server dibaca dari halaman LMS di
 * WebView (MainActivity#sinkronSesi) dan disimpan di penyimpanan pribadi aplikasi.
 */
public class LayananNotifikasi extends JobService {

    private static final int JOB_BERKALA = 1001;
    private static final int JOB_AWAL = 1002;
    private static final int JOB_UJI = 1003; // dipakai 1.3.0; kini uji lewat alarm (Penjadwal), tetap dibatalkan
    private static final int JOB_PUSH = 1004; // mendaftarkan push langsung begitu ada internet
    private static final String ID_UJI_LATAR = "uji-latar-belakang";
    /** Alarm & JobScheduler dapat berbunyi berdekatan: pemeriksaan berkala cukup sekali dalam jeda ini. */
    private static final long JEDA_MIN_MS = 4 * 60 * 1000L;
    private static final String TAG = "NuraLMS";
    private static final long JEDA_MS = 15 * 60 * 1000L; // batas terkecil yang diizinkan Android
    private static final long KELONGGARAN_MS = 5 * 60 * 1000L;
    private static final int MAKS_JAWABAN = 512 * 1024;
    private static final String BERKAS = "notifikasi";
    private static final String K_TOKEN = "token";
    private static final String K_API = "api";
    private static final String K_TERAKHIR = "terakhir";
    private static final String K_SIAP = "siap";
    private static final String K_SUDAH_TANYA = "sudahTanyaIzin";
    private static final String K_TAMPIL = "tampilId"; // id pesan yang sudah ditampilkan, dari push maupun pemeriksaan
    private static final int MAKS_TAMPIL = 60;
    static final String K_SUDAH_TANYA_LATAR = "sudahTanyaLatar";
    static final String K_SUDAH_TANYA_OTOMATIS = "sudahTanyaOtomatis";
    // Catatan pemeriksaan terakhir, ditampilkan di daftar periksa halaman Notifikasi (lihat PengaturHp#status).
    static final String K_CEK_WAKTU = "cekWaktu";
    static final String K_CEK_TUTUP = "cekTutup"; // pemeriksaan terakhir yang berjalan saat aplikasi ditutup
    static final String K_CEK_HASIL = "cekHasil";
    static final String K_CEK_KET = "cekKet";
    static final String K_UJI_JADWAL = "ujiJadwal"; // waktu uji "saat aplikasi ditutup" dijadwalkan berbunyi
    static final String K_UJI_JALAN = "ujiJalan"; // waktu uji itu benar-benar berjalan
    static final String K_UJI_HASIL = "ujiHasil";
    static final String K_UJI_TERBUKA = "ujiTerbuka"; // uji berjalan saat aplikasi sedang dibuka (belum membuktikan apa-apa)
    static final String K_UJI_BERBUNYI = "ujiBerbunyi"; // waktu alarm uji berbunyi (sebelum memeriksa server)
    /** Asal pemeriksaan untuk {@link #jalankanPeriksa}. */
    static final int SUMBER_JOB = 0;
    static final int SUMBER_AWAL = 1;
    static final int SUMBER_ALARM = 2;
    static final int SUMBER_UJI = 3;
    static final int SUMBER_PUSH = 4; // push tiba tanpa isi: isinya diambil saat itu juga
    /** Satu pemeriksaan pada satu waktu (alarm, JobScheduler & uji dapat berbunyi bersamaan). */
    private static final ReentrantLock KUNCI = new ReentrantLock();
    /** Menjaga daftar pesan yang sudah ditampilkan (push & pemeriksaan berkala dapat tiba bersamaan). */
    private static final Object TAMPIL = new Object();
    /** Uji menunggu pemeriksaan lain paling lama sekian, lalu tetap berjalan (penerima alarm dibatasi ±60 detik). */
    private static final long TUNGGU_UJI_MS = 10_000L;
    /** Push tanpa isi: tunggu pemeriksaan yang sudah berjalan (mungkin belum memuat pesan terbaru), lalu periksa lagi. */
    static final long TUNGGU_PUSH_MS = 1_500L;
    /** Batas waktu seluruh pemeriksaan dari JobScheduler. */
    private static final long BATAS_JOB_MS = 60_000L;
    /** Hasil {@link #periksa}: belum login / sesi berakhir (selain itu = jumlah notifikasi yang ditampilkan). */
    static final int TANPA_SESI = -1;
    static final int SESI_BERAKHIR = -2;

    /** true selama layar aplikasi terbuka: notifikasi sudah tampil di halaman, tidak perlu di bilah notifikasi. */
    static volatile boolean aplikasiTerbuka;

    private final SparseArray<Thread> kerja = new SparseArray<>(); // utas per id pekerjaan

    @Override
    public boolean onStartJob(JobParameters p) {
        int id = p.getJobId();
        if (id == JOB_UJI) return false; // sisa jadwal uji versi 1.3.0
        Thread t = new Thread(() -> {
            boolean ulang = false;
            try {
                Context c = getApplicationContext();
                if (id == JOB_PUSH) {
                    PushLangsung.kerjakan(c, false); // yang gagal dijadwalkan ulang di sana
                } else {
                    boolean awal = id == JOB_AWAL;
                    if (adaSesi(c)) Penjadwal.pastikanAlarm(c); // pasang ulang alarm yang hilang
                    String sebab = jalankanPeriksa(c, awal ? SUMBER_AWAL : SUMBER_JOB, BATAS_JOB_MS);
                    ulang = awal && sebab != null && adaSesi(c); // pemeriksaan berkala cukup menunggu putaran berikutnya
                    PushLangsung.berkala(c);
                }
            } catch (RuntimeException | LinkageError e) {
                Log.w(TAG, "Pekerjaan terjadwal " + id + " gagal", e);
            } finally {
                jobFinished(p, ulang);
            }
        }, "nura-notifikasi");
        kerja.put(id, t);
        t.start();
        return true;
    }

    /** Daftarkan push langsung di latar belakang, begitu ada internet dan paling cepat tundaMs lagi. */
    static void jadwalkanPush(Context c, long tundaMs) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return; // alarm berkala mencobanya lagi
        try {
            js.schedule(new JobInfo.Builder(JOB_PUSH, new ComponentName(c, LayananNotifikasi.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setMinimumLatency(tundaMs <= 0 ? 0 : tundaMs + 2_000L) // sedikit sesudah waktu coba lagi yang dicatat
                    .setPersisted(true)
                    .build());
        } catch (IllegalArgumentException | IllegalStateException e) {
            Log.w(TAG, "Pendaftaran push tidak dapat dijadwalkan", e);
        }
    }

    /** Periksa pesan begitu ada internet: push tanpa isi sudah tiba, tetapi isinya belum dapat diambil. */
    static void jadwalkanPeriksa(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        JobInfo.Builder b = new JobInfo.Builder(JOB_AWAL, new ComponentName(c, LayananNotifikasi.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
        if (Build.VERSION.SDK_INT >= 31) b.setExpedited(true);
        try {
            js.schedule(b.build());
        } catch (IllegalArgumentException | IllegalStateException e) {
            Log.w(TAG, "Pemeriksaan pesan tidak dapat dijadwalkan", e);
        }
    }

    /**
     * Satu pemeriksaan pesan dari pemicu mana pun (alarm, JobScheduler, uji), satu per satu. Hasilnya dicatat untuk
     * daftar periksa di halaman Notifikasi; uji juga menampilkan hasilnya sebagai notifikasi berbunyi.
     * Pemicu berkala dilewati bila pemeriksaan lain sedang berjalan; uji & push menunggunya sebentar lalu tetap berjalan.
     * @param batasMs batas waktu seluruh permintaan (0 = batas bawaan)
     * @return null bila berhasil (atau dilewati karena baru saja/sedang diperiksa), selain itu sebab gagalnya
     */
    static String jalankanPeriksa(Context c, int sumber, long batasMs) {
        boolean terkunci;
        long tunggu = sumber == SUMBER_UJI ? TUNGGU_UJI_MS : sumber == SUMBER_PUSH ? TUNGGU_PUSH_MS : 0;
        try {
            terkunci = tunggu > 0 ? KUNCI.tryLock(tunggu, TimeUnit.MILLISECONDS) : KUNCI.tryLock();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            terkunci = false;
        }
        if (!terkunci && tunggu == 0) {
            Riwayat.catat(c, namaSumber(sumber) + " → dilewati, pemeriksaan lain sedang berjalan");
            return null;
        }
        try {
            return periksaDanCatat(c, sumber, batasMs);
        } finally {
            if (terkunci) KUNCI.unlock();
        }
    }

    private static String periksaDanCatat(Context c, int sumber, long batasMs) {
        SharedPreferences sp = simpanan(c);
        long kini = System.currentTimeMillis();
        boolean tertutup = !aplikasiTerbuka;
        String asal = namaSumber(sumber) + (tertutup ? " (aplikasi ditutup)" : " (aplikasi terbuka)");
        if ((sumber == SUMBER_ALARM || sumber == SUMBER_JOB)
                && !Notifikasi.perluPeriksa(kini, sp.getLong(K_CEK_WAKTU, 0), JEDA_MIN_MS)
                && "ok".equals(sp.getString(K_CEK_HASIL, ""))) {
            Riwayat.catat(c, asal + " → dilewati, baru saja diperiksa");
            return null;
        }
        String sebab;
        String rinci = "";
        int hasil = 0;
        try {
            hasil = periksa(c, batasMs);
            sebab = hasil == TANPA_SESI ? c.getString(R.string.cek_tanpa_sesi)
                    : hasil == SESI_BERAKHIR ? c.getString(R.string.cek_sesi_berakhir) : null;
        } catch (IOException | RuntimeException | LinkageError e) {
            // LinkageError: API yang berbeda di sebagian ROM HP; pemeriksaan tidak boleh menutup aplikasi.
            sebab = sebabGalat(c, e);
            rinci = " [" + e.getClass().getSimpleName() + "; " + PengaturHp.kondisi(c) + "]";
        }
        catat(c, tertutup, sebab);
        Riwayat.catat(c, asal + " → " + (sebab == null ? "berhasil, " + hasil + " notifikasi baru ditampilkan" : "gagal: " + sebab + rinci));
        if (sumber == SUMBER_UJI) tampilkanHasilUji(c, sebab, tertutup);
        Log.i(TAG, "periksa (sumber " + sumber + (tertutup ? ", aplikasi ditutup" : "") + "): " + (sebab == null ? "berhasil" : sebab));
        return sebab;
    }

    private static String namaSumber(int sumber) {
        switch (sumber) {
            case SUMBER_AWAL:
                return "pemeriksaan awal";
            case SUMBER_ALARM:
                return "alarm berkala";
            case SUMBER_UJI:
                return "uji";
            case SUMBER_PUSH:
                return "push tanpa isi";
            default:
                return "jadwal Android";
        }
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
        Thread t = kerja.get(p.getJobId());
        if (t != null) t.interrupt();
        return true;
    }

    // ------------------------------------------------------------------ Pemeriksaan

    private static SharedPreferences simpanan(Context c) {
        return c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
    }

    /** @return jumlah notifikasi yang ditampilkan, atau {@link #TANPA_SESI} / {@link #SESI_BERAKHIR} */
    static int periksa(Context c, long batasMs) throws IOException {
        SharedPreferences sp = simpanan(c);
        String token = sp.getString(K_TOKEN, "");
        String api = sp.getString(K_API, "");
        String terakhir = sp.getString(K_TERAKHIR, "");
        boolean siap = sp.getBoolean(K_SIAP, false);
        if (!Notifikasi.tokenSah(token) || !Notifikasi.alamatApiSah(api)) {
            hentikan(c, "belum login di aplikasi ini");
            return TANPA_SESI;
        }
        JSONObject jawaban;
        try {
            jawaban = new JSONObject(minta(api, Notifikasi.badanPermintaan(token, terakhir), batasMs));
        } catch (JSONException e) {
            throw new IOException("Jawaban server tidak terbaca", e);
        }
        if (!token.equals(simpanan(c).getString(K_TOKEN, ""))) return 0; // sesi berganti selama menunggu jawaban
        if (!jawaban.optBoolean("ok")) {
            if ("AUTH".equals(jawaban.optString("kode"))) {
                sesiBerakhir(c); // berhenti memeriksa sampai login lagi; push langsung tetap jalan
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
                if (tampilkanSekali(c, item.optJSONObject(i))) tampil++;
            }
        }
        String baru = data.optString("terakhir", "");
        SharedPreferences.Editor e = simpanan(c).edit().putBoolean(K_SIAP, true);
        if (Notifikasi.waktuSah(baru)) e.putString(K_TERAKHIR, baru);
        e.apply();
        return tampil;
    }

    /**
     * POST ke /exec Apps Script, lalu ikuti pengalihan ke script.googleusercontent.com untuk mengambil jawaban.
     * @param batasMs batas waktu seluruh permintaan termasuk pengalihan (0 = bawaan: 15 dtk sambung, 30 dtk baca)
     */
    static String minta(String api, String badan, long batasMs) throws IOException {
        long akhir = batasMs > 0 ? System.currentTimeMillis() + batasMs : 0;
        HttpURLConnection k = buka(api, akhir);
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
            k = buka(tujuan, akhir);
            kode = k.getResponseCode();
        }
        try {
            if (kode != 200) throw new IOException("HTTP " + kode);
            return baca(k.getInputStream());
        } finally {
            k.disconnect();
        }
    }

    private static HttpURLConnection buka(String alamat, long akhir) throws IOException {
        int sambung = 15000;
        int baca = 30000;
        if (akhir > 0) {
            long sisa = akhir - System.currentTimeMillis();
            if (sisa < 2000) throw new SocketTimeoutException("Batas waktu pemeriksaan habis");
            sambung = (int) Math.min(sambung, sisa / 2);
            baca = (int) Math.min(baca, sisa);
        }
        HttpURLConnection k = (HttpURLConnection) new URL(alamat).openConnection();
        k.setInstanceFollowRedirects(false);
        k.setConnectTimeout(sambung);
        k.setReadTimeout(baca);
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
        NotificationChannel pemantau = new NotificationChannel(Notifikasi.KANAL_PEMANTAU, c.getString(R.string.kanal_pemantau), NotificationManager.IMPORTANCE_MIN);
        pemantau.setDescription(c.getString(R.string.kanal_pemantau_ket));
        pemantau.setSound(null, null);
        pemantau.enableVibration(false);
        pemantau.setShowBadge(false);
        nm.createNotificationChannels(Arrays.asList(pesan, pengingat, pemantau));
        if (nm.getNotificationChannel(Notifikasi.KANAL_LAMA) != null) nm.deleteNotificationChannel(Notifikasi.KANAL_LAMA);
    }

    /**
     * Tampilkan n sekali saja: push langsung dan pemeriksaan berkala dapat membawa pesan yang sama.
     * @return false bila sudah pernah ditampilkan atau tidak lengkap
     */
    private static boolean tampilkanSekali(Context c, JSONObject n) {
        if (n == null) return false;
        String id = n.optString("id", "");
        synchronized (TAMPIL) {
            if (PushAturan.sudahTampil(simpanan(c).getString(K_TAMPIL, ""), id) || !tampilkan(c, n)) return false;
            tandaiTampil(c, id);
            return true;
        }
    }

    private static void tandaiTampil(Context c, String id) {
        synchronized (TAMPIL) {
            SharedPreferences sp = simpanan(c);
            sp.edit().putString(K_TAMPIL, PushAturan.tandaiTampil(sp.getString(K_TAMPIL, ""), id, MAKS_TAMPIL)).apply();
        }
    }

    /**
     * Pesan dari push langsung (terbaru lebih dulu). Aplikasi sedang terbuka: halaman LMS yang memunculkannya. Aplikasi
     * ditutup, atau halamannya belum siap: notifikasi HP.
     * @return keterangan untuk riwayat
     */
    static String tampilkanPush(Context c, JSONArray item, String uid) {
        if (aplikasiTerbuka && MainActivity.serahkan(item.toString(), uid)) {
            for (int i = item.length() - 1; i >= 0; i--) {
                JSONObject n = item.optJSONObject(i);
                if (n != null) tandaiTampil(c, n.optString("id", ""));
            }
            return "ditampilkan di halaman LMS yang terbuka";
        }
        if (!bolehTampil(c)) return "TIDAK tampil: notifikasi Nura LMS tidak diizinkan";
        int tampil = 0;
        String terakhir = "";
        for (int i = item.length() - 1; i >= 0; i--) {
            JSONObject n = item.optJSONObject(i);
            if (!tampilkanSekali(c, n)) continue;
            tampil++;
            terakhir = n.optString("id", "");
        }
        return tampil == 0 ? "sudah pernah ditampilkan" : tampil + " notifikasi " + keadaanDiBilah(c, Notifikasi.idTampil(terakhir));
    }

    /** Push tanpa isi, tetapi sesi login sudah berakhir: beri tahu bahwa ada pesan; isinya terbaca setelah login. */
    static boolean tampilkanAdaPesan(Context c) {
        if (!bolehTampil(c)) return false;
        try {
            return tampilkan(c, new JSONObject().put("id", "ada-pesan-baru")
                    .put("judul", c.getString(R.string.ada_pesan_judul))
                    .put("pesan", c.getString(R.string.ada_pesan_ket)));
        } catch (JSONException e) {
            return false;
        }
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
        if (n.optBoolean("sekali")) b.setOnlyAlertOnce(true); // pembaruan notifikasi yang sama tidak berbunyi lagi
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
     * Simpan sesi yang dibaca dari halaman LMS. Tanpa token yang sah, pemeriksaan pesan berhenti: pengguna keluar dari
     * akun, atau (habis = true) sesi loginnya berakhir sendiri.
     * @param uid id pengguna yang sedang masuk; kosong bila halaman belum mengetahuinya
     * @return true bila ini sesi baru (baru login), agar aplikasi dapat meminta izin notifikasi.
     */
    static boolean simpanSesi(Context c, String token, String api, String uid, boolean habis) {
        SharedPreferences sp = simpanan(c);
        Notifikasi.Sesi keadaan = Notifikasi.keadaanSesi(token, api, habis);
        if (keadaan != Notifikasi.Sesi.MASUK) {
            boolean ada = !sp.getString(K_TOKEN, "").isEmpty();
            if (keadaan == Notifikasi.Sesi.HABIS && ada) sesiBerakhir(c);
            if (keadaan == Notifikasi.Sesi.KELUAR && (ada || PushLangsung.terdaftar(c))) lupakanSesi(c);
            return false;
        }
        if (PushLangsung.aturAkun(c, uid)) bersihkanBilah(c); // notifikasi akun sebelumnya
        boolean baru = !token.equals(sp.getString(K_TOKEN, "")) || !api.equals(sp.getString(K_API, ""));
        if (baru) {
            sp.edit().putString(K_TOKEN, token).putString(K_API, api).remove(K_TERAKHIR).putBoolean(K_SIAP, false).apply();
            PushLangsung.sesiBaru(c);
            Riwayat.catat(c, "login: pemeriksaan pesan diaktifkan");
        }
        aktifkan(c, baru);
        return baru;
    }

    /** Jadwalkan pemeriksaan bila notifikasi boleh tampil; bila tidak, hentikan agar tidak membebani server. */
    static void aktifkan(Context c, boolean periksaSekarang) {
        if (!adaSesi(c)) return;
        PushLangsung.pastikan(c);
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        if (!bolehTampil(c)) {
            hentikan(c, "notifikasi Nura LMS tidak diizinkan");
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
        Penjadwal.pastikanAlarm(c);
        Penjadwal.pastikanPemantau(c);
    }

    private static boolean adaJob(JobScheduler js, int id) {
        if (Build.VERSION.SDK_INT >= 24) return js.getPendingJob(id) != null;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == id) return true;
        return false;
    }

    private static void hentikan(Context c, String alasan) {
        if (simpanan(c).contains(Penjadwal.K_ALARM_BERIKUT) || PemantauPesan.berjalan) {
            Riwayat.catat(c, "pemeriksaan pesan dihentikan: " + alasan);
        }
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) {
            Penjadwal.batalkan(c);
            Penjadwal.hentikanPemantau(c);
            return;
        }
        js.cancel(JOB_BERKALA);
        js.cancel(JOB_AWAL);
        js.cancel(JOB_UJI);
        Penjadwal.batalkan(c);
        Penjadwal.hentikanPemantau(c);
    }

    /** Keluar dari akun: hapus sesi & pendaftaran push, hentikan pemeriksaan, bersihkan notifikasi yang tampil. */
    private static void lupakanSesi(Context c) {
        hapusSesi(c, "keluar dari LMS");
        simpanan(c).edit().remove(K_TAMPIL).apply();
        PushLangsung.lupakan(c);
        bersihkanBilah(c);
    }

    private static void bersihkanBilah(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancelAll();
    }

    /**
     * Sesi login habis (14 hari sejak login) atau diakhiri server: HP tidak dapat lagi bertanya ke server sampai login
     * lagi. Push langsung tetap diterima karena isi pesannya ada di dalam push; server sendiri yang berhenti mengirim
     * bila akunnya keluar, dinonaktifkan, atau sandinya diganti.
     */
    static void sesiBerakhir(Context c) {
        hapusSesi(c, "sesi login berakhir");
    }

    private static void hapusSesi(Context c, String alasan) {
        simpanan(c).edit().remove(K_TOKEN).remove(K_API).remove(K_TERAKHIR).remove(K_SIAP)
                .remove(K_CEK_WAKTU).remove(K_CEK_TUTUP).remove(K_CEK_HASIL).remove(K_CEK_KET)
                .remove(K_UJI_JADWAL).remove(K_UJI_JALAN).remove(K_UJI_HASIL).remove(K_UJI_TERBUKA).remove(K_UJI_BERBUNYI).apply();
        hentikan(c, alasan);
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
        return Notifikasi.tokenSah(tokenSesi(c));
    }

    static String tokenSesi(Context c) {
        return simpanan(c).getString(K_TOKEN, "");
    }

    static String alamatApi(Context c) {
        return simpanan(c).getString(K_API, "");
    }

    /**
     * Uji jalur latar belakang yang sebenarnya (tombol "Uji saat aplikasi ditutup"): sekitar 1 menit lagi alarm yang
     * sama dengan pemeriksaan berkala berbunyi, aplikasi memeriksa server (tanpa menunggu internet), lalu hasilnya
     * tampil sebagai notifikasi berbunyi. Bila HP menghentikan Nura LMS saat ditutup, notifikasi uji tidak muncul, dan
     * halaman Notifikasi menandai uji yang tidak berjalan.
     * @return false bila alarm tidak dapat dipasang
     */
    static boolean mulaiUji(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(Notifikasi.idTampil(ID_UJI_LATAR));
        aktifkan(c, false); // pastikan pemeriksaan berkala & Pemantau pesan juga berjalan
        long waktu;
        try {
            waktu = Penjadwal.jadwalkanUji(c);
        } catch (RuntimeException e) {
            Log.w(TAG, "Alarm uji tidak dapat dipasang", e);
            return false;
        }
        simpanan(c).edit().putLong(K_UJI_JADWAL, waktu).remove(K_UJI_JALAN).remove(K_UJI_HASIL).remove(K_UJI_TERBUKA).remove(K_UJI_BERBUNYI).apply();
        Riwayat.catat(c, "uji dijadwalkan pukul " + Riwayat.jam(waktu) + (Penjadwal.alarmTepat(c) ? " (alarm tepat waktu)" : " (alarm TIDAK tepat waktu: izin Alarm & pengingat mati)")
                + ", Pemantau pesan " + (PemantauPesan.berjalan ? "berjalan" : Penjadwal.pemantauDiminta(c) ? "BELUM berjalan" : "dimatikan"));
        return true;
    }

    /** Alarm uji berbunyi: tampilkan segera (sebelum menghubungi server) bahwa Nura LMS berjalan walau ditutup. */
    static void tampilkanUjiMulai(Context c) {
        try {
            long kini = System.currentTimeMillis();
            long jadwal = simpanan(c).getLong(K_UJI_JADWAL, 0);
            simpanan(c).edit().putLong(K_UJI_BERBUNYI, kini).apply();
            Riwayat.catat(c, "alarm uji berbunyi" + (jadwal > 0 ? " (" + Math.round((kini - jadwal) / 1000.0) + " dtk dari jadwal)" : "")
                    + (aplikasiTerbuka ? ", aplikasi sedang dibuka" : ", aplikasi ditutup"));
            if (!bolehTampil(c)) {
                Riwayat.catat(c, "notifikasi uji tidak dapat tampil: notifikasi Nura LMS tidak diizinkan");
                return;
            }
            JSONObject n = new JSONObject();
            n.put("id", ID_UJI_LATAR);
            n.put("judul", c.getString(R.string.uji_mulai_judul));
            n.put("pesan", c.getString(R.string.uji_mulai_ket));
            n.put("pengirim", c.getString(R.string.app_name));
            if (tampilkan(c, n)) Riwayat.catat(c, "notifikasi \"uji berjalan\" " + keadaanDiBilah(c, Notifikasi.idTampil(ID_UJI_LATAR)));
        } catch (JSONException | RuntimeException e) {
            Log.w(TAG, "Notifikasi uji berjalan tidak dapat ditampilkan", e);
        }
    }

    /**
     * Apakah notifikasi dengan id ini benar-benar ada di bilah notifikasi (tidak dibuang sistem atau pengelola
     * notifikasi HP). Android menampilkannya sesaat setelah notify(), jadi ditunggu paling lama ±1 detik.
     */
    private static String keadaanDiBilah(Context c, int id) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return "tidak dapat diperiksa";
        try {
            for (int coba = 0; coba < 5; coba++) {
                for (StatusBarNotification s : nm.getActiveNotifications()) if (s.getId() == id) return "ada di bilah notifikasi";
                Thread.sleep(200);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "tidak dapat diperiksa";
        } catch (RuntimeException e) {
            return "tidak dapat diperiksa (" + e.getClass().getSimpleName() + ")";
        }
        return "dikirim, tetapi TIDAK ada di bilah notifikasi (dibuang HP?)";
    }

    private static void tampilkanHasilUji(Context c, String galat, boolean tertutup) {
        simpanan(c).edit().putLong(K_UJI_JALAN, System.currentTimeMillis()).putString(K_UJI_HASIL, galat == null ? "ok" : galat)
                .putBoolean(K_UJI_TERBUKA, !tertutup).apply();
        JSONObject n = new JSONObject();
        try {
            String ket = galat == null ? c.getString(R.string.uji_latar_berhasil_ket) : c.getString(R.string.uji_latar_gagal_ket, galat);
            n.put("id", ID_UJI_LATAR);
            n.put("judul", c.getString(galat == null ? R.string.uji_latar_berhasil : R.string.uji_latar_gagal));
            n.put("pesan", tertutup ? ket : c.getString(R.string.uji_latar_terbuka) + "\n\n" + ket);
            n.put("pengirim", c.getString(R.string.app_name));
            n.put("sekali", true); // notifikasi "uji berjalan" sudah berbunyi
        } catch (JSONException e) {
            return;
        }
        boolean tampil = tampilkan(c, n);
        Riwayat.catat(c, "notifikasi hasil uji " + (!tampil ? "tidak dapat dibuat"
                : !bolehTampil(c) ? "tidak tampil: notifikasi Nura LMS tidak diizinkan" : keadaanDiBilah(c, Notifikasi.idTampil(ID_UJI_LATAR))));
        Log.i(TAG, "uji-latar: " + (tampil ? "notifikasi tampil" : "notifikasi tidak dapat tampil") + " (" + (galat == null ? "berhasil" : galat) + ")");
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
