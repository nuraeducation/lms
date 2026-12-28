/**
 * Uji end-to-end Unggah Jadwal: admin mengunggah file Excel bersusunan cetakan aSc TimeTables, mencocokkan nama, memperbaiki
 * pertemuan, lalu menyimpan; siswa tiap kelas otomatis menerima jadwal kelasnya sendiri. Bagian kedua: satu file Excel untuk
 * semua kelas beserta siswanya, dengan ruang yang digilir LMS (v1.17).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";
import { buatXlsx } from "./docx-tulis.mjs";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";
const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
/** Kepala kolom seperti pada cetakan: pekan di atas, jam di bawahnya. Tanggalnya sudah lampau kapan pun tes ini dijalankan. */
const PEKAN_LALU = ["10-16 Agustus 2026", "17-23 Agustus 2026"].flatMap((p) => ["16:00 - 17:30", "19:00 - 20:30"].map((j) => p + "\n" + j));

/** File Excel: kelas = {nama: {"Senin|kolom": teks}}, satu lembar per kelas. */
function fileJadwal(nama, kelas, kepala = PEKAN_LALU) {
  const lembar = Object.entries(kelas).map(([k, isi]) => ({
    nama: k.slice(0, 31),
    baris: [[k], ["NURA EDUCATION"], ["", ...kepala], ...HARI.map((h) => [h, ...kepala.map((_, i) => isi[h + "|" + i] || "")]), ["Menghasilkan jadwal:8/9/2026", "", "", "", "aSc Timetables"]],
  }));
  return { name: nama, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(buatXlsx(lembar)) };
}
const AGUSTUS = {
  "X IPA 1": { "Senin|1": "Bu Rina", "Rabu|1": "Dimas Prasetyo", "Jumat|1": "Bu Rina", "Senin|3": "Dimas Prasetyo", "Rabu|3": "Bu Rina" },
  "XI IPA 2": { "Selasa|1": "Dimas Prasetyo", "Kamis|1": "Ms. Tamara", "Selasa|3": "Ms. Tamara", "Kamis|3": "Dimas Prasetyo" },
  "Nura Flamboyan": { "Sabtu|1": "Dimas Prasetyo", "Sabtu|3": "Bu Rina" },
};

let srv;
let browser;
let L;
/** Server contoh dan peramban baru untuk satu kelompok tes. */
function siapkan() {
  before(async () => {
    srv = await startDevServer({ port: 0 });
    L = srv.g.ctx;
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });
}

async function halaman(opsi = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, ...opsi });
  page.setDefaultTimeout(12000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  await page.goto(srv.url);
  return page;
}
async function masuk(page, user, sandi) {
  await page.fill("#username", user);
  await page.fill("#sandi", sandi);
  await page.click("#form-login button[type=submit]");
  await page.locator(".content h1").first().waitFor();
}
async function toast(page, re) {
  try {
    await page.locator(".toast", { hasText: re }).first().waitFor({ timeout: 15000 });
  } catch (e) {
    throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(await page.locator(".toast").allInnerTexts())} · galat JS: ${JSON.stringify(page.errors)}`);
  }
}
async function foto(page, nama) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
}
/** Buka menunya sebagai admin. */
async function admin(opsi) {
  const page = await halaman(opsi);
  await masuk(page, "admin", "admin123");
  await page.goto(srv.url + "#unggah-jadwal");
  await page.locator("#uj-zona").waitFor();
  return page;
}
async function unggah(page, ...file) {
  await page.setInputFiles("#uj-file", file);
  await page.locator("#uj-aksi").waitFor();
}
/** Tunggu server selesai memeriksa, lalu tulisan bilah bawahnya. */
async function siap(page) {
  await page.locator("#uj-simpan:not([disabled])").waitFor();
  return (await page.locator("#uj-aksi .grow").innerText()).trim();
}
const kartu = (page, kelas) => page.locator("#uj-kelas .card", { has: page.locator("h2", { hasText: new RegExp(`^${kelas}$`) }) });
/** Sel pertemuan pada baris hari itu; ke = urutan dari kiri. */
const sel = (page, kelas, hari, ke = 0) => kartu(page, kelas).locator("tr", { has: page.locator("th", { hasText: hari }) }).locator(".kisi-sel").nth(ke);
const senin = () => L.logicAddDays_(L.logicMondayOf_(srv.g.today()), 7); // Senin depan
const tgl = (pekan, hari) => L.logicAddDays_(senin(), pekan * 7 + hari - 1);
const tabel = (nama) => { L.dbReset_(); const r = JSON.parse(JSON.stringify(L.dbSemua_(nama))); L.dbReset_(); return r; };
const pertemuan = (kelas) => {
  const k = tabel("Kelas").find((x) => x.nama === kelas);
  return tabel("Pertemuan").filter((m) => m.kelasId === k.id && m.tanggal >= tgl(0, 1) && m.tanggal <= tgl(1, 7) && !m.jenis).sort((a, b) => (a.tanggal + a.mulai < b.tanggal + b.mulai ? -1 : 1));
};
/** Simpan; bila LMS bertanya karena ada bentrok, tetap simpan. → tulisan pada kartu hasilnya */
async function simpan(page) {
  await page.locator("#uj-simpan").click();
  const lanjut = page.locator(".modal button", { hasText: "Tetap simpan" });
  const hasil = page.locator(".hasil-unggah").first();
  await Promise.race([lanjut.waitFor(), hasil.waitFor()]);
  if (await lanjut.count()) await lanjut.click();
  await hasil.waitFor();
  return hasil.innerText();
}
async function muat(page, ket) {
  const lebar = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(lebar[0] <= lebar[1], "halaman tidak melebar" + ket + ": " + lebar);
}
const api = (aksi, token, isi) => { const r = srv.g.call(aksi, token, isi); assert.equal(r.ok, true, aksi + ": " + r.error); return r.data; };

describe("UI unggah jadwal (E2E)", () => {
  siapkan();

  it("file dibaca, tanggal lampau digeser, nama dicocokkan, dan kelas baru dikenali", async () => {
    const page = await admin();
    await foto(page, "1-pilih-file");
    await unggah(page, fileJadwal("Jadwal Agustus.xlsx", AGUSTUS));
    assert.match(await page.locator("#uj-ringkas").innerText(), /^3 kelas · 11 pertemuan · Sen, 10 Agu 2026 – Sab, 22 Agu 2026$/);
    await page.locator("#uj-lewat").getByText("Semua tanggal pada jadwal ini sudah lewat.").waitFor();
    assert.equal(await page.locator("#uj-simpan").isDisabled(), true);
    assert.match(await page.locator("#uj-aksi").innerText(), /Pilih pekan pertama yang benar dulu/);
    assert.equal(await page.locator(".pesan-notif").count(), 0, "belum ada contoh pesan selama tanggalnya belum benar");
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    assert.equal(await page.locator("#uj-mulai").inputValue(), senin());
    assert.match(await page.locator("#uj-ket-mulai").innerText(), /Mulai Senin, .* Di file: 10 Agu 2026\./);
    await page.locator("#uj-lewat").waitFor({ state: "hidden" });
    // X IPA 1 & XI IPA 2 punya siswa (Ahmad, Siti, Fajar, Nabila); kelas baru belum.
    assert.equal(await siap(page), "11 pertemuan · 4 siswa dikabari");

    // Nama: yang mirip dan yang belum ada diminta dipastikan; yang pasti cukup diringkas.
    const perlu = page.locator("#uj-nama .card-body > .pasang-nama");
    assert.deepEqual(await perlu.locator("b").allInnerTexts(), ["Nura Flamboyan", "Bu Rina", "Ms. Tamara"]);
    assert.deepEqual(await perlu.locator("small").allInnerTexts(), ["Kelas · 2 pertemuan · belum ada di LMS", "Trainer · 4 pertemuan · mirip, mohon dipastikan", "Trainer · 2 pertemuan · belum ada di LMS"]);
    assert.deepEqual(await perlu.locator("select").evaluateAll((s) => s.map((x) => x.selectedOptions[0].textContent)), ["➕ Buat kelas baru “Nura Flamboyan”", "Rina Kartika, S.Pd.", "Belum punya akun, tulis namanya saja"]);
    assert.match(await page.locator("#uj-nama .nama-kenal summary").innerText(), /Nama lain yang sudah dikenali \(3\)/);

    // Tabelnya bersusunan seperti cetakan aSc: baris hari, kolom pekan + jam.
    const isiTabel = await kartu(page, "X IPA 1").locator("tr").evaluateAll((b) => b.map((r) => [...r.querySelectorAll("th, .kisi-sel b")].map((x) => x.textContent.trim())).filter((r) => r.length > 1 && /^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)/.test(r[0])));
    assert.deepEqual(isiTabel.map((r) => [r[0].match(/^[A-Z][a-z]+/)[0], ...r.slice(1)]), [["Senin", "Rina Kartika, S.Pd.", "Dimas Prasetyo, S.Si."], ["Rabu", "Dimas Prasetyo, S.Si.", "Rina Kartika, S.Pd."], ["Jumat", "Rina Kartika, S.Pd."]]);
    assert.match(await kartu(page, "Nura Flamboyan").locator(".card-head").innerText(), /Kelas baru[\s\S]*Belum ada siswa/);
    await foto(page, "2-periksa");

    // Mengganti padanan: tabel, status, dan jumlah yang dikabari ikut berubah.
    await perlu.nth(0).locator("select").selectOption("lewati");
    assert.equal(await siap(page), "9 pertemuan · 4 siswa dikabari");
    assert.equal(await kartu(page, "Nura Flamboyan").count(), 0);
    await perlu.nth(0).locator("select").selectOption({ label: "XII UTBK Intensif" });
    assert.equal(await siap(page), "11 pertemuan · 5 siswa dikabari"); // Rizky ikut; Fajar ada di dua kelas tetapi satu orang
    assert.deepEqual(page.errors, []);

    // Meninggalkan halaman: ditanya dulu; memilih "Batal" tetap di halaman ini.
    await page.locator(".nav a", { hasText: "Ruang" }).first().click();
    const tanya = page.locator(".modal", { hasText: "Jadwal belum disimpan" });
    await tanya.locator("button", { hasText: "Batal" }).click();
    assert.equal(await page.locator("#uj-simpan").count(), 1);
    await page.locator("#uj-batal").click();
    await tanya.locator("button", { hasText: "Tinggalkan" }).click();
    await page.locator("#uj-zona").waitFor();
    // Setelah dibatalkan tidak ada lagi yang dijaga.
    await page.locator(".nav a", { hasText: "Ruang" }).first().click();
    await page.locator(".content h1", { hasText: "Ruang" }).waitFor();
    assert.equal(tabel("UnggahanJadwal").length, 0);
    await page.close();
  });

  it("pertemuan dapat diubah, dihapus, dan ditambah sebelum disimpan; siswa langsung menerima jadwal kelasnya", async () => {
    const page = await admin();
    await unggah(page, fileJadwal("Jadwal Agustus.xlsx", AGUSTUS));
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    await siap(page);
    // Ubah: Rabu pertama X IPA 1 pindah ke Kamis 16.00 dengan mapel & catatan.
    await sel(page, "X IPA 1", "Rabu").click();
    const form = page.locator("#form-uj");
    assert.equal(await form.locator("[name=tanggal]").inputValue(), tgl(0, 3));
    await form.locator("[name=tanggal]").fill(tgl(0, 4));
    await form.locator("[name=mulai]").fill("16:00");
    await form.locator("[name=selesai]").fill("15:00");
    await page.locator(".modal button", { hasText: "Terapkan" }).click();
    await toast(page, /Jam selesai harus setelah jam mulai/);
    await form.locator("[name=selesai]").fill("17:30");
    await form.locator("[name=mapel]").fill("Fisika");
    await form.locator("[name=catatan]").fill("Bawa kalkulator");
    await page.locator(".modal button", { hasText: "Terapkan" }).click();
    await siap(page);
    // Hapus: Kamis pertama XI IPA 2 (Ms. Tamara).
    await sel(page, "XI IPA 2", "Kamis").click();
    assert.equal(await page.locator("#uj-nama-trainer input").inputValue(), "Ms. Tamara");
    await page.locator(".modal button", { hasText: "Hapus" }).click();
    assert.equal(await siap(page), "10 pertemuan · 4 siswa dikabari");
    // Tambah: Minggu kedua kelas baru, trainer dari daftar.
    await kartu(page, "Nura Flamboyan").getByText("+ Tambah pertemuan").click();
    await form.locator("[name=tanggal]").fill(tgl(1, 7));
    await form.locator("[name=mulai]").fill("09:00");
    await form.locator("[name=selesai]").fill("10:30");
    await form.locator("[name=trainerId]").selectOption({ label: "Dimas Prasetyo, S.Si." });
    await page.locator("#uj-nama-trainer").waitFor({ state: "hidden" });
    await page.locator(".modal button", { hasText: "Tambahkan" }).click();
    assert.equal(await siap(page), "11 pertemuan · 4 siswa dikabari");
    // Digeser sepekan lalu dikembalikan: perbaikannya tetap menempel pada harinya.
    await page.locator("#uj-mulai").fill(tgl(1, 1));
    await page.locator("#uj-mulai").dispatchEvent("change");
    await siap(page);
    await page.locator("#uj-mulai").fill(senin());
    await page.locator("#uj-mulai").dispatchEvent("change");
    await siap(page);

    // Contoh pesan memperlihatkan persis yang diterima siswa.
    await page.locator("#uj-pratinjau select").selectOption({ label: "X IPA 1" });
    const pesan = await page.locator(".pesan-notif .pre").innerText();
    assert.match(pesan, /• Senin \d+\/\d+ · 19:00–20:30 · .*Rina Kartika/);
    assert.match(pesan, /• Kamis \d+\/\d+ · 16:00–17:30 · Fisika · Dimas Prasetyo, S\.Si\. · 📍 .* · Bawa kalkulator/);
    await page.locator("#form-kabar [name=tambahan]").fill("Datang 10 menit lebih awal.");
    await page.locator("#form-kabar [name=tambahan]").blur();
    await page.locator(".pesan-notif", { hasText: "Datang 10 menit lebih awal." }).waitFor();
    await page.locator("#form-kabar [name=trainer]").check();
    await siap(page);
    await foto(page, "3-siap-simpan");
    await page.locator("#uj-simpan", { hasText: "Simpan & kirim" }).waitFor();
    const teks = await simpan(page);
    assert.match(teks, /11 pertemuan untuk 3 kelas/);
    assert.match(teks, /Pemberitahuan terkirim ke 4 siswa di 3 kelas\./);
    assert.match(teks, /Jadwal mengajar terkirim ke 2 trainer\./);
    assert.match(teks, /Kelas baru dibuat: Nura Flamboyan\./);
    assert.match(teks, /Belum ada siswa di kelas Nura Flamboyan\./);
    await foto(page, "4-tersimpan");

    const ipa1 = pertemuan("X IPA 1");
    assert.deepEqual(ipa1.map((m) => [m.tanggal, m.mulai, m.selesai]), [[tgl(0, 1), "19:00", "20:30"], [tgl(0, 4), "16:00", "17:30"], [tgl(0, 5), "19:00", "20:30"], [tgl(1, 1), "19:00", "20:30"], [tgl(1, 3), "19:00", "20:30"]]);
    assert.ok(ipa1.every((m) => m.sumber === "UNGGAHAN" && m.ruangId));
    assert.deepEqual(pertemuan("XI IPA 2").map((m) => [m.tanggal, m.catatan]), [[tgl(0, 2), ""], [tgl(1, 2), "Trainer: Ms. Tamara"], [tgl(1, 4), ""]]);
    assert.equal(pertemuan("Nura Flamboyan").length, 3);

    // Riwayatnya tampil di bawah, dan "Lihat jadwal" membuka pekan pertama jadwal itu.
    const baris = page.locator(".baris-unggahan");
    assert.equal(await baris.count(), 1);
    assert.match(await baris.innerText(), /11 pertemuan[\s\S]*Nura Flamboyan, X IPA 1, XI IPA 2[\s\S]*Dilihat 0 dari 4 siswa[\s\S]*Jadwal Agustus\.xlsx/);
    await page.locator("#uj-lihat").click();
    await page.locator(".content .badge", { hasText: "Dari file" }).first().waitFor();
    assert.match(page.url(), new RegExp("minggu=" + senin()));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa membaca pemberitahuannya di HP dan melihat tabel jadwal kelasnya sendiri", async () => {
    const page = await halaman({ ...devices["Pixel 5"] });
    await masuk(page, "ahmad", "siswa123");
    await page.goto(srv.url + "#notifikasi");
    const n = page.locator(".notif-item, .list li", { hasText: "Jadwal belajar" }).first();
    await n.waitFor();
    assert.match(await n.innerText(), /— X IPA 1/);
    assert.match(await n.innerText(), /Kamis \d+\/\d+ · 16:00–17:30 · Fisika/);
    assert.match(await n.innerText(), /Datang 10 menit lebih awal\./);
    assert.doesNotMatch(await n.innerText(), /XI IPA 2|Tamara/);
    await foto(page, "5-siswa-pemberitahuan");
    await page.goto(srv.url + "#jadwal");
    await page.locator("[data-tab=tabel]").click();
    const t = page.locator("#tab-tabel");
    await t.locator(".kisi-sel").first().waitFor();
    assert.match(await t.innerText(), /Rina Kartika/);
    assert.match(await t.locator(".kisi-sel", { hasText: "Bawa kalkulator" }).innerText(), /Dimas Prasetyo[\s\S]*Fisika/);
    assert.doesNotMatch(await t.innerText(), /Tamara/);
    await muat(page, "");
    await foto(page, "6-siswa-tabel");
    await page.locator("[data-tab=depan]").click();
    assert.match(await page.locator("#tab-depan li", { hasText: "📝 Bawa kalkulator" }).innerText(), /Fisika[\s\S]*16:00–17:30[\s\S]*Dimas Prasetyo/);
    assert.deepEqual(page.errors, []);
    await page.close();
    // Kelas XI IPA 2: trainernya belum punya akun LMS; namanya tetap tampil di daftar, tabel, dan pesannya.
    api("auth.gantiSandi", api("auth.login", null, { username: "nabila", sandi: "siswa123" }).token, { sandiLama: "siswa123", sandiBaru: "nabila1234", konfirmasi: "nabila1234" });
    const lain = await halaman({ ...devices["Pixel 5"] });
    await masuk(lain, "nabila", "nabila1234");
    await lain.goto(srv.url + "#jadwal");
    await lain.locator("#tab-depan li", { hasText: "Ms. Tamara" }).first().waitFor();
    assert.doesNotMatch(await lain.locator("#tab-depan").innerText(), /Trainer: |📝/);
    await lain.locator("[data-tab=tabel]").click();
    assert.equal(await lain.locator("#tab-tabel .kisi-sel b", { hasText: "Ms. Tamara" }).count(), 1);
    assert.doesNotMatch(await lain.locator("#tab-tabel").innerText(), /Trainer menyusul/);
    assert.deepEqual(lain.errors, []);
    await lain.close();
    // Kelas lain hanya menerima jadwalnya sendiri; trainer menerima jadwal mengajarnya.
    const nabila = tabel("Pengguna").find((u) => u.username === "nabila");
    const rina = tabel("Pengguna").find((u) => u.username === "rina");
    const notif = tabel("Notifikasi").filter((x) => x.jenis === "JADWAL");
    const untuk = (id) => notif.filter((x) => x.sasaranIds.includes(id));
    assert.equal(untuk(nabila.kelasIds[0]).length, 1);
    assert.match(untuk(nabila.kelasIds[0])[0].pesan, /Ms\. Tamara/);
    assert.match(untuk(rina.id)[0].judul, /^Jadwal mengajar/);
    assert.doesNotMatch(untuk(rina.id)[0].pesan, /Tamara|XI IPA 2/);
  });

  it("file berikutnya: hanya kelas yang jadwalnya berubah yang dikabari; perubahan admin sendiri dipertahankan", async () => {
    // Admin memindahkan sendiri satu pertemuan X IPA 1 (Jumat) ke pukul 18.00 lewat menu Jadwal.
    const jumat = pertemuan("X IPA 1").find((m) => m.tanggal === tgl(0, 5));
    const tok = srv.g.call("auth.login", null, { username: "admin", sandi: "admin123" }).data.token;
    const r = srv.g.call("admin.pertemuan.simpan", tok, { id: jumat.id, kelasId: jumat.kelasId, tanggal: jumat.tanggal, mulai: "18:00", selesai: "19:30", mapel: "Kimia", trainerId: jumat.trainerId, ruangId: jumat.ruangId, paksa: true });
    assert.equal(r.ok, true, r.error);

    const page = await admin();
    // Isi file yang benar sekarang: Kamis pertama tetap 16.00, Rabu kedua ditiadakan, dan kelas baru sudah tidak "baru".
    const isi = { ...AGUSTUS, "X IPA 1": { "Senin|1": "Bu Rina", "Kamis|0": "Dimas Prasetyo", "Jumat|1": "Bu Rina", "Senin|3": "Dimas Prasetyo" } };
    delete isi["XI IPA 2"];
    await unggah(page, fileJadwal("Jadwal Agustus rev.xlsx", isi));
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    await siap(page);
    // Pilihan nama kemarin diingat: tidak ada lagi yang perlu dipastikan.
    assert.equal(await page.locator("#uj-nama h2", { hasText: "Pastikan nama berikut" }).count(), 0);
    assert.match(await page.locator("#uj-nama .nama-kenal summary").innerText(), /Semua nama di file dikenali/);
    assert.match(await kartu(page, "X IPA 1").locator(".card-head").innerText(), /berubah|ditiadakan/);
    assert.match(await sel(page, "X IPA 1", "Jumat").innerText(), /Rina Kartika[\s\S]*18:00–19:30[\s\S]*Kimia[\s\S]*pernah Anda ubah, dipertahankan/);
    const catatan = await page.locator("#uj-dampak .catatan-unggah").innerText();
    assert.match(catatan, /1 pertemuan pernah Anda ubah sendiri/);
    assert.match(catatan, /pertemuan yang tidak ada di file akan dihapus/);
    await foto(page, "7-unggah-ulang");
    // Ikuti file untuk yang terkunci, lalu batal lagi.
    await page.locator("#uj-timpa").check();
    await siap(page);
    assert.doesNotMatch(await kartu(page, "X IPA 1").innerText(), /dipertahankan/);
    await page.locator("#uj-timpa").uncheck();
    await siap(page);
    // Kelas yang tidak berubah tidak dicentang; admin tetap boleh memilihnya.
    const pilih = page.locator("#uj-pilih-kelas label");
    const centang = Object.fromEntries(await pilih.evaluateAll((l) => l.map((x) => [x.querySelector("b").textContent, x.querySelector("input").checked])));
    assert.equal(centang["X IPA 1"], true);
    await simpan(page);
    assert.deepEqual(pertemuan("X IPA 1").map((m) => [m.tanggal, m.mulai]), [[tgl(0, 1), "19:00"], [tgl(0, 4), "16:00"], [tgl(0, 5), "18:00"], [tgl(1, 1), "19:00"]]);
    assert.equal(pertemuan("XI IPA 2").length, 3, "kelas yang tidak ada di file ini tidak disentuh");
    const n = tabel("Notifikasi").filter((x) => /^Perubahan jadwal .* — X IPA 1$/.test(x.judul));
    assert.equal(n.length, 1);
    assert.match(n[0].pesan, /• Ditiadakan: Rabu/);
    assert.match(n[0].pesan, /Jadwal lengkap:/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("file tanpa tanggal dan jam: admin mengisi jam dan masa berlakunya; beberapa file sekaligus", async () => {
    const page = await admin();
    const kepala = ["1", "2", "3", "4"];
    await unggah(page, fileJadwal("X IPA 1.xlsx", { "X IPA 1": { "Senin|1": "Bu Rina", "Senin|3": "Dimas Prasetyo" } }, kepala), fileJadwal("XI IPA 2.xlsx", { "XI IPA 2": { "Selasa|1": "Dimas Prasetyo" } }, kepala));
    assert.equal(await page.locator("#uj-berkas h2").innerText(), "📄 X IPA 1.xlsx, XI IPA 2.xlsx");
    const jam = page.locator("#uj-berkas [data-jam]");
    assert.deepEqual(await jam.locator("b").allInnerTexts(), ["Sesi 2", "Sesi 4"]);
    await jam.nth(0).locator("[name=mulai]").fill("");
    await page.locator("#uj-aksi", { hasText: "Isi jam untuk Sesi 2." }).waitFor();
    for (const [i, ke] of [[0, "1"], [1, "2"]]) {
      await jam.nth(i).locator("[name=mulai]").fill("19:00");
      await jam.nth(i).locator("[name=selesai]").fill("20:30");
      await jam.nth(i).locator("[name=ke]").selectOption(ke);
    }
    await page.locator("#uj-mulai").fill(tgl(0, 3)); // Rabu: dibulatkan ke Senin pekan itu
    await page.locator("#uj-mulai").dispatchEvent("change");
    assert.equal(await page.locator("#uj-mulai").inputValue(), senin());
    assert.equal((await page.locator("#uj-pekan option").allInnerTexts())[0], "2 pekan (1 putaran)", "dua pekan bergantian");
    await page.locator("#uj-pekan").selectOption({ label: "6 pekan (3 putaran)" });
    await siap(page);
    assert.match(await page.locator("#uj-ringkas").innerText(), /^2 kelas · 9 pertemuan · /);
    const th = (await kartu(page, "X IPA 1").locator("thead th").allInnerTexts()).filter(Boolean);
    assert.equal(th.length, 6, "enam pekan bergantian: " + th);
    await foto(page, "8-tanpa-tanggal");
    // Ganti file di tengah jalan: mulai lagi dari isi file yang baru.
    await page.setInputFiles("#uj-ganti", fileJadwal("Jadwal Agustus.xlsx", AGUSTUS));
    await page.locator("#uj-berkas h2", { hasText: "Jadwal Agustus.xlsx" }).waitFor();
    assert.equal(await page.locator("#uj-pekan").count(), 0);
    assert.match(await page.locator("#uj-ringkas").innerText(), /^3 kelas · 11 pertemuan/);
    // File yang salah tidak menghapus pekerjaan yang sedang diperiksa.
    await page.setInputFiles("#uj-ganti", { name: "foto.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]) });
    await toast(page, /Foto atau tangkapan layar jadwal tidak dapat dibaca/);
    assert.equal(await page.locator("#uj-berkas h2").innerText(), "📄 Jadwal Agustus.xlsx");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("file kosong atau bukan jadwal ditolak dengan penjelasan", async () => {
    const page = await admin();
    await page.setInputFiles("#uj-file", { name: "Nilai.xlsx", mimeType: "", buffer: Buffer.from(buatXlsx([{ nama: "Nilai", baris: [["Nama", "Nilai"], ["Budi", "80"]] }])) });
    await page.locator("#uj-galat", { hasText: "Tidak ada jadwal yang dikenali di file ini." }).waitFor();
    await page.setInputFiles("#uj-file", { name: "rusak.xlsx", mimeType: "", buffer: Buffer.from("PK\x03\x04 bukan zip") });
    await page.locator("#uj-galat", { hasText: "File belum dapat dibaca." }).waitFor();
    assert.equal(await page.locator("#uj-aksi").count(), 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("bentrok trainer diperlihatkan dan dapat diperbaiki di tabel (di HP)", async () => {
    const page = await admin({ ...devices["Pixel 5"] });
    await unggah(page, fileJadwal("Bentrok.xlsx", { "XI IPA 2": { "Minggu|1": "Dimas Prasetyo" }, "XII UTBK Intensif": { "Minggu|1": "Dimas Prasetyo" } }));
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    await siap(page);
    const awas = page.locator("#uj-dampak .alert", { hasText: "1 hal perlu dilihat pada jadwal ini." });
    await awas.waitFor();
    assert.match(await awas.innerText(), /Dimas Prasetyo, S\.Si\. mengajar (XI IPA 2|XII UTBK Intensif) \(19:00–20:30\) dan/);
    await muat(page, " di HP");
    await foto(page, "9-bentrok-hp");
    // Menyimpan dengan bentrok ditanya dulu.
    await page.locator("#uj-simpan").click();
    const tanya = page.locator(".modal", { hasText: "Tetap simpan?" });
    await tanya.locator("button", { hasText: "Batal" }).click();
    await sel(page, "XII UTBK Intensif", "Minggu").click();
    await page.locator("#form-uj [name=trainerId]").selectOption({ label: "Rina Kartika, S.Pd." });
    await page.locator(".modal button", { hasText: "Terapkan" }).click();
    await awas.waitFor({ state: "detached" });
    await siap(page);
    assert.match(await sel(page, "XII UTBK Intensif", "Minggu").innerText(), /Rina Kartika/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("dikirim terjadwal, dikirim ulang, lalu ditarik dengan pemberitahuan", async () => {
    const page = await admin();
    // Kotak masuk Rizky (XII UTBK Intensif); akun hasil impor wajib mengganti sandinya dulu.
    api("auth.gantiSandi", api("auth.login", null, { username: "rizky", sandi: "siswa123" }).token, { sandiLama: "siswa123", sandiBaru: "rizky1234", konfirmasi: "rizky1234" });
    const token = api("auth.login", null, { username: "rizky", sandi: "rizky1234" }).token;
    const kotak = () => api("notif.daftar", token).item.filter((n) => n.jenis === "JADWAL");
    await unggah(page, fileJadwal("UTBK.xlsx", { "XII UTBK Intensif": { "Selasa|1": "Bu Rina", "Kamis|3": "Bu Rina" } }));
    await page.locator("#uj-lewat button", { hasText: "Pekan depan" }).click();
    await siap(page);
    // Tanpa pemberitahuan: tombolnya berganti nama.
    await page.locator("#form-kabar [name=siswa]").uncheck();
    await page.locator("#uj-simpan", { hasText: "Simpan jadwal" }).waitFor();
    await page.locator("#form-kabar [name=siswa]").check();
    await page.locator("#form-kabar [name=kapan]").selectOption("nanti");
    await siap(page);
    await page.locator("#uj-simpan").click();
    await toast(page, /Isi waktu kirimnya/);
    const besok = L.logicAddDays_(srv.g.today(), 1);
    await page.locator("#form-kabar [name=waktu]").fill(besok + "T07:00");
    await page.locator("#form-kabar [name=waktu]").blur();
    assert.match(await siap(page), /^2 pertemuan · 2 siswa dikabari .* 07:00$/);
    assert.match(await simpan(page), /Pemberitahuan dijadwalkan .* untuk 2 siswa di 1 kelas\./);
    assert.equal(kotak().length, 0, "belum waktunya");

    const baris = page.locator(".baris-unggahan", { hasText: "UTBK.xlsx" });
    assert.match(await baris.locator(".badge").innerText(), /^Dikirim .*07[.:]00/);
    await baris.locator("button", { hasText: "Kirim ulang" }).click();
    await page.locator("#form-ulang [name=tambahan]").fill("Jadwal ini mulai pekan depan.");
    await page.locator(".modal button", { hasText: /^Kirim$/ }).click();
    await toast(page, /Pemberitahuan terkirim ke 2 siswa di 1 kelas/);
    await baris.locator(".badge", { hasText: "Dilihat 0 dari 2 siswa" }).waitFor();
    assert.match(kotak()[0].pesan, /Jadwal ini mulai pekan depan\./);
    await foto(page, "10-riwayat");

    await baris.locator("button", { hasText: "Hapus" }).click();
    const modal = page.locator(".modal", { hasText: "Hapus unggahan jadwal" });
    assert.match(await modal.innerText(), /2 pertemuan mendatang/);
    assert.equal(await modal.locator("#uj-kabari").isChecked(), true);
    await modal.locator("button", { hasText: "Hapus" }).click();
    await toast(page, /Unggahan dihapus: 2 pertemuan/);
    await baris.waitFor({ state: "detached" });
    const n = kotak();
    assert.equal(n.length, 1);
    assert.match(n[0].judul, /ditarik$/);
    assert.ok(pertemuan("XII UTBK Intensif").every((m) => m.sumber === "OTOMATIS"), "kembali mengikuti pola mingguan");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

/* Satu file seperti Excel dari LMS: satu tabel untuk semua kelas, peran ruang di atasnya, dan lembar Siswa. */
const KELAS = ["X IPA 1", "XI IPA 2", "XII UTBK Intensif", "Nura Flamboyan"];
const GURU = { Rina: "Rina Kartika, S.Pd.", Dimas: "Dimas Prasetyo, S.Si.", Tamara: "Ms. Tamara", Galih: "Mr. Galih" };
/** Hari → trainer tiap kelas, sama untuk dua pekan. Selasa dan Jumat keempat kelas masuk pada jam yang sama. */
const MALAM = [
  [1, ["Rina", "Dimas", "Tamara", ""]],
  [2, ["Dimas", "Rina", "Galih", "Tamara"]],
  [3, ["Tamara", "", "", "Rina"]],
  [4, ["", "Galih", "Dimas", "Rina"]],
  [5, ["Rina", "Tamara", "Dimas", "Galih"]],
];
const RUANG = [["Ruang prioritas", "Ruang 1, Ruang 4, Teras Cafe"], ["Ruang cadangan", "Ruang 2"]];
/** Siti salah ketik, Rizky pindah dari XII UTBK Intensif, Fajar ikut dua kelas, Nabila (XI IPA 2) tidak ditulis lagi. */
const SISWA = [["Ahmad Fauzi", "Siti Nurhalizah", "Fajar Ramadhan", "Bagas Saputra"], ["Rizky Pratama"], ["Fajar Ramadhan", "Laras Wulandari"], ["Laras Wulandari", "Muhammad Iqbal"]];
function fileSatu(nama, { ruang = RUANG, siswa = SISWA } = {}) {
  const jadwal = [0, 1].flatMap((w) => MALAM.map(([h, isi]) => [HARI[h - 1], tgl(w, h).split("-").reverse().join("/"), "19.00 - 20.30", ...isi.map((t) => GURU[t] || "")]));
  const lembar = [
    { nama: "Jadwal", baris: [["Jadwal Kelas"], ...ruang, [], ["Hari", "Tanggal", "Waktu", ...KELAS], ...jadwal] },
    { nama: "Siswa", baris: [["Daftar Siswa"], ["No", ...KELAS], ...Array.from({ length: Math.max(...siswa.map((x) => x.length)) }, (_, i) => [i + 1, ...siswa.map((x) => x[i] || "")])] },
  ];
  return { name: nama, mimeType: "", buffer: Buffer.from(buatXlsx(lembar)) };
}

describe("UI satu file untuk semua kelas (E2E)", () => {
  siapkan();
  const lencana = (page) => page.locator("#uj-siswa .card-head .badge").allInnerTexts();
  /** Tabel ruang di layar → [[isi tiap sel]]: nama kelas pada sel berisi, selebihnya tulisannya. */
  const kisi = (page, n) => page.locator("#uj-ruang table").nth(n).locator("tr").evaluateAll((b) => b.map((r) => [...r.children].map((c) => ([...c.querySelectorAll("b")].map((x) => x.textContent).join(" + ") || c.textContent).trim())));
  let akun;

  it("jadwal, siswa, dan ruang dari satu file diperlihatkan dulu, lalu tersimpan sekaligus", async () => {
    const page = await admin({ permissions: ["clipboard-read", "clipboard-write"] });
    await unggah(page, fileSatu("Jadwal semua kelas.xlsx"));
    assert.equal(await siap(page), "32 pertemuan · 8 siswa dikabari"); // tujuh di file dan Nabila yang tetap di kelasnya
    assert.match(await page.locator("#uj-ringkas").innerText(), /^4 kelas · 32 pertemuan · 7 siswa · /);
    // Kelas dan ruang yang belum ada di LMS akan dibuat.
    const perlu = page.locator("#uj-nama .card-body > .pasang-nama");
    assert.deepEqual(await perlu.locator("small").allInnerTexts(), [
      "Kelas · 8 pertemuan · 2 siswa · belum ada di LMS", "Trainer · 6 pertemuan · belum ada di LMS", "Trainer · 8 pertemuan · belum ada di LMS",
      "Ruang · ruang prioritas · belum ada di LMS", "Ruang · ruang cadangan · belum ada di LMS", "Ruang · ruang prioritas · belum ada di LMS", "Ruang · ruang prioritas · belum ada di LMS",
    ]);
    assert.deepEqual((await perlu.locator("select").evaluateAll((s) => s.map((x) => x.selectedOptions[0].textContent))).slice(3), ["Ruang 1", "Ruang 2", "Ruang 4", "Teras Cafe"].map((r) => `➕ Buat ruang baru “${r}”`));

    // Siswa: akun baru, pindah kelas, dan yang namanya perlu dipastikan.
    assert.deepEqual(await lencana(page), ["3 akun baru", "1 pindah kelas", "3 sudah di kelasnya"]);
    const siti = page.locator("#uj-siswa select[data-siswa]");
    assert.equal(await siti.count(), 1);
    assert.deepEqual(await siti.locator("option").allInnerTexts(), ["➕ Buat akun baru", "Siti Nurhaliza (siti) · X IPA 1"]);
    await siti.selectOption("baru");
    assert.deepEqual(await lencana(page), ["4 akun baru", "1 pindah kelas", "2 sudah di kelasnya"]);
    await page.locator("#uj-siswa", { hasText: "2 siswa LMS tidak tercantum lagi di kelasnya: Siti Nurhaliza (X IPA 1), Nabila Putri (XI IPA 2)." }).waitFor();
    await siti.selectOption({ index: 1 });
    const laras = page.locator("#uj-siswa select[data-dua]");
    assert.match(await page.locator("#uj-siswa .pasang-nama", { hasText: "Laras Wulandari" }).innerText(), /Laras Wulandari\s+tertulis di (Nura Flamboyan, XII UTBK Intensif|XII UTBK Intensif, Nura Flamboyan)/);
    await laras.selectOption("1");
    assert.deepEqual(await lencana(page), ["4 akun baru", "1 pindah kelas", "3 sudah di kelasnya"]);
    assert.equal(await siap(page), "32 pertemuan · 9 siswa dikabari");
    await laras.first().selectOption("");
    assert.equal(await siap(page), "32 pertemuan · 8 siswa dikabari");
    await page.locator("#uj-siswa summary", { hasText: "Lihat semua siswa di file (7)" }).click();
    const daftar = await page.locator("#uj-siswa .siswa-kelas").allInnerTexts();
    assert.match(daftar.find((t) => /^XI IPA 2/.test(t)), /· 1 siswa\s+Rizky Pratama pindah dari XII UTBK Intensif$/);
    assert.match(daftar.find((t) => /^Nura Flamboyan/.test(t)), /· 2 siswa, semuanya akun baru/);
    // Yang tidak tercantum lagi tetap di kelasnya, kecuali admin memintanya keluar.
    assert.match(await kartu(page, "XI IPA 2").locator(".card-head").innerText(), /2 siswa/);
    await page.locator("#uj-keluarkan").check();
    assert.equal(await siap(page), "32 pertemuan · 7 siswa dikabari");
    assert.match(await kartu(page, "XI IPA 2").locator(".card-head").innerText(), /1 siswa/);

    // Ruang: tiap malam satu kelas satu ruang; cadangan hanya pada malam dengan empat kelas; gilirannya merata.
    const [kepala, ...malam] = await kisi(page, 0);
    assert.deepEqual(kepala, ["", "Ruang 1ruang baru", "Ruang 4ruang baru", "Teras Caferuang baru", "Ruang 2cadangan"]);
    assert.equal(malam.length, 10);
    malam.forEach((b, i) => {
      const kelas = MALAM[i % 5][1].map((t, k) => t && KELAS[k]).filter(Boolean);
      assert.deepEqual(b.slice(1).filter(Boolean).sort(), kelas.slice().sort(), b[0]);
      assert.equal(!!b[4], kelas.length === 4, "Ruang 2 hanya saat empat kelas: " + b);
    });
    const [, ...hitung] = await kisi(page, 1);
    for (const [k, ...n] of hitung) {
      const utama = n.slice(0, 3).map((x) => +x || 0);
      assert.ok(Math.max(...utama) - Math.min(...utama) <= 1, k + ": " + n);
    }
    assert.match(await page.locator("#uj-ruang .card-head").innerText(), /Digilir bergantian: Ruang 1, Ruang 4, Teras Cafe\. Ruang 2 cadangan: dipakai 4 kali/);
    // Ruang baru juga dapat dipilih sendiri untuk satu pertemuan.
    await sel(page, "Nura Flamboyan", "Rabu").click();
    assert.ok((await page.locator("#form-uj [name=ruangId] option").allInnerTexts()).includes("Teras Cafe"));
    await page.locator(".modal button", { hasText: "Batal" }).click();
    await foto(page, "11-satu-file");

    const teks = await simpan(page);
    assert.match(teks, /32 pertemuan untuk 4 kelas/);
    assert.match(teks, /Pemberitahuan terkirim ke 7 siswa di 4 kelas\./);
    assert.match(teks, /Siswa di file: 3 akun baru, 1 pindah kelas, 1 dikeluarkan dari kelasnya, 3 tetap di kelasnya\./);
    assert.match(teks, /Kelas baru dibuat: Nura Flamboyan\./);
    assert.match(teks, /Ruang baru dibuat: Ruang 1, Ruang 4, Teras Cafe, Ruang 2\./);
    const kelasId = Object.fromEntries(tabel("Kelas").map((k) => [k.nama, k.id]));
    const orang = (nama) => tabel("Pengguna").find((u) => u.nama === nama);
    const anggota = (nama) => orang(nama).kelasIds.map((id) => tabel("Kelas").find((k) => k.id === id).nama).sort();
    assert.deepEqual(["Fajar Ramadhan", "Laras Wulandari", "Rizky Pratama", "Siti Nurhaliza", "Nabila Putri"].map(anggota), [["X IPA 1", "XII UTBK Intensif"], ["Nura Flamboyan", "XII UTBK Intensif"], ["XI IPA 2"], ["X IPA 1"], []]);
    assert.equal(orang("Siti Nurhalizah"), undefined, "salah ketik tidak menjadi akun kedua");
    // Yang tersimpan sama dengan yang diperlihatkan.
    const ruang = Object.fromEntries(tabel("Ruang").map((r) => [r.id, r]));
    assert.deepEqual(KELAS.flatMap((k) => pertemuan(k).map((m) => [m.tanggal, ruang[m.ruangId].nama, k].join("|"))).sort(),
      malam.flatMap((b, i) => b.slice(1).map((k, r) => k && [tgl(Math.floor(i / 5), MALAM[i % 5][0]), ["Ruang 1", "Ruang 4", "Teras Cafe", "Ruang 2"][r], k].join("|")).filter(Boolean)).sort());
    assert.deepEqual(Object.values(ruang).filter((r) => r.cadangan).map((r) => r.nama), ["Ruang 2"]);
    assert.ok(kelasId["Nura Flamboyan"]);

    // Daftar akun baru: diingatkan sebelum ditutup, tetap ada setelah berpindah halaman, dapat disalin dan diunduh.
    const daftarAkun = page.locator("#uj-akun");
    akun = await daftarAkun.locator("tbody tr").evaluateAll((b) => b.map((r) => [...r.children].map((c) => c.textContent)).filter((r) => r.length === 3).map(([nama, username, sandi]) => ({ nama, username, sandi })));
    assert.deepEqual(akun.map((a) => a.nama).sort(), ["Bagas Saputra", "Laras Wulandari", "Muhammad Iqbal"]);
    await foto(page, "12-akun-baru");
    await page.locator("#uj-akun-tutup").click();
    const tanya = page.locator(".modal", { hasText: "Daftar ini belum diunduh atau disalin." });
    await tanya.locator("button", { hasText: "Batal" }).click();
    await page.locator(".nav a", { hasText: "Ruang" }).first().click();
    await page.locator(".content h1", { hasText: "Ruang" }).waitFor();
    await page.goto(srv.url + "#unggah-jadwal");
    assert.match(await daftarAkun.locator("h2").innerText(), /3 akun siswa baru/);
    // Papan klip ditolak: tidak dianggap sudah disimpan.
    await page.evaluate(() => { window.__asli = document.execCommand; document.execCommand = () => false; navigator.clipboard.writeText = () => Promise.reject(new Error("ditolak")); });
    await page.locator("#uj-akun-salin").click();
    await toast(page, /Belum dapat disalin/);
    await page.locator("#uj-akun-tutup").click();
    await tanya.locator("button", { hasText: "Batal" }).click();
    await page.evaluate(() => { document.execCommand = window.__asli; });
    await page.locator("#uj-akun-salin").click();
    await toast(page, /Disalin ke papan klip/);
    const salinan = await page.evaluate(() => navigator.clipboard.readText());
    for (const a of akun) assert.ok(salinan.includes(`${a.nama} | username: ${a.username} | kata sandi: ${a.sandi}`), a.nama);
    const [unduh] = await Promise.all([page.waitForEvent("download"), page.locator("#uj-akun-unduh").click()]);
    assert.equal(unduh.suggestedFilename(), "Akun siswa baru.xlsx");
    const isi = await page.evaluate(async (b64) => {
      const zip = bacaZip(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      return new TextDecoder().decode(await bukaEntriZip(entriZip(zip, "xl/worksheets/sheet1.xml")));
    }, fs.readFileSync(await unduh.path()).toString("base64"));
    for (const a of akun) assert.ok([a.nama, a.username, a.sandi].every((t) => isi.includes(">" + t + "<")), a.nama);
    await page.locator("#uj-akun-tutup").click();
    await daftarAkun.waitFor({ state: "detached" });
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa baru masuk dengan sandi awalnya, menggantinya, lalu melihat jadwal beserta ruangnya (di HP)", async () => {
    const bagas = akun.find((a) => a.nama === "Bagas Saputra");
    const page = await halaman({ ...devices["Pixel 5"] });
    await page.fill("#username", bagas.username);
    await page.fill("#sandi", bagas.sandi);
    await page.click("#form-login button[type=submit]");
    await page.locator("#form-sandi").waitFor();
    await page.fill("#form-sandi [name=sandiLama]", bagas.sandi);
    await page.fill("#form-sandi [name=sandiBaru]", "bagas12345");
    await page.fill("#form-sandi [name=konfirmasi]", "bagas12345");
    await page.click("#form-sandi button[type=submit]");
    await page.locator(".content h1").first().waitFor();
    await page.goto(srv.url + "#notifikasi");
    const n = page.locator(".notif-item, .list li", { hasText: "Jadwal belajar" }).first();
    await n.waitFor();
    assert.match(await n.innerText(), /— X IPA 1[\s\S]*Senin \d+\/\d+ · 19:00–20:30 · .*Rina Kartika, S\.Pd\. · 📍 (Ruang 1|Ruang 4|Teras Cafe)/);
    await page.goto(srv.url + "#jadwal");
    await page.locator("[data-tab=tabel]").click();
    const t = page.locator("#tab-tabel");
    await t.locator(".kisi-sel").first().waitFor();
    assert.match(await t.innerText(), /Dimas Prasetyo[\s\S]*📍 (Ruang|Teras)/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("file yang sama diunggah lagi: tidak ada akun ganda, dan hanya siswa tambahan yang dikabari (di HP)", async () => {
    const page = await admin({ ...devices["Pixel 5"] });
    await unggah(page, fileSatu("Jadwal semua kelas.xlsx"));
    assert.equal(await siap(page), "32 pertemuan · siswa tidak dikabari");
    assert.deepEqual(await lencana(page), ["7 sudah di kelasnya"], "pilihan untuk Siti diingat, akun barunya dikenali");
    assert.equal(await page.locator("#uj-siswa select").count(), 0);
    assert.deepEqual(await page.locator("#uj-nama .card-body > .pasang-nama b").allInnerTexts(), ["Mr. Galih", "Ms. Tamara"], "tinggal trainer yang belum punya akun");
    await page.locator("#uj-simpan", { hasText: "Simpan jadwal" }).waitFor();
    await muat(page, " di HP");
    // Satu siswa ditambahkan di file; jadwalnya tidak berubah.
    await page.setInputFiles("#uj-ganti", fileSatu("Jadwal + siswa baru.xlsx", { siswa: [[...SISWA[0], "Dewi Anggraini"], ...SISWA.slice(1)] }));
    await page.locator("#uj-berkas h2", { hasText: "siswa baru.xlsx" }).waitFor();
    assert.equal(await siap(page), "32 pertemuan · 1 siswa dikabari");
    assert.match(await page.locator("#uj-pilih-kelas label", { hasText: "X IPA 1" }).innerText(), /5 siswa · 1 siswa yang baru masuk tetap dikabari\s*Tidak berubah/);
    await page.setViewportSize({ width: 320, height: 640 });
    await muat(page, " pada layar 320 px");
    await foto(page, "13-siswa-tambahan-hp");
    await page.evaluate(() => { window.NuraHP = {}; }); // aplikasi Android tidak dapat mengunduh file buatan halaman
    const teks = await simpan(page);
    assert.match(teks, /32 pertemuan untuk 4 kelas: 32 tetap\./);
    assert.match(teks, /Jadwal kelasnya dikirim ke 1 siswa yang baru masuk\./);
    assert.match(teks, /Siswa di file: 1 akun baru, 7 tetap di kelasnya\./);
    assert.match(await page.locator("#uj-akun h2").innerText(), /1 akun siswa baru/);
    assert.equal(await page.locator("#uj-akun-unduh").count(), 0);
    assert.equal(await page.locator("#uj-akun-salin").count(), 1);
    await page.evaluate(() => { delete window.NuraHP; });
    assert.equal(tabel("Pengguna").filter((u) => u.peran === "SISWA").length, 5 + 3 + 1);
    // Dewi menerimanya sebagai pesan pribadi; teman sekelasnya tidak mendapat pesan kedua.
    const kotak = (username, sandi, baru) => {
      let t = api("auth.login", null, { username, sandi }).token;
      if (baru) { api("auth.gantiSandi", t, { sandiLama: sandi, sandiBaru: baru, konfirmasi: baru }); t = api("auth.login", null, { username, sandi: baru }).token; }
      return api("notif.daftar", t).item.filter((n) => n.jenis === "JADWAL").map((n) => n.judul);
    };
    const [username, sandi] = await page.locator("#uj-akun code").allInnerTexts();
    assert.ok(kotak(username, sandi, "dewi123456").some((j) => /X IPA 1$/.test(j)));
    assert.equal(kotak("ahmad", "siswa123").length, 1);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("ruang yang sudah diterima siswa tetap, kecuali admin meminta dibagi ulang", async () => {
    const page = await admin();
    // Ruang 2 naik menjadi ruang prioritas.
    await unggah(page, fileSatu("Ruang baru.xlsx", { ruang: [["Ruang prioritas", "Ruang 1, Ruang 4, Teras Cafe, Ruang 2"]] }));
    assert.equal(await siap(page), "32 pertemuan · siswa tidak dikabari");
    const kartuRuang = page.locator("#uj-ruang");
    assert.match(await kartuRuang.innerText(), /Peran ruang di LMS disesuaikan dengan file: Ruang 2 menjadi ruang prioritas\./);
    assert.match(await kartuRuang.innerText(), /32 pertemuan masih memakai ruang yang sudah diterima siswa/);
    const sebelum = await kisi(page, 0);
    await page.locator("#uj-ruang-ulang").check();
    assert.match(await siap(page), /^32 pertemuan · \d siswa dikabari$/);
    assert.notDeepEqual(await kisi(page, 0), sebelum);
    const [, ...hitung] = await kisi(page, 1);
    for (const [k, ...n] of hitung) assert.ok(Math.max(...n.map((x) => +x || 0)) - Math.min(...n.map((x) => +x || 0)) <= 1, k + ": " + n);
    assert.equal(await page.locator("#uj-ruang-ulang").isChecked(), true, "tetap dapat dibatalkan");
    await foto(page, "14-ruang-dibagi-ulang");
    assert.match(await simpan(page), /Pemberitahuan terkirim ke \d siswa/);
    assert.ok(tabel("Notifikasi").some((n) => /^Perubahan jadwal/.test(n.judul)));
    assert.equal(tabel("Ruang").filter((r) => r.cadangan).length, 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("Excel yang diunduh sudah berisi kelas, trainer, dan siswa LMS; diisi di tempatnya lalu diunggah", async () => {
    const page = await admin();
    const [unduh] = await Promise.all([page.waitForEvent("download"), page.locator("#uj-contoh").click()]);
    assert.equal(unduh.suggestedFilename(), "Jadwal semua kelas.xlsx");
    await toast(page, /Excel diunduh: 4 kelas dan 10 siswa sudah tertulis\./); // Fajar dan Laras ikut dua kelas
    const isi = fs.readFileSync(await unduh.path());
    // Belum diisi: ditolak dengan penjelasan.
    await page.setInputFiles("#uj-file", { name: "Jadwal semua kelas.xlsx", mimeType: "", buffer: isi });
    await page.locator("#uj-galat", { hasText: "Tidak ada jadwal yang dikenali di file ini." }).waitFor();
    assert.match(await page.locator("#uj-galat").innerText(), /Yang sudah terbaca: 10 nama siswa\./);
    // Trainer ditulis pada baris pertama (Senin) dan kedua, di bawah dua kelas pertama.
    const terisi = await page.evaluate(async ([b64, sel]) => {
      const zip = bacaZip(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      const berkas = [];
      for (const nama of Object.keys(zip)) {
        let x = new TextDecoder().decode(await bukaEntriZip(zip[nama]));
        if (nama === "xl/worksheets/sheet1.xml") {
          for (const [alamat, teks] of sel) {
            const kosong = new RegExp(`<c r="${alamat}"( s="\\d+")/>`);
            if (!kosong.test(x)) throw new Error("sel tidak kosong: " + alamat);
            x = x.replace(kosong, `<c r="${alamat}"$1 t="inlineStr"><is><t>${teks}</t></is></c>`);
          }
        }
        berkas.push({ nama, isi: x });
      }
      return [...new Uint8Array(await zipSimpanImpor(berkas, MIME_XLSX).arrayBuffer())];
    }, [isi.toString("base64"), [["D6", GURU.Rina], ["E6", GURU.Dimas], ["D8", GURU.Dimas]]]);
    await unggah(page, { name: "Jadwal terisi.xlsx", mimeType: "", buffer: Buffer.from(terisi) });
    await siap(page);
    assert.match(await page.locator("#uj-ringkas").innerText(), /^2 kelas · 3 pertemuan · 8 siswa · /);
    assert.match(await page.locator("#uj-nama .nama-kenal summary").innerText(), /Semua nama di file dikenali/);
    assert.deepEqual(await lencana(page), ["8 sudah di kelasnya"]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
