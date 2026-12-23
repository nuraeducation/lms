/**
 * Uji end-to-end fitur v1.1: lampiran evaluasi (semua jenis file) dan pengingat grup WhatsApp.
 * Memakai dev server (kode server Apps Script asli di atas Google tiruan) + Playwright.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";
const GRUP = "120363000000000001@g.us";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("UI fitur lampiran & WhatsApp (E2E)", () => {
  let srv;
  let browser;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman() {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    // Pratinjau gambar memuat thumbnail dari drive.google.com — tidak tersedia di lingkungan uji luring.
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
  const menu = (page, teks) => page.locator(".nav a", { hasText: teks }).click();
  const tombolModal = (page, teks) => page.locator(".modal-foot button", { hasText: teks }).click();
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
    } catch (e) {
      const toasts = await page.locator(".toast").allInnerTexts();
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
  }
  const terakhir = () => srv.g.wa.permintaan.at(-1);
  const isiTerakhir = () => {
    const r = terakhir();
    const p = r.payload || {};
    return typeof p === "string" ? JSON.parse(p) : p;
  };

  it("trainer melampirkan file apa saja ke latihan soal & kuis", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");

    await menu(page, "Evaluasi");
    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Latihan Soal Vektor");
    await page.locator("#form-ev .seg label", { hasText: "Tugas / latihan soal" }).click();
    await page.setInputFiles("#file-lamp-ev", [
      { name: "lks-vektor.ggb", mimeType: "application/octet-stream", buffer: Buffer.from("geogebra") },
      { name: "listening.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3 audio") },
    ]);
    await page.locator("#lampiran-ev .lamp", { hasText: "listening.mp3" }).waitFor();
    assert.equal(await page.locator("#lampiran-ev .lamp").count(), 2);
    await page.check("#form-atur [name=terbit]");
    await page.click("#form-atur button[type=submit]");
    await toast(page, /Evaluasi disimpan/);
    await page.getByRole("heading", { name: "Ubah evaluasi" }).waitFor();
    await page.locator("#lampiran-ev .lamp", { hasText: "lks-vektor.ggb" }).waitFor();
    assert.equal(await page.locator("#lampiran-ev .lamp").count(), 2, "lampiran tersimpan di server");
    await menu(page, "Evaluasi");
    await page.locator("tr", { hasText: "Latihan Soal Vektor" }).getByText("Tugas/Latihan").waitFor();
    assert.match(await page.locator("tr", { hasText: "Latihan Soal Vektor" }).innerText(), /📎2/);

    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Kuis Grafik");
    await page.locator("#form-ev .seg label", { hasText: "Kuis" }).first().click();
    await page.click("#add-esai");
    await page.locator("#daftar-soal .q textarea").first().fill("Jelaskan arti grafik pada gambar!");
    await page.setInputFiles("#daftar-soal [data-lamp-soal]", { name: "grafik.png", mimeType: "image/png", buffer: PNG });
    await page.locator("#daftar-soal .item-gambar", { hasText: "grafik.png" }).waitFor();
    await page.check("#form-atur [name=terbit]");
    await foto(page, "21-trainer-lampiran");
    await page.click("#form-atur button[type=submit]");
    await toast(page, /Evaluasi disimpan/);
    await page.getByRole("heading", { name: "Ubah evaluasi" }).waitFor();
    await page.locator("#daftar-soal .item-gambar", { hasText: "grafik.png" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa membuka lampiran, mengunggah file jawaban esai, trainer melihatnya", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menu(page, "Evaluasi");
    await page.locator("tr", { hasText: "Latihan Soal Vektor" }).locator("[data-ev]").click();
    await page.locator(".lamp", { hasText: "lks-vektor.ggb" }).waitFor();
    assert.match(await page.locator(".lamp", { hasText: "lks-vektor.ggb" }).locator("a", { hasText: "Unduh" }).getAttribute("href"), /export=download/);

    await menu(page, "Evaluasi");
    await page.locator("tr", { hasText: "Kuis Grafik" }).locator("[data-ev]").click();
    await page.click("#mulai");
    await tombolModal(page, "Mulai");
    await page.locator("#form-kuis").waitFor();
    await page.locator(".q .gbr img").first().waitFor({ state: "attached" }); // gambar tampil di dalam soal
    await page.setInputFiles("[data-unggah-esai]", { name: "jawaban-ahmad.jpg", mimeType: "image/jpeg", buffer: Buffer.from("jpeg") });
    await page.locator(".q", { hasText: "jawaban-ahmad.jpg" }).waitFor();
    assert.equal(await page.locator("#terjawab").innerText(), "1", "file dihitung sebagai jawaban");
    await foto(page, "22-siswa-unggah-esai");
    await page.click("#form-kuis button[type=submit]");
    await tombolModal(page, "Kumpulkan");
    await toast(page, /berhasil dikumpulkan/);
    assert.deepEqual(page.errors, []);
    await page.close();

    const tp = await halaman();
    await masuk(tp, "rina", "trainer123");
    await menu(tp, "Evaluasi");
    await tp.locator("tr", { hasText: "Kuis Grafik" }).locator("[data-hasil]").click();
    await tp.locator("tr", { hasText: "Ahmad Fauzi" }).locator("[data-nilai]").click();
    await tp.locator(".modal .lamp", { hasText: "jawaban-ahmad.jpg" }).waitFor();
    assert.deepEqual(tp.errors, []);
    await tp.close();
  });

  it("admin menyambungkan WhatsApp, mengatur grup kelas, dan mengirim uji & pengumuman", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await menu(page, "WhatsApp");
    await page.getByRole("heading", { name: "Pengingat WhatsApp" }).waitFor();
    await page.locator(".alert.warn", { hasText: "belum tersambung" }).waitFor();

    // Mengaktifkan tanpa token ditolak
    await page.check("#form-wa [name=aktif]");
    await page.click("#form-wa button[type=submit]");
    await toast(page, /Isi token Fonnte/);

    await page.fill("#form-wa [name=token]", "tok-rahasia-9876");
    await page.click("#form-wa button[type=submit]");
    await toast(page, /Pengaturan WhatsApp disimpan/);
    await page.locator(".stat", { hasText: "Pengingat otomatis" }).getByText("Aktif").waitFor();
    assert.match(await page.getAttribute("#form-wa [name=token]", "placeholder"), /…9876/);
    assert.equal((await page.content()).includes("tok-rahasia"), false, "token tidak pernah dikirim ke browser");

    // Daftar grup dari Fonnte → pilih untuk X IPA 1 → simpan → uji
    await page.click("#wa-ambil-grup");
    await toast(page, /1 grup ditemukan/);
    const baris = page.locator("tr[data-baris]", { hasText: "X IPA 1" });
    await baris.locator("[data-grup]").fill(GRUP);
    await baris.getByText("✓ X IPA 1 Nura").waitFor();
    await baris.locator("[data-simpan-grup]").click();
    await toast(page, /Grup X IPA 1 disimpan/);
    await baris.locator("[data-uji-grup]").click();
    await toast(page, /Pesan uji terkirim ke grup X IPA 1/);
    assert.equal(isiTerakhir().target, GRUP);
    assert.equal(terakhir().headers.Authorization, "tok-rahasia-9876");

    // Pengumuman manual ke grup kelas
    await menu(page, "WhatsApp");
    await page.locator("#form-umum label", { hasText: "X IPA 1" }).locator("input").check();
    await page.fill("#form-umum [name=pesan]", "Besok libur ya, siswa {kelas}!");
    await page.click("#form-umum button[type=submit]");
    await toast(page, /Pengumuman terkirim ke 1 grup/);
    assert.equal(isiTerakhir().message, "Besok libur ya, siswa X IPA 1!");

    // Pratinjau templat
    await page.click("[data-pratinjau=H1]");
    await page.locator(".modal .wa-bubble", { hasText: "Pengingat Jadwal" }).waitFor();
    await tombolModal(page, "Tutup");

    // Gagal kirim → tercatat GAGAL → kirim ulang berhasil
    const balasAsli = srv.g.wa.balas;
    srv.g.wa.balas = () => ({ kode: 200, isi: JSON.stringify({ status: false, reason: "device disconnected" }) });
    await page.fill("#form-tes [name=tujuan]", "0812 3456 7890");
    await page.click("#form-tes button[type=submit]");
    await toast(page, /Gagal: .*device disconnected/);
    srv.g.wa.balas = balasAsli;
    const gagal = page.locator("tbody tr", { hasText: "6281234567890" }).first();
    await gagal.locator(".badge", { hasText: "Gagal" }).waitFor();
    await foto(page, "23-admin-whatsapp");
    await gagal.locator("[data-ulang]").click();
    await toast(page, /Pesan terkirim/);
    await page.locator("tbody tr", { hasText: "6281234567890" }).first().locator(".badge", { hasText: "Terkirim" }).waitFor();
    await page.locator("tbody tr", { hasText: "Uji kirim" }).first().locator("[data-lihat]").click();
    await page.locator(".modal .wa-bubble").waitFor();
    await tombolModal(page, "Tutup");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("admin mengirim pengingat dari jadwal dan mengabari grup saat jadwal berubah", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await menu(page, "Jadwal & Rotasi");
    // Pertemuan tambahan hari ini dari data contoh (selalu dalam rentang kabar 7 hari, apa pun harinya).
    const barisKelas = page.locator(".day-group tr", { hasText: "Pembahasan Ujian" });
    await barisKelas.first().waitFor();

    // Kirim pengingat manual dengan pratinjau yang dapat disunting
    await barisKelas.first().locator("[data-menu]").click();
    await tombolModal(page, "Kirim pengingat");
    const isi = page.locator("#isi-wa");
    await page.waitForFunction(() => document.querySelector("#isi-wa") && document.querySelector("#isi-wa").value.includes("X IPA 1"));
    assert.match(await isi.inputValue(), /hari ini pukul|Besok|X IPA 1/);
    await isi.fill((await isi.inputValue()) + "\nBawa kalkulator.");
    await tombolModal(page, "Kirim sekarang");
    await toast(page, /Pengingat terkirim ke grup X IPA 1/);
    assert.match(isiTerakhir().message, /Bawa kalkulator\.$/);

    // Ubah jam → kabar perubahan otomatis tercentang → terkirim
    const sebelum = srv.g.wa.permintaan.length;
    await barisKelas.first().locator("[data-ubah]").click();
    const cek = page.locator("#kabari-wa");
    await cek.waitFor();
    assert.equal(await cek.isChecked(), true, "kabar WA tercentang untuk pertemuan dekat");
    await page.fill("#form-p [name=mulai]", "19:00");
    await page.fill("#form-p [name=selesai]", "20:30");
    await tombolModal(page, "Simpan");
    const bentrok = page.locator(".modal-foot button", { hasText: "Tetap simpan" });
    await Promise.race([bentrok.waitFor({ timeout: 4000 }).then(() => bentrok.click()), page.locator(".toast", { hasText: /dikunci/ }).waitFor({ timeout: 4000 })]).catch(() => {});
    await toast(page, /Kabar terkirim ke grup WhatsApp/);
    assert.equal(srv.g.wa.permintaan.length, sebelum + 1);
    assert.match(isiTerakhir().message, /Perubahan Jadwal — X IPA 1/);
    assert.match(isiTerakhir().message, /19:00/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
