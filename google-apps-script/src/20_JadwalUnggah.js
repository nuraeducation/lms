/**
 * Unggah jadwal: jadwal dari file (mis. ekspor aSc TimeTables) menjadi pertemuan di LMS, lalu siswa tiap kelas langsung
 * menerima pemberitahuannya.
 *
 * File dibaca di peramban (web/BacaJadwal.js & web/FileJadwal.js). Yang sampai di sini sudah berupa daftar pertemuan:
 * {kelasId, tanggal, mulai, selesai, trainerId, namaTrainer, mapel, ruangId, catatan}.
 *
 * Masa sebuah file = Senin pekan pertamanya sampai Minggu pekan terakhirnya, untuk kelas-kelas yang ada di dalamnya.
 * Selama masa itu isi file menggantikan pola mingguan dan file sebelumnya:
 *   - pertemuan yang sama diperbarui di tempat, jadi presensi dan ruangnya tetap;
 *   - pertemuan yang tidak ada lagi di file dihapus, dan pola mingguan tidak membuat pertemuan (`covered` di
 *     logicPlanSchedule_);
 *   - yang diatur admin sendiri (terkunci, manual, dibatalkan), yang sudah berisi presensi, dan yang sudah lewat tidak
 *     diubah.
 */

var UNGGAH = {
  MAKS_SESI: 1500,
  MAKS_HARI: 200, // rentang tanggal satu file (± satu semester)
  MAKS_RIWAYAT: 30,
  MAKS_NAMA_LAIN: 500, // per jenis nama
  MAKS_PESAN: 1950, // notifikasi paling panjang 2000 huruf
  MAKS_KONFLIK: 40,
  JAM_UMUM: [['16:00', '17:30'], ['19:00', '20:30']], // dipakai contoh Excel bila LMS belum punya jadwal
};

/** Masa yang jadwalnya berasal dari file: {kelasId: [[dari, sampai], …]}. */
function unggahCakupan_() {
  var out = {};
  dbSemua_('UnggahanJadwal').forEach(function (u) {
    Object.keys(u.cakupan || {}).forEach(function (k) { (out[k] = out[k] || []).push(u.cakupan[k]); });
  });
  return out;
}

/** Penulisan nama di file yang pernah dipasangkan admin: {kelas: {teks: id}, trainer, ruang, mapel}. trainer '-' = tulis namanya saja. */
function unggahNamaLain_() {
  var r = dbCari_('Pengaturan', 'jadwalNamaLain');
  var isi = null;
  try { isi = r && r.nilai ? JSON.parse(r.nilai) : null; } catch (e) { isi = null; }
  var out = {};
  ['kelas', 'trainer', 'ruang', 'mapel'].forEach(function (j) { out[j] = (isi && isi[j]) || {}; });
  return out;
}

function unggahSimpanNamaLain_(baru, idKelas) {
  if (!baru || typeof baru !== 'object') return;
  var ada = { kelas: indeksBy_(dbSemua_('Kelas')), trainer: indeksBy_(dbSemua_('Pengguna')), ruang: indeksBy_(dbSemua_('Ruang')) };
  var semua = unggahNamaLain_();
  var asal = JSON.stringify(semua);
  Object.keys(semua).forEach(function (j) {
    Object.keys(baru[j] || {}).slice(0, UNGGAH.MAKS_NAMA_LAIN).forEach(function (teks) {
      var v = String(baru[j][teks] || '');
      if (j === 'kelas' && idKelas[v]) v = idKelas[v];
      var k = teks.slice(0, 100);
      delete semua[j][k];
      if (j === 'mapel' ? v && v.length <= 80 : ada[j][v] || (j === 'trainer' && v === '-')) semua[j][k] = v;
    });
    var kunci = Object.keys(semua[j]);
    kunci.slice(0, Math.max(0, kunci.length - UNGGAH.MAKS_NAMA_LAIN)).forEach(function (k) { delete semua[j][k]; });
  });
  var isi = JSON.stringify(semua);
  if (isi !== asal) pengaturanSimpan_({ jadwalNamaLain: isi });
}

// ---------------------------------------------------------------------------
// Membaca kiriman & menyusun rencana
// ---------------------------------------------------------------------------

/** Periksa kiriman dari tampilan → {sesi, kelas: {id: kelas}, baru: [kelas], idKelas: {kunci sementara: id}, dari, sampai, ganda}. */
function unggahBaca_(p) {
  var daftar = Array.isArray(p.sesi) ? p.sesi : [];
  if (!daftar.length) gagal_('Belum ada pertemuan yang dapat disimpan.');
  if (daftar.length > UNGGAH.MAKS_SESI) gagal_('Paling banyak ' + UNGGAH.MAKS_SESI + ' pertemuan sekali unggah. Bagi menjadi beberapa file.');
  var kelasAda = indeksBy_(dbSemua_('Kelas'));
  var pengguna = indeksBy_(dbSemua_('Pengguna'));
  var ruang = indeksBy_(dbSemua_('Ruang'));
  var pengampu = dbSemua_('Pengampu');

  // Kelas yang belum ada di LMS dibuat bersama jadwalnya. Bila namanya ternyata sudah ada, kelas itu yang dipakai.
  var idKelas = {};
  var baru = {};
  (Array.isArray(p.kelasBaru) ? p.kelasBaru : []).forEach(function (x) {
    var nama = vTeks_(x && x.nama, 'Nama kelas baru', { wajib: true, maks: 100 }).replace(/\s+/g, ' ');
    var sama = function (k) { return logicNormTeks_(k.nama) === logicNormTeks_(nama); };
    var ada = dbSemua_('Kelas').filter(sama)[0] || Object.keys(baru).map(function (id) { return baru[id]; }).filter(sama)[0];
    if (!ada) {
      ada = {
        id: idBaru_('K'), nama: nama, program: '', jenjang: '', deskripsi: '', trainerIds: [], modeRuang: 'ROTASI', ruangTetapId: '', aktif: true, dibuat: sekarangIso_(),
        waGrup: '', waDijeda: false, rotasiMapel: [], mulaiRotasi: '',
      };
      baru[ada.id] = ada;
    }
    idKelas[String(x.id || '')] = ada.id;
  });

  var kelas = {};
  var pernah = {};
  var ganda = 0;
  var sesi = daftar.map(function (x, i) {
    x = x || {};
    var ke = ' (pertemuan ke-' + (i + 1) + ')';
    var kid = idKelas[x.kelasId] || String(x.kelasId || '');
    var k = baru[kid] || kelasAda[kid];
    if (!k) gagal_('Kelas tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    kelas[k.id] = k;
    var t = x.trainerId ? pengguna[x.trainerId] : null;
    if (x.trainerId && (!t || t.peran === PERAN.SISWA)) gagal_('Trainer tidak ditemukan' + ke + '. Muat ulang halaman lalu coba lagi.');
    var s = {
      urut: i,
      kelasId: k.id,
      tanggal: vTanggal_(x.tanggal, 'Tanggal' + ke, true),
      mulai: vJam_(x.mulai, 'Jam mulai' + ke, true),
      selesai: vJam_(x.selesai, 'Jam selesai' + ke, true),
      trainerId: t ? t.id : '',
      namaTrainer: t ? '' : vTeks_(x.namaTrainer, 'Nama trainer' + ke, { maks: 100 }),
      mapel: vTeks_(x.mapel, 'Mata pelajaran' + ke, { maks: 80 }) || (t ? logicMapelTrainer_(pengampu, t.id, k.jenjang) : ''),
      ruangId: ruang[x.ruangId] ? x.ruangId : '',
      catatan: vTeks_(x.catatan, 'Catatan' + ke, { maks: 500 }),
    };
    if (logicTimeToMin_(s.selesai) <= logicTimeToMin_(s.mulai)) gagal_('Jam selesai harus setelah jam mulai' + ke + '.');
    // Trainer yang belum punya akun tetap terbaca siswa lewat catatan.
    if (s.namaTrainer) s.catatan = 'Trainer: ' + s.namaTrainer + (s.catatan ? ' · ' + s.catatan : '');
    var kunci = [s.kelasId, s.tanggal, s.mulai].join('|');
    s.ganda = !!pernah[kunci];
    if (s.ganda) ganda++;
    pernah[kunci] = true;
    return s;
  });
  var tanggal = sesi.map(function (s) { return s.tanggal; }).sort();
  var dari = logicMondayOf_(tanggal[0]);
  var sampai = logicAddDays_(logicMondayOf_(tanggal[tanggal.length - 1]), 6);
  if (logicAddDays_(dari, UNGGAH.MAKS_HARI) < sampai) gagal_('Rentang tanggal jadwal terlalu panjang (' + logicRentangTanggal_(dari, sampai) + '). Periksa tanggal di file.');
  return {
    sesi: sesi, kelas: kelas, idKelas: idKelas, dari: dari, sampai: sampai, ganda: ganda,
    baru: Object.keys(baru).filter(function (id) { return kelas[id]; }).map(function (id) { return baru[id]; }),
  };
}

/** Penilai "sudah lewat" pada waktu ms: pertemuan yang jam selesainya sudah tercapai. */
function unggahLewat_(ms) {
  var hari = Utilities.formatDate(new Date(ms), zonaWaktu_(), 'yyyy-MM-dd');
  var jam = Utilities.formatDate(new Date(ms), zonaWaktu_(), 'HH:mm');
  return function (m) { return m.tanggal < hari || (m.tanggal === hari && m.selesai <= jam); };
}

/**
 * Bandingkan isi file dengan jadwal yang ada. id = id unggahan; timpa = pertemuan yang terkunci pun mengikuti file.
 * → {tambah, ubah: [{lama, baru}], segel (hanya penandanya yang berubah), hapus, akhir: semua pertemuan kelas-kelas itu
 *    sesudahnya, perubahan: {kelasId: [{jenis, lama, baru}]}, hasil: per sesi {status, m}, terkunci, tahan, lewat, …}
 */
function unggahRencana_(k, id, timpa, now) {
  var lewat = unggahLewat_(now);
  var adaPresensi = {};
  dbSemua_('Presensi').forEach(function (x) { adaPresensi[x.pertemuanId] = true; });
  var r = { tambah: [], ubah: [], segel: [], hapus: [], terkunci: [], tahan: [], batal: 0, tetap: 0, lewat: 0, akhir: [], perubahan: {}, hasil: [], lain: [] };
  var lama = {}; // 'kelasId|tanggal' → pertemuan yang sudah ada
  dbFilter_('Pertemuan', function (m) { return m.tanggal >= k.dari && m.tanggal <= k.sampai; }).forEach(function (m) {
    var kunci = m.kelasId + '|' + m.tanggal;
    if (m.jenis !== 'PTS' && k.kelas[m.kelasId]) (lama[kunci] = lama[kunci] || []).push(m);
    else r.lain.push(m);
  });
  var berkas = {};
  k.sesi.forEach(function (s) {
    if (s.ganda) r.hasil[s.urut] = { status: 'GANDA', m: s };
    else (berkas[s.kelasId + '|' + s.tanggal] = berkas[s.kelasId + '|' + s.tanggal] || []).push(s);
  });

  var catat = function (jenis, a, b) { (r.perubahan[(b || a).kelasId] = r.perubahan[(b || a).kelasId] || []).push({ jenis: jenis, lama: a, baru: b }); };
  /** Ada yang berubah bagi siswa? */
  var beda = function (a, b) { return ['mulai', 'selesai', 'trainerId', 'mapel', 'catatan', 'ruangId'].some(function (f) { return (a[f] || '') !== (b[f] || ''); }); };
  /** Pertemuan otomatis atau dari file sebelumnya, yang belum disentuh siapa pun. */
  var bebas = function (m) {
    return !lewat(m) && !m.terkunci && (m.sumber === 'OTOMATIS' || m.sumber === 'UNGGAHAN') && m.status !== 'BATAL' && m.status !== 'SELESAI';
  };
  var pasang = function (m, s) {
    var tetap = function (status) { r.akhir.push(m); r.hasil[s.urut] = { status: status, m: m }; };
    if (lewat(m)) { r.lewat++; tetap('LEWAT'); return; }
    if (m.status === 'BATAL') { r.batal++; tetap('BATAL'); return; }
    var jamSama = s.mulai === m.mulai && s.selesai === m.selesai;
    var b = Object.assign({}, m, {
      mulai: s.mulai,
      selesai: s.selesai,
      trainerId: s.trainerId || (s.namaTrainer ? '' : m.trainerId || ''),
      ruangId: s.ruangId || (jamSama ? m.ruangId || '' : ''),
      catatan: m.terkunci ? s.catatan || m.catatan || '' : s.catatan,
    });
    b.mapel = s.mapel || (b.trainerId === (m.trainerId || '') ? m.mapel || '' : '');
    var ganti = beda(m, b);
    if (m.terkunci && !ganti) { r.tetap++; tetap('TETAP'); return; }
    if (m.terkunci && !timpa) { r.terkunci.push({ lama: m, baru: b }); tetap('TERKUNCI'); return; }
    Object.assign(b, { slotId: '', sumber: 'UNGGAHAN', unggahanId: id, terkunci: false });
    if (ganti || !b.ruangId) r.ubah.push({ lama: m, baru: b });
    else { r.tetap++; r.segel.push(b); }
    r.akhir.push(b);
    r.hasil[s.urut] = { status: ganti ? 'UBAH' : 'TETAP', m: b };
  };

  Object.keys(Object.assign({}, lama, berkas)).sort().forEach(function (kunci) {
    var ada = (lama[kunci] || []).slice().sort(urutPertemuan_);
    var sebelum = ada.slice();
    var ambil = function (cocok) {
      for (var i = 0; i < ada.length; i++) if (cocok(ada[i])) return ada.splice(i, 1)[0];
      return null;
    };
    // 1) Jam mulai sama = pertemuan yang sama.
    var sisa = (berkas[kunci] || []).filter(function (s) {
      var m = ambil(function (x) { return x.mulai === s.mulai && x.status !== 'BATAL'; }) || ambil(function (x) { return x.mulai === s.mulai; });
      if (m) pasang(m, s);
      return !m;
    });
    // 2) Hari yang sama tetapi jamnya berubah: pertemuan lama digeser, bukan dihapus lalu dibuat lagi.
    sisa = sisa.filter(function (s) {
      var m = lewat(s) ? null : ambil(bebas);
      if (m) pasang(m, s);
      return !m;
    });
    // 3) Jamnya pernah dipindahkan admin sendiri: tetap pertemuan yang sama, jadi berlaku aturan pertemuan terkunci.
    sisa = sisa.filter(function (s) {
      var m = lewat(s) ? null : ambil(function (x) { return x.terkunci && x.sumber !== 'MANUAL' && x.status !== 'BATAL' && x.status !== 'SELESAI' && !lewat(x); });
      if (m) pasang(m, s);
      return !m;
    });
    // 4) Pertemuan baru. Yang sudah lewat ikut dicatat, kecuali kelas itu sudah punya pertemuan pada jam yang sama.
    sisa.forEach(function (s) {
      if (lewat(s) && sebelum.some(function (m) { return logicOverlaps_(m, s); })) {
        r.lewat++;
        r.hasil[s.urut] = { status: 'LEWAT', m: s };
        return;
      }
      var b = {
        id: idBaru_('T'), slotId: '', kelasId: s.kelasId, tanggal: s.tanggal, mulai: s.mulai, selesai: s.selesai, mapel: s.mapel, trainerId: s.trainerId, ruangId: s.ruangId,
        status: 'TERJADWAL', sumber: 'UNGGAHAN', terkunci: false, catatan: s.catatan, jurnal: '', jenis: '', siswaId: '', ptsId: '', unggahanId: id,
      };
      if (lewat(s)) r.lewat++;
      r.tambah.push(b);
      r.akhir.push(b);
      r.hasil[s.urut] = { status: 'BARU', m: b };
    });
    // 5) Tidak ada lagi di file.
    ada.forEach(function (m) {
      if (bebas(m) && !adaPresensi[m.id]) {
        r.hapus.push(m);
        catat('HAPUS', m, null);
        return;
      }
      r.akhir.push(m);
      if (!lewat(m) && m.status !== 'BATAL' && m.status !== 'SELESAI') r.tahan.push(m);
    });
  });

  // Ruang yang tidak disebut di file dipilih bergiliran, tanpa bentrok dengan kelas lain.
  var butuh = r.tambah.concat(r.ubah.map(function (u) { return u.baru; })).filter(function (m) { return !m.ruangId; });
  if (butuh.length) {
    var ruang = pilihRuangBanyak_(butuh, r.lain.concat(r.akhir.filter(function (m) { return butuh.indexOf(m) < 0; })), k.baru);
    butuh.forEach(function (m) { m.ruangId = ruang.get(m) || ''; });
  }
  r.tambah.concat(r.ubah.map(function (u) { return u.baru; })).forEach(function (m) { m.status = lewat(m) ? 'SELESAI' : m.ruangId ? 'TERJADWAL' : 'KONFLIK'; });
  r.tambah.forEach(function (m) { if (!lewat(m)) catat('TAMBAH', null, m); });
  r.ubah.forEach(function (u) { if (beda(u.lama, u.baru)) catat('UBAH', u.lama, u.baru); });
  r.akhir.sort(urutPertemuan_);
  r.depan = r.akhir.filter(function (m) { return m.status !== 'BATAL' && !lewat(m); });
  return r;
}

/** Bentrokan yang melibatkan pertemuan mendatang kelas-kelas di file, sebagai kalimat. */
function unggahKonflik_(k, r, peta) {
  var milik = indeksBy_(r.depan);
  var semua = r.lain.concat(r.depan);
  var byId = indeksBy_(semua);
  var sebut = function (m) { return formatPertemuan_(m, peta).kelasNama + ' (' + m.mulai + '–' + m.selesai + ')'; };
  return logicDetectConflicts_(semua)
    .filter(function (c) { return c.ids.some(function (id) { return milik[id]; }); })
    .map(function (c) {
      var a = byId[c.ids[0]];
      var b = byId[c.ids[1]];
      var kapan = HARI[logicWeekday_(c.tanggal)] + ', ' + logicTanggalPanjang_(c.tanggal);
      if (c.jenis === 'TANPA_RUANG') return { jenis: c.jenis, teks: kapan + ': belum ada ruang kosong untuk ' + sebut(a) };
      if (c.jenis === 'KELAS') return { jenis: c.jenis, teks: kapan + ': ' + namaDari_(peta.kelas, a.kelasId) + ' punya dua pertemuan yang bertumpuk (' + a.mulai + '–' + a.selesai + ' dan ' + b.mulai + '–' + b.selesai + ')' };
      return { jenis: c.jenis, teks: kapan + ': ' + (c.jenis === 'TRAINER' ? namaDari_(peta.pengguna, a.trainerId) + ' mengajar ' : namaDari_(peta.ruang, a.ruangId) + ' dipakai ') + sebut(a) + ' dan ' + sebut(b) };
    });
}

// ---------------------------------------------------------------------------
// Pemberitahuan
// ---------------------------------------------------------------------------

/** "Senin 10/8 · 19:00–20:30 · Bahasa Inggris · Riana · 📍 Ruang 1" */
function unggahBaris_(m, peta, denganKelas) {
  var d = waDataPertemuan_(m, peta);
  var t = m.tanggal.split('-');
  return [
    d.hari + ' ' + Number(t[2]) + '/' + Number(t[1]), d.jam, denganKelas ? d.kelas : '', m.mapel, denganKelas || d.trainer === '-' ? '' : d.trainer,
    m.ruangId ? '📍 ' + d.ruang : '', d.catatan ? d.catatan.slice(0, 80) : '',
  ].filter(Boolean).join(' · ');
}

/** Baris jadwal per pekan; bila terlalu panjang, sisanya cukup disebut jumlahnya. */
function unggahDaftar_(list, peta, sisaHuruf, denganKelas) {
  var out = '';
  var pekan = '';
  for (var i = 0; i < list.length; i++) {
    var senin = logicMondayOf_(list[i].tanggal);
    var baris = (senin === pekan ? '' : (out ? '\n\n' : '') + '📅 Pekan ' + logicRentangTanggal_(senin, logicAddDays_(senin, 6))) + '\n• ' + unggahBaris_(list[i], peta, denganKelas);
    var ekor = '\n… dan ' + (list.length - i) + ' pertemuan berikutnya, lihat menu Jadwal.';
    if (out.length + baris.length + (i < list.length - 1 ? ekor.length : 0) > sisaHuruf) return out + ekor;
    out += baris;
    pekan = senin;
  }
  return out;
}

/** Judul & isi pemberitahuan satu kelas. x = {kelas, status, dari, sampai, daftar, perubahan}. */
function unggahPesan_(x, peta, tambahan) {
  var rentang = logicRentangTanggal_(x.dari, x.sampai);
  var p = pengaturanSemua_().notif.pengingat;
  var ekor = (tambahan ? '\n\n' + tambahan : '') + (p.aktif ? '\n\n⏰ Pengingat dikirim ' + logicSisaWaktu_(p.menit * 60000).replace(' lagi', '') + ' sebelum setiap pertemuan dimulai.' : '');
  var kepala = '';
  if (x.status === 'BERUBAH') {
    var tanda = { TAMBAH: 'Baru: ', UBAH: 'Berubah: ', HAPUS: 'Ditiadakan: ' };
    var ubah = x.perubahan.slice().sort(function (a, b) { return urutPertemuan_(a.baru || a.lama, b.baru || b.lama); }).map(function (u) {
      var semula = [];
      if (u.jenis === 'UBAH') {
        var l = waDataPertemuan_(u.lama, peta);
        if (u.lama.mulai !== u.baru.mulai || u.lama.selesai !== u.baru.selesai) semula.push(l.jam);
        if ((u.lama.mapel || '') !== (u.baru.mapel || '') && u.lama.mapel) semula.push(u.lama.mapel);
        if ((u.lama.trainerId || '') !== (u.baru.trainerId || '') && u.lama.trainerId) semula.push(l.trainer);
        if ((u.lama.ruangId || '') !== (u.baru.ruangId || '') && u.lama.ruangId) semula.push(l.ruang);
      }
      return '• ' + tanda[u.jenis] + unggahBaris_(u.baru || u.lama, peta) + (semula.length ? ' (semula ' + semula.join(', ') + ')' : '');
    });
    if (ubah.length > 12) ubah = ubah.slice(0, 12).concat('… dan ' + (ubah.length - 12) + ' perubahan lain');
    kepala = ubah.join('\n') + (x.daftar.length ? '\n\nJadwal lengkap:\n' : '');
  }
  return {
    judul: (x.status === 'BERUBAH' ? 'Perubahan jadwal ' : 'Jadwal belajar ') + rentang + ' — ' + x.kelas.nama,
    pesan: kepala + unggahDaftar_(x.daftar, peta, UNGGAH.MAKS_PESAN - kepala.length - ekor.length) + ekor,
  };
}

/**
 * Pemberitahuan jadwal untuk siswa satu kelas ditandai masanya di kolom kunci: 'JU|kelasId|dari|sampai'.
 * → [{n, kelasId, masa: [dari, sampai]}]
 */
function unggahNotifKelas_() {
  return dbFilter_('Notifikasi', function (n) { return /^JU\|/.test(n.kunci || ''); }).map(function (n) {
    var k = n.kunci.split('|');
    return { n: n, kelasId: k[1], masa: [k[2], k[3]] };
  });
}

/** Masa yang jadwalnya sudah pernah dikabarkan ke siswa: {kelasId: [[dari, sampai], …]}. */
function unggahSudahDikabari_() {
  var out = {};
  unggahNotifKelas_().forEach(function (x) { (out[x.kelasId] = out[x.kelasId] || []).push(x.masa); });
  return out;
}

/** Ringkasan per kelas beserta pesannya. BARU: belum pernah dikabarkan; BERUBAH; SAMA: tidak ada yang perlu dikabarkan. */
function unggahPerKelas_(k, r, peta, waktuKirim, tambahan) {
  var anggota = {}; // nomor urut siswa tiap kelas: yang ikut dua kelas tetap terhitung satu orang
  dbFilter_('Pengguna', function (u) { return u.aktif && u.peran === PERAN.SISWA; }).forEach(function (u, i) {
    (u.kelasIds || []).forEach(function (id) { (anggota[id] = anggota[id] || []).push(i); });
  });
  var sudah = unggahSudahDikabari_();
  var lewat = unggahLewat_(waktuKirim);
  var hari = logicDateRange_(k.dari, k.sampai);
  return Object.keys(k.kelas).map(function (id) { return k.kelas[id]; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (kelas) {
      var perubahan = r.perubahan[kelas.id] || [];
      var pernah = hari.every(function (d) { return (sudah[kelas.id] || []).some(function (x) { return d >= x[0] && d <= x[1]; }); });
      var x = {
        kelas: kelas, dari: k.dari, sampai: k.sampai, perubahan: perubahan,
        status: !pernah ? 'BARU' : perubahan.length ? 'BERUBAH' : 'SAMA',
        daftar: r.depan.filter(function (m) { return m.kelasId === kelas.id && !lewat(m); }),
      };
      var isi = unggahPesan_(x, peta, tambahan);
      return {
        id: kelas.id, nama: kelas.nama, siswa: (anggota[kelas.id] || []).length, anggota: anggota[kelas.id] || [], waGrup: !!kelas.waGrup, status: x.status, jumlah: x.daftar.length, judul: isi.judul, pesan: isi.pesan,
        tambah: perubahan.filter(function (u) { return u.jenis === 'TAMBAH'; }).length,
        ubah: perubahan.filter(function (u) { return u.jenis === 'UBAH'; }).length,
        hapus: perubahan.filter(function (u) { return u.jenis === 'HAPUS'; }).length,
      };
    });
}

/** Pilihan pengiriman: {siswa, trainer, wa, waktu, tambahan, kelasIds: null = yang jadwalnya baru atau berubah}. */
function unggahBacaKabar_(x) {
  x = x && typeof x === 'object' ? x : {};
  var waktu = vWaktu_(x.waktu, 'Waktu kirim');
  var terjadwal = !!waktu && notifMs_(waktu) > Date.now() + 60000;
  if (terjadwal && notifMs_(waktu) > Date.now() + NOTIF.MAKS_JADWAL_HARI * 86400000) gagal_('Waktu kirim paling lambat ' + NOTIF.MAKS_JADWAL_HARI + ' hari ke depan.');
  if (vBool_(x.wa) && !pengaturanSemua_().wa.aktif) gagal_('Pengiriman WhatsApp belum aktif. Aktifkan di menu WhatsApp.');
  return {
    siswa: x.siswa === undefined ? true : vBool_(x.siswa),
    trainer: vBool_(x.trainer),
    wa: vBool_(x.wa),
    waktu: terjadwal ? waktu : '',
    ms: terjadwal ? notifMs_(waktu) : Date.now(),
    tambahan: vTeks_(x.tambahan, 'Pesan tambahan', { maks: 400 }),
    kelasIds: Array.isArray(x.kelasIds) ? x.kelasIds.map(String) : null,
  };
}

/**
 * Buat pemberitahuan (di dalam kunci). kelas = ringkasan dari unggahPerKelas_ yang akan dikabari; depan = pertemuan mendatang.
 * → {notifIds, waIds, tanpaGrup, penerima, trainer, kelas: [nama]}
 */
function unggahKirimKabar_(kabar, kelas, depan, dari, sampai, peta, user) {
  var tampil = kabar.waktu || sekarangIso_();
  var out = { notifIds: [], waIds: [], tanpaGrup: [], penerima: 0, trainer: 0, kelas: [], terjadwal: kabar.waktu };
  kelas = kelas.filter(function (x) { return x.jumlah || (x.status === 'BERUBAH' && x.hapus); });
  if (kabar.siswa && kelas.length) {
    var dituju = {};
    kelas.forEach(function (x) { dituju[x.id] = true; });
    out.notifIds = notifBuatBanyak_(kelas.map(function (x) {
      var masa = x.masa || [dari, sampai];
      return { jenis: 'JADWAL', judul: x.judul, pesan: x.pesan, sasaran: 'SISWA_KELAS', sasaranIds: [x.id], tautan: 'jadwal', tampil: tampil, kunci: ['JU', x.id, masa[0], masa[1]].join('|') };
    }), user);
    out.kelas = kelas.map(function (x) { return x.nama; });
    out.penerima = dbFilter_('Pengguna', function (u) { return u.aktif && u.peran === PERAN.SISWA && (u.kelasIds || []).some(function (id) { return dituju[id]; }); }).length;
  }
  if (kabar.trainer) {
    var lewat = unggahLewat_(kabar.ms);
    var milik = {};
    depan.forEach(function (m) { if (m.trainerId && m.trainerId !== user.id && !lewat(m) && kelas.some(function (x) { return x.id === m.kelasId; })) (milik[m.trainerId] = milik[m.trainerId] || []).push(m); });
    var pesan = Object.keys(milik).filter(function (id) { return peta.pengguna[id] && peta.pengguna[id].aktif; }).map(function (id) {
      return {
        jenis: 'JADWAL', judul: 'Jadwal mengajar ' + logicRentangTanggal_(dari, sampai), pesan: unggahDaftar_(milik[id], peta, UNGGAH.MAKS_PESAN, true),
        sasaran: 'PENGGUNA', sasaranIds: [id], tautan: 'jadwal', tampil: tampil,
      };
    });
    if (pesan.length) out.notifIds = out.notifIds.concat(notifBuatBanyak_(pesan, user));
    out.trainer = pesan.length;
  }
  if (kabar.wa) {
    var set = pengaturanSemua_();
    out.tanpaGrup = kelas.filter(function (x) { return !peta.kelas[x.id].waGrup; }).map(function (x) { return x.nama; });
    out.waIds = waAntreBanyak_(kelas.filter(function (x) { return peta.kelas[x.id].waGrup; }).map(function (x) {
      return { jenis: 'NOTIF', kelasId: x.id, tujuan: peta.kelas[x.id].waGrup, pesan: notifTeksWa_(x.judul, x.pesan, user.nama, set), oleh: user.nama, jadwalKirim: tampil };
    })).map(function (w) { return w.id; });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rute admin
// ---------------------------------------------------------------------------

/** Jam les yang biasa dipakai (untuk contoh Excel), dari jadwal yang ada. */
function unggahJamBiasa_() {
  var jumlah = {};
  var batas = logicAddDays_(hariIni_(), -60);
  var catat = function (m) { if (logicIsTime_(m.mulai) && logicIsTime_(m.selesai)) jumlah[m.mulai + '|' + m.selesai] = (jumlah[m.mulai + '|' + m.selesai] || 0) + 1; };
  dbSemua_('PolaJadwal').forEach(function (s) { if (s.aktif) catat(s); });
  dbSemua_('Pertemuan').forEach(function (m) { if (m.jenis !== 'PTS' && m.tanggal >= batas && m.status !== 'BATAL') catat(m); });
  var jam = Object.keys(jumlah).sort(function (a, b) { return jumlah[b] - jumlah[a]; }).slice(0, 3).map(function (k) { return k.split('|'); });
  return (jam.length ? jam : UNGGAH.JAM_UMUM).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).map(function (j) { return { mulai: j[0], selesai: j[1] }; });
}

/** Isi halaman Unggah Jadwal: nama-nama di LMS untuk dicocokkan dengan file, dan riwayat unggahan. */
function adminUnggahan_() {
  var set = pengaturanSemua_();
  var siswa = jumlahSiswaPerKelas_();
  var opsi = opsiJadwal_();
  var peta = petaData_();
  var lewat = unggahLewat_(Date.now());
  var sisa = {};
  dbSemua_('Pertemuan').forEach(function (m) { if (m.unggahanId && m.status !== 'BATAL' && !lewat(m)) sisa[m.unggahanId] = (sisa[m.unggahanId] || 0) + 1; });
  var riwayat = dbSemua_('UnggahanJadwal').sort(function (a, b) { return notifMs_(b.dibuat) - notifMs_(a.dibuat); }).slice(0, UNGGAH.MAKS_RIWAYAT);
  var notif = {};
  var ids = {};
  riwayat.forEach(function (u) { (u.notifIds || []).forEach(function (id) { ids[id] = true; }); });
  dbSemua_('Notifikasi').forEach(function (n) { if (ids[n.id]) notif[n.id] = n; });
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (x) { dibaca[x.userId] = notifMs_(x.terakhir); });
  var pengguna = dbSemua_('Pengguna');
  var mapel = {};
  MAPEL_REGULER.concat(dbSemua_('Pengampu').map(function (x) { return x.mapel; })).forEach(function (m) { if (m && !mapel[logicNormTeks_(m)]) mapel[logicNormTeks_(m)] = m; });
  return {
    lembaga: set.namaLembaga,
    hariIni: hariIni_(),
    pengingat: set.notif.pengingat.aktif ? set.notif.pengingat.menit : 0,
    wa: set.wa.aktif,
    kelas: opsi.kelas.map(function (k) { return { id: k.id, nama: k.nama, siswa: siswa[k.id] || 0, waGrup: !!peta.kelas[k.id].waGrup }; }),
    trainer: opsi.trainer, // {id, nama, peran}: contoh Excel hanya menawarkan yang berperan trainer
    ruang: opsi.ruang.map(function (x) { return { id: x.id, nama: peta.ruang[x.id].nama }; }),
    mapel: Object.keys(mapel).map(function (m) { return mapel[m]; }),
    jam: unggahJamBiasa_(),
    namaLain: unggahNamaLain_(),
    riwayat: riwayat.map(function (u) {
      var kabar = (u.notifIds || []).map(function (id) { return notif[id]; }).filter(function (n) { return n && n.sasaran === 'SISWA_KELAS'; });
      var penerima = {};
      var tampil = '';
      kabar.forEach(function (n) {
        tampil = n.tampil;
        notifPenerima_(n, pengguna, {}).forEach(function (s) { penerima[s.id] = penerima[s.id] || (dibaca[s.id] || 0) >= notifMs_(n.tampil); });
      });
      var orang = Object.keys(penerima);
      return {
        id: u.id, namaFile: u.namaFile, dari: u.dari, sampai: u.sampai, jumlah: u.jumlah, sisa: sisa[u.id] || 0, oleh: u.oleh, dibuat: u.dibuat,
        kelas: Object.keys(u.cakupan || {}).map(function (id) { return namaDari_(peta.kelas, id); }).filter(Boolean).sort(),
        kabar: kabar.length ? {
          tampil: tampil, terjadwal: notifMs_(tampil) > Date.now(), kelas: kabar.length, penerima: orang.length,
          dibaca: orang.filter(function (id) { return penerima[id]; }).length,
        } : null,
      };
    }),
  };
}

/** Pratinjau: apa yang akan terjadi bila jadwal ini disimpan, termasuk isi pemberitahuannya. Tidak mengubah apa pun. */
function adminUnggahanPeriksa_(ctx) {
  var p = ctx.payload;
  var kabar = unggahBacaKabar_(p.kabar);
  var k = unggahBaca_(p);
  var r = unggahRencana_(k, '', vBool_(p.timpa), Date.now());
  var peta = petaData_();
  k.baru.forEach(function (x) { peta.kelas[x.id] = x; });
  var kunci = {}; // id kelas → id yang dikenal tampilan (kelas yang belum tersimpan)
  Object.keys(k.idKelas).forEach(function (x) { kunci[k.idKelas[x]] = x; });
  var konflik = unggahKonflik_(k, r, peta);
  var ringkas = function (m) { return namaDari_(peta.kelas, m.kelasId) + ' · ' + unggahBaris_(m, peta); };
  return {
    dari: k.dari,
    sampai: k.sampai,
    hariIni: hariIni_(),
    depan: r.depan.length,
    tambah: r.tambah.length,
    ubah: r.ubah.length,
    tetap: r.tetap,
    lewat: r.lewat,
    batal: r.batal,
    ganda: k.ganda,
    hapus: r.hapus.slice(0, 30).map(ringkas),
    jumlahHapus: r.hapus.length,
    tahan: r.tahan.slice(0, 30).map(ringkas),
    terkunci: r.terkunci.slice(0, 30).map(function (x) { return ringkas(x.lama) + ' → di file: ' + unggahBaris_(x.baru, peta); }),
    konflik: konflik.slice(0, UNGGAH.MAKS_KONFLIK),
    jumlahKonflik: konflik.length,
    // Urutannya sama dengan p.sesi: isi akhir tiap pertemuan (mapel dari pengampu, ruang yang dipilihkan, jam yang berlaku bila berbeda).
    sesi: r.hasil.map(function (h, i) {
      var s = k.sesi[i];
      return {
        status: h.status, trainer: namaDari_(peta.pengguna, h.m.trainerId), mapel: h.m.mapel || '', ruang: namaDari_(peta.ruang, h.m.ruangId),
        jam: h.m.mulai === s.mulai && h.m.selesai === s.selesai ? '' : h.m.mulai + '–' + h.m.selesai,
      };
    }),
    kelas: unggahPerKelas_(k, r, peta, kabar.ms, kabar.tambahan).map(function (x) {
      x.baru = !!kunci[x.id] && !dbCari_('Kelas', x.id);
      x.id = kunci[x.id] || x.id;
      return x;
    }),
  };
}

/** Kelas & masa yang diambil alih file baru tidak lagi dicakup file sebelumnya. */
function unggahGantikan_(kelasIds, dari, sampai) {
  dbUbahBanyak_('UnggahanJadwal', dbSemua_('UnggahanJadwal').map(function (u) {
    var cakupan = {};
    var berubah = false;
    Object.keys(u.cakupan || {}).forEach(function (k) {
      var x = u.cakupan[k];
      if (kelasIds.indexOf(k) < 0 || x[1] < dari || x[0] > sampai || (x[0] < dari && x[1] > sampai)) { cakupan[k] = x; return; }
      berubah = true;
      if (x[0] < dari) cakupan[k] = [x[0], logicAddDays_(dari, -1)];
      else if (x[1] > sampai) cakupan[k] = [logicAddDays_(sampai, 1), x[1]];
    });
    return berubah ? { id: u.id, cakupan: cakupan } : null;
  }).filter(Boolean));
}

/** Simpan jadwal dari file dan kirim pemberitahuannya. Penulisan di dalam kunci, dengan rencana yang dihitung ulang dari data terbaru. */
function adminUnggahanSimpan_(ctx) {
  var p = ctx.payload;
  var user = ctx.user;
  var kabar = unggahBacaKabar_(p.kabar);
  var kunciKirim = vTeks_(p.kunciKirim, 'Kunci kirim', { maks: 60 });
  var namaFile = vTeks_(p.namaFile, 'Nama file', { maks: 300 });
  var hasil = waDalamKunci_(function () {
    // Permintaan yang sama dikirim ulang (mis. sambungan putus sebelum jawabannya sampai): tidak disimpan & dikabarkan dua kali.
    var sudah = kunciKirim ? dbFilter_('UnggahanJadwal', function (u) { return u.kunciKirim === kunciKirim; })[0] : null;
    if (sudah) return { id: sudah.id, sudah: true, dari: sudah.dari, sampai: sudah.sampai, jumlah: sudah.jumlah };
    var k = unggahBaca_(p);
    var id = idBaru_('J');
    var r = unggahRencana_(k, id, vBool_(p.timpa), Date.now());
    if (!r.depan.length) gagal_('Semua tanggal pada jadwal ini sudah lewat. Pilih pekan pertama yang benar terlebih dahulu.');
    var peta = petaData_();
    k.baru.forEach(function (x) { peta.kelas[x.id] = x; });
    var perKelas = unggahPerKelas_(k, r, peta, kabar.ms, kabar.tambahan);
    var konflik = unggahKonflik_(k, r, peta);
    var now = sekarangIso_();
    var cap = function (m) { return Object.assign({}, m, { diubah: now, diubahOleh: user.nama }); };

    dbTambahBanyak_('Kelas', k.baru);
    dbHapusBanyak_('Pertemuan', r.hapus.map(function (m) { return m.id; }));
    dbUbahBanyak_('Pertemuan', r.ubah.map(function (u) { return cap(u.baru); }).concat(r.segel.map(function (m) { return { id: m.id, slotId: '', sumber: 'UNGGAHAN', unggahanId: id }; })));
    dbTambahBanyak_('Pertemuan', r.tambah.map(cap));
    unggahGantikan_(Object.keys(k.kelas), k.dari, k.sampai);
    unggahSimpanNamaLain_(p.namaLain, k.idKelas);
    lengkapiTrainerKelas_();

    var dituju = perKelas.filter(function (x) {
      if (!kabar.kelasIds) return x.status !== 'SAMA';
      return kabar.kelasIds.some(function (y) { return (k.idKelas[y] || y) === x.id; });
    });
    var kirim = unggahKirimKabar_(kabar, dituju, r.depan, k.dari, k.sampai, peta, user);
    var cakupan = {};
    Object.keys(k.kelas).forEach(function (x) { cakupan[x] = [k.dari, k.sampai]; });
    dbTambah_('UnggahanJadwal', {
      id: id, kunciKirim: kunciKirim, namaFile: namaFile, dari: k.dari, sampai: k.sampai, cakupan: cakupan, jumlah: k.sesi.length - k.ganda, notifIds: kirim.notifIds, oleh: user.nama, dibuat: now,
    });
    catatLog_(user, 'JADWAL_UNGGAH', {
      file: namaFile, masa: k.dari + '..' + k.sampai, kelas: perKelas.length, tambah: r.tambah.length, ubah: r.ubah.length, hapus: r.hapus.length, kabar: kirim.kelas.length,
    });
    return {
      id: id, dari: k.dari, sampai: k.sampai, jumlah: k.sesi.length - k.ganda, depan: r.depan.length, tambah: r.tambah.length, ubah: r.ubah.length, hapus: r.hapus.length, tetap: r.tetap,
      jumlahKonflik: konflik.length, konflik: konflik.slice(0, UNGGAH.MAKS_KONFLIK), kelasBaru: k.baru.map(function (x) { return x.nama; }), kabar: kirim,
      kelas: perKelas.map(function (x) { return { nama: x.nama, siswa: x.siswa, jumlah: x.jumlah, status: x.status, dikabari: kirim.kelas.indexOf(x.nama) >= 0 }; }),
    };
  });
  if (hasil.kabar && hasil.kabar.terjadwal) aturPemicuTepat_(Date.now());
  return hasil;
}

/** Kirim lagi pemberitahuan jadwal sebuah unggahan, sesuai isi jadwal saat ini. */
function adminUnggahanKirim_(ctx) {
  var user = ctx.user;
  var kabar = unggahBacaKabar_(ctx.payload.kabar);
  var hasil = waDalamKunci_(function () {
    var u = dbCari_('UnggahanJadwal', String(ctx.payload.id || ''));
    if (!u) gagal_('Riwayat unggahan tidak ditemukan.');
    var peta = petaData_();
    var lewat = unggahLewat_(kabar.ms);
    var siswa = jumlahSiswaPerKelas_();
    var depan = [];
    var kelas = Object.keys(u.cakupan || {}).filter(function (id) { return peta.kelas[id] && (!kabar.kelasIds || kabar.kelasIds.indexOf(id) >= 0); }).map(function (id) {
      var masa = u.cakupan[id];
      var daftar = dbFilter_('Pertemuan', function (m) { return m.kelasId === id && m.tanggal >= masa[0] && m.tanggal <= masa[1] && m.status !== 'BATAL' && !lewat(m); }).sort(urutPertemuan_);
      depan = depan.concat(daftar);
      var isi = unggahPesan_({ kelas: peta.kelas[id], status: 'BARU', dari: masa[0], sampai: masa[1], daftar: daftar, perubahan: [] }, peta, kabar.tambahan);
      return { id: id, nama: peta.kelas[id].nama, siswa: siswa[id] || 0, jumlah: daftar.length, judul: isi.judul, pesan: isi.pesan, masa: masa };
    }).filter(function (x) { return x.jumlah; });
    if (!kelas.length) gagal_('Tidak ada lagi pertemuan mendatang pada jadwal ini.');
    var kirim = unggahKirimKabar_(kabar, kelas, depan.sort(urutPertemuan_), u.dari, u.sampai, peta, user);
    dbUbah_('UnggahanJadwal', u.id, { notifIds: (u.notifIds || []).concat(kirim.notifIds) });
    catatLog_(user, 'JADWAL_KIRIM', { file: u.namaFile, kelas: kirim.kelas.length });
    return kirim;
  });
  if (hasil.terjadwal) aturPemicuTepat_(Date.now());
  return hasil;
}

/**
 * Hapus sebuah unggahan: pertemuannya yang belum berlangsung dihapus, pemberitahuannya ditarik, dan pola mingguan berlaku lagi.
 * kabari: beri tahu siswa yang sudah menerima jadwalnya.
 */
function adminUnggahanHapus_(ctx) {
  var u = dbCari_('UnggahanJadwal', String(ctx.payload.id || ''));
  if (!u) gagal_('Riwayat unggahan tidak ditemukan.');
  var lewat = unggahLewat_(Date.now());
  var adaPresensi = {};
  dbSemua_('Presensi').forEach(function (x) { adaPresensi[x.pertemuanId] = true; });
  var hapus = dbFilter_('Pertemuan', function (m) { return m.unggahanId === u.id && !lewat(m) && !adaPresensi[m.id]; });
  // Yang ditarik: pemberitahuan dari unggahan ini, dan dari unggahan sebelumnya yang masanya sudah diambil alih unggahan ini.
  var tarik = {};
  var dikabari = {}; // kelas yang siswanya sudah melihat jadwal ini
  (u.notifIds || []).forEach(function (id) { tarik[id] = true; });
  unggahNotifKelas_().forEach(function (x) {
    var masa = (u.cakupan || {})[x.kelasId];
    if (masa && x.masa[0] >= masa[0] && x.masa[1] <= masa[1]) tarik[x.n.id] = true;
    if (tarik[x.n.id] && notifMs_(x.n.tampil) <= Date.now()) dikabari[x.kelasId] = true;
  });
  var notif = dbFilter_('Notifikasi', function (n) { return tarik[n.id]; });
  var kelas = unik_(hapus.filter(function (m) { return m.status !== 'BATAL' && dikabari[m.kelasId]; }).map(function (m) { return m.kelasId; }));
  dbHapusBanyak_('Pertemuan', hapus.map(function (m) { return m.id; }));
  dbHapusBanyak_('Notifikasi', notif.map(function (n) { return n.id; }));
  dbHapus_('UnggahanJadwal', u.id);
  var sinkron = sinkronJikaOtomatis_(ctx.user);
  if (vBool_(ctx.payload.kabari) && kelas.length) {
    notifBuat_({
      jenis: 'JADWAL', judul: 'Jadwal ' + logicRentangTanggal_(u.dari, u.sampai) + ' ditarik',
      pesan: 'Jadwal belajar ' + logicRentangTanggal_(u.dari, u.sampai) + ' yang dikirim sebelumnya tidak berlaku lagi.\n\nJadwal terbaru ada di menu Jadwal. Tunggu pemberitahuan berikutnya bila belum ada.',
      sasaran: 'SISWA_KELAS', sasaranIds: kelas, tautan: 'jadwal',
    }, ctx.user);
  }
  catatLog_(ctx.user, 'JADWAL_UNGGAH_HAPUS', { file: u.namaFile, pertemuan: hapus.length });
  return { pertemuan: hapus.length, notifikasi: notif.length, dikabari: vBool_(ctx.payload.kabari) ? kelas.length : 0, sinkron: sinkron };
}
