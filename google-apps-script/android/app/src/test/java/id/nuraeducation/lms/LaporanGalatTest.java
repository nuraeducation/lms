package id.nuraeducation.lms;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LaporanGalatTest {

    @Test
    public void laporanBerisiWaktuPerangkatJenisGalatDanPenyebab() {
        Throwable sebab = new IllegalStateException("Failed to load WebView provider: No WebView installed");
        Throwable e = new RuntimeException("Binary XML file line #9: Error inflating class android.webkit.WebView", sebab);
        // 1 Januari 2026 00:00 UTC = 07:00 WIB
        String r = LaporanGalat.susun("Android 15 (API 35) · Xiaomi X", "main", e, 1767225600000L);
        assertTrue(r, r.startsWith("1 Jan 2026 07:00 WIB · main\n"));
        assertTrue(r, r.contains("Android 15 (API 35) · Xiaomi X\n"));
        assertTrue(r, r.contains("java.lang.RuntimeException: Binary XML file line #9: Error inflating class android.webkit.WebView"));
        assertTrue(r, r.contains("Penyebab: java.lang.IllegalStateException: Failed to load WebView provider"));
        assertTrue(r, r.contains("  di id.nuraeducation.lms.LaporanGalatTest"));
    }

    @Test
    public void laporanTetapRingkas() {
        Throwable e = new RuntimeException("x");
        for (int i = 0; i < 20; i++) e = new RuntimeException("lapis " + i, e);
        String jejak = LaporanGalat.jejak(e, LaporanGalat.MAKS_BARIS);
        assertTrue(jejak.split("\n").length <= LaporanGalat.MAKS_BARIS);
        String panjang = LaporanGalat.susun("", "", new RuntimeException(new String(new char[20000]).replace('\0', 'a')), 0);
        assertTrue(panjang.length() <= LaporanGalat.MAKS_HURUF);
    }

    @Test
    public void galatTanpaPesanAtauKosong() {
        assertEquals("java.lang.NullPointerException", LaporanGalat.ringkas(new NullPointerException()));
        assertEquals("(tanpa keterangan)", LaporanGalat.jejak(null, 5));
        assertFalse(LaporanGalat.ringkas(new RuntimeException("a\nb")).contains("\n"));
    }
}
