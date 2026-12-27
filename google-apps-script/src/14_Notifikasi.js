/**
 * Notifikasi di dalam aplikasi.
 *
 * Isi:
 *   - pesan dari trainer/admin (mis. "jadwal malam ini", libur, pengumuman), bisa dijadwalkan dan
 *     bisa diteruskan ke grup WhatsApp kelas;
 *   - pemberitahuan otomatis: jadwal dari file (20_JadwalUnggah.js), perubahan/pembatalan pertemuan, status permintaan PTS;
 *   - pengingat les otomatis: beberapa jam (bawaan 3 jam) sebelum setiap pertemuan dimulai, untuk siswa kelas
 *     dan trainer pengajarnya. Dibuat oleh pemicu waktu (otomasiTepatWaktu, dengan cadangan otomasiPengingat
 *     setiap 10 menit; lihat 09_Otomasi.js).
 *
 * Penyimpanan:
 *   - tab Notifikasi: satu baris per pesan beserta sasarannya (SEMUA / PERAN / KELAS / SISWA_KELAS / PENGGUNA);
 *   - tab NotifDibaca: satu baris per pengguna berisi waktu terakhir ia membuka daftar notifikasi.
 *     Notifikasi yang tampil setelah waktu itu dihitung "baru". Cukup satu baris per pengguna, jadi
 *     tabel tidak membengkak walau siswa dan pesannya banyak.
 *
 * Setiap notifikasi langsung dikirim ke perangkat penerimanya lewat push (18_Push.js). Halaman yang terbuka juga
 * menanyakan jumlah notifikasi baru secara berkala (notif.ringkas); aplikasi Android memakai aksi yang sama sebagai
 * cadangan bila push tidak sampai.
 */

var NOTIF = {
  MAKS_KOTAK: 50,
  MAKS_TERKIRIM: 50,
  MAKS_RINGKAS: 5,
  MAKS_JADWAL_HARI: 30,
  MAKS_KELAS: 50,
  MAKS_PENGGUNA: 300,
  SASARAN: ['SEMUA', 'PERAN', 'KELAS', 'PENGGUNA'], // pilihan di formulir kirim; SISWA_KELAS hanya dipakai pemberitahuan otomatis
  TAUTAN: ['', 'jadwal', 'materi', 'evaluasi', 'nilai', 'pts'],
  JAM_MALAM: '18:00',
  GABUNG_MENIT: 30, // pertemuan kelas yang sama yang menyambung (jeda ≤ 30 menit) diingatkan sekaligus
  JAM_DEPAN_PENGINGAT: 48, // jangkauan daftar "jadwal pengingat" di halaman admin
  MAKS_DAFTAR_PENGINGAT: 80,
};

function notifMs_(iso) {
  var t = iso ? new Date(iso).getTime() : 0;
  return isNaN(t) ? 0 : t;
}

function notifUrutBaru_(a, b) {
  return notifMs_(b.tampil) - notifMs_(a.tampil) || (a.id < b.id ? 1 : -1);
}

/** Peta id trainer -> kelas yang ia ampu (sama dengan kelasAksesStaf_, untuk banyak pengguna sekaligus). */
function notifPetaKelasStaf_() {
  var peta = {};
  var tambah = function (uid, kid) {
    if (!uid || !kid) return;
    if (!peta[uid]) peta[uid] = [];
    if (peta[uid].indexOf(kid) < 0) peta[uid].push(kid);
  };
  dbSemua_('Kelas').forEach(function (k) { (k.trainerIds || []).forEach(function (t) { tambah(t, k.id); }); });
  dbSemua_('PolaJadwal').forEach(function (s) { tambah(s.trainerId, s.kelasId); });
  return peta;
}

/** Apakah notifikasi n ditujukan kepada pengguna u? kelasStaf = kelas yang diampu u (trainer). */
function notifUntuk_(n, u, kelasStaf) {
  if (n.pengirimId && n.pengirimId === u.id) return false;
  var ids = n.sasaranIds || [];
  if (n.sasaran === 'SEMUA') return true;
  if (n.sasaran === 'PERAN') return ids.indexOf(u.peran) >= 0;
  if (n.sasaran === 'PENGGUNA') return ids.indexOf(u.id) >= 0;
  if (n.sasaran === 'KELAS' || n.sasaran === 'SISWA_KELAS') {
    var kelas = u.peran === PERAN.SISWA ? u.kelasIds || [] : u.peran === PERAN.TRAINER && n.sasaran === 'KELAS' ? kelasStaf || [] : [];
    return ids.some(function (id) { return kelas.indexOf(id) >= 0; });
  }
  return false;
}

/** Semua pengguna aktif penerima notifikasi n. */
function notifPenerima_(n, pengguna, petaStaf) {
  return pengguna.filter(function (u) { return u.aktif && notifUntuk_(n, u, petaStaf[u.id]); });
}

/** Notifikasi yang terlihat oleh pengguna (terbaru dulu). */
function notifKotakMasuk_(u, now) {
  var kelasStaf = u.peran === PERAN.TRAINER ? kelasAksesStaf_(u) : [];
  return dbFilter_('Notifikasi', function (n) { return notifMs_(n.tampil) <= now && notifUntuk_(n, u, kelasStaf); }).sort(notifUrutBaru_);
}

/** Batas "sudah dibaca": waktu terakhir membuka daftar, atau saat akun dibuat (pesan lama tidak dihitung baru). */
function notifBatasBaca_(u) {
  var r = dbCari_('NotifDibaca', u.id);
  return Math.max(r ? notifMs_(r.terakhir) : 0, notifMs_(u.dibuat));
}

function notifLabelSasaran_(n, peta, untukPenerima) {
  var ids = n.sasaranIds || [];
  if (n.sasaran === 'SEMUA') return 'Semua pengguna';
  if (n.sasaran === 'PERAN') {
    var nama = { SISWA: 'siswa', TRAINER: 'trainer', ADMIN: 'admin' };
    return 'Semua ' + ids.map(function (p) { return nama[p] || p; }).join(' & ');
  }
  if (n.sasaran === 'KELAS' || n.sasaran === 'SISWA_KELAS') {
    var kelas = ids.map(function (id) { return namaDari_(peta.kelas, id); }).filter(Boolean);
    return (n.sasaran === 'SISWA_KELAS' && !untukPenerima ? 'Siswa ' : '') +
      (kelas.length ? (kelas.length > 3 ? kelas.slice(0, 3).join(', ') + ' +' + (kelas.length - 3) + ' kelas' : kelas.join(', ')) : 'Kelas');
  }
  if (untukPenerima) return 'Pesan pribadi';
  var orang = ids.map(function (id) { return namaDari_(peta.pengguna, id); }).filter(Boolean);
  return orang.length === 1 ? orang[0] : orang.length + ' orang';
}

function notifFormat_(n, peta, baru) {
  return {
    id: n.id,
    jenis: n.jenis || 'PESAN',
    judul: n.judul,
    pesan: n.pesan,
    pengirim: n.pengirimNama || 'Sistem',
    tampil: n.tampil,
    tautan: n.tautan || '',
    tautanId: n.tautanId || '',
    untuk: notifLabelSasaran_(n, peta, true),
    baru: !!baru,
  };
}

// ---------------------------------------------------------------------------
// Kotak masuk (semua peran)
// ---------------------------------------------------------------------------

/**
 * Pemeriksaan ringan untuk lencana lonceng & notifikasi HP.
 * payload.sejak (opsional) = nilai `terakhir` dari pemeriksaan sebelumnya; `item` hanya berisi
 * notifikasi belum dibaca yang tampil setelah itu, agar tidak dimunculkan dua kali.
 */
function notifRingkas_(ctx) {
  var u = ctx.user;
  var now = Date.now();
  var semua = notifKotakMasuk_(u, now);
  var batas = notifBatasBaca_(u);
  var sejakIso = typeof ctx.payload.sejak === 'string' ? ctx.payload.sejak.slice(0, 40) : '';
  var sejak = notifMs_(sejakIso);
  var baru = semua.filter(function (n) { return notifMs_(n.tampil) > batas; });
  var peta = baru.length ? { pengguna: indeksBy_(dbSemua_('Pengguna')), kelas: indeksBy_(dbSemua_('Kelas')) } : null;
  return {
    baru: baru.length,
    terakhir: semua.length ? semua[0].tampil : sejak ? sejakIso : '',
    item: baru
      .filter(function (n) { return notifMs_(n.tampil) > sejak; })
      .slice(0, NOTIF.MAKS_RINGKAS)
      .map(function (n) {
        var f = notifFormat_(n, peta, true);
        f.pesan = String(f.pesan || '').slice(0, 400);
        return f;
      }),
  };
}

function notifDaftar_(ctx) {
  var u = ctx.user;
  var semua = notifKotakMasuk_(u, Date.now());
  var batas = notifBatasBaca_(u);
  var peta = petaData_();
  var item = semua.slice(0, NOTIF.MAKS_KOTAK).map(function (n) { return notifFormat_(n, peta, notifMs_(n.tampil) > batas); });
  return {
    item: item,
    baru: semua.filter(function (n) { return notifMs_(n.tampil) > batas; }).length,
    terakhir: semua.length ? semua[0].tampil : '',
    bolehKirim: u.peran !== PERAN.SISWA,
    // Menit sebelum kelas pengingat les dikirim (0 = pengingat dimatikan), untuk keterangan di halaman.
    pengingat: (function (p) { return p.aktif ? p.menit : 0; })(pengaturanSemua_().notif.pengingat),
  };
}

/** Tandai notifikasi yang tampil sampai payload.sampai (paling lambat sekarang) sebagai sudah dibaca. */
function notifTandaiDibaca_(ctx) {
  var u = ctx.user;
  var now = Date.now();
  var sampai = ctx.payload.sampai ? Math.min(notifMs_(String(ctx.payload.sampai)) || now, now) : now;
  var r = dbCari_('NotifDibaca', u.id);
  if (r && notifMs_(r.terakhir) >= sampai) return { terakhir: r.terakhir };
  var iso = new Date(sampai).toISOString();
  if (r) dbUbah_('NotifDibaca', u.id, { terakhir: iso });
  else dbTambah_('NotifDibaca', { userId: u.id, terakhir: iso });
  return { terakhir: iso };
}

// ---------------------------------------------------------------------------
// Kirim (trainer & admin)
// ---------------------------------------------------------------------------

function notifWaBoleh_(u, set) {
  return set.wa.aktif && (u.peran === PERAN.ADMIN || set.notif.waTrainer);
}

/** Pilihan penerima untuk formulir kirim. */
function notifOpsi_(ctx) {
  var u = ctx.user;
  var set = pengaturanSemua_();
  var akses = kelasAksesStaf_(u);
  var jumlah = jumlahSiswaPerKelas_();
  var kelas = dbSemua_('Kelas')
    .filter(function (k) { return akses.indexOf(k.id) >= 0 && k.aktif; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
    .map(function (k) { return { id: k.id, nama: k.nama, siswa: jumlah[k.id] || 0, waGrup: !!k.waGrup }; });
  var admin = u.peran === PERAN.ADMIN;
  var namaKelas = indeksBy_(dbSemua_('Kelas'));
  return {
    sasaran: admin ? NOTIF.SASARAN : ['KELAS'],
    kelas: kelas,
    pengguna: admin
      ? dbFilter_('Pengguna', function (p) { return p.aktif && p.id !== u.id; })
        .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
        .map(function (p) {
          return { id: p.id, nama: p.nama, peran: p.peran, kelas: (p.kelasIds || []).map(function (id) { return namaDari_(namaKelas, id); }).filter(Boolean).join(', ') };
        })
      : [],
    wa: notifWaBoleh_(u, set),
    hariIni: hariIni_(),
    besok: logicAddDays_(hariIni_(), 1),
  };
}

/** Periksa & rapikan sasaran sesuai hak pengirim. */
function notifSasaranSah_(u, sasaran, ids) {
  var admin = u.peran === PERAN.ADMIN;
  sasaran = vPilihan_(sasaran, admin ? NOTIF.SASARAN : ['KELAS'], 'Penerima');
  ids = unik_((Array.isArray(ids) ? ids : []).map(String));
  if (sasaran === 'SEMUA') return { sasaran: sasaran, ids: [] };
  if (sasaran === 'PERAN') {
    ids = ids.filter(function (p) { return SEMUA.indexOf(p) >= 0; });
    if (!ids.length) gagal_('Pilih minimal satu peran penerima.');
  } else if (sasaran === 'KELAS') {
    var akses = kelasAksesStaf_(u);
    if (ids.some(function (id) { return akses.indexOf(id) < 0; })) gagal_('Anda hanya dapat mengirim ke kelas yang Anda ampu.');
    if (!ids.length) gagal_('Pilih minimal satu kelas.');
    if (ids.length > NOTIF.MAKS_KELAS) gagal_('Maksimal ' + NOTIF.MAKS_KELAS + ' kelas sekaligus.');
  } else {
    var ada = indeksBy_(dbSemua_('Pengguna'));
    ids = ids.filter(function (id) { return ada[id] && ada[id].aktif; });
    if (!ids.length) gagal_('Pilih minimal satu penerima.');
    if (ids.length > NOTIF.MAKS_PENGGUNA) gagal_('Maksimal ' + NOTIF.MAKS_PENGGUNA + ' penerima sekaligus. Gunakan pilihan kelas atau peran.');
  }
  return { sasaran: sasaran, ids: ids };
}

function notifTeksWa_(judul, pesan, pengirim, set) {
  return '📢 *' + judul + '*\n\n' + pesan + '\n\n— ' + pengirim + ', ' + set.namaLembaga;
}

/**
 * Kirim notifikasi. Penulisan dilakukan di dalam kunci; pesan WhatsApp (bila diminta) dikirim
 * sesudahnya di luar kunci, sama seperti kirim manual di menu WhatsApp.
 */
function notifKirim_(ctx) {
  var u = ctx.user;
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var judul = vTeks_(p.judul, 'Judul', { wajib: true, maks: 100 });
  var pesan = vTeks_(p.pesan, 'Pesan', { wajib: true, maks: 2000 });
  var tautan = vPilihan_(p.tautan || '', NOTIF.TAUTAN, 'Tautan');
  var sasaran = notifSasaranSah_(u, p.sasaran, p.sasaranIds);
  var tampilIso = vWaktu_(p.tampil, 'Waktu kirim');
  var terjadwal = !!tampilIso && notifMs_(tampilIso) > Date.now() + 60000;
  if (terjadwal && notifMs_(tampilIso) > Date.now() + NOTIF.MAKS_JADWAL_HARI * 86400000) gagal_('Waktu kirim paling lambat ' + NOTIF.MAKS_JADWAL_HARI + ' hari ke depan.');
  var kirimWa = vBool_(p.kirimWa);
  if (kirimWa && sasaran.sasaran !== 'KELAS') gagal_('Penerusan ke WhatsApp hanya untuk penerima berupa kelas.');
  if (kirimWa && !notifWaBoleh_(u, set)) gagal_('Penerusan ke grup WhatsApp tidak tersedia. Hubungi admin.');

  var hasil = waDalamKunci_(function () {
    var peta = petaData_();
    var sekarang = sekarangIso_();
    var n = {
      id: idBaru_('N'),
      jenis: 'PESAN',
      judul: judul,
      pesan: pesan,
      sasaran: sasaran.sasaran,
      sasaranIds: sasaran.ids,
      pengirimId: u.id,
      pengirimNama: u.nama,
      dibuat: sekarang,
      tampil: terjadwal ? tampilIso : sekarang,
      tautan: tautan,
      waIds: [],
    };
    var penerima = notifPenerima_(n, dbSemua_('Pengguna'), notifPetaKelasStaf_());
    if (!penerima.length) gagal_('Belum ada pengguna aktif yang akan menerima notifikasi ini.');
    var kelasWa = [];
    var tanpaGrup = [];
    if (kirimWa) {
      sasaran.ids.forEach(function (id) {
        var k = peta.kelas[id];
        if (k && k.waGrup) kelasWa.push(k);
        else if (k) tanpaGrup.push(k.nama);
      });
      var rows = waAntreBanyak_(kelasWa.map(function (k) {
        return { jenis: 'NOTIF', kelasId: k.id, tujuan: k.waGrup, pesan: notifTeksWa_(judul, pesan, u.nama, set), oleh: u.nama, jadwalKirim: n.tampil };
      }));
      n.waIds = rows.map(function (r) { return r.id; });
    }
    dbTambah_('Notifikasi', n);
    pushCatat_(n);
    catatLog_(u, 'NOTIF_KIRIM', judul + ' → ' + notifLabelSasaran_(n, peta, false) + (terjadwal ? ' (terjadwal ' + n.tampil + ')' : ''));
    return { n: n, penerima: penerima.length, tanpaGrup: tanpaGrup };
  });

  pushKirimAntrean_(); // notifikasi HP lebih dulu; gateway WhatsApp bisa lambat
  if (terjadwal) aturPemicuTepat_(Date.now());
  var wa = null;
  if (hasil.n.waIds.length && !terjadwal) {
    var k = waProsesAntrean_({ ids: hasil.n.waIds });
    wa = { terkirim: k.terkirim, gagal: k.gagal, alasan: (k.rincian.filter(function (x) { return !x.ok; })[0] || {}).alasan || '' };
  }
  return {
    id: hasil.n.id,
    penerima: hasil.penerima,
    terjadwal: terjadwal ? hasil.n.tampil : '',
    wa: wa,
    waTerjadwal: terjadwal ? hasil.n.waIds.length : 0,
    tanpaGrup: hasil.tanpaGrup,
  };
}

/** Notifikasi yang pernah dikirim: milik sendiri (trainer) atau semua (admin), dengan jumlah pembaca. */
function notifTerkirim_(ctx) {
  var u = ctx.user;
  var admin = u.peran === PERAN.ADMIN;
  var now = Date.now();
  // Pengingat les otomatis tidak ikut di sini (jumlahnya banyak); lihat tab Pengingat les.
  var daftar = dbFilter_('Notifikasi', function (n) { return n.jenis !== 'PENGINGAT' && (admin || n.pengirimId === u.id); })
    .sort(function (a, b) { return notifMs_(b.dibuat) - notifMs_(a.dibuat) || notifUrutBaru_(a, b); })
    .slice(0, NOTIF.MAKS_TERKIRIM);
  var peta = petaData_();
  var pengguna = dbSemua_('Pengguna');
  var petaStaf = notifPetaKelasStaf_();
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (r) { dibaca[r.userId] = notifMs_(r.terakhir); });
  var wa = indeksBy_(dbSemua_('PesanWA'));
  return {
    item: daftar.map(function (n) {
      var penerima = notifPenerima_(n, pengguna, petaStaf);
      var t = notifMs_(n.tampil);
      var waStatus = (n.waIds || []).map(function (id) { return wa[id] ? wa[id].status : 'DIHAPUS'; });
      return {
        id: n.id,
        jenis: n.jenis || 'PESAN',
        judul: n.judul,
        pesan: n.pesan,
        pengirim: n.pengirimNama || 'Sistem',
        milikSaya: n.pengirimId === u.id,
        untuk: notifLabelSasaran_(n, peta, false),
        dibuat: n.dibuat,
        tampil: n.tampil,
        terjadwal: t > now,
        penerima: penerima.length,
        dibaca: t > now ? 0 : penerima.filter(function (p) { return (dibaca[p.id] || 0) >= t; }).length,
        wa: waStatus.length
          ? {
            terkirim: waStatus.filter(function (s) { return s === 'TERKIRIM'; }).length,
            antre: waStatus.filter(function (s) { return s === 'ANTRE' || s === 'MENGIRIM'; }).length,
            gagal: waStatus.filter(function (s) { return s === 'GAGAL' || s === 'BATAL'; }).length,
          }
          : null,
      };
    }),
  };
}

/** Tarik/hapus notifikasi (pengirimnya atau admin). Pesan WhatsApp yang belum terkirim ikut dibatalkan. */
function notifHapus_(ctx) {
  var u = ctx.user;
  var n = dbCari_('Notifikasi', String(ctx.payload.id || ''));
  if (!n) gagal_('Notifikasi tidak ditemukan.');
  if (u.peran !== PERAN.ADMIN && n.pengirimId !== u.id) gagal_('Anda hanya dapat menghapus notifikasi yang Anda kirim.');
  var ids = n.waIds || [];
  var batal = ids.length
    ? dbFilter_('PesanWA', function (r) { return ids.indexOf(r.id) >= 0 && (r.status === 'ANTRE' || r.status === 'GAGAL'); }).map(function (r) { return { id: r.id, status: 'BATAL' }; })
    : [];
  dbUbahBanyak_('PesanWA', batal);
  dbHapus_('Notifikasi', n.id);
  catatLog_(u, 'NOTIF_HAPUS', n.judul);
  return { waDibatalkan: batal.length };
}

/** Isi otomatis "jadwal hari ini / malam ini / besok" dari jadwal kelas. */
function notifTemplatJadwal_(ctx) {
  var u = ctx.user;
  var kelasId = vTeks_(ctx.payload.kelasId, 'Kelas', { wajib: true, maks: 40 });
  pastikanAksesKelas_(u, kelasId);
  var tanggal = vTanggal_(ctx.payload.tanggal || hariIni_(), 'Tanggal', true);
  var peta = petaData_();
  var kelas = peta.kelas[kelasId];
  if (!kelas) gagal_('Kelas tidak ditemukan.');
  var list = dbFilter_('Pertemuan', function (m) { return m.kelasId === kelasId && m.tanggal === tanggal && m.status !== 'BATAL'; }).sort(urutPertemuan_);
  if (!list.length) gagal_('Tidak ada pertemuan ' + kelas.nama + ' pada ' + logicTanggalPanjang_(tanggal) + '.');
  var hari = hariIni_();
  var malam = list.every(function (m) { return m.mulai >= NOTIF.JAM_MALAM; });
  var label = tanggal === hari ? (malam ? 'Jadwal malam ini' : 'Jadwal hari ini')
    : tanggal === logicAddDays_(hari, 1) ? (malam ? 'Jadwal besok malam' : 'Jadwal besok')
    : 'Jadwal ' + HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal);
  var baris = list.map(function (m) {
    var d = waDataPertemuan_(m, peta);
    return '• ' + d.jam + ' · ' + d.mapel +
      '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '') +
      (d.catatan ? '\n   📝 ' + d.catatan : '');
  });
  return {
    judul: (label + ' — ' + kelas.nama).slice(0, 100),
    pesan: HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal) + '\n' + baris.join('\n') + '\n\nMohon hadir tepat waktu dan membawa perlengkapan belajar.',
    tautan: 'jadwal',
  };
}

// ---------------------------------------------------------------------------
// Pemberitahuan otomatis (dipanggil dari aksi yang sudah memegang kunci)
// ---------------------------------------------------------------------------

function notifBuat_(isi, user) {
  return notifBuatBanyak_([isi], user)[0];
}

/** Beberapa notifikasi sekaligus (satu penulisan) → id-nya. */
function notifBuatBanyak_(daftar, user) {
  var now = sekarangIso_();
  var rows = daftar.map(function (isi) {
    var n = Object.assign({
      id: idBaru_('N'),
      jenis: 'SISTEM',
      judul: '',
      pesan: '',
      sasaran: 'PENGGUNA',
      sasaranIds: [],
      pengirimId: user ? user.id : '',
      pengirimNama: user ? user.nama : 'Sistem',
      dibuat: now,
      tampil: now,
      tautan: '',
      tautanId: '',
      waIds: [],
    }, isi);
    n.judul = String(n.judul).slice(0, 100);
    n.pesan = String(n.pesan).slice(0, 2000);
    return n;
  });
  dbTambahBanyak_('Notifikasi', rows);
  rows.forEach(pushCatat_);
  return rows.map(function (n) { return n.id; });
}

/** Kabar perubahan pertemuan kelas. jenis: UBAH, BATAL, TAMBAH, AKTIFKAN. */
function notifKabarJadwal_(jenis, lama, baru, user) {
  var acuan = baru || lama;
  if (!acuan || !acuan.kelasId) return '';
  var peta = petaData_();
  var d = waDataPertemuan_(acuan, peta);
  var tempat = '📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '');
  var judul;
  var pesan;
  if (jenis === 'BATAL') {
    judul = 'Pertemuan dibatalkan';
    pesan = d.mapel + ' pada ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + ' DIBATALKAN.' + (d.catatan ? '\nKeterangan: ' + d.catatan : '');
  } else if (jenis === 'TAMBAH') {
    judul = 'Pertemuan tambahan';
    pesan = d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '\n📖 ' + d.mapel + '\n' + tempat + (d.catatan ? '\n📝 ' + d.catatan : '');
  } else if (jenis === 'AKTIFKAN') {
    judul = 'Pertemuan tetap dilaksanakan';
    pesan = d.mapel + ' pada ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + ' tetap dilaksanakan.\n' + tempat;
  } else {
    var l = waDataPertemuan_(lama, peta);
    judul = 'Perubahan jadwal';
    pesan = d.mapel + ' yang semula ' + l.hari + ', ' + l.tanggal + ' pukul ' + l.jam + ' di ' + l.ruang +
      '\nmenjadi ' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '\n' + tempat + (d.catatan ? '\n📝 ' + d.catatan : '');
  }
  return notifBuat_({ jenis: 'JADWAL', judul: judul + ' — ' + d.kelas, pesan: pesan, sasaran: 'KELAS', sasaranIds: [acuan.kelasId], tautan: 'jadwal' }, user);
}

/** Pemberitahuan pribadi (mis. status PTS) ke satu atau beberapa pengguna. */
function notifPribadi_(userIds, judul, pesan, tautan, user) {
  var ids = unik_(userIds.filter(Boolean));
  if (!ids.length) return '';
  return notifBuat_({ jenis: 'PTS', judul: judul, pesan: pesan, sasaran: 'PENGGUNA', sasaranIds: ids, tautan: tautan || '' }, user);
}

var NOTIF_TIPE_MATERI = { FILE: 'File', LINK: 'Tautan/video', TEKS: 'Bacaan' };

/** Kabar materi baru/diperbarui untuk siswa (dan trainer lain) di kelas materi itu. jenis: BARU, UBAH. */
function notifMateri_(m, jenis, user) {
  var kelas = dbCari_('Kelas', m.kelasId);
  var ringkas = String(m.deskripsi || '').replace(/\s+/g, ' ').trim();
  if (ringkas.length > 280) ringkas = ringkas.slice(0, 277) + '…';
  return notifBuat_({
    jenis: 'MATERI',
    judul: (jenis === 'UBAH' ? 'Materi diperbarui: ' : 'Materi baru: ') + m.judul,
    pesan: [(kelas ? kelas.nama : '') + (m.mapel ? ' · ' + m.mapel : '') + ' · ' + (NOTIF_TIPE_MATERI[m.tipe] || 'Materi'), ringkas].filter(Boolean).join('\n\n'),
    sasaran: 'KELAS',
    sasaranIds: [m.kelasId],
    tautan: 'materi',
    tautanId: m.id,
  }, user);
}

/** Hapus notifikasi yang menautkan ke data yang sudah dihapus (mis. materi). */
function notifHapusTautan_(tautan, id) {
  var ids = dbFilter_('Notifikasi', function (n) { return n.tautan === tautan && n.tautanId === id; }).map(function (n) { return n.id; });
  if (ids.length) dbHapusBanyak_('Notifikasi', ids);
  return ids.length;
}

/** Hapus notifikasi lama (pemeliharaan harian, di dalam kunci). */
function notifPangkas_() {
  var batas = Date.now() - pengaturanSemua_().notif.simpanHari * 86400000;
  return dbHapusBanyak_(
    'Notifikasi',
    dbFilter_('Notifikasi', function (n) { return notifMs_(n.tampil || n.dibuat) < batas; }).map(function (n) { return n.id; }),
  );
}


// ---------------------------------------------------------------------------
// Pengingat les otomatis (pemicu waktu berkala, lihat jalankanBerkala_ di 09_Otomasi.js)
// ---------------------------------------------------------------------------

/** Kunci pertemuan yang sudah pernah diingatkan -> notifikasinya. */
function notifPetaPengingat_() {
  var peta = {};
  dbSemua_('Notifikasi').forEach(function (n) {
    if (n.jenis !== 'PENGINGAT' || !n.kunci) return;
    String(n.kunci).split(/\s+/).forEach(function (k) { if (k) peta[k] = n; });
  });
  return peta;
}

function notifKunciPertemuan_(m) {
  return 'PL|' + m.id + '|' + m.tanggal + '|' + m.mulai;
}

/** Siswa aktif per kelas. */
function notifSiswaPerKelas_(pengguna) {
  var out = {};
  pengguna.forEach(function (u) {
    if (u.peran !== PERAN.SISWA || !u.aktif) return;
    (u.kelasIds || []).forEach(function (k) { (out[k] = out[k] || []).push(u.id); });
  });
  return out;
}

/** Penerima satu pengingat: siswa kelas (atau siswa PTS) + trainer pengajarnya bila diaktifkan. */
function notifPenerimaPengingat_(x, list, petaPengguna, siswaKelas, set) {
  var ids = x.pts ? [x.siswaId] : (siswaKelas[x.kelasId] || []).slice();
  if (set.notif.pengingat.trainer) list.forEach(function (m) { if (m.trainerId) ids.push(m.trainerId); });
  return unik_(ids).filter(function (id) { return petaPengguna[id] && petaPengguna[id].aktif; });
}

/** "hari ini" / "besok" / "Senin, 7 Desember 2026" relatif terhadap tanggal hariAcuan. */
function notifKataHari_(tanggal, hariAcuan) {
  if (tanggal === hariAcuan) return 'hari ini';
  if (tanggal === logicAddDays_(hariAcuan, 1)) return 'besok';
  return HARI[logicWeekday_(tanggal)] + ', ' + logicTanggalPanjang_(tanggal);
}

/** Judul & isi pengingat untuk satu atau beberapa pertemuan berurutan. */
function notifIsiPengingat_(x, list, peta, now) {
  var hariAcuan = Utilities.formatDate(new Date(now), zonaWaktu_(), 'yyyy-MM-dd');
  var d0 = waDataPertemuan_(list[0], peta);
  var siswa = x.pts ? namaDari_(peta.pengguna, x.siswaId) : '';
  var kapan = notifKataHari_(x.tanggal, hariAcuan);
  var judul = (x.pts ? 'Pengingat PTS ' : 'Pengingat les ') + kapan + ' pukul ' + d0.mulai + ' — ' + (x.pts ? d0.mapel : d0.kelas);
  var baris = list.map(function (m) {
    var d = waDataPertemuan_(m, peta);
    return '• ' + d.jam + ' · ' + d.mapel +
      '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '') +
      (d.catatan ? '\n   📝 ' + d.catatan : '');
  });
  var pembuka = (x.pts ? 'Private Tutoring Session' + (siswa ? ' untuk ' + siswa : '') : 'Kelas ' + d0.kelas) +
    ' dimulai ' + logicSisaWaktu_(x.mulaiMs - now) + ' (' + kapan + ', pukul ' + d0.mulai + ').';
  return {
    judul: judul,
    pesan: pembuka + '\n' + baris.join('\n') + '\n\nMohon hadir tepat waktu dan membawa perlengkapan belajar.',
  };
}

/** Pengingat les yang jatuh tempo menurut data saat ini: {due, kandidat}. */
function notifPengingatJatuhTempo_(set, now) {
  var menit = set.notif.pengingat.menit;
  var tz = zonaWaktu_();
  var dari = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd');
  var sampai = Utilities.formatDate(new Date(now + menit * 60000), tz, 'yyyy-MM-dd');
  var kandidat = dbFilter_('Pertemuan', function (m) { return m.tanggal >= dari && m.tanggal <= sampai; });
  if (!kandidat.length) return { due: [], kandidat: kandidat };
  var sent = {};
  Object.keys(notifPetaPengingat_()).forEach(function (k) { sent[k] = true; });
  var due = logicPengingatLes_({
    meetings: kandidat,
    classes: indeksBy_(dbSemua_('Kelas')),
    now: now,
    toMs: waMs_,
    menit: menit,
    gabungMenit: NOTIF.GABUNG_MENIT,
    sent: sent,
  });
  return { due: due, kandidat: kandidat };
}

/** Waktu kirim (ms) pengingat les yang jatuh tempo sesudah `dari` sampai `sampai` dan belum pernah dikirim. */
function notifWaktuPengingat_(set, dari, sampai) {
  var lama = set.notif.pengingat.menit * 60000;
  var tz = zonaWaktu_();
  var awal = Utilities.formatDate(new Date(dari + lama), tz, 'yyyy-MM-dd');
  var akhir = Utilities.formatDate(new Date(sampai + lama), tz, 'yyyy-MM-dd');
  var calon = dbFilter_('Pertemuan', function (m) {
    return m.tanggal >= awal && m.tanggal <= akhir && (m.status === 'TERJADWAL' || m.status === 'KONFLIK') && logicIsTime_(m.mulai);
  });
  if (!calon.length) return [];
  var sudah = notifPetaPengingat_();
  return calon
    .filter(function (m) { return !sudah[notifKunciPertemuan_(m)]; })
    .map(function (m) { return waMs_(m.tanggal, m.mulai) - lama; })
    .filter(function (t) { return t > dari && t <= sampai; });
}

/**
 * Buat pengingat les yang jatuh tempo (panggil di dalam kunci). now dapat diisi untuk pengujian.
 * Mengembalikan daftar notifikasi yang dibuat: [{id, penerima, pertemuanIds}].
 */
function notifBuatPengingat_(set, now) {
  now = now || Date.now();
  var j = notifPengingatJatuhTempo_(set, now);
  var due = j.due;
  var kandidat = j.kandidat;
  if (!due.length) return [];
  var peta = petaData_();
  var siswaKelas = notifSiswaPerKelas_(dbSemua_('Pengguna'));
  var byId = indeksBy_(kandidat);
  var hasil = [];
  due.forEach(function (x) {
    var list = x.pertemuanIds.map(function (id) { return byId[id]; });
    var penerima = notifPenerimaPengingat_(x, list, peta.pengguna, siswaKelas, set);
    if (!penerima.length) return; // kelas tanpa siswa aktif: tidak ada yang perlu diingatkan
    var isi = notifIsiPengingat_(x, list, peta, now);
    var id = notifBuat_({
      jenis: 'PENGINGAT',
      judul: isi.judul,
      pesan: isi.pesan,
      sasaran: 'PENGGUNA',
      sasaranIds: penerima,
      tautan: 'jadwal',
      tautanId: '',
      kunci: x.kunci.join(' '),
    }, null);
    hasil.push({ id: id, penerima: penerima.length, pertemuanIds: x.pertemuanIds });
  });
  return hasil;
}

// ---------------------------------------------------------------------------
// Halaman admin: Notifikasi → Pengingat les
// ---------------------------------------------------------------------------

function notifStatusPengingat_(now) {
  now = now || Date.now();
  var set = pengaturanSemua_();
  var p = set.notif.pengingat;
  var tz = zonaWaktu_();
  var hari = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd');
  var batas = now + NOTIF.JAM_DEPAN_PENGINGAT * 3600000;
  var sampai = Utilities.formatDate(new Date(batas), tz, 'yyyy-MM-dd');
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var peta = petaData_();
  var siswaKelas = notifSiswaPerKelas_(dbSemua_('Pengguna'));
  var sudah = notifPetaPengingat_();
  var dibaca = {};
  dbSemua_('NotifDibaca').forEach(function (r) { dibaca[r.userId] = notifMs_(r.terakhir); });
  var jadwal = dbFilter_('Pertemuan', function (m) {
    if (m.tanggal < hari || m.tanggal > sampai) return false;
    if (m.status !== 'TERJADWAL' && m.status !== 'KONFLIK') return false;
    if (m.jenis === 'PTS') return !!m.siswaId;
    return !!kelas[m.kelasId] && kelas[m.kelasId].aktif !== false;
  })
    .map(function (m) { return { m: m, mulai: waMs_(m.tanggal, m.mulai) }; })
    .filter(function (x) { return x.mulai > now - 3 * 3600000 && x.mulai <= batas; })
    .sort(function (a, b) { return a.mulai - b.mulai; })
    .slice(0, NOTIF.MAKS_DAFTAR_PENGINGAT)
    .map(function (x) {
      var m = x.m;
      var pts = m.jenis === 'PTS';
      var n = sudah[notifKunciPertemuan_(m)];
      var kirim = x.mulai - p.menit * 60000;
      var penerima = n ? (n.sasaranIds || []).length
        : notifPenerimaPengingat_({ pts: pts, siswaId: m.siswaId, kelasId: m.kelasId }, [m], peta.pengguna, siswaKelas, set).length;
      var status = n ? 'TERKIRIM' : x.mulai <= now ? 'LEWAT' : !penerima ? 'TANPA_PENERIMA' : kirim > now ? 'MENUNGGU' : 'SEGERA';
      return {
        pertemuanId: m.id,
        kelas: pts ? 'PTS · ' + (namaDari_(peta.pengguna, m.siswaId) || 'siswa') : namaDari_(peta.kelas, m.kelasId),
        mapel: m.mapel || '-',
        trainer: namaDari_(peta.pengguna, m.trainerId),
        tanggal: m.tanggal,
        jam: m.mulai + '–' + m.selesai,
        kirim: new Date(n ? notifMs_(n.tampil) : kirim).toISOString(),
        status: p.aktif || n ? status : 'NONAKTIF',
        penerima: penerima,
        dilihat: n ? (n.sasaranIds || []).filter(function (id) { return (dibaca[id] || 0) >= notifMs_(n.tampil); }).length : 0,
      };
    });
  return {
    aktif: p.aktif,
    menit: p.menit,
    trainer: p.trainer,
    pemicuAktif: pemicuBerkalaAktif_(),
    terakhir: PropertiesService.getScriptProperties().getProperty(WA.PROP_TERAKHIR) || '',
    sekarang: new Date(now).toISOString(),
    jadwal: jadwal,
  };
}

function notifPengingat_() {
  pastikanPemicuBerkala_(true);
  return notifStatusPengingat_();
}

function notifPengingatSimpan_(ctx) {
  var p = ctx.payload;
  var aktif = vBool_(p.aktif);
  pengaturanSimpan_({
    notifPengingatAktif: aktif ? 'TRUE' : 'FALSE',
    notifPengingatMenit: vAngka_(p.menit, 'Waktu pengingat', { wajib: true, bulat: true, min: 30, maks: 1440 }),
    notifPengingatTrainer: vBool_(p.trainer) ? 'TRUE' : 'FALSE',
  });
  aturPemicuBerkala_(perluPemicuBerkala_());
  catatLog_(ctx.user, 'PENGINGAT_LES_ATUR', { aktif: aktif, menit: Number(p.menit), trainer: vBool_(p.trainer) });
  return notifStatusPengingat_();
}

/** Periksa sekarang: buat pengingat yang sudah jatuh tempo tanpa menunggu pemicu berikutnya. */
function notifPengingatJalankan_(ctx) {
  var set = pengaturanSemua_();
  if (!set.notif.pengingat.aktif) gagal_('Pengingat les sedang nonaktif. Aktifkan terlebih dahulu.');
  var dibuat = waDalamKunci_(function () {
    var h = notifBuatPengingat_(set);
    if (h.length) catatLog_(ctx.user, 'PENGINGAT_LES', { dibuat: h.length });
    return h;
  });
  return { dibuat: dibuat.length, penerima: dibuat.reduce(function (a, x) { return a + x.penerima; }, 0), status: notifStatusPengingat_() };
}
