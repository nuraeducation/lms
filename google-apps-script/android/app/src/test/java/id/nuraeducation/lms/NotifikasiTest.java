package id.nuraeducation.lms;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.TimeZone;

public class NotifikasiTest {

    private static final String TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    @Test
    public void hanyaAlamatAplikasiWebAppsScript() {
        assertTrue(Notifikasi.alamatApiSah("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec"));
        assertTrue(Notifikasi.alamatApiSah("https://script.google.com/a/macros/nura.sch.id/s/AKfycbx1234567890abcdefghij/exec"));
        assertFalse(Notifikasi.alamatApiSah("http://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec"));
        assertFalse(Notifikasi.alamatApiSah("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/dev"));
        assertFalse(Notifikasi.alamatApiSah("https://script.google.com.jahat.id/macros/s/AKfycbx1234567890abcdefghij/exec"));
        assertFalse(Notifikasi.alamatApiSah("https://jahat.id/exec"));
        assertFalse(Notifikasi.alamatApiSah(""));
        assertFalse(Notifikasi.alamatApiSah(null));
    }

    @Test
    public void halamanYangBelumSelesaiDimuatBukanTandaKeluarDariAkun() {
        String api = "https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec";
        assertEquals(Notifikasi.Sesi.MASUK, Notifikasi.keadaanSesi(TOKEN, api, false));
        assertEquals(Notifikasi.Sesi.HABIS, Notifikasi.keadaanSesi("", api, true));
        assertEquals(Notifikasi.Sesi.KELUAR, Notifikasi.keadaanSesi("", api, false));
        // Alamat server belum terbaca: pendaftaran notifikasi tidak boleh dilepas, apa pun isi yang lain.
        assertEquals(Notifikasi.Sesi.BELUM_TERBACA, Notifikasi.keadaanSesi(TOKEN, "", false));
        assertEquals(Notifikasi.Sesi.BELUM_TERBACA, Notifikasi.keadaanSesi("", "", false));
        assertEquals(Notifikasi.Sesi.BELUM_TERBACA, Notifikasi.keadaanSesi("", "", true));
        assertEquals(Notifikasi.Sesi.BELUM_TERBACA, Notifikasi.keadaanSesi("", null, false));
    }

    @Test
    public void pengalihanHanyaKeGoogleUserContent() {
        assertTrue(Notifikasi.alihanSah("https://script.googleusercontent.com/macros/echo?user_content_key=abc&lib=xyz"));
        assertTrue(Notifikasi.alihanSah("https://Script.GoogleUserContent.com:443/macros/echo?x=1"));
        assertFalse(Notifikasi.alihanSah("http://script.googleusercontent.com/macros/echo"));
        assertFalse(Notifikasi.alihanSah("https://script.googleusercontent.com.jahat.id/macros/echo"));
        assertFalse(Notifikasi.alihanSah("https://jahat.id@script.googleusercontent.com/macros/echo"));
        assertFalse(Notifikasi.alihanSah("https://script.googleusercontent.com:8443/macros/echo"));
        assertFalse(Notifikasi.alihanSah("/macros/echo"));
        assertFalse(Notifikasi.alihanSah("https://jahat id/"));
        assertFalse(Notifikasi.alihanSah(null));
    }

    @Test
    public void isiPermintaanSamaDenganTampilanWeb() {
        assertEquals("{\"action\":\"notif.ringkas\",\"token\":\"" + TOKEN + "\",\"payload\":{}}", Notifikasi.badanPermintaan(TOKEN, ""));
        assertEquals("{\"action\":\"notif.ringkas\",\"token\":\"" + TOKEN + "\",\"payload\":{\"sejak\":\"2026-12-11T12:00:00.000Z\"}}",
                Notifikasi.badanPermintaan(TOKEN, "2026-12-11T12:00:00.000Z"));
        // Waktu yang tidak sah diabaikan (tidak pernah disisipkan apa adanya).
        assertEquals("{\"action\":\"notif.ringkas\",\"token\":\"" + TOKEN + "\",\"payload\":{}}", Notifikasi.badanPermintaan(TOKEN, "\"},\"x\":\"1"));
    }

    @Test(expected = IllegalArgumentException.class)
    public void tokenAnehDitolak() {
        Notifikasi.badanPermintaan("abc\",\"action\":\"admin.log", "");
    }

    @Test
    public void polaTokenDanWaktu() {
        assertTrue(Notifikasi.tokenSah(TOKEN));
        assertFalse(Notifikasi.tokenSah("pendek"));
        assertFalse(Notifikasi.tokenSah(TOKEN + "\""));
        assertTrue(Notifikasi.waktuSah("2026-12-11T12:00:00Z"));
        assertTrue(Notifikasi.waktuSah("2026-12-11T12:00:00.5Z"));
        assertFalse(Notifikasi.waktuSah("2026-12-11 12:00"));
        assertFalse(Notifikasi.waktuSah(null));
    }

    @Test
    public void waktuServerKeMilidetik() {
        assertEquals(1796990400000L, Notifikasi.milidetik("2026-12-11T12:00:00.000Z"));
        assertEquals(1796990400500L, Notifikasi.milidetik("2026-12-11T12:00:00.5Z"));
        assertEquals(1796990400123L, Notifikasi.milidetik("2026-12-11T12:00:00.123Z"));
        assertEquals(1796990400000L, Notifikasi.milidetik("2026-12-11T12:00:00Z"));
        assertEquals(0L, Notifikasi.milidetik("kemarin"));
        assertEquals(0L, Notifikasi.milidetik("2026-13-45T12:00:00Z"));
    }

    @Test
    public void idNotifikasiTetapDanPositif() {
        assertEquals(Notifikasi.idTampil("N0123456789ab"), Notifikasi.idTampil("N0123456789ab"));
        assertNotEquals(Notifikasi.idTampil("N0123456789ab"), Notifikasi.idTampil("N0123456789ac"));
        assertTrue(Notifikasi.idTampil("N0123456789ab") > 0);
        assertEquals(1, Notifikasi.idTampil(""));
    }

    @Test
    public void pengingatLesMemakaiKanalSendiriYangBerbeda() {
        assertEquals("pengingat_les", Notifikasi.kanalUntuk("PENGINGAT"));
        assertEquals("pesan_berbunyi", Notifikasi.kanalUntuk("PESAN"));
        assertEquals("pesan_berbunyi", Notifikasi.kanalUntuk("JADWAL"));
        assertEquals("pesan_berbunyi", Notifikasi.kanalUntuk(""));
        assertEquals("pesan_berbunyi", Notifikasi.kanalUntuk(null));
        assertNotEquals(Notifikasi.KANAL_LAMA, Notifikasi.KANAL_PESAN);
        assertTrue(Notifikasi.getarUntuk("PENGINGAT").length > Notifikasi.getarUntuk("PESAN").length);
    }

    @Test
    public void aksiPengaturanHpDariHalaman() {
        assertEquals("latar", Notifikasi.aksiHp("nurahp://latar"));
        assertEquals("coba", Notifikasi.aksiHp("NuraHP://COBA/"));
        assertEquals("otomatis", Notifikasi.aksiHp(" nurahp://otomatis "));
        for (String a : Notifikasi.AKSI_HP) assertEquals(a, Notifikasi.aksiHp("nurahp://" + a));
        assertEquals("uji", Notifikasi.aksiHp("nurahp://uji"));
        assertNull(Notifikasi.aksiHp("nurahp://hapus"));
        assertNull(Notifikasi.aksiHp("nurahp://"));
        assertNull(Notifikasi.aksiHp("nurahp://latar?x=1"));
        assertNull(Notifikasi.aksiHp("https://nuraeducation.github.io/lms/#latar"));
        assertNull(Notifikasi.aksiHp(null));
    }

    @Test
    public void halamanMulaiOtomatisPerMerek() {
        assertEquals("com.miui.securitycenter", Notifikasi.halamanMulaiOtomatis("Xiaomi")[0][0]);
        assertEquals("com.miui.securitycenter", Notifikasi.halamanMulaiOtomatis("POCO")[0][0]);
        assertTrue(Notifikasi.halamanMulaiOtomatis("realme").length > 0);
        assertTrue(Notifikasi.halamanMulaiOtomatis("vivo").length > 0);
        assertTrue(Notifikasi.halamanMulaiOtomatis("INFINIX").length > 0);
        assertEquals(0, Notifikasi.halamanMulaiOtomatis("samsung").length);
        assertEquals(0, Notifikasi.halamanMulaiOtomatis("Google").length);
        assertEquals(0, Notifikasi.halamanMulaiOtomatis(null).length);
        assertEquals("Xiaomi", Notifikasi.namaMerek("XIAOMI"));
        assertEquals("OnePlus", Notifikasi.namaMerek("oneplus"));
        assertEquals("Infinix", Notifikasi.namaMerek("INFINIX"));
        assertEquals("", Notifikasi.namaMerek(null));
    }

    @Test
    public void pemeriksaanBerkalaTidakBerulangDalamJeda() {
        long menit = 60_000L;
        long kini = 1_000 * menit;
        assertTrue(Notifikasi.perluPeriksa(kini, 0, 4 * menit)); // belum pernah
        assertFalse(Notifikasi.perluPeriksa(kini, kini - menit, 4 * menit)); // alarm & JobScheduler berdekatan
        assertTrue(Notifikasi.perluPeriksa(kini, kini - 4 * menit, 4 * menit));
        assertTrue(Notifikasi.perluPeriksa(kini, kini - 10 * menit, 4 * menit));
        assertTrue(Notifikasi.perluPeriksa(kini, kini + 5 * menit, 4 * menit)); // jam HP dimundurkan
    }

    @Test
    public void identitasHpUntukDaftarPeriksa() {
        assertEquals("Xiaomi Redmi Note 12 · Android 14 (API 34)", Notifikasi.perangkat("Xiaomi", "Redmi Note 12", 34, "14"));
        assertEquals("Samsung SM-A145F · Android 13 (API 33)", Notifikasi.perangkat("samsung", "SM-A145F", 33, "13"));
        assertEquals("Google Pixel 7 · Android 15 (API 35)", Notifikasi.perangkat("Google", "Google Pixel 7", 35, "15"));
        assertEquals("Infinix X6833B · Android 13 (API 33)", Notifikasi.perangkat("INFINIX", "Infinix X6833B", 33, "13"));
        assertEquals("HP Android · Android ? (API 26)", Notifikasi.perangkat(null, null, 26, null));
    }

    /** Alarm, Pemantau pesan & pemasangan ulang setelah HP dinyalakan ulang harus terdaftar di manifest. */
    @Test
    public void pemeriksaanLatarBelakangTerdaftarDiManifest() throws IOException {
        String manifest = new String(Files.readAllBytes(Paths.get("src/main/AndroidManifest.xml")), StandardCharsets.UTF_8);
        for (String izin : new String[]{"USE_EXACT_ALARM", "SCHEDULE_EXACT_ALARM", "WAKE_LOCK", "FOREGROUND_SERVICE",
                "FOREGROUND_SERVICE_SPECIAL_USE", "RECEIVE_BOOT_COMPLETED", "POST_NOTIFICATIONS"}) {
            assertTrue(izin, manifest.contains("android:name=\"android.permission." + izin + "\""));
        }
        assertTrue(manifest.contains("android:name=\".PemicuPeriksa\""));
        assertTrue(manifest.contains("android:name=\".PemicuSistem\""));
        assertTrue(manifest.contains("android.intent.action.BOOT_COMPLETED"));
        assertTrue(manifest.contains("android.intent.action.MY_PACKAGE_REPLACED"));
        int layanan = manifest.indexOf("android:name=\".PemantauPesan\"");
        assertTrue(layanan > 0);
        String bagian = manifest.substring(layanan, manifest.indexOf("</service>", layanan));
        assertTrue(bagian.contains("android:foregroundServiceType=\"specialUse\""));
        assertTrue(bagian.contains("android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"));
    }

    /** Push langsung: penerimanya hanya boleh dipanggil layanan Google Play, dan layanan itu harus terlihat (Android 11+). */
    @Test
    public void penerimaPushTerdaftarDanTerkunciDiManifest() throws IOException {
        String manifest = new String(Files.readAllBytes(Paths.get("src/main/AndroidManifest.xml")), StandardCharsets.UTF_8);
        assertTrue(manifest.contains("<uses-permission android:name=\"com.google.android.c2dm.permission.RECEIVE\" />"));
        assertTrue(manifest.contains("<package android:name=\"com.google.android.gms\" />"));
        int awal = manifest.indexOf("android:name=\".PenerimaPush\"");
        assertTrue(awal > 0);
        String penerima = manifest.substring(awal, manifest.indexOf("</receiver>", awal));
        assertTrue(penerima.contains("android:permission=\"com.google.android.c2dm.permission.SEND\""));
        assertTrue(penerima.contains("com.google.android.c2dm.intent.RECEIVE"));
    }

    /** Android 11+: paket yang tidak tercantum di <queries> tidak terlihat, sehingga halamannya tidak pernah ditawarkan. */
    @Test
    public void semuaPaketMulaiOtomatisTercantumDiManifest() throws IOException {
        String manifest = new String(Files.readAllBytes(Paths.get("src/main/AndroidManifest.xml")), StandardCharsets.UTF_8);
        String[] merek = {"xiaomi", "oppo", "realme", "oneplus", "vivo", "iqoo", "huawei", "honor", "asus", "infinix", "tecno", "itel", "letv"};
        for (String m : merek) {
            for (String[] h : Notifikasi.halamanMulaiOtomatis(m)) {
                assertTrue(m + ": " + h[0], manifest.contains("<package android:name=\"" + h[0] + "\" />"));
                assertTrue(h[1], h[1].startsWith("com."));
            }
        }
    }

    @Test
    public void riwayatMenyimpanKejadianTerakhirSajaSatuBarisPerKejadian() {
        String r = "";
        for (int i = 1; i <= 5; i++) r = Notifikasi.tambahRiwayat(r, 1000L * i, "kejadian " + i, 3);
        assertEquals("3000\tkejadian 3\n4000\tkejadian 4\n5000\tkejadian 5", r);
        r = Notifikasi.tambahRiwayat(r, 6000L, "baris\nbaru\tdan tab", 3);
        assertEquals(3, r.split("\n").length);
        assertTrue(r.endsWith("6000\tbaris baru dan tab"));
        assertEquals("1\t", Notifikasi.tambahRiwayat(null, 1L, null, 3));
    }

    @Test
    public void riwayatUntukLaporanMemakaiZonaWaktuHp() {
        TimeZone wib = TimeZone.getTimeZone("Asia/Jakarta");
        // 2026-12-18T03:02:05Z = 10:02:05 WIB
        String r = Notifikasi.tambahRiwayat("rusak\nabc\tx", 1797562925000L, "alarm uji berbunyi", 10);
        assertEquals("  18/12 10:02:05  alarm uji berbunyi", Notifikasi.tampilRiwayat(r, wib));
        assertEquals("  (belum ada)", Notifikasi.tampilRiwayat("", wib));
        assertEquals("  (belum ada)", Notifikasi.tampilRiwayat(null, wib));
    }

    @Test
    public void namaKelompokStandbyDanAlasanBerhenti() {
        assertEquals("aktif (10)", Notifikasi.namaEmber(10));
        assertEquals("jarang dipakai (40)", Notifikasi.namaEmber(40));
        assertEquals("DIBATASI (45)", Notifikasi.namaEmber(45));
        assertEquals("tidak diketahui", Notifikasi.namaEmber(0));
        assertTrue(Notifikasi.emberDibatasi(45));
        assertFalse(Notifikasi.emberDibatasi(40));
        assertTrue(Notifikasi.alasanKeluar(10).startsWith("dihentikan paksa"));
        assertTrue(Notifikasi.alasanKeluar(13).contains("pengelola baterai"));
        assertEquals("aplikasi diperbarui", Notifikasi.alasanKeluar(16));
        assertEquals("tidak diketahui (99)", Notifikasi.alasanKeluar(99));
        assertEquals("sedang dibuka", Notifikasi.kepentingan(100));
        assertEquals("Pemantau pesan berjalan", Notifikasi.kepentingan(125));
        assertEquals("di latar belakang", Notifikasi.kepentingan(400));
        assertEquals("tidak berjalan", Notifikasi.kepentingan(1000));
        assertEquals("DIBLOKIR", Notifikasi.namaKepentinganKanal(0));
        assertEquals("tinggi", Notifikasi.namaKepentinganKanal(4));
    }

    @Test
    public void laporanTanpaAlamatServer() {
        String t = Notifikasi.tanpaAlamat("gagal: https://script.google.com/macros/s/AKfy-abc_1/exec?x=1 (HTTP 404); lihat http://contoh.id/a.");
        assertFalse(t.contains("script.google.com"));
        assertFalse(t.contains("contoh.id"));
        assertEquals("gagal: [alamat] (HTTP 404); lihat [alamat]", t);
        assertEquals("", Notifikasi.tanpaAlamat(null));
        assertEquals("internet ada (WIFI)", Notifikasi.tanpaAlamat("internet ada (WIFI)"));
    }

    @Test
    public void aksiLaporanRincianDanVolume() {
        assertEquals("laporan", Notifikasi.aksiHp("nurahp://laporan"));
        assertEquals("rincian", Notifikasi.aksiHp("nurahp://rincian"));
        assertEquals("volume", Notifikasi.aksiHp("nurahp://volume"));
    }
}
