/**
 * Menyusun versi GitHub Pages di pages/dist/: tampilan web yang berdiri sendiri dan memanggil server
 * Apps Script lewat URL aplikasi web (.../exec). Server & database tetap di Google (Apps Script + Sheets).
 *
 * Alamat server dibaca dari variabel lingkungan NURA_API_URL. Di GitHub, isi lewat
 * Settings → Secrets and variables → Actions → Variables → NURA_API_URL.
 *
 * Opsional: NURA_APK_URL — alamat unduhan aplikasi Android (.apk). Alur kerja GitHub mengisinya otomatis dari
 * rilis terbaru (lihat .github/workflows/android.yml); bila kosong, tombol "Unduh aplikasi Android" tidak tampil.
 *
 * Jalankan: NURA_API_URL=https://script.google.com/macros/s/…/exec node tools/build-pages.mjs [folder-keluaran]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(process.execPath, [path.join(root, "tools/build.mjs")], { stdio: "inherit" });
const keluaran = path.resolve(process.argv[2] || path.join(root, "pages/dist"));
const statis = path.join(root, "pages/static");

// ------------------------------------------------------------------ Alamat server
const apiUrl = String(process.env.NURA_API_URL || "").trim();
const POLA_GAS = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
const POLA_LOKAL = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/exec$/; // hanya untuk uji otomatis
const lokal = process.env.NURA_IZINKAN_LOKAL === "1" && POLA_LOKAL.test(apiUrl);
if (apiUrl && !POLA_GAS.test(apiUrl) && !lokal) {
  throw new Error(
    "NURA_API_URL tidak valid: " + apiUrl + "\nGunakan URL aplikasi web Apps Script, contoh: https://script.google.com/macros/s/AKfy…/exec (bukan URL editor atau URL /dev).",
  );
}
if (!apiUrl) console.warn("⚠️  NURA_API_URL belum diisi: halaman akan menampilkan petunjuk pengaturan alamat server.");

// ------------------------------------------------------------------ Tautan unduh aplikasi Android (opsional)
const apkUrl = String(process.env.NURA_APK_URL || "").trim();
if (apkUrl && !/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~%\/-]+\.apk$/.test(apkUrl)) {
  throw new Error("NURA_APK_URL tidak valid (harus https://… berakhiran .apk): " + apkUrl);
}

// Apps Script menjawab POST dengan pengalihan ke script.googleusercontent.com; CSP berlaku juga untuk tujuan pengalihan.
// (Mode uji lokal meniru ini dengan 127.0.0.1 → localhost pada port yang sama.)
const sambung = !apiUrl
  ? "'self'"
  : lokal
    ? `${new URL(apiUrl).origin} http://localhost:${new URL(apiUrl).port}`
    : "https://script.google.com https://script.googleusercontent.com";
const csp = [
  "default-src 'self'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src " + sambung,
  "frame-src https://www.youtube-nocookie.com https://drive.google.com https://docs.google.com",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// ------------------------------------------------------------------ index.html
let html = fs.readFileSync(path.join(root, "dist/Index.html"), "utf8");
if (html.includes("<?")) throw new Error("Index.html masih berisi scriptlet Apps Script");
const basis = /\s*<base target="_top">/;
if (!basis.test(html)) throw new Error('Penanda <base target="_top"> tidak ditemukan di dist/Index.html');
html = html.replace(basis, "");
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
const kepala = [
  `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  "<title>Nura Education — LMS</title>",
  '<meta name="description" content="Learning Management System Nura Education: materi, evaluasi, nilai, jadwal, dan request PTS.">',
  '<meta name="theme-color" content="#0b3d35">',
  '<meta name="apple-mobile-web-app-title" content="Nura LMS">',
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">',
  '<link rel="icon" href="icon-192.png" sizes="192x192" type="image/png">',
  '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
  `<script>window.NURA_CONFIG = ${json({ apiUrl, apkUrl })};</script>`,
].join("\n    ");
const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
if (!html.includes(viewport)) throw new Error("Penanda viewport tidak ditemukan di dist/Index.html");
html = html.replace(viewport, viewport + "\n    " + kepala);

// ------------------------------------------------------------------ Tulis berkas
fs.rmSync(keluaran, { recursive: true, force: true });
fs.mkdirSync(keluaran, { recursive: true });
fs.writeFileSync(path.join(keluaran, "index.html"), html);
for (const f of fs.readdirSync(statis)) fs.copyFileSync(path.join(statis, f), path.join(keluaran, f));
fs.writeFileSync(
  path.join(keluaran, "manifest.webmanifest"),
  JSON.stringify(
    {
      name: "Nura Education LMS",
      short_name: "Nura LMS",
      lang: "id",
      start_url: "./",
      scope: "./",
      display: "standalone",
      background_color: "#f5f7f8",
      theme_color: "#0b3d35",
      icons: [
        { src: "icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  ),
);
fs.writeFileSync(path.join(keluaran, ".nojekyll"), "");
console.log(path.relative(process.cwd(), keluaran) + "/ (server: " + (apiUrl || "belum diatur") + (apkUrl ? "; aplikasi Android: " + apkUrl : "") + ")");
