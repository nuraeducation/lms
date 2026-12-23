/**
 * Enkripsi isi notifikasi push (RFC 8291, pengodean aes128gcm RFC 8188).
 *
 * Isi pesan ikut di dalam push agar perangkat menampilkannya seketika, tanpa bertanya lagi ke server. Isinya
 * dienkripsi dengan kunci milik perangkat penerima (p256dh & auth dari langganannya); layanan push (Apple, Google,
 * Mozilla, Microsoft) hanya meneruskan data acak yang tidak dapat mereka baca.
 *
 * Apps Script tidak menyediakan ECDH, HKDF, maupun AES-GCM. Semuanya dihitung dengan JavaScript biasa, tanpa memanggil
 * layanan Utilities berulang kali, sehingga mengirim ke ratusan perangkat tetap cepat. Semua bita di sini 0..255.
 */

var PUSH_ISI = {
  REKAMAN: 4096, // ukuran rekaman (rs) RFC 8188; layanan push menolak badan lebih dari 4096 bita
  MAKS_BITA: 3000, // isi sebelum dienkripsi
  B: '5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b', // tetapan b kurva P-256
  sha: [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ],
  aes: null,
};

// ---------------------------------------------------------------------------
// Teks & SHA-256
// ---------------------------------------------------------------------------

/** Teks → bita UTF-8 (emoji yang terpotong separuh menjadi U+FFFD). */
function pushUtf8_(teks) {
  var s = String(teks);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdfff) {
      var d = c < 0xdc00 ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      } else {
        c = 0xfffd;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** SHA-256 dari bita. */
function pushSha256Bita_(b) {
  var K = PUSH_ISI.sha;
  var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  var n = b.length;
  var blok = Math.ceil((n + 9) / 64);
  var w = [];
  for (var i = 0; i < blok; i++) {
    for (var j = 0; j < 16; j++) {
      var v = 0;
      for (var p = i * 64 + j * 4, k = 0; k < 4; k++, p++) v = (v << 8) | (p < n ? b[p] & 255 : p === n ? 128 : 0);
      w[j] = v;
    }
    if (i === blok - 1) {
      w[14] = Math.floor(n / 0x20000000);
      w[15] = (n * 8) | 0;
    }
    for (j = 16; j < 64; j++) {
      var x = w[j - 15];
      var y = w[j - 2];
      var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
    }
    var h = H.slice();
    for (j = 0; j < 64; j++) {
      var e = h[4];
      var a = h[0];
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var t1 = (h[7] + S1 + ((e & h[5]) ^ (~e & h[6])) + K[j] + w[j]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var t2 = (S0 + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]))) | 0;
      h = [(t1 + t2) | 0, a, h[1], h[2], (h[3] + t1) | 0, e, h[5], h[6]];
    }
    for (j = 0; j < 8; j++) H[j] = (H[j] + h[j]) | 0;
  }
  return pushDariKata_(H);
}

/** Kata 32-bit → bita (big-endian). */
function pushDariKata_(kata) {
  var out = [];
  for (var i = 0; i < kata.length; i++) out.push((kata[i] >>> 24) & 255, (kata[i] >>> 16) & 255, (kata[i] >>> 8) & 255, kata[i] & 255);
  return out;
}

function pushKeKata_(b, awal) {
  return [0, 4, 8, 12].map(function (o) { return (b[awal + o] << 24) | (b[awal + o + 1] << 16) | (b[awal + o + 2] << 8) | b[awal + o + 3]; });
}

/** HMAC-SHA-256 (RFC 2104). */
function pushHmacBita_(kunci, data) {
  var k = kunci.length > 64 ? pushSha256Bita_(kunci) : kunci;
  var dalam = [];
  var luar = [];
  for (var i = 0; i < 64; i++) {
    dalam.push((k[i] || 0) ^ 0x36);
    luar.push((k[i] || 0) ^ 0x5c);
  }
  return pushSha256Bita_(luar.concat(pushSha256Bita_(dalam.concat(data))));
}

/** HKDF-SHA-256 (RFC 5869) dengan keluaran paling panjang 32 bita. */
function pushHkdf_(garam, ikm, info, panjang) {
  return pushHmacBita_(pushHmacBita_(garam, ikm), info.concat([1])).slice(0, panjang);
}

/** Bita acak: beberapa UUID acak (SecureRandom) diperas dengan SHA-256. */
function pushAcak_(panjang) {
  var benih = pushSha256Bita_(pushUtf8_([Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Date.now(), Math.random()].join('|')));
  var out = [];
  for (var i = 0; out.length < panjang; i++) out = out.concat(pushHmacBita_(benih, [i & 255, (i >> 8) & 255]));
  return out.slice(0, panjang);
}

// ---------------------------------------------------------------------------
// AES-128-GCM (NIST SP 800-38D)
// ---------------------------------------------------------------------------

/** Tabel S-box dan tabel putaran AES, dihitung sekali per eksekusi. */
function pushAesTabel_() {
  if (PUSH_ISI.aes) return PUSH_ISI.aes;
  var kali2 = function (x) { return ((x << 1) ^ (x & 128 ? 0x11b : 0)) & 255; };
  var S = [];
  var T = [];
  // p menelusuri semua bilangan bukan nol (dikali 3), q kebalikannya (dibagi 3): q = invers p di GF(2^8).
  var p = 1;
  var q = 1;
  do {
    p = p ^ kali2(p);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 255;
    if (q & 128) q ^= 9;
    var r = q ^ (q << 1) ^ (q << 2) ^ (q << 3) ^ (q << 4);
    S[p] = ((r ^ (r >> 8)) & 255) ^ 0x63;
  } while (p !== 1);
  S[0] = 0x63;
  for (var i = 0; i < 256; i++) {
    var s = S[i];
    var s2 = kali2(s);
    T[i] = (s2 << 24) | (s << 16) | (s << 8) | (s2 ^ s);
  }
  PUSH_ISI.aes = { S: S, T: T };
  return PUSH_ISI.aes;
}

/** Kunci putaran AES-128 (44 kata). */
function pushAesKunci_(kunci) {
  var S = pushAesTabel_().S;
  var w = pushKeKata_(kunci, 0);
  var rcon = 1;
  for (var i = 4; i < 44; i++) {
    var t = w[i - 1];
    if (i % 4 === 0) {
      t = (S[(t >>> 16) & 255] << 24) | (S[(t >>> 8) & 255] << 16) | (S[t & 255] << 8) | S[(t >>> 24) & 255];
      t ^= rcon << 24;
      rcon = ((rcon << 1) ^ (rcon & 128 ? 0x11b : 0)) & 255;
    }
    w[i] = w[i - 4] ^ t;
  }
  return w;
}

/** Enkripsi satu blok AES-128: [4 kata] → [4 kata]. */
function pushAesBlok_(w, masuk) {
  var tab = pushAesTabel_();
  var S = tab.S;
  var T = tab.T;
  var putar = function (x, n) { return (x >>> n) | (x << (32 - n)); };
  var a = [masuk[0] ^ w[0], masuk[1] ^ w[1], masuk[2] ^ w[2], masuk[3] ^ w[3]];
  for (var r = 1; r < 10; r++) {
    var b = [];
    for (var i = 0; i < 4; i++) {
      b[i] = T[(a[i] >>> 24) & 255] ^ putar(T[(a[(i + 1) & 3] >>> 16) & 255], 8) ^ putar(T[(a[(i + 2) & 3] >>> 8) & 255], 16) ^ putar(T[a[(i + 3) & 3] & 255], 24) ^ w[r * 4 + i];
    }
    a = b;
  }
  return [0, 1, 2, 3].map(function (i) {
    return ((S[(a[i] >>> 24) & 255] << 24) | (S[(a[(i + 1) & 3] >>> 16) & 255] << 16) | (S[(a[(i + 2) & 3] >>> 8) & 255] << 8) | S[a[(i + 3) & 3] & 255]) ^ w[40 + i];
  });
}

/** AES-128-GCM tanpa data tambahan: kunci 16 bita, nonce 12 bita. Hasil: isi terenkripsi diikuti tanda pengaman 16 bita. */
function pushAesGcm_(kunci, nonce, isi) {
  var w = pushAesKunci_(kunci);
  // Kelipatan H·x^i untuk perkalian GHASH di GF(2^128).
  var V = [pushAesBlok_(w, [0, 0, 0, 0])];
  for (var i = 1; i < 128; i++) {
    var v = V[i - 1];
    V[i] = [(v[0] >>> 1) ^ (v[3] & 1 ? 0xe1000000 : 0), (v[1] >>> 1) | (v[0] << 31), (v[2] >>> 1) | (v[1] << 31), (v[3] >>> 1) | (v[2] << 31)];
  }
  var X = [0, 0, 0, 0];
  var serap = function (blok) {
    var Z = [0, 0, 0, 0];
    for (var i = 0; i < 128; i++) {
      if (((X[i >> 5] ^ blok[i >> 5]) >>> (31 - (i & 31))) & 1) {
        Z[0] ^= V[i][0];
        Z[1] ^= V[i][1];
        Z[2] ^= V[i][2];
        Z[3] ^= V[i][3];
      }
    }
    X = Z;
  };
  var n = pushKeKata_(nonce.concat([0, 0, 0, 1]), 0);
  var out = [];
  for (var p = 0; p < isi.length; p += 16) {
    var arus = pushDariKata_(pushAesBlok_(w, [n[0], n[1], n[2], p / 16 + 2]));
    var c = [];
    for (var j = 0; j < 16; j++) c.push(p + j < isi.length ? isi[p + j] ^ arus[j] : 0);
    serap(pushKeKata_(c, 0));
    out = out.concat(c.slice(0, Math.min(16, isi.length - p)));
  }
  serap([0, 0, Math.floor(isi.length / 0x20000000), (isi.length * 8) | 0]);
  var tutup = pushAesBlok_(w, n);
  return out.concat(pushDariKata_([X[0] ^ tutup[0], X[1] ^ tutup[1], X[2] ^ tutup[2], X[3] ^ tutup[3]]));
}

// ---------------------------------------------------------------------------
// Kunci perangkat & enkripsi RFC 8291
// ---------------------------------------------------------------------------

/** Kunci publik perangkat (p256dh) yang sah: {x, y, bita}; null bila bukan titik pada kurva P-256. */
function pushTitik_(p256dh) {
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh)) return null;
  var b = pushDariB64_(p256dh);
  if (b.length !== 65 || b[0] !== 4) return null;
  var c = pushKurva_();
  var x = pushDariBytes_(b.slice(1, 33));
  var y = pushDariBytes_(b.slice(33));
  if (x >= c.p || y >= c.p) return null;
  var kanan = (((x * x) % c.p) * x + (c.p - c.tiga) * x + BigInt('0x' + PUSH_ISI.B)) % c.p;
  return (y * y) % c.p === kanan ? { x: x, y: y, bita: b } : null;
}

/** Rahasia autentikasi perangkat (auth): 16 bita; null bila tidak sah. */
function pushRahasia_(auth) {
  if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  var b = pushDariB64_(auth);
  return b.length === 16 ? b : null;
}

/**
 * Enkripsi teks untuk satu perangkat. sementara = pasangan kunci sekali pakai {d (hex), pub (base64url)};
 * garam (opsional, untuk pengujian) = 16 bita. Hasil: badan push siap kirim (bita).
 */
function pushEnkripsi_(teks, p256dh, auth, sementara, garam) {
  var titik = pushTitik_(p256dh);
  var rahasia = pushRahasia_(auth);
  if (!titik || !rahasia) throw new Error('Kunci perangkat tidak sah.');
  var isi = pushUtf8_(teks);
  if (isi.length > PUSH_ISI.MAKS_BITA) throw new Error('Isi push terlalu panjang.');
  garam = garam || pushAcak_(16);
  var publik = pushDariB64_(sementara.pub);
  var bersama = pushKeBytes_(pushKali_(BigInt('0x' + sementara.d), titik).x, 32);
  var ikm = pushHkdf_(rahasia, bersama, pushUtf8_('WebPush: info\u0000').concat(titik.bita, publik), 32);
  var kunci = pushHkdf_(garam, ikm, pushUtf8_('Content-Encoding: aes128gcm\u0000'), 16);
  var nonce = pushHkdf_(garam, ikm, pushUtf8_('Content-Encoding: nonce\u0000'), 12);
  var rs = PUSH_ISI.REKAMAN;
  // Rekaman terakhir ditutup dengan bita pembatas 2.
  return garam.concat([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, publik.length], publik, pushAesGcm_(kunci, nonce, isi.concat([2])));
}
