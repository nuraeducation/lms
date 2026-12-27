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

/**
 * Ruang untuk beberapa pertemuan: bergiliran seperti jadwal otomatis, tanpa bentrok dengan `lainnya` → Map(pertemuan → id ruang).
 * kelasBaru: kelas yang belum tersimpan (dari file jadwal).
 */
function pilihRuangBanyak_(target, lainnya, kelasBaru) {
  var jumlah = jumlahSiswaPerKelas_();
  var kelas = dbSemua_('Kelas').concat(kelasBaru || []).map(function (k) { return Object.assign(k, { jumlahSiswa: jumlah[k.id] || 0 }); });
  var classIndex = {};
  kelas.sort(function (a, b) { return a.nama.localeCompare(b.nama); }).forEach(function (k, i) { classIndex[k.id] = i; });
  return logicAssignRooms_({
    meetings: target,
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
}

/** Pilih ruang kosong sesuai prioritas ruang (utama dulu, cadangan bila perlu). */
function pilihRuangOtomatis_(target, lainnya) {
  return pilihRuangBanyak_([target], lainnya).get(target) || '';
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
