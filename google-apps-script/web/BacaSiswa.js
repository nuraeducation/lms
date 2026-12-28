/* ==========================================================================
 * BACA SISWA & RUANG
 * Bagian lain dari file jadwal "satu file untuk semua": daftar siswa tiap kelas, ruang prioritas, dan ruang cadangan.
 *
 * Daftar siswa boleh satu kolom untuk satu kelas (seperti contoh Excel dari LMS) atau daftar biasa (Nama | Kelas | Username |
 * Kata sandi). Letaknya di lembar bernama "Siswa", di bawah judul "Daftar siswa", atau di lembar tanpa hari dan jam yang
 * berkepala nama-nama kelas. Bagian itu dilepaskan dari lembarnya, lalu sisanya dibaca uraiJadwal() (BacaJadwal.js).
 *
 * cocokkanSiswaJd() memasangkan nama-nama itu dengan akun yang sudah ada di LMS. Seperti BacaJadwal.js, berkas ini tidak
 * menyentuh halaman maupun server.
 * ========================================================================== */
var KATA_SISWA_JD = '(?:siswa(?:\\s*[\\/&-]\\s*siswi)?|murid|peserta(?:\\s*didik)?|anggota|pelajar|students?)';
var RE_KATA_SISWA_JD = new RegExp('(^|[^a-z])' + KATA_SISWA_JD + '(?![a-z])', 'i');
/** Judul bagian: "Daftar siswa", "Data Siswa Nura Melati", "SISWA". Kelompok 1 = tulisan sesudahnya. */
var RE_JUDUL_SISWA_JD = new RegExp('^(?:(?:daftar|data|list|rekap|absensi|absen)\\s+)*(?:nama(?:-nama)?\\s+)?' + KATA_SISWA_JD + '(?![a-z])\\s*[:\\-]?\\s*(.*)$', 'i');
var RE_KOLOM_NAMA_JD = /^(?:nama(?: (?:lengkap|siswa|siswa siswi|murid|peserta|peserta didik|anggota|pelajar))?|siswa|siswa siswi|murid|peserta(?: didik)?|name|full name|student(?: name)?)$/;
var RE_KOLOM_AKUN_JD = /^(?:user ?name|user|user id|id pengguna|nama pengguna|akun|login)$/;
var RE_KOLOM_SANDI_JD = /^(?:kata sandi|sandi|password|pass|pin)(?: awal)?$/;
/** Judul kolom lain pada daftar siswa; isinya tidak dipakai. */
var RE_KOLOM_LAIN_JD = /^(?:no|nomor|nis|nisn|nik|l ?p|jk|gender|jenis kelamin|(?:no|nomor)? ?(?:hp|wa|telp|telepon|handphone|whats ?app|kontak)(?: .*)?|alamat(?: .*)?|(?:asal )?sekolah|jenjang|tingkat|orang ?tua|wali|(?:nama )?(?:orang ?tua|wali|ayah|ibu)(?: .*)?|e ?mail|(?:tempat )?(?:tanggal|tgl) lahir|ttl|umur|usia|agama|keterangan|ket|catatan|status|program|paket)$/;
/** Sambungan judul yang bukan nama kelas: "Daftar siswa baru", "Data siswa per kelas". */
var RE_SISWA_UMUM_JD = /^(?:baru|aktif|lama|semua|seluruh|per|tiap|setiap|dan|yang|untuk|beserta)(?![a-z])/i;
/** "Ruang prioritas: Ruang 1, Ruang 4" / "Ruang cadangan (bila 4 kelas semalam)". */
var RE_PERAN_RUANG_JD = /^(?:(?:ruang(?:an)?\s+(?:prioritas|utama|cadangan)|(?:prioritas|cadangan)\s+ruang(?:an)?)\s*(?:\([^)]*\))?\s*(?:[:=]\s*|$)|(?:prioritas|cadangan)\s*[:=]\s*)/i;
/** Sebutan peran di mana pun di dalam sel: "Ruang prioritas: Ruang 1, Ruang 4. Ruang cadangan: Ruang 2". */
var RE_SEBUT_PERAN_JD = /(?:ruang(?:an)?\s+(?:prioritas|utama|cadangan)|(?:prioritas|cadangan)(?:\s+ruang(?:an)?)?)\s*(?:\([^)]*\))?\s*[:=]/gi;

/* ---------------------------------------------------------------- Membaca daftar siswa */
/** Nama-nama di dalam satu sel. Nomor urut dibuang; contoh, angka, dan tanda kosong dilewati. */
function namaSiswaJd(t) {
  if (/^\W*contoh(?![a-z])/i.test(t)) return [];
  return rapiSelJd(t).split(/\s*[\n;,]\s*/).map(function (x) {
    return x.replace(/^\d{1,3}\s*[.)]\s*/, '').replace(/^\d{1,3}\s+(?=\S)/, '').replace(/^[\s\-•*·]+|[\s\-•*·:]+$/g, '');
  }).filter(function (x) {
    return x.length <= 100 && /[A-Za-z\u00c0-\uffff]{2}/.test(x) && !RE_BISING_JD.test(x) && !RE_HITUNG_JD.test(x);
  });
}
function kolomSiswaJd(s) {
  var t = polosJd(s.t);
  return RE_KOLOM_AKUN_JD.test(t) ? 'username' : RE_KOLOM_SANDI_JD.test(t) ? 'sandi' : RE_KOLOM_NAMA_JD.test(t) ? 'nama' : jenisKolomJd(s.t) === 'kelas' ? 'kelas' : RE_KOLOM_LAIN_JD.test(t) ? 'lain' : '';
}
/** Kepala daftar biasa → [{nama, kelas, username, sandi: nomor kolom atau undefined}], satu untuk tiap daftar yang berdampingan; bukan → null. */
function kepalaSiswaJd(sel) {
  var out = [{}];
  sel.forEach(function (s) {
    var j = kolomSiswaJd(s);
    if (!j || j === 'lain') return;
    if (out[out.length - 1][j] !== undefined) out.push({});
    out[out.length - 1][j] = s.k0;
  });
  out = out.filter(function (h) { return h.nama !== undefined; });
  return out.length ? out : null;
}
/** Nama kelas pada kepala daftar siswa: "Nura Melati (12 siswa)" → "Nura Melati". */
function kelasSiswaJd(t, opsi) {
  return kelasTertulisJd(rapiSelJd(t).replace(/\n/g, ' ').replace(/\s*\(?\s*\d+\s*(?:siswa|murid|orang|anak)\s*\)?$/i, ''), opsi);
}
/** Kelas yang disebut judul daftarnya: "Kelas: Nura Melati", "Daftar siswa Nura Melati"; judul umum → null. */
function kelasJudulSiswaJd(t, opsi) {
  t = rapiSelJd(t).replace(/\n/g, ' ');
  var utuh = kelasSiswaJd(t, opsi);
  if (utuh.id) return utuh;
  var m = RE_JUDUL_SISWA_JD.exec(t);
  if (m) t = RE_SISWA_UMUM_JD.test(m[1]) ? '' : m[1];
  if (!t || RE_LEMBAR_UMUM_JD.test(t) || !namaDariJudulJd(t, opsi)) return null;
  return kelasSiswaJd(t, opsi);
}
/**
 * Baca baris r0 sampai sebelum r1 sebagai daftar siswa. pasti = bagian ini memang disebut daftar siswa, jadi kepala yang
 * nama-nama kelasnya belum ada di LMS pun diterima. kelas = kelas bila tidak tertulis di bagian itu.
 * → [{nama, kelas: {teks, id}|null, username, sandi}]
 */
function daftarSiswaJd(G, r0, r1, opsi, pasti, kelas) {
  var out = [];
  var kepala = null; // daftar biasa
  var kolom = null; // satu kolom untuk satu kelas: [{k0, k1, kelas, username, sandi: nomor kolom di kanannya}]
  var judul = []; // nama kelas di atas daftarnya, menurut kolomnya
  var lalu = [];
  var polosan = []; // baris yang belum masuk daftar mana pun
  var catat = function (t, k, username, sandi) {
    namaSiswaJd(t).forEach(function (n, i, semua) { out.push({ nama: n, kelas: k, username: semua.length > 1 ? '' : username, sandi: semua.length > 1 ? '' : sandi }); });
  };
  var tulisan = function (r, k) { var s = k === undefined ? null : G.sel[r][k]; return s && s.jenis !== 'bising' ? s.t : ''; };
  var pasangJudul = function (k0, x) { for (var k = k0; k < G.K; k++) judul[k] = x; };
  for (var r = r0; r < r1; r++) {
    var sel = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
    if (!sel.length || RE_HITUNG_JD.test(sel[0].t)) continue;
    var kp = kepalaSiswaJd(sel);
    if (kp && (pasti || kelas || kp[0].kelas !== undefined)) { kepala = kp; kepala.sendiri = sel.length === 1; kolom = null; lalu = []; continue; }
    // Kepala berupa nama-nama kelas. Yang belum dikenal diterima di awal daftar, atau bila barisnya diawali "No".
    var isi = sel.filter(function (s) { return !kolomSiswaJd(s) && !RE_HITUNG_JD.test(s.t) && /[a-z\u00c0-\uffff]/i.test(s.t); });
    if (!isi.length) continue;
    var bernomor = isi.length < sel.length && /^(?:no|nomor)$/.test(polosJd(sel[0].t));
    var kls = isi.map(function (s) { return kelasSiswaJd(s.t, opsi); });
    var kenal = kls.filter(function (x) { return x.id; }).length;
    var dikenal = kenal >= isi.length / 2 && (kenal > 1 || (kenal && isi.length === 1 && (pasti || bernomor)));
    if (kepala && !kepala.sendiri ? kenal > 1 && kenal === isi.length : dikenal || (pasti && (bernomor || (!kolom && isi.length > 1)))) {
      kolom = isi.map(function (s, i) {
        var x = { k0: s.k0, k1: s.k1, kelas: kls[i] };
        sel.forEach(function (y) { var j = kolomSiswaJd(y); if ((j === 'username' || j === 'sandi') && y.k0 > s.k1 && (i + 1 === isi.length || y.k0 < isi[i + 1].k0)) x[j] = y.k0; });
        return x;
      });
      kolom.forEach(function (x) { pasangJudul(x.k0, x.kelas); });
      kepala = null;
      continue;
    }
    if (kolom) {
      kolom.forEach(function (x) {
        var pernah = [];
        for (var k = x.k0; k <= x.k1; k++) { var s = G.sel[r][k]; if (s && s.r0 === r && s.jenis !== 'bising' && pernah.indexOf(s) < 0) { pernah.push(s); catat(s.t, x.kelas, tulisan(r, x.username), tulisan(r, x.sandi)); } }
      });
      continue;
    }
    // Judul kelas di atas daftarnya ("Kelas: Nura Melati"), juga beberapa judul berdampingan.
    var bernama = kepala && kepala.some(function (h) { return namaSiswaJd(tulisan(r, h.nama)).length > 0; });
    if (bernama && !(sel.length === 1 && (kenal || /^(?:nama\s+)?kelas(?![a-z])/i.test(sel[0].t)))) {
      kepala.forEach(function (h, i) {
        var tk = tulisan(r, h.kelas);
        if (tk) lalu[i] = kelasBanyakJd(tk, opsi);
        var milik = h.kelas !== undefined ? lalu[i] : judul[h.nama] ? [judul[h.nama]] : null;
        (milik || [kelas]).forEach(function (x) { catat(tulisan(r, h.nama), x, tulisan(r, h.username), tulisan(r, h.sandi)); });
      });
      continue;
    }
    if (isi.length === 1) judul = [];
    isi.forEach(function (s) { var x = kelasJudulSiswaJd(s.t, opsi); if (x) pasangJudul(isi.length === 1 ? 0 : s.k0, x); });
    if (isi.length === 1 && !RE_JUDUL_SISWA_JD.test(isi[0].t)) polosan.push(isi[0].t);
  }
  // Satu kolom nama saja: baris pertamanya nama kelas, kecuali kelasnya sudah disebut nama lembarnya.
  if (pasti && !kepala && !kolom && polosan.length > (kelas ? 0 : 1)) {
    var k = kelas || kelasSiswaJd(polosan.shift(), opsi);
    polosan.forEach(function (t) { catat(t, k, '', ''); });
  }
  return out;
}
/** Kolom kelas pada daftar biasa; siswa yang mengikuti dua kelas ditulis "Nura Melati, UTBK". */
function kelasBanyakJd(t, opsi) {
  var utuh = kelasSiswaJd(t, opsi);
  if (utuh.id) return [utuh];
  var bagian = rapiSelJd(t).split(/\s*(?:[,;&+\n]|\/|\sdan\s)\s*/).filter(Boolean).map(function (x) { return kelasSiswaJd(x, opsi); });
  return bagian.length > 1 && (/[,;\n]/.test(t) || bagian.every(function (x) { return x.id; })) ? bagian : [utuh];
}

/** Apakah lembar ini memuat jadwal: kepala tabel berwaktu, atau beberapa hari/tanggal bersama jam atau pekan? */
function adaJadwalJd(G, opsi) {
  var hari = {};
  var waktu = false;
  for (var r = 0; r < G.R; r++) {
    if (kepalaTabelJd(G, r, opsi) || kepalaDaftarJd(G, r)) return true;
    selBarisJd(G, r).forEach(function (s) {
      if (s.jenis !== 'kunci') return;
      if (s.f.hari || s.f.tanggal) hari[s.f.tanggal || s.f.hari] = true;
      if (s.f.jam || s.f.pekan || s.f.ke) waktu = true;
    });
  }
  return waktu && Object.keys(hari).length > 1;
}

/**
 * Lepaskan daftar siswa dan aturan ruang dari lembar-lembar file.
 * → {lembar: sisanya (nomor barisnya tetap), siswa: [{nama, kelas, username, sandi}], tanpaKelas: [nama], ruang: {utama: [teks], cadangan: [teks]}|null}
 */
function pisahkanSiswaJd(lembar, opsi) {
  var acuan = { hariIni: opsi.hariIni };
  var out = { lembar: [], siswa: [], tanpaKelas: [], ruang: null };
  var ruang = { utama: [], cadangan: [] };
  var pernah = {};
  var tambah = function (daftar) {
    daftar.forEach(function (x) {
      if (!x.kelas) { if (out.tanpaKelas.indexOf(x.nama) < 0) out.tanpaKelas.push(x.nama); return; }
      var kunci = [x.kelas.id || intiKelasJd(x.kelas.teks), polosJd(x.nama), polosJd(x.username)].join('|');
      if (!pernah[kunci]) { pernah[kunci] = true; out.siswa.push(x); }
    });
  };
  lembar.forEach(function (L) {
    var G = kisiJadwal(L, acuan);
    var buang = {};
    var r;
    var jadwal = adaJadwalJd(G, opsi);
    if (!jadwal && /^daftar$/i.test(L.nama || '')) return; // lembar bantu contoh Excel (pilihan nama trainer)
    var nama = rapiSelJd(L.nama || String(L.berkas || '').replace(/\.[a-z0-9]{2,5}$/i, '')).replace(/_/g, ' ');
    if (!jadwal) {
      // Seluruh lembar: disebut namanya ("Siswa"), atau berkepala nama kelas / Nama + Kelas. Lembar siswa yang masih kosong ikut dilepas.
      var disebut = RE_KATA_SISWA_JD.test(nama);
      var kelas = kelasJudulSiswaJd(nama, opsi);
      var isi = daftarSiswaJd(G, 0, G.R, opsi, disebut, kelas && (kelas.id || disebut) ? kelas : null);
      if (isi.length || disebut) { tambah(isi); return; }
    }
    for (r = 0; r < G.R; r++) {
      var sel = selBarisJd(G, r).filter(function (s) { return s.jenis !== 'bising'; });
      // Bagian "Daftar siswa" di bawah jadwalnya, sampai jadwal berikutnya atau akhir lembar.
      if (sel.length === 1 && sel[0].t.length <= 80 && RE_JUDUL_SISWA_JD.test(sel[0].t.replace(/\n/g, ' '))) {
        var akhir = r + 1;
        while (akhir < G.R && !kepalaTabelJd(G, akhir, opsi) && !kepalaDaftarJd(G, akhir) && !selBarisJd(G, akhir).some(function (s) { return s.jenis === 'kunci' && (s.f.pekan || (s.f.hari && s.k0 === 0)); })) akhir++;
        var bagian = daftarSiswaJd(G, r, akhir, opsi, true, null);
        if (bagian.length) { tambah(bagian); for (; r < akhir; r++) buang[r] = true; r--; continue; }
      }
      // Jadwal yang ditulis per siswa: Nama siswa | Kelas | Hari | Tanggal | Waktu | … Barisnya tetap dibaca sebagai jadwal. "Nama" saja bisa berarti trainernya.
      var kd = kepalaDaftarJd(G, r);
      var kp = kd ? kepalaSiswaJd(sel) : null;
      if (kp && kp[0].kelas !== undefined && (kd.trainer !== undefined || RE_KATA_SISWA_JD.test(G.sel[r][kp[0].nama].t))) tambah(daftarSiswaJd(G, r, G.R, opsi, false, null));
      if (bacaPeranRuangJd(sel, ruang, opsi)) buang[r] = true;
    }
    out.lembar.push(!Object.keys(buang).length ? L : {
      nama: L.nama, berkas: L.berkas, baris: L.baris.map(function (b, i) { return buang[i] ? [] : b; }), gabung: (L.gabung || []).filter(function (g) { return !buang[g[0]]; }),
    });
  });
  if (ruang.utama.length || ruang.cadangan.length) out.ruang = ruang;
  return out;
}
/**
 * Baris "Ruang prioritas | Ruang 1, Ruang 4, Teras Cafe" → nama-namanya masuk ke ruang.utama / ruang.cadangan. Selain baris seperti itu → false.
 * Perannya harus tertulis paling kiri (boleh setelah "Tanggal mulai" dan tanggalnya): "Ruang Utama" di kolom Ruang sebuah jadwal adalah nama ruang.
 */
function bacaPeranRuangJd(sel, ruang, opsi) {
  var kiri = 0;
  while (kiri < sel.length && (/^tanggal\s+mulai(?![a-z])/i.test(sel[kiri].t) || (kiri && sel[kiri].jenis === 'kunci' && sel[kiri].f.tanggal && !sel[kiri].f.jam))) kiri++;
  sel = sel.slice(kiri);
  if (!sel.length || cariNamaJd('ruang', opsi.ruang, sel[0].t, opsi.alias, true)) return false;
  var peran = '';
  var ada = {};
  ruang.utama.concat(ruang.cadangan).forEach(function (n) { ada[intiRuangJd(n)] = true; });
  sel.forEach(function (s, i) {
    if (i && !peran) return;
    s.t.replace(RE_SEBUT_PERAN_JD, '\n$&').split('\n').forEach(function (t) {
      t = t.trim();
      var m = RE_PERAN_RUANG_JD.exec(t);
      if (m) peran = /cadangan/i.test(m[0]) ? 'cadangan' : 'utama';
      if (peran) namaRuangJd(m ? t.slice(m[0].length) : t).forEach(function (n) { if (!ada[intiRuangJd(n)]) { ada[intiRuangJd(n)] = true; ruang[peran].push(n); } });
    });
  });
  return !!peran;
}
/** "Ruang 1, Ruang 4 dan Teras Cafe" → tiga nama; "Ruang 1, 4" → Ruang 1 dan Ruang 4. */
function namaRuangJd(t) {
  var awalan = '';
  return rapiSelJd(t).split(/\s*(?:[,;&+\n]|\sdan\s)\s*/i).map(function (x) {
    x = x.replace(/[\s.:]+$/, '');
    var m = /^(\D*[a-z]\D*?)\s*\d+[a-z]?$/i.exec(x);
    if (/^\d+[a-z]?$/i.test(x) && awalan) x = awalan + ' ' + x;
    else awalan = m ? m[1].trim() : '';
    return x;
  }).filter(function (x) { return /[a-z]/i.test(x) && x.length <= 80 && !RE_BISING_JD.test(x); });
}

/**
 * Isi file jadwal seluruhnya: seperti uraiJadwal(), ditambah
 *   siswa: [{nama, kelas: {teks, id}, username, sandi}], tanpaKelas: [nama], ruang: {utama, cadangan: [{teks, id, nama, pasti}]}|null.
 */
function uraiBerkasJadwal(lembar, opsi) {
  opsi = opsi || {};
  var p = pisahkanSiswaJd(lembar, opsi);
  var h = uraiJadwal(p.lembar, opsi);
  // Kelas baru yang ditulis sedikit berbeda di daftar siswa ("Melati" dan "Nura Melati") tetap satu kelas.
  var baru = {};
  h.sesi.forEach(function (s) { if (!s.kelas.id && s.kelas.teks) baru[intiKelasJd(s.kelas.teks).replace(/ /g, '')] = s.kelas.teks; });
  p.siswa.forEach(function (x) { var t = !x.kelas.id && baru[intiKelasJd(x.kelas.teks).replace(/ /g, '')]; if (t) x.kelas = { teks: t, id: '' }; });
  var cari = function (t) { var x = cariNamaJd('ruang', opsi.ruang, t, opsi.alias); return { teks: t, id: x ? x.id : '', nama: x ? x.nama : t, pasti: x ? x.pasti : false }; };
  h.siswa = p.siswa;
  h.tanpaKelas = p.tanpaKelas;
  h.ruang = p.ruang && { utama: p.ruang.utama.map(cari), cadangan: p.ruang.cadangan.map(cari) };
  return h;
}

/* ---------------------------------------------------------------- Mencocokkan siswa dengan akun LMS */
/**
 * Kata-kata nama: singkatan Muhammad, Abdul, dan Siti disamakan; tanda petik dan aksen diabaikan. Pada larik hasilnya ikut dicatat
 * utuh = seluruh hurufnya dan huruf = huruf yang dipakai (satu bit satu huruf), agar ribuan nama dapat dibandingkan dengan cepat.
 */
function kataNamaJd(t) {
  var s = rapiSelJd(t).toLowerCase().replace(/'/g, '');
  if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var kata = s.replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ').trim().split(' ').filter(Boolean).map(function (k, i) {
    if (/^(?:mhd?|m[uo]c?hd?|m[uo]c?ham+[ae]d)$/.test(k) || (!i && /^md?$/.test(k))) return 'muhammad';
    return k === 'abd' ? 'abdul' : k === 'st' || k === 'sitti' ? 'siti' : k;
  });
  kata.utuh = kata.join('');
  kata.huruf = 0;
  for (var i = 0; i < kata.utuh.length; i++) kata.huruf |= 1 << (kata.utuh.charCodeAt(i) % 31);
  return kata;
}
/**
 * Seberapa mirip dua nama siswa (kata-kata dari kataNamaJd): 3 = sama; 2 = salah ketik, disingkat ("Ahmad F."), atau dua katanya sama
 * ("Rizky Pratama" dan "Muhammad Rizky Pratama"); 1 = yang satu hanya sebagian dari yang lain ("Rizky" dan "Rizky Pratama"); 0 = berbeda.
 */
function miripSiswaJd(x, y) {
  if (!x.length || !y.length) return 0;
  var s = x.utuh;
  var t = y.utuh;
  if (s === t) return 3;
  var pendek = Math.min(s.length, t.length);
  var batas = pendek >= 12 ? 2 : pendek >= 5 ? 1 : 0;
  var beda = 0; // satu salah ketik mengubah paling banyak dua huruf yang dipakai
  for (var bit = x.huruf ^ y.huruf; bit && beda <= 4; bit &= bit - 1) beda++;
  // "Andi A" dan "Andi B" bukan salah ketik.
  if (batas && beda <= 2 * batas && x.length === y.length && x.every(function (k, i) { return k === y[i] || Math.min(k.length, y[i].length) > 2; }) && jarakKetikJd(s, t, batas) <= batas) return 2;
  if (x.length > y.length) { var z = x; x = y; y = z; }
  // Tiap kata pada nama yang lebih pendek harus ada, berurutan, pada nama yang lebih panjang; satu huruf = inisial.
  var j = 0;
  var penuh = 0;
  var singkat = 0;
  for (var i = 0; i < x.length; i++) {
    while (j < y.length && y[j] !== x[i] && !(x[i].length === 1 && y[j].charAt(0) === x[i]) && !(y[j].length === 1 && x[i].charAt(0) === y[j])) j++;
    if (j === y.length) return 0;
    if (y[j] !== x[i]) singkat++;
    else if (x[i].length > 2 && x[i] !== 'muhammad') penuh++;
    j++;
  }
  return !penuh ? 0 : penuh > 1 || (singkat && x.length === y.length) ? 2 : 1;
}

/**
 * Pasangkan siswa di file dengan akun di LMS.
 * p = {siswa: [{nama, kelas: id kelas, username, sandi}] (tanpa kelas yang dilewati), akun: [{id, nama, username, kelas: [id], aktif}],
 *      alias: {'idKelas|nama': id akun}, pilih: {kunci: id akun | 'baru'; 'dua|' + kunci: true}}
 * → {orang: [{kunci, nama, username, sandi, akun: akun LMS, atau null = akan dibuatkan, kelas: [id], masuk: [id kelas yang baru diikuti],
 *             lepas: [id kelas yang ditinggalkan], ragu, calon: [akun], dua, baris: [{kunci, nama, kelas, ragu}]}],
 *    hilang: [{akun, kelas: [id]}] siswa LMS yang tidak tercantum pada daftar kelasnya di file}
 *
 * Yang pasti sama: username-nya, atau namanya di kelas yang sama. Nama lengkap yang sama di kelas lain dianggap orang yang sama
 * (pindah kelas, atau ikut dua kelas). Selain itu admin perlu melihatnya: ragu = true dan calon berisi akun yang mungkin dimaksud.
 * Pilihannya disimpan di pilih[] untuk setiap baris yang ragu. dua = nama lengkap yang sama tertulis di dua kelas dan belum punya akun:
 * satu siswa, kecuali pilih['dua|' + kunci].
 */
function cocokkanSiswaJd(p) {
  var pilih = p.pilih || {};
  var alias = p.alias || {};
  var byId = {};
  var byUser = {};
  var perKelas = {};
  var kata = {}; // id akun → kata-kata namanya
  p.akun.forEach(function (a) {
    byId[a.id] = a;
    byUser[a.username] = a;
    kata[a.id] = kataNamaJd(a.nama);
    a.kelas.forEach(function (k) { (perKelas[k] = perKelas[k] || []).push(a); });
  });
  var bersiswa = {}; // kelas yang daftar siswanya ada di file
  var baris = p.siswa.map(function (x) {
    var username = String(x.username || '').trim().toLowerCase();
    bersiswa[x.kelas] = true;
    return { nama: x.nama, kata: kataNamaJd(x.nama), kelas: x.kelas, username: username, sandi: x.sandi || '', kunci: x.kelas + '|' + polosJd(x.nama) + (username ? '|' + username : ''), akun: null, ragu: false, calon: [] };
  });
  var dipakai = {}; // 'id akun' dan 'id akun|id kelas' yang sudah menjadi pasangan sebuah nama
  var bebas = function (a) { return !dipakai[a.id]; };
  var mirip = function (x, a) { return miripSiswaJd(x.kata, kata[a.id]); };
  var senama = function (x, a) { return !!x.kata.length && x.kata.utuh === kata[a.id].utuh; };
  var panjang = function (x) { return x.kata.length > 1; };
  var pasang = function (x, a, ragu, calon) { x.akun = a; x.ragu = !!ragu; x.calon = calon || []; dipakai[a.id] = dipakai[a.id + '|' + x.kelas] = true; };
  /** Untuk setiap nama yang belum punya pasangan maupun calon. */
  var tiap = function (fn) { baris.forEach(function (x) { if (!x.akun && !x.calon.length) fn(x, pilih[x.kunci] === 'baru'); }); };

  // 1) Keputusan admin, username, dan nama yang sama di kelas yang sama.
  baris.forEach(function (x) { if (byId[pilih[x.kunci]]) { pasang(x, byId[pilih[x.kunci]], true); x.dipilih = true; } });
  tiap(function (x, baru) {
    if (baru) return;
    var a = byUser[x.username];
    if (a && mirip(x, a)) { pasang(x, a); return; } // username milik orang lain ditolak server beserta nama pemiliknya
    a = !x.username && byId[alias[x.kelas + '|' + polosJd(x.nama)]];
    if (a) { pasang(x, a); x.dipilih = true; }
  });
  tiap(function (x, baru) {
    var sekelas = (perKelas[x.kelas] || []).filter(function (a) { return senama(x, a) && !dipakai[a.id + '|' + x.kelas]; });
    var sama = sekelas.filter(bebas);
    if (!sama.length) sama = sekelas; // memang ikut dua kelas: akunnya sudah menjadi pasangan nama yang sama di kelas lain
    if (!sama.length) return;
    if (!baru) pasang(x, sama[0], x.username, x.username ? sama : []);
    else if (x.username) { x.calon = sama; x.ragu = true; }
  });
  // 2) Nama yang sama di kelas lain atau tanpa kelas. Nama satu kata, atau yang dimiliki beberapa akun, belum memastikan orangnya.
  tiap(function (x, baru) {
    var sama = p.akun.filter(function (a) { return senama(x, a) && (panjang(x) || bebas(a)); });
    if (sama.length === 1 && !baru && !x.username) { pasang(x, sama[0], !panjang(x) || !bebas(sama[0]), sama); return; }
    x.calon = sama;
    x.ragu = sama.length > 0;
  });
  // 3) Nama yang mirip: di kelas yang sama dianggap orang yang sama, di kelas lain dianggap orang lain. Yang paling mirip lebih dulu.
  [2, 1].forEach(function (tingkat) {
    tiap(function (x, baru) {
      var calon = (perKelas[x.kelas] || []).filter(function (a) { return bebas(a) && mirip(x, a) === tingkat; });
      if (calon.length === 1 && !baru && !x.username) { pasang(x, calon[0], true, calon); return; }
      x.calon = calon;
      x.ragu = calon.length > 0;
    });
  });
  tiap(function (x) {
    x.calon = p.akun.filter(function (a) { return bebas(a) && mirip(x, a) === 2; }).slice(0, 5);
    x.ragu = x.calon.length > 0;
  });
  // Yang sudah dipilih admin tetap dapat diganti dengan nama lain yang mirip.
  baris.forEach(function (x) { if (x.dipilih) x.calon = p.akun.filter(function (a) { return a === x.akun || mirip(x, a) > (a.kelas.indexOf(x.kelas) >= 0 ? 0 : 1); }).slice(0, 8); });

  // Baris menjadi orang: akun yang sama, username yang sama, atau (yang belum punya akun) nama lengkap yang sama di beberapa kelas.
  var orang = [];
  var peta = {};
  baris.forEach(function (x) {
    var dasar = x.akun ? 'id:' + x.akun.id : x.username ? 'u:' + x.username : panjang(x) ? 'n:' + x.kata.join(' ') : '';
    var o = dasar ? peta[dasar] : null;
    if (o && !x.akun && !x.username && o.kelas.indexOf(x.kelas) < 0) {
      o.dua = true;
      if (pilih['dua|' + o.kunci]) { dasar = ''; o = null; }
    }
    if (!o) {
      o = { kunci: x.kunci, nama: x.nama, username: x.username, sandi: x.sandi, akun: x.akun, kelas: [], masuk: [], lepas: [], ragu: false, calon: [], dua: false, baris: [] };
      orang.push(o);
      if (dasar) peta[dasar] = o;
    }
    if (o.kelas.indexOf(x.kelas) < 0) o.kelas.push(x.kelas);
    o.baris.push({ kunci: x.kunci, nama: x.nama, kelas: x.kelas, ragu: x.ragu });
    if (x.ragu ? !o.ragu : !o.calon.length) o.calon = x.calon;
    o.ragu = o.ragu || x.ragu;
  });
  var ada = {}; // 'idAkun|idKelas' yang tercantum di file, atau ditinggalkan karena pindah
  orang.forEach(function (o) {
    o.masuk = o.kelas.filter(function (k) { return !o.akun || o.akun.kelas.indexOf(k) < 0; });
    if (!o.akun) return;
    // Pindah: masuk ke kelas baru dan tidak lagi tercantum di kelas lamanya, padahal daftar kelas lama itu ada di file.
    if (o.masuk.length) o.lepas = o.akun.kelas.filter(function (k) { return bersiswa[k] && o.kelas.indexOf(k) < 0; });
    o.kelas.concat(o.lepas).forEach(function (k) { ada[o.akun.id + '|' + k] = true; });
  });
  var hilang = p.akun.map(function (a) {
    return { akun: a, kelas: a.aktif ? a.kelas.filter(function (k) { return bersiswa[k] && !ada[a.id + '|' + k]; }) : [] };
  }).filter(function (x) { return x.kelas.length; });
  return { orang: orang, hilang: hilang };
}
