/**
 * Bagian akhir worker simulasi: dijalankan setelah gas-fakes.js, Kode.gs (server asli), dan demo-data.
 * Menyiapkan data contoh lalu melayani pesan seperti google.script.run.
 */
var G = {
  ctx: self,
  logs: SIM.logs,
  today: SIM.today,
  call: function (action, token, payload) {
    return JSON.parse(JSON.stringify(api({ action: action, token: token, payload: payload })));
  },
};

/** Data tambahan khusus simulasi agar setiap fitur punya contoh nyata. */
function seedSimulasi(g, demo) {
  var ok = function (r, ket) {
    if (!r.ok) throw new Error((ket || '') + ': ' + r.error);
    return r.data;
  };
  var admin = ok(g.call('auth.login', null, { username: 'admin', sandi: 'admin123' })).token;
  var akun = function (nama, username, sandi) {
    var r = ok(g.call('admin.pengguna.simpan', admin, { peran: 'TRAINER', nama: nama, username: username, sandi: 'awal123' }));
    var t = ok(g.call('auth.login', null, { username: username, sandi: 'awal123' })).token;
    ok(g.call('auth.gantiSandi', t, { sandiLama: 'awal123', sandiBaru: sandi, konfirmasi: sandi }));
    return r.id;
  };
  // Kelas ke-4 yang juga belajar Senin 15:30 → dengan 3 ruang, satu pertemuan perlu ditangani manual.
  var hendra = akun('Hendra Wijaya, S.Pd.', 'hendra', 'trainer123');
  var kD = ok(g.call('admin.kelas.simpan', admin, { nama: 'Persiapan Kedinasan', program: 'Kedinasan', jenjang: 'Lulusan SMA', trainerIds: [hendra] })).id;
  ok(g.call('admin.pengguna.impor', admin, { teks: 'Dinda Maharani;dinda;Persiapan Kedinasan;siswa123\nGalih Saputra;galih;Persiapan Kedinasan;siswa123' }));
  ok(g.call('admin.pola.simpan', admin, { kelasId: kD, hari: 1, mulai: '15:30', selesai: '17:00', mapel: 'TWK & TIU', trainerId: hendra }));
  ok(g.call('admin.pola.simpan', admin, { kelasId: kD, hari: 4, mulai: '19:00', selesai: '20:30', mapel: 'Tes Karakteristik Pribadi', trainerId: hendra }));
  ok(g.call('admin.otomasi.atur', admin, { mingguan: true, hariMingguan: 7, jamMingguan: 20, harian: true, jamHarian: 1 }));

  // Riwayat: pertemuan kemarin lengkap dengan presensi & jurnal.
  var kemarin = logicAddDays_(g.today(), -1);
  var trainer = ok(g.call('auth.login', null, { username: 'rina', sandi: 'trainer123' })).token;
  var rina = ok(g.call('auth.saya', trainer, {})).user.id;
  var lalu = ok(g.call('admin.pertemuan.simpan', admin, { kelasId: demo.kelas.kA, tanggal: kemarin, mulai: '15:30', selesai: '17:00', mapel: 'Matematika — Eksponen', trainerId: rina, ruangId: 'AUTO', paksa: true }));
  var pres = ok(g.call('trainer.presensi', trainer, { pertemuanId: lalu.id }));
  ok(g.call('trainer.presensi.simpan', trainer, {
    pertemuanId: lalu.id,
    jurnal: 'Membahas sifat-sifat eksponen dan latihan soal 1–10.',
    data: pres.siswa.map(function (s, i) { return { siswaId: s.id, status: i === 1 ? 'I' : 'H' }; }),
  }));

  // Siti sudah mengerjakan kuis & tugas; kuisnya sudah dinilai, tugasnya menunggu penilaian.
  var siti = ok(g.call('auth.login', null, { username: 'siti', sandi: 'siswa123' })).token;
  var evs = ok(g.call('siswa.evaluasi', siti, {}));
  var kuis = evs.filter(function (e) { return e.judul === 'Kuis Eksponen'; })[0];
  var tugas = evs.filter(function (e) { return e.tipe === 'TUGAS'; })[0];
  var mulai = ok(g.call('siswa.evaluasi.mulai', siti, { id: kuis.id }));
  var jawab = {};
  mulai.soal.forEach(function (q) {
    if (q.tipe === 'ESAI') jawab[q.id] = 'Karena aⁿ : aⁿ = aⁿ⁻ⁿ = a⁰, padahal aⁿ : aⁿ = 1.';
    else jawab[q.id] = q.pertanyaan.indexOf('2³') >= 0 ? 1 : 0;
  });
  ok(g.call('siswa.evaluasi.kirim', siti, { id: kuis.id, jawaban: jawab }));
  ok(g.call('siswa.evaluasi.kirim', siti, { id: tugas.id, teks: '1. ²log 8 = 3\n2. ³log 27 = 3\n3. log 1000 = 3' }));
  var hasil = ok(g.call('trainer.evaluasi.hasil', trainer, { id: kuis.id }));
  var baris = hasil.baris.filter(function (b) { return b.username === 'siti'; })[0];
  var esai = hasil.soal.filter(function (q) { return q.tipe === 'ESAI'; })[0];
  var skor = {};
  skor[esai.id] = 2;
  ok(g.call('trainer.jawaban.nilai', trainer, { id: baris.jawabanId, skorEsai: skor, umpanBalik: 'Penjelasan esai tepat. Perhatikan lagi soal nomor 2.' }));

  // WhatsApp: tersambung ke gateway tiruan; 3 kelas sudah punya grup, kelas Kedinasan belum (untuk dicoba).
  ok(g.call('admin.wa.simpan', admin, { aktif: true, penyedia: 'FONNTE', token: 'SIMULASI-TOKEN', h1Aktif: true, h1Jam: '19:00', hariHAktif: true, hariHMenit: 120, kabarPerubahan: true }));
  [demo.kelas.kA, demo.kelas.kB, demo.kelas.kU].forEach(function (id, i) { ok(g.call('admin.wa.kelas', admin, { kelasId: id, waGrup: SIM.grupWa[i].id })); });
  ok(g.call('admin.wa.kirim', admin, {
    kelasIds: [demo.kelas.kA, demo.kelas.kB, demo.kelas.kU],
    pesan: 'Assalamu\'alaikum, siswa *{kelas}* 👋\nMulai pekan ini pengingat jadwal tatap muka dikirim otomatis di grup ini (H-1 pukul 19.00 dan 2 jam sebelum kelas).\n— {lembaga}',
  }));
}

/** Pemicu waktu tiruan: jalankan otomasi WhatsApp setiap menit bila pemicunya terpasang. */
function pemicuWhatsAppSimulasi() {
  var ada = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'otomasiWhatsApp'; });
  if (ada) { try { otomasiWhatsApp(); } catch (e) { /* abaikan, dicoba lagi menit berikutnya */ } }
}

/** Kotak keluar WhatsApp tiruan, terbaru di atas, lengkap dengan nama grup/kelas. */
function kotakKeluarWa() {
  var grup = {};
  SIM.grupWa.forEach(function (g) { grup[g.id] = g.name; });
  return SIM.waKeluar.slice().reverse().map(function (m) { return { waktu: m.waktu, target: m.target, nama: grup[m.target] || '', pesan: m.message }; });
}

var SIAP = null;
try {
  var demo = seedDemo(G);
  seedSimulasi(G, demo);
  dbReset_();
  pemicuWhatsAppSimulasi();
  dbReset_();
  setInterval(function () { pemicuWhatsAppSimulasi(); dbReset_(); }, 60000);
  SIAP = { ok: true };
} catch (e) {
  SIAP = { ok: false, error: String(e && e.stack ? e.stack : e) };
}

/** Isi spreadsheet (database atau hasil ekspor) untuk ditampilkan di simulasi. */
function lihatSpreadsheet(id) {
  var ss = SIM.spreadsheets[id || PropertiesService.getScriptProperties().getProperty('DB_ID')];
  if (!ss) return null;
  return {
    nama: ss.name,
    tab: ss.sheets.map(function (sh) { return { nama: sh.name, baris: sh.tabel() }; }),
  };
}

self.onmessage = function (e) {
  var m = e.data || {};
  var balas = function (isi) { self.postMessage(Object.assign({ id: m.id }, isi)); };
  try {
    if (m.fn === '__siap') return balas({ result: SIAP });
    if (m.fn === '__sheet') return balas({ result: lihatSpreadsheet(m.args[0]) });
    if (m.fn === '__wa') return balas({ result: kotakKeluarWa() });
    if (m.fn === '__file') {
      var f = SIM.files[m.args[0]];
      return balas({ result: f ? { nama: f.name, ukuran: f.size, dibuang: f.trashed } : null });
    }
    if (m.fn !== 'api') throw new Error('Script function not found: ' + m.fn);
    balas({ result: G.call(m.args[0].action, m.args[0].token, m.args[0].payload) });
  } catch (err) {
    balas({ error: String(err && err.message ? err.message : err) });
  }
};
