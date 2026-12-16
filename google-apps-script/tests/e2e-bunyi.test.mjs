/**
 * Uji end-to-end bunyi notifikasi v1.10.1: notifikasi baru berbunyi (Web Audio) selama LMS terbuka,
 * pengguna dapat mencoba bunyi dan mematikannya, dan pilihan itu tersimpan di perangkat.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

/** Hitung nada yang benar-benar dijadwalkan ke Web Audio. */
const PENGHITUNG_NADA = () => {
  window.__nada = [];
  const asli = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) {
    window.__nada.push(a[0]);
    return asli.apply(this, a);
  };
};

describe("Bunyi notifikasi (E2E)", () => {
  let srv;
  let browser;
  let admin;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
    admin = srv.g.call("auth.login", null, { username: "admin", sandi: "admin123" }).data.token;
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman(konteks) {
    const page = await konteks.newPage();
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
    await page.waitForFunction(() => NOTIF.sudah === true);
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
  }
  /** Kirim notifikasi dari admin, lalu minta halaman memeriksa sekarang (tanpa menunggu 90 detik). */
  async function kirimDanPeriksa(page, judul) {
    assert.equal(srv.g.call("notif.kirim", admin, { judul, pesan: "Uji bunyi.", sasaran: "SEMUA" }).ok, true);
    await page.evaluate(() => {
      BUNYI.terakhir = 0;
      cekNotif(true);
    });
    await page.locator(".toast", { hasText: judul }).first().waitFor();
  }

  it("notifikasi baru berbunyi, tombol Coba bunyi memutar nada pengingat", async () => {
    const konteks = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    await konteks.addInitScript(PENGHITUNG_NADA);
    const page = await halaman(konteks);
    await masuk(page, "ahmad", "siswa123");

    // Halaman lain (bukan kotak masuk): notifikasi baru muncul sebagai toast dan berbunyi.
    await kirimDanPeriksa(page, "Kelas pindah ke Ruang Ibnu Sina");
    await page.waitForFunction(() => BUNYI.dimainkan === 1);
    assert.equal(await page.evaluate(() => window.__nada.length), 2, "nada pesan: dua nada");
    assert.equal(await page.evaluate(() => BUNYI.ctx.state), "running", "audio terbuka setelah pengguna mengklik");

    // Pengingat les memakai nada khusus yang lebih panjang.
    assert.equal(await page.evaluate(() => jenisBunyi([{ jenis: "INFO" }, { jenis: "PENGINGAT" }])), "pengingat");
    assert.equal(await page.evaluate(() => jenisBunyi([{ jenis: "INFO" }])), "pesan");

    await page.evaluate(() => go("notifikasi", {}));
    const atur = page.locator(".bunyi-notif");
    await atur.waitFor();
    assert.match(await atur.innerText(), /Bunyikan notifikasi baru/);
    assert.equal(await page.locator("#bunyi-aktif").isChecked(), true, "bunyi aktif secara bawaan");
    await foto(page, "bunyi-1-kotak-masuk");

    await page.evaluate(() => (window.__nada = []));
    await page.locator("#coba-bunyi").click();
    await page.waitForFunction(() => BUNYI.dimainkan === 2);
    assert.equal(await page.evaluate(() => window.__nada.length), 6, "nada pengingat: enam nada");
    assert.deepEqual(page.errors, []);
    await konteks.close();
  });

  it("bunyi dapat dimatikan; notifikasi tetap masuk tanpa bunyi dan pilihan tersimpan", async () => {
    const konteks = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await konteks.addInitScript(PENGHITUNG_NADA);
    const page = await halaman(konteks);
    await masuk(page, "ahmad", "siswa123");
    await page.evaluate(() => go("notifikasi", {}));
    await page.locator("#bunyi-aktif").uncheck();
    await page.locator(".toast", { hasText: "Bunyi notifikasi dimatikan" }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("nura-bunyi-notif")), "0");

    await page.evaluate(() => go("jadwal", {}));
    await page.evaluate(() => (window.__nada = []));
    await kirimDanPeriksa(page, "Libur hari Jumat");
    assert.equal(await page.evaluate(() => BUNYI.dimainkan || 0), 0, "tidak berbunyi saat dimatikan");
    assert.deepEqual(await page.evaluate(() => window.__nada), []);

    // Pilihan tetap setelah halaman dimuat ulang; menyalakan lagi langsung memperdengarkan contoh nada.
    await page.reload();
    await page.locator(".content h1").first().waitFor();
    await page.evaluate(() => go("notifikasi", {}));
    await page.locator("#bunyi-aktif").waitFor();
    assert.equal(await page.locator("#bunyi-aktif").isChecked(), false);
    await page.locator("#bunyi-aktif").check();
    await page.locator(".toast", { hasText: "Bunyi notifikasi aktif" }).waitFor();
    await page.waitForFunction(() => BUNYI.dimainkan === 1);
    assert.equal(await page.evaluate(() => localStorage.getItem("nura-bunyi-notif")), "1");
    assert.deepEqual(page.errors, []);
    await konteks.close();
  });
});
