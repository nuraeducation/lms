/**
 * Mengukur kecepatan LMS yang sedang dipakai: waktu jawab server Apps Script (backend) dan waktu muat halaman
 * GitHub Pages (frontend). Hanya memakai aksi publik app.info, jadi tidak membutuhkan akun dan tidak mengubah apa pun.
 * Jalankan: node tools/ukur-kecepatan.mjs   (atau alur kerja GitHub "Ukur kecepatan LMS")
 */
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const berkas = path.join(root, "pages/alamat-server.txt");
const dariBerkas = fs.existsSync(berkas)
  ? fs.readFileSync(berkas, "utf8").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#")) || ""
  : "";
const server = (dariBerkas || String(process.env.NURA_API_URL || "")).trim();
const halaman = String(process.env.NURA_ALAMAT_TAMPILAN || "").trim();
const anotasi = (judul, isi) => console.log(`::notice title=${judul}::${isi.replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
const ms = (n) => Math.round(n) + " ms";
const tengah = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** Satu permintaan HTTPS → {status, lokasi, isi, byte, total, sambung}. */
function minta(url, { metode = "GET", badan = "", agen } = {}) {
  return new Promise((ok, gagal) => {
    const awal = performance.now();
    let sambung = 0;
    const req = https.request(url, { method: metode, agent: agen, headers: { "Accept-Encoding": "gzip", ...(badan ? { "Content-Type": "text/plain;charset=utf-8", "Content-Length": Buffer.byteLength(badan) } : {}) }, timeout: 60000 }, (res) => {
      const potong = [];
      res.on("data", (b) => potong.push(b));
      res.on("end", () => {
        const mentah = Buffer.concat(potong);
        const isi = res.headers["content-encoding"] === "gzip" ? zlib.gunzipSync(mentah) : mentah;
        ok({ status: res.statusCode, lokasi: res.headers.location || "", isi: isi.toString("utf8"), byte: mentah.length, total: performance.now() - awal, sambung });
      });
      res.on("error", gagal);
    });
    req.on("socket", (s) => s.once("secureConnect", () => { sambung = performance.now() - awal; }));
    req.on("timeout", () => req.destroy(new Error("tidak ada jawaban dalam 60 detik")));
    req.on("error", gagal);
    req.end(badan);
  });
}

/** Seperti browser: POST ke /exec, dijawab 302 ke script.googleusercontent.com, lalu GET hasilnya. */
async function tanya(agen, permintaan = { action: "app.info", token: "", payload: {} }) {
  const awal = performance.now();
  const a = await minta(server, { metode: "POST", badan: JSON.stringify(permintaan), agen });
  if (a.status !== 302) throw new Error("HTTP " + a.status + " (bukan pengalihan seperti biasanya)");
  const b = await minta(a.lokasi, { agen });
  const j = JSON.parse(b.isi);
  return { total: performance.now() - awal, jalan: a.total, ambil: b.total, versi: j.data && j.data.versi, olah: j.ms, ok: j.ok };
}
/** Tiga data dalam satu permintaan, seperti saat LMS dibuka (server 1.15 ke atas). */
const GABUNGAN = { action: "banyak", token: "", payload: { daftar: [1, 2, 3].map(() => ({ action: "app.info", payload: {} })) } };

if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(server)) {
  const agen = new https.Agent({ keepAlive: true, maxSockets: 8 });
  try {
    const pertama = await tanya(agen);
    const berikut = [];
    for (let i = 0; i < 8; i++) berikut.push(await tanya(agen));
    const awal = performance.now();
    await Promise.all([1, 2, 3, 4].map(() => tanya(agen)));
    const serentak = performance.now() - awal;
    const gabung = [];
    for (let i = 0; i < 5; i++) gabung.push(await tanya(agen, GABUNGAN));
    const bisaGabung = gabung.every((x) => x.ok);
    const t = berikut.map((x) => x.total);
    const olah = berikut.map((x) => x.olah).filter((x) => typeof x === "number");
    anotasi(
      "Kecepatan server " + (pertama.versi || "?"),
      [
        `Panggilan pertama (sambungan baru): ${ms(pertama.total)}`,
        `Panggilan berikutnya: ${ms(tengah(t))} (tercepat ${ms(Math.min(...t))}, terlama ${ms(Math.max(...t))}); skrip berjalan ${ms(tengah(berikut.map((x) => x.jalan)))} + mengambil jawaban ${ms(tengah(berikut.map((x) => x.ambil)))}` + (olah.length ? `; olah data ${ms(tengah(olah))}` : ""),
        `3 panggilan berurutan: ±${ms(tengah(t) * 3)}; 4 panggilan bersamaan: ${ms(serentak)}`,
        bisaGabung ? `3 data dalam satu permintaan gabungan: ${ms(tengah(gabung.map((x) => x.total)))}` : "Permintaan gabungan belum dikenal server ini",
      ].join("\n"),
    );
  } catch (e) {
    anotasi("Kecepatan server", "Tidak dapat diukur: " + (e && e.message ? e.message : e));
  } finally {
    agen.destroy();
  }
} else anotasi("Kecepatan server", "Alamat server belum diisi.");

if (/^https:\/\//.test(halaman)) {
  try {
    const agen = new https.Agent({ keepAlive: true, maxSockets: 6 });
    const utama = await minta(halaman, { agen });
    const alamatBerkas = [...new Set([...utama.isi.matchAll(/(?:src|href)="(aset\/[A-Za-z0-9_.-]+)"/g)].map((m) => m[1]))];
    const awal = performance.now();
    const lain = await Promise.all(alamatBerkas.map((f) => minta(new URL(f, halaman), { agen })));
    const kb = (n) => (n / 1024).toFixed(0) + " KB";
    anotasi("Kecepatan halaman", `Halaman utama: ${ms(utama.total)}, ${kb(utama.byte)} diunduh (terkompresi)` + (lain.length ? `\n${lain.length} berkas pendukung: ${ms(performance.now() - awal)}, ${kb(lain.reduce((n, x) => n + x.byte, 0))}` : ""));
    agen.destroy();
  } catch (e) {
    anotasi("Kecepatan halaman", "Tidak dapat diukur: " + (e && e.message ? e.message : e));
  }
}
