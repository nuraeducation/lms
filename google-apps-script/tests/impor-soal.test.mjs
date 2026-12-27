/**
 * Tes impor soal dari file (v1.9): pengurai teks soal, pembaca Word (.docx) & Excel (.xlsx) di peramban,
 * templat Word yang dapat diunduh, dan konversi PDF/DOC/foto lewat Google Drive di server.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";
import { buatDocx, buatXlsx, docxDariTeks, PNG_KECIL } from "./docx-tulis.mjs";
import { naskahAcak, ringkasSoal, terlipat } from "./naskah-acak.mjs";
import { NASKAH, PENOMORAN, TABEL, WORD } from "./naskah-bentuk.mjs";

const require = createRequire(import.meta.url);
/** Tidak ada di alur kerja penerbitan (tanpa npm install): bagian yang membuka browser dilewati dengan keterangan. */
const chromium = (() => { try { return require("playwright").chromium; } catch { return null; } })();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = (f) => fs.readFileSync(path.join(root, "web", f), "utf8");
const SKRIP = web("JenisFile.js") + web("ImporSoal.js");
const polos = (x) => JSON.parse(JSON.stringify(x));
/** Ringkasan satu soal seperti di TABEL dan WORD: [bentuk, jumlah pilihan/pernyataan, kunci, label?]. */
const ringkas = (q) => [q.tipe, q.opsi.length, q.tipe === "PG" ? q.kunci : q.kunciJamak, ...(q.labelBs ? [q.labelBs] : [])];
/** Perbedaan hasil baca dengan naskah di naskah-bentuk.mjs; kosong = sama. */
function bedaNaskah(c, h) {
  const beda = [];
  const cek = (apa, dapat, harap) => JSON.stringify(dapat) !== JSON.stringify(harap) && beda.push(`${apa}: ${JSON.stringify(dapat)} ≠ ${JSON.stringify(harap)}`);
  cek("bentuk", h.soal.map((q) => q.tipe), c.harap);
  if (beda.length) return beda;
  (c.kunci || []).forEach((x, i) => x !== undefined && cek("kunci soal " + (i + 1), h.soal[i].tipe === "PG" ? h.soal[i].kunci : h.soal[i].kunciJamak, x));
  if (c.tanya) cek("pertanyaan", h.soal.map((q) => q.pertanyaan), c.tanya);
  if (c.jumlahOpsi) cek("jumlah pilihan", h.soal.map((q) => q.opsi.length), c.jumlahOpsi);
  if (c.bahas) cek("pembahasan", h.soal.map((q) => q.pembahasan), c.bahas);
  if (c.label) cek("label", h.soal.map((q) => q.labelBs), c.label);
  if (c.bagian) cek("bagian", h.bagian, c.bagian);
  return beda;
}

describe("Pengurai soal (teks)", () => {
  const ctx = vm.createContext({ console });
  vm.runInContext(SKRIP, ctx);
  const urai = (baris) => polos(ctx.parseTempelSoal(baris.join("\n")));

  it("format tempel lama: semua tipe soal, bagian, poin TKP, bobot", () => {
    const h = urai([
      "Bagian: TWK",
      "1. Pancasila disahkan pada tanggal …",
      "A. 17 Agustus 1945",
      "B. 18 Agustus 1945 *",
      "C. 1 Juni 1945",
      "Pembahasan: Disahkan PPKI pada 18 Agustus 1945.",
      "",
      "2. Pilih semua bilangan prima.",
      "A. 2 *",
      "B. 4",
      "C. 5 *",
      "",
      "Bagian: TIU",
      "3. Tentukan benar atau salah.",
      "- 2 + 2 = 4 [B]",
      "- 3 × 3 = 6 [S]",
      "",
      "4. 25% dari 1.200 adalah …",
      "Jawaban: 300 | tiga ratus",
      "",
      "Bagian: TKP",
      "5. Rekan kerja kesulitan menyelesaikan tugas. Sikap saya …",
      "A. Membiarkan saja [1]",
      "B. Membantu bila diminta [3]",
      "C. Menawarkan bantuan [5]",
      "",
      "6. Jelaskan pengertian logaritma!",
      "Bobot: 5",
    ]);
    assert.deepEqual(h.bagian, ["TWK", "TIU", "TKP"]);
    assert.deepEqual(
      h.soal.map((q) => q.tipe),
      ["PG", "PGK", "BS", "ISIAN", "PG", "ESAI"],
    );
    const [q1, q2, q3, q4, q5, q6] = h.soal;
    assert.equal(q1.kunci, 1);
    assert.equal(q1.pembahasan, "Disahkan PPKI pada 18 Agustus 1945.");
    assert.deepEqual(q1.opsi, ["17 Agustus 1945", "18 Agustus 1945", "1 Juni 1945"]);
    assert.deepEqual(q2.kunciJamak, [0, 2]);
    assert.deepEqual(q3.kunciJamak, [true, false]);
    assert.deepEqual(q4.kunciJamak, ["300", "tiga ratus"]);
    assert.deepEqual(q5.poinOpsi, [1, 3, 5]);
    assert.equal(q5.kunci, 2);
    assert.equal(q6.bobot, 5);
    assert.deepEqual(
      h.soal.map((q) => q.bagian),
      ["TWK", "TWK", "TIU", "TIU", "TKP", "TKP"],
    );
    assert.ok(h.soal.every((q) => !q.perluCek.length));
  });

  it("dokumen sekolah: kop, petunjuk, wacana, opsi sebaris, sub-daftar, skor, dan KUNCI JAWABAN di akhir", () => {
    const h = urai([
      "UJIAN TENGAH SEMESTER GANJIL",
      "SMA NEGERI 1 CONTOH",
      "TAHUN PELAJARAN 2026/2027",
      "Mata Pelajaran : Matematika",
      "Kelas : XII",
      "Waktu : 90 menit",
      "Nama : ..............",
      "Petunjuk Umum:",
      "1. Tulis nama dan nomor peserta.",
      "2. Periksa dan bacalah soal dengan teliti.",
      "3. Dahulukan soal yang mudah.",
      "I. PILIHAN GANDA",
      "Pilihlah jawaban yang paling tepat!",
      "1. Hasil dari 2 + 3 adalah ...",
      "A. 4",
      "B. 5",
      "C. 6",
      "D. 7",
      "2. Perhatikan pernyataan berikut!",
      "1) Air mendidih pada 100°C",
      "2) Es mencair pada 0°C",
      "3) Air membeku pada 10°C",
      "Pernyataan yang benar adalah ...",
      "A. 1 dan 2",
      "B. 1 dan 3",
      "C. 2 dan 3",
      "D. semua benar",
      "Bacalah teks berikut untuk menjawab soal nomor 3-4!",
      "Pada suatu hari, si Kancil berjalan-jalan di hutan dan bertemu buaya yang sedang lapar sekali di tepi sungai.",
      "3. Tokoh utama cerita adalah ...",
      "A. Buaya B. Kancil C. Harimau D. Gajah",
      "4. Latar tempat cerita adalah ...",
      "a. hutan",
      "b. kota",
      "c. laut",
      "d. desa",
      "5. Nilai x jika 2x = 10 adalah ... (skor 2)",
      "A. 2",
      "B. 5",
      "C. 10",
      "D. 20",
      "II. URAIAN",
      "1. Jelaskan pengertian bilangan prima!",
      "2. Sebutkan ibu kota Indonesia!",
      "KUNCI JAWABAN",
      "Pilihan Ganda",
      "1. B 2. A 3. B 4. A 5. B",
      "Uraian",
      "1. Bilangan prima adalah bilangan asli lebih dari 1 yang hanya habis dibagi 1 dan dirinya sendiri.",
      "2. Jakarta",
    ]);
    assert.equal(h.judul, "UJIAN TENGAH SEMESTER GANJIL");
    assert.equal(h.mapel, "Matematika");
    assert.equal(h.durasiMenit, 90);
    assert.match(h.petunjuk, /Periksa dan bacalah soal/);
    assert.deepEqual(h.bagian, ["Pilihan Ganda", "Uraian"]);
    assert.equal(h.soal.length, 7);
    const pg = h.soal.slice(0, 5);
    assert.ok(pg.every((q) => q.tipe === "PG" && q.bagian === "Pilihan Ganda"));
    assert.deepEqual(
      pg.map((q) => q.kunci),
      [1, 0, 1, 0, 1],
    );
    assert.match(pg[1].pertanyaan, /1\) Air mendidih[\s\S]*Pernyataan yang benar/, "sub-daftar tetap bagian dari soal 2");
    assert.match(pg[2].pertanyaan, /^Bacalah teks berikut[\s\S]*si Kancil[\s\S]*Tokoh utama/, "wacana ikut pada soal 3");
    assert.match(pg[3].pertanyaan, /si Kancil[\s\S]*Latar tempat/, "wacana juga ikut pada soal 4");
    assert.deepEqual(pg[2].opsi, ["Buaya", "Kancil", "Harimau", "Gajah"]);
    assert.deepEqual(pg[3].opsi, ["hutan", "kota", "laut", "desa"]);
    assert.equal(pg[4].bobot, 2);
    assert.doesNotMatch(pg[4].pertanyaan, /skor/);
    const [e1, e2] = h.soal.slice(5);
    assert.equal(e1.tipe, "ESAI");
    assert.equal(e1.bagian, "Uraian");
    assert.match(e1.pembahasan, /^Kunci jawaban: Bilangan prima adalah/);
    assert.equal(e2.bagian, "Uraian");
    assert.ok(e2.tipe === "ESAI" || e2.tipe === "ISIAN");
  });

  it("soal tanpa nomor, baris Kunci/Jawaban, sub-soal esai, dan soal tanpa kunci ditandai perlu dicek", () => {
    const a = urai(["Ibu kota Indonesia adalah", "A. Bandung", "B. Jakarta", "Kunci: B", "", "Sebutkan nama presiden pertama RI", "Jawaban: Soekarno | Ir. Soekarno"]);
    assert.equal(a.soal.length, 2);
    assert.equal(a.soal[0].kunci, 1);
    assert.equal(a.soal[1].tipe, "ISIAN");
    assert.deepEqual(a.soal[1].kunciJamak, ["Soekarno", "Ir. Soekarno"]);

    const b = urai([
      "1. Siapa penemu bola lampu?",
      "A. Thomas Alva Edison",
      "B. Graham Bell",
      "C. Isaac Newton",
      "D. Albert Einstein",
      "Kunci: A",
      "2. Satuan gaya adalah ...",
      "A. Joule B. Newton C. Watt D. Pascal",
      "Jawaban: B",
      "3. Diketahui f(x) = 2x + 1.",
      "a. Tentukan f(2)",
      "b. Hitunglah f(5)",
      "4. Apa warna langit?",
      "A. Merah",
      "B. Biru",
      "C. Hijau",
    ]);
    assert.deepEqual(
      b.soal.map((q) => q.tipe),
      ["PG", "PG", "ESAI", "PG"],
    );
    assert.equal(b.soal[0].kunci, 0);
    assert.equal(b.soal[1].kunci, 1);
    assert.match(b.soal[2].pertanyaan, /a\. Tentukan f\(2\)\nb\. Hitunglah f\(5\)/);
    assert.equal(b.soal[3].kunci, null);
    assert.ok(b.soal[3].perluCek.some((x) => /kunci/.test(x)), "soal tanpa kunci ditandai");
  });

  it("gaya (A) dan 'Soal 1:' dengan daftar kunci sebaris", () => {
    const h = urai(["Soal 1: Hewan pemakan tumbuhan disebut ...", "(A) karnivora", "(B) herbivora", "(C) omnivora", "Soal 2: 1 + 1 = ...", "(A) 1", "(B) 2", "(C) 3", "Kunci Jawaban: 1. B 2. B"]);
    assert.equal(h.soal.length, 2);
    assert.deepEqual(
      h.soal.map((q) => q.kunci),
      [1, 1],
    );
    assert.deepEqual(h.soal[0].opsi, ["karnivora", "herbivora", "omnivora"]);
  });
});

describe("Bentuk soal dikenali dari cara penulisannya", () => {
  const ctx = vm.createContext({ console });
  vm.runInContext(SKRIP, ctx);
  for (const c of NASKAH) it(c.nama, () => assert.deepEqual(bedaNaskah(c, polos(ctx.parseTempelSoal(c.teks))), []));

  it("600 naskah acak: gaya penulisan berganti-ganti, bentuk, kunci, pilihan, dan pembahasannya tetap tepat", () => {
    for (let i = 1; i <= 600; i++) {
      const x = naskahAcak(i);
      const h = polos(ctx.parseTempelSoal(x.teks));
      assert.deepEqual(h.soal.map(ringkasSoal), x.harap.map(ringkasSoal), `naskah ${i} ${JSON.stringify(x.gaya)}\n${x.teks}`);
    }
  });

  it("300 naskah acak yang terpotong di tepi halaman (hasil OCR): kalimat, pilihan, dan daftar kuncinya tersambung lagi", () => {
    for (let i = 1; i <= 400; i++) {
      const x = naskahAcak(i);
      if (x.gaya.markdown) continue;
      const teks = terlipat(x.teks, 60 + (i % 40));
      const h = polos(ctx.uraiSoal(ctx.barisTeksImpor(teks), { sumber: "gambar" }));
      assert.deepEqual(h.soal.map(ringkasSoal), x.harap.map(ringkasSoal), `naskah ${i} ${JSON.stringify(x.gaya)}\n${teks}`);
    }
  });

  it("deret angka yang terpotong di tepi halaman bukan nomor soal", () => {
    const teks = "Soal 1. Sebutkan ibu kota Prancis!\nKunci: Paris\nSoal 2. Perhatikan data hasil pengukuran berikut: 4, 6, 7, 8,\n3.\nRata-rata data tersebut adalah ....\nKunci: 5,6\nSoal 3. Ibu kota Jepang adalah ....\nA. Kyoto\nB. Tokyo\nKunci: B";
    const h = polos(ctx.uraiSoal(ctx.barisTeksImpor(teks), { sumber: "gambar" }));
    assert.deepEqual(h.soal.map((q) => [q.tipe, q.pertanyaan]), [["ISIAN", "Sebutkan ibu kota Prancis!"], ["ISIAN", "Perhatikan data hasil pengukuran berikut: 4, 6, 7, 8, 3.\nRata-rata data tersebut adalah ...."], ["PG", "Ibu kota Jepang adalah ...."]]);
  });

  it("baris yang sangat panjang atau berulang tidak membuat pembaca macet", () => {
    const u = (x, n) => Array.from({ length: n }, (_, i) => (typeof x === "function" ? x(i) : x)).join("");
    const berat = {
      spasi: "1. Soal" + u(" ", 4000) + "a\nA. x" + u(" ", 4000) + "y\nB. z\nKunci: " + u(" ", 4000) + "A" + u(" ", 4000) + "x",
      titik: "1. Soal " + u(".", 5000) + " x\nA. a " + u(".", 5000) + "\nB. b\n" + u(". ", 4000),
      kurung: "1. Soal " + u("(", 3000) + "\nA. " + u("(B/S) ", 1500) + "\nB. " + u("[ ] Benar ", 1000),
      kotak: "1. Soal\n" + u("☐ Benar ☐ Salah ", 800) + "\n☐ a\n" + u("☐ ", 3000),
      tidak: "1. Tentukan " + u("tidak ", 3000) + "sesuai atau " + u("tidak ", 3000) + "?\n- a (" + u("tidak ", 2000) + ")\n- b",
      kunci: "1. Soal\nKUNCI JAWABAN\n" + u((i) => `${i + 1}. A `, 900) + "x\n" + u((i) => `${i + 1}) `, 900),
      labelKunci: "1. Soal ....\nKunci: " + u("Tidak  sesuai  ,  Ya  ", 60) + "xyz",
      markdown: "# Soal\n1. **Soal** " + u("**a* ", 3000) + "\nA. " + u("*x ", 4000) + "\nB. " + u("_x ", 4000) + "\nC. " + u("`a ", 4000) + "\n>" + u(" ", 5000) + "z",
      rumus: "# Soal\n1. " + u("\\(x ", 4000) + "\nA. " + u("$x ", 4001) + "\nB. " + u("\\_", 5000),
      tabel: "1. Tentukan benar atau salah!\n" + u("| " + u("x | ", 60) + "|\n", 200) + "|" + u("---|", 60) + "\n" + u("| a ", 2000) + "|",
      kartu: "KARTU SOAL\nNomor Soal" + u(" ", 5000) + "x\nNomor Soal: 1\nIndikator: a\nKunci" + u("\t", 4000) + ":\t" + u(" ", 4000) + "x\nSoal:" + u(" ", 5000) + "Ibu kota?",
    };
    for (const [nama, teks] of Object.entries(berat)) {
      ctx.teksBerat = teks;
      // Batas waktu menghentikan pola yang macet; tanpa itu tes ini tidak pernah selesai.
      assert.doesNotThrow(() => vm.runInContext("parseTempelSoal(teksBerat)", ctx, { timeout: 8000 }), nama);
    }
  });

  it("contoh pada bantuan \"Cara menulis tiap bentuk\" terbaca sesuai bentuknya, tanpa yang perlu dicek", () => {
    const contoh = polos(ctx.CONTOH_BENTUK_SOAL);
    assert.deepEqual(contoh.map((x) => x[0]), ["PG", "PGK", "BS", "ISIAN", "ESAI"]);
    for (const [tipe, , teks] of contoh) {
      const h = polos(ctx.parseTempelSoal(teks));
      assert.deepEqual(h.soal.map((q) => [q.tipe, q.perluCek]), [[tipe, []]], teks);
    }
    const semua = polos(ctx.parseTempelSoal(contoh.map((x) => x[2]).join("\n")));
    assert.deepEqual(semua.soal.map((q) => q.tipe), ["PG", "PGK", "BS", "ISIAN", "ESAI"], "ditulis berurutan dalam satu naskah");
  });

  it("yang belum pasti ditandai: kunci kosong, PG kompleks berkunci satu, dan soal menjodohkan", () => {
    const cek = (teks) => polos(ctx.parseTempelSoal(teks)).soal.map((q) => [q.tipe, q.perluCek.join("; ")]);
    assert.deepEqual(cek("1. Ibu kota Jepang adalah …\nA. Tokyo\nB. Kyoto"), [["PG", "kunci jawaban belum terbaca — pilih jawaban yang benar"]]);
    assert.match(cek("1. Pilih semua jawaban yang benar!\nA. 2\nB. 4\nC. 6\nKunci: A")[0].join(), /^PGK,kunci pilihan ganda kompleks ini baru satu/);
    assert.deepEqual(cek("1. Tentukan sesuai atau tidak sesuai!\n(1) Satu.\n(2) Dua."), [["BS", "tentukan Sesuai/Tidak sesuai tiap pernyataan"]]);
    assert.deepEqual(cek("1. Ibu kota Jepang adalah …."), [["ISIAN", "isi jawaban benar"]]);
    assert.match(cek("A. MENJODOHKAN\n1. Jepang\n2. Peru\n3. Mesir").map(String).join("|"), /soal menjodohkan — ubah menjadi/);
  });
});

describe("Pembuka ZIP buatan sendiri (peramban tanpa DecompressionStream deflate-raw)", () => {
  const ctx = vm.createContext({ console });
  vm.runInContext(SKRIP, ctx);
  const buka = (src, ukuran) => Buffer.from(ctx.bukaDeflate(new Uint8Array(src), ukuran));
  let benih = 12345;
  const acak = (n) => ((benih = (benih * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const { Z_DEFAULT_STRATEGY, Z_HUFFMAN_ONLY, Z_RLE, Z_FIXED } = zlib.constants;

  it("hasilnya sama dengan zlib: tanpa kompresi, Huffman tetap/dinamis, salinan jarak jauh", () => {
    const contoh = [
      Buffer.alloc(0),
      Buffer.from("A"),
      Buffer.from("soal pilihan ganda ".repeat(9000)),
      Buffer.from(Array.from({ length: 70000 }, () => acak(256))),
      Buffer.from(Array.from({ length: 6000 }, () => `<w:r><w:t>Soal ${acak(700)}</w:t></w:r>`).join("")),
      Buffer.concat([Buffer.from("awal"), Buffer.alloc(32764), Buffer.from("awal")]), // salinan sejauh 32 KiB
    ];
    for (const isi of contoh) {
      for (const level of [0, 1, 6, 9]) {
        for (const strategy of [Z_DEFAULT_STRATEGY, Z_HUFFMAN_ONLY, Z_RLE, Z_FIXED]) {
          const padat = zlib.deflateRawSync(isi, { level, strategy });
          assert.ok(buka(padat, isi.length).equals(isi), `panjang ${isi.length}, level ${level}, strategi ${strategy}`);
        }
      }
      const padat = zlib.deflateRawSync(isi);
      assert.ok(buka(padat, 0).equals(isi), "ukuran asli tidak tercatat");
      assert.ok(buka(Buffer.concat([padat, Buffer.from("ekor")]), isi.length).equals(isi), "data sisa di belakang diabaikan");
    }
  });

  it("data terpotong atau rusak ditolak dengan kode ZIP, tanpa berputar tanpa henti", () => {
    const isi = Buffer.from(Array.from({ length: 3000 }, () => `<w:t>Soal ${acak(700)}</w:t>`).join(""));
    const padat = zlib.deflateRawSync(isi);
    const kode = (data) => { try { buka(data, isi.length); return "terbuka"; } catch (e) { return e.kode || e.message; } };
    for (const n of [0, 1, 10, 500, padat.length - 20]) assert.equal(kode(padat.subarray(0, n)), "ZIP", "terpotong di " + n);
    assert.equal(kode(Buffer.from([7, 0, 0])), "ZIP", "jenis blok yang tidak ada");
    const hasil = new Set();
    for (let i = 0; i < 300; i++) {
      const rusak = Buffer.from(padat);
      for (let j = 0; j < 4; j++) rusak[acak(rusak.length)] = acak(256);
      hasil.add(kode(rusak));
    }
    assert.deepEqual([...hasil].filter((x) => x !== "ZIP" && x !== "terbuka"), []);
    assert.ok(hasil.has("ZIP"));
  });
});

describe("Membaca file Word & Excel di peramban", { skip: !chromium && "Playwright tidak terpasang" }, () => {
  let browser;
  let page;
  before(async () => {
    browser = await chromium.launch();
    page = await browser.newPage();
    const galat = [];
    page.on("pageerror", (e) => galat.push(e.message));
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    await page.addScriptTag({ content: SKRIP });
    await page.evaluate(() => {
      window.S = { info: { ekstensiDiblokir: [] } };
      window.ujiBaca = async (b64, jenis) => {
        const u8 = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const d = jenis === "xlsx" ? await bacaXlsx(u8) : await bacaDocx(u8);
        const h = uraiSoal(d.baris, { sumber: d.sumber });
        const gambar = [];
        for (const g of d.gambar) {
          const f = g.didukung ? await g.ambil() : null;
          gambar.push({ nama: g.nama, eks: g.eks, didukung: g.didukung, ukuran: f ? f.size : 0, tipe: f ? f.type : "" });
        }
        return { baris: d.baris.map((l) => l.t), gambar, hasil: h };
      };
    });
    assert.deepEqual(galat, []);
  });
  after(async () => {
    await browser?.close();
  });
  const baca = (buf, jenis) => page.evaluate(([b, j]) => window.ujiBaca(b, j), [buf.toString("base64"), jenis || "docx"]);

  it("Word: penomoran otomatis, kunci disorot/tebal/berwarna, pangkat, gambar, bagian, dan kunci di akhir", async () => {
    const numbering = {
      abstrak: [{ id: 0, levels: [{ fmt: "decimal", teks: "%1." }, { fmt: "upperLetter", teks: "%2." }] }],
      num: [{ id: 1, abs: 0 }],
    };
    const no = (runs, lv = 0) => ({ runs: Array.isArray(runs) ? runs : [runs], num: [1, lv] });
    const docx = buatDocx(
      [
        { gaya: "Title", runs: ["Ulangan Harian Biologi"] },
        "Mata Pelajaran: Biologi",
        "Waktu: 60 menit",
        { gaya: "Heading1", runs: ["Bagian: Pilihan Ganda"] },
        no("Organel penghasil energi adalah ..."),
        no("Ribosom", 1),
        no({ t: "Mitokondria", hl: "yellow" }, 1),
        no("Lisosom", 1),
        no("Vakuola", 1),
        no(["Hasil dari 2", { t: "3", sup: true }, " adalah ..."]),
        no("6", 1),
        no({ t: "8", b: true }, 1),
        no("9", 1),
        no("5", 1),
        no(["Perhatikan gambar berikut! Gambar tersebut adalah ...", { gambar: "rIdGbr1" }]),
        no("Sel hewan", 1),
        no({ t: "Sel tumbuhan", warna: "FF0000" }, 1),
        { gaya: "Heading1", runs: ["Bagian: Uraian"] },
        no("Jelaskan fungsi ribosom!"),
        { gaya: "Heading1", runs: ["Kunci Jawaban"] },
        "4. Tempat sintesis protein.",
      ],
      { numbering, gambar: [{ id: "rIdGbr1", nama: "image1.png", data: PNG_KECIL }] },
    );
    const { baris, gambar, hasil: h } = await baca(docx);
    assert.ok(baris.includes("1. Organel penghasil energi adalah ..."), "nomor otomatis Word terbaca: " + JSON.stringify(baris.slice(0, 8)));
    assert.ok(baris.includes("B. Mitokondria"));
    assert.equal(h.judul, "Ulangan Harian Biologi");
    assert.equal(h.mapel, "Biologi");
    assert.equal(h.durasiMenit, 60);
    assert.deepEqual(h.bagian, ["Pilihan Ganda", "Uraian"]);
    assert.equal(h.soal.length, 4, JSON.stringify(h.soal.map((q) => q.pertanyaan)));
    const [q1, q2, q3, q4] = h.soal;
    assert.equal(q1.kunci, 1, "jawaban disorot = kunci");
    assert.equal(q1.sumberKunci, "format");
    assert.deepEqual(q1.opsi, ["Ribosom", "Mitokondria", "Lisosom", "Vakuola"]);
    assert.equal(q2.pertanyaan, "Hasil dari 2³ adalah ...");
    assert.equal(q2.kunci, 1, "jawaban tebal = kunci");
    assert.equal(q3.kunci, 1, "jawaban berwarna = kunci");
    assert.deepEqual(q3.gambar, [0]);
    assert.doesNotMatch(q3.pertanyaan, /⟦/);
    assert.deepEqual(gambar, [{ nama: "image1.png", eks: "png", didukung: true, ukuran: PNG_KECIL.length, tipe: "image/png" }]);
    assert.equal(q4.tipe, "ESAI");
    assert.equal(q4.bagian, "Uraian");
    assert.match(q4.pembahasan, /Tempat sintesis protein/);
    assert.ok(h.soal.every((q) => !q.perluCek.length), JSON.stringify(h.soal.map((q) => q.perluCek)));
  });

  it("Word: soal dalam tabel berkepala (No | Soal | A–D | Kunci | Pembahasan)", async () => {
    const docx = buatDocx([
      "Latihan Geografi",
      {
        tabel: [
          ["No", "Soal", "A", "B", "C", "D", "Kunci", "Pembahasan"],
          ["1", "Ibu kota Provinsi Jawa Barat adalah …", "Bandung", "Semarang", "Surabaya", "Medan", "A", "Bandung ibu kota Jawa Barat."],
          ["2", "Planet terbesar di tata surya adalah …", "Mars", "Jupiter", "Bumi", "Venus", "B", ""],
          ["3", "Gunung tertinggi di Pulau Jawa adalah …", "", "", "", "", "Semeru", ""],
        ],
      },
    ]);
    const { hasil: h } = await baca(docx);
    assert.equal(h.soal.length, 3, JSON.stringify(h.soal));
    assert.deepEqual(h.soal[0].opsi, ["Bandung", "Semarang", "Surabaya", "Medan"]);
    assert.equal(h.soal[0].kunci, 0);
    assert.equal(h.soal[0].pembahasan, "Bandung ibu kota Jawa Barat.");
    assert.equal(h.soal[1].kunci, 1);
    assert.equal(h.soal[2].tipe, "ISIAN");
    assert.deepEqual(h.soal[2].kunciJamak, ["Semeru"]);
  });

  it("Word: nomor diketik manual, opsi sebaris dengan tab, dan tabel kunci mendatar", async () => {
    const docx = buatDocx([
      "1. Lambang kimia emas adalah …",
      "A. Ag\tB. Au\tC. Fe\tD. Cu",
      "2. Air terdiri atas unsur …",
      "A. H dan O\tB. C dan O\tC. N dan H\tD. H dan He",
      "3. Rumus kimia garam dapur adalah …",
      { runs: ["A. NaCl\tB. H", { t: "2", sub: true }, "O\tC. CO", { t: "2", sub: true }, "\tD. KCl"] },
      { gaya: "Heading1", runs: ["Kunci Jawaban"] },
      {
        tabel: [
          ["1", "2", "3"],
          ["B", "A", "A"],
        ],
      },
    ]);
    const { hasil: h } = await baca(docx);
    assert.equal(h.soal.length, 3);
    assert.deepEqual(
      h.soal.map((q) => q.kunci),
      [1, 0, 0],
    );
    assert.deepEqual(h.soal[2].opsi, ["NaCl", "H₂O", "CO₂", "KCl"]);
    assert.ok(h.soal.every((q) => q.sumberKunci === "daftar"));
  });

  it("Excel: tiap lembar berkepala menjadi bagian; PG, PG kompleks, isian, poin, dan bobot", async () => {
    const kepala = ["No", "Pertanyaan", "A", "B", "C", "D", "Kunci", "Pembahasan", "Bobot"];
    const xlsx = buatXlsx([
      {
        nama: "TWK",
        baris: [kepala, [1, "Pancasila disahkan pada tanggal …", "1 Juni 1945", "18 Agustus 1945", "17 Agustus 1945", "22 Juni 1945", "B", "Oleh PPKI.", 5], [2, "Pilih semua lembaga tinggi negara.", "MPR", "DPR", "KPK", "MK", "A, B, D", "", 5]],
      },
      {
        nama: "TIU",
        baris: [kepala, [1, "25% dari 1.200 adalah …", "", "", "", "", "300 | tiga ratus", "", 5]],
      },
      {
        nama: "TKP",
        baris: [kepala, [1, "Rekan kerja meminta bantuan saat Anda sibuk. Sikap Anda …", "Menolak", "Membantu nanti", "Membantu sekarang", "Mengabaikan", "A=1, B=3, C=5, D=1", "", ""]],
      },
    ]);
    const { hasil: h } = await baca(xlsx, "xlsx");
    assert.deepEqual(h.bagian, ["TWK", "TIU", "TKP"]);
    assert.deepEqual(
      h.soal.map((q) => [q.bagian, q.tipe]),
      [
        ["TWK", "PG"],
        ["TWK", "PGK"],
        ["TIU", "ISIAN"],
        ["TKP", "PG"],
      ],
    );
    assert.equal(h.soal[0].kunci, 1);
    assert.equal(h.soal[0].bobot, 5);
    assert.equal(h.soal[0].pembahasan, "Oleh PPKI.");
    assert.deepEqual(h.soal[1].kunciJamak, [0, 1, 3]);
    assert.deepEqual(h.soal[2].kunciJamak, ["300", "tiga ratus"]);
    assert.deepEqual(h.soal[3].poinOpsi, [1, 3, 5, 1]);
    assert.equal(h.soal[3].kunci, 2);
  });

  it("Word: tabel pernyataan, kolom Bentuk, dan tabel kunci menjadi bentuk soal yang tepat", async () => {
    // Kepala "Pernyataan | Jawaban" dengan "Benar | Salah" di baris kedua dibuat dari sel gabungan sungguhan.
    const gabung = (x) =>
      x.tabel && x.tabel[0].length === 2 && x.tabel[0][1] === "Jawaban" ? { tabel: [[{ isi: "Pernyataan", tegak: "mulai" }, { isi: "Jawaban", lebar: 2 }], [{ isi: "", tegak: "lanjut" }, "Benar", "Salah"], ...x.tabel.slice(2)] } : x;
    for (const c of TABEL) {
      const { hasil: h } = await baca(buatDocx(c.isi.flatMap((x) => (typeof x === "string" ? [x] : [gabung(x), ""]))));
      assert.deepEqual(h.soal.map(ringkas), c.harap, c.nama);
    }
  });

  it("Word: butir ☐ ○ •, kotak centang, dan bidang formulir menentukan PG atau PG kompleks", async () => {
    for (const c of WORD) {
      const { hasil: h } = await baca(buatDocx(c.isi, { numbering: PENOMORAN }));
      assert.deepEqual(h.soal.map(ringkas), c.harap, c.nama);
    }
  });

  it("Excel: kolom Bentuk, dan lembar Pernyataan | Kunci", async () => {
    const xlsx = buatXlsx([
      {
        nama: "Campuran",
        baris: [
          ["No", "Bentuk", "Soal", "A", "B", "C", "D", "Kunci"],
          [1, "PG", "1 + 1 = …", "1", "2", "3", "4", "B"],
          [2, "PG Kompleks", "Bilangan genap adalah …", "1", "2", "3", "4", "B, D"],
          [3, "Benar/Salah", "Tentukan!", "Satu bilangan ganjil.", "Dua bilangan ganjil.", "", "", "B, S"],
          [4, "Isian singkat", "2 + 2 = …", "", "", "", "", "4"],
          [5, "Uraian", "Jelaskan pengertian gaya!", "", "", "", "", "Tarikan atau dorongan."],
        ],
      },
      { nama: "Pernyataan", baris: [["No", "Pernyataan", "Kunci"], [1, "Tiga bilangan ganjil.", "Benar"], [2, "Empat bilangan ganjil.", "Salah"]] },
    ]);
    const { hasil: h } = await baca(xlsx, "xlsx");
    assert.deepEqual(h.soal.map(ringkas), [["PG", 4, 1], ["PGK", 4, [1, 3]], ["BS", 2, [true, false]], ["ISIAN", 0, ["4"]], ["ESAI", 0, null], ["BS", 1, [true]], ["BS", 1, [false]]]);
    assert.match(h.soal[4].pembahasan, /^Kunci jawaban: Tarikan/);
  });

  it("templat Word yang dapat diunduh terbaca kembali tanpa ada yang perlu dicek", async () => {
    const h = await page.evaluate(async () => {
      const d = await bacaDocx(new Uint8Array(await templatSoalWord().arrayBuffer()));
      return uraiSoal(d.baris, { sumber: d.sumber });
    });
    assert.equal(h.judul, "Try Out CBT — Contoh Format Soal");
    assert.equal(h.mapel, "Matematika");
    assert.equal(h.durasiMenit, 60);
    assert.deepEqual(h.bagian, ["Pilihan Ganda", "Pilihan Ganda Kompleks", "Benar/Salah", "Isian Singkat", "TKP", "Uraian"]);
    assert.deepEqual(
      h.soal.map((q) => q.tipe),
      ["PG", "PG", "PG", "PGK", "BS", "BS", "ISIAN", "PG", "ESAI"],
    );
    assert.deepEqual(
      h.soal.slice(0, 3).map((q) => q.kunci),
      [1, 0, 1],
    );
    assert.deepEqual(h.soal[3].kunciJamak, [0, 2]);
    assert.deepEqual([h.soal[4].labelBs, h.soal[4].kunciJamak.length], [null, h.soal[4].opsi.length]);
    assert.deepEqual([h.soal[5].labelBs, h.soal[5].kunciJamak], [["Ya", "Tidak"], [true, false, true]]);
    assert.ok(h.soal[6].kunciJamak.length);
    assert.deepEqual(h.soal[7].poinOpsi, [1, 3, 5]);
    assert.equal(h.soal[8].bobot, 5);
    assert.match(h.soal[8].pembahasan, /^Kunci jawaban: Bilangan asli/);
    assert.ok(h.soal.every((q) => !q.perluCek.length), JSON.stringify(h.soal.map((q) => q.perluCek)));
  });

  it("file rusak & format tak dikenal memberi pesan yang jelas", async () => {
    const r = await page.evaluate(async () => {
      const pesan = async (p) => {
        try {
          await p;
          return "";
        } catch (e) {
          return e.message;
        }
      };
      return {
        rusak: await pesan(bacaFileSoal(new File(["bukan zip"], "soal.xlsx"))),
        kosong: await pesan(bacaFileSoal(new File([], "soal.docx"))),
        asing: await pesan(bacaFileSoal(new File(["x"], "soal.pptx"))),
      };
    });
    assert.match(r.rusak, /bukan dokumen yang valid/);
    assert.match(r.kosong, /kosong/);
    assert.match(r.asing, /\.pptx belum didukung/);
  });
});

describe("Editor: mengganti bentuk soal dan mengisi kunci sekaligus", () => {
  const potong = (t, a, z) => t.slice(t.indexOf(a), t.indexOf(z, t.indexOf(a)));
  const editor = web("EditorSoal.js");
  const ctx = vm.createContext({ console, teksPolos: (t) => String(t) });
  vm.runInContext(SKRIP, ctx);
  vm.runInContext(potong(web("ViewsSiswa.js"), "function labelBsSoal", "/**"), ctx);
  vm.runInContext(potong(editor, "/** Pilihan atau pernyataan yang masih tertulis", "/* ---------------------------------------------------------------- Kartu soal */"), ctx);
  vm.runInContext(potong(editor, "/** \"BCADE…\" (berurutan)", "/** Kotak \"Isi kunci sekaligus\""), ctx);
  const soal = (x) => ({ pertanyaan: "", opsi: [], kunci: null, kunciJamak: null, poinOpsi: null, pembahasan: "", ...x });
  const ganti = (q, tipe) => {
    ctx.ubahTipeSoal(q, tipe);
    return polos([q.tipe, q.pertanyaan, q.opsi, q.tipe === "PG" ? q.kunci : q.kunciJamak]);
  };

  it("baris pilihan di dalam pertanyaan menjadi pilihan, lalu kembali utuh bila bentuknya dikembalikan", () => {
    const teks = "Kata yang maknanya sama disebut …\nantonim\nsinonim\nanalogi";
    const q = soal({ tipe: "ISIAN", pertanyaan: teks, kunciJamak: ["sinonim"] });
    const pilihan = ["antonim", "sinonim", "analogi"];
    assert.deepEqual(ganti(q, "PG"), ["PG", "Kata yang maknanya sama disebut …", pilihan, 1]);
    assert.deepEqual(ganti(q, "PGK"), ["PGK", "Kata yang maknanya sama disebut …", pilihan, [1]]);
    assert.deepEqual(ganti(q, "ISIAN"), ["ISIAN", teks, [], ["sinonim"]]);
    const berhuruf = soal({ tipe: "ISIAN", pertanyaan: "Ibu kota Jepang adalah …\nA. Kyoto\nB. Tokyo", kunciJamak: ["B"] });
    assert.deepEqual(ganti(berhuruf, "PG"), ["PG", "Ibu kota Jepang adalah …", ["Kyoto", "Tokyo"], 1]);
  });

  it("pernyataan di dalam pertanyaan menjadi pernyataan Benar/Salah beserta kuncinya", () => {
    const q = soal({ tipe: "ESAI", pertanyaan: "Perhatikan!\na. Paus adalah ikan.\nb. Hiu adalah ikan.", pembahasan: "Kunci jawaban: S, B" });
    assert.deepEqual(ganti(q, "BS"), ["BS", "Perhatikan!", ["Paus adalah ikan.", "Hiu adalah ikan."], [false, true]]);
    assert.deepEqual(ganti(q, "ESAI")[1], "Perhatikan!\na. Paus adalah ikan.\nb. Hiu adalah ikan.");
    assert.deepEqual(ganti(soal({ tipe: "ESAI", pertanyaan: "Paus adalah mamalia." }), "BS"), ["BS", "Tentukan benar atau salah pernyataan berikut.", ["Paus adalah mamalia."], [null]]);
    assert.deepEqual(ganti(soal({ tipe: "ESAI", pertanyaan: "Jelaskan fotosintesis!" }), "BS"), ["BS", "Jelaskan fotosintesis!", ["", ""], [null, null]]);
  });

  it("isi yang sudah disunting tidak ditimpa", () => {
    const q = soal({ tipe: "ISIAN", pertanyaan: "Ibu kota Jepang adalah …\nKyoto\nTokyo\nOsaka", kunciJamak: ["Tokyo"] });
    ganti(q, "PG");
    q.opsi[0] = "Nara";
    assert.deepEqual(ganti(q, "PGK"), ["PGK", "Ibu kota Jepang adalah …", ["Nara", "Tokyo", "Osaka"], [1]]);
    assert.deepEqual(ganti(q, "ISIAN").slice(0, 2), ["ISIAN", "Ibu kota Jepang adalah …"]);
  });

  it("kunci sekaligus mengikuti bentuk tiap soal", () => {
    const daftar = () => [
      soal({ tipe: "PG", opsi: ["a", "b", "c"] }), soal({ tipe: "PG", opsi: ["a", "b", "c"] }), soal({ tipe: "BS", opsi: ["p", "q"], kunciJamak: [null, null] }),
      soal({ tipe: "ISIAN", kunciJamak: [] }), soal({ tipe: "ISIAN", kunciJamak: [] }),
    ];
    const pasang = (teks) => {
      const d = daftar();
      ctx.cocokkanKunciCepat(d, teks).forEach((x) => ctx.pasangKunciSoal(d[x.i], x.teks));
      return polos(d.map((q) => [q.tipe, q.tipe === "PG" ? q.kunci : q.kunciJamak]));
    };
    assert.deepEqual(pasang("1. B 2. A, C 3. B-S 4. Soekarno / Bung Karno 5. 4 (empat)"), [["PG", 1], ["PGK", [0, 2]], ["BS", [true, false]], ["ISIAN", ["Soekarno", "Bung Karno", "Soekarno / Bung Karno"]], ["ISIAN", ["4", "empat"]]]);
    for (const teks of ["BC", "1-2: BC", "1B 2C 3BS", "1B\n2C\n3BS", "Kunci: B, C"]) assert.deepEqual(pasang(teks).slice(0, 2), [["PG", 1], ["PG", 2]], teks);
  });
});

describe("Konversi PDF/DOC/foto lewat Google Drive (server)", () => {
  const g = createGas();
  const t = {};
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const file = (nama, isi) => ({ nama, mime: "", data: Buffer.from(isi).toString("base64") });

  before(() => {
    seedDemo(g);
    t.rina = masuk("rina", "trainer123");
    t.siswa = masuk("rizky", "siswa123");
  });

  it("PDF dikonversi menjadi .docx lalu file sementara di Drive dihapus", () => {
    const r = ok(g.call("trainer.soal.konversi", t.rina, { file: file("UTS Matematika.pdf", "1. Hasil 2 + 2 adalah ...\nA. 3\nB. 4\nKunci: B") }));
    assert.equal(r.nama, "UTS Matematika.pdf");
    const docx = Buffer.from(r.docx, "base64");
    assert.equal(docx.subarray(0, 2).toString("latin1"), "PK", "hasil berupa .docx");
    assert.match(docx.toString("latin1"), /word\/document\.xml/);
    const unggah = g.driveApi.permintaan.find((x) => /uploadType=multipart/.test(x.url));
    assert.match(unggah.url, /ocrLanguage=id/);
    assert.equal(unggah.mime, "application/pdf");
    assert.equal(unggah.meta.mimeType, "application/vnd.google-apps.document");
    assert.match(unggah.headers.Authorization, /^Bearer /);
    assert.equal(g.driveApi.dihapus.length, 1, "dokumen sementara dihapus");
    assert.equal(g.driveApi.dokumen.size, 0);
  });

  it("foto soal (JPG) dan Word lama (.doc) memakai jenis file yang sesuai", () => {
    ok(g.call("trainer.soal.konversi", t.rina, { file: file("soal.jpg", "1. Soal dari foto") }));
    ok(g.call("trainer.soal.konversi", t.rina, { file: file("soal lama.doc", "1. Soal Word lama") }));
    const mime = g.driveApi.permintaan.filter((x) => x.mime).map((x) => x.mime);
    assert.deepEqual(mime.slice(-2), ["image/jpeg", "application/msword"]);
    assert.equal(g.driveApi.dokumen.size, 0);
  });

  it("Drive API belum diaktifkan → petunjuk cara mengaktifkan", () => {
    g.driveApi.aktif = false;
    try {
      const r = g.call("trainer.soal.konversi", t.rina, { file: file("soal.pdf", "1. x") });
      assert.equal(r.ok, false);
      assert.match(r.error, /Drive API\) belum aktif[\s\S]*Pengaturan & Otomasi → "Pembaca Google Drive"/);
      assert.match(r.error, /PDF, Word, dan Excel yang teksnya dapat disorot tetap dapat dibaca/);
    } finally {
      g.driveApi.aktif = true;
    }
  });

  it("format tak didukung, file kosong, dan peran siswa ditolak", () => {
    const a = g.call("trainer.soal.konversi", t.rina, { file: file("soal.pptx", "x") });
    assert.equal(a.ok, false);
    assert.match(a.error, /\.pptx tidak dapat dibaca/);
    const b = g.call("trainer.soal.konversi", t.rina, { file: { nama: "soal.pdf", data: "" } });
    assert.equal(b.ok, false);
    assert.match(b.error, /kosong/);
    const c = g.call("trainer.soal.konversi", t.siswa, { file: file("soal.pdf", "x") });
    assert.equal(c.ok, false);
  });

  it("tiruan konversi menghasilkan .docx yang dapat dibaca kembali", () => {
    const d = docxDariTeks("Baris satu\nBaris dua");
    assert.equal(d.subarray(0, 2).toString("latin1"), "PK");
  });
});
