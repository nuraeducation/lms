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
