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
});
