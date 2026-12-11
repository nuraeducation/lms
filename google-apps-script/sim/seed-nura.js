/**
 * Data simulasi Nura Education: trainer, ruang (utama & cadangan), dan pengampu asli dari tombol
 * "Isi data awal Nura"; kelas reguler X/XI/XII 3× sepekan dengan mapel bergiliran; UTBK & Kedinasan;
 * contoh materi, evaluasi, presensi, grup WhatsApp, dan permintaan PTS. Nama siswa adalah contoh.
 * Semua data dibuat lewat API server asli, seperti yang dilakukan admin di aplikasi.
 */
function seedNura(g) {
  var ok = function (r, ket) {
    if (!r.ok) throw new Error((ket || '') + ': ' + r.error);
    return r.data;
  };
  var login = function (username, sandi) { return ok(g.call('auth.login', null, { username: username, sandi: sandi }), 'login ' + username).token; };
  var gantiSandi = function (username, lama, baru) {
    var t = login(username, lama);
    ok(g.call('auth.gantiSandi', t, { sandiLama: lama, sandiBaru: baru, konfirmasi: baru }), 'sandi ' + username);
    return t;
  };

  g.ctx.setup();
  var sandiAwal = g.logs.join('\n').match(/kata sandi: (\S+)/)[1];
  var admin = gantiSandi('admin', sandiAwal, 'admin123');

  // 1) Data awal Nura: 7 trainer, Ruang 1 / Ruang 4 / Teras Cafe (utama) + Ruang 2 (cadangan), pengampu mapel.
  var awal = ok(g.call('admin.dataAwal.nura', admin, {}), 'data awal');
  awal.trainerDibuat.forEach(function (t) { gantiSandi(t.username, t.sandi, 'trainer123'); });
  var trainer = {};
  ok(g.call('admin.pengguna', admin, { peran: 'TRAINER' })).forEach(function (u) { trainer[u.username] = u.id; });

  // 2) Kelas. XI Reguler memulai rotasi sepekan lebih awal agar mapelnya tidak sama dengan X Reguler
  //    pada jam yang sama (trainer tidak bentrok).
  var senin = logicMondayOf_(g.today());
  var reguler = MAPEL_REGULER.slice();
  var kelas = function (nama, program, jenjang, ekstra) {
    return ok(g.call('admin.kelas.simpan', admin, Object.assign({ nama: nama, program: program, jenjang: jenjang }, ekstra || {})), 'kelas ' + nama).id;
  };
  var k = {
    X: kelas('X Reguler', 'Reguler', 'Kelas X', { rotasiMapel: reguler, mulaiRotasi: senin }),
    XI: kelas('XI Reguler', 'Reguler', 'Kelas XI', { rotasiMapel: reguler, mulaiRotasi: logicAddDays_(senin, -7) }),
    XII: kelas('XII Reguler', 'Reguler', 'Kelas XII', { rotasiMapel: reguler, mulaiRotasi: senin }),
    UTBK: kelas('XII UTBK Intensif', 'UTBK', 'Kelas XII'),
    KD: kelas('Persiapan Kedinasan', 'Kedinasan', 'Lulusan SMA'),
  };

  // 3) Pola mingguan. Mapel kosong = bergiliran; trainer kosong = otomatis dari pengampu.
  //    Senin 15:30 ada 4 kelas (Ruang 2 dipakai); Rabu 15:30 ada 3 kelas (hanya ruang utama).
  var pola = [
    [k.X, 1], [k.X, 3], [k.X, 5],
    [k.XI, 1], [k.XI, 3], [k.XI, 5],
    [k.XII, 2], [k.XII, 4], [k.XII, 6],
    [k.UTBK, 1, '15:30', '17:00', 'Literasi Bahasa Inggris', trainer.riana],
    [k.UTBK, 6, '08:00', '09:30', 'Penalaran Matematika', trainer.asmar],
    [k.KD, 1, '15:30', '17:00', 'TIU (Tes Intelegensi Umum)'],
    [k.KD, 3, '15:30', '17:00', 'TWK (Tes Wawasan Kebangsaan)'],
  ];
  pola.forEach(function (p) {
    ok(g.call('admin.pola.simpan', admin, { kelasId: p[0], hari: p[1], mulai: p[2] || '15:30', selesai: p[3] || '17:00', mapel: p[4] || '', trainerId: p[5] || '' }), 'pola');
  });
  ok(g.call('admin.otomasi.atur', admin, { mingguan: true, hariMingguan: 7, jamMingguan: 20, harian: true, jamHarian: 1 }));

  // 4) Siswa (nama contoh). Fajar belum pernah login → wajib ganti sandi.
  ok(g.call('admin.pengguna.impor', admin, {
    teks: [
      'Ahmad Fauzi;ahmad;X Reguler;awal123',
      'Siti Nurhaliza;siti;X Reguler;awal123',
      'Nabila Putri;nabila;XI Reguler;awal123',
      'Rizky Pratama;rizky;XII Reguler|XII UTBK Intensif;awal123',
      'Dinda Maharani;dinda;Persiapan Kedinasan;awal123',
      'Galih Saputra;galih;Persiapan Kedinasan;awal123',
      'Fajar Ramadhan;fajar;X Reguler;siswa123',
    ].join('\n'),
  }), 'impor siswa');
  var siswa = {};
  ['ahmad', 'siti', 'nabila', 'rizky', 'dinda', 'galih'].forEach(function (u) { siswa[u] = gantiSandi(u, 'awal123', 'siswa123'); });
  ok(g.call('profil.simpan', siswa.ahmad, { telepon: '0812-3456-7802' }));
  ok(g.call('profil.simpan', siswa.rizky, { telepon: '0812-3456-7801' }));

  // 5) Materi & evaluasi Matematika X Reguler oleh Mr. Asmar; Bahasa Inggris oleh Mr. Yoga.
  var asmar = login('asmar', 'trainer123');
  var yoga = login('yoga', 'trainer123');
  var hari = g.today();
  ok(g.call('trainer.materi.simpan', asmar, { kelasId: k.X, mapel: 'Matematika', judul: 'Referensi: Logaritma (Wikipedia)', tipe: 'LINK', url: 'https://id.wikipedia.org/wiki/Logaritma', deskripsi: 'Baca sebagai pengantar sebelum pertemuan Matematika berikutnya.', terbit: true }));
  ok(g.call('trainer.materi.simpan', asmar, { kelasId: k.X, mapel: 'Matematika', judul: 'Ringkasan Bab Eksponen', tipe: 'TEKS', deskripsi: 'aᵐ × aⁿ = aᵐ⁺ⁿ\naᵐ : aⁿ = aᵐ⁻ⁿ\n(aᵐ)ⁿ = aᵐⁿ\na⁰ = 1', terbit: true }));
  ok(g.call('trainer.materi.simpan', asmar, { kelasId: k.X, mapel: 'Matematika', judul: 'Modul Bab 1 (PDF)', tipe: 'FILE', terbit: true, file: { nama: 'modul-bab-1.pdf', mime: 'application/pdf', data: btoa('%PDF-1.4 contoh') } }));
  ok(g.call('trainer.materi.simpan', yoga, { kelasId: k.X, mapel: 'Bahasa Inggris', judul: 'Simple Past vs Present Perfect', tipe: 'TEKS', deskripsi: 'Simple past: kejadian selesai di waktu tertentu (I visited Bali last year).\nPresent perfect: pengalaman/akibat sampai sekarang (I have visited Bali twice).', terbit: true }));
  var kuis = ok(g.call('trainer.evaluasi.simpan', asmar, {
    kelasId: k.X, mapel: 'Matematika', judul: 'Kuis Eksponen', tipe: 'KUIS', durasiMenit: 20, kkm: 70, tampilkanKunci: true, terbit: true,
    deskripsi: 'Kerjakan dengan jujur. Waktu 20 menit.',
    soal: [
      { tipe: 'PG', pertanyaan: 'Hasil dari 2³ × 2⁴ adalah …', opsi: ['64', '128', '256', '2¹²'], kunci: 1, bobot: 1, pembahasan: '2³⁺⁴ = 2⁷ = 128' },
      { tipe: 'PG', pertanyaan: 'Bentuk sederhana (3²)³ adalah …', opsi: ['3⁵', '3⁶', '9⁵', '3⁸'], kunci: 1, bobot: 1 },
      { tipe: 'ESAI', pertanyaan: 'Jelaskan mengapa a⁰ = 1 untuk a ≠ 0.', bobot: 2 },
    ],
  })).id;
  var tugas = ok(g.call('trainer.evaluasi.simpan', asmar, { kelasId: k.X, mapel: 'Matematika', judul: 'Latihan Soal Logaritma', tipe: 'TUGAS', deskripsi: 'Kerjakan latihan hal. 24 no. 1–10. Unggah foto/scan jawaban.', tenggat: logicAddDays_(hari, 3) + 'T23:59', terbit: true })).id;

  // Siti sudah mengerjakan kuis (dinilai) & tugas (menunggu penilaian).
  var mulai = ok(g.call('siswa.evaluasi.mulai', siswa.siti, { id: kuis }));
  var jawab = {};
  mulai.soal.forEach(function (q) { jawab[q.id] = q.tipe === 'ESAI' ? 'Karena aⁿ : aⁿ = aⁿ⁻ⁿ = a⁰, padahal aⁿ : aⁿ = 1.' : q.pertanyaan.indexOf('2³') >= 0 ? 1 : 0; });
  ok(g.call('siswa.evaluasi.kirim', siswa.siti, { id: kuis, jawaban: jawab }));
  ok(g.call('siswa.evaluasi.kirim', siswa.siti, { id: tugas, teks: '1. ²log 8 = 3\n2. ³log 27 = 3\n3. log 1000 = 3' }));
  var hasil = ok(g.call('trainer.evaluasi.hasil', asmar, { id: kuis }));
  var baris = hasil.baris.filter(function (b) { return b.username === 'siti'; })[0];
  var skor = {};
  skor[hasil.soal.filter(function (q) { return q.tipe === 'ESAI'; })[0].id] = 2;
  ok(g.call('trainer.jawaban.nilai', asmar, { id: baris.jawabanId, skorEsai: skor, umpanBalik: 'Penjelasan esai tepat. Perhatikan lagi soal nomor 2.' }));

  // Riwayat: pertemuan kemarin lengkap dengan presensi & jurnal.
  var lalu = ok(g.call('admin.pertemuan.simpan', admin, { kelasId: k.X, tanggal: logicAddDays_(hari, -1), mulai: '15:30', selesai: '17:00', mapel: 'Matematika', trainerId: trainer.asmar, ruangId: 'AUTO', paksa: true }));
  var pres = ok(g.call('trainer.presensi', asmar, { pertemuanId: lalu.id }));
  ok(g.call('trainer.presensi.simpan', asmar, {
    pertemuanId: lalu.id,
    jurnal: 'Membahas sifat-sifat eksponen dan latihan soal 1–10.',
    data: pres.siswa.map(function (s) { return { siswaId: s.id, status: s.nama === 'Siti Nurhaliza' ? 'I' : 'H' }; }),
  }));

  // 6) WhatsApp: gateway tiruan; grup X/XI/XII Reguler tersambung, Kedinasan belum (untuk dicoba).
  ok(g.call('admin.wa.simpan', admin, { aktif: true, penyedia: 'FONNTE', token: 'SIMULASI-TOKEN', h1Aktif: true, h1Jam: '19:00', hariHAktif: true, hariHMenit: 120, kabarPerubahan: true }));
  [k.X, k.XI, k.XII].forEach(function (id, i) { ok(g.call('admin.wa.kelas', admin, { kelasId: id, waGrup: SIM.grupWa[i].id })); });
  ok(g.call('admin.wa.kirim', admin, {
    kelasIds: [k.X, k.XI, k.XII],
    pesan: 'Assalamu\'alaikum, siswa *{kelas}* 👋\nJadwal reguler 3× sepekan dengan mapel bergiliran. Pengingat tatap muka dikirim otomatis di grup ini (H-1 pukul 19.00 dan 2 jam sebelum kelas).\n— {lembaga}',
  }));

  // 7) Permintaan PTS: 2 menunggu, 1 terjadwal (dikabari lewat WA pribadi), 1 ditolak.
  var lusa = logicAddDays_(hari, 2);
  var pts = function (token, mapel, topik, tanggal, mulai, durasi, alternatif) {
    return ok(g.call('siswa.pts.ajukan', token, { mapel: mapel, topik: topik, tanggal: tanggal, mulai: mulai, durasi: durasi, alternatif: alternatif || '' }), 'PTS').id;
  };
  var qRizky = pts(siswa.rizky, 'Matematika', 'Pembahasan tryout UTBK: penalaran kuantitatif no. 11–20', lusa, '19:00', 90, 'Sabtu siang');
  ok(g.call('admin.pts.jadwalkan', admin, { id: qRizky, tanggal: lusa, mulai: '19:00', selesai: '20:30', trainerId: 'AUTO', ruangId: 'AUTO', kabariWa: true, paksa: true }), 'jadwalkan PTS');
  var qNabila = pts(siswa.nabila, 'Fisika', 'Hukum Newton & diagram gaya', logicAddDays_(hari, 3), '16:00', 60);
  ok(g.call('admin.pts.tolak', admin, { id: qNabila, alasan: 'Mr. Miswar penuh pada tanggal tersebut. Silakan ajukan Sabtu pagi.' }));
  pts(siswa.ahmad, 'Bahasa Inggris', 'Reading comprehension & vocabulary untuk ulangan harian', lusa, '19:30', 90, 'Sabtu pagi');
  pts(siswa.dinda, 'TIU (Tes Intelegensi Umum)', 'Latihan deret angka & silogisme', logicAddDays_(hari, 4), '13:00', 60);

  // 8) Notifikasi: pengumuman admin untuk semua, dan kabar jadwal dari trainer untuk X Reguler
  //    (pertemuan terdekat; isinya dari tombol "Jadwal hari ini/besok" di aplikasi).
  ok(g.call('notif.kirim', admin, {
    sasaran: 'SEMUA', judul: 'Selamat datang di LMS Nura Education 👋',
    pesan: 'Jadwal, materi, tugas, dan nilai kini bisa dilihat di sini. Pemberitahuan dari trainer & admin akan muncul di menu Notifikasi.\nPasang aplikasinya di HP agar lebih mudah dibuka.',
  }), 'notif admin');
  for (var d = 1; d < 8; d++) {
    var t = g.call('notif.templatJadwal', asmar, { kelasId: k.X, tanggal: logicAddDays_(hari, d) });
    if (!t.ok) continue;
    ok(g.call('notif.kirim', asmar, { sasaran: 'KELAS', sasaranIds: [k.X], judul: t.data.judul, pesan: t.data.pesan, tautan: t.data.tautan }), 'notif jadwal');
    break;
  }

  return { kelas: k, trainer: trainer };
}
