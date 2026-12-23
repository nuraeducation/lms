#!/usr/bin/env node
/**
 * Uji notifikasi langsung di emulator Android dengan push SUNGGUHAN lewat layanan Google (FCM), dari ujung ke ujung:
 *
 *   kode server LMS (src/*.js, dijalankan di komputer ini oleh tests/harness.mjs)
 *     → layanan push Google → layanan Google Play di emulator → aplikasi Nura LMS (build "uji") → bilah notifikasi
 *
 * Aplikasi membuka tampilan LMS yang sebenarnya (susunan GitHub Pages) dari server uji ini lewat `adb reverse`, lalu
 * skrip ini masuk sebagai siswa di halamannya (alat pengembang WebView). Setelah aplikasi mendaftar sendiri ke Google,
 * admin mengirim pesan dan diukur berapa detik sampai pesan itu muncul saat aplikasi: terbuka, ditutup, HP tidur
 * (Doze), prosesnya sudah dihentikan, push datang tanpa isi, dan sesi loginnya sudah habis. Aplikasi juga dibuka lagi
 * beberapa kali setelah prosesnya dihentikan (HP harus tetap terdaftar). Terakhir: login lagi, keluar dari akun (HP tidak
 * lagi terdaftar), lalu login sekali lagi dari awal. Server LMS sungguhan tidak pernah dihubungi; akun, kunci, dan alamat
 * push-nya hanya dipakai sekali di emulator ini dan tidak ditulis ke log.
 *
 * APK (assembleUji) harus disusun dengan -PnuraUjiLokal=http://127.0.0.1:8377 (lihat android/app/build.gradle).
 * Pemakaian: node .github/scripts/uji-push-android.mjs <app-uji.apk> <api-level>
 */
import { execFile, execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGas } from "../../google-apps-script/tests/harness.mjs";
import { seedDemo } from "../../google-apps-script/tests/demo-data.mjs";

const PROYEK = fileURLToPath(new URL("../../google-apps-script/", import.meta.url));
const APK = process.argv[2];
const API = Number(process.argv[3] || 0);
const PAKET = "id.nuraeducation.lms";
const PORT = 8377;
const PORT_CDP = 9333;
const ASAL = `http://127.0.0.1:${PORT}`;
const LUARAN = "uji-latar";
const BATAS_DAFTAR = 240; // detik: layanan Google Play di emulator yang baru menyala perlu menyiapkan diri dulu
const BATAS_TIBA = Number(process.env.UJI_PUSH_BATAS || 60);
const LAMBAT = 15; // tiba lebih lama dari ini: peringatan
const LAMBAT_DAFTAR = 90; // aplikasi harus mendaftar sendiri; setelah ini "Coba lagi" diketuk dan diberi peringatan

const tidur = (ms) => new Promise((ok) => setTimeout(ok, ms));
const detikSejak = (t) => (performance.now() - t) / 1000;
const angka = (d) => d.toFixed(1).replace(".", ",") + " dtk";

function anotasi(jenis, judul, isi) {
  const s = String(isi).replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, "%0A");
  console.log(`::${jenis} title=${judul.replace(/[,:]/g, " ")}::${s}`);
}

// ------------------------------------------------------------------ Emulator

const adbSekali = (...args) => new Promise((ok) => execFile("adb", args, { maxBuffer: 64 << 20, timeout: 60000 }, (e, out, err) => ok({ teks: String(out || "") + (e ? String(err || "") : ""), putus: !!e && (e.killed || /device offline|no devices|device '[^']*' not found|error: closed|protocol fault|cannot connect to daemon/i.test(String(err || ""))) })));
/** Sambungan ke emulator dapat putus sesaat: tanpa diulang, perintahnya hilang diam-diam (mis. HP uji tetap tidur). */
async function adb(...args) {
  for (let i = 0; ; i++) {
    const r = await adbSekali(...args);
    if (!r.putus || i === 5) return r.teks;
    jumlahPutus++;
    console.log(`[adb] sambungan ke emulator putus (${r.teks.trim().split("\n").pop() || "tidak menjawab"}); perintah diulang`);
    await adbSekali("wait-for-device");
    await tidur(1000);
  }
}
/** Jalur HP → server uji di komputer ini. Hilang setiap kali sambungan adb putus, lalu HP mengira tidak ada internet. */
async function pastikanJalur() {
  for (let i = 0; i < 5; i++) {
    if ((await adb("reverse", "--list")).includes(`tcp:${PORT} tcp:${PORT}`)) return;
    if (jalurPernahAda) {
      jumlahPutus++;
      console.log("[adb] jalur ke server uji hilang; dipasang lagi");
    }
    await adb("reverse", `tcp:${PORT}`, `tcp:${PORT}`);
    jalurPernahAda = true;
  }
  console.log("[adb] jalur ke server uji tidak dapat dipastikan (adb reverse)");
}
let jalurPernahAda = false;
let jumlahPutus = 0;
let putusDimuatUlang = 0;
/** Juga di tengah langkah: jalur yang hilang dipasang lagi dalam ±2 detik. */
async function jagaJalur() {
  for (;;) {
    await tidur(2000);
    await pastikanJalur();
  }
}
const hp = async (perintah) => (await adb("shell", perintah)).replace(/\r/g, "");
const prosesHp = async () => (await hp(`pidof ${PAKET}`)).trim().split(/\s+/).filter((x) => /^\d+$/.test(x));
const adaDiBilah = async (judul) => (await hp("dumpsys notification --noredact")).includes(judul);
const beranda = () => hp("input keyevent KEYCODE_HOME");

async function layarNyala() {
  await hp("input keyevent KEYCODE_WAKEUP");
  await tidur(800);
  await hp("wm dismiss-keyguard");
  await hp("input keyevent 82");
  await tidur(800);
}

/** Bangun dari Doze, dan pastikan memang sudah bangun. */
async function bangunkan() {
  let keadaan = "";
  for (let i = 0; i < 5; i++) {
    await hp("dumpsys deviceidle unforce");
    await hp("dumpsys battery reset");
    await layarNyala();
    keadaan = (await hp("dumpsys deviceidle get deep")).trim();
    if (!/IDLE/.test(keadaan)) return;
    console.log(`[adb] HP uji masih tidur (${keadaan}); dibangunkan lagi`);
  }
  throw new Error(`HP uji tidak bangun dari Doze (${keadaan})`);
}

/** Baris riwayat di "Laporan notifikasi" aplikasi (tanpa token, alamat, atau isi pesan). */
async function laporanAplikasi() {
  await adb("logcat", "-c");
  await hp(`am start -n ${PAKET}/.UjiDebug --ez laporan true`);
  let log = "";
  for (let i = 0; i < 15 && !log.includes("--- akhir laporan ---"); i++) {
    await tidur(1000);
    log = await adb("logcat", "-d", "-s", "NuraLMS-laporan:I");
  }
  return log.split("\n").map((b) => b.replace(/^.*NuraLMS-laporan\s*: ?/, "")).filter((b) => b && !b.startsWith("-----")).join("\n");
}

// ------------------------------------------------------------------ Halaman LMS di WebView

class Halaman {
  static async sambung() {
    let galat = "";
    for (let i = 0; i < 60; i++) {
      const [pid] = await prosesHp();
      if (pid) {
        await adb("forward", `tcp:${PORT_CDP}`, `localabstract:webview_devtools_remote_${pid}`);
        try {
          const daftar = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
          const t = daftar.find((x) => x.type === "page" && x.url.startsWith(ASAL));
          if (t) return await new Halaman().buka(t.webSocketDebuggerUrl);
          galat = "halaman LMS belum terbuka: " + daftar.map((x) => x.url).join(", ");
          // Halaman gagal dimuat karena sambungan ke emulator putus (bukan ulah aplikasi): muat ulang sekali per putus.
          const gagalDimuat = daftar.find((x) => x.type === "page");
          if (gagalDimuat && i >= 3 && jumlahPutus > putusDimuatUlang) {
            putusDimuatUlang = jumlahPutus;
            await pastikanJalur();
            console.log("[adb] halaman LMS dimuat ulang setelah sambungan putus");
            const x = await new Halaman().buka(gagalDimuat.webSocketDebuggerUrl);
            await x.js(`location.href=${JSON.stringify(ASAL + "/")}`);
            x.tutup();
          }
        } catch (e) {
          galat = e.message;
        }
      }
      await tidur(1000);
    }
    throw new Error("WebView tidak dapat dikendalikan: " + galat);
  }

  buka(alamat) {
    this.nomor = 0;
    this.tunggu = new Map();
    this.ws = new WebSocket(alamat);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      const lanjut = this.tunggu.get(m.id);
      if (!lanjut) return;
      this.tunggu.delete(m.id);
      lanjut(m);
    };
    this.ws.onclose = () => {
      for (const lanjut of this.tunggu.values()) lanjut({ putus: true });
      this.tunggu.clear();
    };
    return new Promise((ok, gagal) => {
      this.ws.onopen = () => ok(this);
      this.ws.onerror = () => gagal(new Error("sambungan alat pengembang WebView gagal"));
    });
  }

  async js(kode, ulang = 3) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      console.log("[adb] kendali halaman putus; disambung lagi");
      const { ws, tunggu, nomor } = await Halaman.sambung();
      Object.assign(this, { ws, tunggu, nomor });
    }
    const id = ++this.nomor;
    const m = await new Promise((ok, gagal) => {
      // Lebih lama daripada server uji ini tertahan saat mengulang push konfirmasi (Utilities.sleep).
      const habis = setTimeout(() => gagal(new Error("halaman tidak menjawab: " + kode.slice(0, 80))), 40000);
      this.tunggu.set(id, (x) => (clearTimeout(habis), ok(x)));
      this.ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: kode, returnByValue: true } }));
    });
    if (m.putus) {
      if (ulang) return this.js(kode, ulang - 1);
      throw new Error("kendali halaman putus terus: " + kode.slice(0, 80));
    }
    if (m.error || (m.result && m.result.exceptionDetails)) throw new Error("galat di halaman: " + JSON.stringify(m.error || m.result.exceptionDetails).slice(0, 300));
    return m.result.result.value;
  }

  async sampai(kode, batas, ket) {
    const mulai = performance.now();
    while (detikSejak(mulai) < batas) {
      if (await this.js(`!!(${kode})`)) return detikSejak(mulai);
      await tidur(150);
    }
    throw new Error(`belum terjadi dalam ${batas} detik: ${ket}`);
  }

  async masuk(user, sandi) {
    await this.sampai("document.querySelector('#form-login #username')", 60, "halaman login");
    await this.js(`(function(){if(!document.querySelector('#form-login'))return;document.querySelector('#username').value=${JSON.stringify(user)};document.querySelector('#sandi').value=${JSON.stringify(sandi)};
      document.querySelector('#form-login button[type=submit]').click();})()`);
    await this.sampai("window.S&&S.user&&document.getElementById('view')", 30, "login");
  }

  tutup() {
    this.ws.close();
  }
}

/** Buka aplikasi (atau kembali ke aplikasi) dan sambungkan alat pengembang WebView-nya. */
async function bukaAplikasi() {
  await pastikanJalur();
  await hp(`am start -n ${PAKET}/.UjiDebug --ez buka true`);
  await tidur(1500);
  return Halaman.sambung();
}

// ------------------------------------------------------------------ Server LMS

const g = createGas();
const demo = seedDemo(g);
const admin = g.call("auth.login", null, { username: demo.admin[0], sandi: demo.admin[1] }).data.token;
const aksi = []; // {aksi, waktu}: permintaan dari halaman & aplikasi
const kiriman = []; // {waktu, lama, kode, bita, isi}: push ke Google
let tanpaPengodean = false;
g.ctx.Utilities.sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // jeda sungguhan

/** UrlFetchApp ke layanan push Google, sungguhan. */
g.pushApi.balas = (req) => {
  const kepala = { "Content-Type": "application/octet-stream", ...req.headers };
  if (tanpaPengodean) delete kepala["Content-Encoding"];
  const badan = Buffer.from(Int8Array.from(req.payload || []).buffer);
  const mulai = performance.now();
  const r = spawnSync("curl", ["-sS", "--max-time", "20", "-X", "POST", "-w", "\n%{http_code}", "--data-binary", "@-", ...Object.entries(kepala).flatMap(([k, v]) => ["-H", `${k}: ${v}`]), req.url], { input: badan, encoding: "utf8" });
  const keluar = String(r.stdout || "").trimEnd();
  const kode = Number(keluar.slice(-3)) || 0;
  kiriman.push({ waktu: mulai, lama: detikSejak(mulai), kode, bita: badan.length, isi: keluar.slice(0, -3).trim().slice(0, 200) });
  if (!kode) return new Error("Layanan push tidak dapat dihubungi: " + String(r.stderr || "").slice(0, 200));
  return { kode, isi: keluar.slice(0, -3).trim() };
};

const langganan = () => {
  g.ctx.dbReset_();
  const rows = JSON.parse(JSON.stringify(g.ctx.dbSemua_("LanggananPush")));
  g.ctx.dbReset_();
  return rows;
};
const ubah = (tabel, id, isi) => {
  g.ctx.dbReset_();
  g.ctx.denganKunci_(() => g.ctx.dbUbah_(tabel, id, isi));
  g.ctx.dbReset_();
};

function susunHalaman() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-uji-push-"));
  execFileSync(process.execPath, ["tools/build-pages.mjs", dir], {
    cwd: PROYEK,
    env: { ...process.env, NURA_API_URL: `${ASAL}/exec`, NURA_IZINKAN_LOKAL: "1", NURA_APK_URL: "", NURA_IOS_URL: "", NURA_BERKAS_ALAMAT: path.join(dir, "tidak-ada.txt") },
    stdio: "pipe",
  });
  return dir;
}

function jalankanServer(dir) {
  const jenis = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/exec") {
      let badan = "";
      req.setEncoding("utf8");
      req.on("data", (c) => (badan += c));
      req.on("end", () => {
        try {
          aksi.push({ aksi: JSON.parse(badan).action, waktu: performance.now() });
        } catch {
          aksi.push({ aksi: "?", waktu: performance.now() });
        }
        g.users.active = "";
        let isi;
        try {
          isi = g.ctx.doPost({ postData: { contents: badan, type: req.headers["content-type"] } }).getContent();
        } finally {
          g.users.active = "pemilik@contoh.id";
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(isi);
      });
      return;
    }
    const nama = decodeURIComponent(new URL(req.url, ASAL).pathname).replace(/^\/+/, "") || "index.html";
    const berkas = path.join(dir, nama);
    if (!berkas.startsWith(dir) || !fs.existsSync(berkas) || fs.statSync(berkas).isDirectory()) {
      res.writeHead(404);
      return res.end("Tidak ada");
    }
    res.writeHead(200, { "Content-Type": jenis[path.extname(berkas)] || "application/octet-stream" });
    fs.createReadStream(berkas).pipe(res);
  });
  return new Promise((ok, gagal) => {
    server.on("error", gagal);
    server.listen(PORT, "127.0.0.1", () => ok(server));
  });
}

// ------------------------------------------------------------------ Skenario

const hasil = []; // {nama, detik, catatan}
const gagal = [];

/** Admin mengirim pesan ke siswa, lalu tunggu sampai muncul di HP. Mencatat detik sejak pesan dikirim. */
async function ukur(nama, uid, muncul, { wajib = true } = {}) {
  await pastikanJalur();
  const judul = `UjiPush ${nama} ${Math.random().toString(36).slice(2, 8)}`;
  const [k0, a0] = [kiriman.length, aksi.length];
  const mulai = performance.now();
  const r = g.call("notif.kirim", admin, { sasaran: "PENGGUNA", sasaranIds: [uid], judul, pesan: "Pesan uji notifikasi langsung." });
  if (!r.ok) throw new Error("notif.kirim: " + r.error);
  let detik = -1;
  while (detikSejak(mulai) < BATAS_TIBA) {
    if (await muncul(judul)) {
      detik = detikSejak(mulai);
      break;
    }
    await tidur(100);
  }
  const push = kiriman.slice(k0);
  const bertanya = aksi.slice(a0).some((x) => x.aksi === "notif.ringkas");
  const catatan = `Google menjawab ${push.map((x) => `HTTP ${x.kode}${x.bita ? "" : " (tanpa isi)"} dalam ${angka(x.lama)}`).join(", ") || "tidak dihubungi"}`;
  hasil.push({ nama, detik, catatan, bertanya, wajib });
  console.log(`[push] ${nama}: ${detik < 0 ? "TIDAK muncul" : angka(detik)} — ${catatan}${bertanya ? "; aplikasi mengambil isinya dari server" : ""}`);
  if (detik < 0) await simpanLayar(nama.replace(/\W+/g, "-").toLowerCase());
  if (detik < 0 && wajib) gagal.push(nama);
  return { judul, detik, push, bertanya };
}

async function simpanLayar(nama) {
  await hp("cmd statusbar expand-notifications");
  await tidur(1500);
  await hp(`screencap -p /sdcard/push-${nama}.png`);
  await adb("pull", `/sdcard/push-${nama}.png`, `${LUARAN}/push-api${API}-${nama}.png`);
  await hp("cmd statusbar collapse");
}

/**
 * Masuk seperti siswa biasa, lalu tunggu sampai aplikasi mendaftar sendiri ke Google dan push konfirmasi yang dibuka di
 * HP sudah dilaporkan ke server. Hasil: detik (tidak ada bila gagal), ringkas (push konfirmasi yang dikirim beserta
 * jawaban Google), status (NuraHP).
 */
async function masukSampaiAktif(h, ket) {
  const [k0, a0] = [kiriman.length, aksi.length];
  await h.masuk(...demo.siswa);
  const mulai = aksi.slice(a0).find((x) => x.aksi === "auth.login").waktu;
  let coba = performance.now();
  let diketuk = 0;
  let status = {};
  const hasilnya = (detik) => {
    const daftar = aksi.slice(a0).filter((x) => x.aksi === "push.daftar").map((x) => angka((x.waktu - mulai) / 1000));
    const push = kiriman.slice(k0).map((x) => `HTTP ${x.kode} pada ${angka((x.waktu - mulai) / 1000)}`);
    const ringkas = `mendaftar pada ${daftar.join(", ") || "-"}; push konfirmasi: ${push.join(", ") || "belum dikirim"}`;
    if (detik !== undefined) {
      console.log(`[push] ${ket}: aktif ${angka(detik)} setelah login (${ringkas})`);
      if (diketuk) anotasi("warning", `Pendaftaran notifikasi langsung lambat (API ${API})`, `${ket}: baru aktif setelah "Coba lagi" diketuk ${diketuk}x.\n${ringkas}`);
    }
    return { detik, ringkas, status };
  };
  while (detikSejak(mulai) < BATAS_DAFTAR) {
    if (langganan().some((l) => l.siap)) return hasilnya(detikSejak(mulai));
    status = JSON.parse((await h.js("JSON.stringify(window.NuraHP||{})")) || "{}");
    if (status.push === "tanpa-layanan") return hasilnya();
    if (detikSejak(coba) > LAMBAT_DAFTAR) {
      coba = performance.now();
      diketuk++;
      console.log(`[push] pendaftaran belum selesai (${status.push}: ${status.pushKet || "-"}), ketuk "Coba lagi"`);
      await h.js("location.href='nurahp://push'");
    }
    await tidur(300);
  }
  return hasilnya();
}

/** Hentikan proses aplikasi yang sedang ditutup, seperti saat memori HP penuh. Hasil: true bila benar-benar berhenti. */
async function hentikanProses() {
  for (let i = 0; i < 4 && (await prosesHp()).length; i++) {
    await hp(i % 2 ? `su 0 kill -9 ${(await prosesHp()).join(" ")}` : `am kill ${PAKET}`);
    await tidur(1500);
  }
  return !(await prosesHp()).length;
}

/** Tombol Keluar di halaman LMS, sampai halaman login tampil. */
async function keluarAkun(h) {
  await h.js("document.querySelector('#btn-keluar').click()");
  await h.sampai("document.querySelector('.modal .btn')", 10, "konfirmasi keluar");
  await h.js("Array.from(document.querySelectorAll('.modal .btn')).filter(function(b){return /Keluar/.test(b.innerText)}).pop().click()");
  await h.sampai("document.querySelector('#form-login #username')", 30, "halaman login setelah keluar");
}

async function utama() {
  fs.mkdirSync(LUARAN, { recursive: true });
  const server = await jalankanServer(susunHalaman());
  const play = /versionName=(\S+)/.exec(await hp("dumpsys package com.google.android.gms"));
  const pasang = await adb("install", "-r", APK);
  if (!/Success/.test(pasang)) throw new Error("APK uji tidak dapat dipasang: " + pasang.slice(-300));
  await hp(`am force-stop ${PAKET}`);
  await hp(`pm clear ${PAKET}`);
  if (API >= 33) await hp(`pm grant ${PAKET} android.permission.POST_NOTIFICATIONS`);
  await layarNyala();

  // Masuk seperti siswa biasa di halaman LMS; aplikasi membaca sesinya dan mendaftar sendiri ke Google.
  let h = await bukaAplikasi();
  jagaJalur();
  const d = await masukSampaiAktif(h, "login pertama");
  const uid = await h.js("S.user.id");
  if (d.detik === undefined) {
    const ket = `Layanan Google Play ${play ? play[1] : "tidak ada"}. Keadaan di aplikasi: ${d.status.push} ${d.status.pushKet || ""}\n${d.ringkas}\n${(await laporanAplikasi()).split("\n").slice(-25).join("\n")}`;
    // Layanan Google Play di emulator Android lama tidak ikut diperbarui seperti di HP sungguhan.
    if (API < 30) return anotasi("warning", `Notifikasi langsung tidak dapat diuji di emulator ini (API ${API})`, ket);
    throw new Error("aplikasi tidak terdaftar ke layanan push Google.\n" + ket);
  }

  // 1. Aplikasi terbuka: halaman LMS yang memunculkan pesannya, bukan bilah notifikasi.
  const buka = await ukur("aplikasi terbuka", uid, (judul) => h.js(`Array.from(document.querySelectorAll('.toast.notif')).some(function(x){return x.innerText.indexOf(${JSON.stringify(judul)})>=0})`));
  if (buka.detik >= 0 && (await adaDiBilah(buka.judul))) gagal.push("aplikasi terbuka: pesan tampil dobel (halaman & bilah notifikasi)");
  // Tanpa Pemantau pesan: push sendiri yang harus menghidupkan aplikasi.
  await h.js("location.href='nurahp://pantau-mati'");
  await tidur(1000);

  // 2. Ditutup dengan tombol Beranda.
  h.tutup();
  await beranda();
  await tidur(3000);
  await ukur("aplikasi ditutup", uid, adaDiBilah);

  // 3. Layar mati dan HP tidur (Doze).
  await hp("dumpsys battery unplug");
  await hp("dumpsys deviceidle enable");
  await hp("input keyevent KEYCODE_SLEEP");
  await tidur(2000);
  let doze = "";
  for (let i = 0; i < 3 && doze !== "IDLE"; i++) {
    await hp("dumpsys deviceidle force-idle");
    await tidur(3000);
    doze = (await hp("dumpsys deviceidle get deep")).trim();
  }
  if (doze !== "IDLE") gagal.push(`HP uji tidak mau tidur (Doze ${doze})`);
  await ukur(`HP tidur (Doze ${doze})`, uid, adaDiBilah);
  await bangunkan();

  // 4. Proses aplikasi sudah dihentikan.
  await beranda();
  await tidur(1000);
  await ukur(`proses ${(await hentikanProses()) ? "dihentikan" : "masih hidup"}`, uid, adaDiBilah);

  // 5. Push tanpa isi (HP yang belum melapor siap): aplikasi yang ditutup mengambil isinya dari server.
  const [baris] = langganan();
  ubah("LanggananPush", baris.id, { siap: false });
  const kosong = await ukur("push tanpa isi", uid, adaDiBilah);
  if (kosong.detik >= 0 && (!kosong.bertanya || kosong.push.some((x) => x.bita))) gagal.push("push tanpa isi: isinya seharusnya diambil dari server");
  ubah("LanggananPush", baris.id, { siap: true });

  // Keterangan saja: bila pengirim tidak meneruskan header Content-Encoding (mis. dibuang UrlFetchApp).
  tanpaPengodean = true;
  const polos = await ukur("berisi tanpa header Content-Encoding", uid, adaDiBilah, { wajib: false });
  tanpaPengodean = false;

  // Dibuka lagi setelah prosesnya dihentikan, beberapa kali: aplikasi membaca halaman sejak baru mulai dimuat, dan itu
  // tidak boleh dikira keluar dari akun (pendaftarannya akan terhapus).
  const pendaftaran = () => JSON.stringify([aksi.filter((x) => x.aksi === "push.daftar").length, ...langganan().map((l) => l.endpoint)]);
  const semula = pendaftaran();
  for (let i = 0; i < 4; i++) {
    await hentikanProses();
    h = await bukaAplikasi();
    await h.sampai("window.S&&S.user&&document.getElementById('view')", 30, "LMS terbuka lagi tanpa login");
    await tidur(500);
    h.tutup();
    await beranda();
    await tidur(1000);
  }
  if (pendaftaran() !== semula) gagal.push("dibuka lagi setelah proses dihentikan: pendaftaran HP berubah");

  // 6. Sesi login habis sendiri: aplikasi dibuka, tampil halaman login, ditutup lagi. Notifikasi tetap datang.
  h = await bukaAplikasi();
  const token = await h.js("localStorage.getItem('nura_lms_token')");
  ubah("Sesi", token, { kedaluwarsa: new Date(Date.now() - 1000).toISOString() });
  g.cacheStore.delete("sesi:" + token);
  await h.js("cekNotif(true)");
  await h.sampai("document.querySelector('#form-login #username')", 30, "halaman login setelah sesi habis");
  h.tutup();
  await beranda();
  await tidur(3000);
  const habis = await ukur("sesi login habis", uid, adaDiBilah);
  if (habis.bertanya) gagal.push("sesi login habis: aplikasi seharusnya tidak bertanya ke server lagi");

  // 7. Masuk lagi: halamannya tetap #beranda, tetapi aplikasi harus langsung mendaftarkan sesi yang baru.
  h = await bukaAplikasi();
  const sebelum = aksi.length;
  await h.masuk(...demo.siswa);
  const masukLagi = performance.now();
  const daftarLagi = () => aksi.slice(sebelum).find((x) => x.aksi === "push.daftar");
  while (!daftarLagi() && detikSejak(masukLagi) < 60) await tidur(300);
  if (daftarLagi()) {
    console.log(`[push] login lagi setelah sesi habis: didaftarkan ${angka(Math.max(0, (daftarLagi().waktu - masukLagi) / 1000))} kemudian`);
    await h.sampai("window.NuraHP&&NuraHP.push==='aktif'", 30, "aplikasi aktif lagi setelah login ulang");
  } else gagal.push("login lagi setelah sesi habis: aplikasi tidak mendaftarkan sesi yang baru");

  // 8. Keluar dari akun: pendaftaran dihapus di server dan di Google, notifikasi lama dibersihkan.
  const lama = langganan()[0];
  await keluarAkun(h);
  h.tutup();
  await beranda();
  await tidur(4000);
  if (langganan().length) gagal.push("keluar dari akun: HP masih terdaftar di server");
  if (await adaDiBilah("UjiPush ")) gagal.push("keluar dari akun: notifikasi lama masih tampil");
  const jawabGoogle = [];
  for (let i = 0; i < 5; i++) {
    const r = g.ctx.UrlFetchApp.fetch(lama.endpoint, g.ctx.pushPermintaan_(lama.endpoint, g.ctx.pushKunci_(false), null));
    jawabGoogle.push(r.getResponseCode());
    if ([404, 410].includes(jawabGoogle.at(-1))) break;
    await tidur(3000);
  }
  if (await adaDiBilah("Ada pesan baru di Nura LMS")) gagal.push("keluar dari akun: push ke alamat lama masih ditampilkan");

  // 9. Login dari awal di HP yang sama: pendaftaran baru, tanpa sisa akun sebelumnya.
  h = await bukaAplikasi();
  const d2 = await masukSampaiAktif(h, "login setelah keluar akun");
  h.tutup();
  await beranda();
  await tidur(3000);
  if (d2.detik === undefined) gagal.push(`login setelah keluar akun: aplikasi tidak aktif lagi (${d2.status.push} ${d2.status.pushKet || ""}; ${d2.ringkas})`);
  else await ukur("login dari awal", uid, adaDiBilah);

  const riwayat = (await laporanAplikasi()).split("\n");
  fs.writeFileSync(`${LUARAN}/laporan-push-api${API}.txt`, riwayat.join("\n"));
  if (riwayat.some((b) => /127\.0\.0\.1|fcm\.googleapis|script\.google/.test(b))) gagal.push("Laporan notifikasi memuat alamat");
  const dikiraKeluar = riwayat.filter((b) => /dihentikan: keluar dari LMS/.test(b)).length - 1;
  if (dikiraKeluar) gagal.push(dikiraKeluar > 0 ? `aplikasi ${dikiraKeluar}x mengira pengguna keluar dari akun` : "keluar dari akun tidak tercatat di aplikasi");
  // Pesan juga dapat muncul lewat pemeriksaan berkala: pastikan push-nya sendiri yang tiba, sesuai catatan aplikasi.
  const tiba = (pola) => riwayat.filter((b) => pola.test(b)).length;
  const berisi = hasil.filter((x) => x.wajib && x.detik >= 0 && x.nama !== "push tanpa isi").length;
  if (tiba(/push tiba \(/) < berisi) gagal.push(`hanya ${tiba(/push tiba \(/)} dari ${berisi} push berisi yang tercatat tiba di aplikasi`);
  if (!tiba(/push tiba \(aplikasi terbuka.* → ditampilkan di halaman LMS yang terbuka/)) gagal.push("aplikasi terbuka: pesan tidak datang dari push");
  server.close();

  const tabel = [
    `Layanan Google Play ${play ? play[1] : "?"}. Aktif ${angka(d.detik)} setelah login pertama${d2.detik === undefined ? "" : `, ${angka(d2.detik)} setelah login berikutnya`}.`,
    `Login pertama: ${d.ringkas}.`,
    `Login berikutnya: ${d2.ringkas}.`,
    "Dari tombol Kirim ditekan sampai pesan muncul di HP:",
    ...hasil.filter((x) => x.wajib).map((x) => `- ${x.nama}: ${x.detik < 0 ? "TIDAK muncul" : angka(x.detik)}`),
    `Tanpa header Content-Encoding: ${polos.push.map((x) => "HTTP " + x.kode).join(", ")}, ${polos.detik < 0 ? "tidak muncul" : (polos.bertanya ? "isinya diambil dari server, " : "isi push terbaca, ") + angka(polos.detik)}.`,
    `Setelah keluar dari akun, Google menjawab ${jawabGoogle.map((x) => "HTTP " + x).join(", ")} untuk alamat lama.`,
  ].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Notifikasi langsung, API ${API}\n\n${tabel}\n`);
  if (gagal.length) {
    anotasi("error", `Notifikasi langsung gagal (API ${API})`, `${gagal.join("\n")}\n\n${tabel}\n\n${riwayat.slice(-40).join("\n")}`);
    process.exitCode = 1;
    return;
  }
  anotasi("notice", `Notifikasi langsung berfungsi (API ${API})`, tabel);
  const lambat = hasil.filter((x) => x.wajib && x.detik > LAMBAT);
  if (lambat.length) anotasi("warning", `Notifikasi langsung lambat (API ${API})`, lambat.map((x) => `${x.nama}: ${angka(x.detik)}`).join("\n"));
}

try {
  await utama();
} catch (e) {
  let riwayat = "";
  try {
    riwayat = (await laporanAplikasi()).split("\n").slice(-30).join("\n");
  } catch {
    riwayat = "(laporan aplikasi tidak dapat dibaca)";
  }
  anotasi("error", `Uji notifikasi langsung terhenti (API ${API})`, `${[e.message, ...gagal].join("\n")}\n${hasil.map((x) => `- ${x.nama}: ${x.detik < 0 ? "TIDAK muncul" : angka(x.detik)}`).join("\n")}\n\n${riwayat}`);
  process.exitCode = 1;
}
process.exit(process.exitCode || 0);
