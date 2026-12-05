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
  const jenis = { ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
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

function susunPages(apiUrl, lokal = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-pages-"));
  execFileSync(process.execPath, ["tools/build-pages.mjs", dir], {
    cwd: ROOT,
    env: { ...process.env, NURA_API_URL: apiUrl, NURA_IZINKAN_LOKAL: lokal ? "1" : "" },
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
    assert.ok(html.includes(`window.NURA_CONFIG = {"apiUrl":"${api.url}"}`));
    assert.match(html, /Content-Security-Policy" content="[^"]*connect-src http:\/\/127\.0\.0\.1:(\d+) http:\/\/localhost:\1;/);
    assert.ok(!html.includes('<base target="_top">'));
    assert.ok(!html.includes("<?"));
    for (const f of ["manifest.webmanifest", "favicon-32.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) assert.ok(fs.existsSync(path.join(dirPages, f)), f);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dirPages, "manifest.webmanifest"), "utf8")).short_name, "Nura LMS");

    const prod = susunPages("https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/exec", false);
    assert.match(fs.readFileSync(path.join(prod, "index.html"), "utf8"), /connect-src https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);
    for (const salah of ["https://script.google.com/home/projects/abc/edit", "https://script.google.com/macros/s/AKfycbx_contohIDpenerapan1234567890/dev", "http://127.0.0.1:9/exec", "https://contoh.com/exec"]) {
      assert.throws(() => susunPages(salah, false), /NURA_API_URL tidak valid/, salah);
    }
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
