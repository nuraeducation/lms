/**
 * Pengingat jadwal tatap muka ke grup WhatsApp kelas.
 *
 * Alur otomatis (pemicu setiap 10 menit):
 *   1. cari pertemuan yang pengingatnya jatuh tempo (H-1 & hari-H) → masukkan ke antrean (tab PesanWA)
 *   2. kirim antrean lewat gateway WhatsApp → catat status TERKIRIM / GAGAL (dicoba ulang otomatis)
 * Kendali manual oleh admin: uji kirim, kirim pengingat/pesan sekarang, kirim ulang, batalkan, jeda per kelas.
 *
 * WhatsApp resmi (Cloud API) tidak melayani pengiriman ke grup, jadi dipakai gateway pihak ketiga:
 *   - FONNTE (fonnte.com): POST https://api.fonnte.com/send, header Authorization: <token>, field target & message
 *   - KUSTOM: webhook milik sendiri yang menerima JSON {target, message} (mis. gateway lain lewat n8n/Make)
 * Token gateway disimpan di Script Properties (tidak terlihat di Spreadsheet).
 */

var WA = {
  PEMICU: 'otomasiWhatsApp',
  MENIT_PEMICU: 10,
  MAKS_PERCOBAAN: 3,
  JEDA_ULANG_MENIT: 10,
  MAKS_PER_JALAN: 25,
  JEDA_KIRIM_MS: 1500,
  JENDELA_H1_JAM: 3,
  HARI_KABAR: 7,
  HARI_SIMPAN_RIWAYAT: 90,
  PROP_TOKEN: 'WA_TOKEN',
  PROP_TERAKHIR: 'WA_TERAKHIR',
};

var WA_PENANDA = {
  lembaga: 'Nama lembaga',
  kelas: 'Nama kelas',
  hari: 'Nama hari, mis. Senin',
  tanggal: 'Tanggal, mis. 7 Desember 2026',
  jam: 'Jam mulai–selesai',
  mulai: 'Jam mulai',
  selesai: 'Jam selesai',
  mapel: 'Mata pelajaran',
  ruang: 'Nama ruang',
  lokasi: 'Lokasi ruang',
  trainer: 'Nama trainer',
  catatan: 'Catatan pertemuan',
  daftar: 'Daftar semua pertemuan hari itu (pesan H-1)',
  perubahan: 'Uraian perubahan (pesan perubahan)',
};

function waToken_() {
  return PropertiesService.getScriptProperties().getProperty(WA.PROP_TOKEN) || '';
}

/** Tanggal & jam lokal lembaga -> milidetik. */
function waMs_(tanggal, jam) {
  return new Date(waktuLokalKeIso_(tanggal + 'T' + jam)).getTime();
}

/** Jalankan fn di dalam kunci dengan data yang dibaca ulang dari Sheets. */
function waDalamKunci_(fn) {
  return denganKunci_(function () {
    DB.cache = {};
    DB.modeTulis = true;
    return fn();
  });
}

// ---------------------------------------------------------------------------
// Gateway
// ---------------------------------------------------------------------------

/** Kirim satu pesan. Tidak melempar galat; hasil {ok, alasan, respons}. */
function waKirimKe_(tujuan, pesan, wa) {
  wa = wa || pengaturanSemua_().wa;
  var token = waToken_();
  var url;
  var opsi = { method: 'post', muteHttpExceptions: true, headers: {} };
  if (wa.penyedia === 'KUSTOM') {
    if (!/^https:\/\//i.test(wa.urlKustom)) return { ok: false, alasan: 'Alamat webhook kustom belum diisi (harus diawali https://).', respons: '' };
    url = wa.urlKustom;
    if (token) opsi.headers.Authorization = token;
    opsi.contentType = 'application/json';
    opsi.payload = JSON.stringify({ target: tujuan, message: pesan });
  } else {
    if (!token) return { ok: false, alasan: 'Token Fonnte belum diisi di menu WhatsApp.', respons: '' };
    url = 'https://api.fonnte.com/send';
    opsi.headers.Authorization = token;
    opsi.payload = { target: tujuan, message: pesan };
  }
  var res;
  try {
    res = UrlFetchApp.fetch(url, opsi);
  } catch (e) {
    return { ok: false, alasan: 'Gagal terhubung ke gateway: ' + (e && e.message ? e.message : e), respons: '' };
  }
  var kode = res.getResponseCode();
  var teks = String(res.getContentText() || '');
  var json = null;
  try {
    json = JSON.parse(teks);
  } catch (e) {
    json = null;
  }
  var statusJson = json && typeof json === 'object' ? json.status : undefined;
  var ok = kode >= 200 && kode < 300 && statusJson !== false && statusJson !== 'false';
  if (wa.penyedia === 'FONNTE') ok = ok && (statusJson === true || statusJson === 'true');
  var alasan = json && typeof json === 'object' ? json.reason || json.detail || json.message || json.error || '' : '';
  return { ok: ok, kode: kode, alasan: ok ? '' : String(alasan || 'HTTP ' + kode), respons: teks.slice(0, 500) };
}

/** Daftar grup WhatsApp dari perangkat yang terhubung di Fonnte. */
function waDaftarGrupFonnte_() {
  var token = waToken_();
  if (!token) gagal_('Isi token Fonnte terlebih dahulu.');
  var opsi = { method: 'post', muteHttpExceptions: true, headers: { Authorization: token } };
  try {
    UrlFetchApp.fetch('https://api.fonnte.com/fetch-group', opsi); // segarkan daftar grup di Fonnte
  } catch (e) {
    // tidak fatal: daftar lama tetap dapat dibaca
  }
  var res;
  try {
    res = UrlFetchApp.fetch('https://api.fonnte.com/get-whatsapp-group', opsi);
  } catch (e) {
    gagal_('Gagal terhubung ke Fonnte: ' + (e && e.message ? e.message : e));
  }
  var json = null;
  try {
    json = JSON.parse(res.getContentText());
  } catch (e) {
    json = null;
  }
  if (!json || json.status === false || !Array.isArray(json.data)) {
    gagal_('Daftar grup tidak dapat dibaca' + (json && (json.reason || json.detail) ? ': ' + (json.reason || json.detail) : '.') + ' Anda tetap dapat mengisi ID grup secara manual.');
  }
  return json.data
    .map(function (g) { return { id: String(g.id || g.jid || ''), nama: String(g.name || g.subject || g.nama || g.id || '') }; })
    .filter(function (g) { return g.id; })
    .sort(function (a, b) { return a.nama.localeCompare(b.nama); });
}

// ---------------------------------------------------------------------------
// Isi pesan
// ---------------------------------------------------------------------------

function waDataPertemuan_(m, peta) {
  var ruang = peta.ruang[m.ruangId];
  return {
    kelas: namaDari_(peta.kelas, m.kelasId),
    hari: HARI[logicWeekday_(m.tanggal)],
    tanggal: logicTanggalPanjang_(m.tanggal),
    jam: m.mulai + '–' + m.selesai,
    mulai: m.mulai,
    selesai: m.selesai,
    mapel: m.mapel || '-',
    ruang: ruang ? ruang.nama : 'belum ditentukan',
    lokasi: ruang ? ruang.lokasi || '' : '',
    trainer: namaDari_(peta.pengguna, m.trainerId) || '-',
    catatan: m.catatan || '',
  };
}

function waBarisDaftar_(m, peta) {
  var d = waDataPertemuan_(m, peta);
  return '• *' + d.jam + '* — ' + d.mapel + '\n   📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? ' · 👤 ' + d.trainer : '');
}

/** Pesan pengingat H-1 (semua pertemuan kelas pada tanggal itu) atau hari-H (satu pertemuan). */
function waPesanPengingat_(jenis, meetings, set, peta) {
  var list = meetings.slice().sort(urutPertemuan_);
  var d = waDataPertemuan_(list[0], peta);
  d.lembaga = set.namaLembaga;
  d.daftar = list.map(function (m) { return waBarisDaftar_(m, peta); }).join('\n');
  var templat = jenis === 'H1' ? set.wa.templatH1 || WA_TEMPLAT_DEFAULT.H1 : set.wa.templatHariH || WA_TEMPLAT_DEFAULT.HARI_H;
  return logicIsiTemplat_(templat, d);
}

/**
 * Pesan kabar perubahan jadwal.
 * jenis: UBAH (lama -> baru), BATAL, TAMBAH, AKTIFKAN (pembatalan dicabut).
 */
function waPesanPerubahan_(jenis, lama, baru, set, peta) {
  var acuan = baru || lama;
  var d = waDataPertemuan_(acuan, peta);
  var teks;
  if (jenis === 'BATAL') {
    teks = 'Pertemuan *' + d.hari + ', ' + d.tanggal + '* pukul ' + d.jam + ' (' + d.mapel + ') *DIBATALKAN*.' + (d.catatan ? '\nKeterangan: ' + d.catatan : '');
  } else if (jenis === 'TAMBAH') {
    teks = 'Ada pertemuan tambahan:\n' + '*' + d.hari + ', ' + d.tanggal + '* pukul *' + d.jam + '*\n📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + '\n📖 ' + d.mapel + (d.trainer !== '-' ? '\n👤 ' + d.trainer : '');
  } else if (jenis === 'AKTIFKAN') {
    teks = 'Pertemuan *' + d.hari + ', ' + d.tanggal + '* pukul ' + d.jam + ' (' + d.mapel + ') *tetap dilaksanakan*.\n📍 ' + d.ruang;
  } else {
    var l = waDataPertemuan_(lama, peta);
    teks = 'Pertemuan ' + d.mapel + ' yang semula *' + l.hari + ', ' + l.tanggal + ' pukul ' + l.jam + '* di ' + l.ruang +
      '\nberubah menjadi *' + d.hari + ', ' + d.tanggal + ' pukul ' + d.jam + '*\n📍 ' + d.ruang + (d.lokasi ? ' (' + d.lokasi + ')' : '') + (d.trainer !== '-' ? '\n👤 ' + d.trainer : '');
  }
  if (d.catatan && jenis !== 'BATAL') teks += '\nCatatan: ' + d.catatan;
  d.lembaga = set.namaLembaga;
  d.perubahan = teks;
  return logicIsiTemplat_(set.wa.templatPerubahan || WA_TEMPLAT_DEFAULT.PERUBAHAN, d);
}

/** Apakah perubahan pada pertemuan perlu dikabarkan ke siswa (waktu/ruang/trainer berubah). */
function waPerubahanPenting_(lama, baru) {
  return ['tanggal', 'mulai', 'selesai', 'ruangId', 'trainerId'].some(function (k) { return String(lama[k] || '') !== String(baru[k] || ''); });
}

/**
 * Masukkan kabar perubahan pertemuan ke antrean (dipanggil dari aksi admin yang sudah memegang kunci).
 * Mengembalikan id pesan, atau '' bila kelas belum punya grup.
 */
function waAntreKabar_(jenis, lama, baru, user) {
  var acuan = baru || lama;
  var kelas = dbCari_('Kelas', acuan.kelasId);
  if (!kelas || !kelas.waGrup) return '';
  var set = pengaturanSemua_();
  var pesan = waPesanPerubahan_(jenis, lama, baru, set, petaData_());
  return waAntre_({ jenis: 'PERUBAHAN', kelasId: kelas.id, pertemuanId: acuan.id, tujuan: kelas.waGrup, pesan: pesan, oleh: user ? user.nama : 'Otomasi' }).id;
}

// ---------------------------------------------------------------------------
// Antrean
// ---------------------------------------------------------------------------

function waAntreBanyak_(items) {
  var now = sekarangIso_();
  var rows = items.map(function (x) {
    return Object.assign({ id: idBaru_('W'), kunciUnik: '', pertemuanId: '', status: 'ANTRE', jadwalKirim: now, dikirim: '', percobaan: 0, respons: '', dibuat: now, oleh: 'Otomasi' }, x);
  });
  dbTambahBanyak_('PesanWA', rows);
  return rows;
}

function waAntre_(item) {
  return waAntreBanyak_([item])[0];
}

/** Buat pengingat yang jatuh tempo (panggil di dalam kunci). */
function waBuatPengingat_(set, now) {
  now = now || Date.now();
  var hari = Utilities.formatDate(new Date(now), zonaWaktu_(), 'yyyy-MM-dd');
  var sampai = logicAddDays_(hari, 2);
  var kandidat = dbFilter_('Pertemuan', function (m) { return m.tanggal >= hari && m.tanggal <= sampai; });
  if (!kandidat.length) return [];
  var kelas = indeksBy_(dbSemua_('Kelas'));
  var sent = {};
  dbSemua_('PesanWA').forEach(function (r) { if (r.kunciUnik) sent[r.kunciUnik] = true; });
  var due = logicDueReminders_({
    meetings: kandidat,
    classes: kelas,
    now: now,
    toMs: waMs_,
    h1: { aktif: set.wa.h1Aktif, jam: set.wa.h1Jam },
    hariH: { aktif: set.wa.hariHAktif, menit: set.wa.hariHMenit },
    sent: sent,
    windowMs: WA.JENDELA_H1_JAM * 3600 * 1000,
  });
  if (!due.length) return [];
  var peta = petaData_();
  var byId = indeksBy_(kandidat);
  return waAntreBanyak_(
    due.map(function (x) {
      return {
        jenis: x.jenis,
        kunciUnik: x.kunciUnik,
        kelasId: x.kelasId,
        pertemuanId: x.pertemuanIds.join(','),
        tujuan: kelas[x.kelasId].waGrup,
        pesan: waPesanPengingat_(x.jenis, x.pertemuanIds.map(function (id) { return byId[id]; }), set, peta),
      };
    }),
  );
}

/** Pesan yang siap dikirim sekarang (antre, atau gagal dan sudah waktunya dicoba ulang). */
function waSiapKirim_(r, now) {
  var terakhir = r.dikirim ? new Date(r.dikirim).getTime() : 0;
  if (r.status === 'ANTRE') return !r.jadwalKirim || new Date(r.jadwalKirim).getTime() <= now;
  if (r.status === 'GAGAL') return (r.percobaan || 0) < WA.MAKS_PERCOBAAN && now - terakhir >= WA.JEDA_ULANG_MENIT * 60000;
  // MENGIRIM yang macet (eksekusi terhenti di tengah jalan) dicoba lagi setelah 15 menit.
  if (r.status === 'MENGIRIM') return now - terakhir >= 15 * 60000;
  return false;
}

/**
 * Kirim antrean: klaim baris di dalam kunci, kirim di luar kunci (agar pengguna lain tidak tertahan),
 * lalu catat hasilnya di dalam kunci. opts.ids = kirim pesan tertentu saja (dipicu admin).
 */
function waProsesAntrean_(opts) {
  opts = opts || {};
  var set = pengaturanSemua_();
  var now = Date.now();
  var klaim = waDalamKunci_(function () {
    var rows = dbFilter_('PesanWA', function (r) {
      if (opts.ids) return opts.ids.indexOf(r.id) >= 0 && ['ANTRE', 'GAGAL', 'MENGIRIM'].indexOf(r.status) >= 0;
      return waSiapKirim_(r, now);
    }).slice(0, opts.batas || WA.MAKS_PER_JALAN);
    var waktu = sekarangIso_();
    dbUbahBanyak_('PesanWA', rows.map(function (r) { return { id: r.id, status: 'MENGIRIM', dikirim: waktu }; }));
    return rows;
  });
  var hasil = klaim.map(function (r, i) {
    if (i > 0) Utilities.sleep(WA.JEDA_KIRIM_MS);
    return { r: r, h: waKirimKe_(r.tujuan, r.pesan, set.wa) };
  });
  if (hasil.length) {
    waDalamKunci_(function () {
      var waktu = sekarangIso_();
      dbUbahBanyak_(
        'PesanWA',
        hasil.map(function (x) {
          return {
            id: x.r.id,
            status: x.h.ok ? 'TERKIRIM' : 'GAGAL',
            dikirim: waktu,
            percobaan: (x.r.percobaan || 0) + 1,
            respons: (x.h.ok ? x.h.respons : x.h.alasan + (x.h.respons ? ' | ' + x.h.respons : '')).slice(0, 1000),
          };
        }),
      );
    });
  }
  return {
    terkirim: hasil.filter(function (x) { return x.h.ok; }).length,
    gagal: hasil.filter(function (x) { return !x.h.ok; }).length,
    rincian: hasil.map(function (x) { return { id: x.r.id, ok: x.h.ok, alasan: x.h.alasan }; }),
  };
}

/** Satu putaran otomasi WhatsApp. now dapat diisi untuk pengujian. */
function jalankanWhatsApp_(user, now) {
  var set = pengaturanSemua_();
  var dibuat = [];
  if (set.wa.aktif) {
    dibuat = waDalamKunci_(function () { return waBuatPengingat_(set, now); });
  }
  var kirim = waProsesAntrean_({});
  PropertiesService.getScriptProperties().setProperty(WA.PROP_TERAKHIR, sekarangIso_());
  if (dibuat.length || kirim.terkirim || kirim.gagal || user) {
    waDalamKunci_(function () {
      catatLog_(user || null, 'WA_OTOMASI', { pengingatDibuat: dibuat.length, terkirim: kirim.terkirim, gagal: kirim.gagal });
    });
  }
  return { pengingatDibuat: dibuat.length, terkirim: kirim.terkirim, gagal: kirim.gagal, rincian: kirim.rincian };
}

/** Dipanggil pemicu waktu setiap 10 menit. */
function otomasiWhatsApp() {
  dbReset_();
  try {
    return jalankanWhatsApp_(null);
  } finally {
    dbReset_();
  }
}

/** Hapus riwayat pesan lama (dipanggil pemeliharaan harian, di dalam kunci). */
function waPangkasRiwayat_() {
  var batas = Date.now() - WA.HARI_SIMPAN_RIWAYAT * 86400000;
  return dbHapusBanyak_(
    'PesanWA',
    dbFilter_('PesanWA', function (r) { return r.status !== 'ANTRE' && r.dibuat && new Date(r.dibuat).getTime() < batas; }).map(function (r) { return r.id; }),
  );
}

function waPemicuAktif_() {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === WA.PEMICU; });
  } catch (e) {
    return false;
  }
}

function waAturPemicu_(aktif) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === WA.PEMICU) ScriptApp.deleteTrigger(t);
  });
  if (aktif) ScriptApp.newTrigger(WA.PEMICU).timeBased().everyMinutes(WA.MENIT_PEMICU).create();
}

// ---------------------------------------------------------------------------
// Aksi admin
// ---------------------------------------------------------------------------

function adminWa_() {
  var set = pengaturanSemua_();
  var token = waToken_();
  var peta = petaData_();
  var jumlah = jumlahSiswaPerKelas_();
  var semua = dbSemua_('PesanWA');
  var seminggu = Date.now() - 7 * 86400000;
  return {
    pengaturan: set.wa,
    templatBawaan: WA_TEMPLAT_DEFAULT,
    penanda: WA_PENANDA,
    tokenTerpasang: !!token,
    tokenAkhir: token ? token.slice(-4) : '',
    pemicuAktif: waPemicuAktif_(),
    terakhir: PropertiesService.getScriptProperties().getProperty(WA.PROP_TERAKHIR) || '',
    kelas: dbSemua_('Kelas')
      .sort(function (a, b) { return a.nama.localeCompare(b.nama); })
      .map(function (k) { return { id: k.id, nama: k.nama, aktif: k.aktif, waGrup: k.waGrup || '', waDijeda: !!k.waDijeda, jumlahSiswa: jumlah[k.id] || 0 }; }),
    ringkasan: {
      antre: semua.filter(function (r) { return r.status === 'ANTRE' || r.status === 'MENGIRIM'; }).length,
      gagal: semua.filter(function (r) { return r.status === 'GAGAL'; }).length,
      terkirim7: semua.filter(function (r) { return r.status === 'TERKIRIM' && r.dikirim && new Date(r.dikirim).getTime() >= seminggu; }).length,
    },
    pesan: semua
      .sort(function (a, b) { return String(b.dibuat).localeCompare(String(a.dibuat)); })
      .slice(0, 150)
      .map(function (r) { return Object.assign(r, { kelasNama: r.jenis === 'PTS' ? 'Pribadi (PTS)' : namaDari_(peta.kelas, r.kelasId) }); }),
  };
}

function adminWaSimpan_(ctx) {
  var p = ctx.payload;
  var penyedia = vPilihan_(p.penyedia || 'FONNTE', ['FONNTE', 'KUSTOM'], 'Penyedia');
  var url = vTeks_(p.urlKustom, 'Alamat webhook', { maks: 500 });
  if (penyedia === 'KUSTOM' && !/^https:\/\//i.test(url)) gagal_('Alamat webhook kustom harus diawali https://');
  var props = PropertiesService.getScriptProperties();
  var tokenBaru = vTeks_(p.token, 'Token', { maks: 500 });
  if (vBool_(p.hapusToken)) props.deleteProperty(WA.PROP_TOKEN);
  else if (tokenBaru) props.setProperty(WA.PROP_TOKEN, tokenBaru);
  var aktif = vBool_(p.aktif);
  if (aktif && penyedia === 'FONNTE' && !waToken_()) gagal_('Isi token Fonnte sebelum mengaktifkan pengingat otomatis.');
  var templat = function (v, label) {
    var s = vTeks_(v, label, { maks: 3000 });
    return s.replace(/\r\n/g, '\n');
  };
  pengaturanSimpan_({
    waAktif: aktif ? 'TRUE' : 'FALSE',
    waPenyedia: penyedia,
    waUrlKustom: url,
    waH1Aktif: vBool_(p.h1Aktif) ? 'TRUE' : 'FALSE',
    waH1Jam: vJam_(p.h1Jam || '19:00', 'Jam pengingat H-1', true),
    waHariHAktif: vBool_(p.hariHAktif) ? 'TRUE' : 'FALSE',
    waHariHMenit: vAngka_(p.hariHMenit, 'Menit sebelum mulai', { wajib: true, bulat: true, min: 15, maks: 720 }),
    waKabarPerubahan: vBool_(p.kabarPerubahan) ? 'TRUE' : 'FALSE',
    waTemplateH1: templat(p.templatH1, 'Templat H-1'),
    waTemplateHariH: templat(p.templatHariH, 'Templat hari-H'),
    waTemplatePerubahan: templat(p.templatPerubahan, 'Templat perubahan'),
  });
  waAturPemicu_(aktif);
  catatLog_(ctx.user, 'WA_PENGATURAN', { aktif: aktif, penyedia: penyedia });
  return adminWa_();
}

function adminWaKelas_(ctx) {
  var p = ctx.payload;
  var k = dbCari_('Kelas', p.kelasId);
  if (!k) gagal_('Kelas tidak ditemukan.');
  var mentah = vTeks_(p.waGrup, 'ID grup WhatsApp', { maks: 120 });
  var tujuan = logicNormalWaTujuan_(mentah);
  if (mentah && !tujuan) gagal_('ID grup WhatsApp tidak valid. Contoh: 120363012345678901@g.us');
  dbUbah_('Kelas', k.id, { waGrup: tujuan, waDijeda: vBool_(p.waDijeda) });
  catatLog_(ctx.user, 'WA_KELAS', k.nama + ': ' + (tujuan || '(kosong)') + (vBool_(p.waDijeda) ? ' (dijeda)' : ''));
  return { waGrup: tujuan };
}

function adminWaGrup_(ctx) {
  if (pengaturanSemua_().wa.penyedia !== 'FONNTE') gagal_('Daftar grup hanya tersedia untuk penyedia Fonnte. Isi ID grup secara manual.');
  return waDaftarGrupFonnte_();
}

/** Uji kirim ke satu tujuan; tercatat di riwayat. */
function adminWaTes_(ctx) {
  var p = ctx.payload;
  var tujuan = logicNormalWaTujuan_(p.tujuan);
  if (!tujuan) gagal_('Isi nomor WhatsApp atau ID grup tujuan yang valid.');
  var set = pengaturanSemua_();
  var pesan = vTeks_(p.pesan, 'Pesan', { maks: 3000 }) || '✅ Uji coba pengingat jadwal dari ' + set.namaLembaga + '. Jika pesan ini masuk, koneksi WhatsApp sudah benar.';
  var h = waKirimKe_(tujuan, pesan, set.wa);
  waDalamKunci_(function () {
    var waktu = sekarangIso_();
    waAntre_({ jenis: 'TES', kelasId: vTeks_(p.kelasId, 'Kelas', { maks: 40 }), tujuan: tujuan, pesan: pesan, status: h.ok ? 'TERKIRIM' : 'GAGAL', dikirim: waktu, percobaan: 1, respons: (h.ok ? h.respons : h.alasan).slice(0, 1000), oleh: ctx.user.nama });
    catatLog_(ctx.user, 'WA_TES', tujuan + ': ' + (h.ok ? 'terkirim' : h.alasan));
  });
  return h;
}

/** Pratinjau pesan: pengingat untuk pertemuan tertentu, atau templat dengan contoh pertemuan. */
function adminWaPratinjau_(ctx) {
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var jenis = vPilihan_(p.jenis || 'H1', ['H1', 'HARI_H', 'PERUBAHAN'], 'Jenis pesan');
  if (p.templat !== undefined) {
    var k = 'templat' + { H1: 'H1', HARI_H: 'HariH', PERUBAHAN: 'Perubahan' }[jenis];
    set.wa[k] = vTeks_(p.templat, 'Templat', { maks: 3000 });
  }
  var peta = petaData_();
  var m = p.pertemuanId ? dbCari_('Pertemuan', p.pertemuanId) : null;
  if (p.pertemuanId && !m) gagal_('Pertemuan tidak ditemukan.');
  if (!m) {
    var hari = hariIni_();
    m = dbFilter_('Pertemuan', function (x) { return x.tanggal >= hari && x.status === 'TERJADWAL'; }).sort(urutPertemuan_)[0];
  }
  if (!m) {
    m = { id: 'contoh', kelasId: '', tanggal: logicAddDays_(hariIni_(), 1), mulai: '15:30', selesai: '17:00', mapel: 'Matematika', ruangId: '', trainerId: '', catatan: '' };
    peta.kelas[''] = { nama: 'Kelas Contoh' };
  }
  var semuaHari = jenis === 'H1' && m.id !== 'contoh'
    ? dbFilter_('Pertemuan', function (x) { return x.kelasId === m.kelasId && x.tanggal === m.tanggal && x.status === 'TERJADWAL'; })
    : [m];
  if (!semuaHari.length) semuaHari = [m];
  var pesan = jenis === 'PERUBAHAN'
    ? waPesanPerubahan_('UBAH', m, Object.assign({}, m, { mulai: m.mulai === '16:00' ? '16:30' : '16:00' }), set, peta)
    : waPesanPengingat_(jenis, semuaHari, set, peta);
  var kelas = peta.kelas[m.kelasId];
  return { pesan: pesan, tujuan: kelas && kelas.waGrup ? kelas.waGrup : '', kelasNama: kelas ? kelas.nama : '' };
}

/**
 * Kirim sekarang:
 *  - {pertemuanId, jenis: 'H1'|'HARI_H', pesan?} pengingat satu pertemuan ke grup kelasnya
 *  - {kelasIds: [...], pesan} pengumuman bebas ke grup beberapa kelas
 */
function adminWaKirim_(ctx) {
  var p = ctx.payload;
  var set = pengaturanSemua_();
  var ids = waDalamKunci_(function () {
    var peta = petaData_();
    if (p.pertemuanId) {
      var m = dbCari_('Pertemuan', p.pertemuanId);
      if (!m) gagal_('Pertemuan tidak ditemukan.');
      var k = peta.kelas[m.kelasId];
      if (!k || !k.waGrup) gagal_('Kelas ' + (k ? k.nama : '') + ' belum memiliki ID grup WhatsApp. Atur di menu WhatsApp.');
      var jenis = vPilihan_(p.jenis || 'H1', ['H1', 'HARI_H'], 'Jenis pengingat');
      var pesan = vTeks_(p.pesan, 'Pesan', { maks: 3000 }) || waPesanPengingat_(jenis, [m], set, peta);
      var id = waAntre_({ jenis: 'MANUAL', kelasId: k.id, pertemuanId: m.id, tujuan: k.waGrup, pesan: pesan, oleh: ctx.user.nama }).id;
      catatLog_(ctx.user, 'WA_KIRIM', k.nama + ' — pengingat ' + m.tanggal + ' ' + m.mulai);
      return [id];
    }
    var teks = vTeks_(p.pesan, 'Pesan', { wajib: true, maks: 3000 });
    var kelas = unik_(p.kelasIds || []).map(function (id) { return peta.kelas[id]; }).filter(Boolean);
    if (!kelas.length) gagal_('Pilih minimal satu kelas.');
    var tanpaGrup = kelas.filter(function (k) { return !k.waGrup; });
    if (tanpaGrup.length) gagal_('Kelas berikut belum memiliki ID grup: ' + tanpaGrup.map(function (k) { return k.nama; }).join(', ') + '.');
    var rows = waAntreBanyak_(kelas.map(function (k) {
      return { jenis: 'MANUAL', kelasId: k.id, tujuan: k.waGrup, pesan: logicIsiTemplat_(teks, { lembaga: set.namaLembaga, kelas: k.nama }), oleh: ctx.user.nama };
    }));
    catatLog_(ctx.user, 'WA_KIRIM', kelas.map(function (k) { return k.nama; }).join(', '));
    return rows.map(function (r) { return r.id; });
  });
  return waProsesAntrean_({ ids: ids });
}

/** Kirim (ulang) pesan tertentu sekarang. */
function adminWaProses_(ctx) {
  var ids = (ctx.payload.ids || []).map(String).slice(0, 50);
  if (!ids.length) gagal_('Tidak ada pesan yang dipilih.');
  waDalamKunci_(function () {
    dbUbahBanyak_(
      'PesanWA',
      dbFilter_('PesanWA', function (r) { return ids.indexOf(r.id) >= 0 && (r.status === 'BATAL' || r.status === 'GAGAL'); }).map(function (r) {
        return { id: r.id, status: 'ANTRE', percobaan: 0 };
      }),
    );
  });
  return waProsesAntrean_({ ids: ids });
}

function adminWaBatal_(ctx) {
  var r = dbCari_('PesanWA', ctx.payload.id);
  if (!r) gagal_('Pesan tidak ditemukan.');
  if (r.status === 'TERKIRIM') gagal_('Pesan sudah terkirim.');
  dbUbah_('PesanWA', r.id, { status: 'BATAL' });
  catatLog_(ctx.user, 'WA_BATAL', r.jenis + ' ' + r.tujuan);
  return true;
}

function adminWaJalankan_(ctx) {
  return jalankanWhatsApp_(ctx.user);
}
