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

public class PushAturanTest {

    private static final String SALURAN = "0123456789abcdef0123456789abcdef";
    private static final String TOKEN = "dGhpc0lzQVRlc3Q:APA91b" + "Xy_9-".repeat(27);
    private static final long KINI = 1_800_000_000_000L;
    private static final long MENIT = PushAturan.MENIT;
    private static final long JAM = PushAturan.JAM;
    private static final long HARI = PushAturan.HARI;

    @Test
    public void tokenDiambilDariJawabanUntukSaluranIniSaja() {
        assertEquals(TOKEN, PushAturan.tokenDari("0:" + SALURAN + ":" + TOKEN, SALURAN));
        assertEquals(TOKEN, PushAturan.tokenDari(TOKEN, SALURAN)); // tanpa tanda permintaan
        assertNull(PushAturan.tokenDari("0:ffffffffffffffffffffffffffffffff:" + TOKEN, SALURAN));
        assertNull(PushAturan.tokenDari("2:" + SALURAN + ":" + TOKEN, SALURAN)); // jawaban penghapusan
        assertNull(PushAturan.tokenDari("id.nuraeducation.lms", SALURAN)); // tanda "sudah dihapus"
        assertNull(PushAturan.tokenDari("0:" + SALURAN + ":", SALURAN));
        assertNull(PushAturan.tokenDari("0:" + SALURAN + ":" + TOKEN + "/../x", SALURAN));
        assertNull(PushAturan.tokenDari(null, SALURAN));
        assertNull(PushAturan.tokenDari(TOKEN, ""));
    }

    @Test
    public void alamatPushDiterimaServer() throws IOException {
        assertEquals("https://fcm.googleapis.com/fcm/send/" + TOKEN, PushAturan.alamat(TOKEN));
        assertEquals("", PushAturan.alamat(""));
        assertEquals("", PushAturan.alamat(null));
        assertEquals("wp:" + SALURAN, PushAturan.subtipe(SALURAN));
        String server = new String(Files.readAllBytes(Paths.get("../../src/18_Push.js")), StandardCharsets.UTF_8);
        assertTrue(server.contains("fcm\\.googleapis\\.com"));
    }

    private static PushAturan.Catatan terdaftar() {
        PushAturan.Catatan d = new PushAturan.Catatan();
        d.token = TOKEN;
        d.sidik = "sesi-a";
        d.versi = 10;
        d.daftar = KINI - JAM;
        d.diperiksa = KINI - JAM;
        d.siap = true;
        return d;
    }

    @Test
    public void mendaftarHanyaBilaPerlu() {
        assertTrue(PushAturan.perluDaftar(new PushAturan.Catatan(), "sesi-a", 10, KINI));
        assertFalse(PushAturan.perluDaftar(terdaftar(), "sesi-a", 10, KINI));
        assertTrue("login ulang", PushAturan.perluDaftar(terdaftar(), "sesi-b", 10, KINI));
        assertTrue("aplikasi diperbarui", PushAturan.perluDaftar(terdaftar(), "sesi-a", 11, KINI));
        assertFalse(PushAturan.perluDaftar(terdaftar(), "sesi-a", 10, KINI - JAM + HARI - 1));
        assertTrue("dicocokkan tiap hari", PushAturan.perluDaftar(terdaftar(), "sesi-a", 10, KINI - JAM + HARI));
        PushAturan.Catatan d = terdaftar();
        d.token = "";
        assertTrue("token hilang", PushAturan.perluDaftar(d, "sesi-a", 10, KINI));
    }

    @Test
    public void konfirmasiYangTidakTibaDimintaLagiMakinJarang() {
        PushAturan.Catatan d = terdaftar();
        d.siap = false;
        long lalu = 0;
        for (d.tunggu = 1; d.tunggu <= 6; d.tunggu++) {
            long jeda = PushAturan.jedaKonfirmasi(d.tunggu);
            assertTrue("ke-" + d.tunggu, jeda > lalu);
            assertFalse(PushAturan.perluDaftar(d, "sesi-a", 10, d.daftar + jeda - 1));
            assertTrue(PushAturan.perluDaftar(d, "sesi-a", 10, d.daftar + jeda));
            lalu = jeda;
        }
        assertEquals("pertama kali: dalam hitungan detik", 30_000, PushAturan.jedaKonfirmasi(1));
        assertEquals(6 * JAM, PushAturan.jedaKonfirmasi(50));
        d.siap = true;
        d.tunggu = 0;
        assertFalse(PushAturan.perluDaftar(d, "sesi-a", 10, d.daftar + JAM));
    }

    @Test
    public void konfirmasiYangTidakTibaDianggapGagalSetelahTigaKali() {
        assertFalse(PushAturan.konfirmasiGagal(1, KINI, KINI + 5 * MENIT));
        assertTrue("HP lama tidak sempat mencoba lagi", PushAturan.konfirmasiGagal(1, KINI, KINI + 10 * MENIT));
        assertFalse(PushAturan.konfirmasiGagal(3, KINI, KINI + 30_000));
        assertTrue(PushAturan.konfirmasiGagal(3, KINI, KINI + MENIT));
        // Token yang mungkin sudah mati diganti setiap tiga kali gagal, tidak setiap kali.
        StringBuilder b = new StringBuilder();
        for (int i = 0; i <= 7; i++) b.append(PushAturan.perluSaluranBaru(i) ? 'x' : '-');
        assertEquals("---x--x-", b.toString());
    }

    @Test
    public void percobaanUlangMakinJarangTetapiTetapAda() {
        long lalu = 0;
        for (int n = 1; n <= 5; n++) {
            assertTrue("gagal ke-" + n, PushAturan.jedaCoba(n) > lalu);
            lalu = PushAturan.jedaCoba(n);
        }
        assertEquals(6 * JAM, PushAturan.jedaCoba(50));
        assertTrue(PushAturan.bolehCoba(KINI, 0, 0, false));
        assertFalse(PushAturan.bolehCoba(KINI, KINI - 2 * MENIT, KINI + JAM, false));
        assertTrue("aplikasi dibuka", PushAturan.bolehCoba(KINI, KINI - 2 * MENIT, KINI + JAM, true));
        assertFalse("baru saja dicoba", PushAturan.bolehCoba(KINI, KINI - 30_000, KINI + JAM, true));
        assertTrue(PushAturan.bolehCoba(KINI, KINI - JAM, KINI, false));
        assertTrue("jam HP dimundurkan", PushAturan.bolehCoba(KINI, KINI + 90 * HARI, KINI + 90 * HARI, false));
    }

    @Test
    public void sidikSesiBerbedaPerTokenDanTidakMemuatTokennya() {
        String a = PushAturan.sidik("0123456789abcdef0123456789abcdef");
        assertEquals(24, a.length());
        assertEquals(a, PushAturan.sidik("0123456789abcdef0123456789abcdef"));
        assertNotEquals(a, PushAturan.sidik("0123456789abcdef0123456789abcdee"));
        assertFalse("0123456789abcdef0123456789abcdef".contains(a));
        assertEquals("", PushAturan.sidik(""));
        assertEquals("", PushAturan.sidik(null));
    }

    @Test
    public void jedaPerjalananPush() {
        assertEquals(1_234, PushAturan.jeda(KINI, KINI + 1_234));
        assertEquals("jam HP sedikit tertinggal", 0, PushAturan.jeda(KINI, KINI - 3_000));
        assertEquals("jam HP salah", -1, PushAturan.jeda(KINI, KINI - JAM));
        assertEquals("tanpa waktu kirim", -1, PushAturan.jeda(0, KINI));
    }

    @Test
    public void pesanYangSamaHanyaDitampilkanSekali() {
        String d = PushAturan.tandaiTampil(null, "ntf_1", 3);
        d = PushAturan.tandaiTampil(d, "ntf_2", 3);
        assertEquals("ntf_1 ntf_2", d);
        assertTrue(PushAturan.sudahTampil(d, "ntf_1"));
        assertFalse(PushAturan.sudahTampil(d, "ntf_"));
        assertFalse(PushAturan.sudahTampil(d, "ntf_3"));
        assertFalse(PushAturan.sudahTampil(d, ""));
        assertFalse(PushAturan.sudahTampil(null, "ntf_1"));
        assertEquals(d, PushAturan.tandaiTampil(d, "ntf_2", 3)); // sudah ada
        assertEquals(d, PushAturan.tandaiTampil(d, "", 3));
        d = PushAturan.tandaiTampil(PushAturan.tandaiTampil(d, "ntf_3", 3), "ntf_4", 3);
        assertEquals("ntf_2 ntf_3 ntf_4", d);
    }

    @Test
    public void pesanDiserahkanKeHalamanSebagaiJavaScriptYangSah() {
        String js = PushAturan.jsTiba("[{\"judul\":\"baris\u2028baru\u2029\"}]", "usr_1", KINI);
        assertTrue(js.contains("\"baris\\u2028baru\\u2029\""));
        assertFalse(js.contains("\u2028"));
        assertTrue(js.contains("Date.now()>" + KINI));
        assertTrue(js.endsWith("}],'usr_1')") || js.endsWith("}]\n,'usr_1')"));
        // Id pengguna yang aneh tidak pernah disisipkan ke dalam kode.
        assertTrue(PushAturan.jsTiba("[]", "x');alert(1)//", KINI).endsWith("([],'')"));
        assertTrue(PushAturan.jsTiba("[]", null, KINI).endsWith("([],'')"));
    }

    @Test
    public void halamanLmsMengenalFungsiYangDipanggilAplikasi() throws IOException {
        String halaman = new String(Files.readAllBytes(Paths.get("../../src/App.html")), StandardCharsets.UTF_8);
        for (String x : new String[] {"function notifTiba(item, uid, tampil)", "function cekNotif(paksa)", "'nura_lms_token'", "'nura_lms_habis'", "aksi: 'push'", "aksi: 'uji-push'"}) {
            assertTrue(x, halaman.contains(x));
        }
    }
}
