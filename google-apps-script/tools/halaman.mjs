/**
 * Susunan tampilan LMS (folder web/). Dipakai tools/build-pages.mjs (situs GitHub Pages) dan tools/build-sim.mjs
 * (simulasi satu berkas). Tampilan tidak ikut ke Apps Script: dist/Kode.gs hanya berisi server & database.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Skrip tampilan per bagian. "inti" selalu dimuat (halaman masuk & semua halaman siswa); bagian lain baru diunduh saat
 * dibutuhkan, diatur oleh bagianUntuk() di web/App.js.
 */
export const BAGIAN = {
  inti: ["Logo", "Data", "App", "TeksKaya", "ViewsSiswa"],
  trainer: ["JenisFile", "ViewsTrainer"],
  admin: ["ViewsAdmin"],
  soal: ["ImporSoal", "BacaPdf", "BacaDoc", "EditorSoal"],
  jadwal: ["BacaJadwal", "BacaSiswa", "FileJadwal", "ExcelJadwal", "ViewsUnggah"],
};

export const bacaWeb = (nama) => fs.readFileSync(path.join(root, "web", nama), "utf8");
export const sidik = (...isi) => {
  const h = crypto.createHash("sha256");
  for (const x of isi) h.update(x).update("\0");
  return h.digest("hex").slice(0, 10);
};

/**
 * Buang komentar yang menempati baris penuh dan spasi awal baris: unduhan lebih kecil, isi kode tidak berubah.
 * Aman dilakukan per baris karena kode tampilan berupa ES5: tidak ada teks yang bersambung ke baris berikutnya.
 */
export function ringkasJs(kode, nama = "") {
  const keluar = [];
  let komentar = false;
  for (const baris of kode.split("\n")) {
    let b = baris.trim();
    if (komentar) {
      const akhir = b.indexOf("*/");
      if (akhir < 0) continue;
      komentar = false;
      b = b.slice(akhir + 2).trim();
    }
    if (b.startsWith("/*")) {
      const akhir = b.indexOf("*/", 2);
      komentar = akhir < 0;
      b = komentar ? "" : b.slice(akhir + 2).trim();
    }
    if (!b || b.startsWith("//")) continue;
    if (b.endsWith("\\")) throw new Error(`${nama}: baris bersambung (\\) tidak didukung: ${b.slice(0, 80)}`);
    keluar.push(b);
  }
  if (komentar) throw new Error(nama + ": komentar tidak ditutup");
  const hasil = keluar.join("\n") + "\n";
  new vm.Script(hasil, { filename: nama || "tampilan.js" }); // salah tulis ketahuan saat disusun, bukan di HP pengguna
  return hasil;
}

/**
 * File contoh sebagai berkas biasa di situs, untuk aplikasi Android (lihat unduhDariSitus di web/App.js). Dibuat dengan kode
 * tampilan yang sama. Isinya umum: nama kelas, trainer, dan tanggal mulainya ditulis sendiri oleh admin.
 */
export async function berkasContoh() {
  const ctx = vm.createContext({ Blob, TextEncoder });
  for (const n of ["ImporSoal", "BacaDoc", "BacaJadwal", "FileJadwal", "ExcelJadwal"]) vm.runInContext(bacaWeb(n + ".js"), ctx, { filename: n + ".js" });
  const jadwal = vm.runInContext(
    `xlsxJadwal({
      lembaga: 'Nura Education',
      kelas: [1, 2, 3, 4, 5, 6].map(function (n) { return { nama: 'Nama Kelas ' + n }; }),
      trainer: [],
      ruang: { utama: ['Ruang 1', 'Ruang 4', 'Teras Cafe'], cadangan: ['Ruang 2'] },
      mulai: '2027-01-04', hari: 14, jam: ['19:00 - 20:30'],
    })`,
    ctx,
  );
  const isi = async (blob) => Buffer.from(await blob.arrayBuffer());
  return { "contoh-jadwal.xlsx": await isi(jadwal), "templat-soal.docx": await isi(vm.runInContext("templatSoalWord()", ctx)) };
}

export const ringkasCss = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((b) => b.trim()).filter(Boolean).join("\n") + "\n";

/** Isi satu bagian; ganti = pengganti isi berkas tertentu, mis. { Logo: "…" }. */
export const skripBagian = (bagian, ganti = {}) => BAGIAN[bagian].map((n) => ringkasJs(ganti[n] ?? bacaWeb(n + ".js"), n + ".js")).join("");

/** Kedua logo di web/Logo.js: nama variabel → isi berkas PNG. */
export function logo() {
  const isi = bacaWeb("Logo.js");
  return Object.fromEntries(
    ["LOGO_IKON", "LOGO_PENUH"].map((nama) => {
      const m = new RegExp(`var ${nama} = 'data:image/png;base64,([A-Za-z0-9+/=]+)';`).exec(isi);
      if (!m) throw new Error(nama + " tidak ditemukan di web/Logo.js");
      return [nama, Buffer.from(m[1], "base64")];
    }),
  );
}

/** Halaman LMS dari web/index.html. ikon = alamat (atau data URI) lambang untuk layar pembuka. */
export function susunHalaman({ kepala, skrip, ikon }) {
  let html = bacaWeb("index.html");
  const isi = { "<!--KEPALA-->": kepala, "/*GAYA*/": ringkasCss(bacaWeb("Styles.css")).trim(), "<!--SKRIP-->": skrip, __IKON__: ikon };
  for (const [tanda, ganti] of Object.entries(isi)) {
    if (html.split(tanda).length !== 2) throw new Error(`Penanda ${tanda} harus ada tepat sekali di web/index.html`);
    html = html.replace(tanda, () => ganti);
  }
  return html;
}
