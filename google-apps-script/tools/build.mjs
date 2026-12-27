/**
 * Menyusun kode server (backend) di folder dist/ untuk Google Apps Script:
 *   dist/Kode.gs      — seluruh kode server dalam satu file
 *   dist/appsscript.json
 * Tampilan (folder web/) tidak ikut ke Apps Script; disusun oleh tools/build-pages.mjs dan terbit di GitHub Pages.
 * Jalankan: node tools/build.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
/** Tulis ke file sementara lalu ganti namanya: proses lain yang sedang membaca dist/ tidak pernah melihat file setengah jadi. */
const tulis = (nama, isi) => {
  const sementara = path.join(dist, `.${nama}.${process.pid}.tmp`);
  fs.writeFileSync(sementara, isi);
  fs.renameSync(sementara, path.join(dist, nama));
};
/** Baris pertama yang bukan komentar. */
const isiAlamat = (berkas) => {
  const p = path.join(root, berkas);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#")) || "" : "";
};

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const jsFiles = fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort();
// Alamat server yang dipakai GitHub Pages & aplikasi HP (pages/alamat-server.txt): menu "Cek versi server"
// memeriksa versi yang benar-benar diterapkan di alamat itu. Hanya URL /exec aplikasi web Apps Script.
const alamatServer = isiAlamat("pages/alamat-server.txt");
// Alamat tampilan di GitHub Pages (pages/alamat-tampilan.txt): ditunjukkan bila alamat Apps Script dibuka langsung.
const alamatTampilan = isiAlamat("pages/alamat-tampilan.txt");
if (alamatTampilan && !/^https:\/\/[A-Za-z0-9.-]+(?:\/[A-Za-z0-9._~\/-]*)?$/.test(alamatTampilan)) {
  throw new Error("pages/alamat-tampilan.txt tidak valid (contoh: https://nama.github.io/lms/): " + alamatTampilan);
}
const ISIAN = {
  ALAMAT_SERVER_APLIKASI_: /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(alamatServer) ? alamatServer : "",
  ALAMAT_TAMPILAN_: alamatTampilan,
};
let kode =
  `/**\n * Nura LMS v${pkg.version} — Google Apps Script (server & database)\n * File gabungan dari src/*.js (dibuat oleh tools/build.mjs). Jangan diedit langsung;\n * ubah file di src/ lalu jalankan ulang build. Tampilannya ada di GitHub Pages, tidak di sini.\n */\n\n` +
  jsFiles.map((f) => `// ===== ${f} =====\n` + fs.readFileSync(path.join(src, f), "utf8").trim() + "\n").join("\n");
for (const [nama, isi] of Object.entries(ISIAN)) {
  const tanda = `var ${nama} = '';`;
  if (kode.split(tanda).length !== 2) throw new Error(`Penanda ${tanda} harus ada tepat sekali di src/`);
  kode = kode.replace(tanda, () => `var ${nama} = '${isi}';`);
}
tulis("Kode.gs", kode);
tulis("appsscript.json", fs.readFileSync(path.join(src, "appsscript.json")));

console.log(`dist/Kode.gs (${(fs.statSync(path.join(dist, "Kode.gs")).size / 1024).toFixed(0)} KB), dist/appsscript.json`);
