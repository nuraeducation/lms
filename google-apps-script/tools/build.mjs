/**
 * Menyusun versi "salin-tempel" di folder dist/:
 *   dist/Kode.gs      — seluruh kode server dalam satu file
 *   dist/Index.html   — halaman web dengan CSS & JS sudah digabung
 *   dist/appsscript.json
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

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const jsFiles = fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort();
// Alamat server yang dipakai GitHub Pages & aplikasi HP (pages/alamat-server.txt): menu "Cek versi server"
// memeriksa versi yang benar-benar diterapkan di alamat itu. Hanya URL /exec aplikasi web Apps Script.
const berkasAlamat = path.join(root, "pages/alamat-server.txt");
const alamatServer = fs.existsSync(berkasAlamat)
  ? fs.readFileSync(berkasAlamat, "utf8").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#")) || ""
  : "";
const alamatSah = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(alamatServer) ? alamatServer : "";
const PENANDA_ALAMAT = "var ALAMAT_SERVER_APLIKASI_ = '';";
const kode =
  `/**\n * Nura LMS v${pkg.version} — Google Apps Script\n * File gabungan dari src/*.js (dibuat oleh tools/build.mjs). Jangan diedit langsung;\n * ubah file di src/ lalu jalankan ulang build.\n */\n\n` +
  jsFiles
    .map((f) => {
      let isi = fs.readFileSync(path.join(src, f), "utf8").trim();
      if (isi.includes(PENANDA_ALAMAT)) isi = isi.replace(PENANDA_ALAMAT, () => `var ALAMAT_SERVER_APLIKASI_ = '${alamatSah}';`);
      return `// ===== ${f} =====\n` + isi + "\n";
    })
    .join("\n");
if (!kode.includes("var ALAMAT_SERVER_APLIKASI_ = '")) throw new Error("Penanda ALAMAT_SERVER_APLIKASI_ tidak ditemukan di src/10_Main.js");
tulis("Kode.gs", kode);

const html = fs
  .readFileSync(path.join(src, "Index.html"), "utf8")
  .replace(/<\?!=\s*include\('([A-Za-z]+)'\);?\s*\?>/g, (_, nama) => fs.readFileSync(path.join(src, nama + ".html"), "utf8").trim());
if (html.includes("<?")) throw new Error("Masih ada scriptlet di Index.html hasil build");
tulis("Index.html", html);
tulis("appsscript.json", fs.readFileSync(path.join(src, "appsscript.json")));

const kb = (f) => (fs.statSync(path.join(dist, f)).size / 1024).toFixed(0) + " KB";
console.log(`dist/Kode.gs (${kb("Kode.gs")}), dist/Index.html (${kb("Index.html")}), dist/appsscript.json`);
