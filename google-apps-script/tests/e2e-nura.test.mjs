/**
 * Uji end-to-end fitur v1.2: data awal Nura (trainer, ruang cadangan, pengampu), kelas reguler bergiliran,
 * dan request PTS dari siswa hingga terjadwal di jadwal siswa & trainer.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

describe("UI data awal Nura & Request PTS (E2E)", () => {
  let srv;
  let browser;
  const s = {};
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
    const t = new Date(srv.g.today() + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() + 2);
    s.lusa = t.toISOString().slice(0, 10);
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman() {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !(/Failed to load resource/.test(m.text()) && !String(m.location().url).startsWith(srv.url)) && page.errors.push(m.text()));
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a, #form-sandi").first().waitFor();
    if (await page.locator("#form-sandi").count()) {
      await page.fill("#form-sandi [name=sandiLama]", sandi);
      await page.fill("#form-sandi [name=sandiBaru]", "rahasia123");
      await page.fill("#form-sandi [name=konfirmasi]", "rahasia123");
      await page.click("#form-sandi button[type=submit]");
      await page.locator(".nav a").first().waitFor();
    }
  }
  const menu = (page, teks) => page.locator(".nav a", { hasText: teks }).click();
  const tombolModal = (page, teks) => page.locator(".modal-foot button", { hasText: teks }).click();
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
    } catch (e) {
      const toasts = await page.locator(".toast").allInnerTexts();
      const modal = await page.locator(".modal").allInnerTexts();
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · modal: ${JSON.stringify(modal)} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
  }

  it("admin mengisi data awal Nura: akun trainer, ruang utama/cadangan, pengampu mapel", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await menu(page, "Pengaturan");
    await page.click("#data-awal");
    await page.locator(".modal", { hasText: "Ruang 2" }).waitFor();
    assert.match(await page.locator(".modal").innerText(), /Mr\. Yoga — Bahasa Inggris X, Bahasa Inggris XI/);
    await tombolModal(page, "Isi data awal");
    await toast(page, /4 ruang, 7 trainer baru, 8 pengampu/);
    const sandi = page.locator(".modal", { hasText: "Akun trainer dibuat" });
    await sandi.waitFor();
    const baris = await sandi.locator("tbody tr").allInnerTexts();
    assert.equal(baris.length, 7);
    s.sandi = Object.fromEntries(baris.map((b) => b.split("\t").map((x) => x.trim())).map(([, u, p]) => [u, p]));
    assert.ok(s.sandi.yoga && s.sandi.riana);
    await foto(page, "nura-01-sandi-trainer");
    await tombolModal(page, "Selesai");

    await menu(page, "Ruang");
    const r2 = page.locator("tr", { hasText: "Ruang 2" });
    await r2.locator(".badge", { hasText: "Cadangan" }).waitFor();
    assert.equal(await page.locator("tr", { hasText: "Teras Cafe" }).locator(".badge", { hasText: "Utama" }).count(), 1);

    await menu(page, "Jadwal & Rotasi");
    await page.click("[data-tab=pengampu]");
    await page.locator("tr", { hasText: "Kelas XII" }).locator("td", { hasText: "Riana" }).waitFor();
    assert.equal(await page.locator("#isi-tab tbody tr").count(), 8);
    await foto(page, "nura-02-pengampu");

    // Kelas reguler dengan 6 mapel bergiliran.
    await menu(page, "Kelas");
    await page.click("#tambah");
    await page.fill("#form-k [name=nama]", "X Reguler A");
    await page.fill("#form-k [name=program]", "Reguler");
    await page.fill("#form-k [name=jenjang]", "Kelas X");
    await page.click("#isi-reguler");
    await page.locator("#pratinjau-rotasi", { hasText: "Bahasa Indonesia" }).waitFor();
    await foto(page, "nura-03-kelas-reguler");
    await tombolModal(page, "Simpan");
    await toast(page, /Kelas disimpan/);
    await page.locator("tr", { hasText: "X Reguler A" }).locator("text=6 mapel bergiliran").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa mengajukan PTS, admin menjadwalkan dengan trainer pengampu, siswa & trainer melihatnya", async () => {
    // Siswa mengajukan.
    const siswa = await halaman();
    await masuk(siswa, "ahmad", "siswa123");
    await menu(siswa, "Request PTS");
    await siswa.click("#ajukan");
    await siswa.fill("#form-pts [name=mapel]", "Bahasa Inggris");
    await siswa.fill("#form-pts [name=topik]", "Reading comprehension untuk UTBK");
    await siswa.fill("#form-pts [name=tanggal]", s.lusa);
    await siswa.fill("#form-pts [name=mulai]", "19:30");
    await siswa.selectOption("#form-pts [name=durasi]", "60");
    await siswa.fill("#form-pts [name=alternatif]", "Sabtu pagi");
    await foto(siswa, "nura-04-siswa-ajukan-pts");
    await tombolModal(siswa, "Kirim permintaan");
    await toast(siswa, /Permintaan PTS terkirim/);
    await siswa.locator("li", { hasText: "Reading comprehension" }).locator(".badge", { hasText: "Menunggu konfirmasi" }).waitFor();

    // Admin menjadwalkan dari beranda.
    const admin = await halaman();
    await masuk(admin, "admin", "admin123");
    await admin.locator("text=1 permintaan PTS menunggu").waitFor();
    await admin.click("text=Tinjau permintaan");
    const baris = admin.locator("tr", { hasText: "Ahmad Fauzi" });
    await baris.locator("text=Pengampu: Mr. Yoga").waitFor();
    await baris.locator("button", { hasText: "Jadwalkan" }).click();
    const opsi = await admin.locator("#form-jp [name=trainerId] option:checked").innerText();
    assert.match(opsi, /Otomatis: Mr\. Yoga/);
    assert.equal(await admin.inputValue("#form-jp [name=selesai]"), "20:30", "jam selesai = mulai + durasi usulan");
    await admin.fill("#form-jp [name=mulai]", "19:00");
    await admin.locator("#form-jp [name=mulai]").dispatchEvent("change");
    assert.equal(await admin.inputValue("#form-jp [name=selesai]"), "20:00");
    await foto(admin, "nura-05-admin-jadwalkan-pts");
    await tombolModal(admin, "Jadwalkan");
    await toast(admin, /PTS dijadwalkan/);
    const terjadwal = admin.locator("tr", { hasText: "Ahmad Fauzi" });
    await terjadwal.locator("text=19:00–20:00 · Mr. Yoga").waitFor();
    assert.equal(await admin.locator("[data-tab=terjadwal].active").count(), 1);
    await foto(admin, "nura-06-admin-pts-terjadwal");

    // Sesi tampil di jadwal admin sebagai PTS, terkelola dari menu Request PTS.
    await menu(admin, "Jadwal & Rotasi");
    const senin = new Date(s.lusa + "T00:00:00Z");
    senin.setUTCDate(senin.getUTCDate() - ((senin.getUTCDay() + 6) % 7));
    await admin.evaluate((m) => go("jadwal", { tab: "pertemuan", minggu: m }), senin.toISOString().slice(0, 10));
    const sesi = admin.locator("tr", { hasText: "PTS · Ahmad Fauzi" });
    await sesi.locator(".badge", { hasText: "PTS" }).waitFor();
    await sesi.locator("button", { hasText: "Kelola PTS" }).click();
    await admin.locator("tr.hl", { hasText: "Ahmad Fauzi" }).waitFor();

    // Siswa melihat konfirmasi & jadwalnya.
    await siswa.reload();
    await siswa.locator(".nav a").first().waitFor();
    await menu(siswa, "Request PTS");
    const item = siswa.locator("li", { hasText: "Reading comprehension" });
    await item.locator(".badge", { hasText: "Dijadwalkan" }).waitFor();
    assert.match(await item.innerText(), /19:00–20:00 · 👤 Mr\. Yoga · 📍/);
    await foto(siswa, "nura-07-siswa-pts-terjadwal");
    await menu(siswa, "Jadwal");
    await siswa.locator("li", { hasText: "PTS · Ahmad Fauzi" }).locator(".badge", { hasText: "PTS" }).waitFor();

    // Trainer (login pertama: wajib ganti sandi) melihat sesi PTS dan daftar presensinya hanya Ahmad.
    const trainer = await halaman();
    await masuk(trainer, "yoga", s.sandi.yoga);
    await menu(trainer, "Jadwal & Presensi");
    await trainer.locator("text=PTS · Ahmad Fauzi").first().waitFor();
    await foto(trainer, "nura-08-trainer-jadwal-pts");

    // Admin menolak permintaan lain dengan alasan; siswa melihat alasannya.
    srv.g.call("siswa.pts.ajukan", srv.g.call("auth.login", null, { username: "siti", sandi: "siswa123" }).data.token, { mapel: "Kimia", topik: "Stoikiometri", tanggal: s.lusa, mulai: "10:00", durasi: 90 });
    await menu(admin, "Request PTS");
    await admin.locator("tr", { hasText: "Siti Nurhaliza" }).locator("button", { hasText: "Tolak" }).click();
    await admin.fill("#form-tp [name=alasan]", "Trainer Kimia penuh, silakan ajukan Sabtu.");
    await tombolModal(admin, "Tolak permintaan");
    await toast(admin, /ditolak/);
    await admin.click("[data-tab=riwayat]");
    await admin.locator("tr", { hasText: "Siti Nurhaliza" }).locator(".badge", { hasText: "Ditolak" }).waitFor();

    for (const p of [siswa, admin, trainer]) assert.deepEqual(p.errors, []);
    await Promise.all([siswa.close(), admin.close(), trainer.close()]);
  });
});
