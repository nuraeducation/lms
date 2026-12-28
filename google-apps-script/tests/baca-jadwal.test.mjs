/**
 * Tes pembaca jadwal (web/BacaJadwal.js, BacaSiswa.js, FileJadwal.js) dan pembuat contoh Excel (ExcelJadwal.js): file bersusunan
 * cetakan aSc TimeTables, satu tabel semua kelas beserta daftar siswanya, dan berbagai bentuk lain yang mungkin dihasilkan atau
 * diketik sendiri, harus menghasilkan pertemuan dan siswa yang sama persis.
 * Bagian pertama tanpa peramban; bagian kedua membuka berkas sungguhan di Chromium.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { HARI, ID_TRAINER, JAM, KAKI, KELAS, LMS, PEKAN, SEMUA, SESI, csv, duaBaris, isi, kisi, kunci, lembarPerKelas, satuSel, tabel, xlsHtml, xlsXml } from "./contoh-jadwal.mjs";
import { buatXlsx } from "./docx-tulis.mjs";

/** Tidak ada di alur kerja penerbitan (tanpa npm install): bagian yang membuka browser dilewati dengan keterangan. */
const chromium = (() => { try { return createRequire(import.meta.url)("playwright").chromium; } catch { return null; } })();
const ROOT = new URL("..", import.meta.url).pathname;
const web = (f) => fs.readFileSync(path.join(ROOT, "web", f), "utf8");
const ctx = vm.createContext({ console });
for (const f of ["BacaJadwal.js", "BacaSiswa.js"]) vm.runInContext(web(f), ctx, { filename: f });
const polos = (x) => JSON.parse(JSON.stringify(x)); // objek dari konteks lain → objek biasa agar dapat dibandingkan
const urai = (lembar, opsi) => polos(ctx.uraiBerkasJadwal(lembar, { ...LMS, ...opsi }));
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
  const T = tabel();
  const susunan = {
    "satu tabel untuk semua kelas (contoh Excel dari LMS)": [{ nama: "Jadwal", baris: [["Jadwal Kelas Nura Education"], ["Petunjuk: isi sel kuning. Ubah tanggal mulai."], ["Tanggal mulai", "2026-08-10"], ["Jumlah pertemuan", "", "", ...KELAS.map(() => "6"), "36"], [...T[0], "Jumlah kelas", "Pemakaian ruang"], ...T.slice(1).map((b) => [...b, String(b.slice(3).filter(Boolean).length), "Ruang prioritas"])] }],
    "satu tabel, dua jam sehari, tanggal hanya di baris pertamanya": [{ nama: "Jadwal", baris: [["Tanggal", "Jam", ...KELAS], ...T.slice(1).flatMap((b) => [[b[1], "16.00 - 17.30", ...KELAS.map(() => "")], ["", b[2], ...b.slice(3)]])] }],
    "satu tabel, tanggal dalam sel gabungan": [{ nama: "Jadwal", baris: [["Tanggal", "Jam", ...KELAS], ...T.slice(1).flatMap((b) => [[b[1], "16.00 - 17.30"], ["", b[2], ...b.slice(3)]])], gabung: T.slice(1).map((_, i) => [1 + 2 * i, 0, 2 + 2 * i, 0]) }],
    "satu tabel, \"Kelas\" di atas nama-nama kelasnya": [{ nama: "Jadwal", baris: [["No", "Hari/Tanggal", "Waktu", "Kelas"], ["", "", "", ...KELAS], ...T.slice(1).map((b, i) => [String(i + 1), `${b[0]}, ${b[1]}`, ...b.slice(2)])], gabung: [[0, 3, 0, 2 + KELAS.length]] }],
    "satu tabel, jam mulai dan selesai terpisah": [{ nama: "Jadwal", baris: [["Hari", "Tanggal", "Mulai", "Selesai", ...KELAS, "Keterangan"], ...T.slice(1).map((b) => [b[0], b[1], "19:00", "20:30", ...b.slice(3), ""])] }],
    "satu tabel per pekan, barisnya hanya nama hari": [0, 1].map((w) => ({ nama: "Pekan " + (w + 1), baris: [[PEKAN[w]], ["Hari", "Waktu", ...KELAS], ...HARI.map((h) => [h, J2, ...KELAS.map((k) => isi(k, w, h))])] })),
    "satu tabel, kolomnya trainer": [{ nama: "Jadwal", baris: [["Hari", "Tanggal", "Waktu", ...LMS.trainer.map((t) => t.nama)], ...T.slice(1).map((b) => [...b.slice(0, 3), ...LMS.trainer.map((t) => KELAS.filter((_, i) => ID_TRAINER[b[3 + i]] === t.id).join("\n"))])] }],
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

  it("satu tabel: kelas baru, tanda centang, sel yang melebar ke beberapa kelas, dan jam sendiri di dalam sel", () => {
    const h = urai([{ nama: "Jadwal", baris: [
      ["Hari", "Tanggal", "Waktu", "Nura Melati", "Nura Flamboyan", "Nama Kelas 3"],
      ["Senin", "10/08/2026", "19.00-20.30", "✓", "Mr. Baru", ""],
      ["Selasa", "11/08/2026", "19.00-20.30", "Sinta\nTry out", "", ""],
      ["Rabu", "12/08/2026", "", "16.00-17.30 Mr. Arif", "LIBUR", "-"],
      ["Kamis", "13/08/2026", "19.00-20.30", "", "", ""],
      ["Jumlah", "", "", "3", "2", "0"],
    ], gabung: [[2, 3, 2, 4]] }]);
    assert.deepEqual(h.sesi.map((s) => [s.kelas.teks, s.kelas.id, s.tanggal, s.mulai, s.trainer?.teks || "", s.catatan]).sort(), [
      ["Nura Flamboyan", "", "2026-08-10", "19:00", "Mr. Baru", ""],
      ["Nura Flamboyan", "", "2026-08-11", "19:00", "Sinta", "Try out"],
      ["Nura Melati", "k1", "2026-08-10", "19:00", "", ""],
      ["Nura Melati", "k1", "2026-08-11", "19:00", "Sinta", "Try out"],
      ["Nura Melati", "k1", "2026-08-12", "16:00", "Mr. Arif", ""],
    ]);
    assert.deepEqual(h.abai, []);
  });
  it("satu tabel: kolomnya ruang, isinya kelas dan trainer", () => {
    const h = urai([{ nama: "Jadwal", baris: [["Tanggal", "Waktu", "Ruang 1", "Ruang 4"], ["11/08/2026", "19.00-20.30", "Nura Melati\nMs. Dewi", "Nura Mawar (Mr. Arif)"]] }]);
    assert.deepEqual(h.sesi.map((s) => [s.kelas.id, s.trainer.id, s.ruang.teks, s.ruang.id]).sort(), [["k1", "t3", "Ruang 1", "r1"], ["k2", "t2", "Ruang 4", ""]]);
  });
  it("rumus yang gagal dilaporkan letaknya, tidak dianggap sel kosong", () => {
    const rusak = (ubah) => { const b = tabel(); ubah(b); const h = urai([{ nama: "Jadwal", baris: b }]); return [h.rusak, h.sesi.length]; };
    assert.deepEqual(rusak(() => {}), [[], 36]);
    assert.deepEqual(rusak((b) => { b[2][1] = "#REF!"; }), [["Jadwal!B3 (#REF!)"], 36 - tabel()[2].slice(3).filter(Boolean).length]);
    assert.deepEqual(rusak((b) => { b[2][2] = "########"; })[0], ["Jadwal!C3 (########)"]);
    assert.deepEqual(rusak((b) => { b[1][3] = "#N/A"; })[0], ["Jadwal!D2 (#N/A)"]);
    assert.deepEqual(rusak((b) => { b.push(["", "#VALUE!", "19.00 - 20.30"]); }), [[], 36], "baris tanpa kelas tidak perlu diperbaiki");
    assert.deepEqual(urai([{ nama: "Data", baris: [["Kelas", "Tanggal", "Jam", "Trainer"], ["Nura Melati", "11/08/2026", "19.00-20.30", "#N/A"]] }]).rusak, ["Data!D2 (#N/A)"]);
    const l = lembarPerKelas()[0];
    l.baris[4][2] = "#NAME?";
    assert.deepEqual(urai([l]).rusak, ["Nura Melati!C5 (#NAME?)"]);
  });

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

describe("Baca jadwal: daftar siswa dan ruang di file yang sama", () => {
  const J = { nama: "Jadwal", baris: tabel() };
  const siswa = (h) => h.siswa.map((x) => namaKelas(x.kelas) + ": " + x.nama).sort();
  const HARAP = ["Nura Mawar: Budi", "Nura Mawar: Rara Sekar", "Nura Melati: Andi Pratama", "Nura Melati: Siti Aminah"];
  const susunan = {
    "satu kolom satu kelas (contoh Excel dari LMS)": [J, { nama: "Siswa", baris: [["Daftar Siswa"], ["Petunjuk: tulis nama lengkap siswa di bawah nama kelasnya."], ["Jumlah", "2", "2"], ["No", "Nura Melati", "Nura Mawar"], ["1", "Andi Pratama", "Budi"], ["2", "Siti Aminah", "Rara Sekar"], ["3", "", "Contoh: Orang Lain"], ["4"]] }],
    "satu kolom satu kelas, tanpa nomor, di lembar bernama lain": [J, { nama: "Sheet2", baris: [["Nura Melati (2 siswa)", "Nura Mawar (2 siswa)"], ["1. Andi Pratama", "1. Budi"], ["2. Siti Aminah", "2. Rara Sekar"]] }],
    "daftar biasa, kelas hanya di baris pertamanya": [J, { nama: "Data Siswa", baris: [["No", "Nama Lengkap", "Kelas", "No HP"], ["1", "Andi Pratama", "Nura Melati", "0812-3456"], ["2", "Siti Aminah", "", "0813"], ["3", "Budi", "Nura Mawar", ""], ["4", "Rara Sekar", "", ""], ["", "Jumlah siswa", "4"]] }],
    "satu lembar satu kelas": [J, { nama: "Siswa Nura Melati", baris: [["No", "Nama", "Asal Sekolah"], ["1", "Andi Pratama", "SMA 1"], ["2", "Siti Aminah", "SMA 2"]] }, { nama: "Nura Mawar", baris: [["No", "Nama"], ["1", "Budi"], ["2", "Rara Sekar"]] }],
    "judul kelas di atas daftarnya": [J, { nama: "Siswa", baris: [["DAFTAR SISWA"], ["Kelas: Nura Melati"], ["No", "Nama"], ["1", "Andi Pratama"], ["2", "Siti Aminah"], [], ["Kelas: Nura Mawar"], ["No", "Nama"], ["1", "Budi"], ["2", "Rara Sekar"]] }],
    "dua daftar berdampingan": [J, { nama: "Siswa", baris: [["Nura Melati", "", "", "Nura Mawar"], ["No", "Nama", "", "No", "Nama"], ["1", "Andi Pratama", "", "1", "Budi"], ["2", "Siti Aminah", "", "2", "Rara Sekar"]] }],
    "satu sel berisi beberapa nama": [J, { nama: "Peserta", baris: [["Kelas", "Nama Siswa"], ["Nura Melati", "Andi Pratama, Siti Aminah"], ["Nura Mawar", "Budi\nRara Sekar"]] }],
    "di bawah jadwalnya": [{ nama: "Sheet1", baris: [...tabel(), [], ["Daftar siswa"], ["No", ...KELAS], ["1", "Andi Pratama", "Budi"], ["2", "Siti Aminah", "Rara Sekar"]] }],
    "file terpisah (CSV)": [J, { nama: "", berkas: "daftar siswa.csv", baris: [["Nama", "Kelas"], ["Andi Pratama", "Melati"], ["Siti Aminah", "Melati"], ["Budi", "NURA MAWAR"], ["Rara Sekar", "Mawar"]] }],
    "bersama cetakan aSc": [...lembarPerKelas(), { nama: "Siswa", baris: [["Nura Melati", "Nura Mawar"], ["Andi Pratama", "Budi"], ["Siti Aminah", "Rara Sekar"]] }],
  };
  for (const [nama, lembar] of Object.entries(susunan)) {
    it(nama, () => {
      const h = urai(lembar);
      assert.deepEqual(siswa(h), HARAP);
      assert.deepEqual(ringkas(h.sesi), SEMUA, "jadwalnya tetap utuh");
      assert.deepEqual([h.abai, h.tanpaKelas, h.ruang, h.rusak], [[], [], null, []]);
    });
  }
  it("username dan kata sandi ikut terbaca; siswa di dua kelas tercatat di keduanya", () => {
    const h = urai([J, { nama: "Siswa", baris: [["Nama", "Kelas", "Username", "Kata Sandi"], ["Andi Pratama", "Nura Melati, Nura Mawar", "andi", "rahasia1"], ["Budi", "Nura Dahlia", "", ""]] }]);
    assert.deepEqual(h.siswa.map((x) => [x.nama, x.kelas.id, x.username, x.sandi]), [["Andi Pratama", "k1", "andi", "rahasia1"], ["Andi Pratama", "k2", "andi", "rahasia1"], ["Budi", "k6", "", ""]]);
  });
  it("kelas yang belum ada di LMS: lembar Siswa mengikuti penulisan di jadwalnya, kelas yang mirip tidak digabung", () => {
    const baris = [["Hari", "Tanggal", "Waktu", "Nura Flamboyan", "XI IPA 1"], ["Senin", "10/08/2026", "19.00-20.30", "Sinta", "Sinta"]];
    const h = urai([{ nama: "Jadwal", baris }, { nama: "Siswa", baris: [["No", "Flamboyan", "XI IPA1", "XII IPA 1"], ["1", "Andi", "Budi", "Cici"]] }]);
    assert.deepEqual(h.siswa.map((x) => [x.nama, x.kelas.teks]), [["Andi", "Nura Flamboyan"], ["Budi", "XI IPA 1"], ["Cici", "XII IPA 1"]]);
  });
  it("lembar siswa yang kosong, dan lembar lain yang bukan daftar siswa, tidak menambah siswa maupun kelas", () => {
    for (const lain of [
      { nama: "Siswa", baris: [["No", ...KELAS], ["1", "Contoh: Andi Pratama"], ["2"]] },
      { nama: "Daftar", baris: [["Mr. Bagas", "", "3"], ["Mr. Arif", "", "1"], ["Ms. Dewi"]] },
      { nama: "Biaya", baris: [["Uraian", "Jumlah"], ["Sewa ruang", "100000"]] },
    ]) {
      const h = urai([J, lain]);
      assert.deepEqual([h.siswa, ringkas(h.sesi)], [[], SEMUA], lain.nama);
    }
    assert.deepEqual(urai([J, { nama: "Siswa", baris: [["Nama"], ["Andi Pratama"]] }]).tanpaKelas, ["Andi Pratama"], "nama tanpa kelas dilaporkan");
  });
  it("jadwal yang ditulis per siswa: siswanya terbaca, pertemuannya tetap satu", () => {
    const b = ["Nura Melati", "Selasa", "11/08/2026", "19.00 - 20.30", "Sinta"];
    const h = urai([{ nama: "Data", baris: [["Nama Siswa", "Kelas", "Hari", "Tanggal", "Waktu", "Trainer"], ["Andi", ...b], ["Budi", ...b]] }]);
    assert.deepEqual([siswa(h), h.sesi.length, h.sesi[0].dobel], [["Nura Melati: Andi", "Nura Melati: Budi"], 1, false]);
  });
  it("ruang prioritas dan ruang cadangan", () => {
    const bentuk = [
      [["Ruang prioritas", "Ruang 1, Ruang 4, Teras Cafe"], ["Ruang cadangan", "Ruang 2"]],
      [["Tanggal mulai", "2026-08-10", "", "Ruang prioritas", "Ruang 1, Ruang 4, Teras Cafe", "", "Ruang cadangan", "Ruang 2"]],
      [["Prioritas ruang", "Ruang 1", "Ruang 4", "Teras Cafe"], ["Ruang cadangan (jika 4 kelas semalam)", "Ruang 2"]],
      [["RUANGAN PRIORITAS:", "Ruang 1\nRuang 4\nTeras Cafe"], ["RUANGAN CADANGAN:", "Ruang 2"]],
      [["Ruang prioritas: Ruang 1, 4 dan Teras Café; Ruang cadangan: Ruang 2"]],
      [["Ruang utama: Ruang 1, Ruang 4 & Teras Cafe. Cadangan: Ruang 2"]],
    ];
    for (const b of bentuk) {
      const h = urai([{ nama: "Jadwal", baris: [["Jadwal semua kelas"], ...b, ...tabel()] }]);
      const id = (r) => r.map((x) => x.id || "?" + x.teks);
      assert.deepEqual([id(h.ruang.utama), id(h.ruang.cadangan), ringkas(h.sesi), h.abai], [["r1", "?Ruang 4", "r3"], ["r2"], SEMUA, []], JSON.stringify(b));
    }
    for (const t of ["Ruang 2 adalah ruang cadangan", "Jadwal kelas utama"]) assert.equal(urai([{ nama: "Jadwal", baris: [[t], ...tabel()] }]).ruang, null, t);
    const h = urai([{ nama: "Data", baris: [["Kelas", "Tanggal", "Jam", "Ruang", "Trainer"], ["Nura Melati", "11/08/2026", "19.00-20.30", "Ruang Utama", "Sinta"], ["Nura Mawar", "", "", "Ruang Cadangan", "Mr. Arif"]] }]);
    assert.deepEqual([h.ruang, h.sesi.map((s) => s.ruang.teks)], [null, ["Ruang Utama", "Ruang Cadangan"]], "di kolom Ruang, itu nama ruangnya");
  });
});

describe("Mencocokkan siswa di file dengan akun LMS", () => {
  const A = (id, nama, kelas, aktif = true) => ({ id, nama, username: id, kelas, aktif });
  const akun = [
    A("andi", "Andi Pratama", ["k1"]), A("siti", "Siti Aminah", ["k1"]), A("fajar", "Muhammad Fajar", ["k1"]), A("rizky", "Rizky", ["k1"]),
    A("budi", "Budi Santoso", ["k2"]), A("dewi", "Dewi", ["k2"]), A("citra", "Citra Lestari", []), A("eka", "Eka Putra", ["k3"], false),
  ];
  const cocok = (siswa, lain) => {
    const r = polos(ctx.cocokkanSiswaJd({ siswa: siswa.map(([kelas, nama, username = "", sandi = ""]) => ({ kelas, nama, username, sandi })), akun, ...lain }));
    return {
      orang: r.orang.map((o) => [o.nama, o.akun?.id || "baru", o.masuk.join("+"), o.lepas.join("+"), (o.ragu ? "ragu:" + o.calon.map((a) => a.id).join("+") : "") + (o.dua ? "dua" : "")]),
      hilang: r.hilang.map((h) => h.akun.id + ":" + h.kelas.join("+")),
      asli: r.orang,
    };
  };
  it("nama yang sama di kelas yang sama langsung cocok, termasuk singkatan Muhammad", () => {
    const r = cocok([["k1", "ANDI PRATAMA"], ["k1", "Siti  Aminah"], ["k1", "Muh. Fajar"], ["k1", "Rizky"], ["k3", "Eka Putra"]]);
    assert.deepEqual(r.orang.map((o) => o.slice(1)), [["andi", "", "", ""], ["siti", "", "", ""], ["fajar", "", "", ""], ["rizky", "", "", ""], ["eka", "", "", ""]]);
    assert.deepEqual(r.hilang, []);
  });
  it("yang hanya mirip ditandai untuk dilihat admin; yang tidak dikenal menjadi akun baru", () => {
    const r = cocok([["k1", "Andi Pratma"], ["k1", "Siti A."], ["k1", "Rizky Ramadhan"], ["k1", "Orang Baru"], ["k3", "Budi Santosa"]]);
    assert.deepEqual(r.orang.map((o) => o.slice(1)), [["andi", "", "", "ragu:andi"], ["siti", "", "", "ragu:siti"], ["rizky", "", "", "ragu:rizky"], ["baru", "k1", "", ""], ["baru", "k3", "", "ragu:budi"]]);
    assert.deepEqual(r.hilang, ["fajar:k1"]);
  });
  it("pilihan admin berlaku, dan nama yang pernah dipasangkan langsung cocok", () => {
    const r = cocok([["k1", "Andi Pratma"], ["k3", "Budi Santosa"]], { pilih: { "k1|andi pratma": "baru", "k3|budi santosa": "budi" } });
    assert.deepEqual(r.orang.map((o) => o.slice(1)), [["baru", "k1", "", "ragu:andi"], ["budi", "k3", "", "ragu:budi"]]);
    assert.deepEqual(cocok([["k1", "Kiki"]], { alias: { "k1|kiki": "rizky" } }).orang, [["Kiki", "rizky", "", "", ""]]);
  });
  it("pindah kelas hanya bila daftar kelas lamanya juga ada di file; siswa tanpa kelas masuk ke kelasnya", () => {
    assert.deepEqual(cocok([["k2", "Andi Pratama"], ["k1", "Siti Aminah"]]).orang[0], ["Andi Pratama", "andi", "k2", "k1", ""]);
    assert.deepEqual(cocok([["k2", "Andi Pratama"]]).orang[0], ["Andi Pratama", "andi", "k2", "", ""], "daftar kelas lamanya tidak ada di file: tetap di kedua kelas");
    assert.deepEqual(cocok([["k3", "Citra Lestari"]]).orang[0], ["Citra Lestari", "citra", "k3", "", ""]);
    assert.deepEqual(cocok([["k3", "Dewi"]]).orang[0], ["Dewi", "dewi", "k3", "", "ragu:dewi"], "nama satu kata di kelas lain belum tentu orang yang sama");
  });
  it("nama yang sama di dua kelas adalah satu siswa, kecuali admin menyatakan lain", () => {
    assert.deepEqual(cocok([["k1", "Orang Baru"], ["k2", "Orang Baru"]]).orang, [["Orang Baru", "baru", "k1+k2", "", "dua"]]);
    assert.equal(cocok([["k1", "Orang Baru"], ["k2", "Orang Baru"]], { pilih: { "dua|k1|orang baru": true } }).orang.length, 2);
    assert.equal(cocok([["k1", "Putri"], ["k2", "Putri"]]).orang.length, 2, "nama satu kata: dua siswa");
    assert.deepEqual(cocok([["k1", "Andi Pratama"], ["k3", "Andi Pratama"]]).orang, [["Andi Pratama", "andi", "k3", "", "ragu:andi"]]);
  });
  it("siswa yang memang ikut dua kelas di LMS tidak ditanyakan lagi; yang senama di kelas masing-masing tetap dua orang", () => {
    const dua = { akun: [A("gita", "Gita Savitri", ["k1", "k2"]), A("tono", "Tono", ["k1", "k2"])] };
    assert.deepEqual(cocok([["k1", "Gita Savitri"], ["k1", "Tono"], ["k2", "Tono"], ["k2", "Gita Savitri"]], dua).orang, [["Gita Savitri", "gita", "", "", ""], ["Tono", "tono", "", "", ""]]);
    assert.deepEqual(cocok([["k1", "Gita Savitri"], ["k2", "Tono"]], dua).hilang, ["gita:k2", "tono:k1"]);
    const senama = { akun: [A("andi1", "Andi Pratama", ["k1"]), A("andi2", "Andi Pratama", ["k2"])] };
    assert.deepEqual(cocok([["k2", "Andi Pratama"], ["k1", "Andi Pratama"]], senama).orang, [["Andi Pratama", "andi2", "", "", ""], ["Andi Pratama", "andi1", "", "", ""]]);
  });
  it("username di file menentukan orangnya", () => {
    assert.deepEqual(cocok([["k3", "Andi Pratama", "ANDI"]]).orang[0].slice(0, 3), ["Andi Pratama", "andi", "k3"]);
    const r = cocok([["k3", "Orang Lain", "budi"], ["k3", "Baru Sekali", "baru1", "sandi123"]]);
    assert.deepEqual(r.asli.map((o) => [o.akun, o.username, o.sandi]), [[null, "budi", ""], [null, "baru1", "sandi123"]], "username milik orang lain ditolak server beserta nama pemiliknya");
  });
  it("kemiripan nama", () => {
    const mirip = (a, b) => ctx.miripSiswaJd(ctx.kataNamaJd(a), ctx.kataNamaJd(b));
    const harap = [
      ["Moch Rizal", "Mohammad Rizal", 3], ["Sitti Nur Aisyah", "Siti Nur Aisyah", 3], ["Ma'ruf", "Maruf", 3], ["José", "Jose", 3],
      ["Nur Aisyah", "Siti Nur Aisyah", 2], ["Ahmad F.", "Ahmad Fauzi", 2], ["Nur Fadilah", "Nur Fadhilah", 2], ["Zahra", "Zahrah", 2],
      ["Rizky", "Rizky Pratama", 1], ["Muhammad Ali", "Muhammad Akbar", 0], ["Muhammad", "Muhammad Akbar", 0], ["Andi A", "Andi B", 0], ["Ana", "Ani", 0], ["Andi Pratama", "Budi Pratama", 0],
    ];
    for (const [a, b, n] of harap) assert.deepEqual([mirip(a, b), mirip(b, a)], [n, n], a + " / " + b);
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
    for (const f of ["TeksKaya.js", "JenisFile.js", "ImporSoal.js", "BacaPdf.js", "BacaDoc.js", "BacaJadwal.js", "BacaSiswa.js", "ExcelJadwal.js", "FileJadwal.js"]) await page.addScriptTag({ content: web(f) });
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
          const h = uraiBerkasJadwal(await lembarBanyakFileJadwal(files), lms);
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

  describe("Excel satu file dari LMS", () => {
    const RUANG = { utama: ["Ruang 1", "Ruang 4", "Teras Cafe"], cadangan: ["Ruang 2"] };
    /** Buat filenya di peramban, lalu baca kembali. ubah = perubahan pada isi XML-nya, seperti setelah disimpan di Excel. */
    const bolakBalik = (d, ubah = []) =>
      page.evaluate(async ([d, lms, ubah]) => {
        const blob = xlsxJadwal(d);
        const zip = bacaZip(await blob.arrayBuffer());
        const isi = async (n) => new TextDecoder().decode(await bukaEntriZip(entriZip(zip, n)));
        const nama = Object.keys(zip);
        const berkas = [];
        for (const n of nama) { let x = await isi(n); for (const [b, dari, ke] of ubah) if (b === n) { if (!x.includes(dari)) throw new Error("tidak ada: " + dari); x = x.split(dari).join(ke); } berkas.push({ nama: n, isi: x }); }
        const f = new File([zipSimpanImpor(berkas, MIME_XLSX)], "Jadwal.xlsx");
        const h = uraiBerkasJadwal(await lembarBanyakFileJadwal([f]), lms);
        return { h, sesi: jadwalkanJd(h, {}), nama };
      }, [d, LMS, ubah]).then(polos);
    const isiJadwal = Object.fromEntries(SESI.map((s) => [`${(Date.parse(s.tanggal) - Date.parse("2026-08-10")) / 864e5}|0|${KELAS.indexOf(s.kelas)}`, LMS.trainer.find((t) => t.id === ID_TRAINER[s.trainer]).nama]));
    const d = { lembaga: LMS.lembaga, kelas: KELAS.map((nama, i) => ({ nama, siswa: i < 2 ? ["Siswa " + nama, "Rara & <Sekar>"] : [] })), trainer: LMS.trainer.map((t) => ({ nama: t.nama })), ruang: RUANG, mulai: "2026-08-10", hari: 14, jam: ["19:00 - 20:30"], isi: isiJadwal };

    it("jadwal, siswa, dan ruangnya terbaca utuh", async () => {
      const r = await bolakBalik(d);
      assert.deepEqual(ringkas(r.sesi), SEMUA);
      assert.deepEqual(r.h.siswa.map((x) => [x.kelas.id, x.nama]).sort(), [["k1", "Rara & <Sekar>"], ["k1", "Siswa Nura Melati"], ["k2", "Rara & <Sekar>"], ["k2", "Siswa Nura Mawar"]]);
      assert.deepEqual([r.h.ruang.utama.map((x) => x.teks), r.h.ruang.cadangan.map((x) => x.teks), r.h.abai, r.h.rusak, r.h.bedaHari], [RUANG.utama, RUANG.cadangan, [], [], []]);
    });
    it("yang baru diunduh: belum ada pertemuan, contoh nama siswa tidak ikut", async () => {
      const r = await bolakBalik({ ...d, kelas: [1, 2].map((n) => ({ nama: "Nama Kelas " + n })), trainer: [], isi: {}, jam: JAM });
      assert.deepEqual([r.h.sesi, r.h.siswa, r.h.tanpaKelas, r.h.abai, r.h.rusak], [[], [], [], [], []]);
    });
    it("nama kelas dengan tanda baca, dan tanggal mulai yang dihapus atau salah", async () => {
      const satu = { ...d, kelas: [{ nama: "Unggulan & <Baru>: 1/2", siswa: ["Andi"] }], isi: { "0|0|0": "Ms. Dewi" } };
      const r = await bolakBalik(satu);
      assert.deepEqual([r.sesi.map((s) => [s.kelas.teks, s.tanggal, s.trainer.id]), r.h.siswa.map((x) => x.kelas.teks)], [[["Unggulan & <Baru>: 1/2", "2026-08-10", "t3"]], ["Unggulan & <Baru>: 1/2"]]);
      // Excel menyimpan hasil rumus yang gagal sebagai sel bertipe "e", dan rumus yang belum dihitung tanpa hasil.
      const n = Date.parse("2026-08-10") / 864e5 + 25569;
      const lembar = "xl/worksheets/sheet1.xml";
      const rumus = "<f>IF($B$3=&quot;&quot;,&quot;&quot;,$B$3+0)</f>";
      const sel = `${rumus}<v>${n}</v>`;
      assert.deepEqual((await bolakBalik(satu, [[lembar, sel, rumus]])).h.rusak, ["Jadwal!B6 (#BELUM DIHITUNG)"]);
      assert.deepEqual((await bolakBalik(satu, [[lembar, sel, "<v>46000</v>"]])).sesi[0].tanggal, "2025-12-09");
    });
    it("daftar akun baru menjadi berkas Excel yang terbaca kembali", async () => {
      const r = await page.evaluate(async () => {
        const f = new File([xlsxTabel("Akun", "Akun siswa baru", [{ judul: "Nama", lebar: 30 }, { judul: "Username", lebar: 20 }], [["Andi & Budi", "andi"], ["Siti", "siti"]])], "akun.xlsx");
        return (await lembarBanyakFileJadwal([f])).map((l) => [l.nama, l.baris]);
      });
      assert.deepEqual(r, [["Akun", [["Akun siswa baru"], ["Nama", "Username"], ["Andi & Budi", "andi"], ["Siti", "siti"]]]]);
    });
  });
});
