package id.nuraeducation.lms;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Isi push terenkripsi (RFC 8291, pengodean "aes128gcm" RFC 8188): pesan dienkripsi server LMS khusus untuk HP ini
 * (src/19_PushEnkripsi.js), sehingga layanan push yang meneruskannya tidak dapat membacanya. Kunci privatnya dibuat di
 * HP ini dan hanya tersimpan di penyimpanan pribadi aplikasi. Tanpa API Android agar dapat diuji di JVM
 * (lihat PushKriptoTest).
 */
final class PushKripto {

    /** Kunci enkripsi HP ini, semuanya base64url: kunci privat (PKCS#8), titik publik 65 bita (p256dh), rahasia 16 bita (auth). */
    static final class Kunci {
        final String privat;
        final String publik;
        final String rahasia;

        Kunci(String privat, String publik, String rahasia) {
            this.privat = privat;
            this.publik = publik;
            this.rahasia = rahasia;
        }
    }

    private static final int PANJANG_TITIK = 65;
    private static final int PANJANG_TANDA = 16; // tanda autentikasi AES-GCM
    private static final int PANJANG_KEPALA = 16 + 4 + 1 + PANJANG_TITIK; // garam, ukuran rekaman, panjang & kunci publik server

    private PushKripto() {}

    /** Pasangan kunci P-256 dan rahasia autentikasi baru. */
    static Kunci buat() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair p = g.generateKeyPair();
        byte[] rahasia = new byte[16];
        new SecureRandom().nextBytes(rahasia);
        return new Kunci(b64(p.getPrivate().getEncoded()), b64(titik(((ECPublicKey) p.getPublic()).getW())), b64(rahasia));
    }

    /**
     * Buka isi push. Galat bila bukan untuk kunci ini, rusak, atau diubah di perjalanan.
     * @param isi badan push apa adanya (kepala aes128gcm + satu rekaman)
     */
    static byte[] buka(byte[] isi, Kunci k) throws GeneralSecurityException {
        if (isi == null || isi.length < PANJANG_KEPALA + PANJANG_TANDA + 1) throw new GeneralSecurityException("Isi push terlalu pendek");
        if ((isi[20] & 0xff) != PANJANG_TITIK) throw new GeneralSecurityException("Kepala isi push tidak dikenal");
        long rekaman = ((isi[16] & 0xffL) << 24) | ((isi[17] & 0xffL) << 16) | ((isi[18] & 0xffL) << 8) | (isi[19] & 0xffL);
        if (isi.length - PANJANG_KEPALA > rekaman) throw new GeneralSecurityException("Isi push lebih dari satu rekaman");
        byte[] garam = Arrays.copyOfRange(isi, 0, 16);
        byte[] titikServer = Arrays.copyOfRange(isi, 21, PANJANG_KEPALA);

        ECPrivateKey privat = (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(dariB64(k.privat)));
        KeyAgreement setuju = KeyAgreement.getInstance("ECDH");
        setuju.init(privat);
        setuju.doPhase(KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(dariTitik(titikServer, privat.getParams()), privat.getParams())), true);

        byte[] prkKunci = hmac(dariB64(k.rahasia), setuju.generateSecret());
        byte[] ikm = hmac(prkKunci, sambung(ascii("WebPush: info"), new byte[] {0}, dariB64(k.publik), titikServer, new byte[] {1}));
        byte[] prk = hmac(garam, ikm);
        byte[] kunciIsi = Arrays.copyOf(hmac(prk, sambung(ascii("Content-Encoding: aes128gcm"), new byte[] {0, 1})), 16);
        byte[] nonce = Arrays.copyOf(hmac(prk, sambung(ascii("Content-Encoding: nonce"), new byte[] {0, 1})), 12);

        Cipher sandi = Cipher.getInstance("AES/GCM/NoPadding");
        sandi.init(Cipher.DECRYPT_MODE, new SecretKeySpec(kunciIsi, "AES"), new GCMParameterSpec(8 * PANJANG_TANDA, nonce));
        byte[] polos = sandi.doFinal(isi, PANJANG_KEPALA, isi.length - PANJANG_KEPALA);
        int akhir = polos.length - 1;
        while (akhir >= 0 && polos[akhir] == 0) akhir--; // bantalan nol
        if (akhir < 0 || polos[akhir] != 2) throw new GeneralSecurityException("Pembatas isi push tidak ada");
        return Arrays.copyOf(polos, akhir);
    }

    // ------------------------------------------------------------------ Kurva P-256

    /** Titik tak terkompresi: 0x04, X (32 bita), Y (32 bita). */
    static byte[] titik(ECPoint w) {
        byte[] b = new byte[PANJANG_TITIK];
        b[0] = 4;
        salin(w.getAffineX(), b, 1);
        salin(w.getAffineY(), b, 33);
        return b;
    }

    private static void salin(BigInteger v, byte[] tujuan, int mulai) {
        byte[] b = v.toByteArray(); // bisa berawalan 0 (tanda) atau lebih pendek dari 32 bita
        int ambil = Math.min(32, b.length);
        System.arraycopy(b, b.length - ambil, tujuan, mulai + 32 - ambil, ambil);
    }

    /** Titik dari kepala push; ditolak bila tidak terletak di kurva. */
    private static ECPoint dariTitik(byte[] b, ECParameterSpec kurva) throws GeneralSecurityException {
        if (b.length != PANJANG_TITIK || b[0] != 4) throw new GeneralSecurityException("Kunci publik push tidak dikenal");
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(b, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(b, 33, 65));
        BigInteger p = ((ECFieldFp) kurva.getCurve().getField()).getP();
        BigInteger kanan = x.pow(3).add(kurva.getCurve().getA().multiply(x)).add(kurva.getCurve().getB()).mod(p);
        if (x.compareTo(p) >= 0 || y.compareTo(p) >= 0 || !y.multiply(y).mod(p).equals(kanan)) {
            throw new GeneralSecurityException("Kunci publik push tidak sah");
        }
        return new ECPoint(x, y);
    }

    // ------------------------------------------------------------------ Alat bantu

    private static byte[] hmac(byte[] kunci, byte[] data) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(kunci, "HmacSHA256"));
        return m.doFinal(data);
    }

    private static byte[] ascii(String s) {
        return s.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] sambung(byte[]... bagian) {
        int n = 0;
        for (byte[] b : bagian) n += b.length;
        byte[] hasil = new byte[n];
        int i = 0;
        for (byte[] b : bagian) {
            System.arraycopy(b, 0, hasil, i, b.length);
            i += b.length;
        }
        return hasil;
    }

    private static final String ABJAD = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    /** Base64url tanpa "=" (java.util.Base64 baru ada di Android 8). */
    static String b64(byte[] b) {
        StringBuilder s = new StringBuilder((b.length * 4 + 2) / 3);
        for (int i = 0; i < b.length; i += 3) {
            int sisa = b.length - i;
            int n = ((b[i] & 0xff) << 16) | (sisa > 1 ? (b[i + 1] & 0xff) << 8 : 0) | (sisa > 2 ? b[i + 2] & 0xff : 0);
            s.append(ABJAD.charAt(n >> 18)).append(ABJAD.charAt((n >> 12) & 63));
            if (sisa > 1) s.append(ABJAD.charAt((n >> 6) & 63));
            if (sisa > 2) s.append(ABJAD.charAt(n & 63));
        }
        return s.toString();
    }

    static byte[] dariB64(String s) {
        String t = s == null ? "" : s;
        if (t.length() % 4 == 1) throw new IllegalArgumentException("Base64url tidak sah");
        byte[] hasil = new byte[t.length() * 3 / 4];
        int tampung = 0;
        int bit = 0;
        int n = 0;
        for (int i = 0; i < t.length(); i++) {
            int v = ABJAD.indexOf(t.charAt(i));
            if (v < 0) throw new IllegalArgumentException("Base64url tidak sah");
            tampung = (tampung << 6) | v;
            bit += 6;
            if (bit >= 8) {
                bit -= 8;
                hasil[n++] = (byte) (tampung >> bit);
                tampung &= (1 << bit) - 1;
            }
        }
        return hasil;
    }
}
