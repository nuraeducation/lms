package id.nuraeducation.lms;

import android.app.Application;
import android.util.Log;

/**
 * Dijalankan sebelum layar atau pemeriksaan notifikasi mana pun: memasang pencatat galat, dan mencatat di riwayat
 * notifikasi bahwa proses aplikasi dimulai (beserta alasan proses sebelumnya berhenti).
 */
public class AplikasiNura extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        CatatanGalat.pasang(this);
        try {
            Riwayat.catatMulai(this);
        } catch (RuntimeException | LinkageError e) {
            Log.w("NuraLMS", "Riwayat tidak dapat dicatat", e);
        }
    }
}
