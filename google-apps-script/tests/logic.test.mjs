import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLogic } from "./harness.mjs";

const L = loadLogic();

test("utilitas tanggal", () => {
  assert.equal(L.logicWeekday_("2026-12-07"), 1); // Senin
  assert.equal(L.logicWeekday_("2026-12-13"), 7); // Minggu
  assert.equal(L.logicAddDays_("2026-12-31", 1), "2027-01-01");
  assert.equal(L.logicMondayOf_("2026-12-10"), "2026-12-07");
  assert.equal(L.logicWeekIndex_("2026-12-14") - L.logicWeekIndex_("2026-12-07"), 1);
  assert.equal(L.logicWeekIndex_("2026-12-07"), L.logicWeekIndex_("2026-12-13"));
  assert.ok(L.logicIsTime_("07:30") && !L.logicIsTime_("24:00") && !L.logicIsTime_("7:30"));
  assert.ok(L.logicIsDate_("2026-02-28") && !L.logicIsDate_("2026-2-28"));
  assert.ok(L.logicOverlaps_({ tanggal: "d", mulai: "15:00", selesai: "16:30" }, { tanggal: "d", mulai: "16:00", selesai: "17:00" }));
  assert.ok(!L.logicOverlaps_({ tanggal: "d", mulai: "15:00", selesai: "16:00" }, { tanggal: "d", mulai: "16:00", selesai: "17:00" }));
});

const rooms = [
  { id: "R1", nama: "Ruang 1", kapasitas: 20, aktif: true, urutan: 1 },
  { id: "R2", nama: "Ruang 2", kapasitas: 20, aktif: true, urutan: 2 },
  { id: "R3", nama: "Ruang 3", kapasitas: 20, aktif: true, urutan: 3 },
];
const classes = [
  { id: "KA", nama: "X-A", aktif: true, modeRuang: "ROTASI", jumlahSiswa: 15 },
  { id: "KB", nama: "X-B", aktif: true, modeRuang: "ROTASI", jumlahSiswa: 15 },
  { id: "KC", nama: "XII-UTBK", aktif: true, modeRuang: "ROTASI", jumlahSiswa: 15 },
];
// Tiga kelas belajar bersamaan setiap Senin 15:30–17:00
const slots = classes.map((c, i) => ({ id: "S" + i, kelasId: c.id, hari: 1, mulai: "15:30", selesai: "17:00", mapel: "Matematika", trainerId: "T" + i, aktif: true }));

test("membuat pertemuan dari pola mingguan & merotasi ruang tiap minggu tanpa bentrok", () => {
  const plan = L.logicPlanSchedule_({ slots, classes, rooms, existing: [], startDate: "2026-12-07", endDate: "2026-12-27" });
  assert.equal(plan.create.length, 9); // 3 kelas × 3 Senin
  assert.equal(plan.unassigned.length, 0);
  const byWeek = {};
  for (const m of plan.create) (byWeek[m.tanggal] ||= {})[m.kelasId] = m.ruangId;
  for (const week of Object.values(byWeek)) assert.equal(new Set(Object.values(week)).size, 3, "tidak ada ruang ganda");
  // Kelas X-A berpindah ruang setiap minggu dan mengunjungi ketiga ruang.
  const xa = Object.keys(byWeek).sort().map((d) => byWeek[d].KA);
  assert.equal(new Set(xa).size, 3);
  assert.equal(L.logicDetectConflicts_(plan.create.map((m, i) => ({ ...m, id: "M" + i }))).length, 0);
});

test("rotasi per pertemuan & ruang tetap", () => {
  const twoSlots = [
    { id: "A1", kelasId: "KA", hari: 1, mulai: "08:00", selesai: "09:00", mapel: "Fisika", aktif: true },
    { id: "A2", kelasId: "KA", hari: 3, mulai: "08:00", selesai: "09:00", mapel: "Kimia", aktif: true },
  ];
  const plan = L.logicPlanSchedule_({ slots: twoSlots, classes: [classes[0]], rooms, existing: [], startDate: "2026-12-07", endDate: "2026-12-13", rotationUnit: "PERTEMUAN" });
  assert.equal(plan.create.length, 2);
  assert.notEqual(plan.create[0].ruangId, plan.create[1].ruangId);

  const fixed = [{ ...classes[0], modeRuang: "TETAP", ruangTetapId: "R3" }];
  const plan2 = L.logicPlanSchedule_({ slots: twoSlots, classes: fixed, rooms, existing: [], startDate: "2026-12-07", endDate: "2026-12-20" });
  assert.ok(plan2.create.every((m) => m.ruangId === "R3"));
});

test("kapasitas ruang & kekurangan ruang ditandai KONFLIK", () => {
  const big = [{ ...classes[0], jumlahSiswa: 30 }, classes[1], classes[2]];
  const roomsCap = [{ ...rooms[0], kapasitas: 35 }, rooms[1]];
  const plan = L.logicPlanSchedule_({ slots, classes: big, rooms: roomsCap, existing: [], startDate: "2026-12-07", endDate: "2026-12-07" });
  const ka = plan.create.find((m) => m.kelasId === "KA");
  assert.equal(ka.ruangId, "R1", "kelas besar hanya muat di ruang berkapasitas 35");
  assert.equal(plan.unassigned.length, 1, "2 ruang untuk 3 kelas bersamaan → 1 tanpa ruang");
  assert.equal(plan.unassigned[0].status, "KONFLIK");
});

test("pertemuan manual/terkunci tidak diubah, ruangnya dihormati, dan sinkronisasi pola", () => {
  const existing = [
    { id: "M1", slotId: "S0", kelasId: "KA", tanggal: "2026-12-07", mulai: "15:30", selesai: "17:00", mapel: "Matematika", trainerId: "T0", ruangId: "R2", status: "TERJADWAL", sumber: "MANUAL", terkunci: true },
    { id: "M2", slotId: "S1", kelasId: "KB", tanggal: "2026-12-07", mulai: "15:30", selesai: "17:00", mapel: "Lama", trainerId: "T1", ruangId: "R1", status: "TERJADWAL", sumber: "OTOMATIS", terkunci: false },
    { id: "M3", slotId: "SX", kelasId: "KB", tanggal: "2026-12-08", mulai: "10:00", selesai: "11:00", mapel: "Dihapus", trainerId: "T1", ruangId: "R1", status: "TERJADWAL", sumber: "OTOMATIS", terkunci: false },
    { id: "M4", slotId: "S2", kelasId: "KC", tanggal: "2026-12-07", mulai: "15:30", selesai: "17:00", mapel: "Matematika", trainerId: "T2", ruangId: "", status: "BATAL", sumber: "MANUAL", terkunci: true },
  ];
  const plan = L.logicPlanSchedule_({ slots, classes, rooms, existing, startDate: "2026-12-07", endDate: "2026-12-08", reassign: true });
  assert.equal(plan.create.length, 0, "slot yang sudah punya pertemuan (termasuk yang dibatalkan) tidak dibuat ulang");
  assert.deepEqual([...plan.remove.map((m) => m.id)], ["M3"], "pertemuan dari pola yang dihapus ikut dihapus");
  const u2 = plan.update.find((u) => u.id === "M2");
  assert.equal(u2.mapel, "Matematika", "disinkronkan dengan pola");
  assert.notEqual(u2.ruangId, "R2", "tidak memakai ruang milik pertemuan manual");
  assert.ok(!plan.update.some((u) => u.id === "M1" || u.id === "M4"));
});

test("deteksi konflik", () => {
  const ms = [
    { id: "a", tanggal: "2026-12-07", mulai: "08:00", selesai: "10:00", ruangId: "R1", trainerId: "T1", kelasId: "K1", status: "TERJADWAL" },
    { id: "b", tanggal: "2026-12-07", mulai: "09:00", selesai: "11:00", ruangId: "R1", trainerId: "T1", kelasId: "K2", status: "TERJADWAL" },
    { id: "c", tanggal: "2026-12-07", mulai: "09:00", selesai: "11:00", ruangId: "", trainerId: "T9", kelasId: "K3", status: "TERJADWAL" },
    { id: "d", tanggal: "2026-12-07", mulai: "09:00", selesai: "11:00", ruangId: "R1", trainerId: "T1", kelasId: "K1", status: "BATAL" },
  ];
  const jenis = [...L.logicDetectConflicts_(ms).map((c) => c.jenis)].sort();
  assert.deepEqual(jenis, ["RUANG", "TANPA_RUANG", "TRAINER"]);
});

test("penilaian kuis PG + esai", () => {
  const qs = [
    { id: "q1", tipe: "PG", kunci: 2, bobot: 1 },
    { id: "q2", tipe: "PG", kunci: 0, bobot: 1 },
    { id: "q3", tipe: "ESAI", bobot: 2 },
  ];
  const r1 = L.logicGradeQuiz_(qs, { q1: "2", q2: 1, q3: "jawaban" }, {});
  assert.equal(r1.poinPG, 1);
  assert.equal(r1.perluDinilai, true);
  assert.equal(r1.nilai, 25);
  const r2 = L.logicGradeQuiz_(qs, { q1: 2, q2: 0 }, { q3: 5 });
  assert.equal(r2.poinEsai, 2, "skor esai dibatasi bobot");
  assert.equal(r2.nilai, 100);
  assert.equal(r2.perluDinilai, false);
  assert.equal(L.logicGradeQuiz_([], {}, {}).nilai, 0);
});

test("pilihan yang menunjuk huruf pilihan lain dikenali (tidak ikut diacak)", () => {
  const ya = ["A dan B benar", "a dan b benar", "A, B, dan C benar", "A,B,C benar", "Jawaban A dan C benar", "jawaban B benar", "Semua benar kecuali C", "Hanya A yang benar", "(A) dan (C)", "A & C",
    "A atau B", "A dan/atau B", "B", "C.", "(d)", "Pilihan A", "Both A and B", "A benar", "B saja", "<b>A</b> dan <b>B</b> benar", "“A” dan “C” benar", "a) dan c)", "A s.d. C benar", "Jawaban: C",
    "A\u00a0dan\u00a0B\u00a0benar", "A dan\nB benar", "semua benar, kecuali a", "hanya b yang benar"];
  const tidak = ["mitokondria", "1, 2, dan 3", "(1) dan (3)", "Ekonomi dan budaya", "vitamin C", "x = a + b", "DNA dan RNA", "C dan O", "CO₂ dan O₂", "Semua benar", "$a, b$ dan $c$", "", "Bank BCA", "benar dan salah",
    "pada suhu 25 °C", "hanya air", "kecuali besi", "20 A", "Edi, Beni, dan Cici", "C<sub>6</sub>H<sub>12</sub>O<sub>6</sub> dan O<sub>2</sub>", "[GAMBAR 1]", "e-commerce dan e-learning",
    "only a few people", "except a dog"];
  assert.deepEqual(ya.filter((x) => !L.logicSebutHuruf_(x, 5)), []);
  assert.deepEqual(tidak.filter((x) => L.logicSebutHuruf_(x, 5)), []);
  assert.equal(L.logicSebutHuruf_("D dan E", 3), false, "bukan huruf pilihan bila pilihannya hanya A–C");

  const tetap = ["Semua benar", "Semua jawaban benar", "semua jawaban di atas benar", "Semuanya salah", "Tidak ada jawaban yang benar", "Tidak ada", "Benar semua", "All of the above", "Kedua jawaban di atas benar",
    "Keduanya salah", "Jawaban di atas benar semua", "Jawaban tidak ada yang benar"];
  const bergerak = ["Semua siswa yang rajin lulus ujian", "Semua peserta memakai kartu", "benar", "Tidak ada tumbuhan yang berfotosintesis", "Kedua benda bergerak searah", "suhu di atas 100 °C"];
  assert.deepEqual([...tetap, ...bergerak].filter((x) => L.logicOpsiMenetap_(x)), tetap);

  const menyebut = ["Jadi, jawaban yang benar adalah C", "Jawaban: B", "jawabannya C.", "Kunci: D", "opsi B salah karena terbalik", "A. Salah, karena …\nB. Benar", "Maka jawabannya adalah (D).", "Jadi yang tepat adalah C.", "Nilainya 25. (C)", "x = 5 → B"];
  const netral = ["Disahkan PPKI pada 18 Agustus 1945.", "", "Vitamin C larut dalam air.", "Jawaban dihitung dari 25% × 1.200 = 300.", "Atom karbon (C₆) stabil."];
  assert.deepEqual([...menyebut, ...netral].filter((x) => L.logicBahasSebutHuruf_(x, 5)), menyebut);
});

test("urutan pilihan acak: soal biasa seperti sebelumnya, pilihan penutup tetap di tempatnya", () => {
  const u = (opsi, benih, tanya = "Pilih yang benar") => { const r = L.logicUrutOpsi_(opsi, tanya, benih); return r && [...r]; };
  const susunan = new Set();
  for (let i = 0; i < 200; i++) {
    const b = "j" + i + ":q1";
    assert.deepEqual(u(["satu", "dua", "tiga", "empat"], b), [...L.logicShuffle_([0, 1, 2, 3], b)], "ujian yang sedang berjalan tidak berubah urutannya");
    const r = u(["satu", "Semua benar", "dua", "tiga"], b);
    assert.equal(r[1], 1);
    assert.deepEqual([...r].sort(), [0, 1, 2, 3]);
    susunan.add(r.join(""));
  }
  assert.equal(susunan.size, 6, "tiga pilihan lainnya tetap teracak");
  assert.equal(u(["satu", "dua", "A dan B benar"], "x"), null);
  assert.equal(u(["x", "y", "z"], "x", "Pilihlah A jika (1), (2), dan (3) benar"), null);
  assert.equal(u(["x", "y"], "x", "Petunjuk: A. Jika pernyataan benar dan alasan benar\nB. Jika pernyataan benar dan alasan salah"), null);
  assert.equal(u(["x", "y"], "x", "Bila pernyataan benar, jawablah A"), null);
  assert.notEqual(u(["x", "y"], "x", "Tentukan nilai x jika y = 2"), null);
  assert.notEqual(u(["x", "y"], "x", "Tentukan bayangan titik A jika dicerminkan terhadap sumbu X"), null);
  // Label pada gambar soal, dan pilihan yang menunjuk pilihan di atasnya.
  assert.equal(u(["Gambar A", "Gambar B", "Gambar C"], "x"), null);
  assert.notEqual(u(["vitamin A", "protein", "lemak"], "x"), null);
  assert.equal(u(["satu", "dua", "tiga", "Kedua jawaban di atas benar"], "x")[3], 3);
  assert.equal(u(["satu", "dua", "Kedua jawaban di atas benar", "tiga"], "x"), null, "pilihan di atasnya harus tetap di atas");
});

test("statistik & analisis butir", () => {
  const s = L.logicStats_([80, 60, 90, NaN], 70);
  assert.deepEqual({ ...s }, { jumlah: 3, rataRata: 76.67, tertinggi: 90, terendah: 60, tuntas: 2, persenTuntas: 67 });
  assert.equal(L.logicStats_([], 70).rataRata, null);
  const ia = L.logicItemAnalysis_(
    [{ id: "q1", tipe: "PG", kunci: 1, opsi: ["a", "b", "c"], pertanyaan: "?" }, { id: "q2", tipe: "ESAI" }],
    [{ jawaban: { q1: 1 } }, { jawaban: { q1: 0 } }, { jawaban: {} }],
  );
  assert.equal(ia.length, 1);
  assert.equal(ia[0].persenBenar, 33);
  assert.deepEqual([...ia[0].sebaran], [1, 1, 0]);
});

test("impor siswa massal", () => {
  const cls = [{ id: "K1", nama: "X-A" }, { id: "K2", nama: "UTBK Intensif" }];
  const r = L.logicParseImport_("nama;username;kelas;sandi\nAni Lestari; ANI01 ; x-a|UTBK Intensif;\nBudi,budi02,X-A,rahasia1\nCitra;\nDodi;dodi;Kelas Z", cls);
  assert.equal(r.rows.length, 2);
  assert.deepEqual([...r.rows[0].kelasIds], ["K1", "K2"]);
  assert.equal(r.rows[0].username, "ani01");
  assert.equal(r.rows[1].sandi, "rahasia1");
  assert.equal(r.errors.length, 2);
});

test("pengingat WhatsApp: jatuh tempo H-1 & hari-H, tanpa duplikat, menghormati jeda & status", () => {
  // Zona waktu tetap UTC+7 untuk tes.
  const due = (p) => JSON.parse(JSON.stringify(L.logicDueReminders_(p)));
  const toMs = (tgl, jam) => Date.parse(tgl + "T" + jam + ":00+07:00");
  const classes = { kA: { aktif: true, waGrup: "1@g.us" }, kB: { aktif: true, waGrup: "" }, kC: { aktif: true, waGrup: "3@g.us", waDijeda: true } };
  const meetings = [
    { id: "m1", kelasId: "kA", tanggal: "2026-12-08", mulai: "15:30", status: "TERJADWAL" },
    { id: "m2", kelasId: "kA", tanggal: "2026-12-08", mulai: "08:00", status: "TERJADWAL" },
    { id: "m3", kelasId: "kA", tanggal: "2026-12-08", mulai: "19:00", status: "BATAL" },
    { id: "m4", kelasId: "kB", tanggal: "2026-12-08", mulai: "15:30", status: "TERJADWAL" },
    { id: "m5", kelasId: "kC", tanggal: "2026-12-08", mulai: "15:30", status: "TERJADWAL" },
  ];
  const base = { meetings, classes, toMs, h1: { aktif: true, jam: "19:00" }, hariH: { aktif: true, menit: 120 }, sent: {} };
  assert.deepEqual(due({ ...base, now: toMs("2026-12-07", "18:59") }), []);
  const h1 = due({ ...base, now: toMs("2026-12-07", "19:00") });
  assert.equal(h1.length, 1);
  assert.equal(h1[0].jenis, "H1");
  assert.equal(h1[0].kunciUnik, "H1|kA|2026-12-08");
  assert.deepEqual([...h1[0].pertemuanIds], ["m2", "m1"], "urut jam, tanpa yang batal");
  assert.deepEqual(due({ ...base, now: toMs("2026-12-07", "19:30"), sent: { "H1|kA|2026-12-08": true } }), []);
  assert.deepEqual(due({ ...base, now: toMs("2026-12-07", "22:01") }), [], "lewat jendela 3 jam");

  const pagi = due({ ...base, now: toMs("2026-12-08", "06:00") });
  assert.deepEqual(pagi.map((x) => x.kunciUnik), ["HH|m2|2026-12-08|08:00"]);
  const siang = due({ ...base, now: toMs("2026-12-08", "14:00"), sent: { "HH|m2|2026-12-08|08:00": true } });
  assert.deepEqual(siang.map((x) => x.kunciUnik), ["HH|m1|2026-12-08|15:30"]);
  assert.deepEqual(due({ ...base, now: toMs("2026-12-08", "15:30") }), [], "sudah mulai");
  // Jadwal dipindah → kunci baru → pengingat dikirim lagi untuk jam yang baru.
  const pindah = meetings.map((m) => (m.id === "m1" ? { ...m, mulai: "16:00" } : m));
  assert.deepEqual(
    due({ ...base, meetings: pindah, now: toMs("2026-12-08", "14:30"), sent: { "HH|m1|2026-12-08|15:30": true } }).map((x) => x.kunciUnik),
    ["HH|m1|2026-12-08|16:00"],
  );
  assert.deepEqual(due({ ...base, h1: { aktif: false }, hariH: { aktif: false }, now: toMs("2026-12-08", "14:00") }), []);
});

test("pesan WhatsApp: templat, tanggal panjang, normalisasi tujuan", () => {
  assert.equal(L.logicTanggalPanjang_("2026-12-07"), "7 Desember 2026");
  assert.equal(L.logicIsiTemplat_("Halo {kelas} {x} {kosong}", { kelas: "X IPA 1", kosong: "" }), "Halo X IPA 1 {x} ");
  assert.equal(L.logicNormalWaTujuan_("0812-3456-7890"), "6281234567890");
  assert.equal(L.logicNormalWaTujuan_("+62 812 3456 7890"), "6281234567890");
  assert.equal(L.logicNormalWaTujuan_("120363043210987654@g.us"), "120363043210987654@g.us");
  assert.equal(L.logicNormalWaTujuan_("120363043210987654"), "120363043210987654@g.us");
  assert.equal(L.logicNormalWaTujuan_("grup kelas"), "");
  assert.equal(L.logicNormalWaTujuan_("123"), "");
});

test("ruang cadangan hanya dipakai bila kelas bersamaan melebihi ruang utama", () => {
  // Data Nura: Ruang 1, Ruang 4, Teras Cafe (utama) + Ruang 2 (cadangan)
  const nura = [
    { id: "R1", nama: "Ruang 1", aktif: true, urutan: 1 },
    { id: "R4", nama: "Ruang 4", aktif: true, urutan: 2 },
    { id: "TC", nama: "Teras Cafe", aktif: true, urutan: 3 },
    { id: "R2", nama: "Ruang 2", aktif: true, urutan: 4, cadangan: true },
  ];
  const empat = [...classes, { id: "KD", nama: "Kedinasan", aktif: true, modeRuang: "ROTASI", jumlahSiswa: 10 }];
  const slot = (c, hari, mulai = "15:30", selesai = "17:00") => ({ id: `S-${c.id}-${hari}-${mulai}`, kelasId: c.id, hari, mulai, selesai, mapel: "M", aktif: true });
  const pola = [
    // Senin: 3 kelas bersamaan → hanya ruang utama
    ...classes.map((c) => slot(c, 1)),
    // Rabu: 4 kelas bersamaan → ruang cadangan ikut dipakai
    ...empat.map((c) => slot(c, 3)),
    // Jumat: 3 kelas jam 15:30 + 1 kelas jam 19:00 → tetap tanpa ruang cadangan
    ...classes.map((c) => slot(c, 5)),
    slot(empat[3], 5, "19:00", "20:30"),
  ];
  const plan = L.logicPlanSchedule_({ slots: pola, classes: empat, rooms: nura, existing: [], startDate: "2026-12-07", endDate: "2027-01-03" });
  assert.equal(plan.unassigned.length, 0);
  const hari = (m) => L.logicWeekday_(m.tanggal);
  const senin = plan.create.filter((m) => hari(m) === 1);
  const rabu = plan.create.filter((m) => hari(m) === 3);
  const jumat = plan.create.filter((m) => hari(m) === 5);
  assert.ok(senin.every((m) => m.ruangId !== "R2"), "Senin (3 kelas) tidak memakai Ruang 2");
  assert.ok(jumat.every((m) => m.ruangId !== "R2"), "Jumat (3 kelas bersamaan + 1 malam) tidak memakai Ruang 2");
  for (const tgl of new Set(rabu.map((m) => m.tanggal))) {
    const r = rabu.filter((m) => m.tanggal === tgl).map((m) => m.ruangId);
    assert.deepEqual([...r].sort(), ["R1", "R2", "R4", "TC"], "Rabu (4 kelas) memakai keempat ruang");
  }
  // Ruang 2 digilir antarkelas, tidak selalu kelas yang sama.
  assert.ok(new Set(rabu.filter((m) => m.ruangId === "R2").map((m) => m.kelasId)).size > 1);
  // Ruang utama tetap bergiliran: kelas X-A mengunjungi ketiga ruang utama pada hari Senin.
  assert.equal(new Set(senin.filter((m) => m.kelasId === "KA").map((m) => m.ruangId)).size, 3);
  assert.equal(L.logicDetectConflicts_(plan.create.map((m, i) => ({ ...m, id: "M" + i }))).length, 0);
});

test("rotasi mapel 3× sepekan bergantian & trainer otomatis dari pengampu", () => {
  const reguler = ["Matematika", "Fisika", "Kimia", "Biologi", "Bahasa Inggris", "Bahasa Indonesia"];
  const kls = [
    { id: "X", nama: "X Reguler", jenjang: "Kelas X", aktif: true, modeRuang: "ROTASI", rotasiMapel: reguler, mulaiRotasi: "2026-12-09" },
    { id: "XII", nama: "XII Reguler", jenjang: "XII", aktif: true, modeRuang: "ROTASI", rotasiMapel: reguler, mulaiRotasi: "2026-12-07" },
  ];
  const pengampu = [
    { mapel: "Matematika", jenjang: "", trainerId: "asmar" },
    { mapel: "Fisika", jenjang: "", trainerId: "miswar" },
    { mapel: "Kimia", jenjang: "", trainerId: "wahyuni" },
    { mapel: "Biologi", jenjang: "", trainerId: "novita" },
    { mapel: "bahasa  inggris", jenjang: "Kelas X", trainerId: "yoga" },
    { mapel: "Bahasa Inggris", jenjang: "XI", trainerId: "yoga" },
    { mapel: "Bahasa Inggris", jenjang: "Kelas XII", trainerId: "riana" },
    { mapel: "Bahasa Indonesia", jenjang: "", trainerId: "meylissa" },
  ];
  const s = (k, hari) => ({ id: `${k}-${hari}`, kelasId: k, hari, mulai: "15:30", selesai: "17:00", mapel: "", trainerId: "", aktif: true });
  const pola = [s("X", 1), s("X", 3), s("X", 5), s("XII", 2), s("XII", 4), s("XII", 6)];
  const plan = L.logicPlanSchedule_({ slots: pola, classes: kls, pengampu, rooms, existing: [], startDate: "2026-12-07", endDate: "2026-12-20" });
  const J = (v) => JSON.parse(JSON.stringify(v));
  const urut = (k) => J(plan.create).filter((m) => m.kelasId === k).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const x = urut("X");
  assert.deepEqual(x.map((m) => m.mapel), reguler, "2 pekan × 3 pertemuan = keenam mapel bergantian");
  assert.deepEqual(x.map((m) => m.trainerId), ["asmar", "miswar", "wahyuni", "novita", "yoga", "meylissa"]);
  assert.equal(urut("XII").find((m) => m.mapel === "Bahasa Inggris").trainerId, "riana", "Bahasa Inggris kelas XII → Riana");
  assert.equal(L.logicCariPengampu_(pengampu, "Bahasa Inggris", "kelas xi"), "yoga");
  assert.equal(L.logicCariPengampu_(pengampu, "Sejarah", "Kelas X"), "");

  // Pekan berikutnya melanjutkan siklus; menambah pengampu memperbarui pertemuan otomatis yang sudah ada.
  const lanjut = L.logicPlanSchedule_({ slots: pola, classes: kls, pengampu, rooms, existing: [], startDate: "2026-12-21", endDate: "2026-12-27" });
  assert.deepEqual(J(lanjut.create).filter((m) => m.kelasId === "X").map((m) => m.mapel), reguler.slice(0, 3));
  const ada = x.map((m, i) => ({ ...m, id: "M" + i, trainerId: "" }));
  const sinkron = L.logicPlanSchedule_({ slots: pola.filter((p) => p.kelasId === "X"), classes: kls, pengampu, rooms, existing: ada, startDate: "2026-12-07", endDate: "2026-12-20" });
  assert.equal(sinkron.create.length, 0);
  assert.equal(sinkron.update.filter((u) => u.trainerId).length, 6, "trainer terisi dari pengampu");

  // Pola dengan mapel tertentu tidak ikut bergilir; trainer pola lebih diutamakan daripada pengampu.
  const campur = [{ ...s("X", 1), mapel: "Tryout", trainerId: "admin" }, s("X", 3)];
  const p2 = L.logicPlanSchedule_({ slots: campur, classes: kls, pengampu, rooms, existing: [], startDate: "2026-12-07", endDate: "2026-12-20" });
  assert.deepEqual(J(p2.create).map((m) => m.mapel + ":" + m.trainerId).sort(), ["Fisika:miswar", "Matematika:asmar", "Tryout:admin", "Tryout:admin"].sort());
  assert.deepEqual(JSON.parse(JSON.stringify(L.logicPratinjauRotasi_(reguler, 3, 3))), [reguler.slice(0, 3), reguler.slice(3), reguler.slice(0, 3)]);
});

// ---------------------------------------------------------------------------
// Jadwal dari file: ruang bergiliran merata, ruang cadangan hanya untuk kelas ke-4
// ---------------------------------------------------------------------------

const RUANG = [["r1", "Ruang 1"], ["r4", "Ruang 4"], ["tc", "Teras Cafe"], ["r2", "Ruang 2", true]].map(([id, nama, cadangan]) => ({ id, nama, kapasitas: "", cadangan: !!cadangan }));
/** Enam kelas, tiga malam sepekan; Selasa dan Jumat empat kelas belajar bersamaan (3, 4, 3, 2, 4, 2 kelas dari Senin sampai Sabtu). */
const MALAM = { Anggrek: [1, 3, 5], Cempaka: [1, 2, 4], Dahlia: [2, 3, 6], Kenanga: [2, 5, 6], Mawar: [1, 3, 5], Melati: [2, 4, 5] };
const jadwalMalam = (pekan, ubah = (x) => x) =>
  Object.entries(MALAM).flatMap(([kelas, hari]) =>
    Array.from({ length: pekan }, (_, p) => hari.map((h) => ubah({ id: `${kelas}-${p}-${h}`, kelasId: kelas, tanggal: L.logicAddDays_("2027-02-01", p * 7 + h - 1), mulai: "19:00", selesai: "20:30", ruangId: "", status: "TERJADWAL" }))).flat());
const kelasMalam = (ubah = {}) => Object.fromEntries(Object.keys(MALAM).map((k) => [k, { id: k, nama: k, jumlahSiswa: 10, modeRuang: "ROTASI", ruangTetapId: "", ...ubah[k] }]));
const bagiRuang = (meetings, lain = {}) => {
  const hasil = L.logicBagiRuang_({ meetings, occupying: [], riwayat: [], rooms: RUANG, classById: kelasMalam(), ...lain });
  return meetings.map((m) => ({ ...m, ruangId: hasil.get(m) }));
};
const kelompok = (list, kunci) => { const out = {}; for (const x of list) (out[kunci(x)] ||= []).push(x); return out; };
const pakai = (list) => { const n = { r1: 0, r4: 0, tc: 0, r2: 0 }; for (const m of list) n[m.ruangId]++; return n; };

test("ruang jadwal dari file: merata per kelas, cadangan hanya pada malam dengan empat kelas", () => {
  for (const pekan of [1, 2, 3, 8]) {
    const m = bagiRuang(jadwalMalam(pekan));
    for (const [tanggal, list] of Object.entries(kelompok(m, (x) => x.tanggal))) {
      const ruang = list.map((x) => x.ruangId);
      assert.ok(ruang.every(Boolean), "semua kelas kebagian ruang");
      assert.equal(new Set(ruang).size, ruang.length, tanggal + ": satu ruang untuk satu kelas");
      assert.equal(ruang.includes("r2"), list.length === 4, tanggal + ": Ruang 2 hanya bila empat kelas semalam");
    }
    const perKelas = kelompok(m, (x) => x.kelasId);
    for (const [kelas, list] of Object.entries(perKelas)) {
      const n = pakai(list);
      assert.ok(Math.max(n.r1, n.r4, n.tc) - Math.min(n.r1, n.r4, n.tc) <= 1, `${kelas}, ${pekan} pekan: ${JSON.stringify(n)}`);
    }
    // Tidak di ruang yang sama dua kali berturut-turut; pada masa yang panjang sesekali tidak terhindarkan demi pembagian yang merata.
    const berturut = Object.values(perKelas).flatMap((list) => list.filter((x, i) => i && list[i - 1].ruangId === x.ruangId));
    assert.ok(berturut.length <= (pekan > 3 ? m.length * 0.03 : 0), `${pekan} pekan: ${berturut.length} kali berturut-turut`);
    const cadangan = Object.values(perKelas).map((l) => pakai(l).r2);
    assert.ok(Math.max(...cadangan) - Math.min(...cadangan) <= 1, `${pekan} pekan: ruang cadangan bergiliran ${cadangan}`);
  }
});

test("ruang jadwal dari file: selisihnya paling banyak satu pada susunan kelas apa pun", () => {
  let benih = 9;
  const acak = (n) => (benih = (benih * 48271) % 2147483647) % n;
  for (let i = 0; i < 120; i++) {
    const pekan = 1 + (i % 4);
    const isi = Array(6).fill(0);
    const kelas = Array.from({ length: 4 + acak(5) }, (_, k) => "Kelas " + "ABCDEFGH"[k]);
    const m = bagiRuang(kelas.flatMap((k) => {
      const hari = [0, 1, 2, 3, 4, 5].map((h) => [acak(100), h]).sort((a, b) => a[0] - b[0]).map((x) => x[1]).filter((h) => isi[h] < 4).slice(0, 3);
      hari.forEach((h) => isi[h]++);
      return Array.from({ length: pekan }, (_, p) => hari.map((h) => ({ kelasId: k, tanggal: L.logicAddDays_("2027-02-01", p * 7 + h), mulai: "19:00", selesai: "20:30", ruangId: "", status: "TERJADWAL" }))).flat();
    }), { classById: Object.fromEntries(kelas.map((k) => [k, { nama: k, jumlahSiswa: 10 }])) });
    for (const l of Object.values(kelompok(m, (x) => x.tanggal))) {
      assert.equal(new Set(l.map((x) => x.ruangId)).size, l.length);
      assert.equal(l.some((x) => x.ruangId === "r2"), l.length === 4);
    }
    for (const [k, l] of Object.entries(kelompok(m, (x) => x.kelasId))) {
      const n = pakai(l);
      assert.ok(Math.max(n.r1, n.r4, n.tc) - Math.min(n.r1, n.r4, n.tc) <= 1, `susunan ${i}, ${pekan} pekan, ${k}: ${JSON.stringify(n)}`);
    }
  }
});

test("ruang jadwal dari file: melanjutkan masa sebelumnya dan menghormati yang sudah tetap", () => {
  // Kelas yang sering kebagian ruang cadangan pada masa lalu tidak mendapatkannya lagi lebih dulu.
  const selasa = jadwalMalam(1).filter((m) => m.tanggal === "2027-02-02");
  const lalu = (kelasId, ruangId, hari) => ({ kelasId, ruangId, tanggal: L.logicAddDays_("2027-01-25", hari), mulai: "19:00", selesai: "20:30", status: "SELESAI" });
  for (const korban of ["Cempaka", "Dahlia", "Kenanga"]) {
    const riwayat = selasa.flatMap((m) => (m.kelasId === korban ? [] : [lalu(m.kelasId, "r2", 0), lalu(m.kelasId, "r1", 3)]));
    assert.equal(bagiRuang(selasa, { riwayat }).find((m) => m.ruangId === "r2").kelasId, korban);
  }
  // Giliran berlanjut: terakhir di Ruang 4, jadi berikutnya Teras Cafe.
  const [satu] = jadwalMalam(1).filter((m) => m.kelasId === "Melati");
  assert.equal(bagiRuang([satu], { riwayat: [lalu("Melati", "r4", 4)] })[0].ruangId, "tc");
  // Pertemuan yang ruangnya sudah ditentukan (di file atau dikunci admin) tidak ditabrak dan ikut dihitung.
  const semua = jadwalMalam(2);
  const tetap = semua.filter((m) => m.kelasId === "Anggrek").map((m) => ({ ...m, ruangId: "r1" }));
  const lain = bagiRuang(semua.filter((m) => m.kelasId !== "Anggrek"), { occupying: tetap });
  for (const m of lain) assert.ok(!tetap.some((t) => t.tanggal === m.tanggal && t.ruangId === m.ruangId));
  // Yang dibatalkan tidak menahan ruang.
  assert.equal(bagiRuang([satu], { occupying: [{ ...satu, id: "x", kelasId: "Mawar", ruangId: "tc", status: "BATAL" }], riwayat: [lalu("Melati", "r4", 4)] })[0].ruangId, "tc");
});

test("ruang jadwal dari file: ruang tetap kelas, kapasitas, sesi menyambung, dan ruang yang tidak cukup", () => {
  const dua = jadwalMalam(2);
  const m = bagiRuang(dua, { classById: kelasMalam({ Mawar: { modeRuang: "TETAP", ruangTetapId: "r4" } }) });
  assert.ok(m.filter((x) => x.kelasId === "Mawar").every((x) => x.ruangId === "r4"), "kelas beruang tetap tidak digilir");
  assert.ok(Object.values(kelompok(m, (x) => x.tanggal)).every((l) => new Set(l.map((x) => x.ruangId)).size === l.length));

  const kecil = RUANG.map((r) => (r.id === "tc" ? { ...r, kapasitas: 8 } : r));
  const besar = bagiRuang(dua, { rooms: kecil, classById: kelasMalam({ Dahlia: { jumlahSiswa: 8 }, Melati: { jumlahSiswa: 6 } }) });
  assert.ok(besar.every((x) => x.ruangId !== "tc" || ["Dahlia", "Melati"].includes(x.kelasId)), "kelas 10 siswa tidak ditempatkan di ruang untuk 8 orang");

  const sesi = (id, mulai, selesai, tanggal = "2027-02-06") => ({ id, kelasId: "Melati", tanggal, mulai, selesai, ruangId: "", status: "TERJADWAL" });
  const [a, b, c] = bagiRuang([sesi("a", "15:30", "17:00"), sesi("b", "17:15", "18:45"), sesi("c", "15:30", "17:00", "2027-02-08")]);
  assert.equal(a.ruangId, b.ruangId, "dua sesi menyambung: tetap di ruang yang sama");
  assert.notEqual(b.ruangId, c.ruangId);

  const tanpa = bagiRuang(["Anggrek", "Cempaka", "Dahlia", "Kenanga", "Mawar"].map((k) => ({ id: k, kelasId: k, tanggal: "2027-02-02", mulai: "19:00", selesai: "20:30", ruangId: "", status: "TERJADWAL" })));
  assert.equal(tanpa.filter((x) => !x.ruangId).length, 1, "lima kelas untuk empat ruang: satu dibiarkan tanpa ruang agar terlihat admin");
  assert.equal(new Set(tanpa.map((x) => x.ruangId)).size, 5);
  assert.equal(bagiRuang(dua, { rooms: [] }).filter((x) => x.ruangId).length, 0);
});

test("pasangan berbiaya terkecil", () => {
  assert.deepEqual([...L.logicPasangkan_([[4, 1, 3], [2, 0, 5], [3, 2, 2]])], [1, 0, 2]);
  assert.deepEqual([...L.logicPasangkan_([[1, 9, 9, 9], [1, 5, 9, 2]])], [0, 3]);
  assert.deepEqual([...L.logicPasangkan_([])], []);
  // Dibandingkan dengan mencoba semua kemungkinan.
  let benih = 5;
  const acak = () => (benih = (benih * 48271) % 2147483647) % 20;
  const terkecil = (biaya, baris, sisa) => (baris === biaya.length ? 0 : Math.min(...sisa.map((k) => biaya[baris][k] + terkecil(biaya, baris + 1, sisa.filter((x) => x !== k)))));
  for (let i = 0; i < 200; i++) {
    const n = 1 + (acak() % 4);
    const biaya = Array.from({ length: n }, () => Array.from({ length: n + (i % 3) }, acak));
    const pilih = [...L.logicPasangkan_(biaya)];
    assert.equal(new Set(pilih).size, n);
    assert.equal(pilih.reduce((a, k, b) => a + biaya[b][k], 0), terkecil(biaya, 0, biaya[0].map((_, k) => k)));
  }
});
