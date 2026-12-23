package id.nuraeducation.lms;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import android.os.SystemClock;

import java.io.IOException;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Hubungan dengan layanan push Google Play (com.google.android.gms) tanpa pustaka dan proyek Firebase. HP didaftarkan
 * dengan kunci publik VAPID server LMS, sama seperti browser berlangganan Web Push, sehingga server Apps Script dapat
 * mengirim langsung ke HP ini. Semua metode menunggu jawaban: jangan dipanggil dari utas utama.
 *
 * Bentuk pesannya mengikuti pustaka Google sendiri (play-services-cloud-messaging): Message ke layanan
 * "com.google.android.c2dm.intent.REGISTER" dengan what = jenis permintaan dan data = {oneWay, pkg, data}.
 */
final class PushGoogle {

    static final String PAKET = "com.google.android.gms";
    private static final String AKSI_DAFTAR = "com.google.android.c2dm.intent.REGISTER";
    private static final String PENGIKAT = "android.os.IMessenger";

    private static final int MINTA = 1;
    private static final int AKUI_TERIMA = 2;
    private static final int AKUI_SELESAI = 3;
    /** Layanan Google Play sebelum versi ini (2018) belum mengenal cara pendaftaran ini. */
    private static final long VERSI_MIN = 12_000_000L;
    /** Layanan Google Play mulai versi ini menerima AKUI_SELESAI. */
    private static final long VERSI_AKUI_SELESAI = 233_700_000L;
    private static final long BATAS_DAFTAR_MS = 30_000L;
    private static final long BATAS_AKUI_MS = 2_000L;
    private static final String TERLALU_LAMA = "layanan Google Play di HP ini terlalu lama; perbarui lewat Play Store";

    /** Sebab kegagalan yang aman ditampilkan (tanpa token). */
    static final class Gagal extends IOException {
        private static final long serialVersionUID = 1L;
        /** true: HP ini tidak dapat memakai push Google (bukan gangguan sementara). */
        final boolean tetap;

        Gagal(String pesan, boolean tetap) {
            super(pesan);
            this.tetap = tetap;
        }
    }

    private PushGoogle() {}

    /** Layanan Google Play terpasang dan tidak dimatikan (tidak ada di sebagian HP, mis. Huawei baru). */
    static boolean tersedia(Context c) {
        try {
            return c.getPackageManager().getApplicationInfo(PAKET, 0).enabled;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation") // versionCode: Android 8.1 ke bawah
    static long versi(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(PAKET, 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    /** @return token push untuk saluran ini; token yang sama selama masih berlaku */
    static String daftar(Context c, String saluran, String kunciPublik) throws IOException {
        if (!tersedia(c)) throw new Gagal("layanan Google Play tidak ada atau dimatikan di HP ini", true);
        if (versi(c) < VERSI_MIN) throw new Gagal(TERLALU_LAMA, true);
        Bundle jawab = kirim(c, MINTA, permintaan(saluran, kunciPublik, false), BATAS_DAFTAR_MS);
        String token = PushAturan.tokenDari(jawab.getString("registration_id"), saluran);
        if (token != null) return token;
        String galat = jawab.getString("error");
        // SERVICE_NOT_AVAILABLE: tanpa internet, atau layanan Google Play belum selesai menyiapkan diri.
        throw new Gagal(galat == null ? "layanan Google Play tidak memberi token push" : "layanan Google Play: " + LaporanGalat.potong(galat, 60), false);
    }

    /** Hapus pendaftaran: kiriman berikutnya ke token lama ditolak Google, lalu server menghapus alamatnya. */
    static void lepas(Context c, String saluran, String kunciPublik) throws IOException {
        Bundle jawab = kirim(c, MINTA, permintaan(saluran, kunciPublik, true), BATAS_DAFTAR_MS);
        String galat = jawab.getString("error");
        if (galat != null) throw new Gagal("layanan Google Play: " + LaporanGalat.potong(galat, 60), false);
    }

    private static Bundle permintaan(String saluran, String kunciPublik, boolean lepas) {
        Bundle b = new Bundle();
        b.putString("scope", "GCM");
        b.putString("sender", kunciPublik); // nama lama; tanpa ini layanan Google Play menolak
        b.putString("subscription", kunciPublik);
        b.putString("X-subscription", kunciPublik);
        b.putString("subtype", PushAturan.subtipe(saluran));
        b.putString("X-subtype", PushAturan.subtipe(saluran));
        b.putString("kid", PushAturan.tanda(saluran, lepas));
        if (lepas) b.putString("delete", "1");
        return b;
    }

    /** Beri tahu layanan Google Play bahwa push sudah diterima, agar tidak dianggap gagal sampai. */
    static void akuiTerima(Context c, Bundle push) {
        Bundle b = tandaPesan(push);
        b.putBoolean("supports_message_handled", true);
        akui(c, AKUI_TERIMA, b);
    }

    /** Push selesai ditampilkan: layanan Google Play boleh melepas jatah berjalan sementara aplikasi ini. */
    static void akuiSelesai(Context c, Bundle push) {
        if (versi(c) >= VERSI_AKUI_SELESAI) akui(c, AKUI_SELESAI, tandaPesan(push));
    }

    private static Bundle tandaPesan(Bundle push) {
        Bundle b = new Bundle();
        String id = push.getString("google.message_id");
        if (id != null) b.putString("google.message_id", id);
        if (push.containsKey("google.product_id")) b.putInt("google.product_id", push.getInt("google.product_id"));
        return b;
    }

    private static void akui(Context c, int apa, Bundle isi) {
        try {
            kirim(c, apa, isi, BATAS_AKUI_MS);
        } catch (IOException | RuntimeException e) {
            // Hanya pemberitahuan: pesannya sendiri sudah diterima.
        }
    }

    /** Sambung ke layanan, kirim satu permintaan, tunggu jawabannya. Jawaban permintaan satu arah kosong. */
    private static Bundle kirim(Context konteks, int apa, Bundle isi, long batasMs) throws IOException {
        Context c = konteks.getApplicationContext();
        long akhir = SystemClock.elapsedRealtime() + batasMs;
        BlockingQueue<Object> antre = new LinkedBlockingQueue<>();
        ServiceConnection sambungan = new ServiceConnection() {
            @Override
            public void onServiceConnected(ComponentName n, IBinder b) {
                antre.offer(b);
            }

            @Override
            public void onServiceDisconnected(ComponentName n) {
                antre.offer("terputus");
            }

            @Override
            public void onBindingDied(ComponentName n) {
                antre.offer("terputus");
            }

            @Override
            public void onNullBinding(ComponentName n) {
                antre.offer("ditolak");
            }
        };
        try {
            boolean ada;
            try {
                ada = c.bindService(new Intent(AKSI_DAFTAR).setPackage(PAKET), sambungan, Context.BIND_AUTO_CREATE);
            } catch (SecurityException e) {
                throw new Gagal("layanan push Google Play menolak sambungan", true);
            }
            if (!ada) throw new Gagal("layanan push Google Play tidak ada di HP ini", true);
            Object o = tunggu(antre, akhir, "layanan push Google Play tidak menjawab");
            if (!(o instanceof IBinder) || !PENGIKAT.equals(((IBinder) o).getInterfaceDescriptor())) {
                throw new Gagal("layanan push Google Play tidak dapat dihubungi", false);
            }
            boolean satuArah = apa != MINTA;
            Bundle amplop = new Bundle();
            amplop.putBoolean("oneWay", satuArah);
            amplop.putString("pkg", c.getPackageName());
            amplop.putBundle("data", isi);
            Message m = Message.obtain();
            m.what = apa;
            m.arg1 = 1; // nomor permintaan: satu sambungan hanya dipakai untuk satu permintaan
            m.replyTo = new Messenger(new Handler(Looper.getMainLooper(), x -> {
                antre.offer(new Bundle(x.getData()));
                return true;
            }));
            m.setData(amplop);
            new Messenger((IBinder) o).send(m);
            Object jawab = tunggu(antre, akhir, "layanan push Google Play tidak menjawab");
            if (!(jawab instanceof Bundle)) throw new Gagal("sambungan ke layanan push Google Play terputus", false);
            Bundle hasil = (Bundle) jawab;
            if (hasil.getBoolean("unsupported", false)) throw new Gagal(TERLALU_LAMA, true);
            Bundle data = hasil.getBundle("data");
            if (data == null && !satuArah) throw new Gagal("jawaban layanan push Google Play tidak dikenal", false);
            return data == null ? new Bundle() : data;
        } catch (RemoteException e) {
            throw new Gagal("sambungan ke layanan push Google Play terputus", false);
        } finally {
            try {
                c.unbindService(sambungan); // juga setelah bindService mengembalikan false
            } catch (IllegalArgumentException e) {
                // Belum pernah tersambung.
            }
        }
    }

    private static Object tunggu(BlockingQueue<Object> antre, long akhir, String pesan) throws IOException {
        try {
            Object o = antre.poll(Math.max(0, akhir - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
            if (o == null) throw new Gagal(pesan, false);
            return o;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Gagal("dibatalkan", false);
        }
    }
}
