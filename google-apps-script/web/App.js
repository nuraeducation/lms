/* =========================================================================
 * Nura LMS — inti aplikasi di browser: keadaan, komponen, navigasi, akun, dan notifikasi.
 * Tampilan ini berada di GitHub Pages; data dibaca & disimpan lewat server Apps Script (lihat Data.js).
 * ========================================================================= */
var S = {
  token: '',
  user: null,
  info: { nama: 'Nura Education', zonaWaktu: 'Asia/Jakarta', ekstensiDiblokir: [], mapelReguler: [] },
  selisihJam: 0, // jam server dikurangi jam perangkat (ms); 0 bila bedanya tidak berarti
  route: { name: '', params: {} },
};
var VIEWS = {};
var KUNCI_TOKEN = 'nura_lms_token';
var KUNCI_HABIS = 'nura_lms_habis'; // sesi login berakhir sendiri, bukan keluar dari akun (dibaca aplikasi Android)

try { S.token = localStorage.getItem(KUNCI_TOKEN) || ''; } catch (e) { S.token = ''; }

/*
 * Versi tampilan ini. Tampilan GitHub Pages (dan aplikasi HP) selalu versi terbaru, sedangkan server
 * Apps Script baru ikut berubah setelah admin menempel kode baru DAN menerapkan versi baru.
 * Nilai ini harus sama dengan package.json & APP.VERSI (diperiksa tes bundel).
 */
var VERSI_TAMPILAN = '1.17.0';

/** Bandingkan dua versi "1.8.0": hasil -1, 0, atau 1. */
function bandingVersi(a, b) {
  var x = String(a || '0').split('.');
  var y = String(b || '0').split('.');
  for (var i = 0; i < 3; i++) {
    var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
/** Server Apps Script lebih lama dari versi v? (versi tidak diketahui → dianggap tidak lama) */
function serverSebelum(v) { return !!(S.info && S.info.versi) && bandingVersi(S.info.versi, v) < 0; }

/** Fitur tampilan yang menunggu server versi tertentu. */
var FITUR_VERSI = [
  ['1.6.0', 'notifikasi'],
  ['1.7.0', 'menu Ubah materi'],
  ['1.8.0', 'Ujian CBT serta tipe soal Isian singkat, PG kompleks, dan Benar/Salah'],
  ['1.9.0', 'membaca soal dari PDF/foto'],
  ['1.9.1', 'unggahan file besar dan soal/jawaban sangat panjang'],
  ['1.10.0', 'pengingat les otomatis 3 jam sebelum kelas'],
];
/**
 * Fitur tambahan yang hanya dipakai sebagian perangkat dan sudah menjelaskan sendiri kebutuhan servernya di tempatnya
 * (kartu push di menu Notifikasi). LMS berjalan normal tanpanya, jadi tidak memunculkan peringatan di setiap halaman.
 */
var FITUR_TAMBAHAN = [
  ['1.11.0', 'notifikasi push saat LMS ditutup (iPhone dari Layar Utama, Chrome, Edge, Firefox)'],
  ['1.12.0', 'notifikasi yang langsung tiba di aplikasi Android dan iPhone beserta isi pesannya; pesan terjadwal dan pengingat les tepat waktu'],
  ['1.13.0', 'soal CBT dengan banyak gambar, tombol "Jadikan CBT" untuk file soal yang sudah diunggah, dan penyimpanan file asli soal khusus staf'],
  ['1.14.0', 'soal pernyataan dengan pilihan selain Benar/Salah (mis. Ya/Tidak atau Sesuai/Tidak sesuai)'],
  ['1.15.0', 'membuka, menyimpan, dan berpindah menu dengan satu permintaan ke server (lebih cepat)'],
  ['1.16.0', 'unggah jadwal dari Excel aSc TimeTables dengan pemberitahuan otomatis ke siswa'],
  ['1.17.0', 'satu file Excel untuk jadwal semua kelas beserta siswanya, dengan ruang yang digilir otomatis'],
];
/** Versi server terendah agar LMS berjalan normal dengan tampilan ini (perubahan tampilan saja tidak menuntut server baru). */
var SERVER_MINIMAL = FITUR_VERSI[FITUR_VERSI.length - 1][0];
function fiturMenungguServer() {
  return FITUR_VERSI.concat(FITUR_TAMBAHAN).filter(function (f) { return serverSebelum(f[0]); }).map(function (f) { return f[1]; });
}
/** Id penerapan dari alamat aplikasi web …/macros/s/<id>/exec (untuk dicocokkan di Kelola penerapan). */
function idPenerapan(url) {
  var m = /\/s\/([A-Za-z0-9_-]+)\/exec/.exec(String(url || ''));
  return m ? m[1] : '';
}
/** Pengaturan awal pembaruan otomatis (pasang.sh): satu perintah di Google Cloud Shell, bisa dari HP. */
var URL_CLOUD_SHELL = 'https://shell.cloud.google.com/?show=terminal';
var PERINTAH_PASANG = 'rm -rf nura-lms-pasang; git clone -q --depth 1 https://github.com/nuraeducation/lms nura-lms-pasang && bash nura-lms-pasang/google-apps-script/pasang.sh';
function langkahPerbaruiDariHp() {
  return '<h3>Dari HP (sekali atur, lalu otomatis)</h3>' +
    '<ol class="langkah-server">' +
    '<li>Ketuk <b>Salin perintah</b>.</li>' +
    '<li>Ketuk <b>Buka Google Cloud Shell</b> dan masuk dengan akun Google yang dipakai memasang LMS (verifikasi 2 langkahnya harus aktif). Tunggu sampai terminalnya siap.</li>' +
    '<li>Tempel perintah tadi, tekan Enter, lalu ketuk tautan <code>https://8080-…</code> yang muncul dan ikuti tombol-tombolnya.</li>' +
    '</ol>' +
    '<div class="aksi-server"><button type="button" class="btn sec" data-salin-pasang>Salin perintah</button>' +
    '<a class="btn" href="' + URL_CLOUD_SHELL + '" target="_blank" rel="noopener">Buka Google Cloud Shell</a></div>' +
    '<p class="small muted">Sekitar 15 menit, tanpa salin-tempel kode. Server langsung diperbarui, dan versi berikutnya terpasang sendiri. ' +
    'Kata sandi hanya dimasukkan di halaman resmi Google dan GitHub.</p>';
}
function langkahPerbaruiServer() {
  var id = MODE_GAS ? '' : idPenerapan(ALAMAT_API);
  var penerapan = id
    ? '<li>Klik <b>Terapkan → Kelola penerapan</b>. Pilih penerapan yang <b>ID penerapan</b>-nya berakhiran <code>…' + esc(id.slice(-8)) + '</code> (alamat server halaman ini, lihat di bawah), klik <b>✏️ (Edit)</b>, pada <b>Versi</b> pilih <b>Versi baru</b>, lalu <b>Terapkan</b>.</li>'
    : '<li>Klik <b>Terapkan → Kelola penerapan → ✏️ (Edit)</b>, pada <b>Versi</b> pilih <b>Versi baru</b>, lalu <b>Terapkan</b>. Alamat aplikasi web tidak berubah.</li>';
  return '<ol class="langkah-server">' +
    '<li>Buka file <b>Kode.gs</b> versi ' + VERSI_TAMPILAN + ' di repositori GitHub, folder <code>google-apps-script/dist</code>.</li>' +
    '<li>Di editor Apps Script, ganti seluruh isi <b>Kode.gs</b> dengan isi file tersebut, lalu klik <b>Simpan</b>. Tampilan LMS tidak perlu disalin: terbit sendiri dari GitHub.</li>' +
    penerapan +
    '<li>Muat ulang halaman ini. Versi server yang baru tampil di <b>Pengaturan &amp; Otomasi → Versi</b> (admin).</li>' +
    '</ol>' +
    '<p class="small muted">Menyimpan kode saja belum cukup: alamat aplikasi web (…/exec) tetap menjalankan versi yang terakhir <b>diterapkan</b>. ' +
    'Untuk memastikan, buka menu Spreadsheet <b>Nura LMS → Cek versi server</b>: sejak versi 1.10.2 menu itu menampilkan versi yang <b>tersimpan</b> dan versi yang <b>diterapkan</b>. ' +
    'Jangan memilih <b>Penerapan baru</b>: itu membuat alamat baru yang tidak dipakai halaman ini.</p>' +
    (id ? '<div class="alamat-server"><div class="small muted">Alamat server yang dipakai halaman ini (variabel <code>NURA_API_URL</code> di GitHub):</div><code>' + esc(ALAMAT_API) + '</code></div>' +
      '<p class="small muted">Bila penerapan dengan ID itu tidak ada di daftar (terhapus/diarsipkan) atau Anda sengaja memakai alamat lain, tulis <b>URL aplikasi web</b> penerapan yang benar di file <code>google-apps-script/pages/alamat-server.txt</code> di repositori GitHub (klik ✏️, tempel URL di baris baru, <b>Commit changes</b>). GitHub Pages terbit ulang otomatis dalam ±2 menit. Cara lain: ubah variabel <b>NURA_API_URL</b> (Settings → Secrets and variables → Actions → Variables), lalu jalankan ulang alur kerja <b>Terbitkan Nura LMS ke GitHub Pages</b> di tab <b>Actions</b>.</p>' : '');
}
/** Peringatan untuk staf bila server belum diperbarui. Siswa tidak diberi peringatan. */
function bannerServerLama() {
  if (!S.user || S.user.peran === 'SISWA' || !serverSebelum(SERVER_MINIMAL)) return '';
  var fitur = fiturMenungguServer();
  return alertHtml('<b>Server LMS masih versi ' + esc(S.info.versi) + ', tampilan sudah versi ' + VERSI_TAMPILAN + '.</b> ' +
    (fitur.length ? 'Belum dapat dipakai sampai server diperbarui: ' + esc(fitur.join('; ')) + '. ' : '') +
    (S.user.peran === 'ADMIN' ? '' : 'Minta admin (pengelola Apps Script) memperbarui server. ') +
    '<button type="button" class="linkbtn" data-cara-server>Cara memperbarui server</button>', 'warn');
}
/** Kartu versi di Pengaturan admin: keadaan & kecepatan server tanpa mengganggu halaman lain. */
function kartuVersiHtml() {
  var fitur = fiturMenungguServer();
  var detik = function (ms) { return (ms / 1000).toFixed(1).replace('.', ',') + ' detik'; };
  var w = DATA.waktu;
  return '<div class="card" id="kartu-versi"><div class="card-head"><h2>Versi</h2></div><div class="card-body stack small">' +
    '<p>Server LMS: <b>' + esc(S.info.versi || 'tidak diketahui') + '</b>' + (MODE_GAS ? '' : ' <span class="muted">· Kode.gs di Google Apps Script</span>') +
    '<br>Tampilan: <b>' + VERSI_TAMPILAN + '</b>' + (MODE_GAS ? '' : ' <span class="muted">· GitHub Pages</span>') + '</p>' +
    (w ? '<p>Jawaban server terakhir: <b>' + detik(w.total) + '</b>' + (w.server ? ' <span class="muted">(menjalankan Kode.gs ' + detik(w.server) + ', sisanya jaringan &amp; Google)</span>' : '') + '</p>' : '') +
    (fitur.length
      ? '<p>' + (serverSebelum(SERVER_MINIMAL) ? 'Belum dapat dipakai' : 'LMS berjalan normal. Yang belum tersedia') + ' sampai server diperbarui: ' + esc(fitur.join('; ')) + '.</p>' +
        '<div class="actions"><button type="button" class="btn sec sm" id="versi-perbarui">Cara memperbarui server</button></div>'
      : '<p><span class="badge b-ok">Lengkap</span> Semua fitur didukung server ini.</p>') +
    '</div></div>';
}
/** Versi aplikasi Android yang membuka halaman ini ('' di browser). Aplikasi lama tanpa NuraHP.versi: dari user agent. */
function versiAplikasiAndroid() {
  var hp = window.NuraHP;
  if (hp && hp.versi) return String(hp.versi);
  var m = /NuraLMS-Android\/(\d+\.\d+\.\d+)/.exec(navigator.userAgent || '');
  return m ? m[1] : '';
}
var BANNER_APK = { tutup: false };
/**
 * Ajakan memperbarui aplikasi Android (semua peran): aplikasi tidak memperbarui dirinya sendiri, sedangkan rilis
 * terbaru di GitHub (NURA_CONFIG.apkVersi, diisi saat halaman GitHub Pages disusun) membawa perbaikan notifikasi.
 */
function bannerPerbaruiApk() {
  var cfg = window.NURA_CONFIG || {};
  var kini = versiAplikasiAndroid();
  if (BANNER_APK.tutup || !kini || !cfg.apkUrl || !/^\d+\.\d+\.\d+$/.test(cfg.apkVersi || '') || bandingVersi(cfg.apkVersi, kini) <= 0) return '';
  return '<div class="alert info banner-apk" id="banner-apk"><span class="grow">📲 <b>Aplikasi Android versi ' + esc(cfg.apkVersi) + ' tersedia</b> (HP ini memakai versi ' + esc(kini) + '). ' +
    'Pesan baru &amp; pengingat les saat aplikasi ditutup lebih andal di versi baru. Pasang di atas aplikasi lama: login &amp; data tetap.</span>' +
    '<a class="btn sm" href="' + esc(cfg.apkUrl) + '" rel="noopener">Unduh &amp; pasang</a><button type="button" class="linkbtn" data-tutup-apk>Nanti</button></div>';
}
function infoServerLama(pesan) {
  var m = modal({
    judul: 'Server LMS perlu diperbarui',
    isi: (pesan ? '<p style="margin-bottom:12px">' + esc(pesan) + '</p>' : '<p style="margin-bottom:12px">Server LMS masih versi <b>' + esc(S.info.versi) + '</b>, sedangkan tampilan ini versi <b>' + VERSI_TAMPILAN + '</b>. Langkah berikut dilakukan oleh pengelola Apps Script (pemilik Spreadsheet database):</p>') +
      langkahPerbaruiDariHp() +
      '<details class="cara-manual"><summary>Cara manual: salin-tempel kode (lebih mudah di laptop)</summary>' + langkahPerbaruiServer() + '</details>',
    lebar: true,
    tombol: [{ teks: 'Mengerti' }],
  });
  $('[data-salin-pasang]', m.el).onclick = function () { salinTeks(PERINTAH_PASANG); };
}

/** habis = sesi berakhir sendiri: aplikasi Android tetap menerima notifikasi langsung, tidak seperti setelah "Keluar". */
function simpanToken(t, habis) {
  S.token = t || '';
  if (!t) hapusSimpanan();
  try {
    if (t) localStorage.setItem(KUNCI_TOKEN, t);
    else localStorage.removeItem(KUNCI_TOKEN);
    if (habis) localStorage.setItem(KUNCI_HABIS, '1');
    else localStorage.removeItem(KUNCI_HABIS);
  } catch (e) { /* mode privat */ }
}

/* ---------------------------------------------------------------- Utilitas */
function esc(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function $(sel, root) { return (root || document).querySelector(sel); }
function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
var BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
var HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
var HARI_PANJANG = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

/** "2026-12-07" → "Sen, 7 Des 2026" */
function fmtTgl(s, opts) {
  if (!s) return '-';
  var p = s.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  var out = p[2] + ' ' + BULAN[p[1] - 1] + (opts && opts.tanpaTahun ? '' : ' ' + p[0]);
  return (opts && opts.tanpaHari ? '' : HARI_PENDEK[d.getUTCDay()] + ', ') + out;
}
/** ISO → "7 Des 2026, 15.30" pada zona waktu lembaga */
function fmtWaktu(iso) {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', { timeZone: S.info.zonaWaktu, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch (e) {
    return iso;
  }
}
/** Tanggal (yyyy-MM-dd) suatu waktu di zona waktu lembaga. */
function tanggalLokal(ms) {
  try {
    var b = {};
    new Intl.DateTimeFormat('en-US', { timeZone: S.info.zonaWaktu, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).forEach(function (x) { b[x.type] = x.value; });
    return b.year + '-' + b.month + '-' + b.day;
  } catch (e) {
    return new Date(ms).toISOString().slice(0, 10);
  }
}
function hariIniLokal() { return tanggalLokal(Date.now() + S.selisihJam); }
/** Info LMS terbaru dari server. Jam HP yang tidak tepat dikoreksi dengan jam server. */
function terimaInfo(info) {
  S.info = info;
  S.selisihJam = 0;
  if (info.jam) {
    var beda = info.jam - Date.now();
    if (Math.abs(beda) > 60000) S.selisihJam = beda;
  } else if (info.hariIni && info.hariIni !== hariIniLokal()) {
    S.selisihJam = Date.parse(info.hariIni) - Date.parse(hariIniLokal()); // server < 1.15 hanya mengirim tanggalnya
  }
  $all('[data-nama-lms]').forEach(function (x) { x.textContent = info.nama; });
  document.title = (NOTIF.baru ? '(' + NOTIF.baru + ') ' : '') + info.nama + ' — LMS';
  jadwalkanSimpan();
}
function tambahHari(s, n) {
  var p = s.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2]) + n * 86400000).toISOString().slice(0, 10);
}
function seninDari(s) {
  var p = s.split('-').map(Number);
  var wd = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  return tambahHari(s, wd === 0 ? -6 : 1 - wd);
}
function nilaiTeks(v) { return v === null || v === undefined || v === '' ? '–' : String(Math.round(v * 100) / 100).replace('.', ','); }
function ukuranTeks(b) {
  if (!b) return '';
  return b < 1024 ? '< 1 KB' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
}
function linkify(teks) {
  return esc(teks).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
}
/**
 * Label kolom untuk tabel .kartu-hp (dipakai CSS saat tabel tampil sebagai kartu di HP).
 * Kolom pertama menjadi judul kartu; kolom tanpa judul (mis. tombol aksi) tidak diberi label.
 */
var labelTabelTertunda = false;
function labelTabelHp() {
  labelTabelTertunda = false;
  $all('table.kartu-hp').forEach(function (t) {
    var judul = $all('thead th', t).map(function (th) { return th.textContent.trim(); });
    $all('tbody tr', t).forEach(function (tr) {
      var i = 0;
      Array.prototype.forEach.call(tr.children, function (td) {
        if (i > 0 && judul[i] && !td.hasAttribute('data-label')) td.setAttribute('data-label', judul[i]);
        i += td.colSpan || 1;
      });
    });
  });
}
if (window.MutationObserver) {
  new MutationObserver(function () {
    if (labelTabelTertunda) return;
    labelTabelTertunda = true;
    (window.requestAnimationFrame || setTimeout)(labelTabelHp);
  }).observe(document.body, { childList: true, subtree: true });
}

/** Salin teks ke papan klip → Promise<boolean>: peramban HP dapat menolak tanpa galat, jadi hasilnya selalu diperiksa. */
function salinTeks(teks) {
  var ta = document.createElement('textarea');
  ta.value = teks;
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, teks.length); // iPhone lama
  var berhasil = false;
  try { berhasil = document.execCommand('copy'); } catch (e) { /* dicoba cara di bawah */ }
  ta.remove();
  var lain = !berhasil && navigator.clipboard && navigator.clipboard.writeText;
  return (lain ? navigator.clipboard.writeText(teks).then(function () { return true; }, function () { return false; }) : Promise.resolve(berhasil)).then(function (ya) {
    toast(ya ? 'Disalin ke papan klip.' : 'Belum dapat disalin. Pilih teksnya di layar, lalu salin sendiri.', ya ? 'ok' : 'err');
    return ya;
  });
}

/** Baca isian form menjadi objek. Checkbox → boolean; name berulang → array (bila data-array). */
function bacaForm(form) {
  var out = {};
  $all('input, select, textarea', form).forEach(function (el) {
    if (!el.name || el.type === 'file') return;
    if (el.type === 'checkbox') {
      if (el.dataset.array !== undefined) {
        out[el.name] = out[el.name] || [];
        if (el.checked) out[el.name].push(el.value);
      } else out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else out[el.name] = el.value;
  });
  return out;
}

function bacaFile(input) {
  return bacaBerkas(input && input.files && input.files[0]);
}

/*
 * Unggahan tanpa batas ukuran: file hingga 10 MB dikirim sekali jalan; file yang lebih besar dikirim
 * bertahap (potongan 8 MB) langsung ke Google Drive. Bila Drive API belum diaktifkan admin, file hingga
 * 25 MB masih dicoba dikirim sekali jalan.
 */
var UNGGAH_SEKALI_BYTE = 10 * 1048576;
var UNGGAH_SEKALI_CADANGAN_BYTE = 25 * 1048576;

/** Periksa file sebelum diunggah (kosong / ekstensi diblokir admin). Ukuran tidak dibatasi. */
function cekBerkas(f) {
  var ext = f.name.lastIndexOf('.') > 0 ? f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (ext && (S.info.ekstensiDiblokir || []).indexOf(ext) >= 0) return new Error('File .' + ext + ' tidak diizinkan oleh admin.');
  if (!f.size) return new Error('File "' + f.name + '" kosong.');
  return null;
}

function base64Blob(blob) {
  return new Promise(function (resolve, reject) {
    var r = new FileReader();
    r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
    r.onerror = function () { reject(new Error('Gagal membaca file.')); };
    r.readAsDataURL(blob);
  });
}

/** Baca File (objek browser) menjadi {nama, mime, data base64}. Semua jenis file diterima. */
function bacaBerkas(f) {
  if (!f) return Promise.resolve(null);
  var galat = cekBerkas(f);
  if (galat) return Promise.reject(galat);
  return base64Blob(f).then(function (data) { return { nama: f.name, mime: f.type || 'application/octet-stream', data: data }; });
}

function ukuranPersen(n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' MB'; }

/**
 * Unggah file besar bertahap langsung ke Google Drive. kabar(persen, teks) dipanggil selama mengunggah.
 * Hasil: metadata lampiran {fileId, namaFile, ukuran, mime}, atau hasil konversi soal untuk untuk = 'KONVERSI'.
 */
function unggahBertahap(f, untuk, evaluasiId, kabar) {
  kabar = kabar || function () {};
  var galat = cekBerkas(f);
  if (galat) return Promise.reject(galat);
  return rpc('file.bertahap.mulai', { nama: f.name, mime: f.type || 'application/octet-stream', ukuran: f.size, untuk: untuk, evaluasiId: evaluasiId || '' }).then(function (sesi) {
    var macet = 0;
    var kirim = function (awal, coba) {
      var persen = Math.floor((awal * 100) / f.size);
      kabar(persen, 'Mengunggah ' + persen + '% (' + ukuranPersen(awal) + ' dari ' + ukuranPersen(f.size) + ')…');
      return base64Blob(f.slice(awal, Math.min(f.size, awal + sesi.potongan))).then(function (data) {
        return rpc('file.bertahap.kirim', { id: sesi.id, awal: awal, data: data });
      }).then(function (r) {
        if (r.selesai) { kabar(100, 'Unggahan selesai.'); return r.hasil; }
        macet = r.diterima > awal ? 0 : macet + 1;
        if (macet > 3) throw new Error('Unggahan "' + f.name + '" tidak berlanjut. Periksa koneksi lalu coba lagi.');
        return kirim(r.diterima, 0);
      }, function (e) {
        if (coba >= 3 || e.kode === 'AUTH' || /berakhir|akses|diizinkan|Drive API|penuh|Izin Google Drive/i.test(e.message)) throw e;
        return new Promise(function (ok) { setTimeout(ok, 1500 * (coba + 1)); }).then(function () { return kirim(awal, coba + 1); });
      });
    };
    return kirim(0, 0);
  });
}

/** Drive API belum aktif (atau server < 1.9.1) & file masih cukup kecil untuk dikirim sekali jalan? */
function bisaSekaliKirim(e, f) { return !!e && (/Drive API/.test(e.message) || e.kode === 'VERSI') && f.size <= UNGGAH_SEKALI_CADANGAN_BYTE; }

/** Unggah satu file ke Drive lebih dulu; hasilnya {fileId, namaFile, ukuran, mime} untuk dilampirkan. */
function unggahLampiran(f, untuk, evaluasiId, kabar) {
  var sekali = function () {
    return bacaBerkas(f).then(function (file) { return rpc('file.unggah', { file: file, untuk: untuk, evaluasiId: evaluasiId || '' }); });
  };
  if (f.size <= UNGGAH_SEKALI_BYTE) return sekali();
  return unggahBertahap(f, untuk, evaluasiId, kabar).catch(function (e) {
    if (bisaSekaliKirim(e, f)) return sekali();
    throw e;
  });
}

/**
 * File untuk dikirim bersama formulir (materi, tugas): file kecil → isinya ({nama, mime, data});
 * file besar → diunggah bertahap lebih dulu, formulir cukup membawa {fileId}.
 */
function berkasUntukForm(f, untuk, evaluasiId, kabar) {
  if (!f) return Promise.resolve(null);
  if (f.size <= UNGGAH_SEKALI_BYTE) return bacaBerkas(f);
  return unggahBertahap(f, untuk, evaluasiId, kabar).then(function (h) { return { fileId: h.fileId, nama: h.namaFile }; }, function (e) {
    if (bisaSekaliKirim(e, f)) return bacaBerkas(f);
    throw e;
  });
}

/** Label jenis evaluasi. TUGAS juga dipakai untuk latihan soal yang dikerjakan & dikumpulkan siswa. */
function labelTipeEv(tipe) { return tipe === 'KUIS' ? 'Kuis' : 'Tugas/Latihan'; }
/** Label jenis evaluasi: Ujian CBT, Kuis, atau Tugas/Latihan. */
function labelEv(e) { return e && e.cbt && e.tipe === 'KUIS' ? 'Ujian CBT' : labelTipeEv(e ? e.tipe : ''); }
var LABEL_TIPE_SOAL = { PG: 'Pilihan ganda', PGK: 'Pilihan ganda kompleks', BS: 'Benar/Salah', ISIAN: 'Isian singkat', ESAI: 'Esai' };
function huruf(i) { return String.fromCharCode(65 + i); }

/** Id acak perangkat ini (dipakai ujian CBT yang dikunci ke satu perangkat). */
function idPerangkat() {
  var k = 'nura_perangkat';
  var v = '';
  try { v = localStorage.getItem(k) || ''; } catch (e) { v = ''; }
  if (!v) {
    v = 'P' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem(k, v); } catch (e) { /* mode privat */ }
  }
  return v;
}

function teksBantuFile() {
  return 'Semua jenis file (PDF, Word, Excel, PowerPoint, gambar, audio, video, ZIP, dll.), tanpa batas ukuran. File besar diunggah bertahap dan dapat memakan waktu.';
}

function urlDrive(id) { return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view'; }
function urlUnduh(id) { return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id); }

function jenisFile(l) {
  var mime = String((l && l.mime) || '');
  var ext = String((l && l.namaFile) || '').split('.').pop().toLowerCase();
  if (/^image\//.test(mime) || /^(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(ext)) return 'gambar';
  if (/^audio\//.test(mime) || /^(mp3|wav|m4a|ogg|aac|flac)$/.test(ext)) return 'audio';
  if (/^video\//.test(mime) || /^(mp4|mov|mkv|webm|avi|3gp)$/.test(ext)) return 'video';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  return 'lain';
}
var IKON_FILE = { gambar: '🖼️', audio: '🎧', video: '🎬', pdf: '📄', lain: '📎' };

/**
 * Tampilan satu lampiran. opts.pratinjau = tampilkan gambar/pemutar langsung di halaman; opts.aksi = tombol tambahan (HTML).
 * File lain tampil sebagai kartu dengan tombol Buka & Unduh (pratinjau Google Drive).
 */
function lampiranHtml(l, opts) {
  if (!l || !l.fileId) return '';
  opts = opts || {};
  var jenis = jenisFile(l);
  var html = '';
  if (opts.pratinjau && jenis === 'gambar') {
    html += '<a href="' + esc(urlDrive(l.fileId)) + '" target="_blank" rel="noopener" class="lamp-img"><img loading="lazy" alt="' + esc(l.namaFile) + '" src="https://drive.google.com/thumbnail?id=' + encodeURIComponent(l.fileId) + '&sz=w1600" onerror="this.parentNode.classList.add(\'gagal\')"></a>';
  } else if (opts.pratinjau && (jenis === 'audio' || jenis === 'video')) {
    html += '<div class="embed' + (jenis === 'audio' ? ' audio' : '') + '"><iframe src="https://drive.google.com/file/d/' + encodeURIComponent(l.fileId) + '/preview" allow="autoplay"></iframe></div>';
  }
  return html + '<div class="lamp"><span class="lamp-ikon">' + IKON_FILE[jenis] + '</span><span class="grow"><b>' + esc(l.namaFile || 'Lampiran') + '</b>' +
    (l.ukuran ? ' <span class="muted small">' + ukuranTeks(l.ukuran) + '</span>' : '') + '</span>' +
    '<a class="btn sm sec" href="' + esc(urlDrive(l.fileId)) + '" target="_blank" rel="noopener">Buka</a>' +
    '<a class="btn sm out" href="' + esc(urlUnduh(l.fileId)) + '" target="_blank" rel="noopener">Unduh</a>' + (opts.aksi || '') +
    (opts.hapus !== undefined ? '<button type="button" class="btn icon sm ghost" data-hapus-lamp="' + esc(opts.hapus) + '" title="Lepas lampiran" style="color:var(--danger)">✕</button>' : '') + '</div>';
}

/**
 * Lampiran di layar ujian: ditampilkan langsung di halaman (gambar dapat diperbesar, audio/video/dokumen
 * disematkan) tanpa tombol Buka/Unduh agar siswa tidak perlu meninggalkan halaman ujian.
 */
function lampiranUjianHtml(l) {
  if (!l || !l.fileId) return '';
  var jenis = jenisFile(l);
  var id = encodeURIComponent(l.fileId);
  if (jenis === 'gambar') {
    return '<button type="button" class="lamp-img zoom" data-zoom="' + esc(l.fileId) + '" title="Ketuk untuk memperbesar"><img loading="lazy" alt="' + esc(l.namaFile) + '" src="https://drive.google.com/thumbnail?id=' + id + '&sz=w1600" onerror="this.parentNode.classList.add(\'gagal\')"></button>';
  }
  return '<div class="embed' + (jenis === 'audio' ? ' audio' : jenis === 'video' ? '' : ' dok') + '"><iframe src="https://drive.google.com/file/d/' + id + '/preview" allow="autoplay"></iframe></div>' +
    '<div class="muted small">' + IKON_FILE[jenis] + ' ' + esc(l.namaFile || 'Lampiran') + '</div>';
}

/**
 * Pasang tombol "Tambah file" yang mengunggah banyak file satu per satu.
 * selesai(meta, file) dipanggil untuk setiap file yang berhasil diunggah; opts.akhir([meta]) setelah semuanya selesai.
 */
function pasangUnggahBanyak(input, untuk, evaluasiId, selesai, opts) {
  opts = opts || {};
  input.onchange = function () {
    var daftar = Array.prototype.slice.call(input.files || []);
    input.value = '';
    if (!daftar.length) return;
    var label = opts.label;
    var asli = label ? label.innerHTML : '';
    var urut = Promise.resolve();
    var jadi = [];
    daftar.forEach(function (f, i) {
      urut = urut.then(function () {
        var awalan = 'Mengunggah ' + (daftar.length > 1 ? (i + 1) + '/' + daftar.length + ' ' : '');
        if (label) label.innerHTML = awalan + '…';
        var kabar = function (persen) { if (label) label.innerHTML = esc(awalan + persen + '%…'); };
        return unggahLampiran(f, untuk, evaluasiId, kabar).then(function (meta) { jadi.push(meta); return selesai(meta, f); }).catch(function (e) { toast(e.message, 'err'); });
      });
    });
    urut.then(function () { if (label) label.innerHTML = asli; if (opts.akhir && jadi.length) opts.akhir(jadi); });
  };
}

/** Simpan file buatan halaman ini ke perangkat. */
function unduhBerkas(f) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
/**
 * Aplikasi Android tidak dapat menyimpan file buatan halaman. File contoh juga tersedia sebagai berkas biasa di situs
 * (dibuat tools/build-pages.mjs) dan di sana diunduh lewat browser HP. false = bukan aplikasi Android.
 */
function unduhDariSitus(nama) {
  if (!window.NuraHP) return false;
  S.mengunduh = true; // halaman ini tidak ditinggalkan, jadi jangan tanyakan perubahan yang belum disimpan
  setTimeout(function () { S.mengunduh = false; }, 2000);
  location.href = nama;
  return true;
}

/* ---------------------------------------------------------------- Ikon */
var IKON = {
  home: '<path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  door: '<path d="M3 21h18M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><circle cx="15" cy="12" r="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  tutor: '<path d="M22 9 12 4 2 9l10 5 10-5z"/><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5M22 9v6"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  ext: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  unggah: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  kirim: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  hp: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 6v8M9 11l3 3 3-3M11 18h2"/>',
  bagikan: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/>',
};
function ikon(nama) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IKON[nama] || '') + '</svg>';
}
// Lambang Nura Education (LOGO_IKON & LOGO_PENUH dari Logo.js, dibuat oleh tools/buat-logo.mjs).
var LOGO = '<img src="' + LOGO_IKON + '" alt="" width="34" height="34">';

/* ---------------------------------------------------------------- Komponen */
function wadahToast() {
  var box = $('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    document.body.appendChild(box);
  }
  return box;
}
function toast(msg, tipe) {
  var box = wadahToast();
  var el = document.createElement('div');
  el.className = 'toast ' + (tipe || '');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(function () { el.remove(); }, tipe === 'err' ? 6000 : 3500);
}

function loadingHtml(teks) { return '<div class="loading"><div class="spinner"></div>' + esc(teks || 'Memuat…') + '</div>'; }
function kosongHtml(teks) { return '<div class="empty">' + esc(teks) + '</div>'; }
function alertHtml(teks, tipe) { return '<div class="alert ' + (tipe || 'info') + '">' + teks + '</div>'; }

/**
 * Tampilkan modal. opts: {judul, isi (html), lebar, tombol: [{teks, kelas, aksi(modal) → Promise|false}]}
 * Mengembalikan objek {el, tutup}.
 */
function modal(opts) {
  var wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML =
    '<div class="modal ' + (opts.lebar ? 'wide' : '') + '" role="dialog" aria-modal="true">' +
    '<div class="modal-head"><h2>' + esc(opts.judul) + '</h2><button class="btn ghost icon" data-tutup aria-label="Tutup">✕</button></div>' +
    '<div class="modal-body">' + (opts.isi || '') + '</div>' +
    (opts.tombol && opts.tombol.length ? '<div class="modal-foot"></div>' : '') +
    '</div>';
  document.body.appendChild(wrap);
  var m = { el: wrap, tutup: function () { wrap.remove(); } };
  $('[data-tutup]', wrap).onclick = m.tutup;
  wrap.addEventListener('mousedown', function (e) { if (e.target === wrap && !opts.wajib) m.tutup(); });
  var foot = $('.modal-foot', wrap);
  (opts.tombol || []).forEach(function (t) {
    var b = document.createElement('button');
    b.className = 'btn ' + (t.kelas || '');
    b.textContent = t.teks;
    b.onclick = function () {
      if (!t.aksi) return m.tutup();
      var hasil = t.aksi(m);
      if (hasil && typeof hasil.then === 'function') {
        b.disabled = true;
        var teks = b.textContent;
        b.textContent = 'Memproses…';
        hasil.then(function (r) { if (r !== false) m.tutup(); }, function (err) { toast(err.message, 'err'); }).then(function () {
          b.disabled = false;
          b.textContent = teks;
        });
      } else if (hasil !== false) m.tutup();
    };
    foot.appendChild(b);
  });
  var first = $('input, select, textarea', $('.modal-body', wrap));
  // Jangan merebut fokus bila pengguna sudah mengetuk/mengetik di kolom lain dalam modal.
  if (first) setTimeout(function () { if (!$('.modal-body', wrap).contains(document.activeElement)) first.focus(); }, 30);
  return m;
}

/** Jendela yang isinya masih diminta ke server: kerangkanya tampil saat itu juga. tampil(data) membuka jendela sebenarnya. */
function modalMenunggu(judul, janji, tampil) {
  var m = modal({ judul: judul, isi: loadingHtml(), lebar: true });
  return janji.then(function (d) {
    if (!m.el.parentNode) return; // ditutup sebelum isinya tiba
    m.tutup();
    tampil(d);
  }).catch(function (e) {
    m.tutup();
    if (e.kode !== 'AUTH' && e.kode !== 'GANTI_SANDI') toast(e.message, 'err');
  });
}

function konfirmasi(pesan, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    modal({
      judul: opts.judul || 'Konfirmasi',
      isi: '<div>' + pesan + '</div>',
      tombol: [
        { teks: 'Batal', kelas: 'out', aksi: function () { resolve(false); } },
        { teks: opts.ya || 'Ya, lanjutkan', kelas: opts.bahaya ? 'danger' : '', aksi: function () { resolve(true); } },
      ],
    });
  });
}

/** Jalankan aksi tombol dengan status memproses. */
function sibuk(btn, fn) {
  var teks = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = 'Memproses…';
  return Promise.resolve()
    .then(fn)
    .catch(function (e) {
      if (e && e.kode === 'VERSI') return infoServerLama(e.message);
      if (e && e.kode !== 'AUTH' && e.kode !== 'GANTI_SANDI') toast(e.message, 'err');
    })
    .then(function () {
      btn.disabled = false;
      btn.innerHTML = teks;
    });
}

function opsiHtml(list, terpilih, kosong) {
  return (kosong !== undefined ? '<option value="">' + esc(kosong) + '</option>' : '') +
    list.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === terpilih ? ' selected' : '') + '>' + esc(o.nama) + '</option>'; }).join('');
}

var STATUS_LABEL = {
  TERJADWAL: ['Terjadwal', 'b-info'], SELESAI: ['Selesai', 'b-ok'], BATAL: ['Dibatalkan', 'b-danger'], KONFLIK: ['Perlu ruang', 'b-warn'],
  TERBUKA: ['Terbuka', 'b-info'], BELUM_DIBUKA: ['Belum dibuka', ''], DITUTUP: ['Ditutup', 'b-danger'], DIKERJAKAN: ['Sedang dikerjakan', 'b-accent'],
  DIKUMPULKAN: ['Menunggu penilaian', 'b-warn'], DINILAI: ['Dinilai', 'b-ok'], BELUM: ['Belum mengumpulkan', ''],
  ANTRE: ['Antre', 'b-info'], MENGIRIM: ['Mengirim', 'b-accent'], TERKIRIM: ['Terkirim', 'b-ok'], GAGAL: ['Gagal', 'b-danger'],
  MENUNGGU: ['Menunggu konfirmasi', 'b-warn'], DIJADWALKAN: ['Dijadwalkan', 'b-info'], DITOLAK: ['Ditolak', 'b-danger'], DIBATALKAN: ['Dibatalkan', 'b-danger'],
};
function badgeStatus(s) {
  var x = STATUS_LABEL[s] || [s, ''];
  return '<span class="badge ' + x[1] + '">' + esc(x[0]) + '</span>';
}
var PERAN_LABEL = { ADMIN: 'Admin', TRAINER: 'Trainer', SISWA: 'Siswa' };

/* ---------------------------------------------------------------- Navigasi */
var NAV = {
  SISWA: [
    { r: 'beranda', t: 'Beranda', i: 'home' },
    { r: 'notifikasi', t: 'Notifikasi', i: 'bell' },
    { r: 'materi', t: 'Materi', i: 'book' },
    { r: 'evaluasi', t: 'Evaluasi', i: 'clip' },
    { r: 'nilai', t: 'Nilai Saya', i: 'chart' },
    { r: 'jadwal', t: 'Jadwal', i: 'cal' },
    { r: 'pts', t: 'Request PTS', i: 'tutor' },
  ],
  TRAINER: [
    { r: 'beranda', t: 'Beranda', i: 'home' },
    { r: 'notifikasi', t: 'Notifikasi', i: 'bell' },
    { r: 'materi', t: 'Materi', i: 'book' },
    { r: 'evaluasi', t: 'Evaluasi', i: 'clip' },
    { r: 'jadwal', t: 'Jadwal & Presensi', i: 'cal' },
    { r: 'rekap', t: 'Rekap Nilai', i: 'chart' },
  ],
  ADMIN: [
    { r: 'beranda', t: 'Beranda', i: 'home' },
    { r: 'notifikasi', t: 'Notifikasi', i: 'bell' },
    { g: 'Akademik' },
    { r: 'pengguna', t: 'Pengguna', i: 'users' },
    { r: 'kelas', t: 'Kelas', i: 'layers' },
    { r: 'ruang', t: 'Ruang', i: 'door' },
    { r: 'jadwal', t: 'Jadwal & Rotasi', i: 'cal' },
    { r: 'unggah-jadwal', t: 'Unggah Jadwal', i: 'unggah' },
    { r: 'pts', t: 'Request PTS', i: 'tutor' },
    { g: 'Pembelajaran' },
    { r: 'materi', t: 'Materi', i: 'book' },
    { r: 'evaluasi', t: 'Evaluasi', i: 'clip' },
    { r: 'rekap', t: 'Rekap Nilai', i: 'chart' },
    { g: 'Sistem' },
    { r: 'whatsapp', t: 'WhatsApp', i: 'chat' },
    { r: 'pengaturan', t: 'Pengaturan & Otomasi', i: 'gear' },
  ],
};

function hashDari(name, params) {
  var q = Object.keys(params || {}).filter(function (k) { return params[k] !== undefined && params[k] !== ''; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  return name + (q ? '?' + q : '');
}
function parseHash(h) {
  h = String(h || '').replace(/^#/, '');
  var parts = h.split('?');
  var params = {};
  (parts[1] || '').split('&').filter(Boolean).forEach(function (kv) {
    var x = kv.split('=');
    params[decodeURIComponent(x[0])] = decodeURIComponent(x[1] || '');
  });
  return { name: parts[0] || 'beranda', params: params };
}

/**
 * Penjaga perubahan belum disimpan: halaman penyunting mengisi S.jaga = function () { return adaPerubahan; }.
 * Pindah halaman lewat menu/tautan/tombol kembali menanyakan konfirmasi lebih dulu.
 */
function tanyaTinggalkan(lanjut) {
  var p = S.jagaPesan || {};
  konfirmasi(p.pesan || 'Perubahan yang belum disimpan akan hilang. Tinggalkan halaman ini?', { judul: p.judul || 'Perubahan belum disimpan', ya: p.ya || 'Tinggalkan', bahaya: true }).then(function (ya) {
    if (!ya) return;
    S.jaga = null;
    lanjut();
  });
}

/**
 * Tombol kembali/maju saat ada perubahan belum disimpan: tetap di penyunting (alamat dikembalikan),
 * tanyakan dulu; bila "Tinggalkan", buka halaman tujuan. Mengembalikan true bila navigasi ditahan.
 */
function jagaRiwayat(tujuan, dorong, ganti) {
  if (!(S.jaga && S.jaga())) return false;
  var kini = hashDari(S.route.name, S.route.params);
  try { dorong(kini); } catch (e) { /* riwayat tidak tersedia */ }
  tanyaTinggalkan(function () {
    try { ganti(tujuan); } catch (e) { /* riwayat tidak tersedia */ }
    S.route = parseHash(tujuan);
    renderView();
  });
  return true;
}
window.addEventListener('beforeunload', function (e) {
  var akun = S.akunBaru && !S.akunBaru.disimpan; // kata sandi awal yang belum disimpan admin (ViewsUnggah.js)
  if ((akun || (S.jaga && S.jaga())) && !S.mengunduh) { e.preventDefault(); e.returnValue = ''; }
});

function go(name, params, gantiRiwayat) {
  if (S.jaga && S.jaga()) return tanyaTinggalkan(function () { go(name, params, gantiRiwayat); });
  S.jaga = null;
  var h = hashDari(name, params);
  var sama = !!$('#view') && h === hashDari(S.route.name, S.route.params); // menu yang sedang terbuka ditekan lagi
  S.route = { name: name, params: params || {} };
  try {
    if (MODE_GAS) {
      if (google.script.history) google.script.history[gantiRiwayat ? 'replace' : 'push']({ h: h }, null, h);
    } else if (location.hash.replace(/^#/, '') !== h) {
      if (!gantiRiwayat) history.replaceState({ y: window.pageYOffset }, ''); // posisi baca, untuk tombol kembali
      history[gantiRiwayat ? 'replaceState' : 'pushState'](null, '', '#' + h);
    } else kabariHp();
  } catch (e) { /* tidak tersedia */ }
  if (muatRilisBaru(true)) return;
  gambarHalaman({ segar: sama });
}
/**
 * Aplikasi Android membaca sesi login setiap kali riwayat halaman berubah. Masuk lagi atau keluar dari akun tidak selalu
 * memindahkan halaman: tulis ulang alamat yang sama agar aplikasi langsung mengetahuinya (notifikasi didaftarkan atau
 * dihentikan saat itu juga, bukan setelah aplikasinya ditinggalkan).
 */
function kabariHp() {
  if (MODE_GAS || !window.NuraHP) return;
  try { history.replaceState(history.state, '', location.href); } catch (e) { /* tidak tersedia */ }
}

/* ---------------------------------------------------------------- Tata letak */
function renderShell() {
  var u = S.user;
  var nav = NAV[u.peran].map(function (n) {
    if (n.g) return '<div class="nav-title">' + esc(n.g) + '</div>';
    return '<a data-r="' + n.r + '">' + ikon(n.i) + '<span>' + esc(n.t) + '</span>' + (n.r === 'notifikasi' ? lencanaHtml() : '') + '</a>';
  }).join('');
  document.getElementById('app').innerHTML =
    '<div class="shell">' +
    '<aside class="sidebar" id="sidebar">' +
    '<div class="brand"><div class="brand-logo">' + LOGO + '</div><div><div class="brand-name" data-nama-lms>' + esc(S.info.nama) + '</div><div class="brand-sub">Learning System</div></div></div>' +
    '<nav class="nav">' + nav + '<div class="nav-title">Akun</div><a data-r="profil">' + ikon('user') + '<span>Profil Saya</span></a></nav>' +
    '<div class="side-foot"><div class="who"><b>' + esc(u.nama) + '</b><span>' + PERAN_LABEL[u.peran] + '</span></div>' +
    '<button class="btn ghost icon" id="btn-keluar" title="Keluar" aria-label="Keluar" style="color:#cbeee5">' + ikon('logout') + '</button></div>' +
    '</aside><div class="backdrop" id="backdrop"></div>' +
    '<div class="main"><div class="topbar"><div class="brand" style="padding:0"><div class="brand-logo">' + LOGO + '</div><div class="brand-name" data-nama-lms>' + esc(S.info.nama) + '</div></div>' +
    '<div class="topbar-aksi"><button class="btn ghost icon lonceng" id="btn-notif" aria-label="Notifikasi">' + ikon('bell') + lencanaHtml() + '</button>' +
    '<button class="btn ghost icon" id="btn-menu" aria-label="Menu">' + ikon('menu') + '</button></div></div>' +
    '<div class="content" id="view"></div></div></div>';
  $all('.nav a').forEach(function (a) {
    a.onclick = function () { tutupMenu(); go(a.dataset.r, {}); };
  });
  $('#btn-menu').onclick = function () { $('#sidebar').classList.add('open'); $('#backdrop').classList.add('open'); };
  $('#btn-notif').onclick = function () { tutupMenu(); go('notifikasi', {}); };
  mulaiNotif();
  $('#backdrop').onclick = tutupMenu;
  $('#btn-keluar').onclick = function () {
    konfirmasi('Keluar dari aplikasi?', { ya: 'Keluar' }).then(function (ya) {
      if (!ya) return;
      keluarAkun();
    });
  };
}
/** Halaman masuk tampil saat itu juga; sesi & langganan notifikasi di server diakhiri di latar belakang. */
function keluarAkun() {
  var token = S.token;
  var akhiri = function () {
    if (!token) return;
    kirimKeServer({ action: 'auth.logout', token: token, payload: {} }, { tetap: true }).catch(function () { /* sesi berakhir sendiri */ });
    token = '';
  };
  // Langganan notifikasi dilepas dulu selagi sesinya masih berlaku. LMS keburu ditutup? Sesinya diakhiri saat itu juga.
  window.addEventListener('pagehide', akhiri);
  var berlangganan = pushLs(PUSH_WEB.aktif);
  var lepas = pushMatikan();
  if (berlangganan) lepas.then(akhiri);
  else akhiri();
  simpanToken('');
  S.akunBaru = null;
  S.user = null;
  renderLogin();
}
function tutupMenu() {
  var sb = $('#sidebar');
  if (sb) sb.classList.remove('open');
  var bd = $('#backdrop');
  if (bd) bd.classList.remove('open');
}

/*
 * Bagian aplikasi. Halaman masuk & semua halaman siswa ada di bagian inti; halaman staf diunduh setelah masuk sebagai
 * trainer/admin, dan pembaca soal baru diunduh saat penyunting evaluasi dibuka (susunannya di tools/halaman.mjs).
 * NURA_ASET = alamat tiap bagian; di simulasi satu berkas semuanya sudah ada di dalam halaman.
 */
var BAGIAN_DIMUAT = {};
function bagianUntuk(peran, nama) {
  var b = peran === 'ADMIN' ? ['trainer', 'admin'] : peran === 'TRAINER' ? ['trainer'] : [];
  if (nama === 'evaluasi-edit' && peran !== 'SISWA') return b.concat('soal');
  return nama === 'unggah-jadwal' && peran === 'ADMIN' ? b.concat('jadwal') : b;
}
function bagianSiap(nama) {
  return !(window.NURA_ASET && window.NURA_ASET[nama]) || !!(BAGIAN_DIMUAT[nama] && BAGIAN_DIMUAT[nama].siap);
}
function muatBagian(nama) {
  if (bagianSiap(nama)) return Promise.resolve();
  if (BAGIAN_DIMUAT[nama]) return BAGIAN_DIMUAT[nama].janji;
  var b = BAGIAN_DIMUAT[nama] = { siap: false, janji: null };
  b.janji = new Promise(function (ok, gagal) {
    var s = document.createElement('script');
    s.src = window.NURA_ASET[nama];
    s.async = false; // dijalankan sesuai urutan
    s.onload = function () { b.siap = true; ok(); };
    s.onerror = function () {
      delete BAGIAN_DIMUAT[nama];
      s.parentNode.removeChild(s);
      var e = new Error('sebagian aplikasi belum terunduh. Periksa koneksi internet');
      e.kode = 'BAGIAN';
      gagal(e);
    };
    document.head.appendChild(s);
  });
  return b.janji;
}

/* ---------------------------------------------------------------- Menggambar halaman */
/*
 * Halaman yang datanya sudah ada di perangkat tampil seketika, lalu dicocokkan dengan server di latar belakang; halaman
 * yang belum pernah dibuka menampilkan kerangkanya sampai jawaban server tiba. Setiap halaman di VIEWS menyatakan:
 *   baca(params)          data yang dibutuhkannya: [[aksi, isi], …], persis seperti yang diminta render()
 *   sesudah(params, aksi) data halaman yang tampil setelah `aksi` disimpan dari halaman ini (bawaan: baca(params))
 *   penyunting            true (atau fungsi(params)) = formulir yang sedang diisi tidak pernah ditawari data baru
 *   tanpaSiap             true = tidak diambil lebih dulu oleh siapkanMenu
 *   render(el, params)    menggambar isi halaman
 */
var HALAMAN = { minta: [], teks: [], waktu: 0, token: 0, siap: false, cocok: false, disentuh: false, tunda: 0 };
var JARI = { turun: false, diisi: false, pernah: false }; // sentuhan & isian pengguna di seluruh aplikasi

function viewUntuk(nama) { return VIEWS[S.user.peran + ':' + nama] || VIEWS[nama]; }

/** Gambar ulang halaman yang terbuka (setelah menyimpan, berganti saringan, dsb.). */
function renderView() { gambarHalaman({}); }

/** opsi: segar = cocokkan walaupun datanya baru saja diambil; diam = ganti isi tanpa mengubah posisi baca; gulir = posisi baca. */
function gambarHalaman(opsi) {
  S.jaga = null;
  S.jagaPesan = null;
  // Halaman dapat memasang S.bersihkan (mis. layar ujian: hentikan timer, keluar dari mode layar ujian).
  if (S.bersihkan) {
    var b = S.bersihkan;
    S.bersihkan = null;
    try { b(); } catch (e) { /* abaikan */ }
  }
  if (!S.user) return renderLogin();
  if (!$('#view')) renderShell();
  cekNotif(false);
  var name = S.route.name;
  var kurang = bagianUntuk(S.user.peran, name).filter(function (x) { return !bagianSiap(x); });
  if (kurang.length) return tungguBagian(kurang, opsi);
  var view = viewUntuk(name);
  if (!view) {
    name = 'beranda';
    view = viewUntuk(name);
    S.route = { name: name, params: {} };
  }
  $all('.nav a').forEach(function (a) {
    var aktif = a.dataset.r === name || (!!view.induk && a.dataset.r === view.induk);
    a.classList.toggle('active', aktif);
  });
  var params = S.route.params || {};
  var minta = (view.baca && view.baca(params)) || [];
  var sajian = siapkanSajian(minta);
  var gulir = opsi.diam ? window.pageYOffset : opsi.gulir || 0;
  // Setiap render memakai wadah baru: bila pengguna berpindah halaman sebelum data selesai dimuat,
  // respons lama hanya mengisi wadah yang sudah dilepas dan tidak menimpa halaman baru.
  var wadah = $('#view');
  var el = document.createElement('div');
  var serverLama = bannerServerLama();
  wadah.innerHTML = serverLama + bannerPerbaruiApk();
  if ($('[data-cara-server]', wadah)) $('[data-cara-server]', wadah).onclick = function () { infoServerLama(''); };
  if (serverLama && wadah.firstChild) wadah.firstChild.id = 'banner-server';
  if ($('[data-tutup-apk]', wadah)) {
    $('[data-tutup-apk]', wadah).onclick = function () {
      BANNER_APK.tutup = true;
      var x = $('#banner-apk');
      if (x) x.parentNode.removeChild(x);
    };
  }
  wadah.appendChild(el);
  if (!sajian) el.innerHTML = kerangkaHtml();
  if (!opsi.diam) window.scrollTo(0, 0);
  JARI.diisi = false;
  clearTimeout(HALAMAN.tunda);
  var token = Math.random();
  S.renderToken = token;
  var h = HALAMAN = {
    // Hanya halaman yang seluruh datanya boleh disimpan yang dicocokkan sendiri (bukan ujian atau pemantauan).
    minta: minta.every(function (x) { return AKSI_BACA[x[0]]; }) ? minta : [],
    teks: [], waktu: Date.now(), token: token, siap: false, cocok: false, disentuh: false, tunda: 0,
    penyunting: typeof view.penyunting === 'function' ? view.penyunting(params) : !!view.penyunting,
  };
  Promise.resolve()
    .then(function () { return view.render(el, params); })
    .then(function () {
      lepasSajian(sajian);
      if (S.renderToken !== token) return;
      pasangBannerNotif();
      if (gulir) window.scrollTo(0, gulir);
      h.siap = true;
      h.teks = h.minta.map(function (x) {
        var k = kunciBaca(x[0], x[1]);
        var ada = (sajian && sajian[k]) || DATA.isi[k];
        if (ada) h.waktu = Math.min(h.waktu, ada.t);
        return ada ? ada.s : null;
      });
      if (opsi.diam) return;
      if (sajian) segarkanHalaman(opsi.segar ? 0 : SEGAR_MS);
      jadwalkanMenu();
    })
    .catch(function (e) {
      lepasSajian(sajian);
      if (S.renderToken !== token) return;
      if (e && (e.kode === 'AUTH' || e.kode === 'GANTI_SANDI')) return;
      el.innerHTML = alertHtml('Gagal memuat halaman: ' + esc(e.message) + ' <button class="linkbtn" id="ulang">Coba lagi</button>', 'err');
      $('#ulang', el).onclick = renderView;
    });
}
/** Bentuk halaman selama datanya diambil: judul, kartu, dan daftar yang belum terisi. */
function kerangkaHtml() {
  var garis = function (lebar) { return '<i style="width:' + lebar + '%"></i>'; };
  var baris = '<li><b></b><span>' + garis(62) + garis(38) + '</span></li>';
  return '<div class="loading kerangka" role="status" aria-label="Memuat halaman">' +
    '<div class="k-judul">' + garis(38) + garis(56) + '</div>' +
    '<ul class="card">' + baris + baris + baris + baris + '</ul></div>';
}

/** Tanyakan isi halaman yang tampil ke server bila umurnya sudah `umur` milidetik; tampilan berubah hanya bila isinya berubah. */
function segarkanHalaman(umur) {
  var h = HALAMAN;
  if (MODE_GAS || !S.user || !h.minta.length || !h.siap || h.cocok || h.token !== S.renderToken || Date.now() - h.waktu < umur) return;
  h.cocok = true;
  Promise.all(h.minta.map(function (x) { return mintaTeks(x[0], x[1]); })).then(function (teks) {
    h.cocok = false;
    h.waktu = Date.now();
    if (h.token !== S.renderToken) return;
    infoLuring(h, null);
    if (teks.some(function (t, i) { return t !== h.teks[i]; })) perbaruiHalaman(h);
  }, function (e) {
    h.cocok = false;
    if (h.token === S.renderToken && e.kode === 'JALUR') infoLuring(h, e);
  });
}
/** Isi halaman ini berubah di server: langsung diganti bila halamannya belum disentuh, selain itu ditawarkan lewat tombol. */
function perbaruiHalaman(h) {
  clearTimeout(h.tunda);
  if (h.token !== S.renderToken) return;
  if (JARI.turun || $('.modal-wrap')) { // jangan mengganti isi di bawah jari atau di balik jendela yang terbuka
    h.tunda = setTimeout(function () { perbaruiHalaman(h); }, 400);
    return;
  }
  if (!h.disentuh && window.pageYOffset < 80) return gambarHalaman({ diam: true });
  if (h.penyunting || $('#data-baru')) return;
  var b = document.createElement('button');
  b.type = 'button';
  b.id = 'data-baru';
  b.className = 'btn data-baru';
  b.innerHTML = ikon('refresh') + 'Ada data baru';
  b.onclick = renderView;
  $('#view').appendChild(b);
}
/** Server tidak terjangkau: data terakhir tetap tampil dengan keterangan waktunya. */
function infoLuring(h, galat) {
  var lama = $('#info-luring');
  if (lama) lama.parentNode.removeChild(lama);
  if (!galat) return;
  var d = document.createElement('div');
  d.id = 'info-luring';
  d.className = 'alert warn';
  d.innerHTML = '<b>' + (navigator.onLine === false ? 'Tidak ada koneksi internet.' : 'Server belum dapat dihubungi.') + '</b> Yang tampil adalah data terakhir (' +
    fmtWaktu(new Date(h.waktu).toISOString()) + '). <button type="button" class="linkbtn">Coba lagi</button>';
  $('button', d).onclick = function () { infoLuring(h, null); segarkanHalaman(0); };
  $('#view').insertBefore(d, $('#view').firstChild);
}

/** Halaman yang dibuka memakai bagian aplikasi yang belum diunduh: tampilkan kerangkanya, lalu lanjutkan. */
function tungguBagian(kurang, opsi) {
  var name = S.route.name;
  $all('.nav a').forEach(function (a) { a.classList.toggle('active', a.dataset.r === name); });
  var wadah = $('#view');
  wadah.innerHTML = kerangkaHtml();
  window.scrollTo(0, 0);
  var token = Math.random();
  S.renderToken = token;
  Promise.all(kurang.map(muatBagian)).then(function () {
    if (S.renderToken === token) gambarHalaman(opsi);
  }, function (e) {
    if (S.renderToken !== token) return;
    RILIS.kurang = true; // mungkin sudah ada rilis baru dan berkas rilis ini tidak ada lagi: periksa
    periksaRilis(0);
    wadah.innerHTML = alertHtml('Gagal memuat halaman: ' + esc(e.message) + '. <button class="linkbtn" id="ulang">Coba lagi</button>', 'err');
    $('#ulang', wadah).onclick = renderView;
  });
}
/** Unduh bagian aplikasi yang mungkin segera dipakai ke simpanan browser, tanpa menjalankannya. */
function siapkanBagian(nama) {
  if (bagianSiap(nama) || BAGIAN_DIMUAT[nama] || BAGIAN_DIMUAT['siap:' + nama] || hematData()) return;
  BAGIAN_DIMUAT['siap:' + nama] = true;
  setTimeout(function () { fetch(window.NURA_ASET[nama]).catch(function () { delete BAGIAN_DIMUAT['siap:' + nama]; }); }, 1500);
}

function tandaiSentuhan(e) {
  var v = $('#view');
  JARI.pernah = true;
  if (e.type === 'input' || e.type === 'change') JARI.diisi = true;
  if (v && v.contains(e.target)) HALAMAN.disentuh = true;
}
['click', 'input', 'change', 'keydown'].forEach(function (j) { document.addEventListener(j, tandaiSentuhan, true); });
['pointerdown', 'touchstart'].forEach(function (j) {
  document.addEventListener(j, function () { JARI.turun = JARI.pernah = true; }, { capture: true, passive: true });
});
['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach(function (j) {
  document.addEventListener(j, function () { setTimeout(function () { JARI.turun = false; }, 350); }, { capture: true, passive: true });
});

/* ---------------------------------------------------------------- Rilis baru */
/*
 * Service worker (sw.js) menyimpan aplikasi di perangkat dan mengunduh rilis baru di latar belakang setiap kali LMS dibuka.
 * Setelah rilis itu siap, halaman ini memuat ulang dirinya dari simpanan pada saat yang tidak mengganggu: ketika baru dibuka
 * dan belum disentuh, ketika tidak sedang dilihat, atau ketika pengguna berpindah halaman.
 */
var RILIS = { baru: '', reg: null, periksa: 0, buka: Date.now(), kurang: false };
function daftarkanRilis() {
  if (MODE_GAS || !window.NURA_RILIS || !navigator.serviceWorker) return;
  navigator.serviceWorker.register('sw.js').then(function (reg) {
    RILIS.reg = reg;
    RILIS.periksa = Date.now();
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ nura: 'rilis?' });
  }).catch(function () { /* mis. mode penyamaran: aplikasi tetap berjalan tanpa simpanan */ });
}
/** Tanyakan rilis baru bila pemeriksaan terakhir sudah `umur` milidetik yang lalu (aplikasi dapat terbuka berhari-hari). */
function periksaRilis(umur) {
  if (!RILIS.reg || Date.now() - RILIS.periksa < umur) return;
  RILIS.periksa = Date.now();
  RILIS.reg.update().catch(function () { /* sedang luring */ });
}
function rilisTiba(rilis) {
  if (!window.NURA_RILIS || !rilis || rilis === window.NURA_RILIS) return;
  RILIS.baru = rilis;
  if (RILIS.kurang || document.hidden || (Date.now() - RILIS.buka < 10000 && !JARI.pernah)) muatRilisBaru(RILIS.kurang);
}
/** Muat ulang ke rilis baru bila aman. pindah = pengguna memang sedang berpindah halaman. Paling banyak sekali per rilis. */
function muatRilisBaru(pindah) {
  if (!RILIS.baru || DATA.tulis || S.fileImpor || S.akunBaru || (S.jaga && S.jaga()) || document.body.classList.contains('mode-ujian')) return false;
  if (!pindah && (JARI.diisi || $('.modal-wrap'))) return false;
  try {
    if (sessionStorage.getItem('nura_rilis') === RILIS.baru) return false;
    sessionStorage.setItem('nura_rilis', RILIS.baru);
  } catch (e) {
    return false;
  }
  location.reload();
  return true;
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) return muatRilisBaru(false);
  segarkanHalaman(60000);
  periksaRilis(30 * 60000);
});
window.addEventListener('online', function () { segarkanHalaman($('#info-luring') ? 0 : 60000); });

function pageHead(judul, deskripsi, aksiHtml) {
  return '<div class="page-head"><div><h1>' + esc(judul) + '</h1>' + (deskripsi ? '<p class="muted">' + deskripsi + '</p>' : '') + '</div>' +
    (aksiHtml ? '<div class="actions">' + aksiHtml + '</div>' : '') + '</div>';
}

/* ---------------------------------------------------------------- Login & akun */
/** Kepala halaman login: logo lengkap, judul, dan keterangan — rata tengah di atas formulir. */
function kepalaLogin(judul, keterangan) {
  return '<div class="login-head"><img class="login-logo" src="' + LOGO_PENUH + '" alt="Nura Education" width="150" height="155">' +
    '<h1>' + esc(judul) + '</h1><p class="muted">' + esc(keterangan) + '</p></div>';
}
/**
 * Tombol aplikasi di halaman masuk (hanya versi GitHub Pages, tidak di dalam aplikasi itu sendiri):
 * - HP Android: "Unduh aplikasi Android" bila alamat APK diatur (diisi otomatis dari rilis terbaru).
 * - iPhone/iPad: "Unduh aplikasi iPhone" bila alamat App Store/TestFlight diatur; bila belum, "Pasang di iPhone"
 *   dengan panduan "Tambahkan ke Layar Utama" (gratis, tanpa App Store).
 */
function perangkat() {
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPadOS menyamar sebagai Mac
  var layarPenuh = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  return {
    android: /Android/i.test(ua) && !/NuraLMS-Android/.test(ua),
    ios: ios && !/NuraLMS-iOS/.test(ua) && !layarPenuh,
  };
}
function tombolAplikasi() {
  var cfg = window.NURA_CONFIG || {};
  var p = perangkat();
  if (MODE_GAS) return '';
  if (p.android && cfg.apkUrl) {
    return '<div class="unduh-aplikasi"><a class="btn out" href="' + esc(cfg.apkUrl) + '" rel="noopener">' + ikon('hp') + 'Unduh aplikasi Android</a>' +
      '<p class="muted small">Gratis, ±0,2 MB. Bila diminta, izinkan pemasangan dari sumber ini.</p></div>';
  }
  if (p.ios && cfg.iosUrl) {
    return '<div class="unduh-aplikasi"><a class="btn out" href="' + esc(cfg.iosUrl) + '" rel="noopener">' + ikon('hp') + 'Unduh aplikasi iPhone</a>' +
      '<p class="muted small">Gratis dari ' + (/testflight\.apple\.com/.test(cfg.iosUrl) ? 'TestFlight' : 'App Store') + '.</p></div>';
  }
  if (p.ios) {
    return '<div class="unduh-aplikasi"><button type="button" class="btn out" id="pasang-iphone">' + ikon('hp') + 'Pasang di iPhone</button>' +
      '<p class="muted small">Gratis, tanpa App Store: tambahkan Nura LMS ke layar utama.</p></div>';
  }
  return '';
}
function panduanPasangIphone() {
  var langkah = [
    'Ketuk tombol <b>Bagikan</b> <span class="ikon-sebaris">' + ikon('bagikan') + '</span> di Safari. Di iOS 26, ketuk <b>•••</b> lebih dulu, lalu <b>Bagikan</b>.',
    'Gulir ke bawah, lalu pilih <b>Tambahkan ke Layar Utama</b>. Bila ada pilihan <b>Buka sebagai Apl Web</b>, biarkan aktif.',
    'Ketuk <b>Tambah</b>. Ikon <b>Nura LMS</b> muncul di layar utama. Selanjutnya buka LMS dari ikon itu: tampil layar penuh seperti aplikasi.',
  ];
  modal({
    judul: 'Pasang Nura LMS di iPhone',
    isi: '<ol class="langkah-pasang">' + langkah.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ol>' +
      '<p class="muted small">Login cukup sekali di ikon tersebut. Di Chrome iPhone, tombol Bagikan ada di bilah alamat.</p>',
    tombol: [{ teks: 'Mengerti' }],
  });
}

/** Dibawa pulang bersama jawaban login: "beranda" = data beranda sesuai peran yang baru diketahui server saat itu. */
var DATA_BERANDA = [['beranda', {}], ['notif.ringkas', {}]];

function renderLogin(pesan) {
  document.getElementById('app').innerHTML =
    '<div class="login-wrap"><div class="login-side"><div class="brand" style="padding:0"><div class="brand-logo">' + LOGO + '</div><div><div class="brand-name" data-nama-lms>' + esc(S.info.nama) + '</div><div class="brand-sub">Learning System</div></div></div>' +
    '<div><h2>Belajar kapan saja, di mana saja.</h2><p style="margin-top:12px;color:#a7e3d3">Akses materi, kerjakan evaluasi, dan pantau jadwal pertemuan dalam satu aplikasi.</p></div>' +
    '<p class="small" style="color:#7ddcc3">© ' + new Date().getFullYear() + ' <span data-nama-lms>' + esc(S.info.nama) + '</span></p></div>' +
    '<div class="login-form"><div class="box">' + kepalaLogin('Masuk', 'Gunakan username dan kata sandi dari admin.') +
    '<div id="login-msg">' + (pesan ? alertHtml(esc(pesan), 'warn') : '') + '</div>' +
    '<form class="form" id="form-login" autocomplete="on">' +
    '<label class="field"><span>Username</span><input class="input" name="username" id="username" autocomplete="username" required autocapitalize="none"></label>' +
    '<label class="field"><span>Kata sandi</span><input class="input" type="password" name="sandi" id="sandi" autocomplete="current-password" required></label>' +
    '<button class="btn" type="submit">Masuk</button></form>' +
    '<p class="muted small login-kaki">Lupa kata sandi? Hubungi admin untuk mengatur ulang.</p>' + tombolAplikasi() + '</div></div></div>';
  if ($('#pasang-iphone')) $('#pasang-iphone').onclick = panduanPasangIphone;
  var form = $('#form-login');
  form.onsubmit = function (e) {
    e.preventDefault();
    var btn = $('button[type=submit]', form);
    sibuk(btn, function () {
      return rpc('auth.login', bacaForm(form), { lalu: DATA_BERANDA }).then(function (res) {
        simpanToken(res.token);
        akunSiap(res.user);
        if (S.user.wajibGantiSandi) return renderGantiSandiWajib();
        $('#app').innerHTML = '';
        go('beranda', {});
      }).catch(function (err) {
        $('#login-msg').innerHTML = alertHtml(esc(err.message), 'err');
      });
    });
  };
  $('#username').focus();
  kabariHp();
}

function formGantiSandiHtml() {
  return '<form class="form" id="form-sandi">' +
    '<label class="field"><span>Kata sandi saat ini</span><input class="input" type="password" name="sandiLama" autocomplete="current-password" required></label>' +
    '<label class="field"><span>Kata sandi baru</span><input class="input" type="password" name="sandiBaru" autocomplete="new-password" minlength="6" required><small>Minimal 6 karakter.</small></label>' +
    '<label class="field"><span>Ulangi kata sandi baru</span><input class="input" type="password" name="konfirmasi" autocomplete="new-password" minlength="6" required></label>' +
    '<div><button class="btn" type="submit">Simpan kata sandi</button></div></form>';
}
function pasangFormSandi(form, selesai, lalu) {
  form.onsubmit = function (e) {
    e.preventDefault();
    sibuk($('button[type=submit]', form), function () {
      return rpc('auth.gantiSandi', bacaForm(form), { lalu: lalu || [] }).then(function (res) {
        akunSiap(res.user);
        toast('Kata sandi berhasil diubah.', 'ok');
        selesai();
      });
    });
  };
}

function renderGantiSandiWajib() {
  document.getElementById('app').innerHTML =
    '<div class="login-form" style="min-height:100vh"><div class="box">' +
    kepalaLogin('Buat kata sandi baru', 'Demi keamanan, ganti kata sandi awal dari admin sebelum melanjutkan.') +
    formGantiSandiHtml() + '<p class="login-kaki"><button class="linkbtn" id="keluar">Keluar</button></p></div></div>';
  pasangFormSandi($('#form-sandi'), function () { $('#app').innerHTML = ''; go('beranda', {}); }, DATA_BERANDA);
  $('#keluar').onclick = keluarAkun;
}

VIEWS.profil = {
  render: function (el) {
    var u = S.user;
    el.innerHTML = pageHead('Profil Saya', 'Kelola informasi akun dan kata sandi.') +
      '<div class="grid g2"><div class="card"><div class="card-head"><h2>Informasi akun</h2></div><div class="card-body">' +
      '<form class="form" id="form-profil"><div class="row"><label class="field"><span>Nama</span><input class="input" value="' + esc(u.nama) + '" disabled></label>' +
      '<label class="field"><span>Username</span><input class="input" value="' + esc(u.username) + '" disabled></label></div>' +
      '<label class="field"><span>Peran</span><input class="input" value="' + PERAN_LABEL[u.peran] + '" disabled></label>' +
      '<label class="field"><span>Nomor telepon / WhatsApp</span><input class="input" name="telepon" value="' + esc(u.telepon) + '" maxlength="30"></label>' +
      '<div><button class="btn" type="submit">Simpan</button></div><p class="muted small">Nama dan username hanya dapat diubah oleh admin.</p></form></div></div>' +
      '<div class="card"><div class="card-head"><h2>Ganti kata sandi</h2></div><div class="card-body">' + formGantiSandiHtml() + '</div></div></div>';
    var fp = $('#form-profil', el);
    fp.onsubmit = function (e) {
      e.preventDefault();
      sibuk($('button[type=submit]', fp), function () {
        return rpc('profil.simpan', bacaForm(fp)).then(function (r) { akunSiap(r.user); toast('Profil disimpan.', 'ok'); });
      });
    };
    var fs = $('#form-sandi', el);
    pasangFormSandi(fs, function () { fs.reset(); });
  },
};

/* ---------------------------------------------------------------- Notifikasi */
/*
 * Notifikasi baru tiba lewat push (service worker di bawah, atau aplikasi Android) dan langsung tampil di halaman ini
 * lewat notifTiba(). Sebagai cadangan, halaman yang terlihat juga bertanya ke server secara berkala dan setiap
 * berpindah halaman. Notifikasi yang baru masuk saat aplikasi terbuka tampil sebagai kotak kecil yang dapat diketuk.
 */
var NOTIF = { baru: 0, terakhir: '', contoh: null, sudah: false, sibuk: false, ulang: false, waktuCek: 0, timer: 0, uid: '', tidakAda: false };
var NOTIF_JEDA_MS = 30000; // tanpa push: pesan baru terlihat paling lambat 30 detik kemudian
var NOTIF_JEDA_JARANG_MS = 90000; // push aktif di perangkat ini, atau sedang ujian CBT (server ramai)
var NOTIF_JEDA_MIN_MS = 20000;
var NOTIF_JEDA_LATAR_MS = 180000; // saat halaman di latar belakang (hanya bila notifikasi perangkat diizinkan)
var NOTIF_IKON = { PESAN: '📢', JADWAL: '🗓️', PENGINGAT: '⏰', PTS: '🎓', MATERI: '📚', NILAI: '🏆', SISTEM: '🔔' };
var NOTIF_TAUTAN = { jadwal: 'Lihat jadwal', materi: 'Buka materi', evaluasi: 'Buka evaluasi', nilai: 'Lihat nilai', pts: 'Buka Request PTS' };

function lencanaHtml() { return '<span class="lencana" data-notif-lencana hidden></span>'; }

function aturLencanaNotif(n) {
  NOTIF.baru = n;
  if (!n) NOTIF.contoh = null;
  $all('[data-notif-lencana]').forEach(function (b) {
    b.hidden = !n;
    b.textContent = n > 99 ? '99+' : String(n);
  });
  var tombol = $('#btn-notif');
  if (tombol) tombol.setAttribute('aria-label', n ? 'Notifikasi, ' + n + ' baru' : 'Notifikasi');
  if (S.info) document.title = (n ? '(' + n + ') ' : '') + S.info.nama + ' — LMS';
  pasangBannerNotif();
  lencanaIkonAplikasi(n);
}
/** Angka di ikon aplikasi (LMS di Layar Utama iPhone/iPad, aplikasi web terpasang di komputer/Android). */
function lencanaIkonAplikasi(n) {
  // Service worker melanjutkan hitungannya dari angka ini saat push berikutnya tiba.
  if (S.user && pushLs(PUSH_WEB.aktif) === S.user.id) pushSimpanIdb({ lencana: n }).catch(function () {});
  if (MODE_GAS || !navigator.setAppBadge) return;
  try {
    var p = n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge();
    if (p && p.catch) p.catch(function () {});
  } catch (e) { /* tidak didukung */ }
}

/** Dipanggil setiap kali kerangka aplikasi dibuat (setelah masuk). */
function mulaiNotif() {
  NOTIF.baru = 0;
  NOTIF.terakhir = '';
  NOTIF.contoh = null;
  NOTIF.sudah = false;
  NOTIF.waktuCek = 0;
  NOTIF.uid = S.user ? S.user.id : '';
  pushSegarkan();
  if (NOTIF.timer) return;
  NOTIF.timer = setInterval(function () { if (Date.now() - NOTIF.waktuCek >= jedaNotif() - 1000) cekNotif(false); }, 10000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) cekNotif(false); });
}

/** Jarak pemeriksaan berkala. Dengan push, pesan baru tiba sendiri: cukup sesekali untuk berjaga-jaga. */
function jedaNotif() {
  var hp = window.NuraHP;
  var push = hp && hp.notifikasi ? hp.push === 'aktif' : izinNotifPerangkat() === 'granted' && !!S.user && pushLs(PUSH_WEB.aktif) === S.user.id;
  return push || document.body.classList.contains('mode-ujian') ? NOTIF_JEDA_JARANG_MS : NOTIF_JEDA_MS;
}

/** Tampilan GitHub Pages bisa lebih baru dari kode Apps Script: server < 1.6 belum mengenal notifikasi. */
function serverTanpaNotif(e) {
  return !!e && (e.kode === 'VERSI' || /Aksi tidak dikenal/.test(String(e.message || '')));
}

function cekNotif(paksa) {
  if (!S.user || S.user.wajibGantiSandi || NOTIF.tidakAda || !$('#view')) return;
  if (NOTIF.sibuk) {
    if (paksa) NOTIF.ulang = true; // jawaban yang sedang ditunggu mungkin belum memuat pesan terbaru
    return;
  }
  var latar = document.hidden;
  if (!paksa) {
    if (latar && izinNotifPerangkat() !== 'granted') return;
    if (Date.now() - NOTIF.waktuCek < (latar ? NOTIF_JEDA_LATAR_MS : NOTIF_JEDA_MIN_MS)) return;
  }
  NOTIF.sibuk = true;
  NOTIF.waktuCek = Date.now();
  var uid = S.user.id;
  var pertama = !NOTIF.sudah;
  rpc('notif.ringkas', NOTIF.terakhir ? { sejak: NOTIF.terakhir } : {}, { diam: true }).then(function (r) {
    if (!S.user || S.user.id !== uid || NOTIF.uid !== uid) return;
    NOTIF.sudah = true;
    if (r.terakhir && r.terakhir > NOTIF.terakhir) {
      NOTIF.terakhir = r.terakhir;
      pushSejakIdb(r.terakhir);
    }
    if (r.item.length) NOTIF.contoh = r.item[0];
    aturLencanaNotif(r.baru);
    if (pertama || !r.item.length) return;
    // Yang sudah tiba lewat push tidak dibunyikan atau ditampilkan dua kali.
    munculkanNotif(r.item.filter(function (n) { return !PUSH_WEB.dariPush[n.id]; }));
    // Kabar baru biasanya berarti isi menu lain juga berubah (materi, jadwal, nilai, …).
    DATA.usang = Date.now();
    jadwalkanMenu();
    if (S.route.name === 'notifikasi' && (!S.route.params.tab || S.route.params.tab === 'masuk')) perbaruiKotakMasuk();
    else segarkanHalaman(0);
  }).catch(function (e) {
    if (serverTanpaNotif(e)) NOTIF.tidakAda = true; // jangan bertanya terus sampai halaman dimuat ulang
    /* galat lain: coba lagi pada pemeriksaan berikutnya */
  }).then(function () {
    NOTIF.sibuk = false;
    if (!NOTIF.ulang) return;
    NOTIF.ulang = false;
    cekNotif(true);
  });
}

/** Kotak masuk sedang dibuka: pesan baru langsung masuk ke daftarnya tanpa mengubah posisi baca. */
function perbaruiKotakMasuk() {
  var token = S.renderToken;
  mintaTeks('notif.daftar', {}, 'diam').then(function () {
    if (token === S.renderToken) gambarHalaman({ diam: true });
  }).catch(function () { /* tampil saat halaman dibuka lagi */ });
}

/** Bunyikan & tampilkan notifikasi baru di halaman ini (atau sebagai notifikasi sistem bila halaman tidak terlihat). */
function munculkanNotif(item) {
  if (!item.length) return;
  // Di latar belakang dengan izin notifikasi perangkat, bunyi berasal dari notifikasi sistem itu sendiri.
  if (document.hidden && izinNotifPerangkat() === 'granted') item.slice(0, 3).forEach(tampilkanNotifPerangkat);
  else bunyikanNotif(jenisBunyi(item));
  if (S.route.name !== 'notifikasi') item.slice(0, 2).forEach(toastNotif);
}

/**
 * Notifikasi baru tiba lewat push untuk pengguna uid: lencana & pita Beranda berubah saat itu juga, lalu daftar
 * dicocokkan dengan server. tampil = belum dimunculkan sebagai notifikasi perangkat, jadi halaman ini yang memunculkannya.
 * Dipanggil service worker (pesan "push") dan aplikasi Android yang sedang terbuka.
 */
function notifTiba(item, uid, tampil) {
  if (!S.user || !$('#view') || (uid && uid !== S.user.id)) return;
  var segar = (item || []).filter(function (n) { return n && n.id && !PUSH_WEB.dariPush[n.id]; });
  segar.forEach(function (n) { PUSH_WEB.dariPush[n.id] = 1; });
  if (segar.length) {
    NOTIF.contoh = segar[0];
    aturLencanaNotif(NOTIF.baru + segar.length);
    if (tampil) munculkanNotif(segar);
  }
  cekNotif(true);
}

function toastNotif(n) {
  var el = document.createElement('button');
  el.type = 'button';
  el.className = 'toast notif';
  el.innerHTML = '<b>' + (NOTIF_IKON[n.jenis] || '🔔') + ' ' + esc(n.judul) + '</b><span>' + esc(String(n.pesan || '').replace(/\s+/g, ' ').slice(0, 110)) + '</span>';
  el.onclick = function () { el.remove(); go('notifikasi', {}); };
  wadahToast().appendChild(el);
  setTimeout(function () { el.remove(); }, 10000);
}

/*
 * Notifikasi perangkat (browser & aplikasi yang dipasang dari GitHub Pages): selama LMS terbuka tetapi tidak sedang
 * dilihat (tab lain / latar belakang), notifikasi baru juga muncul sebagai notifikasi sistem. Aplikasi Android memakai
 * notifikasinya sendiri (window.NuraHP); tampilan dari script.google.com tidak dapat meminta izin ini.
 */
function notifPerangkatDidukung() {
  return !MODE_GAS && 'Notification' in window && !!window.isSecureContext && !(window.NuraHP && window.NuraHP.notifikasi);
}
function izinNotifPerangkat() {
  try {
    return notifPerangkatDidukung() ? Notification.permission : 'unsupported';
  } catch (e) {
    return 'unsupported';
  }
}
function tampilkanNotifPerangkat(n) {
  if (izinNotifPerangkat() !== 'granted') return;
  var judul = (NOTIF_IKON[n.jenis] || '🔔') + ' ' + n.judul;
  var pengingat = n.jenis === 'PENGINGAT';
  var opsi = {
    body: String(n.pesan || '').slice(0, 240), tag: 'nura-' + n.id, icon: 'icon-192.png', badge: 'favicon-32.png', data: { url: './#notifikasi' },
    silent: false, renotify: true, requireInteraction: pengingat, vibrate: POLA_GETAR[pengingat ? 'pengingat' : 'pesan'],
  };
  var cadangan = function () {
    try {
      var x = new Notification(judul, opsi);
      x.onclick = function () { window.focus(); go('notifikasi', {}); x.close(); };
    } catch (e) { /* mis. Chrome Android hanya lewat service worker */ }
  };
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (reg && reg.showNotification) return reg.showNotification(judul, opsi);
      cadangan();
    }).catch(cadangan);
  } else cadangan();
}
if (!MODE_GAS && navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
  navigator.serviceWorker.addEventListener('message', function (e) {
    if (e.data && e.data.nura === 'rilis') rilisTiba(e.data.rilis);
    if (e.data && e.data.nura === 'buka-notifikasi' && S.user) go('notifikasi', {});
    // Sudah dimunculkan service worker sebagai notifikasi perangkat. iPhone/iPad bisa tidak menampilkannya selama aplikasi
    // sedang dilihat, jadi di sana halaman ikut memunculkan kotak & bunyi.
    if (e.data && e.data.nura === 'push') notifTiba(e.data.item, e.data.u, pushIos() && !document.hidden);
    if (e.data && e.data.nura === 'push-siap') {
      pushLs(PUSH_WEB.belum, null);
      isiKartuPush();
    }
  });
}
function mintaIzinNotifPerangkat() {
  var selesai = false;
  var lanjut = function () {
    if (selesai) return;
    selesai = true;
    if (izinNotifPerangkat() === 'granted') {
      toast('Notifikasi perangkat aktif.', 'ok');
      tampilkanNotifPerangkat({ id: 'uji', jenis: 'SISTEM', judul: 'Notifikasi aktif', pesan: 'Pesan baru dan pengingat les akan muncul seperti ini.' });
    }
    renderView();
  };
  try {
    var p = Notification.requestPermission(lanjut);
    if (p && p.then) p.then(lanjut, lanjut);
  } catch (e) {
    lanjut();
  }
}

/*
 * Notifikasi push (Web Push): pesan baru & pengingat les muncul walaupun LMS ditutup. iPhone/iPad: LMS harus dibuka
 * dari ikon Layar Utama (iOS/iPadOS 16.4+); juga Chrome, Edge, Firefox di komputer & Android. Hanya versi GitHub Pages
 * (service worker ada di sana). Isi pesan ikut di dalam push, terenkripsi dengan kunci perangkat ini, sehingga service
 * worker (sw.js) langsung menampilkannya. Server baru menyertakan isi setelah perangkat membuktikan dapat membukanya
 * (push konfirmasi → push.siap); sebelum itu push datang tanpa isi dan service worker mengambilnya dengan token yang
 * disimpan di IndexedDB perangkat ini. Aplikasi Android menerima push lewat Layanan Google Play, bukan lewat halaman ini.
 */
var PUSH_WEB = {
  aktif: 'nura_push', kunci: 'nura_push_kunci', segar: 'nura_push_segar', tanda: 'nura_push_tanda', belum: 'nura_push_belum', // localStorage
  kunciServer: '', dariPush: {}, SEGAR_MS: 12 * 3600000, BELUM_MS: 5 * 60000, SW: 2,
};

function pushIos() {
  var ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPadOS menyamar sebagai Mac
}
function pushLayarUtama() {
  return navigator.standalone === true || !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches);
}
/** 'ok' | 'ios-safari' (belum dibuka dari Layar Utama) | 'ios-lama' (iOS < 16.4) | 'tidak' | '' (Apps Script / aplikasi Android) */
function pushDukungan() {
  if (MODE_GAS || (window.NuraHP && window.NuraHP.notifikasi)) return '';
  var ada = !!window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (pushIos()) {
    if (!pushLayarUtama()) return 'ios-safari';
    return ada ? 'ok' : 'ios-lama';
  }
  return ada ? 'ok' : 'tidak';
}
function pushLs(k, v) {
  try {
    if (v === undefined) return localStorage.getItem(k) || '';
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, String(v));
  } catch (e) { /* mode privat */ }
  return '';
}
function pushIdb(mode, kerja) {
  return new Promise(function (ok, gagal) {
    var buka;
    try {
      buka = indexedDB.open('nura-push', 1);
    } catch (e) {
      return gagal(new Error('Penyimpanan perangkat (IndexedDB) tidak tersedia. Matikan mode privat, lalu coba lagi.'));
    }
    buka.onupgradeneeded = function () { buka.result.createObjectStore('kv'); };
    buka.onerror = function () { gagal(new Error('Penyimpanan perangkat (IndexedDB) tidak dapat dibuka.')); };
    buka.onsuccess = function () {
      var db = buka.result;
      var tx = db.transaction('kv', mode);
      var hasil = kerja(tx.objectStore('kv'));
      tx.oncomplete = function () { db.close(); ok(hasil); };
      tx.onerror = tx.onabort = function () { db.close(); gagal(tx.error || new Error('Penyimpanan perangkat gagal.')); };
    };
  });
}
/** Data untuk service worker: token, alamat server, kunci, nama perangkat (null = hapus). */
function pushSimpanIdb(isi) {
  return pushIdb('readwrite', function (s) {
    Object.keys(isi).forEach(function (k) {
      if (isi[k] === null || isi[k] === undefined) s['delete'](k);
      else s.put(isi[k], k);
    });
  });
}
/** Notifikasi sampai waktu t sudah dimunculkan halaman: service worker tidak perlu memunculkannya lagi. */
function pushSejakIdb(t) {
  if (!t || !pushLs(PUSH_WEB.aktif)) return Promise.resolve();
  return pushIdb('readwrite', function (s) {
    var q = s.get('sejak');
    q.onsuccess = function () { if (!q.result || q.result < t) s.put(t, 'sejak'); };
  }).catch(function () {});
}
function pushKunciBytes(b64) {
  var s = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  var biner = atob(s);
  var out = new Uint8Array(biner.length);
  for (var i = 0; i < biner.length; i++) out[i] = biner.charCodeAt(i);
  return out;
}
/** Apakah langganan dibuat dengan kunci server ini? */
function pushKunciSama(sub, kunci) {
  try {
    var a = sub.options && sub.options.applicationServerKey;
    if (a) {
      var x = new Uint8Array(a);
      var y = pushKunciBytes(kunci);
      if (x.length !== y.length) return false;
      for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
      return true;
    }
  } catch (e) { /* lihat catatan lokal */ }
  return pushLs(PUSH_WEB.kunci) === kunci;
}
function pushReg() {
  if (!('serviceWorker' in navigator)) return Promise.reject(new Error('Service worker tidak tersedia di browser ini.'));
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise(function (ok, gagal) {
      setTimeout(function () { gagal(new Error('Service worker belum siap. Muat ulang halaman, lalu coba lagi.')); }, 10000);
    }),
  ]);
}
function pushSubSaatIni() {
  return pushReg().then(function (reg) { return reg.pushManager.getSubscription(); });
}
function pushNamaPerangkat() {
  var ua = navigator.userAgent || '';
  var sistem = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone|iPod/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Perangkat';
  var aplikasi = pushLayarUtama() ? 'Layar Utama' : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser';
  return sistem + ' · ' + aplikasi;
}
/** Langganan push dengan kunci server (langganan lama dengan kunci lain dilepas). */
function pushLangganan(kunci) {
  return pushReg().then(function (reg) {
    return reg.pushManager.getSubscription().then(function (sub) {
      if (sub && pushKunciSama(sub, kunci)) return sub;
      return (sub ? sub.unsubscribe().catch(function () {}) : Promise.resolve()).then(function () {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKunciBytes(kunci) });
      });
    });
  });
}
/**
 * Service worker yang aktif sudah mengenal push berisi? Setelah pembaruan, service worker lama masih aktif beberapa
 * saat; ditunggu sebentar, karena yang lama mengabaikan isi push.
 */
function pushSwBaru() {
  var mulai = Date.now();
  var periksa = function () {
    return pushIdb('readonly', function (s) {
      var h = {};
      var q = s.get('sw');
      q.onsuccess = function () { h.versi = q.result; };
      return h;
    }).then(function (h) {
      if (h.versi >= PUSH_WEB.SW) return true;
      if (Date.now() - mulai > 10000) return false;
      return new Promise(function (ok) { setTimeout(ok, 400); }).then(periksa);
    });
  };
  return periksa().catch(function () { return false; });
}
/** Kunci enkripsi perangkat ini {p256dh, auth} (dibuat browser saat berlangganan). */
function pushKunciPerangkat(sub) {
  try {
    return sub.toJSON().keys || {};
  } catch (e) {
    return {};
  }
}
/** Pendaftaran diulang bila tampilan/server berganti versi atau pengguna masuk lagi (sesi baru). */
function pushTanda() { return [VERSI_TAMPILAN, S.info && S.info.versi || '', String(S.token || '').slice(-8)].join('|'); }
/** Simpan token & alamat server untuk service worker, lalu daftarkan langganan perangkat ini di server. */
function pushDaftarkan(sub, kunci, ulang) {
  var nama = pushNamaPerangkat();
  var berisi = false;
  return pushSimpanIdb({ token: S.token, api: ALAMAT_API, kunci: kunci, perangkat: nama, uid: S.user.id, lencana: NOTIF.baru }).then(pushSwBaru).then(function (siap) {
    var k = siap ? pushKunciPerangkat(sub) : {};
    berisi = !!(k.p256dh && k.auth);
    return rpc('push.daftar', { endpoint: sub.endpoint, kunci: kunci, p256dh: k.p256dh || '', auth: k.auth || '', perangkat: nama, asal: location.origin });
  }).then(function (r) {
    if (r.kunciBerubah) {
      // Kunci server berganti: langganan lama tidak berlaku lagi, berlangganan ulang dengan kunci baru.
      PUSH_WEB.kunciServer = r.kunci;
      if (ulang) throw new Error('Kunci notifikasi di server berubah. Coba lagi.');
      return sub.unsubscribe().catch(function () {}).then(function () { return pushLangganan(r.kunci); }).then(function (baru) { return pushDaftarkan(baru, r.kunci, true); });
    }
    pushLs(PUSH_WEB.aktif, S.user.id);
    pushLs(PUSH_WEB.kunci, kunci);
    pushLs(PUSH_WEB.segar, Date.now());
    pushLs(PUSH_WEB.tanda, berisi ? pushTanda() : null);
    // Push konfirmasi menyusul. Bila tidak kunjung tiba, pendaftaran diulang saat LMS dibuka lagi (pushSegarkan).
    pushLs(PUSH_WEB.belum, berisi && r.siap === false ? 1 : null);
    return pushSejakIdb(r.terakhir > NOTIF.terakhir ? r.terakhir : NOTIF.terakhir);
  });
}
function pushTeksDiblokir() {
  return pushIos()
    ? 'Notifikasi untuk Nura LMS diblokir. Buka Pengaturan iPhone → Notifikasi → Nura LMS, lalu nyalakan Izinkan Notifikasi.'
    : 'Notifikasi untuk situs ini diblokir. Izinkan lewat ikon 🔒 di samping alamat situs, lalu muat ulang halaman.';
}
/** Tombol "Aktifkan notifikasi push". Izin diminta langsung dari ketukan (syarat Safari), sebelum menunggu server. */
function pushAktifkan(btn) {
  var izin;
  try {
    izin = Notification.permission === 'granted' ? Promise.resolve('granted') : new Promise(function (ok) {
      var p = Notification.requestPermission(ok);
      if (p && p.then) p.then(ok, function () { ok(Notification.permission); });
    });
  } catch (e) {
    izin = Promise.resolve(Notification.permission);
  }
  var kunci = PUSH_WEB.kunciServer ? Promise.resolve(PUSH_WEB.kunciServer) : rpc('push.kunci', {}).then(function (r) { PUSH_WEB.kunciServer = r.kunci; return r.kunci; });
  kunci.catch(function () {}); // ditangani di bawah
  return sibuk(btn, function () {
    return Promise.all([izin, kunci]).then(function (h) {
      if (h[0] !== 'granted') throw new Error(h[0] === 'denied' ? pushTeksDiblokir() : 'Izin notifikasi belum diberikan. Ketuk Aktifkan lagi, lalu pilih Izinkan.');
      return pushLangganan(h[1]).then(function (sub) { return pushDaftarkan(sub, h[1], false); });
    }).then(function () {
      toast('Notifikasi push aktif di perangkat ini.', 'ok');
    });
  }).then(function () { isiKartuPush(); });
}
/** Lepas langganan perangkat ini (tombol Matikan, dan saat keluar dari akun). Selesai paling lama ±4 detik. */
function pushMatikan() {
  var aktif = pushLs(PUSH_WEB.aktif);
  var token = S.token; // tetap dipakai walaupun akunnya sudah keluar selagi langganan dilepas
  pushLs(PUSH_WEB.aktif, null);
  pushLs(PUSH_WEB.segar, null);
  pushLs(PUSH_WEB.tanda, null);
  pushLs(PUSH_WEB.belum, null);
  lencanaIkonAplikasi(0);
  if (pushDukungan() !== 'ok') return Promise.resolve();
  // uid '-': push yang masih menyusul tidak boleh menampilkan isi pesan akun yang sudah keluar.
  var tugas = pushSimpanIdb({ token: null, sejak: null, uid: '-', lencana: null, tampil: null }).catch(function () {}).then(pushSubSaatIni).then(function (sub) {
    if (!sub) return null;
    var alamat = sub.endpoint;
    return Promise.all([
      sub.unsubscribe().catch(function () {}),
      aktif && token ? kirimKeServer({ action: 'push.hapus', token: token, payload: { endpoint: alamat } }, { tetap: true }).catch(function () {}) : null,
    ]);
  }).catch(function () {});
  return Promise.race([tugas, new Promise(function (ok) { setTimeout(ok, 4000); })]);
}
/** Kirim notifikasi uji ke perangkat ini (server menunggu 5 detik agar sempat menutup LMS / mengunci layar). */
function pushUji(btn) {
  return sibuk(btn, function () {
    return pushSubSaatIni().then(function (sub) {
      if (!sub) throw new Error('Perangkat ini belum berlangganan notifikasi push. Ketuk Aktifkan lebih dulu.');
      toast('Notifikasi uji dikirim dalam 5 detik. Kunci layar atau kembali ke Layar Utama untuk melihatnya muncul seperti saat LMS ditutup.', 'ok');
      return rpc('push.uji', { endpoint: sub.endpoint, tunda: 5 });
    }).then(function (r) {
      if (r.ok) toast('Notifikasi uji diterima layanan push (' + r.layanan + ') dan sedang dikirim ke perangkat ini.', 'ok');
      else toast('Layanan push menolak notifikasi uji (' + r.alasan + '). Ketuk Matikan, lalu Aktifkan lagi.', 'err');
    });
  }).then(function () { isiKartuPush(); });
}
/** Saat aplikasi dibuka: perbarui token untuk service worker dan, sesekali, pendaftaran perangkat di server. */
function pushSegarkan() {
  if (pushDukungan() !== 'ok' || !S.user) return;
  var pemilik = pushLs(PUSH_WEB.aktif);
  if (!pemilik || Notification.permission !== 'granted') return;
  if (pemilik !== S.user.id) {
    // Akun lain masuk di perangkat ini: notifikasi akun sebelumnya tidak dilanjutkan.
    pushMatikan();
    return;
  }
  var kunci = pushLs(PUSH_WEB.kunci);
  if (!kunci) return;
  pushSubSaatIni().then(function (sub) {
    // Langganan dicabut browser (mis. data situs dibersihkan) padahal izinnya masih ada: berlangganan lagi.
    if (!sub) return pushLangganan(kunci).then(function (baru) { return pushDaftarkan(baru, kunci, false); });
    var umur = Date.now() - (Number(pushLs(PUSH_WEB.segar)) || 0);
    var perluServer = pushLs(PUSH_WEB.tanda) !== pushTanda() || umur > (pushLs(PUSH_WEB.belum) ? PUSH_WEB.BELUM_MS : PUSH_WEB.SEGAR_MS);
    return perluServer ? pushDaftarkan(sub, kunci, false) : pushSimpanIdb({ token: S.token, api: ALAMAT_API, uid: S.user.id });
  }).catch(function () { /* coba lagi saat aplikasi dibuka berikutnya */ });
}
function aksiPush(aksi, btn) {
  if (aksi === 'aktifkan') return pushAktifkan(btn);
  if (aksi === 'uji') return pushUji(btn);
  if (aksi === 'panduan') return panduanPasangIphone();
  if (aksi === 'server') return infoServerLama();
  if (aksi === 'matikan') {
    return konfirmasi('Matikan notifikasi push di perangkat ini? Pesan baru tetap tersimpan di menu Notifikasi.', { ya: 'Matikan' }).then(function (ya) {
      if (!ya) return null;
      return pushMatikan().then(function () { toast('Notifikasi push di perangkat ini dimatikan.', 'ok'); isiKartuPush(); });
    });
  }
  return null;
}
function kartuPushHtml(st) {
  var kotak = function (tipe, isi, tombol) {
    return '<div class="alert ' + tipe + ' notif-izin kartu-push" data-status="' + esc(st.status) + '"' + (st.siap ? ' data-siap="1"' : '') + '><span class="grow">' + isi + '</span>' + (tombol || '') + '</div>';
  };
  var btn = function (aksi, teks, kelas) { return '<button type="button" class="' + (kelas || 'btn sm') + '" data-push="' + aksi + '">' + teks + '</button>'; };
  if (st.status === 'ios-safari') {
    return kotak('info', '📲 <b>Notifikasi saat LMS ditutup di iPhone/iPad:</b> pasang Nura LMS di Layar Utama (<b>Bagikan → Tambahkan ke Layar Utama</b>), buka dari ikon itu, masuk, lalu aktifkan notifikasi di halaman ini. Perlu iOS 16.4 atau lebih baru.', btn('panduan', 'Cara memasang'));
  }
  if (st.status === 'ios-lama') return kotak('warn', '📲 Notifikasi saat LMS ditutup memerlukan iOS/iPadOS <b>16.4 atau lebih baru</b>. Perbarui lewat <b>Pengaturan → Umum → Pembaruan Perangkat Lunak</b>.');
  if (st.status === 'diblokir') return kotak('warn', '🔕 ' + esc(pushTeksDiblokir()));
  if (st.status === 'memuat') return kotak('info', '🔔 Memeriksa notifikasi push di perangkat ini…');
  if (st.status === 'server-lama') {
    return kotak('warn', '🔔 Notifikasi saat LMS ditutup memerlukan server LMS versi 1.11.0 atau lebih baru. ' + (S.user.peran === 'ADMIN' ? '' : 'Minta admin memperbarui server.'),
      S.user.peran === 'ADMIN' ? btn('server', 'Cara memperbarui server') : '');
  }
  if (st.status === 'aktif') {
    var uji = st.uji && st.uji.waktu ? ' Uji terakhir ' + esc(fmtWaktuSingkat(st.uji.waktu)) + ': ' + (st.uji.kode >= 200 && st.uji.kode < 300 ? 'diterima layanan push.' : 'ditolak (HTTP ' + esc(st.uji.kode) + ').') : '';
    return kotak('ok', '🔔 <b>Notifikasi push aktif</b> di perangkat ini: pesan baru &amp; pengingat les ' + (st.siap ? 'langsung ' : '') + 'muncul walaupun Nura LMS ditutup.' + uji,
      btn('uji', 'Kirim uji', 'btn sm out') + btn('matikan', 'Matikan', 'linkbtn'));
  }
  return kotak('info', '🔔 Terima pesan baru &amp; pengingat les sebagai notifikasi walaupun Nura LMS ditutup?' + (st.galat ? ' <span class="small">(' + esc(st.galat) + ')</span>' : ''),
    btn('aktifkan', 'Aktifkan notifikasi push'));
}
function fmtWaktuSingkat(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2);
}
/** Isi kartu #kartu-push di halaman Notifikasi sesuai keadaan perangkat & server. */
function isiKartuPush() {
  var wadah = $('#kartu-push');
  if (!wadah) return;
  var pasang = function (st) {
    if (!document.body.contains(wadah)) return;
    wadah.innerHTML = kartuPushHtml(st);
    $all('[data-push]', wadah).forEach(function (b) { b.onclick = function () { aksiPush(b.getAttribute('data-push'), b); }; });
  };
  var dukung = pushDukungan();
  if (dukung !== 'ok') return pasang({ status: dukung });
  var izin = Notification.permission;
  if (izin === 'denied') return pasang({ status: 'diblokir' });
  if (!wadah.firstChild) pasang({ status: 'memuat' });
  pushSubSaatIni().catch(function () { return null; }).then(function (sub) {
    return rpc('push.kunci', sub ? { endpoint: sub.endpoint } : {}).then(function (r) {
      PUSH_WEB.kunciServer = r.kunci;
      var aktif = !!sub && izin === 'granted' && r.terdaftar && pushKunciSama(sub, r.kunci);
      if (aktif && pushLs(PUSH_WEB.aktif) !== S.user.id) pushLs(PUSH_WEB.aktif, S.user.id);
      pasang({ status: aktif ? 'aktif' : 'belum', uji: r.uji, siap: aktif && r.siap });
    });
  }).catch(function (e) {
    pasang(e && e.kode === 'VERSI' ? { status: 'server-lama' } : { status: 'belum', galat: e && e.message });
  });
}
/** Halaman Notifikasi: kartu notifikasi push bila perangkat mendukungnya, selain itu notifikasi selama LMS terbuka. */
function kartuNotifPerangkat() {
  var d = pushDukungan();
  return d && d !== 'tidak' ? '<div id="kartu-push"></div>' : infoNotifPerangkat();
}
function infoNotifPerangkat() {
  var izin = izinNotifPerangkat();
  var catatan = function (teks) { return '<p class="muted small" style="margin:-6px 0 12px">' + teks + '</p>'; };
  if (izin === 'granted') return catatan('🔔 Notifikasi perangkat aktif: pesan baru & pengingat les juga muncul sebagai notifikasi di perangkat ini selama LMS terbuka, walau di tab lain.');
  if (izin === 'denied') return catatan('🔕 Notifikasi perangkat diblokir untuk situs ini. Izinkan lewat ikon 🔒 di samping alamat situs bila ingin menerimanya.');
  if (izin === 'default') return '<div class="alert info notif-izin"><span class="grow">🔔 Tampilkan pesan baru & pengingat les sebagai notifikasi di perangkat ini?</span><button type="button" class="btn sm" id="izin-notif">Aktifkan</button></div>';
  return '';
}

/*
 * Bunyi notifikasi saat LMS terbuka: nada pendek untuk pesan, nada lebih panjang (dua kali) untuk pengingat les.
 * Dibuat dengan Web Audio (tanpa file suara). Browser hanya mengizinkan suara setelah halaman disentuh/diklik,
 * jadi audio "dibuka" pada sentuhan pertama. Saat aplikasi Android ditutup, bunyi berasal dari notifikasi HP.
 */
var BUNYI = { ctx: null, terakhir: 0, kunci: 'nura-bunyi-notif', jeda: 4000 };
var POLA_BUNYI = {
  // [frekuensi Hz, mulai (detik), lama (detik)]
  pesan: [[880, 0, 0.35], [1175, 0.16, 0.55]],
  pengingat: [[1047, 0, 0.2], [1319, 0.15, 0.2], [1568, 0.3, 0.45], [1047, 0.85, 0.2], [1319, 1, 0.2], [1568, 1.15, 0.6]],
};
var POLA_GETAR = { pesan: [120, 80, 120], pengingat: [250, 120, 250, 120, 400] };

function bunyiAktif() {
  try {
    return localStorage.getItem(BUNYI.kunci) !== '0';
  } catch (e) {
    return true;
  }
}
function aturBunyiAktif(aktif) {
  try {
    localStorage.setItem(BUNYI.kunci, aktif ? '1' : '0');
  } catch (e) { /* mode privat */ }
}
function konteksAudio() {
  if (BUNYI.ctx) return BUNYI.ctx;
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    BUNYI.ctx = new AC();
  } catch (e) {
    BUNYI.ctx = null;
  }
  return BUNYI.ctx;
}
/** Dipanggil pada sentuhan/klik/tombol pertama: izinkan suara untuk notifikasi berikutnya. */
function bukaKunciAudio() {
  var c = konteksAudio();
  if (!c) return;
  if (c.state === 'suspended' && c.resume) c.resume().catch(function () {});
  if (BUNYI.terbuka) return;
  BUNYI.terbuka = true;
  try {
    var b = c.createBufferSource(); // buffer senyap: membuka audio di Safari/iPhone
    b.buffer = c.createBuffer(1, 1, 22050);
    b.connect(c.destination);
    b.start(0);
  } catch (e) { /* abaikan */ }
}
['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, bukaKunciAudio, true); });

function nadaBunyi(c, frek, mulai, lama, keras) {
  var o = c.createOscillator();
  var g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(frek, mulai);
  g.gain.setValueAtTime(0.0001, mulai);
  g.gain.exponentialRampToValueAtTime(keras, mulai + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, mulai + lama);
  o.connect(g);
  g.connect(c.destination);
  o.start(mulai);
  o.stop(mulai + lama + 0.05);
}
/**
 * Bunyikan nada notifikasi. jenis: 'pesan' | 'pengingat'. paksa = abaikan saklar & jeda (tombol "Coba bunyi").
 * Mengembalikan true bila nada dijadwalkan.
 */
function bunyikanNotif(jenis, paksa) {
  if (!paksa && (!bunyiAktif() || Date.now() - BUNYI.terakhir < BUNYI.jeda)) return false;
  var pola = POLA_BUNYI[jenis] || POLA_BUNYI.pesan;
  var c = konteksAudio();
  BUNYI.terakhir = Date.now();
  try {
    if (navigator.vibrate) navigator.vibrate(POLA_GETAR[jenis] || POLA_GETAR.pesan);
  } catch (e) { /* tidak semua perangkat dapat bergetar */ }
  if (!c) return false;
  var diminta = Date.now();
  var main = function () {
    if (Date.now() - diminta > 8000) return; // audio baru terbuka jauh kemudian: jangan berbunyi terlambat
    var t = c.currentTime + 0.03;
    pola.forEach(function (n) { nadaBunyi(c, n[0], t + n[1], n[2], 0.3); });
    BUNYI.dimainkan = (BUNYI.dimainkan || 0) + 1;
  };
  if (c.state === 'suspended' && c.resume) {
    c.resume().then(function () { if (c.state === 'running') main(); }).catch(function () {});
    return true;
  }
  main();
  return true;
}
/** Jenis nada untuk sekumpulan notifikasi baru: pengingat les didahulukan. */
function jenisBunyi(item) {
  return item.some(function (n) { return n.jenis === 'PENGINGAT'; }) ? 'pengingat' : 'pesan';
}
function pengaturBunyiHtml() {
  var hp = window.NuraHP && window.NuraHP.notifikasi;
  return '<div class="bunyi-notif"><label class="check"><input type="checkbox" id="bunyi-aktif"' + (bunyiAktif() ? ' checked' : '') + '><span>🔊 Bunyikan notifikasi baru' +
    '<br><span class="muted small">' + (hp ? 'Saat aplikasi terbuka. Saat ditutup, bunyi mengikuti nada notifikasi HP.' : 'Selama LMS terbuka di perangkat ini. Pengingat les memakai nada khusus.') + '</span></span></label>' +
    '<button type="button" class="btn sm out" id="coba-bunyi">▶ Coba bunyi</button></div>';
}
function pasangPengaturBunyi(el) {
  var cek = $('#bunyi-aktif', el);
  if (!cek) return;
  cek.onchange = function () {
    aturBunyiAktif(cek.checked);
    if (cek.checked) bunyikanNotif('pesan', true);
    toast(cek.checked ? 'Bunyi notifikasi aktif.' : 'Bunyi notifikasi dimatikan.', 'ok');
  };
  $('#coba-bunyi', el).onclick = function () {
    bukaKunciAudio();
    if (!bunyikanNotif('pengingat', true)) toast('Perangkat ini tidak dapat memutar bunyi dari halaman web.', 'err');
  };
}

/** "180" → "3 jam", "90" → "1,5 jam", "45" → "45 menit". */
function labelMenit(n) {
  n = Number(n) || 0;
  return n < 60 ? n + ' menit' : (n % 60 ? String(n / 60).replace('.', ',') : n / 60) + ' jam';
}
function infoPengingatLes(menit) {
  if (!menit) return '';
  return '<p class="muted small" style="margin:-6px 0 12px">⏰ Pengingat les dikirim otomatis <b>' + labelMenit(menit) + '</b> sebelum setiap kelas dimulai' + (S.user.peran === 'SISWA' ? '' : ' (juga untuk trainer pengajarnya)') + '.</p>';
}

/** Pita "notifikasi baru" di atas Beranda. */
function pasangBannerNotif() {
  var lama = $('#banner-notif');
  var wadah = $('#view');
  if (!wadah || !S.route || S.route.name !== 'beranda' || !NOTIF.baru) {
    if (lama) lama.remove();
    return;
  }
  if (!lama) {
    lama = document.createElement('button');
    lama.type = 'button';
    lama.id = 'banner-notif';
    lama.className = 'banner-notif';
    lama.onclick = function () { go('notifikasi', {}); };
    wadah.insertBefore(lama, wadah.firstChild);
  }
  var c = NOTIF.contoh;
  lama.innerHTML = ikon('bell') + '<span class="grow">' + (c
    ? '<b>' + esc(c.judul) + '</b>' + (NOTIF.baru > 1 ? '<span class="muted small"> dan ' + (NOTIF.baru - 1) + ' notifikasi baru lainnya</span>' : '')
    : '<b>' + NOTIF.baru + ' notifikasi baru</b>') + '</span><span class="btn sm">Buka</span>';
}

/** Buka tujuan notifikasi; evaluasi tertentu langsung ke halaman detailnya. */
function bukaTautanNotif(t, id) {
  if (t === 'evaluasi' && id && VIEWS[S.user.peran + ':evaluasi-detail']) return go('evaluasi-detail', { id: id });
  go(t, id ? { id: id } : {});
}

function tautanNotifAda(t) {
  return !!(t && NOTIF_TAUTAN[t] && (VIEWS[S.user.peran + ':' + t] || VIEWS[t]));
}

function itemNotifHtml(n) {
  return '<li class="notif' + (n.baru ? ' baru' : '') + '"><span class="notif-ikon">' + (NOTIF_IKON[n.jenis] || '🔔') + '</span><div class="grow">' +
    '<div class="notif-judul"><b>' + esc(n.judul) + '</b>' + (n.baru ? '<span class="badge b-brand">Baru</span>' : '') + '</div>' +
    '<div class="notif-pesan">' + linkify(n.pesan) + '</div>' +
    '<div class="muted small">' + esc(n.pengirim) + ' · ' + esc(n.untuk) + ' · ' + fmtWaktu(n.tampil) + '</div>' +
    (tautanNotifAda(n.tautan) ? '<button type="button" class="linkbtn" data-tautan="' + esc(n.tautan) + '" data-tautan-id="' + esc(n.tautanId || '') + '">' + (n.tautan === 'materi' && n.tautanId ? 'Buka materi' : n.tautan === 'evaluasi' && n.tautanId ? 'Lihat hasil' : NOTIF_TAUTAN[n.tautan]) + ' →</button>' : '') + '</div></li>';
}

/**
 * Notifikasi HP di aplikasi Android (window.NuraHP diisi aplikasi). Aplikasi 1.2+ melaporkan juga bunyi, izin latar
 * belakang, dan "Mulai otomatis": tampilkan daftar periksa agar pesan tetap muncul & berbunyi walau aplikasi ditutup.
 * Tombolnya berupa tautan nurahp://… yang ditangani aplikasi (membuka Setelan HP yang tepat).
 */
function infoNotifHp() {
  var hp = window.NuraHP;
  if (!hp || !hp.notifikasi) return infoAplikasiAndroid();
  if (typeof hp.latar !== 'boolean') {
    if (hp.izin === false) return '<div id="info-hp">' + alertHtml('🔕 Notifikasi HP untuk Nura LMS sedang dimatikan. Aktifkan di <b>Setelan HP → Aplikasi → Nura LMS → Notifikasi</b> agar pesan baru muncul walau aplikasi ditutup.', 'warn') + '<div style="height:12px"></div></div>';
    return '<p class="muted small" id="info-hp" style="margin:-6px 0 12px">🔔 Pesan baru juga muncul sebagai notifikasi di HP ini walau aplikasi ditutup (diperiksa kira-kira setiap 15 menit). Perbarui aplikasi Android ke versi terbaru agar dapat memeriksa pengaturan bunyinya.</p>';
  }
  var baris = function (ok, judul, ket, aksi, tombol) {
    return '<li class="' + (ok === true ? 'ok' : ok === false ? 'perlu' : 'info') + '"><span class="hp-tanda">' + (ok === true ? '✅' : ok === false ? '⚠️' : 'ℹ️') + '</span>' +
      '<div class="grow"><b>' + judul + '</b><div class="muted small">' + ket + '</div></div>' +
      (aksi ? '<a class="btn sm ' + (ok === false ? '' : 'out') + '" href="nurahp://' + aksi + '">' + tombol + '</a>' : '') + '</li>';
  };
  // Aplikasi 1.4+: pemeriksaan lewat alarm ±10 menit, Pemantau pesan, dan uji yang tercatat.
  var baru = typeof hp.pemantau === 'boolean';
  var gagalCek = hp.uji && hp.cekHasil === 'galat';
  var ujiTertunda = baru && hp.ujiJadwal > 0 && !hp.ujiJalan;
  // Uji berbunyi ±1 menit setelah ditekan (alarm tepat waktu); tanpa izin Alarm & pengingat bisa beberapa menit lebih lambat.
  var ujiTidakJalan = ujiTertunda && Date.now() > hp.ujiJadwal + (hp.alarmTepat === false ? 5 : 2.5) * 60000;
  var pemantauMacet = baru && hp.pemantau && !hp.pemantauJalan && hp.izin;
  // Aplikasi 1.6+: notifikasi langsung (push) lewat layanan Google Play; pemeriksaan berkala tinggal menjadi cadangan.
  var langsung = hp.push === 'aktif';
  var barisPush = typeof hp.push === 'string' && hp.push !== 'mati' ? barisPushHp(hp) : null;
  // Aplikasi 1.5+: baterai "Dibatasi", kelompok standby, Penghemat Baterai, volume notifikasi, dan Laporan notifikasi.
  var emberDibatasi = hp.ember >= 45;
  var volumeNol = hp.volume === 0 && !hp.senyap && !hp.janganGanggu;
  var siap = hp.izin && hp.bunyi && hp.latar && !gagalCek && hp.alarmTepat !== false && !hp.dataDibatasi && !ujiTidakJalan && !pemantauMacet &&
    !hp.dibatasi && !emberDibatasi && !volumeNol;
  var isi = [
    baris(hp.izin, 'Izin notifikasi', hp.izin ? 'Notifikasi Nura LMS boleh tampil di HP ini.' : 'Notifikasi Nura LMS sedang dimatikan, jadi pesan baru tidak muncul.', hp.izin ? '' : 'izin', 'Aktifkan'),
    baris(hp.bunyi, 'Bunyi notifikasi', hp.bunyi ? 'Pesan baru & pengingat les berbunyi dengan nada notifikasi HP.' : 'Nada notifikasi Nura LMS dimatikan atau dibisukan di Setelan HP.', 'bunyi', hp.bunyi ? 'Ganti nada' : 'Nyalakan bunyi'),
    hp.dibatasi
      ? baris(false, 'Baterai Nura LMS “Dibatasi”', 'Android tidak menjalankan Nura LMS sama sekali saat ditutup. Buka <b>Info aplikasi → Baterai</b> (atau Penggunaan baterai), lalu pilih <b>Tidak dibatasi</b>.', 'latar', 'Buka pengaturan')
      : baris(hp.latar, 'Berjalan di latar belakang', hp.latar ? 'Nura LMS boleh memeriksa pesan baru walau aplikasi ditutup.' : 'Penghemat baterai HP menunda atau menghentikan pemeriksaan pesan saat aplikasi ditutup. Pilih <b>Izinkan</b> / <b>Tidak dibatasi</b>.', hp.latar ? '' : 'latar', 'Izinkan')
  ];
  if (barisPush) isi.splice(2, 0, baris(barisPush.ok, barisPush.judul, barisPush.ket, barisPush.aksi, barisPush.tombol));
  if (emberDibatasi && !hp.dibatasi) isi.push(baris(false, 'Android membatasi Nura LMS', 'Nura LMS masuk kelompok aplikasi <b>dibatasi</b>, sehingga pesan hanya diperiksa sesekali saat aplikasi ditutup. Buka <b>Info aplikasi → Baterai</b>, pilih <b>Tidak dibatasi</b>, lalu buka Nura LMS seperti biasa.', 'rincian', 'Info aplikasi'));
  if (hp.hematBaterai) isi.push(baris(null, 'Penghemat Baterai menyala', 'Selama Penghemat Baterai HP menyala, sebagian HP menunda atau menghentikan pemeriksaan pesan saat aplikasi ditutup.', '', ''));
  if (hp.otomatis) isi.push(baris(null, 'Mulai otomatis (HP ' + esc(hp.otomatis) + ')', 'HP ' + esc(hp.otomatis) + ' menghentikan aplikasi yang ditutup. Pastikan Nura LMS aktif di daftar <b>Mulai otomatis / Autostart</b>.', 'otomatis', 'Buka pengaturan'));
  if (hp.alarmTepat === false) isi.push(baris(false, 'Alarm & pengingat', 'Izin <b>Alarm &amp; pengingat</b> untuk Nura LMS dimatikan, sehingga pemeriksaan pesan saat HP tidur bisa terlambat.', 'alarm', 'Izinkan'));
  if (hp.dataDibatasi) isi.push(baris(false, 'Penghemat Data', 'Penghemat Data menghalangi Nura LMS memeriksa pesan lewat data seluler saat aplikasi ditutup. Izinkan <b>Data tanpa batas</b> untuk Nura LMS.', 'data', 'Buka pengaturan'));
  if (baru) {
    isi.push(!hp.pemantau
      ? baris(null, 'Pemantau pesan mati', 'Tanpa Pemantau pesan, di sebagian HP (Xiaomi, OPPO, vivo, Infinix, dll.) notifikasi saat aplikasi ditutup bisa terlambat atau tidak datang.', 'pantau-nyala', 'Nyalakan')
      : hp.pemantauJalan
        ? baris(true, 'Pemantau pesan', 'Notifikasi kecil “Nura LMS memantau pesan baru” menjaga aplikasi tetap memeriksa pesan saat ditutup. Notifikasi itu tidak berbunyi.', 'pantau-mati', 'Matikan')
        : baris(hp.izin ? false : null, 'Pemantau pesan belum berjalan', hp.izin ? 'Ketuk <b>Nyalakan</b>. Bila tetap belum berjalan, izinkan Nura LMS berjalan di latar belakang.' : 'Aktifkan izin notifikasi lebih dulu.', hp.izin ? 'pantau-nyala' : '', 'Nyalakan'));
  }
  if (hp.uji) {
    var judulCek = langsung ? 'Pemeriksaan cadangan saat aplikasi ditutup' : 'Pemeriksaan saat aplikasi ditutup';
    var saranLaporan = hp.laporan ? ' Bila tetap gagal, ketuk <b>📋 Laporan</b> di bawah, lalu kirim ke pengelola LMS.' : '';
    isi.push(ujiTidakJalan
      ? baris(false, 'Uji saat aplikasi ditutup tidak berjalan', sebabUjiHp(hp) + ' Selesaikan langkah bertanda ⚠️ dan ℹ️ di atas, lalu uji lagi.' + saranLaporan, 'uji', '⏱ Uji lagi')
      : ujiTertunda
        ? baris(null, 'Uji sedang berjalan', hp.ujiBerbunyi > 0
          ? 'Alarm uji berbunyi pukul ' + jamHp(hp.ujiBerbunyi) + ' saat aplikasi ditutup; menunggu hasil pemeriksaan ke server.'
          : 'Tutup aplikasi dengan tombol Beranda (jangan digeser dari daftar aplikasi terbaru), lalu tunggu notifikasi uji sekitar pukul ' + jamHp(hp.ujiJadwal) + '.', '', '')
        : gagalCek
          ? baris(false, 'Pemeriksaan pesan di latar belakang', 'Pemeriksaan terakhir (' + waktuLaluHp(hp.cekWaktu) + ') gagal: ' + esc(hp.cekKet) + saranLaporan, 'uji', '⏱ Uji lagi')
          : baru && hp.ujiJalan && hp.ujiTerbuka
            ? baris(null, judulCek, 'Uji terakhir berjalan saat Nura LMS sedang dibuka, jadi belum membuktikan notifikasi saat aplikasi ditutup. Uji lagi, ketuk <b>Tutup aplikasi</b>, lalu jangan membuka Nura LMS sampai notifikasi uji muncul.', 'uji', '⏱ Uji lagi')
            : baru && hp.ujiJalan && hp.ujiHasil === 'ok'
              ? baris(true, judulCek, 'Uji berhasil ' + waktuLaluHp(hp.ujiJalan) + (hp.cekTutup ? '; pemeriksaan terakhir saat ditutup ' + waktuLaluHp(hp.cekTutup) : '') + '.', 'uji', '⏱ Uji lagi')
              : hp.cekTutup
                ? baris(true, judulCek, 'Terakhir berjalan ' + waktuLaluHp(hp.cekTutup) + ' saat aplikasi ditutup.', 'uji', '⏱ Uji')
                : baris(null, judulCek, 'Belum tercatat. Ketuk <b>Uji sekarang</b>: aplikasi tertutup sendiri, lalu ±1 menit kemudian muncul notifikasi uji berbunyi.', 'uji', '⏱ Uji sekarang'));
  }
  if (hp.senyap || hp.janganGanggu) isi.push(baris(false, hp.janganGanggu ? 'Mode Jangan Ganggu aktif' : 'HP dalam mode getar/senyap', 'Notifikasi tetap muncul, tetapi tanpa bunyi sampai mode ini dimatikan.', '', ''));
  if (volumeNol) isi.push(baris(false, 'Volume notifikasi 0', 'Volume notifikasi HP paling kecil, jadi notifikasi tampil tanpa bunyi. Naikkan volume notifikasi.', 'volume', 'Atur volume'));
  var status = [hp.izin, hp.bunyi, hp.latar, hp.otomatis, hp.senyap, hp.janganGanggu, hp.cekWaktu, hp.cekTutup, hp.cekHasil,
    hp.alarmTepat, hp.dataDibatasi, hp.pemantau, hp.pemantauJalan, hp.ujiJadwal, hp.ujiJalan, hp.ujiHasil, ujiTidakJalan,
    hp.dibatasi, hp.ember, hp.hematBaterai, hp.volume, hp.ujiBerbunyi, hp.ujiTerbuka, hp.berhentiWaktu, barisPush && barisPush.ket].join(',');
  return '<details class="hp-notif' + (siap ? '' : ' perlu') + '" id="info-hp" data-status="' + esc(status) + '"' + (siap ? '' : ' open') + '>' +
    '<summary>' + (siap ? '🔔 Notifikasi HP siap: pesan baru & pengingat les ' + (langsung ? 'langsung' : 'tetap') + ' muncul dan berbunyi walau aplikasi ditutup.' : '⚠️ Atur HP agar notifikasi tetap berbunyi saat aplikasi ditutup') + '</summary>' +
    '<ul class="hp-cek">' + isi.join('') + '</ul>' +
    '<div class="hp-coba"><a class="btn sm" href="nurahp://coba">🔔 Coba notifikasi HP</a>' +
    (hp.laporan ? '<a class="btn sm out" href="nurahp://laporan">📋 Laporan</a>' : '') +
    '<span class="muted small">' + (langsung
      ? 'Pesan baru dikirim langsung ke HP ini. Sebagai cadangan, pesan juga diperiksa kira-kira setiap 10 menit. '
      : 'Pesan baru diperiksa kira-kira setiap ' + (baru ? 10 : 15) + ' menit, jadi notifikasi dapat tiba beberapa menit setelah dikirim. ') +
    'Pengirim tidak menerima pesannya sendiri: untuk mencoba pesan sungguhan, kirim dari akun lain ke akun yang login di HP ini.</span></div>' +
    (hp.versi ? '<div class="muted small hp-perangkat">Aplikasi Android ' + esc(hp.versi) + (hp.perangkat ? ' · ' + esc(hp.perangkat) : '') + '</div>' : '') +
    '</details>';
}
/** Baris "Notifikasi langsung" di daftar periksa HP (aplikasi Android 1.6+). */
function barisPushHp(hp) {
  var cadangan = ' Sementara itu, pesan diperiksa kira-kira setiap 10 menit.';
  if (hp.push === 'daftar') return { ok: null, judul: 'Notifikasi langsung sedang didaftarkan', ket: 'HP ini sedang didaftarkan ke layanan push Google. Biasanya selesai dalam 1 menit selama internet menyala.' + cadangan };
  if (hp.push === 'server-lama') return { ok: null, judul: 'Notifikasi langsung belum tersedia', ket: 'Server LMS perlu diperbarui lebih dulu.' + cadangan };
  if (hp.push === 'tanpa-layanan') return { ok: null, judul: 'Notifikasi langsung tidak tersedia', ket: 'Layanan Google Play di HP ini tidak ada, dimatikan, atau terlalu lama, jadi pesan diperiksa kira-kira setiap 10 menit.', aksi: 'push', tombol: 'Coba lagi' };
  if (hp.push !== 'aktif') return { ok: null, judul: 'Notifikasi langsung belum aktif', ket: esc(String(hp.pushKet || 'Pendaftarannya gagal').replace(/\.$/, '')) + '. Pendaftaran dicoba lagi otomatis.' + cadangan, aksi: 'push', tombol: 'Coba lagi' };
  var perjalanan = hp.pushJeda >= 0 ? (hp.pushJeda < 1000 ? 'kurang dari 1 detik' : (hp.pushJeda / 1000).toFixed(1).replace('.', ',') + ' detik') + ' setelah dikirim server' : '';
  var h = { ok: true, judul: 'Notifikasi langsung', aksi: 'uji-push', tombol: '⚡ Uji' };
  if (hp.pushUji > 0 && hp.pushWaktu < hp.pushUji) {
    if (hp.pushUjiKet) {
      h.ok = false;
      h.ket = 'Uji pukul ' + jamHp(hp.pushUji) + ' gagal: ' + esc(hp.pushUjiKet);
    } else if (Date.now() - hp.pushUji < 60000) {
      h.ok = null;
      h.ket = 'Uji dimulai pukul ' + jamHp(hp.pushUji) + '. Tutup aplikasi: notifikasinya tiba beberapa detik lagi.';
    } else {
      h.ok = false;
      h.ket = 'Pesan uji pukul ' + jamHp(hp.pushUji) + ' belum tiba di HP ini. Periksa internetnya, lalu uji lagi.' + (hp.laporan ? ' Bila tetap tidak tiba, ketuk <b>📋 Laporan</b> di bawah, lalu kirim ke pengelola LMS.' : '');
    }
    return h;
  }
  h.ket = 'Pesan dikirim langsung ke HP ini begitu dibuat, juga saat aplikasi ditutup.' +
    (hp.pushUji > 0 && perjalanan ? ' Uji berhasil ' + waktuLaluHp(hp.pushUji) + '.' : '') +
    (hp.pushWaktu > 0 ? ' Terakhir tiba ' + waktuLaluHp(hp.pushWaktu) + (perjalanan ? ', ' + perjalanan : '') + '.' : '');
  return h;
}
/**
 * Penyebab uji "saat aplikasi ditutup" yang tidak selesai, dari catatan aplikasi Android: alarm tidak berbunyi,
 * alarm berbunyi tetapi pemeriksaan terhenti, atau (Android 11+) proses Nura LMS dihentikan HP beserta alasannya.
 */
function sebabUjiHp(hp) {
  var dihentikan = hp.berhentiWaktu > 0 && hp.berhentiWaktu >= hp.ujiJadwal - 60000;
  var alasan = dihentikan ? ' HP menghentikan Nura LMS pukul ' + jamHp(hp.berhentiWaktu) + (hp.berhentiKet ? ' — ' + esc(hp.berhentiKet) : '') + '.' : '';
  var saran = dihentikan && hp.berhentiKode === 10 ? ' Jangan menggeser Nura LMS dari daftar aplikasi terbaru; di sebagian HP, kunci aplikasinya di daftar itu (ikon gembok).' : '';
  if (hp.ujiBerbunyi > 0) return 'Alarm uji berbunyi pukul ' + jamHp(hp.ujiBerbunyi) + ', tetapi pemeriksaan pesan tidak selesai.' + (alasan || ' HP menghentikan Nura LMS saat memeriksa pesan.') + saran;
  return 'Notifikasi uji yang dijadwalkan pukul ' + jamHp(hp.ujiJadwal) + ' tidak muncul:' + (alasan || ' HP menahan atau menghentikan Nura LMS saat ditutup.') + saran;
}
/** Di browser HP Android (bukan aplikasi): notifikasi saat LMS ditutup hanya tersedia di aplikasi Android. */
function infoAplikasiAndroid() {
  var cfg = window.NURA_CONFIG || {};
  if (MODE_GAS || !cfg.apkUrl || !perangkat().android) return '';
  return '<div class="alert info notif-izin" id="info-unduh-hp"><span class="grow">📱 Agar pesan baru &amp; pengingat les tetap muncul dan berbunyi walau LMS ditutup, pakai <b>aplikasi Android Nura LMS</b>. ' +
    (pushDukungan() === 'ok' ? 'Di browser ini, aktifkan <b>notifikasi push</b> di bawah.' : 'Di browser, notifikasi hanya muncul selama halaman LMS terbuka.') +
    '</span><a class="btn sm" href="' + esc(cfg.apkUrl) + '" rel="noopener">Unduh aplikasi</a></div>';
}
/** Jam "14.05" dari milidetik (zona waktu HP). */
function jamHp(ms) {
  var d = new Date(Number(ms || 0));
  return ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2);
}
function waktuLaluHp(ms) {
  var menit = Math.max(0, Date.now() - Number(ms || 0)) / 60000;
  if (menit < 1) return 'baru saja';
  if (menit < 60) return Math.round(menit) + ' menit lalu';
  if (menit < 48 * 60) return Math.round(menit / 60) + ' jam lalu';
  return Math.round(menit / 1440) + ' hari lalu';
}
/** Aplikasi Android memicu event "nurahp" setiap memperbarui window.NuraHP (mis. kembali dari Setelan HP). */
window.addEventListener('nurahp', function () {
  var lama = document.getElementById('info-hp');
  if (!lama) return;
  var wadah = document.createElement('div');
  wadah.innerHTML = infoNotifHp();
  var baru = wadah.firstChild;
  if (!baru) return lama.parentNode.removeChild(lama);
  if (baru.getAttribute('data-status') === lama.getAttribute('data-status') && baru.tagName === lama.tagName) return;
  if (lama.open) baru.open = true;
  lama.parentNode.replaceChild(baru, lama);
});

/** Tab halaman Notifikasi yang boleh dibuka peran ini. */
function tabNotif(params) {
  var staf = S.user.peran !== 'SISWA';
  return staf && (params.tab === 'kirim' || params.tab === 'terkirim') ? params.tab : S.user.peran === 'ADMIN' && params.tab === 'pengingat' ? 'pengingat' : 'masuk';
}
VIEWS.notifikasi = {
  baca: function (params) { return [[{ masuk: 'notif.daftar', kirim: 'notif.opsi', terkirim: 'notif.terkirim', pengingat: 'notif.pengingat' }[tabNotif(params)]]]; },
  sesudah: function (params, aksi) { return aksi === 'notif.kirim' ? [['notif.terkirim']] : this.baca(params); },
  penyunting: function (params) { return tabNotif(params) === 'kirim'; },
  render: function (el, params) {
    var staf = S.user.peran !== 'SISWA';
    var admin = S.user.peran === 'ADMIN';
    var tab = tabNotif(params);
    var kepala = pageHead('Notifikasi', staf ? 'Pemberitahuan untuk Anda, serta pesan untuk siswa dan kelas.' : 'Pesan dari trainer dan admin, serta pemberitahuan jadwal.',
      staf && tab !== 'kirim' ? '<button class="btn" id="tulis-notif">' + ikon('kirim') + 'Kirim notifikasi</button>' : '') +
      (staf ? '<div class="tabs">' + [['masuk', 'Kotak masuk'], ['kirim', 'Kirim'], ['terkirim', 'Terkirim']].concat(admin ? [['pengingat', '⏰ Pengingat les']] : []).map(function (t) {
        return '<button type="button" data-tab="' + t[0] + '" class="' + (t[0] === tab ? 'active' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div>' : '');
    var pasangKepala = function () {
      $all('.tabs [data-tab]', el).forEach(function (b) { b.onclick = function () { go('notifikasi', { tab: b.dataset.tab }, true); }; });
      if ($('#tulis-notif', el)) $('#tulis-notif', el).onclick = function () { go('notifikasi', { tab: 'kirim' }); };
    };
    var belumAda = function (e) {
      if (!serverTanpaNotif(e)) throw e;
      NOTIF.tidakAda = true;
      el.innerHTML = kepala + alertHtml(S.user.peran === 'ADMIN'
        ? 'Server LMS belum mendukung notifikasi. Perbarui kode Apps Script ke versi 1.6: tempel ulang <b>Kode.gs</b>, simpan, lalu <b>Terapkan → Kelola penerapan → Versi baru</b>.'
        : 'Fitur notifikasi sedang disiapkan admin. Silakan coba lagi nanti.', 'warn');
      pasangKepala();
    };
    if (tab === 'kirim') return renderNotifKirim(el, kepala, params, pasangKepala).catch(belumAda);
    if (tab === 'terkirim') return renderNotifTerkirim(el, kepala, pasangKepala).catch(belumAda);
    if (tab === 'pengingat') return renderNotifPengingat(el, kepala, pasangKepala);
    return rpc('notif.daftar').catch(belumAda).then(function (d) {
      if (!d) return;
      el.innerHTML = kepala + infoNotifHp() + kartuNotifPerangkat() + infoPengingatLes(d.pengingat) + pengaturBunyiHtml() + '<div class="card">' +
        (d.item.length ? '<ul class="list notif-list">' + d.item.map(itemNotifHtml).join('') + '</ul>' : kosongHtml('Belum ada notifikasi.')) + '</div>';
      pasangKepala();
      if ($('#izin-notif', el)) $('#izin-notif', el).onclick = mintaIzinNotifPerangkat;
      isiKartuPush();
      pasangPengaturBunyi(el);
      $all('[data-tautan]', el).forEach(function (b) { b.onclick = function () { bukaTautanNotif(b.dataset.tautan, b.dataset.tautanId); }; });
      if (d.terakhir && d.terakhir > NOTIF.terakhir) NOTIF.terakhir = d.terakhir;
      pushSejakIdb(d.terakhir);
      NOTIF.sudah = true;
      NOTIF.waktuCek = Date.now();
      if (!d.baru) return aturLencanaNotif(0);
      rpc('notif.dibaca', { sampai: d.terakhir }).then(function () {
        aturLencanaNotif(0);
        ubahData('notif.daftar', {}, function (x) {
          if (x.terakhir !== d.terakhir) return;
          x.baru = 0;
          x.item.forEach(function (n) { n.baru = false; });
        });
      }).catch(function () {});
    });
  },
};

var NOTIF_TEMPLAT = {
  libur: { judul: 'Kelas diliburkan', pesan: 'Pertemuan [hari, tanggal] diliburkan karena [alasan].\nMateri akan dilanjutkan pada pertemuan berikutnya.', tautan: 'jadwal' },
  tugas: { judul: 'Pengingat tugas', pesan: 'Jangan lupa mengumpulkan [nama tugas] paling lambat [hari, jam].\nTugas dikumpulkan melalui menu Evaluasi.', tautan: 'evaluasi' },
  ruang: { judul: 'Perubahan ruang', pesan: 'Pertemuan [mapel] hari ini pindah ke [ruang]. Terima kasih.', tautan: 'jadwal' },
};

function renderNotifKirim(el, kepala, params, pasangKepala) {
  return rpc('notif.opsi').then(function (o) {
    var admin = S.user.peran === 'ADMIN';
    var labelSasaran = { SEMUA: 'Semua pengguna', PERAN: 'Peran', KELAS: 'Kelas', PENGGUNA: 'Pengguna tertentu' };
    var kelasAwal = params.kelas || (o.kelas.length === 1 ? o.kelas[0].id : '');
    el.innerHTML = kepala + '<div class="card" style="max-width:820px"><div class="card-body"><form class="form" id="form-notif">' +
      (admin ? '<div class="field"><span>Kirim ke</span><div class="seg">' + o.sasaran.map(function (x) {
        return '<label><input type="radio" name="sasaran" value="' + x + '"' + (x === 'KELAS' ? ' checked' : '') + '><span>' + labelSasaran[x] + '</span></label>';
      }).join('') + '</div></div>' : '') +
      '<div class="field" data-panel="PERAN" hidden><span>Peran penerima</span><div class="pill-list">' + ['SISWA', 'TRAINER', 'ADMIN'].map(function (p) {
        return '<label class="check"><input type="checkbox" data-array name="peran" value="' + p + '"' + (p === 'SISWA' ? ' checked' : '') + '><span>' + PERAN_LABEL[p] + '</span></label>';
      }).join('') + '</div></div>' +
      '<div class="field" data-panel="KELAS"><span>Kelas penerima</span>' + (o.kelas.length ? '<div class="checklist">' + o.kelas.map(function (k) {
        return '<label><input type="checkbox" data-array name="kelas" value="' + esc(k.id) + '"' + (k.id === kelasAwal ? ' checked' : '') + '><span class="grow"><b>' + esc(k.nama) + '</b> <span class="muted small">' + k.siswa + ' siswa</span></span>' +
          (o.wa && k.waGrup ? '<span class="badge b-ok" title="Kelas ini memiliki grup WhatsApp">WA</span>' : '') + '</label>';
      }).join('') + '</div><small>Siswa kelas dan trainer pengampunya ikut menerima.</small>' : '<div class="empty">Belum ada kelas yang Anda ampu.</div>') + '</div>' +
      (admin ? '<div class="field" data-panel="PENGGUNA" hidden><span>Penerima</span><input class="input" id="cari-penerima" placeholder="Cari nama, peran, atau kelas…" style="margin-bottom:6px"><div class="checklist">' + o.pengguna.map(function (u) {
        return '<label data-cari="' + esc((u.nama + ' ' + PERAN_LABEL[u.peran] + ' ' + u.kelas).toLowerCase()) + '"><input type="checkbox" data-array name="pengguna" value="' + esc(u.id) + '"><span class="grow">' + esc(u.nama) +
          ' <span class="muted small">' + PERAN_LABEL[u.peran] + (u.kelas ? ' · ' + esc(u.kelas) : '') + '</span></span></label>';
      }).join('') + '</div><small id="jumlah-penerima">0 dipilih</small></div>' : '') +
      '<div class="field"><span>Isi cepat</span><div class="pill-list">' +
      '<button type="button" class="btn sm out" data-jadwal="' + esc(o.hariIni) + '">🗓️ Jadwal hari ini</button>' +
      '<button type="button" class="btn sm out" data-jadwal="' + esc(o.besok) + '">🗓️ Jadwal besok</button>' +
      '<button type="button" class="btn sm out" data-templat="libur">Kelas libur</button>' +
      '<button type="button" class="btn sm out" data-templat="ruang">Pindah ruang</button>' +
      '<button type="button" class="btn sm out" data-templat="tugas">Pengingat tugas</button></div>' +
      '<small>Tombol jadwal mengisi otomatis dari jadwal satu kelas yang dipilih. Teks di dalam [ ] silakan diganti.</small></div>' +
      '<label class="field"><span>Judul</span><input class="input" name="judul" maxlength="100" required placeholder="mis. Jadwal malam ini — XII UTBK"></label>' +
      '<label class="field"><span>Pesan</span><textarea class="input" name="pesan" rows="7" maxlength="2000" required placeholder="Tulis pesan untuk penerima…"></textarea></label>' +
      '<div class="row"><label class="field"><span>Tombol di notifikasi</span><select class="input" name="tautan"><option value="">Tidak ada</option>' +
      Object.keys(NOTIF_TAUTAN).map(function (t) { return '<option value="' + t + '">' + NOTIF_TAUTAN[t] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Waktu kirim</span><select class="input" id="kapan"><option value="">Sekarang</option><option value="nanti">Jadwalkan…</option></select></label></div>' +
      '<label class="field" id="field-tampil" hidden><span>Tampilkan pada</span><input class="input" type="datetime-local" name="tampil"><small>Notifikasi baru terlihat oleh penerima pada waktu ini (paling lambat 30 hari ke depan).</small></label>' +
      (o.wa ? '<label class="check" id="cek-wa"><input type="checkbox" name="kirimWa"><span>💬 Teruskan juga ke grup WhatsApp kelas<br><span class="muted small">Hanya kelas bertanda WA. Pesan WhatsApp yang sudah terkirim tidak dapat ditarik.</span></span></label>' : '') +
      '<div><button class="btn" type="submit">' + ikon('kirim') + 'Kirim notifikasi</button></div></form></div></div>';
    pasangKepala();
    var form = $('#form-notif', el);
    var sasaran = function () { var r = $('input[name=sasaran]:checked', form); return r ? r.value : 'KELAS'; };
    var kelasDipilih = function () { return $all('input[name=kelas]:checked', form).map(function (c) { return c.value; }); };
    var aturPanel = function () {
      var s = sasaran();
      $all('[data-panel]', form).forEach(function (p) { p.hidden = p.dataset.panel !== s; });
      if ($('#cek-wa', form)) $('#cek-wa', form).hidden = s !== 'KELAS';
      $all('[data-jadwal]', form).forEach(function (b) { b.hidden = s !== 'KELAS'; });
    };
    $all('input[name=sasaran]', form).forEach(function (r) { r.onchange = aturPanel; });
    aturPanel();
    var cari = $('#cari-penerima', form);
    if (cari) {
      cari.oninput = function () {
        var q = cari.value.trim().toLowerCase();
        $all('[data-cari]', form).forEach(function (l) { l.hidden = !!q && l.dataset.cari.indexOf(q) < 0; });
      };
      $all('input[name=pengguna]', form).forEach(function (c) {
        c.onchange = function () { $('#jumlah-penerima', form).textContent = $all('input[name=pengguna]:checked', form).length + ' dipilih'; };
      });
    }
    $('#kapan', form).onchange = function () { $('#field-tampil', form).hidden = this.value !== 'nanti'; };
    var isi = function (t) {
      form.judul.value = t.judul;
      form.pesan.value = t.pesan;
      form.tautan.value = t.tautan || '';
    };
    $all('[data-templat]', form).forEach(function (b) { b.onclick = function () { isi(NOTIF_TEMPLAT[b.dataset.templat]); form.pesan.focus(); }; });
    var isiJadwal = function (tombol, tanggal) {
      var k = kelasDipilih();
      if (k.length !== 1) return toast('Pilih tepat satu kelas untuk mengisi jadwal otomatis.', 'err');
      var kerja = function () { return rpc('notif.templatJadwal', { kelasId: k[0], tanggal: tanggal }).then(isi); };
      return tombol ? sibuk(tombol, kerja) : kerja().catch(function (e) { toast(e.message, 'err'); });
    };
    $all('[data-jadwal]', form).forEach(function (b) { b.onclick = function () { isiJadwal(b, b.dataset.jadwal); }; });
    if (params.kelas && params.tanggal && kelasDipilih().length === 1) isiJadwal(null, params.tanggal);

    form.onsubmit = function (e) {
      e.preventDefault();
      var f = bacaForm(form);
      var s = sasaran();
      var nanti = $('#kapan', form).value === 'nanti';
      if (nanti && !f.tampil) return toast('Isi waktu tampil, atau pilih "Sekarang".', 'err');
      var data = {
        judul: f.judul,
        pesan: f.pesan,
        tautan: f.tautan,
        sasaran: s,
        sasaranIds: s === 'PERAN' ? f.peran || [] : s === 'KELAS' ? f.kelas || [] : s === 'PENGGUNA' ? f.pengguna || [] : [],
        kirimWa: s === 'KELAS' && !!f.kirimWa,
        tampil: nanti ? f.tampil : '',
      };
      sibuk($('button[type=submit]', form), function () {
        return rpc('notif.kirim', data).then(function (r) {
          toast(r.terjadwal ? 'Notifikasi dijadwalkan ' + fmtWaktu(r.terjadwal) + ' untuk ' + r.penerima + ' orang.' : 'Notifikasi terkirim ke ' + r.penerima + ' orang.', 'ok');
          if (r.wa) {
            toast(r.wa.terkirim ? 'Diteruskan ke ' + r.wa.terkirim + ' grup WhatsApp.' + (r.wa.gagal ? ' ' + r.wa.gagal + ' gagal: ' + r.wa.alasan : '') : 'WhatsApp gagal: ' + (r.wa.alasan || 'periksa menu WhatsApp') + '. Dicoba ulang otomatis.', r.wa.gagal ? 'err' : 'ok');
          }
          if (r.waTerjadwal) toast('Pesan WhatsApp ikut dikirim pada waktu yang sama.', 'ok');
          if (r.tanpaGrup && r.tanpaGrup.length) toast('Tidak diteruskan ke WhatsApp (belum ada grup): ' + r.tanpaGrup.join(', ') + '.', 'err');
          go('notifikasi', { tab: 'terkirim' }, true);
        });
      });
    };
  });
}

function renderNotifTerkirim(el, kepala, pasangKepala) {
  return rpc('notif.terkirim').then(function (d) {
    var admin = S.user.peran === 'ADMIN';
    el.innerHTML = kepala + '<div class="card">' + (d.item.length ? '<ul class="list notif-list">' + d.item.map(function (n, i) {
      var status = n.terjadwal ? '<span class="badge b-warn">Terjadwal · ' + fmtWaktu(n.tampil) + '</span>' : '<span class="badge b-info" title="Penerima yang sudah membuka daftar notifikasinya">Dilihat ' + n.dibaca + '/' + n.penerima + '</span>';
      var wa = n.wa ? '<span class="badge ' + (n.wa.gagal ? 'b-danger' : n.wa.antre ? 'b-info' : 'b-ok') + '">WhatsApp: ' +
        [n.wa.terkirim ? n.wa.terkirim + ' terkirim' : '', n.wa.antre ? n.wa.antre + ' menunggu' : '', n.wa.gagal ? n.wa.gagal + ' gagal/batal' : ''].filter(Boolean).join(', ') + '</span>' : '';
      return '<li class="notif"><span class="notif-ikon">' + (NOTIF_IKON[n.jenis] || '🔔') + '</span><div class="grow">' +
        '<div class="notif-judul"><b>' + esc(n.judul) + '</b></div><div class="notif-pesan">' + linkify(n.pesan) + '</div>' +
        '<div class="muted small">' + (n.milikSaya ? '' : esc(n.pengirim) + ' · ') + 'Untuk ' + esc(n.untuk) + ' (' + n.penerima + ' orang) · ' + fmtWaktu(n.dibuat) + '</div>' +
        '<div class="pill-list" style="margin-top:6px">' + status + wa + '</div></div>' +
        (n.milikSaya || admin ? '<button type="button" class="btn sm ghost" data-tarik="' + i + '">Tarik</button>' : '') + '</li>';
    }).join('') + '</ul>' : kosongHtml('Belum ada notifikasi yang dikirim.')) + '</div>';
    pasangKepala();
    $all('[data-tarik]', el).forEach(function (b) {
      b.onclick = function () {
        var n = d.item[+b.dataset.tarik];
        konfirmasi('Tarik notifikasi <b>' + esc(n.judul) + '</b>? Notifikasi hilang dari aplikasi penerima.' + (n.wa ? ' Pesan WhatsApp yang belum terkirim ikut dibatalkan; yang sudah terkirim tidak dapat ditarik.' : ''), { ya: 'Tarik', bahaya: true }).then(function (ya) {
          if (!ya) return;
          rpc('notif.hapus', { id: n.id }).then(function () { toast('Notifikasi ditarik.', 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
        });
      };
    });
  });
}

/* Notifikasi → Pengingat les (admin) */
var PENGINGAT_STATUS = {
  TERKIRIM: ['b-ok', 'Terkirim'],
  SEGERA: ['b-info', 'Segera dikirim'],
  MENUNGGU: ['b-brand', 'Terjadwal'],
  LEWAT: ['', 'Sudah dimulai'],
  TANPA_PENERIMA: ['b-warn', 'Tidak ada siswa aktif'],
  NONAKTIF: ['', 'Pengingat nonaktif'],
};
var PENGINGAT_MENIT = [30, 60, 90, 120, 180, 240, 300, 360, 720, 1440];

function renderNotifPengingat(el, kepala, pasangKepala) {
  return rpc('notif.pengingat').then(function (d) {
    var menitOpsi = PENGINGAT_MENIT.indexOf(d.menit) < 0 ? PENGINGAT_MENIT.concat([d.menit]).sort(function (a, b) { return a - b; }) : PENGINGAT_MENIT;
    var kondisi = !d.aktif ? alertHtml('Pengingat les sedang <b>nonaktif</b>. Siswa tidak menerima pengingat sebelum kelas.', 'warn')
      : !d.pemicuAktif ? alertHtml('Pemicu otomatis belum terpasang, jadi pengingat belum terkirim sendiri. Klik <b>Simpan</b> sekali untuk memasangnya (bila diminta, berikan izin di Google).', 'warn')
      : alertHtml('✅ Berjalan otomatis' + (d.terakhir ? ' · terakhir ' + fmtWaktu(d.terakhir) : '') + '.', 'ok');
    var baris = d.jadwal.map(function (x) {
      var st = PENGINGAT_STATUS[x.status] || ['', x.status];
      return '<tr><td><b>' + esc(x.kelas) + '</b><div class="small muted">' + esc(x.mapel) + (x.trainer ? ' · ' + esc(x.trainer) : '') + '</div></td>' +
        '<td class="nowrap">' + fmtTgl(x.tanggal, { tanpaTahun: true }) + '<div class="small muted">' + esc(x.jam) + '</div></td>' +
        '<td class="nowrap">' + fmtWaktu(x.kirim) + '</td>' +
        '<td><span class="badge ' + st[0] + '">' + st[1] + '</span></td>' +
        '<td class="nowrap">' + x.penerima + ' orang' + (x.status === 'TERKIRIM' ? '<div class="small muted">dilihat ' + x.dilihat + '</div>' : '') + '</td></tr>';
    }).join('');
    el.innerHTML = kepala + '<div class="grid g2"><div class="card"><div class="card-head"><h2>⏰ Pengingat les otomatis</h2></div><div class="card-body"><form class="form" id="form-pengingat">' +
      kondisi +
      '<label class="check"><input type="checkbox" name="aktif"' + (d.aktif ? ' checked' : '') + '><span><b>Kirim pengingat sebelum setiap kelas dimulai</b><br><span class="muted small">Muncul di lonceng notifikasi aplikasi, dan sebagai notifikasi HP (aplikasi Android, iPhone dari Layar Utama) walau aplikasi ditutup.</span></span></label>' +
      '<label class="field"><span>Waktu pengingat</span><select class="input" name="menit">' + menitOpsi.map(function (n) {
        return '<option value="' + n + '"' + (n === d.menit ? ' selected' : '') + '>' + labelMenit(n) + ' sebelum kelas dimulai</option>';
      }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" name="trainer"' + (d.trainer ? ' checked' : '') + '><span>Trainer pengajar ikut menerima pengingat</span></label>' +
      '<div class="actions"><button class="btn" type="submit">Simpan</button><button class="btn out" type="button" id="periksa-pengingat"' + (d.aktif ? '' : ' disabled') + '>Periksa & kirim sekarang</button></div>' +
      '</form></div></div>' +
      '<div class="card"><div class="card-head"><h2>Cara kerja</h2></div><div class="card-body small stack">' +
      '<p>Tepat ' + labelMenit(d.menit) + ' sebelum setiap pertemuan dimulai, server mengirim pengingat ke <b>siswa kelas itu</b>' + (d.trainer ? ' dan <b>trainer pengajarnya</b>' : '') + '. Sesi PTS diingatkan ke siswa & trainernya saja. Pertemuan yang baru dibuat atau dipindah kurang dari ' + labelMenit(d.menit) + ' sebelum dimulai diingatkan dalam ±10 menit.</p>' +
      '<p>Isi pengingat: jam, mata pelajaran, ruang & lokasi, trainer, serta catatan pertemuan. Pertemuan kelas yang sama yang berurutan (jeda ≤ 30 menit) digabung dalam satu pengingat.</p>' +
      '<p>Pertemuan yang <b>dibatalkan</b> tidak diingatkan. Bila jadwal <b>dipindah</b>, pengingat dikirim lagi sesuai waktu barunya.</p>' +
      '<p class="muted">Pengingat ke grup WhatsApp kelas diatur terpisah di menu WhatsApp.</p></div></div></div>' +
      '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Jadwal pengingat</h2><span class="muted small">pertemuan 2 hari ke depan</span></div>' +
      (d.jadwal.length ? '<div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Kelas</th><th>Pertemuan</th><th>Pengingat</th><th>Status</th><th>Penerima</th></tr></thead><tbody>' + baris + '</tbody></table></div>'
        : '<div class="card-body">' + kosongHtml('Tidak ada pertemuan dalam 2 hari ke depan.') + '</div>') + '</div>';
    pasangKepala();
    var f = $('#form-pengingat', el);
    f.onsubmit = function (e) {
      e.preventDefault();
      var data = bacaForm(f);
      sibuk($('button[type=submit]', f), function () {
        return rpc('notif.pengingat.simpan', { aktif: !!data.aktif, menit: Number(data.menit), trainer: !!data.trainer }).then(function (s) {
          toast(s.aktif ? 'Pengingat les aktif: ' + labelMenit(s.menit) + ' sebelum kelas.' : 'Pengingat les dimatikan.', 'ok');
          renderView();
        });
      });
    };
    $('#periksa-pengingat', el).onclick = function () {
      var b = this;
      sibuk(b, function () {
        return rpc('notif.pengingat.jalankan', {}).then(function (r) {
          toast(r.dibuat ? r.dibuat + ' pengingat dikirim ke ' + r.penerima + ' orang.' : 'Tidak ada pengingat yang jatuh tempo saat ini.', 'ok');
          renderView();
        });
      });
    };
  }).catch(function (e) {
    if (!serverTanpaNotif(e)) throw e;
    el.innerHTML = kepala + alertHtml('Server LMS belum mendukung pengingat les otomatis (perlu versi 1.10). Perbarui kode Apps Script:', 'warn') + '<div class="card" style="margin-top:12px"><div class="card-body">' + langkahPerbaruiServer() + '</div></div>';
    pasangKepala();
  });
}

/* ---------------------------------------------------------------- Mulai */
/** Browser lama (Chrome < 84, Safari < 14.1) belum mengenal gap pada flex: jaraknya diganti margin (lihat akhir Styles.css). */
function tandaiTanpaGap() {
  var d = document.createElement('div');
  d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
  d.appendChild(document.createElement('div'));
  d.appendChild(document.createElement('div'));
  document.body.appendChild(d);
  if (d.scrollHeight !== 1) document.documentElement.classList.add('tanpa-gap');
  document.body.removeChild(d);
}
/** Akun yang sedang masuk (dari jawaban server). */
function akunSiap(user) {
  S.user = user;
  jadwalkanSimpan();
}
/** Pesan bila server tidak dapat dihubungi saat aplikasi dibuka. */
function galatAwalHtml(e) {
  var ulang = '<button type="button" class="btn sm out" id="coba-lagi">Coba lagi</button>';
  if (!MODE_GAS && navigator.onLine === false) return alertHtml('<b>Tidak ada koneksi internet.</b> Periksa data seluler atau Wi-Fi, lalu coba lagi. ' + ulang, 'warn');
  return alertHtml('Aplikasi belum siap: ' + esc(e.message) + '. ' + (MODE_GAS ? 'Pastikan admin telah menjalankan fungsi <b>setup</b>.' : ulang), 'err');
}
/** Halaman masuk sudah tampil; nama lembaga & versi server menyusul. */
function muatInfoMasuk() {
  return rpc('app.info').then(function (info) {
    terimaInfo(info);
    if ($('#coba-lagi')) $('#login-msg').innerHTML = '';
  }).catch(function (e) {
    if (S.user || !$('#login-msg')) return; // pengguna sudah masuk lebih dulu
    $('#login-msg').innerHTML = galatAwalHtml(e);
    if ($('#coba-lagi')) $('#coba-lagi').onclick = function () { sibuk(this, muatInfoMasuk); };
  });
}
/** Sesi ada, tetapi belum ada apa pun di perangkat: akun, info, dan beranda diminta sekaligus. */
function muatPertama() {
  var akun = Promise.all([rpc('app.info'), rpc('auth.saya')]);
  if (S.route.name === 'beranda') DATA_BERANDA.forEach(function (x) { siapkanDulu(x[0], x[1]); });
  return akun.then(function (r) {
    terimaInfo(r[0]);
    akunSiap(r[1].user);
    if (S.user.wajibGantiSandi) return renderGantiSandiWajib();
    renderView();
  }).catch(function (e) {
    if (e.kode === 'AUTH' || e.kode === 'GANTI_SANDI') return; // halaman masuk / ganti kata sandi sudah tampil
    document.getElementById('app').innerHTML = '<div class="content">' + galatAwalHtml(e) + '</div>';
    if ($('#coba-lagi')) $('#coba-lagi').onclick = function () { sibuk(this, muatPertama); };
  });
}
/** Aplikasi sudah tampil dari simpanan: pastikan sesinya masih berlaku, dan perbarui akun & info di latar belakang. */
function periksaAkun() {
  rpc('app.info').then(terimaInfo).catch(function () { /* data terakhir tetap dipakai */ });
  rpc('auth.saya').then(function (r) {
    var lama = S.user;
    akunSiap(r.user);
    if (S.user.wajibGantiSandi) return renderGantiSandiWajib();
    if (lama.id !== S.user.id || lama.peran !== S.user.peran) {
      renderShell();
      return renderView();
    }
    if ($('.side-foot .who b')) $('.side-foot .who b').textContent = S.user.nama;
  }).catch(function () { /* sesi berakhir: halaman masuk sudah tampil; server tidak terjangkau: lihat infoLuring */ });
}
function mulaiAplikasi() {
  try { sessionStorage.removeItem('nura_ulang'); } catch (e) { /* tidak tersedia */ } // aplikasi terunduh utuh (lihat NURA_GAGAL)
  tandaiTanpaGap();
  muatDariPerangkat();
  var awal = function (hash) {
    S.route = parseHash(hash);
    if (!S.token) {
      renderLogin();
      return muatInfoMasuk();
    }
    if (!S.user) return muatPertama();
    document.title = S.info.nama + ' — LMS';
    gambarHalaman({ segar: true });
    periksaAkun();
  };
  if (!MODE_GAS) {
    // Tombol kembali/maju browser & tautan langsung ke halaman tertentu. Posisi baca dikembalikan sendiri (lihat go).
    try { history.scrollRestoration = 'manual'; } catch (e) { /* tidak didukung */ }
    window.addEventListener('popstate', function (e) {
      if (!S.user) return;
      var tujuan = location.hash.replace(/^#/, '');
      if (jagaRiwayat(tujuan, function (h) { history.pushState(null, '', '#' + h); }, function (h) { history.replaceState(null, '', '#' + h); })) return;
      S.route = parseHash(tujuan);
      gambarHalaman({ gulir: (e.state && e.state.y) || 0 });
    });
    awal(location.hash.replace(/^#/, ''));
    if (document.readyState === 'complete') daftarkanRilis();
    else window.addEventListener('load', daftarkanRilis);
    return;
  }
  try {
    google.script.history.setChangeHandler(function (e) {
      if (!S.user) return;
      var h = e.location.hash;
      if (jagaRiwayat(h, function (x) { google.script.history.push({ h: x }, null, x); }, function (x) { google.script.history.replace({ h: x }, null, x); })) return;
      S.route = parseHash(h);
      renderView();
    });
    google.script.url.getLocation(function (loc) { awal(loc.hash); });
  } catch (e) {
    awal(location.hash);
  }
}
document.addEventListener('DOMContentLoaded', mulaiAplikasi);
