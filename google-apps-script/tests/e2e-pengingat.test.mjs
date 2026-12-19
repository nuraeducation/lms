/**
 * Uji end-to-end pengingat les v1.10: admin mengatur pengingat di Notifikasi → Pengingat les, memeriksa sekarang,
 * dan siswa menerima pengingat di kotak masuk beserta keterangannya.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

describe("UI pengingat les (E2E)", () => {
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

  async function halaman(viewport = { width: 1366, height: 900 }) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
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
    await page.locator(".content h1").first().waitFor();
  }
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

  it("admin mengatur pengingat (2 jam, tanpa trainer) dan memeriksa sekarang", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await page.locator(".nav a", { hasText: "Notifikasi" }).click();
    await page.locator(".tabs button[data-tab=pengingat]").click();
    const form = page.locator("#form-pengingat");
    await form.waitFor();
    assert.match(await form.locator(".alert").innerText(), /Berjalan otomatis setiap 10 menit/);
    assert.equal(await form.locator("[name=menit]").inputValue(), "180");
    assert.equal(await form.locator("[name=aktif]").isChecked(), true);
    await foto(page, "pengingat-1-admin");

    await form.locator("[name=menit]").selectOption("120");
    await form.locator("[name=trainer]").uncheck();
    await form.locator("button[type=submit]").click();
    await toast(page, /Pengingat les aktif: 2 jam sebelum kelas/);
    await page.waitForFunction(() => document.querySelector("#form-pengingat [name=menit]")?.value === "120" && !document.querySelector("#form-pengingat [name=trainer]").checked);

    // Pertemuan X IPA 1 yang mulai ±90 menit lagi (waktu Jakarta) langsung jatuh tempo.
    const lokal = new Date(Date.now() + 90 * 60000 + 7 * 3600e3).toISOString();
    s.tanggal = lokal.slice(0, 10);
    s.mulai = lokal.slice(11, 16);
    s.bisa = s.mulai < "22:30";
    if (s.bisa) {
      const admin = srv.g.call("auth.login", null, { username: "admin", sandi: "admin123" }).data.token;
      const selesai = new Date(Date.now() + 150 * 60000 + 7 * 3600e3).toISOString().slice(11, 16);
      const r = srv.g.call("admin.pertemuan.simpan", admin, { kelasId: srv.demo.kelas.kA, tanggal: s.tanggal, mulai: s.mulai, selesai, mapel: "Try Out", trainerId: "", ruangId: "AUTO", paksa: true });
      assert.equal(r.ok, true, r.error);
      await page.locator("#periksa-pengingat").click();
      await toast(page, /pengingat dikirim ke \d+ orang/);
      await page.locator("table.t tr", { hasText: "Try Out" }).locator(".badge", { hasText: "Terkirim" }).waitFor();
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa melihat keterangan pengingat dan pengingatnya di kotak masuk", async () => {
    const page = await halaman({ width: 390, height: 844 });
    await masuk(page, "ahmad", "siswa123");
    await page.evaluate(() => go("notifikasi", {}));
    await page.locator(".content", { hasText: "Pengingat les dikirim otomatis 2 jam sebelum setiap kelas dimulai" }).waitFor();
    assert.equal(await page.locator(".tabs").count(), 0, "siswa tidak melihat tab staf");
    if (s.bisa) {
      const item = page.locator(".notif-list li", { hasText: "Pengingat les" }).first();
      await item.waitFor();
      assert.match(await item.innerText(), /⏰/);
      // Pertemuan lain kelas ini yang berdekatan (data contoh, mis. pukul 08.00) digabung dalam satu pengingat yang
      // judulnya memakai jam pertemuan pertama, jadi yang diperiksa adalah baris pertemuannya.
      assert.match(await item.innerText(), new RegExp(s.mulai.replace(":", "\\:") + "–\\d\\d:\\d\\d · Try Out"));
      await foto(page, "pengingat-2-siswa");
      await item.locator("[data-tautan=jadwal]").click();
      await page.waitForFunction(() => S.route.name === "jadwal");
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("trainer tidak melihat tab pengaturan pengingat; halaman Pengaturan menautkannya untuk admin", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("notifikasi", {}));
    await page.locator(".tabs").waitFor();
    assert.equal(await page.locator(".tabs button[data-tab=pengingat]").count(), 0);
    await page.close();

    const adm = await halaman();
    await masuk(adm, "admin", "admin123");
    await adm.evaluate(() => go("pengaturan", {}));
    await adm.locator("#ke-pengingat").click();
    await adm.locator("#form-pengingat").waitFor();
    assert.deepEqual(adm.errors, []);
    await adm.close();
  });
});
