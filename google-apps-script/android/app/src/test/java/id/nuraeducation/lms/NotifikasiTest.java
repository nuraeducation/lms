package id.nuraeducation.lms;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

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
}
