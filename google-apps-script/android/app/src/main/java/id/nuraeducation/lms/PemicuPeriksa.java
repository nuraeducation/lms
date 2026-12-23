package id.nuraeducation.lms;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import android.util.Log;

/**
 * Alarm pemeriksaan pesan (lihat {@link Penjadwal}): berjalan walau aplikasi ditutup, termasuk saat prosesnya sudah
 * dihentikan Android (alarm memulainya lagi). Pemeriksaan dibatasi {@link #BATAS_MS} agar selesai sebelum batas
 * waktu penerima siaran Android.
 */
public class PemicuPeriksa extends BroadcastReceiver {

    /** Pemeriksaan (paling lama 40 dtk) + tunggu pemeriksaan lain (uji, ≤10 dtk) tetap di bawah batas ±60 dtk penerima siaran. */
    static final long BATAS_MS = 40_000L;
    private static final String TAG = "NuraLMS";

    @Override
    public void onReceive(Context konteks, Intent i) {
        String aksi = i == null ? null : i.getAction();
        boolean uji = Penjadwal.AKSI_UJI.equals(aksi);
        if (!uji && !Penjadwal.AKSI_PERIKSA.equals(aksi)) return;
        Context c = konteks.getApplicationContext();
        PendingResult hasil = goAsync();
        PowerManager.WakeLock kunci = kunciLayar(c, "NuraLMS:periksa", BATAS_MS + 15_000L);
        new Thread(() -> {
            try {
                if (uji) LayananNotifikasi.tampilkanUjiMulai(c); // segera: bukti alarm berbunyi & aplikasi berjalan
                Penjadwal.jadwalkanBerikut(c);
                if (LayananNotifikasi.adaSesi(c)) Penjadwal.pastikanPemantau(c);
                LayananNotifikasi.jalankanPeriksa(c, uji ? LayananNotifikasi.SUMBER_UJI : LayananNotifikasi.SUMBER_ALARM, BATAS_MS);
                PushLangsung.berkala(c);
            } catch (RuntimeException | LinkageError e) {
                Log.w(TAG, "Pemeriksaan dari alarm gagal", e);
            } finally {
                if (kunci != null && kunci.isHeld()) kunci.release();
                hasil.finish();
            }
        }, "nura-alarm").start();
    }

    /** Jaga CPU tetap menyala selama bekerja (layar tetap mati). */
    static PowerManager.WakeLock kunciLayar(Context c, String nama, long batasMs) {
        try {
            PowerManager pm = c.getSystemService(PowerManager.class);
            if (pm == null) return null;
            PowerManager.WakeLock k = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, nama);
            k.setReferenceCounted(false);
            k.acquire(batasMs);
            return k;
        } catch (RuntimeException e) {
            return null;
        }
    }
}
