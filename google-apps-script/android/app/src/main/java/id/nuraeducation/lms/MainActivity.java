package id.nuraeducation.lms;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.Locale;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Aplikasi Android Nura LMS: membuka tampilan web Nura LMS (GitHub Pages) di WebView.
 * Server & data tetap di Google Apps Script; aplikasi tidak menyimpan data sendiri selain sesi login di WebView.
 */
public class MainActivity extends Activity {

    /** Dikirim saat notifikasi HP diketuk: buka halaman Notifikasi. */
    static final String AKSI_NOTIFIKASI = "id.nuraeducation.lms.NOTIFIKASI";

    private static final int KODE_PILIH_FILE = 7;
    private static final int KODE_IZIN_NOTIFIKASI = 8;
    private static final String TAG = "NuraLMS";
    /** Mesin WebView berhenti lagi dalam selang ini setelah dibuat ulang: jangan dibuat ulang terus-menerus. */
    private static final long JEDA_WEB_MATI_MS = 60_000L;
    private static long waktuWebMati = -JEDA_WEB_MATI_MS;
    /** Layar yang terakhir dibuka: push yang tiba saat aplikasi terbuka diserahkan ke halamannya. */
    private static WeakReference<MainActivity> layar = new WeakReference<>(null);
    /** Halaman LMS yang sibuk lebih lama dari ini: pesannya ditampilkan sebagai notifikasi HP. */
    private static final long TUNGGU_HALAMAN_MS = 2_000L;

    /**
     * Membaca sesi login, alamat server, dan id pengguna dari halaman LMS (frame utama saja), sekaligus memberi tahu
     * halaman status notifikasi HP (window.NuraHP, lihat PengaturHp#status) lalu memicu event "nurahp" agar halaman
     * Notifikasi memperbarui daftar periksanya. h = sesi login habis sendiri, bukan karena pengguna keluar dari akun.
     * Tidak memakai addJavascriptInterface, jadi halaman lain (mis. iframe video) tidak dapat memanggil kode aplikasi;
     * halaman LMS meminta aksi lewat tautan nurahp://.
     */
    private static final String JS_SESI = "(function(){try{var c=window.NURA_CONFIG||{};window.NuraHP=%s;"
            + "try{window.dispatchEvent(new Event('nurahp'));}catch(e){}"
            + "if(!c.apiUrl)return '';" // baru mulai dimuat, atau bukan halaman LMS: keadaan login belum diketahui
            + "return JSON.stringify({t:localStorage.getItem('nura_lms_token')||'',a:c.apiUrl,"
            + "u:String((window.S&&S.user&&S.user.id)||''),h:localStorage.getItem('nura_lms_habis')||''});}catch(e){return '';}})()";
    private static final String STATUS_CADANGAN = "{\"notifikasi\":true,\"izin\":false}";
    private static final String JS_BUKA_NOTIFIKASI = "(function(){if(window.S&&S.user&&typeof go==='function'){go('notifikasi',{});}else{location.hash='notifikasi';}})()";

    private FrameLayout akar;
    private WebView web;
    private View panelOffline;
    private ProgressBar progres;
    private Tautan tautan;

    private ValueCallback<Uri[]> pilihFile;
    private Uri fotoKamera;

    private View layarPenuh;
    private WebChromeClient.CustomViewCallback tutupLayarPenuh;
    private boolean gagalMuat;
    private boolean webMati; // mesin WebView berhenti; objek WebView ini tidak boleh dipakai lagi

    private AlertDialog dialogLatar; // tawaran izin latar belakang / Mulai otomatis (sekali)

    private Object panggilKembali; // OnBackInvokedCallback (Android 13+); bertipe Object agar aman di Android lama
    private boolean kembaliTerdaftar;

    @Override
    protected void onCreate(Bundle simpanan) {
        super.onCreate(simpanan);
        tautan = new Tautan(BuildConfig.WEB_URL, BuildConfig.HOST_TAMBAHAN);
        String galatLalu = CatatanGalat.ambilDanHapus(this);
        try {
            setContentView(R.layout.activity_main); // membuat WebView
            akar = findViewById(R.id.akar);
            web = findViewById(R.id.web);
            aturWebView();
        } catch (RuntimeException | LinkageError e) {
            // Android System WebView tidak terpasang, dimatikan, atau sedang diperbarui: tampilkan petunjuk, jangan tertutup.
            Log.w(TAG, "WebView tidak dapat dibuat", e);
            tampilkanTanpaWeb(R.string.tanpa_web_keterangan, e);
            tampilkanGalatLalu(galatLalu);
            return;
        }
        panelOffline = findViewById(R.id.offline);
        progres = findViewById(R.id.progres);

        aturTepiLayar();
        findViewById(R.id.coba_lagi).setOnClickListener(v -> cobaLagi());

        if (simpanan == null || web.restoreState(simpanan) == null) {
            web.loadUrl(BuildConfig.WEB_URL + (dariNotifikasi(getIntent()) ? "#notifikasi" : ""));
        } else if (dariNotifikasi(getIntent())) {
            web.loadUrl(BuildConfig.WEB_URL + "#notifikasi");
        }
        tampilkanGalatLalu(galatLalu);
    }

    // ------------------------------------------------------------------ Galat

    /** Layar pengganti tanpa WebView: petunjuk memperbarui WebView & tombol membuka LMS di browser. */
    private void tampilkanTanpaWeb(int keterangan, Throwable sebab) {
        webMati = true;
        web = null;
        layarPenuh = null;
        tutupLayarPenuh = null;
        setContentView(R.layout.layar_tanpa_web);
        akar = findViewById(R.id.akar);
        aturTepiLayar();
        ((TextView) findViewById(R.id.tanpa_web_keterangan)).setText(keterangan);
        String detail = CatatanGalat.perangkat(this) + "\n" + LaporanGalat.jejak(sebab, 6);
        ((TextView) findViewById(R.id.tanpa_web_detail)).setText(detail);
        findViewById(R.id.perbarui_webview).setOnClickListener(v -> bukaPlayStore("com.google.android.webview"));
        findViewById(R.id.buka_browser).setOnClickListener(v -> bukaDiLuar(Uri.parse(BuildConfig.WEB_URL)));
    }

    private void bukaPlayStore(String paket) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + paket)));
        } catch (ActivityNotFoundException e) {
            bukaDiLuar(Uri.parse("https://play.google.com/store/apps/details?id=" + paket));
        }
    }

    /** Aplikasi tertutup sendiri sebelumnya: tampilkan penyebabnya sekali, agar dapat dikirim ke pengelola. */
    private void tampilkanGalatLalu(String laporan) {
        if (laporan == null || laporan.isEmpty() || isFinishing()) return;
        new AlertDialog.Builder(this)
                .setTitle(R.string.galat_judul)
                .setMessage(getString(R.string.galat_keterangan) + "\n\n" + laporan)
                .setPositiveButton(R.string.salin_detail, (d, w) -> salin(getString(R.string.galat_judul), laporan, R.string.detail_disalin))
                .setNegativeButton(R.string.tutup, null)
                .show();
    }

    private void salin(String judul, String teks, int pesan) {
        ClipboardManager cm = getSystemService(ClipboardManager.class);
        if (cm == null) return;
        cm.setPrimaryClip(ClipData.newPlainText(judul, teks));
        Toast.makeText(this, pesan, Toast.LENGTH_LONG).show();
    }

    /**
     * "📋 Laporan" di halaman Notifikasi: pengaturan HP, hasil uji, proses yang dihentikan HP, dan riwayat notifikasi,
     * untuk disalin atau dibagikan ke pengelola LMS (lihat PengaturHp#laporan).
     */
    private void tampilkanLaporan() {
        String teks = PengaturHp.laporan(this);
        TextView isi = new TextView(this);
        isi.setText(teks);
        isi.setTextIsSelectable(true);
        isi.setTypeface(Typeface.MONOSPACE);
        isi.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        int jarak = Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 16, getResources().getDisplayMetrics()));
        isi.setPadding(jarak, jarak / 2, jarak, 0);
        ScrollView gulir = new ScrollView(this);
        gulir.addView(isi);
        new AlertDialog.Builder(this)
                .setTitle(R.string.laporan_judul)
                .setView(gulir)
                .setPositiveButton(R.string.laporan_salin, (d, w) -> salin(getString(R.string.laporan_judul), teks, R.string.laporan_disalin))
                .setNeutralButton(R.string.laporan_bagikan, (d, w) -> bagikan(teks))
                .setNegativeButton(R.string.tutup, null)
                .show();
    }

    private void bagikan(String teks) {
        Intent kirim = new Intent(Intent.ACTION_SEND)
                .setType("text/plain")
                .putExtra(Intent.EXTRA_SUBJECT, getString(R.string.laporan_judul))
                .putExtra(Intent.EXTRA_TEXT, teks);
        try {
            startActivity(Intent.createChooser(kirim, getString(R.string.laporan_bagikan)));
        } catch (ActivityNotFoundException e) {
            salin(getString(R.string.laporan_judul), teks, R.string.laporan_disalin);
        }
    }

    // ------------------------------------------------------------------ Notifikasi HP

    private static boolean dariNotifikasi(Intent i) {
        return i != null && AKSI_NOTIFIKASI.equals(i.getAction());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (!dariNotifikasi(i) || webMati) return;
        String url = web.getUrl();
        if (!gagalMuat && url != null && tautan.tentukan(url) == Tautan.Tujuan.DALAM) web.evaluateJavascript(JS_BUKA_NOTIFIKASI, null);
        else web.loadUrl(BuildConfig.WEB_URL + "#notifikasi");
    }

    /** Halaman LMS (bukan panel "Tidak dapat terhubung") sedang tampil di WebView. */
    private boolean halamanSiap() {
        if (webMati || gagalMuat) return false;
        String url = web.getUrl();
        return url != null && tautan.tentukan(url) == Tautan.Tujuan.DALAM;
    }

    /**
     * Push tiba saat aplikasi terbuka: halaman LMS yang memunculkannya (lencana, kotak kecil, dan bunyi) saat itu juga.
     * Dipanggil dari utas latar belakang; menunggu jawaban halaman paling lama {@link #TUNGGU_HALAMAN_MS}.
     * @return false bila halaman belum siap atau akunnya berbeda, sehingga pesan perlu tampil sebagai notifikasi HP
     */
    static boolean serahkan(String item, String uid) {
        MainActivity a = layar.get();
        if (a == null) return false;
        ArrayBlockingQueue<Boolean> jawaban = new ArrayBlockingQueue<>(1);
        long sampai = System.currentTimeMillis() + TUNGGU_HALAMAN_MS - 300;
        a.runOnUiThread(() -> {
            if (LayananNotifikasi.aplikasiTerbuka && a.halamanSiap()) {
                a.web.evaluateJavascript(PushAturan.jsTiba(item, uid, sampai), hasil -> jawaban.offer("1".equals(hasil)));
            } else {
                jawaban.offer(false);
            }
        });
        try {
            return Boolean.TRUE.equals(jawaban.poll(TUNGGU_HALAMAN_MS, TimeUnit.MILLISECONDS));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    /** Keadaan notifikasi berubah (mis. push selesai didaftarkan): perbarui daftar periksa di halaman yang terbuka. */
    static void perbaruiStatus() {
        MainActivity a = layar.get();
        if (a != null) a.runOnUiThread(() -> { if (LayananNotifikasi.aplikasiTerbuka) a.sinkronSesi(); });
    }

    /** Baca sesi dari halaman LMS (setelah halaman dimuat, setelah berpindah halaman, dan saat aplikasi ditinggalkan). */
    private void sinkronSesi() {
        if (!halamanSiap()) return;
        String status;
        try {
            status = PengaturHp.status(this).toString();
        } catch (RuntimeException | LinkageError e) {
            status = STATUS_CADANGAN;
        }
        web.evaluateJavascript(String.format(Locale.ROOT, JS_SESI, status), this::terimaSesi);
    }

    private void terimaSesi(String hasil) {
        String token;
        String api;
        String uid;
        boolean habis;
        try {
            Object isi = new JSONArray("[" + hasil + "]").opt(0); // hasil = nilai JavaScript dalam bentuk JSON
            if (!(isi instanceof String) || ((String) isi).isEmpty()) return; // halaman belum siap: jangan ubah apa pun
            JSONObject o = new JSONObject((String) isi);
            token = o.optString("t", "");
            api = o.optString("a", "");
            uid = o.optString("u", "");
            habis = !o.optString("h", "").isEmpty();
        } catch (JSONException e) {
            return;
        }
        try {
            boolean baru = LayananNotifikasi.simpanSesi(this, token, api, uid, habis);
            if (!(baru && mintaIzinNotifikasi())) tawarkanLatar();
        } catch (RuntimeException e) {
            // Penjadwal notifikasi di sebagian HP dapat menolak: LMS tetap dapat dipakai, hanya notifikasi HP yang tidak aktif.
            Log.w(TAG, "Notifikasi HP tidak dapat diaktifkan", e);
        }
    }

    /**
     * Android 13+: minta izin menampilkan notifikasi sekali, setelah pengguna pertama kali masuk.
     * @return true bila jendela izin ditampilkan
     */
    private boolean mintaIzinNotifikasi() {
        if (Build.VERSION.SDK_INT < 33) return false;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return false;
        if (!LayananNotifikasi.tandaiTanyaIzin(this)) return false;
        requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, KODE_IZIN_NOTIFIKASI);
        return true;
    }

    /** Tombol "Aktifkan" di halaman Notifikasi: Android 13+ masih dapat bertanya selama pengguna belum menolak dua kali. */
    private boolean mintaIzinNotifikasiLagi() {
        if (Build.VERSION.SDK_INT < 33) return false;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return false;
        if (LayananNotifikasi.sudahTanyaIzin(this) && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) return false;
        LayananNotifikasi.tandaiTanyaIzin(this);
        requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, KODE_IZIN_NOTIFIKASI);
        return true;
    }

    /**
     * Sekali setelah login (pengguna lama: sekali setelah memperbarui aplikasi), ajak mengizinkan Nura LMS berjalan di
     * latar belakang; setelah itu, di HP merek tertentu, ajak mengaktifkan "Mulai otomatis". Tanpa keduanya, HP menunda
     * atau menghentikan pemeriksaan pesan saat aplikasi ditutup. Selanjutnya tersedia di halaman Notifikasi.
     */
    private void tawarkanLatar() {
        if (dialogLatar != null && dialogLatar.isShowing()) return;
        if (!LayananNotifikasi.aplikasiTerbuka || isFinishing() || isDestroyed()) return;
        if (!LayananNotifikasi.adaSesi(this) || !LayananNotifikasi.bolehTampil(this)) return;
        AlertDialog.Builder b;
        if (!PengaturHp.latarBebas(this)) {
            if (!LayananNotifikasi.tandaiSekali(this, LayananNotifikasi.K_SUDAH_TANYA_LATAR)) return;
            b = new AlertDialog.Builder(this)
                    .setTitle(R.string.latar_judul)
                    .setMessage(R.string.latar_keterangan)
                    .setPositiveButton(R.string.izinkan, (d, w) -> aksiHp("latar"));
        } else {
            String merek = PengaturHp.merekMulaiOtomatis(this);
            if (merek == null || !LayananNotifikasi.tandaiSekali(this, LayananNotifikasi.K_SUDAH_TANYA_OTOMATIS)) return;
            b = new AlertDialog.Builder(this)
                    .setTitle(R.string.otomatis_judul)
                    .setMessage(getString(R.string.otomatis_keterangan, merek))
                    .setPositiveButton(R.string.buka_pengaturan, (d, w) -> aksiHp("otomatis"));
        }
        dialogLatar = b.setNegativeButton(R.string.nanti, null).show();
    }

    /**
     * Uji jalur notifikasi saat aplikasi ditutup: jadwalkan pemeriksaan sungguhan ±1 menit lagi, lalu tutup aplikasi
     * (pindah ke latar belakang) agar keadaannya sama dengan saat pesan baru datang.
     */
    private void mulaiUjiLatar() {
        if (!LayananNotifikasi.adaSesi(this)) {
            Toast.makeText(this, R.string.cek_tanpa_sesi, Toast.LENGTH_LONG).show();
            return;
        }
        if (!LayananNotifikasi.mulaiUji(this)) {
            Toast.makeText(this, R.string.pengaturan_tidak_terbuka, Toast.LENGTH_LONG).show();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle(R.string.uji_latar_judul)
                .setMessage(R.string.uji_latar_langkah)
                .setPositiveButton(R.string.uji_latar_tutup, (d, w) -> moveTaskToBack(true))
                .setCancelable(false)
                .show();
    }

    /**
     * Uji notifikasi langsung: aplikasi ditutup (pindah ke latar belakang), lalu server mengirim pesan uji sungguhan
     * lewat layanan push Google. Tidak memakai alarm atau pemeriksaan berkala.
     */
    private void mulaiUjiPush() {
        if (!LayananNotifikasi.adaSesi(this)) {
            Toast.makeText(this, R.string.cek_tanpa_sesi, Toast.LENGTH_LONG).show();
            return;
        }
        if (!PushLangsung.aktif(this)) {
            Toast.makeText(this, R.string.uji_push_belum, Toast.LENGTH_LONG).show();
            PushLangsung.paksa(this);
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle(R.string.uji_push_judul)
                .setMessage(R.string.uji_push_langkah)
                .setPositiveButton(R.string.uji_latar_tutup, (d, w) -> {
                    PushLangsung.uji(this);
                    moveTaskToBack(true);
                })
                .setNegativeButton(R.string.nanti, null)
                .show();
    }

    /** Aksi dari tautan nurahp://… di halaman Notifikasi (lihat infoNotifHp di web/App.js). */
    private void aksiHp(String aksi) {
        try {
            if ("laporan".equals(aksi)) {
                tampilkanLaporan();
                return;
            }
            if ("coba".equals(aksi)) {
                if (LayananNotifikasi.tampilkanUji(this)) return;
                Toast.makeText(this, R.string.uji_tanpa_izin, Toast.LENGTH_LONG).show();
                aksi = "izin";
            }
            if ("push".equals(aksi)) {
                Toast.makeText(this, R.string.push_mendaftar, Toast.LENGTH_SHORT).show();
                PushLangsung.paksa(this);
                return;
            }
            if ("uji".equals(aksi) || "uji-push".equals(aksi)) {
                if (LayananNotifikasi.bolehTampil(this)) {
                    if ("uji".equals(aksi)) mulaiUjiLatar();
                    else mulaiUjiPush();
                    return;
                }
                Toast.makeText(this, R.string.uji_tanpa_izin, Toast.LENGTH_LONG).show();
                aksi = "izin";
            }
            if ("izin".equals(aksi) && mintaIzinNotifikasiLagi()) return;
            PengaturHp.jalankan(this, aksi);
            if (aksi.startsWith("pantau-")) sinkronSesi(); // perbarui daftar periksa di halaman
        } catch (RuntimeException e) {
            Log.w(TAG, "Pengaturan HP tidak dapat dibuka", e);
            Toast.makeText(this, R.string.pengaturan_tidak_terbuka, Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int kode, String[] izin, int[] hasil) {
        if (kode != KODE_IZIN_NOTIFIKASI) {
            super.onRequestPermissionsResult(kode, izin, hasil);
            return;
        }
        try {
            LayananNotifikasi.aktifkan(this, true);
        } catch (RuntimeException e) {
            Log.w(TAG, "Notifikasi HP tidak dapat diaktifkan", e);
        }
        sinkronSesi(); // perbarui keterangan izin di halaman
    }

    // ------------------------------------------------------------------ WebView

    @SuppressLint("SetJavaScriptEnabled") // tampilan LMS membutuhkan JavaScript; hanya halaman LMS sendiri yang dimuat
    private void aturWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // sesi login disimpan di localStorage
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false); // tautan target="_blank" lewat shouldOverrideUrlLoading
        s.setMediaPlaybackRequiresUserGesture(false); // bunyi notifikasi baru di halaman LMS saat aplikasi terbuka
        // Penanda agar halaman web tahu sedang dibuka dari aplikasi (mis. menyembunyikan tombol "Unduh aplikasi").
        s.setUserAgentString(s.getUserAgentString() + " NuraLMS-Android/" + BuildConfig.VERSION_NAME);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || !BuildConfig.UJI_LOKAL.isEmpty());

        web.setWebViewClient(new Klien());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agen, disposisi, mime, panjang) -> bukaDiLuar(Uri.parse(url)));
    }

    private class Klien extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame()) return false; // iframe (YouTube, pratinjau Drive) tetap di halaman
            return arahkan(r.getUrl());
        }

        @SuppressWarnings("deprecation") // Android 6 (API 23) memanggil versi lama ini
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, String url) {
            return arahkan(Uri.parse(url));
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap ikon) {
            gagalMuat = false;
            progres.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            progres.setVisibility(View.GONE);
            if (!gagalMuat) panelOffline.setVisibility(View.GONE);
            perbaruiTombolKembali();
            sinkronSesi();
        }

        @Override
        public void doUpdateVisitedHistory(WebView v, String url, boolean muatUlang) {
            perbaruiTombolKembali();
            sinkronSesi(); // mis. setelah login, tampilan web berpindah ke #beranda
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) {
                gagalMuat = true;
                panelOffline.setVisibility(View.VISIBLE);
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Mesin WebView berhenti (mis. memori HP penuh): buat ulang layar alih-alih menutup aplikasi.
            // Bila berhenti lagi tak lama setelah dibuat ulang, tampilkan petunjuk agar tidak berulang tanpa akhir.
            long kini = SystemClock.elapsedRealtime();
            boolean berulang = kini - waktuWebMati < JEDA_WEB_MATI_MS;
            waktuWebMati = kini;
            webMati = true;
            akar.removeView(v);
            v.destroy();
            if (berulang) {
                String sebab = Build.VERSION.SDK_INT >= 26 && d.didCrash() ? " (crash)" : " (dihentikan sistem)";
                tampilkanTanpaWeb(R.string.web_berhenti_keterangan, new IllegalStateException("Mesin WebView berhenti berulang kali" + sebab));
            } else {
                recreate();
            }
            return true;
        }
    }

    /** @return true bila navigasi ditangani di sini (tidak dimuat di WebView). */
    private boolean arahkan(Uri uri) {
        switch (tautan.tentukan(uri.toString())) {
            case DALAM:
                return false;
            case LUAR:
                bukaDiLuar(uri);
                return true;
            case HP:
                // Hanya dari halaman LMS sendiri (frame utama): membuka pengaturan notifikasi aplikasi ini.
                String aksi = Notifikasi.aksiHp(uri.toString());
                String kini = webMati ? null : web.getUrl();
                if (aksi != null && kini != null && tautan.tentukan(kini) == Tautan.Tujuan.DALAM) aksiHp(aksi);
                return true;
            default:
                return true;
        }
    }

    private void bukaDiLuar(Uri uri) {
        Tautan.Tujuan t = tautan.tentukan(uri.toString());
        if (t == Tautan.Tujuan.ABAIKAN || t == Tautan.Tujuan.HP) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.tidak_ada_aplikasi, Toast.LENGTH_SHORT).show();
        }
    }

    private void cobaLagi() {
        panelOffline.setVisibility(View.GONE);
        String url = web.getUrl();
        if (url == null || tautan.tentukan(url) != Tautan.Tujuan.DALAM) web.loadUrl(BuildConfig.WEB_URL);
        else web.reload();
    }

    // ------------------------------------------------------------------ Unggah file & kamera

    private class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView v, int persen) {
            progres.setProgress(persen);
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams p) {
            if (pilihFile != null) pilihFile.onReceiveValue(null);
            pilihFile = callback;
            hapusFotoKamera();

            String[] jenis = jenisDiterima(p.getAcceptTypes());
            Intent ambil = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
            if (jenis.length == 1) {
                ambil.setType(jenis[0]);
            } else {
                ambil.setType("*/*");
                ambil.putExtra(Intent.EXTRA_MIME_TYPES, jenis);
            }
            if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) ambil.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);

            Intent pemilih = Intent.createChooser(ambil, getString(R.string.pilih_file));
            Intent kamera = intentKamera(jenis);
            if (kamera != null) pemilih.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {kamera});
            try {
                startActivityForResult(pemilih, KODE_PILIH_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                hapusFotoKamera();
                pilihFile = null;
                Toast.makeText(MainActivity.this, R.string.tidak_ada_aplikasi, Toast.LENGTH_SHORT).show();
                return false;
            }
        }

        @Override
        public void onShowCustomView(View tampilan, CustomViewCallback callback) {
            if (layarPenuh != null) {
                callback.onCustomViewHidden();
                return;
            }
            layarPenuh = tampilan;
            tutupLayarPenuh = callback;
            akar.addView(tampilan, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            web.setVisibility(View.GONE);
            bilahSistem(false);
            perbaruiTombolKembali();
        }

        @Override
        public void onHideCustomView() {
            keluarLayarPenuh();
        }
    }

    private static String[] jenisDiterima(String[] accept) {
        java.util.List<String> hasil = new java.util.ArrayList<>();
        if (accept != null) {
            for (String a : accept) {
                if (a == null) continue;
                for (String bagian : a.split(",")) {
                    String t = bagian.trim();
                    if (t.contains("/")) hasil.add(t); // ekstensi seperti ".pdf" diabaikan: semua file boleh dipilih
                }
            }
        }
        return hasil.isEmpty() ? new String[] {"*/*"} : hasil.toArray(new String[0]);
    }

    /** Pilihan "Kamera" di pemilih file (Android 10+): foto disimpan di Galeri › Pictures › Nura LMS. */
    private Intent intentKamera(String[] jenis) {
        if (Build.VERSION.SDK_INT < 29) return null;
        boolean gambar = false;
        for (String j : jenis) if (j.equals("*/*") || j.startsWith("image/")) gambar = true;
        if (!gambar) return null;
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (i.resolveActivity(getPackageManager()) == null) return null;
        try {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Images.Media.DISPLAY_NAME, "nura-" + System.currentTimeMillis() + ".jpg");
            cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Nura LMS");
            fotoKamera = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
        } catch (RuntimeException e) {
            fotoKamera = null;
        }
        if (fotoKamera == null) return null;
        i.putExtra(MediaStore.EXTRA_OUTPUT, fotoKamera);
        i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return i;
    }

    private void hapusFotoKamera() {
        if (fotoKamera == null) return;
        try {
            getContentResolver().delete(fotoKamera, null, null);
        } catch (RuntimeException e) {
            // abaikan: baris galeri kosong yang tertinggal tidak berbahaya
        }
        fotoKamera = null;
    }

    @SuppressWarnings("deprecation") // Activity framework (tanpa AndroidX)
    @Override
    protected void onActivityResult(int kode, int hasil, Intent data) {
        if (kode != KODE_PILIH_FILE) {
            super.onActivityResult(kode, hasil, data);
            return;
        }
        Uri[] berkas = null;
        if (hasil == RESULT_OK) {
            ClipData klip = data == null ? null : data.getClipData();
            if (klip != null && klip.getItemCount() > 0) {
                berkas = new Uri[klip.getItemCount()];
                for (int i = 0; i < berkas.length; i++) berkas[i] = klip.getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                berkas = new Uri[] {data.getData()};
            } else if (fotoKamera != null) {
                berkas = new Uri[] {fotoKamera}; // kamera menyimpan langsung ke EXTRA_OUTPUT
            }
        }
        boolean fotoDipakai = false;
        if (berkas != null && fotoKamera != null) for (Uri u : berkas) if (fotoKamera.equals(u)) fotoDipakai = true;
        if (fotoDipakai) fotoKamera = null;
        else hapusFotoKamera();

        if (pilihFile != null) pilihFile.onReceiveValue(berkas);
        pilihFile = null;
    }

    // ------------------------------------------------------------------ Video layar penuh

    private void keluarLayarPenuh() {
        if (layarPenuh == null) return;
        akar.removeView(layarPenuh);
        layarPenuh = null;
        if (!webMati) web.setVisibility(View.VISIBLE);
        bilahSistem(true);
        if (tutupLayarPenuh != null) tutupLayarPenuh.onCustomViewHidden();
        tutupLayarPenuh = null;
        perbaruiTombolKembali();
    }

    @SuppressWarnings("deprecation")
    private void bilahSistem(boolean tampil) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                if (tampil) {
                    c.show(WindowInsets.Type.systemBars());
                } else {
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    c.hide(WindowInsets.Type.systemBars());
                }
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(tampil ? View.SYSTEM_UI_FLAG_VISIBLE
                    : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
        akar.requestApplyInsets();
    }

    // ------------------------------------------------------------------ Tepi layar (Android 15+)

    /**
     * Mulai Android 15 aplikasi digambar sampai ke balik bilah status & navigasi. Beri jarak sebesar bilah sistem
     * dan keyboard agar isi halaman (termasuk kolom isian saat mengetik) tidak tertutup.
     */
    private void aturTepiLayar() {
        if (Build.VERSION.SDK_INT < 35) return; // versi lebih lama: sistem sudah mengatur jarak (adjustResize)
        akar.setOnApplyWindowInsetsListener((v, insets) -> {
            if (layarPenuh != null) {
                v.setPadding(0, 0, 0, 0);
            } else {
                Insets s = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets k = insets.getInsets(WindowInsets.Type.ime());
                v.setPadding(s.left, s.top, s.right, Math.max(s.bottom, k.bottom));
            }
            return WindowInsets.CONSUMED;
        });
    }

    // ------------------------------------------------------------------ Tombol kembali

    /**
     * Android 13+: tombol/gerakan kembali hanya ditangkap selama ada halaman sebelumnya (atau video layar penuh).
     * Di halaman pertama sistem yang menanganinya, sehingga animasi "kembali ke layar utama" tetap tampil.
     */
    private void perbaruiTombolKembali() {
        if (Build.VERSION.SDK_INT < 33) return;
        boolean perlu = layarPenuh != null || (!webMati && web.canGoBack());
        if (perlu == kembaliTerdaftar) return;
        if (panggilKembali == null) panggilKembali = (OnBackInvokedCallback) this::kembali;
        OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
        if (perlu) d.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) panggilKembali);
        else d.unregisterOnBackInvokedCallback((OnBackInvokedCallback) panggilKembali);
        kembaliTerdaftar = perlu;
    }

    /** Android 6–12. Android 13+ memakai {@link #perbaruiTombolKembali()} (enableOnBackInvokedCallback di manifest). */
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        kembali();
    }

    private void kembali() {
        if (layarPenuh != null) keluarLayarPenuh();
        else if (!webMati && web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // seperti perilaku bawaan Android 12+: aplikasi ke latar belakang, sesi tetap
    }

    // ------------------------------------------------------------------ Siklus hidup

    @Override
    protected void onSaveInstanceState(Bundle keluar) {
        super.onSaveInstanceState(keluar);
        if (!webMati) web.saveState(keluar);
    }

    @Override
    protected void onStart() {
        super.onStart();
        Riwayat.catat(this, "aplikasi dibuka");
    }

    @Override
    protected void onStop() {
        Riwayat.catat(this, isFinishing() ? "aplikasi ditutup (tombol Kembali)" : "aplikasi ditutup (ke latar belakang)");
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        layar = new WeakReference<>(this);
        LayananNotifikasi.aplikasiTerbuka = true;
        if (!webMati) web.onResume();
        sinkronSesi(); // mis. kembali dari Setelan HP: perbarui status notifikasi di halaman
    }

    @Override
    protected void onPause() {
        LayananNotifikasi.aplikasiTerbuka = false;
        sinkronSesi(); // mis. pengguna baru saja keluar dari LMS
        if (!webMati) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (pilihFile != null) pilihFile.onReceiveValue(null);
        pilihFile = null;
        if (!webMati) web.destroy();
        super.onDestroy();
    }
}
