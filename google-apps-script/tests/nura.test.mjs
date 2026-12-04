/**
 * Tes fitur v1.2: data awal Nura (trainer, ruang prioritas/cadangan, pengampu), rotasi mapel kelas reguler
 * 3× sepekan, dan request Private Tutoring Session (PTS).
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const REGULER = ["Matematika", "Fisika", "Kimia", "Biologi", "Bahasa Inggris", "Bahasa Indonesia"];
const tambahHari = (d, n) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const hariKe = (d) => new Date(d + "T00:00:00Z").getUTCDay() || 7; // 1 = Senin … 7 = Minggu
const seninDari = (d) => tambahHari(d, 1 - hariKe(d));
const pekanKe = (d, acuan) => Math.round((Date.parse(seninDari(d)) - Date.parse(seninDari(acuan))) / (7 * 86400e3));

function alat(g) {
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const err = (res, pola) => {
    assert.equal(res.ok, false, "seharusnya gagal");
    if (pola) assert.match(res.error, pola);
  };
  /** Login akun baru (sandi sementara) lalu ganti sandi; kembalikan token. */
  const masuk = (username, sandi) => {
    const r = ok(g.call("auth.login", null, { username, sandi }), "login " + username);
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: sandi, sandiBaru: "rahasia123", konfirmasi: "rahasia123" }));
    return r.token;
  };
  return { ok, err, masuk };
}

function adminBaru(g, ok) {
  g.ctx.setup();
  const sandiAwal = g.logs.join("\n").match(/kata sandi: (\S+)/)[1];
  const t = ok(g.call("auth.login", null, { username: "admin", sandi: sandiAwal })).token;
  ok(g.call("auth.gantiSandi", t, { sandiLama: sandiAwal, sandiBaru: "admin123", konfirmasi: "admin123" }));
  return t;
}

describe("Data awal Nura, ruang cadangan & rotasi mapel reguler", () => {
  const g = createGas();
  const { ok, err, masuk } = alat(g);
  const s = {};
  const pertemuan = (q = {}) => ok(g.call("admin.pertemuan", s.admin, { dari: seninDari(g.today()), sampai: tambahHari(seninDari(g.today()), 27), ...q })).pertemuan;

  before(() => {
    s.admin = adminBaru(g, ok);
  });

  it("data awal membuat ruang (Ruang 2 cadangan), 7 trainer berakun, dan pengampu; aman dijalankan ulang", () => {
    const pratinjau = ok(g.call("admin.dataAwal.nura", s.admin, { pratinjau: true }));
    assert.deepEqual(pratinjau.ruang.map((r) => r.nama), ["Ruang 1", "Ruang 4", "Teras Cafe", "Ruang 2"]);
    assert.equal(g.sheet("Ruang").getLastRow(), 1, "pratinjau tidak mengubah data");

    const r = ok(g.call("admin.dataAwal.nura", s.admin, {}));
    assert.deepEqual(r.ruangDibuat, ["Ruang 1", "Ruang 4", "Teras Cafe", "Ruang 2"]);
    assert.deepEqual(r.trainerDibuat.map((t) => t.username), ["miswar", "asmar", "wahyuni", "yoga", "riana", "novita", "meylissa"]);
    assert.equal(r.pengampuDibuat, 8);
    s.sandi = Object.fromEntries(r.trainerDibuat.map((t) => [t.username, t.sandi]));
    for (const t of r.trainerDibuat) assert.ok(t.sandi.length >= 8);

    const login = ok(g.call("auth.login", null, { username: "yoga", sandi: s.sandi.yoga }));
    assert.equal(login.user.wajibGantiSandi, true, "trainer wajib mengganti sandi sementara");
    assert.equal(login.user.nama, "Mr. Yoga");

    const ruang = ok(g.call("admin.ruang", s.admin, {}));
    const r2 = ruang.find((x) => x.nama === "Ruang 2");
    assert.equal(r2.cadangan, true);
    assert.equal(ruang.filter((x) => x.cadangan).length, 1);

    const pg = ok(g.call("admin.pengampu", s.admin, {}));
    const cari = (mapel, jenjang) => pg.pengampu.find((x) => x.mapel === mapel && x.jenjang === jenjang)?.trainerNama;
    assert.equal(cari("Bahasa Inggris", "Kelas X"), "Mr. Yoga");
    assert.equal(cari("Bahasa Inggris", "Kelas XI"), "Mr. Yoga");
    assert.equal(cari("Bahasa Inggris", "Kelas XII"), "Riana");
    assert.equal(cari("Fisika", ""), "Mr. Miswar");
    assert.deepEqual(pg.mapelReguler, REGULER);
    s.trainer = Object.fromEntries(pg.trainer.map((t) => [t.username || t.nama, t.id]));
    s.id = Object.fromEntries(ok(g.call("admin.pengguna", s.admin, { peran: "TRAINER" })).map((u) => [u.username, u.id]));

    // Diulang: tidak ada yang digandakan.
    const lagi = ok(g.call("admin.dataAwal.nura", s.admin, {}));
    assert.deepEqual([lagi.ruangDibuat, lagi.trainerDibuat, lagi.pengampuDibuat], [[], [], 0]);
    assert.equal(lagi.trainerAda.length, 7);
    assert.equal(ok(g.call("admin.pengampu", s.admin, {})).pengampu.length, 8);

    // Pengampu ganda (mapel + jenjang sama, beda penulisan) ditolak.
    err(g.call("admin.pengampu.simpan", s.admin, { mapel: "bahasa  inggris", jenjang: "XII", trainerId: s.id.yoga }), /sudah/);
    err(g.call("admin.dataAwal.nura", masuk("yoga", s.sandi.yoga), {}), /akses|izin|admin/i);
  });

  it("kelas reguler: 3 pertemuan sepekan, mapel bergiliran, trainer otomatis sesuai pengampu & jenjang", () => {
    const senin = seninDari(g.today());
    s.kX = ok(g.call("admin.kelas.simpan", s.admin, { nama: "X Reguler", program: "Reguler", jenjang: "Kelas X", rotasiMapel: REGULER.join("\n"), mulaiRotasi: senin })).id;
    s.kXII = ok(g.call("admin.kelas.simpan", s.admin, { nama: "XII Reguler", program: "Reguler", jenjang: "Kelas XII", rotasiMapel: REGULER, mulaiRotasi: senin })).id;
    for (const hari of [1, 3, 5]) ok(g.call("admin.pola.simpan", s.admin, { kelasId: s.kX, hari, mulai: "15:30", selesai: "17:00", mapel: "", trainerId: "" }));
    for (const hari of [2, 4, 6]) ok(g.call("admin.pola.simpan", s.admin, { kelasId: s.kXII, hari, mulai: "15:30", selesai: "17:00", mapel: "", trainerId: "" }));
    ok(g.call("admin.jadwal.buat", s.admin, { mulai: senin, minggu: 4 }));

    const pengampu = { Matematika: "asmar", Fisika: "miswar", Kimia: "wahyuni", Biologi: "novita", "Bahasa Indonesia": "meylissa" };
    const cek = (kelasId, hariPola, inggris) => {
      const list = pertemuan({ kelasId });
      assert.ok(list.length >= 6, "minimal dua pekan pertemuan");
      for (const m of list) {
        const rank = hariPola.indexOf(hariKe(m.tanggal));
        assert.ok(rank >= 0, "hanya di hari pola");
        const harap = REGULER[(pekanKe(m.tanggal, senin) * 3 + rank) % 6];
        assert.equal(m.mapel, harap, m.tanggal);
        assert.equal(m.trainerId, s.id[harap === "Bahasa Inggris" ? inggris : pengampu[harap]], m.tanggal + " " + harap);
      }
      // Dalam dua pekan penuh, keenam mapel masing-masing muncul tepat sekali.
      const duaPekan = list.filter((m) => pekanKe(m.tanggal, senin) === 2 || pekanKe(m.tanggal, senin) === 3).map((m) => m.mapel);
      assert.deepEqual(duaPekan.slice().sort(), REGULER.slice().sort());
      // Tiga pertemuan per pekan.
      assert.equal(list.filter((m) => pekanKe(m.tanggal, senin) === 2).length, 3);
    };
    cek(s.kX, [1, 3, 5], "yoga");
    cek(s.kXII, [2, 4, 6], "riana");

    // Trainer yang dijadwalkan otomatis masuk ke daftar pengajar kelas (agar dapat mengunggah materi & evaluasi).
    const kelas = ok(g.call("admin.kelas", s.admin, {})).find((k) => k.id === s.kX);
    for (const u of ["asmar", "miswar", "wahyuni", "novita", "yoga", "meylissa"]) assert.ok(kelas.trainerIds.includes(s.id[u]), u);
    assert.equal(kelas.trainerIds.includes(s.id.riana), false);
    assert.equal(kelas.jumlahPolaBergilir, 3);

    // Pengampu diganti → pertemuan otomatis berikutnya ikut berganti trainer.
    const pg = ok(g.call("admin.pengampu", s.admin, {})).pengampu.find((x) => x.mapel === "Fisika");
    ok(g.call("admin.pengampu.simpan", s.admin, { id: pg.id, mapel: "Fisika", jenjang: "", trainerId: s.id.asmar }));
    const fisika = pertemuan({ kelasId: s.kX }).filter((m) => m.mapel === "Fisika" && m.tanggal >= g.today());
    assert.ok(fisika.length > 0);
    for (const m of fisika) assert.equal(m.trainerId, s.id.asmar);
    ok(g.call("admin.pengampu.simpan", s.admin, { id: pg.id, mapel: "Fisika", jenjang: "", trainerId: s.id.miswar }));
  });

  it("Ruang 2 (cadangan) hanya dipakai bila ada 4 kelas bersamaan; 3 kelas memakai ruang utama bergiliran", () => {
    const senin = seninDari(g.today());
    const kelas = ["XI Reguler", "UTBK Intensif", "Kedinasan"].map(
      (nama) => ok(g.call("admin.kelas.simpan", s.admin, { nama, program: nama.split(" ")[0], jenjang: nama.startsWith("XI") ? "Kelas XI" : "" })).id,
    );
    // Senin: X Reguler + 3 kelas ini = 4 kelas bersamaan. Selasa: XII Reguler + 2 kelas = 3 kelas.
    for (const k of kelas) ok(g.call("admin.pola.simpan", s.admin, { kelasId: k, hari: 1, mulai: "15:30", selesai: "17:00", mapel: "Tryout" }));
    for (const k of kelas.slice(0, 2)) ok(g.call("admin.pola.simpan", s.admin, { kelasId: k, hari: 2, mulai: "15:30", selesai: "17:00", mapel: "Latihan Soal" }));
    ok(g.call("admin.jadwal.buat", s.admin, { mulai: senin, minggu: 4, rotasiUlang: true }));

    const ruang = Object.fromEntries(ok(g.call("admin.ruang", s.admin, {})).map((r) => [r.id, r.nama]));
    const semua = pertemuan().filter((m) => m.status !== "BATAL" && m.mulai === "15:30");
    const perTanggal = {};
    for (const m of semua) (perTanggal[m.tanggal] ||= []).push(ruang[m.ruangId]);
    let adaSenin = false;
    let adaSelasa = false;
    for (const [tanggal, list] of Object.entries(perTanggal)) {
      assert.equal(new Set(list).size, list.length, "tidak ada ruang ganda pada " + tanggal);
      assert.ok(!list.includes(undefined), "semua pertemuan mendapat ruang pada " + tanggal);
      if (list.length === 4) {
        adaSenin = true;
        assert.ok(list.includes("Ruang 2"), "4 kelas → Ruang 2 dipakai");
      } else {
        if (list.length === 3) adaSelasa = true;
        assert.equal(list.includes("Ruang 2"), false, list.length + " kelas pada " + tanggal + " → Ruang 2 tidak dipakai");
      }
    }
    assert.ok(adaSenin && adaSelasa);

    // Ruang utama tetap bergiliran antar pekan.
    const xii = pertemuan({ kelasId: s.kXII }).filter((m) => hariKe(m.tanggal) === 2).map((m) => ruang[m.ruangId]);
    assert.ok(new Set(xii).size >= 2, "ruang XII Reguler berganti tiap pekan: " + xii.join(", "));
  });
});

describe("Request PTS (Private Tutoring Session)", () => {
  const g = createGas();
  const { ok, err, masuk } = alat(g);
  const s = {};
  const ptsSaya = (token) => ok(g.call("siswa.pts", token, {})).daftar;
  const ptsAdmin = () => ok(g.call("admin.pts", s.admin, {})).daftar;
  const pesanWa = () => g.sheet("PesanWA").getDataRange().getValues().slice(1).map((r) => ({ id: r[0], jenis: r[1], tujuan: r[5], pesan: r[6], status: r[7] }));

  before(() => {
    s.demo = seedDemo(g);
    s.admin = ok(g.call("auth.login", null, { username: "admin", sandi: "admin123" })).token;
    const awal = ok(g.call("admin.dataAwal.nura", s.admin, {}));
    s.sandi = Object.fromEntries(awal.trainerDibuat.map((t) => [t.username, t.sandi]));
    s.yoga = masuk("yoga", s.sandi.yoga);
    s.rina = masuk("rina", "trainer123");
    s.ahmad = masuk("ahmad", "siswa123");
    s.siti = masuk("siti", "siswa123");
    s.lusa = tambahHari(g.today(), 2);
  });

  it("siswa mengajukan PTS; tanggal, durasi & jumlah permintaan menunggu divalidasi", () => {
    const info = ok(g.call("siswa.pts", s.ahmad, {}));
    assert.equal(info.aktif, true);
    assert.deepEqual(info.durasi, [60, 90, 120]);
    for (const m of REGULER) assert.ok(info.mapel.includes(m));
    assert.equal(info.adaTelepon, false);

    const dasar = { mapel: "Bahasa Inggris", topik: "Tenses & reading UTBK", tanggal: s.lusa, mulai: "19:30", durasi: 90, alternatif: "Sabtu pagi" };
    err(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, tanggal: g.today() }), /paling cepat besok/);
    err(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, tanggal: tambahHari(g.today(), 90) }), /paling lambat/);
    err(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, durasi: 45 }), /Durasi/);
    err(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, topik: "" }), /Topik/);
    err(g.call("siswa.pts.ajukan", s.rina, dasar), /akses|izin/i);

    s.q1 = ok(g.call("siswa.pts.ajukan", s.ahmad, dasar)).id;
    s.q2 = ok(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, mapel: "Fisika", topik: "Hukum Newton" })).id;
    s.q3 = ok(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, mapel: "Kimia", topik: "Stoikiometri" })).id;
    err(g.call("siswa.pts.ajukan", s.ahmad, { ...dasar, mapel: "Biologi" }), /masih memiliki 3 permintaan/);

    const daftar = ptsSaya(s.ahmad);
    assert.equal(daftar.length, 3);
    assert.ok(daftar.every((x) => x.status === "MENUNGGU"));
    assert.deepEqual(ptsSaya(s.siti), [], "siswa lain tidak melihat permintaan Ahmad");
    err(g.call("siswa.pts.batal", s.siti, { id: s.q1 }), /tidak ditemukan/);
  });

  it("admin melihat antrean beserta saran trainer dari pengampu (sesuai jenjang kelas siswa)", () => {
    const r = ok(g.call("admin.pts", s.admin, {}));
    assert.equal(r.jumlahMenunggu, 3);
    const q1 = r.daftar.find((x) => x.id === s.q1);
    assert.equal(q1.siswaNama, "Ahmad Fauzi");
    assert.deepEqual(q1.kelasNama, ["X IPA 1"]);
    assert.equal(q1.saranTrainerNama, "Mr. Yoga", "Bahasa Inggris Kelas X → Mr. Yoga");
    assert.equal(r.daftar.find((x) => x.id === s.q2).saranTrainerNama, "Mr. Miswar");
    assert.equal(ok(g.call("admin.beranda", s.admin, {})).ptsMenunggu, 3);
    err(g.call("admin.pts", s.yoga, {}), /akses|izin/i);
  });

  it("menjadwalkan: bentrok dengan jadwal kelas siswa diperingatkan; trainer & ruang dipilih otomatis", () => {
    ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.demo.kelas.kA, tanggal: s.lusa, mulai: "13:00", selesai: "14:30", mapel: "Kelas tambahan", trainerId: "", ruangId: "AUTO", paksa: true }));
    const bentrok = ok(g.call("admin.pts.jadwalkan", s.admin, { id: s.q1, tanggal: s.lusa, mulai: "13:30", selesai: "15:00", trainerId: "AUTO", ruangId: "AUTO" }));
    assert.equal(bentrok.perluKonfirmasi, true);
    assert.ok(bentrok.konflik.some((k) => /Ahmad Fauzi ada jadwal X IPA 1/.test(k)), bentrok.konflik.join(" | "));
    assert.equal(ptsAdmin().find((x) => x.id === s.q1).status, "MENUNGGU", "belum tersimpan sebelum dikonfirmasi");

    const r = ok(g.call("admin.pts.jadwalkan", s.admin, { id: s.q1, tanggal: s.lusa, mulai: "19:30", selesai: "21:00", trainerId: "AUTO", ruangId: "AUTO" }));
    assert.ok(r.pertemuanId);
    assert.deepEqual(r.waIds, []);
    s.m1 = r.pertemuanId;
    const q1 = ptsAdmin().find((x) => x.id === s.q1);
    assert.equal(q1.status, "DIJADWALKAN");
    assert.equal(q1.trainerNama, "Mr. Yoga");
    assert.equal(q1.pertemuan.kelasNama, "PTS · Ahmad Fauzi");
    assert.equal(q1.pertemuan.jenis, "PTS");
    assert.ok(q1.pertemuan.ruangNama, "ruang dipilih otomatis");
    s.ruangPts = q1.pertemuan.ruangId;

    // Trainer yang sama tidak boleh dijadwalkan dua kali pada jam yang sama (kecuali dipaksa).
    const dobel = ok(g.call("admin.pts.jadwalkan", s.admin, { id: s.q2, tanggal: s.lusa, mulai: "20:00", selesai: "21:00", trainerId: q1.trainerId, ruangId: "" }));
    assert.equal(dobel.perluKonfirmasi, true);
    assert.ok(dobel.konflik.some((k) => /Mr. Yoga sudah mengajar PTS · Ahmad Fauzi/.test(k)), dobel.konflik.join(" | "));
    // Ruang yang sedang dipakai PTS tidak diberikan ke pertemuan lain.
    const lain = ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.demo.kelas.kB, tanggal: s.lusa, mulai: "20:00", selesai: "21:00", mapel: "Kimia", trainerId: "", ruangId: s.ruangPts }));
    assert.equal(lain.perluKonfirmasi, true);
    assert.match(lain.konflik.join(" "), /PTS · Ahmad Fauzi/);
  });

  it("sesi PTS tampil di jadwal siswa & trainer; presensi hanya untuk siswa tersebut", () => {
    const jadwal = ok(g.call("siswa.jadwal", s.ahmad, {}));
    assert.ok(jadwal.some((m) => m.id === s.m1 && m.kelasNama === "PTS · Ahmad Fauzi" && m.trainerNama === "Mr. Yoga"));
    assert.ok(ok(g.call("siswa.beranda", s.ahmad, {})).jadwal.some((m) => m.id === s.m1));
    assert.equal(ok(g.call("siswa.jadwal", s.siti, {})).some((m) => m.id === s.m1), false, "teman sekelas tidak melihat PTS Ahmad");

    assert.ok(ok(g.call("trainer.jadwal", s.yoga, {})).some((m) => m.id === s.m1));
    const pr = ok(g.call("trainer.presensi", s.yoga, { pertemuanId: s.m1 }));
    assert.deepEqual(pr.siswa.map((x) => x.nama), ["Ahmad Fauzi"]);
    err(g.call("trainer.presensi.simpan", s.yoga, { pertemuanId: s.m1, data: [] }), /pada atau setelah/);
    err(g.call("trainer.presensi", s.rina, { pertemuanId: s.m1 }), /akses|tidak/i);

    // Sesi PTS tidak diubah lewat form pertemuan biasa & tidak digeser oleh rotasi ulang.
    err(g.call("admin.pertemuan.simpan", s.admin, { id: s.m1, kelasId: s.demo.kelas.kA, tanggal: s.lusa, mulai: "19:30", selesai: "21:00" }), /menu Request PTS/);
    ok(g.call("admin.jadwal.buat", s.admin, { rotasiUlang: true }));
    assert.equal(ptsAdmin().find((x) => x.id === s.q1).pertemuan.ruangId, s.ruangPts);
  });

  it("jadwal ulang & pesan WhatsApp pribadi ke siswa (bila nomor terisi)", () => {
    ok(g.call("admin.wa.simpan", s.admin, { aktif: true, penyedia: "FONNTE", token: "TOKENUJI0001", h1Aktif: true, h1Jam: "19:00", hariHAktif: true, hariHMenit: 120, kabarPerubahan: true }));
    ok(g.call("profil.simpan", s.ahmad, { telepon: "0812 3456 7890" }));
    assert.equal(ok(g.call("siswa.pts", s.ahmad, {})).adaTelepon, true);

    const r = ok(g.call("admin.pts.jadwalkan", s.admin, { id: s.q1, tanggal: s.lusa, mulai: "18:30", selesai: "20:00", trainerId: s.yogaId || "AUTO", ruangId: "AUTO", kabariWa: true, paksa: true }));
    assert.equal(r.pertemuanId, s.m1, "pertemuan yang sama diperbarui");
    assert.equal(r.waIds.length, 1);
    const wa = pesanWa().find((p) => p.id === r.waIds[0]);
    assert.equal(wa.jenis, "PTS");
    assert.equal(wa.tujuan, "6281234567890");
    assert.match(wa.pesan, /Perubahan jadwal PTS/);
    assert.match(wa.pesan, /18:30–20:00/);
    assert.match(wa.pesan, /Bahasa Inggris/);
    assert.match(wa.pesan, /Mr\. Yoga/);
    assert.equal(ok(g.call("admin.wa.proses", s.admin, { ids: r.waIds })).terkirim, 1);
    assert.equal(g.wa.permintaan.at(-1).payload.target, "6281234567890");
    assert.equal(ok(g.call("admin.wa", s.admin, {})).pesan.find((p) => p.id === wa.id).kelasNama, "Pribadi (PTS)");

    // Pembatalan dari menu jadwal juga mengabari siswa secara pribadi.
    const batal = ok(g.call("admin.pertemuan.status", s.admin, { id: s.m1, aksi: "BATAL", alasan: "Trainer berhalangan", kabariWa: true }));
    const pesanBatal = pesanWa().find((p) => p.id === batal.waIds[0]);
    assert.equal(pesanBatal.tujuan, "6281234567890");
    assert.match(pesanBatal.pesan, /Trainer berhalangan/);
    assert.equal(ptsSaya(s.ahmad).find((x) => x.id === s.q1).status, "DIBATALKAN");
    ok(g.call("admin.pertemuan.status", s.admin, { id: s.m1, aksi: "AKTIFKAN" }));
    assert.equal(ptsSaya(s.ahmad).find((x) => x.id === s.q1).status, "DIJADWALKAN");
    err(g.call("admin.pertemuan.status", s.admin, { id: s.m1, aksi: "BUKA_KUNCI" }), /terkunci/);
  });

  it("menolak, membatalkan, dan menghapus sesi mengembalikan status yang tepat", () => {
    const tolak = ok(g.call("admin.pts.tolak", s.admin, { id: s.q2, alasan: "Trainer Fisika penuh pekan ini", kabariWa: true }));
    assert.equal(tolak.waIds.length, 1);
    assert.match(pesanWa().find((p) => p.id === tolak.waIds[0]).pesan, /belum dapat dijadwalkan[\s\S]*Trainer Fisika penuh/);
    const q2 = ptsSaya(s.ahmad).find((x) => x.id === s.q2);
    assert.equal(q2.status, "DITOLAK");
    assert.equal(q2.alasan, "Trainer Fisika penuh pekan ini");
    err(g.call("admin.pts.jadwalkan", s.admin, { id: s.q2, tanggal: s.lusa, mulai: "10:00", selesai: "11:00" }), /sudah ditolak/);
    err(g.call("admin.pts.tolak", s.admin, { id: s.q3, alasan: "" }), /Alasan/);

    ok(g.call("siswa.pts.batal", s.ahmad, { id: s.q3 }));
    assert.equal(ptsSaya(s.ahmad).find((x) => x.id === s.q3).status, "DIBATALKAN");
    err(g.call("siswa.pts.batal", s.ahmad, { id: s.q3 }), /tidak dapat dibatalkan/);

    // Menghapus sesi dari jadwal → permintaan kembali menunggu untuk dijadwalkan ulang.
    ok(g.call("admin.pertemuan.hapus", s.admin, { id: s.m1 }));
    const q1 = ptsAdmin().find((x) => x.id === s.q1);
    assert.equal(q1.status, "MENUNGGU");
    assert.equal(q1.pertemuan, null);
    s.m1 = ok(g.call("admin.pts.jadwalkan", s.admin, { id: s.q1, tanggal: s.lusa, mulai: "19:30", selesai: "21:00", trainerId: "AUTO", ruangId: "AUTO", paksa: true })).pertemuanId;

    // Siswa membatalkan sesi terjadwal → pertemuannya ikut dibatalkan.
    ok(g.call("siswa.pts.batal", s.ahmad, { id: s.q1 }));
    assert.equal(ok(g.call("trainer.jadwal", s.yoga, {})).find((m) => m.id === s.m1).status, "BATAL");
    assert.equal(ok(g.call("admin.pts", s.admin, {})).jumlahMenunggu, 0);
  });

  it("admin dapat menutup PTS; menghapus siswa permanen ikut menghapus PTS-nya", () => {
    const set = ok(g.call("admin.pengaturan", s.admin, {})).pengaturan;
    assert.equal(set.pts.aktif, true);
    ok(g.call("admin.pengaturan.simpan", s.admin, { ...set, ptsAktif: false, ptsInfo: "PTS dibuka kembali bulan depan." }));
    const info = ok(g.call("siswa.pts", s.siti, {}));
    assert.equal(info.aktif, false);
    assert.equal(info.info, "PTS dibuka kembali bulan depan.");
    err(g.call("siswa.pts.ajukan", s.siti, { mapel: "Matematika", topik: "Limit", tanggal: s.lusa, mulai: "10:00", durasi: 60 }), /ditutup/);
    // Menyimpan pengaturan tanpa kolom PTS tidak mengubah status PTS.
    ok(g.call("admin.pengaturan.simpan", s.admin, set));
    assert.equal(ok(g.call("siswa.pts", s.siti, {})).aktif, false);
    ok(g.call("admin.pengaturan.simpan", s.admin, { ...set, ptsAktif: true, ptsInfo: "" }));

    const ahmadId = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" })).find((u) => u.username === "ahmad").id;
    const r = ok(g.call("admin.pengguna.hapus", s.admin, { id: ahmadId, permanen: true }));
    assert.equal(r.ringkasan.pts, 3);
    assert.equal(ptsAdmin().length, 0);
    assert.equal(ok(g.call("trainer.jadwal", s.yoga, {})).some((m) => m.jenis === "PTS"), false);
  });
});
