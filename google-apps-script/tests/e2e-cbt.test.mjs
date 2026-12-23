/**
 * Uji end-to-end Ujian CBT: trainer menyusun ujian (tempel soal semua tipe, bagian & ambang batas, token),
 * siswa mengerjakan di layar HP (token, satu soal per layar, ragu-ragu, panel nomor, pelanggaran → terkunci),
 * pengawas memantau & membuka kunci, nilai disembunyikan lalu diumumkan.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

describe("Ujian CBT (E2E)", () => {
  let srv;
  let browser;
  let tp; // trainer (desktop)
  let sp; // siswa (HP)
  let evId = "";
  let token = "";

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
  async function tinggalkanHalaman(page, ms) {
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(ms);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  it("trainer menyusun ujian CBT: tempel semua tipe soal, bagian & ambang batas, token", async () => {
    tp = await halaman({ width: 1366, height: 900 });
    await masuk(tp, "rina", "trainer123");
    await tp.locator(".nav a", { hasText: "Evaluasi" }).click();
    await tp.click("#baru-cbt");
    await tp.waitForSelector("#form-ev");
    assert.equal(await tp.locator("#form-ev [name=tipe][value=CBT]").isChecked(), true, "tombol Ujian CBT langsung memilih jenis CBT");
    assert.equal(await tp.locator("fieldset.atur-cbt").isVisible(), true);
    await tp.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await tp.fill("#form-ev [name=judul]", "Try Out SKD");

    await tp.click("#tempel");
    const contoh = await tp.evaluate(() => CONTOH_TEMPEL_SOAL);
    await tp.fill("#teks-tempel", contoh);
    await tombolModal(tp, "Tambahkan");
    await toast(tp, /6 soal ditambahkan dan 3 bagian baru/);
    const tipe = await tp.locator("#daftar-soal [data-tipe]").evaluateAll((s) => s.map((x) => x.value));
    assert.deepEqual(tipe, ["PG", "PGK", "BS", "ISIAN", "PG", "ESAI"]);
    assert.equal(await tp.locator("#daftar-soal .q").nth(0).locator("[data-kunci='1']").isChecked(), true);
    assert.equal(await tp.locator("#daftar-soal .q").nth(1).locator("[data-kunci-jamak='0']").isChecked(), true);
    assert.equal(await tp.locator("#daftar-soal .q").nth(1).locator("[data-kunci-jamak='2']").isChecked(), true);
    assert.equal(await tp.locator("#daftar-soal .q").nth(3).locator("[data-isian]").inputValue(), "300 | tiga ratus");
    assert.equal(await tp.locator("#daftar-soal .q").nth(4).locator("[data-poin='2']").inputValue(), "5", "poin TKP terbaca dari [5]");
    assert.deepEqual(await tp.locator("tr[data-b] [data-bf=nama]").evaluateAll((s) => s.map((x) => x.value)), ["TWK", "TIU", "TKP"]);

    await tp.locator("tr[data-b]").nth(0).locator("[data-bf=ambang]").fill("1");
    await tp.locator("tr[data-b]").nth(2).locator("[data-bf=ambang]").fill("4");
    await tp.click("#acak-token");
    token = await tp.inputValue("#form-atur [name=token]");
    assert.match(token, /^[A-Z0-9]{6}$/);
    await tp.fill("#form-atur [name=durasiMenit]", "60");
    await tp.fill("#form-atur [name=maksPelanggaran]", "2");
    await tp.check("#form-atur [name=sembunyikanNilai]");
    await tp.check("#form-atur [name=tampilkanKunci]");
    await tp.check("#form-atur [name=terbit]");
    await foto(tp, "cbt-01-editor");
    await tp.click("#form-atur button[type=submit]");
    await toast(tp, "Evaluasi disimpan");
    await tp.locator("#ke-pantau").waitFor();
    evId = await tp.evaluate(() => S.route.params.id);
    assert.ok(evId);
    // Dimuat ulang dari server: tipe, kunci, poin, bagian tetap.
    assert.deepEqual(await tp.locator("#daftar-soal [data-tipe]").evaluateAll((s) => s.map((x) => x.value)), ["PG", "PGK", "BS", "ISIAN", "PG", "ESAI"]);
    assert.equal(await tp.locator("#daftar-soal .q").nth(2).locator("[data-bs='1'][value='0']").isChecked(), true, "pernyataan 2 = Salah");
    assert.equal(await tp.inputValue("#form-atur [name=token]"), token);
    assert.deepEqual(tp.errors, []);
  });

  it("siswa mengerjakan di HP: token, satu soal per layar, ragu-ragu, pelanggaran → terkunci → dibuka pengawas", async () => {
    sp = await halaman({ width: 390, height: 844 });
    await masuk(sp, "ahmad", "siswa123");
    await sp.evaluate((id) => go("evaluasi-detail", { id }), evId);
    await sp.locator("#form-mulai-cbt").waitFor();
    await foto(sp, "cbt-02-persiapan");
    await sp.fill("#form-mulai-cbt [name=token]", "SALAH1");
    await sp.check("#form-mulai-cbt [name=setuju]");
    await sp.click("#form-mulai-cbt button[type=submit]");
    await toast(sp, /Token salah/);
    await sp.fill("#form-mulai-cbt [name=token]", token.toLowerCase());
    await sp.click("#form-mulai-cbt button[type=submit]");
    await sp.locator(".cbt").waitFor();
    assert.equal(await sp.evaluate(() => document.body.classList.contains("mode-ujian")), true, "menu aplikasi disembunyikan saat ujian");

    const jawab = {
      Pancasila: async () => sp.locator(".cbt-jawab .opt", { hasText: "18 Agustus" }).click(),
      prima: async () => {
        await sp.locator(".cbt-jawab .opt", { hasText: /^\s*[A-D]\s*2\s*$/ }).click();
        await sp.locator(".cbt-jawab .opt", { hasText: /^\s*[A-D]\s*5\s*$/ }).click();
      },
      "benar atau salah": async () => {
        const baris = sp.locator(".cbt-jawab .bs-baris");
        await baris.nth(0).locator(".benar").click();
        await baris.nth(1).locator(".salah").click();
        assert.deepEqual(await baris.locator("input:checked").evaluateAll((x) => x.map((y) => y.value)), ["true", "false"]);
      },
      "1.200": async () => sp.locator(".cbt-jawab input").fill("300"),
      "Rekan kerja": async () => sp.locator(".cbt-jawab .opt", { hasText: "Menawarkan bantuan" }).click(),
      logaritma: async () => sp.locator(".cbt-jawab textarea").fill("Logaritma adalah invers dari perpangkatan."),
    };
    const ukuranAwal = await sp.locator(".cbt").getAttribute("data-ukuran");
    for (let i = 0; i < 6; i++) {
      const tanya = await sp.locator(".cbt-tanya").innerText();
      const kunci = Object.keys(jawab).find((k) => tanya.includes(k));
      assert.ok(kunci, "soal dikenali: " + tanya);
      await jawab[kunci]();
      if (kunci === "Pancasila") await sp.click("#cbt-ragu");
      if (i === 2) await foto(sp, "cbt-03-soal-bs");
      if (i < 5) await sp.click("#cbt-berikut");
    }
    assert.equal(await sp.locator(".cbt").getAttribute("data-ukuran"), ukuranAwal, "mengklik jawaban tidak mengubah ukuran huruf");

    // Panel nomor soal (laci di HP): semua terjawab, satu ragu-ragu.
    await sp.click("#cbt-buka-daftar");
    await sp.locator("#cbt-panel.buka").waitFor();
    assert.match(await sp.locator(".cbt-ringkas").innerText(), /6 dari 6 terjawab · 1 ragu-ragu/);
    assert.equal(await sp.locator(".cbt-nomor.ragu").count(), 1);
    await foto(sp, "cbt-04-panel");
    await sp.locator("[data-tutup-panel]").click();

    // Keluar halaman 2× → terkunci (batas 2).
    for (let k = 1; k <= 2; k++) {
      await tinggalkanHalaman(sp, 1100);
      await sp.locator(".modal h2", { hasText: "meninggalkan halaman ujian" }).waitFor();
      assert.match(await sp.locator(".modal-body").innerText(), new RegExp("pelanggaran ke-" + k));
      await tombolModal(sp, "Saya mengerti");
    }
    await sp.locator("#cbt-kunci").waitFor({ timeout: 15000 });
    await foto(sp, "cbt-05-terkunci");

    // Pengawas melihat peserta terkunci lalu membuka kuncinya.
    await tp.click("#ke-pantau");
    await tp.locator("#pantau-tabel table").waitFor();
    const baris = tp.locator("tr.pantau-baris", { hasText: "Ahmad Fauzi" });
    await baris.locator("[data-aksi=BUKA_KUNCI]").waitFor();
    assert.match(await tp.locator("#pantau-token").innerText(), new RegExp(token));
    assert.match(await baris.innerText(), /6\/6/);
    assert.equal(await tp.locator("tr.pantau-baris.kunci").count(), 1);
    await foto(tp, "cbt-06-pantau");
    await baris.locator("[data-aksi=BUKA_KUNCI]").click();
    await toast(tp, /Kunci ujian Ahmad Fauzi dibuka/);
    await baris.locator("[data-aksi=TAMBAH_WAKTU]").click();
    await tombolModal(tp, "Tambah");
    await toast(tp, /ditambah 5 menit/);

    await sp.click("#cbt-cek");
    await sp.locator("#cbt-kunci").waitFor({ state: "detached", timeout: 15000 });
    await toast(sp, /Kunci ujian telah dibuka/);
    assert.deepEqual(sp.errors, []);
  });

  it("siswa menyelesaikan ujian; nilai disembunyikan sampai trainer mengumumkannya", async () => {
    await sp.click("#cbt-berikut"); // soal terakhir → konfirmasi selesai
    await sp.locator(".modal h2", { hasText: "Selesai ujian?" }).waitFor();
    assert.match(await sp.locator(".modal .cbt-rekap").innerText(), /Terjawab\s*6/);
    await tombolModal(sp, "Ya, selesai");
    await toast(sp, /Centang pernyataan/);
    await sp.check(".modal #yakin");
    await tombolModal(sp, "Ya, selesai");
    await toast(sp, /Ujian selesai/);
    await sp.locator(".alert", { hasText: "Menunggu penilaian trainer" }).waitFor();
    assert.equal(await sp.evaluate(() => document.body.classList.contains("mode-ujian")), false);
    assert.equal(await sp.locator(".card-head h2", { hasText: "Skor" }).count(), 0, "skor belum tampil sebelum nilai diumumkan");
    assert.equal(await sp.locator(".badge", { hasText: /^Kunci$/ }).count(), 0, "kunci belum tampil sebelum nilai diumumkan");

    // Trainer: hasil per bagian, pelanggaran, nilai esai, umumkan.
    await tp.click("#ke-hasil");
    await tp.locator("#umumkan").waitFor();
    const row = tp.locator("tr", { hasText: "Ahmad Fauzi" });
    assert.match(await row.innerText(), /2×/, "jumlah pelanggaran tampil");
    assert.match(await tp.locator("table thead").first().innerText(), /TWK[\s\S]*TIU[\s\S]*TKP/);
    await row.locator("[data-nilai]").click();
    await tp.locator(".modal [data-esai]").waitFor();
    assert.equal(await tp.locator(".modal .bs-tabel").count(), 1, "jawaban Benar/Salah tampil sebagai tabel");
    await tp.locator(".modal [data-esai]").fill("4");
    await tombolModal(tp, "Simpan nilai");
    await toast(tp, /Nilai disimpan/);
    await foto(tp, "cbt-07-hasil");
    await tp.click("#umumkan");
    await tombolModal(tp, "Umumkan");
    await toast(tp, /Nilai diumumkan dan siswa dikabari/);
    await tp.locator("#sembunyikan").waitFor();

    // Siswa: notifikasi → hasil lengkap dengan skor per bagian & ambang batas.
    await sp.evaluate(() => go("notifikasi"));
    await sp.locator(".notif", { hasText: "Nilai diumumkan: Try Out SKD" }).waitFor();
    await sp.locator(".notif", { hasText: "Nilai diumumkan" }).locator("[data-tautan]").click();
    await sp.locator("text=Nilai Anda").waitFor();
    const isi = await sp.locator(".content").innerText();
    assert.match(isi, /TWK[\s\S]*TIU[\s\S]*TKP/);
    assert.match(isi, /memenuhi ambang batas semua bagian/);
    await foto(sp, "cbt-08-hasil-siswa");
    assert.deepEqual(sp.errors, []);
    assert.deepEqual(tp.errors, []);
  });
});
