/**
 * Nura LMS — Google Apps Script
 * Konfigurasi aplikasi & skema database (setiap tabel = satu tab di Google Spreadsheet).
 */

var APP = {
  NAMA_DEFAULT: 'Nura Education',
  VERSI: '1.0.0',
  SESI_HARI: 14, // lama sesi login
  CACHE_SESI_DETIK: 21600, // 6 jam (batas maksimum CacheService)
  CACHE_TABEL_DETIK: 120,
  MAKS_UNGGAH_MB: 10,
  PUTARAN_HASH: 200,
  MAKS_GAGAL_LOGIN: 6,
  JENDELA_GAGAL_LOGIN_DETIK: 600,
  TOLERANSI_KUIS_DETIK: 90,
  MAKS_BARIS_LOG: 5000,
};

var PERAN = { ADMIN: 'ADMIN', TRAINER: 'TRAINER', SISWA: 'SISWA' };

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
    kolom: ['id', 'nama', 'program', 'jenjang', 'deskripsi', 'trainerIds', 'modeRuang', 'ruangTetapId', 'aktif', 'dibuat'],
    tipe: { trainerIds: 'list', aktif: 'bool', dibuat: 'ts' },
  },
  Ruang: {
    kunci: 'id',
    kolom: ['id', 'nama', 'kapasitas', 'lokasi', 'urutan', 'aktif'],
    tipe: { kapasitas: 'num', urutan: 'num', aktif: 'bool' },
  },
  PolaJadwal: {
    kunci: 'id',
    kolom: ['id', 'kelasId', 'hari', 'mulai', 'selesai', 'mapel', 'trainerId', 'aktif'],
    tipe: { hari: 'num', mulai: 'time', selesai: 'time', aktif: 'bool' },
  },
  Pertemuan: {
    kunci: 'id',
    kolom: ['id', 'slotId', 'kelasId', 'tanggal', 'mulai', 'selesai', 'mapel', 'trainerId', 'ruangId', 'status', 'sumber', 'terkunci', 'catatan', 'jurnal', 'diubahOleh', 'diubah'],
    tipe: { tanggal: 'date', mulai: 'time', selesai: 'time', terkunci: 'bool', diubah: 'ts' },
  },
  Presensi: {
    kunci: 'id',
    kolom: ['id', 'pertemuanId', 'siswaId', 'status', 'catatan', 'dicatat'],
    tipe: { dicatat: 'ts' },
  },
  Materi: {
    kunci: 'id',
    kolom: ['id', 'kelasId', 'mapel', 'judul', 'deskripsi', 'tipe', 'url', 'fileId', 'namaFile', 'ukuran', 'trainerId', 'terbit', 'dibuat', 'diubah'],
    tipe: { ukuran: 'num', terbit: 'bool', dibuat: 'ts', diubah: 'ts' },
  },
  Evaluasi: {
    kunci: 'id',
    kolom: ['id', 'kelasId', 'mapel', 'judul', 'deskripsi', 'tipe', 'mulai', 'tenggat', 'durasiMenit', 'kkm', 'acakSoal', 'tampilkanKunci', 'terbit', 'trainerId', 'dibuat'],
    tipe: { mulai: 'ts', tenggat: 'ts', durasiMenit: 'num', kkm: 'num', acakSoal: 'bool', tampilkanKunci: 'bool', terbit: 'bool', dibuat: 'ts' },
  },
  Soal: {
    kunci: 'id',
    kolom: ['id', 'evaluasiId', 'urutan', 'tipe', 'pertanyaan', 'opsi', 'kunci', 'bobot', 'pembahasan'],
    tipe: { urutan: 'num', opsi: 'json', kunci: 'num', bobot: 'num' },
  },
  Jawaban: {
    kunci: 'id',
    kolom: ['id', 'evaluasiId', 'siswaId', 'jawaban', 'skorEsai', 'teks', 'url', 'fileId', 'namaFile', 'mulai', 'dikumpulkan', 'terlambat', 'nilaiOtomatis', 'nilaiManual', 'nilaiAkhir', 'status', 'umpanBalik', 'dinilaiOleh', 'dinilai'],
    tipe: {
      jawaban: 'json',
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
  Log: {
    kunci: 'waktu',
    kolom: ['waktu', 'userId', 'nama', 'aksi', 'detail'],
    tipe: { waktu: 'ts' },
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
  otomasiTerakhirMingguan: { nilai: '', ket: 'Diisi otomatis: waktu terakhir otomasi mingguan berjalan' },
  otomasiTerakhirHarian: { nilai: '', ket: 'Diisi otomatis: waktu terakhir otomasi harian berjalan' },
};

var EKSTENSI_DIIZINKAN = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'mp3', 'mp4', 'zip'];
