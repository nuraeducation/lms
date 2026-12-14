/**
 * Uji end-to-end v1.9.1 "tanpa batas" di browser: file besar diunggah bertahap (potongan per potongan)
 * untuk materi, lampiran evaluasi (lebih dari 10 file), dan tugas siswa; soal sangat panjang tersimpan utuh.
 * Ambang "file besar" diperkecil agar tes cepat: browser 100 KB (aslinya 10 MB), potongan 256 KB (aslinya 8 MB).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const KB = 1024;

describe("Unggahan besar & soal panjang (E2E)", () => {
  let srv;
  let browser;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    srv.g.ctx.POTONGAN_UNGGAH_BYTE = 256 * KB;
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman() {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && page.errors.push(m.text()));
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".content h1").first().waitFor();
    await page.evaluate(() => { window.UNGGAH_SEKALI_BYTE = 100 * 1024; });
  }
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 20000 });
    } catch (e) {
      const toasts = await page.locator(".toast").allInnerTexts();
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  const potongan = () => srv.g.driveApi.permintaan.filter((x) => x.rentang).map((x) => x.rentang);
  const isi = (n, b) => Buffer.alloc(n, b);

  it("materi file besar diunggah bertahap lalu tersimpan", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("materi"));
    await page.locator("#tambah").click();
    await page.locator(".content h1", { hasText: "Tambah materi" }).waitFor();
    const form = page.locator("#form-materi");
    await form.locator("[name=kelasId]").selectOption({ label: "X IPA 1" });
    await form.locator("[name=judul]").fill("Video pembelajaran besar");
    assert.match(await form.locator("[data-tipe=FILE] small").innerText(), /tanpa batas ukuran/);
    const sebelum = potongan().length;
    await page.setInputFiles("#file-materi", { name: "video-bab-1.mp4", mimeType: "video/mp4", buffer: isi(700 * KB, 1) });
    await form.locator("#simpan").click();
    await toast(page, /Materi ditambahkan/);
    const baru = potongan().slice(sebelum);
    assert.equal(baru.length, 3, "700 KB dikirim dalam 3 potongan: " + JSON.stringify(baru));
    const m = srv.g.ctx.dbFilter_("Materi", (x) => x.judul === "Video pembelajaran besar")[0];
    assert.equal(m.namaFile, "video-bab-1.mp4");
    assert.equal(Number(m.ukuran), 700 * KB);
    assert.equal(srv.g.driveApi.isiFile.get(m.fileId).length, 700 * KB);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("evaluasi: lebih dari 10 lampiran (termasuk file besar) dan soal sangat panjang", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("evaluasi"));
    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Latihan lampiran banyak");
    await page.locator("#form-ev .seg label", { hasText: "Kuis" }).first().click();
    const file = [{ name: "audio-listening.mp3", mimeType: "audio/mpeg", buffer: isi(300 * KB, 2) }];
    for (let i = 1; i <= 11; i++) file.push({ name: `lembar-${i}.pdf`, mimeType: "application/pdf", buffer: Buffer.from("%PDF-" + i) });
    const sebelum = potongan().length;
    await page.setInputFiles("#file-lamp-ev", file);
    await page.locator("#lampiran-ev .lamp", { hasText: "lembar-11.pdf" }).waitFor({ timeout: 30000 });
    assert.equal(await page.locator("#lampiran-ev .lamp").count(), 12, "tidak ada batas 10 lampiran");
    assert.equal(potongan().length - sebelum, 2, "lampiran 300 KB dikirim bertahap");
    // Soal esai dengan wacana sangat panjang (melebihi 50.000 karakter satu sel Google Sheets).
    const wacana = "Bacalah wacana berikut dengan saksama. ".repeat(2000).trim(); // ±78.000 karakter
    await page.click("#add-esai");
    await page.locator("#daftar-soal .q textarea").first().fill(wacana);
    await page.check("#form-atur [name=terbit]");
    await page.click("#form-atur button[type=submit]");
    await toast(page, /Evaluasi disimpan/);
    await page.getByRole("heading", { name: "Ubah evaluasi" }).waitFor();
    assert.equal(await page.locator("#lampiran-ev .lamp").count(), 12, "lampiran tersimpan di server");
    assert.equal((await page.locator("#daftar-soal .q textarea").first().inputValue()).length, wacana.length, "soal panjang tersimpan utuh");
    assert.ok(srv.g.sheet("TeksPanjang").getLastRow() > 1, "teks panjang disimpan di tab TeksPanjang");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa mengumpulkan tugas dengan file besar", async () => {
    const trainer = srv.g.call("auth.login", null, { username: "rina", sandi: "trainer123" }).data.token;
    const kelas = srv.g.call("trainer.kelas", trainer, {}).data.find((k) => k.nama === "X IPA 1");
    const ev = srv.g.call("trainer.evaluasi.simpan", trainer, { kelasId: kelas.id, judul: "Tugas video presentasi", tipe: "TUGAS", deskripsi: "Unggah video.", terbit: true });
    assert.equal(ev.ok, true, ev.error);
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await page.evaluate((id) => go("evaluasi-detail", { id }), ev.data.id);
    const input = page.locator("#form-tugas input[type=file]");
    await input.waitFor({ state: "attached" });
    const sebelum = potongan().length;
    await input.setInputFiles({ name: "presentasi.mp4", mimeType: "video/mp4", buffer: isi(520 * KB, 3) });
    await page.locator("#form-tugas button[type=submit]").click();
    await toast(page, /dikumpulkan|terkirim|disimpan/i);
    assert.equal(potongan().length - sebelum, 3);
    const j = srv.g.ctx.dbFilter_("Jawaban", (x) => x.evaluasiId === ev.data.id)[0];
    assert.equal(j.namaFile, "presentasi.mp4");
    assert.equal(srv.g.driveApi.isiFile.get(j.fileId).length, 520 * KB);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
