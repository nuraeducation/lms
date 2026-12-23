package id.nuraeducation.lms;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * HP dinyalakan ulang, aplikasi diperbarui, atau izin alarm berubah: alarm Android hilang setelah HP dinyalakan
 * ulang, jadi pemeriksaan pesan (alarm, Pemantau pesan, JobScheduler) dipasang lagi bila ada sesi login. Setelah
 * aplikasi diperbarui, push langsung juga didaftarkan ulang tanpa menunggu aplikasi dibuka.
 */
public class PemicuSistem extends BroadcastReceiver {

    private static final String TAG = "NuraLMS";

    @Override
    public void onReceive(Context konteks, Intent i) {
        String aksi = i == null ? "" : String.valueOf(i.getAction());
        switch (aksi) {
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
            case "android.intent.action.QUICKBOOT_POWERON":
            case "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED":
                break;
            default:
                return;
        }
        Context c = konteks.getApplicationContext();
        try {
            Riwayat.catat(c, Intent.ACTION_MY_PACKAGE_REPLACED.equals(aksi) ? "aplikasi diperbarui ke versi " + BuildConfig.VERSION_NAME
                    : aksi.endsWith("SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED") ? "izin Alarm & pengingat diubah (tepat waktu: " + (Penjadwal.alarmTepat(c) ? "ya" : "tidak") + ")"
                    : "HP dinyalakan ulang");
            if (LayananNotifikasi.adaSesi(c)) LayananNotifikasi.aktifkan(c, false);
        } catch (RuntimeException | LinkageError e) {
            Log.w(TAG, "Pemeriksaan pesan tidak dapat dipasang ulang (" + aksi + ")", e);
        }
    }
}
