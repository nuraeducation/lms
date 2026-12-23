/**
 * Uji end-to-end CBT otomatis (v1.13): file soal PDF/Word lama/hasil scan yang diunggah di Evaluasi dibaca menjadi soal
 * CBT, lampiran evaluasi lama dijadikan CBT, lalu siswa mengerjakannya di HP dengan tampilan seperti CBT Try Out.
 * Dokumen contoh ada di tests/berkas/ (dibuat sendiri dengan LibreOffice).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";
import { docxDariTeks } from "./docx-tulis.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const berkas = (nama) => new URL("berkas/" + nama, import.meta.url).pathname;
const HALAMAN_SCAN = [
  "ULANGAN HARIAN\nMata Pelajaran: Biologi\nI. PILIHAN GANDA\n1. Bagian sel yang mengatur seluruh kegiatan sel adalah ....\nA. inti sel\nB. ribosom\nC. lisosom\nD. vakuola\n2. Enzim pemecah amilum di mulut adalah ....\nA. pepsin\nB. ptialin\nC. lipase\nD. tripsin",
  "II. URAIAN\n1. Jelaskan perbedaan mitosis dan meiosis!\nKUNCI JAWABAN\nI. PILIHAN GANDA\n1. A 2. B\nII. URAIAN\n1. Mitosis menghasilkan dua sel anak identik.",
];

describe("CBT otomatis dari file soal (E2E)", () => {
  let srv;
  let browser;
  let tp;
  let evId = "";
  const fileDrive = (id) => srv.g.files.get(id);
  const gambar = (q) => [q.lampiran, ...(q.gambar || [])].filter(Boolean);

  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
    tp = await halaman({ width: 1366, height: 900 });
    await masuk(tp, "rina", "trainer123");
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman(viewport, opsi = {}) {
    const ctx = await browser.newContext({ viewport, ...opsi });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !(/Failed to load resource/.test(m.text()) && !String(m.location().url).startsWith(srv.url)) && page.errors.push(m.text()));
    // Gambar soal: thumbnail Google Drive dilayani dari Drive tiruan.
    await page.route(/^https:\/\/(drive|lh3)\.google/, (r) => {
      const isi = srv.g.driveApi.isiFile.get(new URL(r.request().url()).searchParams.get("id"));
      return isi?.length ? r.fulfill({ status: 200, contentType: "image/png", body: isi }) : r.fulfill({ status: 404, body: "" });
    });
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a").first().waitFor({ state: "attached" });
  }
  async function daftar(page = tp) {
    await page.evaluate(() => { S.jaga = null; go("evaluasi"); });
    await page.waitForSelector("#kartu-otomatis");
  }
  const hasil = async (page = tp) => {
    await page.waitForSelector(".impor-hasil, #hasil-impor .alert");
    return page.innerText("#hasil-impor");
  };
  /** Persen piksel gelap sebuah canvas: 0 berarti halamannya kosong. */
  const gelap = (sel, page = tp) =>
    page.evaluate((s) => {
      const c = document.querySelector(s);
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++;
      return (n / (d.length / 4)) * 100;
    }, sel);
  const soal = (i, page = tp) => page.locator("#daftar-soal > .q").nth(i);
  const jumlah = () => tp.locator("#daftar-soal > .q").count();
  const kunci = () => tp.locator("#daftar-soal [data-kunci]:checked").evaluateAll((x) => x.map((y) => "ABCDE"[y.dataset.kunci]).join(""));
  const tungguUnggah = () => tp.waitForFunction(() => !/menyimpan/.test(document.querySelector("#kartu-soal").innerText));
  const simpan = async () => {
    await tungguUnggah();
    await tp.click("#form-atur button[type=submit]");
    await tp.locator(".toast", { hasText: "Evaluasi disimpan" }).last().waitFor();
    await tp.waitForFunction(() => S.route.params.id);
    const id = await tp.evaluate(() => S.route.params.id);
    return srv.g.call("trainer.evaluasi.detail", await tp.evaluate(() => S.token), { id }).data;
  };

  it("PDF dari menu Evaluasi: soal, kunci berwarna, gambar soal & gambar pilihan; file asli tersimpan khusus staf", async () => {
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("ulangan-ipa.pdf"));
    const r = await hasil();
    assert.match(r, /7 soal terbaca[\s\S]*ulangan-ipa\.pdf/);
    assert.match(r, /4 gambar ikut dipasang/);
    assert.match(r, /Perlu dicek \(1 soal/);
    assert.equal(await jumlah(), 7);
    assert.equal(await kunci(), "BCCBCB", "kunci dari huruf berwarna; soal 7 memang tidak berkunci");
    assert.equal(await tp.inputValue("#form-ev [name=judul]"), "ULANGAN HARIAN IPA");
    assert.match(await soal(0).locator("[data-f=pertanyaan]").inputValue(), /^Organel sel yang berfungsi [\s\S]*energi dalam bentuk ATP adalah \.\.\.\.$/, "baris yang bersambung digabung, kepala halaman tidak ikut");
    assert.equal(await soal(5).locator("[data-opsi]").count(), 5, "pilihan yang terpotong pergantian halaman tersambung");
    assert.deepEqual(await soal(6).locator("[data-opsi]").evaluateAll((x) => x.map((y) => y.value)), ["[GAMBAR 1]", "[GAMBAR 2]", "[GAMBAR 3]"]);
    assert.equal(srv.g.driveApi.permintaan.filter((x) => /drive\/v3/.test(x.url)).length, 0, "PDF hasil ketikan dibaca tanpa Drive API");

    // Kunci yang belum ada dilengkapi, lalu disimpan.
    await soal(6).locator("[data-kunci='1']").check();
    assert.equal(await tp.locator("#daftar-soal .q.perlu-cek").count(), 0);
    await tp.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    const d = await simpan();
    evId = d.evaluasi.id;
    assert.equal(d.evaluasi.cbt, true);
    assert.equal(d.evaluasi.terbit, false, "menjadi draf sampai trainer menerbitkannya");
    assert.equal(d.soal.length, 7);
    // Gambar pertama disimpan sebagai lampiran soal (dikenal juga oleh server lama), selebihnya di daftar gambar.
    assert.deepEqual([gambar(d.soal[2]).length, gambar(d.soal[6]).length], [1, 3]);
    for (const g of [...gambar(d.soal[2]), ...gambar(d.soal[6])]) assert.equal(srv.g.driveApi.isiFile.get(g.fileId).subarray(1, 4).toString(), "PNG", "gambar soal tersimpan di Google Drive");
    const [s] = d.evaluasi.berkasSumber;
    assert.equal(s.namaFile, "ulangan-ipa.pdf");
    assert.equal(fileDrive(s.fileId).sharing, null, "file soal asli (berisi kunci) tidak dibagikan lewat tautan");
    assert.deepEqual(tp.errors, []);
  });

  it("memotong gambar dari file asli, menulis rumus, dan mengisi kunci sekaligus", async () => {
    // Setelah dimuat ulang, file asli diambil lagi dari Google Drive.
    await tp.reload();
    await tp.waitForSelector("#daftar-soal > .q");
    await soal(0).locator("[data-alat=potong]").click();
    await tp.waitForSelector(".halaman-isi canvas");
    const k = await tp.locator(".halaman-wadah").boundingBox();
    await tp.mouse.move(k.x + 60, k.y + 60);
    await tp.mouse.down();
    await tp.mouse.move(k.x + 260, k.y + 160, { steps: 4 });
    await tp.mouse.up();
    await tp.locator(".modal-foot .btn", { hasText: "Pakai gambar ini" }).click();
    await soal(0).locator(".item-gambar").waitFor();

    const tanya = soal(1).locator("[data-f=pertanyaan]");
    await tanya.fill("Hasil dari ");
    await tanya.press("End");
    await soal(1).locator("[data-alat=rumus]").click();
    await tp.fill("#isi-rumus", "\\frac{1}{2}");
    await tp.waitForSelector("#hasil-rumus .katex");
    await tp.locator(".modal-foot .btn", { hasText: "Pakai rumus" }).click();
    assert.equal(await tanya.inputValue(), "Hasil dari $\\frac{1}{2}$");
    await soal(1).locator("[data-pratinjau] .katex").first().waitFor();

    await tp.click("#kunci-cepat");
    await tp.fill("#teks-kunci", "ABCDE AB");
    await tp.locator(".modal-foot .btn", { hasText: "Pasang kunci" }).click();
    await tp.locator(".toast", { hasText: "7 kunci jawaban dipasang" }).waitFor();
    assert.equal(await kunci(), "ABCDEAB");
    const d = await simpan();
    assert.equal(gambar(d.soal[0]).length, 1);
    assert.match(d.soal[1].pertanyaan, /\\frac\{1\}\{2\}/);
    assert.deepEqual(d.soal.map((q) => q.kunci), [0, 1, 2, 3, 4, 0, 1]);
    assert.deepEqual(tp.errors, []);
  });

  it("\"Tampilan siswa\" menampilkan ujian persis seperti yang dilihat siswa, tanpa menyimpan jawaban", async () => {
    await tp.click("#tampilan-siswa");
    await tp.waitForSelector(".pratinjau-ujian .cbt-no");
    assert.match(await tp.innerText(".pratinjau-ujian"), /hanya pratinjau[\s\S]*Soal No\. 1/i);
    await tp.locator(".pratinjau-ujian .cbt-jawab .opt").first().click();
    await tp.click("[data-keluar]");
    await tp.waitForSelector(".pratinjau-ujian", { state: "detached" });
    assert.equal(srv.g.ctx.dbFilter_("Jawaban", (j) => j.evaluasiId === evId).length, 0);
    assert.deepEqual(tp.errors, []);
  });

  it("Word lama (.doc): isi yang sama dengan PDF-nya; tabel, PG kompleks, dan Benar/Salah ikut terbaca", async () => {
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("ulangan-ipa.doc"));
    assert.match(await hasil(), /7 soal terbaca[\s\S]*ulangan-ipa\.doc/);
    assert.equal(await kunci(), "BCCBCB");
    assert.equal(await soal(6).locator(".item-gambar").count(), 3);
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("literasi-tabel.doc"));
    await hasil();
    const tipe = await tp.locator("#daftar-soal [data-tipe]").evaluateAll((s) => s.map((x) => x.value));
    assert.deepEqual([...new Set(tipe)].sort(), ["BS", "ESAI", "ISIAN", "PG", "PGK"]);
    const tabel = tp.locator("#daftar-soal .tabel-soal").first();
    assert.match(await tabel.innerText(), /Tabung[\s\S]*Suhu[\s\S]*tidak larut/);
    assert.deepEqual(tp.errors, []);
  });

  it("naskah dua kolom dan beberapa file sekaligus: urutan soal benar, kunci dari file terpisah", async () => {
    await daftar();
    await tp.setInputFiles("#file-cbt", [
      { name: "kunci.txt", mimeType: "text/plain", buffer: Buffer.from("KUNCI JAWABAN\n1. A 2. B 3. A 4. C 5. D 6. B") },
      { name: "matematika-rumus.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(berkas("matematika-rumus.pdf")) },
    ]);
    assert.match(await hasil(), /6 soal terbaca/);
    assert.match(await soal(0).locator("[data-f=pertanyaan]").inputValue(), /\$\\frac\{1\}\{2\}\$/, "pecahan di PDF menjadi rumus");
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("biologi-2kolom.pdf"));
    assert.match(await hasil(), /soal terbaca/);
    assert.equal(await tp.inputValue("#form-ev [name=mapel]"), "Biologi");
    assert.equal(await tp.inputValue("#form-atur [name=durasiMenit]"), "60");
    assert.match(await kunci(), /^BCCBC/);
    assert.match(await soal(2).locator("[data-f=pertanyaan]").inputValue(), /1\) Memiliki membran inti\n2\) Memiliki ribosom[\s\S]*nomor \.\.\.\.$/);
    assert.deepEqual(tp.errors, []);
  });

  it("hasil scan (PDF berisi foto) dan foto soal dibaca dengan OCR Google Drive milik lembaga", async () => {
    const diminta = [];
    srv.g.driveApi.ocr = (nama) => {
      diminta.push(nama);
      return HALAMAN_SCAN[Number(/halaman-(\d+)/.exec(nama)[1]) - 1];
    };
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("hasil-scan.pdf"));
    const r = await hasil();
    assert.equal(diminta.length, 2, "satu permintaan OCR per halaman");
    assert.match(r, /3 soal terbaca/);
    assert.match(r, /OCR/);
    assert.equal(await kunci(), "AB");
    assert.deepEqual(await tp.locator("#daftar-soal [data-tipe]").evaluateAll((s) => s.map((x) => x.value)), ["PG", "PG", "ESAI"]);
    assert.equal(srv.g.driveApi.dokumen.size, 0, "dokumen sementara di Google Drive dihapus");
    // Halaman aslinya dapat dibuka di samping soal untuk mencocokkan hasil OCR.
    await soal(2).locator("[data-alat=asli]").click();
    await tp.waitForSelector(".halaman-isi canvas");
    assert.match(await tp.innerText(".halaman-alat"), /Halaman\s*2\s*dari\s*2/);
    assert.ok((await gelap(".halaman-isi canvas")) > 0.5, "halaman 2 (JPEG 2000, butuh openjpeg.wasm) tergambar, bukan kosong");
    await tp.click(".modal [data-tutup]");

    srv.g.driveApi.ocr = () => HALAMAN_SCAN[0];
    await daftar();
    await tp.setInputFiles("#file-cbt", berkas("foto-soal.jpg"));
    assert.match(await hasil(), /2 soal terbaca/);
    assert.deepEqual(tp.errors, []);
  });

  it("Drive API belum aktif: hasil scan ditolak dengan petunjuk, PDF hasil ketikan tetap terbaca; admin melihat statusnya", async () => {
    srv.g.driveApi.aktif = false;
    try {
      await daftar();
      await tp.setInputFiles("#file-cbt", berkas("hasil-scan.pdf"));
      assert.match(await hasil(), /hasil scan[\s\S]*Drive API\) belum aktif[\s\S]*Pengaturan & Otomasi → "Pembaca Google Drive"/);
      assert.equal(await jumlah(), 0);
      await daftar();
      await tp.setInputFiles("#file-cbt", berkas("ulangan-ipa.pdf"));
      assert.match(await hasil(), /7 soal terbaca/);
      const ap = await halaman({ width: 1200, height: 800 });
      await masuk(ap, "admin", "admin123");
      await ap.evaluate(() => go("pengaturan"));
      await ap.locator("#kartu-drive .badge", { hasText: "Belum aktif" }).waitFor();
      assert.match(await ap.locator("#kartu-drive a").getAttribute("href"), /^https:\/\/script\.google\.com\/home\/projects\/\w+\/edit$/);
      assert.equal(await ap.locator("#kartu-drive li", { hasText: "Hapus" }).count(), 0);
      // Layanannya sudah ada di proyek tetapi API-nya belum menyala: hapus dulu, lalu tambahkan ulang.
      srv.g.ctx.Drive = {};
      await ap.click("[data-periksa-drive]");
      await ap.locator("#kartu-drive li", { hasText: "Hapus" }).waitFor();
      srv.g.driveApi.aktif = true;
      await ap.click("[data-periksa-drive]");
      await ap.locator("#kartu-drive .badge.b-ok", { hasText: "Aktif" }).waitFor();
      assert.deepEqual(ap.errors, []);
      await ap.close();
    } finally {
      srv.g.driveApi.aktif = true;
      delete srv.g.ctx.Drive;
    }
  });

  it("⚡ Jadikan CBT: Tugas berlampiran PDF menjadi CBT baru, tugas aslinya utuh; lampiran bukan soal tetap lampiran", async () => {
    const token = await tp.evaluate(() => S.token);
    const kelasId = srv.g.call("trainer.kelas", token, {}).data.find((k) => k.nama === "X IPA 1").id;
    const unggah = (nama, isi, mime) => srv.g.call("file.unggah", token, { untuk: "EVALUASI", file: { nama, mime, data: isi.toString("base64") } }).data;
    const lampiran = [unggah("ulangan-ipa.pdf", fs.readFileSync(berkas("ulangan-ipa.pdf")), "application/pdf")];
    const tugas = srv.g.call("trainer.evaluasi.simpan", token, { judul: "PR Bab 1", kelasId, tipe: "TUGAS", mapel: "IPA", terbit: true, lampiran }).data;
    await daftar();
    await tp.locator("tr", { hasText: "PR Bab 1" }).locator("[data-jadikan]").click();
    assert.match(await hasil(), /7 soal terbaca/);
    assert.equal(await tp.locator("#form-ev [name=tipe][value=CBT]").isChecked(), true);
    await soal(6).locator("[data-kunci='1']").check();
    const d = await simpan();
    assert.notEqual(d.evaluasi.id, tugas.id);
    assert.deepEqual([d.evaluasi.cbt, d.soal.length, d.evaluasi.kelasId], [true, 7, kelasId]);
    const asli = srv.g.call("trainer.evaluasi.detail", token, { id: tugas.id }).data.evaluasi;
    assert.deepEqual([asli.tipe, asli.terbit, asli.lampiran.length], ["TUGAS", true, 1]);
    assert.notEqual(d.evaluasi.berkasSumber[0].fileId, asli.lampiran[0].fileId, "file soal CBT disalin; lampiran tugas tidak dipindah");

    // Dokumen yang bukan naskah soal, dilampirkan ke kuis tanpa soal: tetap menjadi lampiran.
    await daftar();
    await tp.click("#baru");
    await tp.locator("#form-ev .seg label", { hasText: "Kuis" }).first().click();
    await tp.setInputFiles("#file-lamp-ev", { name: "tata-tertib.txt", mimeType: "text/plain", buffer: Buffer.from("Tata tertib kelas\nSiswa hadir lima belas menit sebelum pelajaran dimulai.\nHarap membawa alat tulis sendiri.") });
    await tp.locator("#hasil-impor", { hasText: "tetap menjadi lampiran" }).waitFor();
    assert.equal(await jumlah(), 0);
    assert.equal(await tp.locator("#lampiran-ev .lamp").count(), 1);
    assert.deepEqual(tp.errors, []);
  });

  it("siswa di HP: tampilan Try Out (nomor, bobot, bulatan huruf, rumus, gambar pilihan), selesai, lalu pembahasan", async () => {
    await tp.evaluate((id) => { S.jaga = null; go("evaluasi-edit", { id }); }, evId);
    await tp.waitForSelector("#daftar-soal > .q");
    await tp.check("#form-atur [name=tampilkanKunci]");
    await tp.check("#form-atur [name=terbit]");
    if (await tp.locator("[name=acakOpsi]").count()) await tp.uncheck("[name=acakOpsi]");
    await simpan();

    const hp = await halaman({ width: 390, height: 780 }, { isMobile: true, hasTouch: true });
    await masuk(hp, "ahmad", "siswa123");
    await hp.evaluate(() => go("evaluasi"));
    await hp.locator("tr", { hasText: "ULANGAN HARIAN IPA" }).locator(".btn").first().click();
    await hp.check("#form-mulai-cbt [name=setuju]");
    await hp.click("#form-mulai-cbt button[type=submit]");
    await hp.waitForSelector(".cbt-no");
    assert.match(await hp.innerText(".cbt-soal"), /Soal No\. 1[\s\S]*Bobot: 1/);
    assert.deepEqual(await hp.locator(".cbt-jawab .opt .huruf").allInnerTexts(), ["A", "B", "C", "D", "E"]);
    const payload = JSON.stringify(srv.g.call("siswa.evaluasi.detail", await hp.evaluate(() => S.token), { id: evId, perangkat: await hp.evaluate(() => idPerangkat()) }).data);
    assert.doesNotMatch(payload, /berkasSumber":\[\{|"kunci":\d|ulangan-ipa\.pdf/, "file soal asli & kunci tidak terkirim ke siswa");
    for (let i = 0; i < 7; i++) {
      if (i) {
        await hp.click("#cbt-berikut");
        await hp.waitForFunction((n) => document.querySelector(".cbt-no").innerText.startsWith("Soal No. " + n), i + 1);
      }
      if (i === 1) await hp.waitForSelector(".cbt-tanya .katex");
      if (i === 6) await hp.waitForFunction(() => [...document.querySelectorAll(".cbt-jawab .gbr img")].filter((x) => x.naturalWidth > 10).length === 3);
      assert.ok((await hp.evaluate(() => document.documentElement.scrollWidth)) <= 390, "soal " + (i + 1) + " tidak melebar");
      // Kunci: A B C D E A B — dijawab benar kecuali soal 7.
      await hp.locator(".cbt-jawab .opt").nth(i === 6 ? 0 : i % 5).click();
    }
    await hp.click("#cbt-berikut");
    await hp.locator(".modal h2", { hasText: "Selesai ujian?" }).waitFor();
    await hp.locator(".modal input[type=checkbox]").check();
    await hp.locator(".modal-foot .btn").last().click();
    await hp.waitForSelector(".rekap-jawaban");
    assert.match((await hp.innerText(".rekap-jawaban")).replace(/\s+/g, " "), /^6 Benar 1 Salah 0 Kosong$/);
    assert.ok((await hp.locator(".q .katex").count()) >= 1, "rumus tampil di pembahasan");
    await hp.getByText("Salah (1)").click();
    assert.equal(await hp.locator(".q:visible").count(), 1);
    assert.deepEqual(hp.errors, []);
    assert.deepEqual(tp.errors, []);
    await hp.context().close();
  });

  describe("browser lama & pustaka dari situs lain", () => {
    /** Fungsi yang belum ada di Chrome 95 / Safari 16.4, dihapus sebelum skrip halaman berjalan. */
    const HAPUS = `(function (g) {
      delete Promise.withResolvers; delete Array.prototype.findLast; delete Array.prototype.toSpliced; delete ArrayBuffer.prototype.transferToFixedLength;
      delete Response.prototype.bytes; delete Blob.prototype.bytes; delete g.structuredClone; delete g.DecompressionStream;
    })(self);\n`;
    const DOCX = docxDariTeks("ULANGAN KIMIA\n1. Lambang unsur besi adalah ....\nA. Fe\nB. Au\n2. Lambang unsur emas adalah ....\nA. Fe\nB. Au\nKUNCI JAWABAN\n1. A 2. B");
    const drive = () => srv.g.driveApi.permintaan.filter((x) => /drive\/v3/.test(x.url)).length;
    const konversi = "1. Ibu kota Jepang adalah ....\nA. Tokyo\nB. Kyoto\n2. Ibu kota Mesir adalah ....\nA. Kairo\nB. Giza\n3. Ibu kota Peru adalah ....\nA. Lima\nB. Quito\nKUNCI\n1. A 2. A 3. A";

    /** Halaman baru dengan peramban tiruan → jumlah soal yang terbaca dari sebuah file. */
    async function peramban({ awal, tambalan } = {}) {
      const page = await halaman({ width: 1280, height: 860 });
      page.tambalan = 0;
      if (tambalan !== undefined) {
        // Pekerja (worker) pdf.js punya lingkungan sendiri: fungsinya dihapus lewat file pertama yang dimuatnya.
        await page.route("**/pustaka/pdfjs/tambalan.js", (r) => { page.tambalan++; return r.fulfill({ contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" }, body: tambalan }); });
      }
      if (awal) await page.addInitScript(awal);
      await page.goto(srv.url);
      await masuk(page, "rina", "trainer123");
      page.baca = async (file) => {
        await daftar(page);
        await page.setInputFiles("#file-cbt", file);
        await hasil(page);
        return [await page.locator("#daftar-soal > .q").count(), (await page.locator("#daftar-soal [data-kunci]:checked").evaluateAll((x) => x.map((y) => "ABCDE"[y.dataset.kunci]).join("")))];
      };
      return page;
    }
    const ISI_TAMBALAN = fs.readFileSync(new URL("../pages/pustaka/pdfjs/tambalan.js", import.meta.url), "utf8");
    const file = { name: "kimia.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: DOCX };

    it("Chrome 95 / Safari 16.4 tiruan: PDF & Word dibaca langsung berkat fungsi pengganti", async () => {
      const sebelum = drive();
      const page = await peramban({ awal: HAPUS, tambalan: HAPUS + ISI_TAMBALAN });
      assert.deepEqual(await page.evaluate(() => [typeof Promise.withResolvers, typeof DecompressionStream, typeof Blob.prototype.bytes]), ["undefined", "undefined", "undefined"]);
      assert.deepEqual(await page.baca(berkas("ulangan-ipa.pdf")), [7, "BCCBCB"]);
      assert.equal(page.tambalan, 2, "dimuat di halaman dan di pekerja pdf.js");
      assert.deepEqual(await page.baca(file), [2, "AB"]);
      assert.equal(drive(), sebelum, "tanpa Google Drive");
      assert.deepEqual(page.errors, []);
      await page.context().close();
    });

    it("pustaka PDF tidak dapat berjalan: dibaca lewat Google Drive; hasil .docx-nya dibuka tanpa DecompressionStream", async () => {
      srv.g.driveApi.ocr = () => konversi;
      const page = await peramban({ awal: HAPUS, tambalan: HAPUS }); // fungsi penggantinya tidak ada
      assert.deepEqual(await page.baca(berkas("ulangan-ipa.pdf")), [3, "AAA"]);
      await page.context().close();

      // Sintaksnya pun tidak dikenal (Chrome < 94, Safari < 16.4): pustakanya bahkan tidak diunduh.
      const lama = await peramban({ awal: HAPUS });
      const diunduh = [];
      lama.on("request", (r) => /\/pustaka\/pdfjs\//.test(r.url()) && diunduh.push(r.url()));
      await lama.evaluate(() => { window.kenalSintaksPdfJs = () => false; });
      assert.deepEqual(await lama.baca(berkas("ulangan-ipa.pdf")), [3, "AAA"]);
      assert.deepEqual(diunduh, []);
      assert.deepEqual(lama.errors, []);
      await lama.context().close();
      srv.g.driveApi.ocr = null;
    });

    it("tanpa pekerja berjenis modul (Firefox < 114) dan dengan pustaka dari situs lain (halaman Apps Script)", async () => {
      const sebelum = drive();
      const page = await peramban({ awal: "window.Worker = function () { throw new TypeError('module worker'); };" });
      assert.deepEqual(await page.baca(berkas("ulangan-ipa.pdf")), [7, "BCCBCB"]);
      await page.context().close();

      const lain = srv.url.replace("localhost", "127.0.0.1") + "/pustaka/";
      const gas = await peramban({ awal: `Object.defineProperty(window, "NURA_PUSTAKA", { value: ${JSON.stringify(lain)}, writable: false });` });
      const asal = new Set();
      gas.on("request", (r) => /\/pustaka\//.test(r.url()) && asal.add(new URL(r.url()).hostname));
      assert.deepEqual(await gas.baca(berkas("matematika-rumus.pdf")), [6, "AAAAA"]);
      assert.equal(await soal(5, gas).locator("[data-tipe]").inputValue(), "BS", "\"A. Benar  B. Salah\" menjadi soal Benar/Salah");
      await gas.locator("#daftar-soal .pratinjau-soal .katex").first().waitFor();
      assert.deepEqual([...asal], ["127.0.0.1"]);
      assert.equal(drive(), sebelum, "tanpa Google Drive");
      assert.deepEqual(gas.errors, []);
      await gas.context().close();
    });
  });
});
