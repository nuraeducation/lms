/* =========================================================================
 * Nura LMS — jenis file soal yang dapat dibaca menjadi CBT
 * Dipakai daftar evaluasi. Pembacanya sendiri (ImporSoal.js, BacaPdf.js, BacaDoc.js, EditorSoal.js) jauh lebih besar dan
 * baru diunduh saat halaman penyunting evaluasi dibuka.
 * ========================================================================= */
var EKS_WORD = ['docx', 'docm', 'dotx', 'dotm'];
var EKS_SOAL_DOKUMEN = EKS_WORD.concat(['doc', 'dot', 'pdf', 'odt', 'rtf', 'xlsx', 'xlsm', 'csv', 'txt', 'md', 'htm', 'html']);
var EKS_SOAL_FOTO = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic', 'heif'];
var TERIMA_IMPOR = '.pdf,.docx,.doc,.odt,.rtf,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.gif,.webp,.heic';

function eksFileImpor(nama) {
  var i = String(nama || '').lastIndexOf('.');
  return i > 0 ? nama.slice(i + 1).toLowerCase() : '';
}
/** Jenis file soal dari namanya: 'dokumen' (PDF/Word/Excel/teks), 'foto' (perlu OCR), atau '' (bukan file soal). */
function jenisFileSoal(nama, mime) {
  var eks = eksFileImpor(nama);
  if (EKS_SOAL_DOKUMEN.indexOf(eks) >= 0) return 'dokumen';
  if (EKS_SOAL_FOTO.indexOf(eks) >= 0) return 'foto';
  if (eks) return '';
  mime = String(mime || '').toLowerCase();
  return /pdf|msword|wordprocessingml|opendocument\.text|rtf|spreadsheetml/.test(mime) ? 'dokumen' : /^image\/(?!svg)/.test(mime) ? 'foto' : '';
}
