package id.nuraeducation.lms;

import android.app.Application;

/** Dijalankan sebelum layar atau pemeriksaan notifikasi mana pun: memasang pencatat galat. */
public class AplikasiNura extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        CatatanGalat.pasang(this);
    }
}
