import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { ambilToken, bacaAlamat, bacaBerkas, bacaIzin, idPenerapan, klienProyek, nyalakanDrive, perbaruiServer } from "../tools/pasang-server.mjs";
import { ALAMAT, ID_PENERAPAN, ID_PROYEK, MANIFES_LAMA, MANIFES_TANPA_DRIVE, berkasProyek, buatTiruan } from "./apps-script-tiruan.mjs";

const IZIN = { scriptId: ID_PROYEK, clientId: "k", clientSecret: "s", refreshToken: "segar-1" };
const BARU = { kode: "var VERSI = '2.0.0';", versi: "2.0.0", manifes: { timeZone: "Asia/Jakarta", runtimeVersion: "V8", webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" } } };
async function jalan(t, izin = IZIN, tambahan = {}) {
  const { token } = await ambilToken(izin, t.ambil);
  const log = [];
  const api = klienProyek({ token, scriptId: izin.scriptId, ambil: t.ambil, jeda: 1 });
  const h = await perbaruiServer({ api, alamat: ALAMAT, berkas: BARU, ambil: t.ambil, jeda: 1, maksTanya: 4, catat: (s) => log.push(s), ...tambahan });
  return { h, log };
}
const manifes = (files) => JSON.parse(files.find((f) => f.name === "appsscript").source);

test("memperbarui: kode baru, versi baru, penerapan yang SAMA; layanan Drive & zona waktu tetap; halaman lama dibuang", async () => {
  const t = buatTiruan({ lambat: 2 });
  const { h, log } = await jalan(t);
  assert.deepEqual(h, { status: "diperbarui", dari: "1.0.0", versi: "2.0.0", nomor: 8 });
  assert.equal(t.penerapan, 8);
  assert.deepEqual(t.tulis, ["PUT /content", "POST /versions", "PUT /deployments/" + ID_PENERAPAN]);
  assert.deepEqual(t.isi.map((f) => f.name + ":" + f.type), ["appsscript:JSON", "Kode:SERVER_JS"]);
  assert.match(log.join("\n"), /File lama yang tidak dipakai lagi: Index\./);
  assert.ok(t.versi[7].some((f) => f.name === "Index"), "versi sebelumnya tetap utuh untuk dikembalikan");
  assert.deepEqual(manifes(t.isi).dependencies, MANIFES_LAMA.dependencies);
  assert.equal(manifes(t.isi).timeZone, "Asia/Makassar");
});

test("dijalankan lagi saat sudah sama: tidak menulis apa pun ke Apps Script", async () => {
  const t = buatTiruan();
  await jalan(t);
  t.tulis.length = 0;
  const { h } = await jalan(t);
  assert.equal(h.status, "sama");
  assert.deepEqual(t.tulis, []);
});

test("isi editor yang belum pernah jadi versi (mis. Code.gs lama) dicadangkan dulu, baru diganti", async () => {
  const sekarang = [...berkasProyek("1.5.0"), { name: "Code", type: "SERVER_JS", source: "function lama(){}" }];
  const t = buatTiruan({ sekarang });
  const { log } = await jalan(t);
  assert.deepEqual(t.versi[8], sekarang);
  assert.match(t.ket[8], /Cadangan/);
  assert.ok(!t.isi.some((f) => f.name === "Code"));
  assert.equal(t.penerapan, 9);
  assert.match(log.join("\n"), /File lama yang tidak dipakai lagi: Index, Code/);
});

test("akses web app dikembalikan ke 'Siapa saja' bila manifes di editor lain", async () => {
  const t = buatTiruan({ sekarang: berkasProyek("1.0.0", { ...MANIFES_LAMA, webapp: { executeAs: "USER_ACCESSING", access: "MYSELF" } }) });
  await jalan(t);
  assert.deepEqual(manifes(t.isi).webapp, { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" });
});

test("proyek yang salah / tidak bisa dibuka: berhenti sebelum mengubah apa pun", async () => {
  const t = buatTiruan();
  await assert.rejects(jalan(t, { ...IZIN, scriptId: "1ProyekLainYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY" }), (e) => e.kode === "PROYEK_SALAH" && /Belum ada yang diubah/.test(e.message));
  await assert.rejects(jalan(t, { ...IZIN, scriptId: "1TidakAdaZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ" }), (e) => e.kode === "AKSES");
  assert.deepEqual(t.tulis, []);
});

test("server rusak setelah dipasang: penerapan dikembalikan ke versi lama", async () => {
  const t = buatTiruan({ rusakSetelahPasang: true });
  await assert.rejects(jalan(t), (e) => e.kode === "RUSAK" && /dikembalikan ke versi 1\.0\.0/.test(e.message));
  assert.equal(t.penerapan, 7);
});

test("server masih menjawab versi lama: tidak dikembalikan, dilaporkan 'menunggu'", async () => {
  const t = buatTiruan({ lambat: 99 });
  const { h } = await jalan(t);
  assert.equal(h.status, "menunggu");
  assert.equal(t.penerapan, 8);
});

test("server yang memang sudah rusak sebelumnya tidak 'dikembalikan'", async () => {
  const t = buatTiruan({ rusakDariAwal: true });
  await assert.rejects(jalan(t), (e) => e.kode === "RUSAK" && /Sebelum diperbarui pun/.test(e.message));
  assert.equal(t.penerapan, 8);
});

test("pesan jelas: API belum dinyalakan, izin dicabut, versi penuh", async () => {
  await assert.rejects(jalan(buatTiruan({ apiMati: true })), (e) => e.kode === "API_MATI" && /usersettings/.test(e.message));
  await assert.rejects(jalan(buatTiruan({ izinHabis: true })), (e) => e.kode === "IZIN_HABIS");
  await assert.rejects(jalan(buatTiruan({ versiPenuh: true })), (e) => e.kode === "VERSI_PENUH");
});

test("gangguan sementara Google dicoba ulang", async () => {
  const t = buatTiruan();
  let sisa = 2;
  const asli = t.ambil;
  t.ambil = async (url, o) => (url.includes("/content") && sisa-- > 0 ? new Response("{}", { status: 503 }) : asli(url, o));
  assert.equal((await jalan(t)).h.status, "diperbarui");
});

// ------------------------------------------------------------------ Pembaca Google Drive (OCR)
async function drive(t, tambahan = {}) {
  const { token } = await ambilToken(IZIN, t.ambil);
  const log = [];
  const api = klienProyek({ token, scriptId: IZIN.scriptId, ambil: t.ambil, jeda: 1 });
  const h = await nyalakanDrive({ api, alamat: ALAMAT, ambil: t.ambil, jeda: 1, maksTanya: 6, catat: (s) => log.push(s), ...tambahan });
  return { h, log };
}
const layanan = (files) => (manifes(files).dependencies?.enabledAdvancedServices || []).map((x) => x.serviceId + ":" + x.version + ":" + x.userSymbol);
const tanpaDrive = berkasProyek("2.0.0", MANIFES_TANPA_DRIVE);

test("Google Drive belum aktif: layanannya ditambahkan sebagai versi tersendiri, isi & setelan lain tidak berubah", async () => {
  const t = buatTiruan({ terpasang: tanpaDrive, lapor: true, driveNyala: 2, lambat: 1 });
  const { h } = await drive(t);
  assert.deepEqual(h, { status: "aktif", baru: true });
  assert.deepEqual(t.tulis, ["PUT /content", "POST /versions", "PUT /deployments/" + ID_PENERAPAN]);
  assert.deepEqual([t.penerapan, layanan(t.isi)], [8, ["drive:v3:Drive"]]);
  assert.match(t.ket[8], /^Nura LMS 2\.0\.0 \+ layanan Google Drive$/);
  const { dependencies, ...lain } = manifes(t.isi);
  assert.deepEqual(lain, MANIFES_TANPA_DRIVE);
  for (const nama of ["Kode", "Index"]) assert.equal(t.isi.find((f) => f.name === nama).source, tanpaDrive.find((f) => f.name === nama).source);
  // Pembaruan kode berikutnya mempertahankan layanan itu, dan tidak menambahkannya lagi.
  t.tulis.length = 0;
  assert.equal((await jalan(t, IZIN, { berkas: { ...BARU, kode: "var VERSI = '2.1.0';", versi: "2.1.0" } })).h.status, "diperbarui");
  assert.deepEqual(layanan(t.isi), ["drive:v3:Drive"]);
  t.tulis.length = 0;
  assert.deepEqual((await drive(t)).h, { status: "aktif" });
  assert.deepEqual(t.tulis, []);
});

test("Google Drive sudah aktif, server lama, atau server sedang bermasalah: proyek tidak disentuh", async () => {
  for (const [opsi, status] of [
    [{ terpasang: tanpaDrive, lapor: true, driveNyala: "manual" }, "aktif"],
    [{ terpasang: tanpaDrive }, "dilewati"],
    [{ terpasang: tanpaDrive, lapor: true, rusakDariAwal: true }, "dilewati"],
    [{ terpasang: berkasProyek("2.0.0"), lapor: true, driveNyala: false }, "belum"],
  ]) {
    const t = buatTiruan(opsi);
    const { h } = await drive(t);
    assert.equal(h.status, status, JSON.stringify(opsi.lapor));
    assert.deepEqual(t.tulis, []);
  }
});

test("server menolak setelah layanan Drive dipasang: isi proyek & penerapan dikembalikan, dicoba paling banyak dua kali", async () => {
  const t = buatTiruan({ terpasang: tanpaDrive, lapor: true, driveNyala: 0, rusakDenganDrive: true });
  for (const ke of [1, 2]) {
    const { h } = await drive(t);
    assert.equal(h.status, "dikembalikan", "percobaan " + ke);
    assert.equal(t.penerapan, 7);
    assert.deepEqual(t.isi, tanpaDrive);
  }
  t.tulis.length = 0;
  const { h } = await drive(t);
  assert.deepEqual([h.status, t.tulis.length], ["belum", 0]);
  // Pembaruan kode berikutnya tetap jalan tanpa layanan itu.
  assert.equal((await jalan(t, IZIN, { berkas: { ...BARU, kode: "var VERSI = '2.1.0';", versi: "2.1.0" } })).h.status, "diperbarui");
  assert.deepEqual(layanan(t.isi), []);
});

test("Apps Script menolak manifes atau versinya penuh: server tidak berubah dan isi editor dikembalikan", async () => {
  const penuh = buatTiruan({ terpasang: tanpaDrive, lapor: true, versiPenuh: true });
  assert.equal((await drive(penuh)).h.status, "dikembalikan");
  assert.deepEqual([penuh.penerapan, penuh.isi], [7, tanpaDrive]);
  const tolak = buatTiruan({ terpasang: tanpaDrive, lapor: true });
  const asli = tolak.ambil;
  tolak.ambil = async (url, o = {}) =>
    o.method === "PUT" && url.endsWith("/content") && /enabledAdvancedServices/.test(o.body) ? new Response(JSON.stringify({ error: { message: "Invalid manifest" } }), { status: 400 }) : asli(url, o);
  const { h } = await drive(tolak);
  assert.equal(h.status, "dikembalikan");
  assert.match(h.sebab, /Invalid manifest/);
  assert.deepEqual([tolak.penerapan, tolak.isi], [7, tanpaDrive]);
});

test("API Drive tidak kunjung menyala: layanan tetap terpasang dan dilaporkan belum aktif", async () => {
  const t = buatTiruan({ terpasang: tanpaDrive, lapor: true, driveNyala: false });
  const { h } = await drive(t);
  assert.deepEqual([h.status, h.baru], ["belum", true]);
  assert.match(h.sebab, /belum menyala/);
  assert.equal(t.penerapan, 8);
});

test("isi editor yang belum disimpan dicadangkan dulu sebelum layanan Drive ditambahkan", async () => {
  const sekarang = [...tanpaDrive, { name: "Catatan", type: "SERVER_JS", source: "// punya pemilik" }];
  const t = buatTiruan({ terpasang: tanpaDrive, sekarang, lapor: true, driveNyala: 0 });
  assert.equal((await drive(t)).h.status, "aktif");
  assert.deepEqual(t.versi[8], sekarang);
  assert.match(t.ket[8], /Cadangan/);
  assert.equal(t.penerapan, 9);
});

test("alamat server & berkas dist di repositori siap dipasang", () => {
  assert.match(idPenerapan(bacaAlamat()), /^AKfyc/);
  const b = bacaBerkas();
  assert.ok(b.kode.includes(`VERSI: '${b.versi}'`));
  assert.deepEqual(Object.keys(b).sort(), ["kode", "manifes", "versi"], "tampilan tidak ikut dipasang ke Apps Script");
  assert.equal(b.manifes.webapp.access, "ANYONE_ANONYMOUS");
  assert.throws(() => idPenerapan("https://docs.google.com/spreadsheets/d/abc"), /alamat-server/);
  assert.throws(() => bacaIzin('{"scriptId":"x"}'), /tidak lengkap/);
});

test("alur kerja tanpa secret: berakhir tanpa galat dan tidak mengubah server", () => {
  const env = { ...process.env, NURA_APPS_SCRIPT: "" };
  delete env.GITHUB_STEP_SUMMARY;
  const out = execFileSync(process.execPath, ["tools/pasang-server.mjs"], { cwd: new URL("..", import.meta.url), env, encoding: "utf8" });
  assert.match(out, /::notice title=Pembaruan server otomatis belum disiapkan/);
});
