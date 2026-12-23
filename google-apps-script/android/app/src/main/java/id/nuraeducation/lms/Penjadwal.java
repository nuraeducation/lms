package id.nuraeducation.lms;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

/**
 * Pemeriksaan pesan berkala saat aplikasi ditutup: cadangan bila push langsung ({@link PushLangsung}) belum aktif,
 * tertunda, atau tidak didukung HP (tanpa layanan Google Play). Pemicunya:
 * <ul>
 *   <li><b>alarm Android</b> setiap ±10 menit ({@link PemicuPeriksa}), jenis "allow while idle" sehingga tetap berbunyi
 *       saat HP diam dengan layar mati (Doze); tepat waktu bila diizinkan (USE_EXACT_ALARM, SCHEDULE_EXACT_ALARM);</li>
 *   <li><b>Pemantau pesan</b> ({@link PemantauPesan}, bawaan nyala): layanan latar depan dengan notifikasi kecil yang
 *       menjaga aplikasi tidak dihentikan penghemat baterai HP;</li>
 *   <li><b>JobScheduler</b> ±15 menit ({@link LayananNotifikasi}) sebagai cadangan, yang juga memasang ulang alarm
 *       yang hilang. Setelah HP dinyalakan ulang atau aplikasi diperbarui, {@link PemicuSistem} memasang semuanya lagi.</li>
 * </ul>
 */
final class Penjadwal {

    static final String AKSI_PERIKSA = "id.nuraeducation.lms.PERIKSA";
    static final String AKSI_UJI = "id.nuraeducation.lms.UJI_LATAR";
    static final long JEDA_ALARM_MS = 10 * 60 * 1000L;
    static final long JEDA_UJI_MS = 60 * 1000L;
    /** Alarm berkala yang terlewat (mis. HP baru dinyalakan ulang): periksa sebentar lagi. */
    private static final long SEGERA_MS = 60 * 1000L;
    static final String K_ALARM_BERIKUT = "alarmBerikut";
    static final String K_PEMANTAU = "pemantau";
    private static final String TAG = "NuraLMS";

    private Penjadwal() {}

    // ------------------------------------------------------------------ Alarm

    /** Alarm dapat berbunyi tepat waktu (Android 12+ membutuhkan izin "Alarm & pengingat"). */
    static boolean alarmTepat(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    private static PendingIntent pemicu(Context c, String aksi) {
        Intent i = new Intent(c, PemicuPeriksa.class).setAction(aksi);
        return PendingIntent.getBroadcast(c, AKSI_UJI.equals(aksi) ? 2 : 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void pasang(Context c, String aksi, long waktu) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = pemicu(c, aksi);
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, waktu, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, waktu, pi);
            }
        } catch (SecurityException e) {
            // Izin alarm tepat waktu dicabut di antara pemeriksaan & pemasangan: pakai alarm biasa.
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, waktu, pi);
        }
    }

    /**
     * Pastikan alarm berkala terpasang. Jadwal yang masih berlaku dipertahankan (membuka aplikasi tidak menunda
     * pemeriksaan); jadwal yang hilang atau terlewat dipasang ulang sebentar lagi.
     */
    static synchronized void pastikanAlarm(Context c) {
        SharedPreferences sp = LayananNotifikasi.catatan(c);
        long kini = System.currentTimeMillis();
        long berikut = sp.getLong(K_ALARM_BERIKUT, 0);
        if (berikut <= kini) berikut = kini + SEGERA_MS;
        else if (berikut > kini + JEDA_ALARM_MS + JEDA_UJI_MS) berikut = kini + JEDA_ALARM_MS; // jam HP dimundurkan
        pasang(c, AKSI_PERIKSA, berikut);
        sp.edit().putLong(K_ALARM_BERIKUT, berikut).apply();
    }

    /** Dipanggil saat alarm (berkala atau uji) berbunyi: pasang putaran berikutnya lebih dulu agar rantainya tidak putus. */
    static synchronized void jadwalkanBerikut(Context c) {
        long berikut = System.currentTimeMillis() + JEDA_ALARM_MS;
        pasang(c, AKSI_PERIKSA, berikut);
        LayananNotifikasi.catatan(c).edit().putLong(K_ALARM_BERIKUT, berikut).apply();
    }

    /**
     * Uji "saat aplikasi ditutup" ±1 menit lagi. Alarm berkala digeser ke sesudahnya (uji itu sendiri juga memeriksa
     * pesan): Android 11 ke bawah hanya membunyikan satu alarm "allow while idle" per 9 menit saat HP tidur, sehingga
     * dua alarm yang berdekatan membuat uji tertunda.
     * @return waktu uji dijadwalkan berbunyi
     */
    static synchronized long jadwalkanUji(Context c) {
        long waktu = System.currentTimeMillis() + JEDA_UJI_MS;
        pasang(c, AKSI_UJI, waktu);
        long berikut = waktu + JEDA_ALARM_MS;
        pasang(c, AKSI_PERIKSA, berikut);
        LayananNotifikasi.catatan(c).edit().putLong(K_ALARM_BERIKUT, berikut).apply();
        return waktu;
    }

    static synchronized void batalkan(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) {
            am.cancel(pemicu(c, AKSI_PERIKSA));
            am.cancel(pemicu(c, AKSI_UJI));
        }
        LayananNotifikasi.catatan(c).edit().remove(K_ALARM_BERIKUT).apply();
    }

    // ------------------------------------------------------------------ Pemantau pesan (layanan latar depan)

    /** Pilihan pengguna di halaman Notifikasi; bawaan nyala. */
    static boolean pemantauDiminta(Context c) {
        return LayananNotifikasi.catatan(c).getBoolean(K_PEMANTAU, true);
    }

    static void aturPemantau(Context c, boolean nyala) {
        LayananNotifikasi.catatan(c).edit().putBoolean(K_PEMANTAU, nyala).apply();
        if (nyala) pastikanPemantau(c);
        else hentikanPemantau(c);
    }

    /** Mulai Pemantau pesan bila diminta & belum berjalan. Android 12+ dapat menolaknya dari latar belakang: alarm tetap jalan. */
    static void pastikanPemantau(Context c) {
        if (!pemantauDiminta(c) || PemantauPesan.berjalan) return;
        Intent i = new Intent(c, PemantauPesan.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (IllegalStateException | SecurityException e) {
            Log.w(TAG, "Pemantau pesan tidak dapat dimulai saat ini", e);
            Riwayat.catat(c, "Pemantau pesan tidak dapat dimulai: " + e.getClass().getSimpleName());
        }
    }

    /**
     * Hanya layanan yang sudah berjalan di latar depan yang dihentikan dari sini: menghentikan layanan yang baru diminta
     * mulai (sebelum startForeground) membuat Android menutup aplikasi. Layanan seperti itu memeriksa syaratnya sendiri
     * (sesi, pilihan pengguna, izin notifikasi) lalu berhenti.
     */
    static void hentikanPemantau(Context c) {
        if (!PemantauPesan.berjalan) return;
        try {
            c.stopService(new Intent(c, PemantauPesan.class));
        } catch (IllegalStateException | SecurityException e) {
            Log.w(TAG, "Pemantau pesan tidak dapat dihentikan", e);
        }
    }
}
