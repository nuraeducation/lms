package id.nuraeducation.lms;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.webkit.WebView;

/**
 * HANYA build "uji" (tidak ada di APK rilis). Uji otomatis di emulator memakai layar tanpa tampilan ini untuk
 * memasang sesi tiruan, lalu menjalankan "Uji saat aplikasi ditutup" persis seperti tombol di halaman Notifikasi,
 * tanpa login ke server sungguhan (lihat .github/scripts/uji-latar-android.sh):
 * <pre>adb shell am start -n id.nuraeducation.lms/.UjiDebug --es api https://script.google.com/macros/s/…/exec --ez pantau true</pre>
 * Dengan {@code --ez laporan true}, layar ini hanya menulis "Laporan notifikasi" (menu Notifikasi → 📋 Laporan) ke
 * logcat (tag NuraLMS-laporan), tanpa memulai uji. Dengan {@code --ez buka true}, aplikasi dibuka seperti biasa, tetapi
 * halamannya dapat dikendalikan skrip uji (.github/scripts/uji-push-android.mjs) lewat alat pengembang WebView.
 */
public class UjiDebug extends Activity {

    /** Token tiruan berpola sah (64 heksadesimal, seperti token server). Server tidak mengenalnya. */
    private static final String TOKEN_TIRUAN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        if (i != null && i.getBooleanExtra("laporan", false)) {
            for (String baris : PengaturHp.laporan(getApplicationContext()).split("\n")) Log.i("NuraLMS-laporan", baris.isEmpty() ? " " : baris);
            Log.i("NuraLMS-laporan", "--- akhir laporan ---");
            finish();
            return;
        }
        if (i != null && i.getBooleanExtra("buka", false)) {
            WebView.setWebContentsDebuggingEnabled(true);
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
            return;
        }
        String api = i == null ? null : i.getStringExtra("api");
        boolean pantau = i == null || i.getBooleanExtra("pantau", true);
        Context c = getApplicationContext();
        Penjadwal.aturPemantau(c, pantau); // lebih dulu: pemantau yang dimatikan tidak pernah dimulai
        LayananNotifikasi.simpanSesi(c, TOKEN_TIRUAN, api == null ? "" : api, "", false);
        // Uji ini untuk alarm & pemeriksaan berkala: percobaan mendaftar push tidak boleh ikut membangunkan aplikasi.
        c.getSharedPreferences(PushLangsung.BERKAS, MODE_PRIVATE).edit().putLong(PushLangsung.K_COBA_LAGI, System.currentTimeMillis() + 12 * PushAturan.JAM).apply();
        boolean sesi = LayananNotifikasi.adaSesi(c);
        boolean uji = sesi && LayananNotifikasi.mulaiUji(c);
        Log.i("NuraLMS", "uji-debug: sesi " + (sesi ? "terpasang" : "GAGAL")
                + ", pemantau " + (pantau ? "nyala" : "mati")
                + ", notifikasi " + (LayananNotifikasi.bolehTampil(c) ? "diizinkan" : "TIDAK diizinkan")
                + ", alarm tepat " + Penjadwal.alarmTepat(c)
                + ", uji " + (uji ? "dijadwalkan" : "GAGAL"));
        finish();
    }
}
