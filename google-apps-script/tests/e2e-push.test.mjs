/**
 * Uji end-to-end notifikasi push v1.11 (Web Push) di versi GitHub Pages: kartu "Aktifkan notifikasi push" di
 * halaman Notifikasi, langganan perangkat di server, service worker yang menerima push kosong lalu mengambil isi
 * notifikasi dari server dan menampilkannya, kirim uji, matikan, keluar akun, serta keadaan iPhone (Safari biasa,
 * Layar Utama, iOS lama), izin diblokir, aplikasi Android, dan server yang belum diperbarui.
 *
 * Layanan push sungguhan (Apple/Google) tidak dapat dihubungi dari sini: PushManager di halaman ditiru (alamat
 * langganan fcm.googleapis.com palsu), push dari server dicatat layanan push tiruan di harness, lalu push itu
 * diteruskan ke service worker lewat Chrome DevTools Protocol (ServiceWorker.deliverPushMessage).
 * Memakai Chromium "headless baru" (channel chromium): headless shell selalu menolak izin notifikasi.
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
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const tidur = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dengar = (server) => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server.address().port)));

/**
 * Server Apps Script tiruan (POST /exec → doPost, dijawab 302 seperti script.google.com). Mencatat aksi yang
 * dipanggil; api.tolakPush = true meniru server lama yang belum mengenal aksi push.*.
 */
function serverApi(g) {
  const hasil = new Map();
  let n = 0;
  let port = 0;
  const cors = { "Access-Control-Allow-Origin": "*" };
  const api = { aksi: [], tolakPush: false };
  api.server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/exec") {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        let aksi = "";
        try {
          aksi = JSON.parse(body).action;
        } catch {
          aksi = "";
        }
        api.aksi.push(aksi);
        let isi;
        if (api.tolakPush && /^push\./.test(aksi)) {
          isi = JSON.stringify({ ok: false, error: "Aksi tidak dikenal." });
        } else {
          g.users.active = "";
          try {
            isi = g.ctx.doPost({ postData: { contents: body, type: req.headers["content-type"] } }).getContent();
          } finally {
            g.users.active = "pemilik@contoh.id";
          }
        }
        const k = String(++n);
        hasil.set(k, isi);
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
  return dengar(api.server).then((p) => {
    port = p;
    api.url = `http://127.0.0.1:${p}/exec`;
    return api;
  });
}

/** Server berkas statis, seperti GitHub Pages. */
function serverStatis(dir) {
  const jenis = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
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
  return dengar(server).then((port) => ({ server, url: `http://127.0.0.1:${port}/`, asal: `http://127.0.0.1:${port}` }));
}

function susunPages(apiUrl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-push-"));
  execFileSync(process.execPath, ["tools/build-pages.mjs", dir], {
    cwd: ROOT,
    env: { ...process.env, NURA_API_URL: apiUrl, NURA_IZINKAN_LOKAL: "1", NURA_APK_URL: "", NURA_IOS_URL: "", NURA_BERKAS_ALAMAT: path.join(dir, "tidak-ada.txt") },
    stdio: "pipe",
  });
  return dir;
}

/**
 * PushManager tiruan di halaman (dijalankan sebelum skrip halaman). Langganan disimpan di localStorage agar
 * bertahan saat halaman dimuat ulang; jumlah subscribe/unsubscribe dicatat di __uji_hitung.
 */
function tiruPushManager() {
  const SIMPAN = "__uji_langganan";
  const catat = (k) => {
    const c = JSON.parse(localStorage.getItem("__uji_hitung") || "{}");
    c[k] = (c[k] || 0) + 1;
    localStorage.setItem("__uji_hitung", JSON.stringify(c));
  };
  const buat = (s) => ({
    endpoint: s.endpoint,
    expirationTime: null,
    options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(s.kunci).buffer },
    unsubscribe() {
      localStorage.removeItem(SIMPAN);
      catat("unsubscribe");
      return Promise.resolve(true);
    },
    toJSON: () => ({ endpoint: s.endpoint }),
  });
  if (!window.PushManager) return;
  PushManager.prototype.subscribe = function (opsi) {
    catat("subscribe");
    if (!opsi || opsi.userVisibleOnly !== true) return Promise.reject(new DOMException("userVisibleOnly wajib", "NotAllowedError"));
    if (Notification.permission !== "granted") return Promise.reject(new DOMException("Registration failed - permission denied", "AbortError"));
    const k = opsi.applicationServerKey;
    const kunci = Array.from(k instanceof ArrayBuffer ? new Uint8Array(k) : new Uint8Array(k.buffer, k.byteOffset, k.byteLength));
    if (kunci.length !== 65 || kunci[0] !== 4) return Promise.reject(new DOMException("kunci server tidak valid", "InvalidAccessError"));
    const s = { endpoint: "https://fcm.googleapis.com/fcm/send/uji-e2e-" + Math.random().toString(36).slice(2, 12), kunci };
    localStorage.setItem(SIMPAN, JSON.stringify(s));
    return Promise.resolve(buat(s));
  };
  PushManager.prototype.getSubscription = function () {
    const s = JSON.parse(localStorage.getItem(SIMPAN) || "null");
    return Promise.resolve(s ? buat(s) : null);
  };
}

describe("Notifikasi push di GitHub Pages (E2E)", () => {
  let browser;
  let api;
  let web;
  const g = createGas({ echoErrors: true });
  const t = {};
  before(async () => {
    t.demo = seedDemo(g);
    api = await serverApi(g);
    web = await serverStatis(susunPages(api.url));
    browser = await chromium.launch({ channel: "chromium" });
    const r = g.call("auth.login", null, { username: "admin", sandi: "admin123" });
    assert.equal(r.ok, true);
    t.admin = r.data.token;
  });
  after(async () => {
    await browser?.close();
    api?.server.close();
    web?.server.close();
  });

  const langganan = () => {
    g.ctx.dbReset_();
    const rows = JSON.parse(JSON.stringify(g.ctx.dbSemua_("LanggananPush")));
    g.ctx.dbReset_();
    return rows;
  };
  async function konteks({ userAgent, izin = true, init = [] } = {}) {
    const ctx = await browser.newContext({ userAgent, viewport: userAgent ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    if (izin) await ctx.grantPermissions(["notifications"], { origin: web.asal });
    await ctx.addInitScript(tiruPushManager);
    for (const s of init) await ctx.addInitScript(s);
    const page = await ctx.newPage();
    page.galat = [];
    page.on("pageerror", (e) => page.galat.push(e.message));
    page.on("console", (m) => m.type() === "error" && page.galat.push(m.text()));
    await page.goto(web.url);
    await page.locator("#username").waitFor();
    return { ctx, page };
  }
  async function masuk(page, user, sandi) {
    await page.fill("#username", user);
    await page.fill("#sandi", sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator(".nav a").first().waitFor();
  }
  async function keNotifikasi(page) {
    // Lonceng di bilah atas (HP) atau menu samping (komputer).
    await page.locator(await page.locator("#btn-notif").isVisible() ? "#btn-notif" : ".nav a[data-r=notifikasi]").click();
    await page.waitForFunction(() => S.route && S.route.name === "notifikasi" && !document.querySelector("#view .loading"));
  }
  const kartu = (page, status) => page.locator(`#kartu-push .kartu-push[data-status="${status}"]`);
  async function toast(page, re) {
    try {
      await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
    } catch {
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(await page.locator(".toast").allInnerTexts())} · galat: ${JSON.stringify(page.galat)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png` });
  }
  const isiIdb = (page) =>
    page.evaluate(() => new Promise((ok, gagal) => {
      const buka = indexedDB.open("nura-push", 1);
      buka.onupgradeneeded = () => buka.result.createObjectStore("kv");
      buka.onerror = () => gagal(buka.error);
      buka.onsuccess = () => {
        const s = buka.result.transaction("kv").objectStore("kv");
        const o = {};
        const q = s.openCursor();
        q.onsuccess = () => {
          const c = q.result;
          if (!c) return buka.result.close(), ok(o);
          o[c.key] = c.value;
          c.continue();
        };
      };
    }));
  const hitung = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("__uji_hitung") || "{}"));
  const alamatLangganan = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem("__uji_langganan") || "null") || {}).endpoint || "");

  /** Pengirim push ke service worker halaman ini lewat CDP (seperti layanan push browser). */
  async function pengirimPush(ctx, page) {
    const cdp = await ctx.newCDPSession(page);
    const regs = new Map();
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => e.registrations.forEach((r) => regs.set(r.registrationId, r)));
    await cdp.send("ServiceWorker.enable");
    return async () => {
      let reg = null;
      for (let i = 0; i < 100 && !reg; i++) {
        reg = [...regs.values()].find((r) => !r.isDeleted && r.scopeURL === web.url) || null;
        if (!reg) await tidur(100);
      }
      assert.ok(reg, "service worker belum terdaftar");
      await cdp.send("ServiceWorker.deliverPushMessage", { origin: web.asal, registrationId: reg.registrationId, data: "" });
    };
  }
  const notifSw = (page) =>
    page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ judul: n.title, isi: n.body, tag: n.tag, wajibDiketuk: n.requireInteraction })));
  async function tungguNotif(page, cocok, ket) {
    for (let i = 0; i < 150; i++) {
      const n = (await notifSw(page)).find(cocok);
      if (n) return n;
      await tidur(100);
    }
    throw new Error(`Notifikasi ${ket} tidak muncul. Ada: ${JSON.stringify(await notifSw(page))} · galat: ${JSON.stringify(page.galat)}`);
  }
  const tutupNotif = (page) => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));
  /** Alamat yang dikirimi push oleh server selama fn berjalan. */
  async function pushSelama(fn) {
    const awal = g.pushApi.permintaan.length;
    await fn();
    return g.pushApi.permintaan.slice(awal).map((r) => r.url);
  }

  it("komputer (Chrome): aktifkan, push dari server ditampilkan service worker tanpa dobel, kirim uji, matikan, keluar akun melepas langganan", async () => {
    const { ctx, page } = await konteks();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const kirimPush = await pengirimPush(ctx, page);
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    await kartu(page, "belum").waitFor();
    assert.match(await kartu(page, "belum").innerText(), /walaupun Nura LMS ditutup/);
    await foto(page, "push-belum");

    // Aktifkan: izin (sudah diberikan) → berlangganan dengan kunci server → terdaftar di server.
    await page.locator("[data-push=aktifkan]").click();
    await toast(page, "Notifikasi push aktif di perangkat ini.");
    await kartu(page, "aktif").waitFor();
    await foto(page, "push-aktif");
    const alamat = await alamatLangganan(page);
    assert.match(alamat, /^https:\/\/fcm\.googleapis\.com\/fcm\/send\/uji-e2e-/);
    const ahmad = g.call("auth.saya", await page.evaluate(() => S.token), {}).data.user;
    const baris = langganan().filter((l) => l.endpoint === alamat);
    assert.equal(baris.length, 1);
    assert.equal(baris[0].userId, ahmad.id);
    assert.equal(baris[0].perangkat, "Linux · Chrome");
    const kunciServer = g.call("push.kunci", t.admin, {}).data.kunci;
    let idb = await isiIdb(page);
    assert.equal(idb.token, await page.evaluate(() => localStorage.getItem("nura_lms_token")));
    assert.equal(idb.api, api.url);
    assert.equal(idb.kunci, kunciServer);
    assert.equal(idb.perangkat, "Linux · Chrome");
    // Notifikasi yang sudah ada saat diaktifkan tidak dimunculkan lagi oleh service worker.
    assert.equal(idb.sejak || "", g.call("notif.ringkas", idb.token, {}).data.terakhir || "");
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_push")), ahmad.id);
    assert.deepEqual(await hitung(page), { subscribe: 1 });

    // Admin mengirim pesan ke ahmad (LMS ahmad terbuka di Beranda): server mengirim push ke perangkat ini,
    // service worker mengambil isinya dan menampilkannya; halaman tidak memunculkan kotak/bunyi kedua.
    await page.evaluate(() => go("beranda", {}));
    await page.waitForFunction(() => S.route.name === "beranda" && !document.querySelector("#view .loading"));
    const ke = await pushSelama(() => {
      const r = g.call("notif.kirim", t.admin, { judul: "Les Matematika pindah ke Ruang Ibnu Sina", pesan: "Mulai pukul 16.00 di Ruang Ibnu Sina.", sasaran: "PENGGUNA", sasaranIds: [ahmad.id] });
      assert.equal(r.ok, true, r.error);
    });
    assert.deepEqual(ke, [alamat], "push hanya ke perangkat penerima");
    await kirimPush();
    const n = await tungguNotif(page, (x) => /Ruang Ibnu Sina/.test(x.judul), "pesan admin");
    assert.equal(n.judul, "📢 Les Matematika pindah ke Ruang Ibnu Sina");
    assert.equal(n.isi, "Mulai pukul 16.00 di Ruang Ibnu Sina.");
    assert.match(n.tag, /^nura-/);
    const idNotif = n.tag.slice("nura-".length);
    await page.waitForFunction((id) => !!PUSH_WEB.dariPush[id], idNotif);
    await page.waitForFunction(() => NOTIF.contoh && /Ruang Ibnu Sina/.test(NOTIF.contoh.judul)); // halaman sudah memeriksa ulang
    await tidur(300);
    assert.equal(await page.locator(".toast.notif", { hasText: "Ruang Ibnu Sina" }).count(), 0, "tidak ditampilkan dua kali");
    idb = await isiIdb(page);
    assert.ok(idb.sejak >= g.call("notif.ringkas", idb.token, {}).data.terakhir, "service worker mencatat notifikasi terakhir");

    // Push berikutnya tanpa pesan baru (mis. sudah dimunculkan): tetap tampil sesuatu (wajib di iPhone).
    await tutupNotif(page);
    await kirimPush();
    const umum = await tungguNotif(page, (x) => x.tag === "nura-umum", "umum");
    assert.match(umum.isi, /^(Ada \d+ pemberitahuan belum dibaca\.|Pemberitahuan terbaru sudah dibaca)/);

    // Sesi di perangkat ini berakhir: notifikasi tetap muncul dan mengajak masuk kembali.
    await tutupNotif(page);
    await page.evaluate(() => pushSimpanIdb({ token: "x".repeat(40) }));
    await kirimPush();
    assert.match((await tungguNotif(page, (x) => x.tag === "nura-umum", "sesi berakhir")).isi, /Sesi login di perangkat ini sudah berakhir/);
    await page.evaluate(() => pushSimpanIdb({ token: S.token }));

    // Kirim uji dari kartu: server menandai hasilnya, push uji tampil.
    await tutupNotif(page);
    await keNotifikasi(page);
    const keUji = await pushSelama(async () => {
      await kartu(page, "aktif").locator("[data-push=uji]").click();
      await toast(page, /Notifikasi uji diterima layanan push \(fcm\.googleapis\.com\)/);
    });
    assert.deepEqual(keUji, [alamat]);
    await page.locator(".kartu-push[data-status=aktif]", { hasText: /Uji terakhir .*: diterima layanan push\./ }).waitFor();
    await kirimPush();
    assert.equal((await tungguNotif(page, (x) => /Uji notifikasi push/.test(x.judul), "uji")).judul, "🔔 Uji notifikasi push");

    // Matikan: langganan dilepas di browser & server.
    await kartu(page, "aktif").locator("[data-push=matikan]").click();
    await page.locator(".modal-foot button", { hasText: "Matikan" }).click();
    await toast(page, "Notifikasi push di perangkat ini dimatikan.");
    await kartu(page, "belum").waitFor();
    assert.equal(langganan().filter((l) => l.endpoint === alamat).length, 0);
    assert.deepEqual(await hitung(page), { subscribe: 1, unsubscribe: 1 });
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_push")), null);
    assert.equal((await isiIdb(page)).token, undefined, "token tidak tertinggal untuk service worker");

    // Aktifkan lagi, lalu layanan push mengganti alamat (pushsubscriptionchange di service worker).
    await kartu(page, "belum").locator("[data-push=aktifkan]").click();
    await kartu(page, "aktif").waitFor();
    const alamat2 = await alamatLangganan(page);
    assert.notEqual(alamat2, alamat);
    const sw = ctx.serviceWorkers().find((w) => w.url() === web.url + "sw.js");
    assert.ok(sw, "service worker");
    const alamat3 = "https://fcm.googleapis.com/fcm/send/uji-e2e-pengganti";
    await sw.evaluate((x) => gantiLangganan({ oldSubscription: { endpoint: x.lama }, newSubscription: { endpoint: x.baru } }), { lama: alamat2, baru: alamat3 });
    assert.deepEqual(langganan().filter((l) => l.userId === ahmad.id).map((l) => [l.endpoint, l.perangkat]), [[alamat3, "Linux · Chrome"]]);
    await page.evaluate((baru) => {
      const s = JSON.parse(localStorage.getItem("__uji_langganan"));
      s.endpoint = baru;
      localStorage.setItem("__uji_langganan", JSON.stringify(s));
    }, alamat3);

    // Keluar akun: langganan perangkat ini dilepas sebelum token dihapus.
    await page.click("#btn-keluar");
    await page.locator(".modal-foot button", { hasText: "Keluar" }).click();
    await page.locator("#username").waitFor();
    assert.equal(langganan().filter((l) => l.userId === ahmad.id).length, 0, "akun yang keluar tidak dikirimi push lagi");
    assert.deepEqual(await hitung(page), { subscribe: 2, unsubscribe: 2 });
    assert.equal((await isiIdb(page)).token, undefined);
    assert.ok(api.aksi.lastIndexOf("push.hapus") < api.aksi.lastIndexOf("auth.logout"), "dilepas sebelum token dihapus");

    // Pengguna lain di perangkat yang sama mulai dari awal.
    await masuk(page, "rina", "trainer123");
    await keNotifikasi(page);
    await kartu(page, "belum").waitFor();
    assert.deepEqual(page.galat, []);
    await ctx.close();
  });

  it("akun lain masuk di perangkat yang masih berlangganan untuk akun sebelumnya: langganan lama dilepas", async () => {
    const { ctx, page } = await konteks();
    await masuk(page, "siti", "siswa123");
    await keNotifikasi(page);
    await page.locator("[data-push=aktifkan]").click();
    await kartu(page, "aktif").waitFor();
    const alamat = await alamatLangganan(page);
    // Sesi siti berakhir di server (tanpa tombol Keluar), lalu ahmad masuk di perangkat ini.
    await page.evaluate(() => { simpanToken(""); S.user = null; renderLogin(); });
    await masuk(page, "ahmad", "siswa123");
    await page.waitForFunction(() => !localStorage.getItem("nura_push"));
    await page.waitForFunction(() => !localStorage.getItem("__uji_langganan"));
    for (let i = 0; i < 50 && langganan().some((l) => l.endpoint === alamat); i++) await tidur(100);
    assert.equal(langganan().filter((l) => l.endpoint === alamat).length, 0);
    await keNotifikasi(page);
    await kartu(page, "belum").waitFor();
    assert.deepEqual(page.galat, []);
    await ctx.close();
  });

  it("iPhone: Safari biasa diarahkan ke Layar Utama; dari Layar Utama dapat diaktifkan; iOS lama diberi tahu", async () => {
    // Safari biasa (bukan dari ikon Layar Utama): Apple hanya mengizinkan push untuk aplikasi web di Layar Utama.
    let { ctx, page } = await konteks({ userAgent: IPHONE });
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    const k = kartu(page, "ios-safari");
    await k.waitFor();
    assert.match(await k.innerText(), /Tambahkan ke Layar Utama[\s\S]*iOS 16\.4/);
    await foto(page, "push-iphone-safari");
    await k.locator("[data-push=panduan]").click();
    await page.locator(".modal", { hasText: "Pasang Nura LMS di iPhone" }).waitFor();
    assert.equal(await hitung(page).then((h) => h.subscribe || 0), 0);
    assert.deepEqual(page.galat, []);
    await ctx.close();

    // Dibuka dari ikon Layar Utama (navigator.standalone): kartu aktivasi biasa, nama perangkat jelas.
    const layarUtama = () => Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
    ({ ctx, page } = await konteks({ userAgent: IPHONE, init: [layarUtama] }));
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    await page.locator("[data-push=aktifkan]").click();
    await kartu(page, "aktif").waitFor();
    await foto(page, "push-iphone-aktif");
    const alamat = await alamatLangganan(page);
    assert.equal(langganan().find((l) => l.endpoint === alamat).perangkat, "iPhone · Layar Utama");
    await page.evaluate(() => pushMatikan());
    assert.equal(langganan().filter((l) => l.endpoint === alamat).length, 0);
    assert.deepEqual(page.galat, []);
    await ctx.close();

    // iOS sebelum 16.4: aplikasi web di Layar Utama belum mengenal PushManager.
    const tanpaPush = () => { delete window.PushManager; };
    ({ ctx, page } = await konteks({ userAgent: IPHONE.replace(/18_5/g, "16_2").replace("18.5", "16.2"), init: [layarUtama, tanpaPush] }));
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    assert.match(await kartu(page, "ios-lama").innerText(), /16\.4 atau lebih baru/);
    assert.deepEqual(page.galat, []);
    await ctx.close();
  });

  it("izin diblokir, aplikasi Android, dan server yang belum diperbarui", async () => {
    // Izin belum diberikan dan ditolak saat diminta: pesan cara mengizinkan, tidak berlangganan.
    let { ctx, page } = await konteks({ izin: false });
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    assert.equal(await page.locator("#izin-notif").count(), 0, "kartu push menggantikan tombol notifikasi selama LMS terbuka");
    await page.locator("[data-push=aktifkan]").click();
    await toast(page, /diblokir|belum diberikan/);
    assert.equal((await hitung(page)).subscribe || 0, 0);
    if ((await page.evaluate(() => Notification.permission)) === "denied") {
      assert.match(await kartu(page, "diblokir").innerText(), /ikon 🔒/);
    } else {
      await kartu(page, "belum").waitFor();
    }
    assert.deepEqual(page.galat, []);
    await ctx.close();

    // Aplikasi Android punya notifikasi latar belakangnya sendiri: tanpa kartu push, tanpa langganan.
    const aplikasiAndroid = () => { window.NuraHP = { notifikasi: true, versi: "1.5.0", izin: true, bunyi: true, latar: true, otomatis: false }; };
    ({ ctx, page } = await konteks({ userAgent: ANDROID + " NuraLMS-Android/1.5.0", init: [aplikasiAndroid] }));
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    await page.locator(".notif-list, .empty").first().waitFor();
    assert.equal(await page.locator("#kartu-push").count(), 0);
    assert.ok(!api.aksi.slice(-5).some((a) => /^push\./.test(a)));
    await ctx.close();

    // Server Apps Script masih versi lama (belum mengenal push.*): admin diberi cara memperbarui, siswa diberi tahu.
    api.tolakPush = true;
    try {
      ({ ctx, page } = await konteks());
      await masuk(page, "admin", "admin123");
      await keNotifikasi(page);
      const k = kartu(page, "server-lama");
      await k.waitFor();
      assert.match(await k.innerText(), /versi 1\.11\.0 atau lebih baru/);
      await k.locator("[data-push=server]").click();
      await page.locator(".modal", { hasText: "Server LMS perlu diperbarui" }).waitFor();
      await ctx.close();

      ({ ctx, page } = await konteks());
      await masuk(page, "ahmad", "siswa123");
      await keNotifikasi(page);
      assert.match(await kartu(page, "server-lama").innerText(), /Minta admin memperbarui server/);
      assert.equal(await page.locator("[data-push=server]").count(), 0);
      await ctx.close();
    } finally {
      api.tolakPush = false;
    }
  });
});
