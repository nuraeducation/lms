/**
 * Utilitas umum: galat, waktu, ID, hash kata sandi, dan validasi input.
 */

/** Galat yang pesannya aman ditampilkan ke pengguna. */
function AppError_(message) {
  this.name = 'AppError';
  this.message = message;
}
AppError_.prototype = Object.create(Error.prototype);
AppError_.prototype.constructor = AppError_;

function gagal_(message) {
  throw new AppError_(message);
}

function zonaWaktu_() {
  return Session.getScriptTimeZone() || 'Asia/Jakarta';
}

function sekarangIso_() {
  return new Date().toISOString();
}

function hariIni_() {
  return Utilities.formatDate(new Date(), zonaWaktu_(), 'yyyy-MM-dd');
}

function idBaru_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function tokenBaru_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function bytesKeHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/** Hash kata sandi: SHA-256 berulang dengan garam unik_ per pengguna. */
function hashSandi_(sandi, garam) {
  var h = garam + ':' + sandi;
  for (var i = 0; i < APP.PUTARAN_HASH; i++) {
    h = bytesKeHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + garam, Utilities.Charset.UTF_8));
  }
  return h;
}

/**
 * hashSandi_ yang dihitung dengan JavaScript biasa, tanpa ratusan panggilan ke layanan Utilities per akun: dipakai saat membuat
 * puluhan akun sekaligus. Hasilnya sama persis dengan hashSandi_.
 */
function hashSandiCepat_(sandi, garam) {
  var h = garam + ':' + sandi;
  for (var i = 0; i < APP.PUTARAN_HASH; i++) h = bytesKeHex_(pushSha256Bita_(pushUtf8_(h + garam)));
  return h;
}

/** Bandingkan string dengan waktu konstan. */
function samaAman_(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Kata sandi acak yang mudah dibaca (tanpa huruf/angka yang mirip). */
function sandiAcak_(panjang) {
  var abjad = 'abcdefghjkmnpqrstuvwxyz23456789';
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var out = '';
  for (var i = 0; out.length < (panjang || 8); i += 2) out += abjad[parseInt(hex.substr(i, 2), 16) % abjad.length];
  return out;
}

// ---------------------------------------------------------------------------
// Validasi input
// ---------------------------------------------------------------------------

/** Untuk opts.maks: teks tanpa batas panjang (teks > 50.000 karakter disimpan di tab TeksPanjang). */
var TANPA_BATAS = Infinity;

function vTeks_(v, label, opts) {
  opts = opts || {};
  var s = v === undefined || v === null ? '' : String(v).trim();
  if (!s && opts.wajib) gagal_(label + ' wajib diisi.');
  var maks = opts.maks || 500;
  if (s.length > maks) gagal_(label + ' maksimal ' + maks + ' karakter.');
  return s;
}

function vAngka_(v, label, opts) {
  opts = opts || {};
  if (v === undefined || v === null || v === '') {
    if (opts.wajib) gagal_(label + ' wajib diisi.');
    return opts.bawaan !== undefined ? opts.bawaan : null;
  }
  var n = Number(v);
  if (isNaN(n)) gagal_(label + ' harus berupa angka.');
  if (opts.bulat && Math.floor(n) !== n) gagal_(label + ' harus bilangan bulat.');
  if (opts.min !== undefined && n < opts.min) gagal_(label + ' minimal ' + opts.min + '.');
  if (opts.maks !== undefined && n > opts.maks) gagal_(label + ' maksimal ' + opts.maks + '.');
  return n;
}

function vPilihan_(v, pilihan, label) {
  if (pilihan.indexOf(v) < 0) gagal_(label + ' tidak valid.');
  return v;
}

function vBool_(v) {
  return v === true || v === 'true' || v === 'TRUE' || v === 1 || v === '1' || v === 'on';
}

function vTanggal_(v, label, wajib) {
  var s = vTeks_(v, label, { wajib: wajib, maks: 10 });
  if (s && !logicIsDate_(s)) gagal_(label + ' tidak valid (format YYYY-MM-DD).');
  return s;
}

function vJam_(v, label, wajib) {
  var s = vTeks_(v, label, { wajib: wajib, maks: 5 });
  if (s && !logicIsTime_(s)) gagal_(label + ' tidak valid (format JJ:MM).');
  return s;
}

/** Nilai datetime dari input "YYYY-MM-DDTHH:MM" (zona waktu skrip) atau ISO. */
function vWaktu_(v, label) {
  var s = vTeks_(v, label, { maks: 40 });
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return waktuLokalKeIso_(s);
  var d = new Date(s);
  if (isNaN(d.getTime())) gagal_(label + ' tidak valid.');
  return d.toISOString();
}

/** "2026-12-10T23:59" (zona waktu skrip) -> ISO UTC. */
function waktuLokalKeIso_(lokal) {
  var tebakan = new Date(lokal + ':00Z');
  var tampil = Utilities.formatDate(tebakan, zonaWaktu_(), "yyyy-MM-dd'T'HH:mm");
  var selisih = new Date(tampil + ':00Z').getTime() - tebakan.getTime();
  return new Date(tebakan.getTime() - selisih).toISOString();
}

/** ISO UTC -> "YYYY-MM-DDTHH:MM" pada zona waktu skrip (untuk input datetime-local). */
function isoKeWaktuLokal_(iso) {
  if (!iso) return '';
  return Utilities.formatDate(new Date(iso), zonaWaktu_(), "yyyy-MM-dd'T'HH:mm");
}

function normalisasiUsername_(v) {
  var s = vTeks_(v, 'Username', { wajib: true, maks: 60 }).toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(s)) gagal_('Username hanya boleh huruf kecil, angka, titik, garis bawah, @, atau tanda hubung (3–60 karakter).');
  return s;
}

function validasiSandi_(sandi) {
  var s = String(sandi || '');
  if (s.length < 6) gagal_('Kata sandi minimal 6 karakter.');
  if (s.length > 100) gagal_('Kata sandi terlalu panjang.');
  return s;
}

function indeksBy_(rows, key) {
  var out = {};
  rows.forEach(function (r) { out[r[key || 'id']] = r; });
  return out;
}

function unik_(arr) {
  var seen = {};
  return arr.filter(function (x) {
    if (!x || seen[x]) return false;
    seen[x] = true;
    return true;
  });
}
