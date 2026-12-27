/**
 * Server pengembangan: susunan yang sama dengan aslinya, dua bagian yang terpisah.
 *   tampilan — hasil tools/build-pages.mjs (seperti GitHub Pages), disajikan sebagai berkas statis;
 *   server   — dist/Kode.gs di atas Google tiruan, menjawab POST /exec lewat doPost() (seperti Apps Script).
 *   node tests/dev-server.mjs [port]
 * Uji lintas origin, service worker, dan pengalihan 302 ada di tests/e2e-pages.test.mjs.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const JENIS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2" };
/** Alamat sementara saat menyusun; diganti alamat server yang sebenarnya setiap kali halaman disajikan. */
const ASAL_SEMENTARA = "http://127.0.0.1:1";

let situs = "";
/** Folder tampilan; disusun sekali untuk setiap proses, dihapus saat proses selesai. */
function folderSitus() {
  if (situs) return situs;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nura-dev-"));
  process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, ["tools/build-pages.mjs", dir], {
    cwd: ROOT,
    env: { ...process.env, NURA_API_URL: ASAL_SEMENTARA + "/exec", NURA_IZINKAN_LOKAL: "1", NURA_APK_URL: "", NURA_APK_VERSI: "", NURA_IOS_URL: "", NURA_BERKAS_ALAMAT: path.join(dir, "tidak-ada.txt") },
    stdio: "pipe",
  });
  return (situs = dir);
}

/** Jalankan doPost() seperti pengunjung web app "Execute as me": tanpa identitas Google. */
export function jalankanPost(g, isi, jenis = "text/plain;charset=utf-8") {
  g.users.active = "";
  try {
    return g.ctx.doPost({ postData: { contents: isi, type: jenis } }).getContent();
  } finally {
    g.users.active = "pemilik@contoh.id";
  }
}

/**
 * opsi: segarMs = SEGAR_MS di web/Data.js; sw = pasang service worker beserta pembaruan rilisnya, seperti di GitHub Pages.
 * Hasil (boleh diubah selama tes): situs = folder tampilan yang disajikan; api.catatan = permintaan ke server yang sudah
 * diterima; api.jeda = lama menunggu sebelum menjawab (ms); api.ubah(req, jalankan) = pengganti jawaban server.
 */
export function startDevServer({ port = 0, seed = true, segarMs = 0, sw = false } = {}) {
  const g = createGas({ echoErrors: true });
  const srv = { g, demo: seed ? seedDemo(g) : null, situs: folderSitus(), api: { catatan: [], jeda: 0, ubah: null } };
  srv.server = http.createServer((req, res) => {
    const alamat = new URL(req.url, "http://x").pathname;
    if (req.method === "POST" && alamat === "/exec") {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (c) => (body += c));
      req.on("end", async () => {
        const { api } = srv;
        const jalankan = (isi) => jalankanPost(g, isi, req.headers["content-type"]);
        const minta = JSON.parse(body);
        api.catatan.push(minta);
        const isi = api.ubah ? JSON.stringify(api.ubah(minta, (x) => JSON.parse(jalankan(JSON.stringify(x))))) : jalankan(body);
        if (api.jeda) await new Promise((ok) => setTimeout(ok, api.jeda));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(isi);
      });
      return;
    }
    const nama = decodeURIComponent(alamat).replace(/^\/+/, "") || "index.html";
    const berkas = path.join(srv.situs, nama);
    if (req.method !== "GET" || !berkas.startsWith(srv.situs) || !fs.existsSync(berkas) || !fs.statSync(berkas).isFile()) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": JENIS[path.extname(berkas)] || "application/octet-stream" });
    if (nama !== "index.html") return res.end(fs.readFileSync(berkas));
    // Tanpa NURA_RILIS service worker tidak dipasang: setiap tes memuat halaman langsung dari server ini.
    // NURA_SEGAR_MS = 0: halaman dari simpanan selalu dicocokkan, karena tes berganti-ganti akun dalam hitungan detik.
    const html = fs.readFileSync(berkas, "utf8").replaceAll(ASAL_SEMENTARA, "http://" + req.headers.host);
    res.end(html.replace(/ window\.NURA_RILIS = "[0-9a-f]+";/, (x) => (sw ? x : "") + " window.NURA_SEGAR_MS = " + segarMs + ";"));
  });
  return new Promise((resolve) => srv.server.listen(port, () => resolve(Object.assign(srv, { url: "http://localhost:" + srv.server.address().port }))));
}

if (import.meta.url === "file://" + process.argv[1]) {
  const port = Number(process.argv[2] || 8080);
  startDevServer({ port }).then(({ url, demo }) => {
    console.log("Nura LMS (Apps Script tiruan) berjalan di " + url);
    console.log("Akun: admin/admin123 · trainer rina/trainer123 · siswa ahmad/siswa123");
    void demo;
  });
}
