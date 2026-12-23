package id.nuraeducation.lms;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/**
 * "Pemantau pesan": layanan latar depan dengan notifikasi kecil yang senyap. Selama layanan ini berjalan, Android
 * dan penghemat baterai bawaan HP (Xiaomi, OPPO, vivo, dll.) tidak menghentikan Nura LMS, sehingga alarm pemeriksaan
 * pesan ({@link PemicuPeriksa}) tetap berjalan dan mendapat internet saat HP diam. Layanan ini sendiri tidak bekerja
 * apa pun: pesan tiba lewat push langsung, dan pemeriksaan ±10 menit menjadi cadangannya. Dapat dimatikan di halaman
 * Notifikasi.
 */
public class PemantauPesan extends Service {

    static volatile boolean berjalan;
    private static final int ID = 7001;
    private static final String TAG = "NuraLMS";

    @Override
    public int onStartCommand(Intent i, int flag, int idMulai) {
        // startForeground harus dipanggil lebih dulu: layanan yang dimulai dengan startForegroundService wajib memanggilnya.
        try {
            Notification n = notifikasi(this);
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ID, n);
            if (!berjalan) Riwayat.catat(this, "Pemantau pesan berjalan" + (i == null ? " (dimulai ulang Android)" : ""));
            berjalan = true;
        } catch (RuntimeException e) {
            Log.w(TAG, "Pemantau pesan tidak dapat berjalan di latar depan", e);
            Riwayat.catat(this, "Pemantau pesan GAGAL berjalan: " + e.getClass().getSimpleName());
            berjalan = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!LayananNotifikasi.adaSesi(this) || !Penjadwal.pemantauDiminta(this) || !LayananNotifikasi.bolehTampil(this)) {
            Riwayat.catat(this, "Pemantau pesan tidak diperlukan (belum login, dimatikan, atau notifikasi tidak diizinkan)");
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            Penjadwal.pastikanAlarm(this);
        } catch (RuntimeException e) {
            Log.w(TAG, "Alarm pemeriksaan tidak dapat dipasang", e);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (berjalan) Riwayat.catat(this, "Pemantau pesan berhenti");
        berjalan = false;
        super.onDestroy();
    }

    /** Pengguna menggeser Nura LMS dari daftar aplikasi terbaru: di sebagian HP, aplikasi lalu dihentikan paksa. */
    @Override
    public void onTaskRemoved(Intent i) {
        Riwayat.catatSegera(this, "aplikasi digeser dari daftar aplikasi terbaru");
        super.onTaskRemoved(i);
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @SuppressWarnings("deprecation") // prioritas notifikasi: Android 6–7 (tanpa kanal)
    private static Notification notifikasi(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        LayananNotifikasi.siapkanKanal(c, nm);
        Intent buka = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent ketuk = PendingIntent.getActivity(c, 1, buka, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, Notifikasi.KANAL_PEMANTAU) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_notifikasi)
                .setColor(c.getColor(R.color.merek))
                .setContentTitle(c.getString(R.string.pemantau_judul))
                .setContentText(c.getString(R.string.pemantau_ket))
                .setStyle(new Notification.BigTextStyle().bigText(c.getString(R.string.pemantau_ket)))
                .setOngoing(true)
                .setShowWhen(false)
                .setContentIntent(ketuk)
                .setCategory(Notification.CATEGORY_SERVICE);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_MIN);
        return b.build();
    }
}
