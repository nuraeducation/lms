package id.nuraeducation.lms;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class TautanTest {

    private final Tautan t = new Tautan("https://nuraeducation.github.io/lms/", "");

    private void cek(Tautan.Tujuan harapan, String url) {
        assertEquals(url, harapan, t.tentukan(url));
    }

    @Test
    public void halamanLmsDibukaDiDalamAplikasi() {
        cek(Tautan.Tujuan.DALAM, "https://nuraeducation.github.io/lms/");
        cek(Tautan.Tujuan.DALAM, "https://nuraeducation.github.io/lms");
        cek(Tautan.Tujuan.DALAM, "https://nuraeducation.github.io/lms/#materi");
        cek(Tautan.Tujuan.DALAM, "https://nuraeducation.github.io/lms/index.html?x=1");
        cek(Tautan.Tujuan.DALAM, "https://NuraEducation.GitHub.io/lms/");
        cek(Tautan.Tujuan.DALAM, "https://nuraeducation.github.io:443/lms/");
    }

    @Test
    public void tautanLuarDibukaDiAplikasiLain() {
        cek(Tautan.Tujuan.LUAR, "https://drive.google.com/file/d/abc/view");
        cek(Tautan.Tujuan.LUAR, "https://drive.google.com/uc?export=download&id=abc");
        cek(Tautan.Tujuan.LUAR, "https://www.youtube.com/watch?v=abc");
        cek(Tautan.Tujuan.LUAR, "https://docs.google.com/spreadsheets/d/abc");
        cek(Tautan.Tujuan.LUAR, "https://fonnte.com");
        cek(Tautan.Tujuan.LUAR, "http://nuraeducation.github.io/lms/");
        cek(Tautan.Tujuan.LUAR, "mailto:admin@contoh.id");
        cek(Tautan.Tujuan.LUAR, "tel:081234567890");
        cek(Tautan.Tujuan.LUAR, "https://wa.me/6281234567890");
        cek(Tautan.Tujuan.LUAR, "https://contoh.com/ada spasi");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/lms/ada spasi");
    }

    @Test
    public void situsLainDiHostYangSamaTidakDibukaDiDalam() {
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/lain/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/lmsx/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/lms/../lain/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io/lms/%2e%2e/lain/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io:8443/lms/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io@contoh.com/lms/");
        cek(Tautan.Tujuan.LUAR, "https://nuraeducation.github.io.contoh.com/lms/");
    }

    @Test
    public void tautanPengaturanHp() {
        cek(Tautan.Tujuan.HP, "nurahp://latar");
        cek(Tautan.Tujuan.HP, "NURAHP://coba");
    }

    @Test
    public void skemaBerbahayaAtauTakDikenalDiabaikan() {
        cek(Tautan.Tujuan.ABAIKAN, "javascript:alert(1)");
        cek(Tautan.Tujuan.ABAIKAN, "intent://scan/#Intent;scheme=zxing;end");
        cek(Tautan.Tujuan.ABAIKAN, "file:///sdcard/a.txt");
        cek(Tautan.Tujuan.ABAIKAN, "content://com.android.contacts/contacts");
        cek(Tautan.Tujuan.ABAIKAN, "data:text/html,<b>x</b>");
        cek(Tautan.Tujuan.ABAIKAN, "bukan url sama sekali");
        cek(Tautan.Tujuan.ABAIKAN, null);
    }

    @Test
    public void domainSendiriDanAlamatAkar() {
        Tautan d = new Tautan("https://lms.nuraeducation.id/", "nuraeducation.github.io, ");
        assertEquals(Tautan.Tujuan.DALAM, d.tentukan("https://lms.nuraeducation.id/"));
        assertEquals(Tautan.Tujuan.DALAM, d.tentukan("https://lms.nuraeducation.id/apa/saja"));
        assertEquals(Tautan.Tujuan.DALAM, d.tentukan("https://nuraeducation.github.io/lms/"));
        assertEquals(Tautan.Tujuan.LUAR, d.tentukan("https://nuraeducation.id/"));
    }
}
