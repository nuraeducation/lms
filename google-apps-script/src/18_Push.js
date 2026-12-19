/**
 * Notifikasi push (Web Push, RFC 8030 & RFC 8292) untuk LMS yang dipasang di Layar Utama iPhone/iPad
 * (iOS/iPadOS 16.4 atau lebih baru), serta Chrome, Edge, dan Firefox di komputer & Android. Pemberitahuan muncul
 * walaupun LMS sedang ditutup. Aplikasi Android (WebView) tetap memakai pemeriksaan latar belakangnya sendiri.
 *
 * Cara kerja ("ketukan" tanpa isi):
 *   1. Halaman versi GitHub Pages meminta izin notifikasi, berlangganan ke layanan push browser (Apple, Google,
 *      Mozilla, Microsoft) dengan kunci publik VAPID server ini, lalu mendaftarkan alamat langganannya (push.daftar).
 *   2. Setiap kali notifikasi baru dibuat (pesan trainer/admin, kabar jadwal, materi, PTS, pengingat les), server
 *      mengirim push KOSONG ke perangkat penerimanya. Isi pesan tidak pernah melewati layanan push.
 *   3. Service worker di perangkat bangun, mengambil isi notifikasi terbaru lewat notif.ringkas (sama seperti
 *      aplikasi Android), lalu menampilkannya.
 *
 * Push kosong tidak perlu dienkripsi (RFC 8291); cukup tanda tangan VAPID berupa JWT ES256 (ECDSA P-256 + SHA-256).
 * Apps Script tidak menyediakan ECDSA, jadi kurva P-256 dihitung di sini dengan BigInt (runtime V8), dengan nonce
 * deterministik RFC 6979 (HMAC-SHA256 dari Utilities). Pasangan kunci dibuat sekali dan disimpan di Script
 * Properties (PUSH_VAPID), tidak pernah di Spreadsheet maupun di repositori.
 */

var PUSH = {
  PROP_KUNCI: 'PUSH_VAPID',
  PROP_ADA: 'PUSH_ADA', // '1' setelah langganan pertama (tab LanggananPush sudah ada)
  PROP_KONTAK: 'PUSH_KONTAK', // alamat situs LMS (https://…), dipakai sebagai kontak (sub) JWT
  PROP_JADWAL: 'PUSH_JADWAL_TERAKHIR', // notifikasi terjadwal yang tampil sampai waktu ini sudah dikirimi push
  TTL_DETIK: 86400,
  JWT_DETIK: 3600, // masa berlaku JWT (Apple menolak lebih dari 24 jam)
  CACHE_JWT_DETIK: 1800,
  MAKS_PER_PENGGUNA: 10,
  MAKS_GAGAL: 5, // galat tetap (400/401/403) berturut-turut sebelum langganan dihapus
  JEDA_UJI_DETIK: 10,
  MAKS_TUNDA_UJI: 10,
  JENDELA_JADWAL_MENIT: 30,
  // Hanya layanan push resmi browser, agar server tidak dapat dipakai mengirim permintaan ke alamat sembarang.
  POLA_ALAMAT: /^https:\/\/(?:web\.push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9._~:\/?#@!$&'()*+,;=%-]{8,1000}$/,
  antre: [], // notifikasi yang dibuat pada eksekusi ini; push dikirim setelah kunci tulis dilepas
  kurva: null,
};

// ---------------------------------------------------------------------------
// Kurva P-256 (secp256r1) dengan BigInt
// ---------------------------------------------------------------------------

function pushKurva_() {
  if (PUSH.kurva) return PUSH.kurva;
  if (typeof BigInt !== 'function') gagal_('Server Apps Script ini belum mendukung notifikasi push (perlu runtime V8).');
  var h = function (s) { return BigInt('0x' + s); };
  PUSH.kurva = {
    p: h('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: h('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    G: { x: h('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), y: h('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5') },
    nol: BigInt(0),
    satu: BigInt(1),
    dua: BigInt(2),
    tiga: BigInt(3),
    empat: BigInt(4),
    delapan: BigInt(8),
  };
  return PUSH.kurva;
}

function pushMod_(a, m) {
  var r = a % m;
  return r < PUSH.kurva.nol ? r + m : r;
}

/** Invers modulo m (m prima) dengan algoritma Euclid diperluas. */
function pushInvers_(a, m) {
  var c = PUSH.kurva;
  var t = c.nol;
  var t1 = c.satu;
  var r = m;
  var r1 = pushMod_(a, m);
  while (r1 !== c.nol) {
    var q = r / r1;
    var s = t - q * t1;
    t = t1;
    t1 = s;
    s = r - q * r1;
    r = r1;
    r1 = s;
  }
  if (r !== c.satu) throw new Error('Bilangan tidak memiliki invers.');
  return t < c.nol ? t + m : t;
}

// Titik dalam koordinat Jacobian {X, Y, Z} (x = X/Z², y = Y/Z³); null = titik tak hingga.

/** 2P (rumus dbl-2001-b untuk a = -3). */
function pushGanda_(P) {
  var c = PUSH.kurva;
  var p = c.p;
  if (!P || P.Y === c.nol) return null;
  var delta = (P.Z * P.Z) % p;
  var gamma = (P.Y * P.Y) % p;
  var beta = (P.X * gamma) % p;
  var alpha = (c.tiga * pushMod_(P.X - delta, p) * (P.X + delta)) % p;
  var X3 = pushMod_(alpha * alpha - c.delapan * beta, p);
  var Z3 = pushMod_((P.Y + P.Z) * (P.Y + P.Z) - gamma - delta, p);
  var Y3 = pushMod_(alpha * (c.empat * beta - X3) - c.delapan * gamma * gamma, p);
  return { X: X3, Y: Y3, Z: Z3 };
}

/** P + Q (rumus add-2007-bl). */
function pushTambah_(P, Q) {
  var c = PUSH.kurva;
  var p = c.p;
  if (!P) return Q;
  if (!Q) return P;
  var Z1Z1 = (P.Z * P.Z) % p;
  var Z2Z2 = (Q.Z * Q.Z) % p;
  var U1 = (P.X * Z2Z2) % p;
  var U2 = (Q.X * Z1Z1) % p;
  var S1 = (((P.Y * Q.Z) % p) * Z2Z2) % p;
  var S2 = (((Q.Y * P.Z) % p) * Z1Z1) % p;
  var H = pushMod_(U2 - U1, p);
  var r = pushMod_(c.dua * (S2 - S1), p);
  if (H === c.nol) return r === c.nol ? pushGanda_(P) : null;
  var I = (c.empat * H * H) % p;
  var J = (H * I) % p;
  var V = (U1 * I) % p;
  var X3 = pushMod_(r * r - J - c.dua * V, p);
  var Y3 = pushMod_(r * (V - X3) - c.dua * S1 * J, p);
  var Z3 = pushMod_((((P.Z + Q.Z) * (P.Z + Q.Z) - Z1Z1 - Z2Z2) % p) * H, p);
  return { X: X3, Y: Y3, Z: Z3 };
}

/** k·P untuk titik afin P {x, y}; hasil afin {x, y} (null bila tak hingga). */
function pushKali_(k, P) {
  var c = pushKurva_();
  var J = { X: P.x, Y: P.y, Z: c.satu };
  var R = null;
  var bit = k.toString(2);
  for (var i = 0; i < bit.length; i++) {
    R = pushGanda_(R);
    if (bit.charAt(i) === '1') R = pushTambah_(R, J);
  }
  if (!R || R.Z === c.nol) return null;
  var zi = pushInvers_(R.Z, c.p);
  var zi2 = (zi * zi) % c.p;
  return { x: (R.X * zi2) % c.p, y: (((R.Y * zi2) % c.p) * zi) % c.p };
}

// ---------------------------------------------------------------------------
// Bita, base64url, SHA-256, HMAC
// ---------------------------------------------------------------------------

/** BigInt → bita tanpa tanda (big-endian) sepanjang `panjang`. */
function pushKeBytes_(v, panjang) {
  var hex = v.toString(16);
  while (hex.length < panjang * 2) hex = '0' + hex;
  var out = [];
  for (var i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return out;
}

function pushDariBytes_(b) {
  return BigInt('0x' + (bytesKeHex_(b) || '0'));
}

/** Bita 0..255 → bita bertanda (-128..127) seperti Byte[] Apps Script. */
function pushBertanda_(b) {
  var out = [];
  for (var i = 0; i < b.length; i++) {
    var x = b[i] & 255;
    out.push(x > 127 ? x - 256 : x);
  }
  return out;
}

function pushTakBertanda_(b) {
  var out = [];
  for (var i = 0; i < b.length; i++) out.push(b[i] & 255);
  return out;
}

/** base64url tanpa padding dari teks (UTF-8) atau bita. */
function pushB64_(isi) {
  var b64 = typeof isi === 'string' ? Utilities.base64Encode(isi, Utilities.Charset.UTF_8) : Utilities.base64Encode(pushBertanda_(isi));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pushDariB64_(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return pushTakBertanda_(Utilities.base64Decode(s));
}

function pushSha256_(teks) {
  return pushTakBertanda_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, teks, Utilities.Charset.UTF_8));
}

function pushHmac_(kunci, data) {
  return pushTakBertanda_(Utilities.computeHmacSha256Signature(pushBertanda_(data), pushBertanda_(kunci)));
}

// ---------------------------------------------------------------------------
// ECDSA P-256 + SHA-256 (nonce RFC 6979) dan pasangan kunci VAPID
// ---------------------------------------------------------------------------

/** Pembangkit nonce k deterministik (RFC 6979 §3.2, qlen = hlen = 256). Setiap panggilan memberi calon berikutnya. */
function pushNonce_(d, h1, n) {
  var x = pushKeBytes_(d, 32);
  var h = pushKeBytes_(pushDariBytes_(h1) % n, 32);
  var V = [];
  var K = [];
  for (var i = 0; i < 32; i++) {
    V.push(1);
    K.push(0);
  }
  K = pushHmac_(K, V.concat([0], x, h));
  V = pushHmac_(K, V);
  K = pushHmac_(K, V.concat([1], x, h));
  V = pushHmac_(K, V);
  var pertama = true;
  return function () {
    for (;;) {
      if (!pertama) {
        K = pushHmac_(K, V.concat([0]));
        V = pushHmac_(K, V);
      }
      pertama = false;
      V = pushHmac_(K, V);
      var k = pushDariBytes_(V);
      if (k >= PUSH.kurva.satu && k < n) return k;
    }
  };
}

/** Tanda tangan ECDSA P-256/SHA-256 atas teks `pesan` dengan kunci privat (hex). Hasil: 64 bita r‖s. */
function pushTandaTangan_(pesan, dHex) {
  var c = pushKurva_();
  var d = BigInt('0x' + dHex);
  var h1 = pushSha256_(pesan);
  var e = pushDariBytes_(h1);
  var berikut = pushNonce_(d, h1, c.n);
  for (var i = 0; i < 16; i++) {
    var k = berikut();
    var R = pushKali_(k, c.G);
    var r = R ? R.x % c.n : c.nol;
    if (r === c.nol) continue;
    var s = (pushInvers_(k, c.n) * ((e + r * d) % c.n)) % c.n;
    if (s === c.nol) continue;
    return pushKeBytes_(r, 32).concat(pushKeBytes_(s, 32));
  }
  throw new Error('Tanda tangan push gagal dibuat.');
}

/** Pasangan kunci dari kunci privat d (BigInt): {d: hex, pub: base64url titik tak terkompresi 65 bita}. */
function pushKunciDari_(d) {
  var c = pushKurva_();
  var Q = pushKali_(d, c.G);
  return { d: bytesKeHex_(pushKeBytes_(d, 32)), pub: pushB64_([4].concat(pushKeBytes_(Q.x, 32), pushKeBytes_(Q.y, 32))) };
}

/** Kunci privat acak: SHA-256 dari beberapa UUID acak (SecureRandom) + waktu; diulang bila di luar [1, n-1]. */
function pushKunciBaru_() {
  var c = pushKurva_();
  for (var i = 0; i < 16; i++) {
    var bahan = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Date.now(), Math.random(), i].join('|');
    var d = pushDariBytes_(pushSha256_(bahan));
    if (d > c.nol && d < c.n) return pushKunciDari_(d);
  }
  throw new Error('Kunci push gagal dibuat.');
}

function pushKunciBaca_(teks) {
  try {
    var k = JSON.parse(teks || 'null');
    return k && /^[0-9a-f]{64}$/.test(k.d) && /^[A-Za-z0-9_-]{87}$/.test(k.pub) ? k : null;
  } catch (e) {
    return null;
  }
}

/** Pasangan kunci VAPID server. buat = true: dibuat (sekali saja, di dalam kunci) bila belum ada. */
function pushKunci_(buat) {
  var props = PropertiesService.getScriptProperties();
  var k = pushKunciBaca_(props.getProperty(PUSH.PROP_KUNCI));
  if (k || !buat) return k;
  return denganKunci_(function () {
    var ada = pushKunciBaca_(props.getProperty(PUSH.PROP_KUNCI));
    if (ada) return ada;
    var baru = pushKunciBaru_();
    props.setProperty(PUSH.PROP_KUNCI, JSON.stringify(baru));
    return baru;
  });
}

// ---------------------------------------------------------------------------
// VAPID (RFC 8292) & pengiriman
// ---------------------------------------------------------------------------

/** Origin layanan push dari alamat langganan, mis. https://web.push.apple.com */
function pushAsal_(alamat) {
  var m = /^(https:\/\/[^\/?#]+)/.exec(String(alamat || ''));
  return m ? m[1] : '';
}

function pushKontak_() {
  var s = PropertiesService.getScriptProperties().getProperty(PUSH.PROP_KONTAK);
  return s && /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(s) ? s : 'https://script.google.com';
}

/** JWT VAPID untuk satu layanan push (aud), disimpan di cache ±30 menit agar tidak menandatangani berulang. */
function pushJwt_(aud, kunci) {
  var cache = CacheService.getScriptCache();
  var ck = 'pushjwt:' + kunci.pub.slice(0, 16) + ':' + aud;
  var ada = null;
  try {
    ada = cache.get(ck);
  } catch (e) {
    ada = null;
  }
  if (ada) return ada;
  var masukan = pushB64_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
    pushB64_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + PUSH.JWT_DETIK, sub: pushKontak_() }));
  var jwt = masukan + '.' + pushB64_(pushTandaTangan_(masukan, kunci.d));
  try {
    cache.put(ck, jwt, PUSH.CACHE_JWT_DETIK);
  } catch (e) {
    // abaikan
  }
  return jwt;
}

/** Keterangan singkat jawaban layanan push yang gagal (tanpa alamat apa pun). */
function pushAlasan_(kode, res) {
  var isi = '';
  try {
    isi = String(res.getContentText() || '');
  } catch (e) {
    isi = '';
  }
  try {
    var j = JSON.parse(isi);
    isi = j.reason || j.message || (j.error && (j.error.message || j.error)) || isi;
  } catch (e) {
    // bukan JSON
  }
  isi = String(isi).replace(/\b(?:https?|wss?):\/\/\S+/gi, '[alamat]').replace(/\s+/g, ' ').trim().slice(0, 120);
  return 'HTTP ' + kode + (isi ? ': ' + isi : '');
}

/**
 * Kirim push kosong ke daftar langganan [{endpoint}]. Tidak melempar galat.
 * Hasil sejajar dengan masukan: [{kode, ok, alasan}] (kode 0 = tidak terkirim).
 */
function pushKirimKe_(daftar) {
  if (!daftar.length) return [];
  var kunci;
  try {
    kunci = pushKunci_(false);
  } catch (e) {
    kunci = null;
  }
  if (!kunci) return daftar.map(function () { return { kode: 0, ok: false, alasan: 'Kunci push server belum dibuat.' }; });
  var permintaan;
  try {
    permintaan = daftar.map(function (l) {
      return {
        url: l.endpoint,
        method: 'post',
        headers: {
          Authorization: 'vapid t=' + pushJwt_(pushAsal_(l.endpoint), kunci) + ', k=' + kunci.pub,
          TTL: String(PUSH.TTL_DETIK),
          Urgency: 'high',
          Topic: 'nura-lms', // pesan yang belum terkirim (HP mati/tanpa sinyal) diganti yang terbaru, tidak menumpuk
        },
        // Badan kosong yang eksplisit agar "Content-Length: 0" ikut terkirim: layanan push Google menolak POST
        // tanpa Content-Length (HTTP 411). Isi pesan tidak pernah dikirim lewat layanan push.
        payload: '',
        contentType: 'application/octet-stream',
        muteHttpExceptions: true,
        followRedirects: false,
      };
    });
  } catch (e) {
    var alasan = 'Tanda tangan push gagal: ' + (e && e.message ? e.message : e);
    return daftar.map(function () { return { kode: 0, ok: false, alasan: alasan }; });
  }
  var jawaban;
  try {
    jawaban = UrlFetchApp.fetchAll(permintaan);
  } catch (e) {
    // Satu alamat bermasalah menggagalkan seluruh fetchAll: kirim satu per satu.
    jawaban = permintaan.map(function (q) {
      try {
        return UrlFetchApp.fetch(q.url, q);
      } catch (e2) {
        return null;
      }
    });
  }
  return jawaban.map(function (r) {
    var kode = r ? r.getResponseCode() : 0;
    var ok = kode >= 200 && kode < 300;
    return { kode: kode, ok: ok, alasan: ok ? '' : r ? pushAlasan_(kode, r) : 'Layanan push tidak dapat dihubungi.' };
  });
}

// ---------------------------------------------------------------------------
// Langganan (tab LanggananPush)
// ---------------------------------------------------------------------------

function pushAdaLangganan_() {
  try {
    return PropertiesService.getScriptProperties().getProperty(PUSH.PROP_ADA) === '1';
  } catch (e) {
    return false;
  }
}

function pushSemuaLangganan_() {
  return pushAdaLangganan_() ? dbSemua_('LanggananPush') : [];
}

function pushAlamatSah_(v) {
  var s = typeof v === 'string' ? v.trim() : '';
  if (!PUSH.POLA_ALAMAT.test(s)) gagal_('Alamat langganan push tidak dikenal. Gunakan Safari (iPhone/iPad, dari Layar Utama), Chrome, Edge, atau Firefox.');
  return s;
}

function pushNamaPerangkat_(v) {
  return String(v || '').replace(/[^\w .,()\/·+-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Perangkat';
}

/**
 * Catat hasil pengiriman: alamat yang sudah tidak berlaku (404/410) dihapus; galat tetap (400/401/403) dihitung dan
 * langganan dihapus setelah PUSH.MAKS_GAGAL kali berturut-turut. Penulisan hanya terjadi bila ada yang berubah.
 * uji = hasil uji (selalu dicatat); sesudah (opsional) dijalankan di dalam kunci yang sama.
 */
function pushCatatHasil_(langganan, hasil, uji, sesudah) {
  var hapus = [];
  var ubah = [];
  var sekarang = sekarangIso_();
  hasil.forEach(function (h, i) {
    var l = langganan[i];
    var gagal = Number(l.gagal) || 0;
    if (h.kode === 404 || h.kode === 410) {
      hapus.push(l.id);
    } else if (h.kode === 400 || h.kode === 401 || h.kode === 403) {
      if (gagal + 1 >= PUSH.MAKS_GAGAL) hapus.push(l.id);
      else ubah.push({ id: l.id, gagal: gagal + 1, kodeTerakhir: h.kode });
    } else if (h.ok && (gagal || uji)) {
      ubah.push({ id: l.id, gagal: 0, kodeTerakhir: h.kode });
    } else if (uji) {
      ubah.push({ id: l.id, kodeTerakhir: h.kode });
    }
  });
  if (uji) ubah.forEach(function (x) { x.ujiTerakhir = sekarang; });
  if (!hapus.length && !ubah.length && !sesudah) return;
  try {
    waDalamKunci_(function () {
      var ada = indeksBy_(dbSemua_('LanggananPush'));
      var hapusAda = hapus.filter(function (id) { return ada[id]; });
      var ubahAda = ubah.filter(function (x) { return ada[x.id] && hapus.indexOf(x.id) < 0; });
      if (ubahAda.length) dbUbahBanyak_('LanggananPush', ubahAda);
      if (hapusAda.length) dbHapusBanyak_('LanggananPush', hapusAda);
      if (sesudah) sesudah();
    });
  } catch (e) {
    console.warn('Hasil push tidak tercatat: ' + (e && e.message ? e.message : e));
  }
}

// ---------------------------------------------------------------------------
// Pengiriman otomatis
// ---------------------------------------------------------------------------

/** Dipanggil setiap kali satu notifikasi ditulis (notifBuat_, notifKirim_). */
function pushCatat_(n) {
  PUSH.antre.push(n);
}

/** Kirim push ke semua perangkat penerima daftar notifikasi. Hasil {perangkat, terkirim, gagal}. */
function pushKirimNotif_(daftar) {
  var pengguna = dbSemua_('Pengguna');
  var petaStaf = notifPetaKelasStaf_();
  var tujuan = {};
  daftar.forEach(function (n) {
    notifPenerima_(n, pengguna, petaStaf).forEach(function (u) { tujuan[u.id] = true; });
  });
  var sudah = {};
  var langganan = pushSemuaLangganan_().filter(function (l) {
    if (!tujuan[l.userId] || !l.endpoint || sudah[l.endpoint]) return false;
    sudah[l.endpoint] = true;
    return true;
  });
  if (!langganan.length) return { perangkat: 0, terkirim: 0, gagal: 0 };
  var hasil = pushKirimKe_(langganan);
  pushCatatHasil_(langganan, hasil, false);
  var ok = hasil.filter(function (h) { return h.ok; }).length;
  return { perangkat: langganan.length, terkirim: ok, gagal: hasil.length - ok };
}

/**
 * Setelah aksi selesai dan kunci tulis dilepas: kirim push untuk notifikasi yang dibuat aksi itu dan sudah tampil
 * (notifikasi terjadwal menunggu pushTerjadwal_). Tidak pernah melempar galat.
 */
function pushKirimAntrean_() {
  var antre = PUSH.antre;
  PUSH.antre = [];
  if (!antre.length || !pushAdaLangganan_()) return null;
  try {
    var batas = Date.now() + 60000;
    var siap = antre.filter(function (n) { return notifMs_(n.tampil) <= batas; });
    return siap.length ? pushKirimNotif_(siap) : null;
  } catch (e) {
    console.warn('Notifikasi push gagal dikirim: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/**
 * Pemicu berkala (10 menit): kirim push untuk notifikasi terjadwal yang waktunya sudah tiba sejak putaran sebelumnya.
 * Notifikasi biasa sudah dikirimi push oleh aksi yang membuatnya. Tidak pernah melempar galat.
 */
function pushTerjadwal_(now) {
  now = now || Date.now();
  if (!pushAdaLangganan_()) return null;
  try {
    var props = PropertiesService.getScriptProperties();
    var awal = denganKunci_(function () {
      var a = notifMs_(props.getProperty(PUSH.PROP_JADWAL) || '') || now - 15 * 60000;
      props.setProperty(PUSH.PROP_JADWAL, new Date(Math.max(a, now)).toISOString());
      return Math.max(a, now - PUSH.JENDELA_JADWAL_MENIT * 60000);
    });
    if (awal >= now) return null;
    var daftar = dbFilter_('Notifikasi', function (n) {
      var t = notifMs_(n.tampil);
      return t > awal && t <= now && t - notifMs_(n.dibuat) > 60000;
    });
    return daftar.length ? pushKirimNotif_(daftar) : null;
  } catch (e) {
    console.warn('Push notifikasi terjadwal gagal: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/** Pemeliharaan harian: hapus langganan milik pengguna yang sudah dihapus atau dinonaktifkan. */
function pushPangkas_() {
  if (!pushAdaLangganan_()) return 0;
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ids = dbFilter_('LanggananPush', function (l) { return !pengguna[l.userId] || !pengguna[l.userId].aktif; }).map(function (l) { return l.id; });
  return ids.length ? dbHapusBanyak_('LanggananPush', ids) : 0;
}

// ---------------------------------------------------------------------------
// API (semua peran)
// ---------------------------------------------------------------------------

/** Kunci publik VAPID (dibuat bila belum ada) + apakah alamat langganan payload.endpoint terdaftar untuk akun ini. */
function pushKunciApi_(ctx) {
  var k = pushKunci_(true);
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  var milik = pushSemuaLangganan_().filter(function (l) { return l.userId === ctx.user.id; });
  var ini = alamat ? milik.filter(function (l) { return l.endpoint === alamat; })[0] : null;
  return {
    kunci: k.pub,
    terdaftar: !!ini,
    perangkat: milik.length,
    uji: ini && ini.ujiTerakhir ? { waktu: ini.ujiTerakhir, kode: ini.kodeTerakhir } : null,
  };
}

/**
 * Daftarkan (atau perbarui) langganan push perangkat ini untuk pengguna yang sedang masuk.
 * payload: {endpoint, kunci (kunci publik yang dipakai berlangganan), perangkat, asal (origin situs)}.
 * Hasil `terakhir` = waktu notifikasi terbaru di kotak masuk, agar perangkat tidak memunculkan pesan lama.
 */
function pushDaftar_(ctx) {
  var u = ctx.user;
  var p = ctx.payload;
  var alamat = pushAlamatSah_(p.endpoint);
  var k = pushKunci_(true);
  if (p.kunci !== k.pub) return { terdaftar: false, kunciBerubah: true, kunci: k.pub };
  var props = PropertiesService.getScriptProperties();
  var asal = typeof p.asal === 'string' ? p.asal.trim().toLowerCase() : '';
  if (/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(asal) && props.getProperty(PUSH.PROP_KONTAK) !== asal) props.setProperty(PUSH.PROP_KONTAK, asal);
  var pertama = !pushAdaLangganan_();
  var semua = dbSemua_('LanggananPush');
  var sekarang = sekarangIso_();
  var perangkat = pushNamaPerangkat_(p.perangkat);
  var ada = semua.filter(function (l) { return l.endpoint === alamat; });
  if (ada.length) {
    dbUbah_('LanggananPush', ada[0].id, { userId: u.id, perangkat: perangkat, diperbarui: sekarang, gagal: 0 });
    if (ada.length > 1) dbHapusBanyak_('LanggananPush', ada.slice(1).map(function (l) { return l.id; }));
  } else {
    var milik = semua.filter(function (l) { return l.userId === u.id; }).sort(function (a, b) { return notifMs_(a.diperbarui) - notifMs_(b.diperbarui); });
    if (milik.length >= PUSH.MAKS_PER_PENGGUNA) {
      dbHapusBanyak_('LanggananPush', milik.slice(0, milik.length - PUSH.MAKS_PER_PENGGUNA + 1).map(function (l) { return l.id; }));
    }
    dbTambah_('LanggananPush', { id: idBaru_('LP'), userId: u.id, endpoint: alamat, perangkat: perangkat, dibuat: sekarang, diperbarui: sekarang, gagal: 0, kodeTerakhir: null, ujiTerakhir: '' });
  }
  if (pertama) {
    props.setProperty(PUSH.PROP_ADA, '1');
    pastikanPemicuBerkala_(true); // notifikasi terjadwal dikirimi push oleh pemicu berkala
  }
  var kotak = notifKotakMasuk_(u, Date.now());
  return { terdaftar: true, terakhir: kotak.length ? kotak[0].tampil : '', perangkat: dbFilter_('LanggananPush', function (l) { return l.userId === u.id; }).length };
}

/** Lepas langganan (mis. saat keluar dari akun atau notifikasi push dimatikan). */
function pushHapus_(ctx) {
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  if (!alamat || !pushAdaLangganan_()) return { dihapus: 0 };
  var ids = dbFilter_('LanggananPush', function (l) { return l.endpoint === alamat; }).map(function (l) { return l.id; });
  return { dihapus: ids.length ? dbHapusBanyak_('LanggananPush', ids) : 0 };
}

/**
 * Uji: buat notifikasi uji di kotak masuk pengguna, tunggu payload.tunda detik (agar sempat menutup LMS / mengunci
 * layar), lalu kirim push ke perangkat ini saja. Hasil {kode, ok, alasan} dari layanan push.
 */
function pushUji_(ctx) {
  var u = ctx.user;
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  var l = alamat ? pushSemuaLangganan_().filter(function (x) { return x.endpoint === alamat && x.userId === u.id; })[0] : null;
  if (!l) gagal_('Perangkat ini belum terdaftar untuk notifikasi push. Ketuk "Aktifkan notifikasi push" lebih dulu.');
  var cache = CacheService.getScriptCache();
  if (cache.get('pushuji:' + u.id)) gagal_('Tunggu beberapa detik sebelum mengirim uji lagi.');
  cache.put('pushuji:' + u.id, '1', PUSH.JEDA_UJI_DETIK);
  waDalamKunci_(function () {
    notifBuat_({
      jenis: 'SISTEM',
      judul: 'Uji notifikasi push',
      pesan: 'Notifikasi push di perangkat ini berfungsi. Pesan baru dan pengingat les akan muncul seperti ini walaupun Nura LMS sedang ditutup.',
      sasaran: 'PENGGUNA',
      sasaranIds: [u.id],
    }, null);
  });
  PUSH.antre = []; // dikirim di bawah ini, hanya ke perangkat ini
  var tunda = Math.max(0, Math.min(PUSH.MAKS_TUNDA_UJI, Math.round(Number(ctx.payload.tunda) || 0)));
  if (tunda) Utilities.sleep(tunda * 1000);
  var h = pushKirimKe_([l])[0];
  pushCatatHasil_([l], [h], true, function () { catatLog_(u, 'PUSH_UJI', { perangkat: l.perangkat, kode: h.kode }); });
  return { kode: h.kode, ok: h.ok, alasan: h.alasan, layanan: pushAsal_(l.endpoint).replace(/^https:\/\//, '') };
}
