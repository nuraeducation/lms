/**
 * Menyusun tampilan LMS (frontend, folder web/) untuk GitHub Pages di pages/dist/. Server & database tetap di Google
 * (dist/Kode.gs di Apps Script + Google Sheets) dan dipanggil lewat URL aplikasi web (.../exec).
 *
 * Hasilnya: index.html kecil yang langsung tampil, skrip per bagian di aset/ (nama berkas memuat sidik isinya, jadi dapat
 * disimpan browser selamanya), dan sw.js yang membuka aplikasi dari simpanan perangkat serta memasang rilis baru.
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
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { BAGIAN, berkasContoh, logo, root, sidik, skripBagian, susunHalaman } from "./halaman.mjs";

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
  "script-src 'self' 'unsafe-inline'", // 'self': aset/ (aplikasi) & pustaka/ (pdf.js & KaTeX)
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src " + sambung,
  "frame-src https://www.youtube-nocookie.com https://drive.google.com https://docs.google.com",
  "manifest-src 'self'",
  "worker-src 'self'", // sw.js & pembaca PDF
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// ------------------------------------------------------------------ Tulis berkas
fs.rmSync(keluaran, { recursive: true, force: true });
fs.mkdirSync(path.join(keluaran, "aset"), { recursive: true });
const tulis = (nama, isi) => fs.writeFileSync(path.join(keluaran, nama), isi);
/** Simpan di aset/ dengan sidik isinya di nama berkas → alamatnya relatif terhadap halaman. */
const tulisAset = (nama, eks, isi) => {
  const f = `aset/${nama}.${sidik(isi)}.${eks}`;
  tulis(f, isi);
  return f;
};

// Logo menjadi berkas PNG: tidak ikut diunduh ulang setiap kali kode berubah.
const gambar = logo();
const ikon = tulisAset("lambang", "png", gambar.LOGO_IKON);
const penuh = tulisAset("logo", "png", gambar.LOGO_PENUH);
const skrip = {};
for (const b of Object.keys(BAGIAN)) skrip[b] = tulisAset(b, "js", skripBagian(b, { Logo: `var LOGO_IKON = '${ikon}';\nvar LOGO_PENUH = '${penuh}';\n` }));
const { inti, ...bagian } = skrip;

for (const f of fs.readdirSync(statis)) fs.copyFileSync(path.join(statis, f), path.join(keluaran, f));
// Pustaka pembaca PDF & rumus (pages/pustaka/BACA-SAYA.md), diunduh peramban hanya saat dibutuhkan.
const pustaka = path.join(root, "pages/pustaka");
fs.cpSync(pustaka, path.join(keluaran, "pustaka"), { recursive: true });
tulis(
  "manifest.webmanifest",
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

// ------------------------------------------------------------------ index.html
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
const TANDA_RILIS = "__RILIS__";
const halaman = susunHalaman({
  ikon,
  kepala: [
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    "<title>Nura Education — LMS</title>",
    '<meta name="description" content="Learning Management System Nura Education: materi, evaluasi, nilai, jadwal, dan request PTS.">',
    '<meta name="theme-color" content="#0b3d35">',
    '<meta name="apple-mobile-web-app-title" content="Nura LMS">',
    // iPhone: dibuka dari layar utama tampil layar penuh seperti aplikasi, bilah status terang (sama dengan bilah atas).
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    // Sambungan ke server disiapkan sejak awal: permintaan pertama tidak menunggu DNS & TLS.
    ...(apiUrl && !lokal ? ["https://script.google.com", "https://script.googleusercontent.com"].map((h) => `<link rel="preconnect" href="${h}" crossorigin>`) : []),
    '<link rel="manifest" href="manifest.webmanifest">',
    '<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">',
    '<link rel="icon" href="icon-192.png" sizes="192x192" type="image/png">',
    '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
    `<script>window.NURA_CONFIG = ${json(apkVersi ? { apiUrl, apkUrl, iosUrl, apkVersi } : { apiUrl, apkUrl, iosUrl })};`,
    `window.NURA_ASET = ${json(bagian)}; window.NURA_RILIS = "${TANDA_RILIS}";`,
    // Bagian inti gagal diunduh (koneksi putus, atau halaman lama di simpanan browser): beri jalan keluar.
    "window.NURA_GAGAL = function () {",
    // Halaman lama di simpanan browser dapat menunjuk berkas yang sudah diganti rilis baru: sekali dimuat ulang, pasti cocok lagi.
    "try { if (navigator.onLine !== false && !sessionStorage.getItem('nura_ulang')) { sessionStorage.setItem('nura_ulang', '1'); location.reload(); return; } } catch (e) {}",
    `document.getElementById("app").innerHTML = '<div class="content"><div class="alert err">Aplikasi belum terunduh utuh. Periksa koneksi internet, lalu <a href="./" onclick="location.reload(); return false">muat ulang</a>.</div></div>';`,
    "};</script>",
  ].join("\n    "),
  skrip: `<script src="${inti}" onerror="NURA_GAGAL()"></script>`,
});

// ------------------------------------------------------------------ sw.js (service worker)
// RILIS berubah hanya bila isi aplikasi berubah; pembaruan server saja tidak membuat halaman dimuat ulang.
const sumberSw = fs.readFileSync(path.join(root, "pages/sw.js"), "utf8");
const swPush = fs.readFileSync(path.join(root, "pages/sw-push.js"), "utf8"); // penerima notifikasi push (lihat src/18_Push.js)
const ikonStatis = fs.readdirSync(statis).filter((f) => f.endsWith(".png")).sort();
const isiStatis = ["manifest.webmanifest", ...ikonStatis].flatMap((f) => [f, fs.readFileSync(path.join(keluaran, f))]);
const rilis = sidik(halaman, sumberSw, swPush, ...isiStatis);
const berkasPustaka = fs.readdirSync(pustaka, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(pustaka, f)).isFile()).sort();
const konstanta = {
  RILIS: rilis,
  // Pustaka disimpan terpisah setelah pertama kali dipakai: tidak diunduh ulang setiap LMS diperbarui.
  PUSTAKA: "nura-pustaka-" + sidik(...berkasPustaka.flatMap((f) => [f, fs.readFileSync(path.join(pustaka, f))])),
  INTI: ["./", "manifest.webmanifest", ...ikonStatis, ikon, penuh, inti],
  BAGIAN: bagian,
  API_BAWAAN: apiUrl,
};
tulis("index.html", halaman.replace(TANDA_RILIS, rilis));
tulis("sw.js", "// Dibuat oleh tools/build-pages.mjs dari pages/sw.js & pages/sw-push.js.\n" + Object.entries(konstanta).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};\n`).join("") + sumberSw + "\n" + swPush);

// ------------------------------------------------------------------ Halaman pendukung
// kode.html: menyalin kode server dari HP (pembaruan manual).
fs.mkdirSync(path.join(keluaran, "kode"), { recursive: true });
fs.copyFileSync(path.join(root, "dist/Kode.gs"), path.join(keluaran, "kode/Kode.txt"));
const idServer = /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(apiUrl)?.[1] || "";
tulis(
  "kode.html",
  fs
    .readFileSync(path.join(root, "pages/kode.html"), "utf8")
    .replaceAll("__VERSI__", JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version)
    .replaceAll("__PENERAPAN__", idServer ? "…" + idServer.slice(-8) : "yang dipakai LMS"),
);
// izin.html: membuka izin Google untuk pasang.sh dari tautan pendek di terminal (lihat tools/siapkan-otomatis.mjs).
fs.copyFileSync(path.join(root, "pages/izin.html"), path.join(keluaran, "izin.html"));
// File contoh yang diunduh dari aplikasi Android.
for (const [nama, isi] of Object.entries(await berkasContoh())) tulis(nama, isi);
tulis(".nojekyll", "");

const kb = (f) => (fs.statSync(path.join(keluaran, f)).size / 1024).toFixed(0) + " KB";
console.log(
  path.relative(process.cwd(), keluaran) + "/ (server: " + (apiUrl ? apiUrl + " dari " + sumberAlamat : "belum diatur") + (apkUrl ? "; aplikasi Android: " + apkUrl + (apkVersi ? " (versi " + apkVersi + ")" : "") : "") + (iosUrl ? "; aplikasi iPhone: " + iosUrl : "") + ")\n" +
    `rilis ${rilis}: index.html ${kb("index.html")}, ` + Object.entries(skrip).map(([b, f]) => `${b} ${kb(f)}`).join(", "),
);
