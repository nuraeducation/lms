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

test("cekVersi: mendeteksi kode LMS lama di file lain yang menimpa kode baru", () => {
  const g = createGas({ bundle: true, withUi: true });
  seedDemo(g);
  const baik = g.ctx.cekVersi();
  assert.equal(baik.cocok, true);
  assert.match(g.ui.alerts.at(-1).msg, /✅ Kode di proyek ini versi[\s\S]*Kelola penerapan[\s\S]*ID proyek Apps Script ini: 1TiruanIdProyekAppsScript/);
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
