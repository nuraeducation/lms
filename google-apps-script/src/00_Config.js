/**
 * Nura LMS — Google Apps Script
 * Konfigurasi aplikasi & skema database (setiap tabel = satu tab di Google Spreadsheet).
 */

var APP = {
  NAMA_DEFAULT: 'Nura Education',
  VERSI: '1.16.0',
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
