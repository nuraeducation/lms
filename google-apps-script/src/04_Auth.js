/**
 * Autentikasi: akun disimpan di tab Pengguna (bukan akun Google), sehingga siswa cukup memakai
 * username & kata sandi dari admin. Sesi berupa token acak yang disimpan di tab Sesi.
 */

function penggunaPublik_(u) {
  return {
    id: u.id,
    peran: u.peran,
    nama: u.nama,
    username: u.username,
    kelasIds: u.kelasIds || [],
    telepon: u.telepon || '',
    aktif: u.aktif,
    wajibGantiSandi: !!u.wajibGantiSandi,
    dibuat: u.dibuat || '',
    loginTerakhir: u.loginTerakhir || '',
  };
}

function cariPenggunaByUsername_(username) {
  var rows = dbSemua_('Pengguna');
  for (var i = 0; i < rows.length; i++) if (String(rows[i].username).toLowerCase() === username) return rows[i];
  return null;
}

function authLogin_(payload) {
  var username = String(payload.username || '').trim().toLowerCase();
  var sandi = String(payload.sandi || '');
  if (!username || !sandi) gagal_('Username dan kata sandi wajib diisi.');

  var cache = CacheService.getScriptCache();
  var kunciGagal = 'gagal:' + username;
  var jumlahGagal = Number(cache.get(kunciGagal) || 0);
  if (jumlahGagal >= APP.MAKS_GAGAL_LOGIN) gagal_('Terlalu banyak percobaan masuk. Coba lagi dalam 10 menit.');

  var u = cariPenggunaByUsername_(username);
  if (!u || !samaAman_(hashSandi_(sandi, u.garam), u.hashSandi)) {
    cache.put(kunciGagal, String(jumlahGagal + 1), APP.JENDELA_GAGAL_LOGIN_DETIK);
    gagal_('Username atau kata sandi salah.');
  }
  if (!u.aktif) gagal_('Akun Anda dinonaktifkan. Hubungi admin.');
  cache.remove(kunciGagal);

  var token = tokenBaru_();
  var kedaluwarsa = new Date(Date.now() + APP.SESI_HARI * 86400000).toISOString();
  dbTambah_('Sesi', { token: token, userId: u.id, dibuat: sekarangIso_(), kedaluwarsa: kedaluwarsa });
  dbUbah_('Pengguna', u.id, { loginTerakhir: sekarangIso_() });
  cache.put('sesi:' + token, u.id, APP.CACHE_SESI_DETIK);
  return { token: token, user: penggunaPublik_(u) };
}

/** Kembalikan pengguna aktif pemilik token, atau null. */
function authPengguna_(token) {
  if (!token || typeof token !== 'string' || token.length < 32) return null;
  var userId = dbAmbilCache_('sesi:' + token);
  if (!userId) {
    var sesi = dbCari_('Sesi', token);
    if (!sesi || !sesi.kedaluwarsa || new Date(sesi.kedaluwarsa).getTime() < Date.now()) return null;
    userId = sesi.userId;
    CacheService.getScriptCache().put('sesi:' + token, userId, APP.CACHE_SESI_DETIK);
  }
  var u = dbCari_('Pengguna', userId);
  if (!u || !u.aktif) return null;
  return u;
}

function authLogout_(token) {
  if (!token) return;
  CacheService.getScriptCache().remove('sesi:' + token);
  dbHapus_('Sesi', token);
  var sidik = pushSidikSesi_(token);
  pushLepasSesi_(function (l) { return l.sesi === sidik; });
}

/** Akhiri semua sesi milik pengguna (kecuali token yang dikecualikan), beserta notifikasi push di perangkatnya. */
function authAkhiriSesi_(userId, kecualiToken) {
  var tetap = pushSidikSesi_(kecualiToken);
  pushLepasSesi_(function (l) { return l.userId === userId && l.sesi !== tetap; });
  var sesi = dbFilter_('Sesi', function (s) { return s.userId === userId && s.token !== kecualiToken; });
  if (!sesi.length) return;
  CacheService.getScriptCache().removeAll(sesi.map(function (s) { return 'sesi:' + s.token; }));
  dbHapusBanyak_('Sesi', sesi.map(function (s) { return s.token; }));
}

function authGantiSandi_(ctx) {
  var p = ctx.payload;
  var u = dbCari_('Pengguna', ctx.user.id);
  if (!samaAman_(hashSandi_(String(p.sandiLama || ''), u.garam), u.hashSandi)) gagal_('Kata sandi lama salah.');
  var baru = validasiSandi_(p.sandiBaru);
  if (baru !== String(p.konfirmasi || '')) gagal_('Konfirmasi kata sandi tidak cocok.');
  if (baru === String(p.sandiLama)) gagal_('Kata sandi baru harus berbeda dari kata sandi lama.');
  var garam = Utilities.getUuid();
  dbUbah_('Pengguna', u.id, { hashSandi: hashSandi_(baru, garam), garam: garam, wajibGantiSandi: false });
  authAkhiriSesi_(u.id, ctx.token);
  catatLog_(ctx.user, 'GANTI_SANDI', '');
  return { user: penggunaPublik_(dbCari_('Pengguna', u.id)) };
}

/** Buat atau perbarui kredensial pengguna; mengembalikan kata sandi awal bila dibuat otomatis. hash (opsional) = pengganti hashSandi_. */
function aturSandiPengguna_(user, sandi, hash) {
  var s = sandi ? validasiSandi_(sandi) : sandiAcak_(8);
  var garam = Utilities.getUuid();
  user.garam = garam;
  user.hashSandi = (hash || hashSandi_)(s, garam);
  user.wajibGantiSandi = true;
  return s;
}
