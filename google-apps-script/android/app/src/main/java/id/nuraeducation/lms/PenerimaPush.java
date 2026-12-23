package id.nuraeducation.lms;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

/**
 * Push dari layanan Google Play ({@link PushLangsung}): berjalan juga saat aplikasi ditutup dan HP tidur. Hanya layanan
 * Google Play yang dapat memanggil penerima ini (izin com.google.android.c2dm.permission.SEND di manifest).
 */
public class PenerimaPush extends BroadcastReceiver {

    private static final String AKSI_PUSH = "com.google.android.c2dm.intent.RECEIVE";
    private static final String AKSI_TOKEN = "com.google.android.c2dm.intent.REGISTRATION";
    private static final long BATAS_BANGUN_MS = 15_000L;
    /** Android menganggap aplikasi macet bila penerima push belum selesai dalam 10 detik. */
    private static final long BATAS_KERJA_MS = 8_000L;
    private static final long TUNGGU_AKUI_MS = 1_000L;
    private static final String TAG = "NuraLMS";

    @Override
    public void onReceive(Context konteks, Intent i) {
        String aksi = i == null ? null : i.getAction();
        boolean push = AKSI_PUSH.equals(aksi);
        if ((!push && !AKSI_TOKEN.equals(aksi)) || i.getExtras() == null) return;
        long batas = SystemClock.elapsedRealtime() + BATAS_KERJA_MS;
        Context c = konteks.getApplicationContext();
        Bundle isi = i.getExtras();
        PendingResult hasil = goAsync();
        boolean berurutan = isOrderedBroadcast();
        PowerManager.WakeLock bangun = PemicuPeriksa.kunciLayar(c, "NuraLMS:push", BATAS_BANGUN_MS);
        Thread akui = push ? new Thread(() -> PushGoogle.akuiTerima(c, isi), "nura-akui") : null;
        if (akui != null) akui.start();
        new Thread(() -> {
            try {
                if (push) PushLangsung.terima(c, isi, batas); // pesan ditampilkan lebih dulu, baru menunggu pengakuan
                else PushLangsung.tokenBerganti(c, isi.getString("registration_id"));
                if (akui != null) akui.join(TUNGGU_AKUI_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException | LinkageError e) {
                Log.w(TAG, "Push tidak dapat diproses", e);
                Riwayat.catat(c, "push tidak dapat diproses: " + e.getClass().getSimpleName());
            } finally {
                if (berurutan) hasil.setResultCode(Activity.RESULT_OK); // tanpa ini push dianggap tidak sampai
                hasil.finish();
                if (push) PushGoogle.akuiSelesai(c, isi);
                if (bangun != null && bangun.isHeld()) bangun.release();
            }
        }, "nura-push").start();
    }
}
