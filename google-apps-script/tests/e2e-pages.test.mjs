/**
 * Uji end-to-end versi GitHub Pages: halaman statis (pages/dist) di satu origin memanggil server
 * Apps Script tiruan di origin lain lewat fetch, termasuk pengalihan 302 seperti
 * script.google.com → script.googleusercontent.com, CSP halaman, dan riwayat browser.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = new URL("..", import.meta.url).pathname;
const SHOTS = process.env.SHOTS_DIR || "";

const dengar = (server) => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server.address().port)));

/** Server Apps Script tiruan: POST /exec → doPost(), dijawab 302 ke /echo di origin lain (localhost). */
function serverApi(g) {
  const catatan = { contentType: [], preflight: 0, ukuranTerbesar: 0 };
  const hasil = new Map();
  let n = 0;
  let port = 0;
  const cors = { "Access-Control-Allow-Origin": "*" };
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") {
      catatan.preflight++; // Apps Script tidak melayani preflight CORS
      res.writeHead(405);
      return res.end();
    }
    if (req.method === "POST" && req.url === "/exec") {
      catatan.contentType.push(req.headers["content-type"]);
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        catatan.ukuranTerbesar = Math.max(catatan.ukuranTerbesar, body.length);
        g.users.active = "";
        let out;
        try {
          out = g.ctx.doPost({ postData: { contents: body, type: req.headers["content-type"] } });
        } finally {
          g.users.active = "pemilik@contoh.id";
        }
        const k = String(++n);
        hasil.set(k, out.getContent());
        res.writeHead(302, { ...cors, Location: `http://localhost:${port}/echo?k=${k}` });
        res.end();
      });
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/echo?")) {
      const k = new URL(req.url, "http://x").searchParams.get("k");
      const isi = hasil.get(k);
      hasil.delete(k);
      res.writeHead(isi ? 200 : 404, { ...cors, "Content-Type": "application/json; charset=utf-8" });
      return res.end(isi || "{}");
    }
    res.writeHead(404);
    res.end();
  });
  return dengar(server).then((p) => ((port = p), { server, port, catatan, url: `http://127.0.0.1:${p}/exec` }));
}

/** Server berkas statis, seperti GitHub Pages. */
function serverStatis(dir) {
  const jenis = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".css": "text/css; charset=utf-8", ".wasm": "application/wasm", ".woff2": "font/woff2" };
  const server = http.createServer((req, res) => {
    const nama = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
    const file = path.join(dir, nama);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": jenis[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return dengar(server).then((port) => ({ server, url: `http://127.0.0.1:${port}/` }));
}

function susunPages(apiUrl, lokal = true, tambahan = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-pages-"));
  execFileSync(process.execPath, ["tools/build-pages.mjs", dir], {
    cwd: ROOT,
    env: { ...process.env, NURA_API_URL: apiUrl, NURA_IZINKAN_LOKAL: lokal ? "1" : "", NURA_APK_URL: "", NURA_IOS_URL: "", NURA_BERKAS_ALAMAT: path.join(dir, "tidak-ada.txt"), ...tambahan },
    stdio: "pipe",
  });
  return dir;
}

describe("Versi GitHub Pages (E2E lintas origin)", () => {
  let browser;
  let api;
  let web;
  let dirPages;
  const g = createGas({ echoErrors: true });
  before(async () => {
    seedDemo(g);
    api = await serverApi(g);
    dirPages = susunPages(api.url);
    web = await serverStatis(dirPages);
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    api?.server.close();
    web?.server.close();
  });

  async function halaman(url = web.url) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && page.errors.push(m.text())); // termasuk pelanggaran CSP
    await page.goto(url);
    return page;
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a").first().waitFor();
  }

  it("susunan halaman: alamat server, CSP, manifest & ikon; URL yang salah ditolak", () => {
    const html = fs.readFileSync(path.join(dirPages, "index.html"), "utf8");
    assert.ok(html.includes(`window.NURA_CONFIG = {"apiUrl":"${api.url}","apkUrl":"","iosUrl":""}`));
    assert.match(html, /worker-src 'self'/);
    assert.ok(html.includes('<meta name="apple-mobile-web-app-capable" content="yes">'));
    // Halaman kecil yang langsung tampil; kodenya di berkas bernama sidik isi, dan bagian staf tidak ikut diunduh siswa.
    const { NURA_ASET, NURA_RILIS } = JSON.parse("{" + /window\.(NURA_ASET) = (\{.*?\}); window\.(NURA_RILIS) = ("[0-9a-f]{10}");/.exec(html).slice(1).map((x, i) => (i % 2 ? x + (i < 3 ? "," : "") : JSON.stringify(x) + ":")).join("") + "}");
    assert.deepEqual(Object.keys(NURA_ASET), ["trainer", "admin", "soal", "jadwal"]);
    const inti = /<script src="(aset\/inti\.[0-9a-f]{10}\.js)" onerror="NURA_GAGAL\(\)"><\/script>/.exec(html)[1];
    const sw = fs.readFileSync(path.join(dirPages, "sw.js"), "utf8");
    for (const f of [inti, ...Object.values(NURA_ASET)]) assert.ok(fs.existsSync(path.join(dirPages, f)) && sw.includes('"' + f + '"'), f);
    assert.ok(sw.includes(`const RILIS = "${NURA_RILIS}";`));
    assert.ok(html.length < 80000, "index.html " + html.length + " karakter");
    assert.ok(!html.includes("function mulaiAplikasi("), "kode aplikasi tidak ditanam di halaman");
    assert.match(html, /Content-Security-Policy" content="[^"]*connect-src 'self' http:\/\/127\.0\.0\.1:(\d+) http:\/\/localhost:\1;/);
    assert.match(html, /script-src 'self' 'unsafe-inline';/);
    assert.ok(!html.includes('<base target="_top">'));
    assert.ok(!html.includes("<?"));
    for (const f of ["manifest.webmanifest", "sw.js", "favicon-32.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) assert.ok(fs.existsSync(path.join(dirPages, f)), f);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dirPages, "manifest.webmanifest"), "utf8")).short_name, "Nura LMS");

    const prod = susunPages("https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/exec", false);
    assert.match(fs.readFileSync(path.join(prod, "index.html"), "utf8"), /connect-src 'self' https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);
    for (const salah of ["https://script.google.com/home/projects/abc/edit", "https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/dev", "http://127.0.0.1:9/exec", "https://contoh.com/exec"]) {
      assert.throws(() => susunPages(salah, false), /NURA_API_URL tidak valid/, salah);
    }
    // Alamat dari berkas pages/alamat-server.txt mengalahkan variabel NURA_API_URL; komentar diabaikan.
    const berkas = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nura-alamat-")), "alamat-server.txt");
    fs.writeFileSync(berkas, "# komentar\n\n  https://script.google.com/macros/s/AKfycbx_dariBerkasAlamat0987654321/exec  \n");
    const dariBerkas = susunPages("https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/exec", false, { NURA_BERKAS_ALAMAT: berkas });
    const htmlBerkas = fs.readFileSync(path.join(dariBerkas, "index.html"), "utf8");
    assert.ok(htmlBerkas.includes("AKfycbx_dariBerkasAlamat0987654321"));
    assert.ok(!htmlBerkas.includes("AKfycbx_contohIDpenerapan1234567890"));
    fs.writeFileSync(berkas, "# hanya komentar: pakai variabel\n");
    assert.ok(fs.readFileSync(path.join(susunPages("https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/exec", false, { NURA_BERKAS_ALAMAT: berkas }), "index.html"), "utf8").includes("AKfycbx_contohIDpenerapan1234567890"));
    fs.writeFileSync(berkas, "https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/dev\n");
    assert.throws(() => susunPages("", false, { NURA_BERKAS_ALAMAT: berkas }), /alamat-server\.txt tidak valid/);
  });

  it("login, navigasi, tombol kembali & muat ulang, unggah file besar — tanpa preflight & tanpa galat CSP", async () => {
    const page = await halaman();
    await page.locator("#username").waitFor();
    assert.equal(await page.title(), "Nura Education — LMS");
    await masuk(page, "rina", "trainer123");
    await page.locator(".nav a", { hasText: "Materi" }).click();
    await page.waitForURL(/#materi$/);
    await page.locator(".nav a", { hasText: "Evaluasi" }).click();
    await page.waitForURL(/#evaluasi$/);
    await page.goBack();
    await page.waitForURL(/#materi$/);
    await page.locator(".nav a.active", { hasText: "Materi" }).waitFor();
    await page.reload();
    await page.locator(".nav a.active", { hasText: "Materi" }).waitFor(); // sesi & halaman tetap

    // Halaman Ubah materi: tombol kembali saat ada perubahan belum disimpan ditanya dulu.
    await page.locator("#baris button", { hasText: "Ubah" }).first().click();
    await page.waitForURL(/#materi-edit\?id=/);
    const alamatEditor = page.url();
    await page.locator("#form-materi [name=judul]").fill("Judul yang belum disimpan");
    await page.goBack();
    const tanya = page.locator(".modal", { hasText: "Perubahan yang belum disimpan akan hilang" });
    await tanya.waitFor();
    assert.equal(page.url(), alamatEditor, "alamat tetap di penyunting selama bertanya");
    await tanya.locator(".modal-foot button", { hasText: "Batal" }).click();
    assert.equal(await page.locator("#form-materi [name=judul]").inputValue(), "Judul yang belum disimpan");
    await page.goBack();
    await tanya.locator(".modal-foot button", { hasText: "Tinggalkan" }).click();
    await page.waitForURL(/#materi$/);
    await page.locator(".content h1", { hasText: /^Materi$/ }).waitFor();

    // Unggah ±2 MB lewat fetch (base64 di badan POST).
    const r = await page.evaluate(() => {
      const besar = "x".repeat(1500000);
      return rpc("file.unggah", { untuk: "EVALUASI", file: { nama: "rekaman-listening.mp3", mime: "audio/mpeg", data: btoa(besar) } });
    });
    assert.equal(r.namaFile, "rekaman-listening.mp3");
    assert.ok(api.catatan.ukuranTerbesar > 2_000_000);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/pages-trainer.png` });
    }

    // Siswa mengajukan PTS dari halaman GitHub Pages.
    await page.click("#btn-keluar");
    await page.locator(".modal-foot button", { hasText: "Keluar" }).click();
    await page.locator("#username").waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_lms_token") || ""), "");
    await masuk(page, "ahmad", "siswa123");
    await page.locator(".nav a", { hasText: "Request PTS" }).click();
    await page.click("#ajukan");
    await page.fill("#form-pts [name=mapel]", "Matematika");
    await page.fill("#form-pts [name=topik]", "Latihan logaritma");
    await page.locator(".modal-foot button", { hasText: "Kirim permintaan" }).click();
    await page.locator(".toast", { hasText: "Permintaan PTS terkirim" }).waitFor();

    assert.equal(api.catatan.preflight, 0, "tanpa preflight CORS");
    assert.ok(api.catatan.contentType.every((t) => t === "text/plain;charset=utf-8"));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("token kedaluwarsa kembali ke halaman login dengan pesan yang jelas", async () => {
    const page = await halaman();
    await page.locator("#username").waitFor();
    await page.evaluate(() => localStorage.setItem("nura_lms_token", "x".repeat(40)));
    await page.reload();
    await page.locator("text=Sesi Anda telah berakhir").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("tombol Unduh aplikasi Android: hanya di HP Android, tidak di dalam aplikasi, dan hanya bila alamat APK diatur", async () => {
    const APK = "https://github.com/contoh/lms/releases/latest/download/nura-lms.apk";
    const dir = susunPages(api.url, true, { NURA_APK_URL: APK });
    assert.ok(fs.readFileSync(path.join(dir, "index.html"), "utf8").includes(`window.NURA_CONFIG = {"apiUrl":"${api.url}","apkUrl":"${APK}","iosUrl":""}`));
    for (const salah of ["http://contoh.com/a.apk", "https://contoh.com/a.exe", "javascript:alert(1)//a.apk", 'https://contoh.com/"><b>.apk', "https://contoh.com/a b.apk"]) {
      assert.throws(() => susunPages(api.url, true, { NURA_APK_URL: salah }), /NURA_APK_URL tidak valid/, salah);
    }

    const situs = await serverStatis(dir);
    const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
    async function tombol(url, userAgent, foto) {
      const ctx = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
      const page = await ctx.newPage();
      const galat = [];
      page.on("pageerror", (e) => galat.push(e.message));
      page.on("console", (m) => m.type() === "error" && galat.push(m.text()));
      await page.goto(url);
      await page.locator("#username").waitFor();
      const t = page.locator(".unduh-aplikasi a");
      const hasil = { jumlah: await t.count(), href: (await t.count()) ? await t.getAttribute("href") : null, teks: (await t.count()) ? (await t.innerText()).trim() : "", galat };
      if (foto) await page.screenshot({ path: foto, fullPage: true });
      await ctx.close();
      return hasil;
    }
    const hp = await tombol(situs.url, ANDROID, SHOTS && path.join(SHOTS, "login-android.png"));
    assert.deepEqual(hp, { jumlah: 1, href: APK, teks: "Unduh aplikasi Android", galat: [] });
    assert.equal((await tombol(situs.url, ANDROID + " NuraLMS-Android/1.0.0")).jumlah, 0, "di dalam aplikasi");
    assert.equal((await tombol(situs.url, IPHONE)).jumlah, 0, "iPhone");
    assert.equal((await tombol(situs.url, undefined)).jumlah, 0, "komputer");
    assert.equal((await tombol(web.url, ANDROID)).jumlah, 0, "alamat APK belum diatur");
    situs.server.close();
  });

  it("aplikasi Android versi lama: ajakan memperbarui; browser HP Android: notifikasi saat ditutup butuh aplikasi", async () => {
    const APK = "https://github.com/contoh/lms/releases/latest/download/nura-lms.apk";
    const dir = susunPages(api.url, true, { NURA_APK_URL: APK, NURA_APK_VERSI: "1.4.0" });
    assert.ok(fs.readFileSync(path.join(dir, "index.html"), "utf8").includes(`window.NURA_CONFIG = {"apiUrl":"${api.url}","apkUrl":"${APK}","iosUrl":"","apkVersi":"1.4.0"}`));
    for (const salah of ["1.4", "v1.4.0", "1.4.0-beta", "<b>1.4.0"]) {
      assert.throws(() => susunPages(api.url, true, { NURA_APK_URL: APK, NURA_APK_VERSI: salah }), /NURA_APK_VERSI tidak valid/, salah);
    }
    const situs = await serverStatis(dir);
    const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const buka = async (userAgent, hp) => {
      const ctx = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
      if (hp) await ctx.addInitScript((x) => { window.NuraHP = x; }, hp);
      const page = await ctx.newPage();
      page.galat = [];
      page.on("pageerror", (e) => page.galat.push(e.message));
      page.on("console", (m) => m.type() === "error" && page.galat.push(m.text()));
      await page.goto(situs.url);
      await masuk(page, "ahmad", "siswa123");
      return { ctx, page };
    };
    const keBeranda = async (page) => {
      await page.evaluate(() => go("beranda", {}));
      await page.waitForFunction(() => S.route && S.route.name === "beranda" && !document.querySelector("#view .loading"));
    };

    // Aplikasi 1.1.0 (belum mengirim NuraHP.versi): versinya dibaca dari user agent.
    let { ctx, page } = await buka(ANDROID + " NuraLMS-Android/1.1.0");
    const banner = page.locator("#banner-apk");
    await banner.waitFor();
    assert.match(await banner.innerText(), /Aplikasi Android versi 1\.4\.0 tersedia[\s\S]*versi 1\.1\.0/);
    assert.equal(await banner.locator("a").getAttribute("href"), APK);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "perbarui-apk.png") });
    await page.locator("#btn-notif").click();
    await page.locator("#banner-apk").waitFor(); // tetap tampil di halaman lain
    await page.locator("[data-tutup-apk]").click();
    assert.equal(await page.locator("#banner-apk").count(), 0);
    await keBeranda(page);
    assert.equal(await page.locator("#banner-apk").count(), 0, "Nanti: tidak muncul lagi sampai aplikasi dibuka ulang");
    assert.deepEqual(page.galat, []);
    await ctx.close();

    // Aplikasi 1.4.0 (versi dari NuraHP): sudah terbaru, tanpa ajakan.
    ({ ctx, page } = await buka(ANDROID + " NuraLMS-Android/1.4.0", { notifikasi: true, versi: "1.4.0", izin: true, bunyi: true, latar: true, otomatis: false }));
    await keBeranda(page);
    assert.equal(await page.locator("#banner-apk").count(), 0);
    await ctx.close();

    // Browser HP Android (bukan aplikasi): tanpa ajakan memperbarui, tetapi halaman Notifikasi menawarkan aplikasinya.
    ({ ctx, page } = await buka(ANDROID));
    assert.equal(await page.locator("#banner-apk").count(), 0);
    await page.locator("#btn-notif").click();
    const info = page.locator("#info-unduh-hp");
    await info.waitFor();
    assert.match(await info.innerText(), /pakai aplikasi Android Nura LMS/);
    assert.equal(await info.locator("a").getAttribute("href"), APK);
    assert.deepEqual(page.galat, []);
    await ctx.close();

    // Komputer: tidak ada keduanya.
    ({ ctx, page } = await buka(undefined));
    await page.locator("#btn-notif").click();
    await page.locator(".notif-list, .empty").first().waitFor();
    assert.equal(await page.locator("#info-unduh-hp, #banner-apk").count(), 0);
    await ctx.close();
    situs.server.close();
  });

  it("iPhone: tombol Pasang di iPhone (panduan layar utama) atau tautan App Store; tidak di dalam aplikasi", async () => {
    const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
    const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
    const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const buka = async (url, userAgent, sentuh = 0) => {
      const ctx = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
      // iPad asli melaporkan 5 titik sentuh (emulasi sentuh Playwright hanya 1).
      if (sentuh) await ctx.addInitScript((n) => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => n }), sentuh);
      const page = await ctx.newPage();
      page.galat = [];
      page.on("pageerror", (e) => page.galat.push(e.message));
      page.on("console", (m) => m.type() === "error" && page.galat.push(m.text()));
      await page.goto(url);
      await page.locator("#username").waitFor();
      return { ctx, page };
    };

    // Belum ada aplikasi di App Store: panduan "Tambahkan ke Layar Utama".
    const { ctx, page } = await buka(web.url, IPHONE);
    assert.equal(await page.locator(".unduh-aplikasi a").count(), 0);
    await page.click("#pasang-iphone");
    const dialog = page.locator(".modal", { hasText: "Pasang Nura LMS di iPhone" });
    await dialog.locator("text=Tambahkan ke Layar Utama").waitFor();
    assert.equal(await dialog.locator("ol li").count(), 3);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "pasang-iphone.png") });
    await dialog.locator("button", { hasText: "Mengerti" }).click();
    assert.equal(await page.locator(".modal").count(), 0);
    assert.deepEqual(page.galat, []);
    await ctx.close();

    const jumlah = async (url, ua, sentuh) => {
      const b = await buka(url, ua, sentuh);
      const n = await b.page.locator(".unduh-aplikasi").count();
      await b.ctx.close();
      return n;
    };
    assert.equal(await jumlah(web.url, IPAD, 5), 1, "iPad (menyamar sebagai Mac)");
    assert.equal(await jumlah(web.url, IPAD), 0, "Mac sungguhan (tanpa layar sentuh)");
    assert.equal(await jumlah(web.url, IPHONE + " NuraLMS-iOS/1.0.0"), 0, "di dalam aplikasi iPhone");
    assert.equal(await jumlah(web.url, ANDROID), 0, "Android tanpa alamat APK");
    assert.equal(await jumlah(web.url, undefined), 0, "komputer");

    // Sudah ada di App Store: tautan langsung, tanpa panduan.
    const APP_STORE = "https://apps.apple.com/id/app/nura-lms/id1234567890";
    const situs = await serverStatis(susunPages(api.url, true, { NURA_IOS_URL: APP_STORE }));
    const b = await buka(situs.url, IPHONE);
    assert.equal(await b.page.locator(".unduh-aplikasi a").getAttribute("href"), APP_STORE);
    assert.equal((await b.page.locator(".unduh-aplikasi a").innerText()).trim(), "Unduh aplikasi iPhone");
    assert.equal(await b.page.locator("#pasang-iphone").count(), 0);
    await b.ctx.close();
    situs.server.close();
    for (const salah of ["https://contoh.com/app", "http://apps.apple.com/app/id1", "https://apps.apple.com.contoh.com/x", 'https://apps.apple.com/"><b>']) {
      assert.throws(() => susunPages(api.url, true, { NURA_IOS_URL: salah }), /NURA_IOS_URL tidak valid/, salah);
    }
  });

  it("tanpa koneksi, ikon di layar utama tetap terbuka (service worker) dan menawarkan coba lagi", async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(web.url);
    await page.locator("#username").waitFor();
    const siap = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((ok) => setTimeout(() => ok(false), 10000))]));
    assert.ok(siap, "service worker tidak aktif");
    await page.reload(); // kini halaman dikendalikan service worker
    await page.locator("#username").waitFor();
    assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller));

    await ctx.setOffline(true);
    await page.reload();
    await page.locator(".alert.warn", { hasText: "Tidak ada koneksi internet" }).waitFor();
    await page.locator("#coba-lagi").waitFor();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tanpa-koneksi.png") });

    await ctx.setOffline(false);
    await page.click("#coba-lagi");
    await page.locator("#username").waitFor();
    await ctx.close();
  });

  it("CBT otomatis di situs GitHub Pages: PDF & hasil scan terbaca dengan CSP asli; pustakanya tersimpan sehingga rumus tetap tampil tanpa koneksi", async () => {
    const berkas = (nama) => path.join(ROOT, "tests/berkas", nama);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const galat = [];
    page.on("pageerror", (e) => galat.push(e.message));
    page.on("console", (m) => m.type() === "error" && galat.push(m.text())); // termasuk pelanggaran CSP
    const diunduh = [];
    page.on("response", (r) => r.url().includes("/pustaka/") && diunduh.push(r.status() + " " + new URL(r.url()).pathname));
    await page.goto(web.url);
    await page.locator("#username").waitFor();
    assert.deepEqual(diunduh, [], "pustaka baru diunduh saat dibutuhkan");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); // kini dikendalikan service worker
    await masuk(page, "rina", "trainer123");

    await page.evaluate(() => go("evaluasi"));
    await page.setInputFiles("#file-cbt", berkas("matematika-rumus.pdf"));
    await page.locator(".impor-hasil", { hasText: "6 soal terbaca" }).waitFor();
    await page.locator("#daftar-soal .pratinjau-soal .katex").first().waitFor();
    assert.equal(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].some((f) => /KaTeX/.test(f.family) && f.status === "loaded"))), true, "font rumus termuat");

    // Hasil scan: halaman 2 memakai JPEG 2000, jadi pdf.js harus menemukan wasm/openjpeg.wasm.
    g.driveApi.ocr = (nama) => (/-1\./.test(nama) ? "1. Ibu kota Jepang adalah ....\nA. Tokyo\nB. Kyoto" : "2. Ibu kota Mesir adalah ....\nA. Kairo\nB. Giza\nKUNCI\n1. A 2. A");
    await page.evaluate(() => { S.jaga = null; go("evaluasi"); });
    await page.setInputFiles("#file-cbt", berkas("hasil-scan.pdf"));
    await page.locator(".impor-hasil", { hasText: "2 soal terbaca" }).waitFor();
    g.driveApi.ocr = null;
    assert.ok(diunduh.includes("200 /pustaka/pdfjs/wasm/openjpeg.wasm"), diunduh.join("\n"));
    assert.ok(diunduh.every((x) => x.startsWith("200 ")), diunduh.join("\n"));
    assert.deepEqual(galat, []);

    // Koneksi terputus: pustaka diambil dari simpanan service worker.
    const simpanan = await page.evaluate(() => caches.keys().then((k) => k.filter((x) => /^nura-pustaka-/.test(x))));
    assert.equal(simpanan.length, 1);
    await ctx.setOffline(true);
    const luring = await page.evaluate(async () => {
      const teks = await fetch("pustaka/katex/katex.min.js").then((r) => r.text());
      const wadah = document.createElement("div");
      document.body.appendChild(wadah);
      wadah.innerHTML = isiSoal({ tipe: "ESAI", pertanyaan: "Hitung $\\sqrt{16}$", opsi: [] }).tanya;
      await new Promise((ok) => setTimeout(ok, 300));
      return { ukuran: teks.length, rumus: wadah.querySelectorAll(".katex").length };
    });
    assert.ok(luring.ukuran > 200000);
    assert.ok(luring.rumus >= 1, "rumus tetap tampil");
    await ctx.close();
  });

  it("Unggah Jadwal di situs GitHub Pages: Excel lama & PDF terbaca dengan CSP asli; di aplikasi Android file contoh diunduh dari situs", async () => {
    const page = await halaman();
    page.setDefaultTimeout(15000);
    const aset = [];
    page.on("request", (r) => /\/aset\//.test(r.url()) && aset.push(new URL(r.url()).pathname.match(/aset\/(\w+)/)[1]));
    await masuk(page, "admin", "admin123");
    await page.evaluate(() => go("unggah-jadwal"));
    await page.locator("#uj-zona").waitFor();
    assert.ok(aset.includes("jadwal"), "bagiannya diunduh saat menunya dibuka: " + aset);
    const berkas = (nama) => path.join(ROOT, "tests/berkas", nama);
    await page.setInputFiles("#uj-file", berkas("jadwal-lama.xls"));
    await page.locator("#uj-ringkas", { hasText: "6 kelas · 36 pertemuan" }).waitFor();
    await page.setInputFiles("#uj-ganti", berkas("jadwal-cetak.pdf"));
    await page.locator("#uj-berkas h2", { hasText: "jadwal-cetak.pdf" }).waitFor();
    assert.match(await page.locator("#uj-ringkas").innerText(), /^6 kelas · 36 pertemuan · /);
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    await page.locator("#uj-simpan:not([disabled])").waitFor();
    await page.locator("#uj-batal").click();
    await page.locator(".modal button", { hasText: "Tinggalkan" }).click();
    // Di browser contohnya dibuat sesuai kelas & trainer LMS ini; aplikasi Android mengambil berkas yang tersedia di situs.
    const unduh = async (tombol) => (await Promise.all([page.waitForEvent("download"), page.locator(tombol).click()]))[0];
    assert.match((await unduh("#uj-contoh")).url(), /^blob:/);
    await page.evaluate(() => { window.NuraHP = {}; });
    assert.equal((await unduh("#uj-contoh")).url(), web.url + "contoh-jadwal.xlsx");
    await page.evaluate(() => { delete window.NuraHP; });
    assert.deepEqual(page.errors, []);
    await page.close();
    for (const f of ["contoh-jadwal.xlsx", "templat-soal.docx"]) assert.equal(fs.readFileSync(path.join(dirPages, f)).subarray(0, 4).toString("latin1"), "PK\x03\x04", f);
  });

  it("izin.html: tautan pendek dari terminal menjadi tombol izin Google; tanpa kode tidak ada tombol", async () => {
    const page = await browser.newPage();
    const galat = [];
    page.on("pageerror", (e) => galat.push(e.message));
    page.on("console", (m) => m.type() === "error" && galat.push(m.text()));
    await page.goto(new URL("izin.html", web.url).href);
    assert.equal(await page.locator("#buka").isVisible(), false);
    await page.goto(new URL("izin.html#" + "s".repeat(43) + "." + "c".repeat(43), web.url).href);
    await page.locator("#buka").waitFor();
    const q = new URL(await page.locator("#buka").getAttribute("href")).searchParams;
    assert.equal(q.get("redirect_uri"), "http://localhost:8888");
    assert.equal(q.get("state"), "s".repeat(43));
    assert.deepEqual(galat, []);
    await page.close();
  });

  it("kode.html: Kode.gs tersalin utuh dengan satu ketukan, dan tidak menjadi cadangan luring LMS", async () => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 839 }, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await ctx.newPage();
    const galat = [];
    page.on("pageerror", (e) => galat.push(e.message));
    page.on("console", (m) => m.type() === "error" && galat.push(m.text()));
    await page.goto(web.url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.goto(new URL("kode.html", web.url).href);
    await page.getByRole("button", { name: "Salin Kode.gs" }).click();
    await page.getByText("✓ Kode.gs tersalin").waitFor();
    const isi = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(isi === fs.readFileSync(path.join(ROOT, "dist/Kode.gs"), "utf8"), "Kode.gs utuh");
    assert.equal(await page.getByRole("button", { name: /^Salin / }).count(), 1, "tampilan tidak lagi disalin ke Apps Script");
    const versi = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
    assert.ok((await page.locator("main").innerText()).includes("Nura LMS v" + versi));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "muat di layar HP");
    const cadangan = await page.evaluate(async () => (await caches.match("./")).text());
    assert.ok(cadangan.includes("NURA_CONFIG"), "cadangan luring tetap halaman LMS");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "kode.png"), fullPage: true });
    assert.deepEqual(galat, []);
    await ctx.close();
  });

  it("alamat server belum diatur atau server tidak terjangkau: petunjuk tampil", async () => {
    const kosong = await serverStatis(susunPages(""));
    const page = await halaman(kosong.url);
    await page.locator(".alert.err", { hasText: "Alamat server (URL aplikasi web Apps Script) belum diatur" }).waitFor();
    await page.locator("#coba-lagi").waitFor();
    await page.close();
    kosong.server.close();

    const mati = await serverStatis(susunPages("http://127.0.0.1:9/exec"));
    const p2 = await browser.newPage();
    await p2.goto(mati.url);
    await p2.locator(".alert.err", { hasText: "Gagal terhubung ke server" }).waitFor();
    await p2.close();
    mati.server.close();
  });
});
