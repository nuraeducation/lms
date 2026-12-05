/**
 * Membuat semua turunan logo Nura Education dari assets/logo-nura-education.webp:
 *   src/Logo.html          — LOGO_IKON (lambang tanpa tulisan) & LOGO_PENUH (dengan tulisan) sebagai data URI PNG,
 *                            disematkan di halaman (bekerja di Apps Script maupun GitHub Pages tanpa file terpisah)
 *   pages/static/*.png     — favicon & ikon aplikasi untuk GitHub Pages (Android, iPhone, desktop)
 *
 * Jalankan bila logo berganti: node tools/buat-logo.mjs   (butuh paket "sharp", terpasang bersama Next.js di root: npm install)
 * Hasilnya di-commit, jadi build & CI tidak membutuhkan sharp.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUMBER = path.join(root, "assets/logo-nura-education.webp");
// Baris pertama tulisan "Nura Education" pada file sumber. Ujung buku berakhir di baris 1575 dan huruf "N" mulai di 1576;
// keduanya tidak bersinggungan, sehingga lambang dapat dipotong bersih tepat di atas baris ini.
const BARIS_TULISAN = 1576;
const PUTIH = "#ffffff";

const { data, info } = await sharp(SUMBER).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.width !== 1860 || info.height !== 1809) throw new Error(`Ukuran logo sumber berubah (${info.width}×${info.height}); periksa BARIS_TULISAN.`);

/** Kotak terkecil yang memuat piksel tidak transparan, dalam rentang baris [y0, y1). */
function kotak(y0, y1) {
  let kiri = Infinity, atas = Infinity, kanan = -1, bawah = -1;
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 16) {
        if (x < kiri) kiri = x;
        if (x > kanan) kanan = x;
        if (y < atas) atas = y;
        if (y > bawah) bawah = y;
      }
  return { left: kiri, top: atas, width: kanan - kiri + 1, height: bawah - atas + 1 };
}
const potong = (k) => sharp(SUMBER).ensureAlpha().extract(k).png().toBuffer();
const lambang = await potong(kotak(0, BARIS_TULISAN));
const penuh = await potong(kotak(0, info.height));

const png = (s) => s.png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 }).toBuffer();
/** Gambar dimuat ke dalam lebar × tinggi (proporsional, latar transparan). */
const muat = (buf, lebar, tinggi) => sharp(buf).resize(lebar, tinggi, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });

/** Ikon persegi: latar putih (sudut membulat bila radius > 0) dan lambang selebar `isi` piksel di tengah. */
async function ikon(sisi, isi, radius) {
  const latar = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sisi}" height="${sisi}"><rect width="${sisi}" height="${sisi}" rx="${radius}" fill="${PUTIH}"/></svg>`);
  const isian = await muat(lambang, isi, isi).png().toBuffer();
  return png(sharp(latar).composite([{ input: isian, gravity: "centre" }]));
}

// ------------------------------------------------------------------ Logo di halaman
const ikonHalaman = await png(muat(lambang, 120, 120));
const penuhHalaman = await png(sharp(penuh).resize({ width: 360 }));
const uri = (b) => "data:image/png;base64," + b.toString("base64");
fs.writeFileSync(
  path.join(root, "src/Logo.html"),
  "<script>\n" +
    "  // Dibuat oleh tools/buat-logo.mjs dari assets/logo-nura-education.webp — jangan diedit langsung.\n" +
    `  var LOGO_IKON = '${uri(ikonHalaman)}';\n` +
    `  var LOGO_PENUH = '${uri(penuhHalaman)}';\n` +
    "</script>\n",
);

// ------------------------------------------------------------------ Ikon GitHub Pages
const statis = path.join(root, "pages/static");
const tulis = async (nama, buf) => {
  fs.writeFileSync(path.join(statis, nama), await buf);
  return nama + " " + (fs.statSync(path.join(statis, nama)).size / 1024).toFixed(1) + " KB";
};
const hasil = [
  await tulis("favicon-32.png", ikon(32, 30, 6)),
  await tulis("icon-192.png", ikon(192, 160, 40)),
  await tulis("icon-512.png", ikon(512, 428, 108)),
  // Maskable: Android memotong ikon menjadi lingkaran/kotak; isi harus di dalam lingkaran aman (diameter 80%).
  await tulis("icon-maskable-512.png", ikon(512, 300, 0)),
  // iPhone membulatkan sudutnya sendiri; latar harus penuh (tanpa transparansi).
  await tulis("apple-touch-icon.png", ikon(180, 140, 0)),
];

console.log(
  `src/Logo.html (ikon ${(ikonHalaman.length / 1024).toFixed(1)} KB, penuh ${(penuhHalaman.length / 1024).toFixed(1)} KB)\n` +
    hasil.map((h) => "pages/static/" + h).join("\n"),
);
