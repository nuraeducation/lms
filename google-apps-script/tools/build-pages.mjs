/**
 * Menyusun versi GitHub Pages di pages/dist/: tampilan web yang berdiri sendiri dan memanggil server
 * Apps Script lewat URL aplikasi web (.../exec). Server & database tetap di Google (Apps Script + Sheets).
 *
 * Alamat server dibaca dari variabel lingkungan NURA_API_URL. Di GitHub, isi lewat
 * Settings → Secrets and variables → Actions → Variables → NURA_API_URL.
 *
 * Opsional: NURA_APK_URL — alamat unduhan aplikasi Android (.apk). Alur kerja GitHub mengisinya otomatis dari
 * rilis terbaru (lihat .github/workflows/android.yml); bila kosong, tombol "Unduh aplikasi Android" tidak tampil.
 * Opsional: NURA_APK_VERSI — versi rilis APK itu (mis. 1.4.0). Aplikasi Android yang lebih lama mendapat ajakan memperbarui.
 * Opsional: NURA_IOS_URL — tautan App Store (https://apps.apple.com/…) atau TestFlight (https://testflight.apple.com/join/…);
 * bila kosong, iPhone mendapat tombol "Pasang di iPhone" (Tambahkan ke Layar Utama).
 *
 * Jalankan: NURA_API_URL=https://script.google.com/macros/s/…/exec node tools/build-pages.mjs [folder-keluaran]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(process.execPath, [path.join(root, "tools/build.mjs")], { stdio: "inherit" });
const keluaran = path.resolve(process.argv[2] || path.join(root, "pages/dist"));
const statis = path.join(root, "pages/static");

// ------------------------------------------------------------------ Alamat server
// Berkas pages/alamat-server.txt (baris pertama yang bukan komentar) mengalahkan variabel NURA_API_URL, sehingga
// alamat server dapat diganti lewat commit biasa tanpa membuka Settings repositori. Kosong → pakai variabel.
const berkasAlamat = process.env.NURA_BERKAS_ALAMAT || path.join(root, "pages/alamat-server.txt");
const alamatBerkas = fs.existsSync(berkasAlamat)
  ? fs.readFileSync(berkasAlamat, "utf8").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#")) || ""
  : "";
const sumberAlamat = alamatBerkas ? path.relative(root, berkasAlamat) : "NURA_API_URL";
const apiUrl = (alamatBerkas || String(process.env.NURA_API_URL || "")).trim();
const POLA_GAS = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
const POLA_LOKAL = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/exec$/; // hanya untuk uji otomatis
const lokal = process.env.NURA_IZINKAN_LOKAL === "1" && POLA_LOKAL.test(apiUrl);
if (apiUrl && !POLA_GAS.test(apiUrl) && !lokal) {
  throw new Error(
    sumberAlamat + " tidak valid: " + apiUrl + "\nGunakan URL aplikasi web Apps Script, contoh: https://script.google.com/macros/s/AKfy…/exec (bukan URL editor atau URL /dev).",
  );
}
if (!apiUrl) console.warn("⚠️  NURA_API_URL belum diisi: halaman akan menampilkan petunjuk pengaturan alamat server.");

// ------------------------------------------------------------------ Tautan unduh aplikasi Android (opsional)
const apkUrl = String(process.env.NURA_APK_URL || "").trim();
if (apkUrl && !/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~%\/-]+\.apk$/.test(apkUrl)) {
  throw new Error("NURA_APK_URL tidak valid (harus https://… berakhiran .apk): " + apkUrl);
}
const apkVersi = apkUrl ? String(process.env.NURA_APK_VERSI || "").trim() : "";
if (apkVersi && !/^\d+\.\d+\.\d+$/.test(apkVersi)) throw new Error("NURA_APK_VERSI tidak valid (contoh: 1.4.0): " + apkVersi);
const iosUrl = String(process.env.NURA_IOS_URL || "").trim();
if (iosUrl && !/^https:\/\/(apps\.apple\.com|testflight\.apple\.com)\/[A-Za-z0-9._~%\/?=&-]+$/.test(iosUrl)) {
  throw new Error("NURA_IOS_URL tidak valid (harus tautan https://apps.apple.com/… atau https://testflight.apple.com/join/…): " + iosUrl);
}

// Apps Script menjawab POST dengan pengalihan ke script.googleusercontent.com; CSP berlaku juga untuk tujuan pengalihan.
// (Mode uji lokal meniru ini dengan 127.0.0.1 → localhost pada port yang sama.)
// 'self': pembaca PDF mengambil berkas pendukungnya (wasm, font) dari folder pustaka/ di situs ini.
const sambung =
  "'self'" +
  (!apiUrl ? "" : lokal ? ` ${new URL(apiUrl).origin} http://localhost:${new URL(apiUrl).port}` : " https://script.google.com https://script.googleusercontent.com");
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // 'self': pustaka/ (pdf.js & KaTeX)
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src " + sambung,
  "frame-src https://www.youtube-nocookie.com https://drive.google.com https://docs.google.com",
  "manifest-src 'self'",
  "worker-src 'self'", // sw.js (cadangan saat tidak ada koneksi) & pembaca PDF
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
  // iPhone: dibuka dari layar utama tampil layar penuh seperti aplikasi, bilah status terang (sama dengan bilah atas).
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">',
  '<link rel="icon" href="icon-192.png" sizes="192x192" type="image/png">',
  '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
  `<script>window.NURA_CONFIG = ${json(apkVersi ? { apiUrl, apkUrl, iosUrl, apkVersi } : { apiUrl, apkUrl, iosUrl })};</script>`,
  '<script>if ("serviceWorker" in navigator) addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });</script>',
].join("\n    ");
const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
if (!html.includes(viewport)) throw new Error("Penanda viewport tidak ditemukan di dist/Index.html");
html = html.replace(viewport, () => viewport + "\n    " + kepala);

// ------------------------------------------------------------------ Tulis berkas
fs.rmSync(keluaran, { recursive: true, force: true });
fs.mkdirSync(keluaran, { recursive: true });
fs.writeFileSync(path.join(keluaran, "index.html"), html);
for (const f of fs.readdirSync(statis)) fs.copyFileSync(path.join(statis, f), path.join(keluaran, f));
// Pustaka pembaca PDF & rumus (pages/pustaka/BACA-SAYA.md), diunduh peramban hanya saat dibutuhkan.
const pustaka = path.join(root, "pages/pustaka");
fs.cpSync(pustaka, path.join(keluaran, "pustaka"), { recursive: true });

// ------------------------------------------------------------------ kode.html: menyalin kode server dari HP
fs.mkdirSync(path.join(keluaran, "kode"), { recursive: true });
fs.copyFileSync(path.join(root, "dist/Kode.gs"), path.join(keluaran, "kode/Kode.txt"));
fs.copyFileSync(path.join(root, "dist/Index.html"), path.join(keluaran, "kode/Index.txt"));
const idServer = /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(apiUrl)?.[1] || "";
fs.writeFileSync(
  path.join(keluaran, "kode.html"),
  fs
    .readFileSync(path.join(root, "pages/kode.html"), "utf8")
    .replaceAll("__VERSI__", JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version)
    .replaceAll("__PENERAPAN__", idServer ? "…" + idServer.slice(-8) : "yang dipakai LMS"),
);
// izin.html: membuka izin Google untuk pasang.sh dari tautan pendek di terminal (lihat tools/siapkan-otomatis.mjs).
fs.copyFileSync(path.join(root, "pages/izin.html"), path.join(keluaran, "izin.html"));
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

// Service worker: halaman selalu diambil dari jaringan (versi terbaru); salinan terakhir hanya dipakai saat tidak ada
// koneksi, sehingga ikon di layar utama tetap terbuka dan menampilkan pesan "Gagal terhubung" beserta tombol coba lagi.
// Permintaan ke server Apps Script (origin lain) tidak pernah disentuh.
// Pustaka (pustaka/) disimpan terpisah setelah pertama kali dipakai: tidak diunduh ulang setiap LMS diperbarui, dan rumus
// tetap tampil saat koneksi terputus di tengah ujian.
const versiPustaka = crypto.createHash("sha256");
for (const f of fs.readdirSync(pustaka, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(pustaka, f)).isFile()).sort()) versiPustaka.update(f).update(fs.readFileSync(path.join(pustaka, f)));
const versiCache = crypto.createHash("sha256");
for (const f of fs.readdirSync(keluaran).filter((f) => fs.statSync(path.join(keluaran, f)).isFile()).sort()) versiCache.update(f).update(fs.readFileSync(path.join(keluaran, f)));
const INTI = ["./", "manifest.webmanifest", ...fs.readdirSync(statis).filter((f) => f.endsWith(".png")).sort()];
// Penerima notifikasi push (lihat pages/sw-push.js & src/18_Push.js).
const swPush = fs.readFileSync(path.join(root, "pages/sw-push.js"), "utf8");
fs.writeFileSync(
  path.join(keluaran, "sw.js"),
  `// Dibuat oleh tools/build-pages.mjs.
const CACHE = "nura-lms-${versiCache.digest("hex").slice(0, 12)}";
const PUSTAKA = "nura-pustaka-${versiPustaka.digest("hex").slice(0, 12)}";
const INTI = ${JSON.stringify(INTI)};
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => /^nura-(lms|pustaka)-/.test(k) && k !== CACHE && k !== PUSTAKA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
const BERANDA = ["./", "index.html"].map((x) => new URL(x, self.location).pathname);
const FOLDER_PUSTAKA = new URL("pustaka/", self.location).pathname;
async function ambilPustaka(r) {
  const c = await caches.open(PUSTAKA).catch(() => null);
  const ada = c && (await c.match(r.url).catch(() => null));
  if (ada) return ada;
  const res = await fetch(r);
  if (c && res.status === 200) c.put(r.url, res.clone()).catch(() => {});
  return res;
}
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  if (r.mode === "navigate") {
    e.respondWith(
      fetch(r)
        .then((res) => {
          // Hanya halaman LMS yang disimpan sebagai cadangan, bukan halaman lain (mis. kode.html).
          if (res.ok && BERANDA.includes(new URL(r.url).pathname)) { const salinan = res.clone(); caches.open(CACHE).then((c) => c.put("./", salinan)); }
          return res;
        })
        .catch(() => caches.match("./")),
    );
    return;
  }
  e.respondWith(new URL(r.url).pathname.startsWith(FOLDER_PUSTAKA) ? ambilPustaka(r) : caches.match(r).then((ada) => ada || fetch(r)));
});
// Notifikasi perangkat diketuk: buka LMS (atau tampilkan jendela yang sudah terbuka) di halaman Notifikasi.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
      const c = cs.find((x) => x.url.startsWith(self.registration.scope));
      if (!c) return self.clients.openWindow("./#notifikasi");
      c.postMessage({ nura: "buka-notifikasi" });
      return c.focus();
    }),
  );
});

const API_BAWAAN = ${JSON.stringify(apiUrl)};
` + swPush,
);
fs.writeFileSync(path.join(keluaran, ".nojekyll"), "");
console.log(path.relative(process.cwd(), keluaran) + "/ (server: " + (apiUrl ? apiUrl + " dari " + sumberAlamat : "belum diatur") + (apkUrl ? "; aplikasi Android: " + apkUrl + (apkVersi ? " (versi " + apkVersi + ")" : "") : "") + (iosUrl ? "; aplikasi iPhone: " + iosUrl : "") + ")");
