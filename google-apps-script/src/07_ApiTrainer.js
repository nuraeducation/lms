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
  var jawaban = dbSemua_('Jawaban');
  var soal = dbSemua_('Soal');
  var jumlahSiswa = {};
  dbSemua_('Pengguna').forEach(function (u) {
    if (u.peran !== PERAN.SISWA || !u.aktif) return;
    (u.kelasIds || []).forEach(function (k) { jumlahSiswa[k] = (jumlahSiswa[k] || 0) + 1; });
  });
  return dbFilter_('Evaluasi', function (e) { return ids.indexOf(e.kelasId) >= 0; })
    .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
    .map(function (e) {
      var js = jawaban.filter(function (j) { return j.evaluasiId === e.id && j.status !== 'DIKERJAKAN'; });
      var dinilai = js.filter(function (j) { return j.status === 'DINILAI'; });
      return Object.assign(e, {
        kelasNama: namaDari_(peta.kelas, e.kelasId),
        jumlahSoal: soal.filter(function (q) { return q.evaluasiId === e.id; }).length,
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
  return {
    jawaban: Object.assign(j, { fileUrl: j.fileId ? 'https://drive.google.com/file/d/' + j.fileId + '/view' : '' }),
    siswa: siswa ? { id: siswa.id, nama: siswa.nama, username: siswa.username } : { id: j.siswaId, nama: 'Pengguna terhapus' },
    evaluasi: ev,
    soal: ev.tipe === 'KUIS' ? soalTerurut_(ev, soalEvaluasi_(ev.id)) : [],
    skor: ev.tipe === 'KUIS' && j.status !== 'DIKERJAKAN' ? skorBagian_(ev, soalEvaluasi_(ev.id), j) : null,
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
