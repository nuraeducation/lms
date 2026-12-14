/**
 * Impor soal dari file.
 * Word (.docx) dan Excel (.xlsx) dibaca langsung di peramban. Format lain (PDF, Word lama .doc, ODT, RTF,
 * dan foto/scan soal) dikonversi di sini lewat Google Drive menjadi Google Dokumen (dengan OCR untuk
 * PDF/gambar), lalu diekspor sebagai .docx agar peramban dapat membacanya dengan cara yang sama.
 * File sementara langsung dihapus; isi file tidak disimpan.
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
var PESAN_DRIVE_API_SOAL =
  'Untuk membaca PDF, Word lama (.doc), dan foto soal, aktifkan Drive API sekali: buka editor Apps Script → klik + di samping "Layanan" → ' +
  'pilih "Drive API" → Tambahkan, lalu deploy ulang. File Word (.docx) dan Excel (.xlsx) tetap dapat dibaca tanpa langkah ini.';

/** payload: {file: {nama, mime, data(base64)}} → {nama, docx(base64)} */
function trainerSoalKonversi_(ctx) {
  if (!kelasAksesStaf_(ctx.user).length) gagal_('Anda belum memiliki kelas.');
  var file = (ctx.payload && ctx.payload.file) || {};
  var nama = vTeks_(file.nama, 'Nama file', { wajib: true, maks: 200 });
  var ext = nama.lastIndexOf('.') > 0 ? nama.slice(nama.lastIndexOf('.') + 1).toLowerCase() : '';
  var mime = MIME_KONVERSI_SOAL[ext];
  if (!mime) gagal_('Format .' + (ext || '?') + ' tidak dapat dibaca. Gunakan Word (.docx/.doc), PDF, ODT, RTF, Excel (.xlsx), atau foto soal (JPG/PNG).');
  var data = String(file.data || '').replace(/\s/g, '');
  if (!data) gagal_('File "' + nama + '" kosong atau gagal dibaca.');
  var maksMb = pengaturanSemua_().maksUnggahMb;
  if (Math.floor((data.length * 3) / 4) > maksMb * 1024 * 1024) gagal_('Ukuran file melebihi ' + maksMb + ' MB.');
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
  periksaDriveSoal_(res, 'mengonversi file');
  var docId = JSON.parse(res.getContentText()).id;
  try {
    var ekspor = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(docId) + '/export?mimeType=' + encodeURIComponent(MIME_DOCX_SOAL),
      { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true },
    );
    periksaDriveSoal_(ekspor, 'membaca hasil konversi');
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

function periksaDriveSoal_(res, aksi) {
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
  if (kode === 403 && /accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(teks)) gagal_(PESAN_DRIVE_API_SOAL);
  if (kode === 401 || (kode === 403 && /insufficient|scope/i.test(teks))) {
    gagal_('Izin Google Drive belum lengkap. Admin: buka editor Apps Script, jalankan fungsi setup sekali untuk memberi izin, lalu coba lagi.');
  }
  gagal_('Gagal ' + aksi + ' (kode ' + kode + ')' + (pesan ? ': ' + pesan : '') + '. Coba simpan soal sebagai Word (.docx) lalu unggah ulang.');
}
