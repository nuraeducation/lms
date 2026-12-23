/**
 * Tampilan GitHub Pages selalu versi terbaru, sedangkan server Apps Script baru berubah setelah admin menempel
 * kode baru DAN menerapkan versi baru. Uji: server lama (1.7.0, hanya mengenal soal PG & esai) → staf melihat
 * peringatan beserta langkah pembaruan; soal isian/PG kompleks/benar-salah tidak dikirim diam-diam dan galat
 * "tipe tidak valid" diganti penjelasan yang dapat ditindaklanjuti.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

describe("Server Apps Script belum diperbarui (E2E)", () => {
  let srv;
  let browser;
  let asli;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
    // Tiru server 1.7.0: versi lama & hanya tipe PG/ESAI.
    asli = { versi: srv.g.ctx.APP.VERSI, tipeSoal: srv.g.ctx.tipeSoal_ };
    srv.g.ctx.APP.VERSI = "1.7.0";
    srv.g.ctx.tipeSoal_ = (v, label) => (["PG", "ESAI"].includes(v) ? v : srv.g.ctx.gagal_(label + ": tipe tidak valid."));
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
  }

  it("admin melihat peringatan versi server beserta cara memperbaruinya", async () => {
    const page = await halaman();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await masuk(page, "admin", "admin123");
    const banner = page.locator("#banner-server");
    await banner.waitFor();
    const teks = await banner.innerText();
    assert.match(teks, /Server LMS masih versi 1\.7\.0, tampilan sudah versi \d+\.\d+\.\d+/);
    assert.match(teks, /Isian singkat, PG kompleks, dan Benar\/Salah/);
    assert.doesNotMatch(teks, /notifikasi;|menu Ubah materi/, "fitur yang sudah didukung server tidak disebut");
    await banner.locator("[data-cara-server]").click();
    const m = page.locator(".modal", { hasText: "Server LMS perlu diperbarui" });
    await m.waitFor();
    // Cara lewat HP tampil lebih dulu: perintah pengaturan awal disalin dengan satu ketukan, sama dengan di README.
    assert.match(await m.innerText(), /Dari HP[\s\S]*Google Cloud Shell/);
    await m.locator("button", { hasText: "Salin perintah" }).click();
    const perintah = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(perintah, /git clone .*nuraeducation\/lms.* && bash .*\/google-apps-script\/pasang\.sh$/);
    assert.ok(fs.readFileSync(new URL("../README.md", import.meta.url), "utf8").includes(perintah), "perintah sama dengan README");
    assert.match(await m.locator("a", { hasText: "Buka Google Cloud Shell" }).getAttribute("href"), /^https:\/\/shell\.cloud\.google\.com\//);
    assert.doesNotMatch(await m.innerText(), /Kelola penerapan/, "cara manual dilipat");
    await m.locator("summary", { hasText: "Cara manual" }).click();
    assert.match(await m.innerText(), /google-apps-script\/dist[\s\S]*Kelola penerapan[\s\S]*Versi baru/);
    await m.locator("button", { hasText: "Mengerti" }).click();
    // Peringatan tetap ada saat berpindah halaman.
    await page.locator(".nav a", { hasText: "Evaluasi" }).click();
    await page.locator("#banner-server").waitFor();
    assert.deepEqual(page.errors, []);
    // Tampilan GitHub Pages: alamat server & akhiran ID penerapan ditampilkan agar penerapan yang benar yang diperbarui.
    const isi = await page.evaluate(() => {
      window.MODE_GAS = false;
      window.ALAMAT_API = "https://script.google.com/macros/s/AKfycbxContohIdPenerapan_Q9wXyZ12/exec";
      infoServerLama("");
      document.querySelectorAll(".modal details").forEach((d) => (d.open = true));
      return document.querySelectorAll(".modal")[document.querySelectorAll(".modal").length - 1].innerText;
    });
    assert.match(isi, /versi 1\.7\.0[\s\S]*versi \d+\.\d+\.\d+/);
    assert.match(isi, /ID penerapan-nya berakhiran …Q9wXyZ12/);
    assert.match(isi, /AKfycbxContohIdPenerapan_Q9wXyZ12\/exec/);
    assert.match(isi, /Jangan memilih Penerapan baru/);
    assert.match(isi, /pages\/alamat-server\.txt[\s\S]*NURA_API_URL[\s\S]*Terbitkan Nura LMS ke GitHub Pages/);
    await page.close();
  });

  it("trainer: soal isian tidak dikirim ke server lama; galat tipe soal diganti penjelasan", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    assert.match(await page.locator("#banner-server").innerText(), /Minta admin \(pengelola Apps Script\) memperbarui server/);
    await page.evaluate(() => go("evaluasi"));
    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Kuis campuran");
    await page.locator("#form-ev .seg label", { hasText: "Kuis" }).first().click();
    await page.click("#add-isian");
    await page.locator("#daftar-soal .q [data-f=pertanyaan]").first().fill("Ibu kota Jepang adalah …");
    await page.fill("#daftar-soal [data-isian]", "Tokyo");
    const sebelum = srv.g.ctx.dbSemua_("Evaluasi").length;
    await page.click("#form-atur button[type=submit]");
    const m = page.locator(".modal", { hasText: "Server LMS perlu diperbarui" });
    await m.waitFor();
    assert.match(await m.innerText(), /versi 1\.7\.0[\s\S]*Isian singkat[\s\S]*belum disimpan dan tetap ada di halaman ini/);
    assert.equal(srv.g.ctx.dbSemua_("Evaluasi").length, sebelum, "tidak ada evaluasi setengah jadi di server");
    await m.locator("button", { hasText: "Mengerti" }).click();
    assert.equal(await page.locator("#daftar-soal .q [data-f=pertanyaan]").first().inputValue(), "Ibu kota Jepang adalah …", "soal tidak hilang");
    // Jalur lain yang tetap sampai ke server lama: pesannya bukan lagi sekadar "tipe tidak valid".
    const kelasId = (await page.evaluate(() => rpc("trainer.kelas"))).find((k) => k.nama === "X IPA 1").id;
    const pesan = await page.evaluate((kelasId) => rpc("trainer.evaluasi.simpan", { kelasId, judul: "x", tipe: "KUIS", soal: [{ tipe: "ISIAN", pertanyaan: "?", kunciJamak: ["a"] }] }).then(() => "", (e) => e.kode + " " + e.message), kelasId);
    assert.match(pesan, /^VERSI Soal 1: server LMS \(versi 1\.7\.0\) belum mengenal tipe soal Isian singkat/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("server 1.10.2: LMS normal tanpa peringatan di beranda; status & cara memperbarui ada di Pengaturan", async () => {
    srv.g.ctx.APP.VERSI = "1.10.2";
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    assert.equal(await page.locator("#banner-server").count(), 0);
    await page.evaluate(() => go("pengaturan"));
    const kartu = page.locator("#kartu-versi");
    await kartu.waitFor();
    assert.match(await kartu.innerText(), /Server LMS: 1\.10\.2[\s\S]*LMS berjalan normal\. Yang belum tersedia sampai server diperbarui: notifikasi push/);
    await kartu.locator("button", { hasText: "Cara memperbarui server" }).click();
    await page.locator(".modal", { hasText: "Server LMS perlu diperbarui" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
    srv.g.ctx.APP.VERSI = "1.7.0";
  });

  it("server 1.13.2: soal Ya/Tidak tetap dapat disimpan sebagai Benar/Salah, dengan keterangan artinya di pertanyaan", async () => {
    srv.g.ctx.APP.VERSI = "1.13.2";
    srv.g.ctx.tipeSoal_ = asli.tipeSoal;
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    assert.match((await page.evaluate(() => fiturMenungguServer())).join(), /pilihan selain Benar\/Salah/);
    await page.evaluate(() => go("evaluasi-edit", { cbt: 1 }));
    await page.click("#tempel");
    await page.fill("#teks-tempel", "1. Apakah benda berikut menghantarkan listrik?\n- Tembaga [Ya]\n- Karet [Tidak]\n- Air garam [Ya]");
    await page.locator(".modal-foot .btn", { hasText: "Tambahkan" }).click();
    const q = page.locator("#daftar-soal > .q").first();
    assert.equal(await q.locator("[data-f=pertanyaan]").inputValue(), "Apakah benda berikut menghantarkan listrik?\n(Benar = Ya, Salah = Tidak)");
    assert.equal(await q.locator("[data-label-bs]").count(), 0, "pengaturan yang belum dikenal server tidak ditawarkan");
    assert.deepEqual(await q.locator(".seg-bs input:checked + span").allInnerTexts(), ["Benar", "Salah", "Benar"]);
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Uji server 1.13");
    await page.click("#form-atur button[type=submit]");
    await page.locator(".toast", { hasText: "Evaluasi disimpan" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("setelah server diperbarui, peringatan hilang dan soal isian tersimpan", async () => {
    srv.g.ctx.APP.VERSI = asli.versi;
    srv.g.ctx.tipeSoal_ = asli.tipeSoal;
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    assert.equal(await page.locator("#banner-server").count(), 0);
    assert.equal(await page.evaluate(() => fiturMenungguServer().length), 0);
    await page.evaluate(() => go("evaluasi"));
    await page.click("#baru");
    await page.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await page.fill("#form-ev [name=judul]", "Kuis semua bentuk soal");
    await page.locator("#form-ev .seg label", { hasText: "Kuis" }).first().click();
    await page.click("#add-isian");
    await page.locator("#daftar-soal .q [data-f=pertanyaan]").first().fill("Ibu kota Jepang adalah …");
    await page.fill("#daftar-soal [data-isian]", "Tokyo | tokyo");
    await page.click("#add-esai");
    await page.locator("#daftar-soal .q [data-f=pertanyaan]").nth(1).fill("Jelaskan proses fotosintesis!");
    await page.click("#form-atur button[type=submit]");
    await page.locator(".toast", { hasText: "Evaluasi disimpan" }).waitFor();
    const ev = srv.g.ctx.dbSemua_("Evaluasi").find((e) => e.judul === "Kuis semua bentuk soal");
    const tipe = [...srv.g.ctx.dbFilter_("Soal", (q) => q.evaluasiId === ev.id).map((q) => q.tipe)];
    assert.deepEqual(tipe, ["ISIAN", "ESAI"]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
