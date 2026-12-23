/**
 * Uji end-to-end antarmuka (Playwright) terhadap dev server: kode server Apps Script asli
 * di atas Google tiruan + HTML/JS asli. Menjalankan alur admin → trainer → siswa.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

describe("UI Nura LMS (E2E)", () => {
  let srv;
  let browser;
  const s = {};
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman(opts = {}) {
    const page = await browser.newPage({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1366, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
  }
  const menu = (page, teks) => page.locator(".nav a", { hasText: teks }).click();
  const tombolModal = (page, teks) => page.locator(".modal-foot button", { hasText: teks }).click();
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
    } catch (e) {
      const toasts = await page.locator(".toast").allInnerTexts();
      const modal = await page.locator(".modal").allInnerTexts();
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · Modal: ${JSON.stringify(modal).slice(0, 800)} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png` });
  }

  it("admin: menambah ruang, kelas, pola jadwal (rotasi otomatis), dan siswa baru", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await page.getByRole("heading", { name: "Panel Admin" }).waitFor();
    await foto(page, "01-admin-beranda");

    await menu(page, "Ruang");
    await page.click("#tambah");
    await page.fill("#form-r [name=nama]", "Ruang Al-Biruni");
    await page.fill("#form-r [name=kapasitas]", "25");
    await tombolModal(page, "Simpan");
    await toast(page, /Ruang disimpan/);
    await page.getByRole("cell", { name: "Ruang Al-Biruni" }).waitFor();

    await menu(page, "Kelas");
    await page.click("#tambah");
    await page.fill("#form-k [name=nama]", "XII IPS 1");
    await page.fill("#form-k [name=program]", "Reguler");
    await page.locator("#form-k label", { hasText: "Dimas Prasetyo" }).locator("input").check();
    await tombolModal(page, "Simpan");
    await toast(page, /Kelas disimpan/);
    await page.getByRole("cell", { name: /XII IPS 1/ }).waitFor();

    await menu(page, "Jadwal & Rotasi");
    await page.click("[data-tab=pola]");
    await page.click("#tambah");
    await page.selectOption("#form-s [name=kelasId]", { label: "XII IPS 1" });
    await page.selectOption("#form-s [name=hari]", "1");
    await page.fill("#form-s [name=mapel]", "Ekonomi");
    await tombolModal(page, "Simpan");
    await toast(page, /Jadwal diperbarui: \d+ dibuat/);
    await page.getByRole("cell", { name: "Ekonomi" }).waitFor();
    await foto(page, "02-admin-pola");

    await page.click("[data-tab=pertemuan]");
    await page.click("#next");
    await page.locator(".day-group").first().waitFor();
    const senin = page.locator(".day-group", { has: page.locator("h3", { hasText: /^Sen/ }) }).first();
    const baris = senin.locator("tr", { hasText: "15:30–17:00" });
    assert.equal(await baris.count(), 4, "4 kelas bersamaan pada Senin 15:30");
    const ruang = await baris.locator("td:nth-child(3)").allInnerTexts();
    assert.equal(new Set(ruang).size, 4, "setiap kelas mendapat ruang berbeda: " + ruang.join(", "));
    assert.equal(await page.locator(".alert.warn").count(), 0, "tidak ada bentrok");
    await foto(page, "03-admin-pertemuan");

    // Ubah manual → bentrok terdeteksi → tetap simpan → terkunci
    await baris.first().locator("[data-ubah]").click();
    await page.selectOption("#form-p [name=ruangId]", { label: ruang[1] });
    await tombolModal(page, "Simpan");
    await page.locator(".modal", { hasText: "Terdapat bentrok" }).waitFor();
    await page.locator(".modal-foot button", { hasText: "Tetap simpan" }).click();
    await toast(page, /dikunci/);
    await page.locator("tr.hl").first().waitFor();

    await menu(page, "Pengguna");
    await page.click("#tambah");
    await page.fill("#form-u [name=nama]", "Dewi Lestari");
    await page.fill("#form-u [name=username]", "dewi");
    await page.locator("#form-u .checklist label", { hasText: "XII IPS 1" }).locator("input").check();
    await tombolModal(page, "Simpan");
    const modalSandi = page.locator(".modal", { hasText: "Akun dibuat" });
    await modalSandi.waitFor();
    s.sandiDewi = (await modalSandi.locator("td code b").innerText()).trim();
    assert.match(s.sandiDewi, /^[a-z0-9]{8}$/);
    await foto(page, "04-admin-sandi");
    await tombolModal(page, "Selesai");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa baru wajib mengganti kata sandi saat login pertama", async () => {
    const page = await halaman();
    await masuk(page, "dewi", s.sandiDewi);
    await page.getByRole("heading", { name: "Buat kata sandi baru" }).waitFor();
    await page.fill("[name=sandiLama]", s.sandiDewi);
    await page.fill("[name=sandiBaru]", "dewiBaru1");
    await page.fill("[name=konfirmasi]", "dewiBaru1");
    await page.click("#form-sandi button[type=submit]");
    await page.getByRole("heading", { name: /Halo, Dewi/ }).waitFor();
    await page.getByText("Kelas Anda: XII IPS 1").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("trainer: membuat kuis dengan menempel soal, menerbitkan, dan menambah materi video", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.getByRole("heading", { name: /Halo, Rina/ }).waitFor();
    await foto(page, "05-trainer-beranda");

    await menu(page, "Evaluasi");
    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Kuis Logaritma");
    await page.fill("#form-ev [name=mapel]", "Matematika");
    await page.click("#tempel");
    await page.fill("#teks-tempel", "1. ²log 8 = …\nA. 2\nB. 3 *\nC. 4\nPembahasan: 2³ = 8\n\n2. ³log 81 = …\nA. 3\nB. 4\nC. 9\nKunci: B\n\n3. Tuliskan definisi logaritma!");
    await tombolModal(page, "Tambahkan");
    await toast(page, /3 soal ditambahkan/);
    assert.equal(await page.locator("#daftar-soal .q").count(), 3);
    assert.equal(await page.locator("#daftar-soal .q").nth(0).locator("[data-kunci='1']").isChecked(), true);
    await page.locator("#daftar-soal .q").nth(2).locator("[data-f=bobot]").fill("2");
    assert.equal(await page.evaluate(() => document.querySelectorAll("#daftar-soal .q")[2].querySelector("[data-f=bobot]").value), "2");
    await page.fill("#form-atur [name=durasiMenit]", "15");
    await page.check("#form-atur [name=terbit]");
    await foto(page, "06-trainer-editor");
    await page.click("#form-atur button[type=submit]");
    await toast(page, /Evaluasi disimpan/);

    await menu(page, "Materi");
    await page.click("#tambah");
    await page.selectOption("#form-materi [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-materi [name=judul]", "Video Logaritma");
    await page.locator("#form-materi .seg label", { hasText: "Tautan" }).click();
    await page.fill("#form-materi [name=url]", "https://youtu.be/abcdefghijk");
    await page.click("#form-materi #simpan");
    await toast(page, /Materi ditambahkan/);
    await page.getByRole("cell", { name: /Video Logaritma/ }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa: membuka video, mengerjakan kuis berwaktu, dan mengumpulkan jawaban", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await page.getByRole("heading", { name: /Halo, Ahmad/ }).waitFor();
    await foto(page, "07-siswa-beranda");

    await menu(page, "Materi");
    await page.locator(".mcard", { hasText: "Video Logaritma" }).locator("[data-buka]").click();
    await page.locator(".modal iframe[src*='youtube-nocookie.com/embed/abcdefghijk']").waitFor();
    await page.locator("[data-tutup]").click();

    await menu(page, "Evaluasi");
    await page.locator("tr", { hasText: "Kuis Logaritma" }).locator("[data-ev]").click();
    await page.click("#mulai");
    await tombolModal(page, "Mulai");
    await page.locator("#form-kuis").waitFor();
    await page.locator(".timer .clock").waitFor();
    const soal = (t) => page.locator(".q", { hasText: t });
    await soal("²log 8").locator(".opt", { has: page.locator(".huruf", { hasText: /^B$/ }) }).click();
    await soal("³log 81").locator(".opt", { has: page.locator(".huruf", { hasText: /^A$/ }) }).click();
    await soal("definisi logaritma").locator("textarea").fill("Logaritma adalah invers dari eksponen.");
    assert.equal(await page.locator("#terjawab").innerText(), "3");
    assert.equal(await soal("²log 8").locator("input:checked").getAttribute("value"), "1", "PG 1 memilih B");
    assert.equal(await soal("³log 81").locator("input:checked").getAttribute("value"), "0", "PG 2 memilih A");
    await foto(page, "08-siswa-kuis");
    await page.click("#form-kuis button[type=submit]");
    await tombolModal(page, "Kumpulkan");
    await toast(page, /berhasil dikumpulkan/);
    await page.getByText("Menunggu penilaian trainer").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("trainer: melihat hasil & analisis butir, menilai esai, dan mengisi presensi", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.getByRole("heading", { name: /Halo, Rina/ }).waitFor();
    await menu(page, "Evaluasi");
    await page.locator("tr", { hasText: "Kuis Logaritma" }).locator("[data-hasil]").click();
    await page.getByRole("heading", { name: "Hasil: Kuis Logaritma" }).waitFor();
    await page.getByText("Analisis butir soal").waitFor();
    await page.locator("tr", { hasText: "Ahmad Fauzi" }).locator("[data-nilai]").click();
    await page.locator(".modal [data-esai]").waitFor();
    const otomatis = await page.locator(".modal input[disabled]").first().inputValue();
    assert.equal(otomatis, "25", "nilai otomatis PG (1 dari 2 PG benar, esai belum dinilai)");
    await page.locator(".modal [data-esai]").fill("2");
    await page.fill("#umpan", "Tepat, pertahankan!");
    await tombolModal(page, "Simpan nilai");
    await page.locator(".modal").waitFor({ state: "detached" });
    // Periksa langsung di database tiruan (pesan toast hanya tampil beberapa detik).
    const t = srv.g.call("auth.login", null, { username: "rina", sandi: "trainer123" }).data.token;
    const ev = srv.g.call("trainer.evaluasi", t, {}).data.find((e) => e.judul === "Kuis Logaritma");
    const hasil = srv.g.call("trainer.evaluasi.hasil", t, { id: ev.id }).data;
    const ahmad = hasil.baris.find((b) => b.nama === "Ahmad Fauzi");
    const jw = srv.g.call("trainer.jawaban.detail", t, { id: ahmad.jawabanId }).data.jawaban;
    assert.equal(ahmad.nilaiAkhir, 75, "nilai akhir; jawaban tersimpan: " + JSON.stringify({ status: jw.status, skorEsai: jw.skorEsai, nilaiManual: jw.nilaiManual, nilaiOtomatis: jw.nilaiOtomatis, toasts: await page.locator(".toast").allInnerTexts() }));
    await page.locator("tr", { hasText: "Ahmad Fauzi" }).getByText("Dinilai").waitFor();
    await foto(page, "09-trainer-hasil");

    await menu(page, "Jadwal & Presensi");
    await page.locator("[data-presensi]").first().click();
    await page.click("#semua-hadir");
    await page.fill("#jurnal", "Membahas soal ujian semester.");
    await tombolModal(page, "Simpan presensi");
    await toast(page, /Presensi disimpan/);
    await page.locator(".badge", { hasText: /tercatat/ }).first().waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa melihat nilai & umpan balik; tampilan ponsel dengan menu geser", async () => {
    const page = await halaman({ mobile: true });
    await masuk(page, "ahmad", "siswa123");
    await page.getByRole("heading", { name: /Halo, Ahmad/ }).waitFor();
    await foto(page, "10-siswa-ponsel");
    await page.click("#btn-menu");
    await page.locator(".sidebar.open").waitFor();
    await page.locator(".nav a", { hasText: "Nilai Saya" }).click();
    const baris = page.locator("tr", { hasText: "Kuis Logaritma" });
    await baris.getByText("75").waitFor();
    await baris.getByText("Tuntas").waitFor();
    await baris.locator("[data-ev]").click();
    await page.getByText("Tepat, pertahankan!").waitFor();
    await page.getByRole("heading", { name: "Pembahasan" }).waitFor();
    await foto(page, "11-siswa-hasil-ponsel");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
