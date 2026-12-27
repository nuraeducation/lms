/* =========================================================================
 * Nura LMS — jalur data antara tampilan (GitHub Pages) dan server (Apps Script)
 *
 * Satu panggilan ke Apps Script memakan ±1–1,5 detik berapa pun isinya. Karena itu:
 *  - data yang diminta pada saat yang sama digabung menjadi satu permintaan (aksi "banyak");
 *  - halaman yang pernah dibuka tampil seketika dari simpanan, lalu dicocokkan dengan server di latar belakang
 *    (gambarHalaman di App.js);
 *  - permintaan yang menyimpan sekaligus membawa pulang data halaman yang tampil sesudahnya (`lalu`);
 *  - isi menu utama diambil lebih dulu di latar belakang (siapkanMenu).
 * Halaman menyatakan datanya lewat VIEWS[…].baca(params) → [[aksi, isi], …], persis seperti yang diminta render().
 * ========================================================================= */
// true bila halaman disajikan dengan google.script.run (simulasi satu berkas); false di GitHub Pages.
var MODE_GAS = !!(window.google && google.script && google.script.run);
var ALAMAT_API = (window.NURA_CONFIG && window.NURA_CONFIG.apiUrl) || '';

/**
 * Aksi yang hanya membaca data; sama dengan aksi bertanda `paket` di src/05_Api.js (dijaga tes).
 *   0 = selalu ditanyakan ke server (ujian, penyunting, pemantauan, pengaturan)
 *   1 = disimpan selama aplikasi terbuka
 *   2 = disimpan juga di perangkat: halaman langsung terisi saat aplikasi dibuka lagi
 *   3 = seperti 2, tetapi hanya berlaku pada hari yang sama
 */
var AKSI_BACA = {
  'app.info': 0, 'auth.saya': 0, 'kelas.daftar': 2,
  'notif.ringkas': 0, 'notif.daftar': 1, 'notif.opsi': 1, 'notif.terkirim': 1, 'notif.templatJadwal': 0, 'notif.pengingat': 0,
  'siswa.beranda': 3, 'siswa.materi': 2, 'siswa.evaluasi': 2, 'siswa.nilai': 2, 'siswa.jadwal': 3, 'siswa.pts': 3, 'siswa.evaluasi.detail': 0,
  'trainer.beranda': 3, 'trainer.kelas': 1, 'trainer.materi': 2, 'trainer.evaluasi': 2, 'trainer.jadwal': 3, 'trainer.rekap': 1,
  'trainer.evaluasi.detail': 0, 'trainer.evaluasi.hasil': 1, 'trainer.jawaban.detail': 0, 'trainer.presensi': 0, 'trainer.cbt.pantau': 0,
  'admin.beranda': 3, 'admin.pengguna': 1, 'admin.kelas': 1, 'admin.ruang': 1, 'admin.pengampu': 1, 'admin.pts': 1, 'admin.pola': 1,
  'admin.pertemuan': 1, 'admin.unggahan': 1, 'admin.pengaturan': 0, 'admin.log': 0, 'admin.wa': 0,
};
/** Aksi bukan-baca yang tidak mengubah isi halaman lain: simpanan tetap berlaku dan tidak ada data yang perlu dibawa pulang. */
var AKSI_RINGAN = /^(auth\.|file\.|push\.|siswa\.cbt\.simpan$|notif\.dibaca$|trainer\.soal\.|trainer\.evaluasi\.(berkas|ekspor)$|trainer\.rekap\.ekspor$|admin\.unggahan\.periksa$|admin\.wa\.(grup|pratinjau|tes)$)/;

var KUNCI_SIMPAN = 'nura_lms_simpan'; // localStorage: akun, info LMS, dan isi halaman terakhir
var MAKS_PAKET = 15; // sama dengan server
var MAKS_PAKET_LATAR = 6;
var BATAS_BACA_MS = 45000;
var SEGAR_MS = window.NURA_SEGAR_MS === undefined ? 10000 : window.NURA_SEGAR_MS; // simpanan semuda ini tidak ditanyakan lagi
var UMUR_MEMORI_MS = 30 * 60000;
var UMUR_PERANGKAT_MS = 7 * 86400000;
var UMUR_SEKALI_MS = 10000;

var DATA = {
  masa: 0, // bertambah setiap ada yang disimpan: jawaban atas permintaan sebelumnya mungkin sudah lama, jadi tidak disimpan
  isi: {}, // kunci → {t: waktu diterima, s: JSON}
  sekali: {}, // kunci → {t, s}: dipakai satu kali oleh permintaan berikutnya
  jalan: {}, // kunci → permintaan yang sedang berjalan
  antre: [],
  tAntre: 0,
  tSimpan: 0,
  tMenu: 0,
  paket: true, // false: server ternyata belum mengenal permintaan gabungan
  tulis: 0, // penyimpanan yang sedang berjalan
  usang: 0, // ada kabar baru pada saat ini: isi menu yang lebih tua diambil lagi
  depan: 0, // permintaan yang ditunggu pengguna
  waktu: null, // lama jawaban terakhir: {total, server} dalam milidetik (kartu Versi di Pengaturan)
};

/* ---------------------------------------------------------------- Pengiriman */
function galatJalur(pesan, ulang) {
  var e = new Error(pesan);
  e.kode = 'JALUR';
  e.ulang = !!ulang;
  return e;
}
/**
 * Kirim satu permintaan api() ke server; menghasilkan respons {ok, data | error, kode, lalu}.
 * opsi.batas = lama menunggu paling lama (ms); opsi.tetap = tetap terkirim walaupun halaman ditutup.
 */
function kirimKeServer(req, opsi) {
  opsi = opsi || {};
  if (MODE_GAS) {
    return new Promise(function (resolve, reject) {
      google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(function (e) { reject(galatJalur('Gagal terhubung ke server: ' + (e && e.message ? e.message : e))); })
        .api(req);
    });
  }
  if (!ALAMAT_API) return Promise.reject(galatJalur('Alamat server (URL aplikasi web Apps Script) belum diatur'));
  // text/plain = permintaan "sederhana" sehingga browser tidak mengirim preflight CORS yang tidak didukung Apps Script.
  var init = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow', credentials: 'omit' };
  if (opsi.tetap) init.keepalive = true;
  var batal = opsi.batas && window.AbortController ? new AbortController() : null;
  if (batal) init.signal = batal.signal;
  var lewat = false;
  var mulai = Date.now();
  var jam = batal ? setTimeout(function () { lewat = true; batal.abort(); }, opsi.batas) : 0;
  return fetch(ALAMAT_API, init)
    .then(function (r) {
      if (!r.ok) throw galatJalur('Server menjawab HTTP ' + r.status + '. Coba lagi sebentar lagi.', true);
      return r.text();
    })
    .then(function (teks) {
      clearTimeout(jam);
      try {
        var res = JSON.parse(teks);
        DATA.waktu = { total: Date.now() - mulai, server: (res && res.ms) || 0 };
        return res;
      } catch (e) {
        throw galatJalur('Respons server tidak dikenali. Pastikan URL aplikasi web benar dan diterapkan dengan akses "Siapa saja"', true);
      }
    })
    .catch(function (e) {
      clearTimeout(jam);
      if (e && e.kode) throw e;
      if (lewat) throw galatJalur('Server terlalu lama menjawab. Coba lagi sebentar lagi');
      throw galatJalur('Gagal terhubung ke server. Periksa koneksi internet. Bila masalah berlanjut, admin perlu memastikan aplikasi web Apps Script diterapkan dengan akses "Siapa saja"', true);
    });
}
/** Permintaan baca aman diulang: koneksi yang terputus sesaat atau server yang sedang ramai dicoba sekali lagi. */
function kirimBaca(req) {
  return kirimKeServer(req, { batas: BATAS_BACA_MS }).catch(function (e) {
    if (!e.ulang || navigator.onLine === false) throw e;
    return new Promise(function (ok) { setTimeout(ok, 700 + Math.random() * 1000); }).then(function () { return kirimKeServer(req, { batas: BATAS_BACA_MS }); });
  });
}

/** Isi jawaban server, atau galat dengan kodenya. Sesi yang berakhir membawa pengguna ke halaman masuk. */
function terimaJawaban(res, token) {
  if (!res) throw new Error('Tidak ada respons dari server.');
  if (res.ok) return res.data;
  if (res.kode === 'AUTH' && token === S.token && token) {
    simpanToken('', true);
    S.user = null;
    renderLogin(res.error);
  } else if (res.kode === 'GANTI_SANDI' && token === S.token && !$('.login-form #form-sandi')) {
    renderGantiSandiWajib();
  }
  var err = new Error(res.error || 'Terjadi kesalahan.');
  err.kode = res.kode;
  if (/^Aksi tidak dikenal/.test(err.message)) {
    // Tampilan lebih baru daripada kode Apps Script di server.
    err.kode = 'VERSI';
    err.message = 'Fitur ini memerlukan server LMS versi terbaru. Minta admin memperbarui kode Apps Script (Kode.gs), lalu terapkan versi baru.';
  } else if (/: tipe tidak valid\.$/.test(err.message) && serverSebelum('1.8.0')) {
    // Server < 1.8 hanya mengenal tipe soal Pilihan ganda & Esai.
    err.kode = 'VERSI';
    err.message = err.message.replace(/: tipe tidak valid\.$/, '') + ': server LMS (versi ' + S.info.versi + ') belum mengenal tipe soal Isian singkat, PG kompleks, dan Benar/Salah. Perbarui server ke versi terbaru.';
  }
  return lempar(err);
}
function lempar(e) { throw e; }

/* ---------------------------------------------------------------- Simpanan */
/** Tanda pengenal satu data: aksi beserta isinya, tidak bergantung pada urutan penulisan isinya. */
function kunciBaca(aksi, isi) {
  var rapi = {};
  Object.keys(isi || {}).sort().forEach(function (k) { if (isi[k] !== undefined) rapi[k] = isi[k]; });
  return aksi + ' ' + JSON.stringify(rapi);
}
function aksiKunci(kunci) { return kunci.split(' ')[0]; }
/** Boleh ditampilkan sambil menunggu jawaban server? */
function masihLayak(kunci, x) {
  var tingkat = AKSI_BACA[aksiKunci(kunci)];
  var umur = Date.now() - x.t;
  if (!tingkat || umur < 0 || umur > (tingkat === 1 ? UMUR_MEMORI_MS : UMUR_PERANGKAT_MS)) return false;
  return tingkat !== 3 || tanggalLokal(x.t + S.selisihJam) === hariIniLokal();
}
function simpanData(kunci, teks) {
  var tingkat = AKSI_BACA[aksiKunci(kunci)];
  if (MODE_GAS || !tingkat) return;
  DATA.isi[kunci] = { t: Date.now(), s: teks };
  if (tingkat > 1) jadwalkanSimpan();
}
/** Isi terakhir yang tersimpan di perangkat, atau null. */
function dataTersimpan(aksi, isi) {
  var k = kunciBaca(aksi, isi);
  var x = DATA.isi[k];
  return x && masihLayak(k, x) ? JSON.parse(x.s) : null;
}
/** Sesuaikan isi yang tersimpan dengan perubahan kecil yang sudah pasti di server. */
function ubahData(aksi, isi, ubah) {
  var x = DATA.isi[kunciBaca(aksi, isi)];
  if (!x) return;
  var d = JSON.parse(x.s);
  ubah(d);
  x.s = JSON.stringify(d);
}
function buangData(pola) {
  Object.keys(DATA.isi).forEach(function (k) { if (pola.test(k)) delete DATA.isi[k]; });
}
/** Ada yang berubah di server: semua simpanan dianggap lama. */
function gantiMasa() {
  DATA.masa++;
  DATA.isi = {};
  DATA.sekali = {};
  jadwalkanSimpan();
}
/** Mungkin ada yang berubah di server: isi terakhir masih boleh tampil, tetapi selalu dicocokkan lebih dulu. */
function usangkanSimpanan() {
  DATA.masa++;
  DATA.sekali = {};
  Object.keys(DATA.isi).forEach(function (k) { DATA.isi[k].t = Math.min(DATA.isi[k].t, Date.now() - SEGAR_MS - 1); });
}
/** Keluar dari akun atau sesi berakhir: tidak ada data pengguna yang tertinggal di perangkat. */
function hapusSimpanan() {
  DATA.masa++;
  DATA.isi = {};
  DATA.sekali = {};
  clearTimeout(DATA.tSimpan);
  clearTimeout(DATA.tMenu);
  DATA.tSimpan = 0;
  try { localStorage.removeItem(KUNCI_SIMPAN); } catch (e) { /* mode privat */ }
}
function sidikToken() { return String(S.token || '').slice(-8); }
function jadwalkanSimpan() {
  if (MODE_GAS || DATA.tSimpan) return;
  DATA.tSimpan = setTimeout(simpanKePerangkat, 800);
}
/** Akun, info LMS, dan isi halaman utama untuk pembukaan aplikasi berikutnya. */
function simpanKePerangkat() {
  clearTimeout(DATA.tSimpan);
  DATA.tSimpan = 0;
  if (MODE_GAS || !S.user || !S.token || S.user.wajibGantiSandi) return;
  var data = {};
  var sisa = 1200000;
  Object.keys(DATA.isi).sort(function (a, b) { return DATA.isi[b].t - DATA.isi[a].t; }).forEach(function (k) {
    var x = DATA.isi[k];
    if (AKSI_BACA[aksiKunci(k)] < 2 || !masihLayak(k, x) || x.s.length > 200000 || x.s.length > sisa) return;
    sisa -= x.s.length;
    data[k] = x;
  });
  var dasar = { v: VERSI_TAMPILAN, sesi: sidikToken(), user: S.user, info: S.info, jam: S.selisihJam };
  try {
    localStorage.setItem(KUNCI_SIMPAN, JSON.stringify(Object.assign({ data: data }, dasar)));
  } catch (e) {
    try { localStorage.setItem(KUNCI_SIMPAN, JSON.stringify(dasar)); } catch (e2) { /* penyimpanan penuh atau mode privat */ }
  }
}
/** Saat aplikasi dibuka: akun & info LMS terakhir → S, isi halaman → DATA. Simpanan sesi lain tidak dipakai. */
function muatDariPerangkat() {
  if (MODE_GAS || !S.token) return;
  var x = null;
  try { x = JSON.parse(localStorage.getItem(KUNCI_SIMPAN) || 'null'); } catch (e) { x = null; }
  if (!x || x.sesi !== sidikToken() || !x.user || !x.user.id || !NAV[x.user.peran] || !x.info) return;
  S.user = x.user;
  S.info = x.info;
  S.selisihJam = Number(x.jam) || 0;
  if (x.v !== VERSI_TAMPILAN) return; // bentuk datanya mungkin berubah bersama tampilan
  Object.keys(x.data || {}).forEach(function (k) {
    if (x.data[k] && typeof x.data[k].s === 'string' && masihLayak(k, x.data[k])) DATA.isi[k] = x.data[k];
  });
}
window.addEventListener('pagehide', function () { if (DATA.tSimpan) simpanKePerangkat(); });
document.addEventListener('visibilitychange', function () { if (document.hidden && DATA.tSimpan) simpanKePerangkat(); });

/* ---------------------------------------------------------------- Membaca */
/** Server mengenal permintaan gabungan (≥ 1.15)? Versi yang belum diketahui dicoba dulu. */
function serverGabung() { return DATA.paket && !serverSebelum('1.15.0'); }

/**
 * Tanyakan satu data ke server; hasilnya teks JSON. Data yang sama yang sedang ditanyakan tidak ditanyakan dua kali.
 * cara: 'diam' = tanpa garis memuat (pemeriksaan berkala), 'latar' = disiapkan di latar belakang, tidak sedang ditunggu.
 */
function mintaTeks(aksi, isi, cara) {
  var latar = cara === 'latar';
  var kunci = kunciBaca(aksi, isi);
  var ada = DATA.jalan[kunci];
  if (ada && (ada.masa !== DATA.masa || ada.token !== S.token)) ada = null;
  if (ada && (latar || !ada.latar)) return ada.janji;
  var x = { aksi: aksi, isi: isi || {}, kunci: kunci, latar: latar, diam: !!cara, masa: DATA.masa, token: S.token };
  x.janji = new Promise(function (ok, gagal) { x.ok = ok; x.gagal = gagal; });
  // Sedang disiapkan di latar belakang bersama data lain: tetap diminta sendiri, dan yang lebih dulu tiba yang dipakai.
  if (ada) ada.janji.then(x.ok, function () {});
  DATA.jalan[kunci] = x;
  DATA.antre.push(x);
  if (!DATA.tAntre) DATA.tAntre = setTimeout(kirimAntrean, 0);
  return x.janji;
}
function kirimAntrean() {
  var semua = DATA.antre;
  DATA.antre = [];
  DATA.tAntre = 0;
  var depan = semua.filter(function (x) { return !x.latar; });
  var latar = semua.filter(function (x) { return x.latar; });
  while (depan.length) kirimPaket(depan.splice(0, MAKS_PAKET));
  while (latar.length) kirimPaket(latar.splice(0, MAKS_PAKET_LATAR));
}
function kirimPaket(daftar) {
  if (daftar.length > 1 && !serverGabung()) return daftar.forEach(function (x) { kirimPaket([x]); });
  var token = daftar[0].token;
  var tunggu = daftar.some(function (x) { return !x.diam; });
  var req = daftar.length === 1
    ? { action: daftar[0].aksi, token: token, payload: daftar[0].isi }
    : { action: 'banyak', token: token, payload: { daftar: daftar.map(function (x) { return { action: x.aksi, payload: x.isi }; }) } };
  if (tunggu) tandaiMenunggu(1);
  kirimBaca(req).then(function (res) {
    if (tunggu) tandaiMenunggu(-1);
    if (daftar.length === 1) return selesaiBaca(daftar[0], res);
    if (res && !res.ok && /^Aksi tidak dikenal/.test(res.error || '')) {
      DATA.paket = false;
      return kirimPaket(daftar);
    }
    var hasil = res && res.ok && res.data && res.data.hasil;
    daftar.forEach(function (x, i) {
      if (hasil && hasil[i] && hasil[i].kode === 'PAKET') return kirimPaket([x]); // server ini belum dapat menggabungkannya
      selesaiBaca(x, hasil ? hasil[i] : res);
    });
  }, function (e) {
    if (tunggu) tandaiMenunggu(-1);
    daftar.forEach(function (x) { lepasJalan(x); x.gagal(e); });
  });
}
function lepasJalan(x) { if (DATA.jalan[x.kunci] === x) delete DATA.jalan[x.kunci]; }
function selesaiBaca(x, res) {
  lepasJalan(x);
  if (x.token !== S.token) {
    // Pengguna sudah keluar atau berganti akun selama menunggu: jawabannya bukan untuk akun ini.
    var basi = new Error('Sesi sudah berganti.');
    basi.kode = 'AUTH';
    return x.gagal(basi);
  }
  var teks;
  try {
    var data = terimaJawaban(res, x.token);
    teks = JSON.stringify(data === undefined ? null : data);
  } catch (e) {
    return x.gagal(e);
  }
  if (x.masa === DATA.masa) {
    simpanData(x.kunci, teks);
    if (res.action && res.action !== x.aksi) siapkanUntuk(kunciBaca(res.action, x.isi), teks); // "beranda" → beranda sesuai peran
  }
  x.ok(teks);
}

/** Garis tipis di atas halaman selama ada data yang ditunggu (tundaannya di Styles.css). */
function tandaiMenunggu(n) {
  DATA.depan = Math.max(0, DATA.depan + n);
  document.body.classList.toggle('memuat', DATA.depan > 0);
}

/** Letakkan data untuk dipakai satu kali oleh permintaan yang sama berikutnya. */
function sajikanSekali(kunci, teks) { DATA.sekali[kunci] = { t: Date.now(), s: teks }; }
function siapkanUntuk(kunci, teks) {
  sajikanSekali(kunci, teks);
  simpanData(kunci, teks);
}
/** Minta data untuk halaman yang segera digambar (halamannya sendiri belum dapat memintanya). */
function siapkanDulu(aksi, isi) {
  mintaTeks(aksi, isi).then(function (teks) { sajikanSekali(kunciBaca(aksi, isi), teks); }, function () { /* halamannya meminta sendiri */ });
}
function ambilSekali(kunci) {
  var x = DATA.sekali[kunci];
  delete DATA.sekali[kunci];
  return x && Date.now() - x.t < UMUR_SEKALI_MS ? x.s : null;
}
/**
 * Bila semua data halaman sudah ada di perangkat (dibawa penyimpanan barusan atau tersimpan), siapkan untuk render()
 * berikutnya. Hasil: {kunci: {t, s}}, atau null bila ada yang harus ditunggu dari server.
 */
function siapkanSajian(minta) {
  if (!minta.length) return null;
  var sajian = {};
  var lengkap = minta.every(function (x) {
    var k = kunciBaca(x[0], x[1]);
    var ada = DATA.sekali[k] && Date.now() - DATA.sekali[k].t < UMUR_SEKALI_MS ? DATA.sekali[k] : DATA.isi[k];
    if (!ada || (ada === DATA.isi[k] && !masihLayak(k, ada))) return false;
    sajian[k] = ada;
    return true;
  });
  if (!lengkap) return null;
  Object.keys(sajian).forEach(function (k) { sajikanSekali(k, sajian[k].s); });
  return sajian;
}
function lepasSajian(sajian) { Object.keys(sajian || {}).forEach(function (k) { delete DATA.sekali[k]; }); }

/* ---------------------------------------------------------------- Dipakai halaman */
/**
 * Panggil satu aksi server. Aksi baca dapat digabung dan dilayani dari data yang sudah disiapkan; aksi lain dikirim
 * langsung. opsi.lalu = [[aksi, isi], …]: data yang dibawa pulang sesudah aksi berhasil (bawaan: data halaman ini).
 * opsi.diam = tanpa garis memuat; opsi.ringan = tidak mengubah isi halaman lain (lihat AKSI_RINGAN).
 */
function rpc(aksi, isi, opsi) {
  opsi = opsi || {};
  if (AKSI_BACA[aksi] === undefined) return kirimAksi(aksi, isi || {}, opsi);
  var siap = ambilSekali(kunciBaca(aksi, isi));
  return (siap === null ? mintaTeks(aksi, isi, opsi.diam ? 'diam' : '') : Promise.resolve(siap)).then(function (teks) { return JSON.parse(teks); });
}

function kirimAksi(aksi, isi, opsi) {
  var ringan = !!opsi.ringan || AKSI_RINGAN.test(aksi);
  var token = S.token;
  var lalu = (opsi.lalu || (ringan ? [] : dataSesudah(aksi))).slice(0, MAKS_PAKET);
  var req = { action: aksi, token: token, payload: isi };
  if (lalu.length && serverGabung()) req.lalu = lalu.map(function (x) { return { action: x[0], payload: x[1] || {} }; });
  if (!ringan) {
    DATA.masa++;
    tandaiMenunggu(1);
  }
  DATA.tulis++;
  var tuntas = function (sesuaikan) {
    DATA.tulis--;
    if (ringan) return;
    tandaiMenunggu(-1);
    if (!sesuaikan || token !== S.token) return;
    sesuaikan();
    jadwalkanMenu(3000);
  };
  return kirimKeServer(req).then(function (res) {
    tuntas(res && (res.ok || res.kode === 'BENTROK') ? gantiMasa : null);
    var data = terimaJawaban(res, token);
    if (req.lalu && res.lalu && token === S.token) terimaLalu(req.lalu, res.lalu, data);
    return data;
  }, function (e) {
    tuntas(usangkanSimpanan); // jawabannya tidak tiba: mungkin sudah tersimpan
    throw e;
  });
}
/** Data yang ikut terkirim bersama hasil penyimpanan: langsung dipakai halaman yang digambar sesudah ini. */
function terimaLalu(minta, hasil, data) {
  minta.forEach(function (x, i) {
    var h = hasil[i];
    if (!h || !h.ok) return;
    var isi = {};
    Object.keys(x.payload).forEach(function (k) { isi[k] = x.payload[k] === '$id' ? (data && data.id) || '' : x.payload[k]; });
    siapkanUntuk(kunciBaca(h.action || x.action, isi), JSON.stringify(h.data === undefined ? null : h.data));
  });
}
/** Data halaman yang tampil setelah aksi ini berhasil: halaman yang sama, kecuali halamannya menyatakan lain (sesudah). */
function dataSesudah(aksi) {
  var v = S.user && $('#view') ? viewUntuk(S.route.name) : null;
  if (!v) return [];
  var params = S.route.params || {};
  return (v.sesudah ? v.sesudah(params, aksi) : v.baca ? v.baca(params) : []) || [];
}

/* ---------------------------------------------------------------- Persiapan menu utama */
function hematData() {
  var k = navigator.connection;
  return !!k && (k.saveData === true || /(^|-)2g$/.test(k.effectiveType || ''));
}
function jadwalkanMenu(jeda) {
  clearTimeout(DATA.tMenu);
  // Sedikit diacak: satu kelas yang membuka LMS bersamaan tidak menyerbu server pada detik yang sama.
  DATA.tMenu = setTimeout(siapkanMenu, (jeda || 1200) + Math.random() * 800);
}
/** Isi menu utama diambil lebih dulu, sehingga berpindah menu tidak perlu menunggu. */
function siapkanMenu() {
  if (MODE_GAS || !S.user || S.user.wajibGantiSandi || !S.info.versi || !serverGabung() || document.hidden || hematData()) return;
  if (document.body.classList.contains('mode-ujian') || !$('#view')) return;
  if (DATA.tulis || DATA.depan) return jadwalkanMenu(); // pengguna sedang menunggu yang lain
  NAV[S.user.peran].forEach(function (n) {
    var v = n.r ? viewUntuk(n.r) : null;
    if (!v || !v.baca || v.tanpaSiap) return;
    v.baca({}).forEach(function (x) {
      var k = kunciBaca(x[0], x[1]);
      if (!AKSI_BACA[x[0]] || (DATA.isi[k] && masihLayak(k, DATA.isi[k]) && Date.now() - DATA.isi[k].t < 5 * 60000 && DATA.isi[k].t > DATA.usang)) return;
      mintaTeks(x[0], x[1], 'latar').catch(function () { /* diminta lagi saat menunya dibuka */ });
    });
  });
}
