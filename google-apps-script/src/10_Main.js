/**
 * Titik masuk: API untuk tampilan (doPost), petunjuk alamat tampilan (doGet), penyiapan database (setup), menu & pemicu
 * sederhana Spreadsheet. Kode.gs hanya berisi server & database; seluruh tampilan LMS berada di GitHub Pages.
 */

/** Alamat tampilan LMS di GitHub Pages. Diisi tools/build.mjs dari pages/alamat-tampilan.txt. */
var ALAMAT_TAMPILAN_ = '';

/** Alamat Apps Script yang dibuka langsung di browser: tunjukkan alamat tampilan LMS. */
function doGet() {
  var nama = APP.NAMA_DEFAULT;
  try {
    nama = pengaturanSemua_().namaLembaga;
  } catch (e) {
    // database belum disiapkan
  } finally {
    dbReset_();
  }
  var aman = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var alamat = aman(ALAMAT_TAMPILAN_);
  // Halaman Apps Script tidak boleh berpindah alamat sendiri: pengunjung yang mengetuk tautannya.
  var isi = alamat
    ? '<p>LMS kini dibuka dari alamat baru agar lebih cepat.</p>' +
      '<p><a class="tombol" href="' + alamat + '" target="_top">Buka Nura LMS</a></p>' +
      '<p>Username dan kata sandi tetap sama. Simpan alamat ini:<br><a href="' + alamat + '" target="_blank" rel="noopener">' + alamat + '</a></p>'
    : '<p>Server LMS aktif. Tampilannya dibuka dari GitHub Pages.</p>';
  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><style>' +
      'body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2b2a;background:#f3f7f6;text-align:center}' +
      'main{max-width:420px;margin:12vh auto 0;padding:32px 24px;background:#fff;border-radius:16px}' +
      'h1{font-size:22px;margin:0 0 8px}a{color:#0b6e63;word-break:break-word}small{color:#5b6b69}' +
      '.tombol{display:inline-block;padding:14px 28px;border-radius:10px;background:#0b6e63;color:#fff;font-weight:600;text-decoration:none}' +
      '</style></head><body><main><h1>' + aman(nama) + '</h1>' + isi + '<small>Server versi ' + aman(APP.VERSI) + '</small></main></body></html>'
  )
    .setTitle(nama + ' — LMS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * API untuk tampilan LMS (GitHub Pages & aplikasi HP).
 * Browser mengirim POST berisi JSON {action, token, payload, lalu?} dengan Content-Type text/plain (permintaan
 * "sederhana", tanpa preflight CORS). Sesi, peran, dan kunci tulis diperiksa oleh api(). ms = lama pengerjaannya di server.
 */
function doPost(e) {
  var mulai = Date.now();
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
    hasil = api({
      action: req.action,
      token: typeof req.token === 'string' ? req.token : '',
      payload: req.payload && typeof req.payload === 'object' ? req.payload : {},
      lalu: Array.isArray(req.lalu) ? req.lalu : null,
    });
  }
  hasil.ms = Date.now() - mulai;
  return ContentService.createTextOutput(JSON.stringify(hasil)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Fungsi publik di Apps Script dapat dipanggil dari halaman doGet lewat google.script.run.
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
  if (pastikanPemicuBerkala_(true)) pesan.push('Pengingat les otomatis aktif.');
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

/** Saat sel diubah langsung di Spreadsheet, cache tabel tersebut dibuang agar aplikasi langsung memakai data baru. */
function onEdit(e) {
  try {
    var nama = e.range.getSheet().getName();
    if (SKEMA[nama]) dbBumpVersi_(nama);
  } catch (err) {
    // cache tetap disegarkan sendiri dalam 10 menit
  }
}

/**
 * Pemicu "saat Spreadsheet berubah" (dipasang pastikanPemicuUbah_): menghapus, menyisipkan, atau mengurutkan baris secara
 * manual tidak dilaporkan onEdit, dan tidak diketahui tab mana yang berubah, jadi cache semua tabel dibuang.
 */
function otomasiPerubahan() {
  dbBumpVersi_(Object.keys(SKEMA));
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
var VERSI_KODE_INI_ = '1.17.0';

/** Alamat server (…/exec) yang dipakai GitHub Pages & aplikasi HP. Diisi tools/build.mjs dari pages/alamat-server.txt. */
var ALAMAT_SERVER_APLIKASI_ = '';

/**
 * Versi yang dijalankan penerapan (aplikasi web) di alamat itu: menanyakan app.info seperti tampilan LMS.
 * @return {{versi: string}|{galat: string}}
 */
function versiPenerapan_(alamat) {
  try {
    var res = UrlFetchApp.fetch(alamat, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: 'app.info', token: '', payload: {} }),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    var kode = res.getResponseCode();
    if (kode !== 200) return { galat: 'HTTP ' + kode };
    var j = JSON.parse(res.getContentText());
    if (!j || !j.ok || !j.data || !j.data.versi) return { galat: 'jawaban server tidak dikenal' };
    return { versi: String(j.data.versi) };
  } catch (e) {
    return { galat: e && e.message ? e.message : String(e) };
  }
}

/**
 * Jalankan dari menu Spreadsheet Nura LMS → Cek versi server (atau editor: pilih fungsi "cekVersi" → Jalankan).
 * Memeriksa dua hal yang sering tertukar:
 *  1. kode yang TERSIMPAN di proyek ini (tidak tertimpa kode LMS lama di file lain), dan
 *  2. versi yang DITERAPKAN di alamat server yang dipakai GitHub Pages & aplikasi HP. Menyimpan kode tidak
 *     mengubah alamat /exec; alamat itu menjalankan versi yang terakhir diterapkan (Kelola penerapan → Versi baru).
 */
function cekVersi() {
  pastikanPengelola_();
  var berjalan = typeof APP !== 'undefined' && APP ? APP.VERSI : '?';
  var baris = [];
  if (berjalan !== VERSI_KODE_INI_) {
    baris.push('⚠️ MASALAH DITEMUKAN: kode yang berjalan versi ' + berjalan + ', padahal kode terbaru di proyek ini versi ' + VERSI_KODE_INI_ + '.');
    baris.push('Artinya masih ada kode LMS LAMA di file lain dalam proyek ini yang menimpa kode baru.');
    baris.push('Perbaikan: di daftar File (kiri), sisakan hanya Kode.gs. Hapus file .gs/.html lain (mis. Code.gs, Kode lama.gs, Index.html). Simpan, lalu terapkan versi baru.');
  } else {
    baris.push('1. Kode TERSIMPAN di proyek ini: versi ' + VERSI_KODE_INI_ + ' ✅ (tidak tertimpa kode lama).');
  }
  baris.push('');

  var alamat = /^https:\/\/script\.google\.com\/.+\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(ALAMAT_SERVER_APLIKASI_) ? ALAMAT_SERVER_APLIKASI_ : '';
  var diterapkan = '';
  if (alamat) {
    var ujung = '…' + /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(alamat)[1].slice(-8);
    var p = versiPenerapan_(alamat);
    diterapkan = p.versi || '';
    if (p.versi && p.versi === VERSI_KODE_INI_) {
      baris.push('2. Versi yang DITERAPKAN di alamat server aplikasi (ID penerapan berakhiran ' + ujung + '): ' + p.versi + ' ✅');
      baris.push('Server sudah diperbarui. Muat ulang LMS atau tutup lalu buka lagi aplikasi HP.');
    } else if (p.versi) {
      baris.push('2. Versi yang DITERAPKAN di alamat server aplikasi (ID penerapan berakhiran ' + ujung + '): ' + p.versi + ' ❌');
      baris.push('Kode ' + VERSI_KODE_INI_ + ' sudah TERSIMPAN, tetapi BELUM DITERAPKAN. Menyimpan kode saja tidak mengubah server.');
      baris.push('Perbaikan: Terapkan → Kelola penerapan → pilih penerapan yang ID penerapan-nya berakhiran ' + ujung + ' → ✏️ (Edit) → Versi: pilih "Versi baru" → Terapkan. Jangan pilih "Penerapan baru".');
      baris.push('Bila tidak ada penerapan berakhiran ' + ujung + ' di daftar, alamat itu milik proyek Apps Script lain: tulis "URL aplikasi web" penerapan proyek ini di file google-apps-script/pages/alamat-server.txt di GitHub.');
    } else {
      baris.push('2. Versi yang diterapkan di alamat server aplikasi (ID penerapan berakhiran ' + ujung + ') tidak dapat diperiksa: ' + p.galat + '.');
      baris.push('Pastikan penerapan itu berjenis Aplikasi web dengan akses "Siapa saja", lalu coba lagi.');
    }
  } else {
    baris.push('Bila LMS masih menyebut server versi lama, alamat server yang dipakai GitHub Pages menunjuk ke penerapan yang belum diperbarui atau ke PROYEK LAIN:');
    baris.push('1. Terapkan → Kelola penerapan: cocokkan "ID penerapan" dengan bagian setelah /s/ pada alamat server (lihat tombol "Cara memperbarui server" di LMS).');
    baris.push('2. Bila ada: klik ✏️ pada penerapan itu → Versi: Versi baru → Terapkan.');
    baris.push('3. Bila tidak ada: alamat itu milik proyek Apps Script lain. Tulis "URL aplikasi web" penerapan proyek ini di file google-apps-script/pages/alamat-server.txt di GitHub.');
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
  return { versiBerjalan: berjalan, versiKode: VERSI_KODE_INI_, cocok: berjalan === VERSI_KODE_INI_, versiDiterapkan: diterapkan, alamat: alamat };
}

function menuTautan() {
  pastikanPengelola_();
  var teks = ALAMAT_TAMPILAN_
    ? 'Tautan LMS untuk siswa, trainer, dan admin: ' + ALAMAT_TAMPILAN_
    : 'Tampilan LMS dibuka dari GitHub Pages. Alamatnya belum diisi di file pages/alamat-tampilan.txt.';
  try {
    SpreadsheetApp.getUi().alert('Nura LMS', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(teks);
  }
  return teks;
}
