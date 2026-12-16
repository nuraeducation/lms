package id.nuraeducation.lms;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.webkit.WebView;

/**
 * Mencatat galat yang membuat aplikasi tertutup sendiri, agar dapat ditampilkan saat aplikasi dibuka lagi.
 * Dipasang sekali di {@link AplikasiNura#onCreate()} untuk seluruh proses (layar & pemeriksaan notifikasi).
 */
final class CatatanGalat {

    private static final String BERKAS = "galat";
    private static final String K_LAPORAN = "laporan";

    private CatatanGalat() {}

    static void pasang(Context c) {
        final Context app = c.getApplicationContext();
        final Thread.UncaughtExceptionHandler lama = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, e) -> {
            try {
                simpan(app, thread == null ? "" : thread.getName(), e);
            } catch (Throwable abaikan) {
                // jangan sampai pencatatan menghalangi penanganan galat bawaan Android
            }
            if (lama != null) {
                lama.uncaughtException(thread, e);
            } else {
                android.os.Process.killProcess(android.os.Process.myPid());
                System.exit(10);
            }
        });
    }

    /** Simpan laporan secara langsung (commit), karena proses akan segera dihentikan. */
    @SuppressLint("ApplySharedPref")
    static void simpan(Context c, String tempat, Throwable e) {
        String laporan = LaporanGalat.susun(perangkat(c), tempat, e, System.currentTimeMillis());
        c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE).edit().putString(K_LAPORAN, laporan).commit();
    }

    /** @return laporan galat terakhir (lalu dihapus), atau null bila aplikasi tidak pernah tertutup sendiri. */
    static String ambilDanHapus(Context c) {
        try {
            SharedPreferences sp = c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
            String laporan = sp.getString(K_LAPORAN, null);
            if (laporan != null) sp.edit().remove(K_LAPORAN).apply();
            return laporan;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** "Android 15 (API 35) · Xiaomi 23129RAA4G · Nura LMS 1.1.0 (503400) · WebView com.google.android.webview 131.0" */
    static String perangkat(Context c) {
        StringBuilder b = new StringBuilder()
                .append("Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append(')')
                .append(" · ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
                .append(" · Nura LMS ").append(BuildConfig.VERSION_NAME).append(" (").append(BuildConfig.VERSION_CODE).append(')');
        b.append(" · WebView ").append(versiWebView());
        return b.toString();
    }

    private static String versiWebView() {
        if (Build.VERSION.SDK_INT < 26) return "?";
        try {
            PackageInfo p = WebView.getCurrentWebViewPackage();
            return p == null ? "tidak ada" : p.packageName + " " + p.versionName;
        } catch (RuntimeException e) {
            return "tidak dapat dibaca";
        }
    }
}
