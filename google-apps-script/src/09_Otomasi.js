/**
 * Otomasi: membuat & merotasi jadwal pertemuan, pemeliharaan harian, dan pemicu (trigger) waktu.
 * Semua otomasi juga dapat dijalankan manual oleh admin dari aplikasi atau menu Spreadsheet.
 */

var PEMICU = { mingguan: 'otomasiMingguan', harian: 'otomasiHarian' };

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
 * Trainer yang dijadwalkan otomatis (mis. dari pengampu mapel) ditambahkan sebagai pengampu kelas,
 * agar dapat mengunggah materi & evaluasi untuk kelas itu. Tidak pernah menghapus trainer.
 */
function lengkapiTrainerKelas_() {
  var hari = hariIni_();
  var perKelas = {};
  dbFilter_('Pertemuan', function (m) { return m.sumber === 'OTOMATIS' && m.tanggal >= hari && m.kelasId && m.trainerId && m.status !== 'BATAL'; }).forEach(function (m) {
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
  if (lebih > 0) sh.deleteRows(2, lebih);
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

// ---------------------------------------------------------------------------
// Pemicu waktu (trigger)
// ---------------------------------------------------------------------------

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
