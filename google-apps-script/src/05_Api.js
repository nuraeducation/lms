/**
 * Pintu masuk tunggal dari browser: google.script.run.api({action, token, payload}).
 * Setiap aksi memiliki daftar peran yang diizinkan. Aksi penulisan dijalankan dengan LockService
 * agar aman ketika banyak pengguna menyimpan data bersamaan.
 */

// Ditulis sebagai teks agar tidak bergantung pada urutan pemuatan file.
var SEMUA = ['ADMIN', 'TRAINER', 'SISWA'];
var STAF = ['ADMIN', 'TRAINER'];
var HANYA_ADMIN = ['ADMIN'];

var RUTE_CACHE = null;

function daftarRute_() {
  if (RUTE_CACHE) return RUTE_CACHE;
  RUTE_CACHE = {
    // Umum
    'app.info': { publik: true, fn: apiInfo_ },
    'auth.login': { publik: true, tulis: true, fn: function (ctx) { return authLogin_(ctx.payload); } },
    'auth.logout': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: function (ctx) { authLogout_(ctx.token); return true; } },
    'auth.saya': { peran: SEMUA, bolehWajibGanti: true, fn: function (ctx) { return { user: penggunaPublik_(ctx.user) }; } },
    'auth.gantiSandi': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: authGantiSandi_ },
    'profil.simpan': { peran: SEMUA, tulis: true, fn: profilSimpan_ },
    'kelas.daftar': { peran: SEMUA, fn: kelasDaftarRingkas_ },

    // Siswa
    'siswa.beranda': { peran: [PERAN.SISWA], fn: siswaBeranda_ },
    'siswa.materi': { peran: [PERAN.SISWA], fn: siswaMateri_ },
    'siswa.evaluasi': { peran: [PERAN.SISWA], fn: siswaEvaluasi_ },
    'siswa.evaluasi.detail': { peran: [PERAN.SISWA], fn: siswaEvaluasiDetail_ },
    'siswa.evaluasi.mulai': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiMulai_ },
    'siswa.evaluasi.kirim': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiKirim_ },
    'siswa.nilai': { peran: [PERAN.SISWA], fn: siswaNilai_ },
    'siswa.jadwal': { peran: [PERAN.SISWA], fn: siswaJadwal_ },

    // Trainer (admin juga boleh, untuk semua kelas)
    'trainer.beranda': { peran: STAF, fn: trainerBeranda_ },
    'trainer.kelas': { peran: STAF, fn: trainerKelas_ },
    'trainer.materi': { peran: STAF, fn: trainerMateri_ },
    'trainer.materi.simpan': { peran: STAF, tulis: true, fn: trainerMateriSimpan_ },
    'trainer.materi.hapus': { peran: STAF, tulis: true, fn: trainerMateriHapus_ },
    'trainer.evaluasi': { peran: STAF, fn: trainerEvaluasi_ },
    'trainer.evaluasi.detail': { peran: STAF, fn: trainerEvaluasiDetail_ },
    'trainer.evaluasi.simpan': { peran: STAF, tulis: true, fn: trainerEvaluasiSimpan_ },
    'trainer.evaluasi.hapus': { peran: STAF, tulis: true, fn: trainerEvaluasiHapus_ },
    'trainer.evaluasi.hasil': { peran: STAF, fn: trainerEvaluasiHasil_ },
    'trainer.evaluasi.ekspor': { peran: STAF, tulis: true, fn: trainerEvaluasiEkspor_ },
    'trainer.jawaban.detail': { peran: STAF, fn: trainerJawabanDetail_ },
    'trainer.jawaban.nilai': { peran: STAF, tulis: true, fn: trainerJawabanNilai_ },
    'trainer.jawaban.reset': { peran: STAF, tulis: true, fn: trainerJawabanReset_ },
    'trainer.jadwal': { peran: STAF, fn: trainerJadwal_ },
    'trainer.presensi': { peran: STAF, fn: trainerPresensi_ },
    'trainer.presensi.simpan': { peran: STAF, tulis: true, fn: trainerPresensiSimpan_ },
    'trainer.rekap': { peran: STAF, fn: trainerRekap_ },
    'trainer.rekap.ekspor': { peran: STAF, tulis: true, fn: trainerRekapEkspor_ },

    // Admin
    'admin.beranda': { peran: HANYA_ADMIN, fn: adminBeranda_ },
    'admin.pengguna': { peran: HANYA_ADMIN, fn: adminPengguna_ },
    'admin.pengguna.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaSimpan_ },
    'admin.pengguna.resetSandi': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaResetSandi_ },
    'admin.pengguna.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaHapus_ },
    'admin.pengguna.impor': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaImpor_ },
    'admin.kelas': { peran: HANYA_ADMIN, fn: adminKelas_ },
    'admin.kelas.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasSimpan_ },
    'admin.kelas.anggota': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasAnggota_ },
    'admin.kelas.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasHapus_ },
    'admin.ruang': { peran: HANYA_ADMIN, fn: adminRuang_ },
    'admin.ruang.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangSimpan_ },
    'admin.ruang.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangHapus_ },
    'admin.pola': { peran: HANYA_ADMIN, fn: adminPola_ },
    'admin.pola.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaSimpan_ },
    'admin.pola.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaHapus_ },
    'admin.pertemuan': { peran: HANYA_ADMIN, fn: adminPertemuan_ },
    'admin.pertemuan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanSimpan_ },
    'admin.pertemuan.status': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanStatus_ },
    'admin.pertemuan.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanHapus_ },
    'admin.jadwal.buat': { peran: HANYA_ADMIN, tulis: true, fn: adminJadwalBuat_ },
    'admin.pengaturan': { peran: HANYA_ADMIN, fn: adminPengaturan_ },
    'admin.pengaturan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPengaturanSimpan_ },
    'admin.otomasi.atur': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiAtur_ },
    'admin.otomasi.jalankan': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiJalankan_ },
    'admin.log': { peran: HANYA_ADMIN, fn: adminLog_ },
  };
  return RUTE_CACHE;
}

/** Fungsi yang dipanggil dari browser. Selalu mengembalikan {ok, data} atau {ok:false, error}. */
function api(req) {
  dbReset_();
  try {
    req = req || {};
    var rute = daftarRute_()[String(req.action || '')];
    if (!rute) gagal_('Aksi tidak dikenal.');
    var ctx = { token: req.token || '', payload: req.payload || {}, user: null };
    if (!rute.publik) {
      ctx.user = authPengguna_(ctx.token);
      if (!ctx.user) return { ok: false, kode: 'AUTH', error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' };
      if (rute.peran.indexOf(ctx.user.peran) < 0) gagal_('Anda tidak memiliki akses ke fitur ini.');
      if (ctx.user.wajibGantiSandi && !rute.bolehWajibGanti) {
        return { ok: false, kode: 'GANTI_SANDI', error: 'Silakan ganti kata sandi Anda terlebih dahulu.' };
      }
    }
    var data = rute.tulis ? denganKunci_(function () { dbPastikanModeTulis_(); return rute.fn(ctx); }) : rute.fn(ctx);
    return { ok: true, data: jsonAman_(data === undefined ? null : data) };
  } catch (e) {
    if (e instanceof AppError_ || (e && e.name === 'AppError')) return { ok: false, error: e.message };
    var ref = Utilities.getUuid().slice(0, 8);
    console.error('[' + ref + '] ' + (e && e.stack ? e.stack : e));
    return { ok: false, error: 'Terjadi kesalahan pada server (kode ' + ref + '). Coba lagi atau hubungi admin.' };
  } finally {
    dbReset_();
  }
}

function denganKunci_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) gagal_('Server sedang sibuk. Silakan coba lagi sebentar lagi.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** google.script.run tidak dapat mengirim objek Date — pastikan semuanya JSON murni. */
function jsonAman_(data) {
  return JSON.parse(JSON.stringify(data, function (k, v) { return k === '_row' ? undefined : v; }));
}

function apiInfo_() {
  var p = pengaturanSemua_();
  return { nama: p.namaLembaga, zonaWaktu: zonaWaktu_(), hariIni: hariIni_(), versi: APP.VERSI, maksUnggahMb: APP.MAKS_UNGGAH_MB };
}

function profilSimpan_(ctx) {
  var telepon = vTeks_(ctx.payload.telepon, 'Telepon', { maks: 30 });
  dbUbah_('Pengguna', ctx.user.id, { telepon: telepon });
  return { user: penggunaPublik_(dbCari_('Pengguna', ctx.user.id)) };
}

// ---------------------------------------------------------------------------
// Data acuan & hak akses
// ---------------------------------------------------------------------------

function petaData_() {
  return {
    pengguna: indeksBy_(dbSemua_('Pengguna')),
    kelas: indeksBy_(dbSemua_('Kelas')),
    ruang: indeksBy_(dbSemua_('Ruang')),
  };
}

function namaDari_(peta, id) {
  return peta[id] ? peta[id].nama : '';
}

function siswaDiKelas_(kelasId, termasukNonaktif) {
  return dbFilter_('Pengguna', function (u) {
    return u.peran === PERAN.SISWA && (termasukNonaktif || u.aktif) && (u.kelasIds || []).indexOf(kelasId) >= 0;
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

/** Kelas yang boleh dikelola: admin = semua; trainer = kelas pengampu atau yang ada di pola jadwalnya. */
function kelasAksesStaf_(user) {
  var kelas = dbSemua_('Kelas');
  if (user.peran === PERAN.ADMIN) return kelas.map(function (k) { return k.id; });
  var ids = kelas.filter(function (k) { return (k.trainerIds || []).indexOf(user.id) >= 0; }).map(function (k) { return k.id; });
  dbSemua_('PolaJadwal').forEach(function (s) { if (s.trainerId === user.id) ids.push(s.kelasId); });
  return unik_(ids);
}

function pastikanAksesKelas_(user, kelasId) {
  if (!kelasId || kelasAksesStaf_(user).indexOf(kelasId) < 0) gagal_('Anda tidak memiliki akses ke kelas ini.');
}

function kelasDaftarRingkas_(ctx) {
  var ids = ctx.user.peran === PERAN.SISWA ? ctx.user.kelasIds || [] : kelasAksesStaf_(ctx.user);
  return dbSemua_('Kelas')
    .filter(function (k) { return ids.indexOf(k.id) >= 0; })
    .map(function (k) { return { id: k.id, nama: k.nama, program: k.program, jenjang: k.jenjang, aktif: k.aktif }; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

function formatPertemuan_(m, peta) {
  return Object.assign({}, m, {
    hari: HARI[logicWeekday_(m.tanggal)],
    kelasNama: namaDari_(peta.kelas, m.kelasId),
    ruangNama: namaDari_(peta.ruang, m.ruangId),
    trainerNama: namaDari_(peta.pengguna, m.trainerId),
  });
}

function urutPertemuan_(a, b) {
  return a.tanggal.localeCompare(b.tanggal) || a.mulai.localeCompare(b.mulai);
}

// ---------------------------------------------------------------------------
// File di Google Drive
// ---------------------------------------------------------------------------

function folderAplikasi_(sub) {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('FOLDER_ID');
  var root = null;
  if (rootId) {
    try {
      root = DriveApp.getFolderById(rootId);
    } catch (e) {
      root = null;
    }
  }
  if (!root) {
    root = DriveApp.createFolder('Nura LMS - File');
    props.setProperty('FOLDER_ID', root.getId());
  }
  if (!sub) return root;
  var it = root.getFoldersByName(sub);
  return it.hasNext() ? it.next() : root.createFolder(sub);
}

/** Simpan unggahan base64 ke Drive. file = {nama, mime, data(base64)} */
function simpanFile_(file, subfolder) {
  var nama = vTeks_(file.nama, 'Nama file', { wajib: true, maks: 200 }).replace(/[\\/:*?"<>|]/g, '_');
  var ext = (nama.split('.').pop() || '').toLowerCase();
  if (EKSTENSI_DIIZINKAN.indexOf(ext) < 0) gagal_('Tipe file .' + ext + ' tidak diizinkan. Diizinkan: ' + EKSTENSI_DIIZINKAN.join(', '));
  var data = String(file.data || '');
  var ukuranPerkiraan = Math.floor((data.length * 3) / 4);
  if (ukuranPerkiraan > APP.MAKS_UNGGAH_MB * 1024 * 1024) gagal_('Ukuran file melebihi ' + APP.MAKS_UNGGAH_MB + ' MB.');
  var bytes = Utilities.base64Decode(data);
  var blob = Utilities.newBlob(bytes, String(file.mime || 'application/octet-stream'), nama);
  var f = folderAplikasi_(subfolder).createFile(blob);
  try {
    // Siswa tidak memakai akun Google, jadi file dibagikan "siapa saja yang memiliki tautan".
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Tidak dapat membagikan file dengan tautan (kebijakan domain?): ' + e);
  }
  return { fileId: f.getId(), url: 'https://drive.google.com/file/d/' + f.getId() + '/view', namaFile: nama, ukuran: bytes.length };
}

function buangFile_(fileId) {
  if (!fileId) return;
  try {
    DriveApp.getFileById(fileId).setTrashed(true);
  } catch (e) {
    console.warn('Gagal membuang file ' + fileId + ': ' + e);
  }
}

/** Buat Google Spreadsheet baru berisi tabel, bagikan via tautan, kembalikan URL-nya. */
function eksporKeSheet_(judul, header, rows) {
  var ss = SpreadsheetApp.create(judul);
  var sh = ss.getSheets()[0];
  var data = [header].concat(rows).map(function (r) {
    return r.map(function (v) { return v === null || v === undefined ? '' : typeof v === 'string' ? dbLindungiTeks_(v) : v; });
  });
  sh.getRange(1, 1, data.length, header.length).setValues(data);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  var file = DriveApp.getFileById(ss.getId());
  try {
    file.moveTo(folderAplikasi_('Ekspor'));
  } catch (e) {
    console.warn('Gagal memindahkan file ekspor: ' + e);
  }
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Gagal membagikan file ekspor: ' + e);
  }
  return { url: ss.getUrl(), nama: judul };
}
