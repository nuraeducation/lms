/**
 * Logika inti yang murni (tanpa layanan Google), sehingga dapat diuji di luar Apps Script.
 * - Utilitas tanggal & jam (format "YYYY-MM-DD" dan "HH:MM")
 * - Pembuatan pertemuan dari pola jadwal mingguan
 * - Rotasi ruang tanpa bentrok
 * - Deteksi konflik jadwal
 * - Penilaian kuis & statistik evaluasi
 */

// ---------------------------------------------------------------------------
// Tanggal & jam
// ---------------------------------------------------------------------------

var HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
var DAY_MS = 24 * 60 * 60 * 1000;

function logicIsDate_(s) {
  // 30 Februari digulirkan Date menjadi 2 Maret, jadi hasilnya dicocokkan lagi dengan teksnya.
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && logicMsToDate_(logicDateMs_(s)) === s;
}

function logicIsTime_(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function logicDateMs_(s) {
  var p = s.split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function logicMsToDate_(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 1 = Senin ... 7 = Minggu */
function logicWeekday_(dateStr) {
  var d = new Date(logicDateMs_(dateStr)).getUTCDay();
  return d === 0 ? 7 : d;
}

function logicAddDays_(dateStr, n) {
  return logicMsToDate_(logicDateMs_(dateStr) + n * DAY_MS);
}

function logicMondayOf_(dateStr) {
  return logicAddDays_(dateStr, 1 - logicWeekday_(dateStr));
}

/** Nomor minggu yang stabil (dihitung dari Senin, 1 Januari 2024) untuk keperluan rotasi. */
function logicWeekIndex_(dateStr) {
  return Math.floor((logicDateMs_(logicMondayOf_(dateStr)) - logicDateMs_('2024-01-01')) / (7 * DAY_MS));
}

function logicTimeToMin_(t) {
  var p = String(t).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

function logicOverlaps_(a, b) {
  return (
    a.tanggal === b.tanggal &&
    logicTimeToMin_(a.mulai) < logicTimeToMin_(b.selesai) &&
    logicTimeToMin_(b.mulai) < logicTimeToMin_(a.selesai)
  );
}

function logicDateRange_(startDate, endDate) {
  var out = [];
  for (var d = startDate; d <= endDate; d = logicAddDays_(d, 1)) out.push(d);
  return out;
}

// ---------------------------------------------------------------------------
// Pembuatan jadwal & rotasi ruang
// ---------------------------------------------------------------------------

/**
 * Menyusun rencana perubahan tabel Pertemuan untuk rentang tanggal.
 *
 * @param {Object} p
 * @param {Array} p.slots     Pola mingguan: {id, kelasId, hari, mulai, selesai, mapel, trainerId, aktif}.
 *                            Pola tanpa mapel pada kelas yang punya rotasiMapel mengikuti urutan mapel bergiliran.
 * @param {Array} p.classes   Kelas: {id, nama, jenjang, aktif, modeRuang: 'ROTASI'|'TETAP', ruangTetapId, jumlahSiswa,
 *                            rotasiMapel: [mapel...], mulaiRotasi: tanggal dalam pekan pertama rotasi}
 * @param {Array} p.pengampu  Trainer per mapel: {mapel, jenjang, trainerId}; dipakai bila pola tidak menentukan trainer
 * @param {Array} p.rooms     Ruang: {id, nama, kapasitas, aktif, urutan}
 * @param {Array} p.existing  Pertemuan yang sudah ada
 * @param {string} p.startDate, p.endDate  Rentang (YYYY-MM-DD), inklusif
 * @param {string} p.rotationUnit 'MINGGUAN' (ganti ruang tiap minggu) | 'PERTEMUAN' (tiap pertemuan)
 * @param {boolean} p.reassign Rotasi ulang ruang untuk pertemuan otomatis yang belum dikunci
 * @param {Object} [p.covered] {kelasId: [[dari, sampai], ...]}: masa yang jadwalnya berasal dari file unggahan;
 *                            pola mingguan kelas itu tidak dipakai pada masa tersebut
 * @returns {{create: Array, update: Array, remove: Array, unassigned: Array}}
 */
function logicPlanSchedule_(p) {
  var classes = (p.classes || []).filter(function (c) { return c.aktif !== false; });
  var classById = {};
  classes.forEach(function (c) { classById[c.id] = c; });
  var sortedClasses = classes.slice().sort(function (a, b) {
    return String(a.nama).localeCompare(String(b.nama)) || String(a.id).localeCompare(String(b.id));
  });
  var classIndex = {};
  sortedClasses.forEach(function (c, i) { classIndex[c.id] = i; });

  var slots = (p.slots || []).filter(function (s) {
    return s.aktif !== false && classById[s.kelasId] && logicIsTime_(s.mulai) && logicIsTime_(s.selesai);
  });
  var slotById = {};
  slots.forEach(function (s) { slotById[s.id] = s; });

  // Urutan slot dalam seminggu per kelas (untuk rotasi per pertemuan & rotasi mapel).
  var slotOrdinal = {};
  var slotsPerClass = {};
  var rotRank = {};
  var rotPerClass = {};
  sortedClasses.forEach(function (c) {
    var own = slots
      .filter(function (s) { return s.kelasId === c.id; })
      .sort(function (a, b) { return a.hari - b.hari || logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai); });
    slotsPerClass[c.id] = own.length;
    own.forEach(function (s, i) { slotOrdinal[s.id] = i; });
    var bergilir = (c.rotasiMapel || []).length ? own.filter(function (s) { return !s.mapel; }) : [];
    rotPerClass[c.id] = bergilir.length;
    bergilir.forEach(function (s, i) { rotRank[s.id] = i; });
  });

  /** Mapel & trainer sebuah slot pada tanggal tertentu (rotasi mapel + pengampu). */
  var rencanaSlot = function (s, date) {
    var c = classById[s.kelasId] || {};
    var mapel = s.mapel || '';
    if (!mapel && rotRank[s.id] !== undefined) {
      var urutan = c.rotasiMapel;
      var dasar = logicIsDate_(c.mulaiRotasi) ? logicWeekIndex_(c.mulaiRotasi) : 0;
      var ke = (logicWeekIndex_(date) - dasar) * rotPerClass[c.id] + rotRank[s.id];
      mapel = urutan[((ke % urutan.length) + urutan.length) % urutan.length];
    }
    return { mapel: mapel, trainerId: s.trainerId || logicCariPengampu_(p.pengampu, mapel, c.jenjang) };
  };

  var inRange = function (m) { return m.tanggal >= p.startDate && m.tanggal <= p.endDate; };
  var tercakup = function (kelasId, tanggal) {
    return ((p.covered && p.covered[kelasId]) || []).some(function (x) { return tanggal >= x[0] && tanggal <= x[1]; });
  };
  var existing = (p.existing || []).slice();
  var create = [];
  var update = [];
  var remove = [];

  // 1) Sinkronkan pertemuan otomatis yang sudah ada dengan pola terbarunya.
  existing.forEach(function (m) {
    if (!inRange(m) || m.terkunci || m.sumber !== 'OTOMATIS' || !m.slotId) return;
    var s = slotById[m.slotId];
    if (!s || s.hari !== logicWeekday_(m.tanggal) || tercakup(m.kelasId, m.tanggal)) {
      remove.push(m);
      return;
    }
    var r = rencanaSlot(s, m.tanggal);
    if (m.mulai !== s.mulai || m.selesai !== s.selesai || (m.mapel || '') !== r.mapel || (m.trainerId || '') !== r.trainerId) {
      update.push({ id: m.id, mulai: s.mulai, selesai: s.selesai, mapel: r.mapel, trainerId: r.trainerId });
    }
  });
  var removed = {};
  remove.forEach(function (m) { removed[m.id] = true; });
  existing = existing.filter(function (m) { return !removed[m.id]; });
  var updatedFields = {};
  update.forEach(function (u) { updatedFields[u.id] = u; });
  existing = existing.map(function (m) {
    return updatedFields[m.id] ? Object.assign({}, m, updatedFields[m.id]) : m;
  });

  // 2) Buat pertemuan baru dari pola mingguan.
  var have = {};
  existing.forEach(function (m) { if (m.slotId) have[m.slotId + '|' + m.tanggal] = true; });
  logicDateRange_(p.startDate, p.endDate).forEach(function (date) {
    var wd = logicWeekday_(date);
    slots.forEach(function (s) {
      if (s.hari !== wd || have[s.id + '|' + date] || tercakup(s.kelasId, date)) return;
      var r = rencanaSlot(s, date);
      create.push({
        slotId: s.id,
        kelasId: s.kelasId,
        tanggal: date,
        mulai: s.mulai,
        selesai: s.selesai,
        mapel: r.mapel,
        trainerId: r.trainerId,
        ruangId: '',
        status: 'TERJADWAL',
        sumber: 'OTOMATIS',
        terkunci: false,
        catatan: '',
      });
    });
  });

  // 3) Tentukan pertemuan yang perlu diberi ruang.
  var needsRoom = create.slice();
  var occupying = [];
  existing.forEach(function (m) {
    if (m.status === 'BATAL') return;
    var reassignable = p.reassign && inRange(m) && !m.terkunci && m.sumber === 'OTOMATIS' && m.status !== 'SELESAI';
    var lostRoom = inRange(m) && !m.terkunci && !m.ruangId && m.status !== 'SELESAI';
    if (reassignable || lostRoom) needsRoom.push(m);
    else occupying.push(m);
  });

  var rooms = (p.rooms || [])
    .filter(function (r) { return r.aktif !== false; })
    .sort(function (a, b) { return (Number(a.urutan) || 0) - (Number(b.urutan) || 0) || String(a.nama).localeCompare(String(b.nama)); });

  var assignments = logicAssignRooms_({
    meetings: needsRoom,
    occupying: occupying,
    rooms: rooms,
    classById: classById,
    classIndex: classIndex,
    slotOrdinal: slotOrdinal,
    slotsPerClass: slotsPerClass,
    rotationUnit: p.rotationUnit || 'MINGGUAN',
  });

  var unassigned = [];
  needsRoom.forEach(function (m) {
    var roomId = assignments.get(m);
    var status = roomId ? (m.status === 'KONFLIK' ? 'TERJADWAL' : m.status) : 'KONFLIK';
    if (!roomId) unassigned.push(m);
    if (m.id) {
      if (m.ruangId !== (roomId || '') || m.status !== status) {
        var u = updatedFields[m.id];
        if (u) {
          u.ruangId = roomId || '';
          u.status = status;
        } else {
          update.push({ id: m.id, ruangId: roomId || '', status: status });
        }
      }
    } else {
      m.ruangId = roomId || '';
      m.status = status;
    }
  });

  return { create: create, update: update, remove: remove, unassigned: unassigned };
}

function logicNormTeks_(s) {
  return String(s === null || s === undefined ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
}
/** "Kelas XII", "kelas xii", dan "XII" dianggap jenjang yang sama. */
function logicNormJenjang_(s) {
  return logicNormTeks_(s).replace(/^kelas\s+/, '');
}

/**
 * Trainer pengampu untuk mapel & jenjang kelas. Pengampu khusus jenjang didahulukan,
 * lalu pengampu untuk semua jenjang (jenjang kosong). '' bila tidak ada.
 */
function logicCariPengampu_(daftar, mapel, jenjang) {
  var m = logicNormTeks_(mapel);
  if (!m) return '';
  var j = logicNormJenjang_(jenjang);
  var cocok = (daftar || []).filter(function (x) { return x.trainerId && logicNormTeks_(x.mapel) === m; });
  var persis = cocok.filter(function (x) { return logicNormJenjang_(x.jenjang) && logicNormJenjang_(x.jenjang) === j; })[0];
  var umum = cocok.filter(function (x) { return !logicNormJenjang_(x.jenjang); })[0];
  return (persis || umum || {}).trainerId || '';
}

/**
 * Mapel yang diajar trainer di jenjang itu menurut daftar pengampu ('' bila lebih dari satu kemungkinan).
 * Dipakai bila file jadwal hanya memuat nama trainer.
 */
function logicMapelTrainer_(daftar, trainerId, jenjang) {
  var j = logicNormJenjang_(jenjang);
  var milik = (daftar || []).filter(function (x) { return trainerId && x.trainerId === trainerId && logicNormTeks_(x.mapel); });
  var pilih = milik.filter(function (x) { return j && logicNormJenjang_(x.jenjang) === j; });
  if (!pilih.length) pilih = milik.filter(function (x) { return !logicNormJenjang_(x.jenjang); });
  if (!pilih.length) pilih = milik;
  var beda = pilih.some(function (x) { return logicNormTeks_(x.mapel) !== logicNormTeks_(pilih[0].mapel); });
  return pilih.length && !beda ? pilih[0].mapel : '';
}

/**
 * Pratinjau rotasi mapel: mapel tiap pertemuan untuk beberapa pekan pertama.
 * @returns {Array<Array<string>>} [pekan][pertemuan] -> mapel
 */
function logicPratinjauRotasi_(urutan, perPekan, jumlahPekan) {
  var out = [];
  if (!urutan || !urutan.length || !perPekan) return out;
  for (var w = 0; w < jumlahPekan; w++) {
    var pekan = [];
    for (var i = 0; i < perPekan; i++) pekan.push(urutan[(w * perPekan + i) % urutan.length]);
    out.push(pekan);
  }
  return out;
}

/**
 * Memilih ruang untuk setiap pertemuan secara bergiliran.
 * Ruang utama dipakai lebih dulu. Ruang cadangan (r.cadangan) baru ikut digilir bila jumlah kelas
 * yang belajar bersamaan melebihi jumlah ruang utama (mis. 3 ruang utama + 1 cadangan untuk 4 kelas).
 * Di dalam kelompok itu, ruang ke-(minggu + urutanKelas) mod jumlahRuang dicoba lebih dulu, lalu ruang
 * berikutnya sampai ditemukan ruang yang kosong pada jam tersebut dan cukup kapasitasnya.
 * @returns {Map} pertemuan -> ruangId ('' bila tidak ada ruang tersedia)
 */
function logicAssignRooms_(p) {
  var result = new Map();
  // Jumlah pertemuan yang berlangsung bersamaan dengan m (termasuk m sendiri).
  var perTanggal = {};
  p.meetings.concat(p.occupying).forEach(function (x) {
    if (x.status === 'BATAL') return;
    (perTanggal[x.tanggal] = perTanggal[x.tanggal] || []).push(x);
  });
  var bersamaan = function (m) {
    return (perTanggal[m.tanggal] || []).filter(function (o) { return o !== m && logicOverlaps_(o, m); }).length + 1;
  };
  var busy = {}; // ruangId|tanggal -> [pertemuan]
  var markBusy = function (roomId, m) {
    var key = roomId + '|' + m.tanggal;
    (busy[key] = busy[key] || []).push(m);
  };
  var isFree = function (roomId, m) {
    return !(busy[roomId + '|' + m.tanggal] || []).some(function (o) { return logicOverlaps_(o, m); });
  };
  p.occupying.forEach(function (m) { if (m.ruangId) markBusy(m.ruangId, m); });

  var ordered = p.meetings.slice().sort(function (a, b) {
    return (
      a.tanggal.localeCompare(b.tanggal) ||
      logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai) ||
      (p.classIndex[a.kelasId] || 0) - (p.classIndex[b.kelasId] || 0)
    );
  });

  ordered.forEach(function (m) {
    var cls = p.classById[m.kelasId] || {};
    var size = Number(cls.jumlahSiswa) || 0;
    var eligible = p.rooms.filter(function (r) { return !Number(r.kapasitas) || Number(r.kapasitas) >= size; });
    if (eligible.length === 0) eligible = p.rooms.slice();
    var utama = eligible.filter(function (r) { return !r.cadangan; });
    var cadangan = eligible.filter(function (r) { return r.cadangan; });
    var k = bersamaan(m);
    var giliran = k <= utama.length ? utama : utama.concat(cadangan.slice(0, k - utama.length));
    if (!giliran.length) giliran = cadangan.slice();
    var sisa = eligible.filter(function (r) { return giliran.indexOf(r) < 0; });
    var n = giliran.length;
    var chosen = '';
    if (n > 0) {
      var offset;
      if (p.rotationUnit === 'PERTEMUAN' && m.slotId && p.slotOrdinal[m.slotId] !== undefined) {
        offset = logicWeekIndex_(m.tanggal) * (p.slotsPerClass[m.kelasId] || 1) + p.slotOrdinal[m.slotId];
      } else {
        offset = logicWeekIndex_(m.tanggal);
      }
      offset = (((offset + (p.classIndex[m.kelasId] || 0)) % n) + n) % n;
      var order = giliran.slice(offset).concat(giliran.slice(0, offset), sisa);
      if (cls.modeRuang === 'TETAP' && cls.ruangTetapId) {
        var fixed = p.rooms.filter(function (r) { return r.id === cls.ruangTetapId; });
        order = fixed.concat(order.filter(function (r) { return r.id !== cls.ruangTetapId; }));
      }
      for (var i = 0; i < order.length; i++) {
        if (isFree(order[i].id, m)) {
          chosen = order[i].id;
          break;
        }
      }
    }
    if (chosen) markBusy(chosen, m);
    result.set(m, chosen);
  });
  return result;
}

/**
 * Pasangkan setiap baris dengan satu kolom yang berbeda sehingga jumlah biayanya paling kecil (algoritma Hungaria).
 * biaya[baris][kolom]; kolomnya paling sedikit sebanyak baris. → kolom tiap baris
 */
function logicPasangkan_(biaya) {
  var n = biaya.length;
  var m = n ? biaya[0].length : 0;
  var u = [];
  var v = [];
  var milik = []; // kolom → baris (mulai dari 1; 0 = belum dipakai)
  var asal = [];
  var i;
  var j;
  for (i = 0; i <= n; i++) u[i] = 0;
  for (j = 0; j <= m; j++) { v[j] = 0; milik[j] = 0; asal[j] = 0; }
  for (i = 1; i <= n; i++) {
    var kecil = [];
    var sudah = [];
    for (j = 0; j <= m; j++) { kecil[j] = Infinity; sudah[j] = false; }
    var kini = 0;
    milik[0] = i;
    do {
      sudah[kini] = true;
      var b = milik[kini];
      var selisih = Infinity;
      var lanjut = 0;
      for (j = 1; j <= m; j++) {
        if (sudah[j]) continue;
        var x = biaya[b - 1][j - 1] - u[b] - v[j];
        if (x < kecil[j]) { kecil[j] = x; asal[j] = kini; }
        if (kecil[j] < selisih) { selisih = kecil[j]; lanjut = j; }
      }
      for (j = 0; j <= m; j++) {
        if (sudah[j]) { u[milik[j]] += selisih; v[j] -= selisih; } else kecil[j] -= selisih;
      }
      kini = lanjut;
    } while (milik[kini]);
    while (kini) { milik[kini] = milik[asal[kini]]; kini = asal[kini]; }
  }
  var out = [];
  for (j = 1; j <= m; j++) if (milik[j]) out[milik[j] - 1] = j - 1;
  return out;
}

/**
 * Bagi ruang untuk jadwal satu masa (jadwal dari file) sehingga setiap kelas berpindah ruang secara merata.
 * Aturannya, mulai dari yang terpenting:
 *   1. satu ruang hanya untuk satu kelas pada jam yang sama, dan semua kelas kebagian ruang;
 *   2. ruang cadangan hanya dipakai bila ruang utama habis pada jam itu (mis. kelas ke-4 dalam semalam);
 *   3. setiap kelas memakai setiap ruang sama seringnya, dan ruang cadangan tidak jatuh ke kelas yang itu-itu saja
 *      (termasuk pada masa sebelumnya);
 *   4. ruangnya tidak sama dua kali berturut-turut, kecuali dua sesi yang menyambung di hari yang sama;
 *   5. selebihnya mengikuti urutan ruang.
 * p = {meetings: yang perlu ruang, occupying: pertemuan lain yang ruangnya tetap (termasuk milik kelas yang sama),
 *      riwayat: pertemuan sebelum masa ini, rooms: terurut, classById: {id: {nama, jumlahSiswa, modeRuang, ruangTetapId}}}
 * @returns {Map} pertemuan -> ruangId ('' bila tidak ada ruang tersedia)
 */
function logicBagiRuang_(p) {
  var B = { TERPAKAI: 1e15, TANPA: 1e13, BUKAN_TETAP: 1e11, CADANGAN: 1e9, PINDAH: 1e7, SERING: 1e4, PERNAH: 400, BERTURUT: 100 };
  var hasil = new Map();
  var ruangDari = function (m) { return hasil.has(m) ? hasil.get(m) : m.ruangId || ''; };
  var urutWaktu = function (a, b) { return a.tanggal.localeCompare(b.tanggal) || logicTimeToMin_(a.mulai) - logicTimeToMin_(b.mulai); };
  var menyambung = function (a, b) {
    return a.tanggal === b.tanggal && Math.max(logicTimeToMin_(a.mulai), logicTimeToMin_(b.mulai)) - Math.min(logicTimeToMin_(a.selesai), logicTimeToMin_(b.selesai)) <= 30;
  };
  var utama = {}; // ruang utama → urutannya
  var nUtama = 0;
  p.rooms.forEach(function (r) { if (!r.cadangan) utama[r.id] = nUtama++; });

  var kelas = {}; // {deret: pertemuannya berurutan, pakai: {ruang: berapa kali pada masa ini}, pernah: {ruang: … sebelumnya}, …}
  p.meetings.forEach(function (m) { kelas[m.kelasId] = kelas[m.kelasId] || { deret: [], pakai: {}, pernah: {} }; });
  Object.keys(kelas).sort(function (a, b) {
    return String((p.classById[a] || {}).nama || '').localeCompare(String((p.classById[b] || {}).nama || '')) || (a < b ? -1 : 1);
  }).forEach(function (id, i) {
    var k = p.classById[id] || {};
    var muat = p.rooms.filter(function (r) { return !Number(r.kapasitas) || Number(r.kapasitas) >= (Number(k.jumlahSiswa) || 0); });
    kelas[id].urut = i;
    kelas[id].boleh = {};
    (muat.length ? muat : p.rooms).forEach(function (r) { kelas[id].boleh[r.id] = true; });
    kelas[id].tetap = k.modeRuang === 'TETAP' && p.rooms.some(function (r) { return r.id === k.ruangTetapId; }) ? k.ruangTetapId : '';
  });
  var perHari = {}; // pertemuan yang memakai ruang, menurut tanggal
  var catat = function (m) { (perHari[m.tanggal] = perHari[m.tanggal] || []).push(m); };
  var terakhir = {};
  (p.riwayat || []).forEach(function (m) {
    var k = kelas[m.kelasId];
    if (!k || !m.ruangId || m.status === 'BATAL') return;
    k.pernah[m.ruangId] = (k.pernah[m.ruangId] || 0) + 1;
    if (!terakhir[m.kelasId] || urutWaktu(terakhir[m.kelasId], m) < 0) terakhir[m.kelasId] = m;
  });
  p.occupying.forEach(function (m) {
    if (!m.ruangId || m.status === 'BATAL') return;
    catat(m);
    var k = m.jenis === 'PTS' ? null : kelas[m.kelasId];
    if (!k) return;
    k.deret.push(m);
    k.pakai[m.ruangId] = (k.pakai[m.ruangId] || 0) + 1;
  });
  p.meetings.forEach(function (m) { catat(m); kelas[m.kelasId].deret.push(m); });
  var letak = new Map(); // pertemuan → urutannya di deret kelasnya
  Object.keys(kelas).forEach(function (id) {
    kelas[id].deret.sort(urutWaktu);
    if (terakhir[id]) kelas[id].deret.unshift(terakhir[id]);
    kelas[id].deret.forEach(function (m, i) { letak.set(m, i); });
  });

  /** Pertemuan lain yang memakai ruang itu pada jam yang sama. */
  var pemakai = function (m, ruangId) { return perHari[m.tanggal].filter(function (o) { return o !== m && ruangDari(o) === ruangId && logicOverlaps_(o, m); }); };
  var biaya = function (m, r) {
    var k = kelas[m.kelasId];
    if (pemakai(m, r.id).length) return B.TERPAKAI;
    if (k.tetap === r.id) return 0;
    if (!k.boleh[r.id]) return B.TERPAKAI;
    var n = (k.tetap ? B.BUKAN_TETAP : 0) + B.SERING * (2 * (k.pakai[r.id] || 0) + 1);
    var i = letak.get(m);
    [k.deret[i - 1], k.deret[i + 1]].forEach(function (x) {
      var lain = x ? ruangDari(x) : '';
      if (!lain) return;
      if (menyambung(x, m)) n += lain === r.id ? 0 : B.PINDAH;
      else if (lain === r.id) n += B.BERTURUT;
    });
    if (r.cadangan) return n + B.CADANGAN + B.PERNAH * Math.min(9, k.pernah[r.id] || 0);
    // Giliran: ruang utama sesudah yang terakhir dipakai; kelas yang baru mulai berangkat dari ruang yang berbeda-beda.
    var lalu = k.urut - 1;
    for (var j = i - 1; j >= 0; j--) {
      var u = utama[ruangDari(k.deret[j])];
      if (u !== undefined) { lalu = u; break; }
    }
    return n + Math.min(9, (((utama[r.id] - lalu - 1) % nUtama) + nUtama) % nUtama);
  };

  var bareng = {}; // pertemuan yang mulainya bersamaan
  p.meetings.forEach(function (m) { var w = m.tanggal + '|' + m.mulai; (bareng[w] = bareng[w] || []).push(m); });
  var waktu = Object.keys(bareng).sort();
  waktu.forEach(function (w) { bareng[w].sort(function (a, b) { return kelas[a.kelasId].urut - kelas[b.kelasId].urut; }); });
  var hitung = function (m, id, n) { if (id) kelas[m.kelasId].pakai[id] = (kelas[m.kelasId].pakai[id] || 0) + n; };
  /** Bagi ruang untuk satu waktu, dengan ruang di waktu lain seperti adanya. true bila hasilnya lebih baik dari yang sekarang. */
  var bagi = function (list) {
    var lama = list.map(function (m) { return hasil.get(m); });
    list.forEach(function (m, i) { hitung(m, lama[i], -1); hasil.set(m, ''); });
    var tabel = list.map(function (m) { return p.rooms.map(function (r) { return biaya(m, r); }).concat(list.map(function () { return B.TANPA; })); });
    var pilih = logicPasangkan_(tabel);
    var jumlah = function (kolom) { return kolom.reduce(function (a, k, i) { return a + tabel[i][k]; }, 0); };
    var kolomLama = lama.map(function (id) { var k = p.rooms.map(function (r) { return r.id; }).indexOf(id); return k < 0 ? p.rooms.length : k; });
    var baik = lama[0] === undefined || jumlah(pilih) < jumlah(kolomLama);
    list.forEach(function (m, i) {
      var id = baik ? (p.rooms[pilih[i]] || { id: '' }).id : lama[i];
      hasil.set(m, id);
      hitung(m, id, 1);
    });
    return baik;
  };

  var bebas = function (m) { // boleh ditukar sendirian
    var k = kelas[m.kelasId];
    var i = letak.get(m);
    return hasil.has(m) && !k.tetap && [k.deret[i - 1], k.deret[i + 1]].every(function (x) { return !x || !menyambung(x, m); });
  };
  /**
   * Kelas `awal` terlalu sering di ruang a dibanding b: satu pertemuannya pindah ke b. Bila b sedang dipakai kelas lain, kelas itu
   * ganti ke a, dan bila karena itu ia kelebihan a, giliran pertemuannya yang lain pindah ke b, dan seterusnya. Selisih kelas
   * lain tidak pernah bertambah. true bila ada rangkaian tukar yang tuntas.
   */
  var tukarBerantai = function (awal, a, b) {
    var tukar = function (m, y) {
      [[m, a, b], [y, b, a]].forEach(function (x) { if (x[0]) { hitung(x[0], x[1], -1); hasil.set(x[0], x[2]); hitung(x[0], x[2], 1); } });
    };
    var asal = {}; // kelas → [pertemuan yang pindah ke b, pertemuan kelas ini yang ganti ke a, kelas sebelumnya]
    asal[awal] = null;
    var antre = [awal];
    for (var q = 0; q < antre.length; q++) {
      var id = antre[q];
      var punya = kelas[id].boleh[b] ? kelas[id].deret.filter(function (m) { return hasil.get(m) === a && bebas(m); }) : [];
      for (var i = 0; i < punya.length; i++) {
        var lain = pemakai(punya[i], b);
        var y = lain[0];
        if (lain.length > 1 || (y && (!bebas(y) || !kelas[y.kelasId].boleh[a] || pemakai(y, a).length > 1 || asal[y.kelasId] !== undefined))) continue;
        if (y && (kelas[y.kelasId].pakai[b] || 0) <= (kelas[y.kelasId].pakai[a] || 0)) {
          asal[y.kelasId] = [punya[i], y, id];
          antre.push(y.kelasId);
          continue;
        }
        tukar(punya[i], y);
        for (var x = asal[id]; x; x = asal[x[2]]) tukar(x[0], x[1]);
        return true;
      }
    }
    return false;
  };
  var ratakan = function () {
    var ada = false;
    Object.keys(kelas).forEach(function (id) {
      Object.keys(utama).forEach(function (a) {
        Object.keys(utama).forEach(function (b) { if ((kelas[id].pakai[a] || 0) > (kelas[id].pakai[b] || 0) + 1 && tukarBerantai(id, a, b)) ada = true; });
      });
    });
    return ada;
  };

  waktu.forEach(function (w) { bagi(bareng[w]); });
  // Malam-malam awal dibagi tanpa mengetahui malam berikutnya: ulangi sampai tidak ada lagi yang dapat diratakan.
  for (var ke = 0, lagi = waktu.length > 1; lagi && ke < 24; ke++) lagi = waktu.filter(function (w) { return bagi(bareng[w]); }).length > 0 || ratakan();
  return hasil;
}

/**
 * Mendeteksi bentrok: ruang dipakai bersamaan, trainer mengajar bersamaan, kelas bentrok,
 * atau pertemuan tanpa ruang.
 */
function logicDetectConflicts_(meetings) {
  var list = meetings.filter(function (m) { return m.status !== 'BATAL'; });
  var conflicts = [];
  var byDate = {};
  list.forEach(function (m) { (byDate[m.tanggal] = byDate[m.tanggal] || []).push(m); });
  Object.keys(byDate).forEach(function (date) {
    var ms = byDate[date];
    for (var i = 0; i < ms.length; i++) {
      for (var j = i + 1; j < ms.length; j++) {
        var a = ms[i];
        var b = ms[j];
        if (!logicOverlaps_(a, b)) continue;
        if (a.ruangId && a.ruangId === b.ruangId) conflicts.push({ jenis: 'RUANG', ids: [a.id, b.id], tanggal: date });
        if (a.trainerId && a.trainerId === b.trainerId) conflicts.push({ jenis: 'TRAINER', ids: [a.id, b.id], tanggal: date });
        if (a.kelasId && a.kelasId === b.kelasId) conflicts.push({ jenis: 'KELAS', ids: [a.id, b.id], tanggal: date });
      }
    }
  });
  list.forEach(function (m) {
    if (!m.ruangId) conflicts.push({ jenis: 'TANPA_RUANG', ids: [m.id], tanggal: m.tanggal });
  });
  return conflicts;
}

// ---------------------------------------------------------------------------
// Penilaian evaluasi
// ---------------------------------------------------------------------------

/**
 * Normalisasi jawaban isian singkat agar perbedaan cara mengetik tidak dianggap salah: huruf besar/kecil, spasi, titik di akhir;
 * angka "3,5" = "3.50", "1.000" = "1000", "Rp 5.000,00" = "Rp5000", "2,5 cm" = "2.5cm"; "x = 5" = "x=5"; "H₂O" = "H2O"; "10³" = "10^3".
 */
function logicNormIsian_(s) {
  var t = logicRapiIsian_(s);
  var angka = logicAngkaIsian_(t);
  if (angka !== null) return angka;
  var m = /^(rp\.? ?)?([-+]?\d[\d.,]*)(?: ?([a-z°%].*))?$/.exec(t);
  angka = m && (m[1] || m[3]) ? logicAngkaIsian_(m[2]) : null;
  return angka === null ? t : (m[1] ? 'rp' : '') + angka + (m[3] || '').replace(/\b([kcdm]?m|s)\^(-?\d)/g, '$1$2');
}
function logicRapiIsian_(s) {
  return String(s === undefined || s === null ? '' : s).toLowerCase().replace(/[‐-―−]/g, '-')
    .replace(/<sup>([^<]*)<\/sup>/g, '^$1').replace(/<\/?(?:sub|b|i|u|em|strong)>/g, '')
    .replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, function (x) { return '^' + x.split('').map(function (c) { return '0123456789+-'.charAt('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'.indexOf(c)); }).join(''); })
    .replace(/[₀-₉]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); })
    .replace(/\s+/g, ' ').trim().replace(/[.]+$/, '').trim()
    .replace(/(\d) ?[x×] ?(?=\d)/g, '$1×').replace(/ ?([=+×÷*\/^<>≤≥≠:°%()[\]{}-]) ?/g, '$1');
}
/** "1.250,5" → "1250.5", "3,50" → "3.5"; bukan angka → null. */
function logicAngkaIsian_(t) {
  var r = t.replace(/\s/g, '');
  if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(r)) r = r.replace(/\./g, '').replace(',', '.'); // format Indonesia 1.250,5
  else if (/^[-+]?\d+([.,]\d+)?$/.test(r)) r = r.replace(',', '.');
  else return null;
  return String(Number(r));
}
/** Jawaban yang berupa daftar dibandingkan per isinya: "11, 13" = "11 dan 13" = "11;13"; "(2, 3)" = "(2,3)". Urutannya harus sama. */
function logicDaftarIsian_(s) {
  return logicRapiIsian_(s).split(/[\s,;&]+/).filter(function (x) { return x && x !== 'dan' && x !== 'and'; }).map(logicNormIsian_).join(' ');
}

function logicIsianBenar_(jawaban, diterima) {
  var a = logicNormIsian_(jawaban);
  if (!a) return false;
  var berdaftar = function (s) { return /[;&]|,\D|\D,|\s(?:dan|and)\s/i.test(String(s)); };
  return (diterima || []).some(function (k) {
    return logicNormIsian_(k) === a || ((berdaftar(k) || berdaftar(jawaban)) && logicDaftarIsian_(k) === logicDaftarIsian_(jawaban));
  });
}

/**
 * Apakah soal dianggap sudah dijawab (dipakai untuk hitungan "terjawab" & analisis butir).
 * Benar/Salah baru dihitung terjawab bila SEMUA pernyataannya diisi (sama dengan model CBT Try Out).
 */
function logicSudahDijawab_(q, a) {
  if (a === undefined || a === null || a === '') return false;
  if (q.tipe === 'PGK') return Array.isArray(a) && a.length > 0;
  if (q.tipe === 'BS') {
    if (!Array.isArray(a) || !a.length) return false;
    for (var i = 0; i < Math.max(a.length, (q.opsi || []).length); i++) if (a[i] !== true && a[i] !== false) return false;
    return true;
  }
  if (q.tipe === 'ISIAN' || q.tipe === 'ESAI') return String(a).trim() !== '';
  return !isNaN(Number(a));
}

/** Poin maksimum satu soal. PG dengan poin per pilihan: poin pilihan tertinggi. */
function logicBobotSoal_(q) {
  if (q.tipe === 'PG' && Array.isArray(q.poinOpsi) && q.poinOpsi.length) {
    return Math.max.apply(null, q.poinOpsi.map(function (x) { return Math.max(0, Number(x) || 0); }));
  }
  return Math.max(0, Number(q.bobot) || 0);
}

/**
 * Nilai satu soal yang dinilai otomatis (semua tipe kecuali ESAI).
 * PG: benar = bobot, atau poin pilihan bila poinOpsi diisi. PGK/BS/ISIAN: poin penuh bila seluruhnya tepat.
 */
function logicSkorSoal_(q, a) {
  var bobot = logicBobotSoal_(q);
  var dijawab = logicSudahDijawab_(q, a);
  var benar = false;
  var poin = 0;
  if (!dijawab) return { poin: 0, benar: false, dijawab: false };
  if (q.tipe === 'PGK') {
    var kunci = (q.kunciJamak || []).map(Number).sort();
    var pilih = a.map(Number).sort();
    benar = kunci.length === pilih.length && kunci.every(function (k, i) { return k === pilih[i]; });
  } else if (q.tipe === 'BS') {
    var kb = q.kunciJamak || [];
    benar = kb.length > 0 && kb.every(function (k, i) { return a[i] === k; });
  } else if (q.tipe === 'ISIAN') {
    benar = logicIsianBenar_(a, q.kunciJamak);
  } else {
    var idx = Number(a);
    if (Array.isArray(q.poinOpsi) && q.poinOpsi.length) {
      poin = Math.min(bobot, Math.max(0, Number(q.poinOpsi[idx]) || 0));
      return { poin: poin, benar: idx === Number(q.kunci), dijawab: true };
    }
    benar = idx === Number(q.kunci);
  }
  return { poin: benar ? bobot : 0, benar: benar, dijawab: true };
}

/**
 * Menilai jawaban kuis. Soal non-esai dinilai otomatis; soal ESAI memakai skor dari trainer.
 * Nilai akhir berskala 0–100 berdasarkan bobot soal; perBagian = poin & poin maksimum tiap bagian (subtes).
 */
function logicGradeQuiz_(questions, answers, essayScores) {
  answers = answers || {};
  essayScores = essayScores || {};
  var total = 0;
  var pgPoints = 0;
  var essayPoints = 0;
  var essayPending = 0;
  var details = [];
  var perBagian = {};
  // Rekap jumlah soal; poin = soal berpoin per pilihan (TKP) yang tidak mengenal benar/salah.
  var rekap = { benar: 0, salah: 0, kosong: 0, poin: 0, esai: 0 };
  questions.forEach(function (q) {
    var bobot = logicBobotSoal_(q);
    var nama = q.bagian || '';
    var b = perBagian[nama] || (perBagian[nama] = { poin: 0, total: 0, benar: 0, jumlah: 0 });
    total += bobot;
    b.total += bobot;
    b.jumlah++;
    if (q.tipe === 'ESAI') {
      var s = essayScores[q.id];
      var graded = s !== undefined && s !== null && s !== '';
      var pts = graded ? Math.min(bobot, Math.max(0, Number(s) || 0)) : 0;
      if (!graded) essayPending++;
      essayPoints += pts;
      b.poin += pts;
      rekap.esai++;
      details.push({ id: q.id, tipe: 'ESAI', poin: pts, dinilai: graded, bagian: nama });
    } else {
      var r = logicSkorSoal_(q, answers[q.id]);
      pgPoints += r.poin;
      b.poin += r.poin;
      if (r.benar) b.benar++;
      if (!r.dijawab) rekap.kosong++;
      else if (Array.isArray(q.poinOpsi) && q.poinOpsi.length) rekap.poin++;
      else if (r.benar) rekap.benar++;
      else rekap.salah++;
      details.push({ id: q.id, tipe: q.tipe || 'PG', poin: r.poin, benar: r.benar, bagian: nama });
    }
  });
  var score = total > 0 ? Math.round(((pgPoints + essayPoints) / total) * 10000) / 100 : 0;
  Object.keys(perBagian).forEach(function (k) { perBagian[k].poin = Math.round(perBagian[k].poin * 100) / 100; });
  return {
    poinPG: pgPoints,
    poinEsai: essayPoints,
    poin: Math.round((pgPoints + essayPoints) * 100) / 100,
    total: total,
    nilai: score,
    perluDinilai: essayPending > 0,
    rincian: details,
    perBagian: perBagian,
    rekap: rekap,
  };
}

// ---------------------------------------------------------------------------
// Gambar di dalam soal: penanda [GAMBAR n] pada pertanyaan, pilihan, dan pembahasan
// ---------------------------------------------------------------------------

function logicFileGambar_(l) {
  if (!l || !l.fileId) return false;
  return /^image\//.test(String(l.mime || '')) || /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(String(l.namaFile || ''));
}
/** Semua gambar satu soal berurutan: lampiran bergambar (bila ada) lalu q.gambar. */
function logicGambarSoal_(q) {
  return (logicFileGambar_(q.lampiran) ? [q.lampiran] : []).concat(Array.isArray(q.gambar) ? q.gambar : []);
}
/** Penanda [GAMBAR] tanpa nomor diberi nomor berurutan (pertanyaan → pilihan → pembahasan). Mengubah q langsung. */
function logicNomoriGambar_(q) {
  var n = 0;
  var ubah = function (t) {
    return String(t || '').replace(/\[\s*(?:GAMBAR|GBR)\s*(\d{0,2})\s*\]/gi, function (_, no) {
      n = no ? Math.max(n, Number(no)) : n + 1;
      return '[GAMBAR ' + (no ? Number(no) : n) + ']';
    });
  };
  q.pertanyaan = ubah(q.pertanyaan);
  q.opsi = (q.opsi || []).map(ubah);
  q.pembahasan = ubah(q.pembahasan);
  return q;
}
/** Nomor gambar yang disebut di sebuah teks → {nomor: true}. */
function logicNomorGambarDipakai_(teks) {
  var ada = {};
  String(teks || '').replace(/\[\s*(?:GAMBAR|GBR)\s*(\d{1,2})\s*\]/gi, function (_, no) { ada[Number(no)] = true; return ''; });
  return ada;
}
/** Daftar gambar untuk siswa yang belum boleh melihat pembahasan: gambar yang hanya dipakai pembahasan diganti null. */
function logicGambarTanpaPembahasan_(q) {
  var bahas = logicNomorGambarDipakai_(q.pembahasan);
  var soal = logicNomorGambarDipakai_([q.pertanyaan].concat(q.opsi || []).join('\n'));
  return logicGambarSoal_(q).map(function (g, i) { return bahas[i + 1] && !soal[i + 1] ? null : g; });
}

/** Statistik nilai untuk satu evaluasi. */
function logicStats_(scores, kkm) {
  var vals = scores.filter(function (v) { return typeof v === 'number' && !isNaN(v); });
  if (vals.length === 0) return { jumlah: 0, rataRata: null, tertinggi: null, terendah: null, tuntas: 0, persenTuntas: 0 };
  var sum = vals.reduce(function (a, b) { return a + b; }, 0);
  var tuntas = vals.filter(function (v) { return v >= kkm; }).length;
  return {
    jumlah: vals.length,
    rataRata: Math.round((sum / vals.length) * 100) / 100,
    tertinggi: Math.max.apply(null, vals),
    terendah: Math.min.apply(null, vals),
    tuntas: tuntas,
    persenTuntas: Math.round((tuntas / vals.length) * 100),
  };
}

/**
 * Analisis butir soal yang dinilai otomatis: persentase siswa yang menjawab benar, sebaran pilihan
 * (PG/PGK), dan jawaban isian terbanyak (ISIAN) — membantu menemukan jawaban benar lain yang belum dimasukkan.
 */
function logicItemAnalysis_(questions, submissions) {
  return questions
    .filter(function (q) { return q.tipe !== 'ESAI'; })
    .map(function (q) {
      var answered = 0;
      var correct = 0;
      var tipe = q.tipe || 'PG';
      var dist = tipe === 'PG' || tipe === 'PGK' ? (q.opsi || []).map(function () { return 0; }) : [];
      var isian = {};
      submissions.forEach(function (s) {
        var a = (s.jawaban || {})[q.id];
        var r = logicSkorSoal_(q, a);
        if (!r.dijawab) return;
        answered++;
        if (r.benar) correct++;
        if (tipe === 'PG' && dist[Number(a)] !== undefined) dist[Number(a)]++;
        else if (tipe === 'PGK') a.forEach(function (i) { if (dist[Number(i)] !== undefined) dist[Number(i)]++; });
        else if (tipe === 'ISIAN') {
          var k = logicNormIsian_(a);
          isian[k] = isian[k] || { teks: String(a).trim(), jumlah: 0, benar: r.benar };
          isian[k].jumlah++;
        }
      });
      return {
        id: q.id,
        nomor: questions.indexOf(q) + 1,
        tipe: tipe,
        bagian: q.bagian || '',
        pertanyaan: q.pertanyaan,
        dijawab: answered,
        benar: correct,
        persenBenar: submissions.length ? Math.round((correct / submissions.length) * 100) : 0,
        sebaran: dist,
        isianTeratas: Object.keys(isian).map(function (k) { return isian[k]; })
          .sort(function (x, y) { return y.jumlah - x.jumlah; }).slice(0, 5),
      };
    });
}

// ---------------------------------------------------------------------------
// Impor siswa massal
// ---------------------------------------------------------------------------

/**
 * Format setiap baris: nama; username; kelas (pisahkan beberapa kelas dengan |); sandi (opsional)
 * Pemisah boleh titik koma, koma, atau tab.
 */
function logicParseImport_(text, classes) {
  var byName = {};
  classes.forEach(function (c) { byName[String(c.nama).trim().toLowerCase()] = c.id; });
  var rows = [];
  var errors = [];
  String(text || '')
    .split(/\r?\n/)
    .forEach(function (line, i) {
      if (!line.trim()) return;
      var sep = line.indexOf('\t') >= 0 ? '\t' : line.indexOf(';') >= 0 ? ';' : ',';
      var parts = line.split(sep).map(function (x) { return x.trim(); });
      var nama = parts[0];
      var username = (parts[1] || '').toLowerCase();
      if (i === 0 && /^nama$/i.test(nama)) return; // baris judul
      if (!nama || !username) {
        errors.push('Baris ' + (i + 1) + ': nama dan username wajib diisi.');
        return;
      }
      var kelasIds = [];
      var unknown = [];
      (parts[2] || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (k) {
        var id = byName[k.toLowerCase()];
        if (id) kelasIds.push(id);
        else unknown.push(k);
      });
      if (unknown.length) {
        errors.push('Baris ' + (i + 1) + ': kelas tidak ditemukan: ' + unknown.join(', '));
        return;
      }
      rows.push({ baris: i + 1, nama: nama, username: username, kelasIds: kelasIds, sandi: parts[3] || '' });
    });
  return { rows: rows, errors: errors };
}

// ---------------------------------------------------------------------------
// Acak deterministik (urutan soal tetap sama untuk satu siswa saat halaman dimuat ulang)
// ---------------------------------------------------------------------------

function logicShuffle_(items, seed) {
  var h = 2166136261;
  for (var i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  var rand = function () {
    h += 0x6d2b79f5;
    var t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  var arr = items.slice();
  for (var j = arr.length - 1; j > 0; j--) {
    var k = Math.floor(rand() * (j + 1));
    var tmp = arr[j];
    arr[j] = arr[k];
    arr[k] = tmp;
  }
  return arr;
}

/** Teks soal/pilihan tanpa tanda format, rumus, dan penanda gambar, diapit spasi (untuk dicari hurufnya). perBaris: pergantian baris dipertahankan. */
function logicTeksPolos_(t, perBaris) {
  return ' ' + String(t === undefined || t === null ? '' : t).replace(/<[^<>]*>/g, '').replace(/\$[^$]*\$|\[GAMBAR[^\[\]]*\]/gi, ' ').replace(perBaris ? /[^\S\n]+/g : /\s+/g, ' ').trim() + ' ';
}
/** Pola satu huruf pilihan yang berdiri sendiri (A sampai pilihan ke-n), boleh berkurung atau bertanda kutip. */
function logicPolaHuruf_(n, kapitalSaja) {
  var z = Math.max(0, Math.min(n, 26) - 1);
  return '[("\'“‘]?[A-' + String.fromCharCode(65 + z) + (kapitalSaja ? '' : 'a-' + String.fromCharCode(97 + z)) + '][)"\'”’]?';
}
function logicCocokPola_(teks, pola) {
  return pola.some(function (p) { return new RegExp(p).test(teks); });
}
/** Apakah sebuah pilihan menunjuk pilihan lain lewat hurufnya ("A dan B benar", "jawaban C"), atau hanya berupa label gambar ("B")? */
function logicSebutHuruf_(teks, n) {
  var h = logicPolaHuruf_(n);
  var akhir = '(?![A-Za-z0-9])';
  return logicCocokPola_(logicTeksPolos_(teks), [
    '^ ' + h + '[.)]? $',
    '[^A-Za-z0-9]' + h + '\\.? ?(?:[,;&/–-]|dan/atau|dan|atau|serta|maupun|sampai|hingga|s\\.?/?d\\.?|and|or|to) ?(?:dan |atau |and |or )?' + h + akhir,
    '[^A-Za-z0-9](?:[Jj]awaban|[Pp]ilihan|[Oo]psi|[Oo]ption|[Aa]nswer|[Hh]uruf|[Bb]utir|[Pp]oin)(?:nya)?[ :=]+' + h + akhir,
    // "only a few": huruf kecil hanya dihitung bila kalimatnya berhenti di situ atau disusul "benar", "yang", dst.
    '[^A-Za-z0-9](?:[Kk]ecuali|[Ss]elain|[Ee]xcept|[Hh]anya|[Oo]nly) ' + logicPolaHuruf_(n, true) + akhir,
    '[^A-Za-z0-9](?:[Kk]ecuali|[Ss]elain|[Ee]xcept|[Hh]anya|[Oo]nly) ' + h + '(?= ?(?:$|[.,;]|(?:yang|saja|benar|salah|betul|tepat|is)[^A-Za-z]))',
    '^ ' + h + ' (?:saja|benar|salah|betul|tepat|only)[^A-Za-z]',
  ]);
}
/** Apakah pembahasan menyebut huruf pilihan ("jadi jawaban yang benar C", "A. Salah, karena …")? */
function logicBahasSebutHuruf_(teks, n) {
  var h = logicPolaHuruf_(n, true);
  var akhir = '(?![A-Za-z0-9])';
  return logicSebutHuruf_(teks, n) || logicCocokPola_(logicTeksPolos_(teks, true), [
    '(?:[Jj]awab|[Kk]unci|[Pp]ilihan|[Oo]psi|[Oo]ption|[Aa]nswer)[^.\\n]{0,40}[^A-Za-z0-9]' + h + akhir,
    '(?:^|\\n) *' + h + '[.)] ',
    '[^A-Za-z0-9]' + h + ' (?:adalah|merupakan|benar|salah|betul|tepat|keliru|kurang)[^A-Za-z]',
    '(?:adalah|yaitu|ialah|yakni|benar|tepat|betul)[ :]+' + h + '[.,;]?(?=\\s)',
    '(?:→|⇒|∴|=>|->) ?' + h + akhir,
    '\\(' + h + '\\)',
  ]);
}
/** "Semua benar", "Tidak ada jawaban yang benar", "Kedua jawaban di atas salah", dan sejenisnya: tetap di tempatnya, tidak ikut diacak. */
function logicOpsiMenetap_(teks) {
  var t = logicTeksPolos_(teks).trim().toLowerCase();
  if (t.length > 70) return false;
  return /^(?:tidak|tak) ada$/.test(t) || /(?:benar|salah|betul|tepat) semua(?:nya)?\.?$/.test(t) ||
    /^(?:jawaban|pilihan|opsi)(?![a-z]).*(?:di ?atas|semua|tidak ada|tak ada|benar|salah)/.test(t) ||
    /^(?:(?:semua|seluruh|kedua|ketiga|keempat)(?:nya)?|(?:tidak|tak) (?:ada|satu ?pun)|bukan salah satu|all|none|both|neither)(?![a-z])/.test(t) &&
    /(?:benar|salah|betul|tepat|sesuai|keliru|jawaban|pilihan|opsi|di ?atas|tersebut|above|correct|right|wrong|true|false)/.test(t);
}
/**
 * Urutan tampil pilihan jawaban yang diacak (indeks asli per posisi), atau null bila soalnya harus tampil sesuai naskah.
 * Naskah ujian sering memuat pilihan yang menunjuk huruf lain, label pada gambar, atau petunjuk "pilihlah A jika …":
 * bila ikut diacak, hurufnya menunjuk pilihan yang keliru.
 */
function logicUrutOpsi_(opsi, pertanyaan, benih) {
  var n = opsi.length;
  var h = logicPolaHuruf_(n, true);
  var tanya = logicTeksPolos_(pertanyaan);
  // Petunjuk "A. Jika …, B. Jika …" (dua huruf atau lebih; satu saja bisa berarti "titik A jika …") atau "pilihlah A …".
  var jika = tanya.match(new RegExp('[^A-Za-z0-9]' + h + '[.:,=]? ?(?:[Jj]ika|[Bb]ila|[Aa]pabila|[Kk]alau|[Ii]f)(?![A-Za-z])', 'g')) || [];
  if (jika.length > 1 || new RegExp('(?:[Pp]ilih|[Jj]awab|[Tt]ulis|[Hh]itamkan)(?:lah)?(?: huruf| opsi| pilihan)? ' + h + '(?![A-Za-z0-9])').test(tanya)) return null;
  var bebas = [];
  var label = 0;
  var rujukAtas = n;
  var rujukBawah = false;
  for (var i = 0; i < n; i++) {
    var t = logicTeksPolos_(opsi[i]);
    if (logicSebutHuruf_(opsi[i], n)) return null;
    // "Gambar A", "Gambar B", … pada huruf yang sama: label di gambar soal.
    if (new RegExp('[^A-Za-z0-9]\\(?' + String.fromCharCode(65 + i) + '\\)?\\.? $').test(t)) label++;
    if (!logicOpsiMenetap_(opsi[i])) bebas.push(i);
    else if (/di ?bawah|below/i.test(t)) rujukBawah = true;
    else if (/di ?atas|above|kedua|ketiga|keempat|both|neither/i.test(t)) rujukAtas = Math.min(rujukAtas, i);
  }
  // "Kedua jawaban di atas benar" yang masih diikuti pilihan lain: pilihan di atasnya harus tetap di atas.
  if (label > 1 || rujukBawah || (bebas.length && bebas[bebas.length - 1] > rujukAtas)) return null;
  var acak = logicShuffle_(bebas, benih);
  return opsi.map(function (o, k) { return bebas.indexOf(k) < 0 ? k : acak.shift(); });
}

// ---------------------------------------------------------------------------
// Pengingat WhatsApp
// ---------------------------------------------------------------------------

var BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "2026-12-07" -> "7 Desember 2026" */
function logicTanggalPanjang_(dateStr) {
  var p = String(dateStr).split('-');
  return Number(p[2]) + ' ' + BULAN_PANJANG[Number(p[1]) - 1] + ' ' + p[0];
}

/** "10–23 Agustus 2026", "28 September – 11 Oktober 2026", "28 Desember 2026 – 10 Januari 2027". */
function logicRentangTanggal_(a, b) {
  if (a === b) return logicTanggalPanjang_(a);
  var x = String(a).split('-');
  var y = String(b).split('-');
  if (x[0] !== y[0]) return logicTanggalPanjang_(a) + ' – ' + logicTanggalPanjang_(b);
  if (x[1] !== y[1]) return Number(x[2]) + ' ' + BULAN_PANJANG[Number(x[1]) - 1] + ' – ' + logicTanggalPanjang_(b);
  return Number(x[2]) + '–' + logicTanggalPanjang_(b);
}

/** Ganti {penanda} dalam templat dengan data. Penanda yang tidak dikenal dibiarkan apa adanya. */
function logicIsiTemplat_(templat, data) {
  return String(templat || '').replace(/\{(\w+)\}/g, function (semua, k) {
    var v = Object.prototype.hasOwnProperty.call(data, k) ? data[k] : undefined;
    return v === undefined || v === null ? semua : String(v);
  });
}

/**
 * Tentukan pengingat yang jatuh tempo dan belum pernah dibuat.
 * p = {
 *   meetings: [{id, kelasId, tanggal, mulai, status}],
 *   classes: {kelasId: {aktif, waGrup, waDijeda}},
 *   now: ms, toMs: function(tanggal, jam) -> ms (zona waktu lembaga),
 *   h1: {aktif, jam}, hariH: {aktif, menit},
 *   sent: {kunciUnik: true}, windowMs: lama jendela kirim H-1 (agar pengingat basi tidak terkirim)
 * }
 * Hasil: [{jenis: 'H1'|'HARI_H', kunciUnik, kelasId, tanggal, pertemuanIds}]
 * H-1 dikirim satu pesan per kelas per tanggal (berisi semua pertemuan hari itu);
 * hari-H dikirim per pertemuan. Kunci memuat tanggal & jam sehingga jadwal yang dipindah mendapat pengingat baru.
 */
function logicDueReminders_(p) {
  var out = [];
  var sent = p.sent || {};
  var windowMs = p.windowMs || 3 * 3600 * 1000;
  var aktif = p.meetings.filter(function (m) {
    var k = p.classes[m.kelasId];
    return m.status === 'TERJADWAL' && k && k.aktif !== false && k.waGrup && !k.waDijeda && logicIsDate_(m.tanggal) && logicIsTime_(m.mulai);
  });
  if (p.h1 && p.h1.aktif) {
    var grup = {};
    var urutan = [];
    aktif.forEach(function (m) {
      var key = m.kelasId + '|' + m.tanggal;
      if (!grup[key]) {
        grup[key] = [];
        urutan.push(key);
      }
      grup[key].push(m);
    });
    urutan.forEach(function (key) {
      var list = grup[key].slice().sort(function (a, b) { return a.mulai.localeCompare(b.mulai); });
      var first = list[0];
      var kirim = p.toMs(logicAddDays_(first.tanggal, -1), p.h1.jam);
      var mulai = p.toMs(first.tanggal, first.mulai);
      var kunci = 'H1|' + first.kelasId + '|' + first.tanggal;
      if (p.now >= kirim && p.now < kirim + windowMs && p.now < mulai && !sent[kunci]) {
        out.push({ jenis: 'H1', kunciUnik: kunci, kelasId: first.kelasId, tanggal: first.tanggal, pertemuanIds: list.map(function (m) { return m.id; }) });
      }
    });
  }
  if (p.hariH && p.hariH.aktif) {
    aktif.forEach(function (m) {
      var mulai = p.toMs(m.tanggal, m.mulai);
      var kirim = mulai - p.hariH.menit * 60000;
      var kunci = 'HH|' + m.id + '|' + m.tanggal + '|' + m.mulai;
      if (p.now >= kirim && p.now < mulai && !sent[kunci]) {
        out.push({ jenis: 'HARI_H', kunciUnik: kunci, kelasId: m.kelasId, tanggal: m.tanggal, pertemuanIds: [m.id] });
      }
    });
  }
  return out;
}

/**
 * Pengingat les di aplikasi yang jatuh tempo: pertemuan yang mulai dalam `menit` menit ke depan dan belum
 * pernah diingatkan. Pertemuan berikutnya dari kelas (atau siswa PTS) yang sama pada hari yang sama yang
 * menyambung (mulai paling lambat `gabungMenit` setelah yang sebelumnya selesai) ikut dalam satu pengingat.
 * p = {
 *   meetings: [{id, kelasId, tanggal, mulai, selesai, status, jenis, siswaId}],
 *   classes: {kelasId: {aktif}}, now: ms, toMs: function(tanggal, jam) -> ms,
 *   menit: number, gabungMenit?: number (bawaan 30), sent: {kunci: true}
 * }
 * Hasil: [{kunci: [...], pertemuanIds: [...], kelasId, siswaId, pts, tanggal, mulaiMs}]
 * Kunci memuat tanggal & jam sehingga pertemuan yang dipindah diingatkan lagi pada waktu barunya.
 */
function logicPengingatLes_(p) {
  var sent = p.sent || {};
  var gabung = (p.gabungMenit === undefined ? 30 : p.gabungMenit) * 60000;
  var kunci = function (m) { return 'PL|' + m.id + '|' + m.tanggal + '|' + m.mulai; };
  var grup = function (m) { return m.jenis === 'PTS' ? 'PTS|' + m.siswaId : 'K|' + m.kelasId; };
  var aktif = p.meetings
    .filter(function (m) {
      if (m.status !== 'TERJADWAL' && m.status !== 'KONFLIK') return false;
      if (!logicIsDate_(m.tanggal) || !logicIsTime_(m.mulai)) return false;
      if (m.jenis === 'PTS') return !!m.siswaId;
      var k = p.classes[m.kelasId];
      return !!k && k.aktif !== false;
    })
    .sort(function (a, b) { return a.tanggal.localeCompare(b.tanggal) || a.mulai.localeCompare(b.mulai) || String(a.id).localeCompare(String(b.id)); });
  var dipakai = {};
  var out = [];
  aktif.forEach(function (m, i) {
    if (dipakai[m.id] || sent[kunci(m)]) return;
    var mulai = p.toMs(m.tanggal, m.mulai);
    if (!(p.now >= mulai - p.menit * 60000 && p.now < mulai)) return;
    var isi = [m];
    var akhir = p.toMs(m.tanggal, logicIsTime_(m.selesai) ? m.selesai : m.mulai);
    for (var j = i + 1; j < aktif.length; j++) {
      var x = aktif[j];
      if (x.tanggal !== m.tanggal) break;
      if (grup(x) !== grup(m) || dipakai[x.id] || sent[kunci(x)]) continue;
      if (p.toMs(x.tanggal, x.mulai) > akhir + gabung) break;
      isi.push(x);
      akhir = Math.max(akhir, p.toMs(x.tanggal, logicIsTime_(x.selesai) ? x.selesai : x.mulai));
    }
    isi.forEach(function (x) { dipakai[x.id] = true; });
    out.push({
      kunci: isi.map(kunci),
      pertemuanIds: isi.map(function (x) { return x.id; }),
      kelasId: m.jenis === 'PTS' ? '' : m.kelasId,
      siswaId: m.jenis === 'PTS' ? m.siswaId : '',
      pts: m.jenis === 'PTS',
      tanggal: m.tanggal,
      mulaiMs: mulai,
    });
  });
  return out;
}

/** Sisa waktu dalam kata-kata, dibulatkan ke 5 menit: "3 jam", "2 jam 50 menit", "45 menit". */
function logicSisaWaktu_(ms) {
  var menit = Math.max(0, Math.round(ms / 300000) * 5);
  if (menit < 5) return 'sebentar lagi';
  var jam = Math.floor(menit / 60);
  var sisa = menit % 60;
  return (jam ? jam + ' jam' : '') + (jam && sisa ? ' ' : '') + (sisa ? sisa + ' menit' : '') + ' lagi';
}

/**
 * Normalisasi tujuan WhatsApp: ID grup ("1203…@g.us") atau nomor ("0812…" -> "62812…").
 * Mengembalikan '' bila tidak valid.
 */
function logicNormalWaTujuan_(v) {
  var s = String(v === undefined || v === null ? '' : v).trim().replace(/\s+/g, '');
  if (!s) return '';
  if (s.indexOf('@') >= 0) return /^[\w.-]{5,60}@[a-z.]{4,20}$/i.test(s) ? s : '';
  var angka = s.replace(/[^\d]/g, '');
  if (/^0/.test(angka)) angka = '62' + angka.slice(1);
  if (angka.length >= 17 && angka.length <= 30) return angka + '@g.us'; // ID grup tanpa akhiran
  return angka.length >= 9 && angka.length <= 16 ? angka : '';
}
