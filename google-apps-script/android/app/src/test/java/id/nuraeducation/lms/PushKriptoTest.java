package id.nuraeducation.lms;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.util.Arrays;
import java.util.Base64;

public class PushKriptoTest {

    // RFC 8291 bagian 5 (contoh lengkap): kunci penerima, rahasia autentikasi, dan isi push.
    private static final String PRIVAT = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94";
    private static final String PUBLIK = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String RAHASIA = "BTBZMqHH6r4Tts7J_aSIgg";
    private static final String ISI_RFC = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A"
            + "_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";
    // Isi push yang dibuat server LMS (pushEnkripsi_ di src/19_PushEnkripsi.js) untuk kunci yang sama.
    private static final String ISI_SERVER = "AAECAwQFBgcICQoLDA0ODwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A9NTdKdhIro"
            + "86iU1e6R7W82j5JNAyuRV8v1Av-1fAzJfhXvgTIEsngwO2P1QzKCQY9sGmXYa1aEfEbYaM7mYwze7eK5c-ekFx3bAJCVampTyFls6yZA-u-X0mnj6Au4FAEoT-Ahc-r4qyvazc-1UwyBhvSs194in0MHoM"
            + "-ChqjHen7c1CSOCrUaYKTI_S-PdGnsaSF9x0D6ccWhEG3C_Yd5id_pNqSFCKMbH-zgew4j";
    private static final String TEKS_SERVER = "{\"v\":1,\"u\":\"usr_1\",\"w\":1798000000000,\"item\":[{\"id\":\"ntf_1\",\"judul\":\"🔔 Les Matematika — pukul 15.00\","
            + "\"pesan\":\"Ruang “A1”\\nJangan terlambat ya 😊\"}]}";

    private static PushKripto.Kunci kunciRfc() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec kurva = ((ECPublicKey) g.generateKeyPair().getPublic()).getParams();
        BigInteger s = new BigInteger(1, Base64.getUrlDecoder().decode(PRIVAT));
        byte[] pkcs8 = KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(s, kurva)).getEncoded();
        return new PushKripto.Kunci(PushKripto.b64(pkcs8), PUBLIK, RAHASIA);
    }

    private static String buka(byte[] isi, PushKripto.Kunci k) throws GeneralSecurityException {
        return new String(PushKripto.buka(isi, k), StandardCharsets.UTF_8);
    }

    private static void ditolak(String nama, byte[] isi, PushKripto.Kunci k) {
        try {
            PushKripto.buka(isi, k);
        } catch (GeneralSecurityException e) {
            return;
        }
        fail(nama + ": seharusnya ditolak");
    }

    @Test
    public void contohRfc8291() throws GeneralSecurityException {
        assertEquals("When I grow up, I want to be a watermelon", buka(PushKripto.dariB64(ISI_RFC), kunciRfc()));
    }

    @Test
    public void isiDariServerLms() throws GeneralSecurityException {
        assertEquals(TEKS_SERVER, buka(PushKripto.dariB64(ISI_SERVER), kunciRfc()));
    }

    @Test
    public void isiYangRusakAtauUntukHpLainDitolak() throws GeneralSecurityException {
        PushKripto.Kunci k = kunciRfc();
        byte[] sah = PushKripto.dariB64(ISI_RFC);
        for (int i = 0; i < sah.length; i++) { // garam, ukuran rekaman, kunci server, isi, maupun tandanya
            if (i >= 16 && i < 20) continue; // ukuran rekaman yang lebih besar tetap sah
            byte[] b = sah.clone();
            b[i] ^= 0x40;
            ditolak("bita " + i, b, k);
        }
        for (int n : new int[] {0, 1, 20, 86, 102}) ditolak("panjang " + n, Arrays.copyOf(sah, n), k);
        ditolak("null", null, k);
        ditolak("kunci HP lain", sah, PushKripto.buat());
        ditolak("rahasia lain", sah, new PushKripto.Kunci(k.privat, k.publik, "AAAAAAAAAAAAAAAAAAAAAA"));
        byte[] nol = sah.clone(); // titik (0,0) tidak terletak di kurva
        Arrays.fill(nol, 22, 86, (byte) 0);
        ditolak("titik di luar kurva", nol, k);
    }

    @Test
    public void kunciBaruSahDanSelaluBerbeda() throws GeneralSecurityException {
        PushKripto.Kunci a = PushKripto.buat();
        PushKripto.Kunci b = PushKripto.buat();
        assertNotEquals(a.publik, b.publik);
        assertNotEquals(a.privat, b.privat);
        assertNotEquals(a.rahasia, b.rahasia);
        byte[] titik = Base64.getUrlDecoder().decode(a.publik);
        assertEquals(65, titik.length);
        assertEquals(4, titik[0]);
        assertEquals(16, Base64.getUrlDecoder().decode(a.rahasia).length);
    }

    @Test
    public void titikDitulis32BitaPerKoordinat() {
        byte[] b = PushKripto.titik(new ECPoint(BigInteger.valueOf(5), BigInteger.ONE.shiftLeft(255).add(BigInteger.TEN)));
        assertEquals(65, b.length);
        assertEquals(4, b[0]);
        assertEquals(0, b[1]);
        assertEquals(5, b[32]);
        assertEquals((byte) 0x80, b[33]);
        assertEquals(10, b[64]);
    }

    @Test
    public void base64UrlSamaDenganJava() {
        byte[] b = new byte[70];
        for (int i = 0; i < b.length; i++) b[i] = (byte) (i * 37 + 200);
        for (int n = 0; n <= b.length; n++) {
            byte[] x = Arrays.copyOf(b, n);
            String s = Base64.getUrlEncoder().withoutPadding().encodeToString(x);
            assertEquals(s, PushKripto.b64(x));
            assertArrayEquals(x, PushKripto.dariB64(s));
        }
        for (String rusak : new String[] {"A", "AB=", "a+b/", "ab cd"}) {
            try {
                PushKripto.dariB64(rusak);
                fail(rusak);
            } catch (IllegalArgumentException e) {
                assertTrue(true);
            }
        }
    }
}
