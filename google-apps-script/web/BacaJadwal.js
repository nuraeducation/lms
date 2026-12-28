/* ==========================================================================
 * BACA JADWAL
 * Mengubah isi lembar Excel (atau tabel lain, lihat FileJadwal.js) menjadi daftar pertemuan per kelas.
 *
 * Bentuk utamanya jadwal aSc TimeTables: satu kisi per kelas, judulnya nama kelas, barisnya Senin–Minggu, dan kolomnya
 * pekan + jam ("10-16 Agustus 2026 / 19:00 - 20:30") dengan nama trainer di dalam sel. Bentuk contoh Excel dari LMS: satu
 * tabel untuk semua kelas (Hari | Tanggal | Waktu | kelas A | kelas B | …). Kisi yang dibalik (hari di atas), beberapa kelas
 * bertumpuk dalam satu lembar, rekap semua kelas, jadwal per trainer, dan daftar biasa
 * (Kelas | Tanggal | Jam | Mapel | Trainer | Ruang) juga dikenali. Daftar siswa di file yang sama dibaca BacaSiswa.js.
 *
 * Cara kerjanya: setiap sel diperiksa faktanya (pekan, tanggal, hari, jam, kelas). Sel yang isinya hanya fakta menjadi
 * "kunci" untuk sel di kanan dan di bawahnya; sel lain adalah isi pertemuan. Berkas ini tidak menyentuh halaman maupun
 * server, sehingga seluruhnya dapat dites tanpa peramban.
 * ========================================================================== */

/* ---------------------------------------------------------------- Tanggal */
function jdMs(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
function jdTeks(ms) { return new Date(ms).toISOString().slice(0, 10); }
function jdTambah(s, n) { return jdTeks(jdMs(s) + n * 86400000); }
/** 1 = Senin … 7 = Minggu. */
function jdHari(s) { return new Date(jdMs(s)).getUTCDay() || 7; }
function jdSenin(s) { return jdTambah(s, 1 - jdHari(s)); }
function jdBuat(d, m, y) {
  d = +d; m = +m; y = +y;
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 2000 && y <= 2099)) return '';
  var t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : '';
}
/** Tahun dua angka → empat angka; di luar kisaran wajar dianggap bukan tahun. */
function jdTahun(t) {
  if (!t) return 0;
  var n = +t;
  return n >= 2000 && n <= 2099 ? n : n >= 20 && n <= 60 ? 2000 + n : 0;
}
/** Tanggal tanpa tahun: pilih tahun yang membuatnya paling dekat dengan hari ini (atau tahun yang tertulis di dokumen). */
function jdTanpaTahun(d, m, acuan) {
  if (acuan.tahun) return jdBuat(d, m, acuan.tahun);
  var kini = acuan.hariIni || jdTeks(Date.now());
  var y = +kini.slice(0, 4);
  var pilih = '';
  [y - 1, y, y + 1].forEach(function (x) {
    var t = jdBuat(d, m, x);
    if (t && (!pilih || Math.abs(jdMs(t) - jdMs(kini)) < Math.abs(jdMs(pilih) - jdMs(kini)))) pilih = t;
  });
  return pilih;
}

/* ---------------------------------------------------------------- Pola penulisan */
var POLA_BULAN_JD = '(jan(?:uari|uary)?|[fp]eb(?:ruari|ruary)?|mar(?:et|ch)?|apr(?:il)?|mei|may|jun[ie]?|jul[iy]?|aug(?:ust)?|ag(?:ustus|ust|us|ts|st|u|t|s)|sept?(?:ember)?|o[kc]t(?:ober)?|no[vp](?:ember)?|de[sc](?:ember)?)(?![a-z])\\.?';
var NO_BULAN_JD = { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };
var HARI_JD = { senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, 'jum at': 5, jumaat: 5, sabtu: 6, minggu: 7, ahad: 7, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7 };
var HARI_SINGKAT_JD = { sen: 1, sn: 1, sel: 2, sl: 2, rab: 3, rb: 3, kam: 4, km: 4, jum: 5, jmt: 5, jm: 5, sab: 6, sb: 6, ming: 7, mgg: 7, min: 7, mg: 7, ahd: 7, mon: 1, mo: 1, tue: 2, tues: 2, tu: 2, wed: 3, we: 3, thu: 4, thur: 4, thurs: 4, th: 4, fri: 5, fr: 5, sat: 6, sa: 6, sun: 7, su: 7 };
var NAMA_HARI_JD = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
var URUTAN_JD = { pertama: 1, kesatu: 1, kedua: 2, ketiga: 3, keempat: 4, kelima: 5, keenam: 6, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
var SAMPAI_JD = '\\s*(?:-|s\\s*[\\/.]\\s*d\\.?|sd\\.?|sampai(?:\\s+dengan)?|hingga|until|to|~|→|>)\\s*';
var TAHUN_JD = '(?:[\\s.,\\-\\/]*(20\\d\\d|\\d\\d)(?![\\d:.]))?';
var JAM_JD = '(\\d{1,2})\\s*[:.]\\s*(\\d{2})(?:\\s*[:.]\\s*\\d{2})?(?!\\d)(?:\\s*(am|pm|a\\.m\\.?|p\\.m\\.?)(?![a-z]))?(?:\\s*(?:wita|wib|wit)(?![a-z]))?';
var RE_JD = {
  isoRentang: new RegExp('(^|[^\\d])(\\d{4})-(\\d{2})-(\\d{2})' + SAMPAI_JD + '(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)', 'i'),
  iso: /(^|[^\d])(\d{4})-(\d{2})-(\d{2})(?!\d)/,
  rentang: new RegExp('(^|[^\\d:.])(\\d{1,2})(?:[\\s.\\-\\/]*' + POLA_BULAN_JD + TAHUN_JD + ')?' + SAMPAI_JD + '(\\d{1,2})[\\s.\\-\\/]*' + POLA_BULAN_JD + TAHUN_JD, 'i'),
  rentangEn: new RegExp('(^|[^a-z])' + POLA_BULAN_JD + '\\s*(\\d{1,2})(?:st|nd|rd|th)?' + SAMPAI_JD + '(?:' + POLA_BULAN_JD + '\\s*)?(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)' + TAHUN_JD, 'i'),
  rentangAngka: new RegExp('(^|[^\\d:.\\/\\-])(\\d{1,2})([\\/.\\-])(\\d{1,2})(?:\\3(20\\d\\d|\\d\\d))?' + SAMPAI_JD + '(\\d{1,2})\\3(\\d{1,2})\\3(20\\d\\d|\\d\\d)(?!\\d)', 'i'),
  rentangGaris: new RegExp('(^|[^\\d:.\\/\\-])(\\d{1,2})(?:\\/(\\d{1,2}))?' + SAMPAI_JD + '(\\d{1,2})\\/(\\d{1,2})(?![\\d\\/])', 'i'),
  rentangHari: new RegExp('(^|[^\\d:.\\/\\-])(\\d{1,2})' + SAMPAI_JD + '(\\d{1,2})\\/(\\d{1,2})\\/(20\\d\\d|\\d\\d)(?!\\d)', 'i'),
  tanggal: new RegExp('(^|[^\\d:.])(\\d{1,2})[\\s.\\-\\/]*' + POLA_BULAN_JD + TAHUN_JD, 'i'),
  tanggalEn: new RegExp('(^|[^a-z])' + POLA_BULAN_JD + '\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s+(20\\d\\d)(?!\\d)', 'i'),
  angka: /(^|[^\d:.\/\-])(\d{1,2})([\/.\-])(\d{1,2})\3(20\d\d|\d\d)(?!\d)/,
  angkaPendek: /(^|[^\d:.\/\-])(\d{1,2})\/(\d{1,2})(?![\d\/])/,
  jamRentang: new RegExp('(^|[^\\d:.\\/])(?:(?:pukul|jam)\\s*:?\\s*)?' + JAM_JD + SAMPAI_JD + '(?:' + JAM_JD + '|(?:selesai|end))', 'i'),
  jamJelas: new RegExp('(^|[^\\d:.\\/a-z])(?:pukul|jam)\\s*:?\\s*' + JAM_JD, 'i'),
  jamTitikDua: /(^|[^\d:.\/])(\d{1,2}):(\d{2})(?::\d{2})?(?!\d)(?:\s*(am|pm|a\.m\.?|p\.m\.?)(?![a-z]))?(?:\s*(?:wita|wib|wit)(?![a-z]))?/i,
  jamSaja: new RegExp('^\\s*' + JAM_JD + '\\s*$', 'i'),
  pekanKe: /(^|[^a-z])(?:minggu|pekan|week|mgg)\s*-?\s*(?:ke\s*-?\s*)?(\d{1,2}|pertama|kesatu|kedua|ketiga|keempat|kelima|keenam|viii|vii|vi|iv|ix|v|x|iii|ii|i)(?![a-z0-9])/i,
  sesi: /(^|[^a-z])(?:sesi|les|jam\s*ke|jam|jam\s*pelajaran|jp|period|periode|shift|kolom)\s*-?\s*(?:ke\s*-?\s*)?(\d{1,2}|viii|vii|vi|iv|ix|v|x|iii|ii|i)(?![a-z0-9])/i,
  hari: /(^|[^a-z'])(senin|selasa|rabu|kamis|jum'at|jumaat|jumat|jum at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?![a-z])/i,
  kataKunci: /(^|[^a-z])(?:hari|tanggal|tgl|jam|pukul|waktu|wita|wib|wit|pekan|minggu|week|periode|period|sesi|les|shift|day|date|time|mulai|selesai|berlaku|dan|ke|pagi|siang|sore|petang|malam)(?![a-z])/gi,
};
/** Tulisan yang bukan isi jadwal: cap aSc, catatan kaki, nomor halaman, tanda sel kosong. */
var RE_BISING_JD = /^(?:a\s?sc\s*(?:time\s*tables?|edupage).*|(?:menghasilkan|membuat|cetak|dicetak|mencetak)\s*(?:jadwal|pada|tanggal)?\s*:?.*\d.*|(?:jadwal|timetable|schedule)\s*(?:dibuat|dicetak|dihasilkan|generated|printed|created|exported).*|(?:generated|printed|created|exported|updated|diperbarui|dibuat)\s*(?:on|at|by|pada|oleh|tanggal|dengan)?\s*:?.*|(?:halaman|page|hal\.?)\s*\d+.*|(?:petunjuk|cara\s*(?:mengisi|pengisian))\b.*|(?:wali\s*kelas|class\s*teacher|homeroom\s*teacher|home\s*room)\b.*|tidak ada jadwal|kosong|libur|off|istirahat|break|[-–—.·•*_x✓✔\/|\\]+)$/i;
/** Rumus yang gagal ("#REF!") atau kolom tanggal yang terlalu sempit saat disimpan ke CSV ("########"). */
var RE_GALAT_JD = /^(?:#(?:REF!|VALUE!|NAME\?|N\/A|DIV\/0!|NUM!|NULL!|SPILL!|CALC!|ERROR!|BELUM DIHITUNG)|Err:\d+|#{3,})$/i;
/** Judul kolom yang bukan nama kelas maupun isi pertemuan. */
var RE_LABEL_JD = /^(?:no\.?|nomor|#|hari|day|tanggal|tgl\.?|date|jam|waktu|pukul|time|sesi|pekan|week|hari\s*[\/&,-]\s*(?:tanggal|tgl\.?|jam|waktu|sesi)|(?:jam|waktu|sesi|tanggal|tgl\.?|kelas)\s*[\/&,-]\s*(?:hari|kelas|tanggal|jam)|kelas|class|catatan|keterangan|ket\.?|note|notes|paraf|ttd|tanda\s*tangan|total|jumlah)$/i;

function rapiSelJd(t) {
  return String(t === null || t === undefined ? '' : t)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000\t]/g, ' ')
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")
    .split('\n').map(function (x) { return x.replace(/ +/g, ' ').trim(); }).filter(Boolean).join('\n');
}
function noBulanJd(t) { t = t.toLowerCase(); return t.slice(0, 2) === 'ag' ? 8 : NO_BULAN_JD[t.slice(0, 3)] || 0; }
function jamJd(j, m, ampm) {
  j = +j; m = +m;
  if (m > 59) return '';
  if (ampm) { if (j < 1 || j > 12) return ''; j = j % 12 + (/^p/i.test(ampm) ? 12 : 0); }
  if (j > 23) return '';
  return (j < 10 ? '0' : '') + j + ':' + (m < 10 ? '0' : '') + m;
}
function menitJd(j) { return +j.slice(0, 2) * 60 + +j.slice(3); }
function jamDariMenitJd(n) { n = Math.max(0, Math.min(1439, Math.round(n))); return ('0' + Math.floor(n / 60)).slice(-2) + ':' + ('0' + n % 60).slice(-2); }

/** Nama hari di dalam teks → 1–7; lebih dari satu ("Selasa & Kamis", "Senin s/d Jumat") → daftar hari; tidak ada → 0. */
function hariDiDalamJd(t) {
  var re = new RegExp(RE_JD.hari.source, 'gi');
  var out = [];
  var ujung = [];
  for (var m; (m = re.exec(t));) {
    ujung.push({ a: m.index + m[1].length, b: re.lastIndex });
    out.push(HARI_JD[m[2].toLowerCase()]);
  }
  if (out.length === 2 && new RegExp('^' + SAMPAI_JD + '$', 'i').test(t.slice(ujung[0].b, ujung[1].a)) && out[1] > out[0]) {
    for (var h = out[0], semua = []; h <= out[1]; h++) semua.push(h);
    return semua;
  }
  out = out.filter(function (x, i) { return out.indexOf(x) === i; });
  return out.length > 1 ? out : out[0] || 0;
}

/**
 * Fakta di dalam satu sel → {pekan: {dari, sampai}, tanggal, hari (1–7, atau daftar hari),
 * jam: {mulai, selesai}, ke (pekan ke-), sesi, sisa, ada, murni}.
 * sisa = teks yang bukan fakta; murni = isinya hanya fakta (sel kepala). acuan = {tahun, hariIni} untuk tanggal tanpa tahun.
 */
function faktaJadwal(teks, acuan) {
  acuan = acuan || {};
  var f = { pekan: null, tanggal: '', hari: 0, jam: null, ke: 0, sesi: 0, sisa: '', ada: false, murni: false };
  var t = rapiSelJd(teks);
  if (!t) return f;
  var asli = t;
  /** Jalankan pola; bila fn menerima hasilnya, bagian itu dibuang dari teks. Kelompok 1 = huruf sebelum pola. */
  var ambil = function (re, fn) {
    var m = re.exec(t);
    if (!m || !fn(m)) return false;
    var dari = m.index + (re === RE_JD.jamSaja ? 0 : (m[1] || '').length);
    t = t.slice(0, dari) + ' ' + t.slice(m.index + m[0].length);
    return true;
  };
  var tgl = function (d, m, y) { return jdTahun(y) ? jdBuat(d, m, jdTahun(y)) : jdTanpaTahun(d, m, acuan); };
  /** Rentang d1/m1/y1 – d2/m2/y2; bagian awal yang tidak ditulis mengikuti bagian akhirnya. */
  var rentang = function (d1, m1, y1, d2, m2, y2) {
    if (!m2) return false;
    var akhir = tgl(d2, m2, y2);
    if (!akhir) return false;
    m1 = m1 || m2;
    var awal = jdTahun(y1) ? jdBuat(d1, m1, jdTahun(y1)) : jdBuat(d1, m1, +akhir.slice(0, 4) - (+m1 > +m2 ? 1 : 0));
    if (!awal || awal > akhir || jdMs(akhir) - jdMs(awal) > 400 * 86400000) return false;
    if (awal === akhir) f.tanggal = awal;
    else f.pekan = { dari: awal, sampai: akhir };
    return true;
  };
  ambil(RE_JD.isoRentang, function (m) { return rentang(m[4], m[3], m[2], m[7], m[6], m[5]); });
  if (!f.pekan) ambil(RE_JD.rentang, function (m) { return rentang(m[2], m[3] && noBulanJd(m[3]), m[4], m[5], noBulanJd(m[6]), m[7]); });
  if (!f.pekan && !f.tanggal) ambil(RE_JD.rentangEn, function (m) { return rentang(m[3], noBulanJd(m[2]), '', m[5], noBulanJd(m[4] || m[2]), m[6]); });
  if (!f.pekan && !f.tanggal) ambil(RE_JD.rentangAngka, function (m) { return rentang(m[2], m[4], m[5], m[6], m[7], m[8]); });
  if (!f.pekan && !f.tanggal) ambil(RE_JD.rentangHari, function (m) { return rentang(m[2], '', '', m[3], m[4], m[5]); });
  if (!f.pekan && !f.tanggal) ambil(RE_JD.rentangGaris, function (m) { return rentang(m[2], m[3], '', m[4], m[5], ''); });
  if (!f.pekan && !f.tanggal) {
    var satu = function (v) { if (v) f.tanggal = v; return !!v; };
    ambil(RE_JD.iso, function (m) { return satu(jdBuat(m[4], m[3], m[2])); }) ||
      ambil(RE_JD.tanggal, function (m) { return satu(tgl(m[2], noBulanJd(m[3]), m[4])); }) ||
      ambil(RE_JD.tanggalEn, function (m) { return satu(jdBuat(m[3], noBulanJd(m[2]), m[4])); }) ||
      ambil(RE_JD.angka, function (m) {
        if (m[3] === '.' && m[5].length < 4) return false; // 19.00.00 = jam
        var y = jdTahun(m[5]);
        var v = y && (jdBuat(m[2], m[4], y) || jdBuat(m[4], m[2], y));
        // "Senin, 8/10/2026": bulan ditulis lebih dulu bila hanya itu yang cocok dengan nama harinya.
        var h = RE_JD.hari.exec(asli);
        var w = h && y && jdBuat(m[4], m[2], y);
        if (w && v && jdHari(v) !== HARI_JD[h[2].toLowerCase()] && jdHari(w) === HARI_JD[h[2].toLowerCase()]) v = w;
        return satu(v);
      });
  }
  ambil(RE_JD.jamRentang, function (m) {
    var a = jamJd(m[2], m[3], m[4]);
    var b = m[5] ? jamJd(m[5], m[6], m[7]) : '';
    // "4:00 - 5:30 PM": penanda siang/malam di belakang berlaku untuk keduanya.
    if (m[7] && !m[4] && /^p/i.test(m[7]) && jamJd(m[2], m[3], m[7]) && jamJd(m[2], m[3], m[7]) < b) a = jamJd(m[2], m[3], m[7]);
    if (!a || (m[5] && (!b || b <= a))) return false;
    f.jam = { mulai: a, selesai: b };
    return true;
  });
  if (!f.jam) {
    var mulai = function (m) { var a = jamJd(m[2], m[3], m[4]); if (a) f.jam = { mulai: a, selesai: '' }; return !!a; };
    ambil(RE_JD.jamJelas, mulai) || ambil(RE_JD.jamTitikDua, mulai) ||
      ambil(RE_JD.jamSaja, function (m) { return mulai([m[0], '', m[1], m[2], m[3]]); });
  }
  if (!f.pekan && !f.tanggal) {
    ambil(RE_JD.angkaPendek, function (m) {
      var v = RE_JD.hari.test(t) || /^\s*\d{1,2}\/\d{1,2}\s*$/.test(t) || f.jam ? tgl(m[2], m[3], '') : '';
      if (v) f.tanggal = v;
      return !!v;
    });
  }
  if (f.pekan) t = t.replace(/(^|[^a-z])(?:minggu|pekan|week|periode?)(?![a-z])/gi, '$1');
  else if (!f.tanggal) ambil(RE_JD.pekanKe, function (m) { f.ke = +m[2] || URUTAN_JD[m[2].toLowerCase()] || 0; return f.ke > 0 && f.ke <= 60; });
  f.hari = hariDiDalamJd(t);
  if (f.hari) t = t.replace(new RegExp(RE_JD.hari.source, 'gi'), '$1');
  ambil(RE_JD.sesi, function (m) { f.sesi = +m[2] || URUTAN_JD[m[2].toLowerCase()] || 0; return f.sesi > 0 && f.sesi <= 30; });
  var sisa = t.replace(/\(\s*\)/g, ' ').split('\n').map(function (x) { return x.replace(/\s+/g, ' ').replace(/^[\s,;:\/|()\-]+|[\s,;:\/|(\-]+$/g, ''); }).filter(Boolean).join('\n');
  if (!f.hari) {
    var pendek = HARI_SINGKAT_JD[sisa.toLowerCase().replace(/\.$/, '')];
    if (pendek) { f.hari = pendek; sisa = ''; }
  }
  if (/^\d{1,2}\.?$/.test(sisa) && +sisa.replace('.', '') > 0 && +sisa.replace('.', '') <= 20 && !f.sesi) { f.sesi = parseInt(sisa, 10); sisa = ''; }
  f.ada = !!(f.pekan || f.tanggal || f.hari || f.jam || f.ke || f.sesi);
  f.murni = f.ada && !sisa.replace(RE_JD.kataKunci, '$1').replace(/[^A-Za-z0-9\u00c0-\uffff]/g, '');
  f.sisa = f.murni ? '' : sisa;
  return f;
}

/* ---------------------------------------------------------------- Mencocokkan nama dengan data LMS */
var RE_GELAR_JD = /^(?:mrs|mr|miss|ms|mister|sir|ma'?am|mam|madam|bapak|bpk|pak|ibu|bu|kakak|kak|coach|tutor|trainer|guru|ustadzah|ustadz|ustad|ust|dra|drs|dr|ir|prof|hj|h)(?:\.\s*|\s+)/i;
var RE_ADA_GELAR_JD = /^(?:mrs|mr|miss|ms|mister|bapak|bpk|pak|ibu|bu|kakak|kak|coach|ustadzah|ustadz|ust)(?:\.\s*|\s+)\S/i;
var SINONIM_MAPEL_JD = [
  [/^(?:mtk|mat|mate?matika|math(?:s|ematics)?)$/, 'matematika'], [/^(?:fis|fisika|physics)$/, 'fisika'], [/^(?:kim|kimia|chemistry)$/, 'kimia'],
  [/^(?:bio|biologi|biology)$/, 'biologi'], [/^(?:b|bhs|bahasa|bah)\s*(?:ing|ingg|inggris)$|^(?:bing|binggris|english|inggris)$/, 'bahasa inggris'],
  [/^(?:b|bhs|bahasa|bah)\s*(?:ind|indo|indonesia)$|^(?:bindo|bin|indonesia)$/, 'bahasa indonesia'],
];
var RE_MAPEL_JD = /^(?:mtk|matematika.*|fisika.*|kimia.*|biologi.*|ekonomi.*|akuntansi|geografi.*|sejarah.*|sosiologi.*|ipa|ips|ipas|pkn|ppkn|informatika|tik|(?:b|bhs|bahasa)\.?\s*\S+|tps|twk|tiu|tkp|skd|tpa|pu|ppu|pbm|pk|tka|utbk.*|penalaran.*|literasi.*|numerasi.*|pengetahuan.*|toefl.*|psikotes.*)$/i;

function polosJd(t) { return rapiSelJd(t).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ').trim(); }
/** Nama tanpa sapaan dan gelar: "Ms.Riana" → "riana", "Mr. Asmar, S.Pd" → "asmar". */
function intiOrangJd(t) {
  t = rapiSelJd(t).replace(/\n/g, ' ').replace(/,.*$/, '').replace(/\s+(?:s|m|a)\.\s?(?:pd|si|sc|kom|hum|t|e|h|ag|psi|farm|stat|mat|ak|kes|gz|ptk|tr)\b.*$/i, '');
  for (var i = 0; i < 3; i++) { var b = t.replace(RE_GELAR_JD, ''); if (b === t || !b.trim()) break; t = b; }
  return polosJd(t);
}
function intiKelasJd(t) {
  t = polosJd(t);
  var b = t.replace(/(^| )(?:kelas|class|nura|rombel|jadwal|les)(?= |$)/g, ' ').replace(/ +/g, ' ').trim();
  return (b || t).replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2');
}
function intiMapelJd(t) {
  t = polosJd(t);
  for (var i = 0; i < SINONIM_MAPEL_JD.length; i++) if (SINONIM_MAPEL_JD[i][0].test(t)) return SINONIM_MAPEL_JD[i][1];
  return t;
}
function intiRuangJd(t) { return polosJd(String(t).replace(/[\u00e8-\u00eb]/g, 'e')).replace(/^(?:ruangan|ruang|room|rg|r)(?= |\d)\s*/, 'r '); }
var INTI_JD = { trainer: intiOrangJd, kelas: intiKelasJd, mapel: intiMapelJd, ruang: intiRuangJd };

/** Jarak ketik (sisip, hapus, ganti, tukar) dua kata; berhenti di atas batas. */
function jarakKetikJd(a, b, batas) {
  if (Math.abs(a.length - b.length) > batas) return batas + 1;
  var lalu2 = [];
  var lalu = [];
  var i;
  var j;
  for (j = 0; j <= b.length; j++) lalu[j] = j;
  for (i = 1; i <= a.length; i++) {
    var kini = [i];
    for (j = 1; j <= b.length; j++) {
      var beda = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      kini[j] = Math.min(lalu[j] + 1, kini[j - 1] + 1, lalu[j - 1] + beda);
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) kini[j] = Math.min(kini[j], lalu2[j - 2] + 1);
    }
    lalu2 = lalu;
    lalu = kini;
  }
  return lalu[b.length];
}
/**
 * Cari nama di daftar LMS ([{id, nama}]) → {id, nama, pasti} atau null. pasti = sama persis setelah sapaan/huruf besar
 * diabaikan (atau pernah dipasangkan admin); selain itu "mirip" (Nad → Nadiyah) dan perlu dilihat admin.
 * tegas = hanya terima yang pasti. Nama yang cocok dengan lebih dari satu orang tidak ditebak.
 */
function cariNamaJd(jenis, daftar, teks, alias, tegas) {
  var inti = INTI_JD[jenis];
  var t = inti(teks);
  if (!t || !daftar || !daftar.length) return null;
  var tunggal = function (cocok, pasti) {
    var a = daftar.filter(cocok);
    return a.length === 1 ? { id: a[0].id, nama: a[0].nama, pasti: pasti } : null;
  };
  var idAlias = alias && alias[jenis] && alias[jenis][polosJd(teks)];
  if (idAlias) { var x = tunggal(function (d) { return d.id === idAlias; }, true); if (x) return x; }
  var p = polosJd(teks);
  var hasil = tunggal(function (d) { return polosJd(d.nama) === p; }, true) || tunggal(function (d) { return inti(d.nama) === t; }, true) ||
    tunggal(function (d) { return inti(d.nama).replace(/ /g, '') === t.replace(/ /g, ''); }, true);
  if (hasil || tegas || daftar.some(function (d) { return inti(d.nama) === t; })) return hasil;
  if (t.replace(/ /g, '').length < 3 || (jenis === 'kelas' && /^[\d ]+$/.test(t))) return null;
  var kata = t.split(' ');
  var memuat = function (besar, kecil) { return kecil.every(function (k) { return besar.indexOf(k) >= 0; }); };
  hasil = tunggal(function (d) { var k = inti(d.nama).split(' '); return memuat(k, kata) || memuat(kata, k); }, false);
  if (hasil || jenis === 'ruang') return hasil;
  if (kata[0].length >= 3) hasil = tunggal(function (d) { var k = inti(d.nama).split(' ')[0]; return k.length >= 3 && (k.indexOf(kata[0]) === 0 || kata[0].indexOf(k) === 0); }, false);
  if (hasil) return hasil;
  var rapat = t.replace(/ /g, '');
  var batas = rapat.length >= 8 ? 2 : rapat.length >= 4 ? 1 : 0;
  return batas ? tunggal(function (d) { return jarakKetikJd(inti(d.nama).replace(/ /g, ''), rapat, batas) <= batas || jarakKetikJd(inti(d.nama).split(' ')[0], kata[0], batas) <= (kata[0].length >= 5 ? batas : 0); }, false) : null;
}

/* ---------------------------------------------------------------- Lembar → kisi sel */
/** lembar = {nama, baris: [[teks]], gabung: [[b0, k0, b1, k1]]} → {sel: [[sel|null]], R, K}; sel gabungan menunjuk objek yang sama. */
function kisiJadwal(L, acuan) {
  var K = 0;
  var R = Math.min(L.baris.length, 4000);
  L.baris.forEach(function (b) { K = Math.max(K, b.length); });
  K = Math.min(K, 400);
  var sel = [];
  var r;
  var k;
  var buat = function (t, r0, k0) {
    t = rapiSelJd(t);
    if (!t) return null;
    var s = { t: t, r0: r0, k0: k0, r1: r0, k1: k0, f: faktaJadwal(t, acuan), jenis: 'isi' };
    if (RE_BISING_JD.test(t.replace(/\n/g, ' ')) || RE_GALAT_JD.test(t)) s.jenis = 'bising';
    else if (s.f.murni) s.jenis = 'kunci';
    else if (RE_LABEL_JD.test(t.replace(/\n/g, ' '))) s.jenis = 'label';
    return s;
  };
  for (r = 0; r < R; r++) {
    sel.push([]);
    for (k = 0; k < K; k++) sel[r].push(buat(L.baris[r][k], r, k));
  }
  (L.gabung || []).forEach(function (g) {
    var s = sel[g[0]] && sel[g[0]][g[1]];
    if (!s) return;
    s.r1 = Math.max(s.r0, Math.min(g[2], R - 1));
    s.k1 = Math.max(s.k0, Math.min(g[3], K - 1));
    for (var a = s.r0; a <= s.r1; a++) for (var b = s.k0; b <= s.k1; b++) if (!sel[a][b]) sel[a][b] = s;
  });
  return { sel: sel, R: R, K: K, acuan: acuan };
}
/** Kolom ke-k (mulai 0) → huruf kolom Excel. */
function hurufKolomJd(k) { var s = ''; for (k++; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; }
/** Sel yang rumusnya gagal → 'Jadwal!B12 (#REF!)'; selain itu ''. Sel seperti itu tidak boleh dianggap kosong: pertemuannya akan hilang tanpa disadari. */
function galatSelJd(G, L, r, k) {
  var s = k === undefined ? null : G.sel[r][k];
  return s && s.r0 === r && RE_GALAT_JD.test(s.t) ? (L.nama ? L.nama + '!' : '') + hurufKolomJd(s.k0) + (r + 1) + ' (' + s.t + ')' : '';
}
/** Sel yang mulai di baris r (sel gabungan dihitung sekali), dari kiri ke kanan. */
function selBarisJd(G, r) {
  var out = [];
  for (var k = 0; k < G.K; k++) { var s = G.sel[r][k]; if (s && s.r0 === r && s.k0 === k) out.push(s); }
  return out;
}

/* ---------------------------------------------------------------- Bentuk daftar: Kelas | Tanggal | Jam | Mapel | Trainer | Ruang */
var KOLOM_DAFTAR_JD = [
  ['kelas', /^(?:nama\s*)?(?:kelas|class|rombel|rombongan belajar|kelompok|grup|group)$/],
  ['tanggal', /^(?:hari\s*(?:dan|[\/,&-])?\s*(?:tanggal|tgl\.?)|(?:tanggal|tgl\.?|date)(?:\s*(?:les|belajar|pertemuan|kbm|mengajar))?|(?:tanggal|tgl\.?)\s*[\/,&-]\s*hari)$/],
  ['hari', /^(?:hari|day)(?:\s*(?:les|belajar))?$/],
  ['pekan', /^(?:pekan|minggu\s*(?:ke-?)?|week|periode)$/],
  ['mulai', /^(?:(?:jam|waktu|pukul)\s*)?(?:mulai|masuk|start|awal|dari)$/],
  ['selesai', /^(?:(?:jam|waktu|pukul)\s*)?(?:selesai|berakhir|akhir|end|keluar|pulang|sampai|s\/d)$/],
  ['jam', /^(?:jam|waktu|pukul|time|sesi)(?:\s*(?:les|belajar|pelajaran|kbm|mengajar))?(?:\s*\(?(?:wita|wib|wit)\)?)?$/],
  ['mapel', /^(?:mapel|mata\s*pelajaran|pelajaran|bidang\s*studi|subject|materi)$/],
  ['trainer', /^(?:nama\s*)?(?:trainer|guru|pengajar|tutor|mentor|pengampu|teacher|instruktur|tentor|coach)$/],
  ['ruang', /^(?:ruang(?:an|\s*kelas|\s*belajar)?|room|tempat|lokasi)$/],
  ['catatan', /^(?:catatan|keterangan|ket\.?|notes?)$/],
];
/** Isi kolom menurut judulnya: 'kelas', 'tanggal', 'jam', …; bukan judul kolom yang dikenal → ''. */
function jenisKolomJd(t) {
  t = t.toLowerCase().replace(/\n/g, ' ').replace(/\s*[:*]$/, '');
  for (var i = 0; i < KOLOM_DAFTAR_JD.length; i++) if (KOLOM_DAFTAR_JD[i][1].test(t)) return KOLOM_DAFTAR_JD[i][0];
  return '';
}
function kepalaDaftarJd(G, r) {
  var kol = {};
  var n = 0;
  var lain = 0;
  selBarisJd(G, r).forEach(function (s) {
    var j = jenisKolomJd(s.t);
    if (j) { if (kol[j] === undefined) { kol[j] = s.k0; n++; } return; }
    if (s.jenis === 'kunci') lain += 5;
    else if (s.jenis === 'isi') lain++;
  });
  var waktu = kol.tanggal !== undefined || kol.hari !== undefined || kol.pekan !== undefined;
  var isi = (kol.trainer !== undefined ? 1 : 0) + (kol.mapel !== undefined ? 1 : 0) + (kol.ruang !== undefined ? 1 : 0) + (kol.kelas !== undefined ? 1 : 0);
  return waktu && (kol.jam !== undefined || kol.mulai !== undefined) && isi && n > lain ? kol : null;
}

/* ---------------------------------------------------------------- Judul (nama kelas) */
var RE_UMUM_JD = /(^| )(?:jadwal|timetable|schedule|roster|les|belajar|pelajaran|bimbel|bimbingan|kbm|kelas|class|bulan|tahun|ajaran|semester|ganjil|genap|periode|program|pekan|minggu|mingguan|lembaga|education|kursus|course|tatap|muka|mengajar|siswa|trainer|guru|untuk|nama|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|20\d\d|\d{1,2})(?= |$)/g;
/** Nama kelas di dalam judul: "Jadwal Kelas Nura Melati" → "Nura Melati"; judul umum ("Jadwal Agustus 2026") → ''. */
function namaDariJudulJd(t, opsi) {
  t = rapiSelJd(t).replace(/\n/g, ' ');
  if (!t || RE_BISING_JD.test(t) || RE_LABEL_JD.test(t)) return '';
  var p = polosJd(t);
  if (opsi.lembaga && polosJd(opsi.lembaga) === p) return '';
  var isi = p.replace(RE_UMUM_JD, ' ').replace(RE_UMUM_JD, ' ').trim();
  if (opsi.lembaga) polosJd(opsi.lembaga).split(' ').forEach(function (k) { isi = (' ' + isi + ' ').replace(' ' + k + ' ', ' ').trim(); });
  if (!isi && !/^kelas\s*\S/i.test(t)) return '';
  var nama = t.replace(/^(?:jadwal|timetable|schedule|roster)(?:\s+(?:les|belajar|pelajaran|bimbel|kbm|mingguan|tatap muka))*\s*[:\-]?\s*/i, '');
  var inti = nama.replace(/^(?:nama\s+)?(?:kelas|class)\s*[:\-]?\s+(?=\S)/i, '').trim();
  // "Kelas Nura Melati" → "Nura Melati", tetapi "Kelas 10 A" tetap utuh: "10 A" saja tidak jelas sebagai nama.
  return (/^(?:nama\s+)?(?:kelas|class)\s*[:\-]/i.test(nama) || inti.replace(/[^a-z]/gi, '').length >= 3 ? inti : nama.trim()) || t;
}
/** Kelas LMS yang namanya tertulis utuh di dalam teks panjang ("Jadwal Les Nura Melati Agustus 2026"). */
function kelasDiDalamJd(t, opsi) {
  var p = ' ' + polosJd(t) + ' ';
  var pilih = null;
  (opsi.kelas || []).forEach(function (k) {
    var n = polosJd(k.nama);
    if (n.length >= 3 && p.indexOf(' ' + n + ' ') >= 0 && (!pilih || n.length > polosJd(pilih.nama).length)) pilih = k;
  });
  return pilih ? { id: pilih.id, nama: pilih.nama, pasti: true } : null;
}
var RE_LEMBAR_UMUM_JD = /^(?:sheet|lembar|lembar\s*kerja|table|tabel|page|halaman|worksheet|book|jadwal|timetable|timetables|schedule|classes|kelas|trainer|teachers?|guru|data|export|ekspor|output|hasil|document|dokumen|template|templat|contoh|unduhan|download|rekap|rekapitulasi|ringkasan|summary|semua|all)?[\s_\-()]*\d*$/i;

/**
 * Tandai sel judul sebelum kisi diurai: sel yang menyebut nama kelas (atau trainer/ruang pada jadwal per trainer/ruang),
 * baik yang sudah dikenal LMS maupun belum. Hasil: sel.jenis = 'judul' dengan sel.judul = {kelas|trainer|ruang: {teks, id}}.
 */
function tandaiJudulJd(G, L, opsi) {
  var baris = [];
  var r;
  var kolKunci = {}; // kolom kepala baris (hari/tanggal di kiri)
  var lebar = { k0: G.K, k1: 0 };
  for (r = 0; r < G.R; r++) {
    var c = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
    baris.push(c);
    c.forEach(function (s) { lebar.k0 = Math.min(lebar.k0, s.k0); lebar.k1 = Math.max(lebar.k1, s.k1); });
    if (c.length && c[0].jenis === 'kunci' && (c[0].f.hari || c[0].f.tanggal) && c.filter(function (s) { return s.jenis === 'kunci' && (s.f.hari || s.f.tanggal); }).length === 1) kolKunci[c[0].k0] = (kolKunci[c[0].k0] || 0) + 1;
  }
  var kenal = function (t) {
    var x = cariNamaJd('kelas', opsi.kelas, t, opsi.alias, true) || kelasDiDalamJd(t, opsi);
    if (x) return { kelas: { teks: x.nama, id: x.id } };
    x = cariNamaJd('trainer', opsi.trainer, t, opsi.alias, true);
    if (x) return { trainer: { teks: t, id: x.id } };
    x = cariNamaJd('ruang', opsi.ruang, t, opsi.alias, true);
    return x ? { ruang: { teks: t, id: x.id } } : null;
  };
  var kelasDikenal = function (s) { return s.jenis === 'isi' && !!cariNamaJd('kelas', opsi.kelas, s.t, opsi.alias, true); };
  // Baris yang bisa menjadi judul: tanpa kunci, atau hanya ditemani tulisan pekan ("Nura Melati | | 10-16 Agustus 2026").
  var adaKunci = function (c) {
    var kunci = c.filter(function (s) { return s.jenis === 'kunci'; });
    if (!kunci.length) return false;
    var isi = c.filter(function (s) { return s.jenis === 'isi'; });
    return !(isi.length === 1 && kunci.every(function (s) { return s.f.pekan || s.f.ke; }) && !kunci.some(function (s) { return s.f.hari || s.f.jam; }) && (isi[0].k0 < kunci[0].k0 || kelasDikenal(isi[0])));
  };
  // Kolom yang memuat nama kelas di samping isi atau hari = kepala baris rekap, bukan judul.
  var kolKelas = {};
  baris.forEach(function (c) {
    c.forEach(function (s, i) {
      if (kelasDikenal(s) && (c.slice(i + 1).some(function (x) { return x.jenis === 'isi'; }) || c.slice(0, i).some(function (x) { return x.jenis === 'kunci' && (x.f.hari || x.f.tanggal); }))) kolKelas[s.k0] = true;
    });
  });
  var penuh = Math.max(1, lebar.k1 - lebar.k0 + 1);
  r = 0;
  while (r < G.R) {
    if (!baris[r].length || adaKunci(baris[r])) { r++; continue; }
    // Kumpulan baris tanpa kunci sampai baris berkunci berikutnya (kepala kisi atau hari pertama).
    var awal = r;
    while (r < G.R && !adaKunci(baris[r])) r++;
    if (r >= G.R) break;
    var berikut = baris[r];
    var kepala = !berikut.some(function (s) { return s.jenis === 'isi'; });
    var calon = [];
    for (var a = awal; a < r; a++) {
      if (!baris[a].length) continue;
      var isi = baris[a].filter(function (s) { return s.jenis === 'isi'; });
      // Baris lanjutan hari terakhir kisi sebelumnya (mapel/ruang di bawah nama trainer) bukan judul.
      var lepas = a === 0 || awal === 0 || (function () { for (var z = awal; z < a; z++) if (!baris[z].length) return true; return a > awal && calon.length > 0; })();
      var judul = isi.filter(function (s) {
        if (kolKelas[s.k0] && !kepala) return false;
        if (kolKunci[s.k0] || s.k1 - s.k0 + 1 >= 0.6 * penuh || lepas) return true;
        var x = kenal(s.t);
        return !!(x && x.kelas) || (isi.length === 1 && kepala && !x && !bolehLanjutJd(s, G, opsi));
      });
      if (judul.length && judul.length === isi.length) calon.push({ r: a, sel: judul });
    }
    if (!calon.length) continue;
    // Satu baris kepala berisi banyak nama (rekap: kolom = kelas) ditangani tandaiKelasJd; di sini judul di atas kisi.
    var terpilih = null;
    var nilai = 0;
    calon.forEach(function (b) {
      if (b.sel.length > 1) {
        var kenalan = b.sel.map(function (s) { return kenal(s.t); });
        if (kenalan.every(function (x) { return x && x.kelas; }) && nilai < 90) { nilai = 90; terpilih = b.sel.map(function (s, i) { return { sel: s, judul: kenalan[i] }; }); }
        return;
      }
      var s = b.sel[0];
      var x = kenal(s.t) || kenal(s.f.sisa || s.t);
      var n = x ? (x.kelas ? 100 : 60) : 0;
      if (!x) {
        var nama = namaDariJudulJd(s.f.sisa || s.t, opsi);
        if (nama) { x = { kelas: { teks: nama, id: '' } }; n = /(^|[^a-z])kelas(?![a-z])/i.test(s.t) ? 50 : 40; }
      }
      if (n > nilai) { nilai = n; terpilih = [{ sel: s, judul: x }]; }
    });
    calon.forEach(function (b) { b.sel.forEach(function (s) { s.jenis = 'judul'; s.judul = null; s.kelompok = awal; }); });
    (terpilih || []).forEach(function (x) { x.sel.judul = x.judul; });
  }
}
/** Apakah sel tanpa kepala baris ini lanjutan isi di atasnya (nama yang dikenal, atau teks pendek tepat di bawah sel berisi)? */
function bolehLanjutJd(s, G, opsi) {
  var kenal = s.t.split('\n').every(function (t) { return cariNamaJd('trainer', opsi.trainer, t, opsi.alias) || cariNamaJd('mapel', opsi.mapel, t, opsi.alias) || cariNamaJd('ruang', opsi.ruang, t, opsi.alias) || RE_MAPEL_JD.test(t) || RE_ADA_GELAR_JD.test(t); });
  if (kenal) return true;
  var atas = s.r0 > 0 ? G.sel[s.r0 - 1][s.k0] : null;
  return !!atas && atas.jenis === 'isi' && s.t.length <= 40 && !/[:?!]/.test(s.t);
}

/* ---------------------------------------------------------------- Rekap: nama kelas sebagai kepala kolom / kepala baris */
function tandaiKelasJd(G, opsi) {
  var r;
  var kenal = function (s) { return cariNamaJd('kelas', opsi.kelas, s.t, opsi.alias, true); };
  var bukanKelas = function (s) { return RE_ADA_GELAR_JD.test(s.t) || ['trainer', 'mapel', 'ruang'].some(function (j) { return cariNamaJd(j, opsi[j], s.t, opsi.alias, true); }); };
  var barisHari = function (x) { return x < G.R && selBarisJd(G, x).some(function (s) { return s.jenis === 'kunci' && (s.f.hari || s.f.tanggal); }); };
  for (r = 0; r < G.R; r++) {
    var c = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
    var isi = c.filter(function (s) { return s.jenis === 'isi'; });
    if (!isi.length || c.some(function (s) { return s.jenis === 'kunci'; })) continue;
    // Kepala kolom: baris tanpa kunci, tepat di atas baris yang punya hari dan jamnya sendiri.
    var n = isi.filter(kenal).length;
    var bawah = r + 1;
    while (bawah < G.R && !selBarisJd(G, bawah).length) bawah++;
    var kunciBawah = bawah < G.R ? selBarisJd(G, bawah).filter(function (s) { return s.jenis === 'kunci'; }) : [];
    var lengkap = barisHari(bawah) && kunciBawah.some(function (s) { return s.f.jam; }) && kunciBawah[0].k0 < isi[0].k0;
    if (isi.some(bukanKelas)) continue;
    if ((n >= 1 && isi.length >= 2 && n >= isi.length / 2 && barisHari(bawah)) || (lengkap && isi.every(function (s) { return s.t.length <= 40; }))) {
      isi.forEach(function (s) { var x = kenal(s); s.jenis = 'kunci'; s.f = { kelas: { teks: x ? x.nama : s.t, id: x ? x.id : '' } }; });
    }
  }
  // Kepala baris: tulisan di kiri kolom pertama yang berkepala hari/jam/pekan (rekap: baris = kelas atau trainer).
  var kiri = 0;
  for (r = 0; r < G.R; r++) {
    var b = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
    var kunci = b.filter(function (s) { return s.jenis === 'kunci' && !s.f.kelas; });
    if (kunci.length >= 2 && !b.some(function (s) { return s.jenis === 'isi'; })) { kiri = kunci[0].k0; continue; }
    if (b.some(function (s) { return s.jenis === 'judul'; })) continue;
    b.forEach(function (s) {
      if (s.jenis !== 'isi' || s.k1 >= kiri) return;
      var x = kenal(s);
      var t = x ? null : cariNamaJd('trainer', opsi.trainer, s.t, opsi.alias, true);
      // Catatan yang berdiri sendiri ("Hubungi admin bila ada perubahan: …") bukan nama kelas.
      if (!x && !t && b.length === 1 && (s.t.length > 40 || /[:?!]/.test(s.t))) return;
      s.jenis = 'kunci';
      s.kepalaBaris = true;
      s.f = t ? { pengajar: { teks: s.t, id: t.id } } : { kelas: { teks: x ? x.nama : s.t.replace(/\n/g, ' '), id: x ? x.id : '' } };
    });
  }
}

/* ---------------------------------------------------------------- Kisi → potongan pertemuan */
/** Nama berkas dan nama lembar dapat menyebut waktunya: "10-16 Agustus 2026", "Minggu 2", "Senin" → [fakta berkas, fakta lembar]. */
function faktaNamaJd(G, L) {
  return [L.berkas, L.nama].map(function (n) { return faktaJadwal(String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' '), G.acuan); });
}
/**
 * Baca satu lembar. Hasilnya potongan {kelas, trainer, ruang, tanggal, pekan, ke, hari, mulai, selesai, kolom, teks: [baris], sel}
 * dimasukkan ke keluar; teks yang tidak terpakai ke abai; sel yang rumusnya gagal ke rusak.
 */
function uraiKisiJd(G, L, opsi, keluar, abai, rusak) {
  tandaiJudulJd(G, L, opsi);
  tandaiKelasJd(G, opsi);
  var JENIS = ['pekan', 'tanggal', 'hari', 'jam', 'ke', 'sesi', 'kelas', 'pengajar'];
  var ctx = {};
  JENIS.forEach(function (j) { ctx[j] = []; });
  var asalHari = '';
  faktaNamaJd(G, L).forEach(function (f) {
    ['pekan', 'tanggal', 'hari', 'ke'].forEach(function (j) { if (f[j]) for (var k = 0; k < G.K; k++) ctx[j][k] = f[j]; });
  });
  var judul = [];
  var awal = keluar.length;
  var kosongkan = function (j) { ctx[j] = []; };
  /** Sebarkan nilai kunci di baris ini ke kolom-kolomnya: kolom sendiri, lalu kunci terdekat di kirinya. */
  var sebar = function (jenis, kunci, sendirian, sekat) {
    var baru = [];
    var kiri = null;
    for (var k = 0; k < G.K; k++) {
      for (var i = 0; i < kunci.length; i++) if (k >= kunci[i].k0 && k <= kunci[i].k1) kiri = kunci[i];
      if (sekat[k]) kiri = null;
      baru[k] = sendirian ? kunci[0].f[jenis] : kiri ? kiri.f[jenis] : sekat[k] ? undefined : ctx[jenis][k];
    }
    ctx[jenis] = baru;
  };
  for (var r = 0; r < G.R; r++) {
    var baris = [];
    var pernah = [];
    for (var k = 0; k < G.K; k++) { var s = G.sel[r][k]; if (s && s.jenis !== 'bising' && pernah.indexOf(s) < 0) { pernah.push(s); baris.push(s); } }
    if (!baris.length) continue;
    // Judul: berlaku untuk seluruh kisi di bawahnya (dua judul berdampingan → yang terdekat).
    var jd = baris.filter(function (x) { return x.jenis === 'judul'; });
    if (jd.length) {
      var bernama = jd.filter(function (x) { return x.judul; });
      if (bernama.length) {
        judul = [];
        for (k = 0; k < G.K; k++) {
          judul[k] = bernama.reduce(function (a, b) {
            var jarak = function (x) { return k >= x.k0 && k <= x.k1 ? 0 : Math.min(Math.abs(k - x.k0), Math.abs(k - x.k1)); };
            return jarak(b) < jarak(a) ? b : a;
          }).judul;
        }
        kosongkan('kelas');
      }
      if (jd[0].r0 === r) { kosongkan('hari'); kosongkan('tanggal'); asalHari = ''; }
      jd.forEach(function (x) {
        JENIS.forEach(function (j) { if (x.f[j]) sebar(j, [x], true, []); });
      });
      if (jd.length === baris.length) continue;
    }
    var kunci = baris.filter(function (x) { return x.jenis === 'kunci'; });
    var berhari = kunci.some(function (x) { return x.f.hari || x.f.tanggal; });
    // Kepala yang ditambahi tulisan lain ("Kelas Malam 19.00-20.30", "Senin (upacara)") tetap kepala, bukan isi pertemuan.
    baris.forEach(function (x, i) {
      if (x.jenis !== 'isi' || !x.f.ada || x.r0 !== r) return;
      var pertama = i === 0 && baris.length > 1 && (x.f.hari || x.f.tanggal || x.f.pekan || x.f.jam);
      var diKepala = !berhari && (x.f.jam || x.f.pekan) && ctx.hari[x.k0] === undefined && ctx.tanggal[x.k0] === undefined;
      if (pertama || diKepala) { x.jenis = 'kunci'; kunci.push(x); }
    });
    kunci.sort(function (a, b) { return a.k0 - b.k0; });
    berhari = kunci.some(function (x) { return x.f.hari || x.f.tanggal; });
    var sekat = [];
    baris.forEach(function (x) { if (x.jenis === 'label' && kunci.length) for (var z = x.k0; z <= x.k1; z++) sekat[z] = true; });
    var nWaktu = kunci.filter(function (x) { return x.f.jam || x.f.pekan || x.f.ke || x.f.sesi; }).length;
    if (!berhari && nWaktu >= 2 && asalHari === 'baris') { kosongkan('hari'); kosongkan('tanggal'); asalHari = ''; }
    JENIS.forEach(function (j) {
      var punya = kunci.filter(function (x) { return x.f[j]; });
      if (!punya.length) return;
      sebar(j, punya, baris.length === 1, sekat);
      if (j === 'hari' || j === 'tanggal') {
        asalHari = punya.length > 1 ? 'kolom' : 'baris';
        // Baris hari yang baru tanpa tanggal tidak boleh memakai tanggal baris sebelumnya, dan sebaliknya.
        if (j === 'hari' && !kunci.some(function (x) { return x.f.tanggal; })) kosongkan('tanggal');
        if (j === 'tanggal' && !kunci.some(function (x) { return x.f.hari; })) kosongkan('hari');
      }
      if (j === 'jam' && punya.length > 1) {
        // Jam yang berulang di satu baris kepala (di bawah hari yang sama) tanpa keterangan pekan: kemunculan ke-n = pekan ke-n.
        var ulang = {};
        punya.forEach(function (x) {
          var n = x.f.jam.mulai + (asalHari === 'kolom' ? '|' + (ctx.tanggal[x.k0] || ctx.hari[x.k0]) : '');
          ulang[n] = (ulang[n] || 0) + 1;
          x.ulang = ulang[n];
        });
        ctx.ulang = [];
        var kini = 0;
        for (var z = 0; z < G.K; z++) { punya.forEach(function (x) { if (z >= x.k0 && z <= x.k1) kini = x.ulang; }); ctx.ulang[z] = kini; }
      } else if (j === 'jam') ctx.ulang = null;
      if (j === 'pekan' && punya.length > 1) {
        // Pekan yang sama di beberapa kolom tanpa jam: urutan kolomnya menjadi "sesi ke-n".
        var kali = {};
        var urut = [];
        punya.forEach(function (x) { for (var q = x.k0; q <= x.k1; q++) { var n = x.f.pekan.dari; if (q === x.k0) kali[n] = (kali[n] || 0) + 1; urut[q] = kali[n]; } });
        ctx.urutPekan = urut;
      }
    });
    // Isi pertemuan.
    for (k = 0; k < G.K; k++) {
      var c = G.sel[r][k];
      if (!c || c.jenis !== 'isi') continue;
      var f = c.f;
      var hari = f.hari || ctx.hari[k] || 0;
      var tanggal = f.tanggal || (f.hari ? '' : ctx.tanggal[k]) || '';
      var jam = f.jam || ctx.jam[k] || null;
      if (!hari && !tanggal) { if (c.r0 === r && c.k0 === k) c.sisa = true; continue; }
      if (!berhari && !kunci.length && !c.pakai && c.r0 === r && !bolehLanjutJd(c, G, opsi)) { c.sisa = true; continue; }
      var teks = (f.murni ? '' : f.sisa || c.t);
      var ku = ctx.kelas[k] || null;
      var jk = judul[k] || {};
      // Jadwal per trainer/per ruang: judulnya nama trainer, isinya nama kelas.
      if (!ku && jk.kelas) ku = jk.kelas;
      c.pakai = true;
      c.sisa = false;
      keluar.push({
        lembar: L, sel: c, kelas: ku, trainer: ctx.pengajar[k] || jk.trainer || null, ruang: jk.ruang || null, r: r, k: k,
        tanggal: tanggal, pekan: f.pekan || ctx.pekan[k] || null, ke: f.ke || ctx.ke[k] || (ctx.ulang && ctx.ulang[k]) || 0, hari: hari,
        mulai: jam ? jam.mulai : '', selesai: jam ? jam.selesai : '', sesi: ctx.sesi[k] || (ctx.urutPekan && ctx.urutPekan[k]) || 0, teks: teks,
      });
    }
  }
  // Yang dilaporkan tidak terpakai: isi tanpa hari, dan kepala baris yang tidak dikenal serta tidak punya pertemuan.
  for (r = 0; r < G.R; r++) selBarisJd(G, r).forEach(function (x) {
    if (keluar.length > awal && galatSelJd(G, L, r, x.k0)) rusak.push(galatSelJd(G, L, r, x.k0));
    if (x.jenis === 'isi' ? x.sisa && !x.pakai : x.kepalaBaris && x.f.kelas && !x.f.kelas.id && !keluar.some(function (p) { return p.kelas === x.f.kelas; })) abai.push(x.t);
  });
}

/**
 * Waktu yang tertulis di kolom-kolom waktu baris r. Tanggal dan jam yang dikosongkan mengikuti baris sebelumnya (`lalu` diperbarui).
 * → {baru: baris ini menyebut hari/tanggalnya sendiri, jam: menyebut jamnya sendiri, sesi: nomor sesi, rusak: lihat galatSelJd()}
 */
function waktuBarisJd(G, L, r, kol, lalu) {
  var ambil = function (n) { var s = kol[n] === undefined ? null : G.sel[r][kol[n]]; return s && s.jenis !== 'bising' ? s : null; };
  var ft = (ambil('tanggal') || {}).f || {};
  var fh = (ambil('hari') || {}).f || {};
  var fp = (ambil('pekan') || {}).f || {};
  var sJam = ambil('jam');
  var sMulai = ambil('mulai');
  var sSelesai = ambil('selesai');
  var h = { baru: !!(ft.tanggal || ft.hari || ft.pekan || fh.hari || fh.tanggal), jam: false, sesi: sJam && sJam.f.sesi ? sJam.f.sesi : 0, rusak: '' };
  if (h.baru) lalu.waktu = { tanggal: ft.tanggal || fh.tanggal || '', hari: ft.hari || fh.hari || 0, pekan: ft.pekan || null };
  if (fp.pekan || fp.ke || fp.sesi) lalu.pekan = { pekan: fp.pekan, ke: fp.ke || fp.sesi || 0 };
  var fj = null;
  if (sJam && sJam.f.jam) fj = sJam.f.jam;
  if (sMulai && sMulai.f.jam) fj = { mulai: sMulai.f.jam.mulai, selesai: sMulai.f.jam.selesai || (sSelesai && sSelesai.f.jam ? sSelesai.f.jam.mulai : '') };
  if (fj) { lalu.jam = fj; h.jam = true; }
  ['tanggal', 'pekan', 'jam', 'mulai', 'selesai'].forEach(function (n) { h.rusak = h.rusak || galatSelJd(G, L, r, kol[n]); });
  if (!h.rusak && kol.tanggal === undefined) h.rusak = galatSelJd(G, L, r, kol.hari);
  return h;
}

/** Lembar berbentuk daftar → potongan pertemuan. Mengembalikan false bila tidak ada kepala daftar di lembar ini. */
function uraiDaftarJd(G, L, opsi, keluar, abai, rusak) {
  var kol = null;
  var lalu = {};
  var ada = false;
  var judul = null;
  for (var r = 0; r < G.R; r++) {
    var kp = kepalaDaftarJd(G, r);
    if (kp) {
      kol = kp;
      ada = true;
      lalu = {};
      // "Jam" bergabung di atas "Mulai | Selesai" pada baris berikutnya.
      if (kol.mulai === undefined && r + 1 < G.R) {
        var anak = {};
        var semuaLabel = selBarisJd(G, r + 1).every(function (s) { var j = jenisKolomJd(s.t); if (j) anak[j] = s.k0; return !!j; });
        if (semuaLabel && anak.mulai !== undefined) { kol.mulai = anak.mulai; if (anak.selesai !== undefined) kol.selesai = anak.selesai; r++; }
      }
      continue;
    }
    var baris = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
    if (!baris.length) continue;
    if (!kol || (baris.length === 1 && kol.kelas === undefined && baris[0].jenis === 'isi')) {
      if (baris.length === 1) {
        var x = cariNamaJd('kelas', opsi.kelas, baris[0].t, opsi.alias, true) || kelasDiDalamJd(baris[0].t, opsi);
        var nama = x ? x.nama : namaDariJudulJd(baris[0].t, opsi);
        if (nama && (x || !judul || !judul.id || kol)) { judul = { teks: nama, id: x ? x.id : '' }; lalu = {}; }
      }
      continue;
    }
    var ambil = function (n) { var s = kol[n] === undefined ? null : G.sel[r][kol[n]]; return s && s.jenis !== 'bising' ? s : null; };
    var wb = waktuBarisJd(G, L, r, kol, lalu);
    var sk = ambil('kelas');
    if (sk) lalu.kelas = sk.t;
    var isi = ['trainer', 'mapel', 'ruang'].map(ambil);
    var galat = ['kelas', 'trainer', 'mapel', 'ruang'].map(function (n) { return galatSelJd(G, L, r, kol[n]); }).filter(Boolean);
    if (!galat.length && !isi[0] && !isi[1] && !(sk && (wb.baru || wb.jam)) && !(isi[2] && (wb.baru || wb.jam))) continue;
    if (wb.rusak || galat.length) { rusak.push(wb.rusak || galat[0]); continue; }
    var w = lalu.waktu;
    if (!w || (!w.tanggal && !w.hari)) { abai.push(baris.map(function (s) { return s.t; }).join(' | ')); continue; }
    var kls = null;
    if (kol.kelas !== undefined) { var y = lalu.kelas && cariNamaJd('kelas', opsi.kelas, lalu.kelas, opsi.alias, true); kls = lalu.kelas ? { teks: y ? y.nama : lalu.kelas.replace(/\n/g, ' '), id: y ? y.id : '' } : judul; } else kls = judul;
    keluar.push({
      lembar: L, sel: { r0: r }, kelas: kls, trainer: null, ruang: null, r: r, k: 0,
      tanggal: w.tanggal, pekan: w.pekan || (lalu.pekan && lalu.pekan.pekan) || null, ke: (lalu.pekan && lalu.pekan.ke) || 0, hari: w.hari,
      mulai: lalu.jam ? lalu.jam.mulai : '', selesai: lalu.jam ? lalu.jam.selesai : '', sesi: wb.sesi, teks: '',
      kolom: { trainer: isi[0] ? isi[0].t : '', mapel: isi[1] ? isi[1].t : '', ruang: isi[2] ? isi[2].t : '', catatan: ambil('catatan') ? ambil('catatan').t : '' },
    });
  }
  return ada;
}

/* ---------------------------------------------------------------- Satu tabel untuk semua kelas: Hari | Tanggal | Waktu | kelas A | kelas B | … */
/** Judul baris atau kolom hitungan pada tabel: "Jumlah pertemuan", "Total", "Pemakaian ruang". */
var RE_HITUNG_JD = /^(?:jumlah|total|banyak(?:nya)?|rekap(?:itulasi)?|pemakaian|sisa)(?![a-z])/i;
/** Kelas belajar pada jam itu tetapi trainernya belum ditentukan. */
var RE_TANDA_ADA_JD = /^(?:v|ya|ada|masuk|[\u221a\u2713\u2714\u2611\u2705]\ufe0f?)$/i;
var RE_NAMA_RUANG_JD = /^(?:ruang(?:an)?|room|r\.?\s?\d|lab|aula|teras)(?![a-z])/i;

/** Nama kelas seperti tertulis di judul kolom → {teks: nama di LMS bila dikenal, id}. */
function kelasTertulisJd(t, opsi) {
  t = rapiSelJd(t).replace(/\n/g, ' ');
  var x = cariNamaJd('kelas', opsi.kelas, t, opsi.alias, true);
  return { teks: x ? x.nama : namaDariJudulJd(t, opsi) || t, id: x ? x.id : '' };
}
/**
 * Kepala tabel yang barisnya tanggal + jam dan kolomnya kelas (boleh juga trainer, atau ruang) → {kol: {tanggal, hari, pekan, jam, mulai, selesai:
 * nomor kolom}, isi: [{k0, k1, kelas|trainer|ruang: {teks, id}}], diam: [nomor kolom hitungan], r1: baris kepala terakhir}; selain itu null.
 */
function kepalaTabelJd(G, r, opsi) {
  var h = { kol: {}, isi: [], diam: [], r1: r };
  var calon = [];
  var sel = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
  for (var i = 0; i < sel.length; i++) {
    var s = sel[i];
    var j = jenisKolomJd(s.t);
    if (/^(?:tanggal|hari|pekan|jam|mulai|selesai)$/.test(j)) { if (h.kol[j] === undefined) h.kol[j] = s.k0; continue; }
    if (RE_HITUNG_JD.test(s.t)) { for (var d = s.k0; d <= s.k1; d++) h.diam.push(d); continue; }
    if (j === 'catatan' || (s.jenis === 'label' && j !== 'kelas')) continue;
    if (s.jenis === 'kunci' || (j && (j !== 'kelas' || s.k1 === s.k0))) return null; // kisi, atau daftar berkolom Kelas/Trainer/Mapel/Ruang
    calon.push(s);
  }
  if ((h.kol.tanggal === undefined && h.kol.hari === undefined) || (h.kol.jam === undefined && h.kol.mulai === undefined) || !calon.length) return null;
  // Kepala dua baris: nama-nama kelas di bawah "Kelas", atau "Trainer | Ruang" di bawah nama kelas.
  var bawah = r + 1 < G.R ? selBarisJd(G, r + 1).filter(function (x) { return x.jenis !== 'bising'; }) : [];
  if (bawah.some(function (x) { return x.jenis === 'kunci'; })) bawah = [];
  var kolom = function (s) {
    var t = s.t.replace(/\n/g, ' ');
    var x = { k0: s.k0, k1: s.k1 };
    var kelas = kelasTertulisJd(t, opsi);
    var o = kelas.id ? null : cariNamaJd('trainer', opsi.trainer, t, opsi.alias, true);
    if (o || (!kelas.id && RE_ADA_GELAR_JD.test(t))) { x.trainer = { teks: t, id: o ? o.id : '' }; return x; }
    o = kelas.id ? null : cariNamaJd('ruang', opsi.ruang, t, opsi.alias, true);
    if (o || (!kelas.id && RE_NAMA_RUANG_JD.test(t))) x.ruang = { teks: t, id: o ? o.id : '' };
    else x.kelas = kelas;
    return x;
  };
  for (i = 0; i < calon.length; i++) {
    var c = calon[i];
    var anak = c.k1 > c.k0 ? bawah.filter(function (x) { return x.k0 >= c.k0 && x.k1 <= c.k1; }) : [];
    var bagian = anak.filter(function (x) { return !!jenisKolomJd(x.t); }).length;
    if (anak.length > 1 || (anak.length && jenisKolomJd(c.t))) h.r1 = r + 1;
    else if (jenisKolomJd(c.t)) return null;
    h.isi = h.isi.concat(h.r1 > r && anak.length && !bagian ? anak.map(kolom) : [kolom(c)]);
  }
  return h;
}
/** Tabel semua kelas → potongan pertemuan. Mengembalikan false bila tidak ada kepala tabel seperti itu di lembar ini. */
function uraiTabelJd(G, L, opsi, keluar, abai, rusak) {
  var kp = null;
  var ada = false;
  var lalu = {};
  var luar = {}; // pekan yang tertulis di atas tabel, untuk tabel yang barisnya hanya menyebut hari
  var catatPekan = function (f) { if (f.pekan) luar = { pekan: f.pekan, ke: 0 }; else if (f.ke) luar = { pekan: null, ke: f.ke }; };
  faktaNamaJd(G, L).forEach(catatPekan);
  for (var r = 0; r < G.R; r++) {
    var baru = kepalaTabelJd(G, r, opsi);
    if (baru) { kp = baru; ada = true; lalu = {}; r = kp.r1; continue; }
    var baris = selBarisJd(G, r);
    if (!baris.length || RE_HITUNG_JD.test(baris[0].t)) continue;
    if (!kp || baris.length === 1) baris.forEach(function (s) { catatPekan(s.f); });
    if (!kp) continue;
    var wb = waktuBarisJd(G, L, r, kp.kol, lalu);
    var w = lalu.waktu;
    var milik = {}; // kolom kelas
    var isi = [];
    kp.isi.forEach(function (x) {
      var pernah = [];
      for (var k = x.k0; k <= x.k1; k++) {
        milik[k] = true;
        var c = G.sel[r][k];
        // Sel yang melebar ke bawah berlaku untuk baris berikutnya hanya bila baris itu punya waktunya sendiri.
        if (!c || pernah.indexOf(c) >= 0 || (c.r0 < r && !wb.baru && !wb.jam)) continue;
        pernah.push(c);
        if (galatSelJd(G, L, r, k)) rusak.push(galatSelJd(G, L, r, k));
        var tanda = RE_TANDA_ADA_JD.test(c.t);
        if (!tanda && (c.jenis === 'bising' || /^[\d.,\s]+$/.test(c.t))) continue;
        var berjam = c.f.jam && !c.f.hari && !c.f.tanggal && !c.f.pekan;
        if (c.jenis === 'kunci' && !berjam && !tanda) { if (c.r0 === r) abai.push(c.t); continue; }
        isi.push({ x: x, k: k, c: c, jam: berjam ? c.f.jam : lalu.jam || null, teks: tanda ? '' : berjam ? (c.f.murni ? '' : c.f.sisa || c.t) : c.t });
      }
    });
    if (isi.length && wb.rusak) { rusak.push(wb.rusak); continue; }
    if (isi.length && (!w || (!w.tanggal && !w.hari))) { abai.push(baris.map(function (s) { return s.t.replace(/\n/g, ' '); }).join(' | ')); continue; }
    isi.forEach(function (y) {
      keluar.push({
        lembar: L, sel: y.c, kelas: y.x.kelas || null, trainer: y.x.trainer || null, ruang: y.x.ruang || null, r: r, k: y.k,
        tanggal: w.tanggal, pekan: w.pekan || (lalu.pekan || luar).pekan || null, ke: (lalu.pekan || luar).ke || 0, hari: w.hari,
        mulai: y.jam ? y.jam.mulai : '', selesai: y.jam ? y.jam.selesai : '', sesi: wb.sesi, teks: y.teks,
      });
    });
    baris.forEach(function (s) { if (s.jenis === 'isi' && !milik[s.k0] && kp.diam.indexOf(s.k0) < 0) abai.push(s.t.replace(/\n/g, ' ')); });
  }
  return ada;
}

/* ---------------------------------------------------------------- Isi sel → trainer, mapel, ruang */
function pecahBarisIsiJd(t) {
  var out = [];
  String(t || '').split('\n').forEach(function (b) {
    b.split(/\s*[|•;]\s*|\s+[\/]\s+|\s+-\s+|\s*\/\s*(?=(?:mr|mrs|ms|miss|bu|pak|kak|r|ruang)[. ])/i).forEach(function (x) {
      var m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(x);
      if (m) out.push(m[1], m[2]);
      else if (x.trim()) out.push(x.trim());
    });
  });
  return out;
}
/** {trainer, mapel, ruang: {teks, id, pasti}|null, kelas, lain: [teks]} dari teks isi sel. */
function kenaliIsiJd(teks, opsi, kolom) {
  var h = { trainer: null, mapel: null, ruang: null, kelas: null, lain: [], tambahan: [] };
  var pasang = function (j, t, x) {
    if (h[j]) { if (h[j].id !== (x ? x.id : '') || h[j].teks !== t) h.tambahan.push(t); return; }
    h[j] = { teks: t, id: x ? x.id : '', nama: x ? x.nama : t, pasti: x ? x.pasti : false };
  };
  var cari = function (j, t, tegas) { return cariNamaJd(j, opsi[j], t, opsi.alias, tegas); };
  if (kolom) {
    ['trainer', 'mapel', 'ruang'].forEach(function (j) { var t = kolom[j].replace(/\n/g, ' ').trim(); if (t && !RE_BISING_JD.test(t)) pasang(j, t, cari(j, t)); });
    if (kolom.catatan) h.lain.push(kolom.catatan.replace(/\n/g, ' '));
    return h;
  }
  var bagian = pecahBarisIsiJd(teks).map(function (t) { return t.replace(/^(?:trainer|guru|tutor|pengajar|mapel|mata pelajaran|ruang(?=\s*:))\s*:\s*/i, ''); }).filter(function (t) { return t && !RE_BISING_JD.test(t); });
  var sisa = [];
  bagian.forEach(function (t) {
    var x;
    if ((x = cari('ruang', t, true))) return pasang('ruang', t, x);
    if ((x = cari('trainer', t, true))) return pasang('trainer', t, x);
    if ((x = cari('mapel', t, true))) return pasang('mapel', t, x);
    if ((x = cari('kelas', t, true))) return pasang('kelas', t, x);
    sisa.push(t);
  });
  sisa.forEach(function (t) {
    var x;
    if (RE_MAPEL_JD.test(t) && !h.mapel && !RE_ADA_GELAR_JD.test(t)) return pasang('mapel', t, cari('mapel', t));
    if (RE_NAMA_RUANG_JD.test(t) && !h.ruang) return pasang('ruang', t, cari('ruang', t));
    if (!h.trainer && (x = cari('trainer', t))) return pasang('trainer', t, x);
    if (!h.trainer && RE_ADA_GELAR_JD.test(t)) return pasang('trainer', t, null);
    h.lain.push(t);
  });
  // Satu-satunya tulisan di sel, atau yang tersisa setelah mapelnya dikenali, adalah nama trainer yang belum ada di LMS.
  if (!h.trainer && h.lain.length && h.lain[0].length <= 40) pasang('trainer', h.lain.shift(), null);
  return h;
}

/* ---------------------------------------------------------------- Seluruh berkas */
function tahunDokumenJd(lembar) {
  var hitung = {};
  var pilih = 0;
  lembar.forEach(function (L) {
    [L.nama || '', L.berkas || ''].concat(L.baris.slice(0, 400).map(function (b) { return b.join(' \n '); })).forEach(function (t) {
      if (!/20\d\d/.test(t)) return;
      rapiSelJd(t).split('\n').forEach(function (x) {
        if (RE_BISING_JD.test(x)) return;
        var re = /(?:^|[^\d])(20[2-5]\d)(?!\d)/g;
        for (var m; (m = re.exec(x));) { hitung[m[1]] = (hitung[m[1]] || 0) + 1; if (!pilih || hitung[m[1]] > hitung[pilih]) pilih = m[1]; }
      });
    });
  });
  return +pilih || 0;
}
/**
 * lembar = [{nama, berkas, baris, gabung}], opsi = {kelas, trainer, mapel, ruang: [{id, nama}], alias, lembaga, hariIni, durasi (menit bila jam selesai tidak ditulis)}.
 * → {sesi: [{kelas: {teks, id}, tanggal, ke, hari, mulai, selesai, kolom, trainer, mapel, ruang, catatan, dobel, lembar}], dari, sampai,
 *    tanpaTanggal, kolomTanpaJam: [label], abai: [teks], bedaHari: [teks], tebakSelesai, rusak: [sel yang rumusnya gagal, lihat galatSelJd()]}
 * Pertemuan tanpa tanggal memakai ke (pekan ke-1, 2, …) + hari; tanggalnya ditentukan jadwalkanJd().
 */
function uraiJadwal(lembar, opsi) {
  opsi = opsi || {};
  var acuan = { hariIni: opsi.hariIni, tahun: tahunDokumenJd(lembar) };
  var potong = [];
  var abai = [];
  var rusak = [];
  lembar.forEach(function (L) {
    var G = kisiJadwal(L, acuan);
    var mulai = potong.length;
    if (uraiTabelJd(G, L, opsi, potong, abai, rusak)) return; // kelasnya tertulis di setiap kolom
    if (!uraiDaftarJd(G, L, opsi, potong, abai, rusak)) uraiKisiJd(G, L, opsi, potong, abai, rusak);
    // Kelas dari nama lembar atau nama berkas bila tidak tertulis di dalam lembarnya.
    var milik = potong.slice(mulai);
    var tanpa = milik.filter(function (p) { return !p.kelas; });
    var judulTakDikenal = milik.length && milik.every(function (p) { return p.kelas && !p.kelas.id && p.kelas.teks === milik[0].kelas.teks; });
    if (!tanpa.length && !judulTakDikenal) return;
    var dariNama = function (n) {
      n = rapiSelJd(String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' '));
      if (!n || RE_LEMBAR_UMUM_JD.test(n)) return null;
      var x = cariNamaJd('kelas', opsi.kelas, n, opsi.alias, true) || kelasDiDalamJd(n, opsi);
      if (x) return { teks: x.nama, id: x.id };
      var f = faktaJadwal(n, acuan);
      n = namaDariJudulJd(f.ada ? f.sisa : n, opsi);
      return n && !cariNamaJd('trainer', opsi.trainer, n, opsi.alias, true) ? { teks: n, id: '' } : null;
    };
    var k = dariNama(L.nama);
    if (!k || !k.id) { var b = dariNama(L.berkas); if (b && (b.id || !k)) k = b; }
    if (!k) return;
    if (judulTakDikenal) { if (k.id) milik.forEach(function (p) { p.kelas = k; }); } else tanpa.forEach(function (p) { p.kelas = k; });
  });

  // Satu pertemuan dapat tersusun dari beberapa sel (trainer, mapel, dan ruang di baris/kolom terpisah).
  var peta = {};
  var urut = [];
  var bedaHari = [];
  potong.forEach(function (p) {
    var isi = p.kolom ? kenaliIsiJd('', opsi, p.kolom) : null;
    var tgl = [];
    var hariP = [].concat(p.hari || []);
    if (p.tanggal) {
      if (hariP.length === 1 && jdHari(p.tanggal) !== p.hari) { var pesan = NAMA_HARI_JD[p.hari] + ', ' + p.tanggal; if (bedaHari.indexOf(pesan) < 0) bedaHari.push(pesan); }
      tgl.push({ tanggal: p.tanggal, ke: 0, hari: jdHari(p.tanggal) });
    } else if (p.pekan) {
      for (var d = p.pekan.dari; d <= p.pekan.sampai; d = jdTambah(d, 1)) if (hariP.indexOf(jdHari(d)) >= 0) tgl.push({ tanggal: d, ke: 0, hari: jdHari(d) });
    } else hariP.forEach(function (h) { tgl.push({ tanggal: '', ke: p.ke || 1, hari: h }); });
    tgl.forEach(function (w) {
      var nk = p.kelas ? p.kelas.id || intiKelasJd(p.kelas.teks) : '';
      // Isi pada jadwal per trainer menyebut kelasnya sendiri.
      var x = p.kolom ? null : kenaliIsiJd(p.teks, opsi);
      if (x && x.kelas && x.kelas.id) nk = x.kelas.id;
      else if (!nk && (p.trainer || p.ruang) && x && (x.lain.length || x.trainer)) { nk = intiKelasJd(p.teks.split('\n')[0]); }
      var kunci = nk + '|' + (w.tanggal || 'p' + w.ke + 'h' + w.hari) + '|' + (p.mulai || 's' + p.sesi);
      var s = peta[kunci];
      if (!s) {
        s = peta[kunci] = { kelas: p.kelas, kunciKelas: nk, tanggal: w.tanggal, ke: w.ke, hari: w.hari, mulai: p.mulai, selesai: p.selesai, sesi: p.sesi, bagian: [], sel: [], jadi: isi, pengajar: p.trainer, tempat: p.ruang, lembar: p.lembar.nama || p.lembar.berkas || '' };
        urut.push(s);
      }
      if (!s.selesai && p.selesai) s.selesai = p.selesai;
      if (!s.pengajar && p.trainer) s.pengajar = p.trainer;
      if (!s.tempat && p.ruang) s.tempat = p.ruang;
      if (x && x.kelas && x.kelas.id) s.kelas = { teks: x.kelas.nama, id: x.kelas.id };
      else if (!s.kelas && (p.trainer || p.ruang) && nk) s.kelas = { teks: p.teks.split('\n')[0], id: '' };
      if (s.sel.indexOf(p.sel) < 0) { s.sel.push(p.sel); if (p.teks) s.bagian.push(p.teks); }
      // Baris yang isinya sama persis (mis. satu baris per siswa) tetap satu pertemuan biasa.
      if (isi && s.jadi !== isi && JSON.stringify(isi) !== JSON.stringify(s.jadi)) s.dobel = true;
    });
  });
  var tebak = 0;
  var sesi = urut.map(function (s) {
    var isi = s.jadi;
    if (!isi) {
      var unikBagian = s.bagian.filter(function (t, i, a) { return a.map(polosJd).indexOf(polosJd(t)) === i; });
      isi = kenaliIsiJd(unikBagian.join('\n'), opsi);
    }
    if (s.pengajar && !(isi.trainer && isi.trainer.id)) {
      // Pada jadwal per trainer, tulisan di sel yang tersisa bukan nama trainer melainkan nama kelas.
      if (isi.trainer && s.kelas && polosJd(isi.trainer.teks) !== polosJd(s.kelas.teks)) isi.lain.push(isi.trainer.teks);
      isi.trainer = { teks: s.pengajar.teks, id: s.pengajar.id, nama: s.pengajar.teks, pasti: true };
    }
    if (s.tempat && !isi.ruang) {
      if (isi.trainer && !isi.trainer.id && s.kelas && polosJd(isi.trainer.teks) === polosJd(s.kelas.teks)) isi.trainer = null;
      isi.ruang = { teks: s.tempat.teks, id: s.tempat.id, nama: s.tempat.teks, pasti: true };
    }
    var selesai = s.selesai;
    if (s.mulai && !selesai) { selesai = jamDariMenitJd(menitJd(s.mulai) + (opsi.durasi || 90)); tebak++; }
    var catatan = isi.lain.concat(isi.tambahan).filter(function (t) { return !s.kelas || polosJd(t) !== polosJd(s.kelas.teks); }).join(' · ');
    return {
      kelas: s.kelas ? { teks: s.kelas.teks, id: s.kelas.id || '' } : { teks: '', id: '' }, tanggal: s.tanggal, ke: s.ke, hari: s.hari, mulai: s.mulai, selesai: selesai,
      kolom: s.mulai ? '' : s.sesi ? 'Sesi ' + s.sesi : 'Tanpa jam', trainer: isi.trainer, mapel: isi.mapel, ruang: isi.ruang, catatan: catatan.slice(0, 300),
      dobel: !!s.dobel || (isi.tambahan.length > 0 && s.sel.length > 1), lembar: s.lembar, sel: s.sel[0],
    };
  });
  sesi = sambungSesiJd(sesi);
  var bertanggal = sesi.filter(function (s) { return s.tanggal; }).map(function (s) { return s.tanggal; }).sort();
  var kolom = [];
  sesi.forEach(function (s) { if (s.kolom && kolom.indexOf(s.kolom) < 0) kolom.push(s.kolom); delete s.sel; });
  return {
    sesi: sesi, dari: bertanggal[0] || '', sampai: bertanggal[bertanggal.length - 1] || '', tanpaTanggal: sesi.some(function (s) { return !s.tanggal; }),
    kolomTanpaJam: kolom.sort(), abai: abai.filter(function (t, i) { return abai.indexOf(t) === i; }).slice(0, 30), bedaHari: bedaHari, tebakSelesai: tebak, rusak: rusak,
  };
}
/** Satu sel yang melebar ke jam berikutnya (jarak ≤ 15 menit) adalah satu pertemuan panjang. */
function sambungSesiJd(sesi) {
  var out = [];
  sesi.slice().sort(function (a, b) {
    var x = [a.kelas.id || a.kelas.teks, a.tanggal || 'p' + a.ke, a.hari, a.mulai].join('|');
    var y = [b.kelas.id || b.kelas.teks, b.tanggal || 'p' + b.ke, b.hari, b.mulai].join('|');
    return x < y ? -1 : x > y ? 1 : 0;
  }).forEach(function (s) {
    var l = out[out.length - 1];
    var sama = l && s.mulai && l.sel === s.sel && s.sel && s.sel.t && l.tanggal === s.tanggal && l.ke === s.ke && l.hari === s.hari && l.kelas.teks === s.kelas.teks;
    var jeda = sama ? menitJd(s.mulai) - menitJd(l.selesai) : 99;
    if (sama && jeda >= -1 && jeda <= 15) l.selesai = s.selesai;
    else out.push(s);
  });
  return out;
}
/** Jam sesi ini: dari file, atau yang diisi admin untuk kolomnya. */
function jamSesiJd(s, atur) { return s.mulai ? s : (atur.jam && atur.jam[s.kolom]) || {}; }
/** Pekan ke berapa sesi tanpa tanggal ini: 1, 2, … */
function keSesiJd(s, atur) { var j = jamSesiJd(s, atur); return s.ke + (j !== s && j.ke > 1 ? j.ke - 1 : 0); }
/** Berapa pekan sampai jadwal tanpa tanggal ini berulang: 1 = setiap pekan sama, 2 = dua pekan bergantian, … */
function putaranJd(hasil, atur) { return hasil.sesi.reduce(function (n, s) { return s.tanggal ? n : Math.max(n, keSesiJd(s, atur)); }, 1); }
/**
 * Tentukan tanggal & jam akhir. atur = {mulai: Senin pekan pertama ('' = seperti di file), pekan: berapa kali diulang (file tanpa tanggal),
 * jam: {label kolom: {mulai, selesai, ke}}} → [{…sesi, tanggal, mulai, selesai}] terurut; yang jamnya belum diisi tidak ikut.
 * ke pada jam = pekan ke berapa kolom itu, untuk file yang kolomnya hanya bernomor.
 */
function jadwalkanJd(hasil, atur) {
  atur = atur || {};
  var awal = hasil.dari ? jdSenin(hasil.dari) : '';
  var geser = atur.mulai && awal ? jdMs(jdSenin(atur.mulai)) - jdMs(awal) : 0;
  var out = [];
  var putaran = putaranJd(hasil, atur);
  hasil.sesi.forEach(function (s) {
    var j = jamSesiJd(s, atur);
    if (!j.mulai || !j.selesai) return;
    var tambah = function (t) {
      var x = {};
      for (var k in s) x[k] = s[k];
      x.tanggal = t;
      x.mulai = j.mulai;
      x.selesai = j.selesai;
      out.push(x);
    };
    if (s.tanggal) { tambah(jdTeks(jdMs(s.tanggal) + geser)); return; }
    var dasar = atur.mulai ? jdSenin(atur.mulai) : awal;
    if (!dasar) return;
    for (var p = 0; p < Math.max(1, atur.pekan || 1); p++) tambah(jdTambah(dasar, 7 * (keSesiJd(s, atur) - 1 + p * putaran) + s.hari - 1));
  });
  return out.sort(function (a, b) { var x = a.tanggal + a.mulai + a.kelas.teks; var y = b.tanggal + b.mulai + b.kelas.teks; return x < y ? -1 : x > y ? 1 : 0; });
}
