package id.nuraeducation.lms;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Pengaturan HP agar pesan & pengingat les tetap muncul dan berbunyi walau aplikasi ditutup:
 * <ul>
 *   <li>izin notifikasi dan nada kanal notifikasi Nura LMS;</li>
 *   <li>bebas pembatasan baterai: tanpa ini, Doze/App Standby Android menunda pemeriksaan pesan di latar belakang
 *       berjam-jam (aplikasi yang jarang dibuka bahkan hanya diperiksa sekali sehari);</li>
 *   <li>"Mulai otomatis" di HP Xiaomi, OPPO, realme, vivo, Huawei, Infinix, dll., yang menghentikan aplikasi yang ditutup.</li>
 * </ul>
 * Halaman LMS menampilkan statusnya (window.NuraHP, lihat {@link #status}) dan memanggil aksinya lewat tautan
 * nurahp://&lt;aksi&gt; (lihat {@link Notifikasi#aksiHp}).
 */
final class PengaturHp {

    private static final String TAG = "NuraLMS";

    private PengaturHp() {}

    // ------------------------------------------------------------------ Status

    /** Isi window.NuraHP untuk halaman LMS. Bagian yang gagal dibaca di HP tertentu dianggap "belum siap". */
    static JSONObject status(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("notifikasi", true);
            o.put("versi", BuildConfig.VERSION_NAME);
            o.put("izin", Boolean.TRUE.equals(aman(() -> LayananNotifikasi.bolehTampil(c))));
            o.put("bunyi", Boolean.TRUE.equals(aman(() -> kanalBisu(c) == null)));
            o.put("latar", Boolean.TRUE.equals(aman(() -> latarBebas(c))));
            o.put("senyap", Boolean.TRUE.equals(aman(() -> senyap(c))));
            o.put("janganGanggu", Boolean.TRUE.equals(aman(() -> janganGanggu(c))));
            String merek = aman(() -> merekMulaiOtomatis(c));
            o.put("otomatis", merek == null ? Boolean.FALSE : merek);
            // Catatan pemeriksaan latar belakang (aplikasi 1.3+): waktu dalam milidetik, 0 = belum pernah.
            o.put("uji", true);
            o.put("sesi", Boolean.TRUE.equals(aman(() -> LayananNotifikasi.adaSesi(c))));
            SharedPreferences sp = LayananNotifikasi.catatan(c);
            o.put("cekWaktu", sp.getLong(LayananNotifikasi.K_CEK_WAKTU, 0));
            o.put("cekTutup", sp.getLong(LayananNotifikasi.K_CEK_TUTUP, 0));
            o.put("cekHasil", sp.getString(LayananNotifikasi.K_CEK_HASIL, ""));
            o.put("cekKet", sp.getString(LayananNotifikasi.K_CEK_KET, ""));
            // Aplikasi 1.4+: alarm, Pemantau pesan, uji yang dijadwalkan/berjalan, penghemat data, dan identitas HP
            // (agar tangkapan layar daftar periksa cukup untuk menelusuri masalah).
            o.put("perangkat", Notifikasi.perangkat(Build.MANUFACTURER, Build.MODEL, Build.VERSION.SDK_INT, Build.VERSION.RELEASE));
            o.put("alarmTepat", Boolean.TRUE.equals(aman(() -> Penjadwal.alarmTepat(c))));
            o.put("pemantau", Penjadwal.pemantauDiminta(c));
            o.put("pemantauJalan", PemantauPesan.berjalan);
            o.put("dataDibatasi", Boolean.TRUE.equals(aman(() -> dataDibatasi(c))));
            o.put("alarmBerikut", sp.getLong(Penjadwal.K_ALARM_BERIKUT, 0));
            o.put("ujiJadwal", sp.getLong(LayananNotifikasi.K_UJI_JADWAL, 0));
            o.put("ujiJalan", sp.getLong(LayananNotifikasi.K_UJI_JALAN, 0));
            o.put("ujiHasil", sp.getString(LayananNotifikasi.K_UJI_HASIL, ""));
        } catch (JSONException e) {
            Log.w(TAG, "Status notifikasi HP tidak dapat disusun", e);
        }
        return o;
    }

    private interface Baca<T> {
        T baca();
    }

    /** Sebagian ROM HP melempar galat tak terduga dari API pengaturan: jangan sampai menutup aplikasi. */
    private static <T> T aman(Baca<T> b) {
        try {
            return b.baca();
        } catch (RuntimeException | LinkageError e) {
            Log.w(TAG, "Pengaturan HP tidak dapat dibaca", e);
            return null;
        }
    }

    /**
     * ID kanal notifikasi Nura LMS yang tidak berbunyi (nada dimatikan, kepentingan diturunkan, atau diblokir);
     * null bila semuanya berbunyi. Android 6–7 tidak mengenal kanal: bunyi mengikuti nada notifikasi HP.
     */
    static String kanalBisu(Context c) {
        if (Build.VERSION.SDK_INT < 26) return null;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return null;
        LayananNotifikasi.siapkanKanal(c, nm); // kanal yang sudah ada tidak diubah: pilihan pengguna tetap
        for (String id : new String[] {Notifikasi.KANAL_PESAN, Notifikasi.KANAL_PENGINGAT}) {
            NotificationChannel k = nm.getNotificationChannel(id);
            if (k == null || k.getImportance() < NotificationManager.IMPORTANCE_DEFAULT || k.getSound() == null) return id;
        }
        return null;
    }

    /** Aplikasi boleh berjalan di latar belakang tanpa ditunda penghemat baterai, dan tidak "dibatasi" (Android 9+). */
    static boolean latarBebas(Context c) {
        if (latarDibatasi(c)) return false;
        PowerManager pm = c.getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
    }

    /** Android 9+: pengguna memilih "Dibatasi" di pengaturan baterai aplikasi; pemeriksaan latar belakang tidak berjalan sama sekali. */
    static boolean latarDibatasi(Context c) {
        if (Build.VERSION.SDK_INT < 28) return false;
        ActivityManager am = c.getSystemService(ActivityManager.class);
        return am != null && am.isBackgroundRestricted();
    }

    /** Penghemat Data aktif dan Nura LMS tidak dikecualikan: pemeriksaan pesan saat ditutup tidak mendapat internet seluler. */
    static boolean dataDibatasi(Context c) {
        if (Build.VERSION.SDK_INT < 24) return false;
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        return cm != null && cm.getRestrictBackgroundStatus() == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED;
    }

    /** HP dalam mode getar atau senyap: notifikasi tampil tanpa bunyi. */
    static boolean senyap(Context c) {
        AudioManager a = c.getSystemService(AudioManager.class);
        return a != null && a.getRingerMode() != AudioManager.RINGER_MODE_NORMAL;
    }

    /** "Jangan Ganggu" aktif: notifikasi biasa tidak berbunyi. */
    static boolean janganGanggu(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        int f = nm.getCurrentInterruptionFilter();
        return f != NotificationManager.INTERRUPTION_FILTER_ALL && f != NotificationManager.INTERRUPTION_FILTER_UNKNOWN;
    }

    /** Merek HP ini bila halaman "Mulai otomatis"-nya tersedia (mis. "Xiaomi"), selain itu null. */
    static String merekMulaiOtomatis(Context c) {
        return intentMulaiOtomatis(c) == null ? null : Notifikasi.namaMerek(Build.MANUFACTURER);
    }

    private static Intent intentMulaiOtomatis(Context c) {
        for (String[] h : Notifikasi.halamanMulaiOtomatis(Build.MANUFACTURER)) {
            Intent i = new Intent().setComponent(new ComponentName(h[0], h[1]));
            ResolveInfo r = c.getPackageManager().resolveActivity(i, 0);
            if (r != null && r.activityInfo != null && r.activityInfo.exported) return i;
        }
        return null;
    }

    // ------------------------------------------------------------------ Aksi

    /** Jalankan aksi nurahp:// (selain "izin", "coba" & "uji", yang ditangani MainActivity). */
    static void jalankan(Activity a, String aksi) {
        switch (aksi) {
            case "pantau-nyala":
                Penjadwal.aturPemantau(a, true);
                Toast.makeText(a, R.string.pemantau_nyala, Toast.LENGTH_SHORT).show();
                break;
            case "pantau-mati":
                Penjadwal.aturPemantau(a, false);
                Toast.makeText(a, R.string.pemantau_mati, Toast.LENGTH_LONG).show();
                break;
            case "alarm":
                if (Build.VERSION.SDK_INT < 31 || !buka(a, new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + a.getPackageName())))) {
                    bukaRincianAplikasi(a);
                }
                break;
            case "data":
                if (Build.VERSION.SDK_INT < 24 || !buka(a, new Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, Uri.parse("package:" + a.getPackageName())))) {
                    bukaRincianAplikasi(a);
                }
                break;
            case "izin":
                bukaSetelanNotifikasi(a, null);
                break;
            case "bunyi":
                bukaSetelanNotifikasi(a, kanalBisu(a));
                break;
            case "latar":
                bukaSetelanLatar(a);
                break;
            case "otomatis":
                Intent i = intentMulaiOtomatis(a);
                if (i == null || !buka(a, i)) bukaRincianAplikasi(a);
                break;
            default:
                break;
        }
    }

    /** Setelan notifikasi aplikasi, atau langsung setelan satu kanal (mis. kanal yang nadanya dimatikan). */
    static void bukaSetelanNotifikasi(Activity a, String kanal) {
        if (Build.VERSION.SDK_INT >= 26) {
            Intent i = new Intent(kanal != null ? Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS : Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName());
            if (kanal != null) i.putExtra(Settings.EXTRA_CHANNEL_ID, kanal);
            if (buka(a, i)) return;
        }
        bukaRincianAplikasi(a);
    }

    /**
     * Minta Android membebaskan Nura LMS dari pembatasan baterai (jendela "Izinkan aplikasi selalu berjalan di latar
     * belakang?"). Aplikasi ini dibagikan lewat GitHub, bukan Play Store, dan tidak dapat memakai push Firebase:
     * pemeriksaan berkala inilah satu-satunya cara notifikasi sampai saat aplikasi ditutup.
     */
    @SuppressLint("BatteryLife")
    static void bukaSetelanLatar(Activity a) {
        if (latarDibatasi(a)) {
            Toast.makeText(a, R.string.latar_dibatasi_petunjuk, Toast.LENGTH_LONG).show();
            bukaRincianAplikasi(a);
            return;
        }
        PowerManager pm = a.getSystemService(PowerManager.class);
        if (pm != null && !pm.isIgnoringBatteryOptimizations(a.getPackageName())
                && buka(a, new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + a.getPackageName())))) {
            return;
        }
        if (buka(a, new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))) return;
        bukaRincianAplikasi(a);
    }

    static void bukaRincianAplikasi(Activity a) {
        if (!buka(a, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName())))) {
            Toast.makeText(a, R.string.pengaturan_tidak_terbuka, Toast.LENGTH_LONG).show();
        }
    }

    private static boolean buka(Activity a, Intent i) {
        try {
            a.startActivity(i);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }
}
