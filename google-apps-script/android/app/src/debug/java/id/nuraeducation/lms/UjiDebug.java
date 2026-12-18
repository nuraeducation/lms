package id.nuraeducation.lms;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

/**
 * HANYA build debug (tidak ada di APK rilis). Uji otomatis di emulator memakai layar tanpa tampilan ini untuk
 * memasang sesi tiruan, lalu menjalankan "Uji saat aplikasi ditutup" persis seperti tombol di halaman Notifikasi,
 * tanpa login ke server sungguhan (lihat .github/scripts/uji-latar-android.sh):
 * <pre>adb shell am start -n id.nuraeducation.lms/.UjiDebug --es api https://script.google.com/macros/s/…/exec --ez pantau true</pre>
 */
public class UjiDebug extends Activity {

    /** Token tiruan berpola sah (64 heksadesimal, seperti token server). Server tidak mengenalnya. */
    private static final String TOKEN_TIRUAN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        String api = i == null ? null : i.getStringExtra("api");
        boolean pantau = i == null || i.getBooleanExtra("pantau", true);
        Context c = getApplicationContext();
        Penjadwal.aturPemantau(c, pantau); // lebih dulu: pemantau yang dimatikan tidak pernah dimulai
        LayananNotifikasi.simpanSesi(c, TOKEN_TIRUAN, api == null ? "" : api);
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
