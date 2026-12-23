import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createGas, DIST } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

test("bundel salin-tempel (dist/Kode.gs + dist/Index.html) berfungsi utuh", () => {
  execFileSync(process.execPath, ["tools/build.mjs"], { cwd: new URL("..", import.meta.url) });
  const g = createGas({ bundle: true });
  const demo = seedDemo(g);
  const t = g.call("auth.login", null, { username: demo.siswa[0], sandi: demo.siswa[1] });
  assert.equal(t.ok, true);
  assert.equal(g.call("siswa.materi", t.data.token, {}).data.length, 3);
  const html = g.ctx.doGet().getContent();
  assert.ok(!html.includes("<?"), "tanpa scriptlet");
  for (const fn of ["function rpc(", "VIEWS['SISWA:beranda']", "VIEWS['ADMIN:jadwal']", "--brand:", "var LOGO_IKON = 'data:image/png;base64,", "var LOGO_PENUH = 'data:image/png;base64,"]) assert.ok(html.includes(fn), "memuat " + fn);
  const manifest = JSON.parse(fs.readFileSync(DIST + "/appsscript.json", "utf8"));
  assert.equal(manifest.webapp.executeAs, "USER_DEPLOYING");
  assert.equal(manifest.timeZone, "Asia/Jakarta");
});

test("versi tampilan = versi server = package.json (dipakai untuk mendeteksi server Apps Script yang belum diperbarui)", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const cfg = fs.readFileSync(new URL("../src/00_Config.js", import.meta.url), "utf8");
  assert.equal(/var VERSI_TAMPILAN = '([\d.]+)';/.exec(app)[1], pkg.version);
  assert.equal(/VERSI: '([\d.]+)'/.exec(cfg)[1], pkg.version);
  const main = fs.readFileSync(new URL("../src/10_Main.js", import.meta.url), "utf8");
  assert.equal(/var VERSI_KODE_INI_ = '([\d.]+)';/.exec(main)[1], pkg.version);
});

test("cekVersi: memeriksa versi yang DITERAPKAN di alamat server aplikasi, bukan hanya kode tersimpan", () => {
  execFileSync(process.execPath, ["tools/build.mjs"], { cwd: new URL("..", import.meta.url) });
  const alamat = fs
    .readFileSync(new URL("../pages/alamat-server.txt", import.meta.url), "utf8")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find((s) => s && !s.startsWith("#"));
  const ujung = "…" + /\/s\/([A-Za-z0-9_-]+)\/exec$/.exec(alamat)[1].slice(-8);
  const g = createGas({ bundle: true, withUi: true });
  seedDemo(g);
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  let versiServer = "1.9.2";
  g.wa.balas = (req) => (req.url === alamat ? { kode: 200, isi: { ok: true, data: { nama: "Nura", versi: versiServer } } } : { kode: 404, isi: "" });

  // Kode baru sudah disimpan, penerapan masih versi lama: jelaskan bahwa kode BELUM DITERAPKAN.
  const lama = g.ctx.cekVersi();
  assert.equal(lama.cocok, true);
  assert.equal(lama.versiDiterapkan, "1.9.2");
  assert.equal(lama.alamat, alamat);
  const minta = g.wa.permintaan.at(-1);
  assert.equal(minta.method, "post");
  assert.equal(JSON.parse(minta.payload).action, "app.info");
  const pesan = g.ui.alerts.at(-1).msg;
  assert.match(pesan, new RegExp("Kode TERSIMPAN di proyek ini: versi " + pkg.version.replace(/\./g, "\\.") + " ✅"));
  assert.ok(pesan.includes("ID penerapan berakhiran " + ujung + "): 1.9.2 ❌"), pesan);
  assert.match(pesan, /BELUM DITERAPKAN[\s\S]*Kelola penerapan[\s\S]*Versi baru[\s\S]*Jangan pilih "Penerapan baru"/);

  // Sesudah diterapkan.
  versiServer = pkg.version;
  assert.equal(g.ctx.cekVersi().versiDiterapkan, pkg.version);
  assert.match(g.ui.alerts.at(-1).msg, /DITERAPKAN[^\n]*✅\nServer sudah diperbarui/);

  // Alamat tidak dapat dihubungi: beri tahu, jangan gagal.
  g.wa.balas = () => ({ kode: 403, isi: "" });
  assert.equal(g.ctx.cekVersi().versiDiterapkan, "");
  assert.match(g.ui.alerts.at(-1).msg, /tidak dapat diperiksa: HTTP 403/);
});

test("gaya tampilan & skrip tetap dikenal browser lama (HP dan laptop yang tidak lagi menerima pembaruan)", () => {
  // Pemilih/properti berikut baru dikenal Chrome 87–105+: aturan yang memuatnya diabaikan utuh oleh browser lama.
  const css = fs.readFileSync(new URL("../src/Styles.html", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual(css.match(/:has\(|:is\(|:where\(|[;{\s]inset:|\d(?:dvh|svh|lvh)\b|@container|@layer|color-mix\(/g) || [], []);
  // Regex lookbehind membuat seluruh skrip gagal diurai di Safari < 16.4.
  const app = fs.readFileSync(DIST + "/Index.html", "utf8");
  assert.equal(/\(\?<[=!]/.test(app), false);
});

test("simulasi satu file tersusun utuh: halaman & kode server masing-masing tepat satu kali", () => {
  // Kode server boleh memuat tanda seperti $' yang diartikan khusus oleh String.replace().
  const sim = fs.readFileSync(new URL("../sim/dist/index.html", import.meta.url), "utf8");
  for (const tanda of ["<!DOCTYPE html>", "</html>", 'id="kode-server"', "function logicShuffle_(", "function mulaiAplikasi("]) assert.equal(sim.split(tanda).length - 1, 1, tanda);
});

test("cekVersi: mendeteksi kode LMS lama di file lain yang menimpa kode baru", () => {
  const g = createGas({ bundle: true, withUi: true });
  seedDemo(g);
  const baik = g.ctx.cekVersi();
  assert.equal(baik.cocok, true);
  assert.match(g.ui.alerts.at(-1).msg, /Kode TERSIMPAN di proyek ini[\s\S]*ID proyek Apps Script ini: 1TiruanIdProyekAppsScript/);
  // Tiru file Code.gs versi 1.3.0 yang dimuat setelah Kode.gs: APP ikut tertimpa.
  g.ctx.APP.VERSI = "1.3.0";
  const lama = g.ctx.cekVersi();
  assert.equal(lama.cocok, false);
  assert.equal(lama.versiBerjalan, "1.3.0");
  assert.match(g.ui.alerts.at(-1).msg, /MASALAH DITEMUKAN: kode yang berjalan versi 1\.3\.0[\s\S]*sisakan hanya Kode\.gs dan Index\.html/);
  // Pengunjung anonim (google.script.run tanpa login Google) tidak dapat menjalankannya.
  g.users.active = "";
  assert.throws(() => g.ctx.cekVersi(), /pemilik\/editor/);
});
