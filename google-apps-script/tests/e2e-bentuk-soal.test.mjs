/**
 * Uji end-to-end bentuk soal (v1.14): satu file Word berisi pilihan ganda, PG kompleks, Benar/Salah, Ya/Tidak, Sesuai/Tidak sesuai,
 * isian singkat, dan esai. Trainer memeriksa ringkasannya, mengganti bentuk soal, lalu siswa mengerjakannya di HP dan hasilnya dinilai.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startDevServer } from "./dev-server.mjs";
import { buatDocx } from "./docx-tulis.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const NASKAH = [
  { gaya: "Title", runs: ["Try Out Tes Kemampuan Akademik"] }, "Mata Pelajaran: IPA", "Waktu: 60 menit",
  "A. PILIHAN GANDA", "1. Satuan gaya dalam SI adalah ....", "A. joule", "B. newton", "C. watt", "D. pascal", "2. Lambang unsur besi adalah ....", "A. Be", "B. B", "C. Fe", "D. F",
  "B. PILIHAN GANDA KOMPLEKS", "3. Manakah yang termasuk mamalia?", "☐ paus", "☐ hiu", "☐ kelelawar", "☐ penguin",
  "C. BENAR/SALAH", "4. Tentukan benar atau salah setiap pernyataan berikut!", { tabel: [["Pernyataan", "Benar", "Salah"], ["Matahari terbit di timur.", "", ""], ["Bulan memancarkan cahayanya sendiri.", "", ""]] },
  "5. Apakah benda berikut dapat menghantarkan listrik?", { tabel: [["Benda", "Ya", "Tidak"], ["Tembaga", "", ""], ["Karet", "", ""], ["Air garam", "", ""]] },
  "6. Tentukan kesesuaian simpulan berikut dengan isi teks!", { tabel: [["Simpulan", "Sesuai", "Tidak Sesuai"], ["Suhu naik setiap jam.", "", ""], ["Suhu tertinggi terjadi pada pukul 14.00.", "", ""]] },
  "D. ISIAN SINGKAT", "7. Rumus kimia air adalah ....", "8. Ibu kota Jepang adalah .... dan ibu kota Korea Selatan adalah ....",
  "E. URAIAN", "9. Jelaskan perbedaan mitosis dan meiosis!",
  "KUNCI JAWABAN", "1. B", "2. C", "3. A, C", "4. B, S", "5. Ya, Tidak, Ya", "6. S, TS", { runs: ["7. H", { t: "2", sub: true }, "O"] }, "8. Tokyo; Seoul", "9. Mitosis menghasilkan dua sel anak yang identik.",
];

describe("Bentuk soal: dibaca, disesuaikan, dikerjakan, dinilai (E2E)", () => {
  let srv;
  let browser;
  let tp;
  let evId = "";
  const kartu = (n) => tp.locator("#daftar-soal > .q").nth(n - 1);
  const nilai = (loc) => loc.evaluateAll((x) => x.map((y) => y.value));
  /** Isi satu kartu: [bentuk, kunci]; kunci = huruf tercentang, tulisan pilihan tiap pernyataan, atau isian. */
  const isiKartu = (n) =>
    kartu(n).evaluate((q) => {
      const pilih = [...q.querySelectorAll(".tanda-kunci")].map((x, i) => (x.checked ? "ABCDEFGH"[i] : "")).join("");
      const bs = [...q.querySelectorAll(".seg-bs")].map((s) => s.querySelector("input:checked")?.nextElementSibling.textContent || "?");
      const isian = q.querySelector("[data-isian]");
      return [q.querySelector("[data-tipe]").value, isian ? isian.value : bs.length ? bs.join(",") : pilih];
    });

  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
    tp = await halaman({ width: 1280, height: 900 });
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
    await page.goto(srv.url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a").first().waitFor({ state: "attached" });
  }
  const simpan = async () => {
    await tp.waitForFunction(() => !/menyimpan/.test(document.querySelector("#kartu-soal").innerText));
    await tp.click("#form-atur button[type=submit]");
    await tp.locator(".toast", { hasText: "Evaluasi disimpan" }).last().waitFor();
    await tp.waitForFunction(() => S.route.params.id);
    evId = await tp.evaluate(() => S.route.params.id);
    return srv.g.call("trainer.evaluasi.detail", await tp.evaluate(() => S.token), { id: evId }).data;
  };

  it("ringkasan impor mengelompokkan nomor per bentuk soal; tiap kartu memakai bentuk dan kuncinya", async () => {
    await tp.evaluate(() => go("evaluasi"));
    await tp.waitForSelector("#kartu-otomatis");
    await tp.setInputFiles("#file-cbt", { name: "tryout-tka.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: buatDocx(NASKAH) });
    await tp.waitForSelector(".impor-hasil");
    assert.match(await tp.innerText("#hasil-impor"), /9 soal terbaca[\s\S]*Bentuk soal yang dikenali/);
    const bentuk = async () => (await tp.locator("[data-daftar-bentuk] li").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
    assert.deepEqual(await bentuk(), ["Pilihan ganda (2) 1–2", "Pilihan ganda kompleks (1) 3", "Benar/Salah (3) 4–6", "Isian singkat (2) 7–8", "Esai (1) 9"]);
    assert.equal(await tp.locator("#daftar-soal .perlu-cek").count(), 0, "semua kuncinya terbaca");
    const harap = [["PG", "B"], ["PG", "C"], ["PGK", "AC"], ["BS", "Benar,Salah"], ["BS", "Ya,Tidak,Ya"], ["BS", "Sesuai,Tidak sesuai"], ["ISIAN", "H₂O"], ["ISIAN", "Tokyo, Seoul"], ["ESAI", ""]];
    for (const [i, x] of harap.entries()) assert.deepEqual(await isiKartu(i + 1), x, "soal " + (i + 1));

    await tp.locator("[data-daftar-bentuk] [data-ke-soal='6']").click();
    await tp.waitForFunction(() => { const r = document.querySelectorAll("#daftar-soal > .q")[6].getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });

    await tp.click(".impor-hasil [data-bantuan-bentuk]");
    await tp.locator(".modal h2", { hasText: "Cara menulis tiap bentuk soal" }).waitFor();
    assert.deepEqual(await tp.locator(".modal .contoh-bentuk b, .modal .contoh-bentuk h3").allInnerTexts(), ["Pilihan ganda", "Pilihan ganda kompleks", "Benar/Salah", "Isian singkat", "Esai"]);
    await tp.locator(".modal [data-tutup]").first().click();
    await tp.waitForSelector(".modal", { state: "detached" });

    // Bentuk diganti: isi dan kuncinya ikut, ringkasannya berubah.
    await kartu(3).locator("[data-tipe]").selectOption("BS");
    assert.deepEqual(await isiKartu(3), ["BS", "Benar,Salah,Benar,Salah"], "pilihan benar menjadi pernyataan benar");
    assert.deepEqual(await nilai(kartu(3).locator("[data-opsi]")), ["paus", "hiu", "kelelawar", "penguin"]);
    assert.deepEqual(await bentuk(), ["Pilihan ganda (2) 1–2", "Benar/Salah (4) 3–6", "Isian singkat (2) 7–8", "Esai (1) 9"]);
    await kartu(3).locator("[data-tipe]").selectOption("PGK");
    assert.deepEqual(await isiKartu(3), ["PGK", "AC"]);
    await kartu(2).locator("[data-tipe]").selectOption("ISIAN");
    assert.deepEqual(await isiKartu(2), ["ISIAN", "Fe"], "jawaban benarnya menjadi kunci isian");
    await kartu(2).locator("[data-tipe]").selectOption("PG");
    assert.deepEqual(await isiKartu(2), ["PG", "C"], "isian \"Fe\" cocok dengan pilihan C");
    await kartu(2).locator("[data-tipe]").selectOption("ISIAN");
    await kartu(2).locator("[data-isian]").fill("besi");
    await kartu(2).locator("[data-tipe]").selectOption("PG");
    assert.deepEqual(await isiKartu(2), ["PG", ""], "tidak cocok dengan pilihan mana pun: kunci tidak ditebak");
    assert.deepEqual(await nilai(kartu(2).locator("[data-opsi]")), ["Be", "B", "Fe", "F"]);
    assert.match(await kartu(2).innerText(), /kunci jawaban belum/);

    // Baris pilihan yang masih menyatu dengan pertanyaan ikut dipindahkan, dan kembali bila bentuknya dikembalikan.
    const tanya = kartu(7).locator("[data-f=pertanyaan]");
    const semula = await tanya.inputValue();
    await tanya.fill(semula + "\nCO₂\nH₂O\nO₂");
    await kartu(7).locator("[data-tipe]").selectOption("PG");
    assert.deepEqual(await isiKartu(7), ["PG", "B"]);
    assert.deepEqual(await nilai(kartu(7).locator("[data-opsi]")), ["CO₂", "H₂O", "O₂"]);
    assert.equal(await tanya.inputValue(), semula);
    await kartu(7).locator("[data-tipe]").selectOption("ISIAN");
    assert.deepEqual(await isiKartu(7), ["ISIAN", "H₂O"]);
    assert.equal(await tanya.inputValue(), semula + "\nCO₂\nH₂O\nO₂");
    await tanya.fill(semula);
    assert.deepEqual(tp.errors, []);
  });

  it("tulisan pilihan pernyataan dapat diganti atau ditulis sendiri, dan tampilan siswa mengikutinya", async () => {
    const label = kartu(6).locator("[data-label-bs]");
    const segmen = () => kartu(6).locator(".seg-bs").first().locator("span").allInnerTexts();
    assert.equal(await label.evaluate((x) => x.selectedOptions[0].textContent), "Sesuai / Tidak sesuai");
    // Soal yang belum lengkap ditolak saat disimpan, dengan nomor soalnya.
    await tp.selectOption("#form-ev [name=kelasId]", { label: "X IPA 1" });
    await tp.click("#form-atur button[type=submit]");
    await tp.locator(".toast", { hasText: "Soal 2: pilih jawaban yang benar" }).waitFor();
    await kartu(2).locator("[data-kunci='2']").check();
    assert.equal(await tp.locator("#daftar-soal .perlu-cek").count(), 0);

    await label.selectOption({ label: "Tulis sendiri…" });
    await kartu(6).locator("[data-label-isi='0']").fill("Mungkin");
    await tp.click("#form-atur button[type=submit]");
    await tp.locator(".toast", { hasText: "Soal 6: isi kedua tulisan pilihan pernyataannya" }).waitFor();
    await kartu(6).locator("[data-label-isi='1']").fill("Mustahil");
    assert.deepEqual(await segmen(), ["Mungkin", "Mustahil"]);
    assert.deepEqual(await isiKartu(6), ["BS", "Mungkin,Mustahil"], "kuncinya tetap");

    await tp.click("#tampilan-siswa");
    await tp.waitForSelector(".pratinjau-ujian .cbt-no");
    await tp.locator(".pratinjau-ujian [data-ke='5']").click();
    await tp.waitForFunction(() => /^Soal No\. 6/.test(document.querySelector(".pratinjau-ujian .cbt-no").innerText));
    assert.match(await tp.innerText(".pratinjau-ujian .cbt-jawab"), /Tentukan Mungkin atau Mustahil untuk setiap pernyataan/);
    assert.deepEqual(await tp.locator(".pratinjau-ujian .bs-tombol").first().locator("span").allInnerTexts(), ["Mungkin", "Mustahil"]);
    await tp.click("[data-keluar]");
    await tp.waitForSelector(".pratinjau-ujian", { state: "detached" });
    assert.deepEqual(tp.errors, []);
  });

  it("siswa di HP: tiap bentuk punya cara menjawabnya; isian longgar; hasil & pembahasan memakai tulisan yang sama", async () => {
    await tp.check("#form-atur [name=tampilkanKunci]");
    await tp.check("#form-atur [name=terbit]");
    await tp.uncheck("[name=acakOpsi]");
    await tp.uncheck("#form-atur [name=acakSoal]");
    const d = await simpan();
    assert.deepEqual(d.soal.map((q) => [q.tipe, q.labelBs || null]), [["PG", null], ["PG", null], ["PGK", null], ["BS", null], ["BS", ["Ya", "Tidak"]], ["BS", ["Mungkin", "Mustahil"]], ["ISIAN", null], ["ISIAN", null], ["ESAI", null]]);

    const hp = await halaman({ width: 360, height: 760 }, { isMobile: true, hasTouch: true });
    await masuk(hp, "ahmad", "siswa123");
    await hp.evaluate(() => go("evaluasi"));
    await hp.locator("tr", { hasText: "Try Out Tes Kemampuan Akademik" }).locator(".btn").first().click();
    await hp.check("#form-mulai-cbt [name=setuju]");
    await hp.click("#form-mulai-cbt button[type=submit]");
    await hp.waitForSelector(".cbt-no");
    const bs = async (...pilih) => { for (const [i, k] of pilih.entries()) await hp.locator(".cbt-jawab .bs-baris").nth(i).locator("label").nth(k).click(); };
    const jawab = [
      () => hp.locator(".cbt-jawab .opt").nth(1).click(),
      () => hp.locator(".cbt-jawab .opt").nth(2).click(),
      async () => { await hp.locator(".cbt-jawab .opt").nth(0).click(); await hp.locator(".cbt-jawab .opt").nth(2).click(); },
      () => bs(0, 1),
      () => bs(0, 1, 0),
      () => bs(1, 1), // pernyataan pertama keliru
      () => hp.locator(".cbt-jawab input").fill("h₂o"),
      () => hp.locator(".cbt-jawab input").fill("tokyo dan seoul"),
      () => hp.locator(".cbt-jawab textarea").fill("Mitosis menghasilkan 2 sel, meiosis 4 sel."),
    ];
    const lencana = [];
    for (const [i, isi] of jawab.entries()) {
      if (i) {
        await hp.click("#cbt-berikut");
        await hp.waitForFunction((n) => document.querySelector(".cbt-no").innerText.startsWith("Soal No. " + n), i + 1);
      }
      lencana.push((await hp.locator(".cbt-soal-head .badge").allInnerTexts()).join(" · "));
      await isi();
      assert.ok((await hp.evaluate(() => document.documentElement.scrollWidth)) <= 360, "soal " + (i + 1) + " tidak melebar");
    }
    assert.deepEqual(lencana, ["Pilihan Ganda", "Pilihan Ganda", "Pilihan Ganda Kompleks", "Benar/Salah", "Benar/Salah · Ya/Tidak", "Benar/Salah · Mungkin/Mustahil", "Isian Singkat", "Isian Singkat", "Uraian · Esai"], "nama bentuk tidak ditulis dua kali");
    await hp.click("#cbt-berikut");
    await hp.locator(".modal h2", { hasText: "Selesai ujian?" }).waitFor();
    await hp.locator(".modal input[type=checkbox]").check();
    await hp.locator(".modal-foot .btn").last().click();
    await hp.waitForSelector(".rekap-jawaban");
    assert.match((await hp.innerText(".rekap-jawaban")).replace(/\s+/g, " "), /7 Benar 1 Salah 0 Kosong/);
    const bahas = await hp.locator(".q").evaluateAll((x) => x.map((y) => y.innerText.replace(/\s+/g, " ")));
    assert.match(bahas[4], /Tembaga Ya Ya Karet Tidak Tidak Air garam Ya Ya/, "jawaban dan kunci tiap pernyataan");
    assert.match(bahas[5], /Suhu naik setiap jam\. Mustahil Mungkin Suhu tertinggi terjadi pada pukul 14\.00\. Mustahil Mustahil/);
    assert.match(bahas[6], /H₂O/i);
    assert.deepEqual(hp.errors, []);
    await hp.context().close();
  });

  it("trainer menilai: jawaban tiap bentuk soal terbaca di halaman hasil, dengan tulisan pilihan yang sama", async () => {
    await tp.evaluate((id) => { S.jaga = null; go("evaluasi-hasil", { id }); }, evId);
    await tp.getByText("Analisis butir soal").waitFor();
    const j = srv.g.ctx.dbFilter_("Jawaban", (x) => x.evaluasiId === evId)[0];
    assert.equal(j.status, "DIKUMPULKAN", "menunggu penilaian esai");
    await tp.locator("tr", { hasText: "Ahmad" }).locator(".btn", { hasText: /nilai|periksa|lihat/i }).first().click();
    await tp.locator(".modal", { hasText: "Ya/Tidak" }).waitFor(); // judulnya tampil lebih dulu, isinya menyusul dari server
    const isi = (await tp.innerText(".modal")).replace(/\s+/g, " ");
    assert.match(isi, /Ya\/Tidak/);
    assert.match(isi, /Mungkin\/Mustahil/);
    assert.match(isi, /tokyo dan seoul/);
    assert.deepEqual(tp.errors, []);
  });
});
