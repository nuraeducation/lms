/**
 * Uji end-to-end Unggah Jadwal v1.16: admin mengunggah file Excel bersusunan cetakan aSc TimeTables, mencocokkan nama,
 * memperbaiki pertemuan, lalu menyimpan; siswa tiap kelas otomatis menerima jadwal kelasnya sendiri.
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

describe("UI unggah jadwal (E2E)", () => {
  let srv;
  let browser;
  let L;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    L = srv.g.ctx;
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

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
  const panjang = (t) => L.logicTanggalPanjang_(t);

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
    assert.match(await page.locator(".nama-kenal summary").innerText(), /Nama lain yang sudah dikenali \(3\)/);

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
    await page.locator("#uj-simpan", { hasText: "Simpan & kirim" }).click();
    const lanjut = page.locator(".modal button", { hasText: "Tetap simpan" });
    const hasil = page.locator(".hasil-unggah");
    await Promise.race([lanjut.waitFor(), hasil.waitFor()]);
    if (await lanjut.count()) await lanjut.click();
    await hasil.waitFor();
    const teks = await hasil.innerText();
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
    const lebar = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(lebar[0] <= lebar[1], "halaman tidak melebar: " + lebar);
    await foto(page, "6-siswa-tabel");
    await page.locator("[data-tab=depan]").click();
    assert.match(await page.locator("#tab-depan li", { hasText: "📝 Bawa kalkulator" }).innerText(), /Fisika[\s\S]*16:00–17:30[\s\S]*Dimas Prasetyo/);
    assert.deepEqual(page.errors, []);
    await page.close();
    // Kelas XI IPA 2: trainernya belum punya akun LMS; namanya tetap tampil di daftar, tabel, dan pesannya.
    const api = (aksi, token, isi) => { const r = srv.g.call(aksi, token, isi); assert.equal(r.ok, true, aksi + ": " + r.error); return r.data; };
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
    assert.match(await page.locator(".nama-kenal summary").innerText(), /Semua nama di file dikenali/);
    assert.match(await kartu(page, "X IPA 1").locator(".card-head").innerText(), /berubah|ditiadakan/);
    assert.match(await sel(page, "X IPA 1", "Jumat").innerText(), /Rina Kartika[\s\S]*18:00–19:30[\s\S]*Kimia[\s\S]*pernah Anda ubah, dipertahankan/);
    const catatan = await page.locator(".catatan-unggah").innerText();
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
    await page.locator("#uj-simpan").click();
    const lanjut = page.locator(".modal button", { hasText: "Tetap simpan" });
    const hasil = page.locator(".hasil-unggah");
    await Promise.race([lanjut.waitFor(), hasil.waitFor()]);
    if (await lanjut.count()) await lanjut.click();
    await hasil.waitFor();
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

  it("contoh Excel dapat diunduh; file kosong atau bukan jadwal ditolak dengan penjelasan", async () => {
    const page = await admin();
    const [unduh] = await Promise.all([page.waitForEvent("download"), page.locator("#uj-contoh").click()]);
    assert.equal(unduh.suggestedFilename(), "Contoh jadwal.xlsx");
    const isi = fs.readFileSync(await unduh.path());
    assert.ok(isi.length > 4000);
    await page.setInputFiles("#uj-file", { name: "Contoh jadwal.xlsx", mimeType: "", buffer: isi });
    await page.locator("#uj-galat", { hasText: "Tidak ada jadwal yang dikenali di file ini." }).waitFor();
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
    const lebar = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(lebar[0] <= lebar[1], "halaman tidak melebar di HP: " + lebar);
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
    const api = (aksi, token, isi) => { const r = srv.g.call(aksi, token, isi); assert.equal(r.ok, true, aksi + ": " + r.error); return r.data; };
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
    await page.locator("#uj-simpan").click();
    const hasil = page.locator(".hasil-unggah");
    const lanjut = page.locator(".modal button", { hasText: "Tetap simpan" });
    await Promise.race([lanjut.waitFor(), hasil.waitFor()]);
    if (await lanjut.count()) await lanjut.click();
    await hasil.waitFor();
    assert.match(await hasil.innerText(), /Pemberitahuan dijadwalkan .* untuk 2 siswa di 1 kelas\./);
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
