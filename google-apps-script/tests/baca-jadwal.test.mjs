/**
 * Tes pembaca jadwal (web/BacaJadwal.js & web/FileJadwal.js): file Excel bersusunan cetakan aSc TimeTables, dan berbagai
 * bentuk lain yang mungkin dihasilkan atau diketik sendiri, harus menghasilkan pertemuan yang sama persis.
 * Bagian pertama tanpa peramban; bagian kedua membuka berkas sungguhan di Chromium.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { HARI, ID_TRAINER, JAM, KAKI, KELAS, LMS, PEKAN, SEMUA, SESI, csv, duaBaris, isi, kisi, kunci, lembarPerKelas, satuSel, xlsHtml, xlsXml } from "./contoh-jadwal.mjs";
import { buatXlsx } from "./docx-tulis.mjs";

/** Tidak ada di alur kerja penerbitan (tanpa npm install): bagian yang membuka browser dilewati dengan keterangan. */
const chromium = (() => { try { return createRequire(import.meta.url)("playwright").chromium; } catch { return null; } })();
const ROOT = new URL("..", import.meta.url).pathname;
const web = (f) => fs.readFileSync(path.join(ROOT, "web", f), "utf8");
const ctx = vm.createContext({ console });
vm.runInContext(web("BacaJadwal.js"), ctx);
const polos = (x) => JSON.parse(JSON.stringify(x)); // objek dari konteks lain → objek biasa agar dapat dibandingkan
const urai = (lembar, opsi) => polos(ctx.uraiJadwal(lembar, { ...LMS, ...opsi }));
const jadwalkan = (h, atur) => polos(ctx.jadwalkanJd(h, atur));
const fakta = (t, acuan = { hariIni: "2026-08-09" }) => Object.fromEntries(Object.entries(polos(ctx.faktaJadwal(t, acuan))).filter(([k, v]) => v && k !== "ada"));
const namaKelas = (x) => LMS.kelas.find((k) => k.id === x.id)?.nama || "?" + x.teks;
const ringkas = (sesi, kelas = namaKelas) => sesi.map((s) => kunci(kelas(s.kelas), s.tanggal, s.mulai, s.selesai, s.trainer?.id || "?" + s.trainer?.teks)).sort();

describe("Baca jadwal: tulisan di dalam sel", () => {
  const sama = (daftar, harap) => { for (const t of daftar) assert.deepEqual(fakta(t), harap, JSON.stringify(t)); };
  const pekan = { dari: "2026-08-10", sampai: "2026-08-16" };

  it("pekan ditulis dengan berbagai cara", () => {
    sama(["10-16 Agustus 2026", "10–16 Agt 2026", "10 s/d 16 Agustus 2026", "10 s.d. 16 Agustus", "10/08/2026 - 16/08/2026", "10-08-2026 s/d 16-08-2026", "10/8 - 16/8", "10-16/8/2026", "2026-08-10 - 2026-08-16", "August 10-16, 2026", "10-Agu-2026 - 16-Agu-2026", "Minggu 10-16 Agustus 2026"], { pekan, murni: true });
    assert.deepEqual(fakta("31 Agustus - 6 September 2026").pekan, { dari: "2026-08-31", sampai: "2026-09-06" });
    assert.deepEqual(fakta("28 Desember 2026 - 3 Januari 2027").pekan, { dari: "2026-12-28", sampai: "2027-01-03" });
    assert.deepEqual(fakta("28 Des - 3 Jan 2027").pekan, { dari: "2026-12-28", sampai: "2027-01-03" });
  });
  it("jam ditulis dengan berbagai cara, termasuk bersama pekannya", () => {
    sama(["19:00 - 20:30", "19.00-20.30", "19.00 – 20.30 WITA", "Pukul 19.00 s/d 20.30 WIB", "19:00:00 - 20:30:00", "7:00 PM - 8:30 PM", "7:00 - 8:30 pm"], { jam: { mulai: "19:00", selesai: "20:30" }, murni: true });
    sama(["10-16 Agustus 2026\n19:00 - 20:30"], { pekan, jam: { mulai: "19:00", selesai: "20:30" }, murni: true });
    assert.deepEqual(fakta("19.00").jam, { mulai: "19:00", selesai: "" });
  });
  it("hari dan tanggal; \"Minggu\" sebagai hari berbeda dengan \"Minggu 1\" sebagai pekan", () => {
    sama(["Jumat", "Jum'at", "Jum’at", "FRI"], { hari: 5, murni: true });
    sama(["Senin, 10 Agustus 2026", "Senin\n10 Agustus 2026", "Senin 10/8", "Senin, 10/08/2026"], { hari: 1, tanggal: "2026-08-10", murni: true });
    assert.equal(fakta("Minggu").hari, 7);
    sama(["Minggu 2", "Minggu ke-2", "Pekan II", "Minggu kedua"], { ke: 2, murni: true });
  });
  it("nama orang, ruang, dan kelas tidak disangka tanggal atau jam", () => {
    for (const t of ["Ms.Sinta", "Mr. Arif", "Ruang 1.02", "R.2.10", "XII IPA 1", "Nura Melati"]) assert.equal(fakta(t).murni, undefined, t);
    assert.equal(ctx.jdBuat(30, 2, 2026), "", "30 Februari bukan tanggal");
  });
});

describe("Baca jadwal: mencocokkan nama", () => {
  const cari = (jenis, teks, daftar = LMS[jenis], alias) => { const x = ctx.cariNamaJd(jenis, daftar, teks, alias); return x && [x.nama, x.pasti]; };
  it("sapaan, gelar, spasi, dan huruf besar diabaikan", () => {
    assert.deepEqual(cari("trainer", "Ms.Sinta"), ["Sinta", true]);
    assert.deepEqual(cari("trainer", "mr arif, S.Pd."), ["Mr. Arif", true]);
    assert.deepEqual(cari("trainer", "Bu Dewi"), ["Ms. Dewi", true]);
    assert.deepEqual(cari("kelas", "Kelas Melati"), ["Nura Melati", true]);
    assert.deepEqual(cari("kelas", "X-IPA1", [{ id: "a", nama: "X IPA 1" }]), ["X IPA 1", true]);
    assert.deepEqual(cari("ruang", "R.2"), ["Ruang 2", true]);
    assert.deepEqual(cari("mapel", "B. Inggris"), ["Bahasa Inggris", true]);
  });
  it("nama yang hanya mirip ditandai belum pasti, dan yang meragukan tidak ditebak", () => {
    assert.deepEqual(cari("trainer", "Ms.Nad"), ["Ms. Nadiyah", false]);
    assert.deepEqual(cari("trainer", "Mr. Yusup"), ["Mr. Yusuf", false]);
    assert.equal(cari("trainer", "Rini", [{ id: "a", nama: "Rini Astuti" }, { id: "b", nama: "Rini Wulandari" }]), null);
    assert.equal(cari("trainer", "Mr. Gilang"), null);
    assert.equal(cari("kelas", "Nura Flamboyan"), null);
  });
  it("penulisan yang pernah dipasangkan admin langsung pasti", () => {
    assert.deepEqual(cari("trainer", "Ms.Nad", LMS.trainer, { trainer: { "ms nad": "t7" } }), ["Ms. Nadiyah", true]);
  });
});

describe("Baca jadwal: susunan tabel", () => {
  const [P1, P2] = PEKAN;
  const [J1, J2] = JAM;
  const minggu = (k, w) => HARI.map((h) => [h, isi(k, w, h, 0), isi(k, w, h)]);
  const susunan = {
    "satu lembar per kelas (cetakan aSc)": lembarPerKelas(),
    "nama lembar umum, judul di tengah": KELAS.map((k, i) => ({ nama: "Sheet" + (i + 1), baris: [["", "", k], ["", "", "NURA EDUCATION"], ...kisi(k, satuSel), KAKI] })),
    "nama kelas hanya di nama lembar": KELAS.map((k) => ({ nama: k, baris: kisi(k, duaBaris) })),
    "satu file per kelas": KELAS.map((k) => ({ nama: "Timetable", berkas: k + ".xls", baris: kisi(k, satuSel) })),
    "semua kelas bertumpuk di satu lembar": [{ nama: "Table 1", baris: KELAS.flatMap((k) => [[k], ["NURA EDUCATION"], ...kisi(k, duaBaris), KAKI]) }],
    "bertumpuk dengan sel gabungan": [{
      nama: "Sheet1", baris: KELAS.flatMap((k) => [[k], ...kisi(k, [["", P1, "", P2, ""], ["", J1, J2, J1, J2]])]),
      gabung: KELAS.flatMap((k, i) => [[i * 10, 0, i * 10, 4], [i * 10 + 1, 1, i * 10 + 1, 2], [i * 10 + 1, 3, i * 10 + 1, 4]]),
    }],
    "dua kelas berdampingan": [0, 2, 4].map((n) => ({
      nama: "Sheet" + n,
      baris: [["", "", KELAS[n], "", "", "", "", "", KELAS[n + 1]], ["", P1, P1, P2, P2, "", "", P1, P1, P2, P2], ["", J1, J2, J1, J2, "", "", J1, J2, J1, J2], ...HARI.map((h) => [h, isi(KELAS[n], 0, h, 0), isi(KELAS[n], 0, h), isi(KELAS[n], 1, h, 0), isi(KELAS[n], 1, h), "", h, isi(KELAS[n + 1], 0, h, 0), isi(KELAS[n + 1], 0, h), isi(KELAS[n + 1], 1, h, 0), isi(KELAS[n + 1], 1, h)])],
    })),
    "warna sel di kolom tersendiri": KELAS.map((k) => ({ nama: "Table 1", baris: [[k], ["", P1 + "\n" + J1, P1 + "\n" + J2, "", P2 + "\n" + J1, P2 + "\n" + J2, ""], ...HARI.map((h) => [h, "", "", isi(k, 0, h), "", "", isi(k, 1, h)]), KAKI] })),
    "dibalik: hari di atas": KELAS.map((k) => ({ nama: k, baris: [[k], ["", ...HARI], ...[0, 1].flatMap((w) => [0, 1].map((j) => [PEKAN[w] + "\n" + JAM[j], ...HARI.map((h) => isi(k, w, h, j))]))] })),
    "lembar per pekan": [0, 1].map((w) => ({ nama: "Minggu " + (w + 1), baris: [["JADWAL LES NURA EDUCATION"], [PEKAN[w]], ...KELAS.flatMap((k) => [[], [k], ["Hari", J1, J2], ...minggu(k, w)])] })),
    "judul dan pekan satu sel": [{ nama: "Sheet1", baris: KELAS.flatMap((k) => [0, 1].flatMap((w) => [["Jadwal Kelas " + k + "\n" + PEKAN[w]], ["Hari", J1, J2], ...minggu(k, w)])) }],
    "satu lembar per hari": [0, 1].flatMap((w) => HARI.map((h, i) => ({ nama: `${h} ${10 + 7 * w + i} Agustus 2026`, baris: [["Kelas", J1, J2], ...KELAS.map((k) => [k, isi(k, w, h, 0), isi(k, w, h)])] }))),
    "rekap: kolom kelas, baris hari dan jam": [{ nama: "Rekap", baris: PEKAN.flatMap((p, w) => [[p], ["Hari", "Jam", ...KELAS], ...HARI.flatMap((h) => [[h, J1, ...KELAS.map((k) => isi(k, w, h, 0))], ["", J2, ...KELAS.map((k) => isi(k, w, h))]])]) }],
    "rekap: baris kelas, kolom hari dan jam": [{ nama: "Rekap", baris: PEKAN.flatMap((p, w) => [[p], ["Kelas", ...HARI.flatMap((h) => [h, ""])], ["", ...HARI.flatMap(() => JAM)], ...KELAS.map((k) => [k, ...HARI.flatMap((h) => [isi(k, w, h, 0), isi(k, w, h)])])]) }],
    "daftar biasa": [{ nama: "Data", baris: [["No", "Kelas", "Hari/Tanggal", "Jam", "Trainer"], ...SESI.map((s, i) => [String(i + 1), s.kelas, `${s.hari}, ${+s.tanggal.slice(8)} Agustus 2026`, "19.00 - 20.30", s.trainer])] }],
    "daftar: kelas hanya di baris pertamanya, mulai & selesai terpisah": [{ nama: "Data", baris: [["Kelas", "Tanggal", "Mulai", "Selesai", "Trainer"], ...SESI.map((s, i) => [i && SESI[i - 1].kelas === s.kelas ? "" : s.kelas, s.tanggal, "19:00", "20:30", s.trainer])] }],
    "jadwal per trainer": LMS.trainer.map((t) => ({ nama: "", baris: [[t.nama], ...duaBaris, ...HARI.map((h) => [h, ...[0, 1].flatMap((w) => ["", SESI.filter((s) => s.w === w && s.hari === h && ID_TRAINER[s.trainer] === t.id).map((s) => s.kelas).join("\n")])])] })),
  };
  for (const [nama, lembar] of Object.entries(susunan)) {
    it(nama, () => {
      const h = urai(lembar);
      assert.deepEqual(ringkas(jadwalkan(h, {})), SEMUA);
      assert.deepEqual([h.tanpaTanggal, h.kolomTanpaJam, h.abai], [false, [], []]);
      assert.deepEqual([h.dari, h.sampai], ["2026-08-11", "2026-08-23"]);
    });
  }

  it("mapel dan ruang di bawah nama trainer ikut terbaca", () => {
    const tiga = (k, w, h) => (isi(k, w, h) ? isi(k, w, h) + "\nB. Inggris\nR. 2" : "");
    for (const lembar of [
      KELAS.map((k) => ({ nama: k, baris: [[k], ...satuSel, ...HARI.map((h) => [h, "", tiga(k, 0, h), "", tiga(k, 1, h)])] })), // satu sel tiga baris
      KELAS.map((k) => ({ nama: k, baris: [[k], ...duaBaris, ...HARI.flatMap((h) => [0, 1, 2].map((b) => [b ? "" : h, "", tiga(k, 0, h).split("\n")[b] || "", "", tiga(k, 1, h).split("\n")[b] || ""]))] })), // tiga baris per hari
    ]) {
      const h = urai(lembar);
      assert.deepEqual(ringkas(h.sesi), SEMUA);
      for (const s of h.sesi) assert.deepEqual([s.mapel.id, s.ruang.id, s.catatan], ["Bahasa Inggris", "r2", ""]);
    }
  });
  it("kelas dan trainer yang belum ada di LMS tetap terbaca dengan namanya", () => {
    const h = urai(lembarPerKelas(), { kelas: [], trainer: [] });
    assert.deepEqual(ringkas(h.sesi, (x) => (x.id ? "?" : "") + x.teks), SESI.map((s) => kunci(s.kelas, s.tanggal, "19:00", "20:30", "?" + s.trainer)).sort());
  });
  it("digeser ke pekan lain: hari dan urutan pekannya tetap", () => {
    const s = jadwalkan(urai(lembarPerKelas()), { mulai: "2027-01-06" }); // Rabu → pekan 4 Januari
    assert.deepEqual([s[0].tanggal, s[s.length - 1].tanggal, s.length], ["2027-01-05", "2027-01-17", 36]);
    assert.deepEqual(s.map((x) => ctx.jdHari(x.tanggal)), s.map((x) => x.hari));
  });
  it("tanpa tanggal: pekan ke-1 dan ke-2 diulang sesuai pilihan admin", () => {
    const h = urai(KELAS.map((k) => ({ nama: k, baris: kisi(k, [["", "Minggu 1", "", "Minggu 2", ""], ["", ...JAM, ...JAM]]) })));
    assert.equal(h.tanpaTanggal, true);
    assert.deepEqual(ringkas(jadwalkan(h, { mulai: "2026-08-10" })), SEMUA);
    const dua = jadwalkan(h, { mulai: "2026-08-10", pekan: 2 });
    assert.deepEqual([dua.length, dua[dua.length - 1].tanggal], [72, "2026-09-06"]);
    assert.deepEqual(jadwalkan(h, {}), [], "tanpa pekan pertama belum ada tanggalnya");
    assert.equal(ctx.putaranJd(h, {}), 2);
  });
  it("tanpa jam: kolomnya dilaporkan agar admin mengisi jamnya", () => {
    const h = urai(KELAS.map((k) => ({ nama: k, baris: kisi(k, [["", "1", "2", "3", "4"]]) })));
    assert.deepEqual(h.kolomTanpaJam, ["Sesi 2", "Sesi 4"]); // kolom 16.00 kosong
    const jam = { mulai: "19:00", selesai: "20:30" };
    assert.deepEqual(ringkas(jadwalkan(h, { mulai: "2026-08-10", jam: { "Sesi 2": { ...jam, ke: 1 }, "Sesi 4": { ...jam, ke: 2 } } })), SEMUA);
    assert.deepEqual(jadwalkan(h, { mulai: "2026-08-10" }), []);
  });
  it("tulisan yang tidak dikenali dilaporkan, dan lembar tanpa jadwal menghasilkan nol pertemuan", () => {
    const h = urai([{ nama: "Nura Melati", baris: [["Nura Melati"], ...duaBaris, ["Selasa", "", "Ms.Sinta", "", ""], [], ["Hubungi admin bila ada perubahan: 0800"]] }]);
    assert.equal(h.sesi.length, 1);
    assert.deepEqual(h.abai, ["Hubungi admin bila ada perubahan: 0800"]);
    assert.equal(urai([{ nama: "Nilai", baris: [["Nama", "Nilai"], ["Budi", "80"], ["Sari", "90"]] }]).sesi.length, 0);
  });
  it("nama kelas baru diambil dari judulnya tanpa kata pengantar, kecuali bila sisanya tidak lagi jelas", () => {
    const nama = (judul) => urai([{ nama: "Sheet1", baris: [[judul], ...duaBaris, ["Selasa", "", "Ms.Sinta", "", ""]] }]).sesi[0].kelas.teks;
    assert.deepEqual(["Jadwal Kelas Nura Flamboyan", "Kelas: Nura Flamboyan", "JADWAL LES NURA FLAMBOYAN", "Kelas 10 A", "Kelas: 10 A", "Kelas XII IPA 1"].map(nama), ["Nura Flamboyan", "Nura Flamboyan", "NURA FLAMBOYAN", "Kelas 10 A", "10 A", "XII IPA 1"]);
  });
  it("hari yang tidak cocok dengan tanggalnya dilaporkan; yang dipakai tanggalnya", () => {
    const h = urai([{ nama: "Data", baris: [["Kelas", "Tanggal", "Jam", "Trainer"], ["Nura Melati", "Senin, 11 Agustus 2026", "19.00-20.30", "Ms.Sinta"]] }]);
    assert.deepEqual([h.sesi[0].tanggal, h.bedaHari.length], ["2026-08-11", 1]);
  });
  it("jam selesai yang tidak tertulis dihitung dari lama sesi", () => {
    const h = urai([{ nama: "Nura Melati", baris: [["", P1 + "\n19.00"], ["Selasa", "Ms.Sinta"]] }], { durasi: 90 });
    assert.deepEqual([h.sesi[0].mulai, h.sesi[0].selesai, h.tebakSelesai], ["19:00", "20:30", 1]);
  });
});

describe("Baca jadwal: jenis file (di peramban)", { skip: !chromium && "Playwright tidak terpasang" }, () => {
  let srv;
  let browser;
  let page;
  before(async () => {
    const JENIS = { ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm" };
    srv = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split("?")[0]);
      if (u === "/") { r.setHeader("Content-Type", "text/html"); return r.end('<!doctype html><meta charset="utf-8"><body></body>'); }
      const f = path.join(ROOT, "pages", u);
      if (!u.startsWith("/pustaka/") || !f.startsWith(path.join(ROOT, "pages/pustaka")) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
      r.setHeader("Content-Type", JENIS[path.extname(f)] || "application/octet-stream");
      return fs.createReadStream(f).pipe(r);
    });
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.evaluate(() => { window.NURA_PUSTAKA = "pustaka/"; });
    for (const f of ["TeksKaya.js", "JenisFile.js", "ImporSoal.js", "BacaPdf.js", "BacaDoc.js", "BacaJadwal.js", "FileJadwal.js"]) await page.addScriptTag({ content: web(f) });
  });
  after(async () => {
    await browser?.close();
    srv?.close();
  });
  const baca = (berkas) =>
    page.evaluate(
      async ([daftar, lms]) => {
        const files = daftar.map((b) => new File([Uint8Array.from(atob(b.isi), (c) => c.charCodeAt(0))], b.nama));
        try {
          const h = uraiJadwal(await lembarBanyakFileJadwal(files), lms);
          return { h, sesi: jadwalkanJd(h, {}) };
        } catch (e) {
          return { galat: e.message };
        }
      },
      [berkas.map(([nama, data]) => ({ nama, isi: Buffer.from(data).toString("base64") })), LMS],
    );
  const berkas = (n) => fs.readFileSync(path.join(ROOT, "tests/berkas", n));
  /** Excel menyimpan tanggal dan jam sebagai angka; hari ke-1 = 1 Januari 1900. */
  const serial = (tgl) => Date.parse(tgl) / 864e5 + 25569;

  const jenis = {
    "Excel .xlsx": () => [["jadwal.xlsx", buatXlsx(lembarPerKelas())]],
    "Excel lama .xls": () => [["jadwal-lama.xls", berkas("jadwal-lama.xls")]],
    ".xls berisi HTML (ekspor jadwal daring)": () => [["timetable.xls", xlsHtml()]],
    ".xls berisi XML 2003": () => [["timetable.xls", xlsXml()]],
    "OpenDocument .ods": () => [["jadwal.ods", berkas("jadwal.ods")]],
    "CSV": () => [["jadwal.csv", csv()]],
    "PDF cetakan": () => [["jadwal-cetak.pdf", berkas("jadwal-cetak.pdf")]],
    "enam file, satu per kelas": () => lembarPerKelas().map((l) => [l.nama + ".xlsx", buatXlsx([{ nama: "Sheet1", baris: l.baris.slice(2) }])]),
  };
  for (const [nama, isiFile] of Object.entries(jenis)) {
    it(nama, async () => {
      const r = await baca(isiFile());
      assert.equal(r.galat, undefined);
      assert.deepEqual(ringkas(r.sesi), SEMUA);
      assert.deepEqual(r.h.abai, []);
    });
  }
  it("tanggal dan jam yang tersimpan sebagai angka Excel", async () => {
    const lembar = [{ nama: "Data", baris: [["Kelas", "Tanggal", "Jam", "Trainer"], ...SESI.map((s) => [s.kelas, serial(s.tanggal), "19.00 - 20.30", s.trainer])] }];
    // Tanpa gaya sel, angka saja tidak diketahui sebagai tanggal: tidak boleh ditebak menjadi pertemuan yang salah.
    const r = await baca([["angka.xlsx", buatXlsx(lembar)]]);
    assert.equal(r.sesi?.length || 0, 0);
  });
  it("file yang salah ditolak dengan pesan yang jelas", async () => {
    assert.equal((await baca([["catatan.txt", "halo"]])).h.sesi.length, 0); // teks biasa boleh (daftar), tetapi ini bukan jadwal
    assert.match((await baca([["foto.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])]])).galat, /\.xlsx atau \.xls/);
    assert.ok((await baca([["rusak.xlsx", "bukan zip"]])).galat);
  });

  it("contoh Excel dari LMS: kosong saat baru diunduh, terbaca setelah diisi, dan petunjuknya diabaikan", async () => {
    const isiContoh = (kosong) => [
      { nama: "Nura Melati", isi: kosong ? {} : { "2|1": "Sinta", "3|1": "Mr. Arif\nFisika\nRuang 1" } },
      { nama: "Unggulan & <Baru>: 1/2", isi: kosong ? {} : { "7|3": "Ms. Dewi" } },
    ];
    const buat = (kosong) =>
      page.evaluate(async ([kelas, lms, pekan, jam]) => {
        const f = new File([xlsxJadwal({ lembaga: lms.lembaga, kelas, kolom: pekan.flatMap((p) => jam.map((j) => ({ judul: p, jam: j }))), trainer: lms.trainer.map((t) => t.nama), petunjuk: PETUNJUK_CONTOH_JADWAL })], "contoh.xlsx");
        const h = uraiJadwal(await lembarBanyakFileJadwal([f]), lms);
        return h.sesi.length ? { sesi: jadwalkanJd(h, {}), abai: h.abai } : { sesi: [], abai: h.abai };
      }, [isiContoh(kosong), LMS, PEKAN, JAM]);
    assert.deepEqual(await buat(true), { sesi: [], abai: [] });
    const r = await buat(false);
    assert.deepEqual(r.abai, []);
    assert.deepEqual(
      r.sesi.map((s) => [s.kelas.teks, s.tanggal, s.mulai, s.trainer.id, s.mapel?.id || "", s.ruang?.id || ""]),
      [
        ["Nura Melati", "2026-08-11", "19:00", "t5", "", ""],
        ["Nura Melati", "2026-08-12", "19:00", "t2", "Fisika", "r1"],
        ["Unggulan & <Baru>: 1/2", "2026-08-23", "19:00", "t3", "", ""],
      ],
    );
  });
});
