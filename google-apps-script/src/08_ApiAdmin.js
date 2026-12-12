/**
 * Fitur admin: pengguna, kelas, ruang, pola jadwal, pertemuan, pengaturan, otomasi, dan log.
 */

function adminBeranda_() {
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
  var info = { spreadsheetUrl: '', folderUrl: '', appUrl: '' };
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
  try {
    info.appUrl = ScriptApp.getService().getUrl() || '';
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
    maksUnggahMb: vAngka_(p.maksUnggahMb, 'Ukuran unggahan maksimal', { bulat: true, min: 1, maks: APP.MAKS_UNGGAH_MB, bawaan: pengaturanSemua_().maksUnggahMb }),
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
