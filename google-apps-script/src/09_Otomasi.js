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
