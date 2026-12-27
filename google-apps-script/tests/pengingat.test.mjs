/**
 * Tes pengingat les otomatis v1.10: notifikasi aplikasi (dan HP) beberapa jam sebelum pertemuan dimulai
 * (bawaan 3 jam), untuk siswa kelas & trainer pengajarnya, tanpa duplikat, mengikuti perubahan jadwal.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const ok = (res, msg) => {
  assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
  return res.data;
};
const err = (res, pola) => {
  assert.equal(res.ok, false, "seharusnya gagal");
  if (pola) assert.match(res.error, pola);
};

describe("Pengingat les otomatis", () => {
  const g = createGas();
  const t = {};
  const id = {};
  const m = {};
  let D; // Sabtu berikutnya: data contoh tidak punya jadwal hari Sabtu, jadi tidak ada pengingat lain.
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const jalan = (jam, tanggal) => {
    g.ctx.dbReset_();
    const r = g.ctx.jalankanBerkala_(null, g.ctx.waMs_(tanggal || D, jam));
    g.ctx.dbReset_();
    return JSON.parse(JSON.stringify(r));
  };
  const pengingat = (tok) => ok(g.call("notif.daftar", tok)).item.filter((n) => n.jenis === "PENGINGAT");
  const pertemuan = (data) => ok(g.call("admin.pertemuan.simpan", t.admin, { ruangId: "AUTO", paksa: true, ...data })).id;
  /** Status halaman admin seolah-olah dibuka pada waktu tertentu (bawaan: hari D pukul 08:00). */
  const status = (jam, tanggal) => {
    g.ctx.dbReset_();
    const r = JSON.parse(JSON.stringify(g.ctx.notifStatusPengingat_(g.ctx.waMs_(tanggal || D, jam || "08:00"))));
    g.ctx.dbReset_();
    return r;
  };
  const baris = (pid, jam, tanggal) => status(jam, tanggal).jadwal.find((x) => x.pertemuanId === pid);

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    for (const u of ["rina", "dimas"]) t[u] = masuk(u, "trainer123");
    for (const u of ["ahmad", "siti", "fajar", "nabila", "rizky"]) t[u] = masuk(u, "siswa123");
    for (const u of ["rina", "dimas", "ahmad", "nabila"]) id[u] = ok(g.call("auth.saya", t[u], {})).user.id;
    D = g.ctx.logicAddDays_(g.today(), 1);
    while (g.ctx.logicWeekday_(D) !== 6) D = g.ctx.logicAddDays_(D, 1);
    const { kA, kB } = t.demo.kelas;
    // Dua pertemuan X IPA 1 yang menyambung (jeda 15 menit) dan satu pertemuan XI IPA 2 malam hari.
    m.mat = pertemuan({ kelasId: kA, tanggal: D, mulai: "16:00", selesai: "17:30", mapel: "Matematika", trainerId: id.rina, catatan: "Bawa kalkulator" });
    m.fis = pertemuan({ kelasId: kA, tanggal: D, mulai: "17:45", selesai: "19:00", mapel: "Fisika", trainerId: id.dimas });
    m.kim = pertemuan({ kelasId: kB, tanggal: D, mulai: "19:30", selesai: "21:00", mapel: "Kimia", trainerId: id.dimas });
  });

  it("bawaan: aktif, 3 jam sebelum mulai, trainer ikut; pemicu 10 menit terpasang; hanya admin", () => {
    const s = ok(g.call("notif.pengingat", t.admin));
    assert.ok(Array.isArray(s.jadwal));
    assert.equal(s.aktif, true);
    assert.equal(s.menit, 180);
    assert.equal(s.trainer, true);
    assert.equal(s.pemicuAktif, true);
    const p = g.triggers.filter((x) => x.fn === "otomasiPengingat");
    assert.equal(p.length, 1);
    assert.equal(p[0].everyMinutes, 10);
    const b = baris(m.mat);
    assert.equal(b.status, "MENUNGGU");
    assert.equal(b.kelas, "X IPA 1");
    assert.equal(b.penerima, 4, "ahmad, siti, fajar + rina");
    assert.equal(new Date(b.kirim).getTime(), g.ctx.waMs_(D, "13:00"));
    err(g.call("notif.pengingat", t.rina), /akses/);
    err(g.call("notif.pengingat.simpan", t.rina, { aktif: false, menit: 180 }), /akses/);
  });

  it("tepat 3 jam sebelum kelas: siswa & trainer pengajar menerima satu pengingat; pertemuan berurutan digabung", () => {
    assert.equal(jalan("12:55").pengingatAplikasi, 0, "belum waktunya");
    const r = jalan("13:00");
    assert.equal(r.pengingatAplikasi, 1);
    assert.equal(r.penerimaPengingat, 5, "3 siswa X IPA 1 + Rina + Dimas");

    const [n] = pengingat(t.ahmad);
    assert.equal(n.judul, "Pengingat les hari ini pukul 16:00 — X IPA 1");
    assert.match(n.pesan, /^Kelas X IPA 1 dimulai 3 jam lagi \(hari ini, pukul 16:00\)\./);
    assert.match(n.pesan, /• 16:00–17:30 · Matematika\n {3}📍 .+ · 👤 Rina Kartika, S\.Pd\.\n {3}📝 Bawa kalkulator/);
    assert.match(n.pesan, /• 17:45–19:00 · Fisika/);
    assert.equal(n.tautan, "jadwal");
    assert.equal(n.pengirim, "Sistem");
    assert.equal(n.untuk, "Pesan pribadi");
    for (const u of ["siti", "fajar", "rina", "dimas"]) assert.equal(pengingat(t[u]).length, 1, u);
    for (const u of ["nabila", "rizky", "admin"]) assert.equal(pengingat(t[u]).length, 0, u);

    // Muncul di pemeriksaan ringan (lencana & notifikasi HP Android).
    const rk = ok(g.call("notif.ringkas", t.siti, {}));
    assert.ok(rk.item.some((x) => x.jenis === "PENGINGAT" && /16:00/.test(x.judul)));

    assert.equal(jalan("13:10").pengingatAplikasi, 0, "tidak dikirim dua kali");
    assert.equal(jalan("14:45").pengingatAplikasi, 0, "Fisika 17:45 sudah ikut diingatkan");
    assert.equal(baris(m.fis, "14:45").status, "TERKIRIM");

    const k = jalan("16:30");
    assert.equal(k.pengingatAplikasi, 1, "Kimia XI IPA 2 pukul 19:30");
    assert.equal(k.penerimaPengingat, 2, "Nabila + Dimas");
    assert.match(pengingat(t.nabila)[0].judul, /pukul 19:30 — XI IPA 2/);
    assert.equal(pengingat(t.dimas).length, 2);
    assert.equal(pengingat(t.ahmad).length, 1);
  });

  it("terlambat dibuat (pemicu sempat berhenti): sisa waktu ditulis apa adanya; yang sudah mulai tidak diingatkan", () => {
    const { kU } = t.demo.kelas;
    const a = pertemuan({ kelasId: kU, tanggal: D, mulai: "21:00", selesai: "22:00", mapel: "Penalaran Umum", trainerId: id.rina });
    const r = jalan("19:20");
    assert.equal(r.pengingatAplikasi, 1);
    assert.match(pengingat(t.rizky)[0].pesan, /dimulai 1 jam 40 menit lagi/);
    const b = pertemuan({ kelasId: kU, tanggal: D, mulai: "19:00", selesai: "19:30", mapel: "Kuis", trainerId: id.rina });
    assert.equal(jalan("19:25").pengingatAplikasi, 0, "sudah dimulai");
    assert.equal(baris(b, "19:25").status, "LEWAT");
    ok(g.call("admin.pertemuan.hapus", t.admin, { id: a }));
    ok(g.call("admin.pertemuan.hapus", t.admin, { id: b }));
  });

  it("jadwal dipindah → diingatkan lagi pada waktu barunya; pertemuan dibatalkan tidak diingatkan", () => {
    const { kB } = t.demo.kelas;
    // Kimia (sudah diingatkan untuk 19:30) dipindah ke Minggu 10:00.
    const minggu = g.ctx.logicAddDays_(D, 1);
    ok(g.call("admin.pertemuan.simpan", t.admin, { id: m.kim, kelasId: kB, tanggal: minggu, mulai: "10:00", selesai: "11:30", mapel: "Kimia", trainerId: id.dimas, ruangId: "AUTO", paksa: true }));
    assert.equal(baris(m.kim, "06:00", minggu).status, "MENUNGGU");
    assert.equal(jalan("07:00", minggu).pengingatAplikasi, 1);
    assert.match(pengingat(t.nabila)[0].judul, /^Pengingat les hari ini pukul 10:00 — XI IPA 2$/);

    const batal = pertemuan({ kelasId: kB, tanggal: minggu, mulai: "15:00", selesai: "16:00", mapel: "Biologi", trainerId: id.dimas });
    ok(g.call("admin.pertemuan.status", t.admin, { id: batal, aksi: "BATAL", alasan: "Trainer sakit" }));
    assert.equal(baris(batal, "06:00", minggu), undefined, "tidak ada di daftar pengingat");
    assert.equal(jalan("12:00", minggu).pengingatAplikasi, 0);
    assert.equal(pengingat(t.nabila).length, 2);
  });

  it("PTS: siswa & trainernya menerima pengingat pribadi", () => {
    const tanggal = g.ctx.logicAddDays_(D, 2);
    const q = ok(g.call("siswa.pts.ajukan", t.ahmad, { mapel: "Kimia", topik: "Stoikiometri", tanggal, mulai: "13:00", durasi: 90 })).id;
    ok(g.call("admin.pts.jadwalkan", t.admin, { id: q, tanggal, mulai: "13:00", selesai: "14:30", trainerId: id.rina, ruangId: "AUTO", paksa: true }));
    const r = jalan("10:00", tanggal);
    assert.equal(r.pengingatAplikasi, 1);
    assert.equal(r.penerimaPengingat, 2);
    const n = pengingat(t.ahmad)[0];
    assert.equal(n.judul, "Pengingat PTS hari ini pukul 13:00 — Kimia");
    assert.match(n.pesan, /^Private Tutoring Session untuk Ahmad Fauzi dimulai 3 jam lagi/);
    assert.equal(pengingat(t.rina)[0].judul, n.judul);
    assert.equal(pengingat(t.siti).length, 1, "teman sekelas tidak ikut");
  });

  it("dapat diatur: waktu (mis. 1 jam), tanpa trainer, atau dimatikan (pemicu dilepas bila WhatsApp juga mati)", () => {
    const { kB } = t.demo.kelas;
    err(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 10, trainer: true }), /Waktu pengingat/);
    const s = ok(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 60, trainer: false }));
    assert.equal(s.menit, 60);
    assert.equal(s.trainer, false);
    const tanggal = g.ctx.logicAddDays_(D, 1); // Minggu: tidak ada jadwal contoh lain di sekitar jam ini
    const p = pertemuan({ kelasId: kB, tanggal, mulai: "20:00", selesai: "21:00", mapel: "Fisika", trainerId: id.dimas });
    assert.equal(baris(p, "08:00", g.ctx.logicAddDays_(tanggal, -3)), undefined, "di luar 48 jam ke depan");
    assert.equal(baris(p, "08:00", tanggal).status, "MENUNGGU");
    assert.equal(jalan("18:55", tanggal).pengingatAplikasi, 0);
    const r = jalan("19:00", tanggal);
    assert.equal(r.penerimaPengingat, 1, "hanya Nabila");
    assert.match(pengingat(t.nabila)[0].pesan, /dimulai 1 jam lagi/);

    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: false, menit: 180, trainer: true }));
    assert.equal(g.triggers.some((x) => x.fn === "otomasiPengingat"), false);
    err(g.call("notif.pengingat.jalankan", t.admin, {}), /nonaktif/);
    const p2 = pertemuan({ kelasId: kB, tanggal, mulai: "22:00", selesai: "22:30", mapel: "Kimia", trainerId: id.dimas });
    assert.equal(jalan("21:00", tanggal).pengingatAplikasi, 0);

    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 180, trainer: true }));
    assert.equal(g.triggers.filter((x) => x.fn === "otomasiPengingat").length, 1);
    ok(g.call("admin.pertemuan.hapus", t.admin, { id: p2 }));
  });

  it("tombol 'periksa sekarang' membuat pengingat yang jatuh tempo; pengingat tidak memenuhi daftar Terkirim", () => {
    // Pertemuan yang mulai 2 jam lagi (waktu nyata) langsung masuk jendela 3 jam.
    const nanti = new Date(Date.now() + 2 * 3600e3 + 7 * 3600e3).toISOString();
    const tanggal = nanti.slice(0, 10);
    const mulai = nanti.slice(11, 16);
    if (mulai < "22:00") {
      // Tanpa ruang: pada jam tertentu semua ruang data contoh sudah terpakai.
      const p = pertemuan({ kelasId: t.demo.kelas.kB, tanggal, mulai, selesai: "23:59", mapel: "Bahasa Inggris", trainerId: id.dimas, ruangId: "" });
      const r = ok(g.call("notif.pengingat.jalankan", t.admin, {}));
      assert.ok(r.dibuat >= 1);
      assert.equal(r.status.jadwal.find((x) => x.pertemuanId === p).status, "TERKIRIM");
      assert.equal(ok(g.call("notif.pengingat.jalankan", t.admin, {})).dibuat, 0, "tidak dobel");
    }
    const terkirim = ok(g.call("notif.terkirim", t.admin)).item;
    assert.equal(terkirim.some((n) => n.jenis === "PENGINGAT"), false);
  });

  it("status menampilkan jumlah penerima yang sudah melihat", () => {
    assert.equal(baris(m.mat, "14:00").dilihat, 0);
    const d = ok(g.call("notif.daftar", t.ahmad));
    ok(g.call("notif.dibaca", t.ahmad, { sampai: d.terakhir }));
    const b = baris(m.mat, "14:00");
    assert.equal(b.status, "TERKIRIM");
    assert.equal(b.penerima, 5);
    assert.equal(b.dilihat, 1);
  });

  it("pemicu lama otomasiWhatsApp diganti otomatis saat admin membuka Beranda dan tetap menjalankan pengingat", () => {
    g.ctx.aturPemicuBerkala_(false);
    g.ctx.ScriptApp.newTrigger("otomasiWhatsApp").timeBased().everyMinutes(10).create();
    assert.equal(typeof g.ctx.otomasiWhatsApp().pengingatAplikasi, "number");
    ok(g.call("admin.beranda", t.admin, {}));
    assert.deepEqual(g.triggers.filter((x) => /^otomasi(Pengingat|WhatsApp)$/.test(x.fn)).map((x) => x.fn), ["otomasiPengingat"]);
    const st = ok(g.call("admin.pengaturan", t.admin, {})).otomasi;
    assert.equal(st.berkala, true);
    assert.equal(st.pengingat.menit, 180);
  });

  it("logika: sisa waktu dalam kata-kata", () => {
    const f = (menit) => g.ctx.logicSisaWaktu_(menit * 60000);
    assert.equal(f(180), "3 jam lagi");
    assert.equal(f(171), "2 jam 50 menit lagi");
    assert.equal(f(45), "45 menit lagi");
    assert.equal(f(2), "sebentar lagi");
    assert.equal(f(60), "1 jam lagi");
  });
});
