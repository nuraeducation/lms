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
