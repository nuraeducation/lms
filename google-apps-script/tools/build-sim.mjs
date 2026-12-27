/**
 * Menyusun simulasi satu-file: sim/dist/index.html
 * Berisi tampilan asli (folder web/, semua bagian disatukan) + server Apps Script asli (dist/Kode.gs) yang
 * dijalankan di Web Worker di atas tiruan Google Sheets/Drive, plus panel simulasi.
 * Jalankan: node tools/build-sim.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { BAGIAN, logo, root, skripBagian, susunHalaman } from "./halaman.mjs";

execFileSync(process.execPath, [path.join(root, "tools/build.mjs")], { stdio: "inherit" });
const baca = (p) => fs.readFileSync(path.join(root, p), "utf8");

const worker = [baca("sim/gas-fakes.js"), baca("dist/Kode.gs"), baca("sim/seed-nura.js"), baca("sim/worker-main.js")].join("\n;\n");
if (/<\/script/i.test(worker)) throw new Error("Kode worker mengandung </script");

const gaya = `<style>
  :root { color-scheme: light; }
  .sim-panel { position: fixed; right: 14px; bottom: 14px; z-index: 90; font-size: 13px; }
  .toasts { bottom: 64px; }
  .sim-pil { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px; border-radius: 999px; border: 0; background: #0f172a; color: #fff; font-weight: 600; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,.25); }
  .sim-titik { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 4px rgba(251,180,36,.25); }
  .sim-isi { display: none; position: absolute; right: 0; bottom: 48px; width: min(360px, calc(100vw - 28px)); max-height: calc(100vh - 90px); overflow-y: auto; background: #fff; border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 20px 50px rgba(0,0,0,.25); padding: 14px; }
  .sim-panel.buka .sim-isi { display: block; }
  .sim-kepala { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
  .sim-akun-list { display: grid; gap: 6px; }
  .sim-akun { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; text-align: left; border: 1px solid var(--line); background: #fff; border-radius: 10px; padding: 8px 10px; cursor: pointer; min-height: 44px; }
  .sim-akun:hover { border-color: var(--brand); background: var(--brand-soft); }
  .sim-akun b { color: var(--brand-dark); }
  .sim-akun span { grid-column: 1 / -1; color: var(--muted); font-size: 12px; }
  .sim-akun code { grid-row: 1; grid-column: 2; font-size: 11px; color: var(--muted); }
  .sim-aksi { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .sim-login { margin-top: 18px; padding: 12px; border: 1px dashed #94a3b8; border-radius: 12px; background: #f8fafc; }
  .sim-login p { margin-bottom: 8px; }
  .sim-langkah { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
  .sim-sheet td, .sim-sheet th { white-space: nowrap; font-size: 12px; padding: 6px 10px; }
  @media (max-width: 600px) { .sim-panel { right: 10px; bottom: 10px; } }
</style>`;

// Fungsi sebagai pengganti: tanda seperti $' di dalam kode server disalin apa adanya, tidak diartikan khusus oleh replace().
const kepala =
  "<title>Simulasi Nura LMS</title>\n    " +
  gaya +
  '\n    <script type="text/plain" id="kode-server">' +
  worker +
  // Satu file tanpa internet: pustaka pembaca PDF & rumus tidak ikut (rumus tampil sebagai teks yang tetap terbaca).
  "</script>\n    <script>window.NURA_PUSTAKA = '';\n" +
  baca("sim/sim-client.js") +
  "</script>";
const skrip = Object.keys(BAGIAN).map((b) => skripBagian(b)).join("");
if (/<\/script/i.test(skrip)) throw new Error("Kode tampilan mengandung </script");
const html = susunHalaman({ kepala, skrip: `<script>\n${skrip}</script>`, ikon: "data:image/png;base64," + logo().LOGO_IKON.toString("base64") });
if (!html.includes(worker)) throw new Error("Kode server tidak tersalin utuh ke simulasi");
fs.mkdirSync(path.join(root, "sim/dist"), { recursive: true });
fs.writeFileSync(path.join(root, "sim/dist/index.html"), html);
console.log("sim/dist/index.html (" + (Buffer.byteLength(html) / 1024).toFixed(0) + " KB)");
