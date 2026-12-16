/**
 * Titik masuk: web app (doGet), penyiapan database (setup), menu & pemicu sederhana Spreadsheet.
 */

function doGet() {
  var nama = APP.NAMA_DEFAULT;
  try {
    nama = pengaturanSemua_().namaLembaga;
  } catch (e) {
    // database belum disiapkan; halaman tetap tampil dan memberi petunjuk
  } finally {
    dbReset_();
  }
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(nama + ' — LMS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

/**
 * API untuk tampilan yang dihosting di luar Google (mis. GitHub Pages).
 * Browser mengirim POST berisi JSON {action, token, payload} dengan Content-Type text/plain
 * (permintaan "sederhana", tanpa preflight CORS). Permintaan hanya diteruskan ke api(), sehingga
 * pemeriksaan sesi, peran, dan kunci tulis sama persis dengan google.script.run.
 */
function doPost(e) {
  var hasil;
  var req = null;
  try {
    req = JSON.parse(e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '');
  } catch (err) {
    req = null;
  }
  if (!req || typeof req !== 'object' || Array.isArray(req) || typeof req.action !== 'string') {
    hasil = { ok: false, error: 'Permintaan tidak valid.' };
  } else {
    hasil = api({ action: req.action, token: typeof req.token === 'string' ? req.token : '', payload: req.payload && typeof req.payload === 'object' ? req.payload : {} });
  }
  return ContentService.createTextOutput(JSON.stringify(hasil)).setMimeType(ContentService.MimeType.JSON);
}

/** Dipakai di Index.html: <?!= include('Styles'); ?> */
function include(nama) {
  if (['Styles', 'Logo', 'App', 'ImporSoal', 'ViewsSiswa', 'ViewsTrainer', 'ViewsAdmin'].indexOf(nama) < 0) throw new Error('File tidak dikenal.');
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}

/**
 * Fungsi publik di Apps Script dapat dipanggil dari browser lewat google.script.run.
 * Penjaga ini memastikan setup & menu hanya dijalankan oleh pemilik/editor Spreadsheet
 * (dari editor Apps Script atau menu Google Sheets), bukan oleh pengunjung web app.
 */
function pastikanPengelola_() {
  var email = '';
  try {
    email = Session.getActiveUser().getEmail();
  } catch (e) {
    email = '';
  }
  if (!email) throw new Error('Hanya dapat dijalankan oleh pemilik/editor dari editor Apps Script atau menu Google Sheets.');
  var pemilik = '';
  try {
    pemilik = Session.getEffectiveUser().getEmail();
  } catch (e) {
    pemilik = '';
  }
  if (email === pemilik) return;
  var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (id) {
    var file = DriveApp.getFileById(id);
    var editor = file.getEditors().map(function (u) { return u.getEmail(); });
    if (editor.indexOf(email) >= 0 || file.getOwner().getEmail() === email) return;
  }
  throw new Error('Akun ' + email + ' tidak berhak menjalankan fungsi ini.');
}

/**
 * Jalankan SEKALI dari editor Apps Script (pilih fungsi "setup" lalu klik Jalankan).
 * Membuat tab-tab database, folder Drive, pengaturan bawaan, dan akun admin pertama.
 * Aman dijalankan ulang untuk memperbaiki kolom/tab yang hilang.
 */
function setup() {
  pastikanPengelola_();
  dbReset_();
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty('DB_ID');
  if (id) {
    try {
      ss = SpreadsheetApp.openById(id);
    } catch (e) {
      ss = null;
    }
  }
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.create('Nura LMS - Database');
  props.setProperty('DB_ID', ss.getId());
  DB.ss = ss;

  Object.keys(SKEMA).forEach(function (tabel) {
    var sh = ss.getSheetByName(tabel) || ss.insertSheet(tabel);
    var kolom = SKEMA[tabel].kolom;
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
    var kosong = header.every(function (h) { return !h; });
    if (kosong) {
      sh.getRange(1, 1, 1, kolom.length).setValues([kolom]);
    } else {
      var kurang = kolom.filter(function (c) { return header.indexOf(c) < 0; });
      if (kurang.length) sh.getRange(1, header.length + 1, 1, kurang.length).setValues([kurang]);
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#e6f4f1');
  });
  ['Sheet1', 'Lembar1', 'Lembar 1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  DB.modeTulis = true;
  var ada = indeksBy_(dbSemua_('Pengaturan'), 'kunci');
  dbTambahBanyak_(
    'Pengaturan',
    Object.keys(PENGATURAN_DEFAULT)
      .filter(function (k) { return !ada[k]; })
      .map(function (k) { return { kunci: k, nilai: PENGATURAN_DEFAULT[k].nilai, keterangan: PENGATURAN_DEFAULT[k].ket }; }),
  );

  var folder = folderAplikasi_();
  ['Materi', 'Tugas Siswa', 'Lampiran Evaluasi', 'Jawaban Siswa', 'Ekspor'].forEach(function (n) { folderAplikasi_(n); });

  var pesan = ['Database: ' + ss.getUrl(), 'Folder file: ' + folder.getUrl()];
  var adaAdmin = dbFilter_('Pengguna', function (u) { return u.peran === PERAN.ADMIN; }).length > 0;
  if (!adaAdmin) {
    var sandi = buatAkunAdmin_();
    pesan.push('AKUN ADMIN DIBUAT → username: admin  |  kata sandi: ' + sandi + '  (wajib diganti saat login pertama)');
  } else {
    pesan.push('Akun admin sudah ada. Lupa kata sandinya? Gunakan menu Nura LMS → Atur ulang sandi admin.');
  }
  if (pastikanPemicuBerkala_(true)) pesan.push('Pengingat les otomatis aktif (diperiksa setiap 10 menit).');
  catatLog_(null, 'SETUP', 'Database disiapkan');
  dbReset_();
  var teks = pesan.join('\n');
  // Kata sandi admin hanya ditampilkan di log eksekusi / dialog Sheets, tidak dikembalikan ke pemanggil.
  console.log(teks);
  try {
    SpreadsheetApp.getUi().alert('Nura LMS siap', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // dijalankan dari editor (bukan dari Spreadsheet) — lihat log eksekusi
  }
}

/** Membuat akun admin "admin" dengan kata sandi sementara acak; mengembalikan kata sandi itu. */
function buatAkunAdmin_() {
  var admin = { id: idBaru_('U'), peran: PERAN.ADMIN, nama: 'Administrator', username: 'admin', telepon: '', kelasIds: [], aktif: true, dibuat: sekarangIso_(), loginTerakhir: '' };
  var sandi = aturSandiPengguna_(admin, '');
  dbTambah_('Pengguna', admin);
  return sandi;
}

/**
 * Lupa kata sandi admin: buat kata sandi sementara baru untuk akun "admin" (atau admin pertama bila tidak ada),
 * aktifkan kembali akunnya, akhiri sesi lamanya, dan hapus hitungan login gagal. Bila belum ada admin sama sekali,
 * akun "admin" dibuat. Hanya pemilik/editor Spreadsheet; kata sandi hanya tampil di dialog Sheets / log eksekusi.
 */
function menuSandiAdmin() {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = denganKunci_(function () {
      dbPastikanModeTulis_();
      var admin = dbFilter_('Pengguna', function (u) { return u.peran === PERAN.ADMIN; });
      var u =
        admin.filter(function (a) { return String(a.username).toLowerCase() === 'admin'; })[0] ||
        admin.filter(function (a) { return a.aktif; })[0] ||
        admin[0];
      var sandi;
      if (!u) {
        sandi = buatAkunAdmin_();
        u = { username: 'admin' };
      } else {
        sandi = aturSandiPengguna_(u, '');
        dbUbah_('Pengguna', u.id, { hashSandi: u.hashSandi, garam: u.garam, wajibGantiSandi: true, aktif: true });
        authAkhiriSesi_(u.id);
      }
      CacheService.getScriptCache().remove('gagal:' + String(u.username).toLowerCase());
      catatLog_(null, 'RESET_SANDI_ADMIN', u.username);
      return { username: u.username, sandi: sandi };
    });
  } finally {
    dbReset_();
  }
  var teks =
    'Username: ' + hasil.username + '\nKata sandi sementara: ' + hasil.sandi +
    '\n\nLogin dengan data ini, lalu Anda akan diminta membuat kata sandi baru. Sesi login lama akun ini telah diakhiri.';
  console.log('SANDI ADMIN DIATUR ULANG → ' + teks.replace(/\n+/g, '  |  '));
  try {
    SpreadsheetApp.getUi().alert('Kata sandi admin diatur ulang', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // dijalankan dari editor — lihat log eksekusi
  }
}

/** Menu khusus di Google Spreadsheet untuk penanganan manual. */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Nura LMS')
      .addItem('Siapkan / perbaiki database', 'setup')
      .addItem('Atur ulang sandi admin', 'menuSandiAdmin')
      .addSeparator()
      .addItem('Buat jadwal pertemuan sekarang', 'menuBuatJadwal')
      .addItem('Rotasi ulang ruang (jadwal mendatang)', 'menuRotasiUlang')
      .addItem('Jalankan pemeliharaan harian', 'menuPemeliharaan')
      .addItem('Kirim pengingat les & WhatsApp sekarang', 'menuWhatsApp')
      .addSeparator()
      .addItem('Tampilkan tautan aplikasi', 'menuTautan')
      .addItem('Cek versi server', 'cekVersi')
      .addToUi();
  } catch (e) {
    // bukan skrip terikat Spreadsheet
  }
}

/** Saat data diubah langsung di Spreadsheet, cache tabel tersebut dibuang agar aplikasi langsung memakai data baru. */
function onEdit(e) {
  try {
    var nama = e.range.getSheet().getName();
    if (SKEMA[nama]) dbBumpVersi_(nama);
  } catch (err) {
    // cache tetap kedaluwarsa sendiri dalam 2 menit
  }
}

function menuJalankan_(judul, fn) {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = denganKunci_(function () {
      dbPastikanModeTulis_();
      return fn();
    });
  } finally {
    dbReset_();
  }
  var teks = JSON.stringify(hasil, null, 2);
  try {
    SpreadsheetApp.getUi().alert(judul, teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(judul + ': ' + teks);
  }
  return hasil;
}

function menuBuatJadwal() {
  return menuJalankan_('Jadwal dibuat', function () {
    var h = jadwalSinkron_({});
    catatLog_(null, 'JADWAL_BUAT', h);
    return h;
  });
}

function menuRotasiUlang() {
  return menuJalankan_('Ruang dirotasi ulang', function () {
    var h = jadwalSinkron_({ rotasiUlang: true });
    catatLog_(null, 'JADWAL_ROTASI_ULANG', h);
    return h;
  });
}

function menuPemeliharaan() {
  return menuJalankan_('Pemeliharaan selesai', function () { return jalankanOtomasiHarian_(null); });
}

function menuWhatsApp() {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = jalankanWhatsApp_(null);
  } finally {
    dbReset_();
  }
  delete hasil.rincian;
  var teks = JSON.stringify(hasil, null, 2);
  try {
    SpreadsheetApp.getUi().alert('Pengingat les & WhatsApp', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log('Pengingat les & WhatsApp: ' + teks);
  }
  return hasil;
}

/*
 * Versi kode di file ini. Sengaja ditulis terpisah dari APP.VERSI: bila proyek Apps Script masih berisi
 * kode LMS lama di file lain (mis. Code.gs), APP.VERSI ikut tertimpa versi lama, tetapi nilai ini tidak.
 */
var VERSI_KODE_INI_ = '1.10.0';

/**
 * Jalankan dari editor Apps Script (pilih fungsi "cekVersi" → Jalankan) atau menu Nura LMS → Cek versi server.
 * Memeriksa apakah kode yang berjalan benar-benar versi terbaru, dan memberi petunjuk mencocokkan penerapan
 * dengan alamat server yang dipakai GitHub Pages (NURA_API_URL).
 */
function cekVersi() {
  pastikanPengelola_();
  var berjalan = typeof APP !== 'undefined' && APP ? APP.VERSI : '?';
  var baris = [];
  if (berjalan !== VERSI_KODE_INI_) {
    baris.push('⚠️ MASALAH DITEMUKAN: kode yang berjalan versi ' + berjalan + ', padahal kode terbaru di proyek ini versi ' + VERSI_KODE_INI_ + '.');
    baris.push('Artinya masih ada kode LMS LAMA di file lain dalam proyek ini yang menimpa kode baru.');
    baris.push('Perbaikan: di daftar File (kiri), sisakan hanya Kode.gs dan Index.html. Hapus file .gs/.html lain (mis. Code.gs, Kode lama.gs). Simpan, lalu terapkan versi baru.');
  } else {
    baris.push('✅ Kode di proyek ini versi ' + VERSI_KODE_INI_ + ' dan tidak tertimpa kode lama.');
    baris.push('Bila GitHub Pages masih menyebut server versi lama, alamat NURA_API_URL menunjuk ke PENERAPAN atau PROYEK LAIN:');
    baris.push('1. Terapkan → Kelola penerapan: cocokkan "ID penerapan" dengan bagian setelah /s/ pada NURA_API_URL (lihat tombol "Cara memperbarui server" di LMS).');
    baris.push('2. Bila ada: klik ✏️ pada penerapan itu → Versi: Versi baru → Terapkan.');
    baris.push('3. Bila tidak ada: alamat itu milik proyek Apps Script lain. Salin "URL aplikasi web" penerapan di proyek ini ke NURA_API_URL (GitHub → Settings → Secrets and variables → Actions → Variables), lalu jalankan ulang alur kerja "Terbitkan Nura LMS ke GitHub Pages".');
  }
  baris.push('');
  baris.push('ID proyek Apps Script ini: ' + ScriptApp.getScriptId());
  try {
    var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
    if (id) baris.push('Database: ' + SpreadsheetApp.openById(id).getName());
  } catch (e) { /* abaikan */ }
  var teks = baris.join('\n');
  try {
    SpreadsheetApp.getUi().alert('Cek versi server Nura LMS', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(teks);
  }
  return { versiBerjalan: berjalan, versiKode: VERSI_KODE_INI_, cocok: berjalan === VERSI_KODE_INI_ };
}

function menuTautan() {
  pastikanPengelola_();
  var url = '';
  try {
    url = ScriptApp.getService().getUrl();
  } catch (e) {
    url = '';
  }
  var teks = url ? 'Tautan aplikasi: ' + url : 'Aplikasi belum di-deploy. Buka Apps Script → Deploy → New deployment → Web app.';
  try {
    SpreadsheetApp.getUi().alert('Nura LMS', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(teks);
  }
  return teks;
}
