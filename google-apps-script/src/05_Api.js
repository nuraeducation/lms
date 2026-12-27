/**
 * Pintu masuk tunggal dari tampilan (GitHub Pages & aplikasi HP): doPost → api({action, token, payload}).
 * Setiap aksi memiliki daftar peran yang diizinkan. Aksi penulisan dijalankan dengan LockService
 * agar aman ketika banyak pengguna menyimpan data bersamaan.
 *
 * Satu panggilan ke Apps Script butuh 1–2 detik walaupun pekerjaannya ringan, jadi beberapa pembacaan dapat digabung:
 *   {action: 'banyak', token, payload: {daftar: [{action, payload}, …]}} → {ok, data: {hasil: [{ok, data}, …]}}
 *   {action: 'trainer.materi.simpan', token, payload, lalu: [{action, payload}, …]} → {ok, data, lalu: [{ok, data}, …]}
 * `lalu` = data yang dibaca segera setelah penyimpanan berhasil; nilai payload '$id' diganti id data yang baru disimpan.
 * Hanya aksi bertanda `paket` yang dapat digabung. Daftarnya di sisi tampilan: AKSI_BACA di web/Data.js (dijaga tes).
 */

// Ditulis sebagai teks agar tidak bergantung pada urutan pemuatan file.
var SEMUA = ['ADMIN', 'TRAINER', 'SISWA'];
var STAF = ['ADMIN', 'TRAINER'];
var HANYA_ADMIN = ['ADMIN'];

var RUTE_CACHE = null;

/** Paling banyak aksi baca dalam satu permintaan gabungan. */
var MAKS_PAKET = 15;

/** Nama aksi "beranda" dalam permintaan gabungan: beranda sesuai peran pemilik sesi (dipakai saat login). */
var BERANDA_PERAN = { ADMIN: 'admin.beranda', TRAINER: 'trainer.beranda', SISWA: 'siswa.beranda' };

/**
 * publik: tanpa login. peran: peran yang boleh. tulis: dijalankan di dalam kunci tulis dengan data segar.
 * paket: membaca data untuk ditampilkan, boleh digabung (lihat di atas). tabel: yang dibaca aksi ini, diambil dari cache
 * sekaligus (dbPraBaca_); bila ada yang terlewat, tabel itu tetap terbaca, hanya lebih lambat.
 */
function daftarRute_() {
  if (RUTE_CACHE) return RUTE_CACHE;
  RUTE_CACHE = {
    // Umum
    'app.info': { publik: true, paket: true, tabel: ['Pengaturan'], fn: apiInfo_ },
    'auth.login': { publik: true, tulis: true, fn: function (ctx) { return authLogin_(ctx.payload); } },
    'auth.logout': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: function (ctx) { authLogout_(ctx.token); return true; } },
    'auth.saya': { peran: SEMUA, paket: true, tabel: [], bolehWajibGanti: true, fn: function (ctx) { return { user: penggunaPublik_(ctx.user) }; } },
    'auth.gantiSandi': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: authGantiSandi_ },
    'profil.simpan': { peran: SEMUA, tulis: true, fn: profilSimpan_ },
    'kelas.daftar': { peran: SEMUA, paket: true, tabel: ['Kelas', 'PolaJadwal'], fn: kelasDaftarRingkas_ },
    // Notifikasi (kotak masuk semua peran; kirim untuk trainer & admin)
    'notif.ringkas': { peran: SEMUA, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal'], fn: notifRingkas_ },
    'notif.daftar': { peran: SEMUA, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal', 'Ruang', 'Pengaturan'], fn: notifDaftar_ },
    'notif.dibaca': { peran: SEMUA, tulis: true, fn: notifTandaiDibaca_ },
    'notif.opsi': { peran: STAF, paket: true, tabel: ['Pengaturan', 'Kelas', 'PolaJadwal'], fn: notifOpsi_ },
    'notif.templatJadwal': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Pertemuan', 'Pengaturan'], fn: notifTemplatJadwal_ },
    // Tanpa `tulis`: menulis di dalam kunci sendiri, lalu mengirim WhatsApp di luar kunci.
    'notif.kirim': { peran: STAF, fn: notifKirim_ },
    'notif.terkirim': { peran: STAF, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal', 'Ruang', 'PesanWA'], fn: notifTerkirim_ },
    'notif.hapus': { peran: STAF, tulis: true, fn: notifHapus_ },
    'notif.pengingat': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Notifikasi', 'NotifDibaca', 'Pertemuan'], fn: notifPengingat_ },
    'notif.pengingat.simpan': { peran: HANYA_ADMIN, tulis: true, fn: notifPengingatSimpan_ },
    'notif.pengingat.jalankan': { peran: HANYA_ADMIN, fn: notifPengingatJalankan_ },
    // Notifikasi push untuk aplikasi Android, iPhone/iPad dari Layar Utama, Chrome, Edge, Firefox. Lihat 18_Push.js.
    'push.kunci': { peran: SEMUA, fn: pushKunciApi_ },
    'push.daftar': { peran: SEMUA, tulis: true, fn: pushDaftar_ },
    'push.siap': { peran: SEMUA, tulis: true, fn: pushSiap_ },
    'push.hapus': { peran: SEMUA, tulis: true, fn: pushHapus_ },
    'push.uji': { peran: SEMUA, fn: pushUji_ },
    // Unggah lampiran (tanpa kunci: tidak menulis ke database, hanya ke Google Drive)
    'file.unggah': { peran: SEMUA, fn: fileUnggah_ },
    'file.bertahap.mulai': { peran: SEMUA, fn: fileBertahapMulai_ },
    'file.bertahap.kirim': { peran: SEMUA, fn: fileBertahapKirim_ },

    // Siswa
    'siswa.beranda': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Jawaban', 'Evaluasi', 'Materi', 'v:Soal', 'soal:jumlah'], fn: siswaBeranda_ },
    'siswa.materi': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Materi'], fn: siswaMateri_ },
    'siswa.evaluasi': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: siswaEvaluasi_ },
    // Menulis hanya bila waktu mengerjakan sudah habis atau ujian dibuka di perangkat ini, dengan kuncinya sendiri (cbtTulis_).
    'siswa.evaluasi.detail': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: siswaEvaluasiDetail_ },
    'siswa.evaluasi.mulai': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiMulai_ },
    'siswa.evaluasi.kirim': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiKirim_ },
    // Ujian CBT: simpan otomatis (cepat, tanpa antre kunci) & pindah bagian berwaktu.
    'siswa.cbt.simpan': { peran: [PERAN.SISWA], tabel: ['Evaluasi', 'v:Soal'], fn: siswaCbtSimpan_ },
    'siswa.cbt.bagian': { peran: [PERAN.SISWA], tulis: true, fn: siswaCbtBagian_ },
    'siswa.nilai': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: siswaNilai_ },
    'siswa.jadwal': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Presensi', 'Pertemuan'], fn: siswaJadwal_ },
    'siswa.pts': { peran: [PERAN.SISWA], paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Pertemuan', 'Pengampu', 'PTS'], fn: siswaPts_ },
    'siswa.pts.ajukan': { peran: [PERAN.SISWA], tulis: true, fn: siswaPtsAjukan_ },
    'siswa.pts.batal': { peran: [PERAN.SISWA], tulis: true, fn: siswaPtsBatal_ },

    // Trainer (admin juga boleh, untuk semua kelas)
    'trainer.beranda': { peran: STAF, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal', 'Pertemuan', 'Evaluasi', 'Jawaban', 'Materi'], fn: trainerBeranda_ },
    'trainer.kelas': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal'], fn: trainerKelas_ },
    'trainer.materi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Materi'], fn: trainerMateri_ },
    'trainer.materi.simpan': { peran: STAF, tulis: true, fn: trainerMateriSimpan_ },
    'trainer.materi.hapus': { peran: STAF, tulis: true, fn: trainerMateriHapus_ },
    'trainer.materi.terbit': { peran: STAF, tulis: true, fn: trainerMateriTerbit_ },
    'trainer.materi.salin': { peran: STAF, tulis: true, fn: trainerMateriSalin_ },
    'trainer.evaluasi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: trainerEvaluasi_ },
    'trainer.evaluasi.detail': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerEvaluasiDetail_ },
    'trainer.evaluasi.simpan': { peran: STAF, tulis: true, fn: trainerEvaluasiSimpan_ },
    'trainer.evaluasi.hapus': { peran: STAF, tulis: true, fn: trainerEvaluasiHapus_ },
    'trainer.evaluasi.hasil': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerEvaluasiHasil_ },
    'trainer.evaluasi.ekspor': { peran: STAF, tulis: true, fn: trainerEvaluasiEkspor_ },
    'trainer.evaluasi.umumkan': { peran: STAF, tulis: true, fn: trainerEvaluasiUmumkan_ },
    'trainer.evaluasi.berkas': { peran: STAF, fn: trainerEvaluasiBerkas_ },
    'trainer.soal.konversi': { peran: STAF, fn: trainerSoalKonversi_ },
    'trainer.soal.gambar': { peran: STAF, fn: trainerSoalGambar_ },
    'trainer.soal.layanan': { peran: STAF, fn: trainerSoalLayanan_ },
    'trainer.cbt.pantau': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerCbtPantau_ },
    'trainer.cbt.aksi': { peran: STAF, tulis: true, fn: trainerCbtAksi_ },
    'trainer.cbt.akhiriSemua': { peran: STAF, tulis: true, fn: trainerCbtAkhiriSemua_ },
    'trainer.cbt.token': { peran: STAF, tulis: true, fn: trainerCbtToken_ },
    'trainer.jawaban.detail': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerJawabanDetail_ },
    'trainer.jawaban.nilai': { peran: STAF, tulis: true, fn: trainerJawabanNilai_ },
    'trainer.jawaban.reset': { peran: STAF, tulis: true, fn: trainerJawabanReset_ },
    'trainer.jadwal': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Presensi', 'Pertemuan'], fn: trainerJadwal_ },
    'trainer.presensi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Presensi', 'Pertemuan'], fn: trainerPresensi_ },
    'trainer.presensi.simpan': { peran: STAF, tulis: true, fn: trainerPresensiSimpan_ },
    'trainer.rekap': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Evaluasi', 'Jawaban', 'Pertemuan', 'Presensi'], fn: trainerRekap_ },
    'trainer.rekap.ekspor': { peran: STAF, tulis: true, fn: trainerRekapEkspor_ },

    // Admin
    'admin.beranda': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Pertemuan', 'PTS', 'Log'], fn: adminBeranda_ },
    'admin.pengguna': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas'], fn: adminPengguna_ },
    'admin.pengguna.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaSimpan_ },
    'admin.pengguna.resetSandi': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaResetSandi_ },
    'admin.pengguna.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaHapus_ },
    'admin.pengguna.impor': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaImpor_ },
    'admin.kelas': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal'], fn: adminKelas_ },
    'admin.kelas.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasSimpan_ },
    'admin.kelas.anggota': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasAnggota_ },
    'admin.kelas.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasHapus_ },
    'admin.ruang': { peran: HANYA_ADMIN, paket: true, tabel: ['Ruang', 'Pertemuan'], fn: adminRuang_ },
    'admin.ruang.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangSimpan_ },
    'admin.ruang.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangHapus_ },
    'admin.dataAwal.nura': { peran: HANYA_ADMIN, tulis: true, fn: function (ctx) { return ctx.payload.pratinjau ? DATA_AWAL_NURA : adminDataAwalNura_(ctx); } },
    'admin.pengampu': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pengampu'], fn: adminPengampu_ },
    'admin.pengampu.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPengampuSimpan_ },
    'admin.pengampu.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPengampuHapus_ },
    'admin.pts': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Pengampu', 'Pengaturan', 'PTS'], fn: adminPts_ },
    'admin.pts.jadwalkan': { peran: HANYA_ADMIN, tulis: true, fn: adminPtsJadwalkan_ },
    'admin.pts.tolak': { peran: HANYA_ADMIN, tulis: true, fn: adminPtsTolak_ },
    'admin.pola': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal'], fn: adminPola_ },
    'admin.pola.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaSimpan_ },
    'admin.pola.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaHapus_ },
    'admin.pertemuan': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Pengaturan'], fn: adminPertemuan_ },
    'admin.pertemuan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanSimpan_ },
    'admin.pertemuan.status': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanStatus_ },
    'admin.pertemuan.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanHapus_ },
    'admin.jadwal.buat': { peran: HANYA_ADMIN, tulis: true, fn: adminJadwalBuat_ },
    'admin.unggahan': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pengampu', 'Pengaturan', 'PolaJadwal', 'Pertemuan', 'UnggahanJadwal', 'Notifikasi', 'NotifDibaca'], fn: adminUnggahan_ },
    // Hanya memeriksa (pratinjau), tidak menulis.
    'admin.unggahan.periksa': { peran: HANYA_ADMIN, tabel: ['Kelas', 'Ruang', 'Pengampu', 'Pengaturan', 'Pertemuan', 'Presensi', 'UnggahanJadwal', 'Notifikasi'], fn: adminUnggahanPeriksa_ },
    // Tanpa `tulis`: menulis di dalam kunci sendiri; pemicu pesan terjadwal dipasang di luar kunci.
    'admin.unggahan.simpan': { peran: HANYA_ADMIN, fn: adminUnggahanSimpan_ },
    'admin.unggahan.kirim': { peran: HANYA_ADMIN, fn: adminUnggahanKirim_ },
    'admin.unggahan.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminUnggahanHapus_ },
    'admin.pengaturan': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan'], fn: adminPengaturan_ },
    'admin.pengaturan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPengaturanSimpan_ },
    'admin.otomasi.atur': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiAtur_ },
    'admin.otomasi.jalankan': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiJalankan_ },
    'admin.log': { peran: HANYA_ADMIN, paket: true, tabel: ['Log'], fn: adminLog_ },
    'admin.wa': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'PesanWA'], fn: adminWa_ },
    'admin.wa.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminWaSimpan_ },
    'admin.wa.kelas': { peran: HANYA_ADMIN, tulis: true, fn: adminWaKelas_ },
    'admin.wa.grup': { peran: HANYA_ADMIN, fn: adminWaGrup_ },
    'admin.wa.tes': { peran: HANYA_ADMIN, fn: adminWaTes_ },
    'admin.wa.pratinjau': { peran: HANYA_ADMIN, fn: adminWaPratinjau_ },
    'admin.wa.kirim': { peran: HANYA_ADMIN, fn: adminWaKirim_ },
    'admin.wa.proses': { peran: HANYA_ADMIN, fn: adminWaProses_ },
    'admin.wa.batal': { peran: HANYA_ADMIN, tulis: true, fn: adminWaBatal_ },
    'admin.wa.jalankan': { peran: HANYA_ADMIN, fn: adminWaJalankan_ },
  };
  return RUTE_CACHE;
}

/** Rute sebuah aksi, atau null bila tidak dikenal. */
function ruteAksi_(aksi) {
  var semua = daftarRute_();
  aksi = String(aksi || '');
  return Object.prototype.hasOwnProperty.call(semua, aksi) ? semua[aksi] : null;
}

/** Fungsi yang dipanggil dari browser. Selalu mengembalikan {ok, data} atau {ok:false, error}. */
function api(req) {
  dbReset_();
  PUSH.antre = [];
  PUSH.konfirmasi = [];
  try {
    req = req || {};
    if (req.action === 'banyak') return apiBanyak_(req);
    var hasil = apiJalankan_(req);
    if (hasil.ok && Array.isArray(req.lalu) && req.lalu.length) hasil.lalu = apiLalu_(req, hasil.data);
    return hasil;
  } catch (e) {
    return apiGalat_(e);
  } finally {
    PUSH.antre = [];
    PUSH.konfirmasi = [];
    dbReset_();
  }
}

/**
 * Jalankan satu aksi dan bungkus hasilnya; tidak pernah melempar galat. user = hasil authPengguna_ bila sesi sudah
 * diperiksa (permintaan gabungan), undefined bila belum.
 */
function apiJalankan_(req, user) {
  try {
    var rute = ruteAksi_(req.action);
    if (!rute) gagal_('Aksi tidak dikenal.');
    var ctx = { token: req.token || '', payload: req.payload || {}, user: null };
    if (user === undefined) dbPraBaca_((rute.publik ? [] : ['sesi:' + ctx.token, 'Pengguna']).concat(rute.tabel || []));
    if (!rute.publik) {
      ctx.user = user === undefined ? authPengguna_(ctx.token) : user && dbSalin_(user);
      if (!ctx.user) return { ok: false, kode: 'AUTH', error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' };
      if (rute.peran.indexOf(ctx.user.peran) < 0) gagal_('Anda tidak memiliki akses ke fitur ini.');
      if (ctx.user.wajibGantiSandi && !rute.bolehWajibGanti) {
        return { ok: false, kode: 'GANTI_SANDI', error: 'Silakan ganti kata sandi Anda terlebih dahulu.' };
      }
    }
    var data = rute.tulis ? denganKunci_(function () { dbPastikanModeTulis_(); return rute.fn(ctx); }) : rute.fn(ctx);
    // Notifikasi yang dibuat aksi ini: kirim push ke perangkat penerima setelah kunci tulis dilepas.
    if (PUSH.antre.length || PUSH.konfirmasi.length) pushKirimAntrean_();
    return { ok: true, data: jsonAman_(data === undefined ? null : data) };
  } catch (e) {
    return apiGalat_(e);
  }
}

/** Galat → jawaban untuk klien. Pesan galat tak terduga tidak ditampilkan, hanya kode rujukannya di log. */
function apiGalat_(e) {
  if (e instanceof AppError_ || (e && e.name === 'AppError')) {
    var r = { ok: false, error: e.message };
    if (e.kode === 'BENTROK') r.kode = e.kode; // klien dapat menawarkan "muat ulang"
    return r;
  }
  var ref = Utilities.getUuid().slice(0, 8);
  console.error('[' + ref + '] ' + (e && e.stack ? e.stack : e));
  return { ok: false, error: 'Terjadi kesalahan pada server (kode ' + ref + '). Coba lagi atau hubungi admin.' };
}

/** Aksi "banyak": beberapa pembacaan dalam satu permintaan. */
function apiBanyak_(req) {
  var daftar = req.payload && req.payload.daftar;
  if (!Array.isArray(daftar) || !daftar.length || daftar.length > MAKS_PAKET) gagal_('Permintaan gabungan tidak valid.');
  return { ok: true, data: { hasil: apiBaca_(daftar, req.token) } };
}

/**
 * Pembacaan yang diminta bersama penyimpanan (`lalu`), agar halaman langsung menampilkan data terbaru tanpa permintaan
 * kedua. Penyimpanannya sudah berhasil, jadi kegagalan di sini tidak pernah membuatnya tampak gagal.
 */
function apiLalu_(req, data) {
  try {
    dbKembaliBaca_();
    var lalu = req.lalu.map(function (x) {
      var isi = x && x.payload && typeof x.payload === 'object' ? Object.assign({}, x.payload) : {};
      Object.keys(isi).forEach(function (k) { if (isi[k] === '$id') isi[k] = (data && data.id) || ''; });
      return { action: x && x.action, payload: isi };
    });
    return apiBaca_(lalu, req.action === 'auth.login' ? data.token : req.token);
  } catch (e) {
    console.warn('Data sesudah ' + req.action + ' tidak terbaca: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/** Jalankan beberapa aksi baca: sesi diperiksa sekali, tiap tabel dimuat sekali, dan hasilnya terpisah per aksi. */
function apiBaca_(daftar, token) {
  daftar = daftar.slice(0, MAKS_PAKET).map(function (x) {
    x = x && typeof x === 'object' ? x : {};
    return { action: String(x.action || ''), payload: x.payload && typeof x.payload === 'object' ? x.payload : {} };
  });
  token = typeof token === 'string' ? token : '';
  var user; // undefined = sesi belum diperiksa
  var aksi = daftar.map(function (x) { return x.action; });
  if (aksi.indexOf('beranda') >= 0) {
    user = authPengguna_(token);
    aksi = aksi.map(function (a) { return a === 'beranda' ? (user && BERANDA_PERAN[user.peran]) || 'auth.saya' : a; });
  }
  var rute = aksi.map(function (a) {
    var r = ruteAksi_(a);
    return r && r.paket ? r : null;
  });
  var tabel = [];
  rute.forEach(function (r) { if (r) tabel = tabel.concat(r.publik ? [] : ['sesi:' + token, 'Pengguna'], r.tabel || []); });
  dbPraBaca_(tabel);
  if (user === undefined && rute.some(function (r) { return r && !r.publik; })) user = authPengguna_(token);
  return aksi.map(function (a, i) {
    var h = rute[i]
      ? apiJalankan_({ action: a, token: token, payload: daftar[i].payload }, user || null)
      : { ok: false, kode: 'PAKET', error: 'Aksi ini tidak dapat digabung.' };
    if (a !== daftar[i].action) h.action = a; // nama aksi sebenarnya untuk "beranda"
    return h;
  });
}

/** Jalankan fn dengan kunci tulis (aman dipanggil bertingkat: bila kunci sudah dipegang, langsung jalan). */
function denganKunci_(fn) {
  if (DB.terkunci) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) gagal_('Server sedang sibuk. Silakan coba lagi sebentar lagi.');
  DB.terkunci = true;
  var berhasil = false;
  try {
    var hasil = fn();
    berhasil = true;
    return hasil;
  } finally {
    try {
      dbTuntaskanTulis_(berhasil);
    } finally {
      DB.terkunci = false;
      lock.releaseLock();
    }
  }
}

/** Pastikan jawaban berupa JSON murni (tanpa objek Date) dan tanpa kolom internal. */
function jsonAman_(data) {
  return JSON.parse(JSON.stringify(data, function (k, v) { return k === '_row' ? undefined : v; }));
}

/** payload {layanan: true}: sertakan keadaan pembaca Google Drive (dipakai pembaruan server otomatis). */
function apiInfo_(ctx) {
  var p = pengaturanSemua_();
  var info = {
    nama: p.namaLembaga,
    zonaWaktu: zonaWaktu_(),
    hariIni: hariIni_(),
    jam: Date.now(), // tanggal di tampilan tetap benar walaupun jam HP salah setel
    versi: APP.VERSI,
    ekstensiDiblokir: p.ekstensiDiblokir,
    mapelReguler: MAPEL_REGULER,
  };
  if (ctx && ctx.payload && ctx.payload.layanan === true) {
    var s = statusDrive_();
    info.drive = { terpasang: s.terpasang, aktif: s.aktif };
  }
  return info;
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
    kelasNama: m.jenis === 'PTS' ? 'PTS · ' + (namaDari_(peta.pengguna, m.siswaId) || 'siswa') : namaDari_(peta.kelas, m.kelasId),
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

/** Nama file yang aman untuk Drive; ekstensi yang diblokir admin ditolak. */
function namaFileSah_(nama) {
  nama = vTeks_(nama, 'Nama file', { wajib: true, maks: TANPA_BATAS }).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  if (nama.length > 250) {
    var titik = nama.lastIndexOf('.');
    var ekor = titik > 0 && nama.length - titik <= 12 ? nama.slice(titik) : '';
    nama = nama.slice(0, 250 - ekor.length) + ekor;
  }
  var ext = nama.lastIndexOf('.') > 0 ? nama.slice(nama.lastIndexOf('.') + 1).toLowerCase() : '';
  if (ext && pengaturanSemua_().ekstensiDiblokir.indexOf(ext) >= 0) gagal_('File .' + ext + ' tidak diizinkan oleh admin.');
  return nama;
}

function mimeSah_(mime) {
  mime = String(mime || '').toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime) && mime.length <= 120 ? mime : 'application/octet-stream';
}

/**
 * Simpan unggahan ke Drive. file = {nama, mime, data(base64)} untuk file kecil (sekali kirim), atau
 * {fileId} untuk file besar yang sudah diunggah bertahap (lihat 17_UnggahBertahap.js); syarat = {user, untuk, evaluasiId}.
 * Semua jenis file & ukuran diterima, kecuali ekstensi yang diblokir admin di Pengaturan.
 * privat = file khusus staf (file sumber soal): tidak dibagikan lewat tautan.
 */
function simpanFile_(file, subfolder, syarat, privat) {
  file = file || {};
  if (file.fileId && syarat) {
    var cek = { untuk: syarat.untuk };
    if (syarat.evaluasiId) cek.evaluasiId = syarat.evaluasiId;
    var m = lampiranSah_(file, syarat.user, null, cek);
    return { fileId: m.fileId, url: 'https://drive.google.com/file/d/' + m.fileId + '/view', namaFile: m.namaFile, ukuran: m.ukuran, mime: m.mime };
  }
  var nama = namaFileSah_(file.nama);
  var data = String(file.data || '').replace(/\s/g, '');
  if (!data) gagal_('File "' + nama + '" kosong atau gagal dibaca.');
  var mime = mimeSah_(file.mime);
  var bytes = Utilities.base64Decode(data);
  var blob = Utilities.newBlob(bytes, mime, nama);
  var f = folderAplikasi_(subfolder).createFile(blob);
  if (!privat) bagikanFile_(f);
  return { fileId: f.getId(), url: 'https://drive.google.com/file/d/' + f.getId() + '/view', namaFile: nama, ukuran: bytes.length, mime: mime };
}

/** Siswa tidak memakai akun Google, jadi file untuk siswa dibagikan "siapa saja yang memiliki tautan". */
function bagikanFile_(f) {
  try {
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Tidak dapat membagikan file dengan tautan (kebijakan domain?): ' + e);
  }
}

var JAM_UNGGAHAN_SEMENTARA = 6;

/**
 * Unggah satu lampiran lebih dulu (sebelum formulir disimpan), agar banyak file dapat dilampirkan
 * tanpa satu permintaan yang terlalu besar. Bukti unggahan disimpan sementara di cache dan diperiksa
 * saat formulir disimpan, sehingga pengguna hanya dapat melampirkan file yang ia unggah sendiri.
 *   payload: {file, untuk: 'EVALUASI'|'SUMBER'|'ESAI', evaluasiId?} (SUMBER = file sumber soal, khusus staf)
 */
function fileUnggah_(ctx) {
  var p = ctx.payload;
  var user = ctx.user;
  var untuk = vPilihan_(p.untuk, ['EVALUASI', 'SUMBER', 'ESAI'], 'Tujuan unggahan');
  var folder = TUJUAN_UNGGAH[untuk];
  var evaluasiId = '';
  if (untuk !== 'ESAI') {
    if (user.peran === PERAN.SISWA) gagal_('Anda tidak memiliki akses ke fitur ini.');
    if (!kelasAksesStaf_(user).length) gagal_('Anda belum memiliki kelas.');
  } else {
    if (user.peran !== PERAN.SISWA) gagal_('Unggahan jawaban hanya untuk siswa.');
    var ev = evaluasiUntukSiswa_(user, p.evaluasiId);
    var j = jawabanSiswa_(ev.id, user.id);
    if (ev.tipe !== 'KUIS' || !j || j.status !== 'DIKERJAKAN') gagal_('Kuis tidak sedang dikerjakan.');
    evaluasiId = ev.id;
  }
  return catatUnggahan_(simpanFile_(p.file, folder, null, untuk === 'SUMBER'), user, untuk, evaluasiId);
}
/** Catat unggahan yang belum dipakai formulir (lihat lampiranSah_) → metadata lampiran. */
function catatUnggahan_(f, user, untuk, evaluasiId) {
  var meta = { fileId: f.fileId, namaFile: f.namaFile, ukuran: f.ukuran, mime: f.mime };
  try {
    CacheService.getScriptCache().put(
      'unggah:' + f.fileId,
      JSON.stringify(Object.assign({ userId: user.id, untuk: untuk, evaluasiId: evaluasiId || '' }, meta)),
      JAM_UNGGAHAN_SEMENTARA * 3600,
    );
  } catch (e) {
    console.warn('Gagal mencatat unggahan sementara: ' + e);
  }
  return meta;
}

/**
 * Pastikan lampiran yang dikirim browser sah: sudah terpasang sebelumnya (lama) atau baru saja
 * diunggah oleh pengguna ini. Metadata selalu diambil dari server, bukan dari browser.
 */
function lampiranSah_(item, user, lama, syarat) {
  if (!item || !item.fileId) return null;
  var id = String(item.fileId);
  if (lama && lama[id]) return lama[id];
  var raw = null;
  try {
    raw = CacheService.getScriptCache().get('unggah:' + id);
  } catch (e) {
    raw = null;
  }
  var meta = raw ? JSON.parse(raw) : null;
  var cocok = meta && meta.userId === user.id && (!syarat || Object.keys(syarat).every(function (k) { return meta[k] === syarat[k]; }));
  if (!cocok) gagal_('Lampiran "' + String(item.namaFile || id).slice(0, 80) + '" sudah kedaluwarsa atau tidak valid. Hapus lalu unggah ulang file tersebut.');
  return { fileId: meta.fileId, namaFile: meta.namaFile, ukuran: meta.ukuran, mime: meta.mime };
}

/** Kumpulkan fileId dari lampiran (objek tunggal, daftar, atau peta {kunci: lampiran}). */
function idLampiran_(x) {
  if (!x) return [];
  if (Array.isArray(x)) return x.map(function (l) { return l && l.fileId; }).filter(Boolean);
  if (x.fileId) return [x.fileId];
  return Object.keys(x).map(function (k) { return x[k] && x[k].fileId; }).filter(Boolean);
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
    return r.map(function (v) {
      if (v === null || v === undefined) return '';
      if (typeof v !== 'string') return v;
      // Satu sel Sheets maksimal 50.000 karakter; teks utuh tetap tersimpan di aplikasi.
      if (v.length > DB_BATAS_SEL) v = v.slice(0, DB_BATAS_SEL) + ' … (terpotong, lihat selengkapnya di aplikasi)';
      return dbLindungiTeks_(v);
    });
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
