/**
 * Uji end-to-end notifikasi push (Web Push) di versi GitHub Pages: kartu "Aktifkan notifikasi push" di halaman
 * Notifikasi, langganan perangkat di server, push konfirmasi, pesan yang isinya ikut di dalam push dan langsung
 * tampil (walau server sedang macet), push kosong yang isinya diambil dari server, kirim uji, matikan, keluar akun,
 * serta keadaan iPhone (Safari biasa, Layar Utama, iOS lama), izin diblokir, aplikasi Android, dan server lama.
 *
 * Layanan push sungguhan (Apple/Google) tidak dapat dihubungi dari sini: PushManager di halaman ditiru (alamat
 * langganan fcm.googleapis.com palsu, kunci enkripsi sungguhan dari harness). Push dari server diterima layanan push
 * tiruan di harness, yang membuka enkripsinya seperti browser, lalu isinya diteruskan ke service worker lewat Chrome
 * DevTools Protocol (ServiceWorker.deliverPushMessage).
 * Memakai Chromium "headless baru" (channel chromium): headless shell selalu menolak izin notifikasi.
 */
import { describe, it, before, after, afterEach } from "node:test";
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
 * dipanggil; api.tolakPush = true meniru server lama yang belum mengenal aksi push.*; api.macet = true menahan
 * semua permintaan sampai api.lancar() dipanggil.
 */
function serverApi(g) {
  const hasil = new Map();
  let n = 0;
  let port = 0;
  const cors = { "Access-Control-Allow-Origin": "*" };
  let tertahan = [];
  const api = { aksi: [], tolakPush: false, macet: false };
  api.lancar = () => {
    api.macet = false;
    tertahan.splice(0).forEach((lanjut) => lanjut());
  };
  api.server = http.createServer(async (req, res) => {
    if (api.macet) await new Promise((ok) => tertahan.push(ok));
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
    toJSON: () => ({ endpoint: s.endpoint, keys: s.keys }),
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
    return window.__uji_kunci(s.endpoint).then((keys) => {
      s.keys = keys;
      localStorage.setItem(SIMPAN, JSON.stringify(s));
      return buat(s);
    });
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

  // Server yang ditahan (api.macet) dilepas lagi walau tesnya gagal di tengah jalan.
  afterEach(() => api.lancar());

  const langganan = () => {
    g.ctx.dbReset_();
    const rows = JSON.parse(JSON.stringify(g.ctx.dbSemua_("LanggananPush")));
    g.ctx.dbReset_();
    return rows;
  };
  async function konteks({ userAgent, izin = true, init = [] } = {}) {
    const ctx = await browser.newContext({ userAgent, viewport: userAgent ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    if (izin) await ctx.grantPermissions(["notifications"], { origin: web.asal });
    await ctx.exposeFunction("__uji_kunci", (alamat) => g.pushApi.perangkat(alamat));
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

  /** Pengirim push ke service worker halaman ini lewat CDP (seperti layanan push browser). req = push dari server; tanpa req: push kosong. */
  async function pengirimPush(ctx, page) {
    const cdp = await ctx.newCDPSession(page);
    const regs = new Map();
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => e.registrations.forEach((r) => regs.set(r.registrationId, r)));
    await cdp.send("ServiceWorker.enable");
    return async (req) => {
      let reg = null;
      for (let i = 0; i < 100 && !reg; i++) {
        reg = [...regs.values()].find((r) => !r.isDeleted && r.scopeURL === web.url) || null;
        if (!reg) await tidur(100);
      }
      assert.ok(reg, "service worker belum terdaftar");
      await cdp.send("ServiceWorker.deliverPushMessage", { origin: web.asal, registrationId: reg.registrationId, data: req && req.isi ? JSON.stringify(req.isi) : "" });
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
  /** Push yang dikirim server selama fn berjalan. */
  async function pushSelama(fn) {
    const awal = g.pushApi.permintaan.length;
    await fn();
    return g.pushApi.permintaan.slice(awal);
  }
  const alamatPush = (daftar) => daftar.map((r) => r.url);
  const kirimPesan = (isi) => {
    const r = g.call("notif.kirim", t.admin, { sasaran: "PENGGUNA", ...isi });
    assert.equal(r.ok, true, r.error);
  };
  async function sampai(fn, ket) {
    for (let i = 0; i < 100; i++) {
      if (await fn()) return;
      await tidur(100);
    }
    throw new Error("Belum terjadi: " + ket);
  }
  /** Ketuk "Aktifkan", lalu teruskan push konfirmasi dari server ke service worker: isi pesan mulai ikut di dalam push. */
  async function aktifkan(page, kirimPush) {
    const awal = g.pushApi.permintaan.length;
    await page.locator("[data-push=aktifkan]").click();
    await kartu(page, "aktif").waitFor();
    const alamat = await alamatLangganan(page);
    const [konfirmasi, ...lain] = g.pushApi.permintaan.slice(awal);
    assert.equal(lain.length, 0);
    assert.equal(konfirmasi.url, alamat);
    assert.equal(konfirmasi.isi.siap, langganan().find((l) => l.endpoint === alamat).id);
    if (!kirimPush) return alamat;
    await kirimPush(konfirmasi);
    const n = await tungguNotif(page, (x) => /Notifikasi langsung aktif/.test(x.judul), "konfirmasi");
    assert.match(n.isi, /langsung muncul di perangkat ini, walaupun Nura LMS ditutup/);
    await page.locator(".kartu-push[data-status=aktif][data-siap]", { hasText: "langsung muncul walaupun Nura LMS ditutup" }).waitFor();
    assert.equal(langganan().find((l) => l.endpoint === alamat).siap, true);
    await tutupNotif(page);
    return alamat;
  }

  it("komputer (Chrome): aktifkan, isi push langsung ditampilkan tanpa dobel, push kosong, kirim uji, matikan, keluar akun melepas langganan", async () => {
    const { ctx, page } = await konteks();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const kirimPush = await pengirimPush(ctx, page);
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    await kartu(page, "belum").waitFor();
    assert.match(await kartu(page, "belum").innerText(), /walaupun Nura LMS ditutup/);
    await foto(page, "push-belum");

    // Aktifkan: izin (sudah diberikan) → berlangganan dengan kunci server → terdaftar di server → push konfirmasi
    // dibuka service worker dan dilaporkan ke server.
    const alamat = await aktifkan(page, kirimPush);
    await toast(page, "Notifikasi push aktif di perangkat ini.");
    await foto(page, "push-aktif");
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
    assert.deepEqual([idb.uid, idb.sw], [ahmad.id, 2]);
    // Notifikasi yang sudah ada saat diaktifkan tidak dimunculkan lagi oleh service worker.
    assert.equal(idb.sejak || "", g.call("notif.ringkas", idb.token, {}).data.terakhir || "");
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_push")), ahmad.id);
    assert.deepEqual(await hitung(page), { subscribe: 1 });

    // Admin mengirim pesan ke ahmad (LMS ahmad terbuka di Beranda). Isinya ikut di dalam push: langsung tampil sebagai
    // notifikasi dan di halaman yang terbuka, walaupun server sedang macet. Tidak ada kotak/bunyi kedua dari halaman.
    await page.evaluate(() => go("beranda", {}));
    await page.waitForFunction(() => S.route.name === "beranda" && !document.querySelector("#view .loading") && !NOTIF.sibuk);
    assert.equal(await page.evaluate(() => jedaNotif()), 90000, "push aktif: halaman cukup bertanya sesekali");
    const ke = await pushSelama(() => kirimPesan({ judul: "Les Matematika pindah ke Ruang Ibnu Sina", pesan: "Mulai pukul 16.00 di Ruang Ibnu Sina.", sasaranIds: [ahmad.id] }));
    assert.deepEqual(alamatPush(ke), [alamat], "push hanya ke perangkat penerima");
    api.macet = true;
    const lencana = await page.evaluate(() => NOTIF.baru);
    await kirimPush(ke[0]);
    const n = await tungguNotif(page, (x) => /Ruang Ibnu Sina/.test(x.judul), "pesan admin");
    assert.equal(n.judul, "📢 Les Matematika pindah ke Ruang Ibnu Sina");
    assert.equal(n.isi, "Mulai pukul 16.00 di Ruang Ibnu Sina.");
    assert.match(n.tag, /^nura-/);
    const idNotif = n.tag.slice("nura-".length);
    await page.waitForFunction((id) => !!PUSH_WEB.dariPush[id], idNotif);
    await page.locator("#banner-notif", { hasText: "Les Matematika pindah ke Ruang Ibnu Sina" }).waitFor();
    assert.equal(await page.evaluate(() => NOTIF.baru), lencana + 1);
    assert.equal(await page.locator("#btn-notif [data-notif-lencana], .nav a[data-r=notifikasi] [data-notif-lencana]").first().textContent(), String(lencana + 1));
    await foto(page, "push-langsung");
    api.lancar();
    await page.waitForFunction(() => !NOTIF.sibuk && NOTIF.terakhir); // halaman sudah mencocokkan dengan server
    await tidur(300);
    assert.equal(await page.evaluate(() => NOTIF.baru), g.call("notif.ringkas", idb.token, {}).data.baru);
    assert.equal(await page.locator(".toast.notif", { hasText: "Ruang Ibnu Sina" }).count(), 0, "tidak ditampilkan dua kali");
    idb = await isiIdb(page);
    assert.equal(idb.lencana, await page.evaluate(() => NOTIF.baru), "service worker melanjutkan hitungan lencana dari halaman");
    assert.ok(idb.tampil.includes(idNotif));

    // Push yang sama tiba dua kali: diperbarui di tempat. Push untuk akun lain: isinya tidak ditampilkan.
    await kirimPush(ke[0]);
    await tidur(300);
    assert.equal((await notifSw(page)).filter((x) => x.tag === n.tag).length, 1);
    assert.equal((await isiIdb(page)).lencana, idb.lencana);
    await kirimPush({ isi: { ...ke[0].isi, u: "Ulain", item: [{ ...ke[0].isi.item[0], id: "Nlain", judul: "Rahasia akun lain" }] } });
    assert.equal((await tungguNotif(page, (x) => x.tag === "nura-umum", "akun lain")).isi, "Ada pemberitahuan baru. Ketuk untuk membuka.");
    assert.ok(!(await notifSw(page)).some((x) => /Rahasia/.test(x.judul)));

    // Push tanpa isi (layanan push menolak isinya): service worker mengambil pesannya dari server.
    await tutupNotif(page);
    g.pushApi.balas = (r) => (r.payload === "" ? null : { kode: 400, isi: "ditolak" });
    const kosong = await pushSelama(() => kirimPesan({ judul: "Tugas Fisika dikumpulkan besok", pesan: "Paling lambat pukul 20.00.", sasaranIds: [ahmad.id] }));
    g.pushApi.balas = null;
    assert.deepEqual(kosong.map((r) => r.payload === ""), [false, true]);
    await kirimPush();
    assert.equal((await tungguNotif(page, (x) => /Tugas Fisika/.test(x.judul), "push kosong")).isi, "Paling lambat pukul 20.00.");
    await page.waitForFunction(() => NOTIF.contoh && /Tugas Fisika/.test(NOTIF.contoh.judul));
    await page.waitForFunction(() => !NOTIF.sibuk);
    assert.equal(await page.locator(".toast.notif", { hasText: "Tugas Fisika" }).count(), 0);
    assert.ok(!(await notifSw(page)).some((x) => /Ibnu Sina/.test(x.judul)), "yang sudah muncul lewat push berisi tidak dimunculkan lagi");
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
    assert.deepEqual(alamatPush(keUji), [alamat]);
    await page.locator(".kartu-push[data-status=aktif]", { hasText: /Uji terakhir .*: diterima layanan push\./ }).waitFor();
    await kirimPush(keUji[0]);
    assert.equal((await tungguNotif(page, (x) => /Uji notifikasi push/.test(x.judul), "uji")).judul, "🔔 Uji notifikasi push");

    // Matikan: langganan dilepas di browser & server.
    await kartu(page, "aktif").locator("[data-push=matikan]").click();
    await page.locator(".modal-foot button", { hasText: "Matikan" }).click();
    await toast(page, "Notifikasi push di perangkat ini dimatikan.");
    await kartu(page, "belum").waitFor();
    assert.equal(langganan().filter((l) => l.endpoint === alamat).length, 0);
    assert.deepEqual(await hitung(page), { subscribe: 1, unsubscribe: 1 });
    assert.equal(await page.evaluate(() => localStorage.getItem("nura_push")), null);
    idb = await isiIdb(page);
    assert.deepEqual([idb.token, idb.uid], [undefined, "-"], "token tidak tertinggal untuk service worker; push yang menyusul tidak menampilkan isi");

    // Aktifkan lagi, lalu layanan push mengganti alamat (pushsubscriptionchange di service worker).
    const alamat2 = await aktifkan(page, kirimPush);
    assert.notEqual(alamat2, alamat);
    const sw = ctx.serviceWorkers().find((w) => w.url() === web.url + "sw.js");
    assert.ok(sw, "service worker");
    const alamat3 = "https://fcm.googleapis.com/fcm/send/uji-e2e-pengganti";
    const kunci3 = g.pushApi.perangkat(alamat3);
    const [konfirmasi3] = await pushSelama(() => sw.evaluate((x) => gantiLangganan({ oldSubscription: { endpoint: x.lama }, newSubscription: { endpoint: x.baru, toJSON: () => ({ keys: x.keys }) } }), { lama: alamat2, baru: alamat3, keys: kunci3 }));
    assert.deepEqual(langganan().filter((l) => l.userId === ahmad.id).map((l) => [l.endpoint, l.perangkat, l.p256dh]), [[alamat3, "Linux · Chrome", kunci3.p256dh]]);
    assert.equal(konfirmasi3.url, alamat3);
    assert.ok(konfirmasi3.isi.siap);
    await page.evaluate((baru) => {
      const s = JSON.parse(localStorage.getItem("__uji_langganan"));
      s.endpoint = baru;
      localStorage.setItem("__uji_langganan", JSON.stringify(s));
    }, alamat3);

    // Keluar akun: halaman masuk langsung tampil; di latar belakang langganan perangkat ini dilepas sebelum sesinya diakhiri.
    const sebelumKeluar = api.aksi.length;
    await page.click("#btn-keluar");
    await page.locator(".modal-foot button", { hasText: "Keluar" }).click();
    await page.locator("#username").waitFor();
    for (let i = 0; i < 50 && !api.aksi.slice(sebelumKeluar).includes("auth.logout"); i++) await tidur(100);
    assert.deepEqual(api.aksi.slice(sebelumKeluar).filter((a) => /^(push|auth)\./.test(a)), ["push.hapus", "auth.logout"], "dilepas sebelum token dihapus");
    assert.equal(langganan().filter((l) => l.userId === ahmad.id).length, 0, "akun yang keluar tidak dikirimi push lagi");
    assert.deepEqual(await hitung(page), { subscribe: 2, unsubscribe: 2 });
    assert.equal((await isiIdb(page)).token, undefined);

    // Pengguna lain di perangkat yang sama mulai dari awal.
    await masuk(page, "rina", "trainer123");
    await keNotifikasi(page);
    await kartu(page, "belum").waitFor();
    assert.deepEqual(page.galat, []);
    await ctx.close();
  });

  it("setelah pembaruan atau masuk lagi: perangkat mendaftar ulang sendiri dengan kunci enkripsinya; langganan yang dicabut browser dibuat lagi", async () => {
    const { ctx, page } = await konteks();
    const kirimPush = await pengirimPush(ctx, page);
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    const alamat = await aktifkan(page);
    const baris = (x) => langganan().find((l) => l.endpoint === x);
    const muatUlang = async () => {
      await page.reload();
      await page.locator(".nav a").first().waitFor();
    };
    // Tidak ada yang berubah: tidak mendaftar ulang.
    let n = api.aksi.filter((a) => a === "push.daftar").length;
    await muatUlang();
    await tidur(700);
    assert.equal(api.aksi.filter((a) => a === "push.daftar").length, n);

    // Perangkat dari versi 1.11 (tanpa kunci di server, tanpa tanda versi): didaftarkan ulang begitu LMS dibuka.
    const lamakan = async () => {
      g.ctx.dbReset_();
      g.ctx.denganKunci_(() => g.ctx.dbUbah_("LanggananPush", baris(alamat).id, { p256dh: "", auth: "", siap: false, sesi: "" }));
      g.ctx.dbReset_();
      await page.evaluate(() => localStorage.removeItem("nura_push_tanda"));
    };
    await lamakan();
    const [k] = await pushSelama(async () => {
      await muatUlang();
      await sampai(() => baris(alamat).p256dh, "kunci enkripsi terkirim ke server");
    });
    assert.equal(k.isi.siap, baris(alamat).id);
    assert.match(baris(alamat).sesi, /^[0-9a-f]{32}$/);

    // Push konfirmasinya tidak pernah tiba: diminta lagi saat LMS dibuka beberapa menit kemudian, bukan 12 jam lagi.
    const jumlahDaftar = () => api.aksi.filter((a) => a === "push.daftar").length;
    const belum = () => page.evaluate(() => localStorage.getItem("nura_push_belum"));
    const mundurkan = (menit) => page.evaluate((x) => localStorage.setItem("nura_push_segar", Date.now() - x * 60000), menit);
    await sampai(async () => (await belum()) === "1", "ditandai menunggu konfirmasi");
    n = jumlahDaftar();
    await muatUlang();
    await tidur(700);
    assert.equal(jumlahDaftar(), n, "baru saja mendaftar");
    await mundurkan(6);
    const [k2] = await pushSelama(async () => {
      await muatUlang();
      await sampai(() => jumlahDaftar() > n, "mendaftar lagi");
    });
    await kirimPush(k2);
    await sampai(() => baris(alamat).siap, "dikonfirmasi");
    await sampai(async () => (await belum()) === null, "tidak menunggu lagi");
    n = jumlahDaftar();
    await mundurkan(6);
    await muatUlang();
    await tidur(700);
    assert.equal(jumlahDaftar(), n, "sudah dikonfirmasi: cukup dicocokkan setiap 12 jam");

    // Service worker lama masih aktif sesaat setelah pembaruan: kunci baru dikirim setelah yang baru mengambil alih.
    await lamakan();
    await page.evaluate(() => pushSimpanIdb({ sw: null }));
    n = api.aksi.filter((a) => a === "push.daftar").length;
    await page.evaluate(() => pushSegarkan());
    await tidur(900);
    assert.equal(api.aksi.filter((a) => a === "push.daftar").length, n, "menunggu service worker baru");
    await page.evaluate(() => pushSimpanIdb({ sw: 2 }));
    await sampai(() => baris(alamat).p256dh, "kunci enkripsi terkirim setelah service worker baru aktif");

    // Masuk lagi (sesi baru) di perangkat yang sama: langganan mengikuti sesi yang baru.
    const sesi = baris(alamat).sesi;
    await page.evaluate(() => { simpanToken(""); S.user = null; renderLogin(); });
    await masuk(page, "ahmad", "siswa123");
    await sampai(() => baris(alamat).sesi !== sesi, "sesi langganan diperbarui");

    // Browser mencabut langganan, izinnya masih ada: dibuat lagi saat LMS dibuka.
    await page.evaluate(() => localStorage.removeItem("__uji_langganan"));
    await muatUlang();
    await sampai(async () => (await alamatLangganan(page)) && baris(await alamatLangganan(page)), "langganan pengganti");
    assert.notEqual(await alamatLangganan(page), alamat);
    g.ctx.dbReset_();
    g.ctx.denganKunci_(() => g.ctx.dbUbah_("LanggananPush", baris(alamat).id, { diperbarui: new Date(Date.now() - 11 * 60000).toISOString() }));
    g.ctx.dbReset_();
    g.pushApi.balas = (r) => (r.url === alamat ? { kode: 410, isi: "" } : null);
    kirimPesan({ judul: "Alamat lama", pesan: "Sudah tidak berlaku.", sasaranIds: [baris(alamat).userId] });
    g.pushApi.balas = null;
    assert.equal(baris(alamat), undefined);
    assert.deepEqual(page.galat, []);
    await page.evaluate(() => pushMatikan());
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
    const kirimPush = await pengirimPush(ctx, page);
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    const alamat = await aktifkan(page, kirimPush);
    await foto(page, "push-iphone-aktif");
    assert.equal(langganan().find((l) => l.endpoint === alamat).perangkat, "iPhone · Layar Utama");
    // Pesan tiba saat LMS sedang dibuka di iPhone: halaman ikut menampilkan kotaknya, seketika, tanpa menunggu server.
    await page.evaluate(() => go("jadwal", {}));
    await page.waitForFunction(() => S.route.name === "jadwal" && !document.querySelector("#view .loading") && !NOTIF.sibuk);
    const ahmad = g.call("auth.saya", await page.evaluate(() => S.token), {}).data.user;
    const p = (await pushSelama(() => kirimPesan({ judul: "Tryout Sabtu pagi", pesan: "Pukul 08.00, bawa kartu peserta.", sasaranIds: [ahmad.id] }))).find((r) => r.url === alamat);
    api.macet = true;
    await kirimPush(p);
    await page.locator(".toast.notif", { hasText: "Tryout Sabtu pagi" }).waitFor();
    await tungguNotif(page, (x) => /Tryout Sabtu pagi/.test(x.judul), "di iPhone");
    await foto(page, "push-iphone-terbuka");
    api.lancar();
    await page.waitForFunction(() => !NOTIF.sibuk);
    await tidur(300);
    assert.equal(await page.locator(".toast.notif", { hasText: "Tryout Sabtu pagi" }).count(), 1);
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

  /**
   * JavaScript yang dijalankan aplikasi Android di halaman, diambil langsung dari kode Java-nya (rangkaian teks Java juga
   * ekspresi JavaScript yang sah): JS_SESI di MainActivity.java dan jsTiba di PushAturan.java.
   */
  function jsAplikasi() {
    const java = (f) => fs.readFileSync(path.join(ROOT, "android/app/src/main/java/id/nuraeducation/lms", f), "utf8");
    const sesi = /String JS_SESI = ([\s\S]*?);\n/.exec(java("MainActivity.java"))[1];
    const tiba = /static String jsTiba\(String item, String uid, long sampai\) \{\s*String isi = [^\n]*\n\s*return ([\s\S]*?);\n\s*\}/.exec(java("PushAturan.java"))[1];
    return {
      sesi: (status) => new Function("return " + sesi)().replace("%s", () => JSON.stringify(status)),
      tiba: (item, uid, sampai = Date.now() + 2000) =>
        new Function("isi", "uid", "sampai", "idPenggunaSah", "return " + tiba)(
          JSON.stringify(item).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"), uid, sampai, (u) => /^[A-Za-z0-9_-]{1,64}$/.test(u)),
    };
  }

  it("aplikasi Android 1.6+: push yang tiba saat aplikasi terbuka langsung tampil di halaman; sesi habis dibedakan dari keluar akun", async () => {
    const js = jsAplikasi();
    const status = { notifikasi: true, versi: "1.6.0", izin: true, bunyi: true, latar: true, otomatis: false, uji: true, cekHasil: "ok", push: "aktif", pushWaktu: 0, pushJeda: -1, pushKet: "", pushUji: 0, pushUjiKet: "" };
    const { ctx, page } = await konteks({ userAgent: ANDROID + " NuraLMS-Android/1.6.0" });
    const sesi = async (s = status) => JSON.parse(await page.evaluate(js.sesi(s)));
    const tiba = (item, uid, waktu) => page.evaluate(js.tiba(item, uid, waktu));
    // Aplikasi membaca sesi hanya saat riwayat halaman berubah (doUpdateVisitedHistory), bukan terus-menerus.
    let dibaca = {};
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) sesi().then((s) => { dibaca = s; }, () => {}); });

    // Sebelum masuk: tanpa sesi, dan halaman menolak pesan (aplikasi menampilkannya sebagai notifikasi HP).
    assert.deepEqual(await sesi(), { t: "", a: api.url, u: "", h: "" });
    assert.equal(await tiba([{ id: "x1", judul: "Belum masuk", pesan: "" }], ""), 0);
    await masuk(page, "siti", "siswa123");
    const uid = await page.evaluate(() => S.user.id);
    const s1 = await sesi();
    assert.match(s1.t, /^[0-9a-f]{64}$/);
    assert.deepEqual({ ...s1, t: "" }, { t: "", a: api.url, u: uid, h: "" });
    await sampai(() => dibaca.t === s1.t && dibaca.u === uid, "aplikasi mengetahui sesi setelah login");
    // Dibaca saat halaman baru mulai dimuat (skripnya belum berjalan): belum diketahui, bukan "keluar dari akun".
    await ctx.addInitScript(`try { window.__sesiAwal = ${js.sesi(status)}; } catch (e) { window.__sesiAwal = String(e); }`);
    await page.reload();
    await page.locator("#btn-notif").waitFor();
    assert.equal(await page.evaluate(() => window.__sesiAwal), "");
    assert.deepEqual(await sesi(), s1);
    assert.equal(await page.evaluate(() => jedaNotif()), 90000, "dengan push langsung, halaman cukup sesekali memeriksa server");
    await sesi({ ...status, push: "gagal" });
    assert.equal(await page.evaluate(() => jedaNotif()), 30000);

    // Pesan sungguhan dari server: halaman memunculkannya seketika dari isi push, walau server sedang macet, dan hanya sekali.
    await page.waitForFunction(() => NOTIF.sudah && !NOTIF.sibuk);
    const awal = await page.evaluate(() => NOTIF.baru);
    api.macet = true;
    kirimPesan({ sasaranIds: [uid], judul: "Kelas pindah ruang “B2” </script>", pesan: "Baris satu\u2028baris 'dua'\nbaris \"tiga\"" });
    g.ctx.dbReset_();
    const n = JSON.parse(JSON.stringify(g.ctx.dbSemua_("Notifikasi"))).find((x) => /B2/.test(x.judul));
    g.ctx.dbReset_();
    const item = { id: n.id, jenis: n.jenis, judul: n.judul, pesan: n.pesan, pengirim: "Admin", tampil: n.tampil, tautan: "", tautanId: "" };
    assert.equal(await tiba([item], "pengguna-lain"), 0, "akun lain");
    assert.equal(await tiba([item], uid, Date.now() - 1), 0, "terlambat: notifikasi HP sudah muncul");
    assert.equal(await page.locator(".toast.notif").count(), 0);
    assert.equal(await tiba([item], uid), 1);
    await page.locator(".toast.notif", { hasText: "Kelas pindah ruang “B2” </script>" }).waitFor({ timeout: 3000 });
    assert.equal(await page.evaluate(() => NOTIF.baru), awal + 1);
    assert.equal(await tiba([item], uid), 1);
    assert.equal(await page.locator(".toast.notif").count(), 1, "push yang sama tidak muncul dua kali");
    api.lancar();
    await page.waitForFunction(() => !NOTIF.sibuk && !NOTIF.ulang);
    assert.equal(await page.locator(".toast.notif").count(), 1, "pemeriksaan ke server tidak memunculkannya lagi");

    // Push tanpa isi: halaman memeriksa server saat itu juga.
    kirimPesan({ sasaranIds: [uid], judul: "Tanpa isi", pesan: "Diambil dari server" });
    assert.equal(await tiba([], uid), 1);
    await page.locator(".toast.notif", { hasText: "Tanpa isi" }).waitFor({ timeout: 5000 });

    // Sesi login habis sendiri (14 hari): ditandai, supaya aplikasi tetap menerima notifikasi langsung.
    g.ctx.dbReset_();
    g.ctx.denganKunci_(() => g.ctx.dbUbah_("Sesi", s1.t, { kedaluwarsa: new Date(Date.now() - 1000).toISOString() }));
    g.cacheStore.delete("sesi:" + s1.t);
    g.ctx.dbReset_();
    await page.evaluate(() => cekNotif(true));
    await page.locator("#form-login").waitFor();
    await sampai(() => dibaca.t === "" && dibaca.h === "1", "aplikasi langsung mengetahui sesinya habis");
    assert.deepEqual(await sesi(), { t: "", a: api.url, u: "", h: "1" });
    assert.equal(await tiba([item], uid), 0);
    await page.reload();
    await page.locator("#form-login").waitFor();
    assert.equal((await sesi()).h, "1", "tetap ditandai setelah aplikasi dibuka lagi");
    // Masuk lagi menghapus tandanya; keluar dari akun tidak menandai. Halamannya tetap #beranda, tetapi aplikasi harus
    // langsung mengetahui keduanya: HP didaftarkan atau dilepas saat itu juga, bukan setelah aplikasinya ditinggalkan.
    await sesi();
    const hash = await page.evaluate(() => location.hash);
    await masuk(page, "siti", "siswa123");
    assert.equal(await page.evaluate(() => location.hash), hash);
    await sampai(() => dibaca.t && dibaca.t !== s1.t && dibaca.u === uid && !dibaca.h, "aplikasi mengetahui sesi setelah login lagi");
    assert.equal((await sesi()).h, "");
    await page.evaluate(() => document.querySelector("#btn-keluar").click());
    await page.locator(".modal .btn", { hasText: "Keluar" }).last().click();
    await page.locator("#form-login").waitFor();
    await sampai(() => dibaca.t === "" && dibaca.u === "" && !dibaca.h, "aplikasi mengetahui pengguna keluar");
    assert.deepEqual(await sesi(), { t: "", a: api.url, u: "", h: "" });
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
    const sebelumAndroid = api.aksi.length;
    ({ ctx, page } = await konteks({ userAgent: ANDROID + " NuraLMS-Android/1.5.0", init: [aplikasiAndroid] }));
    await masuk(page, "ahmad", "siswa123");
    await keNotifikasi(page);
    await page.locator(".notif-list, .empty").first().waitFor();
    assert.equal(await page.locator("#kartu-push").count(), 0);
    assert.deepEqual(api.aksi.slice(sebelumAndroid).filter((a) => /^push\./.test(a)), []);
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
