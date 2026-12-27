/**
 * Impor soal dari file.
 * PDF, Word (.docx/.doc), dan Excel (.xlsx) dibaca langsung di peramban. Yang butuh Google Drive milik lembaga
 * dikerjakan di sini: hasil scan & foto soal (OCR), ODT, RTF, dan Word yang sangat lama. Filenya dikonversi menjadi
 * Google Dokumen, lalu diekspor sebagai .docx agar peramban dapat membacanya dengan cara yang sama.
 * File sementara langsung dihapus; isi file tidak disimpan.
 * Di sini juga: isi file yang sudah diunggah ke Evaluasi (untuk dijadikan CBT) dan gambar soal dari tautan.
 */

var MIME_KONVERSI_SOAL = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  txt: 'text/plain',
  htm: 'text/html',
  html: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
};
var MIME_DOCX_SOAL = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// "Drive API" di pesan ini dikenali tampilan (web/App.js & web/ImporSoal.js) untuk memilih jalan lain; jangan dihilangkan.
var PESAN_DRIVE_API =
  'Layanan Google Drive (Drive API) belum aktif di server. Layanan ini dipakai untuk membaca hasil scan dan foto soal (OCR), ' +
  'file ODT/RTF, serta mengunggah file besar (di atas 10 MB). Admin dapat menyalakannya lewat menu Pengaturan & Otomasi → "Pembaca Google Drive". ' +
  'File PDF, Word, dan Excel yang teksnya dapat disorot tetap dapat dibaca tanpa layanan ini.';
var SARAN_KONVERSI_SOAL = 'Coba simpan soal sebagai Word (.docx) lalu unggah ulang.';

/** Ekstensi file soal yang dapat dikonversi Google Drive → jenis MIME-nya. */
function mimeKonversiSoal_(nama) {
  var ext = nama.lastIndexOf('.') > 0 ? nama.slice(nama.lastIndexOf('.') + 1).toLowerCase() : '';
  var mime = MIME_KONVERSI_SOAL[ext];
  if (!mime) gagal_('Format .' + (ext || '?') + ' tidak dapat dibaca. Gunakan Word (.docx/.doc), PDF, ODT, RTF, Excel (.xlsx), atau foto soal (JPG/PNG).');
  return mime;
}

/** payload: {file: {nama, mime, data(base64)}} → {nama, docx(base64)} atau {nama, teks} (file kecil, sekali kirim). */
function trainerSoalKonversi_(ctx) {
  if (!kelasAksesStaf_(ctx.user).length) gagal_('Anda belum memiliki kelas.');
  var file = (ctx.payload && ctx.payload.file) || {};
  var nama = vTeks_(file.nama, 'Nama file', { wajib: true, maks: TANPA_BATAS });
  var mime = mimeKonversiSoal_(nama);
  var data = String(file.data || '').replace(/\s/g, '');
  if (!data) gagal_('File "' + nama + '" kosong atau gagal dibaca.');
  var bytes = Utilities.base64Decode(data);
  var token = ScriptApp.getOAuthToken();
  var batas = 'nuraSoal' + Utilities.getUuid().replace(/-/g, '');
  var meta = { name: 'Konversi soal (sementara) - ' + nama, mimeType: 'application/vnd.google-apps.document' };
  var awal = Utilities.newBlob(
    '--' + batas + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + batas + '\r\nContent-Type: ' + mime + '\r\n\r\n',
  ).getBytes();
  var akhir = Utilities.newBlob('\r\n--' + batas + '--\r\n').getBytes();
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=id&fields=id', {
    method: 'post',
    contentType: 'multipart/related; boundary=' + batas,
    payload: awal.concat(bytes, akhir),
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  });
  periksaDrive_(res, 'mengonversi file', SARAN_KONVERSI_SOAL);
  return eksporKonversiSoal_(JSON.parse(res.getContentText()).id, nama, token);
}

/**
 * Google Dokumen hasil konversi → .docx (base64). Google membatasi ekspor 10 MB; dokumen yang lebih besar
 * (mis. banyak gambar) diekspor sebagai teks biasa agar soal tetap terbaca. Dokumen sementara selalu dihapus.
 */
function eksporKonversiSoal_(docId, nama, token) {
  try {
    var dasar = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(docId) + '/export?mimeType=';
    var opsi = { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true };
    var ekspor = UrlFetchApp.fetch(dasar + encodeURIComponent(MIME_DOCX_SOAL), opsi);
    if (ekspor.getResponseCode() === 403 && /exportSizeLimitExceeded|too large/i.test(ekspor.getContentText())) {
      var teks = UrlFetchApp.fetch(dasar + encodeURIComponent('text/plain'), opsi);
      periksaDrive_(teks, 'membaca hasil konversi', SARAN_KONVERSI_SOAL);
      return { nama: nama, teks: teks.getContentText('UTF-8').replace(/^\uFEFF/, '') };
    }
    periksaDrive_(ekspor, 'membaca hasil konversi', SARAN_KONVERSI_SOAL);
    return { nama: nama, docx: Utilities.base64Encode(ekspor.getBlob().getBytes()) };
  } finally {
    hapusKonversiSoal_(docId, token);
  }
}

function hapusKonversiSoal_(id, token) {
  try {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), {
      method: 'delete',
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
    });
    if (r.getResponseCode() >= 300) buangFile_(id);
  } catch (e) {
    buangFile_(id);
  }
}

function periksaDrive_(res, aksi, saran) {
  var kode = res.getResponseCode();
  if (kode >= 200 && kode < 300) return;
  var teks = String(res.getContentText() || '');
  var pesan = '';
  try {
    pesan = (JSON.parse(teks).error || {}).message || '';
  } catch (e) {
    pesan = teks.slice(0, 200);
  }
  console.warn('Drive API gagal ' + aksi + ' (' + kode + '): ' + teks.slice(0, 500));
  if (kode === 403 && /accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(teks)) {
    CacheService.getScriptCache().remove('layanan:drive');
    gagal_(PESAN_DRIVE_API);
  }
  if (/storageQuotaExceeded|quotaExceeded/i.test(teks)) gagal_('Penyimpanan Google Drive akun pemasang aplikasi sudah penuh. Kosongkan ruang Drive atau tambah kapasitas, lalu coba lagi.');
  if (kode === 401 || (kode === 403 && /insufficient|scope/i.test(teks))) {
    gagal_('Izin Google Drive belum lengkap. Admin: buka editor Apps Script, jalankan fungsi setup sekali untuk memberi izin, lalu coba lagi.');
  }
  gagal_('Gagal ' + aksi + ' (kode ' + kode + ')' + (pesan ? ': ' + pesan : '') + '.' + (saran ? ' ' + saran : ''));
}

/**
 * Apakah pembaca Google Drive (Drive API) siap? Dipakai untuk scan/foto (OCR), ODT/RTF, dan file di atas 10 MB.
 * → {terpasang: layanan "Drive API" ada di proyek Apps Script, aktif: API-nya dapat dipakai, pesan}.
 * Keadaan aktif diingat 6 jam, belum aktif 1 menit; `ulang` = periksa sekarang juga.
 */
function statusDrive_(ulang) {
  var cache = CacheService.getScriptCache();
  var ingat = cache.get('layanan:drive');
  if (!ingat || (ulang && ingat !== '1')) {
    ingat = '1';
    try {
      periksaDrive_(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=kind', {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true,
      }), 'memeriksa Google Drive', '');
    } catch (e) {
      ingat = String((e && e.message) || 'Google Drive tidak dapat diperiksa.');
    }
    cache.put('layanan:drive', ingat, ingat === '1' ? 21600 : 60);
  }
  return { terpasang: typeof Drive !== 'undefined', aktif: ingat === '1', pesan: ingat === '1' ? '' : ingat };
}

/** Status pembaca Google Drive untuk trainer & admin. payload: {ulang}. Admin mendapat tautan ke editor Apps Script. */
function trainerSoalLayanan_(ctx) {
  var s = statusDrive_(ctx.payload.ulang === true);
  if (!s.aktif && ctx.user.peran === PERAN.ADMIN) s.editor = 'https://script.google.com/home/projects/' + ScriptApp.getScriptId() + '/edit';
  return s;
}

// ---------------------------------------------------------------------------
// File yang sudah diunggah ke Evaluasi: dibaca menjadi soal, atau disimpan sebagai file sumber (khusus staf)
// ---------------------------------------------------------------------------

var POTONGAN_BACA_BYTE = 6 * 1024 * 1024;

/** Lampiran atau file sumber soal sebuah evaluasi yang boleh dibuka staf ini → metadatanya. */
function berkasEvaluasiStaf_(user, evaluasiId, fileId) {
  var ev = evaluasiStaf_(user, evaluasiId);
  var l = (ev.lampiran || []).concat(ev.berkasSumber || []).filter(function (x) { return x && x.fileId === fileId; })[0];
  if (!l) gagal_('File tidak ditemukan di evaluasi ini.');
  return l;
}

/**
 * Isi file evaluasi untuk layar staf, dikirim per potongan. payload: {evaluasiId, fileId, awal?}, atau
 * {fileId, awal?} untuk unggahan milik sendiri yang belum disimpan. → {nama, mime, ukuran, awal, data(base64), selesai}
 */
function trainerEvaluasiBerkas_(ctx) {
  var p = ctx.payload || {};
  var id = vTeks_(p.fileId, 'File', { wajib: true, maks: 200 });
  var l = p.evaluasiId ? berkasEvaluasiStaf_(ctx.user, String(p.evaluasiId), id) : lampiranSah_({ fileId: id }, ctx.user, null, null);
  var awal = vAngka_(p.awal, 'Posisi', { bulat: true, min: 0, bawaan: 0 });
  var isi = bacaFileDrive_(l, awal, POTONGAN_BACA_BYTE);
  return { nama: l.namaFile, mime: l.mime, ukuran: isi.ukuran, awal: awal, data: Utilities.base64Encode(isi.bytes), selesai: awal + isi.bytes.length >= isi.ukuran };
}

/** Potongan isi file Drive. File besar dibaca per rentang lewat Drive API agar tidak dimuat seluruhnya tiap kali. */
function bacaFileDrive_(l, awal, panjang) {
  var f = null;
  try {
    f = DriveApp.getFileById(l.fileId);
  } catch (e) {
    gagal_('File "' + l.namaFile + '" tidak ditemukan di Google Drive. Mungkin sudah dihapus.');
  }
  var ukuran = f.getSize();
  if (ukuran > panjang) {
    var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(l.fileId) + '?alt=media&supportsAllDrives=true', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + awal + '-' + (awal + panjang - 1) },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() === 206) return { bytes: res.getBlob().getBytes(), ukuran: ukuran };
    // Drive API belum aktif: DriveApp membaca file utuh (paling besar ±50 MB), lalu dipotong di sini.
  }
  var bytes = null;
  try {
    bytes = f.getBlob().getBytes();
  } catch (e) {
    console.warn('Gagal membaca file ' + l.fileId + ': ' + e);
    gagal_('File "' + l.namaFile + '" terlalu besar atau tidak dapat dibaca dari Google Drive. Pilih filenya langsung dari perangkat Anda.');
  }
  return { bytes: bytes.length > panjang ? bytes.slice(awal, awal + panjang) : bytes, ukuran: bytes.length };
}

/** Salinan lampiran evaluasi lain sebagai file sumber (tidak dibagikan), agar evaluasi asalnya tidak terganggu. */
function salinBerkasSumber_(user, evaluasiId, fileId) {
  var l = berkasEvaluasiStaf_(user, evaluasiId, fileId);
  try {
    var salinan = DriveApp.getFileById(l.fileId).makeCopy(l.namaFile, folderAplikasi_(TUJUAN_UNGGAH.SUMBER));
    return { fileId: salinan.getId(), namaFile: l.namaFile, ukuran: l.ukuran, mime: l.mime };
  } catch (e) {
    console.warn('File sumber soal tidak dapat disalin: ' + e);
    return null;
  }
}

/** File khusus staf (bisa memuat kunci jawaban): cabut akses "siapa saja yang memiliki tautan". */
function batasiFileStaf_(fileId) {
  // Permission.NONE hanya boleh bersama Access.ANYONE, jadi PRIVATE dipasangkan dengan VIEW (atau EDIT).
  var cara = [DriveApp.Permission.VIEW, DriveApp.Permission.EDIT];
  for (var i = 0; i < cara.length; i++) {
    try {
      DriveApp.getFileById(fileId).setSharing(DriveApp.Access.PRIVATE, cara[i]);
      return true;
    } catch (e) {
      console.warn('Tautan file sumber soal belum dapat dicabut: ' + e);
    }
  }
  return false;
}

/**
 * Salin gambar soal dari tautan (mis. kolom "URL Gambar Soal" pada database Try Out) ke folder lampiran LMS.
 * payload: {url, nama?} → metadata lampiran seperti file.unggah.
 */
function trainerSoalGambar_(ctx) {
  if (!kelasAksesStaf_(ctx.user).length) gagal_('Anda belum memiliki kelas.');
  var p = ctx.payload || {};
  var url = vTeks_(p.url, 'Tautan gambar', { wajib: true, maks: 2000 });
  if (!/^https?:\/\//i.test(url)) gagal_('Tautan gambar harus diawali https://');
  var folder = folderAplikasi_(TUJUAN_UNGGAH.EVALUASI);
  var drive = /^https?:\/\/(?:drive|docs|lh\d+)\.google(?:usercontent)?\.com\/(?:.*?\/d\/|.*?[?&]id=)([A-Za-z0-9_-]{15,})/.exec(url);
  var f = null;
  var mime = '';
  if (drive) {
    try {
      var asal = DriveApp.getFileById(drive[1]);
      mime = String(asal.getMimeType() || '');
      if (/^image\//.test(mime)) f = asal.makeCopy(namaFileSah_(asal.getName()), folder);
    } catch (e) {
      console.warn('Gambar Drive tidak dapat disalin: ' + e);
      mime = '';
    }
    if (mime && !f) gagal_('Tautan itu bukan gambar.');
    if (!f) url = 'https://drive.google.com/uc?export=download&id=' + drive[1];
  }
  if (!f) {
    var res = null;
    try {
      res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    } catch (e) {
      gagal_('Gambar tidak dapat diambil dari tautannya. Unggah gambarnya secara manual.');
    }
    var blob = res.getBlob();
    mime = String(blob.getContentType() || '').split(';')[0].toLowerCase();
    if (res.getResponseCode() !== 200 || !/^image\//.test(mime)) gagal_('Gambar tidak dapat diambil dari tautannya. Pastikan gambarnya dibagikan "siapa saja yang memiliki link", atau unggah secara manual.');
    var eks = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[mime] || mime.slice(6).replace(/[^a-z0-9]/g, '');
    f = folder.createFile(blob.setName(namaFileSah_(String(p.nama || 'Gambar soal').replace(/\.[a-z0-9]{2,5}$/i, '') + '.' + eks)));
  }
  bagikanFile_(f);
  return catatUnggahan_({ fileId: f.getId(), namaFile: f.getName(), ukuran: f.getSize(), mime: mime }, ctx.user, 'EVALUASI', '');
}
