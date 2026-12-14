/**
 * Uji end-to-end penyuntingan materi v1.7 di layar HP: tombol Ubah terlihat, halaman Ubah materi,
 * peringatan perubahan belum disimpan, terbit/draf & salin dari menu Lainnya, perubahan saling
 * menimpa, dan siswa membuka materi langsung dari notifikasi.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";
const HP = { width: 390, height: 844 };

describe("Penyuntingan materi (E2E, layar HP)", () => {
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

  async function halaman(viewport = HP) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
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
  /** Buka menu samping (HP) lalu pilih menu. */
  async function menu(page, teks) {
    if (await page.locator("#btn-menu, .topbar [data-menu], .topbar .menu-btn").first().isVisible().catch(() => false)) {
      await page.locator("#btn-menu, .topbar [data-menu], .topbar .menu-btn").first().click();
    }
    await page.locator(".nav a", { hasText: teks }).click();
  }
  async function terlihatUtuh(loc, page) {
    const b = await loc.boundingBox();
    assert.ok(b, "elemen tampil");
    const lebar = page.viewportSize().width;
    assert.ok(b.x >= 0 && b.x + b.width <= lebar + 1, `tombol berada di dalam layar (x=${b.x}, lebar=${b.width}, layar=${lebar})`);
  }
  const baris = (page, judul) => page.locator("#baris tr", { hasText: judul });

  it("trainer di HP: tombol Ubah terlihat, menyunting di halaman Ubah materi, siswa diberi tahu", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("materi"));
    const ubah = baris(page, "Ringkasan Bab Eksponen").locator("button", { hasText: "Ubah" });
    await ubah.waitFor();
    await terlihatUtuh(ubah, page);
    await foto(page, "materi-1-daftar-hp");
    await ubah.click();
    await page.locator(".content h1", { hasText: "Ubah materi" }).waitFor();
    const form = page.locator("#form-materi");
    assert.equal(await form.locator("[name=judul]").inputValue(), "Ringkasan Bab Eksponen");
    assert.equal(await form.locator("[data-tipe=FILE]").isVisible(), false, "bagian file tersembunyi untuk bacaan");
    await form.locator("[name=judul]").fill("Ringkasan Bab Eksponen & Logaritma");
    await form.locator("[name=deskripsi]").fill("aᵐ × aⁿ = aᵐ⁺ⁿ\n²log 8 = 3\n\nLatihan: https://contoh.id/latihan");
    assert.match(await form.locator("#hitung").innerText(), /^\d+ karakter$/, "tanpa batas jumlah karakter");
    // Pratinjau seperti siswa.
    await form.locator("#pratinjau").click();
    await page.locator(".modal", { hasText: "Pratinjau seperti yang dilihat siswa" }).waitFor();
    assert.match(await page.locator(".modal .pre").innerText(), /²log 8 = 3/);
    await page.locator(".modal [data-tutup]").click();
    await form.locator("#kabari").check();
    await foto(page, "materi-2-ubah-hp");
    await form.locator("#simpan").click();
    await toast(page, /Perubahan disimpan\. Siswa diberi tahu\./);
    await baris(page, "Ringkasan Bab Eksponen & Logaritma").waitFor();
    assert.match(await baris(page, "Ringkasan Bab Eksponen & Logaritma").innerText(), /Rina Kartika/);
    assert.deepEqual(page.errors, []);
    await page.close();

    // Siswa: notifikasi "Materi diperbarui" → tombol Buka materi membuka isinya langsung.
    const siswa = await halaman();
    await masuk(siswa, "ahmad", "siswa123");
    await siswa.locator("#btn-notif").click();
    const item = siswa.locator("li.notif", { hasText: "Materi diperbarui: Ringkasan Bab Eksponen & Logaritma" });
    await item.waitFor();
    await item.locator("button", { hasText: "Buka materi" }).click();
    await siswa.locator(".modal h2", { hasText: "Ringkasan Bab Eksponen & Logaritma" }).waitFor();
    assert.match(await siswa.locator(".modal .pre").innerText(), /²log 8 = 3/);
    await siswa.locator(".modal [data-tutup]").click();
    // Kartu materi memberi tanda "Diperbarui".
    assert.match(await siswa.locator(".mcard", { hasText: "Ringkasan Bab Eksponen & Logaritma" }).innerText(), /Diperbarui/);
    // Tombol Kerjakan pada daftar evaluasi siswa juga terlihat utuh di HP.
    await siswa.evaluate(() => go("evaluasi"));
    const kerjakan = siswa.locator("table.t button", { hasText: /Kerjakan|Lanjutkan|Lihat/ }).first();
    await kerjakan.waitFor();
    await terlihatUtuh(kerjakan, siswa);
    await foto(siswa, "materi-3-siswa-evaluasi-hp");
    assert.deepEqual(siswa.errors, []);
    await siswa.close();
  });

  it("perubahan belum disimpan: ditanya dulu sebelum pindah halaman atau kembali", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("materi"));
    await baris(page, "Modul Bab 1").locator("button", { hasText: "Ubah" }).click();
    const form = page.locator("#form-materi");
    await form.waitFor();
    assert.match(await form.locator(".file-kini").innerText(), /modul-bab-1\.pdf/);
    // Tanpa perubahan: Batal langsung kembali.
    await form.locator("#batal").click();
    await page.locator(".content h1", { hasText: /^Materi$/ }).waitFor();

    await baris(page, "Modul Bab 1").locator("button", { hasText: "Ubah" }).click();
    await form.waitFor();
    await form.locator("[name=judul]").fill("Modul Bab 1 — edisi baru");
    await page.evaluate(() => go("beranda"));
    const tanya = page.locator(".modal", { hasText: "Perubahan yang belum disimpan akan hilang" });
    await tanya.waitFor();
    await tanya.locator(".modal-foot button", { hasText: "Batal" }).click();
    assert.equal(await form.locator("[name=judul]").inputValue(), "Modul Bab 1 — edisi baru", "tetap di penyunting");
    // Tombol kembali (browser / HP).
    await page.goBack();
    await tanya.waitFor();
    await tanya.locator(".modal-foot button", { hasText: "Tinggalkan" }).click();
    await page.locator(".content h1", { hasText: /^Materi$/ }).waitFor();
    assert.ok(await baris(page, "Modul Bab 1 (PDF)").count(), "perubahan tidak tersimpan");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("menu Lainnya: jadikan draf, terbitkan dengan notifikasi, salin ke kelas lain", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("materi"));
    const lain = (judul) => baris(page, judul).locator("button", { hasText: "Lainnya" }).click();

    await lain("Referensi: Logaritma");
    await foto(page, "materi-4-menu-hp");
    await page.locator(".menu-aksi button", { hasText: "Jadikan draf" }).click();
    await toast(page, /dijadikan draf/);
    await baris(page, "Referensi: Logaritma").locator(".badge", { hasText: "Draf" }).waitFor();

    await lain("Referensi: Logaritma");
    await page.locator(".menu-aksi button", { hasText: "Terbitkan" }).click();
    await page.locator(".modal #kabari-terbit").waitFor();
    await page.locator(".modal-foot button", { hasText: "Terbitkan" }).click();
    await toast(page, /Materi diterbitkan\. Siswa diberi tahu\./);
    await baris(page, "Referensi: Logaritma").locator(".badge", { hasText: "Terbit" }).waitFor();

    await lain("Referensi: Logaritma");
    await page.locator(".menu-aksi button", { hasText: "Salin ke kelas lain" }).click();
    const salin = page.locator(".modal", { hasText: "Salin materi ke kelas lain" });
    await salin.waitFor();
    assert.equal(await salin.locator("input[name=kelasIds]").count(), 1, "hanya XII UTBK (kelas lain yang diampu Rina)");
    await salin.locator(".modal-foot button", { hasText: "Salin" }).click();
    await toast(page, /pilih minimal satu kelas/i);
    await salin.locator("label", { hasText: "XII UTBK Intensif" }).click();
    await salin.locator(".modal-foot button", { hasText: "Salin" }).click();
    await toast(page, /Materi disalin ke 1 kelas\. Siswa diberi tahu\./);
    await page.locator("#f-kelas").selectOption({ label: "XII UTBK Intensif" });
    await baris(page, "Referensi: Logaritma").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("perubahan saling menimpa: diberi tahu dan dapat memuat ulang", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.evaluate(() => go("materi"));
    await page.locator("#f-kelas").selectOption({ label: "X IPA 1" });
    await baris(page, "Referensi: Logaritma").locator("button", { hasText: "Ubah" }).click();
    const form = page.locator("#form-materi");
    await form.waitFor();
    // Sementara itu Dimas mengubah materi yang sama.
    const g = srv.g;
    const dimas = g.call("auth.login", null, { username: "dimas", sandi: "trainer123" }).data.token;
    const m = g.call("trainer.materi", dimas).data.find((x) => x.judul === "Referensi: Logaritma (Wikipedia)" && x.kelasNama === "X IPA 1");
    const r = g.call("trainer.materi.simpan", dimas, { id: m.id, kelasId: m.kelasId, mapel: m.mapel, judul: m.judul, tipe: m.tipe, url: m.url, deskripsi: "Diubah Dimas.", terbit: true, diubahSebelum: m.diubah });
    assert.equal(r.ok, true, r.error);

    await form.locator("[name=deskripsi]").fill("Diubah Rina.");
    await form.locator("#simpan").click();
    const bentrok = page.locator(".modal", { hasText: "Materi sudah diubah orang lain" });
    await bentrok.waitFor();
    assert.match(await bentrok.innerText(), /Dimas Prasetyo/);
    await bentrok.locator(".modal-foot button", { hasText: "Muat ulang" }).click();
    await page.waitForFunction(() => (document.querySelector("#form-materi [name=deskripsi]") || {}).value === "Diubah Dimas.");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("tambah materi baru dari halaman penyunting (desktop)", async () => {
    const page = await halaman({ width: 1280, height: 860 });
    await masuk(page, "dimas", "trainer123");
    await page.evaluate(() => go("materi"));
    await page.locator("#tambah").click();
    await page.locator(".content h1", { hasText: "Tambah materi" }).waitFor();
    const form = page.locator("#form-materi");
    await form.locator("#simpan").click();
    await toast(page, /Pilih kelas\./);
    await form.locator("[name=kelasId]").selectOption({ label: "XI IPA 2" });
    await form.locator("[name=mapel]").fill("Fisika");
    await form.locator("[name=judul]").fill("Video Hukum Newton");
    await form.locator("label", { hasText: "Tautan / Video" }).click();
    await form.locator("[name=url]").fill("https://youtu.be/abcdefgh");
    assert.match(await form.locator("#info-tautan").innerText(), /Video YouTube/);
    assert.equal(await form.locator("#kabari").isChecked(), true, "materi baru: kabari tercentang");
    assert.equal(await form.locator("#simpan").innerText(), "Simpan & terbitkan");
    await foto(page, "materi-5-tambah-desktop");
    await form.locator("#simpan").click();
    await toast(page, /Materi ditambahkan\. Siswa diberi tahu\./);
    await baris(page, "Video Hukum Newton").waitFor();
    // Pratinjau dari daftar punya tombol Ubah.
    await baris(page, "Video Hukum Newton").locator("button", { hasText: "Lihat" }).click();
    await page.locator(".modal-foot button", { hasText: "Ubah materi" }).click();
    await page.locator(".content h1", { hasText: "Ubah materi" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
