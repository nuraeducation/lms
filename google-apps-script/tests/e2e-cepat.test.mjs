/**
 * Tampilan di GitHub, server di Apps Script: satu panggilan ke server memakan ±1–1,5 detik. Uji bahwa aplikasi tetap
 * cepat menanggapi: masuk, membuka LMS, dan menyimpan cukup satu permintaan; menu yang pernah dibuka tampil seketika dan
 * dicocokkan di latar belakang; tanpa koneksi data terakhir tetap terbaca; rilis baru terpasang tanpa mengganggu.
 */
import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const tidur = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SIMPANAN = "nura_lms_simpan";
/** Ringkas satu permintaan: "aksi", "banyak[a, b]", atau "aksi + lalu[a, b]". */
const ringkas = (q) =>
  q.action + (q.action === "banyak" ? "[" + q.payload.daftar.map((x) => x.action).join(", ") + "]" : "") + (q.lalu ? " + lalu[" + q.lalu.map((x) => x.action).join(", ") + "]" : "");

describe("Aplikasi cepat menanggapi (E2E)", () => {
  let srv;
  let browser;
  let terbuka = [];
  before(async () => {
    srv = await startDevServer({ segarMs: 10000 }); // seperti di GitHub Pages
    browser = await chromium.launch();
  });
  afterEach(async () => {
    srv.api.jeda = 0;
    srv.api.ubah = null;
    for (const c of terbuka) await c.close();
    terbuka = [];
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman({ url = srv.url, awal } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
    terbuka.push(ctx);
    if (awal) await ctx.addInitScript(awal);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && page.errors.push(m.text()));
    await page.goto(url);
    return page;
  }
  const siap = (page) => page.waitForFunction(() => document.querySelector("#view h1") && !document.querySelector("#view .loading"));
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await siap(page);
  }
  /** Permintaan yang tiba selama `aksi` dan `lama` ms sesudahnya; pertanyaan berkala tentang notifikasi tidak dihitung. */
  async function selama(aksi, lama = 400) {
    const mulai = srv.api.catatan.length;
    await aksi();
    await tidur(lama);
    return srv.api.catatan.slice(mulai).map(ringkas).filter((x) => x !== "notif.ringkas");
  }
  /** Buka halaman seperti menu yang diketuk; hasilnya judul yang sudah terbaca sebelum server sempat menjawab. */
  const bukaSeketika = (page, nama, params = {}) =>
    page.evaluate(([n, p]) => {
      go(n, p);
      return new Promise((ok) => setTimeout(() => ok(document.querySelector("#view .loading, #view .alert.err") ? "" : document.querySelector("#view h1").textContent), 60));
    }, [nama, params]);
  const menuSiap = (page, jumlah) => page.waitForFunction((n) => Object.keys(DATA.isi).length >= n && !DATA.antre.length && !Object.keys(DATA.jalan).length, jumlah);
  /** Anggap isi yang tersimpan diterima satu menit lalu, sehingga halamannya dicocokkan lagi saat dibuka. */
  const tuakan = (page) => page.evaluate(() => Object.keys(DATA.isi).forEach((k) => { DATA.isi[k].t -= 60000; }));
  const token = (user, sandi) => srv.g.call("auth.login", null, { username: user, sandi }).data.token;
  const ok = (r) => {
    assert.equal(r.ok, true, r.error);
    return r.data;
  };

  it("masuk = satu permintaan; semua menu disiapkan dalam satu permintaan lagi, lalu tampil seketika walaupun server lambat", async () => {
    let page;
    assert.deepEqual(await selama(async () => { page = await halaman(); await page.locator("#username").waitFor(); }), ["app.info"]);
    assert.deepEqual(await selama(() => masuk(page, "ahmad", "siswa123"), 100), ["auth.login + lalu[beranda, notif.ringkas]"]);
    assert.match(await page.locator("#view h1").innerText(), /Halo, Ahmad!/);
    await menuSiap(page, 7);
    assert.ok(srv.api.catatan.map(ringkas).includes("banyak[notif.daftar, siswa.materi, siswa.evaluasi, siswa.nilai, siswa.jadwal, siswa.pts]"));

    srv.api.jeda = 1500;
    const judul = {};
    const menu = ["materi", "evaluasi", "nilai", "jadwal", "pts", "notifikasi", "beranda"];
    const minta = await selama(async () => { for (const m of menu) judul[m] = await bukaSeketika(page, m); });
    assert.ok(Object.values(judul).every(Boolean), JSON.stringify(judul));
    assert.equal(judul.materi, "Materi");
    assert.deepEqual(minta, [], "isinya baru saja diterima: tidak ditanyakan lagi");
    await tuakan(page);
    assert.deepEqual(await selama(() => bukaSeketika(page, "jadwal")), ["siswa.jadwal"], "sudah lewat 10 detik: dicocokkan di latar belakang");
    // Halaman yang belum pernah dibuka menampilkan kerangkanya, bukan layar kosong.
    const kuis = srv.g.ctx.dbSemua_("Evaluasi").find((e) => e.judul === "Kuis Eksponen").id;
    assert.equal(await bukaSeketika(page, "evaluasi-detail", { id: kuis }), "");
    assert.equal(await page.locator("#view .kerangka[role=status]").count(), 1);
    await page.locator("#view h1", { hasText: "Kuis Eksponen" }).waitFor();
    assert.deepEqual(page.errors, []);
  });

  it("menyimpan = satu permintaan yang membawa pulang isi halamannya; halaman staf tampil dengan data barunya", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await menuSiap(page, 5);
    await page.evaluate(() => go("materi", {}));
    await siap(page);
    await tidur(300);
    const baris = page.locator("#baris tr", { hasText: "Referensi: Logaritma" });
    await baris.locator("[data-lain]").click();
    const minta = await selama(async () => {
      await page.locator("[data-m=draf]").click();
      await baris.locator(".badge", { hasText: "Draf" }).waitFor();
    }, 700);
    assert.equal(minta.length, 1, minta.join(" | "));
    assert.match(minta[0], /^trainer\.materi\.\w+ \+ lalu\[trainer\.materi, kelas\.daftar\]$/);
    // Menu lain dianggap lama setelah ada yang disimpan, lalu disiapkan lagi di latar belakang.
    await page.waitForFunction(() => dataTersimpan("trainer.evaluasi", {}) !== null);
    await baris.locator("[data-lain]").click();
    await page.locator("[data-m=terbit]").click();
    await page.locator(".modal-foot button", { hasText: "Terbitkan" }).click();
    await baris.locator(".badge", { hasText: "Terbit" }).waitFor();

    // Simpan dari penyunting: daftar yang tampil sesudahnya juga sudah dibawa pulang.
    await baris.locator("[data-ubah]").first().click();
    await page.locator("#form-materi [name=judul]").fill("Referensi: Logaritma (disunting)");
    const simpan = await selama(async () => {
      await page.locator("#form-materi button[type=submit]").first().click();
      await page.locator(".toast.ok").first().waitFor();
    }, 700);
    assert.equal(simpan.length, 1, simpan.join(" | "));
    assert.match(simpan[0], /^trainer\.materi\.simpan \+ lalu\[/);
    assert.deepEqual(page.errors, []);
  });

  it("LMS dibuka lagi: isi terakhir tampil sebelum server menjawab, lalu akun dan isinya dicocokkan dalam satu permintaan", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menuSiap(page, 7);
    await page.evaluate(() => go("jadwal", {}));
    await tidur(1000); // simpanan ditulis ke perangkat
    srv.api.jeda = 2500;
    const minta = await selama(async () => {
      const mulai = Date.now();
      await page.reload();
      await siap(page);
      assert.ok(Date.now() - mulai < 2000, "tampil sebelum server menjawab");
      assert.equal(await page.locator("#view h1").innerText(), "Jadwal Pertemuan");
      assert.equal(await page.locator(".nav a.active").innerText(), "Jadwal");
    }, 500);
    assert.deepEqual(minta, ["banyak[notif.ringkas, app.info, auth.saya, siswa.jadwal]"]);
    assert.deepEqual(page.errors, []);
  });

  it("ada perubahan di server: halaman yang belum disentuh berganti sendiri, yang sedang dipakai ditawari tombol", async () => {
    const t = token("rina", "trainer123");
    const { kA } = srv.demo.kelas;
    const tambah = (judul) => ok(srv.g.call("trainer.materi.simpan", t, { kelasId: kA, mapel: "Matematika", judul, tipe: "TEKS", deskripsi: "isi", terbit: true })).id;
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menuSiap(page, 7);
    const m1 = tambah("Materi susulan satu");
    await tuakan(page);
    srv.api.jeda = 500;
    assert.equal(await bukaSeketika(page, "materi"), "Materi");
    assert.equal(await page.locator(".mcard", { hasText: "Materi susulan satu" }).count(), 0, "isi terakhir dulu");
    await page.locator(".mcard", { hasText: "Materi susulan satu" }).waitFor(); // tanpa disentuh, tanpa berkedip
    assert.equal(await page.locator("#data-baru").count(), 0);

    // Kotak cari sedang diisi: isinya tidak ditimpa.
    srv.api.jeda = 0;
    await page.fill("#view input[placeholder^='Cari']", "susulan");
    const m2 = tambah("Materi susulan dua");
    await page.evaluate(() => segarkanHalaman(0));
    await page.locator("#data-baru").waitFor();
    assert.equal(await page.locator("#view input[placeholder^='Cari']").inputValue(), "susulan");
    assert.equal(await page.locator(".mcard", { hasText: "Materi susulan dua" }).count(), 0);
    await page.click("#data-baru");
    await page.locator(".mcard", { hasText: "Materi susulan dua" }).waitFor();
    assert.equal(await page.locator("#data-baru").count(), 0);
    for (const id of [m1, m2]) ok(srv.g.call("trainer.materi.hapus", t, { id }));

    // Formulir penyunting tidak pernah ditawari data baru.
    const staf = await halaman();
    await masuk(staf, "rina", "trainer123");
    const id = srv.g.ctx.dbSemua_("Materi").find((x) => x.judul === "Modul Bab 1 (PDF)").id;
    await staf.evaluate((id) => go("materi-edit", { id }), id);
    await staf.locator("#form-materi [name=judul]").fill("Sedang diketik");
    ok(srv.g.call("trainer.materi.simpan", t, { id, kelasId: kA, judul: "Modul Bab 1 (PDF)", tipe: "FILE", deskripsi: "diubah orang lain", terbit: true }));
    await staf.evaluate(() => { HALAMAN.minta.length && segarkanHalaman(0); });
    await tidur(400);
    assert.equal(await staf.locator("#data-baru").count(), 0);
    assert.equal(await staf.locator("#form-materi [name=judul]").inputValue(), "Sedang diketik");
    assert.deepEqual([...page.errors, ...staf.errors], []);
  });

  it("tanpa koneksi: data terakhir tetap terbaca beserta waktunya; soal ujian tidak pernah tersimpan di perangkat", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menuSiap(page, 7);
    const kuis = srv.g.ctx.dbSemua_("Evaluasi").find((e) => e.judul === "Kuis Eksponen").id;
    await page.evaluate((id) => go("evaluasi-detail", { id }), kuis);
    await page.locator("#view h1", { hasText: "Kuis Eksponen" }).waitFor();
    await tidur(1000);

    await page.context().setOffline(true);
    await tuakan(page);
    assert.equal(await bukaSeketika(page, "materi"), "Materi");
    const info = page.locator("#info-luring");
    await info.waitFor();
    assert.match(await info.innerText(), /Tidak ada koneksi internet\. Yang tampil adalah data terakhir \(\d+ \w+ 20\d\d, \d\d\.\d\d\)/);
    assert.ok((await page.locator(".mcard").count()) >= 3);
    // Ujian harus tersambung: tidak ada isi lama yang ditampilkan.
    assert.equal(await bukaSeketika(page, "evaluasi-detail", { id: kuis }), "");
    await page.locator("#view .alert.err", { hasText: "Gagal memuat halaman" }).waitFor();

    await page.evaluate(() => go("materi", {}));
    await info.waitFor();
    await page.context().setOffline(false);
    await info.waitFor({ state: "detached" }); // tersambung lagi: dicocokkan sendiri

    // Internet ada, tetapi servernya tidak terjangkau.
    await page.route("**/exec", (r) => r.abort());
    await tuakan(page);
    assert.equal(await bukaSeketika(page, "nilai"), "Nilai Saya");
    await info.waitFor();
    assert.match(await info.innerText(), /Server belum dapat dihubungi\./);
    await page.unroute("**/exec");
    await info.locator("button", { hasText: "Coba lagi" }).click();
    await info.waitFor({ state: "detached" });

    const simpanan = await page.evaluate((k) => { simpanKePerangkat(); return localStorage.getItem(k); }, SIMPANAN);
    assert.ok(simpanan.includes("Ringkasan Bab Eksponen"), "materi ikut tersimpan");
    assert.ok(!/siswa\.evaluasi\.detail|Bentuk sederhana|kunci"/.test(simpanan), "soal ujian tidak ikut");
    const isi = JSON.parse(simpanan);
    assert.deepEqual([isi.sesi.length, isi.user.username], [8, "ahmad"], "token tidak disalin utuh");
    assert.deepEqual(page.errors, []);
  });

  it("keluar akun, sesi berakhir, atau berganti akun: data akun sebelumnya tidak tertinggal", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menuSiap(page, 7);
    await tidur(1000);
    assert.ok(await page.evaluate((k) => localStorage.getItem(k), SIMPANAN));

    // Jawaban yang baru tiba setelah keluar tidak dipakai, dan halaman masuk tampil tanpa menunggu server.
    srv.api.jeda = 700;
    await page.evaluate(() => { segarkanHalaman(0); });
    await page.click("#btn-keluar", { force: true }).catch(() => {});
    await page.evaluate(() => { if (!document.querySelector(".modal")) document.querySelector("#btn-keluar").click(); });
    const mulai = Date.now();
    await page.locator(".modal-foot button", { hasText: "Keluar" }).click();
    await page.locator("#username").waitFor();
    assert.ok(Date.now() - mulai < 600, "halaman masuk tampil seketika");
    await tidur(1200);
    srv.api.jeda = 0;
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), SIMPANAN), null);
    assert.equal(await page.evaluate(() => Object.keys(DATA.isi).length), 0);
    assert.equal(srv.api.catatan.at(-1).action, "auth.logout");
    assert.ok(await page.locator("#username").isVisible());

    await masuk(page, "siti", "siswa123");
    assert.match(await page.locator("#view h1").innerText(), /Halo, Siti!/);
    await tidur(1000);

    // Sesi diakhiri dari server (mis. kata sandi diatur ulang admin) saat LMS tertutup.
    await page.goto("about:blank");
    const g = srv.g.ctx;
    g.dbReset_();
    g.dbSemua_("Sesi").forEach((s) => g.authLogout_(s.token));
    await page.goto(srv.url);
    await page.locator(".alert", { hasText: "Sesi Anda telah berakhir" }).waitFor();
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), SIMPANAN), null);
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_lms_token")), null);
    assert.deepEqual(page.errors, []);
  });

  it("server 1.14 yang belum diperbarui: semuanya tetap berjalan, satu permintaan untuk setiap data", async () => {
    srv.api.ubah = (q, jalankan) => {
      if (q.action === "banyak") return { ok: false, error: "Aksi tidak dikenal: banyak" };
      delete q.lalu;
      const r = jalankan(q);
      delete r.ms;
      if (q.action === "app.info") { r.data.versi = "1.14.0"; delete r.data.jam; }
      return r;
    };
    const page = await halaman();
    await page.waitForFunction(() => S.info.versi === "1.14.0");
    await masuk(page, "ahmad", "siswa123");
    assert.match(await page.locator("#view h1").innerText(), /Halo, Ahmad!/);
    for (const m of ["materi", "jadwal", "materi"]) {
      await page.evaluate((m) => go(m, {}), m);
      await siap(page);
    }
    assert.equal(await bukaSeketika(page, "jadwal"), "Jadwal Pertemuan", "simpanan tetap dipakai");
    await tidur(1000);
    const sebelum = srv.api.catatan.length;
    await page.reload();
    await siap(page);
    await tidur(300);
    assert.ok(srv.api.catatan.slice(sebelum).every((q) => q.action !== "banyak"), "versi server sudah diketahui");

    // Versinya belum diketahui (simpanan terhapus): permintaan gabungan dicoba sekali, lalu diminta satu per satu.
    await page.evaluate((k) => { localStorage.removeItem(k); addEventListener("pagehide", () => localStorage.removeItem(k)); }, SIMPANAN);
    const mulai = srv.api.catatan.length;
    await page.reload();
    await siap(page);
    await tidur(300);
    assert.equal(srv.api.catatan.slice(mulai).filter((q) => q.action === "banyak").length, 1);
    assert.equal(await page.locator("#banner-server").count(), 0);
    assert.deepEqual(page.errors, []);
  });

  it("bagian aplikasi: siswa hanya mengunduh bagian inti; bagian staf & pembaca soal menyusul saat dibutuhkan", async () => {
    const aset = (page) => {
      const d = [];
      page.on("request", (r) => /\/aset\/\w+\.\w+\.js$/.test(r.url()) && d.push(/aset\/(\w+)\./.exec(r.url())[1] + ":" + r.resourceType()));
      return d;
    };
    const siswa = await halaman({ url: "about:blank" });
    const s = aset(siswa);
    await siswa.goto(srv.url);
    await masuk(siswa, "ahmad", "siswa123");
    await siswa.evaluate(() => go("evaluasi", {}));
    await siap(siswa);
    assert.deepEqual(s, ["inti:script"]);

    const staf = await halaman({ url: "about:blank" });
    const t = aset(staf);
    await staf.goto(srv.url);
    // Bagian staf gagal diunduh (koneksi putus di tengah): ada tombol untuk mencoba lagi.
    await staf.route("**/aset/trainer.*.js", (r) => r.abort());
    await staf.fill("#username", "rina");
    await staf.fill("#sandi", "trainer123");
    await staf.click("#form-login button[type=submit]");
    await staf.locator("#view .alert.err", { hasText: "sebagian aplikasi belum terunduh" }).waitFor();
    await staf.unroute("**/aset/trainer.*.js");
    await staf.click("#ulang");
    await siap(staf);
    await staf.evaluate(() => go("evaluasi", {}));
    await siap(staf);
    await staf.waitForFunction(() => performance.getEntriesByType("resource").some((x) => /aset\/soal\./.test(x.name)));
    assert.equal(await staf.evaluate(() => typeof window.bacaSoalTeks), "undefined", "disiapkan tanpa dijalankan");
    await staf.click("#baru");
    await staf.locator("#form-ev").waitFor();
    assert.deepEqual(t, ["inti:script", "trainer:script", "trainer:script", "soal:fetch", "soal:script"]);
    assert.deepEqual([...siswa.errors, ...staf.errors], []);
  });

  it("bagian inti tidak ditemukan (halaman lama di simpanan browser): dimuat ulang sekali, lalu ada petunjuk", async () => {
    const page = await halaman({ url: "about:blank" });
    let gagal = 1;
    let dibuka = 0;
    page.on("request", (r) => { if (r.isNavigationRequest() && r.url().startsWith(srv.url)) dibuka++; });
    await page.route("**/aset/inti.*.js", (r) => (gagal-- > 0 ? r.fulfill({ status: 404, body: "" }) : r.continue()));
    await page.goto(srv.url);
    await page.locator("#username").waitFor();
    assert.equal(dibuka, 2);
    gagal = 99;
    await page.reload();
    await page.locator(".alert.err", { hasText: "Aplikasi belum terunduh utuh" }).waitFor();
    assert.equal(dibuka, 4, "tidak berulang terus");
    gagal = 0;
    await page.locator(".alert.err a", { hasText: "muat ulang" }).click();
    await page.locator("#username").waitFor();
  });

  it("jam HP yang keliru tidak menggeser tanggal: hari ini mengikuti jam server", async () => {
    const geser = (jam) => `(() => { const D = Date, g = ${jam} * 3600000; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + g); } static now() { return D.now() + g; } }; })()`;
    for (const jam of [30, -30]) {
      const page = await halaman({ awal: geser(jam) });
      await masuk(page, "ahmad", "siswa123");
      assert.equal(await page.evaluate(() => hariIniLokal()), srv.g.today(), jam + " jam");
      await menuSiap(page, 7);
      assert.equal(await bukaSeketika(page, "jadwal"), "Jadwal Pertemuan");
      assert.deepEqual(page.errors, []);
    }
  });

  it("jawaban penyimpanan tidak tiba: isi lama tetap tampil, tetapi selalu dicocokkan dengan server", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await menuSiap(page, 7);
    await page.route("**/exec", (r) => (JSON.parse(r.request().postData()).action === "profil.simpan" ? r.abort() : r.continue()));
    await page.evaluate(() => go("profil", {}));
    await page.fill("#form-profil [name=telepon]", "081200000000");
    await page.click("#form-profil button[type=submit]");
    await page.locator(".toast.err", { hasText: "Gagal terhubung ke server" }).waitFor();
    assert.deepEqual(await selama(async () => assert.equal(await bukaSeketika(page, "materi"), "Materi")), ["siswa.materi"]);
    assert.deepEqual(page.errors, []);
  });
});

describe("Rilis baru di GitHub Pages (E2E, dengan service worker)", () => {
  let srv;
  let browser;
  const folder = [];
  const rilisDi = (dir) => /window\.NURA_RILIS = "([0-9a-f]+)"/.exec(fs.readFileSync(path.join(dir, "index.html"), "utf8"))[1];
  /** Salinan situs dengan rilis bernomor lain, seperti setelah tampilan diperbarui. */
  function rilisLain(asal, rilis) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-rilis-"));
    folder.push(dir);
    fs.cpSync(asal, dir, { recursive: true });
    for (const f of ["index.html", "sw.js"]) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(dir, f), "utf8").replaceAll(rilisDi(asal), rilis));
    return dir;
  }
  before(async () => {
    srv = await startDevServer({ sw: true, segarMs: 10000 });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
    folder.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
  });

  it("aplikasi dibuka dari perangkat; rilis baru dipakai sendiri tanpa mengganggu yang sedang mengetik atau ujian", async () => {
    const A = srv.situs;
    const [B, C, D] = ["b".repeat(10), "c".repeat(10), "d".repeat(10)].map((r) => rilisLain(A, r));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const galat = [];
    page.on("pageerror", (e) => galat.push(e.message));
    const rilis = () => page.evaluate(() => window.NURA_RILIS);
    const tungguRilis = (r) => page.waitForFunction((r) => window.NURA_RILIS === r && document.readyState === "complete", r);
    await page.goto(srv.url);
    await page.locator("#username").waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.fill("#username", "ahmad");
    await page.fill("#sandi", "siswa123");
    await page.click("#form-login button[type=submit]");
    await page.locator("#view h1", { hasText: "Halo, Ahmad!" }).waitFor();
    await tidur(1000);

    // LMS dibuka lagi sesudah rilis B terbit: tampil dari perangkat (rilis A), lalu berganti sendiri ke B.
    await page.goto("about:blank");
    srv.situs = B;
    let muat = 0;
    page.on("framenavigated", (f) => { if (f === page.mainFrame() && f.url().startsWith(srv.url)) muat++; });
    await page.goto(srv.url);
    await tungguRilis("b".repeat(10));
    await page.locator("#view h1", { hasText: "Halo, Ahmad!" }).waitFor();
    assert.equal(muat, 2, "dibuka sekali, dimuat ulang sekali");

    // Rilis C terbit saat kotak cari sedang diisi: tidak dimuat ulang sampai pengguna berpindah halaman.
    await page.click("#btn-menu");
    await page.locator(".nav a", { hasText: "Materi" }).click();
    await page.fill("#view input[placeholder^='Cari']", "ekspo");
    srv.situs = C;
    await page.evaluate(() => periksaRilis(0));
    await page.waitForFunction((r) => RILIS.baru === r, "c".repeat(10));
    await tidur(300);
    assert.equal(await rilis(), "b".repeat(10));
    assert.equal(await page.locator("#view input[placeholder^='Cari']").inputValue(), "ekspo");
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; });
    assert.equal(await rilis(), "b".repeat(10), "isian tidak hilang walaupun layar dikunci");
    await page.click("#btn-menu");
    await page.locator(".nav a", { hasText: "Jadwal" }).click();
    await tungguRilis("c".repeat(10));
    await page.locator("#view h1", { hasText: "Jadwal Pertemuan" }).waitFor();

    // Rilis D: tidak pernah di tengah ujian; dipakai begitu LMS tidak sedang dilihat.
    srv.situs = D;
    await page.evaluate(() => { document.body.classList.add("mode-ujian"); periksaRilis(0); });
    await page.waitForFunction((r) => RILIS.baru === r, "d".repeat(10));
    const sembunyi = () => page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; });
    await sembunyi();
    assert.equal(await rilis(), "c".repeat(10));
    await page.evaluate(() => document.body.classList.remove("mode-ujian"));
    await Promise.all([tungguRilis("d".repeat(10)), sembunyi()]);
    await page.locator("#view h1", { hasText: "Jadwal Pertemuan" }).waitFor();

    // Simpanan rilis yang sudah lama dibuang; satu rilis sebelumnya dipertahankan.
    assert.deepEqual(await page.evaluate(() => caches.keys().then((k) => k.filter((x) => /^nura-lms-/.test(x)))), ["nura-lms-" + "c".repeat(10), "nura-lms-" + "d".repeat(10)]);

    // Terbit setengah jalan (sw.js sudah baru, halamannya belum): rilis yang lama tetap dipakai.
    const E = rilisLain(D, "e".repeat(10));
    fs.copyFileSync(path.join(D, "index.html"), path.join(E, "index.html"));
    srv.situs = E;
    await page.evaluate(() => periksaRilis(0));
    await tidur(700);
    await page.reload();
    await page.locator("#view h1", { hasText: "Jadwal Pertemuan" }).waitFor();
    assert.equal(await rilis(), "d".repeat(10));
    assert.ok(!(await page.evaluate(() => caches.keys())).includes("nura-lms-" + "e".repeat(10)));

    // Tanpa koneksi sama sekali: aplikasi & data terakhir tetap terbuka.
    await ctx.setOffline(true);
    await page.reload();
    await page.locator("#view h1", { hasText: "Jadwal Pertemuan" }).waitFor();
    await page.locator("#info-luring").waitFor();
    assert.deepEqual(galat, []);
    await ctx.close();
  });
});
