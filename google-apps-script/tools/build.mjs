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

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const jsFiles = fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort();
const kode =
  `/**\n * Nura LMS v${pkg.version} — Google Apps Script\n * File gabungan dari src/*.js (dibuat oleh tools/build.mjs). Jangan diedit langsung;\n * ubah file di src/ lalu jalankan ulang build.\n */\n\n` +
  jsFiles.map((f) => `// ===== ${f} =====\n` + fs.readFileSync(path.join(src, f), "utf8").trim() + "\n").join("\n");
fs.writeFileSync(path.join(dist, "Kode.gs"), kode);

const html = fs
  .readFileSync(path.join(src, "Index.html"), "utf8")
  .replace(/<\?!=\s*include\('([A-Za-z]+)'\);?\s*\?>/g, (_, nama) => fs.readFileSync(path.join(src, nama + ".html"), "utf8").trim());
if (html.includes("<?")) throw new Error("Masih ada scriptlet di Index.html hasil build");
fs.writeFileSync(path.join(dist, "Index.html"), html);
fs.copyFileSync(path.join(src, "appsscript.json"), path.join(dist, "appsscript.json"));

const kb = (f) => (fs.statSync(path.join(dist, f)).size / 1024).toFixed(0) + " KB";
console.log(`dist/Kode.gs (${kb("Kode.gs")}), dist/Index.html (${kb("Index.html")}), dist/appsscript.json`);
