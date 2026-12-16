/**
 * Lapisan akses data di atas Google Sheets.
 * - Baris 1 setiap tab berisi nama kolom; urutan kolom boleh diubah atau ditambah kolom lain secara manual.
 * - Pembacaan di-cache per eksekusi dan (untuk permintaan baca) di CacheService selama 2 menit.
 * - Penulisan selalu membaca ulang dari sheet dan memverifikasi baris sebelum mengubahnya.
 */

var DB = { ss: null, cache: {}, modeTulis: false, terkunci: false, tpBaru: [], tpBuang: [] };

function dbReset_() {
  DB.ss = null;
  DB.cache = {};
  DB.modeTulis = false;
  DB.terkunci = false;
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
    sh = ss.insertSheet(tabel);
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

function dbCacheKey_(tabel) {
  var cache = CacheService.getScriptCache();
  var versi = cache.get('v:' + tabel) || '0';
  return 'tbl:' + tabel + ':' + versi;
}

function dbBumpVersi_(tabel) {
  try {
    CacheService.getScriptCache().put('v:' + tabel, String(Date.now()) + Math.random().toString(36).slice(2, 6), 21600);
  } catch (e) {
    // abaikan
  }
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
  var data = null;
  var key = null;
  if (!DB.modeTulis) {
    try {
      key = dbCacheKey_(tabel);
      var hit = CacheService.getScriptCache().get(key);
      if (hit) data = JSON.parse(hit);
    } catch (e) {
      data = null;
    }
  }
  if (!data) {
    data = dbBacaSheet_(tabel);
    if (!DB.modeTulis && key) {
      try {
        var json = JSON.stringify(data);
        if (json.length < 95000) CacheService.getScriptCache().put(key, json, APP.CACHE_TABEL_DETIK);
      } catch (e) {
        // tabel terlalu besar untuk cache — tidak masalah
      }
    }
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
  }
}

/** Setelah menulis: naikkan versi cache lintas-eksekusi; cache eksekusi dibuang bila perlu. */
function dbSelesaiTulis_(tabel, buangCache) {
  if (buangCache) delete DB.cache[tabel];
  dbBumpVersi_(tabel);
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

/** Ubah beberapa baris: perubahan = [{kunci..., field: nilai}] */
function dbUbahBanyak_(tabel, perubahan) {
  if (!perubahan.length) return 0;
  dbPastikanModeTulis_();
  var k = SKEMA[tabel].kunci;
  var data = dbMuat_(tabel);
  var byKey = {};
  data.rows.forEach(function (r) { byKey[r[k]] = r; });
  var sh = dbSheet_(tabel);
  var kolomKunci = data.header.indexOf(k) + 1;
  var n = 0;
  perubahan.forEach(function (p) {
    var lama = byKey[p[k]];
    if (!lama) return;
    var range = sh.getRange(lama._row, 1, 1, data.header.length);
    var mentah = range.getValues()[0];
    if (String(mentah[kolomKunci - 1]) !== String(p[k])) {
      gagal_('Data berubah saat sedang disimpan. Muat ulang halaman lalu coba lagi.');
    }
    var baru = Object.assign({}, lama, p);
    var baris = dbBarisDariObjek_(tabel, data.header, baru, mentah);
    dbTulisTeksPanjang_();
    range.setValues([baris]);
    Object.assign(lama, p);
    n++;
  });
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
