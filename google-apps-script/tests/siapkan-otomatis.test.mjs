/** Pengaturan awal pembaruan otomatis: semua langkah dengan clasp, gh, dan Google tiruan (tanpa internet). */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { bacaAlamatIzin, bacaTautanProyek, siapkan, tautanIzin } from "../tools/siapkan-otomatis.mjs";
import { ALAMAT, ID_PROYEK, buatTiruan } from "./apps-script-tiruan.mjs";

const BERKAS = { kode: "var VERSI = '2.0.0';", html: "<p>2.0.0</p>", versi: "2.0.0", manifes: { runtimeVersion: "V8", webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" } } };
const TAUTAN = `https://script.google.com/u/0/home/projects/${ID_PROYEK}/edit`;

const CLASP = `
import fs from "node:fs"; import path from "node:path"; import readline from "node:readline";
const m = JSON.parse(fs.readFileSync("appsscript.json", "utf8"));
const state = "st-" + String(process.pid).padStart(40, "0");
console.log("Authorize clasp by visiting this url: https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=http%3A%2F%2Flocalhost%3A8888&access_type=offline&scope=" + encodeURIComponent(m.oauthScopes.join(" ")) + "&state=" + state + "&code_challenge=" + "c".repeat(43) + "&code_challenge_method=S256&response_type=code&client_id=1072944905499-vm2v2i5dvn0a0d2o4ca36i1vge8cvbn0.apps.googleusercontent.com");
readline.createInterface({ input: process.stdin }).once("line", (b) => {
  const q = new URL(b).searchParams;
  if (q.get("state") !== state || q.get("code") === "basi") { console.error("rejected"); process.exit(1); }
  fs.writeFileSync(path.join(process.env.HOME, ".clasprc.json"), JSON.stringify({ tokens: { default: { type: "authorized_user", client_id: "k", client_secret: "rahasia-klien", refresh_token: "segar-1" } } }));
  process.exit(0);
});`;
const GH = `
import fs from "node:fs";
const a = process.argv.slice(2), catat = process.env.UJI_GH;
const masukan = a[0] === "secret" ? fs.readFileSync(0, "utf8") : "";
if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) process.exit(9);
fs.appendFileSync(catat, JSON.stringify({ a, masukan }) + "\\n");
if (a[0] === "auth" && a[1] === "login") { console.error("! First copy your one-time code: AB12-CD34\\nOpen this URL to continue in your web browser: https://github.com/login/device"); setTimeout(() => process.exit(0), 700); }
`;

let portUji = 18480;
async function mulai(t, opsi = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uji-siapkan-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "clasp.mjs"), CLASP);
  fs.writeFileSync(path.join(dir, "gh.mjs"), GH);
  process.env.UJI_GH = path.join(dir, "gh.log");
  const google = opsi.google || buatTiruan();
  const keluar = new PassThrough();
  let layar = "";
  keluar.on("data", (d) => (layar += d));
  const masuk = new PassThrough();
  let tautan;
  const siap = new Promise((r) => (tautan = r));
  const hasil = siapkan({
    keluar,
    masuk,
    port: (portUji += 20),
    webHost: "",
    clasp: [process.execPath, path.join(dir, "clasp.mjs")],
    gh: opsi.tanpaGh ? [path.join(dir, "tidak-ada")] : [process.execPath, path.join(dir, "gh.mjs")],
    ambil: google.ambil,
    alamat: ALAMAT,
    berkas: BERKAS,
    jeda: 1,
    tungguAkhir: 5000,
    laporTautan: tautan,
  });
  hasil.catch(() => {});
  const url = await siap;
  const keadaan = () => fetch(url + "/keadaan").then((r) => r.json());
  /** Menunggu keadaan yang cocok. */
  const sampai = async (cocok) => {
    for (let i = 0; i < 400; i++) {
      const s = await keadaan();
      if (cocok(s)) return s;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("keadaan tidak tercapai: " + JSON.stringify(await keadaan()));
  };
  const jawab = (s, nilai) => fetch(url + "/jawab", { method: "POST", body: JSON.stringify({ nomor: s.tugas.nomor, nilai }) });
  const tugas = (judul, lagi = () => true) => sampai((s) => s.tugas && s.tugas.judul.includes(judul) && lagi(s.tugas));
  const izin = (s, code = "ok") => `http://localhost:8888/?state=${new URL(s.tugas.tautan.url).searchParams.get("state")}&code=${code}`;
  return { url, hasil, google, masuk, sampai, tugas, jawab, izin, layar: () => layar, gh: () => fs.readFileSync(process.env.UJI_GH, "utf8").trim().split("\n").map((b) => JSON.parse(b)) };
}

test("lewat halaman web: izin → proyek → server diperbarui → secret GitHub, dengan kesalahan yang bisa diperbaiki", async (t) => {
  const u = await mulai(t, { google: buatTiruan({ apiMati: true }) });
  assert.equal((await fetch(new URL("/", u.url))).status, 404, "tanpa kunci tidak bisa dibuka");
  assert.match(await (await fetch(u.url)).text(), /Pembaruan otomatis Nura LMS/);

  let s = await u.tugas("Beri izin");
  const minta = new URL(s.tugas.tautan.url).searchParams;
  assert.ok(!/cloud-platform|auth\/drive|gmail|spreadsheets/.test(minta.get("scope")), "hanya izin Apps Script");
  assert.match(minta.get("prompt"), /consent/);
  assert.equal(minta.get("redirect_uri"), "http://localhost:8888");
  await u.jawab(s, "halo");
  s = await u.tugas("Beri izin", (x) => /bukan alamat lengkap/.test(x.galat));
  await u.jawab(s, u.izin(s, "basi"));
  s = await u.tugas("Beri izin", (x) => /menolak alamat itu/.test(x.galat));
  await u.jawab(s, u.izin(s));

  s = await u.tugas("Pilih proyek");
  assert.equal(s.tugas.tautan.url, "https://script.google.com/home?authuser=pemilik%40contoh.id");
  await u.jawab(s, "https://docs.google.com/spreadsheets/d/1abcabcabcabcabcabcabcabcabcabcabcabcabc/edit");
  s = await u.tugas("Pilih proyek", (x) => /Spreadsheet/.test(x.galat));
  await u.jawab(s, TAUTAN);
  s = await u.tugas("Nyalakan Google Apps Script API");
  assert.match(s.tugas.tautan.url, /usersettings/);
  u.google.apiMati = false;
  await u.jawab(s, "ya");

  s = await u.tugas("Sambungkan ke GitHub");
  assert.equal(s.tugas.kode, "AB12-CD34");
  s = await u.sampai((x) => x.selesai);
  assert.match(s.selesai.judul, /Selesai/);
  assert.equal((await u.hasil).status, "diperbarui");
  assert.equal(u.google.penerapan, 8);

  const gh = u.gh();
  const set = gh.find((x) => x.a[0] === "secret");
  assert.deepEqual(set.a, ["secret", "set", "NURA_APPS_SCRIPT", "--repo", "nuraeducation/lms"]);
  assert.deepEqual(JSON.parse(set.masukan), { scriptId: ID_PROYEK, clientId: "k", clientSecret: "rahasia-klien", refreshToken: "segar-1" });
  assert.ok(gh.some((x) => x.a.join(" ") === "workflow run server.yml --repo nuraeducation/lms"));
  assert.ok(!/segar-1|rahasia-klien|akses-1/.test(u.layar() + JSON.stringify(s)), "izin tidak pernah tampil");
});

test("lewat terminal saja, proyek salah lalu benar, tanpa gh: secret disalin dengan tombol", async (t) => {
  const u = await mulai(t, { tanpaGh: true });
  let s = await u.tugas("Beri izin");
  u.masuk.write("\n" + u.izin(s) + "\n");
  s = await u.tugas("Pilih proyek");
  u.masuk.write("https://script.google.com/home/projects/1ProyekLainYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY/edit\n");
  s = await u.tugas("Pilih proyek", (x) => /bukan proyek yang menjalankan LMS/.test(x.galat));
  assert.deepEqual(u.google.tulis, []);
  u.masuk.write(TAUTAN + "\n");
  s = await u.tugas("Simpan izin di GitHub");
  assert.equal(s.tugas.salin[0].nilai, "NURA_APPS_SCRIPT");
  assert.equal(JSON.parse(s.tugas.salin[1].nilai).refreshToken, "segar-1");
  assert.ok(!u.layar().includes("segar-1"), "isi secret tidak ditulis di terminal");
  u.masuk.write("\n");
  assert.equal((await u.hasil).status, "diperbarui");
});

test("kotak izin tidak dicentang semua, dan akun yang bukan pembuat proyek", async (t) => {
  const google = buatTiruan({ milik: "lain@contoh.id", lingkup: ["https://www.googleapis.com/auth/script.projects"] });
  const u = await mulai(t, { google });
  let s = await u.tugas("Beri izin");
  await u.jawab(s, u.izin(s));
  s = await u.tugas("Beri izin", (x) => /belum dicentang/.test(x.galat));
  google.lingkup.push("https://www.googleapis.com/auth/script.deployments");
  await u.jawab(s, u.izin(s));
  s = await u.tugas("Pilih proyek");
  await u.jawab(s, TAUTAN);
  s = await u.tugas("Akunnya berbeda");
  assert.deepEqual(google.tulis, []);
  await u.jawab(s, "ganti");
  s = await u.tugas("Beri izin");
  await u.jawab(s, u.izin(s));
  s = await u.tugas("Pilih proyek");
  await u.jawab(s, TAUTAN);
  s = await u.tugas("Akunnya berbeda");
  await u.jawab(s, "Lanjut");
  assert.equal((await u.hasil).status, "diperbarui");
});

test("server rusak setelah diperbarui: dikembalikan, dan halaman menampilkan sebabnya", async (t) => {
  const u = await mulai(t, { google: buatTiruan({ rusakSetelahPasang: true }) });
  await fetch(u.url);
  let s = await u.tugas("Beri izin");
  await u.jawab(s, u.izin(s));
  s = await u.tugas("Pilih proyek");
  await u.jawab(s, TAUTAN);
  s = await u.sampai((x) => x.selesai);
  assert.equal(s.selesai.gagal, true);
  assert.match(s.selesai.isi, /dikembalikan ke versi 1\.0\.0/);
  await assert.rejects(u.hasil);
  assert.equal(u.google.penerapan, 7);
});

test("tautan izin tahan diubah Cloud Shell: tanpa alamat localhost yang terbaca, di halaman maupun terminal", async (t) => {
  // Meniru pengubah alamat: localhost:PORT (biasa / kode persen) menjadi alamat pratinjau.
  const ubah = (s) => s.replace(/http(:|%3A)(\/\/|%2F%2F)localhost(:|%3A)(\d+)/gi, (_, a, b, c, p) => encodeURIComponent(`https://${p}-cs-1.cloudshell.dev`));
  const u = await mulai(t);
  const s = await u.tugas("Beri izin");
  assert.equal(new URL(ubah(s.tugas.tautan.url)).searchParams.get("redirect_uri"), "http://localhost:8888");
  const pendek = /Buka izin Google: (\S+)/.exec(u.layar())[1];
  assert.match(pendek, /^https:\/\/nuraeducation\.github\.io\/lms\/izin\.html#[\w-]+\.c{43}$/);
  assert.ok(!/localhost|redirect/.test(pendek));

  // izin.html menyusun permintaan yang sama persis dengan milik clasp.
  const halaman = fs.readFileSync(new URL("../pages/izin.html", import.meta.url), "utf8");
  const unsur = {};
  const dok = { getElementById: (id) => (unsur[id] ||= {}) };
  const jalankan = (hash) => new Function("document", "location", "window", /<script>([\s\S]*)<\/script>/.exec(halaman)[1])(dok, { hash }, { addEventListener() {} });
  jalankan(new URL(pendek).hash);
  const isi = (x) => Object.fromEntries(new URL(x).searchParams);
  assert.deepEqual(isi(unsur.buka.href), isi(s.tugas.tautan.url));
  assert.equal(unsur.ada.hidden, false);
  delete unsur.buka;
  jalankan("#javascript:alert(1)");
  assert.equal(unsur.ada.hidden, true);
  assert.equal(unsur.buka, undefined);

  // clasp meminta hal lain: terminal memakai tautan lengkap, bukan izin.html yang isinya tidak cocok.
  const lain = tautanIzin(s.tugas.tautan.url.replace("access_type=offline", "access_type=online"));
  assert.equal(lain.terminal, lain.halaman);
  await u.jawab(s, "https://accounts.google.com/signin/oauth/error?authError=Cg&client_id=k");
  const baru = await u.tugas("Beri izin", (x) => /Google menolak tautan izinnya/.test(x.galat));
  await u.jawab(baru, u.izin(baru));
  await u.jawab(await u.tugas("Pilih proyek"), TAUTAN);
  assert.equal((await u.hasil).status, "diperbarui");
});

test("pembaca tautan proyek & alamat izin", () => {
  assert.equal(bacaTautanProyek(TAUTAN).id, ID_PROYEK);
  assert.equal(bacaTautanProyek(`https://script.google.com/d/${ID_PROYEK}/edit?usp=drivesdk`).id, ID_PROYEK);
  assert.equal(bacaTautanProyek(" " + ID_PROYEK + " ").id, ID_PROYEK);
  assert.match(bacaTautanProyek(ALAMAT).galat, /alamat server LMS/);
  assert.match(bacaTautanProyek("https://script.google.com/home").galat, /belum terbaca/);
  assert.equal(bacaAlamatIzin("http://localhost:8888/?state=a&code=b", "a").alamat, "http://localhost:8888/?state=a&code=b");
  assert.equal(bacaAlamatIzin("http://localhost:8888/?error=access_denied&state=a", "a").batal, true);
  assert.equal(bacaAlamatIzin("http://localhost:8888/?state=lama&code=b", "a").batal, true);
  assert.match(bacaAlamatIzin("https://accounts.google.com/o/oauth2/v2/auth?x=1", "a").galat, /belum memuat/);
});
