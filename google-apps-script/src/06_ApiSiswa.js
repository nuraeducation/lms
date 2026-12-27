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
