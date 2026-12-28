/**
 * Nura LMS v1.17.0 — Google Apps Script (server & database)
 * File gabungan dari src/*.js (dibuat oleh tools/build.mjs). Jangan diedit langsung;
 * ubah file di src/ lalu jalankan ulang build. Tampilannya ada di GitHub Pages, tidak di sini.
 */

// ===== 00_Config.js =====
/**
 * Nura LMS — Google Apps Script
 * Konfigurasi aplikasi & skema database (setiap tabel = satu tab di Google Spreadsheet).
 */

var APP = {
  NAMA_DEFAULT: 'Nura Education',
  VERSI: '1.17.0',
  SESI_HARI: 14, // lama sesi login
  CACHE_SESI_DETIK: 21600, // 6 jam (batas maksimum CacheService)
  CACHE_TABEL_DETIK: 1500, // 25 menit; disegarkan tiap 10 menit (dbHangatkanCache_), langsung dibuang saat datanya berubah
  PUTARAN_HASH: 200,
  MAKS_GAGAL_LOGIN: 6,
  JENDELA_GAGAL_LOGIN_DETIK: 600,
  TOLERANSI_KUIS_DETIK: 90,
  CBT_PERMANEN_DETIK: 240, // progres ujian CBT ditulis ke Sheets paling lambat tiap 4 menit (selebihnya di cache)
  CBT_CACHE_DETIK: 21600,
  MAKS_BARIS_LOG: 5000,
};

var PERAN = { ADMIN: 'ADMIN', TRAINER: 'TRAINER', SISWA: 'SISWA' };

/** Mata pelajaran kelas reguler (Kelas X, XI, XII), urutan bawaan rotasi mapel. */
var MAPEL_REGULER = ['Matematika', 'Fisika', 'Kimia', 'Biologi', 'Bahasa Inggris', 'Bahasa Indonesia'];

/**
 * Skema tabel. `kunci` = kolom identitas; `tipe` = konversi nilai sel:
 * bool, num, json, list (dipisah koma), date (YYYY-MM-DD), time (HH:MM), ts (ISO timestamp).
 * Kolom lain disimpan sebagai teks.
 */
var SKEMA = {
  Pengguna: {
    kunci: 'id',
    kolom: ['id', 'peran', 'nama', 'username', 'hashSandi', 'garam', 'kelasIds', 'telepon', 'aktif', 'wajibGantiSandi', 'dibuat', 'loginTerakhir'],
    tipe: { kelasIds: 'list', aktif: 'bool', wajibGantiSandi: 'bool', dibuat: 'ts', loginTerakhir: 'ts' },
  },
  Kelas: {
    kunci: 'id',
    kolom: ['id', 'nama', 'program', 'jenjang', 'deskripsi', 'trainerIds', 'modeRuang', 'ruangTetapId', 'aktif', 'dibuat', 'waGrup', 'waDijeda', 'rotasiMapel', 'mulaiRotasi'],
    tipe: { trainerIds: 'list', aktif: 'bool', dibuat: 'ts', waDijeda: 'bool', rotasiMapel: 'list', mulaiRotasi: 'date' },
  },
  Ruang: {
    kunci: 'id',
    kolom: ['id', 'nama', 'kapasitas', 'lokasi', 'urutan', 'aktif', 'cadangan'],
    tipe: { kapasitas: 'num', urutan: 'num', aktif: 'bool', cadangan: 'bool' },
  },
  // Trainer pengampu per mata pelajaran (jenjang kosong = semua jenjang).
  Pengampu: {
    kunci: 'id',
    kolom: ['id', 'mapel', 'jenjang', 'trainerId'],
    tipe: {},
  },
  PolaJadwal: {
    kunci: 'id',
    kolom: ['id', 'kelasId', 'hari', 'mulai', 'selesai', 'mapel', 'trainerId', 'aktif'],
    tipe: { hari: 'num', mulai: 'time', selesai: 'time', aktif: 'bool' },
  },
  Pertemuan: {
    kunci: 'id',
    // jenis: '' = pertemuan kelas, 'PTS' = Private Tutoring Session (kelasId kosong, siswaId & ptsId terisi)
    // sumber: OTOMATIS (pola mingguan), MANUAL, PTS, UNGGAHAN (dari file jadwal; unggahanId = baris UnggahanJadwal)
    kolom: ['id', 'slotId', 'kelasId', 'tanggal', 'mulai', 'selesai', 'mapel', 'trainerId', 'ruangId', 'status', 'sumber', 'terkunci', 'catatan', 'jurnal', 'diubahOleh', 'diubah', 'jenis', 'siswaId', 'ptsId', 'unggahanId'],
    tipe: { tanggal: 'date', mulai: 'time', selesai: 'time', terkunci: 'bool', diubah: 'ts' },
  },
  // Riwayat file jadwal yang diunggah admin. cakupan = {kelasId: [dari, sampai]}: pada masa itu jadwal kelas mengikuti
  // file ini, jadi pola mingguannya tidak membuat pertemuan. Lihat 20_JadwalUnggah.js.
  UnggahanJadwal: {
    kunci: 'id',
    kolom: ['id', 'kunciKirim', 'namaFile', 'dari', 'sampai', 'cakupan', 'jumlah', 'notifIds', 'oleh', 'dibuat'],
    tipe: { dari: 'date', sampai: 'date', cakupan: 'json', jumlah: 'num', notifIds: 'list', dibuat: 'ts' },
  },
  // Permintaan Private Tutoring Session dari siswa
  PTS: {
    kunci: 'id',
    kolom: ['id', 'siswaId', 'mapel', 'topik', 'tanggal', 'mulai', 'durasi', 'alternatif', 'status', 'trainerId', 'pertemuanId', 'alasan', 'dibuat', 'diproses', 'diprosesOleh'],
    tipe: { tanggal: 'date', mulai: 'time', durasi: 'num', dibuat: 'ts', diproses: 'ts' },
  },
  Presensi: {
    kunci: 'id',
    kolom: ['id', 'pertemuanId', 'siswaId', 'status', 'catatan', 'dicatat'],
    tipe: { dicatat: 'ts' },
  },
  Materi: {
    kunci: 'id',
    kolom: ['id', 'kelasId', 'mapel', 'judul', 'deskripsi', 'tipe', 'url', 'fileId', 'namaFile', 'ukuran', 'trainerId', 'terbit', 'dibuat', 'diubah', 'diubahOleh', 'isiDiubah'],
    tipe: { ukuran: 'num', terbit: 'bool', dibuat: 'ts', diubah: 'ts', isiDiubah: 'ts' },
  },
  Evaluasi: {
    kunci: 'id',
    // cbt = mode Ujian CBT (token, satu soal per layar, simpan otomatis, pelanggaran, pemantauan pengawas).
    // bagian = [{nama, durasiMenit, ambang}] (subtes); waktuPerBagian = tiap bagian berwaktu sendiri & berurutan.
    // berkasSumber = file PDF/Word yang dibaca menjadi soal; hanya untuk staf (bisa memuat kunci), tidak pernah dikirim ke siswa.
    kolom: ['id', 'kelasId', 'mapel', 'judul', 'deskripsi', 'tipe', 'mulai', 'tenggat', 'durasiMenit', 'kkm', 'acakSoal', 'tampilkanKunci', 'terbit', 'trainerId', 'dibuat', 'lampiran',
      'cbt', 'token', 'acakOpsi', 'maksPelanggaran', 'minMenit', 'sembunyikanNilai', 'kunciPerangkat', 'bagian', 'waktuPerBagian', 'berkasSumber'],
    tipe: {
      mulai: 'ts', tenggat: 'ts', durasiMenit: 'num', kkm: 'num', acakSoal: 'bool', tampilkanKunci: 'bool', terbit: 'bool', dibuat: 'ts', lampiran: 'json',
      cbt: 'bool', acakOpsi: 'bool', maksPelanggaran: 'num', minMenit: 'num', sembunyikanNilai: 'bool', kunciPerangkat: 'bool', bagian: 'json', waktuPerBagian: 'bool', berkasSumber: 'json',
    },
  },
  Soal: {
    kunci: 'id',
    // tipe: PG, PGK (pilihan ganda kompleks), BS (benar/salah per pernyataan), ISIAN (isian singkat), ESAI.
    // kunciJamak: PGK = [indeks benar], BS = [true/false per pernyataan], ISIAN = [jawaban yang diterima].
    // labelBs: dua pilihan tiap pernyataan BS bila bukan Benar/Salah, mis. ["Ya", "Tidak"] (yang pertama = true).
    // poinOpsi: PG dengan poin per pilihan (mis. TKP 1–5).
    // gambar = gambar tambahan [{fileId, namaFile, lebar}]; urutan [GAMBAR n] di teks = lampiran bergambar (bila ada) lalu gambar.
    kolom: ['id', 'evaluasiId', 'urutan', 'tipe', 'pertanyaan', 'opsi', 'kunci', 'bobot', 'pembahasan', 'lampiran', 'bagian', 'kunciJamak', 'poinOpsi', 'gambar', 'labelBs'],
    tipe: { urutan: 'num', opsi: 'json', kunci: 'num', bobot: 'num', lampiran: 'json', kunciJamak: 'json', poinOpsi: 'json', gambar: 'json', labelBs: 'json' },
  },
  Jawaban: {
    kunci: 'id',
    kolom: ['id', 'evaluasiId', 'siswaId', 'jawaban', 'skorEsai', 'teks', 'url', 'fileId', 'namaFile', 'mulai', 'dikumpulkan', 'terlambat', 'nilaiOtomatis', 'nilaiManual', 'nilaiAkhir', 'status', 'umpanBalik', 'dinilaiOleh', 'dinilai', 'lampiranEsai',
      'progres', 'pelanggaran', 'logPelanggaran', 'perangkat', 'terkunci', 'tambahanMenit', 'bagianAktif', 'mulaiBagian', 'aktif', 'diakhiriOleh'],
    tipe: {
      progres: 'json',
      pelanggaran: 'num',
      logPelanggaran: 'json',
      terkunci: 'bool',
      tambahanMenit: 'num',
      bagianAktif: 'num',
      mulaiBagian: 'ts',
      aktif: 'ts',
      jawaban: 'json',
      lampiranEsai: 'json',
      skorEsai: 'json',
      mulai: 'ts',
      dikumpulkan: 'ts',
      terlambat: 'bool',
      nilaiOtomatis: 'num',
      nilaiManual: 'num',
      nilaiAkhir: 'num',
      dinilai: 'ts',
    },
  },
  Sesi: {
    kunci: 'token',
    kolom: ['token', 'userId', 'dibuat', 'kedaluwarsa'],
    tipe: { dibuat: 'ts', kedaluwarsa: 'ts' },
  },
  Pengaturan: {
    kunci: 'kunci',
    kolom: ['kunci', 'nilai', 'keterangan'],
    tipe: {},
  },
  /** Antrean & riwayat pesan WhatsApp (pengingat jadwal, kabar perubahan, pesan manual). */
  PesanWA: {
    kunci: 'id',
    kolom: ['id', 'jenis', 'kunciUnik', 'kelasId', 'pertemuanId', 'tujuan', 'pesan', 'status', 'jadwalKirim', 'dikirim', 'percobaan', 'respons', 'dibuat', 'oleh'],
    tipe: { jadwalKirim: 'ts', dikirim: 'ts', percobaan: 'num', dibuat: 'ts' },
  },
  /**
   * Notifikasi di aplikasi. sasaran: SEMUA, PERAN (sasaranIds = peran), KELAS (sasaranIds = id kelas; siswa & trainernya),
   * SISWA_KELAS (sasaranIds = id kelas; hanya siswanya), PENGGUNA (sasaranIds = id pengguna). tampil = waktu notifikasi mulai terlihat (bisa dijadwalkan).
   */
  Notifikasi: {
    kunci: 'id',
    // kunci: penanda pengingat les otomatis (agar satu pertemuan tidak diingatkan dua kali)
    kolom: ['id', 'jenis', 'judul', 'pesan', 'sasaran', 'sasaranIds', 'pengirimId', 'pengirimNama', 'dibuat', 'tampil', 'tautan', 'waIds', 'tautanId', 'kunci'],
    tipe: { sasaranIds: 'list', dibuat: 'ts', tampil: 'ts', waIds: 'list' },
  },
  /** Satu baris per pengguna: notifikasi yang tampil sebelum `terakhir` dianggap sudah dibaca. */
  NotifDibaca: {
    kunci: 'userId',
    kolom: ['userId', 'terakhir'],
    tipe: { terakhir: 'ts' },
  },
  /** Perangkat penerima notifikasi push (aplikasi Android; iPhone/iPad dari Layar Utama; Chrome, Edge, Firefox). */
  LanggananPush: {
    kunci: 'id',
    // p256dh & auth: kunci enkripsi perangkat; siap: perangkat sudah terbukti dapat membuka push yang berisi;
    // sesi: sidik jari sesi login yang mendaftarkannya (lihat pushLepasSesi_).
    kolom: ['id', 'userId', 'endpoint', 'perangkat', 'dibuat', 'diperbarui', 'gagal', 'kodeTerakhir', 'ujiTerakhir', 'p256dh', 'auth', 'siap', 'sesi'],
    tipe: { dibuat: 'ts', diperbarui: 'ts', gagal: 'num', kodeTerakhir: 'num', ujiTerakhir: 'ts', siap: 'bool' },
  },
  Log: {
    kunci: 'waktu',
    kolom: ['waktu', 'userId', 'nama', 'aksi', 'detail'],
    tipe: { waktu: 'ts' },
  },
  // Teks yang melebihi batas satu sel Google Sheets (50.000 karakter) disimpan terpotong-potong di sini;
  // sel aslinya berisi penanda ⟦TP:induk⟧. Lihat dbTeksPanjangSimpan_ di 03_Db.js.
  TeksPanjang: {
    kunci: 'id',
    kolom: ['id', 'induk', 'urutan', 'isi'],
    tipe: { urutan: 'num' },
  },
};

/** Nilai bawaan pengaturan (dapat diubah admin di aplikasi atau langsung di tab Pengaturan). */
var PENGATURAN_DEFAULT = {
  namaLembaga: { nilai: 'Nura Education', ket: 'Nama lembaga yang tampil di aplikasi' },
  mingguKeDepan: { nilai: '4', ket: 'Jumlah minggu jadwal yang dibuat otomatis ke depan (1–12)' },
  unitRotasi: { nilai: 'MINGGUAN', ket: 'MINGGUAN = ruang berganti tiap minggu; PERTEMUAN = berganti tiap pertemuan' },
  sinkronOtomatis: { nilai: 'TRUE', ket: 'Perbarui jadwal otomatis setiap kali pola jadwal/ruang diubah' },
  tandaiSelesaiOtomatis: { nilai: 'TRUE', ket: 'Tandai pertemuan yang sudah lewat sebagai SELESAI setiap hari' },
  kkmDefault: { nilai: '70', ket: 'Kriteria ketuntasan minimal bawaan untuk evaluasi baru' },
  ekstensiDiblokir: { nilai: '', ket: 'Ekstensi file yang TIDAK boleh diunggah, dipisah koma (mis. exe,bat). Kosong = semua jenis file boleh' },
  waAktif: { nilai: 'FALSE', ket: 'TRUE = kirim pengingat jadwal ke grup WhatsApp kelas secara otomatis' },
  waPenyedia: { nilai: 'FONNTE', ket: 'Gateway WhatsApp: FONNTE atau KUSTOM (webhook sendiri). Token disimpan terpisah di Script Properties' },
  waUrlKustom: { nilai: '', ket: 'Alamat webhook bila penyedia = KUSTOM (menerima JSON {target, message})' },
  waH1Aktif: { nilai: 'TRUE', ket: 'Kirim pengingat sehari sebelum pertemuan' },
  waH1Jam: { nilai: '19:00', ket: 'Jam pengiriman pengingat H-1 (JJ:MM)' },
  waHariHAktif: { nilai: 'TRUE', ket: 'Kirim pengingat di hari pertemuan, beberapa menit sebelum mulai' },
  waHariHMenit: { nilai: '120', ket: 'Berapa menit sebelum mulai pengingat hari-H dikirim (15–720)' },
  waKabarPerubahan: { nilai: 'TRUE', ket: 'Tawarkan kabar otomatis ke grup saat admin mengubah/membatalkan pertemuan' },
  waTemplateH1: { nilai: '', ket: 'Templat pesan H-1 (kosong = bawaan). Lihat menu WhatsApp untuk daftar {penanda}' },
  waTemplateHariH: { nilai: '', ket: 'Templat pesan hari-H (kosong = bawaan)' },
  waTemplatePerubahan: { nilai: '', ket: 'Templat kabar perubahan/pembatalan jadwal (kosong = bawaan)' },
  ptsAktif: { nilai: 'TRUE', ket: 'Siswa dapat mengajukan Private Tutoring Session (PTS)' },
  ptsInfo: { nilai: '', ket: 'Keterangan PTS yang tampil di halaman siswa (biaya, ketentuan, dsb.)' },
  notifWaTrainer: { nilai: 'TRUE', ket: 'Trainer boleh meneruskan notifikasi ke grup WhatsApp kelasnya (bila WhatsApp aktif)' },
  notifSimpanHari: { nilai: '90', ket: 'Lama notifikasi disimpan sebelum dihapus otomatis, dalam hari (7–365)' },
  notifPengingatAktif: { nilai: 'TRUE', ket: 'Kirim pengingat les otomatis (notifikasi aplikasi & HP) sebelum setiap pertemuan dimulai' },
  notifPengingatMenit: { nilai: '180', ket: 'Berapa menit sebelum pertemuan dimulai pengingat les dikirim (30–1440; 180 = 3 jam)' },
  notifPengingatTrainer: { nilai: 'TRUE', ket: 'Trainer pengajar pertemuan ikut menerima pengingat les' },
  jadwalNamaLain: { nilai: '', ket: 'Diisi otomatis: penulisan nama di file jadwal yang pernah dipasangkan admin dengan kelas/trainer/ruang di LMS' },
  otomasiTerakhirMingguan: { nilai: '', ket: 'Diisi otomatis: waktu terakhir otomasi mingguan berjalan' },
  otomasiTerakhirHarian: { nilai: '', ket: 'Diisi otomatis: waktu terakhir otomasi harian berjalan' },
};

/** Templat bawaan pesan WhatsApp. {penanda} diganti otomatis; *teks* = tebal di WhatsApp. */
var WA_TEMPLAT_DEFAULT = {
  H1: '📚 *Pengingat Jadwal — {kelas}*\n\nBesok, *{hari}, {tanggal}*:\n{daftar}\n\nMohon hadir tepat waktu dan membawa perlengkapan belajar. Sampai jumpa! 🙏\n— {lembaga}',
  HARI_H: '⏰ *{kelas}* — tatap muka *hari ini pukul {mulai}*\n📍 {ruang}\n📖 {mapel}\n👤 {trainer}\n\nSampai jumpa di kelas!\n— {lembaga}',
  PERUBAHAN: '📢 *Perubahan Jadwal — {kelas}*\n\n{perubahan}\n\nMohon diperhatikan. Terima kasih 🙏\n— {lembaga}',
};

// ===== 01_Util.js =====
/**
 * Utilitas umum: galat, waktu, ID, hash kata sandi, dan validasi input.
 */

/** Galat yang pesannya aman ditampilkan ke pengguna. */
function AppError_(message) {
  this.name = 'AppError';
  this.message = message;
}
AppError_.prototype = Object.create(Error.prototype);
AppError_.prototype.constructor = AppError_;

function gagal_(message) {
  throw new AppError_(message);
}

function zonaWaktu_() {
  return Session.getScriptTimeZone() || 'Asia/Jakarta';
}

function sekarangIso_() {
  return new Date().toISOString();
}

function hariIni_() {
  return Utilities.formatDate(new Date(), zonaWaktu_(), 'yyyy-MM-dd');
}

function idBaru_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function tokenBaru_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function bytesKeHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/** Hash kata sandi: SHA-256 berulang dengan garam unik_ per pengguna. */
function hashSandi_(sandi, garam) {
  var h = garam + ':' + sandi;
  for (var i = 0; i < APP.PUTARAN_HASH; i++) {
    h = bytesKeHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + garam, Utilities.Charset.UTF_8));
  }
  return h;
}

/**
 * hashSandi_ yang dihitung dengan JavaScript biasa, tanpa ratusan panggilan ke layanan Utilities per akun: dipakai saat membuat
 * puluhan akun sekaligus. Hasilnya sama persis dengan hashSandi_.
 */
function hashSandiCepat_(sandi, garam) {
  var h = garam + ':' + sandi;
  for (var i = 0; i < APP.PUTARAN_HASH; i++) h = bytesKeHex_(pushSha256Bita_(pushUtf8_(h + garam)));
  return h;
}

/** Bandingkan string dengan waktu konstan. */
function samaAman_(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Kata sandi acak yang mudah dibaca (tanpa huruf/angka yang mirip). */
function sandiAcak_(panjang) {
  var abjad = 'abcdefghjkmnpqrstuvwxyz23456789';
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var out = '';
  for (var i = 0; out.length < (panjang || 8); i += 2) out += abjad[parseInt(hex.substr(i, 2), 16) % abjad.length];
  return out;
}

// ---------------------------------------------------------------------------
// Validasi input
// ---------------------------------------------------------------------------

/** Untuk opts.maks: teks tanpa batas panjang (teks > 50.000 karakter disimpan di tab TeksPanjang). */
var TANPA_BATAS = Infinity;

function vTeks_(v, label, opts) {
  opts = opts || {};
  var s = v === undefined || v === null ? '' : String(v).trim();
  if (!s && opts.wajib) gagal_(label + ' wajib diisi.');
  var maks = opts.maks || 500;
  if (s.length > maks) gagal_(label + ' maksimal ' + maks + ' karakter.');
  return s;
}

function vAngka_(v, label, opts) {
  opts = opts || {};
  if (v === undefined || v === null || v === '') {
    if (opts.wajib) gagal_(label + ' wajib diisi.');
    return opts.bawaan !== undefined ? opts.bawaan : null;
  }
  var n = Number(v);
  if (isNaN(n)) gagal_(label + ' harus berupa angka.');
  if (opts.bulat && Math.floor(n) !== n) gagal_(label + ' harus bilangan bulat.');
  if (opts.min !== undefined && n < opts.min) gagal_(label + ' minimal ' + opts.min + '.');
  if (opts.maks !== undefined && n > opts.maks) gagal_(label + ' maksimal ' + opts.maks + '.');
  return n;
}

function vPilihan_(v, pilihan, label) {
  if (pilihan.indexOf(v) < 0) gagal_(label + ' tidak valid.');
  return v;
}

function vBool_(v) {
  return v === true || v === 'true' || v === 'TRUE' || v === 1 || v === '1' || v === 'on';
}

function vTanggal_(v, label, wajib) {
  var s = vTeks_(v, label, { wajib: wajib, maks: 10 });
  if (s && !logicIsDate_(s)) gagal_(label + ' tidak valid (format YYYY-MM-DD).');
  return s;
}

function vJam_(v, label, wajib) {
  var s = vTeks_(v, label, { wajib: wajib, maks: 5 });
  if (s && !logicIsTime_(s)) gagal_(label + ' tidak valid (format JJ:MM).');
  return s;
}

/** Nilai datetime dari input "YYYY-MM-DDTHH:MM" (zona waktu skrip) atau ISO. */
function vWaktu_(v, label) {
  var s = vTeks_(v, label, { maks: 40 });
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return waktuLokalKeIso_(s);
  var d = new Date(s);
  if (isNaN(d.getTime())) gagal_(label + ' tidak valid.');
  return d.toISOString();
}

/** "2026-12-10T23:59" (zona waktu skrip) -> ISO UTC. */
function waktuLokalKeIso_(lokal) {
  var tebakan = new Date(lokal + ':00Z');
  var tampil = Utilities.formatDate(tebakan, zonaWaktu_(), "yyyy-MM-dd'T'HH:mm");
  var selisih = new Date(tampil + ':00Z').getTime() - tebakan.getTime();
  return new Date(tebakan.getTime() - selisih).toISOString();
}

/** ISO UTC -> "YYYY-MM-DDTHH:MM" pada zona waktu skrip (untuk input datetime-local). */
function isoKeWaktuLokal_(iso) {
  if (!iso) return '';
  return Utilities.formatDate(new Date(iso), zonaWaktu_(), "yyyy-MM-dd'T'HH:mm");
}

function normalisasiUsername_(v) {
  var s = vTeks_(v, 'Username', { wajib: true, maks: 60 }).toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(s)) gagal_('Username hanya boleh huruf kecil, angka, titik, garis bawah, @, atau tanda hubung (3–60 karakter).');
  return s;
}

function validasiSandi_(sandi) {
  var s = String(sandi || '');
  if (s.length < 6) gagal_('Kata sandi minimal 6 karakter.');
  if (s.length > 100) gagal_('Kata sandi terlalu panjang.');
  return s;
}

function indeksBy_(rows, key) {
  var out = {};
  rows.forEach(function (r) { out[r[key || 'id']] = r; });
  return out;
}

function unik_(arr) {
  var seen = {};
  return arr.filter(function (x) {
    if (!x || seen[x]) return false;
    seen[x] = true;
    return true;
  });
}

// ===== 02_Logic.js =====
/**
 * Logika inti yang murni (tanpa layanan Google), sehingga dapat diuji di luar Apps Script.
 * - Utilitas tanggal & jam (format "YYYY-MM-DD" dan "HH:MM")
 * - Pembuatan pertemuan dari pola jadwal mingguan
 * - Rotasi ruang tanpa bentrok
 * - Deteksi konflik jadwal
 * - Penilaian kuis & statistik evaluasi
 */

// ---------------------------------------------------------------------------
// Tanggal & jam
// ---------------------------------------------------------------------------

var HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
var DAY_MS = 24 * 60 * 60 * 1000;

function logicIsDate_(s) {
  // 30 Februari digulirkan Date menjadi 2 Maret, jadi hasilnya dicocokkan lagi dengan teksnya.
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && logicMsToDate_(logicDateMs_(s)) === s;
}

function logicIsTime_(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function logicDateMs_(s) {
  var p = s.split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function logicMsToDate_(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 1 = Senin ... 7 = Minggu */
function logicWeekday_(dateStr) {
  var d = new Date(logicDateMs_(dateStr)).getUTCDay();
  return d === 0 ? 7 : d;
}

function logicAddDays_(dateStr, n) {
  return logicMsToDate_(logicDateMs_(dateStr) + n * DAY_MS);
}

function logicMondayOf_(dateStr) {
  return logicAddDays_(dateStr, 1 - logicWeekday_(dateStr));
}

/** Nomor minggu yang stabil (dihitung dari Senin, 1 Januari 2024) untuk keperluan rotasi. */
function logicWeekIndex_(dateStr) {
  return Math.floor((logicDateMs_(logicMondayOf_(dateStr)) - logicDateMs_('2024-01-01')) / (7 * DAY_MS));
}

function logicTimeToMin_(t) {
  var p = String(t).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

function logicOverlaps_(a, b) {
  return (
    a.tanggal === b.tanggal &&
    logicTimeToMin_(a.mulai) < logicTimeToMin_(b.selesai) &&
    logicTimeToMin_(b.mulai) < logicTimeToMin_(a.selesai)
  );
}

function logicDateRange_(startDate, endDate) {
  var out = [];
  for (var d = startDate; d <= endDate; d = logicAddDays_(d, 1)) out.push(d);
  return out;
}

// ---------------------------------------------------------------------------
// Pembuatan jadwal & rotasi ruang
// ---------------------------------------------------------------------------

/**
 * Menyusun rencana perubahan tabel Pertemuan untuk rentang tanggal.
 *
 * @param {Object} p
 * @param {Array} p.slots     Pola mingguan: {id, kelasId, hari, mulai, selesai, mapel, trainerId, aktif}.
 *                            Pola tanpa mapel pada kelas yang punya rotasiMapel mengikuti urutan mapel bergiliran.
 * @param {Array} p.classes   Kelas: {id, nama, jenjang, aktif, modeRuang: 'ROTASI'|'TETAP', ruangTetapId, jumlahSiswa,
 *                            rotasiMapel: [mapel...], mulaiRotasi: tanggal dalam pekan pertama rotasi}
 * @param {Array} p.pengampu  Trainer per mapel: {mapel, jenjang, trainerId}; dipakai bila pola tidak menentukan trainer
 * @param {Array} p.rooms     Ruang: {id, nama, kapasitas, aktif, urutan}
 * @param {Array} p.existing  Pertemuan yang sudah ada
 * @param {string} p.startDate, p.endDate  Rentang (YYYY-MM-DD), inklusif
 * @param {string} p.rotationUnit 'MINGGUAN' (ganti ruang tiap minggu) | 'PERTEMUAN' (tiap pertemuan)
 * @param {boolean} p.reassign Rotasi ulang ruang untuk pertemuan otomatis yang belum dikunci
 * @param {Object} [p.covered] {kelasId: [[dari, sampai], ...]}: masa yang jadwalnya berasal dari file unggahan;
 *                            pola mingguan kelas itu tidak dipakai pada masa tersebut
 * @returns {{create: Array, update: Array, remove: Array, unassigned: Array}}
 */
function logicPlanSchedule_(p) {
  var classes = (p.classes || []).filter(function (c) { return c.aktif !== false; });
  var classById = {};
  classes.forEach(function (c) { classById[c.id] = c; });
  var sortedClasses = classes.slice().sort(function (a, b) {
    return String(a.nama).localeCompare(String(b.nama)) || String(a.id).localeCompare(String(b.id));
  });
  var classIndex = {};
  sortedClasses.forEach(function (c, i) { classIndex[c.id] = i; });

  var slots = (p.slots || []).filter(function (s) {
    return s.aktif !== false && classById[s.kelasId] && logicIsTime_(s.mulai) && logicIsTime_(s.selesai);
  });
  var slotById = {};
  slots.forEach(function (s) { slotById[s.id] = s; });

  // Urutan slot dalam seminggu per kelas (untuk rotasi per pertemuan & rotasi mapel).
  var slotOrdinal = {};
  var slotsPerClass = {};
  var rotRank = {};
  var rotPerClass = {};
  sortedClasses.forEach(function (c) {
    var own = slots
      .filter(function (s) { return s.kelasId === c.id; })
      .sort(function (a, b) { return a.hari - b.hari || logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai); });
    slotsPerClass[c.id] = own.length;
    own.forEach(function (s, i) { slotOrdinal[s.id] = i; });
    var bergilir = (c.rotasiMapel || []).length ? own.filter(function (s) { return !s.mapel; }) : [];
    rotPerClass[c.id] = bergilir.length;
    bergilir.forEach(function (s, i) { rotRank[s.id] = i; });
  });

  /** Mapel & trainer sebuah slot pada tanggal tertentu (rotasi mapel + pengampu). */
  var rencanaSlot = function (s, date) {
    var c = classById[s.kelasId] || {};
    var mapel = s.mapel || '';
    if (!mapel && rotRank[s.id] !== undefined) {
      var urutan = c.rotasiMapel;
      var dasar = logicIsDate_(c.mulaiRotasi) ? logicWeekIndex_(c.mulaiRotasi) : 0;
      var ke = (logicWeekIndex_(date) - dasar) * rotPerClass[c.id] + rotRank[s.id];
      mapel = urutan[((ke % urutan.length) + urutan.length) % urutan.length];
    }
    return { mapel: mapel, trainerId: s.trainerId || logicCariPengampu_(p.pengampu, mapel, c.jenjang) };
  };

  var inRange = function (m) { return m.tanggal >= p.startDate && m.tanggal <= p.endDate; };
  var tercakup = function (kelasId, tanggal) {
    return ((p.covered && p.covered[kelasId]) || []).some(function (x) { return tanggal >= x[0] && tanggal <= x[1]; });
  };
  var existing = (p.existing || []).slice();
  var create = [];
  var update = [];
  var remove = [];

  // 1) Sinkronkan pertemuan otomatis yang sudah ada dengan pola terbarunya.
  existing.forEach(function (m) {
    if (!inRange(m) || m.terkunci || m.sumber !== 'OTOMATIS' || !m.slotId) return;
    var s = slotById[m.slotId];
    if (!s || s.hari !== logicWeekday_(m.tanggal) || tercakup(m.kelasId, m.tanggal)) {
      remove.push(m);
      return;
    }
    var r = rencanaSlot(s, m.tanggal);
    if (m.mulai !== s.mulai || m.selesai !== s.selesai || (m.mapel || '') !== r.mapel || (m.trainerId || '') !== r.trainerId) {
      update.push({ id: m.id, mulai: s.mulai, selesai: s.selesai, mapel: r.mapel, trainerId: r.trainerId });
    }
  });
  var removed = {};
  remove.forEach(function (m) { removed[m.id] = true; });
  existing = existing.filter(function (m) { return !removed[m.id]; });
  var updatedFields = {};
  update.forEach(function (u) { updatedFields[u.id] = u; });
  existing = existing.map(function (m) {
    return updatedFields[m.id] ? Object.assign({}, m, updatedFields[m.id]) : m;
  });

  // 2) Buat pertemuan baru dari pola mingguan.
  var have = {};
  existing.forEach(function (m) { if (m.slotId) have[m.slotId + '|' + m.tanggal] = true; });
  logicDateRange_(p.startDate, p.endDate).forEach(function (date) {
    var wd = logicWeekday_(date);
    slots.forEach(function (s) {
      if (s.hari !== wd || have[s.id + '|' + date] || tercakup(s.kelasId, date)) return;
      var r = rencanaSlot(s, date);
      create.push({
        slotId: s.id,
        kelasId: s.kelasId,
        tanggal: date,
        mulai: s.mulai,
        selesai: s.selesai,
        mapel: r.mapel,
        trainerId: r.trainerId,
        ruangId: '',
        status: 'TERJADWAL',
        sumber: 'OTOMATIS',
        terkunci: false,
        catatan: '',
      });
    });
  });

  // 3) Tentukan pertemuan yang perlu diberi ruang.
  var needsRoom = create.slice();
  var occupying = [];
  existing.forEach(function (m) {
    if (m.status === 'BATAL') return;
    var reassignable = p.reassign && inRange(m) && !m.terkunci && m.sumber === 'OTOMATIS' && m.status !== 'SELESAI';
    var lostRoom = inRange(m) && !m.terkunci && !m.ruangId && m.status !== 'SELESAI';
    if (reassignable || lostRoom) needsRoom.push(m);
    else occupying.push(m);
  });

  var rooms = (p.rooms || [])
    .filter(function (r) { return r.aktif !== false; })
    .sort(function (a, b) { return (Number(a.urutan) || 0) - (Number(b.urutan) || 0) || String(a.nama).localeCompare(String(b.nama)); });

  var assignments = logicAssignRooms_({
    meetings: needsRoom,
    occupying: occupying,
    rooms: rooms,
    classById: classById,
    classIndex: classIndex,
    slotOrdinal: slotOrdinal,
    slotsPerClass: slotsPerClass,
    rotationUnit: p.rotationUnit || 'MINGGUAN',
  });

  var unassigned = [];
  needsRoom.forEach(function (m) {
    var roomId = assignments.get(m);
    var status = roomId ? (m.status === 'KONFLIK' ? 'TERJADWAL' : m.status) : 'KONFLIK';
    if (!roomId) unassigned.push(m);
    if (m.id) {
      if (m.ruangId !== (roomId || '') || m.status !== status) {
        var u = updatedFields[m.id];
        if (u) {
          u.ruangId = roomId || '';
          u.status = status;
        } else {
          update.push({ id: m.id, ruangId: roomId || '', status: status });
        }
      }
    } else {
      m.ruangId = roomId || '';
      m.status = status;
    }
  });

  return { create: create, update: update, remove: remove, unassigned: unassigned };
}

function logicNormTeks_(s) {
  return String(s === null || s === undefined ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
}
/** "Kelas XII", "kelas xii", dan "XII" dianggap jenjang yang sama. */
function logicNormJenjang_(s) {
  return logicNormTeks_(s).replace(/^kelas\s+/, '');
}

/**
 * Trainer pengampu untuk mapel & jenjang kelas. Pengampu khusus jenjang didahulukan,
 * lalu pengampu untuk semua jenjang (jenjang kosong). '' bila tidak ada.
 */
function logicCariPengampu_(daftar, mapel, jenjang) {
  var m = logicNormTeks_(mapel);
  if (!m) return '';
  var j = logicNormJenjang_(jenjang);
  var cocok = (daftar || []).filter(function (x) { return x.trainerId && logicNormTeks_(x.mapel) === m; });
  var persis = cocok.filter(function (x) { return logicNormJenjang_(x.jenjang) && logicNormJenjang_(x.jenjang) === j; })[0];
  var umum = cocok.filter(function (x) { return !logicNormJenjang_(x.jenjang); })[0];
  return (persis || umum || {}).trainerId || '';
}

/**
 * Mapel yang diajar trainer di jenjang itu menurut daftar pengampu ('' bila lebih dari satu kemungkinan).
 * Dipakai bila file jadwal hanya memuat nama trainer.
 */
function logicMapelTrainer_(daftar, trainerId, jenjang) {
  var j = logicNormJenjang_(jenjang);
  var milik = (daftar || []).filter(function (x) { return trainerId && x.trainerId === trainerId && logicNormTeks_(x.mapel); });
  var pilih = milik.filter(function (x) { return j && logicNormJenjang_(x.jenjang) === j; });
  if (!pilih.length) pilih = milik.filter(function (x) { return !logicNormJenjang_(x.jenjang); });
  if (!pilih.length) pilih = milik;
  var beda = pilih.some(function (x) { return logicNormTeks_(x.mapel) !== logicNormTeks_(pilih[0].mapel); });
  return pilih.length && !beda ? pilih[0].mapel : '';
}

/**
 * Pratinjau rotasi mapel: mapel tiap pertemuan untuk beberapa pekan pertama.
 * @returns {Array<Array<string>>} [pekan][pertemuan] -> mapel
 */
function logicPratinjauRotasi_(urutan, perPekan, jumlahPekan) {
  var out = [];
  if (!urutan || !urutan.length || !perPekan) return out;
  for (var w = 0; w < jumlahPekan; w++) {
    var pekan = [];
    for (var i = 0; i < perPekan; i++) pekan.push(urutan[(w * perPekan + i) % urutan.length]);
    out.push(pekan);
  }
  return out;
}

/**
 * Memilih ruang untuk setiap pertemuan secara bergiliran.
 * Ruang utama dipakai lebih dulu. Ruang cadangan (r.cadangan) baru ikut digilir bila jumlah kelas
 * yang belajar bersamaan melebihi jumlah ruang utama (mis. 3 ruang utama + 1 cadangan untuk 4 kelas).
 * Di dalam kelompok itu, ruang ke-(minggu + urutanKelas) mod jumlahRuang dicoba lebih dulu, lalu ruang
 * berikutnya sampai ditemukan ruang yang kosong pada jam tersebut dan cukup kapasitasnya.
 * @returns {Map} pertemuan -> ruangId ('' bila tidak ada ruang tersedia)
 */
function logicAssignRooms_(p) {
  var result = new Map();
  // Jumlah pertemuan yang berlangsung bersamaan dengan m (termasuk m sendiri).
  var perTanggal = {};
  p.meetings.concat(p.occupying).forEach(function (x) {
    if (x.status === 'BATAL') return;
    (perTanggal[x.tanggal] = perTanggal[x.tanggal] || []).push(x);
  });
  var bersamaan = function (m) {
    return (perTanggal[m.tanggal] || []).filter(function (o) { return o !== m && logicOverlaps_(o, m); }).length + 1;
  };
  var busy = {}; // ruangId|tanggal -> [pertemuan]
  var markBusy = function (roomId, m) {
    var key = roomId + '|' + m.tanggal;
    (busy[key] = busy[key] || []).push(m);
  };
  var isFree = function (roomId, m) {
    return !(busy[roomId + '|' + m.tanggal] || []).some(function (o) { return logicOverlaps_(o, m); });
  };
  p.occupying.forEach(function (m) { if (m.ruangId) markBusy(m.ruangId, m); });

  var ordered = p.meetings.slice().sort(function (a, b) {
    return (
      a.tanggal.localeCompare(b.tanggal) ||
      logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai) ||
      (p.classIndex[a.kelasId] || 0) - (p.classIndex[b.kelasId] || 0)
    );
  });

  ordered.forEach(function (m) {
    var cls = p.classById[m.kelasId] || {};
    var size = Number(cls.jumlahSiswa) || 0;
    var eligible = p.rooms.filter(function (r) { return !Number(r.kapasitas) || Number(r.kapasitas) >= size; });
    if (eligible.length === 0) eligible = p.rooms.slice();
    var utama = eligible.filter(function (r) { return !r.cadangan; });
    var cadangan = eligible.filter(function (r) { return r.cadangan; });
    var k = bersamaan(m);
    var giliran = k <= utama.length ? utama : utama.concat(cadangan.slice(0, k - utama.length));
    if (!giliran.length) giliran = cadangan.slice();
    var sisa = eligible.filter(function (r) { return giliran.indexOf(r) < 0; });
    var n = giliran.length;
    var chosen = '';
    if (n > 0) {
      var offset;
      if (p.rotationUnit === 'PERTEMUAN' && m.slotId && p.slotOrdinal[m.slotId] !== undefined) {
        offset = logicWeekIndex_(m.tanggal) * (p.slotsPerClass[m.kelasId] || 1) + p.slotOrdinal[m.slotId];
      } else {
        offset = logicWeekIndex_(m.tanggal);
      }
      offset = (((offset + (p.classIndex[m.kelasId] || 0)) % n) + n) % n;
      var order = giliran.slice(offset).concat(giliran.slice(0, offset), sisa);
      if (cls.modeRuang === 'TETAP' && cls.ruangTetapId) {
        var fixed = p.rooms.filter(function (r) { return r.id === cls.ruangTetapId; });
        order = fixed.concat(order.filter(function (r) { return r.id !== cls.ruangTetapId; }));
      }
      for (var i = 0; i < order.length; i++) {
        if (isFree(order[i].id, m)) {
          chosen = order[i].id;
          break;
        }
      }
    }
    if (chosen) markBusy(chosen, m);
    result.set(m, chosen);
  });
  return result;
}

/**
 * Pasangkan setiap baris dengan satu kolom yang berbeda sehingga jumlah biayanya paling kecil (algoritma Hungaria).
 * biaya[baris][kolom]; kolomnya paling sedikit sebanyak baris. → kolom tiap baris
 */
function logicPasangkan_(biaya) {
  var n = biaya.length;
  var m = n ? biaya[0].length : 0;
  var u = [];
  var v = [];
  var milik = []; // kolom → baris (mulai dari 1; 0 = belum dipakai)
  var asal = [];
  var i;
  var j;
  for (i = 0; i <= n; i++) u[i] = 0;
  for (j = 0; j <= m; j++) { v[j] = 0; milik[j] = 0; asal[j] = 0; }
  for (i = 1; i <= n; i++) {
    var kecil = [];
    var sudah = [];
    for (j = 0; j <= m; j++) { kecil[j] = Infinity; sudah[j] = false; }
    var kini = 0;
    milik[0] = i;
    do {
      sudah[kini] = true;
      var b = milik[kini];
      var selisih = Infinity;
      var lanjut = 0;
      for (j = 1; j <= m; j++) {
        if (sudah[j]) continue;
        var x = biaya[b - 1][j - 1] - u[b] - v[j];
        if (x < kecil[j]) { kecil[j] = x; asal[j] = kini; }
        if (kecil[j] < selisih) { selisih = kecil[j]; lanjut = j; }
      }
      for (j = 0; j <= m; j++) {
        if (sudah[j]) { u[milik[j]] += selisih; v[j] -= selisih; } else kecil[j] -= selisih;
      }
      kini = lanjut;
    } while (milik[kini]);
    while (kini) { milik[kini] = milik[asal[kini]]; kini = asal[kini]; }
  }
  var out = [];
  for (j = 1; j <= m; j++) if (milik[j]) out[milik[j] - 1] = j - 1;
  return out;
}

/**
 * Bagi ruang untuk jadwal satu masa (jadwal dari file) sehingga setiap kelas berpindah ruang secara merata.
 * Aturannya, mulai dari yang terpenting:
 *   1. satu ruang hanya untuk satu kelas pada jam yang sama, dan semua kelas kebagian ruang;
 *   2. ruang cadangan hanya dipakai bila ruang utama habis pada jam itu (mis. kelas ke-4 dalam semalam);
 *   3. setiap kelas memakai setiap ruang sama seringnya, dan ruang cadangan tidak jatuh ke kelas yang itu-itu saja
 *      (termasuk pada masa sebelumnya);
 *   4. ruangnya tidak sama dua kali berturut-turut, kecuali dua sesi yang menyambung di hari yang sama;
 *   5. selebihnya mengikuti urutan ruang.
 * p = {meetings: yang perlu ruang, occupying: pertemuan lain yang ruangnya tetap (termasuk milik kelas yang sama),
 *      riwayat: pertemuan sebelum masa ini, rooms: terurut, classById: {id: {nama, jumlahSiswa, modeRuang, ruangTetapId}}}
 * @returns {Map} pertemuan -> ruangId ('' bila tidak ada ruang tersedia)
 */
function logicBagiRuang_(p) {
  var B = { TERPAKAI: 1e15, TANPA: 1e13, BUKAN_TETAP: 1e11, CADANGAN: 1e9, PINDAH: 1e7, SERING: 1e4, PERNAH: 400, BERTURUT: 100 };
  var hasil = new Map();
  var ruangDari = function (m) { return hasil.has(m) ? hasil.get(m) : m.ruangId || ''; };
  var urutWaktu = function (a, b) { return a.tanggal.localeCompare(b.tanggal) || logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai); };
  var menyambung = function (a, b) {
    return a.tanggal === b.tanggal && Math.max(logicTimeToMin_(a.mulai), logicTimeToMin_(b.mulai)) - Math.min(logicTimeToMin_(a.selesai), logicTimeToMin_(b.selesai)) <= 30;
  };
  var utama = {}; // ruang utama → urutannya
  var nUtama = 0;
  p.rooms.forEach(function (r) { if (!r.cadangan) utama[r.id] = nUtama++; });

  var kelas = {}; // {deret: pertemuannya berurutan, pakai: {ruang: berapa kali pada masa ini}, pernah: {ruang: … sebelumnya}, …}
  p.meetings.forEach(function (m) { kelas[m.kelasId] = kelas[m.kelasId] || { deret: [], pakai: {}, pernah: {} }; });
  Object.keys(kelas).sort(function (a, b) {
    return String((p.classById[a] || {}).nama || '').localeCompare(String((p.classById[b] || {}).nama || '')) || (a < b ? -1 : 1);
  }).forEach(function (id, i) {
    var k = p.classById[id] || {};
    var muat = p.rooms.filter(function (r) { return !Number(r.kapasitas) || Number(r.kapasitas) >= (Number(k.jumlahSiswa) || 0); });
    kelas[id].urut = i;
    kelas[id].boleh = {};
    (muat.length ? muat : p.rooms).forEach(function (r) { kelas[id].boleh[r.id] = true; });
    kelas[id].tetap = k.modeRuang === 'TETAP' && p.rooms.some(function (r) { return r.id === k.ruangTetapId; }) ? k.ruangTetapId : '';
  });
  var perHari = {}; // pertemuan yang memakai ruang, menurut tanggal
  var catat = function (m) { (perHari[m.tanggal] = perHari[m.tanggal] || []).push(m); };
  var terakhir = {};
  (p.riwayat || []).forEach(function (m) {
    var k = kelas[m.kelasId];
    if (!k || !m.ruangId || m.status === 'BATAL') return;
    k.pernah[m.ruangId] = (k.pernah[m.ruangId] || 0) + 1;
    if (!terakhir[m.kelasId] || urutWaktu(terakhir[m.kelasId], m) < 0) terakhir[m.kelasId] = m;
  });
  p.occupying.forEach(function (m) {
    if (!m.ruangId || m.status === 'BATAL') return;
    catat(m);
    var k = m.jenis === 'PTS' ? null : kelas[m.kelasId];
    if (!k) return;
    k.deret.push(m);
    k.pakai[m.ruangId] = (k.pakai[m.ruangId] || 0) + 1;
  });
  p.meetings.forEach(function (m) { catat(m); kelas[m.kelasId].deret.push(m); });
  var letak = new Map(); // pertemuan → urutannya di deret kelasnya
  Object.keys(kelas).forEach(function (id) {
    kelas[id].deret.sort(urutWaktu);
    if (terakhir[id]) kelas[id].deret.unshift(terakhir[id]);
    kelas[id].deret.forEach(function (m, i) { letak.set(m, i); });
  });

  /** Pertemuan lain yang memakai ruang itu pada jam yang sama. */
  var pemakai = function (m, ruangId) { return perHari[m.tanggal].filter(function (o) { return o !== m && ruangDari(o) === ruangId && logicOverlaps_(o, m); }); };
  var biaya = function (m, r) {
    var k = kelas[m.kelasId];
    if (pemakai(m, r.id).length) return B.TERPAKAI;
    if (k.tetap === r.id) return 0;
    if (!k.boleh[r.id]) return B.TERPAKAI;
    var n = (k.tetap ? B.BUKAN_TETAP : 0) + B.SERING * (2 * (k.pakai[r.id] || 0) + 1);
    var i = letak.get(m);
    [k.deret[i - 1], k.deret[i + 1]].forEach(function (x) {
      var lain = x ? ruangDari(x) : '';
      if (!lain) return;
      if (menyambung(x, m)) n += lain === r.id ? 0 : B.PINDAH;
      else if (lain === r.id) n += B.BERTURUT;
    });
    if (r.cadangan) return n + B.CADANGAN + B.PERNAH * Math.min(9, k.pernah[r.id] || 0);
    // Giliran: ruang utama sesudah yang terakhir dipakai; kelas yang baru mulai berangkat dari ruang yang berbeda-beda.
    var lalu = k.urut - 1;
    for (var j = i - 1; j >= 0; j--) {
      var u = utama[ruangDari(k.deret[j])];
      if (u !== undefined) { lalu = u; break; }
    }
    return n + Math.min(9, (((utama[r.id] - lalu - 1) % nUtama) + nUtama) % nUtama);
  };

  var bareng = {}; // pertemuan yang mulainya bersamaan
  p.meetings.forEach(function (m) { var w = m.tanggal + '|' + m.mulai; (bareng[w] = bareng[w] || []).push(m); });
  var waktu = Object.keys(bareng).sort();
  waktu.forEach(function (w) { bareng[w].sort(function (a, b) { return kelas[a.kelasId].urut - kelas[b.kelasId].urut; }); });
  var hitung = function (m, id, n) { if (id) kelas[m.kelasId].pakai[id] = (kelas[m.kelasId].pakai[id] || 0) + n; };
  /** Bagi ruang untuk satu waktu, dengan ruang di waktu lain seperti adanya. true bila hasilnya lebih baik dari yang sekarang. */
  var bagi = function (list) {
    var lama = list.map(function (m) { return hasil.get(m); });
    list.forEach(function (m, i) { hitung(m, lama[i], -1); hasil.set(m, ''); });
    var tabel = list.map(function (m) { return p.rooms.map(function (r) { return biaya(m, r); }).concat(list.map(function () { return B.TANPA; })); });
    var pilih = logicPasangkan_(tabel);
    var jumlah = function (kolom) { return kolom.reduce(function (a, k, i) { return a + tabel[i][k]; }, 0); };
    var kolomLama = lama.map(function (id) { var k = p.rooms.map(function (r) { return r.id; }).indexOf(id); return k < 0 ? p.rooms.length : k; });
    var baik = lama[0] === undefined || jumlah(pilih) < jumlah(kolomLama);
    list.forEach(function (m, i) {
      var id = baik ? (p.rooms[pilih[i]] || { id: '' }).id : lama[i];
      hasil.set(m, id);
      hitung(m, id, 1);
    });
    return baik;
  };

  var bebas = function (m) { // boleh ditukar sendirian
    var k = kelas[m.kelasId];
    var i = letak.get(m);
    return hasil.has(m) && !k.tetap && [k.deret[i - 1], k.deret[i + 1]].every(function (x) { return !x || !menyambung(x, m); });
  };
  /**
   * Kelas `awal` terlalu sering di ruang a dibanding b: satu pertemuannya pindah ke b. Bila b sedang dipakai kelas lain, kelas itu
   * ganti ke a, dan bila karena itu ia kelebihan a, giliran pertemuannya yang lain pindah ke b, dan seterusnya. Selisih kelas
   * lain tidak pernah bertambah. true bila ada rangkaian tukar yang tuntas.
   */
  var tukarBerantai = function (awal, a, b) {
    var tukar = function (m, y) {
      [[m, a, b], [y, b, a]].forEach(function (x) { if (x[0]) { hitung(x[0], x[1], -1); hasil.set(x[0], x[2]); hitung(x[0], x[2], 1); } });
    };
    var asal = {}; // kelas → [pertemuan yang pindah ke b, pertemuan kelas ini yang ganti ke a, kelas sebelumnya]
    asal[awal] = null;
    var antre = [awal];
    for (var q = 0; q < antre.length; q++) {
      var id = antre[q];
      var punya = kelas[id].boleh[b] ? kelas[id].deret.filter(function (m) { return hasil.get(m) === a && bebas(m); }) : [];
      for (var i = 0; i < punya.length; i++) {
        var lain = pemakai(punya[i], b);
        var y = lain[0];
        if (lain.length > 1 || (y && (!bebas(y) || !kelas[y.kelasId].boleh[a] || pemakai(y, a).length > 1 || asal[y.kelasId] !== undefined))) continue;
        if (y && (kelas[y.kelasId].pakai[b] || 0) <= (kelas[y.kelasId].pakai[a] || 0)) {
          asal[y.kelasId] = [punya[i], y, id];
          antre.push(y.kelasId);
          continue;
        }
        tukar(punya[i], y);
        for (var x = asal[id]; x; x = asal[x[2]]) tukar(x[0], x[1]);
        return true;
      }
    }
    return false;
  };
  var ratakan = function () {
    var ada = false;
    Object.keys(kelas).forEach(function (id) {
      Object.keys(utama).forEach(function (a) {
        Object.keys(utama).forEach(function (b) { if ((kelas[id].pakai[a] || 0) > (kelas[id].pakai[b] || 0) + 1 && tukarBerantai(id, a, b)) ada = true; });
      });
    });
    return ada;
  };

  waktu.forEach(function (w) { bagi(bareng[w]); });
  // Malam-malam awal dibagi tanpa mengetahui malam berikutnya: ulangi sampai tidak ada lagi yang dapat diratakan.
  for (var ke = 0, lagi = waktu.length > 1; lagi && ke < 24; ke++) lagi = waktu.filter(function (w) { return bagi(bareng[w]); }).length > 0 || ratakan();
  return hasil;
}

/**
 * Mendeteksi bentrok: ruang dipakai bersamaan, trainer mengajar bersamaan, kelas bentrok,
 * atau pertemuan tanpa ruang.
 */
function logicDetectConflicts_(meetings) {
  var list = meetings.filter(function (m) { return m.status !== 'BATAL'; });
  var conflicts = [];
  var byDate = {};
  list.forEach(function (m) { (byDate[m.tanggal] = byDate[m.tanggal] || []).push(m); });
  Object.keys(byDate).forEach(function (date) {
    var ms = byDate[date];
    for (var i = 0; i < ms.length; i++) {
      for (var j = i + 1; j < ms.length; j++) {
        var a = ms[i];
        var b = ms[j];
        if (!logicOverlaps_(a, b)) continue;
        if (a.ruangId && a.ruangId === b.ruangId) conflicts.push({ jenis: 'RUANG', ids: [a.id, b.id], tanggal: date });
        if (a.trainerId && a.trainerId === b.trainerId) conflicts.push({ jenis: 'TRAINER', ids: [a.id, b.id], tanggal: date });
        if (a.kelasId && a.kelasId === b.kelasId) conflicts.push({ jenis: 'KELAS', ids: [a.id, b.id], tanggal: date });
      }
    }
  });
  list.forEach(function (m) {
    if (!m.ruangId) conflicts.push({ jenis: 'TANPA_RUANG', ids: [m.id], tanggal: m.tanggal });
  });
  return conflicts;
}

// ---------------------------------------------------------------------------
// Penilaian evaluasi
// ---------------------------------------------------------------------------

/**
 * Normalisasi jawaban isian singkat agar perbedaan cara mengetik tidak dianggap salah: huruf besar/kecil, spasi, titik di akhir;
 * angka "3,5" = "3.50", "1.000" = "1000", "Rp 5.000,00" = "Rp5000", "2,5 cm" = "2.5cm"; "x = 5" = "x=5"; "H₂O" = "H2O"; "10³" = "10^3".
 */
function logicNormIsian_(s) {
  var t = logicRapiIsian_(s);
  var angka = logicAngkaIsian_(t);
  if (angka !== null) return angka;
  var m = /^(rp\.? ?)?([-+]?\d[\d.,]*)(?: ?([a-z°%].*))?$/.exec(t);
  angka = m && (m[1] || m[3]) ? logicAngkaIsian_(m[2]) : null;
  return angka === null ? t : (m[1] ? 'rp' : '') + angka + (m[3] || '').replace(/\b([kcdm]?m|s)\^(-?\d)/g, '$1$2');
}
function logicRapiIsian_(s) {
  return String(s === undefined || s === null ? '' : s).toLowerCase().replace(/[‐-―−]/g, '-')
    .replace(/<sup>([^<]*)<\/sup>/g, '^$1').replace(/<\/?(?:sub|b|i|u|em|strong)>/g, '')
    .replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, function (x) { return '^' + x.split('').map(function (c) { return '0123456789+-'.charAt('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'.indexOf(c)); }).join(''); })
    .replace(/[₀-₉]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); })
    .replace(/\s+/g, ' ').trim().replace(/[.]+$/, '').trim()
    .replace(/(\d) ?[x×] ?(?=\d)/g, '$1×').replace(/ ?([=+×÷*\/^<>≤≥≠:°%()[\]{}-]) ?/g, '$1');
}
/** "1.250,5" → "1250.5", "3,50" → "3.5"; bukan angka → null. */
function logicAngkaIsian_(t) {
  var r = t.replace(/\s/g, '');
  if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(r)) r = r.replace(/\./g, '').replace(',', '.'); // format Indonesia 1.250,5
  else if (/^[-+]?\d+([.,]\d+)?$/.test(r)) r = r.replace(',', '.');
  else return null;
  return String(Number(r));
}
/** Jawaban yang berupa daftar dibandingkan per isinya: "11, 13" = "11 dan 13" = "11;13"; "(2, 3)" = "(2,3)". Urutannya harus sama. */
function logicDaftarIsian_(s) {
  return logicRapiIsian_(s).split(/[\s,;&]+/).filter(function (x) { return x && x !== 'dan' && x !== 'and'; }).map(logicNormIsian_).join(' ');
}

function logicIsianBenar_(jawaban, diterima) {
  var a = logicNormIsian_(jawaban);
  if (!a) return false;
  var berdaftar = function (s) { return /[;&]|,\D|\D,|\s(?:dan|and)\s/i.test(String(s)); };
  return (diterima || []).some(function (k) {
    return logicNormIsian_(k) === a || ((berdaftar(k) || berdaftar(jawaban)) && logicDaftarIsian_(k) === logicDaftarIsian_(jawaban));
  });
}

/**
 * Apakah soal dianggap sudah dijawab (dipakai untuk hitungan "terjawab" & analisis butir).
 * Benar/Salah baru dihitung terjawab bila SEMUA pernyataannya diisi (sama dengan model CBT Try Out).
 */
function logicSudahDijawab_(q, a) {
  if (a === undefined || a === null || a === '') return false;
  if (q.tipe === 'PGK') return Array.isArray(a) && a.length > 0;
  if (q.tipe === 'BS') {
    if (!Array.isArray(a) || !a.length) return false;
    for (var i = 0; i < Math.max(a.length, (q.opsi || []).length); i++) if (a[i] !== true && a[i] !== false) return false;
    return true;
  }
  if (q.tipe === 'ISIAN' || q.tipe === 'ESAI') return String(a).trim() !== '';
  return !isNaN(Number(a));
}

/** Poin maksimum satu soal. PG dengan poin per pilihan: poin pilihan tertinggi. */
function logicBobotSoal_(q) {
  if (q.tipe === 'PG' && Array.isArray(q.poinOpsi) && q.poinOpsi.length) {
    return Math.max.apply(null, q.poinOpsi.map(function (x) { return Math.max(0, Number(x) || 0); }));
  }
  return Math.max(0, Number(q.bobot) || 0);
}

/**
 * Nilai satu soal yang dinilai otomatis (semua tipe kecuali ESAI).
 * PG: benar = bobot, atau poin pilihan bila poinOpsi diisi. PGK/BS/ISIAN: poin penuh bila seluruhnya tepat.
 */
function logicSkorSoal_(q, a) {
  var bobot = logicBobotSoal_(q);
  var dijawab = logicSudahDijawab_(q, a);
  var benar = false;
  var poin = 0;
  if (!dijawab) return { poin: 0, benar: false, dijawab: false };
  if (q.tipe === 'PGK') {
    var kunci = (q.kunciJamak || []).map(Number).sort();
    var pilih = a.map(Number).sort();
    benar = kunci.length === pilih.length && kunci.every(function (k, i) { return k === pilih[i]; });
  } else if (q.tipe === 'BS') {
    var kb = q.kunciJamak || [];
    benar = kb.length > 0 && kb.every(function (k, i) { return a[i] === k; });
  } else if (q.tipe === 'ISIAN') {
    benar = logicIsianBenar_(a, q.kunciJamak);
  } else {
    var idx = Number(a);
    if (Array.isArray(q.poinOpsi) && q.poinOpsi.length) {
      poin = Math.min(bobot, Math.max(0, Number(q.poinOpsi[idx]) || 0));
      return { poin: poin, benar: idx === Number(q.kunci), dijawab: true };
    }
    benar = idx === Number(q.kunci);
  }
  return { poin: benar ? bobot : 0, benar: benar, dijawab: true };
}

/**
 * Menilai jawaban kuis. Soal non-esai dinilai otomatis; soal ESAI memakai skor dari trainer.
 * Nilai akhir berskala 0–100 berdasarkan bobot soal; perBagian = poin & poin maksimum tiap bagian (subtes).
 */
function logicGradeQuiz_(questions, answers, essayScores) {
  answers = answers || {};
  essayScores = essayScores || {};
  var total = 0;
  var pgPoints = 0;
  var essayPoints = 0;
  var essayPending = 0;
  var details = [];
  var perBagian = {};
  // Rekap jumlah soal; poin = soal berpoin per pilihan (TKP) yang tidak mengenal benar/salah.
  var rekap = { benar: 0, salah: 0, kosong: 0, poin: 0, esai: 0 };
  questions.forEach(function (q) {
    var bobot = logicBobotSoal_(q);
    var nama = q.bagian || '';
    var b = perBagian[nama] || (perBagian[nama] = { poin: 0, total: 0, benar: 0, jumlah: 0 });
    total += bobot;
    b.total += bobot;
    b.jumlah++;
    if (q.tipe === 'ESAI') {
      var s = essayScores[q.id];
      var graded = s !== undefined && s !== null && s !== '';
      var pts = graded ? Math.min(bobot, Math.max(0, Number(s) || 0)) : 0;
      if (!graded) essayPending++;
      essayPoints += pts;
      b.poin += pts;
      rekap.esai++;
      details.push({ id: q.id, tipe: 'ESAI', poin: pts, dinilai: graded, bagian: nama });
    } else {
      var r = logicSkorSoal_(q, answers[q.id]);
      pgPoints += r.poin;
      b.poin += r.poin;
      if (r.benar) b.benar++;
      if (!r.dijawab) rekap.kosong++;
      else if (Array.isArray(q.poinOpsi) && q.poinOpsi.length) rekap.poin++;
      else if (r.benar) rekap.benar++;
      else rekap.salah++;
      details.push({ id: q.id, tipe: q.tipe || 'PG', poin: r.poin, benar: r.benar, bagian: nama });
    }
  });
  var score = total > 0 ? Math.round(((pgPoints + essayPoints) / total) * 10000) / 100 : 0;
  Object.keys(perBagian).forEach(function (k) { perBagian[k].poin = Math.round(perBagian[k].poin * 100) / 100; });
  return {
    poinPG: pgPoints,
    poinEsai: essayPoints,
    poin: Math.round((pgPoints + essayPoints) * 100) / 100,
    total: total,
    nilai: score,
    perluDinilai: essayPending > 0,
    rincian: details,
    perBagian: perBagian,
    rekap: rekap,
  };
}

// ---------------------------------------------------------------------------
// Gambar di dalam soal: penanda [GAMBAR n] pada pertanyaan, pilihan, dan pembahasan
// ---------------------------------------------------------------------------

function logicFileGambar_(l) {
  if (!l || !l.fileId) return false;
  return /^image\//.test(String(l.mime || '')) || /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(String(l.namaFile || ''));
}
/** Semua gambar satu soal berurutan: lampiran bergambar (bila ada) lalu q.gambar. */
function logicGambarSoal_(q) {
  return (logicFileGambar_(q.lampiran) ? [q.lampiran] : []).concat(Array.isArray(q.gambar) ? q.gambar : []);
}
/** Penanda [GAMBAR] tanpa nomor diberi nomor berurutan (pertanyaan → pilihan → pembahasan). Mengubah q langsung. */
function logicNomoriGambar_(q) {
  var n = 0;
  var ubah = function (t) {
    return String(t || '').replace(/\[\s*(?:GAMBAR|GBR)\s*(\d{0,2})\s*\]/gi, function (_, no) {
      n = no ? Math.max(n, Number(no)) : n + 1;
      return '[GAMBAR ' + (no ? Number(no) : n) + ']';
    });
  };
  q.pertanyaan = ubah(q.pertanyaan);
  q.opsi = (q.opsi || []).map(ubah);
  q.pembahasan = ubah(q.pembahasan);
  return q;
}
/** Nomor gambar yang disebut di sebuah teks → {nomor: true}. */
function logicNomorGambarDipakai_(teks) {
  var ada = {};
  String(teks || '').replace(/\[\s*(?:GAMBAR|GBR)\s*(\d{1,2})\s*\]/gi, function (_, no) { ada[Number(no)] = true; return ''; });
  return ada;
}
/** Daftar gambar untuk siswa yang belum boleh melihat pembahasan: gambar yang hanya dipakai pembahasan diganti null. */
function logicGambarTanpaPembahasan_(q) {
  var bahas = logicNomorGambarDipakai_(q.pembahasan);
  var soal = logicNomorGambarDipakai_([q.pertanyaan].concat(q.opsi || []).join('\n'));
  return logicGambarSoal_(q).map(function (g, i) { return bahas[i + 1] && !soal[i + 1] ? null : g; });
}

/** Statistik nilai untuk satu evaluasi. */
function logicStats_(scores, kkm) {
  var vals = scores.filter(function (v) { return typeof v === 'number' && !isNaN(v); });
  if (vals.length === 0) return { jumlah: 0, rataRata: null, tertinggi: null, terendah: null, tuntas: 0, persenTuntas: 0 };
  var sum = vals.reduce(function (a, b) { return a + b; }, 0);
  var tuntas = vals.filter(function (v) { return v >= kkm; }).length;
  return {
    jumlah: vals.length,
    rataRata: Math.round((sum / vals.length) * 100) / 100,
    tertinggi: Math.max.apply(null, vals),
    terendah: Math.min.apply(null, vals),
    tuntas: tuntas,
    persenTuntas: Math.round((tuntas / vals.length) * 100),
  };
}

/**
 * Analisis butir soal yang dinilai otomatis: persentase siswa yang menjawab benar, sebaran pilihan
 * (PG/PGK), dan jawaban isian terbanyak (ISIAN) — membantu menemukan jawaban benar lain yang belum dimasukkan.
 */
function logicItemAnalysis_(questions, submissions) {
  return questions
    .filter(function (q) { return q.tipe !== 'ESAI'; })
    .map(function (q) {
      var answered = 0;
      var correct = 0;
      var tipe = q.tipe || 'PG';
      var dist = tipe === 'PG' || tipe === 'PGK' ? (q.opsi || []).map(function () { return 0; }) : [];
      var isian = {};
      submissions.forEach(function (s) {
        var a = (s.jawaban || {})[q.id];
        var r = logicSkorSoal_(q, a);
        if (!r.dijawab) return;
        answered++;
        if (r.benar) correct++;
        if (tipe === 'PG' && dist[Number(a)] !== undefined) dist[Number(a)]++;
        else if (tipe === 'PGK') a.forEach(function (i) { if (dist[Number(i)] !== undefined) dist[Number(i)]++; });
        else if (tipe === 'ISIAN') {
          var k = logicNormIsian_(a);
          isian[k] = isian[k] || { teks: String(a).trim(), jumlah: 0, benar: r.benar };
          isian[k].jumlah++;
        }
      });
      return {
        id: q.id,
        nomor: questions.indexOf(q) + 1,
        tipe: tipe,
        bagian: q.bagian || '',
        pertanyaan: q.pertanyaan,
        dijawab: answered,
        benar: correct,
        persenBenar: submissions.length ? Math.round((correct / submissions.length) * 100) : 0,
        sebaran: dist,
        isianTeratas: Object.keys(isian).map(function (k) { return isian[k]; })
          .sort(function (x, y) { return y.jumlah - x.jumlah; }).slice(0, 5),
      };
    });
}

// ---------------------------------------------------------------------------
// Impor siswa massal
// ---------------------------------------------------------------------------

/**
 * Format setiap baris: nama; username; kelas (pisahkan beberapa kelas dengan |); sandi (opsional)
 * Pemisah boleh titik koma, koma, atau tab.
 */
function logicParseImport_(text, classes) {
  var byName = {};
  classes.forEach(function (c) { byName[String(c.nama).trim().toLowerCase()] = c.id; });
  var rows = [];
  var errors = [];
  String(text || '')
    .split(/\r?\n/)
    .forEach(function (line, i) {
      if (!line.trim()) return;
      var sep = line.indexOf('\t') >= 0 ? '\t' : line.indexOf(';') >= 0 ? ';' : ',';
      var parts = line.split(sep).map(function (x) { return x.trim(); });
      var nama = parts[0];
      var username = (parts[1] || '').toLowerCase();
      if (i === 0 && /^nama$/i.test(nama)) return; // baris judul
      if (!nama || !username) {
        errors.push('Baris ' + (i + 1) + ': nama dan username wajib diisi.');
        return;
      }
      var kelasIds = [];
      var unknown = [];
      (parts[2] || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (k) {
        var id = byName[k.toLowerCase()];
        if (id) kelasIds.push(id);
        else unknown.push(k);
      });
      if (unknown.length) {
        errors.push('Baris ' + (i + 1) + ': kelas tidak ditemukan: ' + unknown.join(', '));
        return;
      }
      rows.push({ baris: i + 1, nama: nama, username: username, kelasIds: kelasIds, sandi: parts[3] || '' });
    });
  return { rows: rows, errors: errors };
}

// ---------------------------------------------------------------------------
// Acak deterministik (urutan soal tetap sama untuk satu siswa saat halaman dimuat ulang)
// ---------------------------------------------------------------------------

function logicShuffle_(items, seed) {
  var h = 2166136261;
  for (var i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  var rand = function () {
    h += 0x6d2b79f5;
    var t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  var arr = items.slice();
  for (var j = arr.length - 1; j > 0; j--) {
    var k = Math.floor(rand() * (j + 1));
    var tmp = arr[j];
    arr[j] = arr[k];
    arr[k] = tmp;
  }
  return arr;
}

/** Teks soal/pilihan tanpa tanda format, rumus, dan penanda gambar, diapit spasi (untuk dicari hurufnya). perBaris: pergantian baris dipertahankan. */
function logicTeksPolos_(t, perBaris) {
  return ' ' + String(t === undefined || t === null ? '' : t).replace(/<[^<>]*>/g, '').replace(/\$[^$]*\$|\[GAMBAR[^\[\]]*\]/gi, ' ').replace(perBaris ? /[^\S\n]+/g : /\s+/g, ' ').trim() + ' ';
}
/** Pola satu huruf pilihan yang berdiri sendiri (A sampai pilihan ke-n), boleh berkurung atau bertanda kutip. */
function logicPolaHuruf_(n, kapitalSaja) {
  var z = Math.max(0, Math.min(n, 26) - 1);
  return '[("\'“‘]?[A-' + String.fromCharCode(65 + z) + (kapitalSaja ? '' : 'a-' + String.fromCharCode(97 + z)) + '][)"\'”’]?';
}
function logicCocokPola_(teks, pola) {
  return pola.some(function (p) { return new RegExp(p).test(teks); });
}
/** Apakah sebuah pilihan menunjuk pilihan lain lewat hurufnya ("A dan B benar", "jawaban C"), atau hanya berupa label gambar ("B")? */
function logicSebutHuruf_(teks, n) {
  var h = logicPolaHuruf_(n);
  var akhir = '(?![A-Za-z0-9])';
  return logicCocokPola_(logicTeksPolos_(teks), [
    '^ ' + h + '[.)]? $',
    '[^A-Za-z0-9]' + h + '\\.? ?(?:[,;&/–-]|dan/atau|dan|atau|serta|maupun|sampai|hingga|s\\.?/?d\\.?|and|or|to) ?(?:dan |atau |and |or )?' + h + akhir,
    '[^A-Za-z0-9](?:[Jj]awaban|[Pp]ilihan|[Oo]psi|[Oo]ption|[Aa]nswer|[Hh]uruf|[Bb]utir|[Pp]oin)(?:nya)?[ :=]+' + h + akhir,
    // "only a few": huruf kecil hanya dihitung bila kalimatnya berhenti di situ atau disusul "benar", "yang", dst.
    '[^A-Za-z0-9](?:[Kk]ecuali|[Ss]elain|[Ee]xcept|[Hh]anya|[Oo]nly) ' + logicPolaHuruf_(n, true) + akhir,
    '[^A-Za-z0-9](?:[Kk]ecuali|[Ss]elain|[Ee]xcept|[Hh]anya|[Oo]nly) ' + h + '(?= ?(?:$|[.,;]|(?:yang|saja|benar|salah|betul|tepat|is)[^A-Za-z]))',
    '^ ' + h + ' (?:saja|benar|salah|betul|tepat|only)[^A-Za-z]',
  ]);
}
/** Apakah pembahasan menyebut huruf pilihan ("jadi jawaban yang benar C", "A. Salah, karena …")? */
function logicBahasSebutHuruf_(teks, n) {
  var h = logicPolaHuruf_(n, true);
  var akhir = '(?![A-Za-z0-9])';
  return logicSebutHuruf_(teks, n) || logicCocokPola_(logicTeksPolos_(teks, true), [
    '(?:[Jj]awab|[Kk]unci|[Pp]ilihan|[Oo]psi|[Oo]ption|[Aa]nswer)[^.\\n]{0,40}[^A-Za-z0-9]' + h + akhir,
    '(?:^|\\n) *' + h + '[.)] ',
    '[^A-Za-z0-9]' + h + ' (?:adalah|merupakan|benar|salah|betul|tepat|keliru|kurang)[^A-Za-z]',
    '(?:adalah|yaitu|ialah|yakni|benar|tepat|betul)[ :]+' + h + '[.,;]?(?=\\s)',
    '(?:→|⇒|∴|=>|->) ?' + h + akhir,
    '\\(' + h + '\\)',
  ]);
}
/** "Semua benar", "Tidak ada jawaban yang benar", "Kedua jawaban di atas salah", dan sejenisnya: tetap di tempatnya, tidak ikut diacak. */
function logicOpsiMenetap_(teks) {
  var t = logicTeksPolos_(teks).trim().toLowerCase();
  if (t.length > 70) return false;
  return /^(?:tidak|tak) ada$/.test(t) || /(?:benar|salah|betul|tepat) semua(?:nya)?\.?$/.test(t) ||
    /^(?:jawaban|pilihan|opsi)(?![a-z]).*(?:di ?atas|semua|tidak ada|tak ada|benar|salah)/.test(t) ||
    /^(?:(?:semua|seluruh|kedua|ketiga|keempat)(?:nya)?|(?:tidak|tak) (?:ada|satu ?pun)|bukan salah satu|all|none|both|neither)(?![a-z])/.test(t) &&
    /(?:benar|salah|betul|tepat|sesuai|keliru|jawaban|pilihan|opsi|di ?atas|tersebut|above|correct|right|wrong|true|false)/.test(t);
}
/**
 * Urutan tampil pilihan jawaban yang diacak (indeks asli per posisi), atau null bila soalnya harus tampil sesuai naskah.
 * Naskah ujian sering memuat pilihan yang menunjuk huruf lain, label pada gambar, atau petunjuk "pilihlah A jika …":
 * bila ikut diacak, hurufnya menunjuk pilihan yang keliru.
 */
function logicUrutOpsi_(opsi, pertanyaan, benih) {
  var n = opsi.length;
  var h = logicPolaHuruf_(n, true);
  var tanya = logicTeksPolos_(pertanyaan);
  // Petunjuk "A. Jika …, B. Jika …" (dua huruf atau lebih; satu saja bisa berarti "titik A jika …") atau "pilihlah A …".
  var jika = tanya.match(new RegExp('[^A-Za-z0-9]' + h + '[.:,=]? ?(?:[Jj]ika|[Bb]ila|[Aa]pabila|[Kk]alau|[Ii]f)(?![A-Za-z])', 'g')) || [];
  if (jika.length > 1 || new RegExp('(?:[Pp]ilih|[Jj]awab|[Tt]ulis|[Hh]itamkan)(?:lah)?(?: huruf| opsi| pilihan)? ' + h + '(?![A-Za-z0-9])').test(tanya)) return null;
  var bebas = [];
  var label = 0;
  var rujukAtas = n;
  var rujukBawah = false;
  for (var i = 0; i < n; i++) {
    var t = logicTeksPolos_(opsi[i]);
    if (logicSebutHuruf_(opsi[i], n)) return null;
    // "Gambar A", "Gambar B", … pada huruf yang sama: label di gambar soal.
    if (new RegExp('[^A-Za-z0-9]\\(?' + String.fromCharCode(65 + i) + '\\)?\\.? $').test(t)) label++;
    if (!logicOpsiMenetap_(opsi[i])) bebas.push(i);
    else if (/di ?bawah|below/i.test(t)) rujukBawah = true;
    else if (/di ?atas|above|kedua|ketiga|keempat|both|neither/i.test(t)) rujukAtas = Math.min(rujukAtas, i);
  }
  // "Kedua jawaban di atas benar" yang masih diikuti pilihan lain: pilihan di atasnya harus tetap di atas.
  if (label > 1 || rujukBawah || (bebas.length && bebas[bebas.length - 1] > rujukAtas)) return null;
  var acak = logicShuffle_(bebas, benih);
  return opsi.map(function (o, k) { return bebas.indexOf(k) < 0 ? k : acak.shift(); });
}

// ---------------------------------------------------------------------------
// Pengingat WhatsApp
// ---------------------------------------------------------------------------

var BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "2026-12-07" -> "7 Desember 2026" */
function logicTanggalPanjang_(dateStr) {
  var p = String(dateStr).split('-');
  return Number(p[2]) + ' ' + BULAN_PANJANG[Number(p[1]) - 1] + ' ' + p[0];
}

/** "10–23 Agustus 2026", "28 September – 11 Oktober 2026", "28 Desember 2026 – 10 Januari 2027". */
function logicRentangTanggal_(a, b) {
  if (a === b) return logicTanggalPanjang_(a);
  var x = String(a).split('-');
  var y = String(b).split('-');
  if (x[0] !== y[0]) return logicTanggalPanjang_(a) + ' – ' + logicTanggalPanjang_(b);
  if (x[1] !== y[1]) return Number(x[2]) + ' ' + BULAN_PANJANG[Number(x[1]) - 1] + ' – ' + logicTanggalPanjang_(b);
  return Number(x[2]) + '–' + logicTanggalPanjang_(b);
}

/** Ganti {penanda} dalam templat dengan data. Penanda yang tidak dikenal dibiarkan apa adanya. */
function logicIsiTemplat_(templat, data) {
  return String(templat || '').replace(/\{(\w+)\}/g, function (semua, k) {
    var v = Object.prototype.hasOwnProperty.call(data, k) ? data[k] : undefined;
    return v === undefined || v === null ? semua : String(v);
  });
}

/**
 * Tentukan pengingat yang jatuh tempo dan belum pernah dibuat.
 * p = {
 *   meetings: [{id, kelasId, tanggal, mulai, status}],
 *   classes: {kelasId: {aktif, waGrup, waDijeda}},
 *   now: ms, toMs: function(tanggal, jam) -> ms (zona waktu lembaga),
 *   h1: {aktif, jam}, hariH: {aktif, menit},
 *   sent: {kunciUnik: true}, windowMs: lama jendela kirim H-1 (agar pengingat basi tidak terkirim)
 * }
 * Hasil: [{jenis: 'H1'|'HARI_H', kunciUnik, kelasId, tanggal, pertemuanIds}]
 * H-1 dikirim satu pesan per kelas per tanggal (berisi semua pertemuan hari itu);
 * hari-H dikirim per pertemuan. Kunci memuat tanggal & jam sehingga jadwal yang dipindah mendapat pengingat baru.
 */
function logicDueReminders_(p) {
  var out = [];
  var sent = p.sent || {};
  var windowMs = p.windowMs || 3 * 3600 * 1000;
  var aktif = p.meetings.filter(function (m) {
    var k = p.classes[m.kelasId];
    return m.status === 'TERJADWAL' && k && k.aktif !== false && k.waGrup && !k.waDijeda && logicIsDate_(m.tanggal) && logicIsTime_(m.mulai);
  });
  if (p.h1 && p.h1.aktif) {
    var grup = {};
    var urutan = [];
    aktif.forEach(function (m) {
      var key = m.kelasId + '|' + m.tanggal;
      if (!grup[key]) {
        grup[key] = [];
        urutan.push(key);
      }
      grup[key].push(m);
    });
    urutan.forEach(function (key) {
      var list = grup[key].slice().sort(function (a, b) { return a.mulai.localeCompare(b.mulai); });
      var first = list[0];
      var kirim = p.toMs(logicAddDays_(first.tanggal, -1), p.h1.jam);
      var mulai = p.toMs(first.tanggal, first.mulai);
      var kunci = 'H1|' + first.kelasId + '|' + first.tanggal;
      if (p.now >= kirim && p.now < kirim + windowMs && p.now < mulai && !sent[kunci]) {
        out.push({ jenis: 'H1', kunciUnik: kunci, kelasId: first.kelasId, tanggal: first.tanggal, pertemuanIds: list.map(function (m) { return m.id; }) });
      }
    });
  }
  if (p.hariH && p.hariH.aktif) {
    aktif.forEach(function (m) {
      var mulai = p.toMs(m.tanggal, m.mulai);
      var kirim = mulai - p.hariH.menit * 60000;
      var kunci = 'HH|' + m.id + '|' + m.tanggal + '|' + m.mulai;
      if (p.now >= kirim && p.now < mulai && !sent[kunci]) {
        out.push({ jenis: 'HARI_H', kunciUnik: kunci, kelasId: m.kelasId, tanggal: m.tanggal, pertemuanIds: [m.id] });
      }
    });
  }
  return out;
}

/**
 * Pengingat les di aplikasi yang jatuh tempo: pertemuan yang mulai dalam `menit` menit ke depan dan belum
 * pernah diingatkan. Pertemuan berikutnya dari kelas (atau siswa PTS) yang sama pada hari yang sama yang
 * menyambung (mulai paling lambat `gabungMenit` setelah yang sebelumnya selesai) ikut dalam satu pengingat.
 * p = {
 *   meetings: [{id, kelasId, tanggal, mulai, selesai, status, jenis, siswaId}],
 *   classes: {kelasId: {aktif}}, now: ms, toMs: function(tanggal, jam) -> ms,
 *   menit: number, gabungMenit?: number (bawaan 30), sent: {kunci: true}
 * }
 * Hasil: [{kunci: [...], pertemuanIds: [...], kelasId, siswaId, pts, tanggal, mulaiMs}]
 * Kunci memuat tanggal & jam sehingga pertemuan yang dipindah diingatkan lagi pada waktu barunya.
 */
function logicPengingatLes_(p) {
  var sent = p.sent || {};
  var gabung = (p.gabungMenit === undefined ? 30 : p.gabungMenit) * 60000;
  var kunci = function (m) { return 'PL|' + m.id + '|' + m.tanggal + '|' + m.mulai; };
  var grup = function (m) { return m.jenis === 'PTS' ? 'PTS|' + m.siswaId : 'K|' + m.kelasId; };
  var aktif = p.meetings
    .filter(function (m) {
      if (m.status !== 'TERJADWAL' && m.status !== 'KONFLIK') return false;
      if (!logicIsDate_(m.tanggal) || !logicIsTime_(m.mulai)) return false;
      if (m.jenis === 'PTS') return !!m.siswaId;
      var k = p.classes[m.kelasId];
      return !!k && k.aktif !== false;
    })
    .sort(function (a, b) { return a.tanggal.localeCompare(b.tanggal) || a.mulai.localeCompare(b.mulai) || String(a.id).localeCompare(String(b.id)); });
  var dipakai = {};
  var out = [];
  aktif.forEach(function (m, i) {
    if (dipakai[m.id] || sent[kunci(m)]) return;
    var mulai = p.toMs(m.tanggal, m.mulai);
    if (!(p.now >= mulai - p.menit * 60000 && p.now < mulai)) return;
    var isi = [m];
    var akhir = p.toMs(m.tanggal, logicIsTime_(m.selesai) ? m.selesai : m.mulai);
    for (var j = i + 1; j < aktif.length; j++) {
      var x = aktif[j];
      if (x.tanggal !== m.tanggal) break;
      if (grup(x) !== grup(m) || dipakai[x.id] || sent[kunci(x)]) continue;
      if (p.toMs(x.tanggal, x.mulai) > akhir + gabung) break;
      isi.push(x);
      akhir = Math.max(akhir, p.toMs(x.tanggal, logicIsTime_(x.selesai) ? x.selesai : x.mulai));
    }
    isi.forEach(function (x) { dipakai[x.id] = true; });
    out.push({
      kunci: isi.map(kunci),
      pertemuanIds: isi.map(function (x) { return x.id; }),
      kelasId: m.jenis === 'PTS' ? '' : m.kelasId,
      siswaId: m.jenis === 'PTS' ? m.siswaId : '',
      pts: m.jenis === 'PTS',
      tanggal: m.tanggal,
      mulaiMs: mulai,
    });
  });
  return out;
}

/** Sisa waktu dalam kata-kata, dibulatkan ke 5 menit: "3 jam", "2 jam 50 menit", "45 menit". */
function logicSisaWaktu_(ms) {
  var menit = Math.max(0, Math.round(ms / 300000) * 5);
  if (menit < 5) return 'sebentar lagi';
  var jam = Math.floor(menit / 60);
  var sisa = menit % 60;
  return (jam ? jam + ' jam' : '') + (jam && sisa ? ' ' : '') + (sisa ? sisa + ' menit' : '') + ' lagi';
}

/**
 * Normalisasi tujuan WhatsApp: ID grup ("1203…@g.us") atau nomor ("0812…" -> "62812…").
 * Mengembalikan '' bila tidak valid.
 */
function logicNormalWaTujuan_(v) {
  var s = String(v === undefined || v === null ? '' : v).trim().replace(/\s+/g, '');
  if (!s) return '';
  if (s.indexOf('@') >= 0) return /^[\w.-]{5,60}@[a-z.]{4,20}$/i.test(s) ? s : '';
  var angka = s.replace(/[^\d]/g, '');
  if (/^0/.test(angka)) angka = '62' + angka.slice(1);
  if (angka.length >= 17 && angka.length <= 30) return angka + '@g.us'; // ID grup tanpa akhiran
  return angka.length >= 9 && angka.length <= 16 ? angka : '';
}

// ===== 03_Db.js =====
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

// ===== 04_Auth.js =====
/**
 * Autentikasi: akun disimpan di tab Pengguna (bukan akun Google), sehingga siswa cukup memakai
 * username & kata sandi dari admin. Sesi berupa token acak yang disimpan di tab Sesi.
 */

function penggunaPublik_(u) {
  return {
    id: u.id,
    peran: u.peran,
    nama: u.nama,
    username: u.username,
    kelasIds: u.kelasIds || [],
    telepon: u.telepon || '',
    aktif: u.aktif,
    wajibGantiSandi: !!u.wajibGantiSandi,
    dibuat: u.dibuat || '',
    loginTerakhir: u.loginTerakhir || '',
  };
}

function cariPenggunaByUsername_(username) {
  var rows = dbSemua_('Pengguna');
  for (var i = 0; i < rows.length; i++) if (String(rows[i].username).toLowerCase() === username) return rows[i];
  return null;
}

function authLogin_(payload) {
  var username = String(payload.username || '').trim().toLowerCase();
  var sandi = String(payload.sandi || '');
  if (!username || !sandi) gagal_('Username dan kata sandi wajib diisi.');

  var cache = CacheService.getScriptCache();
  var kunciGagal = 'gagal:' + username;
  var jumlahGagal = Number(cache.get(kunciGagal) || 0);
  if (jumlahGagal >= APP.MAKS_GAGAL_LOGIN) gagal_('Terlalu banyak percobaan masuk. Coba lagi dalam 10 menit.');

  var u = cariPenggunaByUsername_(username);
  if (!u || !samaAman_(hashSandi_(sandi, u.garam), u.hashSandi)) {
    cache.put(kunciGagal, String(jumlahGagal + 1), APP.JENDELA_GAGAL_LOGIN_DETIK);
    gagal_('Username atau kata sandi salah.');
  }
  if (!u.aktif) gagal_('Akun Anda dinonaktifkan. Hubungi admin.');
  cache.remove(kunciGagal);

  var token = tokenBaru_();
  var kedaluwarsa = new Date(Date.now() + APP.SESI_HARI * 86400000).toISOString();
  dbTambah_('Sesi', { token: token, userId: u.id, dibuat: sekarangIso_(), kedaluwarsa: kedaluwarsa });
  dbUbah_('Pengguna', u.id, { loginTerakhir: sekarangIso_() });
  cache.put('sesi:' + token, u.id, APP.CACHE_SESI_DETIK);
  return { token: token, user: penggunaPublik_(u) };
}

/** Kembalikan pengguna aktif pemilik token, atau null. */
function authPengguna_(token) {
  if (!token || typeof token !== 'string' || token.length < 32) return null;
  var userId = dbAmbilCache_('sesi:' + token);
  if (!userId) {
    var sesi = dbCari_('Sesi', token);
    if (!sesi || !sesi.kedaluwarsa || new Date(sesi.kedaluwarsa).getTime() < Date.now()) return null;
    userId = sesi.userId;
    CacheService.getScriptCache().put('sesi:' + token, userId, APP.CACHE_SESI_DETIK);
  }
  var u = dbCari_('Pengguna', userId);
  if (!u || !u.aktif) return null;
  return u;
}

function authLogout_(token) {
  if (!token) return;
  CacheService.getScriptCache().remove('sesi:' + token);
  dbHapus_('Sesi', token);
  var sidik = pushSidikSesi_(token);
  pushLepasSesi_(function (l) { return l.sesi === sidik; });
}

/** Akhiri semua sesi milik pengguna (kecuali token yang dikecualikan), beserta notifikasi push di perangkatnya. */
function authAkhiriSesi_(userId, kecualiToken) {
  var tetap = pushSidikSesi_(kecualiToken);
  pushLepasSesi_(function (l) { return l.userId === userId && l.sesi !== tetap; });
  var sesi = dbFilter_('Sesi', function (s) { return s.userId === userId && s.token !== kecualiToken; });
  if (!sesi.length) return;
  CacheService.getScriptCache().removeAll(sesi.map(function (s) { return 'sesi:' + s.token; }));
  dbHapusBanyak_('Sesi', sesi.map(function (s) { return s.token; }));
}

function authGantiSandi_(ctx) {
  var p = ctx.payload;
  var u = dbCari_('Pengguna', ctx.user.id);
  if (!samaAman_(hashSandi_(String(p.sandiLama || ''), u.garam), u.hashSandi)) gagal_('Kata sandi lama salah.');
  var baru = validasiSandi_(p.sandiBaru);
  if (baru !== String(p.konfirmasi || '')) gagal_('Konfirmasi kata sandi tidak cocok.');
  if (baru === String(p.sandiLama)) gagal_('Kata sandi baru harus berbeda dari kata sandi lama.');
  var garam = Utilities.getUuid();
  dbUbah_('Pengguna', u.id, { hashSandi: hashSandi_(baru, garam), garam: garam, wajibGantiSandi: false });
  authAkhiriSesi_(u.id, ctx.token);
  catatLog_(ctx.user, 'GANTI_SANDI', '');
  return { user: penggunaPublik_(dbCari_('Pengguna', u.id)) };
}

/** Buat atau perbarui kredensial pengguna; mengembalikan kata sandi awal bila dibuat otomatis. hash (opsional) = pengganti hashSandi_. */
function aturSandiPengguna_(user, sandi, hash) {
  var s = sandi ? validasiSandi_(sandi) : sandiAcak_(8);
  var garam = Utilities.getUuid();
  user.garam = garam;
  user.hashSandi = (hash || hashSandi_)(s, garam);
  user.wajibGantiSandi = true;
  return s;
}

// ===== 05_Api.js =====
/**
 * Pintu masuk tunggal dari tampilan (GitHub Pages & aplikasi HP): doPost → api({action, token, payload}).
 * Setiap aksi memiliki daftar peran yang diizinkan. Aksi penulisan dijalankan dengan LockService
 * agar aman ketika banyak pengguna menyimpan data bersamaan.
 *
 * Satu panggilan ke Apps Script butuh 1–2 detik walaupun pekerjaannya ringan, jadi beberapa pembacaan dapat digabung:
 *   {action: 'banyak', token, payload: {daftar: [{action, payload}, …]}} → {ok, data: {hasil: [{ok, data}, …]}}
 *   {action: 'trainer.materi.simpan', token, payload, lalu: [{action, payload}, …]} → {ok, data, lalu: [{ok, data}, …]}
 * `lalu` = data yang dibaca segera setelah penyimpanan berhasil; nilai payload '$id' diganti id data yang baru disimpan.
 * Hanya aksi bertanda `paket` yang dapat digabung. Daftarnya di sisi tampilan: AKSI_BACA di web/Data.js (dijaga tes).
 */

// Ditulis sebagai teks agar tidak bergantung pada urutan pemuatan file.
var SEMUA = ['ADMIN', 'TRAINER', 'SISWA'];
var STAF = ['ADMIN', 'TRAINER'];
var HANYA_ADMIN = ['ADMIN'];

var RUTE_CACHE = null;

/** Paling banyak aksi baca dalam satu permintaan gabungan. */
var MAKS_PAKET = 15;

/** Nama aksi "beranda" dalam permintaan gabungan: beranda sesuai peran pemilik sesi (dipakai saat login). */
var BERANDA_PERAN = { ADMIN: 'admin.beranda', TRAINER: 'trainer.beranda', SISWA: 'siswa.beranda' };

/**
 * publik: tanpa login. peran: peran yang boleh. tulis: dijalankan di dalam kunci tulis dengan data segar.
 * paket: membaca data untuk ditampilkan, boleh digabung (lihat di atas). tabel: yang dibaca aksi ini, diambil dari cache
 * sekaligus (dbPraBaca_); bila ada yang terlewat, tabel itu tetap terbaca, hanya lebih lambat.
 */
function daftarRute_() {
  if (RUTE_CACHE) return RUTE_CACHE;
  RUTE_CACHE = {
    // Umum
    'app.info': { publik: true, paket: true, tabel: ['Pengaturan'], fn: apiInfo_ },
    'auth.login': { publik: true, tulis: true, fn: function (ctx) { return authLogin_(ctx.payload); } },
    'auth.logout': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: function (ctx) { authLogout_(ctx.token); return true; } },
    'auth.saya': { peran: SEMUA, paket: true, tabel: [], bolehWajibGanti: true, fn: function (ctx) { return { user: penggunaPublik_(ctx.user) }; } },
    'auth.gantiSandi': { peran: SEMUA, tulis: true, bolehWajibGanti: true, fn: authGantiSandi_ },
    'profil.simpan': { peran: SEMUA, tulis: true, fn: profilSimpan_ },
    'kelas.daftar': { peran: SEMUA, paket: true, tabel: ['Kelas', 'PolaJadwal'], fn: kelasDaftarRingkas_ },
    // Notifikasi (kotak masuk semua peran; kirim untuk trainer & admin)
    'notif.ringkas': { peran: SEMUA, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal'], fn: notifRingkas_ },
    'notif.daftar': { peran: SEMUA, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal', 'Ruang', 'Pengaturan'], fn: notifDaftar_ },
    'notif.dibaca': { peran: SEMUA, tulis: true, fn: notifTandaiDibaca_ },
    'notif.opsi': { peran: STAF, paket: true, tabel: ['Pengaturan', 'Kelas', 'PolaJadwal'], fn: notifOpsi_ },
    'notif.templatJadwal': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Pertemuan', 'Pengaturan'], fn: notifTemplatJadwal_ },
    // Tanpa `tulis`: menulis di dalam kunci sendiri, lalu mengirim WhatsApp di luar kunci.
    'notif.kirim': { peran: STAF, fn: notifKirim_ },
    'notif.terkirim': { peran: STAF, paket: true, tabel: ['Notifikasi', 'NotifDibaca', 'Kelas', 'PolaJadwal', 'Ruang', 'PesanWA'], fn: notifTerkirim_ },
    'notif.hapus': { peran: STAF, tulis: true, fn: notifHapus_ },
    'notif.pengingat': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Notifikasi', 'NotifDibaca', 'Pertemuan'], fn: notifPengingat_ },
    'notif.pengingat.simpan': { peran: HANYA_ADMIN, tulis: true, fn: notifPengingatSimpan_ },
    'notif.pengingat.jalankan': { peran: HANYA_ADMIN, fn: notifPengingatJalankan_ },
    // Notifikasi push untuk aplikasi Android, iPhone/iPad dari Layar Utama, Chrome, Edge, Firefox. Lihat 18_Push.js.
    'push.kunci': { peran: SEMUA, fn: pushKunciApi_ },
    'push.daftar': { peran: SEMUA, tulis: true, fn: pushDaftar_ },
    'push.siap': { peran: SEMUA, tulis: true, fn: pushSiap_ },
    'push.hapus': { peran: SEMUA, tulis: true, fn: pushHapus_ },
    'push.uji': { peran: SEMUA, fn: pushUji_ },
    // Unggah lampiran (tanpa kunci: tidak menulis ke database, hanya ke Google Drive)
    'file.unggah': { peran: SEMUA, fn: fileUnggah_ },
    'file.bertahap.mulai': { peran: SEMUA, fn: fileBertahapMulai_ },
    'file.bertahap.kirim': { peran: SEMUA, fn: fileBertahapKirim_ },

    // Siswa
    'siswa.beranda': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Jawaban', 'Evaluasi', 'Materi', 'v:Soal', 'soal:jumlah'], fn: siswaBeranda_ },
    'siswa.materi': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Materi'], fn: siswaMateri_ },
    'siswa.evaluasi': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: siswaEvaluasi_ },
    // Menulis hanya bila waktu mengerjakan sudah habis atau ujian dibuka di perangkat ini, dengan kuncinya sendiri (cbtTulis_).
    'siswa.evaluasi.detail': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: siswaEvaluasiDetail_ },
    'siswa.evaluasi.mulai': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiMulai_ },
    'siswa.evaluasi.kirim': { peran: [PERAN.SISWA], tulis: true, fn: siswaEvaluasiKirim_ },
    // Ujian CBT: simpan otomatis (cepat, tanpa antre kunci) & pindah bagian berwaktu.
    'siswa.cbt.simpan': { peran: [PERAN.SISWA], tabel: ['Evaluasi', 'v:Soal'], fn: siswaCbtSimpan_ },
    'siswa.cbt.bagian': { peran: [PERAN.SISWA], tulis: true, fn: siswaCbtBagian_ },
    'siswa.nilai': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: siswaNilai_ },
    'siswa.jadwal': { peran: [PERAN.SISWA], paket: true, tabel: ['Kelas', 'Ruang', 'Presensi', 'Pertemuan'], fn: siswaJadwal_ },
    'siswa.pts': { peran: [PERAN.SISWA], paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Pertemuan', 'Pengampu', 'PTS'], fn: siswaPts_ },
    'siswa.pts.ajukan': { peran: [PERAN.SISWA], tulis: true, fn: siswaPtsAjukan_ },
    'siswa.pts.batal': { peran: [PERAN.SISWA], tulis: true, fn: siswaPtsBatal_ },

    // Trainer (admin juga boleh, untuk semua kelas)
    'trainer.beranda': { peran: STAF, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal', 'Pertemuan', 'Evaluasi', 'Jawaban', 'Materi'], fn: trainerBeranda_ },
    'trainer.kelas': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal'], fn: trainerKelas_ },
    'trainer.materi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Materi'], fn: trainerMateri_ },
    'trainer.materi.simpan': { peran: STAF, tulis: true, fn: trainerMateriSimpan_ },
    'trainer.materi.hapus': { peran: STAF, tulis: true, fn: trainerMateriHapus_ },
    'trainer.materi.terbit': { peran: STAF, tulis: true, fn: trainerMateriTerbit_ },
    'trainer.materi.salin': { peran: STAF, tulis: true, fn: trainerMateriSalin_ },
    'trainer.evaluasi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Jawaban', 'Evaluasi', 'v:Soal', 'soal:jumlah'], fn: trainerEvaluasi_ },
    'trainer.evaluasi.detail': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerEvaluasiDetail_ },
    'trainer.evaluasi.simpan': { peran: STAF, tulis: true, fn: trainerEvaluasiSimpan_ },
    'trainer.evaluasi.hapus': { peran: STAF, tulis: true, fn: trainerEvaluasiHapus_ },
    'trainer.evaluasi.hasil': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerEvaluasiHasil_ },
    'trainer.evaluasi.ekspor': { peran: STAF, tulis: true, fn: trainerEvaluasiEkspor_ },
    'trainer.evaluasi.umumkan': { peran: STAF, tulis: true, fn: trainerEvaluasiUmumkan_ },
    'trainer.evaluasi.berkas': { peran: STAF, fn: trainerEvaluasiBerkas_ },
    'trainer.soal.konversi': { peran: STAF, fn: trainerSoalKonversi_ },
    'trainer.soal.gambar': { peran: STAF, fn: trainerSoalGambar_ },
    'trainer.soal.layanan': { peran: STAF, fn: trainerSoalLayanan_ },
    'trainer.cbt.pantau': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerCbtPantau_ },
    'trainer.cbt.aksi': { peran: STAF, tulis: true, fn: trainerCbtAksi_ },
    'trainer.cbt.akhiriSemua': { peran: STAF, tulis: true, fn: trainerCbtAkhiriSemua_ },
    'trainer.cbt.token': { peran: STAF, tulis: true, fn: trainerCbtToken_ },
    'trainer.jawaban.detail': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Jawaban', 'Evaluasi', 'v:Soal'], fn: trainerJawabanDetail_ },
    'trainer.jawaban.nilai': { peran: STAF, tulis: true, fn: trainerJawabanNilai_ },
    'trainer.jawaban.reset': { peran: STAF, tulis: true, fn: trainerJawabanReset_ },
    'trainer.jadwal': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Presensi', 'Pertemuan'], fn: trainerJadwal_ },
    'trainer.presensi': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Ruang', 'Presensi', 'Pertemuan'], fn: trainerPresensi_ },
    'trainer.presensi.simpan': { peran: STAF, tulis: true, fn: trainerPresensiSimpan_ },
    'trainer.rekap': { peran: STAF, paket: true, tabel: ['Kelas', 'PolaJadwal', 'Evaluasi', 'Jawaban', 'Pertemuan', 'Presensi'], fn: trainerRekap_ },
    'trainer.rekap.ekspor': { peran: STAF, tulis: true, fn: trainerRekapEkspor_ },

    // Admin
    'admin.beranda': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'Pertemuan', 'PTS', 'Log'], fn: adminBeranda_ },
    'admin.pengguna': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas'], fn: adminPengguna_ },
    'admin.pengguna.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaSimpan_ },
    'admin.pengguna.resetSandi': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaResetSandi_ },
    'admin.pengguna.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaHapus_ },
    'admin.pengguna.impor': { peran: HANYA_ADMIN, tulis: true, fn: adminPenggunaImpor_ },
    'admin.kelas': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal'], fn: adminKelas_ },
    'admin.kelas.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasSimpan_ },
    'admin.kelas.anggota': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasAnggota_ },
    'admin.kelas.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminKelasHapus_ },
    'admin.ruang': { peran: HANYA_ADMIN, paket: true, tabel: ['Ruang', 'Pertemuan'], fn: adminRuang_ },
    'admin.ruang.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangSimpan_ },
    'admin.ruang.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminRuangHapus_ },
    'admin.dataAwal.nura': { peran: HANYA_ADMIN, tulis: true, fn: function (ctx) { return ctx.payload.pratinjau ? DATA_AWAL_NURA : adminDataAwalNura_(ctx); } },
    'admin.pengampu': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pengampu'], fn: adminPengampu_ },
    'admin.pengampu.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPengampuSimpan_ },
    'admin.pengampu.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPengampuHapus_ },
    'admin.pts': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Pengampu', 'Pengaturan', 'PTS'], fn: adminPts_ },
    'admin.pts.jadwalkan': { peran: HANYA_ADMIN, tulis: true, fn: adminPtsJadwalkan_ },
    'admin.pts.tolak': { peran: HANYA_ADMIN, tulis: true, fn: adminPtsTolak_ },
    'admin.pola': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'PolaJadwal'], fn: adminPola_ },
    'admin.pola.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaSimpan_ },
    'admin.pola.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPolaHapus_ },
    'admin.pertemuan': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pertemuan', 'Pengaturan'], fn: adminPertemuan_ },
    'admin.pertemuan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanSimpan_ },
    'admin.pertemuan.status': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanStatus_ },
    'admin.pertemuan.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminPertemuanHapus_ },
    'admin.jadwal.buat': { peran: HANYA_ADMIN, tulis: true, fn: adminJadwalBuat_ },
    'admin.unggahan': { peran: HANYA_ADMIN, paket: true, tabel: ['Kelas', 'Ruang', 'Pengampu', 'Pengaturan', 'PolaJadwal', 'Pertemuan', 'UnggahanJadwal', 'Notifikasi', 'NotifDibaca'], fn: adminUnggahan_ },
    // Hanya memeriksa (pratinjau), tidak menulis.
    'admin.unggahan.periksa': { peran: HANYA_ADMIN, tabel: ['Kelas', 'Ruang', 'Pengampu', 'Pengaturan', 'Pertemuan', 'Presensi', 'UnggahanJadwal', 'Notifikasi'], fn: adminUnggahanPeriksa_ },
    // Tanpa `tulis`: menulis di dalam kunci sendiri; pemicu pesan terjadwal dipasang di luar kunci.
    'admin.unggahan.simpan': { peran: HANYA_ADMIN, fn: adminUnggahanSimpan_ },
    'admin.unggahan.kirim': { peran: HANYA_ADMIN, fn: adminUnggahanKirim_ },
    'admin.unggahan.hapus': { peran: HANYA_ADMIN, tulis: true, fn: adminUnggahanHapus_ },
    'admin.pengaturan': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan'], fn: adminPengaturan_ },
    'admin.pengaturan.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminPengaturanSimpan_ },
    'admin.otomasi.atur': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiAtur_ },
    'admin.otomasi.jalankan': { peran: HANYA_ADMIN, tulis: true, fn: adminOtomasiJalankan_ },
    'admin.log': { peran: HANYA_ADMIN, paket: true, tabel: ['Log'], fn: adminLog_ },
    'admin.wa': { peran: HANYA_ADMIN, paket: true, tabel: ['Pengaturan', 'Kelas', 'Ruang', 'PesanWA'], fn: adminWa_ },
    'admin.wa.simpan': { peran: HANYA_ADMIN, tulis: true, fn: adminWaSimpan_ },
    'admin.wa.kelas': { peran: HANYA_ADMIN, tulis: true, fn: adminWaKelas_ },
    'admin.wa.grup': { peran: HANYA_ADMIN, fn: adminWaGrup_ },
    'admin.wa.tes': { peran: HANYA_ADMIN, fn: adminWaTes_ },
    'admin.wa.pratinjau': { peran: HANYA_ADMIN, fn: adminWaPratinjau_ },
    'admin.wa.kirim': { peran: HANYA_ADMIN, fn: adminWaKirim_ },
    'admin.wa.proses': { peran: HANYA_ADMIN, fn: adminWaProses_ },
    'admin.wa.batal': { peran: HANYA_ADMIN, tulis: true, fn: adminWaBatal_ },
    'admin.wa.jalankan': { peran: HANYA_ADMIN, fn: adminWaJalankan_ },
  };
  return RUTE_CACHE;
}

/** Rute sebuah aksi, atau null bila tidak dikenal. */
function ruteAksi_(aksi) {
  var semua = daftarRute_();
  aksi = String(aksi || '');
  return Object.prototype.hasOwnProperty.call(semua, aksi) ? semua[aksi] : null;
}

/** Fungsi yang dipanggil dari browser. Selalu mengembalikan {ok, data} atau {ok:false, error}. */
function api(req) {
  dbReset_();
  PUSH.antre = [];
  PUSH.konfirmasi = [];
  try {
    req = req || {};
    if (req.action === 'banyak') return apiBanyak_(req);
    var hasil = apiJalankan_(req);
    if (hasil.ok && Array.isArray(req.lalu) && req.lalu.length) hasil.lalu = apiLalu_(req, hasil.data);
    return hasil;
  } catch (e) {
    return apiGalat_(e);
  } finally {
    PUSH.antre = [];
    PUSH.konfirmasi = [];
    dbReset_();
  }
}

/**
 * Jalankan satu aksi dan bungkus hasilnya; tidak pernah melempar galat. user = hasil authPengguna_ bila sesi sudah
 * diperiksa (permintaan gabungan), undefined bila belum.
 */
function apiJalankan_(req, user) {
  try {
    var rute = ruteAksi_(req.action);
    if (!rute) gagal_('Aksi tidak dikenal.');
    var ctx = { token: req.token || '', payload: req.payload || {}, user: null };
    if (user === undefined) dbPraBaca_((rute.publik ? [] : ['sesi:' + ctx.token, 'Pengguna']).concat(rute.tabel || []));
    if (!rute.publik) {
      ctx.user = user === undefined ? authPengguna_(ctx.token) : user && dbSalin_(user);
      if (!ctx.user) return { ok: false, kode: 'AUTH', error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' };
      if (rute.peran.indexOf(ctx.user.peran) < 0) gagal_('Anda tidak memiliki akses ke fitur ini.');
      if (ctx.user.wajibGantiSandi && !rute.bolehWajibGanti) {
        return { ok: false, kode: 'GANTI_SANDI', error: 'Silakan ganti kata sandi Anda terlebih dahulu.' };
      }
    }
    var data = rute.tulis ? denganKunci_(function () { dbPastikanModeTulis_(); return rute.fn(ctx); }) : rute.fn(ctx);
    // Notifikasi yang dibuat aksi ini: kirim push ke perangkat penerima setelah kunci tulis dilepas.
    if (PUSH.antre.length || PUSH.konfirmasi.length) pushKirimAntrean_();
    return { ok: true, data: jsonAman_(data === undefined ? null : data) };
  } catch (e) {
    return apiGalat_(e);
  }
}

/** Galat → jawaban untuk klien. Pesan galat tak terduga tidak ditampilkan, hanya kode rujukannya di log. */
function apiGalat_(e) {
  if (e instanceof AppError_ || (e && e.name === 'AppError')) {
    var r = { ok: false, error: e.message };
    if (e.kode === 'BENTROK') r.kode = e.kode; // klien dapat menawarkan "muat ulang"
    return r;
  }
  var ref = Utilities.getUuid().slice(0, 8);
  console.error('[' + ref + '] ' + (e && e.stack ? e.stack : e));
  return { ok: false, error: 'Terjadi kesalahan pada server (kode ' + ref + '). Coba lagi atau hubungi admin.' };
}

/** Aksi "banyak": beberapa pembacaan dalam satu permintaan. */
function apiBanyak_(req) {
  var daftar = req.payload && req.payload.daftar;
  if (!Array.isArray(daftar) || !daftar.length || daftar.length > MAKS_PAKET) gagal_('Permintaan gabungan tidak valid.');
  return { ok: true, data: { hasil: apiBaca_(daftar, req.token) } };
}

/**
 * Pembacaan yang diminta bersama penyimpanan (`lalu`), agar halaman langsung menampilkan data terbaru tanpa permintaan
 * kedua. Penyimpanannya sudah berhasil, jadi kegagalan di sini tidak pernah membuatnya tampak gagal.
 */
function apiLalu_(req, data) {
  try {
    dbKembaliBaca_();
    var lalu = req.lalu.map(function (x) {
      var isi = x && x.payload && typeof x.payload === 'object' ? Object.assign({}, x.payload) : {};
      Object.keys(isi).forEach(function (k) { if (isi[k] === '$id') isi[k] = (data && data.id) || ''; });
      return { action: x && x.action, payload: isi };
    });
    return apiBaca_(lalu, req.action === 'auth.login' ? data.token : req.token);
  } catch (e) {
    console.warn('Data sesudah ' + req.action + ' tidak terbaca: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/** Jalankan beberapa aksi baca: sesi diperiksa sekali, tiap tabel dimuat sekali, dan hasilnya terpisah per aksi. */
function apiBaca_(daftar, token) {
  daftar = daftar.slice(0, MAKS_PAKET).map(function (x) {
    x = x && typeof x === 'object' ? x : {};
    return { action: String(x.action || ''), payload: x.payload && typeof x.payload === 'object' ? x.payload : {} };
  });
  token = typeof token === 'string' ? token : '';
  var user; // undefined = sesi belum diperiksa
  var aksi = daftar.map(function (x) { return x.action; });
  if (aksi.indexOf('beranda') >= 0) {
    user = authPengguna_(token);
    aksi = aksi.map(function (a) { return a === 'beranda' ? (user && BERANDA_PERAN[user.peran]) || 'auth.saya' : a; });
  }
  var rute = aksi.map(function (a) {
    var r = ruteAksi_(a);
    return r && r.paket ? r : null;
  });
  var tabel = [];
  rute.forEach(function (r) { if (r) tabel = tabel.concat(r.publik ? [] : ['sesi:' + token, 'Pengguna'], r.tabel || []); });
  dbPraBaca_(tabel);
  if (user === undefined && rute.some(function (r) { return r && !r.publik; })) user = authPengguna_(token);
  return aksi.map(function (a, i) {
    var h = rute[i]
      ? apiJalankan_({ action: a, token: token, payload: daftar[i].payload }, user || null)
      : { ok: false, kode: 'PAKET', error: 'Aksi ini tidak dapat digabung.' };
    if (a !== daftar[i].action) h.action = a; // nama aksi sebenarnya untuk "beranda"
    return h;
  });
}

/** Jalankan fn dengan kunci tulis (aman dipanggil bertingkat: bila kunci sudah dipegang, langsung jalan). */
function denganKunci_(fn) {
  if (DB.terkunci) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) gagal_('Server sedang sibuk. Silakan coba lagi sebentar lagi.');
  DB.terkunci = true;
  var berhasil = false;
  try {
    var hasil = fn();
    berhasil = true;
    return hasil;
  } finally {
    try {
      dbTuntaskanTulis_(berhasil);
    } finally {
      DB.terkunci = false;
      lock.releaseLock();
    }
  }
}

/** Pastikan jawaban berupa JSON murni (tanpa objek Date) dan tanpa kolom internal. */
function jsonAman_(data) {
  return JSON.parse(JSON.stringify(data, function (k, v) { return k === '_row' ? undefined : v; }));
}

/** payload {layanan: true}: sertakan keadaan pembaca Google Drive (dipakai pembaruan server otomatis). */
function apiInfo_(ctx) {
  var p = pengaturanSemua_();
  var info = {
    nama: p.namaLembaga,
    zonaWaktu: zonaWaktu_(),
    hariIni: hariIni_(),
    jam: Date.now(), // tanggal di tampilan tetap benar walaupun jam HP salah setel
    versi: APP.VERSI,
    ekstensiDiblokir: p.ekstensiDiblokir,
    mapelReguler: MAPEL_REGULER,
  };
  if (ctx && ctx.payload && ctx.payload.layanan === true) {
    var s = statusDrive_();
    info.drive = { terpasang: s.terpasang, aktif: s.aktif };
  }
  return info;
}

function profilSimpan_(ctx) {
  var telepon = vTeks_(ctx.payload.telepon, 'Telepon', { maks: 30 });
  dbUbah_('Pengguna', ctx.user.id, { telepon: telepon });
  return { user: penggunaPublik_(dbCari_('Pengguna', ctx.user.id)) };
}

// ---------------------------------------------------------------------------
// Data acuan & hak akses
// ---------------------------------------------------------------------------

function petaData_() {
  return {
    pengguna: indeksBy_(dbSemua_('Pengguna')),
    kelas: indeksBy_(dbSemua_('Kelas')),
    ruang: indeksBy_(dbSemua_('Ruang')),
  };
}

function namaDari_(peta, id) {
  return peta[id] ? peta[id].nama : '';
}

function siswaDiKelas_(kelasId, termasukNonaktif) {
  return dbFilter_('Pengguna', function (u) {
    return u.peran === PERAN.SISWA && (termasukNonaktif || u.aktif) && (u.kelasIds || []).indexOf(kelasId) >= 0;
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

/** Kelas yang boleh dikelola: admin = semua; trainer = kelas pengampu atau yang ada di pola jadwalnya. */
function kelasAksesStaf_(user) {
  var kelas = dbSemua_('Kelas');
  if (user.peran === PERAN.ADMIN) return kelas.map(function (k) { return k.id; });
  var ids = kelas.filter(function (k) { return (k.trainerIds || []).indexOf(user.id) >= 0; }).map(function (k) { return k.id; });
  dbSemua_('PolaJadwal').forEach(function (s) { if (s.trainerId === user.id) ids.push(s.kelasId); });
  return unik_(ids);
}

function pastikanAksesKelas_(user, kelasId) {
  if (!kelasId || kelasAksesStaf_(user).indexOf(kelasId) < 0) gagal_('Anda tidak memiliki akses ke kelas ini.');
}

function kelasDaftarRingkas_(ctx) {
  var ids = ctx.user.peran === PERAN.SISWA ? ctx.user.kelasIds || [] : kelasAksesStaf_(ctx.user);
  return dbSemua_('Kelas')
    .filter(function (k) { return ids.indexOf(k.id) >= 0; })
    .map(function (k) { return { id: k.id, nama: k.nama, program: k.program, jenjang: k.jenjang, aktif: k.aktif }; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

function formatPertemuan_(m, peta) {
  return Object.assign({}, m, {
    hari: HARI[logicWeekday_(m.tanggal)],
    kelasNama: m.jenis === 'PTS' ? 'PTS · ' + (namaDari_(peta.pengguna, m.siswaId) || 'siswa') : namaDari_(peta.kelas, m.kelasId),
    ruangNama: namaDari_(peta.ruang, m.ruangId),
    trainerNama: namaDari_(peta.pengguna, m.trainerId),
  });
}

function urutPertemuan_(a, b) {
  return a.tanggal.localeCompare(b.tanggal) || a.mulai.localeCompare(b.mulai);
}

// ---------------------------------------------------------------------------
// File di Google Drive
// ---------------------------------------------------------------------------

function folderAplikasi_(sub) {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('FOLDER_ID');
  var root = null;
  if (rootId) {
    try {
      root = DriveApp.getFolderById(rootId);
    } catch (e) {
      root = null;
    }
  }
  if (!root) {
    root = DriveApp.createFolder('Nura LMS - File');
    props.setProperty('FOLDER_ID', root.getId());
  }
  if (!sub) return root;
  var it = root.getFoldersByName(sub);
  return it.hasNext() ? it.next() : root.createFolder(sub);
}

/** Nama file yang aman untuk Drive; ekstensi yang diblokir admin ditolak. */
function namaFileSah_(nama) {
  nama = vTeks_(nama, 'Nama file', { wajib: true, maks: TANPA_BATAS }).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  if (nama.length > 250) {
    var titik = nama.lastIndexOf('.');
    var ekor = titik > 0 && nama.length - titik <= 12 ? nama.slice(titik) : '';
    nama = nama.slice(0, 250 - ekor.length) + ekor;
  }
  var ext = nama.lastIndexOf('.') > 0 ? nama.slice(nama.lastIndexOf('.') + 1).toLowerCase() : '';
  if (ext && pengaturanSemua_().ekstensiDiblokir.indexOf(ext) >= 0) gagal_('File .' + ext + ' tidak diizinkan oleh admin.');
  return nama;
}

function mimeSah_(mime) {
  mime = String(mime || '').toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime) && mime.length <= 120 ? mime : 'application/octet-stream';
}

/**
 * Simpan unggahan ke Drive. file = {nama, mime, data(base64)} untuk file kecil (sekali kirim), atau
 * {fileId} untuk file besar yang sudah diunggah bertahap (lihat 17_UnggahBertahap.js); syarat = {user, untuk, evaluasiId}.
 * Semua jenis file & ukuran diterima, kecuali ekstensi yang diblokir admin di Pengaturan.
 * privat = file khusus staf (file sumber soal): tidak dibagikan lewat tautan.
 */
function simpanFile_(file, subfolder, syarat, privat) {
  file = file || {};
  if (file.fileId && syarat) {
    var cek = { untuk: syarat.untuk };
    if (syarat.evaluasiId) cek.evaluasiId = syarat.evaluasiId;
    var m = lampiranSah_(file, syarat.user, null, cek);
    return { fileId: m.fileId, url: 'https://drive.google.com/file/d/' + m.fileId + '/view', namaFile: m.namaFile, ukuran: m.ukuran, mime: m.mime };
  }
  var nama = namaFileSah_(file.nama);
  var data = String(file.data || '').replace(/\s/g, '');
  if (!data) gagal_('File "' + nama + '" kosong atau gagal dibaca.');
  var mime = mimeSah_(file.mime);
  var bytes = Utilities.base64Decode(data);
  var blob = Utilities.newBlob(bytes, mime, nama);
  var f = folderAplikasi_(subfolder).createFile(blob);
  if (!privat) bagikanFile_(f);
  return { fileId: f.getId(), url: 'https://drive.google.com/file/d/' + f.getId() + '/view', namaFile: nama, ukuran: bytes.length, mime: mime };
}

/** Siswa tidak memakai akun Google, jadi file untuk siswa dibagikan "siapa saja yang memiliki tautan". */
function bagikanFile_(f) {
  try {
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Tidak dapat membagikan file dengan tautan (kebijakan domain?): ' + e);
  }
}

var JAM_UNGGAHAN_SEMENTARA = 6;

/**
 * Unggah satu lampiran lebih dulu (sebelum formulir disimpan), agar banyak file dapat dilampirkan
 * tanpa satu permintaan yang terlalu besar. Bukti unggahan disimpan sementara di cache dan diperiksa
 * saat formulir disimpan, sehingga pengguna hanya dapat melampirkan file yang ia unggah sendiri.
 *   payload: {file, untuk: 'EVALUASI'|'SUMBER'|'ESAI', evaluasiId?} (SUMBER = file sumber soal, khusus staf)
 */
function fileUnggah_(ctx) {
  var p = ctx.payload;
  var user = ctx.user;
  var untuk = vPilihan_(p.untuk, ['EVALUASI', 'SUMBER', 'ESAI'], 'Tujuan unggahan');
  var folder = TUJUAN_UNGGAH[untuk];
  var evaluasiId = '';
  if (untuk !== 'ESAI') {
    if (user.peran === PERAN.SISWA) gagal_('Anda tidak memiliki akses ke fitur ini.');
    if (!kelasAksesStaf_(user).length) gagal_('Anda belum memiliki kelas.');
  } else {
    if (user.peran !== PERAN.SISWA) gagal_('Unggahan jawaban hanya untuk siswa.');
    var ev = evaluasiUntukSiswa_(user, p.evaluasiId);
    var j = jawabanSiswa_(ev.id, user.id);
    if (ev.tipe !== 'KUIS' || !j || j.status !== 'DIKERJAKAN') gagal_('Kuis tidak sedang dikerjakan.');
    evaluasiId = ev.id;
  }
  return catatUnggahan_(simpanFile_(p.file, folder, null, untuk === 'SUMBER'), user, untuk, evaluasiId);
}
/** Catat unggahan yang belum dipakai formulir (lihat lampiranSah_) → metadata lampiran. */
function catatUnggahan_(f, user, untuk, evaluasiId) {
  var meta = { fileId: f.fileId, namaFile: f.namaFile, ukuran: f.ukuran, mime: f.mime };
  try {
    CacheService.getScriptCache().put(
      'unggah:' + f.fileId,
      JSON.stringify(Object.assign({ userId: user.id, untuk: untuk, evaluasiId: evaluasiId || '' }, meta)),
      JAM_UNGGAHAN_SEMENTARA * 3600,
    );
  } catch (e) {
    console.warn('Gagal mencatat unggahan sementara: ' + e);
  }
  return meta;
}

/**
 * Pastikan lampiran yang dikirim browser sah: sudah terpasang sebelumnya (lama) atau baru saja
 * diunggah oleh pengguna ini. Metadata selalu diambil dari server, bukan dari browser.
 */
function lampiranSah_(item, user, lama, syarat) {
  if (!item || !item.fileId) return null;
  var id = String(item.fileId);
  if (lama && lama[id]) return lama[id];
  var raw = null;
  try {
    raw = CacheService.getScriptCache().get('unggah:' + id);
  } catch (e) {
    raw = null;
  }
  var meta = raw ? JSON.parse(raw) : null;
  var cocok = meta && meta.userId === user.id && (!syarat || Object.keys(syarat).every(function (k) { return meta[k] === syarat[k]; }));
  if (!cocok) gagal_('Lampiran "' + String(item.namaFile || id).slice(0, 80) + '" sudah kedaluwarsa atau tidak valid. Hapus lalu unggah ulang file tersebut.');
  return { fileId: meta.fileId, namaFile: meta.namaFile, ukuran: meta.ukuran, mime: meta.mime };
}

/** Kumpulkan fileId dari lampiran (objek tunggal, daftar, atau peta {kunci: lampiran}). */
function idLampiran_(x) {
  if (!x) return [];
  if (Array.isArray(x)) return x.map(function (l) { return l && l.fileId; }).filter(Boolean);
  if (x.fileId) return [x.fileId];
  return Object.keys(x).map(function (k) { return x[k] && x[k].fileId; }).filter(Boolean);
}

function buangFile_(fileId) {
  if (!fileId) return;
  try {
    DriveApp.getFileById(fileId).setTrashed(true);
  } catch (e) {
    console.warn('Gagal membuang file ' + fileId + ': ' + e);
  }
}

/** Buat Google Spreadsheet baru berisi tabel, bagikan via tautan, kembalikan URL-nya. */
function eksporKeSheet_(judul, header, rows) {
  var ss = SpreadsheetApp.create(judul);
  var sh = ss.getSheets()[0];
  var data = [header].concat(rows).map(function (r) {
    return r.map(function (v) {
      if (v === null || v === undefined) return '';
      if (typeof v !== 'string') return v;
      // Satu sel Sheets maksimal 50.000 karakter; teks utuh tetap tersimpan di aplikasi.
      if (v.length > DB_BATAS_SEL) v = v.slice(0, DB_BATAS_SEL) + ' … (terpotong, lihat selengkapnya di aplikasi)';
      return dbLindungiTeks_(v);
    });
  });
  sh.getRange(1, 1, data.length, header.length).setValues(data);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  var file = DriveApp.getFileById(ss.getId());
  try {
    file.moveTo(folderAplikasi_('Ekspor'));
  } catch (e) {
    console.warn('Gagal memindahkan file ekspor: ' + e);
  }
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Gagal membagikan file ekspor: ' + e);
  }
  return { url: ss.getUrl(), nama: judul };
}

// ===== 06_ApiSiswa.js =====
/**
 * Fitur siswa: beranda, materi, evaluasi (kuis & tugas), nilai, dan jadwal.
 * Siswa hanya dapat melihat data kelas yang diikutinya dan yang sudah diterbitkan.
 */

// ---------------------------------------------------------------------------
// Bantuan evaluasi (dipakai siswa & trainer)
// ---------------------------------------------------------------------------

function soalEvaluasi_(evaluasiId) {
  // Permintaan baca yang sering (simpan otomatis ujian CBT): soal satu evaluasi di-cache per versi tab Soal.
  var cache = null;
  var key = '';
  if (!DB.modeTulis && !DB.cache.Soal) {
    try {
      cache = CacheService.getScriptCache();
      key = 'soal:' + evaluasiId + ':' + (dbAmbilCache_('v:Soal') || '0');
      var hit = cache.get(key);
      if (hit) return JSON.parse(hit);
    } catch (e) {
      cache = null;
    }
  }
  var list = dbFilter_('Soal', function (q) { return q.evaluasiId === evaluasiId; }).sort(function (a, b) {
    return (a.urutan || 0) - (b.urutan || 0);
  });
  if (cache) {
    try {
      var json = JSON.stringify(list, function (k, v) { return k === '_row' ? undefined : v; });
      if (json.length < 95000) cache.put(key, json, 600);
    } catch (e) { /* terlalu besar untuk cache */ }
  }
  return list;
}

/**
 * Jumlah soal tiap evaluasi: {evaluasiId: jumlah}. Halaman daftar hanya butuh jumlahnya, sedangkan tab Soal bisa sangat
 * besar, jadi hitungannya disimpan tersendiri di cache per versi tab Soal.
 */
function jumlahSoal_() {
  if (!DB.modeTulis && !DB.cache.Soal) {
    var versi = dbAmbilCache_('v:Soal') || '0';
    try {
      var hit = dbAmbilCache_('soal:jumlah');
      if (hit && hit.indexOf(versi + '|') === 0) return JSON.parse(hit.slice(versi.length + 1));
    } catch (e) { /* dihitung ulang */ }
    return jumlahSoalKeCache_(versi);
  }
  return hitungSoal_();
}

function hitungSoal_() {
  var n = {};
  dbMuat_('Soal').rows.forEach(function (q) { n[q.evaluasiId] = (n[q.evaluasiId] || 0) + 1; });
  return n;
}

/** versi = nomor versi tab Soal sebelum tab itu dibaca. */
function jumlahSoalKeCache_(versi) {
  var n = hitungSoal_();
  try {
    CacheService.getScriptCache().put('soal:jumlah', versi + '|' + JSON.stringify(n), APP.CACHE_TABEL_DETIK);
  } catch (e) { /* abaikan */ }
  return n;
}

/**
 * Daftar bagian (subtes) evaluasi beserta jumlah soal & poin maksimum, urut sesuai pengaturan trainer.
 * Soal tanpa bagian dikumpulkan dalam bagian bernama '' (ditampilkan sebagai "Umum").
 */
function bagianEvaluasi_(ev, soal) {
  var hasil = [];
  var peta = {};
  var tambah = function (nama, def) {
    if (peta[nama]) return peta[nama];
    var b = { nama: nama, durasiMenit: def && def.durasiMenit ? def.durasiMenit : null, ambang: def && def.ambang !== undefined && def.ambang !== null && def.ambang !== '' ? Number(def.ambang) : null, jumlah: 0, total: 0 };
    peta[nama] = b;
    hasil.push(b);
    return b;
  };
  (ev.bagian || []).forEach(function (d) { if (d && d.nama) tambah(String(d.nama), d); });
  (soal || []).forEach(function (q) {
    var b = tambah(q.bagian || '', null);
    b.jumlah++;
    b.total += logicBobotSoal_(q);
  });
  return hasil.filter(function (b) { return b.jumlah > 0 || ev.waktuPerBagian; });
}

/** Soal diurutkan per bagian (sesuai urutan bagian), lalu nomor urut di dalam bagian. */
function soalTerurut_(ev, soal) {
  var idx = {};
  bagianEvaluasi_(ev, soal).forEach(function (b, i) { idx[b.nama] = i; });
  return soal.slice().sort(function (a, b) {
    return (idx[a.bagian || ''] || 0) - (idx[b.bagian || ''] || 0) || (a.urutan || 0) - (b.urutan || 0);
  });
}

/**
 * Batas waktu pengerjaan kuis untuk satu percobaan (ISO), atau '' bila tanpa batas.
 * Ujian CBT berwaktu per bagian: batas bagian yang sedang aktif. tambahanMenit = tambahan dari pengawas.
 */
function batasWaktuKuis_(ev, jawaban) {
  var batas = [];
  var tambah = jawaban && jawaban.tambahanMenit ? jawaban.tambahanMenit * 60000 : 0;
  if (ev.cbt && ev.waktuPerBagian && (ev.bagian || []).length && jawaban && jawaban.mulai) {
    var b = ev.bagian[Math.min(jawaban.bagianAktif || 0, ev.bagian.length - 1)];
    batas.push(new Date(jawaban.mulaiBagian || jawaban.mulai).getTime() + (Number(b.durasiMenit) || 0) * 60000);
  } else if (ev.durasiMenit && jawaban && jawaban.mulai) {
    batas.push(new Date(jawaban.mulai).getTime() + ev.durasiMenit * 60000);
  }
  if (ev.tenggat) batas.push(new Date(ev.tenggat).getTime());
  return batas.length ? new Date(Math.min.apply(null, batas) + tambah).toISOString() : '';
}

/** Status evaluasi dari sudut pandang siswa. */
function statusEvaluasiSiswa_(ev, jawaban) {
  var now = Date.now();
  if (jawaban) {
    if (jawaban.status === 'DINILAI') return 'DINILAI';
    if (jawaban.status === 'DIKUMPULKAN') return 'DIKUMPULKAN';
    return 'DIKERJAKAN';
  }
  if (ev.mulai && new Date(ev.mulai).getTime() > now) return 'BELUM_DIBUKA';
  if (ev.tenggat && new Date(ev.tenggat).getTime() < now) return 'DITUTUP';
  return 'TERBUKA';
}

/** Hitung ulang nilai kuis berdasarkan soal & skor esai terbaru. */
function nilaiKuis_(soal, jawaban) {
  var hasil = logicGradeQuiz_(soal, jawaban.jawaban || {}, jawaban.skorEsai || {});
  var akhir = jawaban.nilaiManual !== null && jawaban.nilaiManual !== undefined && jawaban.nilaiManual !== '' ? jawaban.nilaiManual : hasil.nilai;
  return {
    nilaiOtomatis: hasil.nilai,
    nilaiAkhir: akhir,
    status: hasil.perluDinilai && (jawaban.nilaiManual === null || jawaban.nilaiManual === undefined) ? 'DIKUMPULKAN' : 'DINILAI',
  };
}

/** Skor per bagian untuk ditampilkan: poin, poin maksimum, ambang batas, dan lulus/tidak. */
function skorBagian_(ev, soal, jawaban) {
  var hasil = logicGradeQuiz_(soal, jawaban.jawaban || {}, jawaban.skorEsai || {});
  var daftar = bagianEvaluasi_(ev, soal).map(function (b) {
    var x = hasil.perBagian[b.nama] || { poin: 0, total: b.total, benar: 0, jumlah: b.jumlah };
    return { nama: b.nama, poin: x.poin, total: x.total, benar: x.benar, jumlah: x.jumlah, ambang: b.ambang, lulus: b.ambang === null ? null : x.poin >= b.ambang };
  });
  var adaAmbang = daftar.some(function (b) { return b.ambang !== null; });
  return {
    poin: hasil.poin,
    total: hasil.total,
    rekap: hasil.rekap,
    bagian: daftar.length > 1 || (daftar[0] && daftar[0].nama) ? daftar : [],
    lulusAmbang: adaAmbang ? daftar.every(function (b) { return b.lulus !== false; }) : null,
  };
}

function evaluasiUntukSiswa_(user, id) {
  var ev = dbCari_('Evaluasi', id);
  if (!ev || !ev.terbit || (user.kelasIds || []).indexOf(ev.kelasId) < 0) gagal_('Evaluasi tidak ditemukan.');
  return ev;
}

function jawabanSiswa_(evaluasiId, siswaId) {
  var rows = dbFilter_('Jawaban', function (j) { return j.evaluasiId === evaluasiId && j.siswaId === siswaId; });
  return rows[0] || null;
}

/**
 * Soal untuk siswa (tanpa kunci kecuali tampilkanKunci). Urutan soal diacak per bagian bila acakSoal;
 * urutan pilihan PG/PGK diacak bila acakOpsi (urutOpsi = indeks asli dalam urutan tampil; jawaban tetap
 * memakai indeks asli), kecuali pilihan yang menunjuk huruf lain (logicUrutOpsi_). Bila pembahasannya menyebut huruf,
 * hasil ujian ditampilkan dalam urutan asli agar hurufnya cocok. opts.bagian = hanya soal bagian itu; opts.nomorPerBagian = nomor mulai 1 tiap bagian.
 */
function soalUntukSiswa_(soal, ev, jawaban, tampilkanKunci, opts) {
  opts = opts || {};
  var bagian = bagianEvaluasi_(ev, soal);
  var list = [];
  bagian.forEach(function (b) {
    if (opts.bagian !== undefined && opts.bagian !== b.nama) return;
    var isi = soalTerurut_(ev, soal).filter(function (q) { return (q.bagian || '') === b.nama; });
    if (ev.acakSoal && jawaban) isi = logicShuffle_(isi, b.nama ? jawaban.id + ':' + b.nama : jawaban.id);
    list = list.concat(isi);
  });
  var nomor = {};
  return list.map(function (q, i) {
    var nb = q.bagian || '';
    nomor[nb] = (nomor[nb] || 0) + 1;
    var o = {
      id: q.id,
      nomor: opts.nomorPerBagian ? nomor[nb] : i + 1,
      tipe: q.tipe || 'PG',
      pertanyaan: q.pertanyaan,
      opsi: q.opsi || [],
      bobot: logicBobotSoal_(q),
      lampiran: q.lampiran || null,
      bagian: nb,
    };
    if (o.tipe === 'BS' && q.labelBs) o.labelBs = q.labelBs;
    var gambar = tampilkanKunci ? logicGambarSoal_(q) : logicGambarTanpaPembahasan_(q);
    if (gambar.length) {
      o.daftarGambar = gambar;
      if (gambar[0] === null && logicFileGambar_(q.lampiran)) o.lampiran = null;
    }
    if (ev.acakOpsi && jawaban && (o.tipe === 'PG' || o.tipe === 'PGK') && o.opsi.length > 1 && !(tampilkanKunci && logicBahasSebutHuruf_(q.pembahasan, o.opsi.length))) {
      var urut = logicUrutOpsi_(o.opsi, q.pertanyaan, jawaban.id + ':' + q.id);
      if (urut) o.urutOpsi = urut;
    }
    if (tampilkanKunci) {
      o.kunci = q.kunci;
      o.kunciJamak = q.kunciJamak || null;
      o.poinOpsi = q.poinOpsi || null;
      o.pembahasan = q.pembahasan || '';
    }
    return o;
  });
}

/**
 * Bersihkan jawaban kiriman siswa sesuai tipe soal (jawaban tidak sah dibuang).
 * PG: indeks pilihan; PGK: daftar indeks; BS: [true/false/null] per pernyataan; ISIAN/ESAI: teks.
 */
function bersihkanJawabanKuis_(soal, masuk) {
  masuk = masuk || {};
  var hasil = {};
  soal.forEach(function (q) {
    var a = masuk[q.id];
    if (a === undefined || a === null || a === '') return;
    var n = (q.opsi || []).length;
    var tipe = q.tipe || 'PG';
    if (tipe === 'ESAI') {
      var t = String(a);
      if (t.trim()) hasil[q.id] = t;
    } else if (tipe === 'ISIAN') {
      var s = String(a).trim();
      if (s) hasil[q.id] = s;
    } else if (tipe === 'PGK') {
      if (!Array.isArray(a)) return;
      var pilih = [];
      a.forEach(function (x) { x = Number(x); if (x >= 0 && x < n && x % 1 === 0 && pilih.indexOf(x) < 0) pilih.push(x); });
      if (pilih.length) hasil[q.id] = pilih.sort(function (x, y) { return x - y; });
    } else if (tipe === 'BS') {
      if (!Array.isArray(a)) return;
      var bs = [];
      for (var i = 0; i < n; i++) bs.push(a[i] === true || a[i] === false ? a[i] : null);
      if (bs.some(function (x) { return x !== null; })) hasil[q.id] = bs;
    } else {
      var k = Number(a);
      if (k >= 0 && k < n && k % 1 === 0) hasil[q.id] = k;
    }
  });
  return hasil;
}

function nilaiTampil_(ev) { return !ev.sembunyikanNilai; }

function ringkasJawaban_(j, ev) {
  if (!j) return null;
  var tampil = !ev || nilaiTampil_(ev);
  return {
    id: j.id,
    status: j.status,
    mulai: j.mulai,
    dikumpulkan: j.dikumpulkan,
    terlambat: j.terlambat,
    nilaiAkhir: j.status === 'DINILAI' && tampil ? j.nilaiAkhir : null,
    nilaiDisembunyikan: j.status === 'DINILAI' && !tampil,
    umpanBalik: j.status === 'DINILAI' ? j.umpanBalik : '',
  };
}

// ---------------------------------------------------------------------------
// Handler siswa
// ---------------------------------------------------------------------------

function kelasAktifSiswa_(user) {
  var kelas = indeksBy_(dbSemua_('Kelas'));
  return (user.kelasIds || []).filter(function (id) { return kelas[id] && kelas[id].aktif; });
}

function siswaBeranda_(ctx) {
  var user = ctx.user;
  var kelasIds = kelasAktifSiswa_(user);
  var peta = petaData_();
  var hari = hariIni_();
  var akhir = logicAddDays_(hari, 6);
  var jadwal = dbFilter_('Pertemuan', function (m) {
    return (m.siswaId === user.id || kelasIds.indexOf(m.kelasId) >= 0) && m.tanggal >= hari && m.tanggal <= akhir;
  })
    .sort(urutPertemuan_)
    .map(function (m) { return formatPertemuan_(m, peta); });

  var evaluasi = siswaEvaluasi_(ctx).filter(function (e) {
    return e.statusSaya === 'TERBUKA' || e.statusSaya === 'DIKERJAKAN';
  });
  var materi = siswaMateri_(ctx).slice(0, 6);
  var evIdx = indeksBy_(dbSemua_('Evaluasi'));
  var nilai = dbFilter_('Jawaban', function (j) {
    return j.siswaId === user.id && j.status === 'DINILAI' && evIdx[j.evaluasiId] && nilaiTampil_(evIdx[j.evaluasiId]);
  }).map(function (j) { return j.nilaiAkhir; });
  return {
    kelas: kelasIds.map(function (id) { return namaDari_(peta.kelas, id); }),
    jadwal: jadwal,
    evaluasi: evaluasi,
    materi: materi,
    rataRata: logicStats_(nilai, 0).rataRata,
  };
}

function siswaMateri_(ctx) {
  var kelasIds = kelasAktifSiswa_(ctx.user);
  var peta = petaData_();
  return dbFilter_('Materi', function (m) { return m.terbit && kelasIds.indexOf(m.kelasId) >= 0; })
    .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
    .map(function (m) {
      return {
        id: m.id,
        kelasId: m.kelasId,
        kelasNama: namaDari_(peta.kelas, m.kelasId),
        mapel: m.mapel,
        judul: m.judul,
        deskripsi: m.deskripsi,
        tipe: m.tipe,
        url: m.url,
        fileId: m.fileId,
        namaFile: m.namaFile,
        ukuran: m.ukuran,
        trainerNama: namaDari_(peta.pengguna, m.trainerId),
        dibuat: m.dibuat,
        diperbarui: m.isiDiubah || '',
      };
    });
}

function siswaEvaluasi_(ctx) {
  var user = ctx.user;
  var kelasIds = kelasAktifSiswa_(user);
  var peta = petaData_();
  var milikSaya = indeksBy_(dbFilter_('Jawaban', function (j) { return j.siswaId === user.id; }), 'evaluasiId');
  var jumlahSoal = jumlahSoal_();
  return dbFilter_('Evaluasi', function (e) { return e.terbit && kelasIds.indexOf(e.kelasId) >= 0; })
    .map(function (e) {
      var j = milikSaya[e.id] || null;
      return {
        id: e.id,
        judul: e.judul,
        deskripsi: e.deskripsi,
        tipe: e.tipe,
        cbt: !!(e.cbt && e.tipe === 'KUIS'),
        mapel: e.mapel,
        kelasNama: namaDari_(peta.kelas, e.kelasId),
        mulai: e.mulai,
        tenggat: e.tenggat,
        durasiMenit: e.durasiMenit,
        kkm: e.kkm,
        jumlahSoal: jumlahSoal[e.id] || 0,
        statusSaya: statusEvaluasiSiswa_(e, j),
        jawaban: ringkasJawaban_(j, e),
      };
    })
    .sort(function (a, b) {
      return String(a.tenggat || '9999').localeCompare(String(b.tenggat || '9999')) || a.judul.localeCompare(b.judul);
    });
}

function siswaEvaluasiDetail_(ctx) {
  var ev = evaluasiUntukSiswa_(ctx.user, ctx.payload.id);
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  if (ev.tipe === 'KUIS' && ev.cbt && j && j.status === 'DIKERJAKAN') j = cbtSegarkan_(ev, j, ctx.user);
  var status = statusEvaluasiSiswa_(ev, j);
  var cbt = !!(ev.cbt && ev.tipe === 'KUIS');
  var out = {
    evaluasi: {
      id: ev.id,
      judul: ev.judul,
      deskripsi: ev.deskripsi,
      tipe: ev.tipe,
      cbt: cbt,
      mapel: ev.mapel,
      kelasNama: namaDari_(indeksBy_(dbSemua_('Kelas')), ev.kelasId),
      mulai: ev.mulai,
      tenggat: ev.tenggat,
      durasiMenit: ev.durasiMenit,
      kkm: ev.kkm,
      tampilkanKunci: ev.tampilkanKunci && nilaiTampil_(ev),
      sembunyikanNilai: !!ev.sembunyikanNilai,
      // Lampiran kuis baru terlihat setelah kuis dimulai (agar soal tidak bocor sebelum waktu berjalan).
      lampiran: status === 'BELUM_DIBUKA' || (ev.tipe === 'KUIS' && status === 'TERBUKA') ? [] : ev.lampiran || [],
      jumlahLampiran: (ev.lampiran || []).length,
    },
    statusSaya: status,
    jawaban: ringkasJawaban_(j, ev),
    soal: [],
    sekarang: sekarangIso_(),
  };
  if (ev.tipe === 'KUIS') {
    var soal = soalEvaluasi_(ev.id);
    out.jumlahSoal = soal.length;
    out.bagian = bagianEvaluasi_(ev, soal).map(function (b) {
      return { nama: b.nama, jumlah: b.jumlah, durasiMenit: b.durasiMenit, ambang: b.ambang, total: b.total };
    });
    if (cbt) {
      out.evaluasi.pakaiToken = !!ev.token;
      out.evaluasi.waktuPerBagian = !!ev.waktuPerBagian;
      out.evaluasi.maksPelanggaran = ev.maksPelanggaran || 0;
      out.evaluasi.minMenit = ev.minMenit || 0;
      out.evaluasi.kunciPerangkat = !!ev.kunciPerangkat;
    }
    if (status === 'DIKERJAKAN') {
      if (cbt) cbtIsiDetail_(out, ev, soal, j, ctx);
      else {
        out.soal = soalUntukSiswa_(soal, ev, j, false);
        out.batasWaktu = batasWaktuKuis_(ev, j);
      }
    } else if (status === 'DIKUMPULKAN' || status === 'DINILAI') {
      if (nilaiTampil_(ev) && (soal.length && (out.bagian.length > 1 || (out.bagian[0] && out.bagian[0].nama) || cbt))) {
        out.skor = skorBagian_(ev, soal, j);
        if (j.status !== 'DINILAI') out.skor.sementara = true;
      }
      if (ev.tampilkanKunci && nilaiTampil_(ev)) {
        out.soal = soalUntukSiswa_(soal, ev, j, true);
        out.jawabanSaya = j.jawaban || {};
        out.lampiranEsai = j.lampiranEsai || {};
        out.skorEsai = j.status === 'DINILAI' ? j.skorEsai || {} : {};
      }
    }
  } else if (j) {
    out.jawaban.teks = j.teks;
    out.jawaban.url = j.url;
    out.jawaban.namaFile = j.namaFile;
    out.jawaban.fileUrl = j.fileId ? 'https://drive.google.com/file/d/' + j.fileId + '/view' : '';
  }
  return out;
}

function siswaEvaluasiMulai_(ctx) {
  var ev = evaluasiUntukSiswa_(ctx.user, ctx.payload.id);
  if (ev.tipe !== 'KUIS') gagal_('Evaluasi ini berupa tugas, bukan kuis.');
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  if (!j) {
    var status = statusEvaluasiSiswa_(ev, null);
    if (status === 'BELUM_DIBUKA') gagal_((ev.cbt ? 'Ujian' : 'Kuis') + ' belum dibuka.');
    if (status === 'DITUTUP') gagal_((ev.cbt ? 'Ujian' : 'Kuis') + ' sudah ditutup.');
    if (soalEvaluasi_(ev.id).length === 0) gagal_((ev.cbt ? 'Ujian' : 'Kuis') + ' belum memiliki soal.');
    var perangkat = '';
    if (ev.cbt) {
      if (ev.token && String(ctx.payload.token || '').trim().toUpperCase() !== String(ev.token).toUpperCase()) {
        gagal_(ctx.payload.token ? 'Token salah. Periksa kembali token dari pengawas.' : 'Masukkan token ujian dari pengawas.');
      }
      perangkat = vTeks_(ctx.payload.perangkat, 'Perangkat', { maks: 60 });
    }
    var kini = sekarangIso_();
    j = {
      id: idBaru_('J'),
      evaluasiId: ev.id,
      siswaId: ctx.user.id,
      jawaban: {},
      skorEsai: {},
      mulai: kini,
      status: 'DIKERJAKAN',
      terlambat: false,
      perangkat: perangkat,
      bagianAktif: 0,
      mulaiBagian: kini,
      pelanggaran: 0,
      aktif: kini,
    };
    dbTambah_('Jawaban', j);
    if (ev.cbt) catatLog_(ctx.user, 'CBT_MULAI', ev.judul);
  }
  return siswaEvaluasiDetail_(ctx);
}

function siswaEvaluasiKirim_(ctx) {
  var p = ctx.payload;
  var ev = evaluasiUntukSiswa_(ctx.user, p.id);
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  var now = Date.now();

  if (ev.tipe === 'KUIS') {
    if (!j) gagal_('Mulai kuis terlebih dahulu.');
    if (j.status !== 'DIKERJAKAN') gagal_('Jawaban kuis sudah dikumpulkan.');
    if (ev.cbt) return cbtKirim_(ctx, ev, j);
    var soal = soalEvaluasi_(ev.id);
    var batas = batasWaktuKuis_(ev, j);
    var habis = batas && now > new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000;
    var jawaban = {};
    var lampiranEsai = {};
    if (!habis) {
      var file = p.lampiranEsai || {};
      soal.forEach(function (q) {
        if (q.tipe === 'ESAI' && file[q.id]) {
          lampiranEsai[q.id] = lampiranSah_(file[q.id], ctx.user, null, { untuk: 'ESAI', evaluasiId: ev.id });
        }
      });
      jawaban = bersihkanJawabanKuis_(soal, p.jawaban);
    }
    var draf = Object.assign({}, j, { jawaban: jawaban, skorEsai: {}, nilaiManual: null });
    var nilai = nilaiKuis_(soal, draf);
    dbUbah_('Jawaban', j.id, {
      jawaban: jawaban,
      lampiranEsai: lampiranEsai,
      dikumpulkan: sekarangIso_(),
      terlambat: !!habis,
      nilaiOtomatis: nilai.nilaiOtomatis,
      nilaiAkhir: nilai.nilaiAkhir,
      status: nilai.status,
    });
    var tampil = nilaiTampil_(ev);
    return { status: nilai.status, nilaiAkhir: nilai.status === 'DINILAI' && tampil ? nilai.nilaiAkhir : null, waktuHabis: !!habis };
  }

  // TUGAS
  if (j && j.status === 'DINILAI') gagal_('Tugas sudah dinilai dan tidak dapat diubah.');
  if (ev.mulai && new Date(ev.mulai).getTime() > now) gagal_('Tugas belum dibuka.');
  var teks = vTeks_(p.teks, 'Jawaban', { maks: TANPA_BATAS });
  var url = vTeks_(p.url, 'Tautan', { maks: 1000 });
  if (url && !/^https?:\/\//i.test(url)) gagal_('Tautan harus diawali http:// atau https://');
  var berkas = j ? { fileId: j.fileId, namaFile: j.namaFile } : { fileId: '', namaFile: '' };
  if (p.file && (p.file.data || p.file.fileId)) {
    var simpan = simpanFile_(p.file, 'Tugas Siswa', { user: ctx.user, untuk: 'TUGAS', evaluasiId: ev.id });
    if (berkas.fileId) buangFile_(berkas.fileId);
    berkas = { fileId: simpan.fileId, namaFile: simpan.namaFile };
  }
  if (!teks && !url && !berkas.fileId) gagal_('Isi jawaban, tautan, atau unggah file terlebih dahulu.');
  var data = {
    teks: teks,
    url: url,
    fileId: berkas.fileId,
    namaFile: berkas.namaFile,
    dikumpulkan: sekarangIso_(),
    terlambat: !!(ev.tenggat && now > new Date(ev.tenggat).getTime()),
    status: 'DIKUMPULKAN',
  };
  if (j) dbUbah_('Jawaban', j.id, data);
  else dbTambah_('Jawaban', Object.assign({ id: idBaru_('J'), evaluasiId: ev.id, siswaId: ctx.user.id, mulai: sekarangIso_() }, data));
  return { status: 'DIKUMPULKAN', terlambat: data.terlambat };
}

function siswaNilai_(ctx) {
  var list = siswaEvaluasi_(ctx);
  var nilai = list
    .filter(function (e) { return e.jawaban && e.jawaban.nilaiAkhir !== null; })
    .map(function (e) { return e.jawaban.nilaiAkhir; });
  return { evaluasi: list, ringkasan: logicStats_(nilai, 0) };
}

function siswaJadwal_(ctx) {
  var kelasIds = kelasAktifSiswa_(ctx.user);
  var peta = petaData_();
  var hari = hariIni_();
  var dari = ctx.payload.dari && logicIsDate_(ctx.payload.dari) ? ctx.payload.dari : logicAddDays_(hari, -14);
  var sampai = ctx.payload.sampai && logicIsDate_(ctx.payload.sampai) ? ctx.payload.sampai : logicAddDays_(hari, 42);
  var presensi = indeksBy_(dbFilter_('Presensi', function (p) { return p.siswaId === ctx.user.id; }), 'pertemuanId');
  return dbFilter_('Pertemuan', function (m) {
    return (m.siswaId === ctx.user.id || kelasIds.indexOf(m.kelasId) >= 0) && m.tanggal >= dari && m.tanggal <= sampai;
  })
    .sort(urutPertemuan_)
    .map(function (m) {
      var f = formatPertemuan_(m, peta);
      f.presensiSaya = presensi[m.id] ? presensi[m.id].status : '';
      return f;
    });
}

// ===== 07_ApiTrainer.js =====
/**
 * Fitur trainer (dan admin): materi, evaluasi & penilaian, jadwal mengajar, presensi, rekap nilai.
 * Trainer hanya dapat mengelola kelas yang diampunya; admin dapat mengelola semua kelas.
 */

function trainerBeranda_(ctx) {
  var user = ctx.user;
  var peta = petaData_();
  var kelasIds = kelasAksesStaf_(user);
  var hari = hariIni_();
  var akhir = logicAddDays_(hari, 6);
  var milikSaya = function (m) {
    return user.peran === PERAN.ADMIN ? true : m.trainerId === user.id;
  };
  var jadwal = dbFilter_('Pertemuan', function (m) { return m.tanggal >= hari && m.tanggal <= akhir && milikSaya(m); })
    .sort(urutPertemuan_)
    .map(function (m) { return formatPertemuan_(m, peta); });

  var evaluasi = indeksBy_(dbFilter_('Evaluasi', function (e) { return kelasIds.indexOf(e.kelasId) >= 0; }));
  var perluDinilai = dbFilter_('Jawaban', function (j) { return j.status === 'DIKUMPULKAN' && evaluasi[j.evaluasiId]; })
    .sort(function (a, b) { return String(a.dikumpulkan).localeCompare(String(b.dikumpulkan)); })
    .slice(0, 20)
    .map(function (j) {
      var e = evaluasi[j.evaluasiId];
      return {
        id: j.id,
        evaluasiId: e.id,
        evaluasiJudul: e.judul,
        kelasNama: namaDari_(peta.kelas, e.kelasId),
        siswaNama: namaDari_(peta.pengguna, j.siswaId),
        dikumpulkan: j.dikumpulkan,
        terlambat: j.terlambat,
      };
    });

  return {
    jadwal: jadwal,
    perluDinilai: perluDinilai,
    kelas: trainerKelas_(ctx).map(function (k) { return { id: k.id, nama: k.nama, jumlahSiswa: k.siswa.length }; }),
    jumlahMateri: dbFilter_('Materi', function (m) { return kelasIds.indexOf(m.kelasId) >= 0; }).length,
    jumlahEvaluasi: Object.keys(evaluasi).length,
  };
}

function trainerKelas_(ctx) {
  var ids = kelasAksesStaf_(ctx.user);
  return dbFilter_('Kelas', function (k) { return ids.indexOf(k.id) >= 0; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (k) {
      return {
        id: k.id,
        nama: k.nama,
        program: k.program,
        jenjang: k.jenjang,
        aktif: k.aktif,
        siswa: siswaDiKelas_(k.id).map(function (s) { return { id: s.id, nama: s.nama, username: s.username }; }),
      };
    });
}

// ---------------------------------------------------------------------------
// Materi
// ---------------------------------------------------------------------------

var MATERI_MAKS_SALIN = 50;

function trainerMateri_(ctx) {
  var ids = kelasAksesStaf_(ctx.user);
  var peta = petaData_();
  return dbFilter_('Materi', function (m) { return ids.indexOf(m.kelasId) >= 0; })
    .sort(function (a, b) { return String(b.diubah || b.dibuat).localeCompare(String(a.diubah || a.dibuat)); })
    .map(function (m) {
      return Object.assign(m, {
        kelasNama: namaDari_(peta.kelas, m.kelasId),
        trainerNama: namaDari_(peta.pengguna, m.trainerId),
        diubahNama: m.diubahOleh ? namaDari_(peta.pengguna, m.diubahOleh) : '',
      });
    });
}

/** Materi yang boleh diubah pengguna ini (kelasnya diampu, atau admin). */
function materiStaf_(user, id) {
  var m = dbCari_('Materi', vTeks_(id, 'Materi', { wajib: true, maks: 40 }));
  if (!m) gagal_('Materi tidak ditemukan. Mungkin sudah dihapus.');
  pastikanAksesKelas_(user, m.kelasId);
  return m;
}

/**
 * Cegah perubahan saling menimpa: klien mengirim nilai `diubah` saat formulir dibuka.
 * Bila materi sudah diubah orang lain sejak itu, simpan ditolak dengan keterangan siapa & kapan.
 */
function materiCekBentrok_(lama, diubahSebelum, user) {
  if (diubahSebelum === undefined || diubahSebelum === null) return; // klien lama: tanpa pemeriksaan
  if (String(lama.diubah || '') === String(diubahSebelum || '')) return;
  var oleh = lama.diubahOleh === user.id ? 'Anda (di tab/perangkat lain)' : namaDari_(petaData_().pengguna, lama.diubahOleh) || 'pengguna lain';
  var t = new Date(lama.diubah);
  var kapan = isNaN(t.getTime()) ? '' : ' pada ' + logicTanggalPanjang_(Utilities.formatDate(t, zonaWaktu_(), 'yyyy-MM-dd')) + ' pukul ' + Utilities.formatDate(t, zonaWaktu_(), 'HH.mm');
  var e = new AppError_('Materi ini sudah diubah oleh ' + oleh + kapan + ' setelah Anda membukanya. Muat ulang untuk melihat versi terbaru, lalu ulangi perubahan Anda.');
  e.kode = 'BENTROK';
  throw e;
}

/** File materi dapat dipakai bersama oleh salinannya: buang dari Drive hanya bila tidak dipakai materi lain. */
function buangFileMateri_(fileId, kecualiIds) {
  if (!fileId) return;
  var kecuali = {};
  (kecualiIds || []).forEach(function (id) { kecuali[id] = true; });
  var dipakai = dbFilter_('Materi', function (m) { return m.fileId === fileId && !kecuali[m.id]; }).length;
  if (!dipakai) buangFile_(fileId);
}

function trainerMateriSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? materiStaf_(ctx.user, p.id) : null;
  if (lama) materiCekBentrok_(lama, p.diubahSebelum, ctx.user);
  var kelasId = vTeks_(p.kelasId, 'Kelas', { wajib: true, maks: 40 });
  pastikanAksesKelas_(ctx.user, kelasId);
  var tipe = vPilihan_(p.tipe, ['FILE', 'LINK', 'TEKS'], 'Tipe materi');
  var data = {
    kelasId: kelasId,
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { maks: 80 }),
    judul: vTeks_(p.judul, 'Judul', { wajib: true, maks: 200 }),
    deskripsi: vTeks_(p.deskripsi, tipe === 'TEKS' ? 'Isi materi' : 'Deskripsi', { wajib: tipe === 'TEKS', maks: TANPA_BATAS }),
    tipe: tipe,
    terbit: vBool_(p.terbit),
    diubah: sekarangIso_(),
    diubahOleh: ctx.user.id,
    url: '',
    fileId: lama ? lama.fileId : '',
    namaFile: lama ? lama.namaFile : '',
    ukuran: lama ? lama.ukuran : null,
  };
  if (tipe === 'LINK') {
    data.url = vTeks_(p.url, 'Tautan', { wajib: true, maks: 1000 });
    if (!/^https?:\/\//i.test(data.url)) gagal_('Tautan harus diawali http:// atau https://');
  }
  var fileLama = '';
  if (tipe === 'FILE') {
    if (p.file && (p.file.data || p.file.fileId)) {
      var f = simpanFile_(p.file, 'Materi', { user: ctx.user, untuk: 'MATERI' });
      fileLama = data.fileId;
      data.fileId = f.fileId;
      data.namaFile = f.namaFile;
      data.ukuran = f.ukuran;
    }
    if (!data.fileId) gagal_('Pilih file yang akan diunggah.');
    data.url = 'https://drive.google.com/file/d/' + data.fileId + '/view';
  } else if (data.fileId) {
    fileLama = data.fileId;
    data.fileId = '';
    data.namaFile = '';
    data.ukuran = null;
  }
  if (fileLama) buangFileMateri_(fileLama, lama ? [lama.id] : []);
  // "Diperbarui" untuk siswa: hanya bila isi materi yang sudah terbit berubah (bukan status/kelas/mapel).
  var isiBerubah = lama && ['judul', 'deskripsi', 'tipe', 'url', 'fileId'].some(function (k) { return String(lama[k] || '') !== String(data[k] || ''); });
  data.isiDiubah = lama && lama.terbit && isiBerubah ? data.diubah : lama ? lama.isiDiubah || '' : '';

  var hasil;
  if (lama) {
    dbUbah_('Materi', lama.id, data);
    catatLog_(ctx.user, 'MATERI_UBAH', data.judul);
    hasil = Object.assign({}, lama, data);
  } else {
    hasil = Object.assign({ id: idBaru_('M'), trainerId: ctx.user.id, dibuat: data.diubah }, data);
    dbTambah_('Materi', hasil);
    catatLog_(ctx.user, 'MATERI_TAMBAH', data.judul);
  }
  var notifId = vBool_(p.kabari) && hasil.terbit ? notifMateri_(hasil, lama && lama.terbit ? 'UBAH' : 'BARU', ctx.user) : '';
  return { id: hasil.id, diubah: hasil.diubah, notifId: notifId };
}

/** Terbitkan / jadikan draf tanpa membuka formulir. */
function trainerMateriTerbit_(ctx) {
  var p = ctx.payload;
  var m = materiStaf_(ctx.user, p.id);
  var terbit = vBool_(p.terbit);
  var patch = { terbit: terbit, diubah: sekarangIso_(), diubahOleh: ctx.user.id };
  dbUbah_('Materi', m.id, patch);
  catatLog_(ctx.user, terbit ? 'MATERI_TERBIT' : 'MATERI_DRAF', m.judul);
  var notifId = terbit && vBool_(p.kabari) ? notifMateri_(Object.assign({}, m, patch), 'BARU', ctx.user) : '';
  return { terbit: terbit, diubah: patch.diubah, notifId: notifId };
}

/** Salin materi ke kelas lain. File Drive dipakai bersama (tidak digandakan). */
function trainerMateriSalin_(ctx) {
  var p = ctx.payload;
  var m = materiStaf_(ctx.user, p.id);
  var ids = unik_((Array.isArray(p.kelasIds) ? p.kelasIds : []).map(String));
  if (!ids.length) gagal_('Pilih minimal satu kelas tujuan.');
  if (ids.length > MATERI_MAKS_SALIN) gagal_('Maksimal ' + MATERI_MAKS_SALIN + ' kelas sekaligus.');
  var kelas = indeksBy_(dbSemua_('Kelas'));
  ids.forEach(function (id) {
    if (!kelas[id]) gagal_('Kelas tujuan tidak ditemukan.');
    pastikanAksesKelas_(ctx.user, id);
  });
  var terbit = vBool_(p.terbit);
  var kabari = terbit && vBool_(p.kabari);
  var now = sekarangIso_();
  var baru = ids.map(function (kelasId) {
    return {
      id: idBaru_('M'), kelasId: kelasId, mapel: m.mapel, judul: m.judul, deskripsi: m.deskripsi, tipe: m.tipe, url: m.url,
      fileId: m.fileId, namaFile: m.namaFile, ukuran: m.ukuran, trainerId: ctx.user.id, terbit: terbit, dibuat: now, diubah: now, diubahOleh: ctx.user.id,
    };
  });
  baru.forEach(function (x) { dbTambah_('Materi', x); });
  catatLog_(ctx.user, 'MATERI_SALIN', m.judul + ' → ' + ids.map(function (id) { return kelas[id].nama; }).join(', '));
  var notif = kabari ? baru.map(function (x) { return notifMateri_(x, 'BARU', ctx.user); }) : [];
  return { ids: baru.map(function (x) { return x.id; }), notifIds: notif };
}

function trainerMateriHapus_(ctx) {
  var m = materiStaf_(ctx.user, ctx.payload.id);
  dbHapus_('Materi', m.id);
  buangFileMateri_(m.fileId, [m.id]);
  notifHapusTautan_('materi', m.id);
  catatLog_(ctx.user, 'MATERI_HAPUS', m.judul);
  return true;
}

// ---------------------------------------------------------------------------
// Evaluasi
// ---------------------------------------------------------------------------

function evaluasiStaf_(user, id) {
  var ev = dbCari_('Evaluasi', id);
  if (!ev) gagal_('Evaluasi tidak ditemukan.');
  pastikanAksesKelas_(user, ev.kelasId);
  return ev;
}

function trainerEvaluasi_(ctx) {
  var ids = kelasAksesStaf_(ctx.user);
  var peta = petaData_();
  var masuk = {}; // jawaban yang sudah dikumpulkan, per evaluasi
  dbMuat_('Jawaban').rows.forEach(function (j) { if (j.status !== 'DIKERJAKAN') (masuk[j.evaluasiId] = masuk[j.evaluasiId] || []).push(j); });
  var jumlahSoal = jumlahSoal_();
  var jumlahSiswa = jumlahSiswaPerKelas_();
  return dbFilter_('Evaluasi', function (e) { return ids.indexOf(e.kelasId) >= 0; })
    .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
    .map(function (e) {
      var js = masuk[e.id] || [];
      var dinilai = js.filter(function (j) { return j.status === 'DINILAI'; });
      return Object.assign(e, {
        kelasNama: namaDari_(peta.kelas, e.kelasId),
        jumlahSoal: jumlahSoal[e.id] || 0,
        jumlahSiswa: jumlahSiswa[e.kelasId] || 0,
        dikumpulkan: js.length,
        perluDinilai: js.length - dinilai.length,
        rataRata: logicStats_(dinilai.map(function (j) { return j.nilaiAkhir; }), e.kkm || 0).rataRata,
      });
    });
}

function trainerEvaluasiDetail_(ctx) {
  var ev = evaluasiStaf_(ctx.user, ctx.payload.id);
  ev.mulaiLokal = isoKeWaktuLokal_(ev.mulai);
  ev.tenggatLokal = isoKeWaktuLokal_(ev.tenggat);
  var adaJawaban = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; }).length;
  return { evaluasi: ev, soal: soalEvaluasi_(ev.id), jumlahJawaban: adaJawaban };
}

var TIPE_SOAL = ['PG', 'PGK', 'BS', 'ISIAN', 'ESAI'];
/** Nama lain tipe soal (huruf besar/kecil bebas), mis. dari impor atau integrasi lain. */
var ALIAS_TIPE_SOAL = {
  'PILIHAN GANDA': 'PG', 'PILGAN': 'PG', 'MULTIPLE CHOICE': 'PG',
  'PG KOMPLEKS': 'PGK', 'PILIHAN GANDA KOMPLEKS': 'PGK', 'MULTIPLE ANSWER': 'PGK',
  'BENAR SALAH': 'BS', 'B S': 'BS', 'TRUE FALSE': 'BS',
  'ISIAN SINGKAT': 'ISIAN', 'ISIAN': 'ISIAN', 'SHORT ANSWER': 'ISIAN',
  'ESSAY': 'ESAI', 'ESAI': 'ESAI', 'URAIAN': 'ESAI',
};
function tipeSoal_(v, label) {
  var t = String(v === undefined || v === null ? '' : v).trim().toUpperCase();
  if (TIPE_SOAL.indexOf(t) >= 0) return t;
  var alias = ALIAS_TIPE_SOAL[t.replace(/[\s_\/-]+/g, ' ')];
  if (alias) return alias;
  return gagal_(label + ': tipe soal "' + String(v || '').slice(0, 40) + '" tidak dikenal. Pilih Pilihan ganda, PG kompleks, Benar/Salah, Isian singkat, atau Esai.');
}

var MAKS_GAMBAR_SOAL = 30;
var MAKS_OPSI_SOAL = { PG: 6, PGK: 8, BS: 20 };

/** Label dua pilihan soal Benar/Salah, mis. ["Ya", "Tidak"] atau ["Sesuai", "Tidak sesuai"]; null = Benar/Salah biasa. */
function labelBs_(v, label) {
  var l = [0, 1].map(function (i) { return vTeks_(Array.isArray(v) ? v[i] : '', label + ': tulisan pilihan pernyataan', { maks: 30 }); });
  var kecil = l.map(function (x) { return x.toLowerCase(); });
  if ((!l[0] && !l[1]) || (kecil[0] === 'benar' && kecil[1] === 'salah')) return null;
  if (!l[0] || !l[1] || kecil[0] === kecil[1]) gagal_(label + ': isi dua pilihan yang berbeda untuk pernyataannya, mis. Ya dan Tidak.');
  return l;
}

/**
 * Validasi satu soal. Pilihan kosong dibuang dan kunci/poin ikut disesuaikan.
 * PG: kunci (indeks) atau poinOpsi (poin per pilihan, kunci = pilihan berpoin tertinggi).
 * PGK: kunciJamak = indeks pilihan benar. BS: opsi = pernyataan, kunciJamak = benar/salah tiap pernyataan, labelBs = tulisan kedua pilihannya.
 * ISIAN: kunciJamak = daftar jawaban yang diterima.
 */
function validasiSoal_(q, i, namaBagian) {
  var label = 'Soal ' + (i + 1);
  var tipe = tipeSoal_(q.tipe, label);
  var out = {
    id: q.id || '',
    tipe: tipe,
    pertanyaan: vTeks_(q.pertanyaan, label + ': pertanyaan', { wajib: true, maks: TANPA_BATAS }),
    bobot: vAngka_(q.bobot, label + ': bobot', { min: 0.5, maks: 100, bawaan: 1 }),
    pembahasan: vTeks_(q.pembahasan, label + ': pembahasan', { maks: TANPA_BATAS }),
    opsi: [],
    kunci: null,
    kunciJamak: null,
    poinOpsi: null,
    labelBs: null,
    bagian: '',
    lampiran: q.lampiran && q.lampiran.fileId ? q.lampiran : null,
    gambar: (Array.isArray(q.gambar) ? q.gambar : []).filter(function (g) { return g && g.fileId; }),
  };
  if (out.gambar.length > MAKS_GAMBAR_SOAL) gagal_(label + ': maksimal ' + MAKS_GAMBAR_SOAL + ' gambar tambahan.');
  if (namaBagian.length) {
    out.bagian = vTeks_(q.bagian, label + ': bagian', { maks: 60 });
    if (!out.bagian && namaBagian.length === 1) out.bagian = namaBagian[0];
    if (namaBagian.indexOf(out.bagian) < 0) gagal_(label + ': pilih bagian (subtes) soal ini.');
  }
  if (tipe === 'ESAI') return out;
  if (tipe === 'ISIAN') {
    var terima = Array.isArray(q.kunciJamak) ? q.kunciJamak : String(q.kunciJamak || '').split('|');
    out.kunciJamak = terima.map(function (x) { return vTeks_(x, label + ': jawaban benar', { maks: TANPA_BATAS }); }).filter(Boolean);
    if (!out.kunciJamak.length) gagal_(label + ': isi minimal satu jawaban benar untuk isian singkat.');
    return out;
  }
  var maks = MAKS_OPSI_SOAL[tipe];
  var asal = Array.isArray(q.opsi) ? q.opsi : [];
  var pakai = [];
  asal.forEach(function (o, k) {
    var t = vTeks_(o, label + ': ' + (tipe === 'BS' ? 'pernyataan' : 'pilihan'), { maks: TANPA_BATAS });
    if (t) pakai.push({ teks: t, asal: k });
  });
  var minimal = tipe === 'BS' ? 1 : 2;
  if (pakai.length < minimal) gagal_(label + (tipe === 'BS' ? ': tulis minimal 1 pernyataan.' : ': minimal 2 pilihan jawaban.'));
  if (pakai.length > maks) gagal_(label + ': maksimal ' + maks + (tipe === 'BS' ? ' pernyataan.' : ' pilihan jawaban.'));
  out.opsi = pakai.map(function (x) { return x.teks; });
  var baru = function (k) {
    for (var n = 0; n < pakai.length; n++) if (pakai[n].asal === Number(k)) return n;
    return -1;
  };
  if (tipe === 'PG') {
    var poin = Array.isArray(q.poinOpsi) && q.poinOpsi.some(function (x) { return x !== '' && x !== null && x !== undefined; }) ? q.poinOpsi : null;
    if (poin) {
      out.poinOpsi = pakai.map(function (x, n) {
        return vAngka_(poin[x.asal], label + ': poin pilihan ' + String.fromCharCode(65 + n), { min: 0, maks: 100, bawaan: 0 });
      });
      var tertinggi = Math.max.apply(null, out.poinOpsi);
      if (!(tertinggi > 0)) gagal_(label + ': minimal satu pilihan harus berpoin lebih dari 0.');
      out.kunci = out.poinOpsi.indexOf(tertinggi);
      out.bobot = tertinggi;
    } else {
      var k = baru(q.kunci);
      if (q.kunci === null || q.kunci === undefined || q.kunci === '' || k < 0) gagal_(label + ': tandai jawaban yang benar.');
      out.kunci = k;
    }
  } else if (tipe === 'PGK') {
    out.kunciJamak = (Array.isArray(q.kunciJamak) ? q.kunciJamak : []).map(baru).filter(function (k, n, arr) { return k >= 0 && arr.indexOf(k) === n; })
      .sort(function (a, b) { return a - b; });
    if (!out.kunciJamak.length) gagal_(label + ': tandai minimal satu pilihan yang benar.');
  } else {
    out.labelBs = labelBs_(q.labelBs, label);
    out.tanpaLabelBs = q.labelBs === undefined;
    var bs = Array.isArray(q.kunciJamak) ? q.kunciJamak : [];
    out.kunciJamak = pakai.map(function (x, n) {
      var v = bs[x.asal];
      if (v !== true && v !== false) gagal_(label + ': tentukan ' + (out.labelBs || ['Benar', 'Salah']).join('/') + ' untuk pernyataan ' + (n + 1) + '.');
      return v;
    });
  }
  return out;
}

/** Bagian (subtes) evaluasi: nama unik, durasi (wajib bila tiap bagian berwaktu sendiri), ambang batas. */
function validasiBagian_(list, waktuPerBagian) {
  if (!Array.isArray(list)) list = [];
  if (list.length > 20) gagal_('Maksimal 20 bagian per evaluasi.');
  var nama = {};
  var hasil = list.map(function (b, i) {
    var label = 'Bagian ' + (i + 1);
    var n = vTeks_(b && b.nama, label + ': nama', { wajib: true, maks: 60 });
    if (nama[n.toLowerCase()]) gagal_('Nama bagian "' + n + '" dipakai lebih dari sekali.');
    nama[n.toLowerCase()] = true;
    return {
      nama: n,
      durasiMenit: waktuPerBagian ? vAngka_(b.durasiMenit, label + ' (' + n + '): durasi', { wajib: true, bulat: true, min: 1, maks: 600 }) : null,
      ambang: b.ambang === '' || b.ambang === null || b.ambang === undefined ? null : vAngka_(b.ambang, label + ' (' + n + '): ambang batas', { min: 0, maks: 10000 }),
    };
  });
  if (waktuPerBagian && !hasil.length) gagal_('Tambahkan minimal satu bagian bila tiap bagian memiliki waktu sendiri.');
  return hasil;
}

function trainerEvaluasiSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Evaluasi', p.id) : null;
  if (p.id && !lama) gagal_('Evaluasi tidak ditemukan.');
  if (lama) pastikanAksesKelas_(ctx.user, lama.kelasId);
  var kelasId = vTeks_(p.kelasId, 'Kelas', { wajib: true, maks: 40 });
  pastikanAksesKelas_(ctx.user, kelasId);
  var tipe = vPilihan_(p.tipe, ['KUIS', 'TUGAS'], 'Tipe evaluasi');
  var data = {
    kelasId: kelasId,
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { maks: 80 }),
    judul: vTeks_(p.judul, 'Judul', { wajib: true, maks: 200 }),
    deskripsi: vTeks_(p.deskripsi, 'Petunjuk', { maks: TANPA_BATAS }),
    tipe: tipe,
    mulai: vWaktu_(p.mulai, 'Waktu mulai'),
    tenggat: vWaktu_(p.tenggat, 'Tenggat'),
    durasiMenit: tipe === 'KUIS' ? vAngka_(p.durasiMenit, 'Durasi', { bulat: true, min: 1, maks: 600 }) : null,
    kkm: vAngka_(p.kkm, 'KKM', { min: 0, maks: 100, bawaan: pengaturanSemua_().kkmDefault }),
    acakSoal: vBool_(p.acakSoal),
    tampilkanKunci: vBool_(p.tampilkanKunci),
    terbit: vBool_(p.terbit),
  };
  if (data.mulai && data.tenggat && data.tenggat <= data.mulai) gagal_('Tenggat harus setelah waktu mulai.');
  // Ujian CBT & bagian (subtes)
  var cbt = tipe === 'KUIS' && vBool_(p.cbt);
  data.cbt = cbt;
  data.acakOpsi = tipe === 'KUIS' && vBool_(p.acakOpsi);
  data.sembunyikanNilai = tipe === 'KUIS' && vBool_(p.sembunyikanNilai);
  data.token = cbt ? cbtTokenSah_(p.token) : '';
  data.maksPelanggaran = cbt ? vAngka_(p.maksPelanggaran, 'Batas pelanggaran', { bulat: true, min: 0, maks: 50, bawaan: 0 }) : null;
  data.minMenit = cbt ? vAngka_(p.minMenit, 'Waktu minimal sebelum selesai', { bulat: true, min: 0, maks: 600, bawaan: 0 }) : null;
  data.kunciPerangkat = cbt && vBool_(p.kunciPerangkat);
  data.waktuPerBagian = cbt && vBool_(p.waktuPerBagian);
  data.bagian = tipe === 'KUIS' ? validasiBagian_(p.bagian, data.waktuPerBagian) : [];
  if (data.waktuPerBagian) data.durasiMenit = data.bagian.reduce(function (n, b) { return n + b.durasiMenit; }, 0);
  if (data.minMenit && data.durasiMenit && data.minMenit > data.durasiMenit) gagal_('Waktu minimal sebelum selesai tidak boleh melebihi durasi ujian.');
  var namaBagian = data.bagian.map(function (b) { return b.nama; });
  var soal = tipe === 'KUIS' ? (p.soal || []).map(function (q, i) { return validasiSoal_(q, i, namaBagian); }) : [];
  if (data.waktuPerBagian) {
    namaBagian.forEach(function (n) {
      if (!soal.some(function (q) { return q.bagian === n; })) gagal_('Bagian "' + n + '" belum memiliki soal.');
    });
  }
  if (tipe === 'KUIS' && data.terbit && soal.length === 0) gagal_('Tambahkan minimal satu soal sebelum menerbitkan kuis.');
  if (soal.length > 200) gagal_('Maksimal 200 soal per kuis.');

  // Lampiran (file apa saja): yang sudah terpasang tetap sah; yang baru harus diunggah pengguna ini.
  var soalLama = lama ? soalEvaluasi_(lama.id) : [];
  var lampiranLama = {};
  ((lama && lama.lampiran) || []).concat((lama && lama.berkasSumber) || []).forEach(function (l) { lampiranLama[l.fileId] = l; });
  soalLama.forEach(function (q) { [q.lampiran].concat(q.gambar || []).forEach(function (l) { if (l && l.fileId) lampiranLama[l.fileId] = l; }); });
  var syarat = { untuk: 'EVALUASI' };
  var daftarLampiran = Array.isArray(p.lampiran) ? p.lampiran : [];
  data.lampiran = daftarLampiran.map(function (l) { return lampiranSah_(l, ctx.user, lampiranLama, syarat); }).filter(Boolean);
  soal.forEach(function (q) {
    q.lampiran = lampiranSoalSah_(q.lampiran, ctx.user, lampiranLama, syarat);
    q.gambar = q.gambar.map(function (g) { return lampiranSoalSah_(g, ctx.user, lampiranLama, syarat); }).filter(Boolean);
    logicNomoriGambar_(q);
  });
  data.berkasSumber = tipe !== 'KUIS' ? [] : Array.isArray(p.berkasSumber) ? berkasSumberSah_(p.berkasSumber, ctx.user, lampiranLama, lama) : (lama && lama.berkasSumber) || [];
  var dipakaiFile = {};
  idLampiran_(data.lampiran).concat(idLampiran_(data.berkasSumber)).forEach(function (id) { dipakaiFile[id] = true; });
  soal.forEach(function (q) { idLampiran_(q.lampiran).concat(idLampiran_(q.gambar)).forEach(function (id) { dipakaiFile[id] = true; }); });

  var id;
  if (lama) {
    id = lama.id;
    dbUbah_('Evaluasi', id, data);
  } else {
    id = idBaru_('E');
    dbTambah_('Evaluasi', Object.assign({ id: id, trainerId: ctx.user.id, dibuat: sekarangIso_() }, data));
  }

  if (tipe === 'KUIS') {
    var ada = indeksBy_(soalEvaluasi_(id));
    var tambah = [];
    var ubah = [];
    var dipakai = {};
    soal.forEach(function (q, i) {
      var row = {
        evaluasiId: id, urutan: i + 1, tipe: q.tipe, pertanyaan: q.pertanyaan, opsi: q.opsi, kunci: q.kunci, bobot: q.bobot, pembahasan: q.pembahasan,
        lampiran: q.lampiran, bagian: q.bagian, kunciJamak: q.kunciJamak, poinOpsi: q.poinOpsi, gambar: q.gambar, labelBs: q.labelBs,
      };
      if (q.id && ada[q.id]) {
        // Tampilan lama yang belum mengenal labelBs tidak menghapusnya.
        if (q.tanpaLabelBs && ada[q.id].tipe === 'BS') row.labelBs = ada[q.id].labelBs || null;
        dipakai[q.id] = true;
        ubah.push(Object.assign({ id: q.id }, row));
      } else {
        tambah.push(Object.assign({ id: idBaru_('Q') }, row));
      }
    });
    dbUbahBanyak_('Soal', ubah);
    dbTambahBanyak_('Soal', tambah);
    dbHapusBanyak_('Soal', Object.keys(ada).filter(function (k) { return !dipakai[k]; }));
    nilaiUlangEvaluasi_(id);
  } else if (lama && lama.tipe === 'KUIS') {
    dbHapusBanyak_('Soal', soalEvaluasi_(id).map(function (q) { return q.id; }));
  }
  // File yang dilepas dari evaluasi/soal dipindahkan ke sampah Google Drive.
  Object.keys(lampiranLama).forEach(function (fid) { if (!dipakaiFile[fid]) buangFile_(fid); });
  catatLog_(ctx.user, lama ? 'EVALUASI_UBAH' : 'EVALUASI_TAMBAH', data.judul);
  return { id: id };
}

/** Lampiran/gambar soal yang sah beserta lebar tampilnya (piksel di dokumen asal). */
function lampiranSoalSah_(item, user, lama, syarat) {
  var l = lampiranSah_(item, user, lama, syarat);
  if (!l) return null;
  var hasil = { fileId: l.fileId, namaFile: l.namaFile, ukuran: l.ukuran, mime: l.mime };
  var lebar = Math.round(Number(item.lebar));
  if (lebar >= 8 && lebar <= 4000) hasil.lebar = lebar;
  return hasil;
}

/**
 * File sumber soal (PDF/Word yang dibaca menjadi CBT). Asalnya: lampiran/sumber evaluasi ini, unggahan baru, atau
 * lampiran evaluasi lain yang boleh diakses ({dari: evaluasiId}; disalin agar evaluasi asalnya tidak terganggu).
 * File bisa memuat kunci jawaban, jadi tautan berbaginya dicabut.
 */
function berkasSumberSah_(daftar, user, lampiranLama, lama) {
  var sudah = {};
  ((lama && lama.berkasSumber) || []).forEach(function (l) { sudah[l.fileId] = true; });
  return daftar.slice(0, 20).map(function (item) {
    if (!item || !item.fileId) return null;
    var id = String(item.fileId);
    if (sudah[id]) return lampiranLama[id];
    if (!lampiranLama[id] && item.dari) return salinBerkasSumber_(user, String(item.dari), id);
    var l = lampiranSah_(item, user, lampiranLama, null);
    batasiFileStaf_(l.fileId);
    return l;
  }).filter(Boolean);
}

/** Setelah soal/kunci diubah, nilai semua jawaban yang sudah dikumpulkan dihitung ulang otomatis. */
function nilaiUlangEvaluasi_(evaluasiId) {
  var soal = soalEvaluasi_(evaluasiId);
  var ubah = [];
  dbFilter_('Jawaban', function (j) { return j.evaluasiId === evaluasiId && j.status !== 'DIKERJAKAN'; }).forEach(function (j) {
    var n = nilaiKuis_(soal, j);
    if (n.nilaiOtomatis !== j.nilaiOtomatis || n.nilaiAkhir !== j.nilaiAkhir || n.status !== j.status) {
      ubah.push({ id: j.id, nilaiOtomatis: n.nilaiOtomatis, nilaiAkhir: n.nilaiAkhir, status: n.status });
    }
  });
  dbUbahBanyak_('Jawaban', ubah);
  return ubah.length;
}

function trainerEvaluasiHapus_(ctx) {
  var ev = evaluasiStaf_(ctx.user, ctx.payload.id);
  hapusEvaluasiBeserta_([ev.id]);
  catatLog_(ctx.user, 'EVALUASI_HAPUS', ev.judul);
  return true;
}

function hapusEvaluasiBeserta_(ids) {
  var set = {};
  ids.forEach(function (id) { set[id] = true; });
  var jawaban = dbFilter_('Jawaban', function (j) { return set[j.evaluasiId]; });
  jawaban.forEach(function (j) {
    buangFile_(j.fileId);
    idLampiran_(j.lampiranEsai).forEach(buangFile_);
  });
  dbHapusBanyak_('Jawaban', jawaban.map(function (j) { return j.id; }));
  var soal = dbFilter_('Soal', function (q) { return set[q.evaluasiId]; });
  soal.forEach(function (q) { idLampiran_(q.lampiran).concat(idLampiran_(q.gambar)).forEach(buangFile_); });
  dbHapusBanyak_('Soal', soal.map(function (q) { return q.id; }));
  dbFilter_('Evaluasi', function (e) { return set[e.id]; }).forEach(function (e) { idLampiran_(e.lampiran).concat(idLampiran_(e.berkasSumber)).forEach(buangFile_); });
  dbHapusBanyak_('Evaluasi', ids);
}

function trainerEvaluasiHasil_(ctx) {
  var ev = evaluasiStaf_(ctx.user, ctx.payload.id);
  var soal = soalTerurut_(ev, soalEvaluasi_(ev.id));
  var jawaban = indeksBy_(dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; }), 'siswaId');
  var siswa = siswaDiKelas_(ev.kelasId);
  var adaBagian = ev.tipe === 'KUIS' && bagianEvaluasi_(ev, soal).some(function (b) { return b.nama; });
  var skorDari = function (j) {
    if (!adaBagian || !j || j.status === 'DIKERJAKAN') return null;
    return skorBagian_(ev, soal, j);
  };
  var baris = siswa.map(function (s) {
    var j = jawaban[s.id];
    return {
      skor: skorDari(j),
      pelanggaran: j ? j.pelanggaran || 0 : 0,
      diakhiriOleh: j ? j.diakhiriOleh || '' : '',
      siswaId: s.id,
      nama: s.nama,
      username: s.username,
      jawabanId: j ? j.id : '',
      status: j ? j.status : 'BELUM',
      dikumpulkan: j ? j.dikumpulkan : '',
      terlambat: j ? j.terlambat : false,
      nilaiOtomatis: j ? j.nilaiOtomatis : null,
      nilaiAkhir: j && j.status === 'DINILAI' ? j.nilaiAkhir : null,
      tuntas: j && j.status === 'DINILAI' ? j.nilaiAkhir >= (ev.kkm || 0) : null,
    };
  });
  // Siswa yang sudah keluar dari kelas tetapi pernah mengumpulkan tetap ditampilkan.
  var peta = indeksBy_(dbSemua_('Pengguna'));
  Object.keys(jawaban).forEach(function (sid) {
    if (siswa.some(function (s) { return s.id === sid; })) return;
    var j = jawaban[sid];
    baris.push({
      skor: skorDari(j),
      pelanggaran: j.pelanggaran || 0,
      diakhiriOleh: j.diakhiriOleh || '',
      siswaId: sid,
      nama: (peta[sid] ? peta[sid].nama : 'Pengguna terhapus') + ' (bukan anggota)',
      username: peta[sid] ? peta[sid].username : '',
      jawabanId: j.id,
      status: j.status,
      dikumpulkan: j.dikumpulkan,
      terlambat: j.terlambat,
      nilaiOtomatis: j.nilaiOtomatis,
      nilaiAkhir: j.status === 'DINILAI' ? j.nilaiAkhir : null,
      tuntas: j.status === 'DINILAI' ? j.nilaiAkhir >= (ev.kkm || 0) : null,
    });
  });
  var terkumpul = Object.keys(jawaban)
    .map(function (k) { return jawaban[k]; })
    .filter(function (j) { return j.status !== 'DIKERJAKAN'; });
  return {
    evaluasi: Object.assign(ev, { kelasNama: namaDari_(indeksBy_(dbSemua_('Kelas')), ev.kelasId) }),
    soal: soal,
    baris: baris,
    statistik: logicStats_(
      baris.filter(function (b) { return b.nilaiAkhir !== null; }).map(function (b) { return b.nilaiAkhir; }),
      ev.kkm || 0,
    ),
    jumlahSiswa: siswa.length,
    jumlahKumpul: terkumpul.length,
    analisisButir: ev.tipe === 'KUIS' ? logicItemAnalysis_(soal, terkumpul) : [],
    bagian: ev.tipe === 'KUIS' && adaBagian ? bagianEvaluasi_(ev, soal) : [],
  };
}

function trainerJawabanDetail_(ctx) {
  var j = dbCari_('Jawaban', ctx.payload.id);
  if (!j) gagal_('Jawaban tidak ditemukan.');
  var ev = evaluasiStaf_(ctx.user, j.evaluasiId);
  var siswa = dbCari_('Pengguna', j.siswaId);
  var soal = ev.tipe === 'KUIS' ? soalEvaluasi_(ev.id) : [];
  return {
    jawaban: Object.assign(j, { fileUrl: j.fileId ? 'https://drive.google.com/file/d/' + j.fileId + '/view' : '' }),
    siswa: siswa ? { id: siswa.id, nama: siswa.nama, username: siswa.username } : { id: j.siswaId, nama: 'Pengguna terhapus' },
    evaluasi: ev,
    soal: ev.tipe === 'KUIS' ? soalTerurut_(ev, soal) : [],
    skor: ev.tipe === 'KUIS' && j.status !== 'DIKERJAKAN' ? skorBagian_(ev, soal, j) : null,
  };
}

function trainerJawabanNilai_(ctx) {
  var p = ctx.payload;
  var j = dbCari_('Jawaban', p.id);
  if (!j) gagal_('Jawaban tidak ditemukan.');
  var ev = evaluasiStaf_(ctx.user, j.evaluasiId);
  if (j.status === 'DIKERJAKAN') gagal_('Siswa belum mengumpulkan jawaban.');
  var nilaiManual = p.nilaiManual === '' || p.nilaiManual === null || p.nilaiManual === undefined ? null : vAngka_(p.nilaiManual, 'Nilai', { min: 0, maks: 100 });
  var umpanBalik = vTeks_(p.umpanBalik, 'Umpan balik', { maks: TANPA_BATAS });
  var data = { umpanBalik: umpanBalik, dinilaiOleh: ctx.user.id, dinilai: sekarangIso_(), nilaiManual: nilaiManual };
  if (ev.tipe === 'KUIS') {
    var soal = soalEvaluasi_(ev.id);
    var skor = {};
    soal.forEach(function (q) {
      if (q.tipe !== 'ESAI') return;
      var v = (p.skorEsai || {})[q.id];
      if (v === undefined || v === null || v === '') return;
      skor[q.id] = vAngka_(v, 'Skor esai', { min: 0, maks: q.bobot });
    });
    data.skorEsai = skor;
    var n = nilaiKuis_(soal, Object.assign({}, j, data));
    data.nilaiOtomatis = n.nilaiOtomatis;
    data.nilaiAkhir = n.nilaiAkhir;
    data.status = n.status;
  } else {
    if (nilaiManual === null) gagal_('Isi nilai tugas (0–100).');
    data.nilaiAkhir = nilaiManual;
    data.status = 'DINILAI';
  }
  dbUbah_('Jawaban', j.id, data);
  catatLog_(ctx.user, 'NILAI', ev.judul + ' — ' + j.siswaId + ': ' + data.nilaiAkhir);
  return { status: data.status, nilaiAkhir: data.nilaiAkhir };
}

/** Hapus jawaban agar siswa dapat mengerjakan ulang (penanganan manual). */
function trainerJawabanReset_(ctx) {
  var j = dbCari_('Jawaban', ctx.payload.id);
  if (!j) gagal_('Jawaban tidak ditemukan.');
  var ev = evaluasiStaf_(ctx.user, j.evaluasiId);
  buangFile_(j.fileId);
  idLampiran_(j.lampiranEsai).forEach(buangFile_);
  dbHapus_('Jawaban', j.id);
  cbtHapusCache_(j.id);
  catatLog_(ctx.user, 'JAWABAN_RESET', ev.judul + ' — ' + j.siswaId);
  return true;
}

function trainerEvaluasiEkspor_(ctx) {
  var h = trainerEvaluasiHasil_(ctx);
  var ev = h.evaluasi;
  var soal = soalTerurut_(ev, h.soal);
  var jawaban = indeksBy_(dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; }), 'siswaId');
  var header = ['No', 'Nama', 'Username', 'Status', 'Dikumpulkan', 'Terlambat', 'Nilai', 'Tuntas (KKM ' + (ev.kkm || 0) + ')'];
  var bagian = h.bagian || [];
  if (bagian.length) {
    header.push('Skor total');
    bagian.forEach(function (b) { header.push('Skor ' + (b.nama || 'Umum') + (b.ambang !== null ? ' (ambang ' + b.ambang + ')' : '')); });
    if (bagian.some(function (b) { return b.ambang !== null; })) header.push('Lulus ambang batas');
  }
  if (ev.cbt) header.push('Pelanggaran', 'Diakhiri oleh');
  var label = { PG: '', PGK: ' (PG kompleks)', BS: ' (B/S)', ISIAN: ' (isian)', ESAI: ' (esai)' };
  soal.forEach(function (q, i) { header.push('S' + (i + 1) + (q.bagian ? ' ' + q.bagian : '') + (label[q.tipe] || '')); });
  header.push('Umpan balik');
  var rows = h.baris.map(function (b, i) {
    var j = jawaban[b.siswaId];
    var r = [i + 1, b.nama, b.username, b.status, b.dikumpulkan ? isoKeWaktuLokal_(b.dikumpulkan).replace('T', ' ') : '', b.terlambat ? 'Ya' : '', b.nilaiAkhir === null ? '' : b.nilaiAkhir, b.tuntas === null ? '' : b.tuntas ? 'Ya' : 'Tidak'];
    if (bagian.length) {
      var sk = b.skor;
      r.push(sk ? sk.poin : '');
      bagian.forEach(function (x) {
        var y = sk ? sk.bagian.filter(function (z) { return z.nama === x.nama; })[0] : null;
        r.push(y ? y.poin : '');
      });
      if (bagian.some(function (x) { return x.ambang !== null; })) r.push(sk ? (sk.lulusAmbang ? 'Ya' : 'Tidak') : '');
    }
    if (ev.cbt) r.push(j ? j.pelanggaran || 0 : '', j ? { WAKTU: 'Waktu habis', PENGAWAS: 'Pengawas' }[j.diakhiriOleh] || (j.status !== 'DIKERJAKAN' ? 'Siswa' : '') : '');
    soal.forEach(function (q) {
      if (!j || j.status === 'DIKERJAKAN') return r.push('');
      if (q.tipe === 'ESAI') return r.push((j.skorEsai || {})[q.id] !== undefined ? j.skorEsai[q.id] : '');
      var a = (j.jawaban || {})[q.id];
      var hs = logicSkorSoal_(q, a);
      if (!hs.dijawab) return r.push('');
      r.push(q.poinOpsi && q.poinOpsi.length ? hs.poin : hs.benar ? 1 : 0);
    });
    r.push(j ? j.umpanBalik || '' : '');
    return r;
  });
  var hasil = eksporKeSheet_('Nilai ' + ev.judul + ' - ' + ev.kelasNama + ' - ' + hariIni_(), header, rows);
  catatLog_(ctx.user, 'EKSPOR_NILAI', ev.judul);
  return hasil;
}

// ---------------------------------------------------------------------------
// Jadwal mengajar & presensi
// ---------------------------------------------------------------------------

function trainerJadwal_(ctx) {
  var user = ctx.user;
  var hari = hariIni_();
  var dari = logicIsDate_(ctx.payload.dari) ? ctx.payload.dari : logicAddDays_(hari, -7);
  var sampai = logicIsDate_(ctx.payload.sampai) ? ctx.payload.sampai : logicAddDays_(hari, 21);
  var kelasIds = kelasAksesStaf_(user);
  var peta = petaData_();
  var hadir = {};
  dbSemua_('Presensi').forEach(function (p) { hadir[p.pertemuanId] = (hadir[p.pertemuanId] || 0) + 1; });
  return dbFilter_('Pertemuan', function (m) {
    if (m.tanggal < dari || m.tanggal > sampai) return false;
    return user.peran === PERAN.ADMIN || m.trainerId === user.id || (!m.trainerId && kelasIds.indexOf(m.kelasId) >= 0);
  })
    .sort(urutPertemuan_)
    .map(function (m) {
      var f = formatPertemuan_(m, peta);
      f.jumlahPresensi = hadir[m.id] || 0;
      return f;
    });
}

function pertemuanStaf_(user, id) {
  var m = dbCari_('Pertemuan', id);
  if (!m) gagal_('Pertemuan tidak ditemukan.');
  if (user.peran !== PERAN.ADMIN && m.trainerId !== user.id) pastikanAksesKelas_(user, m.kelasId);
  return m;
}

function trainerPresensi_(ctx) {
  var m = pertemuanStaf_(ctx.user, ctx.payload.pertemuanId);
  var presensi = indeksBy_(dbFilter_('Presensi', function (p) { return p.pertemuanId === m.id; }), 'siswaId');
  return {
    pertemuan: formatPertemuan_(m, petaData_()),
    siswa: pesertaPertemuan_(m).map(function (s) {
      var p = presensi[s.id];
      return { id: s.id, nama: s.nama, username: s.username, status: p ? p.status : '', catatan: p ? p.catatan : '' };
    }),
  };
}

function trainerPresensiSimpan_(ctx) {
  var p = ctx.payload;
  var m = pertemuanStaf_(ctx.user, p.pertemuanId);
  if (m.status === 'BATAL') gagal_('Pertemuan ini dibatalkan.');
  if (m.tanggal > hariIni_()) gagal_('Presensi hanya dapat diisi pada atau setelah tanggal pertemuan.');
  var anggota = indeksBy_(pesertaPertemuan_(m));
  var ada = indeksBy_(dbFilter_('Presensi', function (x) { return x.pertemuanId === m.id; }), 'siswaId');
  var tambah = [];
  var ubah = [];
  (p.data || []).forEach(function (d) {
    if (!anggota[d.siswaId]) return;
    var status = vPilihan_(String(d.status || ''), ['H', 'I', 'S', 'A', ''], 'Status presensi');
    var catatan = vTeks_(d.catatan, 'Catatan', { maks: 300 });
    if (ada[d.siswaId]) ubah.push({ id: ada[d.siswaId].id, status: status, catatan: catatan, dicatat: sekarangIso_() });
    else if (status) tambah.push({ id: idBaru_('P'), pertemuanId: m.id, siswaId: d.siswaId, status: status, catatan: catatan, dicatat: sekarangIso_() });
  });
  dbUbahBanyak_('Presensi', ubah);
  dbTambahBanyak_('Presensi', tambah);
  dbUbah_('Pertemuan', m.id, {
    jurnal: vTeks_(p.jurnal, 'Jurnal', { maks: 5000 }),
    status: m.status === 'TERJADWAL' || m.status === 'KONFLIK' ? 'SELESAI' : m.status,
  });
  catatLog_(ctx.user, 'PRESENSI', m.tanggal + ' ' + formatPertemuan_(m, petaData_()).kelasNama);
  return { tersimpan: tambah.length + ubah.length };
}

// ---------------------------------------------------------------------------
// Rekap nilai kelas
// ---------------------------------------------------------------------------

function trainerRekap_(ctx) {
  var kelasId = vTeks_(ctx.payload.kelasId, 'Kelas', { wajib: true, maks: 40 });
  pastikanAksesKelas_(ctx.user, kelasId);
  var kelas = dbCari_('Kelas', kelasId);
  var evaluasi = dbFilter_('Evaluasi', function (e) { return e.kelasId === kelasId && e.terbit; }).sort(function (a, b) {
    return String(a.dibuat).localeCompare(String(b.dibuat));
  });
  var evIds = indeksBy_(evaluasi);
  var jawaban = dbFilter_('Jawaban', function (j) { return evIds[j.evaluasiId]; });
  var pertemuan = dbFilter_('Pertemuan', function (m) { return m.kelasId === kelasId && m.status !== 'BATAL'; });
  var pIds = indeksBy_(pertemuan);
  var presensi = dbFilter_('Presensi', function (p) { return pIds[p.pertemuanId]; });
  var tercatat = unik_(presensi.map(function (p) { return p.pertemuanId; })).length;
  var baris = siswaDiKelas_(kelasId).map(function (s) {
    var nilai = evaluasi.map(function (e) {
      var j = jawaban.filter(function (x) { return x.evaluasiId === e.id && x.siswaId === s.id; })[0];
      return j && j.status === 'DINILAI' ? j.nilaiAkhir : null;
    });
    var milik = presensi.filter(function (p) { return p.siswaId === s.id; });
    var hadir = milik.filter(function (p) { return p.status === 'H'; }).length;
    return {
      siswaId: s.id,
      nama: s.nama,
      username: s.username,
      nilai: nilai,
      rataRata: logicStats_(nilai.filter(function (v) { return v !== null; }), 0).rataRata,
      hadir: hadir,
      izin: milik.filter(function (p) { return p.status === 'I'; }).length,
      sakit: milik.filter(function (p) { return p.status === 'S'; }).length,
      alpa: milik.filter(function (p) { return p.status === 'A'; }).length,
      persenHadir: tercatat ? Math.round((hadir / tercatat) * 100) : null,
    };
  });
  return {
    kelas: { id: kelas.id, nama: kelas.nama },
    evaluasi: evaluasi.map(function (e) { return { id: e.id, judul: e.judul, tipe: e.tipe, kkm: e.kkm }; }),
    baris: baris,
    pertemuanTercatat: tercatat,
  };
}

function trainerRekapEkspor_(ctx) {
  var r = trainerRekap_(ctx);
  var header = ['No', 'Nama', 'Username']
    .concat(r.evaluasi.map(function (e) { return e.judul; }))
    .concat(['Rata-rata', 'Hadir', 'Izin', 'Sakit', 'Alpa', '% Hadir']);
  var rows = r.baris.map(function (b, i) {
    return [i + 1, b.nama, b.username]
      .concat(b.nilai.map(function (v) { return v === null ? '' : v; }))
      .concat([b.rataRata === null ? '' : b.rataRata, b.hadir, b.izin, b.sakit, b.alpa, b.persenHadir === null ? '' : b.persenHadir]);
  });
  var hasil = eksporKeSheet_('Rekap ' + r.kelas.nama + ' - ' + hariIni_(), header, rows);
  catatLog_(ctx.user, 'EKSPOR_REKAP', r.kelas.nama);
  return hasil;
}

// ===== 08_ApiAdmin.js =====
/**
 * Fitur admin: pengguna, kelas, ruang, pola jadwal, pertemuan, pengaturan, otomasi, dan log.
 */

function adminBeranda_() {
  pastikanPemicuBerkala_(); // pengingat les langsung berjalan setelah kode diperbarui
  var pengguna = dbSemua_('Pengguna');
  var peta = petaData_();
  var hari = hariIni_();
  var senin = logicMondayOf_(hari);
  var pertemuan = dbSemua_('Pertemuan');
  var depan = pertemuan.filter(function (m) { return m.tanggal >= hari && m.tanggal <= logicAddDays_(hari, 13); });
  var konflik = logicDetectConflicts_(depan);
  var byId = indeksBy_(pertemuan);
  return {
    jumlah: {
      siswa: pengguna.filter(function (u) { return u.peran === PERAN.SISWA && u.aktif; }).length,
      trainer: pengguna.filter(function (u) { return u.peran === PERAN.TRAINER && u.aktif; }).length,
      kelas: dbFilter_('Kelas', function (k) { return k.aktif; }).length,
      ruang: dbFilter_('Ruang', function (r) { return r.aktif; }).length,
      pertemuanMingguIni: pertemuan.filter(function (m) {
        return m.tanggal >= senin && m.tanggal <= logicAddDays_(senin, 6) && m.status !== 'BATAL';
      }).length,
    },
    konflik: konflik.slice(0, 30).map(function (c) {
      return {
        jenis: c.jenis,
        tanggal: c.tanggal,
        pertemuan: c.ids.map(function (id) { return formatPertemuan_(byId[id], peta); }),
      };
    }),
    hariIni: depan
      .filter(function (m) { return m.tanggal === hari; })
      .sort(urutPertemuan_)
      .map(function (m) { return formatPertemuan_(m, peta); }),
    otomasi: statusOtomasi_(),
    ptsMenunggu: dbFilter_('PTS', function (x) { return x.status === 'MENUNGGU'; }).length,
    log: dbSemua_('Log').slice(-8).reverse(),
  };
}

// ---------------------------------------------------------------------------
// Pengguna
// ---------------------------------------------------------------------------

function adminPengguna_(ctx) {
  var peran = ctx.payload.peran;
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var mengampu = {};
  dbSemua_('Kelas').forEach(function (k) {
    (k.trainerIds || []).forEach(function (t) { (mengampu[t] = mengampu[t] || []).push(k.nama); });
  });
  return dbFilter_('Pengguna', function (u) { return !peran || u.peran === peran; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (u) {
      var o = penggunaPublik_(u);
      o.kelasNama = (u.kelasIds || []).map(function (id) { return kelas[id] ? kelas[id].nama : '?'; });
      o.mengampu = mengampu[u.id] || [];
      return o;
    });
}

function jumlahAdminAktif_(kecualiId) {
  return dbFilter_('Pengguna', function (u) { return u.peran === PERAN.ADMIN && u.aktif && u.id !== kecualiId; }).length;
}

function adminPenggunaSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Pengguna', p.id) : null;
  if (p.id && !lama) gagal_('Pengguna tidak ditemukan.');
  var peran = vPilihan_(p.peran, [PERAN.ADMIN, PERAN.TRAINER, PERAN.SISWA], 'Peran');
  var username = normalisasiUsername_(p.username);
  var bentrok = cariPenggunaByUsername_(username);
  if (bentrok && (!lama || bentrok.id !== lama.id)) gagal_('Username "' + username + '" sudah dipakai.');
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var kelasIds = peran === PERAN.SISWA ? unik_(p.kelasIds || []).filter(function (id) { return kelas[id]; }) : [];
  var aktif = p.aktif === undefined ? true : vBool_(p.aktif);
  var data = {
    peran: peran,
    nama: vTeks_(p.nama, 'Nama', { wajib: true, maks: 100 }),
    username: username,
    telepon: vTeks_(p.telepon, 'Telepon', { maks: 30 }),
    kelasIds: kelasIds,
    aktif: aktif,
  };

  if (lama) {
    if (lama.id === ctx.user.id && (peran !== PERAN.ADMIN || !aktif)) gagal_('Anda tidak dapat menurunkan peran atau menonaktifkan akun sendiri.');
    if (lama.peran === PERAN.ADMIN && (peran !== PERAN.ADMIN || !aktif) && jumlahAdminAktif_(lama.id) === 0) gagal_('Harus ada minimal satu admin aktif.');
    var sandiBaru = '';
    if (p.sandi) {
      sandiBaru = aturSandiPengguna_(data, p.sandi);
    }
    dbUbah_('Pengguna', lama.id, data);
    if (!aktif || sandiBaru) authAkhiriSesi_(lama.id);
    catatLog_(ctx.user, 'PENGGUNA_UBAH', data.username);
    return { id: lama.id, sandiAwal: sandiBaru };
  }

  var baru = Object.assign({ id: idBaru_('U'), dibuat: sekarangIso_(), loginTerakhir: '' }, data);
  var sandi = aturSandiPengguna_(baru, p.sandi);
  dbTambah_('Pengguna', baru);
  catatLog_(ctx.user, 'PENGGUNA_TAMBAH', peran + ' ' + username);
  return { id: baru.id, sandiAwal: sandi };
}

function adminPenggunaResetSandi_(ctx) {
  var u = dbCari_('Pengguna', ctx.payload.id);
  if (!u) gagal_('Pengguna tidak ditemukan.');
  var sandi = aturSandiPengguna_(u, '');
  dbUbah_('Pengguna', u.id, { hashSandi: u.hashSandi, garam: u.garam, wajibGantiSandi: true });
  authAkhiriSesi_(u.id);
  catatLog_(ctx.user, 'RESET_SANDI', u.username);
  return { sandi: sandi, username: u.username };
}

function adminPenggunaHapus_(ctx) {
  var u = dbCari_('Pengguna', ctx.payload.id);
  if (!u) gagal_('Pengguna tidak ditemukan.');
  if (u.id === ctx.user.id) gagal_('Anda tidak dapat menghapus akun sendiri.');
  if (u.peran === PERAN.ADMIN && jumlahAdminAktif_(u.id) === 0) gagal_('Harus ada minimal satu admin aktif.');
  authAkhiriSesi_(u.id);
  if (!ctx.payload.permanen) {
    dbUbah_('Pengguna', u.id, { aktif: false });
    catatLog_(ctx.user, 'PENGGUNA_NONAKTIF', u.username);
    return { nonaktif: true };
  }
  var ringkasan = { jawaban: 0, presensi: 0, pola: 0 };
  if (u.peran === PERAN.SISWA) {
    var jw = dbFilter_('Jawaban', function (j) { return j.siswaId === u.id; });
    jw.forEach(function (j) { buangFile_(j.fileId); });
    ringkasan.jawaban = dbHapusBanyak_('Jawaban', jw.map(function (j) { return j.id; }));
    ringkasan.presensi = dbHapusBanyak_('Presensi', dbFilter_('Presensi', function (p) { return p.siswaId === u.id; }).map(function (p) { return p.id; }));
    var sesiPts = dbFilter_('Pertemuan', function (m) { return m.jenis === 'PTS' && m.siswaId === u.id; }).map(function (m) { return m.id; });
    dbHapusBanyak_('Presensi', dbFilter_('Presensi', function (p) { return sesiPts.indexOf(p.pertemuanId) >= 0; }).map(function (p) { return p.id; }));
    dbHapusBanyak_('Pertemuan', sesiPts);
    ringkasan.pts = dbHapusBanyak_('PTS', dbFilter_('PTS', function (x) { return x.siswaId === u.id; }).map(function (x) { return x.id; }));
  } else {
    dbUbahBanyak_('Kelas', dbFilter_('Kelas', function (k) { return (k.trainerIds || []).indexOf(u.id) >= 0; }).map(function (k) {
      return { id: k.id, trainerIds: k.trainerIds.filter(function (t) { return t !== u.id; }) };
    }));
    var pola = dbFilter_('PolaJadwal', function (s) { return s.trainerId === u.id; });
    ringkasan.pola = dbUbahBanyak_('PolaJadwal', pola.map(function (s) { return { id: s.id, trainerId: '' }; }));
    var hari = hariIni_();
    dbUbahBanyak_('Pertemuan', dbFilter_('Pertemuan', function (m) { return m.trainerId === u.id && m.tanggal >= hari; }).map(function (m) {
      return { id: m.id, trainerId: '' };
    }));
  }
  dbHapus_('Pengguna', u.id);
  catatLog_(ctx.user, 'PENGGUNA_HAPUS', u.peran + ' ' + u.username);
  return { dihapus: true, ringkasan: ringkasan };
}

function adminPenggunaImpor_(ctx) {
  var parsed = logicParseImport_(ctx.payload.teks, dbSemua_('Kelas'));
  var galat = parsed.errors.slice();
  var dibuat = [];
  var baru = [];
  var dipakai = {};
  dbSemua_('Pengguna').forEach(function (u) { dipakai[u.username] = true; });
  parsed.rows.forEach(function (r) {
    try {
      var username = normalisasiUsername_(r.username);
      if (dipakai[username]) gagal_('Baris ' + r.baris + ': username "' + username + '" sudah dipakai.');
      var u = {
        id: idBaru_('U'),
        peran: PERAN.SISWA,
        nama: vTeks_(r.nama, 'Baris ' + r.baris + ': nama', { wajib: true, maks: 100 }),
        username: username,
        telepon: '',
        kelasIds: r.kelasIds,
        aktif: true,
        dibuat: sekarangIso_(),
        loginTerakhir: '',
      };
      var sandi = aturSandiPengguna_(u, r.sandi);
      dipakai[username] = true;
      baru.push(u);
      dibuat.push({ nama: u.nama, username: username, sandi: sandi });
    } catch (e) {
      if (e instanceof AppError_) galat.push(e.message.indexOf('Baris') === 0 ? e.message : 'Baris ' + r.baris + ': ' + e.message);
      else throw e;
    }
  });
  dbTambahBanyak_('Pengguna', baru);
  if (baru.length) catatLog_(ctx.user, 'IMPOR_SISWA', baru.length + ' siswa');
  return { dibuat: dibuat, galat: galat };
}

// ---------------------------------------------------------------------------
// Kelas
// ---------------------------------------------------------------------------

function adminKelas_() {
  var peta = petaData_();
  var jumlah = jumlahSiswaPerKelas_();
  var pola = dbSemua_('PolaJadwal');
  return dbSemua_('Kelas')
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (k) {
      var milik = pola.filter(function (s) { return s.kelasId === k.id && s.aktif; });
      return Object.assign(k, {
        jumlahSiswa: jumlah[k.id] || 0,
        trainerNama: (k.trainerIds || []).map(function (id) { return namaDari_(peta.pengguna, id); }).filter(Boolean),
        ruangTetapNama: namaDari_(peta.ruang, k.ruangTetapId),
        jumlahPola: milik.length,
        jumlahPolaBergilir: (k.rotasiMapel || []).length ? milik.filter(function (s) { return !s.mapel; }).length : 0,
        rotasiMapel: k.rotasiMapel || [],
      });
    });
}

function adminKelasSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Kelas', p.id) : null;
  if (p.id && !lama) gagal_('Kelas tidak ditemukan.');
  var nama = vTeks_(p.nama, 'Nama kelas', { wajib: true, maks: 100 });
  var bentrok = dbFilter_('Kelas', function (k) { return k.nama.toLowerCase() === nama.toLowerCase() && (!lama || k.id !== lama.id); });
  if (bentrok.length) gagal_('Nama kelas "' + nama + '" sudah dipakai.');
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var trainerIds = unik_(p.trainerIds || []).filter(function (id) {
    return pengguna[id] && (pengguna[id].peran === PERAN.TRAINER || pengguna[id].peran === PERAN.ADMIN);
  });
  var rotasiMapel = bacaDaftarMapel_(p.rotasiMapel);
  var mulaiRotasi = rotasiMapel.length ? vTanggal_(p.mulaiRotasi, 'Pekan pertama rotasi') || (lama && lama.mulaiRotasi) || logicMondayOf_(hariIni_()) : '';
  var modeRuang = vPilihan_(p.modeRuang || 'ROTASI', ['ROTASI', 'TETAP'], 'Mode ruang');
  var ruangTetapId = modeRuang === 'TETAP' ? vTeks_(p.ruangTetapId, 'Ruang tetap', { wajib: true, maks: 40 }) : '';
  if (ruangTetapId && !dbCari_('Ruang', ruangTetapId)) gagal_('Ruang tetap tidak ditemukan.');
  var data = {
    nama: nama,
    program: vTeks_(p.program, 'Program', { maks: 100 }),
    jenjang: vTeks_(p.jenjang, 'Jenjang', { maks: 50 }),
    deskripsi: vTeks_(p.deskripsi, 'Deskripsi', { maks: 1000 }),
    trainerIds: trainerIds,
    modeRuang: modeRuang,
    ruangTetapId: ruangTetapId,
    aktif: p.aktif === undefined ? true : vBool_(p.aktif),
    rotasiMapel: rotasiMapel,
    mulaiRotasi: mulaiRotasi,
  };
  var id;
  if (lama) {
    id = lama.id;
    dbUbah_('Kelas', id, data);
  } else {
    id = idBaru_('K');
    dbTambah_('Kelas', Object.assign({ id: id, dibuat: sekarangIso_() }, data));
  }
  catatLog_(ctx.user, lama ? 'KELAS_UBAH' : 'KELAS_TAMBAH', nama);
  var berubah = lama && (
    lama.modeRuang !== modeRuang || lama.ruangTetapId !== ruangTetapId || lama.aktif !== data.aktif || lama.jenjang !== data.jenjang ||
    (lama.rotasiMapel || []).join('|') !== rotasiMapel.join('|') || (lama.mulaiRotasi || '') !== mulaiRotasi
  );
  return { id: id, sinkron: berubah ? sinkronJikaOtomatis_(ctx.user) : null };
}

/** Daftar mapel dari array atau teks (dipisah koma/baris baru). Mapel boleh berulang dalam rotasi. */
function bacaDaftarMapel_(v) {
  var arr = Array.isArray(v) ? v : String(v || '').split(/[,\n]/);
  var out = arr.map(function (x) { return String(x === null || x === undefined ? '' : x).replace(/[,\s]+/g, ' ').trim(); }).filter(Boolean);
  if (out.length > 24) gagal_('Urutan mapel bergiliran maksimal 24 butir.');
  out.forEach(function (x) { if (x.length > 80) gagal_('Nama mapel terlalu panjang: ' + x.slice(0, 30) + '…'); });
  return out;
}

// ---------------------------------------------------------------------------
// Pengampu mata pelajaran
// ---------------------------------------------------------------------------

function adminPengampu_() {
  var peta = petaData_();
  var jenjang = unik_(dbSemua_('Kelas').map(function (k) { return k.jenjang; }).filter(Boolean)).sort();
  return {
    pengampu: dbSemua_('Pengampu')
      .map(function (x) { return Object.assign(x, { trainerNama: namaDari_(peta.pengguna, x.trainerId) }); })
      .sort(function (a, b) { return a.mapel.localeCompare(b.mapel) || String(a.jenjang).localeCompare(String(b.jenjang)); }),
    mapelReguler: MAPEL_REGULER,
    jenjang: jenjang,
    trainer: opsiJadwal_().trainer,
  };
}

function adminPengampuSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Pengampu', p.id) : null;
  if (p.id && !lama) gagal_('Data pengampu tidak ditemukan.');
  var data = {
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { wajib: true, maks: 80 }).replace(/\s+/g, ' '),
    jenjang: vTeks_(p.jenjang, 'Jenjang', { maks: 50 }),
    trainerId: vTeks_(p.trainerId, 'Trainer', { wajib: true, maks: 40 }),
  };
  var t = dbCari_('Pengguna', data.trainerId);
  if (!t || (t.peran !== PERAN.TRAINER && t.peran !== PERAN.ADMIN)) gagal_('Trainer tidak valid.');
  var ganda = dbFilter_('Pengampu', function (x) {
    return (!lama || x.id !== lama.id) && logicNormTeks_(x.mapel) === logicNormTeks_(data.mapel) && logicNormJenjang_(x.jenjang) === logicNormJenjang_(data.jenjang);
  });
  if (ganda.length) gagal_('Pengampu ' + data.mapel + (data.jenjang ? ' (' + data.jenjang + ')' : ' (semua jenjang)') + ' sudah ada. Ubah data yang ada.');
  var id;
  if (lama) {
    id = lama.id;
    dbUbah_('Pengampu', id, data);
  } else {
    id = idBaru_('G');
    dbTambah_('Pengampu', Object.assign({ id: id }, data));
  }
  catatLog_(ctx.user, lama ? 'PENGAMPU_UBAH' : 'PENGAMPU_TAMBAH', data.mapel + (data.jenjang ? ' ' + data.jenjang : '') + ' → ' + t.nama);
  return { id: id, sinkron: sinkronJikaOtomatis_(ctx.user) };
}

function adminPengampuHapus_(ctx) {
  var x = dbCari_('Pengampu', ctx.payload.id);
  if (!x) gagal_('Data pengampu tidak ditemukan.');
  dbHapus_('Pengampu', x.id);
  catatLog_(ctx.user, 'PENGAMPU_HAPUS', x.mapel + (x.jenjang ? ' ' + x.jenjang : ''));
  return { sinkron: sinkronJikaOtomatis_(ctx.user) };
}

function adminKelasAnggota_(ctx) {
  var kelas = dbCari_('Kelas', ctx.payload.kelasId);
  if (!kelas) gagal_('Kelas tidak ditemukan.');
  var pilih = {};
  (ctx.payload.siswaIds || []).forEach(function (id) { pilih[id] = true; });
  var ubah = [];
  dbFilter_('Pengguna', function (u) { return u.peran === PERAN.SISWA; }).forEach(function (u) {
    var ids = u.kelasIds || [];
    var punya = ids.indexOf(kelas.id) >= 0;
    if (pilih[u.id] && !punya) ubah.push({ id: u.id, kelasIds: ids.concat([kelas.id]) });
    if (!pilih[u.id] && punya) ubah.push({ id: u.id, kelasIds: ids.filter(function (k) { return k !== kelas.id; }) });
  });
  dbUbahBanyak_('Pengguna', ubah);
  catatLog_(ctx.user, 'KELAS_ANGGOTA', kelas.nama + ' (' + ubah.length + ' perubahan)');
  return { diubah: ubah.length, jumlah: Object.keys(pilih).length };
}

function adminKelasHapus_(ctx) {
  var k = dbCari_('Kelas', ctx.payload.id);
  if (!k) gagal_('Kelas tidak ditemukan.');
  if (String(ctx.payload.konfirmasi || '').trim() !== k.nama) gagal_('Ketik nama kelas dengan tepat untuk konfirmasi penghapusan.');
  var r = {};
  dbUbahBanyak_('Pengguna', dbFilter_('Pengguna', function (u) { return (u.kelasIds || []).indexOf(k.id) >= 0; }).map(function (u) {
    return { id: u.id, kelasIds: u.kelasIds.filter(function (x) { return x !== k.id; }) };
  }));
  var pertemuan = dbFilter_('Pertemuan', function (m) { return m.kelasId === k.id; }).map(function (m) { return m.id; });
  var pSet = {};
  pertemuan.forEach(function (id) { pSet[id] = true; });
  r.presensi = dbHapusBanyak_('Presensi', dbFilter_('Presensi', function (p) { return pSet[p.pertemuanId]; }).map(function (p) { return p.id; }));
  r.pertemuan = dbHapusBanyak_('Pertemuan', pertemuan);
  r.pola = dbHapusBanyak_('PolaJadwal', dbFilter_('PolaJadwal', function (s) { return s.kelasId === k.id; }).map(function (s) { return s.id; }));
  var materi = dbFilter_('Materi', function (m) { return m.kelasId === k.id; });
  var materiIds = materi.map(function (m) { return m.id; });
  r.materi = dbHapusBanyak_('Materi', materiIds);
  materi.forEach(function (m) { buangFileMateri_(m.fileId, materiIds); }); // salinan di kelas lain tetap memakai filenya
  var evIds = dbFilter_('Evaluasi', function (e) { return e.kelasId === k.id; }).map(function (e) { return e.id; });
  r.evaluasi = evIds.length;
  hapusEvaluasiBeserta_(evIds);
  dbHapus_('Kelas', k.id);
  catatLog_(ctx.user, 'KELAS_HAPUS', k.nama + ' ' + JSON.stringify(r));
  return r;
}

// ---------------------------------------------------------------------------
// Ruang
// ---------------------------------------------------------------------------

function adminRuang_() {
  var hari = hariIni_();
  var pakai = {};
  dbSemua_('Pertemuan').forEach(function (m) {
    if (m.tanggal >= hari && m.status !== 'BATAL' && m.ruangId) pakai[m.ruangId] = (pakai[m.ruangId] || 0) + 1;
  });
  return dbSemua_('Ruang')
    .sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0) || a.nama.localeCompare(b.nama); })
    .map(function (r) { return Object.assign(r, { pertemuanMendatang: pakai[r.id] || 0 }); });
}

function adminRuangSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Ruang', p.id) : null;
  if (p.id && !lama) gagal_('Ruang tidak ditemukan.');
  var data = {
    nama: vTeks_(p.nama, 'Nama ruang', { wajib: true, maks: 80 }),
    kapasitas: vAngka_(p.kapasitas, 'Kapasitas', { bulat: true, min: 0, maks: 1000 }),
    lokasi: vTeks_(p.lokasi, 'Lokasi', { maks: 200 }),
    urutan: vAngka_(p.urutan, 'Urutan', { bulat: true, min: 0, maks: 999, bawaan: dbSemua_('Ruang').length + 1 }),
    aktif: p.aktif === undefined ? true : vBool_(p.aktif),
    cadangan: vBool_(p.cadangan),
  };
  var id;
  if (lama) {
    id = lama.id;
    dbUbah_('Ruang', id, data);
    if (lama.aktif && !data.aktif) lepasRuangDariPertemuan_(id);
  } else {
    id = idBaru_('R');
    dbTambah_('Ruang', Object.assign({ id: id }, data));
  }
  catatLog_(ctx.user, lama ? 'RUANG_UBAH' : 'RUANG_TAMBAH', data.nama);
  return { id: id, sinkron: sinkronJikaOtomatis_(ctx.user) };
}

/** Pertemuan mendatang yang memakai ruang ini dikosongkan ruangnya (ditandai KONFLIK hingga ditangani). */
function lepasRuangDariPertemuan_(ruangId) {
  var hari = hariIni_();
  return dbUbahBanyak_(
    'Pertemuan',
    dbFilter_('Pertemuan', function (m) { return m.ruangId === ruangId && m.tanggal >= hari && m.status !== 'SELESAI'; }).map(function (m) {
      return { id: m.id, ruangId: '', status: m.status === 'BATAL' ? 'BATAL' : 'KONFLIK' };
    }),
  );
}

function adminRuangHapus_(ctx) {
  var r = dbCari_('Ruang', ctx.payload.id);
  if (!r) gagal_('Ruang tidak ditemukan.');
  var terdampak = lepasRuangDariPertemuan_(r.id);
  dbUbahBanyak_('Kelas', dbFilter_('Kelas', function (k) { return k.ruangTetapId === r.id; }).map(function (k) {
    return { id: k.id, ruangTetapId: '', modeRuang: 'ROTASI' };
  }));
  dbHapus_('Ruang', r.id);
  catatLog_(ctx.user, 'RUANG_HAPUS', r.nama);
  return { terdampak: terdampak, sinkron: sinkronJikaOtomatis_(ctx.user) };
}

// ---------------------------------------------------------------------------
// Pola jadwal mingguan
// ---------------------------------------------------------------------------

function adminPola_() {
  var peta = petaData_();
  return dbSemua_('PolaJadwal')
    .map(function (s) {
      var k = peta.kelas[s.kelasId] || {};
      return Object.assign(s, {
        hariNama: HARI[s.hari] || '?',
        kelasNama: namaDari_(peta.kelas, s.kelasId),
        trainerNama: namaDari_(peta.pengguna, s.trainerId),
        bergilir: !s.mapel && (k.rotasiMapel || []).length > 0,
      });
    })
    .sort(function (a, b) { return a.kelasNama.localeCompare(b.kelasNama) || a.hari - b.hari || a.mulai.localeCompare(b.mulai); });
}

function adminPolaSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('PolaJadwal', p.id) : null;
  if (p.id && !lama) gagal_('Pola jadwal tidak ditemukan.');
  var kelasId = vTeks_(p.kelasId, 'Kelas', { wajib: true, maks: 40 });
  if (!dbCari_('Kelas', kelasId)) gagal_('Kelas tidak ditemukan.');
  var trainerId = vTeks_(p.trainerId, 'Trainer', { maks: 40 });
  if (trainerId) {
    var t = dbCari_('Pengguna', trainerId);
    if (!t || (t.peran !== PERAN.TRAINER && t.peran !== PERAN.ADMIN)) gagal_('Trainer tidak valid.');
  }
  var data = {
    kelasId: kelasId,
    hari: vAngka_(p.hari, 'Hari', { wajib: true, bulat: true, min: 1, maks: 7 }),
    mulai: vJam_(p.mulai, 'Jam mulai', true),
    selesai: vJam_(p.selesai, 'Jam selesai', true),
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { maks: 80 }),
    trainerId: trainerId,
    aktif: p.aktif === undefined ? true : vBool_(p.aktif),
  };
  if (logicTimeToMin_(data.selesai) <= logicTimeToMin_(data.mulai)) gagal_('Jam selesai harus setelah jam mulai.');
  var id;
  if (lama) {
    id = lama.id;
    dbUbah_('PolaJadwal', id, data);
  } else {
    id = idBaru_('S');
    dbTambah_('PolaJadwal', Object.assign({ id: id }, data));
  }
  catatLog_(ctx.user, lama ? 'POLA_UBAH' : 'POLA_TAMBAH', dbCari_('Kelas', kelasId).nama + ' ' + HARI[data.hari] + ' ' + data.mulai);
  return { id: id, sinkron: sinkronJikaOtomatis_(ctx.user) };
}

function adminPolaHapus_(ctx) {
  var s = dbCari_('PolaJadwal', ctx.payload.id);
  if (!s) gagal_('Pola jadwal tidak ditemukan.');
  dbHapus_('PolaJadwal', s.id);
  var kls = dbCari_('Kelas', s.kelasId);
  catatLog_(ctx.user, 'POLA_HAPUS', (kls ? kls.nama : s.kelasId) + ' ' + HARI[s.hari] + ' ' + s.mulai);
  return { sinkron: sinkronJikaOtomatis_(ctx.user) };
}

// ---------------------------------------------------------------------------
// Pertemuan (jadwal nyata)
// ---------------------------------------------------------------------------

function adminPertemuan_(ctx) {
  var p = ctx.payload;
  var hari = hariIni_();
  var dari = logicIsDate_(p.dari) ? p.dari : logicMondayOf_(hari);
  var sampai = logicIsDate_(p.sampai) ? p.sampai : logicAddDays_(dari, 13);
  var peta = petaData_();
  var semua = dbFilter_('Pertemuan', function (m) { return m.tanggal >= dari && m.tanggal <= sampai; });
  var konflik = logicDetectConflicts_(semua);
  var tanda = {};
  konflik.forEach(function (c) {
    c.ids.forEach(function (id) { (tanda[id] = tanda[id] || []).push(c.jenis); });
  });
  var list = semua
    .filter(function (m) {
      return (!p.kelasId || m.kelasId === p.kelasId) && (!p.ruangId || m.ruangId === p.ruangId) && (!p.trainerId || m.trainerId === p.trainerId);
    })
    .sort(urutPertemuan_)
    .map(function (m) {
      var f = formatPertemuan_(m, peta);
      f.konflik = unik_(tanda[m.id] || []);
      return f;
    });
  var set = pengaturanSemua_();
  var grupWa = {};
  dbSemua_('Kelas').forEach(function (k) { if (k.waGrup) grupWa[k.id] = true; });
  return {
    dari: dari,
    sampai: sampai,
    pertemuan: list,
    jumlahKonflik: konflik.length,
    opsi: opsiJadwal_(),
    wa: { aktif: set.wa.aktif, kabarPerubahan: set.wa.kabarPerubahan, hariKabar: WA.HARI_KABAR, kelasBergrup: grupWa, hariIni: hari },
  };
}

function opsiJadwal_() {
  return {
    kelas: dbSemua_('Kelas')
      .filter(function (k) { return k.aktif; })
      .map(function (k) { return { id: k.id, nama: k.nama }; })
      .sort(function (a, b) { return a.nama.localeCompare(b.nama); }),
    ruang: dbSemua_('Ruang')
      .filter(function (r) { return r.aktif; })
      .sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0); })
      .map(function (r) { return { id: r.id, nama: r.nama + (r.cadangan ? ' (cadangan)' : ''), kapasitas: r.kapasitas, cadangan: !!r.cadangan }; }),
    trainer: dbSemua_('Pengguna')
      .filter(function (u) { return u.aktif && (u.peran === PERAN.TRAINER || u.peran === PERAN.ADMIN); })
      .map(function (u) { return { id: u.id, nama: u.nama, peran: u.peran }; })
      .sort(function (a, b) { return a.nama.localeCompare(b.nama); }),
  };
}

function adminPertemuanSimpan_(ctx) {
  var p = ctx.payload;
  var lama = p.id ? dbCari_('Pertemuan', p.id) : null;
  if (p.id && !lama) gagal_('Pertemuan tidak ditemukan.');
  if (lama && lama.jenis === 'PTS') gagal_('Sesi PTS diubah dari menu Request PTS.');
  var kelasId = vTeks_(p.kelasId, 'Kelas', { wajib: true, maks: 40 });
  if (!dbCari_('Kelas', kelasId)) gagal_('Kelas tidak ditemukan.');
  var data = {
    kelasId: kelasId,
    tanggal: vTanggal_(p.tanggal, 'Tanggal', true),
    mulai: vJam_(p.mulai, 'Jam mulai', true),
    selesai: vJam_(p.selesai, 'Jam selesai', true),
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { maks: 80 }),
    trainerId: vTeks_(p.trainerId, 'Trainer', { maks: 40 }),
    ruangId: vTeks_(p.ruangId, 'Ruang', { maks: 40 }),
    catatan: vTeks_(p.catatan, 'Catatan', { maks: 1000 }),
  };
  if (logicTimeToMin_(data.selesai) <= logicTimeToMin_(data.mulai)) gagal_('Jam selesai harus setelah jam mulai.');
  if (data.trainerId === 'AUTO') data.trainerId = logicCariPengampu_(dbSemua_('Pengampu'), data.mapel, (dbCari_('Kelas', kelasId) || {}).jenjang);
  if (data.trainerId && !dbCari_('Pengguna', data.trainerId)) gagal_('Trainer tidak ditemukan.');
  var lainnya = dbFilter_('Pertemuan', function (m) { return m.tanggal === data.tanggal && (!lama || m.id !== lama.id) && m.status !== 'BATAL'; });

  if (data.ruangId === 'AUTO') {
    data.ruangId = pilihRuangOtomatis_(Object.assign({ slotId: '', status: 'TERJADWAL' }, data), lainnya);
    if (!data.ruangId) gagal_('Tidak ada ruang kosong pada waktu tersebut.');
  } else if (data.ruangId && !dbCari_('Ruang', data.ruangId)) {
    gagal_('Ruang tidak ditemukan.');
  }

  var bentrok = logicDetectConflicts_(lainnya.concat([Object.assign({ id: '__baru' }, data, { status: 'TERJADWAL' })]))
    .filter(function (c) { return c.ids.indexOf('__baru') >= 0 && c.jenis !== 'TANPA_RUANG'; });
  if (bentrok.length && !vBool_(p.paksa)) {
    var peta = petaData_();
    var byId = indeksBy_(lainnya);
    return {
      perluKonfirmasi: true,
      konflik: bentrok.map(function (c) {
        var lain = byId[c.ids[0] === '__baru' ? c.ids[1] : c.ids[0]];
        var f = formatPertemuan_(lain, peta);
        var jenis = { RUANG: 'Ruang ' + f.ruangNama + ' sudah dipakai', TRAINER: 'Trainer ' + f.trainerNama + ' sudah mengajar', KELAS: 'Kelas ' + f.kelasNama + ' sudah ada pertemuan' }[c.jenis];
        return jenis + ' (' + f.kelasNama + ', ' + f.mulai + '–' + f.selesai + ')';
      }),
    };
  }

  var now = sekarangIso_();
  var status = lama && (lama.status === 'SELESAI' || lama.status === 'BATAL') ? lama.status : data.ruangId ? 'TERJADWAL' : 'KONFLIK';
  var simpan = Object.assign(data, { status: status, terkunci: true, diubah: now, diubahOleh: ctx.user.nama });
  var kabari = vBool_(p.kabariWa);
  var kabariApp = vBool_(p.kabariApp);
  if (lama) {
    dbUbah_('Pertemuan', lama.id, simpan);
    catatLog_(ctx.user, 'PERTEMUAN_UBAH', data.tanggal + ' ' + data.mulai);
    var baru = Object.assign({}, lama, simpan);
    var penting = status !== 'BATAL' && waPerubahanPenting_(lama, baru);
    var waId = kabari && penting ? waAntreKabar_('UBAH', lama, baru, ctx.user) : '';
    var notifUbah = kabariApp && penting ? notifKabarJadwal_('UBAH', lama, baru, ctx.user) : '';
    return { id: lama.id, waIds: waId ? [waId] : [], notifId: notifUbah };
  }
  var id = idBaru_('T');
  var tambah = Object.assign({ id: id, slotId: '', sumber: 'MANUAL', jurnal: '' }, simpan);
  dbTambah_('Pertemuan', tambah);
  catatLog_(ctx.user, 'PERTEMUAN_TAMBAH', data.tanggal + ' ' + data.mulai);
  var waBaru = kabari ? waAntreKabar_('TAMBAH', null, tambah, ctx.user) : '';
  var notifBaru = kabariApp ? notifKabarJadwal_('TAMBAH', null, tambah, ctx.user) : '';
  return { id: id, waIds: waBaru ? [waBaru] : [], notifId: notifBaru };
}

function adminPertemuanStatus_(ctx) {
  var p = ctx.payload;
  var m = dbCari_('Pertemuan', p.id);
  if (!m) gagal_('Pertemuan tidak ditemukan.');
  var aksi = vPilihan_(p.aksi, ['BATAL', 'AKTIFKAN', 'SELESAI', 'KUNCI', 'BUKA_KUNCI'], 'Aksi');
  if (m.jenis === 'PTS' && aksi === 'BUKA_KUNCI') gagal_('Sesi PTS selalu terkunci; ubah dari menu Request PTS.');
  var now = sekarangIso_();
  var patch = { diubah: now, diubahOleh: ctx.user.nama };
  if (aksi === 'BATAL') {
    patch.status = 'BATAL';
    patch.terkunci = true;
    patch.catatan = vTeks_(p.alasan, 'Alasan', { maks: 500 }) || m.catatan;
  } else if (aksi === 'AKTIFKAN') {
    patch.status = m.ruangId ? 'TERJADWAL' : 'KONFLIK';
  } else if (aksi === 'SELESAI') {
    patch.status = 'SELESAI';
  } else if (aksi === 'KUNCI') {
    patch.terkunci = true;
  } else {
    patch.terkunci = false;
    if (m.slotId) patch.sumber = 'OTOMATIS';
  }
  dbUbah_('Pertemuan', m.id, patch);
  catatLog_(ctx.user, 'PERTEMUAN_' + aksi, m.tanggal + ' ' + m.mulai + ' ' + m.kelasId);
  var waId = '';
  var notifId = '';
  var kabarStatus = aksi === 'BATAL' || (aksi === 'AKTIFKAN' && m.status === 'BATAL');
  if (kabarStatus && m.jenis === 'PTS') {
    var f0 = formatPertemuan_(m, petaData_());
    notifId = notifPribadi_([m.siswaId, m.trainerId], aksi === 'BATAL' ? 'Sesi PTS dibatalkan' : 'Sesi PTS kembali dijadwalkan',
      'PTS ' + (m.mapel || '') + ' pada ' + f0.hari + ', ' + logicTanggalPanjang_(m.tanggal) + ' pukul ' + m.mulai + '–' + m.selesai +
      (aksi === 'BATAL' ? ' dibatalkan.' + (patch.catatan ? '\nAlasan: ' + patch.catatan : '') : ' kembali dijadwalkan.' + (f0.ruangNama ? '\n📍 ' + f0.ruangNama : '')), 'jadwal', ctx.user);
  } else if (kabarStatus && vBool_(p.kabariApp)) {
    notifId = notifKabarJadwal_(aksi, m, Object.assign({}, m, patch), ctx.user);
  }
  if (vBool_(p.kabariWa) && kabarStatus) {
    if (m.jenis === 'PTS') {
      var siswa = dbCari_('Pengguna', m.siswaId);
      var f = formatPertemuan_(m, petaData_());
      if (siswa) waId = ptsAntreWa_(siswa, (aksi === 'BATAL' ? '❌ *Sesi PTS dibatalkan*' : '✅ *Sesi PTS kembali dijadwalkan*') + '\n\nHalo ' + siswa.nama + ', sesi PTS ' + (m.mapel || '') +
        ' pada ' + f.hari + ', ' + logicTanggalPanjang_(m.tanggal) + ' pukul ' + m.mulai + '–' + m.selesai + (aksi === 'BATAL' ? ' dibatalkan.' + (patch.catatan ? '\nAlasan: ' + patch.catatan : '') : ' kembali dijadwalkan.') +
        '\n— ' + pengaturanSemua_().namaLembaga, m.id, ctx.user);
    } else {
      waId = waAntreKabar_(aksi, m, Object.assign({}, m, patch), ctx.user);
    }
  }
  var sinkron = aksi === 'BUKA_KUNCI' ? sinkronJikaOtomatis_(ctx.user) : null;
  return { sinkron: sinkron, waIds: waId ? [waId] : [], notifId: notifId };
}

function adminPertemuanHapus_(ctx) {
  var m = dbCari_('Pertemuan', ctx.payload.id);
  if (!m) gagal_('Pertemuan tidak ditemukan.');
  var slot = m.slotId ? dbCari_('PolaJadwal', m.slotId) : null;
  if (slot && slot.aktif && m.tanggal >= hariIni_()) {
    gagal_('Pertemuan ini berasal dari pola jadwal dan akan dibuat ulang otomatis. Gunakan "Batalkan" untuk meniadakannya.');
  }
  dbHapusBanyak_('Presensi', dbFilter_('Presensi', function (p) { return p.pertemuanId === m.id; }).map(function (p) { return p.id; }));
  dbHapus_('Pertemuan', m.id);
  // Sesi PTS yang dihapus: permintaannya kembali menunggu untuk dijadwalkan ulang.
  var pts = m.ptsId ? dbCari_('PTS', m.ptsId) : null;
  if (pts && pts.pertemuanId === m.id && pts.status === 'DIJADWALKAN') dbUbah_('PTS', pts.id, { status: 'MENUNGGU', pertemuanId: '', trainerId: '' });
  catatLog_(ctx.user, 'PERTEMUAN_HAPUS', m.tanggal + ' ' + m.mulai);
  return true;
}

function adminJadwalBuat_(ctx) {
  var p = ctx.payload;
  var hasil = jadwalSinkron_({
    mulai: p.mulai,
    minggu: p.minggu,
    rotasiUlang: vBool_(p.rotasiUlang),
    user: ctx.user,
  });
  catatLog_(ctx.user, vBool_(p.rotasiUlang) ? 'JADWAL_ROTASI_ULANG' : 'JADWAL_BUAT', hasil);
  return hasil;
}

// ---------------------------------------------------------------------------
// Pengaturan, otomasi, log
// ---------------------------------------------------------------------------

function adminPengaturan_() {
  var info = { spreadsheetUrl: '', folderUrl: '', appUrl: ALAMAT_TAMPILAN_ };
  try {
    info.spreadsheetUrl = dbSpreadsheet_().getUrl();
  } catch (e) {
    // abaikan
  }
  try {
    info.folderUrl = folderAplikasi_().getUrl();
  } catch (e) {
    // abaikan
  }
  return { pengaturan: pengaturanSemua_(), otomasi: statusOtomasi_(), info: info };
}

function adminPengaturanSimpan_(ctx) {
  var p = ctx.payload;
  pengaturanSimpan_({
    namaLembaga: vTeks_(p.namaLembaga, 'Nama lembaga', { wajib: true, maks: 100 }),
    mingguKeDepan: vAngka_(p.mingguKeDepan, 'Minggu ke depan', { wajib: true, bulat: true, min: 1, maks: 12 }),
    unitRotasi: vPilihan_(p.unitRotasi, ['MINGGUAN', 'PERTEMUAN'], 'Unit rotasi'),
    sinkronOtomatis: vBool_(p.sinkronOtomatis) ? 'TRUE' : 'FALSE',
    tandaiSelesaiOtomatis: vBool_(p.tandaiSelesaiOtomatis) ? 'TRUE' : 'FALSE',
    kkmDefault: vAngka_(p.kkmDefault, 'KKM', { wajib: true, min: 0, maks: 100 }),
    ekstensiDiblokir: (Array.isArray(p.ekstensiDiblokir) ? p.ekstensiDiblokir.join(',') : vTeks_(p.ekstensiDiblokir, 'Ekstensi diblokir', { maks: 300 }))
      .toLowerCase()
      .split(/[\s,;]+/)
      .map(function (x) { return x.replace(/^\./, ''); })
      .filter(function (x) { return /^[a-z0-9]{1,10}$/.test(x); })
      .join(','),
  });
  if (p.notifSimpanHari !== undefined) {
    pengaturanSimpan_({
      notifWaTrainer: vBool_(p.notifWaTrainer) ? 'TRUE' : 'FALSE',
      notifSimpanHari: vAngka_(p.notifSimpanHari, 'Lama penyimpanan notifikasi', { wajib: true, bulat: true, min: 7, maks: 365 }),
    });
  }
  if (p.ptsAktif !== undefined) {
    pengaturanSimpan_({
      ptsAktif: vBool_(p.ptsAktif) ? 'TRUE' : 'FALSE',
      ptsInfo: vTeks_(p.ptsInfo, 'Keterangan PTS', { maks: 1000 }),
    });
  }
  catatLog_(ctx.user, 'PENGATURAN', '');
  return pengaturanSemua_();
}

function adminOtomasiAtur_(ctx) {
  var p = ctx.payload;
  aturPemicu_('mingguan', vBool_(p.mingguan), vAngka_(p.hariMingguan, 'Hari', { bulat: true, min: 1, maks: 7, bawaan: 7 }), vAngka_(p.jamMingguan, 'Jam', { bulat: true, min: 0, maks: 23, bawaan: 20 }));
  aturPemicu_('harian', vBool_(p.harian), null, vAngka_(p.jamHarian, 'Jam', { bulat: true, min: 0, maks: 23, bawaan: 1 }));
  catatLog_(ctx.user, 'OTOMASI_ATUR', statusOtomasi_());
  return statusOtomasi_();
}

function adminOtomasiJalankan_(ctx) {
  var jenis = vPilihan_(ctx.payload.jenis, ['mingguan', 'harian'], 'Jenis otomasi');
  var hasil = jenis === 'mingguan' ? jalankanOtomasiMingguan_(ctx.user) : jalankanOtomasiHarian_(ctx.user);
  return hasil;
}

function adminLog_(ctx) {
  var batas = Math.min(500, Number(ctx.payload.batas) || 200);
  return dbSemua_('Log').slice(-batas).reverse();
}

// ===== 09_Otomasi.js =====
/**
 * Otomasi: membuat & merotasi jadwal pertemuan, pemeliharaan harian, dan pemicu (trigger) waktu.
 * Semua otomasi juga dapat dijalankan manual oleh admin dari aplikasi atau menu Spreadsheet.
 */

var PEMICU = { mingguan: 'otomasiMingguan', harian: 'otomasiHarian' };

/**
 * Pemicu berkala setiap 10 menit: pengingat les di aplikasi & HP, pengingat & antrean WhatsApp.
 * `lama` = nama pemicu sebelum v1.10 (hanya WhatsApp); bila masih ada, diganti otomatis.
 */
var PEMICU_BERKALA = { fungsi: 'otomasiPengingat', lama: 'otomasiWhatsApp', menit: 10, cache: 'pemicuBerkalaOk' };

/**
 * Pemicu tepat waktu (sekali jalan): agar pesan terjadwal & pengingat les datang pada waktunya tanpa menunggu putaran
 * 10 menit berikutnya, setiap putaran memasang satu pemicu untuk jatuh tempo berikutnya dalam `jendela` ke depan.
 * Google dapat menjalankan pemicu sedikit setelah waktunya, jadi pemicu dipasang `awal` lebih dini, lalu menunggu.
 * Lebih hemat daripada pemicu setiap menit (kuota waktu pemicu akun gratis 90 menit per hari).
 */
var PEMICU_TEPAT = { fungsi: 'otomasiTepatWaktu', prop: 'PEMICU_TEPAT', jendela: 25 * 60000, awal: 60000 };

/** Pemicu saat Spreadsheet diubah langsung (lihat otomasiPerubahan). */
var PEMICU_UBAH = 'otomasiPerubahan';

/** Jam (waktu lembaga) cache tabel dijaga siap pakai; di luar itu hampir tidak ada yang membuka LMS (hemat kuota pemicu). */
var JAM_HANGAT = { mulai: 5, selesai: 23 };

function jumlahSiswaPerKelas_() {
  var out = {};
  dbSemua_('Pengguna').forEach(function (u) {
    if (u.peran !== PERAN.SISWA || !u.aktif) return;
    (u.kelasIds || []).forEach(function (k) { out[k] = (out[k] || 0) + 1; });
  });
  return out;
}

/**
 * Buat pertemuan dari pola mingguan untuk N minggu ke depan dan pilih ruang secara bergiliran.
 * Pertemuan yang dikunci (diubah manual), dibatalkan, atau sudah berisi presensi tidak diubah.
 * Kelas yang jadwalnya berasal dari file (menu Unggah Jadwal) dilewati selama masa yang dicakup file itu.
 * @param {Object} opts {mulai?: 'YYYY-MM-DD', minggu?: number, rotasiUlang?: boolean, user?: Object}
 */
function jadwalSinkron_(opts) {
  opts = opts || {};
  dbPastikanModeTulis_();
  var set = pengaturanSemua_();
  var hari = hariIni_();
  var mulai = opts.mulai && logicIsDate_(opts.mulai) && opts.mulai > hari ? opts.mulai : hari;
  var minggu = opts.minggu ? Math.min(12, Math.max(1, Number(opts.minggu) || set.mingguKeDepan)) : set.mingguKeDepan;
  var sampai = logicAddDays_(mulai, minggu * 7 - 1);
  var jumlah = jumlahSiswaPerKelas_();
  var kelas = dbSemua_('Kelas').map(function (k) { return Object.assign(k, { jumlahSiswa: jumlah[k.id] || 0 }); });

  var rencana = logicPlanSchedule_({
    slots: dbSemua_('PolaJadwal'),
    classes: kelas,
    pengampu: dbSemua_('Pengampu'),
    rooms: dbSemua_('Ruang'),
    existing: dbSemua_('Pertemuan'),
    startDate: mulai,
    endDate: sampai,
    rotationUnit: set.unitRotasi,
    reassign: !!opts.rotasiUlang,
    covered: unggahCakupan_(),
  });

  var adaPresensi = {};
  dbSemua_('Presensi').forEach(function (p) { adaPresensi[p.pertemuanId] = true; });
  var hapus = rencana.remove.filter(function (m) { return !adaPresensi[m.id]; }).map(function (m) { return m.id; });
  var dihapus = {};
  hapus.forEach(function (id) { dihapus[id] = true; });
  var now = sekarangIso_();
  var oleh = opts.user ? opts.user.nama : 'Otomasi';

  dbHapusBanyak_('Pertemuan', hapus);
  dbUbahBanyak_(
    'Pertemuan',
    rencana.update
      .filter(function (u) { return !dihapus[u.id]; })
      .map(function (u) { return Object.assign(u, { diubah: now, diubahOleh: oleh }); }),
  );
  dbTambahBanyak_(
    'Pertemuan',
    rencana.create.map(function (m) { return Object.assign({ id: idBaru_('T'), jurnal: '' }, m, { diubah: now, diubahOleh: oleh }); }),
  );
  lengkapiTrainerKelas_();
  return {
    dari: mulai,
    sampai: sampai,
    dibuat: rencana.create.length,
    diperbarui: rencana.update.length,
    dihapus: hapus.length,
    tanpaRuang: rencana.unassigned.length,
  };
}

/**
 * Trainer yang dijadwalkan otomatis (dari pengampu mapel atau file jadwal) ditambahkan sebagai pengampu kelas,
 * agar dapat mengunggah materi & evaluasi untuk kelas itu. Tidak pernah menghapus trainer.
 */
function lengkapiTrainerKelas_() {
  var hari = hariIni_();
  var perKelas = {};
  dbFilter_('Pertemuan', function (m) {
    return (m.sumber === 'OTOMATIS' || m.sumber === 'UNGGAHAN') && m.tanggal >= hari && m.kelasId && m.trainerId && m.status !== 'BATAL';
  }).forEach(function (m) {
    (perKelas[m.kelasId] = perKelas[m.kelasId] || {})[m.trainerId] = true;
  });
  var ubah = [];
  dbSemua_('Kelas').forEach(function (k) {
    var ada = k.trainerIds || [];
    var baru = Object.keys(perKelas[k.id] || {}).filter(function (id) { return ada.indexOf(id) < 0; });
    if (baru.length) ubah.push({ id: k.id, trainerIds: ada.concat(baru) });
  });
  return dbUbahBanyak_('Kelas', ubah);
}

function sinkronJikaOtomatis_(user) {
  return pengaturanSemua_().sinkronOtomatis ? jadwalSinkron_({ user: user }) : null;
}

function tandaiPertemuanSelesai_() {
  var hari = hariIni_();
  return dbUbahBanyak_(
    'Pertemuan',
    dbFilter_('Pertemuan', function (m) { return m.tanggal < hari && m.status === 'TERJADWAL'; }).map(function (m) {
      return { id: m.id, status: 'SELESAI' };
    }),
  );
}

/**
 * Kuis yang waktunya sudah habis tetapi belum dikumpulkan akan dikumpulkan otomatis (kuis biasa: tanpa jawaban;
 * ujian CBT: dengan jawaban yang sudah tersimpan otomatis).
 */
function selesaikanKuisKedaluwarsa_() {
  var evaluasi = indeksBy_(dbSemua_('Evaluasi'));
  var now = Date.now();
  var ubah = [];
  var cbt = 0;
  dbFilter_('Jawaban', function (j) { return j.status === 'DIKERJAKAN'; }).forEach(function (j) {
    var ev = evaluasi[j.evaluasiId];
    if (!ev) return;
    var batas = batasWaktuKuis_(ev, j);
    if (!batas || now <= new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000) return;
    if (ev.cbt) {
      // Ujian CBT: jawaban yang tersimpan otomatis tetap dinilai.
      cbtMajukanWaktu_(ev, j, now);
      cbt++;
      return;
    }
    var n = nilaiKuis_(soalEvaluasi_(ev.id), Object.assign({}, j, { jawaban: {}, skorEsai: {}, nilaiManual: null }));
    ubah.push({ id: j.id, jawaban: {}, dikumpulkan: sekarangIso_(), terlambat: true, nilaiOtomatis: n.nilaiOtomatis, nilaiAkhir: n.nilaiAkhir, status: n.status });
  });
  return dbUbahBanyak_('Jawaban', ubah) + cbt;
}

function bersihkanSesi_() {
  var now = Date.now();
  return dbHapusBanyak_(
    'Sesi',
    dbFilter_('Sesi', function (s) { return !s.kedaluwarsa || new Date(s.kedaluwarsa).getTime() < now; }).map(function (s) { return s.token; }),
  );
}

function pangkasLog_() {
  var sh = dbSheet_('Log');
  var lebih = sh.getLastRow() - 1 - APP.MAKS_BARIS_LOG;
  if (lebih > 0) {
    sh.deleteRows(2, lebih);
    dbSelesaiTulis_('Log', true);
  }
  return Math.max(0, lebih);
}

function jalankanOtomasiMingguan_(user) {
  var hasil = jadwalSinkron_({ user: user });
  pengaturanSimpan_({ otomasiTerakhirMingguan: sekarangIso_() });
  catatLog_(user || null, 'OTOMASI_MINGGUAN', hasil);
  return hasil;
}

function jalankanOtomasiHarian_(user) {
  dbPastikanModeTulis_();
  var set = pengaturanSemua_();
  var hasil = {
    pertemuanSelesai: set.tandaiSelesaiOtomatis ? tandaiPertemuanSelesai_() : 0,
    kuisDitutup: selesaikanKuisKedaluwarsa_(),
    sesiDibersihkan: bersihkanSesi_(),
    logDipangkas: pangkasLog_(),
    riwayatWaDipangkas: waPangkasRiwayat_(),
    notifikasiDipangkas: notifPangkas_(),
    langgananPushDipangkas: pushPangkas_(),
  };
  pengaturanSimpan_({ otomasiTerakhirHarian: sekarangIso_() });
  catatLog_(user || null, 'OTOMASI_HARIAN', hasil);
  return hasil;
}

/** Dipanggil oleh pemicu waktu mingguan. */
function otomasiMingguan() {
  dbReset_();
  try {
    return denganKunci_(function () { return jalankanOtomasiMingguan_(null); });
  } finally {
    dbReset_();
  }
}

/** Dipanggil oleh pemicu waktu harian. */
function otomasiHarian() {
  dbReset_();
  try {
    return denganKunci_(function () { return jalankanOtomasiHarian_(null); });
  } finally {
    dbReset_();
  }
}

/**
 * Satu putaran otomasi berkala (pemicu 10 menit & pemicu tepat waktu): buat pengingat les di aplikasi yang jatuh tempo, kirim notifikasi
 * push (pengingat les baru & notifikasi terjadwal yang waktunya tiba), buat pengingat WhatsApp (bila aktif), lalu kirim
 * antrean WhatsApp. now dapat diisi untuk pengujian.
 */
function jalankanBerkala_(user, now) {
  var set = pengaturanSemua_();
  var aplikasi = [];
  var wa = [];
  // Pemeriksaan awal dengan data tembolok (tanpa kunci): kebanyakan putaran tidak punya pengingat yang jatuh
  // tempo, jadi pengguna lain tidak perlu menunggu kunci. Bila ada, diperiksa ulang dengan data segar di dalam kunci.
  var cekAplikasi = set.notif.pengingat.aktif && notifPengingatJatuhTempo_(set, now || Date.now()).due.length > 0;
  if (cekAplikasi || set.wa.aktif) {
    waDalamKunci_(function () {
      if (cekAplikasi) aplikasi = notifBuatPengingat_(set, now);
      if (set.wa.aktif) wa = waBuatPengingat_(set, now);
    });
  }
  // Notifikasi push: pengingat les yang baru dibuat, lalu notifikasi terjadwal yang waktunya sudah tiba.
  var push = [pushKirimAntrean_(), pushTerjadwal_(now || Date.now())];
  // Antrean WhatsApp hanya diperiksa bila gateway pernah diatur (hemat waktu bila WhatsApp tidak dipakai).
  var pakaiWa = set.wa.aktif || !!waToken_() || !!set.wa.urlKustom;
  var kirim = pakaiWa ? waProsesAntrean_({}) : { terkirim: 0, gagal: 0, rincian: [] };
  PropertiesService.getScriptProperties().setProperty(WA.PROP_TERAKHIR, sekarangIso_());
  var hasil = {
    pengingatAplikasi: aplikasi.length,
    penerimaPengingat: aplikasi.reduce(function (a, x) { return a + x.penerima; }, 0),
    pengingatDibuat: wa.length,
    terkirim: kirim.terkirim,
    gagal: kirim.gagal,
    pushTerkirim: push.reduce(function (a, x) { return a + (x ? x.terkirim : 0); }, 0),
    pushGagal: push.reduce(function (a, x) { return a + (x ? x.gagal : 0); }, 0),
  };
  if (aplikasi.length || wa.length || kirim.terkirim || kirim.gagal || hasil.pushTerkirim || hasil.pushGagal || user) {
    waDalamKunci_(function () { catatLog_(user || null, 'OTOMASI_BERKALA', hasil); });
  }
  hasil.rincian = kirim.rincian;
  return hasil;
}

/** Dipanggil pemicu waktu setiap 10 menit. */
function otomasiPengingat() {
  dbReset_();
  try {
    var hasil = jalankanBerkala_(null);
    aturPemicuTepat_(Date.now());
    var jam = Number(Utilities.formatDate(new Date(), zonaWaktu_(), 'HH'));
    if (jam >= JAM_HANGAT.mulai && jam < JAM_HANGAT.selesai) dbHangatkanCache_();
    return hasil;
  } finally {
    dbReset_();
  }
}

/** Dipanggil pemicu sekali jalan (PEMICU_TEPAT): tunggu sampai jatuh temponya tiba, lalu jalankan satu putaran. */
function otomasiTepatWaktu() {
  dbReset_();
  try {
    var sisa = (Number(PropertiesService.getScriptProperties().getProperty(PEMICU_TEPAT.prop)) || 0) - Date.now();
    if (sisa > 0 && sisa <= PEMICU_TEPAT.awal + 30000) Utilities.sleep(sisa + 200);
    var hasil = jalankanBerkala_(null);
    aturPemicuTepat_(Date.now(), true);
    return hasil;
  } finally {
    dbReset_();
  }
}

// ---------------------------------------------------------------------------
// Pemicu waktu (trigger)
// ---------------------------------------------------------------------------

/**
 * Pemicu berkala dibutuhkan bila pengingat les di aplikasi atau pengingat WhatsApp aktif, atau ada perangkat yang
 * berlangganan notifikasi push (notifikasi terjadwal dikirimi push oleh pemicu ini).
 */
function perluPemicuBerkala_(set) {
  set = set || pengaturanSemua_();
  return set.notif.pengingat.aktif || set.wa.aktif || pushAdaLangganan_();
}

/** Pemicu berkala yang terpasang (nama baru maupun lama); null bila izin belum diberikan. */
function pemicuBerkala_() {
  try {
    return ScriptApp.getProjectTriggers().filter(function (t) {
      var f = t.getHandlerFunction();
      return f === PEMICU_BERKALA.fungsi || f === PEMICU_BERKALA.lama;
    });
  } catch (e) {
    return null;
  }
}

function pemicuBerkalaAktif_() {
  var t = pemicuBerkala_();
  return !!t && t.length > 0;
}

/** Pasang (satu saja) atau lepas pemicu berkala 10 menit. */
function aturPemicuBerkala_(aktif) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === PEMICU_BERKALA.fungsi || f === PEMICU_BERKALA.lama) ScriptApp.deleteTrigger(t);
  });
  if (aktif) ScriptApp.newTrigger(PEMICU_BERKALA.fungsi).timeBased().everyMinutes(PEMICU_BERKALA.menit).create();
  try {
    CacheService.getScriptCache().remove(PEMICU_BERKALA.cache);
  } catch (e) {
    // abaikan
  }
}

/**
 * Pastikan pemicu berkala terpasang bila dibutuhkan, agar pengingat les langsung berjalan setelah kode diperbarui
 * tanpa langkah tambahan. Dipanggil saat admin membuka Beranda / Notifikasi → Pengingat les, dan oleh setup.
 * Tanpa `paksa`, diperiksa paling sering sekali per 30 menit. Tidak pernah melempar galat.
 */
function pastikanPemicuBerkala_(paksa) {
  try {
    var cache = CacheService.getScriptCache();
    if (!paksa && cache.get(PEMICU_BERKALA.cache)) return true;
    var ada = pemicuBerkala_();
    if (ada === null) return false;
    pastikanPemicuUbah_();
    var perlu = perluPemicuBerkala_();
    var rapi = ada.length === 1 && ada[0].getHandlerFunction() === PEMICU_BERKALA.fungsi;
    if (perlu && !rapi) aturPemicuBerkala_(true);
    cache.put(PEMICU_BERKALA.cache, '1', 1800);
    return perlu;
  } catch (e) {
    console.warn('Pemicu pengingat belum dapat dipasang: ' + (e && e.message ? e.message : e));
    return false;
  }
}

/**
 * Pemicu saat Spreadsheet berubah: perubahan manual (termasuk menghapus baris) langsung terbaca aplikasi. Bila tidak dapat
 * dipasang, perubahan seperti itu terbaca paling lambat 10 menit kemudian. Tidak pernah melempar galat.
 */
function pastikanPemicuUbah_() {
  try {
    var ada = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === PEMICU_UBAH; });
    if (!ada) ScriptApp.newTrigger(PEMICU_UBAH).forSpreadsheet(dbSpreadsheet_().getId()).onChange().create();
    return true;
  } catch (e) {
    console.warn('Pemicu perubahan Spreadsheet belum dapat dipasang: ' + (e && e.message ? e.message : e));
    return false;
  }
}

/** Jatuh tempo berikutnya (ms) sesudah now, paling jauh PEMICU_TEPAT.jendela: pesan terjadwal atau pengingat les. 0 = tidak ada. */
function tepatBerikut_(now) {
  var sampai = now + PEMICU_TEPAT.jendela;
  var set = pengaturanSemua_();
  var waktu = dbSemua_('Notifikasi').map(function (n) { return notifMs_(n.tampil); });
  if (set.notif.pengingat.aktif) waktu = waktu.concat(notifWaktuPengingat_(set, now, sampai));
  return waktu.reduce(function (a, t) { return t > now && t <= sampai && (!a || t < a) ? t : a; }, 0);
}

/**
 * Pasang pemicu sekali jalan untuk jatuh tempo berikutnya. terpakai = dipanggil oleh pemicu itu sendiri, yang lalu
 * dilepas. Hasil: jatuh tempo yang ditunggu (ms) atau 0. Tidak pernah melempar galat: bila gagal, pemicu 10 menit
 * tetap mengirimnya, hanya lebih lambat.
 */
function aturPemicuTepat_(now, terpakai) {
  try {
    var props = PropertiesService.getScriptProperties();
    var terpasang = Number(props.getProperty(PEMICU_TEPAT.prop)) || 0;
    var berikut = tepatBerikut_(now);
    if (!terpakai) {
      if (!terpasang && !berikut) return 0;
      if (terpasang > now && (!berikut || terpasang <= berikut)) return terpasang; // pemicu itu akan menghitung ulang
    }
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === PEMICU_TEPAT.fungsi) ScriptApp.deleteTrigger(t);
    });
    props.deleteProperty(PEMICU_TEPAT.prop);
    if (!berikut) return 0;
    ScriptApp.newTrigger(PEMICU_TEPAT.fungsi).timeBased().at(new Date(Math.max(now + 5000, berikut - PEMICU_TEPAT.awal))).create();
    props.setProperty(PEMICU_TEPAT.prop, String(berikut));
    return berikut;
  } catch (e) {
    console.warn('Pemicu tepat waktu belum dapat dipasang: ' + (e && e.message ? e.message : e));
    return 0;
  }
}

function statusOtomasi_() {
  var props = PropertiesService.getScriptProperties();
  var aktif = {};
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) { aktif[t.getHandlerFunction()] = true; });
  } catch (e) {
    // izin belum diberikan
  }
  var set = pengaturanSemua_();
  return {
    mingguan: !!aktif[PEMICU.mingguan],
    hariMingguan: Number(props.getProperty('OTOMASI_HARI') || 7),
    jamMingguan: Number(props.getProperty('OTOMASI_JAM') || 20),
    harian: !!aktif[PEMICU.harian],
    jamHarian: Number(props.getProperty('OTOMASI_JAM_HARIAN') || 1),
    terakhirMingguan: set.otomasiTerakhirMingguan,
    terakhirHarian: set.otomasiTerakhirHarian,
    berkala: !!(aktif[PEMICU_BERKALA.fungsi] || aktif[PEMICU_BERKALA.lama]),
    terakhirBerkala: props.getProperty(WA.PROP_TERAKHIR) || '',
    pengingat: set.notif.pengingat,
  };
}

function aturPemicu_(jenis, aktif, hari, jam) {
  var fungsi = PEMICU[jenis];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fungsi) ScriptApp.deleteTrigger(t);
  });
  var props = PropertiesService.getScriptProperties();
  if (jenis === 'mingguan') {
    props.setProperty('OTOMASI_HARI', String(hari));
    props.setProperty('OTOMASI_JAM', String(jam));
  } else {
    props.setProperty('OTOMASI_JAM_HARIAN', String(jam));
  }
  if (!aktif) return;
  var b = ScriptApp.newTrigger(fungsi).timeBased();
  if (jenis === 'mingguan') {
    var hariGoogle = [null, 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'][hari];
    b.onWeekDay(ScriptApp.WeekDay[hariGoogle]).atHour(jam).create();
  } else {
    b.everyDays(1).atHour(jam).create();
  }
}

// ===== 10_Main.js =====
/**
 * Titik masuk: API untuk tampilan (doPost), petunjuk alamat tampilan (doGet), penyiapan database (setup), menu & pemicu
 * sederhana Spreadsheet. Kode.gs hanya berisi server & database; seluruh tampilan LMS berada di GitHub Pages.
 */

/** Alamat tampilan LMS di GitHub Pages. Diisi tools/build.mjs dari pages/alamat-tampilan.txt. */
var ALAMAT_TAMPILAN_ = 'https://nuraeducation.github.io/lms/';

/** Alamat Apps Script yang dibuka langsung di browser: tunjukkan alamat tampilan LMS. */
function doGet() {
  var nama = APP.NAMA_DEFAULT;
  try {
    nama = pengaturanSemua_().namaLembaga;
  } catch (e) {
    // database belum disiapkan
  } finally {
    dbReset_();
  }
  var aman = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var alamat = aman(ALAMAT_TAMPILAN_);
  // Halaman Apps Script tidak boleh berpindah alamat sendiri: pengunjung yang mengetuk tautannya.
  var isi = alamat
    ? '<p>LMS kini dibuka dari alamat baru agar lebih cepat.</p>' +
      '<p><a class="tombol" href="' + alamat + '" target="_top">Buka Nura LMS</a></p>' +
      '<p>Username dan kata sandi tetap sama. Simpan alamat ini:<br><a href="' + alamat + '" target="_blank" rel="noopener">' + alamat + '</a></p>'
    : '<p>Server LMS aktif. Tampilannya dibuka dari GitHub Pages.</p>';
  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><style>' +
      'body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2b2a;background:#f3f7f6;text-align:center}' +
      'main{max-width:420px;margin:12vh auto 0;padding:32px 24px;background:#fff;border-radius:16px}' +
      'h1{font-size:22px;margin:0 0 8px}a{color:#0b6e63;word-break:break-word}small{color:#5b6b69}' +
      '.tombol{display:inline-block;padding:14px 28px;border-radius:10px;background:#0b6e63;color:#fff;font-weight:600;text-decoration:none}' +
      '</style></head><body><main><h1>' + aman(nama) + '</h1>' + isi + '<small>Server versi ' + aman(APP.VERSI) + '</small></main></body></html>'
  )
    .setTitle(nama + ' — LMS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * API untuk tampilan LMS (GitHub Pages & aplikasi HP).
 * Browser mengirim POST berisi JSON {action, token, payload, lalu?} dengan Content-Type text/plain (permintaan
 * "sederhana", tanpa preflight CORS). Sesi, peran, dan kunci tulis diperiksa oleh api(). ms = lama pengerjaannya di server.
 */
function doPost(e) {
  var mulai = Date.now();
  var hasil;
  var req = null;
  try {
    req = JSON.parse(e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '');
  } catch (err) {
    req = null;
  }
  if (!req || typeof req !== 'object' || Array.isArray(req) || typeof req.action !== 'string') {
    hasil = { ok: false, error: 'Permintaan tidak valid.' };
  } else {
    hasil = api({
      action: req.action,
      token: typeof req.token === 'string' ? req.token : '',
      payload: req.payload && typeof req.payload === 'object' ? req.payload : {},
      lalu: Array.isArray(req.lalu) ? req.lalu : null,
    });
  }
  hasil.ms = Date.now() - mulai;
  return ContentService.createTextOutput(JSON.stringify(hasil)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Fungsi publik di Apps Script dapat dipanggil dari halaman doGet lewat google.script.run.
 * Penjaga ini memastikan setup & menu hanya dijalankan oleh pemilik/editor Spreadsheet
 * (dari editor Apps Script atau menu Google Sheets), bukan oleh pengunjung web app.
 */
function pastikanPengelola_() {
  var email = '';
  try {
    email = Session.getActiveUser().getEmail();
  } catch (e) {
    email = '';
  }
  if (!email) throw new Error('Hanya dapat dijalankan oleh pemilik/editor dari editor Apps Script atau menu Google Sheets.');
  var pemilik = '';
  try {
    pemilik = Session.getEffectiveUser().getEmail();
  } catch (e) {
    pemilik = '';
  }
  if (email === pemilik) return;
  var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (id) {
    var file = DriveApp.getFileById(id);
    var editor = file.getEditors().map(function (u) { return u.getEmail(); });
    if (editor.indexOf(email) >= 0 || file.getOwner().getEmail() === email) return;
  }
  throw new Error('Akun ' + email + ' tidak berhak menjalankan fungsi ini.');
}

/**
 * Jalankan SEKALI dari editor Apps Script (pilih fungsi "setup" lalu klik Jalankan).
 * Membuat tab-tab database, folder Drive, pengaturan bawaan, dan akun admin pertama.
 * Aman dijalankan ulang untuk memperbaiki kolom/tab yang hilang.
 */
function setup() {
  pastikanPengelola_();
  dbReset_();
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty('DB_ID');
  if (id) {
    try {
      ss = SpreadsheetApp.openById(id);
    } catch (e) {
      ss = null;
    }
  }
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.create('Nura LMS - Database');
  props.setProperty('DB_ID', ss.getId());
  DB.ss = ss;

  Object.keys(SKEMA).forEach(function (tabel) {
    var sh = ss.getSheetByName(tabel) || ss.insertSheet(tabel);
    var kolom = SKEMA[tabel].kolom;
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
    var kosong = header.every(function (h) { return !h; });
    if (kosong) {
      sh.getRange(1, 1, 1, kolom.length).setValues([kolom]);
    } else {
      var kurang = kolom.filter(function (c) { return header.indexOf(c) < 0; });
      if (kurang.length) sh.getRange(1, header.length + 1, 1, kurang.length).setValues([kurang]);
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#e6f4f1');
  });
  ['Sheet1', 'Lembar1', 'Lembar 1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  DB.modeTulis = true;
  var ada = indeksBy_(dbSemua_('Pengaturan'), 'kunci');
  dbTambahBanyak_(
    'Pengaturan',
    Object.keys(PENGATURAN_DEFAULT)
      .filter(function (k) { return !ada[k]; })
      .map(function (k) { return { kunci: k, nilai: PENGATURAN_DEFAULT[k].nilai, keterangan: PENGATURAN_DEFAULT[k].ket }; }),
  );

  var folder = folderAplikasi_();
  ['Materi', 'Tugas Siswa', 'Lampiran Evaluasi', 'Jawaban Siswa', 'Ekspor'].forEach(function (n) { folderAplikasi_(n); });

  var pesan = ['Database: ' + ss.getUrl(), 'Folder file: ' + folder.getUrl()];
  var adaAdmin = dbFilter_('Pengguna', function (u) { return u.peran === PERAN.ADMIN; }).length > 0;
  if (!adaAdmin) {
    var sandi = buatAkunAdmin_();
    pesan.push('AKUN ADMIN DIBUAT → username: admin  |  kata sandi: ' + sandi + '  (wajib diganti saat login pertama)');
  } else {
    pesan.push('Akun admin sudah ada. Lupa kata sandinya? Gunakan menu Nura LMS → Atur ulang sandi admin.');
  }
  if (pastikanPemicuBerkala_(true)) pesan.push('Pengingat les otomatis aktif.');
  catatLog_(null, 'SETUP', 'Database disiapkan');
  dbReset_();
  var teks = pesan.join('\n');
  // Kata sandi admin hanya ditampilkan di log eksekusi / dialog Sheets, tidak dikembalikan ke pemanggil.
  console.log(teks);
  try {
    SpreadsheetApp.getUi().alert('Nura LMS siap', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // dijalankan dari editor (bukan dari Spreadsheet) — lihat log eksekusi
  }
}

/** Membuat akun admin "admin" dengan kata sandi sementara acak; mengembalikan kata sandi itu. */
function buatAkunAdmin_() {
  var admin = { id: idBaru_('U'), peran: PERAN.ADMIN, nama: 'Administrator', username: 'admin', telepon: '', kelasIds: [], aktif: true, dibuat: sekarangIso_(), loginTerakhir: '' };
  var sandi = aturSandiPengguna_(admin, '');
  dbTambah_('Pengguna', admin);
  return sandi;
}

/**
 * Lupa kata sandi admin: buat kata sandi sementara baru untuk akun "admin" (atau admin pertama bila tidak ada),
 * aktifkan kembali akunnya, akhiri sesi lamanya, dan hapus hitungan login gagal. Bila belum ada admin sama sekali,
 * akun "admin" dibuat. Hanya pemilik/editor Spreadsheet; kata sandi hanya tampil di dialog Sheets / log eksekusi.
 */
function menuSandiAdmin() {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = denganKunci_(function () {
      dbPastikanModeTulis_();
      var admin = dbFilter_('Pengguna', function (u) { return u.peran === PERAN.ADMIN; });
      var u =
        admin.filter(function (a) { return String(a.username).toLowerCase() === 'admin'; })[0] ||
        admin.filter(function (a) { return a.aktif; })[0] ||
        admin[0];
      var sandi;
      if (!u) {
        sandi = buatAkunAdmin_();
        u = { username: 'admin' };
      } else {
        sandi = aturSandiPengguna_(u, '');
        dbUbah_('Pengguna', u.id, { hashSandi: u.hashSandi, garam: u.garam, wajibGantiSandi: true, aktif: true });
        authAkhiriSesi_(u.id);
      }
      CacheService.getScriptCache().remove('gagal:' + String(u.username).toLowerCase());
      catatLog_(null, 'RESET_SANDI_ADMIN', u.username);
      return { username: u.username, sandi: sandi };
    });
  } finally {
    dbReset_();
  }
  var teks =
    'Username: ' + hasil.username + '\nKata sandi sementara: ' + hasil.sandi +
    '\n\nLogin dengan data ini, lalu Anda akan diminta membuat kata sandi baru. Sesi login lama akun ini telah diakhiri.';
  console.log('SANDI ADMIN DIATUR ULANG → ' + teks.replace(/\n+/g, '  |  '));
  try {
    SpreadsheetApp.getUi().alert('Kata sandi admin diatur ulang', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // dijalankan dari editor — lihat log eksekusi
  }
}

/** Menu khusus di Google Spreadsheet untuk penanganan manual. */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Nura LMS')
      .addItem('Siapkan / perbaiki database', 'setup')
      .addItem('Atur ulang sandi admin', 'menuSandiAdmin')
      .addSeparator()
      .addItem('Buat jadwal pertemuan sekarang', 'menuBuatJadwal')
      .addItem('Rotasi ulang ruang (jadwal mendatang)', 'menuRotasiUlang')
      .addItem('Jalankan pemeliharaan harian', 'menuPemeliharaan')
      .addItem('Kirim pengingat les & WhatsApp sekarang', 'menuWhatsApp')
      .addSeparator()
      .addItem('Tampilkan tautan aplikasi', 'menuTautan')
      .addItem('Cek versi server', 'cekVersi')
      .addToUi();
  } catch (e) {
    // bukan skrip terikat Spreadsheet
  }
}

/** Saat sel diubah langsung di Spreadsheet, cache tabel tersebut dibuang agar aplikasi langsung memakai data baru. */
function onEdit(e) {
  try {
    var nama = e.range.getSheet().getName();
    if (SKEMA[nama]) dbBumpVersi_(nama);
  } catch (err) {
    // cache tetap disegarkan sendiri dalam 10 menit
  }
}

/**
 * Pemicu "saat Spreadsheet berubah" (dipasang pastikanPemicuUbah_): menghapus, menyisipkan, atau mengurutkan baris secara
 * manual tidak dilaporkan onEdit, dan tidak diketahui tab mana yang berubah, jadi cache semua tabel dibuang.
 */
function otomasiPerubahan() {
  dbBumpVersi_(Object.keys(SKEMA));
}

function menuJalankan_(judul, fn) {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = denganKunci_(function () {
      dbPastikanModeTulis_();
      return fn();
    });
  } finally {
    dbReset_();
  }
  var teks = JSON.stringify(hasil, null, 2);
  try {
    SpreadsheetApp.getUi().alert(judul, teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(judul + ': ' + teks);
  }
  return hasil;
}

function menuBuatJadwal() {
  return menuJalankan_('Jadwal dibuat', function () {
    var h = jadwalSinkron_({});
    catatLog_(null, 'JADWAL_BUAT', h);
    return h;
  });
}

function menuRotasiUlang() {
  return menuJalankan_('Ruang dirotasi ulang', function () {
    var h = jadwalSinkron_({ rotasiUlang: true });
    catatLog_(null, 'JADWAL_ROTASI_ULANG', h);
    return h;
  });
}

function menuPemeliharaan() {
  return menuJalankan_('Pemeliharaan selesai', function () { return jalankanOtomasiHarian_(null); });
}

function menuWhatsApp() {
  pastikanPengelola_();
  dbReset_();
  var hasil;
  try {
    hasil = jalankanWhatsApp_(null);
  } finally {
    dbReset_();
  }
  delete hasil.rincian;
  var teks = JSON.stringify(hasil, null, 2);
  try {
    SpreadsheetApp.getUi().alert('Pengingat les & WhatsApp', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log('Pengingat les & WhatsApp: ' + teks);
  }
  return hasil;
}

/*
 * Versi kode di file ini. Sengaja ditulis terpisah dari APP.VERSI: bila proyek Apps Script masih berisi
 * kode LMS lama di file lain (mis. Code.gs), APP.VERSI ikut tertimpa versi lama, tetapi nilai ini tidak.
 */
var VERSI_KODE_INI_ = '1.17.0';

/** Alamat server (…/exec) yang dipakai GitHub Pages & aplikasi HP. Diisi tools/build.mjs dari pages/alamat-server.txt. */
var ALAMAT_SERVER_APLIKASI_ = 'https://script.google.com/macros/s/AKfycbwornzHI-1EanLkQzGuSaDnJfz1t64wJ98fh1HHd7uVCzyWTPNdjCQJ167vpGYmdHpl_w/exec';

/**
 * Versi yang dijalankan penerapan (aplikasi web) di alamat itu: menanyakan app.info seperti tampilan LMS.
 * @return {{versi: string}|{galat: string}}
 */
function versiPenerapan_(alamat) {
  try {
    var res = UrlFetchApp.fetch(alamat, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: 'app.info', token: '', payload: {} }),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    var kode = res.getResponseCode();
    if (kode !== 200) return { galat: 'HTTP ' + kode };
    var j = JSON.parse(res.getContentText());
    if (!j || !j.ok || !j.data || !j.data.versi) return { galat: 'jawaban server tidak dikenal' };
    return { versi: String(j.data.versi) };
  } catch (e) {
    return { galat: e && e.message ? e.message : String(e) };
  }
}

/**
 * Jalankan dari menu Spreadsheet Nura LMS → Cek versi server (atau editor: pilih fungsi "cekVersi" → Jalankan).
 * Memeriksa dua hal yang sering tertukar:
 *  1. kode yang TERSIMPAN di proyek ini (tidak tertimpa kode LMS lama di file lain), dan
 *  2. versi yang DITERAPKAN di alamat server yang dipakai GitHub Pages & aplikasi HP. Menyimpan kode tidak
 *     mengubah alamat /exec; alamat itu menjalankan versi yang terakhir diterapkan (Kelola penerapan → Versi baru).
 */
function cekVersi() {
  pastikanPengelola_();
  var berjalan = typeof APP !== 'undefined' && APP ? APP.VERSI : '?';
  var baris = [];
  if (berjalan !== VERSI_KODE_INI_) {
    baris.push('⚠️ MASALAH DITEMUKAN: kode yang berjalan versi ' + berjalan + ', padahal kode terbaru di proyek ini versi ' + VERSI_KODE_INI_ + '.');
    baris.push('Artinya masih ada kode LMS LAMA di file lain dalam proyek ini yang menimpa kode baru.');
    baris.push('Perbaikan: di daftar File (kiri), sisakan hanya Kode.gs. Hapus file .gs/.html lain (mis. Code.gs, Kode lama.gs, Index.html). Simpan, lalu terapkan versi baru.');
  } else {
    baris.push('1. Kode TERSIMPAN di proyek ini: versi ' + VERSI_KODE_INI_ + ' ✅ (tidak tertimpa kode lama).');
  }
  baris.push('');

  var alamat = /^https:\/\/script\.google\.com\/.+\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(ALAMAT_SERVER_APLIKASI_) ? ALAMAT_SERVER_APLIKASI_ : '';
  var diterapkan = '';
  if (alamat) {
    var ujung = '…' + /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(alamat)[1].slice(-8);
    var p = versiPenerapan_(alamat);
    diterapkan = p.versi || '';
    if (p.versi && p.versi === VERSI_KODE_INI_) {
      baris.push('2. Versi yang DITERAPKAN di alamat server aplikasi (ID penerapan berakhiran ' + ujung + '): ' + p.versi + ' ✅');
      baris.push('Server sudah diperbarui. Muat ulang LMS atau tutup lalu buka lagi aplikasi HP.');
    } else if (p.versi) {
      baris.push('2. Versi yang DITERAPKAN di alamat server aplikasi (ID penerapan berakhiran ' + ujung + '): ' + p.versi + ' ❌');
      baris.push('Kode ' + VERSI_KODE_INI_ + ' sudah TERSIMPAN, tetapi BELUM DITERAPKAN. Menyimpan kode saja tidak mengubah server.');
      baris.push('Perbaikan: Terapkan → Kelola penerapan → pilih penerapan yang ID penerapan-nya berakhiran ' + ujung + ' → ✏️ (Edit) → Versi: pilih "Versi baru" → Terapkan. Jangan pilih "Penerapan baru".');
      baris.push('Bila tidak ada penerapan berakhiran ' + ujung + ' di daftar, alamat itu milik proyek Apps Script lain: tulis "URL aplikasi web" penerapan proyek ini di file google-apps-script/pages/alamat-server.txt di GitHub.');
    } else {
      baris.push('2. Versi yang diterapkan di alamat server aplikasi (ID penerapan berakhiran ' + ujung + ') tidak dapat diperiksa: ' + p.galat + '.');
      baris.push('Pastikan penerapan itu berjenis Aplikasi web dengan akses "Siapa saja", lalu coba lagi.');
    }
  } else {
    baris.push('Bila LMS masih menyebut server versi lama, alamat server yang dipakai GitHub Pages menunjuk ke penerapan yang belum diperbarui atau ke PROYEK LAIN:');
    baris.push('1. Terapkan → Kelola penerapan: cocokkan "ID penerapan" dengan bagian setelah /s/ pada alamat server (lihat tombol "Cara memperbarui server" di LMS).');
    baris.push('2. Bila ada: klik ✏️ pada penerapan itu → Versi: Versi baru → Terapkan.');
    baris.push('3. Bila tidak ada: alamat itu milik proyek Apps Script lain. Tulis "URL aplikasi web" penerapan proyek ini di file google-apps-script/pages/alamat-server.txt di GitHub.');
  }
  baris.push('');
  baris.push('ID proyek Apps Script ini: ' + ScriptApp.getScriptId());
  try {
    var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
    if (id) baris.push('Database: ' + SpreadsheetApp.openById(id).getName());
  } catch (e) { /* abaikan */ }
  var teks = baris.join('\n');
  try {
    SpreadsheetApp.getUi().alert('Cek versi server Nura LMS', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(teks);
  }
  return { versiBerjalan: berjalan, versiKode: VERSI_KODE_INI_, cocok: berjalan === VERSI_KODE_INI_, versiDiterapkan: diterapkan, alamat: alamat };
}

function menuTautan() {
  pastikanPengelola_();
  var teks = ALAMAT_TAMPILAN_
    ? 'Tautan LMS untuk siswa, trainer, dan admin: ' + ALAMAT_TAMPILAN_
    : 'Tampilan LMS dibuka dari GitHub Pages. Alamatnya belum diisi di file pages/alamat-tampilan.txt.';
  try {
    SpreadsheetApp.getUi().alert('Nura LMS', teks, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(teks);
  }
  return teks;
}

// ===== 11_WhatsApp.js =====
/**
 * Pengingat jadwal tatap muka ke grup WhatsApp kelas.
 *
 * Alur otomatis (pemicu berkala otomasiPengingat setiap 10 menit, bersama pengingat les di aplikasi):
 *   1. cari pertemuan yang pengingatnya jatuh tempo (H-1 & hari-H) → masukkan ke antrean (tab PesanWA)
 *   2. kirim antrean lewat gateway WhatsApp → catat status TERKIRIM / GAGAL (dicoba ulang otomatis)
 * Kendali manual oleh admin: uji kirim, kirim pengingat/pesan sekarang, kirim ulang, batalkan, jeda per kelas.
 *
 * WhatsApp resmi (Cloud API) tidak melayani pengiriman ke grup, jadi dipakai gateway pihak ketiga:
 *   - FONNTE (fonnte.com): POST https://api.fonnte.com/send, header Authorization: <token>, field target & message
 *   - KUSTOM: webhook milik sendiri yang menerima JSON {target, message} (mis. gateway lain lewat n8n/Make)
 * Token gateway disimpan di Script Properties (tidak terlihat di Spreadsheet).
 */

var WA = {
  PEMICU: 'otomasiWhatsApp',
  MENIT_PEMICU: 10,
  MAKS_PERCOBAAN: 3,
  JEDA_ULANG_MENIT: 10,
  MAKS_PER_JALAN: 25,
  JEDA_KIRIM_MS: 1500,
  JENDELA_H1_JAM: 3,
  HARI_KABAR: 7,
  HARI_SIMPAN_RIWAYAT: 90,
  PROP_TOKEN: 'WA_TOKEN',
  PROP_TERAKHIR: 'WA_TERAKHIR',
};

var WA_PENANDA = {
  lembaga: 'Nama lembaga',
  kelas: 'Nama kelas',
  hari: 'Nama hari, mis. Senin',
  tanggal: 'Tanggal, mis. 7 Desember 2026',
  jam: 'Jam mulai–selesai',
  mulai: 'Jam mulai',
  selesai: 'Jam selesai',
  mapel: 'Mata pelajaran',
  ruang: 'Nama ruang',
  lokasi: 'Lokasi ruang',
  trainer: 'Nama trainer',
  catatan: 'Catatan pertemuan',
  daftar: 'Daftar semua pertemuan hari itu (pesan H-1)',
  perubahan: 'Uraian perubahan (pesan perubahan)',
};

function waToken_() {
  return PropertiesService.getScriptProperties().getProperty(WA.PROP_TOKEN) || '';
}

/** Tanggal & jam lokal lembaga -> milidetik. */
function waMs_(tanggal, jam) {
  return new Date(waktuLokalKeIso_(tanggal + 'T' + jam)).getTime();
}

/** Jalankan fn di dalam kunci dengan data yang dibaca ulang dari Sheets. */
function waDalamKunci_(fn) {
  return denganKunci_(function () {
    DB.cache = {};
    DB.modeTulis = true;
    return fn();
  });
}

// ---------------------------------------------------------------------------
// Gateway
// ---------------------------------------------------------------------------

/** Kirim satu pesan. Tidak melempar galat; hasil {ok, alasan, respons}. */
function waKirimKe_(tujuan, pesan, wa) {
  wa = wa || pengaturanSemua_().wa;
  var token = waToken_();
  var url;
  var opsi = { method: 'post', muteHttpExceptions: true, headers: {} };
  if (wa.penyedia === 'KUSTOM') {
    if (!/^https:\/\//i.test(wa.urlKustom)) return { ok: false, alasan: 'Alamat webhook kustom belum diisi (harus diawali https://).', respons: '' };
    url = wa.urlKustom;
    if (token) opsi.headers.Authorization = token;
    opsi.contentType = 'application/json';
    opsi.payload = JSON.stringify({ target: tujuan, message: pesan });
  } else {
    if (!token) return { ok: false, alasan: 'Token Fonnte belum diisi di menu WhatsApp.', respons: '' };
    url = 'https://api.fonnte.com/send';
    opsi.headers.Authorization = token;
    opsi.payload = { target: tujuan, message: pesan };
  }
  var res;
  try {
    res = UrlFetchApp.fetch(url, opsi);
  } catch (e) {
    return { ok: false, alasan: 'Gagal terhubung ke gateway: ' + (e && e.message ? e.message : e), respons: '' };
  }
  var kode = res.getResponseCode();
  var teks = String(res.getContentText() || '');
  var json = null;
  try {
    json = JSON.parse(teks);
  } catch (e) {
    json = null;
  }
  var statusJson = json && typeof json === 'object' ? json.status : undefined;
  var ok = kode >= 200 && kode < 300 && statusJson !== false && statusJson !== 'false';
  if (wa.penyedia === 'FONNTE') ok = ok && (statusJson === true || statusJson === 'true');
  var alasan = json && typeof json === 'object' ? json.reason || json.detail || json.message || json.error || '' : '';
  return { ok: ok, kode: kode, alasan: ok ? '' : String(alasan || 'HTTP ' + kode), respons: teks.slice(0, 500) };
}

/** Daftar grup WhatsApp dari perangkat yang terhubung di Fonnte. */
function waDaftarGrupFonnte_() {
  var token = waToken_();
  if (!token) gagal_('Isi token Fonnte terlebih dahulu.');
  var opsi = { method: 'post', muteHttpExceptions: true, headers: { Authorization: token } };
  try {
    UrlFetchApp.fetch('https://api.fonnte.com/fetch-group', opsi); // segarkan daftar grup di Fonnte
  } catch (e) {
    // tidak fatal: daftar lama tetap dapat dibaca
  }
  var res;
  try {
    res = UrlFetchApp.fetch('https://api.fonnte.com/get-whatsapp-group', opsi);
  } catch (e) {
    gagal_('Gagal terhubung ke Fonnte: ' + (e && e.message ? e.message : e));
  }
  var json = null;
  try {
    json = JSON.parse(res.getContentText());
  } catch (e) {
    json = null;
  }
  if (!json || json.status === false || !Array.isArray(json.data)) {
    gagal_('Daftar grup tidak dapat dibaca' + (json && (json.reason || json.detail) ? ': ' + (json.reason || json.detail) : '.') + ' Anda tetap dapat mengisi ID grup secara manual.');
  }
  return json.data
    .map(function (g) { return { id: String(g.id || g.jid || ''), nama: String(g.name || g.subject || g.nama || g.id || '') }; })
    .filter(function (g) { return g.id; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

// ---------------------------------------------------------------------------
// Isi pesan
// ---------------------------------------------------------------------------

function waDataPertemuan_(m, peta) {
  var ruang = peta.ruang[m.ruangId];
  return {
    kelas: namaDari_(peta.kelas, m.kelasId),
    hari: HARI[logicWeekday_(m.tanggal)],
    tanggal: logicTanggalPanjang_(m.tanggal),
    jam: m.mulai + '–' + m.selesai,
    mulai: m.mulai,
    selesai: m.selesai,
    mapel: m.mapel || '-',
    ruang: ruang ? ruang.nama : 'belum ditentukan',
    lokasi: ruang ? ruang.lokasi || '' : '',
    trainer: namaDari_(peta.pengguna, m.trainerId) || '-',
    catatan: m.catatan || '',
  };
}

function waBarisDaftar_(m, peta) {
  var d = waDataPertemuan_(m, peta);
  return '• *' + d.jam + '* — ' + d.mapel + '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '');
}

/** Pesan pengingat H-1 (semua pertemuan kelas pada tanggal itu) atau hari-H (satu pertemuan). */
function waPesanPengingat_(jenis, meetings, set, peta) {
  var list = meetings.slice().sort(urutPertemuan_);
  var d = waDataPertemuan_(list[0], peta);
  d.lembaga = set.namaLembaga;
  d.daftar = list.map(function (m) { return waBarisDaftar_(m, peta); }).join('\n');
  var templat = jenis === 'H1' ? set.wa.templatH1 || WA_TEMPLAT_DEFAULT.H1 : set.wa.templatHariH || WA_TEMPLAT_DEFAULT.HARI_H;
  return logicIsiTemplat_(templat, d);
}

/**
 * Pesan kabar perubahan jadwal.
 * jenis: UBAH (lama -> baru), BATAL, TAMBAH, AKTIFKAN (pembatalan dicabut).
 */
function waPesanPerubahan_(jenis, lama, baru, set, peta) {
  var acuan = baru || lama;
  var d = waDataPertemuan_(acuan, peta);
  var teks;
  if (jenis === 'BATAL') {
    teks = 'Pertemuan *' + d.hari + ', ' + d.tanggal + '* pukul ' + d.jam + ' (' + d.mapel + ') *DIBATALKAN*.' + (d.catatan ? '\nKeterangan: ' + d.catatan : '');
  } else if (jenis === 'TAMBAH') {
    teks = 'Ada pertemuan tambahan:\n' + '*' + d.hari + ', ' + d.tanggal + '* pukul *' + d.jam + '*\n📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + '\n📖 ' + d.mapel + (d.trainer !== '-' ? '\n👤 ' + d.trainer : '');
  } else if (jenis === 'AKTIFKAN') {
    teks = 'Pertemuan *' + d.hari + ', ' + d.tanggal + '* pukul ' + d.jam + ' (' + d.mapel + ') *tetap dilaksanakan*.\n📍 ' + d.ruang;
  } else {
    var l = waDataPertemuan_(lama, peta);
    teks = 'Pertemuan ' + d.mapel + ' yang semula *' + l.hari + ', ' + l.tanggal + ' pukul ' + l.jam + '* di ' + l.ruang +
      '\nberubah menjadi *' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '*\n📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? '\n👤 ' + d.trainer : '');
  }
  if (d.catatan && jenis !== 'BATAL') teks += '\nCatatan: ' + d.catatan;
  d.lembaga = set.namaLembaga;
  d.perubahan = teks;
  return logicIsiTemplat_(set.wa.templatPerubahan || WA_TEMPLAT_DEFAULT.PERUBAHAN, d);
}

/** Apakah perubahan pada pertemuan perlu dikabarkan ke siswa (waktu/ruang/trainer berubah). */
function waPerubahanPenting_(lama, baru) {
  return ['tanggal', 'mulai', 'selesai', 'ruangId', 'trainerId'].some(function (k) { return String(lama[k] || '') !== String(baru[k] || ''); });
}

/**
 * Masukkan kabar perubahan pertemuan ke antrean (dipanggil dari aksi admin yang sudah memegang kunci).
 * Mengembalikan id pesan, atau '' bila kelas belum punya grup.
 */
function waAntreKabar_(jenis, lama, baru, user) {
  var acuan = baru || lama;
  var kelas = dbCari_('Kelas', acuan.kelasId);
  if (!kelas || !kelas.waGrup) return '';
  var set = pengaturanSemua_();
  var pesan = waPesanPerubahan_(jenis, lama, baru, set, petaData_());
  return waAntre_({ jenis: 'PERUBAHAN', kelasId: kelas.id, pertemuanId: acuan.id, tujuan: kelas.waGrup, pesan: pesan, oleh: user ? user.nama : 'Otomasi' }).id;
}

// ---------------------------------------------------------------------------
// Antrean
// ---------------------------------------------------------------------------

function waAntreBanyak_(items) {
  var now = sekarangIso_();
  var rows = items.map(function (x) {
    return Object.assign({ id: idBaru_('W'), kunciUnik: '', pertemuanId: '', status: 'ANTRE', jadwalKirim: now, dikirim: '', percobaan: 0, respons: '', dibuat: now, oleh: 'Otomasi' }, x);
  });
  dbTambahBanyak_('PesanWA', rows);
  return rows;
}

function waAntre_(item) {
  return waAntreBanyak_([item])[0];
}

/** Buat pengingat yang jatuh tempo (panggil di dalam kunci). */
function waBuatPengingat_(set, now) {
  now = now || Date.now();
  var hari = Utilities.formatDate(new Date(now), zonaWaktu_(), 'yyyy-MM-dd');
  var sampai = logicAddDays_(hari, 2);
  var kandidat = dbFilter_('Pertemuan', function (m) { return m.tanggal >= hari && m.tanggal <= sampai; });
  if (!kandidat.length) return [];
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var sent = {};
  dbSemua_('PesanWA').forEach(function (r) { if (r.kunciUnik) sent[r.kunciUnik] = true; });
  var due = logicDueReminders_({
    meetings: kandidat,
    classes: kelas,
    now: now,
    toMs: waMs_,
    h1: { aktif: set.wa.h1Aktif, jam: set.wa.h1Jam },
    hariH: { aktif: set.wa.hariHAktif, menit: set.wa.hariHMenit },
    sent: sent,
    windowMs: WA.JENDELA_H1_JAM * 3600 * 1000,
  });
  if (!due.length) return [];
  var peta = petaData_();
  var byId = indeksBy_(kandidat);
  return waAntreBanyak_(
    due.map(function (x) {
      return {
        jenis: x.jenis,
        kunciUnik: x.kunciUnik,
        kelasId: x.kelasId,
        pertemuanId: x.pertemuanIds.join(','),
        tujuan: kelas[x.kelasId].waGrup,
        pesan: waPesanPengingat_(x.jenis, x.pertemuanIds.map(function (id) { return byId[id]; }), set, peta),
      };
    }),
  );
}

/** Pesan yang siap dikirim sekarang (antre, atau gagal dan sudah waktunya dicoba ulang). */
function waSiapKirim_(r, now) {
  var terakhir = r.dikirim ? new Date(r.dikirim).getTime() : 0;
  if (r.status === 'ANTRE') return !r.jadwalKirim || new Date(r.jadwalKirim).getTime() <= now;
  if (r.status === 'GAGAL') return (r.percobaan || 0) < WA.MAKS_PERCOBAAN && now - terakhir >= WA.JEDA_ULANG_MENIT * 60000;
  // MENGIRIM yang macet (eksekusi terhenti di tengah jalan) dicoba lagi setelah 15 menit.
  if (r.status === 'MENGIRIM') return now - terakhir >= 15 * 60000;
  return false;
}

/**
 * Kirim antrean: klaim baris di dalam kunci, kirim di luar kunci (agar pengguna lain tidak tertahan),
 * lalu catat hasilnya di dalam kunci. opts.ids = kirim pesan tertentu saja (dipicu admin).
 */
function waProsesAntrean_(opts) {
  opts = opts || {};
  var set = pengaturanSemua_();
  var now = Date.now();
  var klaim = waDalamKunci_(function () {
    var rows = dbFilter_('PesanWA', function (r) {
      if (opts.ids) return opts.ids.indexOf(r.id) >= 0 && ['ANTRE', 'GAGAL', 'MENGIRIM'].indexOf(r.status) >= 0;
      return waSiapKirim_(r, now);
    }).slice(0, opts.batas || WA.MAKS_PER_JALAN);
    var waktu = sekarangIso_();
    dbUbahBanyak_('PesanWA', rows.map(function (r) { return { id: r.id, status: 'MENGIRIM', dikirim: waktu }; }));
    return rows;
  });
  var hasil = klaim.map(function (r, i) {
    if (i > 0) Utilities.sleep(WA.JEDA_KIRIM_MS);
    return { r: r, h: waKirimKe_(r.tujuan, r.pesan, set.wa) };
  });
  if (hasil.length) {
    waDalamKunci_(function () {
      var waktu = sekarangIso_();
      dbUbahBanyak_(
        'PesanWA',
        hasil.map(function (x) {
          return {
            id: x.r.id,
            status: x.h.ok ? 'TERKIRIM' : 'GAGAL',
            dikirim: waktu,
            percobaan: (x.r.percobaan || 0) + 1,
            respons: (x.h.ok ? x.h.respons : x.h.alasan + (x.h.respons ? ' | ' + x.h.respons : '')).slice(0, 1000),
          };
        }),
      );
    });
  }
  return {
    terkirim: hasil.filter(function (x) { return x.h.ok; }).length,
    gagal: hasil.filter(function (x) { return !x.h.ok; }).length,
    rincian: hasil.map(function (x) { return { id: x.r.id, ok: x.h.ok, alasan: x.h.alasan }; }),
  };
}

/** Satu putaran otomasi berkala (pengingat les di aplikasi + WhatsApp). Lihat jalankanBerkala_. */
function jalankanWhatsApp_(user, now) {
  return jalankanBerkala_(user, now);
}

/** Nama pemicu lama (sebelum v1.10). Pemicu yang masih memakai nama ini tetap berjalan seperti otomasiPengingat. */
function otomasiWhatsApp() {
  return otomasiPengingat();
}

/** Hapus riwayat pesan lama (dipanggil pemeliharaan harian, di dalam kunci). */
function waPangkasRiwayat_() {
  var batas = Date.now() - WA.HARI_SIMPAN_RIWAYAT * 86400000;
  return dbHapusBanyak_(
    'PesanWA',
    dbFilter_('PesanWA', function (r) { return r.status !== 'ANTRE' && r.dibuat && new Date(r.dibuat).getTime() < batas; }).map(function (r) { return r.id; }),
  );
}

function waPemicuAktif_() {
  return pemicuBerkalaAktif_();
}

// ---------------------------------------------------------------------------
// Aksi admin
// ---------------------------------------------------------------------------

function adminWa_() {
  var set = pengaturanSemua_();
  var token = waToken_();
  var peta = petaData_();
  var jumlah = jumlahSiswaPerKelas_();
  var semua = dbSemua_('PesanWA');
  var seminggu = Date.now() - 7 * 86400000;
  return {
    pengaturan: set.wa,
    templatBawaan: WA_TEMPLAT_DEFAULT,
    penanda: WA_PENANDA,
    tokenTerpasang: !!token,
    tokenAkhir: token ? token.slice(-4) : '',
    pemicuAktif: waPemicuAktif_(),
    terakhir: PropertiesService.getScriptProperties().getProperty(WA.PROP_TERAKHIR) || '',
    kelas: dbSemua_('Kelas')
      .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
      .map(function (k) { return { id: k.id, nama: k.nama, aktif: k.aktif, waGrup: k.waGrup || '', waDijeda: !!k.waDijeda, jumlahSiswa: jumlah[k.id] || 0 }; }),
    ringkasan: {
      antre: semua.filter(function (r) { return r.status === 'ANTRE' || r.status === 'MENGIRIM'; }).length,
      gagal: semua.filter(function (r) { return r.status === 'GAGAL'; }).length,
      terkirim7: semua.filter(function (r) { return r.status === 'TERKIRIM' && r.dikirim && new Date(r.dikirim).getTime() >= seminggu; }).length,
    },
    pesan: semua
      .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
      .slice(0, 150)
      .map(function (r) { return Object.assign(r, { kelasNama: r.jenis === 'PTS' ? 'Pribadi (PTS)' : namaDari_(peta.kelas, r.kelasId) }); }),
  };
}

function adminWaSimpan_(ctx) {
  var p = ctx.payload;
  var penyedia = vPilihan_(p.penyedia || 'FONNTE', ['FONNTE', 'KUSTOM'], 'Penyedia');
  var url = vTeks_(p.urlKustom, 'Alamat webhook', { maks: 500 });
  if (penyedia === 'KUSTOM' && !/^https:\/\//i.test(url)) gagal_('Alamat webhook kustom harus diawali https://');
  var props = PropertiesService.getScriptProperties();
  var tokenBaru = vTeks_(p.token, 'Token', { maks: 500 });
  if (vBool_(p.hapusToken)) props.deleteProperty(WA.PROP_TOKEN);
  else if (tokenBaru) props.setProperty(WA.PROP_TOKEN, tokenBaru);
  var aktif = vBool_(p.aktif);
  if (aktif && penyedia === 'FONNTE' && !waToken_()) gagal_('Isi token Fonnte sebelum mengaktifkan pengingat otomatis.');
  var templat = function (v, label) {
    var s = vTeks_(v, label, { maks: 3000 });
    return s.replace(/\r\n/g, '\n');
  };
  pengaturanSimpan_({
    waAktif: aktif ? 'TRUE' : 'FALSE',
    waPenyedia: penyedia,
    waUrlKustom: url,
    waH1Aktif: vBool_(p.h1Aktif) ? 'TRUE' : 'FALSE',
    waH1Jam: vJam_(p.h1Jam || '19:00', 'Jam pengingat H-1', true),
    waHariHAktif: vBool_(p.hariHAktif) ? 'TRUE' : 'FALSE',
    waHariHMenit: vAngka_(p.hariHMenit, 'Menit sebelum mulai', { wajib: true, bulat: true, min: 15, maks: 720 }),
    waKabarPerubahan: vBool_(p.kabarPerubahan) ? 'TRUE' : 'FALSE',
    waTemplateH1: templat(p.templatH1, 'Templat H-1'),
    waTemplateHariH: templat(p.templatHariH, 'Templat hari-H'),
    waTemplatePerubahan: templat(p.templatPerubahan, 'Templat perubahan'),
  });
  aturPemicuBerkala_(perluPemicuBerkala_());
  catatLog_(ctx.user, 'WA_PENGATURAN', { aktif: aktif, penyedia: penyedia });
  return adminWa_();
}

function adminWaKelas_(ctx) {
  var p = ctx.payload;
  var k = dbCari_('Kelas', p.kelasId);
  if (!k) gagal_('Kelas tidak ditemukan.');
  var mentah = vTeks_(p.waGrup, 'ID grup WhatsApp', { maks: 120 });
  var tujuan = logicNormalWaTujuan_(mentah);
  if (mentah && !tujuan) gagal_('ID grup WhatsApp tidak valid. Contoh: 120363012345678901@g.us');
  dbUbah_('Kelas', k.id, { waGrup: tujuan, waDijeda: vBool_(p.waDijeda) });
  catatLog_(ctx.user, 'WA_KELAS', k.nama + ': ' + (tujuan || '(kosong)') + (vBool_(p.waDijeda) ? ' (dijeda)' : ''));
  return { waGrup: tujuan };
}

function adminWaGrup_(ctx) {
  if (pengaturanSemua_().wa.penyedia !== 'FONNTE') gagal_('Daftar grup hanya tersedia untuk penyedia Fonnte. Isi ID grup secara manual.');
  return waDaftarGrupFonnte_();
}

/** Uji kirim ke satu tujuan; tercatat di riwayat. */
function adminWaTes_(ctx) {
  var p = ctx.payload;
  var tujuan = logicNormalWaTujuan_(p.tujuan);
  if (!tujuan) gagal_('Isi nomor WhatsApp atau ID grup tujuan yang valid.');
  var set = pengaturanSemua_();
  var pesan = vTeks_(p.pesan, 'Pesan', { maks: 3000 }) || '✅ Uji coba pengingat jadwal dari ' + set.namaLembaga + '. Jika pesan ini masuk, koneksi WhatsApp sudah benar.';
  var h = waKirimKe_(tujuan, pesan, set.wa);
  waDalamKunci_(function () {
    var waktu = sekarangIso_();
    waAntre_({ jenis: 'TES', kelasId: vTeks_(p.kelasId, 'Kelas', { maks: 40 }), tujuan: tujuan, pesan: pesan, status: h.ok ? 'TERKIRIM' : 'GAGAL', dikirim: waktu, percobaan: 1, respons: (h.ok ? h.respons : h.alasan).slice(0, 1000), oleh: ctx.user.nama });
    catatLog_(ctx.user, 'WA_TES', tujuan + ': ' + (h.ok ? 'terkirim' : h.alasan));
  });
  return h;
}

/** Pratinjau pesan: pengingat untuk pertemuan tertentu, atau templat dengan contoh pertemuan. */
function adminWaPratinjau_(ctx) {
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var jenis = vPilihan_(p.jenis || 'H1', ['H1', 'HARI_H', 'PERUBAHAN'], 'Jenis pesan');
  if (p.templat !== undefined) {
    var k = 'templat' + { H1: 'H1', HARI_H: 'HariH', PERUBAHAN: 'Perubahan' }[jenis];
    set.wa[k] = vTeks_(p.templat, 'Templat', { maks: 3000 });
  }
  var peta = petaData_();
  var m = p.pertemuanId ? dbCari_('Pertemuan', p.pertemuanId) : null;
  if (p.pertemuanId && !m) gagal_('Pertemuan tidak ditemukan.');
  if (!m) {
    var hari = hariIni_();
    m = dbFilter_('Pertemuan', function (x) { return x.tanggal >= hari && x.status === 'TERJADWAL'; }).sort(urutPertemuan_)[0];
  }
  if (!m) {
    m = { id: 'contoh', kelasId: '', tanggal: logicAddDays_(hariIni_(), 1), mulai: '15:30', selesai: '17:00', mapel: 'Matematika', ruangId: '', trainerId: '', catatan: '' };
    peta.kelas[''] = { nama: 'Kelas Contoh' };
  }
  var semuaHari = jenis === 'H1' && m.id !== 'contoh'
    ? dbFilter_('Pertemuan', function (x) { return x.kelasId === m.kelasId && x.tanggal === m.tanggal && x.status === 'TERJADWAL'; })
    : [m];
  if (!semuaHari.length) semuaHari = [m];
  var pesan = jenis === 'PERUBAHAN'
    ? waPesanPerubahan_('UBAH', m, Object.assign({}, m, { mulai: m.mulai === '16:00' ? '16:30' : '16:00' }), set, peta)
    : waPesanPengingat_(jenis, semuaHari, set, peta);
  var kelas = peta.kelas[m.kelasId];
  return { pesan: pesan, tujuan: kelas && kelas.waGrup ? kelas.waGrup : '', kelasNama: kelas ? kelas.nama : '' };
}

/**
 * Kirim sekarang:
 *  - {pertemuanId, jenis: 'H1'|'HARI_H', pesan?} pengingat satu pertemuan ke grup kelasnya
 *  - {kelasIds: [...], pesan} pengumuman bebas ke grup beberapa kelas
 */
function adminWaKirim_(ctx) {
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var ids = waDalamKunci_(function () {
    var peta = petaData_();
    if (p.pertemuanId) {
      var m = dbCari_('Pertemuan', p.pertemuanId);
      if (!m) gagal_('Pertemuan tidak ditemukan.');
      var k = peta.kelas[m.kelasId];
      if (!k || !k.waGrup) gagal_('Kelas ' + (k ? k.nama : '') + ' belum memiliki ID grup WhatsApp. Atur di menu WhatsApp.');
      var jenis = vPilihan_(p.jenis || 'H1', ['H1', 'HARI_H'], 'Jenis pengingat');
      var pesan = vTeks_(p.pesan, 'Pesan', { maks: 3000 }) || waPesanPengingat_(jenis, [m], set, peta);
      var id = waAntre_({ jenis: 'MANUAL', kelasId: k.id, pertemuanId: m.id, tujuan: k.waGrup, pesan: pesan, oleh: ctx.user.nama }).id;
      catatLog_(ctx.user, 'WA_KIRIM', k.nama + ' — pengingat ' + m.tanggal + ' ' + m.mulai);
      return [id];
    }
    var teks = vTeks_(p.pesan, 'Pesan', { wajib: true, maks: 3000 });
    var kelas = unik_(p.kelasIds || []).map(function (id) { return peta.kelas[id]; }).filter(Boolean);
    if (!kelas.length) gagal_('Pilih minimal satu kelas.');
    var tanpaGrup = kelas.filter(function (k) { return !k.waGrup; });
    if (tanpaGrup.length) gagal_('Kelas berikut belum memiliki ID grup: ' + tanpaGrup.map(function (k) { return k.nama; }).join(', ') + '.');
    var rows = waAntreBanyak_(kelas.map(function (k) {
      return { jenis: 'MANUAL', kelasId: k.id, tujuan: k.waGrup, pesan: logicIsiTemplat_(teks, { lembaga: set.namaLembaga, kelas: k.nama }), oleh: ctx.user.nama };
    }));
    catatLog_(ctx.user, 'WA_KIRIM', kelas.map(function (k) { return k.nama; }).join(', '));
    return rows.map(function (r) { return r.id; });
  });
  return waProsesAntrean_({ ids: ids });
}

/** Kirim (ulang) pesan tertentu sekarang. */
function adminWaProses_(ctx) {
  var ids = (ctx.payload.ids || []).map(String).slice(0, 50);
  if (!ids.length) gagal_('Tidak ada pesan yang dipilih.');
  waDalamKunci_(function () {
    dbUbahBanyak_(
      'PesanWA',
      dbFilter_('PesanWA', function (r) { return ids.indexOf(r.id) >= 0 && (r.status === 'BATAL' || r.status === 'GAGAL'); }).map(function (r) {
        return { id: r.id, status: 'ANTRE', percobaan: 0 };
      }),
    );
  });
  return waProsesAntrean_({ ids: ids });
}

function adminWaBatal_(ctx) {
  var r = dbCari_('PesanWA', ctx.payload.id);
  if (!r) gagal_('Pesan tidak ditemukan.');
  if (r.status === 'TERKIRIM') gagal_('Pesan sudah terkirim.');
  dbUbah_('PesanWA', r.id, { status: 'BATAL' });
  catatLog_(ctx.user, 'WA_BATAL', r.jenis + ' ' + r.tujuan);
  return true;
}

function adminWaJalankan_(ctx) {
  return jalankanWhatsApp_(ctx.user);
}

// ===== 12_DataAwal.js =====
/**
 * Data awal Nura Education: trainer, ruang (prioritas & cadangan), dan pengampu mata pelajaran.
 * Dijalankan admin dari menu Pengaturan. Aman dijalankan berulang: data yang sudah ada tidak digandakan.
 */

var DATA_AWAL_NURA = {
  // Ruang utama dipakai bergiliran; Ruang 2 hanya bila ada 4 kelas bersamaan.
  ruang: [
    { nama: 'Ruang 1', urutan: 1, cadangan: false },
    { nama: 'Ruang 4', urutan: 2, cadangan: false },
    { nama: 'Teras Cafe', urutan: 3, cadangan: false },
    { nama: 'Ruang 2', urutan: 4, cadangan: true },
  ],
  // [mapel, jenjang] — jenjang kosong = semua jenjang
  trainer: [
    { nama: 'Mr. Miswar', username: 'miswar', mapel: [['Fisika', '']] },
    { nama: 'Mr. Asmar', username: 'asmar', mapel: [['Matematika', '']] },
    { nama: 'Ms. Wahyuni', username: 'wahyuni', mapel: [['Kimia', '']] },
    { nama: 'Mr. Yoga', username: 'yoga', mapel: [['Bahasa Inggris', 'Kelas X'], ['Bahasa Inggris', 'Kelas XI']] },
    { nama: 'Riana', username: 'riana', mapel: [['Bahasa Inggris', 'Kelas XII']] },
    { nama: 'Ms. Novita', username: 'novita', mapel: [['Biologi', '']] },
    { nama: 'Ms. Meylissa', username: 'meylissa', mapel: [['Bahasa Indonesia', '']] },
  ],
};

/** Nama tanpa sapaan (Mr./Ms./Bu/Pak) untuk mencocokkan akun yang sudah dibuat manual. */
function namaInti_(nama) {
  return logicNormTeks_(nama).replace(/^(mr|mrs|ms|miss|bu|ibu|pak|bapak)\.?\s+/, '').replace(/,.*$/, '').trim();
}

function adminDataAwalNura_(ctx) {
  var hasil = { ruangDibuat: [], ruangDiperbarui: [], trainerDibuat: [], trainerAda: [], pengampuDibuat: 0 };

  // 1) Ruang
  var ruangAda = {};
  dbSemua_('Ruang').forEach(function (r) { ruangAda[logicNormTeks_(r.nama)] = r; });
  DATA_AWAL_NURA.ruang.forEach(function (d) {
    var r = ruangAda[logicNormTeks_(d.nama)];
    if (!r) {
      dbTambah_('Ruang', { id: idBaru_('R'), nama: d.nama, kapasitas: '', lokasi: '', urutan: d.urutan, aktif: true, cadangan: d.cadangan });
      hasil.ruangDibuat.push(d.nama);
    } else if (!!r.cadangan !== d.cadangan) {
      dbUbah_('Ruang', r.id, { cadangan: d.cadangan });
      hasil.ruangDiperbarui.push(d.nama);
    }
  });

  // 2) Trainer (dicocokkan dengan username atau nama yang sudah ada)
  var pengguna = dbSemua_('Pengguna');
  var idTrainer = {};
  DATA_AWAL_NURA.trainer.forEach(function (d) {
    var ada = pengguna.filter(function (u) {
      return u.peran !== PERAN.SISWA && (u.username === d.username || namaInti_(u.nama) === namaInti_(d.nama));
    })[0];
    if (ada) {
      idTrainer[d.username] = ada.id;
      hasil.trainerAda.push(ada.nama);
      return;
    }
    if (cariPenggunaByUsername_(d.username)) gagal_('Username "' + d.username + '" sudah dipakai akun siswa. Ubah username tersebut terlebih dahulu.');
    var baru = { id: idBaru_('U'), peran: PERAN.TRAINER, nama: d.nama, username: d.username, telepon: '', kelasIds: [], aktif: true, dibuat: sekarangIso_(), loginTerakhir: '' };
    var sandi = aturSandiPengguna_(baru, '');
    dbTambah_('Pengguna', baru);
    pengguna.push(baru);
    idTrainer[d.username] = baru.id;
    hasil.trainerDibuat.push({ nama: d.nama, username: d.username, sandi: sandi });
  });

  // 3) Pengampu mata pelajaran
  var pengampuAda = {};
  dbSemua_('Pengampu').forEach(function (x) { pengampuAda[logicNormTeks_(x.mapel) + '|' + logicNormJenjang_(x.jenjang)] = true; });
  var tambah = [];
  DATA_AWAL_NURA.trainer.forEach(function (d) {
    d.mapel.forEach(function (mj) {
      var kunci = logicNormTeks_(mj[0]) + '|' + logicNormJenjang_(mj[1]);
      if (pengampuAda[kunci]) return;
      pengampuAda[kunci] = true;
      tambah.push({ id: idBaru_('G'), mapel: mj[0], jenjang: mj[1], trainerId: idTrainer[d.username] });
    });
  });
  dbTambahBanyak_('Pengampu', tambah);
  hasil.pengampuDibuat = tambah.length;

  catatLog_(ctx.user, 'DATA_AWAL_NURA', {
    ruang: hasil.ruangDibuat.length,
    trainer: hasil.trainerDibuat.map(function (t) { return t.username; }),
    pengampu: hasil.pengampuDibuat,
  });
  hasil.sinkron = sinkronJikaOtomatis_(ctx.user);
  return hasil;
}

// ===== 13_Pts.js =====
/**
 * PTS (Private Tutoring Session): siswa mengajukan sesi privat, admin menjadwalkan trainer, waktu,
 * dan ruang (atau menolak). Sesi terjadwal menjadi pertemuan berjenis PTS yang tampil di jadwal siswa
 * & trainer, ikut diperhitungkan dalam rotasi/bentrok ruang, dan presensinya diisi trainer.
 */

var PTS = {
  DURASI: [60, 90, 120],
  MAKS_MENUNGGU: 3, // permintaan aktif per siswa
  HARI_MAKS: 60, // usulan tanggal paling jauh
};

/** Status yang ditampilkan: mengikuti status pertemuannya bila sudah dijadwalkan. */
function ptsStatusEfektif_(x, m) {
  if (x.status !== 'DIJADWALKAN') return x.status;
  if (!m) return 'MENUNGGU';
  if (m.status === 'SELESAI') return 'SELESAI';
  if (m.status === 'BATAL') return 'DIBATALKAN';
  return 'DIJADWALKAN';
}

function ptsFormat_(x, peta, pertemuan) {
  var m = x.pertemuanId ? pertemuan[x.pertemuanId] : null;
  var siswa = peta.pengguna[x.siswaId] || {};
  return Object.assign({}, x, {
    status: ptsStatusEfektif_(x, m),
    siswaNama: siswa.nama || '(siswa dihapus)',
    siswaUsername: siswa.username || '',
    adaTelepon: !!logicNormalWaTujuan_(siswa.telepon || ''),
    kelasNama: (siswa.kelasIds || []).map(function (id) { return namaDari_(peta.kelas, id); }).filter(Boolean),
    trainerNama: namaDari_(peta.pengguna, m ? m.trainerId : x.trainerId),
    pertemuan: m ? formatPertemuan_(m, peta) : null,
  });
}

/** Jenjang siswa (dari kelas aktif pertamanya) untuk mencari pengampu. */
function jenjangSiswa_(siswa, peta) {
  var k = (siswa.kelasIds || []).map(function (id) { return peta.kelas[id]; }).filter(function (k) { return k && k.aktif && k.jenjang; })[0];
  return k ? k.jenjang : '';
}

function daftarMapelPts_() {
  var dariPengampu = dbSemua_('Pengampu').map(function (x) { return x.mapel; });
  var lihat = {};
  return MAPEL_REGULER.concat(dariPengampu).filter(function (m) {
    var k = logicNormTeks_(m);
    if (!k || lihat[k]) return false;
    lihat[k] = true;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Siswa
// ---------------------------------------------------------------------------

function siswaPts_(ctx) {
  var set = pengaturanSemua_();
  var peta = petaData_();
  var pertemuan = indeksBy_(dbSemua_('Pertemuan'));
  return {
    aktif: set.pts.aktif,
    info: set.pts.info,
    durasi: PTS.DURASI,
    mapel: daftarMapelPts_(),
    adaTelepon: !!logicNormalWaTujuan_(ctx.user.telepon || ''),
    daftar: dbFilter_('PTS', function (x) { return x.siswaId === ctx.user.id; })
      .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
      .map(function (x) { return ptsFormat_(x, peta, pertemuan); }),
  };
}

function siswaPtsAjukan_(ctx) {
  var p = ctx.payload;
  var set = pengaturanSemua_();
  if (!set.pts.aktif) gagal_('Permintaan PTS sedang ditutup. Hubungi admin.');
  var besok = logicAddDays_(hariIni_(), 1);
  var data = {
    mapel: vTeks_(p.mapel, 'Mata pelajaran', { wajib: true, maks: 80 }),
    topik: vTeks_(p.topik, 'Topik / materi', { wajib: true, maks: 1000 }),
    tanggal: vTanggal_(p.tanggal, 'Tanggal usulan', true),
    mulai: vJam_(p.mulai, 'Jam usulan', true),
    durasi: Number(p.durasi) || 90,
    alternatif: vTeks_(p.alternatif, 'Waktu alternatif', { maks: 300 }),
  };
  if (PTS.DURASI.indexOf(data.durasi) < 0) gagal_('Durasi tidak valid.');
  if (data.tanggal < besok) gagal_('Tanggal usulan paling cepat besok.');
  if (data.tanggal > logicAddDays_(hariIni_(), PTS.HARI_MAKS)) gagal_('Tanggal usulan paling lambat ' + PTS.HARI_MAKS + ' hari ke depan.');
  var aktif = dbFilter_('PTS', function (x) { return x.siswaId === ctx.user.id && x.status === 'MENUNGGU'; }).length;
  if (aktif >= PTS.MAKS_MENUNGGU) gagal_('Anda masih memiliki ' + aktif + ' permintaan yang menunggu. Tunggu konfirmasi admin terlebih dahulu.');
  var baris = Object.assign({ id: idBaru_('Q'), siswaId: ctx.user.id, status: 'MENUNGGU', trainerId: '', pertemuanId: '', alasan: '', dibuat: sekarangIso_(), diproses: '', diprosesOleh: '' }, data);
  dbTambah_('PTS', baris);
  catatLog_(ctx.user, 'PTS_AJUKAN', data.mapel + ' ' + data.tanggal + ' ' + data.mulai);
  notifBuat_({
    jenis: 'PTS',
    judul: 'Permintaan PTS baru — ' + ctx.user.nama,
    pesan: data.mapel + ' · usulan ' + HARI[logicWeekday_(data.tanggal)] + ', ' + logicTanggalPanjang_(data.tanggal) + ' pukul ' + data.mulai + ' (' + data.durasi + ' menit)\nTopik: ' + data.topik,
    sasaran: 'PERAN',
    sasaranIds: [PERAN.ADMIN],
    tautan: 'pts',
  }, ctx.user);
  return { id: baris.id };
}

function siswaPtsBatal_(ctx) {
  var x = dbCari_('PTS', ctx.payload.id);
  if (!x || x.siswaId !== ctx.user.id) gagal_('Permintaan PTS tidak ditemukan.');
  var m = x.pertemuanId ? dbCari_('Pertemuan', x.pertemuanId) : null;
  var status = ptsStatusEfektif_(x, m);
  if (status !== 'MENUNGGU' && status !== 'DIJADWALKAN') gagal_('Permintaan ini tidak dapat dibatalkan lagi.');
  if (m && status === 'DIJADWALKAN') {
    var mulai = logicDateMs_(m.tanggal) + logicTimeToMin_(m.mulai) * 60000;
    var sekarang = logicDateMs_(hariIni_()) + logicTimeToMin_(Utilities.formatDate(new Date(), zonaWaktu_(), 'HH:mm')) * 60000;
    if (mulai <= sekarang) gagal_('Sesi yang sudah dimulai tidak dapat dibatalkan.');
    dbUbah_('Pertemuan', m.id, { status: 'BATAL', catatan: 'Dibatalkan siswa', diubah: sekarangIso_(), diubahOleh: ctx.user.nama });
  }
  dbUbah_('PTS', x.id, { status: 'DIBATALKAN', alasan: 'Dibatalkan oleh siswa', diproses: sekarangIso_(), diprosesOleh: ctx.user.nama });
  catatLog_(ctx.user, 'PTS_BATAL', x.mapel + ' ' + x.tanggal);
  return true;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

function adminPts_() {
  var peta = petaData_();
  var pertemuan = indeksBy_(dbSemua_('Pertemuan'));
  var pengampu = dbSemua_('Pengampu');
  var set = pengaturanSemua_();
  var daftar = dbSemua_('PTS').map(function (x) {
    var f = ptsFormat_(x, peta, pertemuan);
    f.saranTrainerId = logicCariPengampu_(pengampu, x.mapel, jenjangSiswa_(peta.pengguna[x.siswaId] || {}, peta));
    f.saranTrainerNama = namaDari_(peta.pengguna, f.saranTrainerId);
    return f;
  });
  daftar.sort(function (a, b) {
    var am = a.status === 'MENUNGGU' ? 0 : 1;
    var bm = b.status === 'MENUNGGU' ? 0 : 1;
    if (am !== bm) return am - bm;
    return am === 0 ? String(a.dibuat).localeCompare(String(b.dibuat)) : String(b.dibuat).localeCompare(String(a.dibuat));
  });
  return {
    daftar: daftar,
    jumlahMenunggu: daftar.filter(function (x) { return x.status === 'MENUNGGU'; }).length,
    opsi: opsiJadwal_(),
    wa: { aktif: set.wa.aktif },
    pengaturan: set.pts,
  };
}

/** Pilih ruang kosong sesuai prioritas ruang (utama dulu, cadangan bila perlu). */
function pilihRuangOtomatis_(target, lainnya) {
  var jumlah = jumlahSiswaPerKelas_();
  var kelas = dbSemua_('Kelas').map(function (k) { return Object.assign(k, { jumlahSiswa: jumlah[k.id] || 0 }); });
  var classIndex = {};
  kelas.sort(function (a, b) { return a.nama.localeCompare(b.nama); }).forEach(function (k, i) { classIndex[k.id] = i; });
  var pilih = logicAssignRooms_({
    meetings: [target],
    occupying: lainnya,
    rooms: dbSemua_('Ruang')
      .filter(function (r) { return r.aktif; })
      .sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0); }),
    classById: indeksBy_(kelas),
    classIndex: classIndex,
    slotOrdinal: {},
    slotsPerClass: {},
    rotationUnit: 'MINGGUAN',
  });
  return pilih.get(target) || '';
}

function adminPtsJadwalkan_(ctx) {
  var p = ctx.payload;
  var x = dbCari_('PTS', p.id);
  if (!x) gagal_('Permintaan PTS tidak ditemukan.');
  var lamaM = x.pertemuanId ? dbCari_('Pertemuan', x.pertemuanId) : null;
  var status = ptsStatusEfektif_(x, lamaM);
  if (status !== 'MENUNGGU' && status !== 'DIJADWALKAN') gagal_('Permintaan ini sudah ' + status.toLowerCase() + '.');
  var peta = petaData_();
  var siswa = peta.pengguna[x.siswaId];
  if (!siswa) gagal_('Akun siswa sudah dihapus.');

  var data = {
    tanggal: vTanggal_(p.tanggal, 'Tanggal', true),
    mulai: vJam_(p.mulai, 'Jam mulai', true),
    selesai: vJam_(p.selesai, 'Jam selesai', true),
    trainerId: vTeks_(p.trainerId || 'AUTO', 'Trainer', { maks: 40 }),
    ruangId: vTeks_(p.ruangId, 'Ruang', { maks: 40 }),
    catatan: vTeks_(p.catatan, 'Catatan', { maks: 1000 }) || ('Topik: ' + x.topik).slice(0, 1000),
  };
  if (logicTimeToMin_(data.selesai) <= logicTimeToMin_(data.mulai)) gagal_('Jam selesai harus setelah jam mulai.');
  if (data.tanggal < hariIni_()) gagal_('Tanggal sudah lewat.');
  if (data.trainerId === 'AUTO') {
    data.trainerId = logicCariPengampu_(dbSemua_('Pengampu'), x.mapel, jenjangSiswa_(siswa, peta));
    if (!data.trainerId) gagal_('Belum ada pengampu untuk ' + x.mapel + '. Pilih trainer secara manual.');
  }
  var t = peta.pengguna[data.trainerId];
  if (!t || (t.peran !== PERAN.TRAINER && t.peran !== PERAN.ADMIN)) gagal_('Trainer tidak valid.');

  var lainnya = dbFilter_('Pertemuan', function (m) { return m.tanggal === data.tanggal && m.status !== 'BATAL' && (!lamaM || m.id !== lamaM.id); });
  var target = Object.assign({ id: '__baru', slotId: '', kelasId: '', status: 'TERJADWAL' }, data);
  if (data.ruangId === 'AUTO') {
    data.ruangId = pilihRuangOtomatis_(target, lainnya);
    if (!data.ruangId) gagal_('Tidak ada ruang kosong pada waktu tersebut. Pilih waktu lain atau tentukan ruang secara manual.');
    target.ruangId = data.ruangId;
  } else if (data.ruangId && !peta.ruang[data.ruangId]) {
    gagal_('Ruang tidak ditemukan.');
  }

  if (!vBool_(p.paksa)) {
    var pesan = [];
    logicDetectConflicts_(lainnya.concat([target])).forEach(function (c) {
      if (c.ids.indexOf('__baru') < 0 || c.jenis === 'TANPA_RUANG') return;
      var lain = lainnya.filter(function (m) { return m.id === (c.ids[0] === '__baru' ? c.ids[1] : c.ids[0]); })[0];
      var f = formatPertemuan_(lain, peta);
      if (c.jenis === 'RUANG') pesan.push('Ruang ' + f.ruangNama + ' sudah dipakai ' + f.kelasNama + ' (' + f.mulai + '–' + f.selesai + ')');
      if (c.jenis === 'TRAINER') pesan.push(f.trainerNama + ' sudah mengajar ' + f.kelasNama + ' (' + f.mulai + '–' + f.selesai + ')');
    });
    lainnya.forEach(function (m) {
      var milikSiswa = m.siswaId === siswa.id || (m.kelasId && (siswa.kelasIds || []).indexOf(m.kelasId) >= 0);
      if (milikSiswa && logicOverlaps_(m, target)) {
        var f = formatPertemuan_(m, peta);
        pesan.push(siswa.nama + ' ada jadwal ' + f.kelasNama + ' (' + f.mulai + '–' + f.selesai + ')');
      }
    });
    if (pesan.length) return { perluKonfirmasi: true, konflik: pesan };
  }

  var now = sekarangIso_();
  var isi = {
    jenis: 'PTS', siswaId: siswa.id, ptsId: x.id, kelasId: '', slotId: '',
    tanggal: data.tanggal, mulai: data.mulai, selesai: data.selesai, mapel: x.mapel, trainerId: data.trainerId, ruangId: data.ruangId,
    status: data.ruangId ? 'TERJADWAL' : 'KONFLIK', sumber: 'PTS', terkunci: true, catatan: data.catatan, diubah: now, diubahOleh: ctx.user.nama,
  };
  var pertemuanId;
  if (lamaM) {
    pertemuanId = lamaM.id;
    dbUbah_('Pertemuan', pertemuanId, isi);
  } else {
    pertemuanId = idBaru_('T');
    dbTambah_('Pertemuan', Object.assign({ id: pertemuanId, jurnal: '' }, isi));
  }
  dbUbah_('PTS', x.id, { status: 'DIJADWALKAN', trainerId: data.trainerId, pertemuanId: pertemuanId, alasan: '', diproses: now, diprosesOleh: ctx.user.nama });
  catatLog_(ctx.user, lamaM ? 'PTS_UBAH_JADWAL' : 'PTS_JADWALKAN', siswa.nama + ' · ' + x.mapel + ' · ' + data.tanggal + ' ' + data.mulai);

  var f = formatPertemuan_(Object.assign({ id: pertemuanId }, isi), petaData_());
  var rincian = f.hari + ', ' + logicTanggalPanjang_(f.tanggal) + '\n⏰ ' + f.mulai + '–' + f.selesai + '\n📖 ' + x.mapel + '\n👤 ' + f.trainerNama + (f.ruangNama ? '\n📍 ' + f.ruangNama : '');
  var notifIds = [
    notifPribadi_([siswa.id], lamaM ? 'Jadwal PTS diubah' : 'PTS Anda dijadwalkan', rincian, 'pts', ctx.user),
    notifPribadi_([data.trainerId], (lamaM ? 'Jadwal PTS diubah — ' : 'Sesi PTS baru — ') + siswa.nama, rincian + '\nTopik: ' + x.topik, 'jadwal', ctx.user),
  ].filter(Boolean);
  if (lamaM && lamaM.trainerId && lamaM.trainerId !== data.trainerId) {
    notifIds.push(notifPribadi_([lamaM.trainerId], 'Sesi PTS dialihkan — ' + siswa.nama, 'Sesi PTS ' + x.mapel + ' yang semula Anda ampu kini ditangani ' + f.trainerNama + '.', 'jadwal', ctx.user));
  }
  var waId = '';
  if (vBool_(p.kabariWa)) {
    var set = pengaturanSemua_();
    waId = ptsAntreWa_(siswa, (lamaM ? '📢 *Perubahan jadwal PTS*' : '✅ *PTS Anda dijadwalkan*') + '\n\nHalo ' + siswa.nama + ', sesi Private Tutoring Session Anda:\n' +
      '🗓 ' + f.hari + ', ' + logicTanggalPanjang_(f.tanggal) + '\n⏰ ' + f.mulai + '–' + f.selesai + '\n📖 ' + x.mapel + '\n👤 ' + f.trainerNama + (f.ruangNama ? '\n📍 ' + f.ruangNama : '') +
      '\n\nSampai jumpa!\n— ' + set.namaLembaga, pertemuanId, ctx.user);
  }
  return { pertemuanId: pertemuanId, waIds: waId ? [waId] : [], notifIds: notifIds };
}

function adminPtsTolak_(ctx) {
  var p = ctx.payload;
  var x = dbCari_('PTS', p.id);
  if (!x) gagal_('Permintaan PTS tidak ditemukan.');
  var m = x.pertemuanId ? dbCari_('Pertemuan', x.pertemuanId) : null;
  var status = ptsStatusEfektif_(x, m);
  if (status !== 'MENUNGGU' && status !== 'DIJADWALKAN') gagal_('Permintaan ini sudah ' + status.toLowerCase() + '.');
  var alasan = vTeks_(p.alasan, 'Alasan', { wajib: true, maks: 500 });
  var now = sekarangIso_();
  if (m) dbUbah_('Pertemuan', m.id, { status: 'BATAL', catatan: 'PTS dibatalkan: ' + alasan, diubah: now, diubahOleh: ctx.user.nama });
  dbUbah_('PTS', x.id, { status: m ? 'DIBATALKAN' : 'DITOLAK', alasan: alasan, diproses: now, diprosesOleh: ctx.user.nama });
  var siswa = dbCari_('Pengguna', x.siswaId);
  catatLog_(ctx.user, m ? 'PTS_BATAL' : 'PTS_TOLAK', (siswa ? siswa.nama : x.siswaId) + ' · ' + x.mapel);
  var notifId = siswa
    ? notifPribadi_([siswa.id].concat(m && m.trainerId ? [m.trainerId] : []), m ? 'Sesi PTS dibatalkan' : 'Permintaan PTS belum dapat dijadwalkan',
      'PTS ' + x.mapel + (m ? ' pada ' + HARI[logicWeekday_(m.tanggal)] + ', ' + logicTanggalPanjang_(m.tanggal) + ' pukul ' + m.mulai : '') + '\nAlasan: ' + alasan +
      (m ? '' : '\n\nSilakan ajukan waktu lain melalui menu Request PTS.'), 'pts', ctx.user)
    : '';
  var waId = '';
  if (siswa && vBool_(p.kabariWa)) {
    waId = ptsAntreWa_(siswa, 'ℹ️ *Permintaan PTS ' + x.mapel + '*\n\nHalo ' + siswa.nama + ', mohon maaf, ' + (m ? 'sesi PTS Anda dibatalkan' : 'permintaan PTS Anda belum dapat dijadwalkan') + '.\nAlasan: ' + alasan +
      '\n\nSilakan ajukan waktu lain melalui aplikasi.\n— ' + pengaturanSemua_().namaLembaga, m ? m.id : '', ctx.user);
  }
  return { waIds: waId ? [waId] : [], notifId: notifId };
}

/** Antrekan pesan WhatsApp pribadi ke siswa (bila WA aktif dan nomor siswa valid). */
function ptsAntreWa_(siswa, pesan, pertemuanId, user) {
  var tujuan = logicNormalWaTujuan_(siswa.telepon || '');
  if (!tujuan || !pengaturanSemua_().wa.aktif) return '';
  return waAntre_({ jenis: 'PTS', kelasId: '', pertemuanId: pertemuanId || '', tujuan: tujuan, pesan: pesan, oleh: user ? user.nama : 'Otomasi' }).id;
}

/** Peserta pertemuan: siswa PTS, atau seluruh siswa kelas. */
function pesertaPertemuan_(m) {
  if (m.jenis === 'PTS') {
    var s = dbCari_('Pengguna', m.siswaId);
    return s ? [s] : [];
  }
  return siswaDiKelas_(m.kelasId);
}

// ===== 14_Notifikasi.js =====
/**
 * Notifikasi di dalam aplikasi.
 *
 * Isi:
 *   - pesan dari trainer/admin (mis. "jadwal malam ini", libur, pengumuman), bisa dijadwalkan dan
 *     bisa diteruskan ke grup WhatsApp kelas;
 *   - pemberitahuan otomatis: jadwal dari file (20_JadwalUnggah.js), perubahan/pembatalan pertemuan, status permintaan PTS;
 *   - pengingat les otomatis: beberapa jam (bawaan 3 jam) sebelum setiap pertemuan dimulai, untuk siswa kelas
 *     dan trainer pengajarnya. Dibuat oleh pemicu waktu (otomasiTepatWaktu, dengan cadangan otomasiPengingat
 *     setiap 10 menit; lihat 09_Otomasi.js).
 *
 * Penyimpanan:
 *   - tab Notifikasi: satu baris per pesan beserta sasarannya (SEMUA / PERAN / KELAS / SISWA_KELAS / PENGGUNA);
 *   - tab NotifDibaca: satu baris per pengguna berisi waktu terakhir ia membuka daftar notifikasi.
 *     Notifikasi yang tampil setelah waktu itu dihitung "baru". Cukup satu baris per pengguna, jadi
 *     tabel tidak membengkak walau siswa dan pesannya banyak.
 *
 * Setiap notifikasi langsung dikirim ke perangkat penerimanya lewat push (18_Push.js). Halaman yang terbuka juga
 * menanyakan jumlah notifikasi baru secara berkala (notif.ringkas); aplikasi Android memakai aksi yang sama sebagai
 * cadangan bila push tidak sampai.
 */

var NOTIF = {
  MAKS_KOTAK: 50,
  MAKS_TERKIRIM: 50,
  MAKS_RINGKAS: 5,
  MAKS_JADWAL_HARI: 30,
  MAKS_KELAS: 50,
  MAKS_PENGGUNA: 300,
  SASARAN: ['SEMUA', 'PERAN', 'KELAS', 'PENGGUNA'], // pilihan di formulir kirim; SISWA_KELAS hanya dipakai pemberitahuan otomatis
  TAUTAN: ['', 'jadwal', 'materi', 'evaluasi', 'nilai', 'pts'],
  JAM_MALAM: '18:00',
  GABUNG_MENIT: 30, // pertemuan kelas yang sama yang menyambung (jeda ≤ 30 menit) diingatkan sekaligus
  JAM_DEPAN_PENGINGAT: 48, // jangkauan daftar "jadwal pengingat" di halaman admin
  MAKS_DAFTAR_PENGINGAT: 80,
};

function notifMs_(iso) {
  var t = iso ? new Date(iso).getTime() : 0;
  return isNaN(t) ? 0 : t;
}

function notifUrutBaru_(a, b) {
  return notifMs_(b.tampil) - notifMs_(a.tampil) || (a.id < b.id ? 1 : -1);
}

/** Peta id trainer -> kelas yang ia ampu (sama dengan kelasAksesStaf_, untuk banyak pengguna sekaligus). */
function notifPetaKelasStaf_() {
  var peta = {};
  var tambah = function (uid, kid) {
    if (!uid || !kid) return;
    if (!peta[uid]) peta[uid] = [];
    if (peta[uid].indexOf(kid) < 0) peta[uid].push(kid);
  };
  dbSemua_('Kelas').forEach(function (k) { (k.trainerIds || []).forEach(function (t) { tambah(t, k.id); }); });
  dbSemua_('PolaJadwal').forEach(function (s) { tambah(s.trainerId, s.kelasId); });
  return peta;
}

/** Apakah notifikasi n ditujukan kepada pengguna u? kelasStaf = kelas yang diampu u (trainer). */
function notifUntuk_(n, u, kelasStaf) {
  if (n.pengirimId && n.pengirimId === u.id) return false;
  var ids = n.sasaranIds || [];
  if (n.sasaran === 'SEMUA') return true;
  if (n.sasaran === 'PERAN') return ids.indexOf(u.peran) >= 0;
  if (n.sasaran === 'PENGGUNA') return ids.indexOf(u.id) >= 0;
  if (n.sasaran === 'KELAS' || n.sasaran === 'SISWA_KELAS') {
    var kelas = u.peran === PERAN.SISWA ? u.kelasIds || [] : u.peran === PERAN.TRAINER && n.sasaran === 'KELAS' ? kelasStaf || [] : [];
    return ids.some(function (id) { return kelas.indexOf(id) >= 0; });
  }
  return false;
}

/** Semua pengguna aktif penerima notifikasi n. */
function notifPenerima_(n, pengguna, petaStaf) {
  return pengguna.filter(function (u) { return u.aktif && notifUntuk_(n, u, petaStaf[u.id]); });
}

/** Notifikasi yang terlihat oleh pengguna (terbaru dulu). */
function notifKotakMasuk_(u, now) {
  var kelasStaf = u.peran === PERAN.TRAINER ? kelasAksesStaf_(u) : [];
  return dbFilter_('Notifikasi', function (n) { return notifMs_(n.tampil) <= now && notifUntuk_(n, u, kelasStaf); }).sort(notifUrutBaru_);
}

/** Batas "sudah dibaca": waktu terakhir membuka daftar, atau saat akun dibuat (pesan lama tidak dihitung baru). */
function notifBatasBaca_(u) {
  var r = dbCari_('NotifDibaca', u.id);
  return Math.max(r ? notifMs_(r.terakhir) : 0, notifMs_(u.dibuat));
}

function notifLabelSasaran_(n, peta, untukPenerima) {
  var ids = n.sasaranIds || [];
  if (n.sasaran === 'SEMUA') return 'Semua pengguna';
  if (n.sasaran === 'PERAN') {
    var nama = { SISWA: 'siswa', TRAINER: 'trainer', ADMIN: 'admin' };
    return 'Semua ' + ids.map(function (p) { return nama[p] || p; }).join(' & ');
  }
  if (n.sasaran === 'KELAS' || n.sasaran === 'SISWA_KELAS') {
    var kelas = ids.map(function (id) { return namaDari_(peta.kelas, id); }).filter(Boolean);
    return (n.sasaran === 'SISWA_KELAS' && !untukPenerima ? 'Siswa ' : '') +
      (kelas.length ? (kelas.length > 3 ? kelas.slice(0, 3).join(', ') + ' +' + (kelas.length - 3) + ' kelas' : kelas.join(', ')) : 'Kelas');
  }
  if (untukPenerima) return 'Pesan pribadi';
  var orang = ids.map(function (id) { return namaDari_(peta.pengguna, id); }).filter(Boolean);
  return orang.length === 1 ? orang[0] : orang.length + ' orang';
}

function notifFormat_(n, peta, baru) {
  return {
    id: n.id,
    jenis: n.jenis || 'PESAN',
    judul: n.judul,
    pesan: n.pesan,
    pengirim: n.pengirimNama || 'Sistem',
    tampil: n.tampil,
    tautan: n.tautan || '',
    tautanId: n.tautanId || '',
    untuk: notifLabelSasaran_(n, peta, true),
    baru: !!baru,
  };
}

// ---------------------------------------------------------------------------
// Kotak masuk (semua peran)
// ---------------------------------------------------------------------------

/**
 * Pemeriksaan ringan untuk lencana lonceng & notifikasi HP.
 * payload.sejak (opsional) = nilai `terakhir` dari pemeriksaan sebelumnya; `item` hanya berisi
 * notifikasi belum dibaca yang tampil setelah itu, agar tidak dimunculkan dua kali.
 */
function notifRingkas_(ctx) {
  var u = ctx.user;
  var now = Date.now();
  var semua = notifKotakMasuk_(u, now);
  var batas = notifBatasBaca_(u);
  var sejakIso = typeof ctx.payload.sejak === 'string' ? ctx.payload.sejak.slice(0, 40) : '';
  var sejak = notifMs_(sejakIso);
  var baru = semua.filter(function (n) { return notifMs_(n.tampil) > batas; });
  var peta = baru.length ? { pengguna: indeksBy_(dbSemua_('Pengguna')), kelas: indeksBy_(dbSemua_('Kelas')) } : null;
  return {
    baru: baru.length,
    terakhir: semua.length ? semua[0].tampil : sejak ? sejakIso : '',
    item: baru
      .filter(function (n) { return notifMs_(n.tampil) > sejak; })
      .slice(0, NOTIF.MAKS_RINGKAS)
      .map(function (n) {
        var f = notifFormat_(n, peta, true);
        f.pesan = String(f.pesan || '').slice(0, 400);
        return f;
      }),
  };
}

function notifDaftar_(ctx) {
  var u = ctx.user;
  var semua = notifKotakMasuk_(u, Date.now());
  var batas = notifBatasBaca_(u);
  var peta = petaData_();
  var item = semua.slice(0, NOTIF.MAKS_KOTAK).map(function (n) { return notifFormat_(n, peta, notifMs_(n.tampil) > batas); });
  return {
    item: item,
    baru: semua.filter(function (n) { return notifMs_(n.tampil) > batas; }).length,
    terakhir: semua.length ? semua[0].tampil : '',
    bolehKirim: u.peran !== PERAN.SISWA,
    // Menit sebelum kelas pengingat les dikirim (0 = pengingat dimatikan), untuk keterangan di halaman.
    pengingat: (function (p) { return p.aktif ? p.menit : 0; })(pengaturanSemua_().notif.pengingat),
  };
}

/** Tandai notifikasi yang tampil sampai payload.sampai (paling lambat sekarang) sebagai sudah dibaca. */
function notifTandaiDibaca_(ctx) {
  var u = ctx.user;
  var now = Date.now();
  var sampai = ctx.payload.sampai ? Math.min(notifMs_(String(ctx.payload.sampai)) || now, now) : now;
  var r = dbCari_('NotifDibaca', u.id);
  if (r && notifMs_(r.terakhir) >= sampai) return { terakhir: r.terakhir };
  var iso = new Date(sampai).toISOString();
  if (r) dbUbah_('NotifDibaca', u.id, { terakhir: iso });
  else dbTambah_('NotifDibaca', { userId: u.id, terakhir: iso });
  return { terakhir: iso };
}

// ---------------------------------------------------------------------------
// Kirim (trainer & admin)
// ---------------------------------------------------------------------------

function notifWaBoleh_(u, set) {
  return set.wa.aktif && (u.peran === PERAN.ADMIN || set.notif.waTrainer);
}

/** Pilihan penerima untuk formulir kirim. */
function notifOpsi_(ctx) {
  var u = ctx.user;
  var set = pengaturanSemua_();
  var akses = kelasAksesStaf_(u);
  var jumlah = jumlahSiswaPerKelas_();
  var kelas = dbSemua_('Kelas')
    .filter(function (k) { return akses.indexOf(k.id) >= 0 && k.aktif; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (k) { return { id: k.id, nama: k.nama, siswa: jumlah[k.id] || 0, waGrup: !!k.waGrup }; });
  var admin = u.peran === PERAN.ADMIN;
  var namaKelas = indeksBy_(dbSemua_('Kelas'));
  return {
    sasaran: admin ? NOTIF.SASARAN : ['KELAS'],
    kelas: kelas,
    pengguna: admin
      ? dbFilter_('Pengguna', function (p) { return p.aktif && p.id !== u.id; })
        .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
        .map(function (p) {
          return { id: p.id, nama: p.nama, peran: p.peran, kelas: (p.kelasIds || []).map(function (id) { return namaDari_(namaKelas, id); }).filter(Boolean).join(', ') };
        })
      : [],
    wa: notifWaBoleh_(u, set),
    hariIni: hariIni_(),
    besok: logicAddDays_(hariIni_(), 1),
  };
}

/** Periksa & rapikan sasaran sesuai hak pengirim. */
function notifSasaranSah_(u, sasaran, ids) {
  var admin = u.peran === PERAN.ADMIN;
  sasaran = vPilihan_(sasaran, admin ? NOTIF.SASARAN : ['KELAS'], 'Penerima');
  ids = unik_((Array.isArray(ids) ? ids : []).map(String));
  if (sasaran === 'SEMUA') return { sasaran: sasaran, ids: [] };
  if (sasaran === 'PERAN') {
    ids = ids.filter(function (p) { return SEMUA.indexOf(p) >= 0; });
    if (!ids.length) gagal_('Pilih minimal satu peran penerima.');
  } else if (sasaran === 'KELAS') {
    var akses = kelasAksesStaf_(u);
    if (ids.some(function (id) { return akses.indexOf(id) < 0; })) gagal_('Anda hanya dapat mengirim ke kelas yang Anda ampu.');
    if (!ids.length) gagal_('Pilih minimal satu kelas.');
    if (ids.length > NOTIF.MAKS_KELAS) gagal_('Maksimal ' + NOTIF.MAKS_KELAS + ' kelas sekaligus.');
  } else {
    var ada = indeksBy_(dbSemua_('Pengguna'));
    ids = ids.filter(function (id) { return ada[id] && ada[id].aktif; });
    if (!ids.length) gagal_('Pilih minimal satu penerima.');
    if (ids.length > NOTIF.MAKS_PENGGUNA) gagal_('Maksimal ' + NOTIF.MAKS_PENGGUNA + ' penerima sekaligus. Gunakan pilihan kelas atau peran.');
  }
  return { sasaran: sasaran, ids: ids };
}

function notifTeksWa_(judul, pesan, pengirim, set) {
  return '📢 *' + judul + '*\n\n' + pesan + '\n\n— ' + pengirim + ', ' + set.namaLembaga;
}

/**
 * Kirim notifikasi. Penulisan dilakukan di dalam kunci; pesan WhatsApp (bila diminta) dikirim
 * sesudahnya di luar kunci, sama seperti kirim manual di menu WhatsApp.
 */
function notifKirim_(ctx) {
  var u = ctx.user;
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var judul = vTeks_(p.judul, 'Judul', { wajib: true, maks: 100 });
  var pesan = vTeks_(p.pesan, 'Pesan', { wajib: true, maks: 2000 });
  var tautan = vPilihan_(p.tautan || '', NOTIF.TAUTAN, 'Tautan');
  var sasaran = notifSasaranSah_(u, p.sasaran, p.sasaranIds);
  var tampilIso = vWaktu_(p.tampil, 'Waktu kirim');
  var terjadwal = !!tampilIso && notifMs_(tampilIso) > Date.now() + 60000;
  if (terjadwal && notifMs_(tampilIso) > Date.now() + NOTIF.MAKS_JADWAL_HARI * 86400000) gagal_('Waktu kirim paling lambat ' + NOTIF.MAKS_JADWAL_HARI + ' hari ke depan.');
  var kirimWa = vBool_(p.kirimWa);
  if (kirimWa && sasaran.sasaran !== 'KELAS') gagal_('Penerusan ke WhatsApp hanya untuk penerima berupa kelas.');
  if (kirimWa && !notifWaBoleh_(u, set)) gagal_('Penerusan ke grup WhatsApp tidak tersedia. Hubungi admin.');

  var hasil = waDalamKunci_(function () {
    var peta = petaData_();
    var sekarang = sekarangIso_();
    var n = {
      id: idBaru_('N'),
      jenis: 'PESAN',
      judul: judul,
      pesan: pesan,
      sasaran: sasaran.sasaran,
      sasaranIds: sasaran.ids,
      pengirimId: u.id,
      pengirimNama: u.nama,
      dibuat: sekarang,
      tampil: terjadwal ? tampilIso : sekarang,
      tautan: tautan,
      waIds: [],
    };
    var penerima = notifPenerima_(n, dbSemua_('Pengguna'), notifPetaKelasStaf_());
    if (!penerima.length) gagal_('Belum ada pengguna aktif yang akan menerima notifikasi ini.');
    var kelasWa = [];
    var tanpaGrup = [];
    if (kirimWa) {
      sasaran.ids.forEach(function (id) {
        var k = peta.kelas[id];
        if (k && k.waGrup) kelasWa.push(k);
        else if (k) tanpaGrup.push(k.nama);
      });
      var rows = waAntreBanyak_(kelasWa.map(function (k) {
        return { jenis: 'NOTIF', kelasId: k.id, tujuan: k.waGrup, pesan: notifTeksWa_(judul, pesan, u.nama, set), oleh: u.nama, jadwalKirim: n.tampil };
      }));
      n.waIds = rows.map(function (r) { return r.id; });
    }
    dbTambah_('Notifikasi', n);
    pushCatat_(n);
    catatLog_(u, 'NOTIF_KIRIM', judul + ' → ' + notifLabelSasaran_(n, peta, false) + (terjadwal ? ' (terjadwal ' + n.tampil + ')' : ''));
    return { n: n, penerima: penerima.length, tanpaGrup: tanpaGrup };
  });

  pushKirimAntrean_(); // notifikasi HP lebih dulu; gateway WhatsApp bisa lambat
  if (terjadwal) aturPemicuTepat_(Date.now());
  var wa = null;
  if (hasil.n.waIds.length && !terjadwal) {
    var k = waProsesAntrean_({ ids: hasil.n.waIds });
    wa = { terkirim: k.terkirim, gagal: k.gagal, alasan: (k.rincian.filter(function (x) { return !x.ok; })[0] || {}).alasan || '' };
  }
  return {
    id: hasil.n.id,
    penerima: hasil.penerima,
    terjadwal: terjadwal ? hasil.n.tampil : '',
    wa: wa,
    waTerjadwal: terjadwal ? hasil.n.waIds.length : 0,
    tanpaGrup: hasil.tanpaGrup,
  };
}

/** Notifikasi yang pernah dikirim: milik sendiri (trainer) atau semua (admin), dengan jumlah pembaca. */
function notifTerkirim_(ctx) {
  var u = ctx.user;
  var admin = u.peran === PERAN.ADMIN;
  var now = Date.now();
  // Pengingat les otomatis tidak ikut di sini (jumlahnya banyak); lihat tab Pengingat les.
  var daftar = dbFilter_('Notifikasi', function (n) { return n.jenis !== 'PENGINGAT' && (admin || n.pengirimId === u.id); })
    .sort(function (a, b) { return notifMs_(b.dibuat) - notifMs_(a.dibuat) || notifUrutBaru_(a, b); })
    .slice(0, NOTIF.MAKS_TERKIRIM);
  var peta = petaData_();
  var pengguna = dbSemua_('Pengguna');
  var petaStaf = notifPetaKelasStaf_();
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (r) { dibaca[r.userId] = notifMs_(r.terakhir); });
  var wa = indeksBy_(dbSemua_('PesanWA'));
  return {
    item: daftar.map(function (n) {
      var penerima = notifPenerima_(n, pengguna, petaStaf);
      var t = notifMs_(n.tampil);
      var waStatus = (n.waIds || []).map(function (id) { return wa[id] ? wa[id].status : 'DIHAPUS'; });
      return {
        id: n.id,
        jenis: n.jenis || 'PESAN',
        judul: n.judul,
        pesan: n.pesan,
        pengirim: n.pengirimNama || 'Sistem',
        milikSaya: n.pengirimId === u.id,
        untuk: notifLabelSasaran_(n, peta, false),
        dibuat: n.dibuat,
        tampil: n.tampil,
        terjadwal: t > now,
        penerima: penerima.length,
        dibaca: t > now ? 0 : penerima.filter(function (p) { return (dibaca[p.id] || 0) >= t; }).length,
        wa: waStatus.length
          ? {
            terkirim: waStatus.filter(function (s) { return s === 'TERKIRIM'; }).length,
            antre: waStatus.filter(function (s) { return s === 'ANTRE' || s === 'MENGIRIM'; }).length,
            gagal: waStatus.filter(function (s) { return s === 'GAGAL' || s === 'BATAL'; }).length,
          }
          : null,
      };
    }),
  };
}

/** Tarik/hapus notifikasi (pengirimnya atau admin). Pesan WhatsApp yang belum terkirim ikut dibatalkan. */
function notifHapus_(ctx) {
  var u = ctx.user;
  var n = dbCari_('Notifikasi', String(ctx.payload.id || ''));
  if (!n) gagal_('Notifikasi tidak ditemukan.');
  if (u.peran !== PERAN.ADMIN && n.pengirimId !== u.id) gagal_('Anda hanya dapat menghapus notifikasi yang Anda kirim.');
  var ids = n.waIds || [];
  var batal = ids.length
    ? dbFilter_('PesanWA', function (r) { return ids.indexOf(r.id) >= 0 && (r.status === 'ANTRE' || r.status === 'GAGAL'); }).map(function (r) { return { id: r.id, status: 'BATAL' }; })
    : [];
  dbUbahBanyak_('PesanWA', batal);
  dbHapus_('Notifikasi', n.id);
  catatLog_(u, 'NOTIF_HAPUS', n.judul);
  return { waDibatalkan: batal.length };
}

/** Isi otomatis "jadwal hari ini / malam ini / besok" dari jadwal kelas. */
function notifTemplatJadwal_(ctx) {
  var u = ctx.user;
  var kelasId = vTeks_(ctx.payload.kelasId, 'Kelas', { wajib: true, maks: 40 });
  pastikanAksesKelas_(u, kelasId);
  var tanggal = vTanggal_(ctx.payload.tanggal || hariIni_(), 'Tanggal', true);
  var peta = petaData_();
  var kelas = peta.kelas[kelasId];
  if (!kelas) gagal_('Kelas tidak ditemukan.');
  var list = dbFilter_('Pertemuan', function (m) { return m.kelasId === kelasId && m.tanggal === tanggal && m.status !== 'BATAL'; }).sort(urutPertemuan_);
  if (!list.length) gagal_('Tidak ada pertemuan ' + kelas.nama + ' pada ' + logicTanggalPanjang_(tanggal) + '.');
  var hari = hariIni_();
  var malam = list.every(function (m) { return m.mulai >= NOTIF.JAM_MALAM; });
  var label = tanggal === hari ? (malam ? 'Jadwal malam ini' : 'Jadwal hari ini')
    : tanggal === logicAddDays_(hari, 1) ? (malam ? 'Jadwal besok malam' : 'Jadwal besok')
    : 'Jadwal ' + HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal);
  var baris = list.map(function (m) {
    var d = waDataPertemuan_(m, peta);
    return '• ' + d.jam + ' · ' + d.mapel +
      '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '') +
      (d.catatan ? '\n   📝 ' + d.catatan : '');
  });
  return {
    judul: (label + ' — ' + kelas.nama).slice(0, 100),
    pesan: HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal) + '\n' + baris.join('\n') + '\n\nMohon hadir tepat waktu dan membawa perlengkapan belajar.',
    tautan: 'jadwal',
  };
}

// ---------------------------------------------------------------------------
// Pemberitahuan otomatis (dipanggil dari aksi yang sudah memegang kunci)
// ---------------------------------------------------------------------------

function notifBuat_(isi, user) {
  return notifBuatBanyak_([isi], user)[0];
}

/** Beberapa notifikasi sekaligus (satu penulisan) → id-nya. */
function notifBuatBanyak_(daftar, user) {
  var now = sekarangIso_();
  var rows = daftar.map(function (isi) {
    var n = Object.assign({
      id: idBaru_('N'),
      jenis: 'SISTEM',
      judul: '',
      pesan: '',
      sasaran: 'PENGGUNA',
      sasaranIds: [],
      pengirimId: user ? user.id : '',
      pengirimNama: user ? user.nama : 'Sistem',
      dibuat: now,
      tampil: now,
      tautan: '',
      tautanId: '',
      waIds: [],
    }, isi);
    n.judul = String(n.judul).slice(0, 100);
    n.pesan = String(n.pesan).slice(0, 2000);
    return n;
  });
  dbTambahBanyak_('Notifikasi', rows);
  rows.forEach(pushCatat_);
  return rows.map(function (n) { return n.id; });
}

/** Kabar perubahan pertemuan kelas. jenis: UBAH, BATAL, TAMBAH, AKTIFKAN. */
function notifKabarJadwal_(jenis, lama, baru, user) {
  var acuan = baru || lama;
  if (!acuan || !acuan.kelasId) return '';
  var peta = petaData_();
  var d = waDataPertemuan_(acuan, peta);
  var tempat = '📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '');
  var judul;
  var pesan;
  if (jenis === 'BATAL') {
    judul = 'Pertemuan dibatalkan';
    pesan = d.mapel + ' pada ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + ' DIBATALKAN.' + (d.catatan ? '\nKeterangan: ' + d.catatan : '');
  } else if (jenis === 'TAMBAH') {
    judul = 'Pertemuan tambahan';
    pesan = d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '\n📖 ' + d.mapel + '\n' + tempat + (d.catatan ? '\n📝 ' + d.catatan : '');
  } else if (jenis === 'AKTIFKAN') {
    judul = 'Pertemuan tetap dilaksanakan';
    pesan = d.mapel + ' pada ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + ' tetap dilaksanakan.\n' + tempat;
  } else {
    var l = waDataPertemuan_(lama, peta);
    judul = 'Perubahan jadwal';
    pesan = d.mapel + ' yang semula ' + l.hari + ', ' + l.tanggal + ' pukul ' + l.jam + ' di ' + l.ruang +
      '\nmenjadi ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '\n' + tempat + (d.catatan ? '\n📝 ' + d.catatan : '');
  }
  return notifBuat_({ jenis: 'JADWAL', judul: judul + ' — ' + d.kelas, pesan: pesan, sasaran: 'KELAS', sasaranIds: [acuan.kelasId], tautan: 'jadwal' }, user);
}

/** Pemberitahuan pribadi (mis. status PTS) ke satu atau beberapa pengguna. */
function notifPribadi_(userIds, judul, pesan, tautan, user) {
  var ids = unik_(userIds.filter(Boolean));
  if (!ids.length) return '';
  return notifBuat_({ jenis: 'PTS', judul: judul, pesan: pesan, sasaran: 'PENGGUNA', sasaranIds: ids, tautan: tautan || '' }, user);
}

var NOTIF_TIPE_MATERI = { FILE: 'File', LINK: 'Tautan/video', TEKS: 'Bacaan' };

/** Kabar materi baru/diperbarui untuk siswa (dan trainer lain) di kelas materi itu. jenis: BARU, UBAH. */
function notifMateri_(m, jenis, user) {
  var kelas = dbCari_('Kelas', m.kelasId);
  var ringkas = String(m.deskripsi || '').replace(/\s+/g, ' ').trim();
  if (ringkas.length > 280) ringkas = ringkas.slice(0, 277) + '…';
  return notifBuat_({
    jenis: 'MATERI',
    judul: (jenis === 'UBAH' ? 'Materi diperbarui: ' : 'Materi baru: ') + m.judul,
    pesan: [(kelas ? kelas.nama : '') + (m.mapel ? ' · ' + m.mapel : '') + ' · ' + (NOTIF_TIPE_MATERI[m.tipe] || 'Materi'), ringkas].filter(Boolean).join('\n\n'),
    sasaran: 'KELAS',
    sasaranIds: [m.kelasId],
    tautan: 'materi',
    tautanId: m.id,
  }, user);
}

/** Hapus notifikasi yang menautkan ke data yang sudah dihapus (mis. materi). */
function notifHapusTautan_(tautan, id) {
  var ids = dbFilter_('Notifikasi', function (n) { return n.tautan === tautan && n.tautanId === id; }).map(function (n) { return n.id; });
  if (ids.length) dbHapusBanyak_('Notifikasi', ids);
  return ids.length;
}

/** Hapus notifikasi lama (pemeliharaan harian, di dalam kunci). */
function notifPangkas_() {
  var batas = Date.now() - pengaturanSemua_().notif.simpanHari * 86400000;
  return dbHapusBanyak_(
    'Notifikasi',
    dbFilter_('Notifikasi', function (n) { return notifMs_(n.tampil || n.dibuat) < batas; }).map(function (n) { return n.id; }),
  );
}


// ---------------------------------------------------------------------------
// Pengingat les otomatis (pemicu waktu berkala, lihat jalankanBerkala_ di 09_Otomasi.js)
// ---------------------------------------------------------------------------

/** Kunci pertemuan yang sudah pernah diingatkan -> notifikasinya. */
function notifPetaPengingat_() {
  var peta = {};
  dbSemua_('Notifikasi').forEach(function (n) {
    if (n.jenis !== 'PENGINGAT' || !n.kunci) return;
    String(n.kunci).split(/\s+/).forEach(function (k) { if (k) peta[k] = n; });
  });
  return peta;
}

function notifKunciPertemuan_(m) {
  return 'PL|' + m.id + '|' + m.tanggal + '|' + m.mulai;
}

/** Siswa aktif per kelas. */
function notifSiswaPerKelas_(pengguna) {
  var out = {};
  pengguna.forEach(function (u) {
    if (u.peran !== PERAN.SISWA || !u.aktif) return;
    (u.kelasIds || []).forEach(function (k) { (out[k] = out[k] || []).push(u.id); });
  });
  return out;
}

/** Penerima satu pengingat: siswa kelas (atau siswa PTS) + trainer pengajarnya bila diaktifkan. */
function notifPenerimaPengingat_(x, list, petaPengguna, siswaKelas, set) {
  var ids = x.pts ? [x.siswaId] : (siswaKelas[x.kelasId] || []).slice();
  if (set.notif.pengingat.trainer) list.forEach(function (m) { if (m.trainerId) ids.push(m.trainerId); });
  return unik_(ids).filter(function (id) { return petaPengguna[id] && petaPengguna[id].aktif; });
}

/** "hari ini" / "besok" / "Senin, 7 Desember 2026" relatif terhadap tanggal hariAcuan. */
function notifKataHari_(tanggal, hariAcuan) {
  if (tanggal === hariAcuan) return 'hari ini';
  if (tanggal === logicAddDays_(hariAcuan, 1)) return 'besok';
  return HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal);
}

/** Judul & isi pengingat untuk satu atau beberapa pertemuan berurutan. */
function notifIsiPengingat_(x, list, peta, now) {
  var hariAcuan = Utilities.formatDate(new Date(now), zonaWaktu_(), 'yyyy-MM-dd');
  var d0 = waDataPertemuan_(list[0], peta);
  var siswa = x.pts ? namaDari_(peta.pengguna, x.siswaId) : '';
  var kapan = notifKataHari_(x.tanggal, hariAcuan);
  var judul = (x.pts ? 'Pengingat PTS ' : 'Pengingat les ') + kapan + ' pukul ' + d0.mulai + ' — ' + (x.pts ? d0.mapel : d0.kelas);
  var baris = list.map(function (m) {
    var d = waDataPertemuan_(m, peta);
    return '• ' + d.jam + ' · ' + d.mapel +
      '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '') +
      (d.catatan ? '\n   📝 ' + d.catatan : '');
  });
  var pembuka = (x.pts ? 'Private Tutoring Session' + (siswa ? ' untuk ' + siswa : '') : 'Kelas ' + d0.kelas) +
    ' dimulai ' + logicSisaWaktu_(x.mulaiMs - now) + ' (' + kapan + ', pukul ' + d0.mulai + ').';
  return {
    judul: judul,
    pesan: pembuka + '\n' + baris.join('\n') + '\n\nMohon hadir tepat waktu dan membawa perlengkapan belajar.',
  };
}

/** Pengingat les yang jatuh tempo menurut data saat ini: {due, kandidat}. */
function notifPengingatJatuhTempo_(set, now) {
  var menit = set.notif.pengingat.menit;
  var tz = zonaWaktu_();
  var dari = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd');
  var sampai = Utilities.formatDate(new Date(now + menit * 60000), tz, 'yyyy-MM-dd');
  var kandidat = dbFilter_('Pertemuan', function (m) { return m.tanggal >= dari && m.tanggal <= sampai; });
  if (!kandidat.length) return { due: [], kandidat: kandidat };
  var sent = {};
  Object.keys(notifPetaPengingat_()).forEach(function (k) { sent[k] = true; });
  var due = logicPengingatLes_({
    meetings: kandidat,
    classes: indeksBy_(dbSemua_('Kelas')),
    now: now,
    toMs: waMs_,
    menit: menit,
    gabungMenit: NOTIF.GABUNG_MENIT,
    sent: sent,
  });
  return { due: due, kandidat: kandidat };
}

/** Waktu kirim (ms) pengingat les yang jatuh tempo sesudah `dari` sampai `sampai` dan belum pernah dikirim. */
function notifWaktuPengingat_(set, dari, sampai) {
  var lama = set.notif.pengingat.menit * 60000;
  var tz = zonaWaktu_();
  var awal = Utilities.formatDate(new Date(dari + lama), tz, 'yyyy-MM-dd');
  var akhir = Utilities.formatDate(new Date(sampai + lama), tz, 'yyyy-MM-dd');
  var calon = dbFilter_('Pertemuan', function (m) {
    return m.tanggal >= awal && m.tanggal <= akhir && (m.status === 'TERJADWAL' || m.status === 'KONFLIK') && logicIsTime_(m.mulai);
  });
  if (!calon.length) return [];
  var sudah = notifPetaPengingat_();
  return calon
    .filter(function (m) { return !sudah[notifKunciPertemuan_(m)]; })
    .map(function (m) { return waMs_(m.tanggal, m.mulai) - lama; })
    .filter(function (t) { return t > dari && t <= sampai; });
}

/**
 * Buat pengingat les yang jatuh tempo (panggil di dalam kunci). now dapat diisi untuk pengujian.
 * Mengembalikan daftar notifikasi yang dibuat: [{id, penerima, pertemuanIds}].
 */
function notifBuatPengingat_(set, now) {
  now = now || Date.now();
  var j = notifPengingatJatuhTempo_(set, now);
  var due = j.due;
  var kandidat = j.kandidat;
  if (!due.length) return [];
  var peta = petaData_();
  var siswaKelas = notifSiswaPerKelas_(dbSemua_('Pengguna'));
  var byId = indeksBy_(kandidat);
  var hasil = [];
  due.forEach(function (x) {
    var list = x.pertemuanIds.map(function (id) { return byId[id]; });
    var penerima = notifPenerimaPengingat_(x, list, peta.pengguna, siswaKelas, set);
    if (!penerima.length) return; // kelas tanpa siswa aktif: tidak ada yang perlu diingatkan
    var isi = notifIsiPengingat_(x, list, peta, now);
    var id = notifBuat_({
      jenis: 'PENGINGAT',
      judul: isi.judul,
      pesan: isi.pesan,
      sasaran: 'PENGGUNA',
      sasaranIds: penerima,
      tautan: 'jadwal',
      tautanId: '',
      kunci: x.kunci.join(' '),
    }, null);
    hasil.push({ id: id, penerima: penerima.length, pertemuanIds: x.pertemuanIds });
  });
  return hasil;
}

// ---------------------------------------------------------------------------
// Halaman admin: Notifikasi → Pengingat les
// ---------------------------------------------------------------------------

function notifStatusPengingat_(now) {
  now = now || Date.now();
  var set = pengaturanSemua_();
  var p = set.notif.pengingat;
  var tz = zonaWaktu_();
  var hari = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd');
  var batas = now + NOTIF.JAM_DEPAN_PENGINGAT * 3600000;
  var sampai = Utilities.formatDate(new Date(batas), tz, 'yyyy-MM-dd');
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var peta = petaData_();
  var siswaKelas = notifSiswaPerKelas_(dbSemua_('Pengguna'));
  var sudah = notifPetaPengingat_();
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (r) { dibaca[r.userId] = notifMs_(r.terakhir); });
  var jadwal = dbFilter_('Pertemuan', function (m) {
    if (m.tanggal < hari || m.tanggal > sampai) return false;
    if (m.status !== 'TERJADWAL' && m.status !== 'KONFLIK') return false;
    if (m.jenis === 'PTS') return !!m.siswaId;
    return !!kelas[m.kelasId] && kelas[m.kelasId].aktif !== false;
  })
    .map(function (m) { return { m: m, mulai: waMs_(m.tanggal, m.mulai) }; })
    .filter(function (x) { return x.mulai > now - 3 * 3600000 && x.mulai <= batas; })
    .sort(function (a, b) { return a.mulai - b.mulai; })
    .slice(0, NOTIF.MAKS_DAFTAR_PENGINGAT)
    .map(function (x) {
      var m = x.m;
      var pts = m.jenis === 'PTS';
      var n = sudah[notifKunciPertemuan_(m)];
      var kirim = x.mulai - p.menit * 60000;
      var penerima = n ? (n.sasaranIds || []).length
        : notifPenerimaPengingat_({ pts: pts, siswaId: m.siswaId, kelasId: m.kelasId }, [m], peta.pengguna, siswaKelas, set).length;
      var status = n ? 'TERKIRIM' : x.mulai <= now ? 'LEWAT' : !penerima ? 'TANPA_PENERIMA' : kirim > now ? 'MENUNGGU' : 'SEGERA';
      return {
        pertemuanId: m.id,
        kelas: pts ? 'PTS · ' + (namaDari_(peta.pengguna, m.siswaId) || 'siswa') : namaDari_(peta.kelas, m.kelasId),
        mapel: m.mapel || '-',
        trainer: namaDari_(peta.pengguna, m.trainerId),
        tanggal: m.tanggal,
        jam: m.mulai + '–' + m.selesai,
        kirim: new Date(n ? notifMs_(n.tampil) : kirim).toISOString(),
        status: p.aktif || n ? status : 'NONAKTIF',
        penerima: penerima,
        dilihat: n ? (n.sasaranIds || []).filter(function (id) { return (dibaca[id] || 0) >= notifMs_(n.tampil); }).length : 0,
      };
    });
  return {
    aktif: p.aktif,
    menit: p.menit,
    trainer: p.trainer,
    pemicuAktif: pemicuBerkalaAktif_(),
    terakhir: PropertiesService.getScriptProperties().getProperty(WA.PROP_TERAKHIR) || '',
    sekarang: new Date(now).toISOString(),
    jadwal: jadwal,
  };
}

function notifPengingat_() {
  pastikanPemicuBerkala_(true);
  return notifStatusPengingat_();
}

function notifPengingatSimpan_(ctx) {
  var p = ctx.payload;
  var aktif = vBool_(p.aktif);
  pengaturanSimpan_({
    notifPengingatAktif: aktif ? 'TRUE' : 'FALSE',
    notifPengingatMenit: vAngka_(p.menit, 'Waktu pengingat', { wajib: true, bulat: true, min: 30, maks: 1440 }),
    notifPengingatTrainer: vBool_(p.trainer) ? 'TRUE' : 'FALSE',
  });
  aturPemicuBerkala_(perluPemicuBerkala_());
  catatLog_(ctx.user, 'PENGINGAT_LES_ATUR', { aktif: aktif, menit: Number(p.menit), trainer: vBool_(p.trainer) });
  return notifStatusPengingat_();
}

/** Periksa sekarang: buat pengingat yang sudah jatuh tempo tanpa menunggu pemicu berikutnya. */
function notifPengingatJalankan_(ctx) {
  var set = pengaturanSemua_();
  if (!set.notif.pengingat.aktif) gagal_('Pengingat les sedang nonaktif. Aktifkan terlebih dahulu.');
  var dibuat = waDalamKunci_(function () {
    var h = notifBuatPengingat_(set);
    if (h.length) catatLog_(ctx.user, 'PENGINGAT_LES', { dibuat: h.length });
    return h;
  });
  return { dibuat: dibuat.length, penerima: dibuat.reduce(function (a, x) { return a + x.penerima; }, 0), status: notifStatusPengingat_() };
}

// ===== 15_Cbt.js =====
/**
 * Ujian CBT (Computer Based Test), dibangun di atas kuis:
 * - token dari pengawas untuk memulai; ujian dapat dikunci ke satu perangkat;
 * - satu soal per layar dengan tanda ragu-ragu; jawaban tersimpan otomatis. Progres ditulis ke CacheService
 *   (cepat, tanpa antre kunci tulis), lalu ke Google Sheets berkala (APP.CBT_PERMANEN_DETIK) dan pada saat
 *   penting (pindah bagian, pelanggaran, selesai);
 * - keluar dari halaman ujian dicatat sebagai pelanggaran; ujian terkunci setelah batas tertentu;
 * - bagian/subtes: satu waktu untuk semua bagian (mis. SKD) atau tiap bagian berwaktu sendiri dan
 *   dikerjakan berurutan (mis. UTBK), masing-masing dengan skor dan ambang batas;
 * - pengawas memantau peserta, membuka kunci, mengizinkan pindah perangkat, menambah waktu, mengakhiri ujian.
 */

var CBT_MAKS_LOG = 30;
var CBT_HURUF_TOKEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cbtKunciCache_(jawabanId) { return 'cbt:' + jawabanId; }

function cbtBacaCache_(jawabanId) {
  try {
    var raw = CacheService.getScriptCache().get(cbtKunciCache_(jawabanId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function cbtTulisCache_(jawabanId, progres) {
  try {
    var json = JSON.stringify(progres);
    if (json.length > 95000) return false;
    CacheService.getScriptCache().put(cbtKunciCache_(jawabanId), json, APP.CBT_CACHE_DETIK);
    return true;
  } catch (e) {
    return false;
  }
}

function cbtHapusCache_(jawabanId) {
  try {
    CacheService.getScriptCache().remove(cbtKunciCache_(jawabanId));
  } catch (e) { /* abaikan */ }
}

/** Jalankan fn dengan kunci tulis & data segar dari Sheets. */
function cbtTulis_(fn) {
  return denganKunci_(function () {
    dbPastikanModeTulis_();
    return fn();
  });
}

/** Progres terbaru satu percobaan: dari cache bila lebih baru daripada yang tersimpan di Sheets. */
function cbtProgres_(j, cache) {
  var c = cache === undefined ? cbtBacaCache_(j.id) : cache;
  var pr = j.progres || {};
  var dariSheet = {
    jawaban: j.jawaban || {},
    lampiranEsai: j.lampiranEsai || {},
    ragu: pr.ragu || [],
    posisi: pr.posisi || 0,
    t: pr.t || 0,
    aktif: j.aktif || '',
    bagian: j.bagianAktif || 0,
  };
  if (c && (c.bagian || 0) === dariSheet.bagian && (c.t || 0) >= dariSheet.t) return c;
  return dariSheet;
}

function cbtTulisPermanen_(jawabanId, progres, tambahan) {
  dbUbah_('Jawaban', jawabanId, Object.assign({
    jawaban: progres.jawaban || {},
    lampiranEsai: progres.lampiranEsai || {},
    progres: { ragu: progres.ragu || [], posisi: progres.posisi || 0, t: progres.t || 0 },
    aktif: progres.aktif || sekarangIso_(),
  }, tambahan || {}));
}

function cbtPerangkatLain_(ev, j, perangkat) {
  return !!(ev.kunciPerangkat && j.perangkat && String(perangkat || '') !== j.perangkat);
}

/** Soal yang boleh dijawab saat ini: bagian aktif (ujian berwaktu per bagian) atau semua soal. */
function cbtSoalAktif_(ev, soal, j) {
  if (!ev.waktuPerBagian) return soal;
  var daftar = bagianEvaluasi_(ev, soal);
  var b = daftar[Math.min(j.bagianAktif || 0, daftar.length - 1)];
  return soal.filter(function (q) { return b && (q.bagian || '') === b.nama; });
}

/** Gabungkan kiriman siswa dengan progres lama. Jawaban bagian yang sudah ditutup tidak dapat diubah. */
function cbtGabungMasuk_(ev, soal, j, lama, p, user) {
  var aktif = cbtSoalAktif_(ev, soal, j);
  var boleh = {};
  aktif.forEach(function (q) { boleh[q.id] = true; });
  var jawaban = {};
  Object.keys(lama.jawaban || {}).forEach(function (k) { if (!boleh[k]) jawaban[k] = lama.jawaban[k]; });
  var masuk = bersihkanJawabanKuis_(aktif, p.jawaban);
  Object.keys(masuk).forEach(function (k) { jawaban[k] = masuk[k]; });

  var lampiranLama = {};
  Object.keys(lama.lampiranEsai || {}).forEach(function (k) {
    var l = lama.lampiranEsai[k];
    if (l && l.fileId) lampiranLama[l.fileId] = l;
  });
  var lampiranEsai = {};
  Object.keys(lama.lampiranEsai || {}).forEach(function (k) { if (!boleh[k]) lampiranEsai[k] = lama.lampiranEsai[k]; });
  var file = p.lampiranEsai || {};
  aktif.forEach(function (q) {
    if (q.tipe !== 'ESAI' || !file[q.id]) return;
    try {
      var l = lampiranSah_(file[q.id], user, lampiranLama, { untuk: 'ESAI', evaluasiId: ev.id });
      if (l) lampiranEsai[q.id] = l;
    } catch (e) { /* unggahan kedaluwarsa: diabaikan */ }
  });

  var ragu = (Array.isArray(p.ragu) ? p.ragu : []).map(String).filter(function (id, i, arr) { return boleh[id] && arr.indexOf(id) === i; });
  return {
    jawaban: jawaban,
    lampiranEsai: lampiranEsai,
    ragu: ragu,
    posisi: Math.max(0, Math.min(aktif.length - 1, Math.floor(Number(p.posisi) || 0))),
    t: Number(p.t) || 0,
    bagian: j.bagianAktif || 0,
  };
}

/** Peristiwa pelanggaran baru (belum tercatat) dari kiriman siswa. */
function cbtPelanggaranBaru_(j, daftar) {
  if (!Array.isArray(daftar) || !daftar.length) return [];
  var ada = {};
  (j.logPelanggaran || []).forEach(function (x) { if (x && x.id) ada[x.id] = true; });
  var hasil = [];
  daftar.slice(0, 20).forEach(function (x) {
    var id = String((x && x.id) || '').slice(0, 24);
    if (!id || ada[id]) return;
    ada[id] = true;
    hasil.push({
      id: id,
      jenis: String((x && x.jenis) || 'KELUAR').slice(0, 30),
      waktu: sekarangIso_(),
      detik: Math.max(0, Math.min(86400, Math.round(Number(x && x.detik) || 0))),
    });
  });
  return hasil;
}

/** Kumpulkan ujian (di dalam kunci tulis): nilai dihitung dari progres terakhir. */
function cbtSelesaikan_(ev, j, progres, oleh) {
  var soal = soalEvaluasi_(ev.id);
  var jawaban = bersihkanJawabanKuis_(soal, progres.jawaban);
  var nilai = nilaiKuis_(soal, Object.assign({}, j, { jawaban: jawaban, skorEsai: {}, nilaiManual: null }));
  var kini = sekarangIso_();
  var patch = {
    jawaban: jawaban,
    lampiranEsai: progres.lampiranEsai || {},
    progres: { ragu: progres.ragu || [], posisi: progres.posisi || 0, t: progres.t || 0 },
    dikumpulkan: kini,
    terlambat: false,
    nilaiOtomatis: nilai.nilaiOtomatis,
    nilaiAkhir: nilai.nilaiAkhir,
    status: nilai.status,
    aktif: kini,
    terkunci: false,
    diakhiriOleh: oleh || '',
  };
  dbUbah_('Jawaban', j.id, patch);
  cbtHapusCache_(j.id);
  return Object.assign({}, j, patch);
}

/**
 * Di dalam kunci tulis: bila waktu bagian aktif sudah habis, majukan ke bagian berikutnya (waktunya
 * dihitung sejak bagian sebelumnya berakhir); bila waktu ujian habis seluruhnya, kumpulkan otomatis.
 */
function cbtMajukanWaktu_(ev, j, now) {
  var tol = APP.TOLERANSI_KUIS_DETIK * 1000;
  var progres = cbtProgres_(j);
  var kini = Object.assign({}, j);
  var jumlahBagian = ev.waktuPerBagian ? (ev.bagian || []).length : 0;
  for (var aman = 0; aman < 50; aman++) {
    var batas = batasWaktuKuis_(ev, kini);
    if (!batas || now <= new Date(batas).getTime() + tol) break;
    var idx = kini.bagianAktif || 0;
    var tenggatLewat = ev.tenggat && new Date(batas).getTime() >= new Date(ev.tenggat).getTime() + (kini.tambahanMenit || 0) * 60000;
    if (idx < jumlahBagian - 1 && !tenggatLewat) {
      kini.bagianAktif = idx + 1;
      kini.mulaiBagian = batas;
      kini.tambahanMenit = 0;
      continue;
    }
    return cbtSelesaikan_(ev, kini, progres, 'WAKTU');
  }
  if ((kini.bagianAktif || 0) !== (j.bagianAktif || 0)) {
    cbtTulisPermanen_(j.id, Object.assign({}, progres, { ragu: [], posisi: 0 }), {
      bagianAktif: kini.bagianAktif,
      mulaiBagian: kini.mulaiBagian,
      tambahanMenit: 0,
    });
    cbtHapusCache_(j.id);
    return dbCari_('Jawaban', j.id);
  }
  return j;
}

/** Bila waktunya sudah lewat, perbarui percobaan (pindah bagian / kumpulkan otomatis). */
function cbtSegarkan_(ev, j) {
  if (!j || j.status !== 'DIKERJAKAN') return j;
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  if (!batas || now <= new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000) return j;
  return cbtTulis_(function () {
    var segar = dbCari_('Jawaban', j.id);
    if (!segar || segar.status !== 'DIKERJAKAN') return segar || j;
    return cbtMajukanWaktu_(ev, segar, now);
  });
}

/** Lengkapi detail evaluasi untuk ujian CBT yang sedang dikerjakan. */
function cbtIsiDetail_(out, ev, soal, j, ctx) {
  var perangkat = String(ctx.payload.perangkat || '').slice(0, 60);
  if (ev.kunciPerangkat && !j.perangkat && perangkat) {
    // Perangkat pertama setelah pengawas mengizinkan pindah perangkat menjadi perangkat ujian.
    j = cbtTulis_(function () {
      var segar = dbCari_('Jawaban', j.id);
      if (segar && !segar.perangkat) dbUbah_('Jawaban', j.id, { perangkat: perangkat });
      return dbCari_('Jawaban', j.id) || j;
    });
  }
  out.terkunci = !!j.terkunci;
  out.pelanggaran = j.pelanggaran || 0;
  out.batasWaktu = batasWaktuKuis_(ev, j);
  out.minSelesai = ev.minMenit ? new Date(new Date(j.mulai).getTime() + ev.minMenit * 60000).toISOString() : '';
  if (cbtPerangkatLain_(ev, j, perangkat)) {
    out.perangkatLain = true;
    return;
  }
  var daftar = bagianEvaluasi_(ev, soal);
  var idx = ev.waktuPerBagian ? Math.min(j.bagianAktif || 0, daftar.length - 1) : -1;
  out.bagianAktif = idx;
  out.soal = soalUntukSiswa_(soal, ev, j, false, idx >= 0 ? { bagian: daftar[idx].nama, nomorPerBagian: true } : {});
  var pr = cbtProgres_(j);
  var ada = {};
  out.soal.forEach(function (q) { ada[q.id] = true; });
  var saring = function (peta) {
    var o = {};
    Object.keys(peta || {}).forEach(function (k) { if (ada[k]) o[k] = peta[k]; });
    return o;
  };
  out.progres = {
    jawaban: saring(pr.jawaban),
    lampiranEsai: saring(pr.lampiranEsai),
    ragu: (pr.ragu || []).filter(function (id) { return ada[id]; }),
    posisi: pr.posisi || 0,
    t: pr.t || 0,
  };
}

// ---------------------------------------------------------------------------
// Handler siswa
// ---------------------------------------------------------------------------

function cbtEvaluasiSiswa_(ctx) {
  var ev = evaluasiUntukSiswa_(ctx.user, ctx.payload.id);
  if (!ev.cbt || ev.tipe !== 'KUIS') gagal_('Evaluasi ini bukan ujian CBT.');
  return ev;
}

/**
 * Simpan otomatis + denyut (dipanggil berkala oleh layar ujian). Tidak memakai kunci tulis kecuali perlu
 * menulis ke Sheets. Mengembalikan keadaan terbaru: terkunci, batas waktu (mis. setelah tambahan waktu), dll.
 */
function siswaCbtSimpan_(ctx) {
  var p = ctx.payload;
  var ev = cbtEvaluasiSiswa_(ctx);
  var j = p.jawabanId ? dbCariCepat_('Jawaban', String(p.jawabanId)) : null;
  if (!j || j.siswaId !== ctx.user.id || j.evaluasiId !== ev.id) j = jawabanSiswa_(ev.id, ctx.user.id);
  if (!j) gagal_('Mulai ujian terlebih dahulu.');
  if (j.status !== 'DIKERJAKAN') return { status: 'SELESAI' };
  var perangkat = String(p.perangkat || '').slice(0, 60);
  if (cbtPerangkatLain_(ev, j, perangkat)) return { status: 'DIKERJAKAN', perangkatLain: true };

  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  var dalamWaktu = !batas || now <= new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000;
  var lama = cbtProgres_(j);
  var progres = lama;
  var bagianCocok = !ev.waktuPerBagian || (Number(p.bagian) || 0) === (j.bagianAktif || 0);
  var lebihBaru = (Number(p.t) || 0) < (lama.t || 0); // server punya progres lebih baru (mis. dari perangkat lain)
  var diterima = dalamWaktu && bagianCocok && !lebihBaru;
  if (diterima) progres = cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user);
  progres.aktif = sekarangIso_();

  var adaPelanggaran = cbtPelanggaranBaru_(j, p.pelanggaran).length > 0;
  var klaimPerangkat = ev.kunciPerangkat && !j.perangkat && perangkat;
  var lamaTersimpan = !j.aktif || now - new Date(j.aktif).getTime() > APP.CBT_PERMANEN_DETIK * 1000;
  var permanen = adaPelanggaran || klaimPerangkat || lamaTersimpan || !!p.permanen;
  if (!permanen && dalamWaktu) permanen = !cbtTulisCache_(j.id, progres);
  if (permanen) {
    j = cbtTulis_(function () {
      var segar = dbCari_('Jawaban', j.id);
      if (!segar || segar.status !== 'DIKERJAKAN') return segar;
      var patch = {};
      if (ev.kunciPerangkat && !segar.perangkat && perangkat) patch.perangkat = perangkat;
      var baru = cbtPelanggaranBaru_(segar, p.pelanggaran);
      if (baru.length) {
        patch.pelanggaran = (segar.pelanggaran || 0) + baru.length;
        patch.logPelanggaran = (segar.logPelanggaran || []).concat(baru).slice(-CBT_MAKS_LOG);
        if (ev.maksPelanggaran && patch.pelanggaran >= ev.maksPelanggaran) patch.terkunci = true;
      }
      if ((segar.bagianAktif || 0) === (j.bagianAktif || 0)) {
        cbtTulisPermanen_(segar.id, progres, patch);
        cbtTulisCache_(segar.id, progres);
      } else if (Object.keys(patch).length) {
        dbUbah_('Jawaban', segar.id, patch);
      }
      return dbCari_('Jawaban', segar.id);
    }) || j;
  }
  if (!dalamWaktu) j = cbtSegarkan_(ev, j);
  if (!j || j.status !== 'DIKERJAKAN') return { status: 'SELESAI', waktuHabis: true };
  return {
    status: 'DIKERJAKAN',
    tersimpan: diterima ? progres.aktif : '',
    muatUlang: dalamWaktu && (!bagianCocok || lebihBaru),
    terkunci: !!j.terkunci,
    pelanggaran: j.pelanggaran || 0,
    batasWaktu: batasWaktuKuis_(ev, j),
    bagianAktif: ev.waktuPerBagian ? j.bagianAktif || 0 : -1,
    sekarang: sekarangIso_(),
  };
}

/** Kumpulkan ujian CBT (dipanggil dari siswa.evaluasi.kirim, di dalam kunci tulis). */
function cbtKirim_(ctx, ev, j) {
  var p = ctx.payload;
  if (cbtPerangkatLain_(ev, j, p.perangkat)) gagal_('Ujian ini sedang dikerjakan di perangkat lain. Minta pengawas mengizinkan pindah perangkat.');
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  var batasMs = batas ? new Date(batas).getTime() : 0;
  var habis = batas && now > batasMs + APP.TOLERANSI_KUIS_DETIK * 1000;
  var waktuTiba = batas && now >= batasMs - 5000;
  var jumlahBagian = ev.waktuPerBagian ? (ev.bagian || []).length : 0;
  if (habis) {
    var akhir = cbtMajukanWaktu_(ev, j, now);
    if (akhir.status === 'DIKERJAKAN') gagal_('Waktu bagian ini sudah habis. Muat ulang halaman untuk melanjutkan.');
    catatLog_(ctx.user, 'CBT_SELESAI', ev.judul + ' (waktu habis)');
    return { status: akhir.status, nilaiAkhir: akhir.status === 'DINILAI' && nilaiTampil_(ev) ? akhir.nilaiAkhir : null, waktuHabis: true };
  }
  if (jumlahBagian && (j.bagianAktif || 0) < jumlahBagian - 1) gagal_('Masih ada bagian berikutnya. Gunakan tombol "Lanjut ke bagian berikutnya".');
  if (!waktuTiba && ev.minMenit) {
    var boleh = new Date(j.mulai).getTime() + ev.minMenit * 60000;
    if (now < boleh) gagal_('Ujian baru dapat diselesaikan mulai pukul ' + Utilities.formatDate(new Date(boleh), zonaWaktu_(), 'HH.mm') + '.');
  }
  var lama = cbtProgres_(j);
  var progres = (Number(p.t) || 0) >= (lama.t || 0) ? cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user) : lama;
  var hasil = cbtSelesaikan_(ev, j, progres, '');
  catatLog_(ctx.user, 'CBT_SELESAI', ev.judul);
  return { status: hasil.status, nilaiAkhir: hasil.status === 'DINILAI' && nilaiTampil_(ev) ? hasil.nilaiAkhir : null, waktuHabis: false };
}

/** Selesaikan bagian aktif lalu buka bagian berikutnya (ujian berwaktu per bagian). */
function siswaCbtBagian_(ctx) {
  var p = ctx.payload;
  var ev = cbtEvaluasiSiswa_(ctx);
  if (!ev.waktuPerBagian) gagal_('Ujian ini tidak memiliki bagian berwaktu.');
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  if (!j) gagal_('Mulai ujian terlebih dahulu.');
  if (j.status !== 'DIKERJAKAN') return siswaEvaluasiDetail_(ctx);
  if (cbtPerangkatLain_(ev, j, p.perangkat)) gagal_('Ujian ini sedang dikerjakan di perangkat lain. Minta pengawas mengizinkan pindah perangkat.');
  var idx = j.bagianAktif || 0;
  if (Number(p.dari) !== idx) return siswaEvaluasiDetail_(ctx); // sudah berpindah (mis. permintaan terkirim dua kali)
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  if (batas && now > new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000) {
    cbtMajukanWaktu_(ev, j, now);
    return siswaEvaluasiDetail_(ctx);
  }
  var lama = cbtProgres_(j);
  var progres = (Number(p.t) || 0) >= (lama.t || 0) ? cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user) : lama;
  if (idx >= (ev.bagian || []).length - 1) {
    cbtSelesaikan_(ev, j, progres, '');
    catatLog_(ctx.user, 'CBT_SELESAI', ev.judul);
  } else {
    var kini = sekarangIso_();
    cbtTulisPermanen_(j.id, Object.assign({}, progres, { ragu: [], posisi: 0, aktif: kini }), {
      bagianAktif: idx + 1,
      mulaiBagian: kini,
      tambahanMenit: 0,
    });
    cbtHapusCache_(j.id);
  }
  return siswaEvaluasiDetail_(ctx);
}

// ---------------------------------------------------------------------------
// Pengawas (trainer/admin)
// ---------------------------------------------------------------------------

function cbtEvaluasiStaf_(user, id) {
  var ev = evaluasiStaf_(user, id);
  if (!ev.cbt || ev.tipe !== 'KUIS') gagal_('Evaluasi ini bukan ujian CBT.');
  return ev;
}

function cbtTokenBaru_() {
  var t = '';
  for (var i = 0; i < 6; i++) t += CBT_HURUF_TOKEN.charAt(Math.floor(Math.random() * CBT_HURUF_TOKEN.length));
  return t;
}

/** Token: huruf/angka 4–12 karakter (huruf besar). Kosong = tanpa token. */
function cbtTokenSah_(v) {
  var t = String(v || '').trim().toUpperCase();
  if (!t) return '';
  if (!/^[A-Z0-9]{4,12}$/.test(t)) gagal_('Token ujian harus 4–12 huruf/angka tanpa spasi.');
  return t;
}

/** Status pengerjaan semua peserta untuk layar pantau pengawas (diperbarui berkala). */
function trainerCbtPantau_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var soal = soalEvaluasi_(ev.id);
  var bagian = bagianEvaluasi_(ev, soal);
  var now = Date.now();
  var tol = APP.TOLERANSI_KUIS_DETIK * 1000;
  var daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; });
  // Percobaan yang waktunya habis diperbarui lebih dulu (pindah bagian / dikumpulkan otomatis).
  var lewat = daftar.filter(function (j) {
    var b = j.status === 'DIKERJAKAN' ? batasWaktuKuis_(ev, j) : '';
    return b && now > new Date(b).getTime() + tol;
  });
  if (lewat.length) {
    cbtTulis_(function () {
      lewat.forEach(function (j) {
        var segar = dbCari_('Jawaban', j.id);
        if (segar && segar.status === 'DIKERJAKAN') cbtMajukanWaktu_(ev, segar, now);
      });
    });
    daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; });
  }
  var berjalan = daftar.filter(function (j) { return j.status === 'DIKERJAKAN'; });
  var cache = {};
  try {
    var c = CacheService.getScriptCache();
    var kunci = berjalan.map(function (j) { return cbtKunciCache_(j.id); });
    var semua = kunci.length && typeof c.getAll === 'function' ? c.getAll(kunci) : null;
    berjalan.forEach(function (j) {
      var raw = semua ? semua[cbtKunciCache_(j.id)] : c.get(cbtKunciCache_(j.id));
      if (raw) cache[j.id] = JSON.parse(raw);
    });
  } catch (e) { /* cache tidak tersedia: pakai data Sheets */ }

  var perSiswa = indeksBy_(daftar, 'siswaId');
  var anggota = siswaDiKelas_(ev.kelasId);
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ids = anggota.map(function (s) { return s.id; });
  Object.keys(perSiswa).forEach(function (sid) { if (ids.indexOf(sid) < 0) ids.push(sid); });
  var baris = ids.map(function (sid) {
    var s = pengguna[sid];
    var j = perSiswa[sid];
    var b = {
      siswaId: sid,
      nama: s ? s.nama : 'Pengguna terhapus',
      username: s ? s.username : '',
      bukanAnggota: anggota.every(function (a) { return a.id !== sid; }),
      jawabanId: j ? j.id : '',
      status: j ? j.status : 'BELUM',
      jumlahSoal: soal.length,
    };
    if (!j) return b;
    var pr = j.status === 'DIKERJAKAN' ? cbtProgres_(j, cache[j.id] || null) : { jawaban: j.jawaban || {}, ragu: (j.progres || {}).ragu || [], aktif: j.aktif };
    b.terjawab = soal.filter(function (q) { return logicSudahDijawab_(q, (pr.jawaban || {})[q.id]) || (pr.lampiranEsai && pr.lampiranEsai[q.id]); }).length;
    b.ragu = (pr.ragu || []).length;
    b.terkunci = !!j.terkunci;
    b.pelanggaran = j.pelanggaran || 0;
    b.logPelanggaran = (j.logPelanggaran || []).slice(-5);
    b.perangkat = !!j.perangkat;
    b.mulai = j.mulai;
    b.aktif = pr.aktif && String(pr.aktif) > String(j.aktif || '') ? pr.aktif : j.aktif || j.mulai;
    b.tambahanMenit = j.tambahanMenit || 0;
    b.diakhiriOleh = j.diakhiriOleh || '';
    if (j.status === 'DIKERJAKAN') {
      b.batasWaktu = batasWaktuKuis_(ev, j);
      if (ev.waktuPerBagian) {
        b.bagianAktif = j.bagianAktif || 0;
        b.bagianNama = bagian[b.bagianAktif] ? bagian[b.bagianAktif].nama : '';
      }
    } else {
      b.dikumpulkan = j.dikumpulkan;
      b.nilaiAkhir = j.status === 'DINILAI' ? j.nilaiAkhir : null;
      b.skor = skorBagian_(ev, soal, j).poin;
    }
    return b;
  });
  var hitung = function (fn) { return baris.filter(fn).length; };
  return {
    evaluasi: {
      id: ev.id,
      judul: ev.judul,
      mapel: ev.mapel,
      kelasNama: namaDari_(indeksBy_(dbSemua_('Kelas')), ev.kelasId),
      token: ev.token || '',
      terbit: ev.terbit,
      mulai: ev.mulai,
      tenggat: ev.tenggat,
      durasiMenit: ev.durasiMenit,
      waktuPerBagian: !!ev.waktuPerBagian,
      maksPelanggaran: ev.maksPelanggaran || 0,
      kunciPerangkat: !!ev.kunciPerangkat,
      jumlahSoal: soal.length,
      bagian: bagian.map(function (x) { return { nama: x.nama, jumlah: x.jumlah, durasiMenit: x.durasiMenit }; }),
    },
    baris: baris,
    ringkasan: {
      peserta: anggota.length,
      belum: hitung(function (b) { return b.status === 'BELUM' && !b.bukanAnggota; }),
      mengerjakan: hitung(function (b) { return b.status === 'DIKERJAKAN'; }),
      terkunci: hitung(function (b) { return b.status === 'DIKERJAKAN' && b.terkunci; }),
      selesai: hitung(function (b) { return b.status === 'DIKUMPULKAN' || b.status === 'DINILAI'; }),
    },
    sekarang: sekarangIso_(),
  };
}

/** Tindakan pengawas untuk satu peserta. */
function trainerCbtAksi_(ctx) {
  var p = ctx.payload;
  var aksi = vPilihan_(p.aksi, ['BUKA_KUNCI', 'IZINKAN_PERANGKAT', 'TAMBAH_WAKTU', 'AKHIRI'], 'Tindakan');
  var j = dbCari_('Jawaban', String(p.jawabanId || ''));
  if (!j) gagal_('Peserta ujian tidak ditemukan.');
  var ev = cbtEvaluasiStaf_(ctx.user, j.evaluasiId);
  if (j.status !== 'DIKERJAKAN') gagal_('Peserta ini sudah menyelesaikan ujian.');
  var siswa = dbCari_('Pengguna', j.siswaId);
  var nama = siswa ? siswa.nama : j.siswaId;
  var hasil = { ok: true };
  if (aksi === 'BUKA_KUNCI') {
    dbUbah_('Jawaban', j.id, { terkunci: false });
  } else if (aksi === 'IZINKAN_PERANGKAT') {
    dbUbah_('Jawaban', j.id, { perangkat: '' });
  } else if (aksi === 'TAMBAH_WAKTU') {
    var menit = vAngka_(p.menit, 'Tambahan waktu', { wajib: true, bulat: true, min: 1, maks: 180 });
    dbUbah_('Jawaban', j.id, { tambahanMenit: (j.tambahanMenit || 0) + menit });
    hasil.menit = menit;
  } else {
    var akhir = cbtSelesaikan_(ev, j, cbtProgres_(j), 'PENGAWAS');
    hasil.status = akhir.status;
  }
  catatLog_(ctx.user, 'CBT_' + aksi, ev.judul + ' — ' + nama);
  return hasil;
}

/** Akhiri ujian semua peserta yang masih mengerjakan (mis. saat sesi ujian ditutup). */
function trainerCbtAkhiriSemua_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id && j.status === 'DIKERJAKAN'; });
  daftar.forEach(function (j) { cbtSelesaikan_(ev, j, cbtProgres_(j), 'PENGAWAS'); });
  catatLog_(ctx.user, 'CBT_AKHIRI_SEMUA', ev.judul + ' (' + daftar.length + ' peserta)');
  return { jumlah: daftar.length };
}

/** Ganti token ujian (acak bila kosong). Peserta yang sudah mulai tidak terpengaruh. */
function trainerCbtToken_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var token = ctx.payload.hapus ? '' : cbtTokenSah_(ctx.payload.token) || cbtTokenBaru_();
  dbUbah_('Evaluasi', ev.id, { token: token });
  catatLog_(ctx.user, 'CBT_TOKEN', ev.judul);
  return { token: token };
}

/**
 * Umumkan (atau sembunyikan lagi) nilai kuis/ujian yang disembunyikan. Saat diumumkan, siswa yang sudah
 * mengumpulkan dapat dikabari lewat notifikasi.
 */
function trainerEvaluasiUmumkan_(ctx) {
  var p = ctx.payload;
  var ev = evaluasiStaf_(ctx.user, p.id);
  if (ev.tipe !== 'KUIS') gagal_('Hanya nilai kuis/ujian yang dapat diumumkan.');
  var umumkan = vBool_(p.umumkan);
  dbUbah_('Evaluasi', ev.id, { sembunyikanNilai: !umumkan });
  var notifId = '';
  if (umumkan && vBool_(p.kabari) && ev.terbit) {
    var ids = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id && j.status !== 'DIKERJAKAN'; })
      .map(function (j) { return j.siswaId; })
      .slice(0, NOTIF.MAKS_PENGGUNA);
    if (ids.length) {
      notifId = notifBuat_({
        jenis: 'NILAI',
        judul: 'Nilai diumumkan: ' + ev.judul,
        pesan: 'Nilai ' + (ev.cbt ? 'ujian' : 'kuis') + ' "' + ev.judul + '" sudah dapat dilihat di menu Evaluasi.',
        sasaran: 'PENGGUNA',
        sasaranIds: ids,
        tautan: 'evaluasi',
        tautanId: ev.id,
      }, ctx.user);
    }
  }
  catatLog_(ctx.user, umumkan ? 'NILAI_UMUMKAN' : 'NILAI_SEMBUNYIKAN', ev.judul);
  return { sembunyikanNilai: !umumkan, notifId: notifId };
}

// ===== 16_ImporSoal.js =====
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

// ===== 17_UnggahBertahap.js =====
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
  SUMBER: 'File Sumber Soal',
  MATERI: 'Materi',
  ESAI: 'Jawaban Siswa',
  TUGAS: 'Tugas Siswa',
  KONVERSI: 'Konversi Sementara',
};

/** Pastikan pengguna boleh mengunggah untuk tujuan ini; kembalikan evaluasiId terkait (bila ada). */
function izinUnggah_(user, untuk, evaluasiId) {
  if (untuk === 'EVALUASI' || untuk === 'MATERI' || untuk === 'KONVERSI' || untuk === 'SUMBER') {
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
  if (sesi.untuk !== 'SUMBER') {
    try {
      bagikanFile_(DriveApp.getFileById(fileId));
    } catch (e) {
      console.warn('File yang baru diunggah belum dapat dibuka lewat DriveApp: ' + e);
    }
  }
  return { selesai: true, hasil: catatUnggahan_({ fileId: fileId, namaFile: sesi.nama, ukuran: sesi.ukuran, mime: sesi.mime }, ctx.user, sesi.untuk, sesi.evaluasiId) };
}

// ===== 18_Push.js =====
/**
 * Notifikasi push (Web Push, RFC 8030, 8291 & 8292): aplikasi Android (lewat layanan Google Play), LMS di Layar Utama
 * iPhone/iPad (iOS/iPadOS 16.4 atau lebih baru), serta Chrome, Edge, dan Firefox. Pemberitahuan muncul seketika,
 * walaupun LMS sedang ditutup.
 *
 * Cara kerja:
 *   1. Perangkat berlangganan ke layanan push (Apple, Google, Mozilla, Microsoft) dengan kunci publik VAPID server ini,
 *      lalu mendaftarkan alamat langganan dan kunci enkripsinya (push.daftar).
 *   2. Server mengirim satu push konfirmasi yang berisi. Perangkat yang berhasil membukanya melapor (push.siap).
 *   3. Setiap kali notifikasi baru dibuat (pesan trainer/admin, kabar jadwal, materi, PTS, pengingat les), server
 *      mengirim push ke perangkat penerimanya. Isi pesan ikut di dalam push, dienkripsi khusus untuk perangkat itu
 *      (19_PushEnkripsi.js), sehingga langsung ditampilkan tanpa bertanya ke server dan tetap berfungsi setelah
 *      sesi login di perangkat itu habis.
 *   4. Perangkat yang belum melapor (mis. tampilan versi lama) mendapat push KOSONG, lalu mengambil isinya sendiri
 *      lewat notif.ringkas. Cara ini juga dipakai bila layanan push menolak push yang berisi.
 *
 * Setiap push ditandatangani dengan VAPID: JWT ES256 (ECDSA P-256 + SHA-256). Apps Script tidak menyediakan ECDSA, jadi
 * kurva P-256 dihitung di sini dengan BigInt (runtime V8), dengan nonce deterministik RFC 6979. Pasangan kunci dibuat
 * sekali dan disimpan di Script Properties (PUSH_VAPID), tidak pernah di Spreadsheet maupun di repositori.
 */

var PUSH = {
  PROP_KUNCI: 'PUSH_VAPID',
  PROP_ADA: 'PUSH_ADA', // '1' setelah langganan pertama (tab LanggananPush sudah ada)
  PROP_KONTAK: 'PUSH_KONTAK', // alamat situs LMS (https://…), dipakai sebagai kontak (sub) JWT
  PROP_JADWAL: 'PUSH_JADWAL_TERAKHIR', // notifikasi terjadwal yang tampil sampai waktu ini sudah dikirimi push
  TTL_DETIK: 86400,
  JWT_DETIK: 3600, // masa berlaku JWT (Apple menolak lebih dari 24 jam)
  CACHE_JWT_DETIK: 1800,
  MAKS_PER_PENGGUNA: 10,
  MAKS_GAGAL: 5, // galat tetap (400/401/403) berturut-turut sebelum langganan dihapus
  JEDA_UJI_DETIK: 10,
  MAKS_TUNDA_UJI: 10,
  JENDELA_JADWAL_MENIT: 30,
  PER_KIRIM: 100, // perangkat per satu panggilan fetchAll
  MAKS_ITEM: 5, // notifikasi dalam satu push
  PANJANG_PESAN: [400, 200, 100, 40], // dipendekkan bertahap sampai muat dalam satu push
  // Jawaban yang menyangkut alamat langganannya sendiri atau batas kiriman: mengulang push tidak ada gunanya.
  KODE_TETAP: [401, 403, 404, 410, 429],
  // Layanan push Google bisa menjawab 404/410 untuk alamat yang baru saja dibuatnya, lalu mengenalinya beberapa detik
  // kemudian: push konfirmasi diulang dengan jeda (detik) ini, dan alamatnya belum dihapus selama BARU_MENIT.
  JEDA_KONFIRMASI: [2, 4, 6],
  BARU_MENIT: 10,
  // Hanya layanan push resmi browser, agar server tidak dapat dipakai mengirim permintaan ke alamat sembarang.
  POLA_ALAMAT: /^https:\/\/(?:web\.push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9._~:\/?#@!$&'()*+,;=%-]{8,1000}$/,
  antre: [], // notifikasi yang dibuat pada eksekusi ini; push dikirim setelah kunci tulis dilepas
  konfirmasi: [], // langganan yang baru didaftarkan pada eksekusi ini dan menunggu push konfirmasi
  kurva: null,
};

// ---------------------------------------------------------------------------
// Kurva P-256 (secp256r1) dengan BigInt
// ---------------------------------------------------------------------------

function pushKurva_() {
  if (PUSH.kurva) return PUSH.kurva;
  if (typeof BigInt !== 'function') gagal_('Server Apps Script ini belum mendukung notifikasi push (perlu runtime V8).');
  var h = function (s) { return BigInt('0x' + s); };
  PUSH.kurva = {
    p: h('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: h('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    G: { x: h('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), y: h('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5') },
    nol: BigInt(0),
    satu: BigInt(1),
    dua: BigInt(2),
    tiga: BigInt(3),
    empat: BigInt(4),
    delapan: BigInt(8),
  };
  return PUSH.kurva;
}

function pushMod_(a, m) {
  var r = a % m;
  return r < PUSH.kurva.nol ? r + m : r;
}

/** Invers modulo m (m prima) dengan algoritma Euclid diperluas. */
function pushInvers_(a, m) {
  var c = PUSH.kurva;
  var t = c.nol;
  var t1 = c.satu;
  var r = m;
  var r1 = pushMod_(a, m);
  while (r1 !== c.nol) {
    var q = r / r1;
    var s = t - q * t1;
    t = t1;
    t1 = s;
    s = r - q * r1;
    r = r1;
    r1 = s;
  }
  if (r !== c.satu) throw new Error('Bilangan tidak memiliki invers.');
  return t < c.nol ? t + m : t;
}

// Titik dalam koordinat Jacobian {X, Y, Z} (x = X/Z², y = Y/Z³); null = titik tak hingga.

/** 2P (rumus dbl-2001-b untuk a = -3). */
function pushGanda_(P) {
  var c = PUSH.kurva;
  var p = c.p;
  if (!P || P.Y === c.nol) return null;
  var delta = (P.Z * P.Z) % p;
  var gamma = (P.Y * P.Y) % p;
  var beta = (P.X * gamma) % p;
  var alpha = (c.tiga * pushMod_(P.X - delta, p) * (P.X + delta)) % p;
  var X3 = pushMod_(alpha * alpha - c.delapan * beta, p);
  var Z3 = pushMod_((P.Y + P.Z) * (P.Y + P.Z) - gamma - delta, p);
  var Y3 = pushMod_(alpha * (c.empat * beta - X3) - c.delapan * gamma * gamma, p);
  return { X: X3, Y: Y3, Z: Z3 };
}

/** P + Q (rumus add-2007-bl). */
function pushTambah_(P, Q) {
  var c = PUSH.kurva;
  var p = c.p;
  if (!P) return Q;
  if (!Q) return P;
  var Z1Z1 = (P.Z * P.Z) % p;
  var Z2Z2 = (Q.Z * Q.Z) % p;
  var U1 = (P.X * Z2Z2) % p;
  var U2 = (Q.X * Z1Z1) % p;
  var S1 = (((P.Y * Q.Z) % p) * Z2Z2) % p;
  var S2 = (((Q.Y * P.Z) % p) * Z1Z1) % p;
  var H = pushMod_(U2 - U1, p);
  var r = pushMod_(c.dua * (S2 - S1), p);
  if (H === c.nol) return r === c.nol ? pushGanda_(P) : null;
  var I = (c.empat * H * H) % p;
  var J = (H * I) % p;
  var V = (U1 * I) % p;
  var X3 = pushMod_(r * r - J - c.dua * V, p);
  var Y3 = pushMod_(r * (V - X3) - c.dua * S1 * J, p);
  var Z3 = pushMod_((((P.Z + Q.Z) * (P.Z + Q.Z) - Z1Z1 - Z2Z2) % p) * H, p);
  return { X: X3, Y: Y3, Z: Z3 };
}

/** k·P untuk titik afin P {x, y}; hasil afin {x, y} (null bila tak hingga). */
function pushKali_(k, P) {
  var c = pushKurva_();
  var J = { X: P.x, Y: P.y, Z: c.satu };
  var R = null;
  var bit = k.toString(2);
  for (var i = 0; i < bit.length; i++) {
    R = pushGanda_(R);
    if (bit.charAt(i) === '1') R = pushTambah_(R, J);
  }
  if (!R || R.Z === c.nol) return null;
  var zi = pushInvers_(R.Z, c.p);
  var zi2 = (zi * zi) % c.p;
  return { x: (R.X * zi2) % c.p, y: (((R.Y * zi2) % c.p) * zi) % c.p };
}

// ---------------------------------------------------------------------------
// Bita & base64url
// ---------------------------------------------------------------------------

/** BigInt → bita tanpa tanda (big-endian) sepanjang `panjang`. */
function pushKeBytes_(v, panjang) {
  var hex = v.toString(16);
  while (hex.length < panjang * 2) hex = '0' + hex;
  var out = [];
  for (var i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return out;
}

function pushDariBytes_(b) {
  return BigInt('0x' + (bytesKeHex_(b) || '0'));
}

/** Bita 0..255 → bita bertanda (-128..127) seperti Byte[] Apps Script. */
function pushBertanda_(b) {
  var out = [];
  for (var i = 0; i < b.length; i++) {
    var x = b[i] & 255;
    out.push(x > 127 ? x - 256 : x);
  }
  return out;
}

function pushTakBertanda_(b) {
  var out = [];
  for (var i = 0; i < b.length; i++) out.push(b[i] & 255);
  return out;
}

/** base64url tanpa padding dari teks (UTF-8) atau bita. */
function pushB64_(isi) {
  var b64 = typeof isi === 'string' ? Utilities.base64Encode(isi, Utilities.Charset.UTF_8) : Utilities.base64Encode(pushBertanda_(isi));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pushDariB64_(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return pushTakBertanda_(Utilities.base64Decode(s));
}

// ---------------------------------------------------------------------------
// ECDSA P-256 + SHA-256 (nonce RFC 6979) dan pasangan kunci VAPID
// ---------------------------------------------------------------------------

/** Pembangkit nonce k deterministik (RFC 6979 §3.2, qlen = hlen = 256). Setiap panggilan memberi calon berikutnya. */
function pushNonce_(d, h1, n) {
  var x = pushKeBytes_(d, 32);
  var h = pushKeBytes_(pushDariBytes_(h1) % n, 32);
  var V = [];
  var K = [];
  for (var i = 0; i < 32; i++) {
    V.push(1);
    K.push(0);
  }
  K = pushHmacBita_(K, V.concat([0], x, h));
  V = pushHmacBita_(K, V);
  K = pushHmacBita_(K, V.concat([1], x, h));
  V = pushHmacBita_(K, V);
  var pertama = true;
  return function () {
    for (;;) {
      if (!pertama) {
        K = pushHmacBita_(K, V.concat([0]));
        V = pushHmacBita_(K, V);
      }
      pertama = false;
      V = pushHmacBita_(K, V);
      var k = pushDariBytes_(V);
      if (k >= PUSH.kurva.satu && k < n) return k;
    }
  };
}

/** Tanda tangan ECDSA P-256/SHA-256 atas teks `pesan` dengan kunci privat (hex). Hasil: 64 bita r‖s. */
function pushTandaTangan_(pesan, dHex) {
  var c = pushKurva_();
  var d = BigInt('0x' + dHex);
  var h1 = pushSha256Bita_(pushUtf8_(pesan));
  var e = pushDariBytes_(h1);
  var berikut = pushNonce_(d, h1, c.n);
  for (var i = 0; i < 16; i++) {
    var k = berikut();
    var R = pushKali_(k, c.G);
    var r = R ? R.x % c.n : c.nol;
    if (r === c.nol) continue;
    var s = (pushInvers_(k, c.n) * ((e + r * d) % c.n)) % c.n;
    if (s === c.nol) continue;
    return pushKeBytes_(r, 32).concat(pushKeBytes_(s, 32));
  }
  throw new Error('Tanda tangan push gagal dibuat.');
}

/** Pasangan kunci dari kunci privat d (BigInt): {d: hex, pub: base64url titik tak terkompresi 65 bita}. */
function pushKunciDari_(d) {
  var c = pushKurva_();
  var Q = pushKali_(d, c.G);
  return { d: bytesKeHex_(pushKeBytes_(d, 32)), pub: pushB64_([4].concat(pushKeBytes_(Q.x, 32), pushKeBytes_(Q.y, 32))) };
}

/** Kunci privat acak: SHA-256 dari beberapa UUID acak (SecureRandom) + waktu; diulang bila di luar [1, n-1]. */
function pushKunciBaru_() {
  var c = pushKurva_();
  for (var i = 0; i < 16; i++) {
    var bahan = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Date.now(), Math.random(), i].join('|');
    var d = pushDariBytes_(pushSha256Bita_(pushUtf8_(bahan)));
    if (d > c.nol && d < c.n) return pushKunciDari_(d);
  }
  throw new Error('Kunci push gagal dibuat.');
}

function pushKunciBaca_(teks) {
  try {
    var k = JSON.parse(teks || 'null');
    return k && /^[0-9a-f]{64}$/.test(k.d) && /^[A-Za-z0-9_-]{87}$/.test(k.pub) ? k : null;
  } catch (e) {
    return null;
  }
}

/** Pasangan kunci VAPID server. buat = true: dibuat (sekali saja, di dalam kunci) bila belum ada. */
function pushKunci_(buat) {
  var props = PropertiesService.getScriptProperties();
  var k = pushKunciBaca_(props.getProperty(PUSH.PROP_KUNCI));
  if (k || !buat) return k;
  return denganKunci_(function () {
    var ada = pushKunciBaca_(props.getProperty(PUSH.PROP_KUNCI));
    if (ada) return ada;
    var baru = pushKunciBaru_();
    props.setProperty(PUSH.PROP_KUNCI, JSON.stringify(baru));
    return baru;
  });
}

// ---------------------------------------------------------------------------
// VAPID (RFC 8292) & pengiriman
// ---------------------------------------------------------------------------

/** Origin layanan push dari alamat langganan, mis. https://web.push.apple.com */
function pushAsal_(alamat) {
  var m = /^(https:\/\/[^\/?#]+)/.exec(String(alamat || ''));
  return m ? m[1] : '';
}

function pushKontak_() {
  var s = PropertiesService.getScriptProperties().getProperty(PUSH.PROP_KONTAK);
  return s && /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(s) ? s : 'https://script.google.com';
}

/** JWT VAPID untuk satu layanan push (aud), disimpan di cache ±30 menit agar tidak menandatangani berulang. */
function pushJwt_(aud, kunci) {
  var cache = CacheService.getScriptCache();
  var ck = 'pushjwt:' + kunci.pub.slice(0, 16) + ':' + aud;
  var ada = null;
  try {
    ada = cache.get(ck);
  } catch (e) {
    ada = null;
  }
  if (ada) return ada;
  var masukan = pushB64_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
    pushB64_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + PUSH.JWT_DETIK, sub: pushKontak_() }));
  var jwt = masukan + '.' + pushB64_(pushTandaTangan_(masukan, kunci.d));
  try {
    cache.put(ck, jwt, PUSH.CACHE_JWT_DETIK);
  } catch (e) {
    // abaikan
  }
  return jwt;
}

/** Keterangan singkat jawaban layanan push yang gagal (tanpa alamat apa pun). */
function pushAlasan_(kode, res) {
  var isi = '';
  try {
    isi = String(res.getContentText() || '');
  } catch (e) {
    isi = '';
  }
  try {
    var j = JSON.parse(isi);
    isi = j.reason || j.message || (j.error && (j.error.message || j.error)) || isi;
  } catch (e) {
    // bukan JSON
  }
  isi = String(isi).replace(/\b(?:https?|wss?):\/\/\S+/gi, '[alamat]').replace(/\s+/g, ' ').trim().slice(0, 120);
  return 'HTTP ' + kode + (isi ? ': ' + isi : '');
}

/** Satu permintaan push. badan = isi terenkripsi (bita), atau null untuk push kosong. */
function pushPermintaan_(alamat, kunci, badan) {
  var kepala = {
    Authorization: 'vapid t=' + pushJwt_(pushAsal_(alamat), kunci) + ', k=' + kunci.pub,
    TTL: String(PUSH.TTL_DETIK),
    Urgency: 'high',
  };
  if (badan) kepala['Content-Encoding'] = 'aes128gcm';
  // Push kosong yang belum terkirim (HP mati/tanpa sinyal) cukup satu yang terbaru. Push berisi tidak diberi Topic,
  // agar pesan yang satu tidak menggantikan pesan yang lain.
  else kepala.Topic = 'nura-lms';
  return {
    url: alamat,
    method: 'post',
    headers: kepala,
    // Badan kosong ditulis eksplisit agar "Content-Length: 0" ikut terkirim: layanan push Google menolak POST tanpa
    // Content-Length (HTTP 411).
    payload: badan ? pushBertanda_(badan) : '',
    contentType: 'application/octet-stream',
    muteHttpExceptions: true,
    followRedirects: false,
  };
}

/** Kirim semua permintaan sekaligus. Hasil sejajar: jawaban, atau null bila layanan tidak dapat dihubungi. */
function pushFetch_(permintaan) {
  try {
    return UrlFetchApp.fetchAll(permintaan);
  } catch (e) {
    // Satu alamat bermasalah menggagalkan seluruh fetchAll: kirim satu per satu.
    return permintaan.map(function (q) {
      try {
        return UrlFetchApp.fetch(q.url, q);
      } catch (e2) {
        return null;
      }
    });
  }
}

/**
 * Kirim push ke daftar langganan. isiUntuk(langganan) memberi teks isinya ('' = push kosong). Push yang gagal bukan
 * karena alamatnya (isi ditolak, gangguan sementara) diulang sekali sebagai push kosong, kecuali `sekali`.
 * Tidak melempar galat. Hasil sejajar dengan masukan: [{kode, ok, alasan, isi}] (kode 0 = tidak terkirim; isi = push
 * diterima beserta isinya).
 */
function pushKirimKe_(daftar, isiUntuk, sekali) {
  if (!daftar.length) return [];
  var kunci;
  try {
    kunci = pushKunci_(false);
  } catch (e) {
    kunci = null;
  }
  if (!kunci) return daftar.map(function () { return { kode: 0, ok: false, alasan: 'Kunci push server belum dibuat.', isi: false }; });
  var hasil = [];
  for (var i = 0; i < daftar.length; i += PUSH.PER_KIRIM) hasil = hasil.concat(pushKirimKelompok_(daftar.slice(i, i + PUSH.PER_KIRIM), kunci, isiUntuk, sekali));
  return hasil;
}

function pushKirimKelompok_(daftar, kunci, isiUntuk, sekali) {
  var berisi = [];
  var permintaan;
  try {
    var sementara = null; // satu pasangan kunci sekali pakai untuk satu kelompok kiriman
    permintaan = daftar.map(function (l, i) {
      var badan = null;
      var teks = isiUntuk ? isiUntuk(l) : '';
      if (teks) {
        try {
          sementara = sementara || pushKunciBaru_();
          badan = pushEnkripsi_(teks, l.p256dh, l.auth, sementara);
        } catch (e) {
          console.warn('Isi push tidak dapat dienkripsi: ' + (e && e.message ? e.message : e));
        }
      }
      berisi[i] = !!badan;
      return pushPermintaan_(l.endpoint, kunci, badan);
    });
  } catch (e) {
    var alasan = 'Tanda tangan push gagal: ' + (e && e.message ? e.message : e);
    return daftar.map(function () { return { kode: 0, ok: false, alasan: alasan, isi: false }; });
  }
  var baca = function (r, i, adaIsi) {
    var kode = r ? r.getResponseCode() : 0;
    var ok = kode >= 200 && kode < 300;
    return { kode: kode, ok: ok, alasan: ok ? '' : r ? pushAlasan_(kode, r) : 'Layanan push tidak dapat dihubungi.', isi: ok && adaIsi };
  };
  var hasil = pushFetch_(permintaan).map(function (r, i) { return baca(r, i, berisi[i]); });
  if (sekali) return hasil;
  var ulang = [];
  hasil.forEach(function (h, i) {
    if (!h.ok && PUSH.KODE_TETAP.indexOf(h.kode) < 0 && (berisi[i] || !h.kode || h.kode >= 500)) ulang.push(i);
  });
  if (ulang.length) {
    pushFetch_(ulang.map(function (i) { return pushPermintaan_(daftar[i].endpoint, kunci, null); })).forEach(function (r, j) {
      var h = baca(r, ulang[j], false);
      if (h.ok && berisi[ulang[j]]) h.alasanIsi = hasil[ulang[j]].alasan;
      hasil[ulang[j]] = h;
    });
  }
  return hasil;
}

/** Potong teks paling panjang n karakter tanpa membelah emoji. */
function pushPotong_(teks, n) {
  var s = String(teks || '');
  if (s.length <= n) return s;
  var c = s.charCodeAt(n - 2);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? n - 2 : n - 1) + '…';
}

/**
 * Isi push (JSON) untuk satu pengguna: {v, u: id pengguna, w: waktu server (ms), item: [notifikasi, terbaru lebih dulu]}.
 * siap (opsional) = id langganan pada push konfirmasi. Pesan dipendekkan seperlunya agar muat dalam satu push.
 */
function pushIsi_(userId, daftar, siap) {
  var o = { v: 1, u: userId, w: Date.now() };
  if (siap) o.siap = siap;
  var pilih = daftar.slice().sort(notifUrutBaru_).slice(0, PUSH.MAKS_ITEM);
  var susun = function (n) {
    o.item = pilih.map(function (x) {
      return {
        id: x.id,
        jenis: x.jenis || 'PESAN',
        judul: x.judul,
        pesan: pushPotong_(x.pesan, n),
        pengirim: x.pengirimNama || 'Sistem',
        tampil: x.tampil,
        tautan: x.tautan || '',
        tautanId: x.tautanId || '',
      };
    });
    return JSON.stringify(o);
  };
  var teks = '';
  for (var i = 0; i < PUSH.PANJANG_PESAN.length; i++) {
    teks = susun(PUSH.PANJANG_PESAN[i]);
    if (pushUtf8_(teks).length <= PUSH_ISI.MAKS_BITA) return teks;
  }
  while (pilih.length > 1 && pushUtf8_(teks).length > PUSH_ISI.MAKS_BITA) {
    pilih.pop();
    teks = susun(PUSH.PANJANG_PESAN[PUSH.PANJANG_PESAN.length - 1]);
  }
  return teks;
}

// ---------------------------------------------------------------------------
// Langganan (tab LanggananPush)
// ---------------------------------------------------------------------------

function pushAdaLangganan_() {
  try {
    return PropertiesService.getScriptProperties().getProperty(PUSH.PROP_ADA) === '1';
  } catch (e) {
    return false;
  }
}

function pushSemuaLangganan_() {
  return pushAdaLangganan_() ? dbSemua_('LanggananPush') : [];
}

function pushAlamatSah_(v) {
  var s = typeof v === 'string' ? v.trim() : '';
  if (!PUSH.POLA_ALAMAT.test(s)) gagal_('Alamat langganan push tidak dikenal. Gunakan Safari (iPhone/iPad, dari Layar Utama), Chrome, Edge, atau Firefox.');
  return s;
}

/** Sidik jari token sesi, dicatat bersama langganan agar langganan ikut dilepas saat sesi itu diakhiri. */
function pushSidikSesi_(token) {
  return token ? bytesKeHex_(pushSha256Bita_(pushUtf8_(token))).slice(0, 32) : '';
}

/**
 * Sesi diakhiri (keluar dari akun, sandi diganti/direset, akun dinonaktifkan): perangkatnya tidak boleh menerima isi
 * pesan lagi. cocok(langganan) memilih yang dilepas. Sesi yang habis dengan sendirinya setelah 14 hari tidak lewat
 * sini, jadi notifikasi di perangkat itu tetap datang sampai pemiliknya keluar dari akun.
 */
function pushLepasSesi_(cocok) {
  if (!pushAdaLangganan_()) return 0;
  var ids = dbFilter_('LanggananPush', function (l) { return !!l.sesi && cocok(l); }).map(function (l) { return l.id; });
  return ids.length ? dbHapusBanyak_('LanggananPush', ids) : 0;
}

function pushNamaPerangkat_(v) {
  return String(v || '').replace(/[^\w .,()\/·+-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Perangkat';
}

function pushAlamatMati_(kode) {
  return kode === 404 || kode === 410;
}

/**
 * Catat hasil pengiriman: alamat yang sudah tidak berlaku (404/410) dihapus, kecuali baru saja didaftarkan; galat tetap
 * (400/401/403) dihitung dan langganan dihapus setelah PUSH.MAKS_GAGAL kali berturut-turut. Penulisan hanya terjadi
 * bila ada yang berubah. uji = hasil uji (selalu dicatat); sesudah (opsional) dijalankan di dalam kunci yang sama.
 */
function pushCatatHasil_(langganan, hasil, uji, sesudah) {
  var hapus = [];
  var ubah = [];
  var sekarang = sekarangIso_();
  hasil.forEach(function (h, i) {
    var l = langganan[i];
    var gagal = Number(l.gagal) || 0;
    if (pushAlamatMati_(h.kode) && Date.now() - notifMs_(l.diperbarui) >= PUSH.BARU_MENIT * 60000) {
      hapus.push(l.id);
    } else if (h.kode === 400 || h.kode === 401 || h.kode === 403) {
      if (gagal + 1 >= PUSH.MAKS_GAGAL) hapus.push(l.id);
      else ubah.push({ id: l.id, gagal: gagal + 1, kodeTerakhir: h.kode });
    } else if (h.ok && (gagal || uji)) {
      ubah.push({ id: l.id, gagal: 0, kodeTerakhir: h.kode });
    } else if (uji) {
      ubah.push({ id: l.id, kodeTerakhir: h.kode });
    }
  });
  if (uji) ubah.forEach(function (x) { x.ujiTerakhir = sekarang; });
  if (!hapus.length && !ubah.length && !sesudah) return;
  try {
    waDalamKunci_(function () {
      var ada = indeksBy_(dbSemua_('LanggananPush'));
      var hapusAda = hapus.filter(function (id) { return ada[id]; });
      var ubahAda = ubah.filter(function (x) { return ada[x.id] && hapus.indexOf(x.id) < 0; });
      if (ubahAda.length) dbUbahBanyak_('LanggananPush', ubahAda);
      if (hapusAda.length) dbHapusBanyak_('LanggananPush', hapusAda);
      if (sesudah) sesudah();
    });
  } catch (e) {
    console.warn('Hasil push tidak tercatat: ' + (e && e.message ? e.message : e));
  }
}

// ---------------------------------------------------------------------------
// Pengiriman otomatis
// ---------------------------------------------------------------------------

/** Dipanggil setiap kali satu notifikasi ditulis (notifBuat_, notifKirim_). */
function pushCatat_(n) {
  PUSH.antre.push(n);
}

/** Kirim push ke semua perangkat penerima daftar notifikasi. Hasil {perangkat, terkirim, gagal}. */
function pushKirimNotif_(daftar) {
  var pengguna = dbSemua_('Pengguna');
  var petaStaf = notifPetaKelasStaf_();
  var kiriman = {}; // id pengguna -> notifikasi untuknya
  daftar.forEach(function (n) {
    notifPenerima_(n, pengguna, petaStaf).forEach(function (u) { (kiriman[u.id] = kiriman[u.id] || []).push(n); });
  });
  var sudah = {};
  var langganan = pushSemuaLangganan_().filter(function (l) {
    if (!kiriman[l.userId] || !l.endpoint || sudah[l.endpoint]) return false;
    sudah[l.endpoint] = true;
    return true;
  });
  if (!langganan.length) return { perangkat: 0, terkirim: 0, gagal: 0 };
  var hasil = pushKirimKe_(langganan, function (l) { return l.siap ? pushIsi_(l.userId, kiriman[l.userId]) : ''; });
  pushCatatHasil_(langganan, hasil, false);
  var ok = hasil.filter(function (h) { return h.ok; }).length;
  return { perangkat: langganan.length, terkirim: ok, gagal: hasil.length - ok };
}

/**
 * Push konfirmasi untuk langganan yang baru didaftarkan: berisi id langganannya, terenkripsi. Perangkat yang berhasil
 * membukanya melapor lewat push.siap. Tidak diulang sebagai push kosong, karena tidak ada pesan yang perlu diambil.
 * Alamat baru yang belum dikenal layanan push dicoba lagi beberapa detik kemudian (dijalankan di luar kunci tulis).
 */
function pushKirimKonfirmasi_() {
  var daftar = PUSH.konfirmasi;
  PUSH.konfirmasi = [];
  if (!daftar.length) return;
  try {
    var kirim = function (d) { return pushKirimKe_(d, function (l) { return pushIsi_(l.userId, [], l.id); }, true); };
    var hasil = kirim(daftar);
    PUSH.JEDA_KONFIRMASI.forEach(function (detik) {
      var ulang = daftar.map(function (l, i) { return i; }).filter(function (i) { return pushAlamatMati_(hasil[i].kode); });
      if (!ulang.length) return;
      Utilities.sleep(detik * 1000);
      kirim(ulang.map(function (i) { return daftar[i]; })).forEach(function (h, j) { hasil[ulang[j]] = h; });
    });
    // Isi yang ditolak (400/413/415) bukan kesalahan alamatnya: perangkat tetap dilayani dengan push kosong.
    pushCatatHasil_(daftar, hasil.map(function (h) { return h.kode === 400 || h.kode === 413 || h.kode === 415 ? { kode: 0, ok: false } : h; }), false);
  } catch (e) {
    console.warn('Push konfirmasi gagal dikirim: ' + (e && e.message ? e.message : e));
  }
}

/**
 * Setelah aksi selesai dan kunci tulis dilepas: kirim push untuk notifikasi yang dibuat aksi itu dan sudah tampil
 * (notifikasi terjadwal menunggu pushTerjadwal_). Tidak pernah melempar galat.
 */
function pushKirimAntrean_() {
  if (PUSH.konfirmasi.length) pushKirimKonfirmasi_();
  var antre = PUSH.antre;
  PUSH.antre = [];
  if (!antre.length || !pushAdaLangganan_()) return null;
  try {
    var batas = Date.now() + 60000;
    var siap = antre.filter(function (n) { return notifMs_(n.tampil) <= batas; });
    return siap.length ? pushKirimNotif_(siap) : null;
  } catch (e) {
    console.warn('Notifikasi push gagal dikirim: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/**
 * Pemicu waktu: kirim push untuk notifikasi terjadwal yang waktunya sudah tiba sejak putaran sebelumnya.
 * Notifikasi biasa sudah dikirimi push oleh aksi yang membuatnya. Tidak pernah melempar galat.
 */
function pushTerjadwal_(now) {
  now = now || Date.now();
  if (!pushAdaLangganan_()) return null;
  try {
    var props = PropertiesService.getScriptProperties();
    var awal = denganKunci_(function () {
      var a = notifMs_(props.getProperty(PUSH.PROP_JADWAL) || '') || now - 15 * 60000;
      props.setProperty(PUSH.PROP_JADWAL, new Date(Math.max(a, now)).toISOString());
      return Math.max(a, now - PUSH.JENDELA_JADWAL_MENIT * 60000);
    });
    if (awal >= now) return null;
    var daftar = dbFilter_('Notifikasi', function (n) {
      var t = notifMs_(n.tampil);
      return t > awal && t <= now && t - notifMs_(n.dibuat) > 60000;
    });
    return daftar.length ? pushKirimNotif_(daftar) : null;
  } catch (e) {
    console.warn('Push notifikasi terjadwal gagal: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/** Pemeliharaan harian: hapus langganan milik pengguna yang sudah dihapus atau dinonaktifkan. */
function pushPangkas_() {
  if (!pushAdaLangganan_()) return 0;
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ids = dbFilter_('LanggananPush', function (l) { return !pengguna[l.userId] || !pengguna[l.userId].aktif; }).map(function (l) { return l.id; });
  return ids.length ? dbHapusBanyak_('LanggananPush', ids) : 0;
}

// ---------------------------------------------------------------------------
// API (semua peran)
// ---------------------------------------------------------------------------

/** Kunci publik VAPID (dibuat bila belum ada) + apakah alamat langganan payload.endpoint terdaftar untuk akun ini. */
function pushKunciApi_(ctx) {
  var k = pushKunci_(true);
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  var milik = pushSemuaLangganan_().filter(function (l) { return l.userId === ctx.user.id; });
  var ini = alamat ? milik.filter(function (l) { return l.endpoint === alamat; })[0] : null;
  return {
    kunci: k.pub,
    terdaftar: !!ini,
    perangkat: milik.length,
    siap: !!(ini && ini.siap), // isi pesan ikut di dalam push
    uji: ini && ini.ujiTerakhir ? { waktu: ini.ujiTerakhir, kode: ini.kodeTerakhir } : null,
  };
}

/**
 * Daftarkan (atau perbarui) langganan push perangkat ini untuk pengguna yang sedang masuk.
 * payload: {endpoint, kunci (kunci publik yang dipakai berlangganan), p256dh & auth (kunci enkripsi perangkat, boleh
 * kosong), perangkat, asal (origin situs)}. Hasil `terakhir` = waktu notifikasi terbaru di kotak masuk, agar perangkat
 * tidak memunculkan pesan lama; `siap` = isi pesan sudah ikut di dalam push (bila tidak, push konfirmasi menyusul).
 */
function pushDaftar_(ctx) {
  var u = ctx.user;
  var p = ctx.payload;
  var alamat = pushAlamatSah_(p.endpoint);
  var k = pushKunci_(true);
  if (p.kunci !== k.pub) return { terdaftar: false, kunciBerubah: true, kunci: k.pub };
  var props = PropertiesService.getScriptProperties();
  var asal = typeof p.asal === 'string' ? p.asal.trim().toLowerCase() : '';
  if (/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(asal) && props.getProperty(PUSH.PROP_KONTAK) !== asal) props.setProperty(PUSH.PROP_KONTAK, asal);
  var pertama = !pushAdaLangganan_();
  var semua = dbSemua_('LanggananPush');
  var sekarang = sekarangIso_();
  var perangkat = pushNamaPerangkat_(p.perangkat);
  var berkunci = !!pushTitik_(p.p256dh) && !!pushRahasia_(p.auth);
  var data = { userId: u.id, endpoint: alamat, perangkat: perangkat, diperbarui: sekarang, gagal: 0, p256dh: berkunci ? p.p256dh : '', auth: berkunci ? p.auth : '', siap: false, sesi: pushSidikSesi_(ctx.token) };
  var ada = semua.filter(function (l) { return l.endpoint === alamat; });
  if (ada.length) {
    data.id = ada[0].id;
    data.siap = berkunci && !!ada[0].siap && ada[0].p256dh === data.p256dh && ada[0].auth === data.auth;
    dbUbah_('LanggananPush', data.id, data);
    if (ada.length > 1) dbHapusBanyak_('LanggananPush', ada.slice(1).map(function (l) { return l.id; }));
  } else {
    var milik = semua.filter(function (l) { return l.userId === u.id; }).sort(function (a, b) { return notifMs_(a.diperbarui) - notifMs_(b.diperbarui); });
    if (milik.length >= PUSH.MAKS_PER_PENGGUNA) {
      dbHapusBanyak_('LanggananPush', milik.slice(0, milik.length - PUSH.MAKS_PER_PENGGUNA + 1).map(function (l) { return l.id; }));
    }
    data.id = idBaru_('LP');
    dbTambah_('LanggananPush', Object.assign({ dibuat: sekarang, kodeTerakhir: null, ujiTerakhir: '' }, data));
  }
  if (berkunci && !data.siap) PUSH.konfirmasi.push(data);
  if (pertama) {
    props.setProperty(PUSH.PROP_ADA, '1');
    pastikanPemicuBerkala_(true); // notifikasi terjadwal dikirimi push oleh pemicu waktu
  }
  var kotak = notifKotakMasuk_(u, Date.now());
  return { terdaftar: true, siap: data.siap, terakhir: kotak.length ? kotak[0].tampil : '', perangkat: dbFilter_('LanggananPush', function (l) { return l.userId === u.id; }).length };
}

/** Perangkat berhasil membuka push konfirmasi (payload.id berasal dari isinya): isi pesan mulai ikut di dalam push. */
function pushSiap_(ctx) {
  var id = String(ctx.payload.id || '');
  var l = id && pushAdaLangganan_() ? dbCari_('LanggananPush', id) : null;
  if (!l || l.userId !== ctx.user.id || !l.p256dh) return { siap: false };
  if (!l.siap) dbUbah_('LanggananPush', id, { siap: true });
  return { siap: true };
}

/** Lepas langganan (mis. saat keluar dari akun atau notifikasi push dimatikan). */
function pushHapus_(ctx) {
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  if (!alamat || !pushAdaLangganan_()) return { dihapus: 0 };
  var ids = dbFilter_('LanggananPush', function (l) { return l.endpoint === alamat; }).map(function (l) { return l.id; });
  return { dihapus: ids.length ? dbHapusBanyak_('LanggananPush', ids) : 0 };
}

/**
 * Uji: buat notifikasi uji di kotak masuk pengguna, tunggu payload.tunda detik (agar sempat menutup LMS / mengunci
 * layar), lalu kirim push ke perangkat ini saja. Hasil {kode, ok, alasan} dari layanan push.
 */
function pushUji_(ctx) {
  var u = ctx.user;
  var alamat = typeof ctx.payload.endpoint === 'string' ? ctx.payload.endpoint : '';
  var l = alamat ? pushSemuaLangganan_().filter(function (x) { return x.endpoint === alamat && x.userId === u.id; })[0] : null;
  if (!l) gagal_('Perangkat ini belum terdaftar untuk notifikasi push. Ketuk "Aktifkan notifikasi push" lebih dulu.');
  var cache = CacheService.getScriptCache();
  if (cache.get('pushuji:' + u.id)) gagal_('Tunggu beberapa detik sebelum mengirim uji lagi.');
  cache.put('pushuji:' + u.id, '1', PUSH.JEDA_UJI_DETIK);
  waDalamKunci_(function () {
    notifBuat_({
      jenis: 'SISTEM',
      judul: 'Uji notifikasi push',
      pesan: 'Notifikasi push di perangkat ini berfungsi. Pesan baru dan pengingat les akan muncul seperti ini walaupun Nura LMS sedang ditutup.',
      sasaran: 'PENGGUNA',
      sasaranIds: [u.id],
    }, null);
  });
  var n = PUSH.antre;
  PUSH.antre = []; // dikirim di bawah ini, hanya ke perangkat ini
  var tunda = Math.max(0, Math.min(PUSH.MAKS_TUNDA_UJI, Math.round(Number(ctx.payload.tunda) || 0)));
  if (tunda) Utilities.sleep(tunda * 1000);
  var h = pushKirimKe_([l], function () { return l.siap ? pushIsi_(u.id, n) : ''; })[0];
  pushCatatHasil_([l], [h], true, function () { catatLog_(u, 'PUSH_UJI', { perangkat: l.perangkat, kode: h.kode, isi: h.isi ? 'ya' : h.alasanIsi || 'tidak' }); });
  return { kode: h.kode, ok: h.ok, isi: h.isi, alasan: h.alasan, layanan: pushAsal_(l.endpoint).replace(/^https:\/\//, '') };
}

// ===== 19_PushEnkripsi.js =====
/**
 * Enkripsi isi notifikasi push (RFC 8291, pengodean aes128gcm RFC 8188).
 *
 * Isi pesan ikut di dalam push agar perangkat menampilkannya seketika, tanpa bertanya lagi ke server. Isinya
 * dienkripsi dengan kunci milik perangkat penerima (p256dh & auth dari langganannya); layanan push (Apple, Google,
 * Mozilla, Microsoft) hanya meneruskan data acak yang tidak dapat mereka baca.
 *
 * Apps Script tidak menyediakan ECDH, HKDF, maupun AES-GCM. Semuanya dihitung dengan JavaScript biasa, tanpa memanggil
 * layanan Utilities berulang kali, sehingga mengirim ke ratusan perangkat tetap cepat. Semua bita di sini 0..255.
 */

var PUSH_ISI = {
  REKAMAN: 4096, // ukuran rekaman (rs) RFC 8188; layanan push menolak badan lebih dari 4096 bita
  MAKS_BITA: 3000, // isi sebelum dienkripsi
  B: '5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b', // tetapan b kurva P-256
  sha: [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ],
  aes: null,
};

// ---------------------------------------------------------------------------
// Teks & SHA-256
// ---------------------------------------------------------------------------

/** Teks → bita UTF-8 (emoji yang terpotong separuh menjadi U+FFFD). */
function pushUtf8_(teks) {
  var s = String(teks);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdfff) {
      var d = c < 0xdc00 ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      } else {
        c = 0xfffd;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** SHA-256 dari bita. */
function pushSha256Bita_(b) {
  var K = PUSH_ISI.sha;
  var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  var n = b.length;
  var blok = Math.ceil((n + 9) / 64);
  var w = [];
  for (var i = 0; i < blok; i++) {
    for (var j = 0; j < 16; j++) {
      var v = 0;
      for (var p = i * 64 + j * 4, k = 0; k < 4; k++, p++) v = (v << 8) | (p < n ? b[p] & 255 : p === n ? 128 : 0);
      w[j] = v;
    }
    if (i === blok - 1) {
      w[14] = Math.floor(n / 0x20000000);
      w[15] = (n * 8) | 0;
    }
    for (j = 16; j < 64; j++) {
      var x = w[j - 15];
      var y = w[j - 2];
      var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
    }
    var h = H.slice();
    for (j = 0; j < 64; j++) {
      var e = h[4];
      var a = h[0];
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var t1 = (h[7] + S1 + ((e & h[5]) ^ (~e & h[6])) + K[j] + w[j]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var t2 = (S0 + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]))) | 0;
      h = [(t1 + t2) | 0, a, h[1], h[2], (h[3] + t1) | 0, e, h[5], h[6]];
    }
    for (j = 0; j < 8; j++) H[j] = (H[j] + h[j]) | 0;
  }
  return pushDariKata_(H);
}

/** Kata 32-bit → bita (big-endian). */
function pushDariKata_(kata) {
  var out = [];
  for (var i = 0; i < kata.length; i++) out.push((kata[i] >>> 24) & 255, (kata[i] >>> 16) & 255, (kata[i] >>> 8) & 255, kata[i] & 255);
  return out;
}

function pushKeKata_(b, awal) {
  return [0, 4, 8, 12].map(function (o) { return (b[awal + o] << 24) | (b[awal + o + 1] << 16) | (b[awal + o + 2] << 8) | b[awal + o + 3]; });
}

/** HMAC-SHA-256 (RFC 2104). */
function pushHmacBita_(kunci, data) {
  var k = kunci.length > 64 ? pushSha256Bita_(kunci) : kunci;
  var dalam = [];
  var luar = [];
  for (var i = 0; i < 64; i++) {
    dalam.push((k[i] || 0) ^ 0x36);
    luar.push((k[i] || 0) ^ 0x5c);
  }
  return pushSha256Bita_(luar.concat(pushSha256Bita_(dalam.concat(data))));
}

/** HKDF-SHA-256 (RFC 5869) dengan keluaran paling panjang 32 bita. */
function pushHkdf_(garam, ikm, info, panjang) {
  return pushHmacBita_(pushHmacBita_(garam, ikm), info.concat([1])).slice(0, panjang);
}

/** Bita acak: beberapa UUID acak (SecureRandom) diperas dengan SHA-256. */
function pushAcak_(panjang) {
  var benih = pushSha256Bita_(pushUtf8_([Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Date.now(), Math.random()].join('|')));
  var out = [];
  for (var i = 0; out.length < panjang; i++) out = out.concat(pushHmacBita_(benih, [i & 255, (i >> 8) & 255]));
  return out.slice(0, panjang);
}

// ---------------------------------------------------------------------------
// AES-128-GCM (NIST SP 800-38D)
// ---------------------------------------------------------------------------

/** Tabel S-box dan tabel putaran AES, dihitung sekali per eksekusi. */
function pushAesTabel_() {
  if (PUSH_ISI.aes) return PUSH_ISI.aes;
  var kali2 = function (x) { return ((x << 1) ^ (x & 128 ? 0x11b : 0)) & 255; };
  var S = [];
  var T = [];
  // p menelusuri semua bilangan bukan nol (dikali 3), q kebalikannya (dibagi 3): q = invers p di GF(2^8).
  var p = 1;
  var q = 1;
  do {
    p = p ^ kali2(p);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 255;
    if (q & 128) q ^= 9;
    var r = q ^ (q << 1) ^ (q << 2) ^ (q << 3) ^ (q << 4);
    S[p] = ((r ^ (r >> 8)) & 255) ^ 0x63;
  } while (p !== 1);
  S[0] = 0x63;
  for (var i = 0; i < 256; i++) {
    var s = S[i];
    var s2 = kali2(s);
    T[i] = (s2 << 24) | (s << 16) | (s << 8) | (s2 ^ s);
  }
  PUSH_ISI.aes = { S: S, T: T };
  return PUSH_ISI.aes;
}

/** Kunci putaran AES-128 (44 kata). */
function pushAesKunci_(kunci) {
  var S = pushAesTabel_().S;
  var w = pushKeKata_(kunci, 0);
  var rcon = 1;
  for (var i = 4; i < 44; i++) {
    var t = w[i - 1];
    if (i % 4 === 0) {
      t = (S[(t >>> 16) & 255] << 24) | (S[(t >>> 8) & 255] << 16) | (S[t & 255] << 8) | S[(t >>> 24) & 255];
      t ^= rcon << 24;
      rcon = ((rcon << 1) ^ (rcon & 128 ? 0x11b : 0)) & 255;
    }
    w[i] = w[i - 4] ^ t;
  }
  return w;
}

/** Enkripsi satu blok AES-128: [4 kata] → [4 kata]. */
function pushAesBlok_(w, masuk) {
  var tab = pushAesTabel_();
  var S = tab.S;
  var T = tab.T;
  var putar = function (x, n) { return (x >>> n) | (x << (32 - n)); };
  var a = [masuk[0] ^ w[0], masuk[1] ^ w[1], masuk[2] ^ w[2], masuk[3] ^ w[3]];
  for (var r = 1; r < 10; r++) {
    var b = [];
    for (var i = 0; i < 4; i++) {
      b[i] = T[(a[i] >>> 24) & 255] ^ putar(T[(a[(i + 1) & 3] >>> 16) & 255], 8) ^ putar(T[(a[(i + 2) & 3] >>> 8) & 255], 16) ^ putar(T[a[(i + 3) & 3] & 255], 24) ^ w[r * 4 + i];
    }
    a = b;
  }
  return [0, 1, 2, 3].map(function (i) {
    return ((S[(a[i] >>> 24) & 255] << 24) | (S[(a[(i + 1) & 3] >>> 16) & 255] << 16) | (S[(a[(i + 2) & 3] >>> 8) & 255] << 8) | S[a[(i + 3) & 3] & 255]) ^ w[40 + i];
  });
}

/** AES-128-GCM tanpa data tambahan: kunci 16 bita, nonce 12 bita. Hasil: isi terenkripsi diikuti tanda pengaman 16 bita. */
function pushAesGcm_(kunci, nonce, isi) {
  var w = pushAesKunci_(kunci);
  // Kelipatan H·x^i untuk perkalian GHASH di GF(2^128).
  var V = [pushAesBlok_(w, [0, 0, 0, 0])];
  for (var i = 1; i < 128; i++) {
    var v = V[i - 1];
    V[i] = [(v[0] >>> 1) ^ (v[3] & 1 ? 0xe1000000 : 0), (v[1] >>> 1) | (v[0] << 31), (v[2] >>> 1) | (v[1] << 31), (v[3] >>> 1) | (v[2] << 31)];
  }
  var X = [0, 0, 0, 0];
  var serap = function (blok) {
    var Z = [0, 0, 0, 0];
    for (var i = 0; i < 128; i++) {
      if (((X[i >> 5] ^ blok[i >> 5]) >>> (31 - (i & 31))) & 1) {
        Z[0] ^= V[i][0];
        Z[1] ^= V[i][1];
        Z[2] ^= V[i][2];
        Z[3] ^= V[i][3];
      }
    }
    X = Z;
  };
  var n = pushKeKata_(nonce.concat([0, 0, 0, 1]), 0);
  var out = [];
  for (var p = 0; p < isi.length; p += 16) {
    var arus = pushDariKata_(pushAesBlok_(w, [n[0], n[1], n[2], p / 16 + 2]));
    var c = [];
    for (var j = 0; j < 16; j++) c.push(p + j < isi.length ? isi[p + j] ^ arus[j] : 0);
    serap(pushKeKata_(c, 0));
    out = out.concat(c.slice(0, Math.min(16, isi.length - p)));
  }
  serap([0, 0, Math.floor(isi.length / 0x20000000), (isi.length * 8) | 0]);
  var tutup = pushAesBlok_(w, n);
  return out.concat(pushDariKata_([X[0] ^ tutup[0], X[1] ^ tutup[1], X[2] ^ tutup[2], X[3] ^ tutup[3]]));
}

// ---------------------------------------------------------------------------
// Kunci perangkat & enkripsi RFC 8291
// ---------------------------------------------------------------------------

/** Kunci publik perangkat (p256dh) yang sah: {x, y, bita}; null bila bukan titik pada kurva P-256. */
function pushTitik_(p256dh) {
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh)) return null;
  var b = pushDariB64_(p256dh);
  if (b.length !== 65 || b[0] !== 4) return null;
  var c = pushKurva_();
  var x = pushDariBytes_(b.slice(1, 33));
  var y = pushDariBytes_(b.slice(33));
  if (x >= c.p || y >= c.p) return null;
  var kanan = (((x * x) % c.p) * x + (c.p - c.tiga) * x + BigInt('0x' + PUSH_ISI.B)) % c.p;
  return (y * y) % c.p === kanan ? { x: x, y: y, bita: b } : null;
}

/** Rahasia autentikasi perangkat (auth): 16 bita; null bila tidak sah. */
function pushRahasia_(auth) {
  if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  var b = pushDariB64_(auth);
  return b.length === 16 ? b : null;
}

/**
 * Enkripsi teks untuk satu perangkat. sementara = pasangan kunci sekali pakai {d (hex), pub (base64url)};
 * garam (opsional, untuk pengujian) = 16 bita. Hasil: badan push siap kirim (bita).
 */
function pushEnkripsi_(teks, p256dh, auth, sementara, garam) {
  var titik = pushTitik_(p256dh);
  var rahasia = pushRahasia_(auth);
  if (!titik || !rahasia) throw new Error('Kunci perangkat tidak sah.');
  var isi = pushUtf8_(teks);
  if (isi.length > PUSH_ISI.MAKS_BITA) throw new Error('Isi push terlalu panjang.');
  garam = garam || pushAcak_(16);
  var publik = pushDariB64_(sementara.pub);
  var bersama = pushKeBytes_(pushKali_(BigInt('0x' + sementara.d), titik).x, 32);
  var ikm = pushHkdf_(rahasia, bersama, pushUtf8_('WebPush: info\u0000').concat(titik.bita, publik), 32);
  var kunci = pushHkdf_(garam, ikm, pushUtf8_('Content-Encoding: aes128gcm\u0000'), 16);
  var nonce = pushHkdf_(garam, ikm, pushUtf8_('Content-Encoding: nonce\u0000'), 12);
  var rs = PUSH_ISI.REKAMAN;
  // Rekaman terakhir ditutup dengan bita pembatas 2.
  return garam.concat([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, publik.length], publik, pushAesGcm_(kunci, nonce, isi.concat([2])));
}

// ===== 20_JadwalUnggah.js =====
/**
 * Unggah jadwal: jadwal dari file (Excel satu tabel untuk semua kelas, atau ekspor aSc TimeTables) menjadi pertemuan di
 * LMS, lalu siswa tiap kelas langsung menerima pemberitahuannya.
 *
 * File dibaca di peramban (web/BacaJadwal.js & web/FileJadwal.js). Yang sampai di sini sudah berupa daftar pertemuan:
 * {kelasId, tanggal, mulai, selesai, trainerId, namaTrainer, mapel, ruangId, catatan}, dan bila ditulis di file:
 *   - siswa tiap kelas (unggahSiswa_): yang belum punya akun dibuatkan, yang pindah kelas dipindahkan;
 *   - ruang prioritas dan ruang cadangan (unggahRuang_). Ruang tiap pertemuan dibagi bergiliran oleh logicBagiRuang_.
 *
 * Masa sebuah file = Senin pekan pertamanya sampai Minggu pekan terakhirnya, untuk kelas-kelas yang ada di dalamnya.
 * Selama masa itu isi file menggantikan pola mingguan dan file sebelumnya:
 *   - pertemuan yang sama diperbarui di tempat, jadi presensi dan ruangnya tetap;
 *   - pertemuan yang tidak ada lagi di file dihapus, dan pola mingguan tidak membuat pertemuan (`covered` di
 *     logicPlanSchedule_);
 *   - yang diatur admin sendiri (terkunci, manual, dibatalkan), yang sudah berisi presensi, dan yang sudah lewat tidak
 *     diubah.
 */

var UNGGAH = {
  MAKS_SESI: 1500,
  MAKS_HARI: 200, // rentang tanggal satu file (± satu semester)
  MAKS_RIWAYAT: 30,
  MAKS_NAMA_LAIN: 500, // per jenis nama
  MAKS_PESAN: 1950, // notifikasi paling panjang 2000 huruf
  MAKS_KONFLIK: 40,
  MAKS_SISWA: 1000,
  MAKS_RUANG: 50,
  HARI_RIWAYAT_RUANG: 60, // pemakaian ruang sebelum masa file yang ikut diperhitungkan saat membagi ruang
  DETIK_AKUN: 3600, // selama ini daftar akun baru dapat diminta lagi, bila jawaban pertamanya tidak sampai
  JAM_UMUM: [['16:00', '17:30'], ['19:00', '20:30']], // dipakai contoh Excel bila LMS belum punya jadwal
};

/** Masa yang jadwalnya berasal dari file: {kelasId: [[dari, sampai], …]}. */
function unggahCakupan_() {
  var out = {};
  dbSemua_('UnggahanJadwal').forEach(function (u) {
    Object.keys(u.cakupan || {}).forEach(function (k) { (out[k] = out[k] || []).push(u.cakupan[k]); });
  });
  return out;
}

/**
 * Penulisan nama di file yang pernah dipasangkan admin: {kelas: {teks: id}, trainer, ruang, mapel, siswa: {'idKelas|teks': id}}.
 * trainer '-' = tulis namanya saja.
 */
function unggahNamaLain_() {
  var r = dbCari_('Pengaturan', 'jadwalNamaLain');
  var isi = null;
  try { isi = r && r.nilai ? JSON.parse(r.nilai) : null; } catch (e) { isi = null; }
  var out = {};
  ['kelas', 'trainer', 'ruang', 'mapel', 'siswa'].forEach(function (j) { out[j] = (isi && isi[j]) || {}; });
  return out;
}

function unggahSimpanNamaLain_(baru, id) {
  if (!baru || typeof baru !== 'object') return;
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ada = { kelas: indeksBy_(dbSemua_('Kelas')), trainer: pengguna, ruang: indeksBy_(dbSemua_('Ruang')), siswa: pengguna };
  var semua = unggahNamaLain_();
  var asal = JSON.stringify(semua);
  Object.keys(semua).forEach(function (j) {
    Object.keys(baru[j] || {}).slice(0, UNGGAH.MAKS_NAMA_LAIN).forEach(function (teks) {
      var v = String(baru[j][teks] || '');
      if (id[j] && id[j][v]) v = id[j][v];
      var k = teks.slice(0, 100);
      if (j === 'siswa') {
        var kelas = teks.split('|')[0];
        k = ((id.kelas || {})[kelas] || kelas) + '|' + teks.slice(kelas.length + 1, kelas.length + 100);
      }
      delete semua[j][k];
      if (j === 'mapel' ? v && v.length <= 80 : ada[j][v] || (j === 'trainer' && v === '-')) semua[j][k] = v;
    });
    var kunci = Object.keys(semua[j]);
    kunci.slice(0, Math.max(0, kunci.length - UNGGAH.MAKS_NAMA_LAIN)).forEach(function (k) { delete semua[j][k]; });
  });
  var isi = JSON.stringify(semua);
  if (isi !== asal) pengaturanSimpan_({ jadwalNamaLain: isi });
}

// ---------------------------------------------------------------------------
// Membaca kiriman & menyusun rencana
// ---------------------------------------------------------------------------

/**
 * Ruang yang dipakai jadwal ini. Bila file menyebut ruang prioritas & cadangannya (p.ruang = {utama: [id], cadangan: [id]}),
 * hanya ruang itu yang digilir dan perannya disimpan; selain itu semua ruang aktif di LMS.
 * → {daftar: ruang terurut, baru: [ruang], ubah: [{id, cadangan}], nonaktif: [nama], dariFile, id: {kunci sementara: id}}
 */
function unggahRuang_(p) {
  var semua = dbSemua_('Ruang').sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0); });
  var out = { daftar: [], baru: [], ubah: [], nonaktif: [], dariFile: false, id: {} };
  var urutan = semua.reduce(function (n, r) { return Math.max(n, Number(r.urutan) || 0); }, 0);
  (Array.isArray(p.ruangBaru) ? p.ruangBaru : []).slice(0, UNGGAH.MAKS_RUANG).forEach(function (x) {
    var nama = vTeks_(x && x.nama, 'Nama ruang baru', { wajib: true, maks: 80 }).replace(/\s+/g, ' ');
    var r = semua.filter(function (y) { return logicNormTeks_(y.nama) === logicNormTeks_(nama); })[0];
    if (!r) {
      r = { id: idBaru_('R'), nama: nama, kapasitas: '', lokasi: '', urutan: 0, aktif: true, cadangan: false };
      semua.push(r);
      out.baru.push(r);
    }
    out.id[String(x.id || '')] = r.id;
  });
  var byId = indeksBy_(semua);
  var baru = indeksBy_(out.baru);
  var sudah = {};
  ['utama', 'cadangan'].forEach(function (peran) {
    var daftar = p.ruang && Array.isArray(p.ruang[peran]) ? p.ruang[peran] : [];
    daftar.slice(0, UNGGAH.MAKS_RUANG).forEach(function (v) {
      var r = byId[out.id[v] || v];
      if (!r || sudah[r.id]) return;
      sudah[r.id] = true;
      if (!r.aktif) { out.nonaktif.push(r.nama); return; }
      if (!baru[r.id] && !!r.cadangan !== (peran === 'cadangan')) out.ubah.push({ id: r.id, nama: r.nama, cadangan: peran === 'cadangan' });
      r.cadangan = peran === 'cadangan';
      out.daftar.push(r);
    });
  });
  // Urutan ruang baru mengikuti prioritasnya di file.
  var letak = function (r) { var i = out.daftar.indexOf(r); return i < 0 ? out.daftar.length : i; };
  out.baru.sort(function (a, b) { return letak(a) - letak(b); }).forEach(function (r) { r.urutan = ++urutan; });
  out.dariFile = out.daftar.length > 0;
  if (!out.dariFile) out.daftar = semua.filter(function (r) { return r.aktif; });
  return out;
}

/**
 * Siswa yang tertulis di file: p.siswa = [{id} atau {nama, username, sandi}, + kelas: [id], lepas: [id]].
 * Yang dikenal dimasukkan ke kelasnya (dan dikeluarkan dari kelas `lepas`); yang belum punya akun dibuatkan.
 * ambilKelas(id, keterangan) → id kelas sebenarnya.
 * → {baru: [pengguna], ubah: [{id, kelasIds, aktif}], masuk: {kelasId: [id siswa]}, semua: siswa aktif sesudahnya,
 *    jumlah: {baru, pindah, masuk, lepas, tetap: satu siswa dihitung sekali; aktif: yang akunnya diaktifkan lagi}}
 */
function unggahSiswa_(p, ambilKelas) {
  var daftar = Array.isArray(p.siswa) ? p.siswa : [];
  if (daftar.length > UNGGAH.MAKS_SISWA) gagal_('Paling banyak ' + UNGGAH.MAKS_SISWA + ' siswa sekali unggah. Bagi menjadi beberapa file.');
  var pengguna = dbSemua_('Pengguna');
  var byId = indeksBy_(pengguna);
  var dipakai = indeksBy_(pengguna, 'username');
  var siswa = pengguna.filter(function (u) { return u.peran === PERAN.SISWA; });
  var rencana = {}; // id → {u, kelas: kelas semula, aktif: semula}
  daftar.forEach(function (x, i) {
    x = x || {};
    var ke = ' (siswa ke-' + (i + 1) + ')';
    var kelas = function (v) { return unik_((Array.isArray(v) ? v : []).map(function (id) { return ambilKelas(id, ke); })); };
    var masuk = kelas(x.kelas);
    var lepas = kelas(x.lepas);
    var nama = x.id ? '' : vTeks_(x.nama, 'Nama siswa' + ke, { wajib: true, maks: 100 }).replace(/\s+/g, ' ');
    var username = !x.id && x.username ? normalisasiUsername_(x.username) : '';
    var u = x.id ? byId[x.id] : username ? dipakai[username] : null;
    if (x.id && (!u || u.peran !== PERAN.SISWA)) gagal_('Siswa tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    var senama = function (s) { return logicNormTeks_(s.nama) === logicNormTeks_(nama); };
    if (!x.id && u && (u.peran !== PERAN.SISWA || !senama(u))) gagal_('Username "' + username + '" untuk ' + nama + ' sudah dipakai ' + u.nama + '. Ganti username itu di file.');
    // Nama yang sama di kelas yang sama = orang yang sama (mis. akunnya baru saja dibuat lewat perangkat lain).
    if (!u && !username) u = siswa.filter(function (s) { return senama(s) && (s.kelasIds || []).some(function (id) { return masuk.indexOf(id) >= 0; }); })[0];
    if (!u) {
      u = { id: idBaru_('U'), peran: PERAN.SISWA, nama: nama, username: username, telepon: '', kelasIds: [], aktif: true, loginTerakhir: '', baru: i };
      byId[u.id] = u;
      siswa.push(u);
      if (username) dipakai[username] = u;
    }
    if (!rencana[u.id]) rencana[u.id] = { u: u, kelas: (u.kelasIds || []).slice(), aktif: u.aktif };
    u.kelasIds = unik_((u.kelasIds || []).filter(function (id) { return lepas.indexOf(id) < 0; }).concat(masuk));
    if (masuk.length) u.aktif = true;
  });
  var out = { baru: [], ubah: [], masuk: {}, semua: siswa.filter(function (u) { return u.aktif; }), jumlah: { baru: 0, pindah: 0, masuk: 0, lepas: 0, tetap: 0, aktif: 0 } };
  Object.keys(rencana).forEach(function (id) {
    var r = rencana[id];
    var u = r.u;
    var diaktifkan = u.aktif && !r.aktif;
    var masuk = u.kelasIds.filter(function (k) { return diaktifkan || r.kelas.indexOf(k) < 0; });
    var lepas = r.kelas.filter(function (k) { return u.kelasIds.indexOf(k) < 0; });
    masuk.forEach(function (k) { (out.masuk[k] = out.masuk[k] || []).push(id); });
    out.jumlah[u.baru !== undefined ? 'baru' : masuk.length && lepas.length ? 'pindah' : masuk.length ? 'masuk' : lepas.length ? 'lepas' : 'tetap']++;
    if (u.baru !== undefined) { out.baru.push(u); return; }
    if (diaktifkan) out.jumlah.aktif++;
    if (masuk.length || lepas.length || diaktifkan) out.ubah.push({ id: id, kelasIds: u.kelasIds, aktif: u.aktif });
  });
  return out;
}

/** Username dari nama siswa yang belum dipakai: "M. Rizky Pratama" → rizky.pratama, lalu rizky.pratama2, … */
function unggahUsername_(nama, dipakai) {
  var kata = String(nama).normalize('NFD').replace(/[\u0300-\u036f'’‘`]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  var utuh = kata.filter(function (k) { return k.length > 1; }); // singkatan satu huruf dilewati bila masih ada dua kata lain
  var dasar = (utuh.length > 1 ? utuh : kata).slice(0, 2).join('.').slice(0, 50);
  if (dasar.length < 3) dasar = 'siswa' + (dasar ? '.' + dasar : '');
  for (var i = 1; ; i++) {
    var u = dasar + (i > 1 ? i : '');
    if (!dipakai[u]) return u;
  }
}

/**
 * Kata sandi awal untuk siswa yang belum punya akun, disiapkan sebelum kunci diambil karena perhitungannya banyak.
 * → {urutan di p.siswa: {garam, hashSandi, wajibGantiSandi, sandi}}
 */
function unggahSandiSiswa_(p) {
  var out = {};
  var hash = null;
  (Array.isArray(p.siswa) ? p.siswa : []).slice(0, UNGGAH.MAKS_SISWA).forEach(function (x, i) {
    if (!x || x.id) return;
    var u = {};
    var sandi = x.sandi ? String(x.sandi) : '';
    try {
      u.sandi = aturSandiPengguna_(u, sandi, /^[ -~]*$/.test(sandi) ? hash : null);
    } catch (e) {
      if (e instanceof AppError_) gagal_(e.message.replace(/\.$/, '') + ' (' + String(x.nama || '').slice(0, 100) + ').');
      throw e;
    }
    // Akun pertama dihitung dengan cara biasa. Bila cara cepat memberi hasil yang sama, sisanya memakai cara cepat.
    if (!hash) hash = hashSandiCepat_(u.sandi, u.garam) === u.hashSandi ? hashSandiCepat_ : hashSandi_;
    out[i] = u;
  });
  return out;
}

/** Baris Pengguna untuk siswa baru → {baris: [pengguna], akun: [{nama, kelas, username, sandi}]} (sandi hanya ada di jawaban ini). */
function unggahAkunBaru_(baru, sandi, peta) {
  var dipakai = indeksBy_(dbSemua_('Pengguna'), 'username');
  baru.forEach(function (u) { if (u.username) dipakai[u.username] = u; });
  // Sedikit lebih awal daripada pemberitahuannya, supaya jadwal pertamanya terhitung pesan baru di akun ini.
  var dibuat = new Date(Date.now() - 1000).toISOString();
  var akun = [];
  var baris = baru.map(function (u) {
    var s = sandi[u.baru];
    if (!u.username) { u.username = unggahUsername_(u.nama, dipakai); dipakai[u.username] = u; }
    akun.push({ nama: u.nama, kelas: u.kelasIds.map(function (id) { return namaDari_(peta.kelas, id); }).join(', '), username: u.username, sandi: s.sandi });
    var b = Object.assign({}, u, { dibuat: dibuat, garam: s.garam, hashSandi: s.hashSandi, wajibGantiSandi: true });
    delete b.baru;
    return b;
  });
  akun.sort(function (a, b) { return a.kelas.localeCompare(b.kelas) || a.nama.localeCompare(b.nama); });
  return { baris: baris, akun: akun };
}
function unggahKunciAkun_(kunciKirim) { return 'unggahan:akun:' + kunciKirim; }

/**
 * Periksa kiriman dari tampilan → {sesi, kelas: {id: kelas yang punya pertemuan}, baru: [kelas], idKelas: {kunci sementara: id}, dari, sampai, ganda,
 * ruang (unggahRuang_), ruangUlang, siswa (unggahSiswa_)}.
 */
function unggahBaca_(p) {
  var daftar = Array.isArray(p.sesi) ? p.sesi : [];
  if (!daftar.length) gagal_('Belum ada pertemuan yang dapat disimpan.');
  if (daftar.length > UNGGAH.MAKS_SESI) gagal_('Paling banyak ' + UNGGAH.MAKS_SESI + ' pertemuan sekali unggah. Bagi menjadi beberapa file.');
  var kelasAda = indeksBy_(dbSemua_('Kelas'));
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var gilir = unggahRuang_(p);
  var ruang = indeksBy_(dbSemua_('Ruang').concat(gilir.baru));
  var pengampu = dbSemua_('Pengampu');

  // Kelas yang belum ada di LMS dibuat bersama jadwalnya. Bila namanya ternyata sudah ada, kelas itu yang dipakai.
  var idKelas = {};
  var baru = {};
  (Array.isArray(p.kelasBaru) ? p.kelasBaru : []).forEach(function (x) {
    var nama = vTeks_(x && x.nama, 'Nama kelas baru', { wajib: true, maks: 100 }).replace(/\s+/g, ' ');
    var sama = function (k) { return logicNormTeks_(k.nama) === logicNormTeks_(nama); };
    var ada = dbSemua_('Kelas').filter(sama)[0] || Object.keys(baru).map(function (id) { return baru[id]; }).filter(sama)[0];
    if (!ada) {
      ada = {
        id: idBaru_('K'), nama: nama, program: '', jenjang: '', deskripsi: '', trainerIds: [], modeRuang: 'ROTASI', ruangTetapId: '', aktif: true, dibuat: sekarangIso_(),
        waGrup: '', waDijeda: false, rotasiMapel: [], mulaiRotasi: '',
      };
      baru[ada.id] = ada;
    }
    idKelas[String(x.id || '')] = ada.id;
  });

  var kelas = {};
  var pernah = {};
  var ganda = 0;
  var sesi = daftar.map(function (x, i) {
    x = x || {};
    var ke = ' (pertemuan ke-' + (i + 1) + ')';
    var kid = idKelas[x.kelasId] || String(x.kelasId || '');
    var k = baru[kid] || kelasAda[kid];
    if (!k) gagal_('Kelas tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    kelas[k.id] = k;
    var t = x.trainerId ? pengguna[x.trainerId] : null;
    if (x.trainerId && (!t || t.peran === PERAN.SISWA)) gagal_('Trainer tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    var s = {
      urut: i,
      kelasId: k.id,
      tanggal: vTanggal_(x.tanggal, 'Tanggal' + ke, true),
      mulai: vJam_(x.mulai, 'Jam mulai' + ke, true),
      selesai: vJam_(x.selesai, 'Jam selesai' + ke, true),
      trainerId: t ? t.id : '',
      namaTrainer: t ? '' : vTeks_(x.namaTrainer, 'Nama trainer' + ke, { maks: 100 }),
      mapel: vTeks_(x.mapel, 'Mata pelajaran' + ke, { maks: 80 }) || (t ? logicMapelTrainer_(pengampu, t.id, k.jenjang) : ''),
      ruangId: ruang[gilir.id[x.ruangId] || x.ruangId] ? gilir.id[x.ruangId] || x.ruangId : '',
      catatan: vTeks_(x.catatan, 'Catatan' + ke, { maks: 500 }),
    };
    if (logicTimeToMin_(s.selesai) <= logicTimeToMin_(s.mulai)) gagal_('Jam selesai harus setelah jam mulai' + ke + '.');
    // Trainer yang belum punya akun tetap terbaca siswa lewat catatan.
    if (s.namaTrainer) s.catatan = 'Trainer: ' + s.namaTrainer + (s.catatan ? ' · ' + s.catatan : '');
    var kunci = [s.kelasId, s.tanggal, s.mulai].join('|');
    s.ganda = !!pernah[kunci];
    if (s.ganda) ganda++;
    pernah[kunci] = true;
    return s;
  });
  var tanggal = sesi.map(function (s) { return s.tanggal; }).sort();
  var dari = logicMondayOf_(tanggal[0]);
  var sampai = logicAddDays_(logicMondayOf_(tanggal[tanggal.length - 1]), 6);
  if (logicAddDays_(dari, UNGGAH.MAKS_HARI) < sampai) gagal_('Rentang tanggal jadwal terlalu panjang (' + logicRentangTanggal_(dari, sampai) + '). Periksa tanggal di file.');
  var bersiswa = {}; // kelas yang disebut di daftar siswa, walaupun belum punya pertemuan di file ini
  var siswa = unggahSiswa_(p, function (v, ke) {
    var id = idKelas[v] || String(v || '');
    if (!baru[id] && !kelasAda[id]) gagal_('Kelas tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    bersiswa[id] = true;
    return id;
  });
  return {
    sesi: sesi, kelas: kelas, idKelas: idKelas, dari: dari, sampai: sampai, ganda: ganda, ruang: gilir, ruangUlang: vBool_(p.ruangUlang), siswa: siswa,
    baru: Object.keys(baru).filter(function (id) { return kelas[id] || bersiswa[id]; }).map(function (id) { return baru[id]; }),
  };
}

/** Penilai "sudah lewat" pada waktu ms: pertemuan yang jam selesainya sudah tercapai. */
function unggahLewat_(ms) {
  var hari = Utilities.formatDate(new Date(ms), zonaWaktu_(), 'yyyy-MM-dd');
  var jam = Utilities.formatDate(new Date(ms), zonaWaktu_(), 'HH:mm');
  return function (m) { return m.tanggal < hari || (m.tanggal === hari && m.selesai <= jam); };
}

/** Ruang untuk pertemuan yang ruangnya tidak tertulis di file: bergiliran merata tanpa bentrok dengan `lainnya` → Map(pertemuan → id ruang). */
function unggahBagiRuang_(butuh, lainnya, k) {
  var jumlah = {};
  k.siswa.semua.forEach(function (u) { (u.kelasIds || []).forEach(function (id) { jumlah[id] = (jumlah[id] || 0) + 1; }); });
  var kelas = {};
  Object.keys(k.kelas).forEach(function (id) { kelas[id] = Object.assign({}, k.kelas[id], { jumlahSiswa: jumlah[id] || 0 }); });
  var awal = logicAddDays_(k.dari, -UNGGAH.HARI_RIWAYAT_RUANG);
  return logicBagiRuang_({
    meetings: butuh,
    occupying: lainnya,
    riwayat: dbFilter_('Pertemuan', function (m) { return m.tanggal < k.dari && m.tanggal >= awal && k.kelas[m.kelasId] && m.jenis !== 'PTS'; }),
    rooms: k.ruang.daftar,
    classById: kelas,
  });
}

/**
 * Bandingkan isi file dengan jadwal yang ada. id = id unggahan; timpa = pertemuan yang terkunci pun mengikuti file.
 * → {tambah, ubah: [{lama, baru}], segel (hanya penandanya yang berubah), hapus, akhir: semua pertemuan kelas-kelas itu
 *    sesudahnya, perubahan: {kelasId: [{jenis, lama, baru}]}, hasil: per sesi {status, m}, terkunci, tahan, lewat, …}
 */
function unggahRencana_(k, id, timpa, now) {
  var lewat = unggahLewat_(now);
  var adaPresensi = {};
  dbSemua_('Presensi').forEach(function (x) { adaPresensi[x.pertemuanId] = true; });
  var r = { tambah: [], ubah: [], segel: [], hapus: [], terkunci: [], tahan: [], batal: 0, tetap: 0, lewat: 0, ruangTetap: 0, akhir: [], perubahan: {}, hasil: [], lain: [] };
  var lama = {}; // 'kelasId|tanggal' → pertemuan yang sudah ada
  dbFilter_('Pertemuan', function (m) { return m.tanggal >= k.dari && m.tanggal <= k.sampai; }).forEach(function (m) {
    var kunci = m.kelasId + '|' + m.tanggal;
    if (m.jenis !== 'PTS' && k.kelas[m.kelasId]) (lama[kunci] = lama[kunci] || []).push(m);
    else r.lain.push(m);
  });
  var berkas = {};
  k.sesi.forEach(function (s) {
    if (s.ganda) r.hasil[s.urut] = { status: 'GANDA', m: s };
    else (berkas[s.kelasId + '|' + s.tanggal] = berkas[s.kelasId + '|' + s.tanggal] || []).push(s);
  });

  var catat = function (jenis, a, b) { (r.perubahan[(b || a).kelasId] = r.perubahan[(b || a).kelasId] || []).push({ jenis: jenis, lama: a, baru: b }); };
  /** Ada yang berubah bagi siswa? */
  var beda = function (a, b) { return ['mulai', 'selesai', 'trainerId', 'mapel', 'catatan', 'ruangId'].some(function (f) { return (a[f] || '') !== (b[f] || ''); }); };
  var sudah = unggahSudahDikabari_();
  var hariIni = Utilities.formatDate(new Date(now), zonaWaktu_(), 'yyyy-MM-dd');
  /**
   * Ruang yang sudah dikabarkan ke siswa dipertahankan, kecuali admin meminta ruangnya dibagi ulang; selebihnya ikut dibagi
   * bersama pertemuan lain agar gilirannya merata. Yang berlangsung hari ini dan yang terkunci tidak berpindah ruang.
   */
  var ruangTetap = function (m) {
    if (m.terkunci || m.tanggal <= hariIni) return true;
    return !k.ruangUlang && (sudah[m.kelasId] || []).some(function (x) { return m.tanggal >= x[0] && m.tanggal <= x[1]; });
  };
  /** Pertemuan otomatis atau dari file sebelumnya, yang belum disentuh siapa pun. */
  var bebas = function (m) {
    return !lewat(m) && !m.terkunci && (m.sumber === 'OTOMATIS' || m.sumber === 'UNGGAHAN') && m.status !== 'BATAL' && m.status !== 'SELESAI';
  };
  var pasang = function (m, s) {
    var tetap = function (status) { r.akhir.push(m); r.hasil[s.urut] = { status: status, m: m }; };
    if (lewat(m)) { r.lewat++; tetap('LEWAT'); return; }
    if (m.status === 'BATAL') { r.batal++; tetap('BATAL'); return; }
    var ruangLama = s.mulai === m.mulai && s.selesai === m.selesai ? m.ruangId || '' : '';
    if (!s.ruangId && ruangLama && ruangTetap(m)) {
      if (!m.terkunci && m.tanggal > hariIni) r.ruangTetap++;
    } else ruangLama = '';
    var b = Object.assign({}, m, {
      mulai: s.mulai,
      selesai: s.selesai,
      trainerId: s.trainerId || (s.namaTrainer ? '' : m.trainerId || ''),
      ruangId: s.ruangId || ruangLama,
      catatan: m.terkunci ? s.catatan || m.catatan || '' : s.catatan,
    });
    b.mapel = s.mapel || (b.trainerId === (m.trainerId || '') ? m.mapel || '' : '');
    var ganti = beda(m, b);
    if (m.terkunci && !ganti) { r.tetap++; tetap('TETAP'); return; }
    if (m.terkunci && !timpa) { r.terkunci.push({ lama: m, baru: b }); tetap('TERKUNCI'); return; }
    Object.assign(b, { slotId: '', sumber: 'UNGGAHAN', unggahanId: id, terkunci: false });
    r.ubah.push({ lama: m, baru: b, urut: s.urut });
    r.akhir.push(b);
    r.hasil[s.urut] = { status: 'UBAH', m: b };
  };

  Object.keys(Object.assign({}, lama, berkas)).sort().forEach(function (kunci) {
    var ada = (lama[kunci] || []).slice().sort(urutPertemuan_);
    var sebelum = ada.slice();
    var ambil = function (cocok) {
      for (var i = 0; i < ada.length; i++) if (cocok(ada[i])) return ada.splice(i, 1)[0];
      return null;
    };
    // 1) Jam mulai sama = pertemuan yang sama.
    var sisa = (berkas[kunci] || []).filter(function (s) {
      var m = ambil(function (x) { return x.mulai === s.mulai && x.status !== 'BATAL'; }) || ambil(function (x) { return x.mulai === s.mulai; });
      if (m) pasang(m, s);
      return !m;
    });
    // 2) Hari yang sama tetapi jamnya berubah: pertemuan lama digeser, bukan dihapus lalu dibuat lagi.
    sisa = sisa.filter(function (s) {
      var m = lewat(s) ? null : ambil(bebas);
      if (m) pasang(m, s);
      return !m;
    });
    // 3) Jamnya pernah dipindahkan admin sendiri: tetap pertemuan yang sama, jadi berlaku aturan pertemuan terkunci.
    sisa = sisa.filter(function (s) {
      var m = lewat(s) ? null : ambil(function (x) { return x.terkunci && x.sumber !== 'MANUAL' && x.status !== 'BATAL' && x.status !== 'SELESAI' && !lewat(x); });
      if (m) pasang(m, s);
      return !m;
    });
    // 4) Pertemuan baru. Yang sudah lewat ikut dicatat, kecuali kelas itu sudah punya pertemuan pada jam yang sama.
    sisa.forEach(function (s) {
      if (lewat(s) && sebelum.some(function (m) { return logicOverlaps_(m, s); })) {
        r.lewat++;
        r.hasil[s.urut] = { status: 'LEWAT', m: s };
        return;
      }
      var b = {
        id: idBaru_('T'), slotId: '', kelasId: s.kelasId, tanggal: s.tanggal, mulai: s.mulai, selesai: s.selesai, mapel: s.mapel, trainerId: s.trainerId, ruangId: s.ruangId,
        status: 'TERJADWAL', sumber: 'UNGGAHAN', terkunci: false, catatan: s.catatan, jurnal: '', jenis: '', siswaId: '', ptsId: '', unggahanId: id,
      };
      if (lewat(s)) r.lewat++;
      r.tambah.push(b);
      r.akhir.push(b);
      r.hasil[s.urut] = { status: 'BARU', m: b };
    });
    // 5) Tidak ada lagi di file.
    ada.forEach(function (m) {
      if (bebas(m) && !adaPresensi[m.id]) {
        r.hapus.push(m);
        catat('HAPUS', m, null);
        return;
      }
      r.akhir.push(m);
      if (!lewat(m) && m.status !== 'BATAL' && m.status !== 'SELESAI') r.tahan.push(m);
    });
  });

  var butuh = r.tambah.concat(r.ubah.map(function (u) { return u.baru; })).filter(function (m) { return !m.ruangId; });
  if (butuh.length) {
    var ruang = unggahBagiRuang_(butuh, r.lain.concat(r.akhir.filter(function (m) { return butuh.indexOf(m) < 0; })), k);
    butuh.forEach(function (m) { m.ruangId = ruang.get(m) || ''; });
  }
  r.tambah.concat(r.ubah.map(function (u) { return u.baru; })).forEach(function (m) { m.status = lewat(m) ? 'SELESAI' : m.ruangId ? 'TERJADWAL' : 'KONFLIK'; });
  r.tambah.forEach(function (m) { if (!lewat(m)) catat('TAMBAH', null, m); });
  r.ubah = r.ubah.filter(function (u) {
    if (beda(u.lama, u.baru)) { catat('UBAH', u.lama, u.baru); return true; }
    r.hasil[u.urut].status = 'TETAP';
    r.tetap++;
    r.segel.push(u.baru);
    return false;
  });
  r.akhir.sort(urutPertemuan_);
  r.depan = r.akhir.filter(function (m) { return m.status !== 'BATAL' && !lewat(m); });
  return r;
}

/** Bentrokan yang melibatkan pertemuan mendatang kelas-kelas di file, sebagai kalimat. */
function unggahKonflik_(k, r, peta) {
  var milik = indeksBy_(r.depan);
  var semua = r.lain.concat(r.depan);
  var byId = indeksBy_(semua);
  var sebut = function (m) { return formatPertemuan_(m, peta).kelasNama + ' (' + m.mulai + '–' + m.selesai + ')'; };
  return logicDetectConflicts_(semua)
    .filter(function (c) { return c.ids.some(function (id) { return milik[id]; }); })
    .map(function (c) {
      var a = byId[c.ids[0]];
      var b = byId[c.ids[1]];
      var kapan = HARI[logicWeekday_(c.tanggal)] + ', ' + logicTanggalPanjang_(c.tanggal);
      if (c.jenis === 'TANPA_RUANG') return { jenis: c.jenis, teks: kapan + ': belum ada ruang kosong untuk ' + sebut(a) };
      if (c.jenis === 'KELAS') return { jenis: c.jenis, teks: kapan + ': ' + namaDari_(peta.kelas, a.kelasId) + ' punya dua pertemuan yang bertumpuk (' + a.mulai + '–' + a.selesai + ' dan ' + b.mulai + '–' + b.selesai + ')' };
      return { jenis: c.jenis, teks: kapan + ': ' + (c.jenis === 'TRAINER' ? namaDari_(peta.pengguna, a.trainerId) + ' mengajar ' : namaDari_(peta.ruang, a.ruangId) + ' dipakai ') + sebut(a) + ' dan ' + sebut(b) };
    });
}

// ---------------------------------------------------------------------------
// Pemberitahuan
// ---------------------------------------------------------------------------

/** "Senin 10/8 · 19:00–20:30 · Bahasa Inggris · Riana · 📍 Ruang 1" */
function unggahBaris_(m, peta, denganKelas) {
  var d = waDataPertemuan_(m, peta);
  var t = m.tanggal.split('-');
  return [
    d.hari + ' ' + Number(t[2]) + '/' + Number(t[1]), d.jam, denganKelas ? d.kelas : '', m.mapel, denganKelas || d.trainer === '-' ? '' : d.trainer,
    m.ruangId ? '📍 ' + d.ruang : '', d.catatan ? d.catatan.slice(0, 80) : '',
  ].filter(Boolean).join(' · ');
}

/** Baris jadwal per pekan; bila terlalu panjang, sisanya cukup disebut jumlahnya. */
function unggahDaftar_(list, peta, sisaHuruf, denganKelas) {
  var out = '';
  var pekan = '';
  for (var i = 0; i < list.length; i++) {
    var senin = logicMondayOf_(list[i].tanggal);
    var baris = (senin === pekan ? '' : (out ? '\n\n' : '') + '📅 Pekan ' + logicRentangTanggal_(senin, logicAddDays_(senin, 6))) + '\n• ' + unggahBaris_(list[i], peta, denganKelas);
    var ekor = '\n… dan ' + (list.length - i) + ' pertemuan berikutnya, lihat menu Jadwal.';
    if (out.length + baris.length + (i < list.length - 1 ? ekor.length : 0) > sisaHuruf) return out + ekor;
    out += baris;
    pekan = senin;
  }
  return out;
}

/** Judul & isi pemberitahuan satu kelas. x = {kelas, status, dari, sampai, daftar, perubahan}. */
function unggahPesan_(x, peta, tambahan) {
  var rentang = logicRentangTanggal_(x.dari, x.sampai);
  var p = pengaturanSemua_().notif.pengingat;
  var ekor = (tambahan ? '\n\n' + tambahan : '') + (p.aktif ? '\n\n⏰ Pengingat dikirim ' + logicSisaWaktu_(p.menit * 60000).replace(' lagi', '') + ' sebelum setiap pertemuan dimulai.' : '');
  var kepala = '';
  if (x.status === 'BERUBAH') {
    var tanda = { TAMBAH: 'Baru: ', UBAH: 'Berubah: ', HAPUS: 'Ditiadakan: ' };
    var ubah = x.perubahan.slice().sort(function (a, b) { return urutPertemuan_(a.baru || a.lama, b.baru || b.lama); }).map(function (u) {
      var semula = [];
      if (u.jenis === 'UBAH') {
        var l = waDataPertemuan_(u.lama, peta);
        if (u.lama.mulai !== u.baru.mulai || u.lama.selesai !== u.baru.selesai) semula.push(l.jam);
        if ((u.lama.mapel || '') !== (u.baru.mapel || '') && u.lama.mapel) semula.push(u.lama.mapel);
        if ((u.lama.trainerId || '') !== (u.baru.trainerId || '') && u.lama.trainerId) semula.push(l.trainer);
        if ((u.lama.ruangId || '') !== (u.baru.ruangId || '') && u.lama.ruangId) semula.push(l.ruang);
      }
      return '• ' + tanda[u.jenis] + unggahBaris_(u.baru || u.lama, peta) + (semula.length ? ' (semula ' + semula.join(', ') + ')' : '');
    });
    if (ubah.length > 12) ubah = ubah.slice(0, 12).concat('… dan ' + (ubah.length - 12) + ' perubahan lain');
    kepala = ubah.join('\n') + (x.daftar.length ? '\n\nJadwal lengkap:\n' : '');
  }
  return {
    judul: (x.status === 'BERUBAH' ? 'Perubahan jadwal ' : 'Jadwal belajar ') + rentang + ' — ' + x.kelas.nama,
    pesan: kepala + unggahDaftar_(x.daftar, peta, UNGGAH.MAKS_PESAN - kepala.length - ekor.length) + ekor,
  };
}

/**
 * Pemberitahuan jadwal untuk siswa satu kelas ditandai masanya di kolom kunci: 'JU|kelasId|dari|sampai'.
 * → [{n, kelasId, masa: [dari, sampai]}]
 */
function unggahNotifKelas_() {
  return dbFilter_('Notifikasi', function (n) { return /^JU\|/.test(n.kunci || ''); }).map(function (n) {
    var k = n.kunci.split('|');
    return { n: n, kelasId: k[1], masa: [k[2], k[3]] };
  });
}

/** Masa yang jadwalnya sudah pernah dikabarkan ke siswa: {kelasId: [[dari, sampai], …]}. */
function unggahSudahDikabari_() {
  var out = {};
  unggahNotifKelas_().forEach(function (x) { (out[x.kelasId] = out[x.kelasId] || []).push(x.masa); });
  return out;
}

/** Ringkasan per kelas beserta pesannya. BARU: belum pernah dikabarkan; BERUBAH; SAMA: tidak ada yang perlu dikabarkan. */
function unggahPerKelas_(k, r, peta, waktuKirim, tambahan) {
  var anggota = {}; // nomor urut siswa tiap kelas (sesudah daftar siswa di file diterapkan): yang ikut dua kelas tetap terhitung satu orang
  var nomor = {};
  k.siswa.semua.forEach(function (u, i) {
    nomor[u.id] = i;
    (u.kelasIds || []).forEach(function (id) { (anggota[id] = anggota[id] || []).push(i); });
  });
  var sudah = unggahSudahDikabari_();
  var lewat = unggahLewat_(waktuKirim);
  var hari = logicDateRange_(k.dari, k.sampai);
  return Object.keys(k.kelas).map(function (id) { return k.kelas[id]; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (kelas) {
      var perubahan = r.perubahan[kelas.id] || [];
      var pernah = hari.every(function (d) { return (sudah[kelas.id] || []).some(function (x) { return d >= x[0] && d <= x[1]; }); });
      var x = {
        kelas: kelas, dari: k.dari, sampai: k.sampai, perubahan: perubahan,
        status: !pernah ? 'BARU' : perubahan.length ? 'BERUBAH' : 'SAMA',
        daftar: r.depan.filter(function (m) { return m.kelasId === kelas.id && !lewat(m); }),
      };
      var isi = unggahPesan_(x, peta, tambahan);
      return {
        id: kelas.id, nama: kelas.nama, siswa: (anggota[kelas.id] || []).length, anggota: anggota[kelas.id] || [], waGrup: !!kelas.waGrup, status: x.status, jumlah: x.daftar.length, judul: isi.judul, pesan: isi.pesan,
        tambah: perubahan.filter(function (u) { return u.jenis === 'TAMBAH'; }).length,
        ubah: perubahan.filter(function (u) { return u.jenis === 'UBAH'; }).length,
        hapus: perubahan.filter(function (u) { return u.jenis === 'HAPUS'; }).length,
        masuk: (k.siswa.masuk[kelas.id] || []).map(function (id) { return nomor[id]; }), // yang baru bergabung lewat file ini, bernomor seperti anggota
      };
    });
}

/** Pilihan pengiriman: {siswa, trainer, wa, waktu, tambahan, kelasIds: null = yang jadwalnya baru atau berubah}. */
function unggahBacaKabar_(x) {
  x = x && typeof x === 'object' ? x : {};
  var waktu = vWaktu_(x.waktu, 'Waktu kirim');
  var terjadwal = !!waktu && notifMs_(waktu) > Date.now() + 60000;
  if (terjadwal && notifMs_(waktu) > Date.now() + NOTIF.MAKS_JADWAL_HARI * 86400000) gagal_('Waktu kirim paling lambat ' + NOTIF.MAKS_JADWAL_HARI + ' hari ke depan.');
  if (vBool_(x.wa) && !pengaturanSemua_().wa.aktif) gagal_('Pengiriman WhatsApp belum aktif. Aktifkan di menu WhatsApp.');
  return {
    siswa: x.siswa === undefined ? true : vBool_(x.siswa),
    trainer: vBool_(x.trainer),
    wa: vBool_(x.wa),
    waktu: terjadwal ? waktu : '',
    ms: terjadwal ? notifMs_(waktu) : Date.now(),
    tambahan: vTeks_(x.tambahan, 'Pesan tambahan', { maks: 400 }),
    kelasIds: Array.isArray(x.kelasIds) ? x.kelasIds.map(String) : null,
  };
}

/**
 * Buat pemberitahuan (di dalam kunci). kelas = ringkasan dari unggahPerKelas_ yang akan dikabari; depan = pertemuan mendatang;
 * susulan = [{kelas: ringkasan, ids: [id siswa]}]: siswa yang baru masuk ke kelas yang jadwalnya tidak berubah.
 * → {notifIds, waIds, tanpaGrup, penerima, susulan, trainer, kelas: [nama]}
 */
function unggahKirimKabar_(kabar, kelas, depan, dari, sampai, peta, user, susulan) {
  var tampil = kabar.waktu || sekarangIso_();
  var out = { notifIds: [], waIds: [], tanpaGrup: [], penerima: 0, susulan: 0, trainer: 0, kelas: [], terjadwal: kabar.waktu };
  kelas = kelas.filter(function (x) { return x.jumlah || (x.status === 'BERUBAH' && x.hapus); });
  if (kabar.siswa && kelas.length) {
    var dituju = {};
    kelas.forEach(function (x) { dituju[x.id] = true; });
    out.notifIds = notifBuatBanyak_(kelas.map(function (x) {
      var masa = x.masa || [dari, sampai];
      return { jenis: 'JADWAL', judul: x.judul, pesan: x.pesan, sasaran: 'SISWA_KELAS', sasaranIds: [x.id], tautan: 'jadwal', tampil: tampil, kunci: ['JU', x.id, masa[0], masa[1]].join('|') };
    }), user);
    out.kelas = kelas.map(function (x) { return x.nama; });
    out.penerima = dbFilter_('Pengguna', function (u) { return u.aktif && u.peran === PERAN.SISWA && (u.kelasIds || []).some(function (id) { return dituju[id]; }); }).length;
  }
  if (kabar.siswa && susulan && susulan.length) {
    out.notifIds = out.notifIds.concat(notifBuatBanyak_(susulan.map(function (x) {
      return { jenis: 'JADWAL', judul: x.kelas.judul, pesan: x.kelas.pesan, sasaran: 'PENGGUNA', sasaranIds: x.ids, tautan: 'jadwal', tampil: tampil };
    }), user));
    out.susulan = unik_(susulan.reduce(function (a, x) { return a.concat(x.ids); }, [])).length;
  }
  if (kabar.trainer) {
    var lewat = unggahLewat_(kabar.ms);
    var milik = {};
    depan.forEach(function (m) { if (m.trainerId && m.trainerId !== user.id && !lewat(m) && kelas.some(function (x) { return x.id === m.kelasId; })) (milik[m.trainerId] = milik[m.trainerId] || []).push(m); });
    var pesan = Object.keys(milik).filter(function (id) { return peta.pengguna[id] && peta.pengguna[id].aktif; }).map(function (id) {
      return {
        jenis: 'JADWAL', judul: 'Jadwal mengajar ' + logicRentangTanggal_(dari, sampai), pesan: unggahDaftar_(milik[id], peta, UNGGAH.MAKS_PESAN, true),
        sasaran: 'PENGGUNA', sasaranIds: [id], tautan: 'jadwal', tampil: tampil,
      };
    });
    if (pesan.length) out.notifIds = out.notifIds.concat(notifBuatBanyak_(pesan, user));
    out.trainer = pesan.length;
  }
  if (kabar.wa) {
    var set = pengaturanSemua_();
    out.tanpaGrup = kelas.filter(function (x) { return !peta.kelas[x.id].waGrup; }).map(function (x) { return x.nama; });
    out.waIds = waAntreBanyak_(kelas.filter(function (x) { return peta.kelas[x.id].waGrup; }).map(function (x) {
      return { jenis: 'NOTIF', kelasId: x.id, tujuan: peta.kelas[x.id].waGrup, pesan: notifTeksWa_(x.judul, x.pesan, user.nama, set), oleh: user.nama, jadwalKirim: tampil };
    })).map(function (w) { return w.id; });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rute admin
// ---------------------------------------------------------------------------

/** Jam les yang biasa dipakai (untuk contoh Excel), dari jadwal yang ada. */
function unggahJamBiasa_() {
  var jumlah = {};
  var batas = logicAddDays_(hariIni_(), -60);
  var catat = function (m) { if (logicIsTime_(m.mulai) && logicIsTime_(m.selesai)) jumlah[m.mulai + '|' + m.selesai] = (jumlah[m.mulai + '|' + m.selesai] || 0) + 1; };
  dbSemua_('PolaJadwal').forEach(function (s) { if (s.aktif) catat(s); });
  dbSemua_('Pertemuan').forEach(function (m) { if (m.jenis !== 'PTS' && m.tanggal >= batas && m.status !== 'BATAL') catat(m); });
  var jam = Object.keys(jumlah).sort(function (a, b) { return jumlah[b] - jumlah[a]; }).slice(0, 3).map(function (k) { return k.split('|'); });
  return (jam.length ? jam : UNGGAH.JAM_UMUM).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).map(function (j) { return { mulai: j[0], selesai: j[1] }; });
}

/** Isi halaman Unggah Jadwal: nama-nama di LMS untuk dicocokkan dengan file, dan riwayat unggahan. */
function adminUnggahan_() {
  var set = pengaturanSemua_();
  var siswa = jumlahSiswaPerKelas_();
  var opsi = opsiJadwal_();
  var peta = petaData_();
  var lewat = unggahLewat_(Date.now());
  var sisa = {};
  dbSemua_('Pertemuan').forEach(function (m) { if (m.unggahanId && m.status !== 'BATAL' && !lewat(m)) sisa[m.unggahanId] = (sisa[m.unggahanId] || 0) + 1; });
  var riwayat = dbSemua_('UnggahanJadwal').sort(function (a, b) { return notifMs_(b.dibuat) - notifMs_(a.dibuat); }).slice(0, UNGGAH.MAKS_RIWAYAT);
  var notif = {};
  var ids = {};
  riwayat.forEach(function (u) { (u.notifIds || []).forEach(function (id) { ids[id] = true; }); });
  dbSemua_('Notifikasi').forEach(function (n) { if (ids[n.id]) notif[n.id] = n; });
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (x) { dibaca[x.userId] = notifMs_(x.terakhir); });
  var pengguna = dbSemua_('Pengguna');
  var mapel = {};
  MAPEL_REGULER.concat(dbSemua_('Pengampu').map(function (x) { return x.mapel; })).forEach(function (m) { if (m && !mapel[logicNormTeks_(m)]) mapel[logicNormTeks_(m)] = m; });
  return {
    lembaga: set.namaLembaga,
    hariIni: hariIni_(),
    pengingat: set.notif.pengingat.aktif ? set.notif.pengingat.menit : 0,
    wa: set.wa.aktif,
    kelas: opsi.kelas.map(function (k) { return { id: k.id, nama: k.nama, siswa: siswa[k.id] || 0, waGrup: !!peta.kelas[k.id].waGrup }; }),
    trainer: opsi.trainer, // {id, nama, peran}: contoh Excel hanya menawarkan yang berperan trainer
    ruang: opsi.ruang.map(function (x) { return { id: x.id, nama: peta.ruang[x.id].nama, cadangan: x.cadangan }; }),
    siswa: pengguna.filter(function (u) { return u.peran === PERAN.SISWA; }).map(function (u) { return { id: u.id, nama: u.nama, username: u.username, kelas: u.kelasIds || [], aktif: !!u.aktif }; }),
    mapel: Object.keys(mapel).map(function (m) { return mapel[m]; }),
    jam: unggahJamBiasa_(),
    namaLain: unggahNamaLain_(),
    riwayat: riwayat.map(function (u) {
      var kabar = (u.notifIds || []).map(function (id) { return notif[id]; }).filter(function (n) { return n && n.sasaran === 'SISWA_KELAS'; });
      var penerima = {};
      var tampil = '';
      kabar.forEach(function (n) {
        tampil = n.tampil;
        notifPenerima_(n, pengguna, {}).forEach(function (s) { penerima[s.id] = penerima[s.id] || (dibaca[s.id] || 0) >= notifMs_(n.tampil); });
      });
      var orang = Object.keys(penerima);
      return {
        id: u.id, namaFile: u.namaFile, dari: u.dari, sampai: u.sampai, jumlah: u.jumlah, sisa: sisa[u.id] || 0, oleh: u.oleh, dibuat: u.dibuat,
        kelas: Object.keys(u.cakupan || {}).map(function (id) { return namaDari_(peta.kelas, id); }).filter(Boolean).sort(),
        kabar: kabar.length ? {
          tampil: tampil, terjadwal: notifMs_(tampil) > Date.now(), kelas: kabar.length, penerima: orang.length,
          dibaca: orang.filter(function (id) { return penerima[id]; }).length,
        } : null,
      };
    }),
  };
}

/** Nama-nama di LMS ditambah kelas dan ruang yang baru akan dibuat dari file. */
function unggahPeta_(k) {
  var peta = petaData_();
  k.baru.forEach(function (x) { peta.kelas[x.id] = x; });
  k.ruang.baru.forEach(function (x) { peta.ruang[x.id] = x; });
  return peta;
}

/** Pratinjau: apa yang akan terjadi bila jadwal ini disimpan, termasuk isi pemberitahuannya. Tidak mengubah apa pun. */
function adminUnggahanPeriksa_(ctx) {
  var p = ctx.payload;
  var kabar = unggahBacaKabar_(p.kabar);
  var k = unggahBaca_(p);
  var r = unggahRencana_(k, '', vBool_(p.timpa), Date.now());
  var peta = unggahPeta_(k);
  var kunci = {}; // id kelas → id yang dikenal tampilan (kelas yang belum tersimpan)
  Object.keys(k.idKelas).forEach(function (x) { kunci[k.idKelas[x]] = x; });
  var konflik = unggahKonflik_(k, r, peta);
  var ringkas = function (m) { return namaDari_(peta.kelas, m.kelasId) + ' · ' + unggahBaris_(m, peta); };
  return {
    dari: k.dari,
    sampai: k.sampai,
    hariIni: hariIni_(),
    depan: r.depan.length,
    tambah: r.tambah.length,
    ubah: r.ubah.length,
    tetap: r.tetap,
    lewat: r.lewat,
    batal: r.batal,
    ganda: k.ganda,
    hapus: r.hapus.slice(0, 30).map(ringkas),
    jumlahHapus: r.hapus.length,
    tahan: r.tahan.slice(0, 30).map(ringkas),
    terkunci: r.terkunci.slice(0, 30).map(function (x) { return ringkas(x.lama) + ' → di file: ' + unggahBaris_(x.baru, peta); }),
    konflik: konflik.slice(0, UNGGAH.MAKS_KONFLIK),
    jumlahKonflik: konflik.length,
    ruang: k.ruang.daftar.map(function (x) { return { nama: x.nama, cadangan: !!x.cadangan, baru: k.ruang.baru.indexOf(x) >= 0 }; }),
    ruangDariFile: k.ruang.dariFile,
    ruangUbah: k.ruang.ubah.map(function (x) { return { nama: x.nama, cadangan: x.cadangan }; }),
    ruangNonaktif: k.ruang.nonaktif,
    ruangTetap: r.ruangTetap, // pertemuan yang ruangnya dipertahankan karena sudah dikabarkan
    siswa: k.siswa.jumlah,
    // Urutannya sama dengan p.sesi: isi akhir tiap pertemuan (mapel dari pengampu, ruang yang dipilihkan, jam yang berlaku bila berbeda).
    sesi: r.hasil.map(function (h, i) {
      var s = k.sesi[i];
      return {
        status: h.status, trainer: namaDari_(peta.pengguna, h.m.trainerId), mapel: h.m.mapel || '', ruang: namaDari_(peta.ruang, h.m.ruangId),
        jam: h.m.mulai === s.mulai && h.m.selesai === s.selesai ? '' : h.m.mulai + '–' + h.m.selesai,
      };
    }),
    kelas: unggahPerKelas_(k, r, peta, kabar.ms, kabar.tambahan).map(function (x) {
      x.baru = !!kunci[x.id] && !dbCari_('Kelas', x.id);
      x.id = kunci[x.id] || x.id;
      return x;
    }),
  };
}

/** Kelas & masa yang diambil alih file baru tidak lagi dicakup file sebelumnya. */
function unggahGantikan_(kelasIds, dari, sampai) {
  dbUbahBanyak_('UnggahanJadwal', dbSemua_('UnggahanJadwal').map(function (u) {
    var cakupan = {};
    var berubah = false;
    Object.keys(u.cakupan || {}).forEach(function (k) {
      var x = u.cakupan[k];
      if (kelasIds.indexOf(k) < 0 || x[1] < dari || x[0] > sampai || (x[0] < dari && x[1] > sampai)) { cakupan[k] = x; return; }
      berubah = true;
      if (x[0] < dari) cakupan[k] = [x[0], logicAddDays_(dari, -1)];
      else if (x[1] > sampai) cakupan[k] = [logicAddDays_(sampai, 1), x[1]];
    });
    return berubah ? { id: u.id, cakupan: cakupan } : null;
  }).filter(Boolean));
}

/** Simpan jadwal dari file dan kirim pemberitahuannya. Penulisan di dalam kunci, dengan rencana yang dihitung ulang dari data terbaru. */
function adminUnggahanSimpan_(ctx) {
  var p = ctx.payload;
  var user = ctx.user;
  var kabar = unggahBacaKabar_(p.kabar);
  var kunciKirim = vTeks_(p.kunciKirim, 'Kunci kirim', { maks: 60 });
  var namaFile = vTeks_(p.namaFile, 'Nama file', { maks: 300 });
  var sandi = unggahSandiSiswa_(p);
  var hasil = waDalamKunci_(function () {
    // Permintaan yang sama dikirim ulang (mis. sambungan putus sebelum jawabannya sampai): tidak disimpan & dikabarkan dua kali.
    var sudah = kunciKirim ? dbFilter_('UnggahanJadwal', function (u) { return u.kunciKirim === kunciKirim; })[0] : null;
    if (sudah) {
      var tersimpan = null;
      try { tersimpan = JSON.parse(CacheService.getScriptCache().get(unggahKunciAkun_(kunciKirim))); } catch (e) { tersimpan = null; }
      return { id: sudah.id, sudah: true, dari: sudah.dari, sampai: sudah.sampai, jumlah: sudah.jumlah, akun: tersimpan || [] };
    }
    var k = unggahBaca_(p);
    var id = idBaru_('J');
    var r = unggahRencana_(k, id, vBool_(p.timpa), Date.now());
    if (!r.depan.length) gagal_('Semua tanggal pada jadwal ini sudah lewat. Pilih pekan pertama yang benar terlebih dahulu.');
    var peta = unggahPeta_(k);
    var perKelas = unggahPerKelas_(k, r, peta, kabar.ms, kabar.tambahan);
    var konflik = unggahKonflik_(k, r, peta);
    var now = sekarangIso_();
    var cap = function (m) { return Object.assign({}, m, { diubah: now, diubahOleh: user.nama }); };

    var siswa = unggahAkunBaru_(k.siswa.baru, sandi, peta);
    dbTambahBanyak_('Ruang', k.ruang.baru);
    dbUbahBanyak_('Ruang', k.ruang.ubah.map(function (x) { return { id: x.id, cadangan: x.cadangan }; }));
    dbTambahBanyak_('Kelas', k.baru);
    dbTambahBanyak_('Pengguna', siswa.baris);
    dbUbahBanyak_('Pengguna', k.siswa.ubah);
    dbHapusBanyak_('Pertemuan', r.hapus.map(function (m) { return m.id; }));
    dbUbahBanyak_('Pertemuan', r.ubah.map(function (u) { return cap(u.baru); }).concat(r.segel.map(function (m) { return { id: m.id, slotId: '', sumber: 'UNGGAHAN', unggahanId: id, status: m.status }; })));
    dbTambahBanyak_('Pertemuan', r.tambah.map(cap));
    unggahGantikan_(Object.keys(k.kelas), k.dari, k.sampai);
    unggahSimpanNamaLain_(p.namaLain, { kelas: k.idKelas, ruang: k.ruang.id });
    lengkapiTrainerKelas_();

    var dituju = perKelas.filter(function (x) {
      if (!kabar.kelasIds) return x.status !== 'SAMA';
      return kabar.kelasIds.some(function (y) { return (k.idKelas[y] || y) === x.id; });
    });
    // Siswa yang baru masuk ke kelas yang jadwalnya tidak berubah tetap menerima jadwal kelas itu.
    var susulan = perKelas.filter(function (x) { return x.status === 'SAMA' && x.masuk.length && x.jumlah && dituju.indexOf(x) < 0; })
      .map(function (x) { return { kelas: x, ids: k.siswa.masuk[x.id] }; });
    var kirim = unggahKirimKabar_(kabar, dituju, r.depan, k.dari, k.sampai, peta, user, susulan);
    var cakupan = {};
    Object.keys(k.kelas).forEach(function (x) { cakupan[x] = [k.dari, k.sampai]; });
    dbTambah_('UnggahanJadwal', {
      id: id, kunciKirim: kunciKirim, namaFile: namaFile, dari: k.dari, sampai: k.sampai, cakupan: cakupan, jumlah: k.sesi.length - k.ganda, notifIds: kirim.notifIds, oleh: user.nama, dibuat: now,
    });
    catatLog_(user, 'JADWAL_UNGGAH', {
      file: namaFile, masa: k.dari + '..' + k.sampai, kelas: perKelas.length, tambah: r.tambah.length, ubah: r.ubah.length, hapus: r.hapus.length, kabar: kirim.kelas.length,
      siswa: k.siswa.jumlah,
    });
    if (kunciKirim && siswa.akun.length) {
      try { CacheService.getScriptCache().put(unggahKunciAkun_(kunciKirim), JSON.stringify(siswa.akun), UNGGAH.DETIK_AKUN); } catch (e) { /* terlalu besar untuk disimpan sementara */ }
    }
    return {
      id: id, dari: k.dari, sampai: k.sampai, jumlah: k.sesi.length - k.ganda, depan: r.depan.length, tambah: r.tambah.length, ubah: r.ubah.length, hapus: r.hapus.length, tetap: r.tetap,
      jumlahKonflik: konflik.length, konflik: konflik.slice(0, UNGGAH.MAKS_KONFLIK), kelasBaru: k.baru.map(function (x) { return x.nama; }), kabar: kirim,
      ruangBaru: k.ruang.baru.map(function (x) { return x.nama; }), akun: siswa.akun, siswa: k.siswa.jumlah,
      kelas: perKelas.map(function (x) { return { nama: x.nama, siswa: x.siswa, jumlah: x.jumlah, status: x.status, dikabari: kirim.kelas.indexOf(x.nama) >= 0 }; }),
    };
  });
  if (hasil.kabar && hasil.kabar.terjadwal) aturPemicuTepat_(Date.now());
  return hasil;
}

/** Kirim lagi pemberitahuan jadwal sebuah unggahan, sesuai isi jadwal saat ini. */
function adminUnggahanKirim_(ctx) {
  var user = ctx.user;
  var kabar = unggahBacaKabar_(ctx.payload.kabar);
  var hasil = waDalamKunci_(function () {
    var u = dbCari_('UnggahanJadwal', String(ctx.payload.id || ''));
    if (!u) gagal_('Riwayat unggahan tidak ditemukan.');
    var peta = petaData_();
    var lewat = unggahLewat_(kabar.ms);
    var siswa = jumlahSiswaPerKelas_();
    var depan = [];
    var kelas = Object.keys(u.cakupan || {}).filter(function (id) { return peta.kelas[id] && (!kabar.kelasIds || kabar.kelasIds.indexOf(id) >= 0); }).map(function (id) {
      var masa = u.cakupan[id];
      var daftar = dbFilter_('Pertemuan', function (m) { return m.kelasId === id && m.tanggal >= masa[0] && m.tanggal <= masa[1] && m.status !== 'BATAL' && !lewat(m); }).sort(urutPertemuan_);
      depan = depan.concat(daftar);
      var isi = unggahPesan_({ kelas: peta.kelas[id], status: 'BARU', dari: masa[0], sampai: masa[1], daftar: daftar, perubahan: [] }, peta, kabar.tambahan);
      return { id: id, nama: peta.kelas[id].nama, siswa: siswa[id] || 0, jumlah: daftar.length, judul: isi.judul, pesan: isi.pesan, masa: masa };
    }).filter(function (x) { return x.jumlah; });
    if (!kelas.length) gagal_('Tidak ada lagi pertemuan mendatang pada jadwal ini.');
    var kirim = unggahKirimKabar_(kabar, kelas, depan.sort(urutPertemuan_), u.dari, u.sampai, peta, user);
    dbUbah_('UnggahanJadwal', u.id, { notifIds: (u.notifIds || []).concat(kirim.notifIds) });
    catatLog_(user, 'JADWAL_KIRIM', { file: u.namaFile, kelas: kirim.kelas.length });
    return kirim;
  });
  if (hasil.terjadwal) aturPemicuTepat_(Date.now());
  return hasil;
}

/**
 * Hapus sebuah unggahan: pertemuannya yang belum berlangsung dihapus, pemberitahuannya ditarik, dan pola mingguan berlaku lagi.
 * kabari: beri tahu siswa yang sudah menerima jadwalnya.
 */
function adminUnggahanHapus_(ctx) {
  var u = dbCari_('UnggahanJadwal', String(ctx.payload.id || ''));
  if (!u) gagal_('Riwayat unggahan tidak ditemukan.');
  var lewat = unggahLewat_(Date.now());
  var adaPresensi = {};
  dbSemua_('Presensi').forEach(function (x) { adaPresensi[x.pertemuanId] = true; });
  var hapus = dbFilter_('Pertemuan', function (m) { return m.unggahanId === u.id && !lewat(m) && !adaPresensi[m.id]; });
  // Yang ditarik: pemberitahuan dari unggahan ini, dan dari unggahan sebelumnya yang masanya sudah diambil alih unggahan ini.
  var tarik = {};
  var dikabari = {}; // kelas yang siswanya sudah melihat jadwal ini
  (u.notifIds || []).forEach(function (id) { tarik[id] = true; });
  unggahNotifKelas_().forEach(function (x) {
    var masa = (u.cakupan || {})[x.kelasId];
    if (masa && x.masa[0] >= masa[0] && x.masa[1] <= masa[1]) tarik[x.n.id] = true;
    if (tarik[x.n.id] && notifMs_(x.n.tampil) <= Date.now()) dikabari[x.kelasId] = true;
  });
  var notif = dbFilter_('Notifikasi', function (n) { return tarik[n.id]; });
  var kelas = unik_(hapus.filter(function (m) { return m.status !== 'BATAL' && dikabari[m.kelasId]; }).map(function (m) { return m.kelasId; }));
  dbHapusBanyak_('Pertemuan', hapus.map(function (m) { return m.id; }));
  dbHapusBanyak_('Notifikasi', notif.map(function (n) { return n.id; }));
  dbHapus_('UnggahanJadwal', u.id);
  var sinkron = sinkronJikaOtomatis_(ctx.user);
  if (vBool_(ctx.payload.kabari) && kelas.length) {
    notifBuat_({
      jenis: 'JADWAL', judul: 'Jadwal ' + logicRentangTanggal_(u.dari, u.sampai) + ' ditarik',
      pesan: 'Jadwal belajar ' + logicRentangTanggal_(u.dari, u.sampai) + ' yang dikirim sebelumnya tidak berlaku lagi.\n\nJadwal terbaru ada di menu Jadwal. Tunggu pemberitahuan berikutnya bila belum ada.',
      sasaran: 'SISWA_KELAS', sasaranIds: kelas, tautan: 'jadwal',
    }, ctx.user);
  }
  catatLog_(ctx.user, 'JADWAL_UNGGAH_HAPUS', { file: u.namaFile, pertemuan: hapus.length });
  return { pertemuan: hapus.length, notifikasi: notif.length, dikabari: vBool_(ctx.payload.kabari) ? kelas.length : 0, sinkron: sinkron };
}
