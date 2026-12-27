/**
 * Lapisan akses data di atas Google Sheets.
 * - Baris 1 setiap tab berisi nama kolom; urutan kolom boleh diubah atau ditambah kolom lain secara manual.
 * - Pembacaan di-cache per eksekusi dan (untuk permintaan baca) di CacheService. Salinan di CacheService bernomor versi:
 *   penulisan oleh aplikasi serta suntingan manual di Spreadsheet (onEdit & otomasiPerubahan) langsung membuatnya tidak
 *   berlaku. Tiap 10 menit salinan itu dibaca ulang dari Sheets (dbHangatkanCache_), jadi tidak pernah lama tertinggal.
 * - Penulisan selalu membaca ulang dari sheet dan memverifikasi baris sebelum mengubahnya.
 */

/**
 * cache = tabel yang sudah dimuat di eksekusi ini; pra = isi CacheService yang sudah diambil sekaligus (dbPraBaca_);
 * kotor = tabel yang ditulis selama kunci dipegang; tertulis = tabel yang ditulis di eksekusi ini.
 */
var DB = { ss: null, cache: {}, pra: {}, modeTulis: false, terkunci: false, kotor: {}, tertulis: {}, tpBaru: [], tpBuang: [] };

function dbReset_() {
  DB.ss = null;
  DB.cache = {};
  DB.pra = {};
  DB.modeTulis = false;
  DB.terkunci = false;
  DB.kotor = {};
  DB.tertulis = {};
  DB.tpBaru = [];
  DB.tpBuang = [];
}

function dbSpreadsheet_() {
  if (!DB.ss) {
    var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
    DB.ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!DB.ss) gagal_('Database belum disiapkan. Jalankan fungsi setup() dari editor Apps Script.');
  }
  return DB.ss;
}

function dbSheet_(tabel) {
  var ss = dbSpreadsheet_();
  var sh = ss.getSheetByName(tabel);
  if (!sh && SKEMA[tabel]) {
    // Tabel baru dari versi yang lebih baru: buat otomatis agar pembaruan tidak memerlukan setup ulang.
    try {
      sh = ss.insertSheet(tabel);
    } catch (e) {
      sh = ss.getSheetByName(tabel); // baru saja dibuat permintaan lain
      if (!sh) throw e;
    }
    sh.getRange(1, 1, 1, SKEMA[tabel].kolom.length).setValues([SKEMA[tabel].kolom]);
    sh.setFrozenRows(1);
  }
  if (!sh) gagal_('Tab "' + tabel + '" tidak ditemukan. Jalankan setup() untuk memperbaiki database.');
  return sh;
}

/** Tambahkan kolom skema yang belum ada di baris judul (migrasi otomatis antarversi). */
function dbLengkapiKolom_(tabel, sh, header) {
  var kurang = SKEMA[tabel].kolom.filter(function (c) { return header.indexOf(c) < 0; });
  if (!kurang.length || !header.some(Boolean)) return header;
  var awal = header.length + 1;
  // Kolom kosong di ujung kanan judul dipakai lebih dulu.
  while (awal > 1 && !header[awal - 2]) awal--;
  sh.getRange(1, awal, 1, kurang.length).setValues([kurang]);
  return header.slice(0, awal - 1).concat(kurang);
}

// ---------------------------------------------------------------------------
// Konversi nilai sel
// ---------------------------------------------------------------------------

function dbTipe_(tabel, kolom) {
  return SKEMA[tabel].tipe[kolom] || 'text';
}

/** Teks yang bisa diubah otomatis oleh Sheets (angka, tanggal, jam, rumus) diberi awalan apostrof. */
function dbLindungiTeks_(s) {
  s = String(s);
  if (s === '') return '';
  if (/^[\d=+\-@'.]/.test(s) || /^(true|false)$/i.test(s)) return "'" + s;
  return s;
}

function dbSerialisasi_(tabel, kolom, v) {
  var t = dbTipe_(tabel, kolom);
  if (v === undefined || v === null) return '';
  switch (t) {
    case 'bool':
      return v === true;
    case 'num':
      return v === '' || isNaN(Number(v)) ? '' : Number(v);
    case 'json':
      return JSON.stringify(v);
    case 'list':
      return dbLindungiTeks_((Array.isArray(v) ? v : String(v).split(',')).filter(Boolean).join(','));
    default:
      return dbLindungiTeks_(v);
  }
}

function dbDeserialisasi_(tabel, kolom, raw) {
  var t = dbTipe_(tabel, kolom);
  if (tabel !== 'TeksPanjang') raw = dbBacaTeksPanjang_(raw);
  var tz = zonaWaktu_();
  if (raw instanceof Date) {
    if (t === 'time') return Utilities.formatDate(raw, tz, 'HH:mm');
    if (t === 'date') return Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
    return raw.toISOString();
  }
  switch (t) {
    case 'bool':
      return raw === true || String(raw).toUpperCase() === 'TRUE' || raw === 1 || raw === '1';
    case 'num':
      return raw === '' || raw === null || isNaN(Number(raw)) ? null : Number(raw);
    case 'json':
      if (raw === '' || raw === null) return null;
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    case 'list':
      return String(raw || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    case 'time': {
      var m = /^(\d{1,2}):(\d{2})/.exec(String(raw));
      return m ? (m[1].length === 1 ? '0' : '') + m[1] + ':' + m[2] : String(raw || '');
    }
    default:
      return raw === null || raw === undefined ? '' : String(raw);
  }
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------

/*
 * Salinan tabel di CacheService. Kunci 'v:<tabel>' = nomor versi yang berlaku; 'tbl:<tabel>' = 'versi|cara|jumlah|isi'.
 * Salinan hanya dipakai bila versinya sama dengan versi yang berlaku. cara J = JSON apa adanya, G = dimampatkan (gzip);
 * tabel besar dilanjutkan di 'tbl:<tabel>:1', 'tbl:<tabel>:2', dst.
 */
var CACHE_TABEL = {
  MAKS_AKSARA: 90000, // per kunci (batas Google: 100 KB)
  MAKS_POTONG: 8,
  // Tabel besar yang baru saja berubah belum disimpan: biasanya segera berubah lagi (mis. Jawaban saat ujian).
  JEDA_BESAR_MS: 20000,
};

/** Tabel yang dipakai halaman-halaman utama; salinannya dijaga tetap siap oleh dbHangatkanCache_. */
var TABEL_HANGAT = ['Pengguna', 'Kelas', 'Ruang', 'PolaJadwal', 'Pertemuan', 'Presensi', 'Materi', 'Evaluasi', 'Soal', 'Jawaban', 'Pengaturan', 'Pengampu', 'PTS', 'Notifikasi', 'NotifDibaca'];

/**
 * Ambil salinan beberapa tabel dari CacheService dalam SATU panggilan (jauh lebih cepat daripada satu per satu).
 * daftar: nama tabel, atau kunci cache lain apa adanya (mengandung titik dua), mis. 'sesi:…'.
 */
function dbPraBaca_(daftar) {
  if (DB.modeTulis) return;
  var kunci = [];
  daftar.forEach(function (x) {
    if (x.indexOf(':') >= 0) kunci.push(x);
    else if (!DB.cache[x]) kunci.push('v:' + x, 'tbl:' + x);
  });
  kunci = unik_(kunci).filter(function (k) { return DB.pra[k] === undefined; });
  if (!kunci.length) return;
  try {
    var ada = CacheService.getScriptCache().getAll(kunci) || {};
    kunci.forEach(function (k) { DB.pra[k] = ada[k] || null; });
  } catch (e) {
    // cache tidak tersedia: dibaca satu per satu atau langsung dari Sheets
  }
}

/** Isi satu kunci CacheService; memakai hasil dbPraBaca_ bila sudah diambil. */
function dbAmbilCache_(kunci) {
  if (DB.pra[kunci] !== undefined) return DB.pra[kunci];
  try {
    return CacheService.getScriptCache().get(kunci);
  } catch (e) {
    return null;
  }
}

/** Nyatakan salinan tabel (satu nama atau daftar nama) tidak berlaku lagi. */
function dbBumpVersi_(tabel) {
  var daftar = Array.isArray(tabel) ? tabel : [tabel];
  try {
    var versi = {};
    daftar.forEach(function (t) { versi['v:' + t] = String(Date.now()) + Math.random().toString(36).slice(2, 6); });
    var cache = CacheService.getScriptCache();
    cache.putAll(versi, 21600);
    // Salinan lamanya ikut dibuang: tetap aman walaupun Google membuang nomor versi lebih cepat.
    cache.removeAll(daftar.map(function (t) { return 'tbl:' + t; }));
  } catch (e) {
    // abaikan
  }
}

/** Tabel dari CacheService, atau null bila tidak ada / sudah tidak berlaku. */
function dbDariCache_(tabel) {
  try {
    dbPraBaca_([tabel]);
    var isi = dbAmbilCache_('tbl:' + tabel);
    if (!isi) return null;
    var versi = dbAmbilCache_('v:' + tabel) || '0';
    var kepala = /^([^|]*)\|([JG])\|(\d+)\|/.exec(isi.slice(0, 60));
    if (!kepala || kepala[1] !== versi) return null;
    var badan = isi.slice(kepala[0].length);
    if (kepala[2] === 'G') {
      var kunci = [];
      for (var i = 1; i < Number(kepala[3]); i++) kunci.push('tbl:' + tabel + ':' + i);
      var lanjut = kunci.length ? CacheService.getScriptCache().getAll(kunci) : {};
      for (i = 0; i < kunci.length; i++) {
        var potong = lanjut[kunci[i]];
        if (!potong || potong.indexOf(versi + '|') !== 0) return null;
        badan += potong.slice(versi.length + 1);
      }
      badan = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(badan), 'application/x-gzip')).getDataAsString('UTF-8');
    }
    var d = JSON.parse(badan);
    var kolom = SKEMA[tabel].kolom;
    if (d.k.join() !== kolom.join()) return null; // disimpan oleh versi kode dengan kolom berbeda
    return {
      header: d.h,
      rows: d.r.map(function (nilai) {
        var o = { _row: nilai[0] };
        for (var c = 0; c < kolom.length; c++) o[kolom[c]] = nilai[c + 1];
        return o;
      }),
    };
  } catch (e) {
    return null;
  }
}

/** Simpan tabel yang baru dibaca dari Sheets. versi = nomor versi SEBELUM tabel dibaca. */
function dbKeCache_(tabel, data, versi) {
  try {
    var kolom = SKEMA[tabel].kolom;
    var json = JSON.stringify({
      k: kolom,
      h: data.header,
      r: data.rows.map(function (o) { return [o._row].concat(kolom.map(function (c) { return o[c]; })); }),
    });
    var cache = CacheService.getScriptCache();
    if (json.length <= CACHE_TABEL.MAKS_AKSARA) {
      try {
        cache.put('tbl:' + tabel, versi + '|J|1|' + json, APP.CACHE_TABEL_DETIK);
        return;
      } catch (e) {
        // banyak huruf non-Latin/emoji sehingga melebihi 100 KB: dimampatkan di bawah ini
      }
    }
    if (Date.now() - Number(versi.slice(0, 13)) < CACHE_TABEL.JEDA_BESAR_MS) return;
    var mampat = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json, 'text/plain')).getBytes());
    var n = Math.ceil(mampat.length / CACHE_TABEL.MAKS_AKSARA);
    if (n > CACHE_TABEL.MAKS_POTONG) return;
    var isi = {};
    for (var i = 0; i < n; i++) {
      isi['tbl:' + tabel + (i ? ':' + i : '')] = versi + (i ? '|' : '|G|' + n + '|') + mampat.substr(i * CACHE_TABEL.MAKS_AKSARA, CACHE_TABEL.MAKS_AKSARA);
    }
    cache.putAll(isi, APP.CACHE_TABEL_DETIK);
  } catch (e) {
    // tidak tersimpan di cache: permintaan berikutnya membaca dari Sheets lagi
  }
}

/**
 * Baca ulang tabel-tabel utama dari Sheets ke CacheService, agar orang berikutnya yang membuka LMS tidak menunggu Sheets
 * dibaca. Dijalankan pemicu 10 menit (lihat otomasiPengingat); sekaligus membatasi umur salinan yang tertinggal.
 */
function dbHangatkanCache_() {
  DB.modeTulis = false;
  DB.cache = {};
  DB.pra = {};
  dbPraBaca_(TABEL_HANGAT.map(function (t) { return 'v:' + t; }));
  TABEL_HANGAT.forEach(function (t) {
    try {
      var versi = dbAmbilCache_('v:' + t) || '0';
      DB.cache[t] = dbBacaSheet_(t);
      dbKeCache_(t, DB.cache[t], versi);
    } catch (e) {
      console.warn('Cache tab ' + t + ' belum disegarkan: ' + (e && e.message ? e.message : e));
    }
  });
  jumlahSoalKeCache_(dbAmbilCache_('v:Soal') || '0');
}

function dbBacaSheet_(tabel) {
  var sh = dbSheet_(tabel);
  var values = sh.getDataRange().getValues();
  var header = (values[0] || []).map(function (h) { return String(h).trim(); });
  header = dbLengkapiKolom_(tabel, sh, header);
  var skema = SKEMA[tabel];
  var idx = {};
  skema.kolom.forEach(function (c) { idx[c] = header.indexOf(c); });
  if (idx[skema.kunci] < 0) gagal_('Kolom "' + skema.kunci + '" tidak ditemukan di tab ' + tabel + '.');
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var kunci = values[r][idx[skema.kunci]];
    if (kunci === '' || kunci === null) continue;
    var obj = { _row: r + 1 };
    skema.kolom.forEach(function (c) {
      obj[c] = dbDeserialisasi_(tabel, c, idx[c] >= 0 ? values[r][idx[c]] : '');
    });
    rows.push(obj);
  }
  return { header: header, rows: rows };
}

function dbMuat_(tabel) {
  if (DB.cache[tabel]) return DB.cache[tabel];
  var data = DB.modeTulis ? null : dbDariCache_(tabel);
  if (!data) {
    // Nomor versi diambil sebelum Sheets dibaca: bila tabel berubah di tengah jalan, salinannya tidak akan terpakai.
    var versi = DB.modeTulis ? '' : dbAmbilCache_('v:' + tabel) || '0';
    data = dbBacaSheet_(tabel);
    if (!DB.modeTulis) dbKeCache_(tabel, data, versi);
  }
  DB.cache[tabel] = data;
  return data;
}

function dbSalin_(o) {
  var c = {};
  for (var k in o) c[k] = Array.isArray(o[k]) ? o[k].slice() : o[k];
  return c;
}

/** Semua baris (salinan) dalam tabel. */
function dbSemua_(tabel) {
  return dbMuat_(tabel).rows.map(dbSalin_);
}

function dbCari_(tabel, kunci) {
  var k = SKEMA[tabel].kunci;
  var rows = dbMuat_(tabel).rows;
  for (var i = 0; i < rows.length; i++) if (rows[i][k] === kunci) return dbSalin_(rows[i]);
  return null;
}

/**
 * Cari satu baris tanpa membaca seluruh tab (TextFinder pada kolom kunci). Untuk permintaan baca yang
 * sangat sering, mis. simpan otomatis ujian CBT. Jatuh kembali ke dbCari_ bila tidak memungkinkan.
 */
function dbCariCepat_(tabel, kunci) {
  if (DB.cache[tabel] || DB.modeTulis || !kunci) return dbCari_(tabel, kunci);
  try {
    var sh = dbSheet_(tabel);
    var lebar = sh.getLastColumn();
    var akhir = sh.getLastRow();
    if (akhir < 2) return null;
    var header = sh.getRange(1, 1, 1, lebar).getValues()[0].map(function (h) { return String(h).trim(); });
    var skema = SKEMA[tabel];
    var kol = header.indexOf(skema.kunci);
    var rentang = kol >= 0 ? sh.getRange(2, kol + 1, akhir - 1, 1) : null;
    if (!rentang || typeof rentang.createTextFinder !== 'function') return dbCari_(tabel, kunci);
    var sel = rentang.createTextFinder(String(kunci)).matchEntireCell(true).findNext();
    if (!sel) return null;
    var baris = sh.getRange(sel.getRow(), 1, 1, lebar).getValues()[0];
    var obj = { _row: sel.getRow() };
    skema.kolom.forEach(function (c) {
      var i = header.indexOf(c);
      obj[c] = dbDeserialisasi_(tabel, c, i >= 0 ? baris[i] : '');
    });
    return obj[skema.kunci] === kunci ? obj : dbCari_(tabel, kunci);
  } catch (e) {
    return dbCari_(tabel, kunci);
  }
}

function dbFilter_(tabel, fn) {
  return dbSemua_(tabel).filter(fn);
}

// ---------------------------------------------------------------------------
// Tulis (panggil hanya di dalam permintaan mode tulis / dengan kunci)
// ---------------------------------------------------------------------------

function dbPastikanModeTulis_() {
  if (!DB.modeTulis) {
    DB.modeTulis = true;
    DB.cache = {};
    DB.pra = {};
  }
}

/** Setelah menulis: salinan tabel di CacheService tidak berlaku lagi; cache eksekusi dibuang bila perlu. */
function dbSelesaiTulis_(tabel, buangCache) {
  if (buangCache) delete DB.cache[tabel];
  DB.tertulis[tabel] = true;
  if (DB.terkunci) {
    // Selama kunci dipegang cukup sekali; dbTuntaskanTulis_ mengulanginya setelah semua tulisan sampai di Sheets.
    if (!DB.kotor[tabel]) dbBumpVersi_(tabel);
    DB.kotor[tabel] = true;
    return;
  }
  SpreadsheetApp.flush();
  dbBumpVersi_(tabel);
}

/**
 * Sebelum kunci tulis dilepas: pastikan semua tulisan sudah sampai di Sheets, baru nyatakan salinan cache lama tidak
 * berlaku. Tanpa ini, permintaan lain bisa membaca Sheets sesaat sebelum tulisannya sampai lalu menyimpan data lama.
 * berhasil = fungsi penulisnya selesai tanpa galat; kegagalan Sheets menyimpan data tidak boleh dianggap sukses.
 */
function dbTuntaskanTulis_(berhasil) {
  var tabel = Object.keys(DB.kotor);
  if (!tabel.length) return;
  DB.kotor = {};
  var galat = null;
  try {
    SpreadsheetApp.flush();
  } catch (e) {
    galat = e;
  }
  dbBumpVersi_(tabel);
  if (galat && berhasil) throw galat;
}

/**
 * Kembali ke mode baca sesudah menulis di eksekusi yang sama: tabel yang ditulis dibaca ulang dari Sheets, sedangkan tabel
 * lain yang sudah dimuat tetap dipakai.
 */
function dbKembaliBaca_() {
  Object.keys(DB.tertulis).forEach(function (t) { delete DB.cache[t]; });
  DB.tertulis = {};
  DB.pra = {};
  DB.modeTulis = false;
}

function dbBarisDariObjek_(tabel, header, obj, lama) {
  var cols = SKEMA[tabel].kolom;
  return header.map(function (h, i) {
    if (cols.indexOf(h) < 0) return lama ? lama[i] : '';
    var sebelum = lama ? lama[i] : null;
    var nilai = dbNilaiSel_(tabel, h, obj[h], sebelum);
    var m = typeof sebelum === 'string' ? RE_PENANDA_TP.exec(sebelum) : null;
    if (m && nilai !== sebelum) DB.tpBuang.push(m[1]);
    return nilai;
  });
}

function dbTambahBanyak_(tabel, objs) {
  if (!objs.length) return [];
  dbPastikanModeTulis_();
  var data = dbMuat_(tabel);
  var sh = dbSheet_(tabel);
  var rows = objs.map(function (o) { return dbBarisDariObjek_(tabel, data.header, o, null); });
  dbTulisTeksPanjang_();
  var awal = Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(awal, 1, rows.length, data.header.length).setValues(rows);
  objs.forEach(function (o, i) {
    var c = dbSalin_(o);
    c._row = awal + i;
    data.rows.push(c);
  });
  delete data._indeks;
  dbSelesaiTulis_(tabel, false);
  return objs;
}

function dbTambah_(tabel, obj) {
  dbTambahBanyak_(tabel, [obj]);
  return obj;
}

/**
 * Ubah beberapa baris: perubahan = [{kunci..., field: nilai}].
 * Setiap panggilan ke Sheets lambat, jadi baris yang berdekatan dibaca sekaligus dan yang berurutan ditulis sekaligus.
 */
function dbUbahBanyak_(tabel, perubahan) {
  if (!perubahan.length) return 0;
  dbPastikanModeTulis_();
  var k = SKEMA[tabel].kunci;
  var data = dbMuat_(tabel);
  var byKey = {};
  data.rows.forEach(function (r) { byKey[r[k]] = r; });
  var ubah = {}; // nomor baris -> {lama, p, isi}
  var n = 0;
  perubahan.forEach(function (p) {
    var lama = byKey[p[k]];
    if (!lama) return;
    if (!ubah[lama._row]) ubah[lama._row] = { lama: lama, p: {} };
    Object.assign(ubah[lama._row].p, p);
    n++;
  });
  var baris = Object.keys(ubah).map(Number).sort(function (a, b) { return a - b; });
  if (!baris.length) return 0;
  var sh = dbSheet_(tabel);
  var lebar = data.header.length;
  var kolomKunci = data.header.indexOf(k);
  /** fn(awal, akhir) untuk setiap kelompok baris yang jarak antarbarisnya paling jauh `jeda`. */
  var perKelompok = function (jeda, fn) {
    for (var a = 0, b = 0; a < baris.length; a = ++b) {
      while (b + 1 < baris.length && baris[b + 1] - baris[b] <= jeda) b++;
      fn(baris[a], baris[b]);
    }
  };
  perKelompok(20, function (awal, akhir) {
    sh.getRange(awal, 1, akhir - awal + 1, lebar).getValues().forEach(function (mentah, i) {
      var u = ubah[awal + i];
      if (!u) return;
      if (String(mentah[kolomKunci]) !== String(u.lama[k])) gagal_('Data berubah saat sedang disimpan. Muat ulang halaman lalu coba lagi.');
      u.isi = dbBarisDariObjek_(tabel, data.header, Object.assign({}, u.lama, u.p), mentah);
    });
  });
  dbTulisTeksPanjang_();
  perKelompok(1, function (awal, akhir) {
    var nilai = [];
    for (var r = awal; r <= akhir; r++) nilai.push(ubah[r].isi);
    sh.getRange(awal, 1, nilai.length, lebar).setValues(nilai);
  });
  baris.forEach(function (r) { Object.assign(ubah[r].lama, ubah[r].p); });
  dbSelesaiTulis_(tabel, false);
  dbBuangTeksPanjang_();
  return n;
}

function dbUbah_(tabel, kunci, patch) {
  var p = Object.assign({}, patch);
  p[SKEMA[tabel].kunci] = kunci;
  return dbUbahBanyak_(tabel, [p]);
}

/** Hapus baris berdasarkan daftar kunci. Penghapusan banyak baris dilakukan dengan menulis ulang tabel. */
function dbHapusBanyak_(tabel, kunciList) {
  if (!kunciList.length) return 0;
  dbPastikanModeTulis_();
  var k = SKEMA[tabel].kunci;
  var target = {};
  kunciList.forEach(function (x) { target[x] = true; });
  var sh = dbSheet_(tabel);
  var values = sh.getDataRange().getValues();
  var kolomKunci = values[0].map(String).indexOf(k);
  var hapusBaris = [];
  for (var r = 1; r < values.length; r++) {
    if (!target[values[r][kolomKunci]]) continue;
    hapusBaris.push(r + 1);
    if (tabel !== 'TeksPanjang') {
      values[r].forEach(function (v) {
        var m = typeof v === 'string' ? RE_PENANDA_TP.exec(v) : null;
        if (m) DB.tpBuang.push(m[1]);
      });
    }
  }
  if (!hapusBaris.length) return 0;
  if (hapusBaris.length <= 15) {
    hapusBaris.sort(function (a, b) { return b - a; }).forEach(function (row) { sh.deleteRow(row); });
  } else {
    var sisa = values.slice(1).filter(function (row) { return !target[row[kolomKunci]]; });
    var lebar = values[0].length;
    sh.getRange(2, 1, values.length - 1, lebar).clearContent();
    if (sisa.length) {
      // Tulis ulang nilai mentah; teks yang rawan dikonversi Sheets diberi apostrof lagi.
      sh.getRange(2, 1, sisa.length, lebar).setValues(
        sisa.map(function (row) {
          return row.map(function (v) { return typeof v === 'string' ? dbLindungiTeks_(v) : v; });
        }),
      );
    }
  }
  dbSelesaiTulis_(tabel, true);
  if (tabel !== 'TeksPanjang') dbBuangTeksPanjang_();
  return hapusBaris.length;
}

function dbHapus_(tabel, kunci) {
  return dbHapusBanyak_(tabel, [kunci]);
}

// ---------------------------------------------------------------------------
// Teks panjang: satu sel Google Sheets hanya muat 50.000 karakter. Teks yang lebih panjang (soal,
// pilihan, pembahasan, jawaban, materi, dsb.) dipotong ke tab TeksPanjang, dan selnya berisi penanda
// ⟦TP:induk⟧. Pembacaan menyusun kembali teksnya, sehingga panjang teks tidak dibatasi.
// ---------------------------------------------------------------------------

var DB_BATAS_SEL = 45000;
var DB_POTONGAN_TEKS = 40000;
var RE_PENANDA_TP = /^\u27E6TP:([A-Za-z0-9_-]+)\u27E7$/;

function dbIndeksTeksPanjang_() {
  var data = dbMuat_('TeksPanjang');
  if (!data._indeks) {
    var idx = {};
    data.rows.forEach(function (r) { (idx[r.induk] || (idx[r.induk] = [])).push(r); });
    Object.keys(idx).forEach(function (k) { idx[k].sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0); }); });
    data._indeks = idx;
  }
  return data._indeks;
}

/** Nilai mentah sel → teks lengkap bila sel berisi penanda teks panjang. */
function dbBacaTeksPanjang_(raw) {
  if (typeof raw !== 'string' || raw.charAt(0) !== '\u27E6') return raw;
  var m = RE_PENANDA_TP.exec(raw);
  if (!m) return raw;
  var bagian = dbIndeksTeksPanjang_()[m[1]];
  if (!bagian) {
    console.warn('Teks panjang ' + m[1] + ' tidak ditemukan di tab TeksPanjang.');
    return '';
  }
  return bagian.map(function (r) { return r.isi; }).join('');
}

/** Nilai sel untuk ditulis. Teks melebihi batas sel dipindah ke tab TeksPanjang (ditulis oleh dbTulisTeksPanjang_). */
function dbNilaiSel_(tabel, kolom, v, sebelum) {
  var s = dbSerialisasi_(tabel, kolom, v);
  if (tabel === 'TeksPanjang' || typeof s !== 'string' || s.length <= DB_BATAS_SEL) return s;
  var t = dbTipe_(tabel, kolom);
  // Awalan apostrof dari dbLindungiTeks_ tidak ikut disimpan; teks utuh tidak dibaca ulang oleh Sheets.
  var asli = (t === 'text' || t === 'list') && s.charAt(0) === "'" ? s.slice(1) : s;
  if (typeof sebelum === 'string' && RE_PENANDA_TP.test(sebelum) && dbBacaTeksPanjang_(sebelum) === asli) return sebelum;
  var induk = idBaru_('TP');
  var n = 0;
  for (var i = 0; i < asli.length; n++) {
    var akhir = Math.min(asli.length, i + DB_POTONGAN_TEKS);
    var kode = asli.charCodeAt(akhir - 1);
    if (akhir < asli.length && kode >= 0xd800 && kode <= 0xdbff) akhir--; // jangan memotong emoji/pasangan surrogate
    DB.tpBaru.push({ id: induk + '.' + n, induk: induk, urutan: n, isi: asli.slice(i, akhir) });
    i = akhir;
  }
  return '\u27E6TP:' + induk + '\u27E7';
}

function dbTulisTeksPanjang_() {
  if (!DB.tpBaru.length) return;
  var list = DB.tpBaru;
  DB.tpBaru = [];
  dbTambahBanyak_('TeksPanjang', list);
}

/** Hapus potongan teks panjang yang tidak dipakai lagi (sel diubah atau barisnya dihapus). */
function dbBuangTeksPanjang_() {
  if (!DB.tpBuang.length) return;
  var induk = DB.tpBuang;
  DB.tpBuang = [];
  var idx = dbIndeksTeksPanjang_();
  var ids = [];
  induk.forEach(function (k) { (idx[k] || []).forEach(function (r) { ids.push(r.id); }); });
  if (ids.length) dbHapusBanyak_('TeksPanjang', ids);
}

// ---------------------------------------------------------------------------
// Pengaturan & log
// ---------------------------------------------------------------------------

function pengaturanSemua_() {
  var out = {};
  Object.keys(PENGATURAN_DEFAULT).forEach(function (k) { out[k] = PENGATURAN_DEFAULT[k].nilai; });
  dbSemua_('Pengaturan').forEach(function (r) { out[r.kunci] = r.nilai; });
  return {
    namaLembaga: out.namaLembaga || APP.NAMA_DEFAULT,
    mingguKeDepan: Math.min(12, Math.max(1, Number(out.mingguKeDepan) || 4)),
    unitRotasi: out.unitRotasi === 'PERTEMUAN' ? 'PERTEMUAN' : 'MINGGUAN',
    sinkronOtomatis: String(out.sinkronOtomatis).toUpperCase() !== 'FALSE',
    tandaiSelesaiOtomatis: String(out.tandaiSelesaiOtomatis).toUpperCase() !== 'FALSE',
    kkmDefault: Math.min(100, Math.max(0, Number(out.kkmDefault) || 70)),
    ekstensiDiblokir: String(out.ekstensiDiblokir || '')
      .toLowerCase()
      .split(/[\s,;]+/)
      .map(function (x) { return x.replace(/^\./, ''); })
      .filter(Boolean),
    wa: {
      aktif: String(out.waAktif).toUpperCase() === 'TRUE',
      penyedia: out.waPenyedia === 'KUSTOM' ? 'KUSTOM' : 'FONNTE',
      urlKustom: String(out.waUrlKustom || ''),
      h1Aktif: String(out.waH1Aktif).toUpperCase() !== 'FALSE',
      h1Jam: logicIsTime_(String(out.waH1Jam)) ? String(out.waH1Jam) : '19:00',
      hariHAktif: String(out.waHariHAktif).toUpperCase() !== 'FALSE',
      hariHMenit: Math.min(720, Math.max(15, Number(out.waHariHMenit) || 120)),
      kabarPerubahan: String(out.waKabarPerubahan).toUpperCase() !== 'FALSE',
      templatH1: String(out.waTemplateH1 || ''),
      templatHariH: String(out.waTemplateHariH || ''),
      templatPerubahan: String(out.waTemplatePerubahan || ''),
    },
    pts: {
      aktif: String(out.ptsAktif).toUpperCase() !== 'FALSE',
      info: String(out.ptsInfo || ''),
    },
    notif: {
      waTrainer: String(out.notifWaTrainer).toUpperCase() !== 'FALSE',
      simpanHari: Math.min(365, Math.max(7, Number(out.notifSimpanHari) || 90)),
      pengingat: {
        aktif: String(out.notifPengingatAktif).toUpperCase() !== 'FALSE',
        menit: Math.min(1440, Math.max(30, Math.round(Number(out.notifPengingatMenit)) || 180)),
        trainer: String(out.notifPengingatTrainer).toUpperCase() !== 'FALSE',
      },
    },
    otomasiTerakhirMingguan: out.otomasiTerakhirMingguan || '',
    otomasiTerakhirHarian: out.otomasiTerakhirHarian || '',
  };
}

function pengaturanSimpan_(perubahan) {
  var ada = indeksBy_(dbSemua_('Pengaturan'), 'kunci');
  var baru = [];
  var ubah = [];
  Object.keys(perubahan).forEach(function (k) {
    var nilai = String(perubahan[k]);
    if (ada[k]) ubah.push({ kunci: k, nilai: nilai });
    else baru.push({ kunci: k, nilai: nilai, keterangan: PENGATURAN_DEFAULT[k] ? PENGATURAN_DEFAULT[k].ket : '' });
  });
  dbUbahBanyak_('Pengaturan', ubah);
  dbTambahBanyak_('Pengaturan', baru);
}

function catatLog_(user, aksi, detail) {
  try {
    dbTambah_('Log', {
      waktu: sekarangIso_(),
      userId: user ? user.id : 'SISTEM',
      nama: user ? user.nama : 'Otomasi',
      aksi: aksi,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail || ''),
    });
  } catch (e) {
    console.error('Gagal menulis log: ' + e);
  }
}
