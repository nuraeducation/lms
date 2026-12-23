/**
 * Tes Ujian CBT v1.8: tipe soal baru (PG kompleks, benar/salah, isian, poin per pilihan), bagian & ambang
 * batas, token, kunci perangkat, simpan otomatis lewat cache, pelanggaran & kunci, bagian berwaktu,
 * tindakan pengawas, nilai disembunyikan, dan penutupan otomatis saat waktu habis.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const ok = (res, msg) => {
  assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
  return res.data;
};
const err = (res, pola) => {
  assert.equal(res.ok, false, "seharusnya gagal");
  if (pola) assert.match(res.error, pola);
  return res;
};
const polos = (x) => JSON.parse(JSON.stringify(x));

/** Try out SKD: TWK & TIU (benar = 5), TKP (poin 1–5 per pilihan), dengan ambang batas per bagian. */
const SOAL_SKD = [
  { tipe: "PG", bagian: "TWK", pertanyaan: "Pancasila disahkan pada tanggal …", opsi: ["1 Juni 1945", "18 Agustus 1945", "17 Agustus 1945", "22 Juni 1945"], kunci: 1, bobot: 5 },
  { tipe: "PGK", bagian: "TWK", pertanyaan: "Pilih semua lembaga tinggi negara.", opsi: ["MPR", "DPR", "KPK", "MK"], kunciJamak: [0, 1, 3], bobot: 5 },
  { tipe: "ISIAN", bagian: "TIU", pertanyaan: "25% dari 1.200 adalah …", kunciJamak: ["300", "tiga ratus"], bobot: 5 },
  { tipe: "BS", bagian: "TIU", pertanyaan: "Tentukan benar/salah.", opsi: ["2 adalah bilangan prima", "9 adalah bilangan prima"], kunciJamak: [true, false], bobot: 5 },
  { tipe: "PG", bagian: "TKP", pertanyaan: "Rekan kerja meminta bantuan saat Anda sibuk. Sikap Anda …", opsi: ["Menolak", "Membantu setelah tugas selesai", "Membantu sekarang", "Mengabaikan", "Melapor atasan"], poinOpsi: [1, 4, 5, 1, 2] },
];
const BAGIAN_SKD = [
  { nama: "TWK", ambang: 5 },
  { nama: "TIU", ambang: 10 },
  { nama: "TKP", ambang: 4 },
];

describe("Ujian CBT", () => {
  const g = createGas();
  const t = {};
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const ubahJawaban = (id, patch) => {
    g.ctx.dbReset_();
    g.ctx.dbUbah_("Jawaban", id, patch);
    g.ctx.dbReset_();
  };
  const barisJawaban = (id) => {
    g.ctx.dbReset_();
    g.ctx.dbPastikanModeTulis_();
    const r = polos(g.ctx.dbCari_("Jawaban", id));
    g.ctx.dbReset_();
    return r;
  };
  const evaluasiTrainer = (judul) => ok(g.call("trainer.evaluasi", t.rina)).find((e) => e.judul === judul);
  const detail = (tok, id, perangkat) => ok(g.call("siswa.evaluasi.detail", tok, { id, perangkat }));
  const lalu = (menit) => new Date(Date.now() - menit * 60000).toISOString();

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    t.rina = masuk("rina", "trainer123");
    t.dimas = masuk("dimas", "trainer123");
    t.rizky = masuk("rizky", "siswa123");
    t.fajar = masuk("fajar", "siswa123");
    t.ahmad = masuk("ahmad", "siswa123");
  });

  it("semua bentuk soal diterima, termasuk nama tipe lain & huruf kecil; tipe asing ditolak dengan pesan jelas", () => {
    const soal = [
      { tipe: "pilihan ganda", pertanyaan: "PG?", opsi: ["a", "b"], kunci: 1 },
      { tipe: "PG Kompleks", pertanyaan: "PGK?", opsi: ["a", "b", "c"], kunciJamak: [0, 2] },
      { tipe: "benar/salah", pertanyaan: "BS?", opsi: ["p1", "p2"], kunciJamak: [true, false] },
      { tipe: "isian singkat", pertanyaan: "Isian?", kunciJamak: ["Tokyo"] },
      { tipe: "isian", pertanyaan: "Isian 2?", kunciJamak: ["2"] },
      { tipe: "Essay", pertanyaan: "Esai?" },
      { tipe: " esai ", pertanyaan: "Esai 2?" },
      { tipe: "URAIAN", pertanyaan: "Uraian?" },
    ];
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "Semua bentuk soal", tipe: "KUIS", terbit: false, soal }));
    const d = ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id }));
    assert.deepEqual(d.soal.map((q) => q.tipe), ["PG", "PGK", "BS", "ISIAN", "ISIAN", "ESAI", "ESAI", "ESAI"]);
    err(g.call("trainer.evaluasi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "x", tipe: "KUIS", soal: [soal[0], { tipe: "menjodohkan", pertanyaan: "?" }] }), /^Soal 2: tipe soal "menjodohkan" tidak dikenal\. Pilih Pilihan ganda, PG kompleks, Benar\/Salah, Isian singkat, atau Esai\.$/);
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id: r.id }));
  });

  it("validasi tipe soal baru, bagian, dan pengaturan CBT", () => {
    const dasar = { kelasId: t.demo.kelas.kU, judul: "Uji validasi", tipe: "KUIS", cbt: true, terbit: false, durasiMenit: 30 };
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, soal: [{ tipe: "PGK", pertanyaan: "?", opsi: ["a", "b"], kunciJamak: [] }] }), /minimal satu pilihan yang benar/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, soal: [{ tipe: "BS", pertanyaan: "?", opsi: ["p1", "p2"], kunciJamak: [true] }] }), /Benar\/Salah untuk pernyataan 2/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, soal: [{ tipe: "ISIAN", pertanyaan: "?", kunciJamak: ["", " "] }] }), /minimal satu jawaban benar/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, soal: [{ tipe: "PG", pertanyaan: "?", opsi: ["a", "b"], poinOpsi: [0, 0] }] }), /berpoin lebih dari 0/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, bagian: [{ nama: "A" }, { nama: "a" }], soal: [] }), /dipakai lebih dari sekali/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, bagian: [{ nama: "A" }, { nama: "B" }], soal: [{ tipe: "ESAI", pertanyaan: "?" }] }), /pilih bagian/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, waktuPerBagian: true, bagian: [{ nama: "A", durasiMenit: 10 }, { nama: "B", durasiMenit: 10 }], soal: [{ tipe: "ESAI", bagian: "A", pertanyaan: "?" }] }), /Bagian "B" belum memiliki soal/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, waktuPerBagian: true, bagian: [{ nama: "A" }], soal: [] }), /durasi/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, token: "ab c", soal: [] }), /Token ujian/);
    err(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, minMenit: 40, soal: [] }), /tidak boleh melebihi durasi/);
    // Pilihan kosong dibuang; kunci & poin ikut bergeser.
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, soal: [{ tipe: "PG", pertanyaan: "?", opsi: ["", "x", "y", "z"], poinOpsi: ["", 1, 3, 2] }, { tipe: "PGK", pertanyaan: "?", opsi: ["a", "", "c", "d"], kunciJamak: [2, 3] }] }));
    const d = ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id }));
    assert.deepEqual(d.soal[0].opsi, ["x", "y", "z"]);
    assert.deepEqual(d.soal[0].poinOpsi, [1, 3, 2]);
    assert.equal(d.soal[0].kunci, 1);
    assert.equal(d.soal[0].bobot, 3, "bobot = poin pilihan tertinggi");
    assert.deepEqual(d.soal[1].kunciJamak, [1, 2]);
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id: r.id }));
  });

  it("try out SKD: token, kunci perangkat, simpan otomatis, nilai per bagian & ambang batas", () => {
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, {
      kelasId: t.demo.kelas.kU, mapel: "SKD", judul: "Try Out SKD 1", tipe: "KUIS", cbt: true, terbit: true,
      durasiMenit: 100, minMenit: 0, kkm: 60, token: "skd123", acakSoal: true, acakOpsi: true, kunciPerangkat: true, maksPelanggaran: 3,
      bagian: BAGIAN_SKD, soal: SOAL_SKD,
    }));
    t.skd = r.id;
    const daftar = ok(g.call("siswa.evaluasi", t.rizky)).find((e) => e.id === r.id);
    assert.equal(daftar.cbt, true);
    const awal = detail(t.rizky, r.id);
    assert.equal(awal.statusSaya, "TERBUKA");
    assert.equal(awal.evaluasi.pakaiToken, true);
    assert.equal(JSON.stringify(awal).includes("SKD123"), false, "token tidak pernah dikirim ke siswa");
    assert.deepEqual(awal.bagian.map((b) => [b.nama, b.jumlah, b.total, b.ambang]), [["TWK", 2, 10, 5], ["TIU", 2, 10, 10], ["TKP", 1, 5, 4]]);
    assert.equal(awal.soal.length, 0, "soal belum dikirim sebelum mulai");

    err(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, perangkat: "HP-RIZKY" }), /Masukkan token/);
    err(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, token: "SALAH1", perangkat: "HP-RIZKY" }), /Token salah/);
    const d = ok(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, token: " skd123 ", perangkat: "HP-RIZKY" }));
    assert.equal(d.statusSaya, "DIKERJAKAN");
    assert.equal(d.evaluasi.cbt, true);
    assert.equal(d.soal.length, 5);
    assert.ok(d.batasWaktu && d.sekarang);
    for (const q of d.soal) {
      assert.equal(q.kunci, undefined);
      assert.equal(q.kunciJamak, undefined);
      assert.equal(q.poinOpsi, undefined, "poin TKP tidak bocor");
    }
    const pg = d.soal.find((q) => q.tipe === "PG" && q.bagian === "TWK");
    assert.deepEqual([...pg.urutOpsi].sort(), [0, 1, 2, 3], "urutan pilihan diacak tetapi lengkap");
    assert.deepEqual(detail(t.rizky, r.id, "HP-RIZKY").soal.map((q) => q.id), d.soal.map((q) => q.id), "urutan acak tetap sama saat dimuat ulang");
    t.jSkd = d.jawaban.id;
    const id = (tipe, bagian) => d.soal.find((q) => q.tipe === tipe && q.bagian === bagian).id;
    t.q = { twkPg: id("PG", "TWK"), twkPgk: id("PGK", "TWK"), tiuIsian: id("ISIAN", "TIU"), tiuBs: id("BS", "TIU"), tkp: id("PG", "TKP") };

    // Simpan otomatis: tersimpan di cache, belum menulis Sheets (baru saja ditulis saat mulai).
    const jawaban1 = { [t.q.twkPg]: 1, [t.q.twkPgk]: [3, 0, 1, 9], [t.q.tiuIsian]: "  300. ", [t.q.tkp]: 2, bukanSoal: 1 };
    const s1 = ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: t.jSkd, perangkat: "HP-RIZKY", jawaban: jawaban1, ragu: [t.q.tiuIsian, "x"], posisi: 2, t: 1000 }));
    assert.equal(s1.status, "DIKERJAKAN");
    assert.ok(s1.tersimpan);
    assert.equal(s1.terkunci, false);
    assert.deepEqual(barisJawaban(t.jSkd).jawaban, {}, "belum ditulis ke Sheets (hanya cache)");
    const lanjut = detail(t.rizky, r.id, "HP-RIZKY");
    assert.deepEqual(lanjut.progres.jawaban[t.q.twkPgk], [0, 1, 3], "PGK dibersihkan & diurutkan");
    assert.equal(lanjut.progres.jawaban.bukanSoal, undefined);
    assert.deepEqual(lanjut.progres.ragu, [t.q.tiuIsian]);
    assert.equal(lanjut.progres.posisi, 2);
    // Kiriman lama (t lebih kecil) tidak menimpa progres yang lebih baru.
    const basi = ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: t.jSkd, perangkat: "HP-RIZKY", jawaban: {}, t: 500 }));
    assert.equal(basi.tersimpan, "");
    assert.equal(basi.muatUlang, true);
    assert.equal(detail(t.rizky, r.id, "HP-RIZKY").progres.jawaban[t.q.twkPg], 1);

    // Perangkat lain ditolak sampai pengawas mengizinkan pindah perangkat.
    const lain = detail(t.rizky, r.id, "LAPTOP");
    assert.equal(lain.perangkatLain, true);
    assert.equal(lain.soal.length, 0);
    assert.equal(ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: t.jSkd, perangkat: "LAPTOP", jawaban: {}, t: 9999 })).perangkatLain, true);
    err(g.call("siswa.evaluasi.kirim", t.rizky, { id: r.id, perangkat: "LAPTOP", jawaban: {} }), /perangkat lain/);
    err(g.call("trainer.cbt.aksi", t.rizky, { jawabanId: t.jSkd, aksi: "IZINKAN_PERANGKAT" }), /akses/);
    err(g.call("trainer.cbt.aksi", t.dimas, { jawabanId: t.jSkd, aksi: "IZINKAN_PERANGKAT" }), /kelas/i);
    ok(g.call("trainer.cbt.aksi", t.rina, { jawabanId: t.jSkd, aksi: "IZINKAN_PERANGKAT" }));
    const pindah = detail(t.rizky, r.id, "LAPTOP");
    assert.equal(pindah.perangkatLain, undefined);
    assert.equal(pindah.progres.jawaban[t.q.twkPg], 1, "progres ikut pindah perangkat");
    assert.equal(detail(t.rizky, r.id, "HP-RIZKY").perangkatLain, true, "kini HP lama yang ditolak");

    // Pantau pengawas: jumlah terjawab diambil dari progres terbaru.
    const pantau = ok(g.call("trainer.cbt.pantau", t.rina, { id: r.id }));
    assert.equal(pantau.evaluasi.token, "SKD123");
    const br = pantau.baris.find((b) => b.username === "rizky");
    assert.equal(br.status, "DIKERJAKAN");
    assert.equal(br.terjawab, 4);
    assert.equal(br.ragu, 1);
    assert.equal(pantau.ringkasan.mengerjakan, 1);
    assert.equal(pantau.ringkasan.belum, 1, "fajar belum mulai");
    err(g.call("trainer.cbt.pantau", t.rizky, { id: r.id }), /akses/);

    // Selesai: nilai dihitung dari semua tipe soal; per bagian & ambang batas.
    const akhir = ok(g.call("siswa.evaluasi.kirim", t.rizky, {
      id: r.id, perangkat: "LAPTOP", t: 2000,
      jawaban: { [t.q.twkPg]: 1, [t.q.twkPgk]: [0, 1, 3], [t.q.tiuIsian]: "300.", [t.q.tiuBs]: [true, true], [t.q.tkp]: 1 },
    }));
    assert.equal(akhir.status, "DINILAI");
    const hasil = detail(t.rizky, r.id, "LAPTOP");
    assert.equal(hasil.statusSaya, "DINILAI");
    // TWK 5+5, TIU 5+0 (BS salah satu pernyataan), TKP 4 dari 5 → 19/25 = 76
    assert.equal(hasil.jawaban.nilaiAkhir, 76);
    assert.equal(hasil.skor.poin, 19);
    assert.equal(hasil.skor.total, 25);
    assert.deepEqual(hasil.skor.bagian.map((b) => [b.nama, b.poin, b.lulus]), [["TWK", 10, true], ["TIU", 5, false], ["TKP", 4, true]]);
    assert.equal(hasil.skor.lulusAmbang, false, "TIU di bawah ambang batas");
    // Hasil trainer & ekspor berisi skor per bagian dan pelanggaran.
    const h = ok(g.call("trainer.evaluasi.hasil", t.rina, { id: r.id }));
    const hb = h.baris.find((b) => b.username === "rizky");
    assert.equal(hb.skor.poin, 19);
    assert.deepEqual(h.bagian.map((b) => b.nama), ["TWK", "TIU", "TKP"]);
    const isian = h.analisisButir.find((a) => a.tipe === "ISIAN");
    assert.equal(isian.persenBenar, 100);
    assert.equal(isian.isianTeratas[0].benar, true);
    const eks = ok(g.call("trainer.evaluasi.ekspor", t.rina, { id: r.id }));
    const sheet = [...g.spreadsheets.values()].find((s) => s.getUrl() === eks.url).sheets[0];
    const head = sheet.raw(1);
    assert.ok(head.includes("Skor TIU (ambang 10)"));
    assert.ok(head.includes("Lulus ambang batas"));
    assert.ok(head.includes("Pelanggaran"));
    const baris = [2, 3, 4].map((n) => sheet.raw(n)).find((x) => x.includes("rizky"));
    assert.equal(baris[head.indexOf("Skor total")], 19);
    assert.equal(baris[head.indexOf("Lulus ambang batas")], "Tidak");
    assert.equal(baris[head.indexOf("Diakhiri oleh")], "Siswa");
  });

  it("pelanggaran tercatat tanpa ganda, mengunci ujian, dan dibuka pengawas", () => {
    const d = ok(g.call("siswa.evaluasi.mulai", t.fajar, { id: t.skd, token: "SKD123", perangkat: "HP-FAJAR" }));
    const jid = d.jawaban.id;
    const kirim = (ev, tt) => ok(g.call("siswa.cbt.simpan", t.fajar, { id: t.skd, jawabanId: jid, perangkat: "HP-FAJAR", jawaban: {}, t: tt, pelanggaran: ev }));
    let s = kirim([{ id: "e1", jenis: "KELUAR", detik: 12 }], 1);
    assert.equal(s.pelanggaran, 1);
    s = kirim([{ id: "e1", jenis: "KELUAR", detik: 12 }, { id: "e2", jenis: "KELUAR", detik: 3 }], 2);
    assert.equal(s.pelanggaran, 2, "e1 tidak dihitung dua kali");
    assert.equal(s.terkunci, false);
    s = kirim([{ id: "e3", jenis: "LAYAR_PENUH" }], 3);
    assert.equal(s.pelanggaran, 3);
    assert.equal(s.terkunci, true, "terkunci saat mencapai batas 3");
    assert.equal(detail(t.fajar, t.skd, "HP-FAJAR").terkunci, true);
    const p = ok(g.call("trainer.cbt.pantau", t.rina, { id: t.skd })).baris.find((b) => b.username === "fajar");
    assert.equal(p.terkunci, true);
    assert.equal(p.logPelanggaran.length, 3);
    assert.equal(p.logPelanggaran[0].detik, 12);
    ok(g.call("trainer.cbt.aksi", t.rina, { jawabanId: jid, aksi: "BUKA_KUNCI" }));
    assert.equal(detail(t.fajar, t.skd, "HP-FAJAR").terkunci, false);
    assert.equal(detail(t.fajar, t.skd, "HP-FAJAR").pelanggaran, 3, "jumlah pelanggaran tetap tercatat");

    // Tambah waktu dari pengawas memundurkan batas waktu.
    const sebelum = new Date(detail(t.fajar, t.skd, "HP-FAJAR").batasWaktu).getTime();
    ok(g.call("trainer.cbt.aksi", t.rina, { jawabanId: jid, aksi: "TAMBAH_WAKTU", menit: 10 }));
    assert.equal(new Date(detail(t.fajar, t.skd, "HP-FAJAR").batasWaktu).getTime() - sebelum, 600000);
    err(g.call("trainer.cbt.aksi", t.rina, { jawabanId: jid, aksi: "TAMBAH_WAKTU", menit: 0 }), /Tambahan waktu/);

    // Pengawas mengakhiri ujian: jawaban yang tersimpan otomatis tetap dinilai.
    kirim([], 10);
    ok(g.call("siswa.cbt.simpan", t.fajar, { id: t.skd, jawabanId: jid, perangkat: "HP-FAJAR", jawaban: { [t.q.twkPg]: 1 }, t: 11 }));
    const a = ok(g.call("trainer.cbt.aksi", t.rina, { jawabanId: jid, aksi: "AKHIRI" }));
    assert.equal(a.status, "DINILAI");
    const row = barisJawaban(jid);
    assert.equal(row.nilaiAkhir, 20, "5 dari 25 poin");
    assert.equal(row.diakhiriOleh, "PENGAWAS");
    assert.equal(ok(g.call("siswa.cbt.simpan", t.fajar, { id: t.skd, jawabanId: jid, perangkat: "HP-FAJAR", jawaban: {}, t: 12 })).status, "SELESAI");
    err(g.call("trainer.cbt.aksi", t.rina, { jawabanId: jid, aksi: "BUKA_KUNCI" }), /sudah menyelesaikan/);
  });

  it("bagian berwaktu (UTBK): berurutan, jawaban bagian lalu terkunci, waktu habis pindah otomatis", () => {
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, {
      kelasId: t.demo.kelas.kU, mapel: "UTBK", judul: "Try Out UTBK Mini", tipe: "KUIS", cbt: true, terbit: true, waktuPerBagian: true, minMenit: 0,
      bagian: [{ nama: "Penalaran Umum", durasiMenit: 10 }, { nama: "Penalaran Matematika", durasiMenit: 15 }, { nama: "Literasi", durasiMenit: 5 }],
      soal: [
        { tipe: "PG", bagian: "Penalaran Umum", pertanyaan: "PU 1", opsi: ["a", "b"], kunci: 0 },
        { tipe: "PG", bagian: "Penalaran Umum", pertanyaan: "PU 2", opsi: ["a", "b"], kunci: 1 },
        { tipe: "ISIAN", bagian: "Penalaran Matematika", pertanyaan: "PM 1: 1,5 + 1 = …", kunciJamak: ["2,5"] },
        { tipe: "PG", bagian: "Literasi", pertanyaan: "L 1", opsi: ["a", "b"], kunci: 0 },
      ],
    }));
    assert.equal(evaluasiTrainer("Try Out UTBK Mini").durasiMenit, 30, "durasi total = jumlah durasi bagian");
    const d = ok(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, perangkat: "HP" }));
    assert.equal(d.bagianAktif, 0);
    assert.deepEqual(d.soal.map((q) => [q.pertanyaan, q.nomor]), [["PU 1", 1], ["PU 2", 2]], "hanya soal bagian aktif, nomor mulai 1");
    const jid = d.jawaban.id;
    const pu = d.soal.map((q) => q.id);
    err(g.call("siswa.evaluasi.kirim", t.rizky, { id: r.id, perangkat: "HP", jawaban: {} }), /bagian berikutnya/);
    const d2 = ok(g.call("siswa.cbt.bagian", t.rizky, { id: r.id, dari: 0, perangkat: "HP", jawaban: { [pu[0]]: 0, [pu[1]]: 0 }, t: 5 }));
    assert.equal(d2.bagianAktif, 1);
    assert.deepEqual(d2.soal.map((q) => q.pertanyaan), ["PM 1: 1,5 + 1 = …"]);
    // Permintaan ganda tidak melompati bagian.
    assert.equal(ok(g.call("siswa.cbt.bagian", t.rizky, { id: r.id, dari: 0, perangkat: "HP", t: 5 })).bagianAktif, 1);
    // Jawaban bagian yang sudah ditutup tidak dapat diubah lewat simpan otomatis.
    const pm = d2.soal[0].id;
    ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: jid, perangkat: "HP", bagian: 1, jawaban: { [pu[1]]: 1, [pm]: "2.5" }, t: 6, permanen: true }));
    const row = barisJawaban(jid);
    assert.equal(row.jawaban[pu[1]], 0, "jawaban Penalaran Umum tetap");
    assert.equal(row.jawaban[pm], "2.5");
    // Kiriman dari bagian lama diminta memuat ulang.
    assert.equal(ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: jid, perangkat: "HP", bagian: 0, jawaban: {}, t: 7 })).muatUlang, true);

    // Waktu bagian 2 habis selagi siswa pergi → bagian 3 dimulai saat bagian 2 berakhir.
    ubahJawaban(jid, { mulaiBagian: lalu(17) });
    const d3 = detail(t.rizky, r.id, "HP");
    assert.equal(d3.statusSaya, "DIKERJAKAN");
    assert.equal(d3.bagianAktif, 2);
    const sisa = (new Date(d3.batasWaktu).getTime() - Date.now()) / 60000;
    assert.ok(sisa > 2.5 && sisa < 3.5, "sisa waktu Literasi ±3 menit, bukan 5 (" + sisa + ")");
    // Seluruh waktu habis → dikumpulkan otomatis oleh layar pantau dengan jawaban yang tersimpan.
    ubahJawaban(jid, { mulaiBagian: lalu(10) });
    const p = ok(g.call("trainer.cbt.pantau", t.rina, { id: r.id })).baris.find((b) => b.username === "rizky");
    assert.equal(p.status, "DINILAI");
    assert.equal(p.diakhiriOleh, "WAKTU");
    const akhir = barisJawaban(jid);
    assert.equal(akhir.nilaiAkhir, 50, "PU 1 benar, PM 1 benar (2.5 = 2,5) dari 4 soal");
    assert.equal(akhir.terlambat, false, "waktu habis pada CBT bukan keterlambatan");
  });

  it("nilai dapat disembunyikan dari siswa dan diumumkan kemudian", () => {
    const form = {
      kelasId: t.demo.kelas.kA, mapel: "Matematika", judul: "Ujian Tengah Program", tipe: "KUIS", cbt: true, terbit: true, durasiMenit: 60, minMenit: 30,
      sembunyikanNilai: true, tampilkanKunci: true, maksPelanggaran: 0,
      soal: [{ tipe: "PG", pertanyaan: "1 + 1 = …", opsi: ["2", "3"], kunci: 0, bobot: 1 }],
    };
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, form));
    const d = ok(g.call("siswa.evaluasi.mulai", t.ahmad, { id: r.id, perangkat: "PC" }));
    assert.equal(d.evaluasi.pakaiToken, false, "tanpa token");
    assert.ok(d.minSelesai);
    const q = d.soal[0].id;
    err(g.call("siswa.evaluasi.kirim", t.ahmad, { id: r.id, perangkat: "PC", jawaban: { [q]: 0 }, t: 1 }), /baru dapat diselesaikan mulai pukul/);
    ubahJawaban(d.jawaban.id, { mulai: lalu(31) });
    const k = ok(g.call("siswa.evaluasi.kirim", t.ahmad, { id: r.id, perangkat: "PC", jawaban: { [q]: 0 }, t: 1 }));
    assert.equal(k.status, "DINILAI");
    assert.equal(k.nilaiAkhir, null, "nilai disembunyikan");
    const h = detail(t.ahmad, r.id);
    assert.equal(h.jawaban.nilaiAkhir, null);
    assert.equal(h.jawaban.nilaiDisembunyikan, true);
    assert.equal(h.soal.length, 0, "kunci tidak ditampilkan selama nilai disembunyikan");
    assert.equal(ok(g.call("siswa.nilai", t.ahmad)).evaluasi.find((e) => e.id === r.id).jawaban.nilaiAkhir, null);
    // Trainer mengumumkan nilai.
    const ev = ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id }));
    ok(g.call("trainer.evaluasi.simpan", t.rina, { ...form, id: r.id, sembunyikanNilai: false, soal: ev.soal }));
    const h2 = detail(t.ahmad, r.id);
    assert.equal(h2.jawaban.nilaiAkhir, 100);
    assert.equal(h2.soal.length, 1, "pembahasan tampil setelah nilai diumumkan");
  });

  it("token dapat diganti pengawas; akhiri semua; otomasi menutup ujian kedaluwarsa dengan jawaban tersimpan", () => {
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, {
      kelasId: t.demo.kelas.kU, judul: "Kuis CBT Singkat", tipe: "KUIS", cbt: true, terbit: true, durasiMenit: 5, token: "AWAL",
      soal: [{ tipe: "PG", pertanyaan: "?", opsi: ["a", "b"], kunci: 0 }, { tipe: "PG", pertanyaan: "??", opsi: ["a", "b"], kunci: 1 }],
    }));
    const baru = ok(g.call("trainer.cbt.token", t.rina, { id: r.id })).token;
    assert.match(baru, /^[A-HJ-NP-Z2-9]{6}$/);
    err(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, token: "AWAL" }), /Token salah/);
    const dr = ok(g.call("siswa.evaluasi.mulai", t.rizky, { id: r.id, token: baru.toLowerCase() }));
    assert.equal(ok(g.call("trainer.cbt.token", t.rina, { id: r.id, token: "kelas12" })).token, "KELAS12");
    const df = ok(g.call("siswa.evaluasi.mulai", t.fajar, { id: r.id, token: "KELAS12" }));
    // Rizky menjawab 1 soal (tersimpan otomatis) lalu menghilang; waktu habis → otomasi menilai jawabannya.
    ok(g.call("siswa.cbt.simpan", t.rizky, { id: r.id, jawabanId: dr.jawaban.id, jawaban: { [dr.soal.find((q) => q.pertanyaan === "?").id]: 0 }, t: 1 }));
    ubahJawaban(dr.jawaban.id, { mulai: lalu(10) });
    g.ctx.dbReset_();
    g.ctx.dbPastikanModeTulis_();
    assert.ok(g.ctx.selesaikanKuisKedaluwarsa_() >= 1);
    g.ctx.dbReset_();
    const jr = barisJawaban(dr.jawaban.id);
    assert.equal(jr.status, "DINILAI");
    assert.equal(jr.nilaiAkhir, 50);
    assert.equal(jr.diakhiriOleh, "WAKTU");
    // Akhiri semua yang masih mengerjakan.
    assert.equal(ok(g.call("trainer.cbt.akhiriSemua", t.rina, { id: r.id })).jumlah, 1);
    assert.equal(barisJawaban(df.jawaban.id).status, "DINILAI");
    const pantau = ok(g.call("trainer.cbt.pantau", t.rina, { id: r.id }));
    assert.equal(pantau.ringkasan.selesai, 2);
    // Evaluasi bukan CBT ditolak oleh rute CBT.
    const biasa = evaluasiTrainer("Kuis Eksponen");
    err(g.call("trainer.cbt.pantau", t.rina, { id: biasa.id }), /bukan ujian CBT/);
    err(g.call("siswa.cbt.simpan", t.ahmad, { id: biasa.id }), /bukan ujian CBT/);
  });

  it("kuis biasa juga menerima tipe soal baru", () => {
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, {
      kelasId: t.demo.kelas.kA, judul: "Kuis Campuran", tipe: "KUIS", terbit: true, tampilkanKunci: true,
      soal: [
        { tipe: "PGK", pertanyaan: "Bilangan genap", opsi: ["2", "3", "4"], kunciJamak: [0, 2], bobot: 2 },
        { tipe: "ISIAN", pertanyaan: "Ibu kota Indonesia", kunciJamak: ["Jakarta", "DKI Jakarta"], bobot: 1 },
        { tipe: "BS", pertanyaan: "Pernyataan", opsi: ["Matahari terbit di timur"], kunciJamak: [true], bobot: 1 },
      ],
    }));
    const d = ok(g.call("siswa.evaluasi.mulai", t.siti || (t.siti = masuk("siti", "siswa123")), { id: r.id }));
    const by = (tipe) => d.soal.find((q) => q.tipe === tipe).id;
    const k = ok(g.call("siswa.evaluasi.kirim", t.siti, { id: r.id, jawaban: { [by("PGK")]: [2, 0], [by("ISIAN")]: "dki  JAKARTA", [by("BS")]: [false] } }));
    assert.equal(k.nilaiAkhir, 75, "PGK 2 + isian 1 dari 4");
    const h = detail(t.siti, r.id);
    assert.deepEqual(h.soal.find((q) => q.tipe === "PGK").kunciJamak, [0, 2]);
    assert.equal(h.skor, undefined, "tanpa bagian & bukan CBT: tidak ada rincian skor per bagian");
  });

  it("Ya/Tidak dan Sesuai/Tidak sesuai: labelnya tersimpan, sampai ke siswa, dan tidak terhapus tampilan lama", () => {
    const dasar = { kelasId: t.demo.kelas.kA, judul: "Kuis Label", tipe: "KUIS", terbit: true, tampilkanKunci: true };
    const bs = (labelBs, n = 2) => ({ tipe: "BS", pertanyaan: "Apakah benda ini menghantarkan listrik?", opsi: Array.from({ length: n }, (_, i) => "Benda " + (i + 1)), kunciJamak: Array.from({ length: n }, (_, i) => i % 2 === 0), labelBs });
    const simpan = (soal, id) => g.call("trainer.evaluasi.simpan", t.rina, { ...dasar, id, soal });
    err(simpan([bs(["Ya", ""])]), /^Soal 1: isi dua pilihan yang berbeda untuk pernyataannya, mis\. Ya dan Tidak/);
    err(simpan([bs(["Ya", "ya"])]), /dua pilihan yang berbeda/);
    err(simpan([bs(["x".repeat(31), "Tidak"])]), /maksimal 30/);
    err(simpan([{ ...bs(["Ya", "Tidak"]), kunciJamak: [true] }]), /tentukan Ya\/Tidak untuk pernyataan 2/);
    err(simpan([bs(null, 21)]), /maksimal 20 pernyataan/);
    const r = ok(simpan([bs(["Ya", "Tidak"]), bs(["Sesuai", "Tidak sesuai"], 20), bs(["Benar", "SALAH"]), bs(null), bs(["", ""])]));
    const soal = () => ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id })).soal;
    assert.deepEqual(soal().map((q) => q.labelBs || null), [["Ya", "Tidak"], ["Sesuai", "Tidak sesuai"], null, null, null], "Benar/Salah biasa tidak perlu label");
    t.siti = t.siti || masuk("siti", "siswa123");
    const d = ok(g.call("siswa.evaluasi.mulai", t.siti, { id: r.id }));
    const urut = soal().map((q) => d.soal.find((x) => x.id === q.id));
    assert.deepEqual(urut.map((q) => q.labelBs || null), [["Ya", "Tidak"], ["Sesuai", "Tidak sesuai"], null, null, null]);
    assert.doesNotMatch(JSON.stringify(d), /kunciJamak/, "kunci tidak ikut terkirim");
    const jawab = Object.fromEntries(urut.map((q) => [q.id, q.opsi.map((_, i) => i % 2 === 0)]));
    jawab[urut[1].id][19] = true;
    assert.equal(ok(g.call("siswa.evaluasi.kirim", t.siti, { id: r.id, jawaban: jawab })).nilaiAkhir, 80, "satu pernyataan keliru = soal itu salah");
    // Tampilan 1.13 ke bawah menyimpan soal tanpa labelBs: label yang ada dipertahankan; tampilan baru dapat menghapusnya.
    ok(simpan(soal().map(({ labelBs, ...q }) => q), r.id));
    assert.deepEqual(soal()[0].labelBs, ["Ya", "Tidak"]);
    ok(simpan(soal().map((q) => ({ ...q, labelBs: null })), r.id));
    assert.deepEqual(soal().map((q) => q.labelBs || null), [null, null, null, null, null]);
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id: r.id }));
  });

  it("isian singkat: beda cara mengetik diterima, beda isi ditolak — server dan tampilan siswa sama persis", () => {
    const vs = fs.readFileSync(new URL("../src/ViewsSiswa.html", import.meta.url), "utf8");
    const web = vm.createContext({});
    vm.runInContext(vs.slice(vs.indexOf("function normIsian"), vs.indexOf("/** Benar/Salah baru terhitung terjawab")), web);
    // [kunci, jawaban siswa]
    const sama = [
      ["Jakarta", " JAKARTA. "], ["tiga  ratus", "tiga ratus"], ["kupu-kupu", "Kupu - kupu."], ["x = 5", "x=5"], ["-5", "−5"], ["–5 °C", "-5°c"], ["3,5", "3.50"], ["1.000", "1000"],
      ["Rp 5.000,00", "rp5000"], ["Rp5.000", "Rp 5.000"], ["1.500.000 rupiah", "1500000 rupiah"], ["2,5 cm", "2.5cm"], ["72 km/jam", "72 km / jam"], ["25%", "25 %"], ["1/2", "1 / 2"], ["2 : 3", "2:3"],
      ["25 cm²", "25 cm2"], ["25 cm^2", "25cm²"], ["H₂O", "h2o"], ["H<sub>2</sub>O", "H2O"], ["10³", "10^3"], ["10<sup>-3</sup>", "10^-3"], ["2 x 10³", "2×10^3"],
      ["11, 13", "11 dan 13"], ["11, 13", "11,13"], ["11 dan 13", "11;13"], ["11, 13", "11 13"], ["2, 3, 5, dan 7", "2,3,5,7"], ["(2, 3)", "(2,3)"], ["{1, 2, 3}", "{1,2,3}"],
      ["Tokyo, Seoul", "tokyo; seoul"], ["Tokyo, Seoul", "Tokyo dan Seoul"], ["New York, Los Angeles", "New York,Los Angeles"], ["x = 3, y = 2", "x=3 dan y=2"], ["merah dan putih", "merah putih"],
    ];
    const beda = [
      ["11, 13", "13, 11"], ["11, 13", "1113"], ["2, 3", "2,3,5"], ["Tokyo, Seoul", "Tokyo"], ["2,5", "25"], ["2,5", "2 5"], ["x = 5", "5"], ["-5", "5"], ["10³", "103"], ["10³", "30"], ["x²", "x2"],
      ["Rp5.000", "5000 dolar"], ["2,5 cm", "25 cm"], ["1/2", "12"], ["300", "30"], ["1000", "1,000"], ["Jakarta", "Jakarta Selatan"], ["a", ""],
    ];
    for (const [nilai, daftar] of [[true, sama], [false, beda]]) {
      for (const [kunci, jawab] of daftar) {
        assert.equal(g.ctx.logicIsianBenar_(jawab, ["lain", kunci]), nilai, `server: kunci "${kunci}", jawaban "${jawab}"`);
        assert.equal(web.isianBenar(jawab, ["lain", kunci]), nilai, `tampilan: kunci "${kunci}", jawaban "${jawab}"`);
      }
    }
    for (const x of [...sama, ...beda].flat()) {
      assert.equal(web.normIsian(x), g.ctx.logicNormIsian_(x), x);
      assert.equal(web.daftarIsian(x), g.ctx.logicDaftarIsian_(x), x);
    }
  });

  it("pilihan diacak tanpa merusak naskah: 'A dan B benar' berurutan, 'Semua benar' di tempatnya, pembahasan cocok hurufnya", () => {
    const biasa = ["satu", "dua", "tiga", "empat", "lima"];
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, {
      kelasId: t.demo.kelas.kA, judul: "Naskah Lama", tipe: "KUIS", cbt: true, terbit: true, acakOpsi: true, tampilkanKunci: true,
      soal: [
        { tipe: "PG", pertanyaan: "Biasa, pembahasannya menyebut huruf", opsi: biasa, kunci: 1, pembahasan: "Jadi, jawaban yang benar adalah B." },
        { tipe: "PG", pertanyaan: "Menunjuk huruf lain", opsi: ["satu", "dua", "A dan B benar", "tiga"], kunci: 2 },
        { tipe: "PG", pertanyaan: "Dengan penutup", opsi: ["satu", "dua", "tiga", "empat", "Semua jawaban benar"], kunci: 4 },
        { tipe: "PGK", pertanyaan: "Biasa", opsi: biasa, kunciJamak: [0, 1], pembahasan: "Satu dan dua." },
        { tipe: "PG", pertanyaan: "Pilihlah A jika (1), (2), dan (3) benar.", opsi: ["(1), (2), dan (3)", "(1) dan (3)", "(2) dan (4)"], kunci: 0 },
      ],
    }));
    const urut = (d) => d.soal.map((q) => (q.urutOpsi ? [...q.urutOpsi] : null));
    const siswa = t.siti || (t.siti = masuk("siti", "siswa123"));
    const saatUjian = ok(g.call("siswa.evaluasi.mulai", siswa, { id: r.id, perangkat: "HP" }));
    const [u1, u2, u3, u4, u5] = urut(saatUjian);
    assert.deepEqual([[...u1].sort(), [...u4].sort()], [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]]);
    assert.deepEqual([u2, u5], [null, null], "tampil sesuai naskah asli");
    assert.equal(u3[4], 4, "'Semua jawaban benar' tetap paling akhir");
    ok(g.call("siswa.evaluasi.kirim", siswa, { id: r.id, perangkat: "HP", jawaban: Object.fromEntries(saatUjian.soal.map((q) => [q.id, q.tipe === "PGK" ? [0, 1] : 2])) }));
    const hasil = detail(siswa, r.id, "HP");
    assert.equal(hasil.soal[0].pembahasan, "Jadi, jawaban yang benar adalah B.");
    assert.deepEqual(urut(hasil), [null, null, u3, u4, null], "pembahasan yang menyebut huruf memakai urutan asli; selebihnya sama seperti saat ujian");
  });
});
