/**
 * Membuat semua turunan logo Nura Education dari assets/logo-nura-education.webp:
 *   web/Logo.js            — LOGO_IKON (lambang tanpa tulisan) & LOGO_PENUH (dengan tulisan) sebagai data URI PNG,
 *                            menjadi berkas PNG di GitHub Pages dan tersemat di simulasi satu berkas
 *   pages/static/*.png     — favicon & ikon aplikasi untuk GitHub Pages (Android, iPhone, desktop)
 *   android/app/src/main/res/{mipmap-*,drawable-nodpi}/*.png — ikon peluncur & logo aplikasi Android
 *   ios/NuraLMS/Assets.xcassets/{AppIcon.appiconset,Logo.imageset}/*.png — ikon & logo aplikasi iPhone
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
const TRANSPARAN = { r: 0, g: 0, b: 0, alpha: 0 };

// Penyeimbangan optis: sinar matahari di atas tipis sedangkan buku di bawah berat, sehingga pusat massa lambang
// berada di bawah pusat kotaknya. Bila diletakkan tepat di tengah, lambang tampak turun; karena itu lambang
// dinaikkan sepertiga selisih tersebut (dibandingkan secara visual dengan 0 dan ½ — ⅓ paling seimbang).
const OPTIS = 1 / 3;
const infoLambang = await sharp(lambang).metadata();
const condong = await (async () => {
  const { data: d, info: i } = await sharp(lambang).raw().toBuffer({ resolveWithObject: true });
  let jumlah = 0, sy = 0;
  for (let y = 0; y < i.height; y++) for (let x = 0; x < i.width; x++) { const a = d[(y * i.width + x) * 4 + 3]; jumlah += a; sy += a * y; }
  return (sy / jumlah - (i.height - 1) / 2) / i.height; // positif = pusat massa di bawah tengah
})();

/** Lambang selebar `lebarIsi` pada kanvas persegi `sisi`: di tengah mendatar, dinaikkan secara optis. */
async function tempatkan(sisi, lebarIsi, latar) {
  const tinggiIsi = Math.round((lebarIsi * infoLambang.height) / infoLambang.width);
  const isi = await sharp(lambang).resize(lebarIsi, tinggiIsi).png().toBuffer();
  const atas = Math.max(0, Math.round((sisi - tinggiIsi) / 2 - OPTIS * condong * tinggiIsi));
  return sharp(latar || { create: { width: sisi, height: sisi, channels: 4, background: TRANSPARAN } }).composite([{ input: isi, left: Math.round((sisi - lebarIsi) / 2), top: atas }]);
}

/** Ikon persegi: latar putih (sudut membulat bila radius > 0) dengan lambang selebar `isi` piksel. */
async function ikon(sisi, isi, radius) {
  const latar = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sisi}" height="${sisi}"><rect width="${sisi}" height="${sisi}" rx="${radius}" fill="${PUTIH}"/></svg>`);
  return png(await tempatkan(sisi, isi, latar));
}

/** Ikon maskable: semua piksel lambang harus berada di dalam lingkaran aman (diameter 80% sisi). */
async function pastikanZonaAman(buf) {
  const { data: d, info: i } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const c = (i.width - 1) / 2, r = 0.4 * i.width;
  for (let y = 0; y < i.height; y++)
    for (let x = 0; x < i.width; x++) {
      const k = (y * i.width + x) * i.channels;
      if (765 - d[k] - d[k + 1] - d[k + 2] > 30 && Math.hypot(x - c, y - c) > r) throw new Error(`Ikon maskable: piksel (${x},${y}) di luar zona aman`);
    }
  return buf;
}

// ------------------------------------------------------------------ Logo di halaman
const ikonHalaman = await png(await tempatkan(120, 120));
const penuhHalaman = await png(sharp(penuh).resize({ width: 360 }));
const uri = (b) => "data:image/png;base64," + b.toString("base64");
fs.writeFileSync(
  path.join(root, "web/Logo.js"),
  "// Dibuat oleh tools/buat-logo.mjs dari assets/logo-nura-education.webp — jangan diedit langsung.\n" +
    "// Di situs GitHub Pages kedua gambar ini menjadi berkas PNG tersendiri (tools/build-pages.mjs).\n" +
    `var LOGO_IKON = '${uri(ikonHalaman)}';\n` +
    `var LOGO_PENUH = '${uri(penuhHalaman)}';\n`,
);

// ------------------------------------------------------------------ Ikon GitHub Pages
const statis = path.join(root, "pages/static");
const tulis = async (nama, buf) => {
  fs.writeFileSync(path.join(statis, nama), await buf);
  return nama + " " + (fs.statSync(path.join(statis, nama)).size / 1024).toFixed(1) + " KB";
};
const hasil = [
  await tulis("favicon-32.png", ikon(32, 30, 6)),
  // Lambang ±78% lebar ikon agar sisi buku tidak menempel ke tepi.
  await tulis("icon-192.png", ikon(192, 150, 40)),
  await tulis("icon-512.png", ikon(512, 400, 108)),
  // Maskable: Android memotong ikon menjadi lingkaran/kotak; isi harus di dalam lingkaran aman (diameter 80%).
  await tulis("icon-maskable-512.png", ikon(512, 300, 0).then(pastikanZonaAman)),
  // iPhone membulatkan sudutnya sendiri; latar harus penuh (tanpa transparansi).
  await tulis("apple-touch-icon.png", ikon(180, 140, 0)),
];

// ------------------------------------------------------------------ Ikon aplikasi Android
const resAndroid = path.join(root, "android/app/src/main/res");
const KEPADATAN = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const hasilAndroid = [];
const tulisAndroid = async (relatif, buf) => {
  const f = path.join(resAndroid, relatif);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, await buf);
  hasilAndroid.push(relatif + " " + (fs.statSync(f).size / 1024).toFixed(1) + " KB");
};

// Ikon adaptif (Android 8+): lapisan depan 108dp; peluncur memotongnya menjadi lingkaran/kotak/tetesan, dan hanya
// lingkaran berdiameter 66dp di tengah yang pasti terlihat. Latarnya putih (mipmap-anydpi-v26/ic_launcher.xml).
const LEBAR_ADAPTIF = 0.47; // lebar lambang terhadap sisi kanvas 108dp (0.48 adalah batas lingkaran aman)
async function pastikanDalamLingkaran(buf, jariJari) {
  const { data: d, info: i } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = (i.width - 1) / 2, r = jariJari * i.width;
  for (let y = 0; y < i.height; y++)
    for (let x = 0; x < i.width; x++)
      if (d[(y * i.width + x) * 4 + 3] > 30 && Math.hypot(x - c, y - c) > r) throw new Error(`Ikon adaptif: piksel (${x},${y}) dari ${i.width}px di luar lingkaran aman`);
  return buf;
}
/** Ikon tema (Android 13+): hanya bentuk lambang; warnanya diberikan oleh peluncur sesuai wallpaper. */
async function satuWarna(buf) {
  const { data: d, info: i } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let k = 0; k < d.length; k += 4) d[k] = d[k + 1] = d[k + 2] = 0;
  return png(sharp(d, { raw: { width: i.width, height: i.height, channels: 4 } }));
}
/** Ikon lama (Android 6–7): kotak/lingkaran putih 44dp di kanvas 48dp. */
async function ikonLama(sisi, bulat) {
  const tepi = Math.round((2 * sisi) / 48), lebar = sisi - 2 * tepi;
  const bentuk = bulat
    ? `<circle cx="${sisi / 2}" cy="${sisi / 2}" r="${lebar / 2}" fill="${PUTIH}"/>`
    : `<rect x="${tepi}" y="${tepi}" width="${lebar}" height="${lebar}" rx="${Math.round(lebar * 0.2)}" fill="${PUTIH}"/>`;
  const latar = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sisi}" height="${sisi}">${bentuk}</svg>`);
  return png(await tempatkan(sisi, Math.round(lebar * (bulat ? 0.66 : 0.78)), latar));
}
for (const [nama, k] of Object.entries(KEPADATAN)) {
  const sisi = Math.round(108 * k);
  const depan = await png(await tempatkan(sisi, Math.round(sisi * LEBAR_ADAPTIF)));
  await pastikanDalamLingkaran(depan, 33 / 108);
  await tulisAndroid(`mipmap-${nama}/ic_launcher_foreground.png`, depan);
  await tulisAndroid(`mipmap-${nama}/ic_launcher_monochrome.png`, satuWarna(depan));
  await tulisAndroid(`mipmap-${nama}/ic_launcher.png`, ikonLama(Math.round(48 * k), false));
  await tulisAndroid(`mipmap-${nama}/ic_launcher_round.png`, ikonLama(Math.round(48 * k), true));
}
// Logo lengkap untuk layar "tidak ada koneksi" (ditampilkan ±150dp).
await tulisAndroid("drawable-nodpi/logo_penuh.png", png(sharp(penuh).resize({ width: 600 })));

// ------------------------------------------------------------------ Ikon aplikasi iPhone
const asetIos = path.join(root, "ios/NuraLMS/Assets.xcassets");
const hasilIos = [];
const tulisIos = async (relatif, buf) => {
  const f = path.join(asetIos, relatif);
  fs.writeFileSync(f, await buf);
  hasilIos.push(relatif + " " + (fs.statSync(f).size / 1024).toFixed(1) + " KB");
};
// App Store menolak ikon yang memiliki kanal alfa; iOS sendiri yang membulatkan sudutnya. Lambang ±74% lebar ikon.
const ikonIos = await (await tempatkan(1024, 760, Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${PUTIH}"/></svg>`)))
  .png().toBuffer();
await tulisIos("AppIcon.appiconset/ikon-1024.png", sharp(ikonIos).flatten({ background: PUTIH }).removeAlpha().png({ compressionLevel: 9, palette: true, quality: 95, effort: 10 }).toBuffer());
// Logo lengkap untuk layar pembuka & layar "tidak dapat terhubung": 150 poin pada layar 1×/2×/3×.
for (const [akhiran, skala] of [["", 1], ["@2x", 2], ["@3x", 3]]) await tulisIos(`Logo.imageset/logo${akhiran}.png`, png(sharp(penuh).resize({ width: 150 * skala })));
{
  const { channels, hasAlpha } = await sharp(path.join(asetIos, "AppIcon.appiconset/ikon-1024.png")).metadata();
  if (hasAlpha || channels !== 3) throw new Error("Ikon iPhone tidak boleh memiliki kanal alfa");
}

console.log(
  `lambang dinaikkan ${(OPTIS * condong * 100).toFixed(1)}% tingginya (pusat massa ${(condong * 100).toFixed(1)}% di bawah tengah)\n` +
    `web/Logo.js (ikon ${(ikonHalaman.length / 1024).toFixed(1)} KB, penuh ${(penuhHalaman.length / 1024).toFixed(1)} KB)\n` +
    hasil.map((h) => "pages/static/" + h).join("\n") + "\n" +
    hasilAndroid.map((h) => "android/app/src/main/res/" + h).join("\n") + "\n" +
    hasilIos.map((h) => "ios/NuraLMS/Assets.xcassets/" + h).join("\n"),
);
