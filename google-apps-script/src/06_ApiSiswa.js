/**
 * Fitur siswa: beranda, materi, evaluasi (kuis & tugas), nilai, dan jadwal.
 * Siswa hanya dapat melihat data kelas yang diikutinya dan yang sudah diterbitkan.
 */

// ---------------------------------------------------------------------------
// Bantuan evaluasi (dipakai siswa & trainer)
// ---------------------------------------------------------------------------

function soalEvaluasi_(evaluasiId) {
  return dbFilter_('Soal', function (q) { return q.evaluasiId === evaluasiId; }).sort(function (a, b) {
    return (a.urutan || 0) - (b.urutan || 0);
  });
}

/** Batas waktu pengerjaan kuis untuk satu percobaan (ISO), atau '' bila tanpa batas. */
function batasWaktuKuis_(ev, jawaban) {
  var batas = [];
  if (ev.durasiMenit && jawaban && jawaban.mulai) batas.push(new Date(jawaban.mulai).getTime() + ev.durasiMenit * 60000);
  if (ev.tenggat) batas.push(new Date(ev.tenggat).getTime());
  return batas.length ? new Date(Math.min.apply(null, batas)).toISOString() : '';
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

function evaluasiUntukSiswa_(user, id) {
  var ev = dbCari_('Evaluasi', id);
  if (!ev || !ev.terbit || (user.kelasIds || []).indexOf(ev.kelasId) < 0) gagal_('Evaluasi tidak ditemukan.');
  return ev;
}

function jawabanSiswa_(evaluasiId, siswaId) {
  var rows = dbFilter_('Jawaban', function (j) { return j.evaluasiId === evaluasiId && j.siswaId === siswaId; });
  return rows[0] || null;
}

function soalUntukSiswa_(soal, ev, jawaban, tampilkanKunci) {
  var list = ev.acakSoal && jawaban ? logicShuffle_(soal, jawaban.id) : soal;
  return list.map(function (q, i) {
    var o = { id: q.id, nomor: i + 1, tipe: q.tipe, pertanyaan: q.pertanyaan, opsi: q.opsi || [], bobot: q.bobot, lampiran: q.lampiran || null };
    if (tampilkanKunci) {
      o.kunci = q.kunci;
      o.pembahasan = q.pembahasan || '';
    }
    return o;
  });
}

function ringkasJawaban_(j) {
  if (!j) return null;
  return {
    id: j.id,
    status: j.status,
    mulai: j.mulai,
    dikumpulkan: j.dikumpulkan,
    terlambat: j.terlambat,
    nilaiAkhir: j.status === 'DINILAI' ? j.nilaiAkhir : null,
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
  var nilai = dbFilter_('Jawaban', function (j) { return j.siswaId === user.id && j.status === 'DINILAI'; }).map(function (j) {
    return j.nilaiAkhir;
  });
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
  var jumlahSoal = {};
  dbSemua_('Soal').forEach(function (q) { jumlahSoal[q.evaluasiId] = (jumlahSoal[q.evaluasiId] || 0) + 1; });
  return dbFilter_('Evaluasi', function (e) { return e.terbit && kelasIds.indexOf(e.kelasId) >= 0; })
    .map(function (e) {
      var j = milikSaya[e.id] || null;
      return {
        id: e.id,
        judul: e.judul,
        deskripsi: e.deskripsi,
        tipe: e.tipe,
        mapel: e.mapel,
        kelasNama: namaDari_(peta.kelas, e.kelasId),
        mulai: e.mulai,
        tenggat: e.tenggat,
        durasiMenit: e.durasiMenit,
        kkm: e.kkm,
        jumlahSoal: jumlahSoal[e.id] || 0,
        statusSaya: statusEvaluasiSiswa_(e, j),
        jawaban: ringkasJawaban_(j),
      };
    })
    .sort(function (a, b) {
      return String(a.tenggat || '9999').localeCompare(String(b.tenggat || '9999')) || a.judul.localeCompare(b.judul);
    });
}

function siswaEvaluasiDetail_(ctx) {
  var ev = evaluasiUntukSiswa_(ctx.user, ctx.payload.id);
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  var status = statusEvaluasiSiswa_(ev, j);
  var out = {
    evaluasi: {
      id: ev.id,
      judul: ev.judul,
      deskripsi: ev.deskripsi,
      tipe: ev.tipe,
      mapel: ev.mapel,
      mulai: ev.mulai,
      tenggat: ev.tenggat,
      durasiMenit: ev.durasiMenit,
      kkm: ev.kkm,
      tampilkanKunci: ev.tampilkanKunci,
      // Lampiran kuis baru terlihat setelah kuis dimulai (agar soal tidak bocor sebelum waktu berjalan).
      lampiran: status === 'BELUM_DIBUKA' || (ev.tipe === 'KUIS' && status === 'TERBUKA') ? [] : ev.lampiran || [],
      jumlahLampiran: (ev.lampiran || []).length,
    },
    statusSaya: status,
    jawaban: ringkasJawaban_(j),
    soal: [],
  };
  if (ev.tipe === 'KUIS') {
    var soal = soalEvaluasi_(ev.id);
    out.jumlahSoal = soal.length;
    if (status === 'DIKERJAKAN') {
      out.soal = soalUntukSiswa_(soal, ev, j, false);
      out.batasWaktu = batasWaktuKuis_(ev, j);
    } else if ((status === 'DIKUMPULKAN' || status === 'DINILAI') && ev.tampilkanKunci) {
      out.soal = soalUntukSiswa_(soal, ev, j, true);
      out.jawabanSaya = j.jawaban || {};
      out.lampiranEsai = j.lampiranEsai || {};
      out.skorEsai = j.status === 'DINILAI' ? j.skorEsai || {} : {};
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
    if (status === 'BELUM_DIBUKA') gagal_('Kuis belum dibuka.');
    if (status === 'DITUTUP') gagal_('Kuis sudah ditutup.');
    if (soalEvaluasi_(ev.id).length === 0) gagal_('Kuis belum memiliki soal.');
    j = {
      id: idBaru_('J'),
      evaluasiId: ev.id,
      siswaId: ctx.user.id,
      jawaban: {},
      skorEsai: {},
      mulai: sekarangIso_(),
      status: 'DIKERJAKAN',
      terlambat: false,
    };
    dbTambah_('Jawaban', j);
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
    var soal = soalEvaluasi_(ev.id);
    var batas = batasWaktuKuis_(ev, j);
    var habis = batas && now > new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000;
    var jawaban = {};
    var lampiranEsai = {};
    if (!habis) {
      var masuk = p.jawaban || {};
      var file = p.lampiranEsai || {};
      soal.forEach(function (q) {
        if (q.tipe === 'ESAI' && file[q.id]) {
          lampiranEsai[q.id] = lampiranSah_(file[q.id], ctx.user, null, { untuk: 'ESAI', evaluasiId: ev.id });
        }
        var a = masuk[q.id];
        if (a === undefined || a === null || a === '') return;
        if (q.tipe === 'ESAI') jawaban[q.id] = vTeks_(a, 'Jawaban esai', { maks: 5000 });
        else if (Number(a) >= 0 && Number(a) < (q.opsi || []).length) jawaban[q.id] = Number(a);
      });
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
    return { status: nilai.status, nilaiAkhir: nilai.status === 'DINILAI' ? nilai.nilaiAkhir : null, waktuHabis: !!habis };
  }

  // TUGAS
  if (j && j.status === 'DINILAI') gagal_('Tugas sudah dinilai dan tidak dapat diubah.');
  if (ev.mulai && new Date(ev.mulai).getTime() > now) gagal_('Tugas belum dibuka.');
  var teks = vTeks_(p.teks, 'Jawaban', { maks: 20000 });
  var url = vTeks_(p.url, 'Tautan', { maks: 1000 });
  if (url && !/^https?:\/\//i.test(url)) gagal_('Tautan harus diawali http:// atau https://');
  var berkas = j ? { fileId: j.fileId, namaFile: j.namaFile } : { fileId: '', namaFile: '' };
  if (p.file && p.file.data) {
    var simpan = simpanFile_(p.file, 'Tugas Siswa');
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
