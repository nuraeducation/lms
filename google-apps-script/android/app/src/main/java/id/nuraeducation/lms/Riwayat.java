package id.nuraeducation.lms;

import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Riwayat singkat notifikasi di HP ini (kejadian terakhir): kapan aplikasi dibuka/ditutup, push tiba, alarm & uji
 * berbunyi, hasil pemeriksaan ke server, notifikasi yang ditampilkan, Pemantau pesan, dan proses aplikasi yang
 * dihentikan HP beserta alasannya (Android 11+). Ikut di "Laporan notifikasi" (menu Notifikasi → 📋 Laporan) agar
 * penyebab notifikasi yang tidak datang dapat ditelusuri dari jauh. Tidak memuat token, alamat server, atau isi pesan.
 */
final class Riwayat {

    private static final String BERKAS = "riwayat";
    private static final String K_ISI = "isi";
    private static final String K_KELUAR = "keluarTerakhir";
    private static final int MAKS = 150; // ±1 hari kejadian (alarm ±10 menit, JobScheduler ±15 menit)
    private static final String TAG = "NuraLMS";

    private Riwayat() {}

    static void catat(Context c, String isi) {
        tulis(c, isi, false);
    }

    /** Langsung ditulis ke penyimpanan: proses aplikasi mungkin segera dihentikan (mis. digeser dari aplikasi terbaru). */
    static void catatSegera(Context c, String isi) {
        tulis(c, isi, true);
    }

    @SuppressLint("ApplySharedPref") // commit() hanya untuk kejadian tepat sebelum proses mungkin dihentikan
    private static synchronized void tulis(Context c, String isi, boolean segera) {
        try {
            SharedPreferences sp = c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
            SharedPreferences.Editor e = sp.edit().putString(K_ISI, Notifikasi.tambahRiwayat(sp.getString(K_ISI, ""), System.currentTimeMillis(), isi, MAKS));
            if (segera) e.commit();
            else e.apply();
            Log.i(TAG, "riwayat: " + isi);
        } catch (RuntimeException e) {
            Log.w(TAG, "Riwayat tidak dapat dicatat", e);
        }
    }

    static synchronized String isi(Context c) {
        return c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE).getString(K_ISI, "");
    }

    /** Proses aplikasi baru dimulai (oleh layar, alarm, JobScheduler, atau Android): catat juga mengapa proses sebelumnya berhenti. */
    static void catatMulai(Context c) {
        StringBuilder s = new StringBuilder("proses aplikasi dimulai");
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                SharedPreferences sp = c.getSharedPreferences(BERKAS, Context.MODE_PRIVATE);
                ActivityManager am = c.getSystemService(ActivityManager.class);
                List<ApplicationExitInfo> daftar = am == null ? null : am.getHistoricalProcessExitReasons(c.getPackageName(), 0, 1);
                if (daftar != null && !daftar.isEmpty() && daftar.get(0).getTimestamp() > sp.getLong(K_KELUAR, 0)) {
                    ApplicationExitInfo x = daftar.get(0);
                    s.append("; sebelumnya berhenti ").append(jam(x.getTimestamp())).append(": ").append(keluar(x));
                    sp.edit().putLong(K_KELUAR, x.getTimestamp()).apply();
                }
            } catch (RuntimeException e) {
                Log.w(TAG, "Alasan proses berhenti tidak dapat dibaca", e);
            }
        }
        catat(c, s.toString());
    }

    /** Lima proses terakhir yang berhenti (Android 11+), terbaru di atas, untuk laporan. */
    static String daftarKeluar(Context c) {
        if (Build.VERSION.SDK_INT < 30) return "  (hanya Android 11 ke atas)";
        try {
            ActivityManager am = c.getSystemService(ActivityManager.class);
            List<ApplicationExitInfo> daftar = am == null ? null : am.getHistoricalProcessExitReasons(c.getPackageName(), 0, 5);
            if (daftar == null || daftar.isEmpty()) return "  (belum ada)";
            StringBuilder b = new StringBuilder();
            for (ApplicationExitInfo x : daftar) {
                if (b.length() > 0) b.append('\n');
                b.append("  ").append(jam(x.getTimestamp())).append("  ").append(keluar(x));
            }
            return b.toString();
        } catch (RuntimeException e) {
            return "  (tidak dapat dibaca: " + e.getClass().getSimpleName() + ")";
        }
    }

    private static String keluar(ApplicationExitInfo x) {
        if (Build.VERSION.SDK_INT < 30) return "";
        String ket = x.getDescription();
        return Notifikasi.alasanKeluar(x.getReason()) + " [" + Notifikasi.kepentingan(x.getImportance()) + "]"
                + (ket == null || ket.isEmpty() ? "" : " — " + LaporanGalat.potong(ket, 80));
    }

    static String jam(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("dd/MM HH:mm:ss", Locale.ROOT);
        f.setTimeZone(TimeZone.getDefault());
        return f.format(new Date(ms));
    }
}
