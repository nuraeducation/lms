/**
 * Unggahan file tanpa batas ukuran.
 * File kecil (≤ 10 MB) tetap dikirim sekali jalan (file.unggah / formulir). File yang lebih besar dikirim
 * bertahap dari peramban dalam potongan 8 MB, dan setiap potongan langsung diteruskan ke Google Drive
 * dengan "resumable upload" milik Drive API. Server tidak pernah memegang seluruh file sekaligus, sehingga
 * ukuran file hanya dibatasi oleh ruang penyimpanan Google Drive akun pemasang.
 * Alamat sesi unggahan Drive hanya disimpan di server (CacheService), tidak pernah dikirim ke peramban.
 */

var POTONGAN_UNGGAH_BYTE = 8 * 1024 * 1024; // kelipatan 256 KB sesuai aturan Drive
var DETIK_SESI_UNGGAH = 21600;
var TUJUAN_UNGGAH = {
  EVALUASI: 'Lampiran Evaluasi',
  MATERI: 'Materi',
  ESAI: 'Jawaban Siswa',
  TUGAS: 'Tugas Siswa',
  KONVERSI: 'Konversi Sementara',
};

/** Pastikan pengguna boleh mengunggah untuk tujuan ini; kembalikan evaluasiId terkait (bila ada). */
function izinUnggah_(user, untuk, evaluasiId) {
  if (untuk === 'EVALUASI' || untuk === 'MATERI' || untuk === 'KONVERSI') {
    if (user.peran === PERAN.SISWA) gagal_('Anda tidak memiliki akses ke fitur ini.');
    if (!kelasAksesStaf_(user).length) gagal_('Anda belum memiliki kelas.');
    return '';
  }
  if (user.peran !== PERAN.SISWA) gagal_('Unggahan jawaban hanya untuk siswa.');
  var ev = evaluasiUntukSiswa_(user, evaluasiId);
  var j = jawabanSiswa_(ev.id, user.id);
  if (untuk === 'ESAI') {
    if (ev.tipe !== 'KUIS' || !j || j.status !== 'DIKERJAKAN') gagal_('Kuis tidak sedang dikerjakan.');
  } else {
    if (ev.tipe !== 'TUGAS') gagal_('Evaluasi ini bukan tugas.');
    if (j && j.status === 'DINILAI') gagal_('Tugas sudah dinilai dan tidak dapat diubah.');
  }
  return ev.id;
}

function headerRespons_(res, nama) {
  var h = res.getHeaders() || {};
  if (h[nama] !== undefined) return String(h[nama]);
  var kecil = nama.toLowerCase();
  for (var k in h) if (k.toLowerCase() === kecil) return String(h[k]);
  return '';
}

/**
 * Mulai unggahan bertahap. payload: {nama, mime, ukuran, untuk, evaluasiId?}
 * → {id, potongan} (ukuran potongan dalam byte).
 */
function fileBertahapMulai_(ctx) {
  var p = ctx.payload || {};
  var user = ctx.user;
  var untuk = vPilihan_(p.untuk, Object.keys(TUJUAN_UNGGAH), 'Tujuan unggahan');
  var evaluasiId = izinUnggah_(user, untuk, p.evaluasiId);
  var nama = namaFileSah_(p.nama);
  var ukuran = vAngka_(p.ukuran, 'Ukuran file', { wajib: true, bulat: true, min: 1 });
  var mime = untuk === 'KONVERSI' ? mimeKonversiSoal_(nama) : mimeSah_(p.mime);
  var meta = { name: untuk === 'KONVERSI' ? 'Konversi soal (sementara) - ' + nama : nama, parents: [folderAplikasi_(TUJUAN_UNGGAH[untuk]).getId()] };
  if (untuk === 'KONVERSI') meta.mimeType = 'application/vnd.google-apps.document';
  var token = ScriptApp.getOAuthToken();
  var res = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id' + (untuk === 'KONVERSI' ? '&ocrLanguage=id' : ''),
    {
      method: 'post',
      contentType: 'application/json; charset=UTF-8',
      payload: JSON.stringify(meta),
      headers: { Authorization: 'Bearer ' + token, 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(ukuran) },
      muteHttpExceptions: true,
    },
  );
  periksaDrive_(res, 'memulai unggahan', '');
  var uri = headerRespons_(res, 'Location');
  if (!/^https:\/\/www\.googleapis\.com\//.test(uri)) gagal_('Google Drive tidak memberikan alamat unggahan. Coba lagi.');
  var id = idBaru_('UB');
  var sesi = { uri: uri, userId: user.id, untuk: untuk, evaluasiId: evaluasiId, nama: nama, mime: mime, ukuran: ukuran, diterima: 0 };
  CacheService.getScriptCache().put('bertahap:' + id, JSON.stringify(sesi), DETIK_SESI_UNGGAH);
  return { id: id, potongan: POTONGAN_UNGGAH_BYTE };
}

/**
 * Kirim satu potongan. payload: {id, awal (byte), data (base64)}
 * → {selesai: false, diterima} atau {selesai: true, hasil} (hasil = metadata lampiran, atau hasil konversi soal).
 */
function fileBertahapKirim_(ctx) {
  var p = ctx.payload || {};
  var cache = CacheService.getScriptCache();
  var kunci = 'bertahap:' + vTeks_(p.id, 'Sesi unggahan', { wajib: true, maks: 40 });
  var raw = cache.get(kunci);
  var sesi = raw ? JSON.parse(raw) : null;
  if (!sesi || sesi.userId !== ctx.user.id) gagal_('Sesi unggahan sudah berakhir. Ulangi unggahan file.');
  var awal = vAngka_(p.awal, 'Posisi potongan', { wajib: true, bulat: true, min: 0 });
  if (awal !== sesi.diterima) return { selesai: false, diterima: sesi.diterima };
  var data = String(p.data || '').replace(/\s/g, '');
  if (!data) gagal_('Potongan file kosong.');
  var bytes = Utilities.base64Decode(data);
  var akhir = awal + bytes.length - 1;
  if (akhir + 1 > sesi.ukuran) gagal_('Ukuran file berubah saat diunggah. Ulangi unggahan.');
  var res = UrlFetchApp.fetch(sesi.uri, {
    method: 'put',
    contentType: sesi.mime,
    payload: bytes,
    headers: { 'Content-Range': 'bytes ' + awal + '-' + akhir + '/' + sesi.ukuran },
    muteHttpExceptions: true,
    followRedirects: false,
  });
  var kode = res.getResponseCode();
  if (kode === 308) {
    var rentang = /-(\d+)\s*$/.exec(headerRespons_(res, 'Range'));
    sesi.diterima = rentang ? Number(rentang[1]) + 1 : 0;
    cache.put(kunci, JSON.stringify(sesi), DETIK_SESI_UNGGAH);
    return { selesai: false, diterima: sesi.diterima };
  }
  if (kode === 404 || kode === 410) {
    cache.remove(kunci);
    gagal_('Sesi unggahan Google Drive sudah berakhir. Ulangi unggahan file.');
  }
  periksaDrive_(res, 'mengunggah file', '');
  cache.remove(kunci);
  var fileId = JSON.parse(res.getContentText()).id;
  if (sesi.untuk === 'KONVERSI') return { selesai: true, hasil: eksporKonversiSoal_(fileId, sesi.nama, ScriptApp.getOAuthToken()) };
  try {
    // Siswa tidak memakai akun Google, jadi file dibagikan "siapa saja yang memiliki tautan".
    DriveApp.getFileById(fileId).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Tidak dapat membagikan file dengan tautan (kebijakan domain?): ' + e);
  }
  var meta = { fileId: fileId, namaFile: sesi.nama, ukuran: sesi.ukuran, mime: sesi.mime };
  cache.put('unggah:' + fileId, JSON.stringify(Object.assign({ userId: sesi.userId, untuk: sesi.untuk, evaluasiId: sesi.evaluasiId }, meta)), JAM_UNGGAHAN_SEMENTARA * 3600);
  return { selesai: true, hasil: meta };
}
