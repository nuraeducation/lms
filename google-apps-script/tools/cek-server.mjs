/**
 * Memeriksa server Apps Script yang dipakai GitHub Pages: menanyakan app.info seperti tampilan LMS, lalu
 * menulis hasilnya sebagai anotasi alur kerja GitHub (versi server, atau sebab tidak dapat dihubungi).
 * Tidak pernah menggagalkan penerbitan: masalah server dilaporkan sebagai peringatan.
 * Jalankan: node tools/cek-server.mjs   (alamat dari pages/alamat-server.txt, atau variabel NURA_API_URL)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const berkas = path.join(root, "pages/alamat-server.txt");
const dariBerkas = fs.existsSync(berkas)
  ? fs.readFileSync(berkas, "utf8").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#")) || ""
  : "";
const alamat = (dariBerkas || String(process.env.NURA_API_URL || "")).trim();
const app = fs.readFileSync(path.join(root, "src/App.html"), "utf8");
const daftarFitur = /var FITUR_VERSI = \[([\s\S]*?)\n\];/.exec(app)[1];
const minimal = [...daftarFitur.matchAll(/\['(\d+\.\d+\.\d+)', '/g)].map((m) => m[1]).at(-1); // FITUR_VERSI terakhir = SERVER_MINIMAL
const terbaru = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;

const anotasi = (jenis, judul, isi) => console.log(`::${jenis} title=${judul}::${String(isi).replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
const banding = (a, b) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

if (!/^https:\/\/script\.google\.com\/.+\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(alamat)) {
  anotasi("warning", "Alamat server belum diisi", "Isi pages/alamat-server.txt atau variabel NURA_API_URL dengan URL aplikasi web Apps Script (…/exec).");
  process.exit(0);
}
const ujung = "…" + /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(alamat)[1].slice(-8);
try {
  const res = await fetch(alamat, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "app.info", token: "", payload: { layanan: true } }),
    redirect: "follow",
    signal: AbortSignal.timeout(60000),
  });
  const teks = await res.text();
  let j = null;
  try {
    j = JSON.parse(teks);
  } catch {
    /* bukan JSON: biasanya halaman masuk Google (akses penerapan bukan "Siapa saja") */
  }
  if (!res.ok || !j || !j.ok || !j.data || !j.data.versi) {
    const login = /accounts\.google\.com|ServiceLogin|<html/i.test(teks);
    anotasi(
      "warning",
      `Server ${ujung} tidak dapat dipakai`,
      `HTTP ${res.status}. ` +
        (login
          ? 'Server meminta login Google: ubah akses penerapan menjadi "Siapa saja" (Terapkan → Kelola penerapan → ✏️ → Yang memiliki akses: Siapa saja).'
          : "Jawaban: " + teks.slice(0, 200)),
    );
  } else if (banding(j.data.versi, minimal) < 0) {
    anotasi("warning", `Server ${ujung} masih versi ${j.data.versi}`, `Tampilan membutuhkan server minimal ${minimal} (terbaru ${terbaru}). Terapkan → Kelola penerapan → ✏️ → Versi baru → Terapkan.`);
  } else {
    // Server 1.13+ menyertakan keadaan pembaca Google Drive (OCR hasil scan & foto soal).
    const drive = !j.data.drive ? "" : j.data.drive.aktif ? " Pembaca Google Drive (OCR) aktif." : ' Pembaca Google Drive (OCR) belum aktif: lihat LMS → Pengaturan & Otomasi → "Pembaca Google Drive".';
    anotasi("notice", `Server ${ujung} versi ${j.data.versi}`, `Server siap dipakai (${j.data.nama || "Nura LMS"}). Versi terbaru di repositori: ${terbaru}.${drive}`);
  }
} catch (e) {
  anotasi("warning", `Server ${ujung} tidak dapat dihubungi`, e && e.message ? e.message : String(e));
}
