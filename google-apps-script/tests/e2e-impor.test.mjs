/**
 * Uji end-to-end impor soal dari file (v1.9): trainer cukup mengunggah file Word/PDF/Excel, soal CBT
 * (tipe, pilihan, kunci, gambar, bagian, judul/mapel/durasi) tersusun otomatis lalu disimpan.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";
import { buatDocx, buatXlsx, PNG_KECIL } from "./docx-tulis.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";
const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Dokumen soal ala guru: judul, mapel, waktu, penomoran otomatis Word, kunci disorot, gambar, kunci di akhir. */
function docxBiologi() {
  const numbering = {
    abstrak: [{ id: 0, levels: [{ fmt: "decimal", teks: "%1." }, { fmt: "upperLetter", teks: "%2." }] }],
    num: [{ id: 1, abs: 0 }],
  };
  const no = (runs, lv = 0) => ({ runs: Array.isArray(runs) ? runs : [runs], num: [1, lv] });
  return buatDocx(
    [
      { gaya: "Title", runs: ["Try Out Biologi"] },
      "Mata Pelajaran: Biologi",
      "Waktu: 45 menit",
      "Petunjuk: Pilihlah satu jawaban yang paling tepat.",
      { gaya: "Heading1", runs: ["Bagian: Sel"] },
      no("Organel penghasil energi adalah ..."),
      no("Ribosom", 1),
      no({ t: "Mitokondria", hl: "yellow" }, 1),
      no("Lisosom", 1),
      no("Vakuola", 1),
      no(["Perhatikan gambar berikut! Gambar tersebut menunjukkan ...", { gambar: "rIdGbr1" }]),
      no("Sel hewan", 1),
      no({ t: "Sel tumbuhan", hl: "yellow" }, 1),
      no("Bakteri", 1),
      { gaya: "Heading1", runs: ["Bagian: Genetika"] },
      no("Pilih semua basa nitrogen golongan purin."),
      no("Adenin *", 1),
      no("Sitosin", 1),
      no("Guanin *", 1),
      no("Timin", 1),
      no("Pembawa sifat keturunan disebut ..."),
      no("Jelaskan perbedaan mitosis dan meiosis!"),
      { gaya: "Heading1", runs: ["Kunci Jawaban"] },
      "4. Gen | gen",
      "5. Mitosis menghasilkan dua sel anak identik, meiosis menghasilkan empat sel anak dengan setengah kromosom.",
    ],
    { numbering, gambar: [{ id: "rIdGbr1", nama: "sel.png", data: PNG_KECIL }] },
  );
}

describe("Impor soal dari file (E2E)", () => {
  let srv;
  let browser;
  let tp;
  let evId = "";

  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman(viewport) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !(/Failed to load resource/.test(m.text()) && !String(m.location().url).startsWith(srv.url)) && page.errors.push(m.text()));
    await page.route(/^https:\/\/(drive|lh3)\.google/, (r) => r.abort());
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a").first().waitFor();
  }
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
    } catch (e) {
      const toasts = await page.locator(".toast").allInnerTexts();
      const panel = await page.locator("#hasil-impor").innerText().catch(() => "");
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · panel: ${panel} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
  }
  const tipeSoal = (page) => page.locator("#daftar-soal [data-tipe]").evaluateAll((s) => s.map((x) => x.value));
  const soalKe = (page, i) => page.locator("#daftar-soal .q").nth(i);

  it("Ujian CBT dari file Word: soal, kunci, gambar, bagian, judul/mapel/durasi tersusun otomatis lalu disimpan", async () => {
    tp = await halaman({ width: 1366, height: 900 });
    await masuk(tp, "rina", "trainer123");
    await tp.locator(".nav a", { hasText: "Evaluasi" }).click();
    await tp.locator("#label-cbt-file").waitFor();
    await tp.setInputFiles("#file-cbt", { name: "Try Out Biologi.docx", mimeType: MIME_DOCX, buffer: docxBiologi() });
    await toast(tp, /5 soal dari file ditambahkan/);
    assert.equal(await tp.locator("#form-ev [name=tipe][value=CBT]").isChecked(), true, "langsung menjadi Ujian CBT");
    assert.equal(await tp.inputValue("#form-ev [name=judul]"), "Try Out Biologi");
    assert.equal(await tp.inputValue("#form-ev [name=mapel]"), "Biologi");
    assert.match(await tp.inputValue("#form-ev [name=deskripsi]"), /Pilihlah satu jawaban/);
    assert.equal(await tp.inputValue("#form-atur [name=durasiMenit]"), "45");
    const tipe = await tipeSoal(tp);
    assert.deepEqual(tipe, ["PG", "PG", "PGK", "ISIAN", "ESAI"]);
    assert.deepEqual(await tp.locator("tr[data-b] [data-bf=nama]").evaluateAll((s) => s.map((x) => x.value)), ["Sel", "Genetika"]);
    assert.equal(await soalKe(tp, 0).locator("[data-kunci='1']").isChecked(), true, "jawaban disorot menjadi kunci");
    assert.equal(await soalKe(tp, 1).locator("[data-kunci='1']").isChecked(), true);
    assert.equal(await soalKe(tp, 2).locator("[data-kunci-jamak='0']").isChecked(), true);
    assert.equal(await soalKe(tp, 2).locator("[data-kunci-jamak='2']").isChecked(), true);
    assert.equal(await soalKe(tp, 2).locator("[data-kunci-jamak='1']").isChecked(), false);
    assert.equal(await soalKe(tp, 3).locator("[data-isian]").inputValue(), "Gen | gen");
    assert.match(await soalKe(tp, 4).locator("[name=pembahasan], [data-f=pembahasan]").first().inputValue(), /Mitosis menghasilkan/);
    assert.match(await soalKe(tp, 1).innerText(), /sel\.png/, "gambar soal 2 dilampirkan");
    const ringkas = await tp.locator(".impor-hasil").innerText();
    assert.match(ringkas, /5 soal terbaca dari Try Out Biologi\.docx/);
    assert.match(ringkas, /1 gambar ikut dipasang/);
    assert.match(ringkas, /Bagian baru: Sel, Genetika/);
    assert.match(ringkas, /Diisi otomatis dari file: judul, mata pelajaran, petunjuk, durasi/);
    await foto(tp, "impor-01-word");

    await tp.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await tp.click("#form-atur button[type=submit]");
    await toast(tp, "Evaluasi disimpan");
    await tp.locator("#ke-pantau").waitFor();
    evId = await tp.evaluate(() => S.route.params.id);
    assert.ok(evId);
    assert.deepEqual(await tipeSoal(tp), tipe, "tersimpan & dimuat ulang dari server");
    assert.equal(await soalKe(tp, 2).locator("[data-kunci-jamak='2']").isChecked(), true);
    assert.deepEqual(tp.errors, []);
  });

  it("Unggah file PDF ke ujian yang sudah ada: ditambahkan di akhir, lalu dibatalkan", async () => {
    // PDF hasil ketikan dibaca di browser: tidak ada dokumen sementara di Google Drive.
    const pdf = fs.readFileSync(new URL("berkas/soal-tambahan.pdf", import.meta.url));
    const sebelum = srv.g.driveApi.permintaan.length;
    await tp.setInputFiles("#file-impor", { name: "Soal tambahan.pdf", mimeType: "application/pdf", buffer: pdf });
    await tp.locator(".modal h2", { hasText: "Soal dari file" }).waitFor();
    assert.match(await tp.locator(".modal").last().innerText(), /2 soal[\s\S]*5 soal/);
    await tp.locator(".modal-foot button", { hasText: "Tambahkan di akhir" }).click();
    await toast(tp, /2 soal dari file ditambahkan/);
    assert.deepEqual(await tipeSoal(tp), ["PG", "PG", "PGK", "ISIAN", "ESAI", "PG", "ISIAN"]);
    assert.equal(await soalKe(tp, 5).locator("[data-kunci='0']").isChecked(), true);
    assert.equal(await soalKe(tp, 6).locator("[data-isian]").inputValue(), "23");
    assert.deepEqual(await tp.locator("tr[data-b] [data-bf=nama]").evaluateAll((s) => s.map((x) => x.value)), ["Sel", "Genetika"], "bagian yang sama tidak digandakan");
    assert.equal(srv.g.driveApi.permintaan.length, sebelum, "tanpa permintaan ke Drive API");
    assert.match(await tp.locator(".impor-hasil").innerText(), /Diisi otomatis|2 soal terbaca/);
    await tp.click("[data-batal-impor]");
    await toast(tp, "Impor dibatalkan");
    assert.equal(await tp.locator("#daftar-soal .q").count(), 5);

    // Pilih "Batal" pada dialog: soal tidak berubah.
    await tp.setInputFiles("#file-impor", { name: "Soal tambahan.pdf", mimeType: "application/pdf", buffer: pdf });
    await tp.locator(".modal h2", { hasText: "Soal dari file" }).waitFor();
    await tp.locator(".modal-foot button", { hasText: "Batal" }).click();
    await tp.waitForTimeout(200);
    assert.equal(await tp.locator("#daftar-soal .q").count(), 5);
    assert.equal(await tp.locator("#hasil-impor").innerText(), "");
    assert.deepEqual(tp.errors, []);
  });

  it("Drive API belum aktif: pesan jelas cara mengaktifkannya; file rusak disebut rusak", async () => {
    const galat = tp.locator("#hasil-impor .alert");
    srv.g.driveApi.aktif = false;
    try {
      await tp.setInputFiles("#file-impor", new URL("berkas/foto-soal.jpg", import.meta.url).pathname);
      await galat.waitFor();
      assert.match(await galat.innerText(), /File soal tidak dapat dibaca[\s\S]*Drive API\) belum aktif di server[\s\S]*Pengaturan & Otomasi → "Pembaca Google Drive"/);
      assert.equal(await tp.locator("#daftar-soal .q").count(), 5);
    } finally {
      srv.g.driveApi.aktif = true;
    }
    // Isi file tidak sesuai namanya: bukan "format belum didukung", melainkan filenya yang rusak.
    for (const [nama, pesan] of [["foto rusak.jpg", /isinya bukan foto yang valid/], ["dokumen rusak.pdf", /isinya bukan dokumen yang valid/], ["video.mp4", /Format \.mp4 belum didukung/]]) {
      await tp.setInputFiles("#file-impor", { name: nama, mimeType: "application/octet-stream", buffer: Buffer.from("bukan isi yang sebenarnya") });
      await tp.locator("#hasil-impor .alert", { hasText: pesan }).waitFor();
    }
    assert.equal(await tp.locator("#daftar-soal .q").count(), 5);
  });

  it("Ujian baru dari Excel lewat zona unggah: bagian per lembar, soal tanpa kunci ditandai lalu dilengkapi; templat Word dapat diunduh", async () => {
    await tp.locator(".nav a", { hasText: "Evaluasi" }).click();
    await tp.click("#baru-cbt");
    await tp.locator(".zona-impor").waitFor();
    const [unduh] = await Promise.all([tp.waitForEvent("download"), tp.click("[data-templat]")]);
    assert.equal(unduh.suggestedFilename(), "Templat soal CBT.docx");

    const kepala = ["No", "Soal", "A", "B", "C", "D", "Kunci", "Bobot"];
    const xlsx = buatXlsx([
      { nama: "TWK", baris: [kepala, [1, "Lambang sila pertama Pancasila adalah …", "Bintang", "Rantai", "Pohon beringin", "Padi dan kapas", "A", 5], [2, "Semboyan bangsa Indonesia adalah …", "Bhinneka Tunggal Ika", "Tut Wuri Handayani", "Merdeka", "Gotong royong", "", 5]] },
      { nama: "TIU", baris: [kepala, [1, "Lawan kata 'efisien' adalah …", "", "", "", "", "boros", 5]] },
    ]);
    await tp.setInputFiles(".zona-impor [data-impor]", { name: "Try Out SKD.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsx });
    await toast(tp, /3 soal dari file ditambahkan/);
    assert.equal(await tp.inputValue("#form-ev [name=judul]"), "Try Out SKD", "judul dari nama file");
    assert.deepEqual(await tipeSoal(tp), ["PG", "PG", "ISIAN"]);
    assert.deepEqual(await tp.locator("tr[data-b] [data-bf=nama]").evaluateAll((s) => s.map((x) => x.value)), ["TWK", "TIU"]);
    assert.equal(await tp.locator("#daftar-soal .q.perlu-cek").count(), 1, "soal tanpa kunci ditandai");
    assert.match(await tp.locator(".impor-cek").innerText(), /Perlu dicek \(1 soal[\s\S]*Soal 2/);
    await foto(tp, "impor-02-excel");
    await soalKe(tp, 1).locator("[data-kunci='0']").check();
    assert.equal(await tp.locator("#daftar-soal .q.perlu-cek").count(), 0, "tanda hilang setelah kunci dipilih");

    await tp.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await tp.click("#form-atur button[type=submit]");
    await toast(tp, "Evaluasi disimpan");
    await tp.locator("#ke-pantau").waitFor();
    assert.deepEqual(await tipeSoal(tp), ["PG", "PG", "ISIAN"]);
    assert.deepEqual(tp.errors, []);
  });

  it("tampilan HP: zona unggah file soal terlihat dan dapat dipakai", async () => {
    const hp = await halaman({ width: 390, height: 844 });
    await masuk(hp, "rina", "trainer123");
    await hp.evaluate(() => go("evaluasi-edit", { cbt: 1 }));
    await hp.locator(".zona-impor").waitFor();
    assert.equal(await hp.locator("#label-impor").isVisible(), true);
    const lebar = await hp.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(lebar <= 390, "tidak ada gulir ke samping: " + lebar);
    await hp.setInputFiles(".zona-impor [data-impor]", { name: "soal.txt", mimeType: "text/plain", buffer: Buffer.from("1. 2 + 2 = …\nA. 3\nB. 4 *\n\n2. Ibu kota Jepang adalah …\nJawaban: Tokyo") });
    await toast(hp, /2 soal dari file ditambahkan/);
    await foto(hp, "impor-03-hp");
    assert.deepEqual(await tipeSoal(hp), ["PG", "ISIAN"]);
    assert.deepEqual(hp.errors, []);
    await hp.close();
  });
});
