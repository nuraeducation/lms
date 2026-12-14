/**
 * Ujian CBT (Computer Based Test), dibangun di atas kuis:
 * - token dari pengawas untuk memulai; ujian dapat dikunci ke satu perangkat;
 * - satu soal per layar dengan tanda ragu-ragu; jawaban tersimpan otomatis. Progres ditulis ke CacheService
 *   (cepat, tanpa antre kunci tulis), lalu ke Google Sheets berkala (APP.CBT_PERMANEN_DETIK) dan pada saat
 *   penting (pindah bagian, pelanggaran, selesai);
 * - keluar dari halaman ujian dicatat sebagai pelanggaran; ujian terkunci setelah batas tertentu;
 * - bagian/subtes: satu waktu untuk semua bagian (mis. SKD) atau tiap bagian berwaktu sendiri dan
 *   dikerjakan berurutan (mis. UTBK), masing-masing dengan skor dan ambang batas;
 * - pengawas memantau peserta, membuka kunci, mengizinkan pindah perangkat, menambah waktu, mengakhiri ujian.
 */

var CBT_MAKS_LOG = 30;
var CBT_HURUF_TOKEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cbtKunciCache_(jawabanId) { return 'cbt:' + jawabanId; }

function cbtBacaCache_(jawabanId) {
  try {
    var raw = CacheService.getScriptCache().get(cbtKunciCache_(jawabanId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function cbtTulisCache_(jawabanId, progres) {
  try {
    var json = JSON.stringify(progres);
    if (json.length > 95000) return false;
    CacheService.getScriptCache().put(cbtKunciCache_(jawabanId), json, APP.CBT_CACHE_DETIK);
    return true;
  } catch (e) {
    return false;
  }
}

function cbtHapusCache_(jawabanId) {
  try {
    CacheService.getScriptCache().remove(cbtKunciCache_(jawabanId));
  } catch (e) { /* abaikan */ }
}

/** Jalankan fn dengan kunci tulis & data segar dari Sheets. */
function cbtTulis_(fn) {
  return denganKunci_(function () {
    dbPastikanModeTulis_();
    return fn();
  });
}

/** Progres terbaru satu percobaan: dari cache bila lebih baru daripada yang tersimpan di Sheets. */
function cbtProgres_(j, cache) {
  var c = cache === undefined ? cbtBacaCache_(j.id) : cache;
  var pr = j.progres || {};
  var dariSheet = {
    jawaban: j.jawaban || {},
    lampiranEsai: j.lampiranEsai || {},
    ragu: pr.ragu || [],
    posisi: pr.posisi || 0,
    t: pr.t || 0,
    aktif: j.aktif || '',
    bagian: j.bagianAktif || 0,
  };
  if (c && (c.bagian || 0) === dariSheet.bagian && (c.t || 0) >= dariSheet.t) return c;
  return dariSheet;
}

function cbtTulisPermanen_(jawabanId, progres, tambahan) {
  dbUbah_('Jawaban', jawabanId, Object.assign({
    jawaban: progres.jawaban || {},
    lampiranEsai: progres.lampiranEsai || {},
    progres: { ragu: progres.ragu || [], posisi: progres.posisi || 0, t: progres.t || 0 },
    aktif: progres.aktif || sekarangIso_(),
  }, tambahan || {}));
}

function cbtPerangkatLain_(ev, j, perangkat) {
  return !!(ev.kunciPerangkat && j.perangkat && String(perangkat || '') !== j.perangkat);
}

/** Soal yang boleh dijawab saat ini: bagian aktif (ujian berwaktu per bagian) atau semua soal. */
function cbtSoalAktif_(ev, soal, j) {
  if (!ev.waktuPerBagian) return soal;
  var daftar = bagianEvaluasi_(ev, soal);
  var b = daftar[Math.min(j.bagianAktif || 0, daftar.length - 1)];
  return soal.filter(function (q) { return b && (q.bagian || '') === b.nama; });
}

/** Gabungkan kiriman siswa dengan progres lama. Jawaban bagian yang sudah ditutup tidak dapat diubah. */
function cbtGabungMasuk_(ev, soal, j, lama, p, user) {
  var aktif = cbtSoalAktif_(ev, soal, j);
  var boleh = {};
  aktif.forEach(function (q) { boleh[q.id] = true; });
  var jawaban = {};
  Object.keys(lama.jawaban || {}).forEach(function (k) { if (!boleh[k]) jawaban[k] = lama.jawaban[k]; });
  var masuk = bersihkanJawabanKuis_(aktif, p.jawaban);
  Object.keys(masuk).forEach(function (k) { jawaban[k] = masuk[k]; });

  var lampiranLama = {};
  Object.keys(lama.lampiranEsai || {}).forEach(function (k) {
    var l = lama.lampiranEsai[k];
    if (l && l.fileId) lampiranLama[l.fileId] = l;
  });
  var lampiranEsai = {};
  Object.keys(lama.lampiranEsai || {}).forEach(function (k) { if (!boleh[k]) lampiranEsai[k] = lama.lampiranEsai[k]; });
  var file = p.lampiranEsai || {};
  aktif.forEach(function (q) {
    if (q.tipe !== 'ESAI' || !file[q.id]) return;
    try {
      var l = lampiranSah_(file[q.id], user, lampiranLama, { untuk: 'ESAI', evaluasiId: ev.id });
      if (l) lampiranEsai[q.id] = l;
    } catch (e) { /* unggahan kedaluwarsa: diabaikan */ }
  });

  var ragu = (Array.isArray(p.ragu) ? p.ragu : []).map(String).filter(function (id, i, arr) { return boleh[id] && arr.indexOf(id) === i; });
  return {
    jawaban: jawaban,
    lampiranEsai: lampiranEsai,
    ragu: ragu,
    posisi: Math.max(0, Math.min(aktif.length - 1, Math.floor(Number(p.posisi) || 0))),
    t: Number(p.t) || 0,
    bagian: j.bagianAktif || 0,
  };
}

/** Peristiwa pelanggaran baru (belum tercatat) dari kiriman siswa. */
function cbtPelanggaranBaru_(j, daftar) {
  if (!Array.isArray(daftar) || !daftar.length) return [];
  var ada = {};
  (j.logPelanggaran || []).forEach(function (x) { if (x && x.id) ada[x.id] = true; });
  var hasil = [];
  daftar.slice(0, 20).forEach(function (x) {
    var id = String((x && x.id) || '').slice(0, 24);
    if (!id || ada[id]) return;
    ada[id] = true;
    hasil.push({
      id: id,
      jenis: String((x && x.jenis) || 'KELUAR').slice(0, 30),
      waktu: sekarangIso_(),
      detik: Math.max(0, Math.min(86400, Math.round(Number(x && x.detik) || 0))),
    });
  });
  return hasil;
}

/** Kumpulkan ujian (di dalam kunci tulis): nilai dihitung dari progres terakhir. */
function cbtSelesaikan_(ev, j, progres, oleh) {
  var soal = soalEvaluasi_(ev.id);
  var jawaban = bersihkanJawabanKuis_(soal, progres.jawaban);
  var nilai = nilaiKuis_(soal, Object.assign({}, j, { jawaban: jawaban, skorEsai: {}, nilaiManual: null }));
  var kini = sekarangIso_();
  var patch = {
    jawaban: jawaban,
    lampiranEsai: progres.lampiranEsai || {},
    progres: { ragu: progres.ragu || [], posisi: progres.posisi || 0, t: progres.t || 0 },
    dikumpulkan: kini,
    terlambat: false,
    nilaiOtomatis: nilai.nilaiOtomatis,
    nilaiAkhir: nilai.nilaiAkhir,
    status: nilai.status,
    aktif: kini,
    terkunci: false,
    diakhiriOleh: oleh || '',
  };
  dbUbah_('Jawaban', j.id, patch);
  cbtHapusCache_(j.id);
  return Object.assign({}, j, patch);
}

/**
 * Di dalam kunci tulis: bila waktu bagian aktif sudah habis, majukan ke bagian berikutnya (waktunya
 * dihitung sejak bagian sebelumnya berakhir); bila waktu ujian habis seluruhnya, kumpulkan otomatis.
 */
function cbtMajukanWaktu_(ev, j, now) {
  var tol = APP.TOLERANSI_KUIS_DETIK * 1000;
  var progres = cbtProgres_(j);
  var kini = Object.assign({}, j);
  var jumlahBagian = ev.waktuPerBagian ? (ev.bagian || []).length : 0;
  for (var aman = 0; aman < 50; aman++) {
    var batas = batasWaktuKuis_(ev, kini);
    if (!batas || now <= new Date(batas).getTime() + tol) break;
    var idx = kini.bagianAktif || 0;
    var tenggatLewat = ev.tenggat && new Date(batas).getTime() >= new Date(ev.tenggat).getTime() + (kini.tambahanMenit || 0) * 60000;
    if (idx < jumlahBagian - 1 && !tenggatLewat) {
      kini.bagianAktif = idx + 1;
      kini.mulaiBagian = batas;
      kini.tambahanMenit = 0;
      continue;
    }
    return cbtSelesaikan_(ev, kini, progres, 'WAKTU');
  }
  if ((kini.bagianAktif || 0) !== (j.bagianAktif || 0)) {
    cbtTulisPermanen_(j.id, Object.assign({}, progres, { ragu: [], posisi: 0 }), {
      bagianAktif: kini.bagianAktif,
      mulaiBagian: kini.mulaiBagian,
      tambahanMenit: 0,
    });
    cbtHapusCache_(j.id);
    return dbCari_('Jawaban', j.id);
  }
  return j;
}

/** Bila waktunya sudah lewat, perbarui percobaan (pindah bagian / kumpulkan otomatis). */
function cbtSegarkan_(ev, j) {
  if (!j || j.status !== 'DIKERJAKAN') return j;
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  if (!batas || now <= new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000) return j;
  return cbtTulis_(function () {
    var segar = dbCari_('Jawaban', j.id);
    if (!segar || segar.status !== 'DIKERJAKAN') return segar || j;
    return cbtMajukanWaktu_(ev, segar, now);
  });
}

/** Lengkapi detail evaluasi untuk ujian CBT yang sedang dikerjakan. */
function cbtIsiDetail_(out, ev, soal, j, ctx) {
  var perangkat = String(ctx.payload.perangkat || '').slice(0, 60);
  if (ev.kunciPerangkat && !j.perangkat && perangkat) {
    // Perangkat pertama setelah pengawas mengizinkan pindah perangkat menjadi perangkat ujian.
    j = cbtTulis_(function () {
      var segar = dbCari_('Jawaban', j.id);
      if (segar && !segar.perangkat) dbUbah_('Jawaban', j.id, { perangkat: perangkat });
      return dbCari_('Jawaban', j.id) || j;
    });
  }
  out.terkunci = !!j.terkunci;
  out.pelanggaran = j.pelanggaran || 0;
  out.batasWaktu = batasWaktuKuis_(ev, j);
  out.minSelesai = ev.minMenit ? new Date(new Date(j.mulai).getTime() + ev.minMenit * 60000).toISOString() : '';
  if (cbtPerangkatLain_(ev, j, perangkat)) {
    out.perangkatLain = true;
    return;
  }
  var daftar = bagianEvaluasi_(ev, soal);
  var idx = ev.waktuPerBagian ? Math.min(j.bagianAktif || 0, daftar.length - 1) : -1;
  out.bagianAktif = idx;
  out.soal = soalUntukSiswa_(soal, ev, j, false, idx >= 0 ? { bagian: daftar[idx].nama, nomorPerBagian: true } : {});
  var pr = cbtProgres_(j);
  var ada = {};
  out.soal.forEach(function (q) { ada[q.id] = true; });
  var saring = function (peta) {
    var o = {};
    Object.keys(peta || {}).forEach(function (k) { if (ada[k]) o[k] = peta[k]; });
    return o;
  };
  out.progres = {
    jawaban: saring(pr.jawaban),
    lampiranEsai: saring(pr.lampiranEsai),
    ragu: (pr.ragu || []).filter(function (id) { return ada[id]; }),
    posisi: pr.posisi || 0,
    t: pr.t || 0,
  };
}

// ---------------------------------------------------------------------------
// Handler siswa
// ---------------------------------------------------------------------------

function cbtEvaluasiSiswa_(ctx) {
  var ev = evaluasiUntukSiswa_(ctx.user, ctx.payload.id);
  if (!ev.cbt || ev.tipe !== 'KUIS') gagal_('Evaluasi ini bukan ujian CBT.');
  return ev;
}

/**
 * Simpan otomatis + denyut (dipanggil berkala oleh layar ujian). Tidak memakai kunci tulis kecuali perlu
 * menulis ke Sheets. Mengembalikan keadaan terbaru: terkunci, batas waktu (mis. setelah tambahan waktu), dll.
 */
function siswaCbtSimpan_(ctx) {
  var p = ctx.payload;
  var ev = cbtEvaluasiSiswa_(ctx);
  var j = p.jawabanId ? dbCariCepat_('Jawaban', String(p.jawabanId)) : null;
  if (!j || j.siswaId !== ctx.user.id || j.evaluasiId !== ev.id) j = jawabanSiswa_(ev.id, ctx.user.id);
  if (!j) gagal_('Mulai ujian terlebih dahulu.');
  if (j.status !== 'DIKERJAKAN') return { status: 'SELESAI' };
  var perangkat = String(p.perangkat || '').slice(0, 60);
  if (cbtPerangkatLain_(ev, j, perangkat)) return { status: 'DIKERJAKAN', perangkatLain: true };

  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  var dalamWaktu = !batas || now <= new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000;
  var lama = cbtProgres_(j);
  var progres = lama;
  var bagianCocok = !ev.waktuPerBagian || (Number(p.bagian) || 0) === (j.bagianAktif || 0);
  var lebihBaru = (Number(p.t) || 0) < (lama.t || 0); // server punya progres lebih baru (mis. dari perangkat lain)
  var diterima = dalamWaktu && bagianCocok && !lebihBaru;
  if (diterima) progres = cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user);
  progres.aktif = sekarangIso_();

  var adaPelanggaran = cbtPelanggaranBaru_(j, p.pelanggaran).length > 0;
  var klaimPerangkat = ev.kunciPerangkat && !j.perangkat && perangkat;
  var lamaTersimpan = !j.aktif || now - new Date(j.aktif).getTime() > APP.CBT_PERMANEN_DETIK * 1000;
  var permanen = adaPelanggaran || klaimPerangkat || lamaTersimpan || !!p.permanen;
  if (!permanen && dalamWaktu) permanen = !cbtTulisCache_(j.id, progres);
  if (permanen) {
    j = cbtTulis_(function () {
      var segar = dbCari_('Jawaban', j.id);
      if (!segar || segar.status !== 'DIKERJAKAN') return segar;
      var patch = {};
      if (ev.kunciPerangkat && !segar.perangkat && perangkat) patch.perangkat = perangkat;
      var baru = cbtPelanggaranBaru_(segar, p.pelanggaran);
      if (baru.length) {
        patch.pelanggaran = (segar.pelanggaran || 0) + baru.length;
        patch.logPelanggaran = (segar.logPelanggaran || []).concat(baru).slice(-CBT_MAKS_LOG);
        if (ev.maksPelanggaran && patch.pelanggaran >= ev.maksPelanggaran) patch.terkunci = true;
      }
      if ((segar.bagianAktif || 0) === (j.bagianAktif || 0)) {
        cbtTulisPermanen_(segar.id, progres, patch);
        cbtTulisCache_(segar.id, progres);
      } else if (Object.keys(patch).length) {
        dbUbah_('Jawaban', segar.id, patch);
      }
      return dbCari_('Jawaban', segar.id);
    }) || j;
  }
  if (!dalamWaktu) j = cbtSegarkan_(ev, j);
  if (!j || j.status !== 'DIKERJAKAN') return { status: 'SELESAI', waktuHabis: true };
  return {
    status: 'DIKERJAKAN',
    tersimpan: diterima ? progres.aktif : '',
    muatUlang: dalamWaktu && (!bagianCocok || lebihBaru),
    terkunci: !!j.terkunci,
    pelanggaran: j.pelanggaran || 0,
    batasWaktu: batasWaktuKuis_(ev, j),
    bagianAktif: ev.waktuPerBagian ? j.bagianAktif || 0 : -1,
    sekarang: sekarangIso_(),
  };
}

/** Kumpulkan ujian CBT (dipanggil dari siswa.evaluasi.kirim, di dalam kunci tulis). */
function cbtKirim_(ctx, ev, j) {
  var p = ctx.payload;
  if (cbtPerangkatLain_(ev, j, p.perangkat)) gagal_('Ujian ini sedang dikerjakan di perangkat lain. Minta pengawas mengizinkan pindah perangkat.');
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  var batasMs = batas ? new Date(batas).getTime() : 0;
  var habis = batas && now > batasMs + APP.TOLERANSI_KUIS_DETIK * 1000;
  var waktuTiba = batas && now >= batasMs - 5000;
  var jumlahBagian = ev.waktuPerBagian ? (ev.bagian || []).length : 0;
  if (habis) {
    var akhir = cbtMajukanWaktu_(ev, j, now);
    if (akhir.status === 'DIKERJAKAN') gagal_('Waktu bagian ini sudah habis. Muat ulang halaman untuk melanjutkan.');
    catatLog_(ctx.user, 'CBT_SELESAI', ev.judul + ' (waktu habis)');
    return { status: akhir.status, nilaiAkhir: akhir.status === 'DINILAI' && nilaiTampil_(ev) ? akhir.nilaiAkhir : null, waktuHabis: true };
  }
  if (jumlahBagian && (j.bagianAktif || 0) < jumlahBagian - 1) gagal_('Masih ada bagian berikutnya. Gunakan tombol "Lanjut ke bagian berikutnya".');
  if (!waktuTiba && ev.minMenit) {
    var boleh = new Date(j.mulai).getTime() + ev.minMenit * 60000;
    if (now < boleh) gagal_('Ujian baru dapat diselesaikan mulai pukul ' + Utilities.formatDate(new Date(boleh), zonaWaktu_(), 'HH.mm') + '.');
  }
  var lama = cbtProgres_(j);
  var progres = (Number(p.t) || 0) >= (lama.t || 0) ? cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user) : lama;
  var hasil = cbtSelesaikan_(ev, j, progres, '');
  catatLog_(ctx.user, 'CBT_SELESAI', ev.judul);
  return { status: hasil.status, nilaiAkhir: hasil.status === 'DINILAI' && nilaiTampil_(ev) ? hasil.nilaiAkhir : null, waktuHabis: false };
}

/** Selesaikan bagian aktif lalu buka bagian berikutnya (ujian berwaktu per bagian). */
function siswaCbtBagian_(ctx) {
  var p = ctx.payload;
  var ev = cbtEvaluasiSiswa_(ctx);
  if (!ev.waktuPerBagian) gagal_('Ujian ini tidak memiliki bagian berwaktu.');
  var j = jawabanSiswa_(ev.id, ctx.user.id);
  if (!j) gagal_('Mulai ujian terlebih dahulu.');
  if (j.status !== 'DIKERJAKAN') return siswaEvaluasiDetail_(ctx);
  if (cbtPerangkatLain_(ev, j, p.perangkat)) gagal_('Ujian ini sedang dikerjakan di perangkat lain. Minta pengawas mengizinkan pindah perangkat.');
  var idx = j.bagianAktif || 0;
  if (Number(p.dari) !== idx) return siswaEvaluasiDetail_(ctx); // sudah berpindah (mis. permintaan terkirim dua kali)
  var now = Date.now();
  var batas = batasWaktuKuis_(ev, j);
  if (batas && now > new Date(batas).getTime() + APP.TOLERANSI_KUIS_DETIK * 1000) {
    cbtMajukanWaktu_(ev, j, now);
    return siswaEvaluasiDetail_(ctx);
  }
  var lama = cbtProgres_(j);
  var progres = (Number(p.t) || 0) >= (lama.t || 0) ? cbtGabungMasuk_(ev, soalEvaluasi_(ev.id), j, lama, p, ctx.user) : lama;
  if (idx >= (ev.bagian || []).length - 1) {
    cbtSelesaikan_(ev, j, progres, '');
    catatLog_(ctx.user, 'CBT_SELESAI', ev.judul);
  } else {
    var kini = sekarangIso_();
    cbtTulisPermanen_(j.id, Object.assign({}, progres, { ragu: [], posisi: 0, aktif: kini }), {
      bagianAktif: idx + 1,
      mulaiBagian: kini,
      tambahanMenit: 0,
    });
    cbtHapusCache_(j.id);
  }
  return siswaEvaluasiDetail_(ctx);
}

// ---------------------------------------------------------------------------
// Pengawas (trainer/admin)
// ---------------------------------------------------------------------------

function cbtEvaluasiStaf_(user, id) {
  var ev = evaluasiStaf_(user, id);
  if (!ev.cbt || ev.tipe !== 'KUIS') gagal_('Evaluasi ini bukan ujian CBT.');
  return ev;
}

function cbtTokenBaru_() {
  var t = '';
  for (var i = 0; i < 6; i++) t += CBT_HURUF_TOKEN.charAt(Math.floor(Math.random() * CBT_HURUF_TOKEN.length));
  return t;
}

/** Token: huruf/angka 4–12 karakter (huruf besar). Kosong = tanpa token. */
function cbtTokenSah_(v) {
  var t = String(v || '').trim().toUpperCase();
  if (!t) return '';
  if (!/^[A-Z0-9]{4,12}$/.test(t)) gagal_('Token ujian harus 4–12 huruf/angka tanpa spasi.');
  return t;
}

/** Status pengerjaan semua peserta untuk layar pantau pengawas (diperbarui berkala). */
function trainerCbtPantau_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var soal = soalEvaluasi_(ev.id);
  var bagian = bagianEvaluasi_(ev, soal);
  var now = Date.now();
  var tol = APP.TOLERANSI_KUIS_DETIK * 1000;
  var daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; });
  // Percobaan yang waktunya habis diperbarui lebih dulu (pindah bagian / dikumpulkan otomatis).
  var lewat = daftar.filter(function (j) {
    var b = j.status === 'DIKERJAKAN' ? batasWaktuKuis_(ev, j) : '';
    return b && now > new Date(b).getTime() + tol;
  });
  if (lewat.length) {
    cbtTulis_(function () {
      lewat.forEach(function (j) {
        var segar = dbCari_('Jawaban', j.id);
        if (segar && segar.status === 'DIKERJAKAN') cbtMajukanWaktu_(ev, segar, now);
      });
    });
    daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id; });
  }
  var berjalan = daftar.filter(function (j) { return j.status === 'DIKERJAKAN'; });
  var cache = {};
  try {
    var c = CacheService.getScriptCache();
    var kunci = berjalan.map(function (j) { return cbtKunciCache_(j.id); });
    var semua = kunci.length && typeof c.getAll === 'function' ? c.getAll(kunci) : null;
    berjalan.forEach(function (j) {
      var raw = semua ? semua[cbtKunciCache_(j.id)] : c.get(cbtKunciCache_(j.id));
      if (raw) cache[j.id] = JSON.parse(raw);
    });
  } catch (e) { /* cache tidak tersedia: pakai data Sheets */ }

  var perSiswa = indeksBy_(daftar, 'siswaId');
  var anggota = siswaDiKelas_(ev.kelasId);
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ids = anggota.map(function (s) { return s.id; });
  Object.keys(perSiswa).forEach(function (sid) { if (ids.indexOf(sid) < 0) ids.push(sid); });
  var baris = ids.map(function (sid) {
    var s = pengguna[sid];
    var j = perSiswa[sid];
    var b = {
      siswaId: sid,
      nama: s ? s.nama : 'Pengguna terhapus',
      username: s ? s.username : '',
      bukanAnggota: anggota.every(function (a) { return a.id !== sid; }),
      jawabanId: j ? j.id : '',
      status: j ? j.status : 'BELUM',
      jumlahSoal: soal.length,
    };
    if (!j) return b;
    var pr = j.status === 'DIKERJAKAN' ? cbtProgres_(j, cache[j.id] || null) : { jawaban: j.jawaban || {}, ragu: (j.progres || {}).ragu || [], aktif: j.aktif };
    b.terjawab = soal.filter(function (q) { return logicSudahDijawab_(q, (pr.jawaban || {})[q.id]) || (pr.lampiranEsai && pr.lampiranEsai[q.id]); }).length;
    b.ragu = (pr.ragu || []).length;
    b.terkunci = !!j.terkunci;
    b.pelanggaran = j.pelanggaran || 0;
    b.logPelanggaran = (j.logPelanggaran || []).slice(-5);
    b.perangkat = !!j.perangkat;
    b.mulai = j.mulai;
    b.aktif = pr.aktif && String(pr.aktif) > String(j.aktif || '') ? pr.aktif : j.aktif || j.mulai;
    b.tambahanMenit = j.tambahanMenit || 0;
    b.diakhiriOleh = j.diakhiriOleh || '';
    if (j.status === 'DIKERJAKAN') {
      b.batasWaktu = batasWaktuKuis_(ev, j);
      if (ev.waktuPerBagian) {
        b.bagianAktif = j.bagianAktif || 0;
        b.bagianNama = bagian[b.bagianAktif] ? bagian[b.bagianAktif].nama : '';
      }
    } else {
      b.dikumpulkan = j.dikumpulkan;
      b.nilaiAkhir = j.status === 'DINILAI' ? j.nilaiAkhir : null;
      b.skor = skorBagian_(ev, soal, j).poin;
    }
    return b;
  });
  var hitung = function (fn) { return baris.filter(fn).length; };
  return {
    evaluasi: {
      id: ev.id,
      judul: ev.judul,
      mapel: ev.mapel,
      kelasNama: namaDari_(indeksBy_(dbSemua_('Kelas')), ev.kelasId),
      token: ev.token || '',
      terbit: ev.terbit,
      mulai: ev.mulai,
      tenggat: ev.tenggat,
      durasiMenit: ev.durasiMenit,
      waktuPerBagian: !!ev.waktuPerBagian,
      maksPelanggaran: ev.maksPelanggaran || 0,
      kunciPerangkat: !!ev.kunciPerangkat,
      jumlahSoal: soal.length,
      bagian: bagian.map(function (x) { return { nama: x.nama, jumlah: x.jumlah, durasiMenit: x.durasiMenit }; }),
    },
    baris: baris,
    ringkasan: {
      peserta: anggota.length,
      belum: hitung(function (b) { return b.status === 'BELUM' && !b.bukanAnggota; }),
      mengerjakan: hitung(function (b) { return b.status === 'DIKERJAKAN'; }),
      terkunci: hitung(function (b) { return b.status === 'DIKERJAKAN' && b.terkunci; }),
      selesai: hitung(function (b) { return b.status === 'DIKUMPULKAN' || b.status === 'DINILAI'; }),
    },
    sekarang: sekarangIso_(),
  };
}

/** Tindakan pengawas untuk satu peserta. */
function trainerCbtAksi_(ctx) {
  var p = ctx.payload;
  var aksi = vPilihan_(p.aksi, ['BUKA_KUNCI', 'IZINKAN_PERANGKAT', 'TAMBAH_WAKTU', 'AKHIRI'], 'Tindakan');
  var j = dbCari_('Jawaban', String(p.jawabanId || ''));
  if (!j) gagal_('Peserta ujian tidak ditemukan.');
  var ev = cbtEvaluasiStaf_(ctx.user, j.evaluasiId);
  if (j.status !== 'DIKERJAKAN') gagal_('Peserta ini sudah menyelesaikan ujian.');
  var siswa = dbCari_('Pengguna', j.siswaId);
  var nama = siswa ? siswa.nama : j.siswaId;
  var hasil = { ok: true };
  if (aksi === 'BUKA_KUNCI') {
    dbUbah_('Jawaban', j.id, { terkunci: false });
  } else if (aksi === 'IZINKAN_PERANGKAT') {
    dbUbah_('Jawaban', j.id, { perangkat: '' });
  } else if (aksi === 'TAMBAH_WAKTU') {
    var menit = vAngka_(p.menit, 'Tambahan waktu', { wajib: true, bulat: true, min: 1, maks: 180 });
    dbUbah_('Jawaban', j.id, { tambahanMenit: (j.tambahanMenit || 0) + menit });
    hasil.menit = menit;
  } else {
    var akhir = cbtSelesaikan_(ev, j, cbtProgres_(j), 'PENGAWAS');
    hasil.status = akhir.status;
  }
  catatLog_(ctx.user, 'CBT_' + aksi, ev.judul + ' — ' + nama);
  return hasil;
}

/** Akhiri ujian semua peserta yang masih mengerjakan (mis. saat sesi ujian ditutup). */
function trainerCbtAkhiriSemua_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var daftar = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id && j.status === 'DIKERJAKAN'; });
  daftar.forEach(function (j) { cbtSelesaikan_(ev, j, cbtProgres_(j), 'PENGAWAS'); });
  catatLog_(ctx.user, 'CBT_AKHIRI_SEMUA', ev.judul + ' (' + daftar.length + ' peserta)');
  return { jumlah: daftar.length };
}

/** Ganti token ujian (acak bila kosong). Peserta yang sudah mulai tidak terpengaruh. */
function trainerCbtToken_(ctx) {
  var ev = cbtEvaluasiStaf_(ctx.user, ctx.payload.id);
  var token = ctx.payload.hapus ? '' : cbtTokenSah_(ctx.payload.token) || cbtTokenBaru_();
  dbUbah_('Evaluasi', ev.id, { token: token });
  catatLog_(ctx.user, 'CBT_TOKEN', ev.judul);
  return { token: token };
}

/**
 * Umumkan (atau sembunyikan lagi) nilai kuis/ujian yang disembunyikan. Saat diumumkan, siswa yang sudah
 * mengumpulkan dapat dikabari lewat notifikasi.
 */
function trainerEvaluasiUmumkan_(ctx) {
  var p = ctx.payload;
  var ev = evaluasiStaf_(ctx.user, p.id);
  if (ev.tipe !== 'KUIS') gagal_('Hanya nilai kuis/ujian yang dapat diumumkan.');
  var umumkan = vBool_(p.umumkan);
  dbUbah_('Evaluasi', ev.id, { sembunyikanNilai: !umumkan });
  var notifId = '';
  if (umumkan && vBool_(p.kabari) && ev.terbit) {
    var ids = dbFilter_('Jawaban', function (j) { return j.evaluasiId === ev.id && j.status !== 'DIKERJAKAN'; })
      .map(function (j) { return j.siswaId; })
      .slice(0, NOTIF.MAKS_PENGGUNA);
    if (ids.length) {
      notifId = notifBuat_({
        jenis: 'NILAI',
        judul: 'Nilai diumumkan: ' + ev.judul,
        pesan: 'Nilai ' + (ev.cbt ? 'ujian' : 'kuis') + ' "' + ev.judul + '" sudah dapat dilihat di menu Evaluasi.',
        sasaran: 'PENGGUNA',
        sasaranIds: ids,
        tautan: 'evaluasi',
        tautanId: ev.id,
      }, ctx.user);
    }
  }
  catatLog_(ctx.user, umumkan ? 'NILAI_UMUMKAN' : 'NILAI_SEMBUNYIKAN', ev.judul);
  return { sembunyikanNilai: !umumkan, notifId: notifId };
}
