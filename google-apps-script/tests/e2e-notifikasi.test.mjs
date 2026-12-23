/**
 * Uji end-to-end fitur notifikasi v1.6: trainer mengirim "jadwal hari ini" ke kelas, siswa melihat
 * lencana, pita di Beranda, kotak kecil notifikasi baru, dan admin mengirim ke semua pengguna.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDevServer } from "./dev-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SHOTS = process.env.SHOTS_DIR || "";

describe("UI notifikasi (E2E)", () => {
  let srv;
  let browser;
  before(async () => {
    srv = await startDevServer({ port: 0 });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    srv?.server.close();
  });

  async function halaman(viewport = { width: 1366, height: 900 }) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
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
      const toasts = await page.locator(".toast").allInnerTexts();
      throw new Error(`Toast ${re} tidak muncul. Toast: ${JSON.stringify(toasts)} · galat JS: ${JSON.stringify(page.errors)}`);
    }
  }
  async function foto(page, nama) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${nama}.png`, fullPage: true });
  }
  const lencanaNav = (page) => page.locator(".nav a[data-r=notifikasi] .lencana");

  it("trainer mengirim jadwal hari ini ke kelasnya, lalu melihat jumlah pembaca", async () => {
    const page = await halaman();
    await masuk(page, "rina", "trainer123");
    await page.locator(".nav a", { hasText: "Notifikasi" }).click();
    await page.locator(".tabs button[data-tab=kirim]").click();
    const form = page.locator("#form-notif");
    await form.waitFor();
    // Isi otomatis butuh tepat satu kelas.
    await form.locator("button", { hasText: "Jadwal hari ini" }).click();
    await toast(page, /Pilih tepat satu kelas/);
    await form.locator(".checklist label", { hasText: "X IPA 1" }).locator("input").check();
    await form.locator("button", { hasText: "Jadwal hari ini" }).click();
    await assert.doesNotReject(page.waitForFunction(() => document.querySelector("#form-notif [name=judul]").value === "Jadwal hari ini — X IPA 1"));
    assert.match(await form.locator("[name=pesan]").inputValue(), /08:00–09:30 · Pembahasan Ujian/);
    assert.equal(await form.locator("[name=tautan]").inputValue(), "jadwal");
    await foto(page, "notif-1-kirim");
    await form.locator("button[type=submit]").click();
    await toast(page, /Notifikasi terkirim ke 4 orang/);
    await page.locator(".notif-list li", { hasText: "Jadwal hari ini — X IPA 1" }).waitFor();
    assert.match(await page.locator(".notif-list li").first().innerText(), /Dilihat 0\/4/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("siswa melihat lencana & pita di Beranda, membuka notifikasi, lalu lencana hilang", async () => {
    const page = await halaman();
    await masuk(page, "ahmad", "siswa123");
    await lencanaNav(page).waitFor();
    assert.equal(await lencanaNav(page).innerText(), "1");
    const pita = page.locator("#banner-notif");
    await pita.waitFor();
    assert.match(await pita.innerText(), /Jadwal hari ini — X IPA 1/);
    assert.match(await page.title(), /^\(1\) /);
    await foto(page, "notif-2-beranda-siswa");
    await pita.click();
    const item = page.locator(".notif-list li.baru", { hasText: "Jadwal hari ini — X IPA 1" });
    await item.waitFor();
    assert.match(await item.innerText(), /Rina Kartika, S\.Pd\. · X IPA 1/);
    await foto(page, "notif-3-daftar-siswa");
    await page.waitForFunction(() => document.querySelector(".nav a[data-r=notifikasi] .lencana").hidden);
    // Tombol tautan membuka halaman jadwal.
    await item.locator("button", { hasText: "Lihat jadwal" }).click();
    await page.locator("h1", { hasText: "Jadwal" }).waitFor();
    assert.equal(await page.locator("#banner-notif").count(), 0);

    // Notifikasi baru saat aplikasi terbuka → kotak kecil yang dapat diketuk.
    const rina = srv.g.call("auth.login", null, { username: "rina", sandi: "trainer123" }).data.token;
    const kirim = srv.g.call("notif.kirim", rina, { judul: "Bawa kalkulator", pesan: "Besok ada latihan soal.", sasaran: "KELAS", sasaranIds: [srv.demo.kelas.kA] });
    assert.equal(kirim.ok, true, kirim.error);
    await page.evaluate(() => cekNotif(true));
    const kotak = page.locator(".toast.notif", { hasText: "Bawa kalkulator" });
    await kotak.waitFor();
    assert.equal(await lencanaNav(page).innerText(), "1");
    await kotak.click();
    await page.locator(".notif-list li.baru", { hasText: "Bawa kalkulator" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();

    // Trainer melihat 1 dari 4 penerima sudah melihat notifikasi pertama.
    const t = srv.g.call("notif.terkirim", rina).data.item.find((n) => n.judul === "Jadwal hari ini — X IPA 1");
    assert.equal(t.dibaca, 1);
  });

  it("tampilan HP: lonceng dengan angka di bilah atas", async () => {
    const admin = srv.g.call("auth.login", null, { username: "admin", sandi: "admin123" }).data.token;
    assert.equal(srv.g.call("notif.kirim", admin, { judul: "Libur akhir tahun", pesan: "Kegiatan belajar libur 24–26 Desember.", sasaran: "SEMUA" }).ok, true);
    const page = await halaman({ width: 390, height: 844 });
    await masuk(page, "siti", "siswa123");
    const lonceng = page.locator("#btn-notif .lencana");
    await lonceng.waitFor();
    assert.equal(await lonceng.innerText(), "3");
    assert.equal(await page.locator("#btn-notif").getAttribute("aria-label"), "Notifikasi, 3 baru");
    await foto(page, "notif-4-hp-beranda");
    await page.locator("#btn-notif").click();
    await page.locator(".notif-list li", { hasText: "Libur akhir tahun" }).waitFor();
    await foto(page, "notif-5-hp-daftar");
    await page.waitForFunction(() => document.querySelector("#btn-notif .lencana").hidden);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("admin: kirim ke peran tertentu dan tarik notifikasi; tombol dari menu jadwal mengisi form", async () => {
    const page = await halaman();
    await masuk(page, "admin", "admin123");
    await page.locator(".nav a", { hasText: "Notifikasi" }).click();
    await page.locator("#tulis-notif").click();
    const form = page.locator("#form-notif");
    await form.waitFor();
    await form.locator(".seg label", { hasText: "Peran" }).click();
    assert.equal(await form.locator("[data-panel=KELAS]").isVisible(), false);
    await form.locator("[data-panel=PERAN] label", { hasText: "Siswa" }).locator("input").uncheck();
    await form.locator("[data-panel=PERAN] label", { hasText: "Trainer" }).locator("input").check();
    await form.locator("[name=judul]").fill("Rapat trainer Sabtu");
    await form.locator("[name=pesan]").fill("Rapat evaluasi pukul 09.00 di Ruang Al-Fatih.");
    await foto(page, "notif-6-admin-kirim");
    await form.locator("button[type=submit]").click();
    await toast(page, /terkirim ke 2 orang/);
    const baris = page.locator(".notif-list li", { hasText: "Rapat trainer Sabtu" });
    await baris.waitFor();
    assert.match(await baris.innerText(), /Untuk Semua trainer \(2 orang\)/);
    await baris.locator("button", { hasText: "Tarik" }).click();
    await page.locator(".modal-foot button", { hasText: "Tarik" }).click();
    await toast(page, /Notifikasi ditarik/);
    await page.locator(".notif-list li", { hasText: "Rapat trainer Sabtu" }).waitFor({ state: "detached" });

    // Dari menu pertemuan di Jadwal & Rotasi: "Kirim notifikasi" membuka form berisi jadwal kelas itu.
    await page.locator(".nav a", { hasText: "Jadwal & Rotasi" }).click();
    const tr = page.locator("tr", { hasText: "Pembahasan Ujian" });
    await tr.locator("button", { hasText: "Lainnya" }).click();
    await page.locator(".modal-foot button", { hasText: "Kirim notifikasi" }).click();
    await page.waitForFunction(() => /^Jadwal hari ini — X IPA 1$/.test((document.querySelector("#form-notif [name=judul]") || {}).value || ""));
    assert.equal(await page.locator("#form-notif .checklist input:checked").count(), 1);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("di aplikasi Android: info notifikasi HP, dan peringatan bila izinnya dimatikan", async () => {
    for (const izin of [true, false]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      // Aplikasi Android memasang window.NuraHP lewat evaluateJavascript setelah halaman dimuat.
      await page.addInitScript((boleh) => { window.NuraHP = { notifikasi: true, izin: boleh }; }, izin);
      await page.goto(srv.url);
      await masuk(page, "ahmad", "siswa123");
      await page.locator("#btn-notif").click();
      await page.locator(".content h1", { hasText: "Notifikasi" }).waitFor();
      const isi = await page.locator(".content").innerText();
      if (izin) {
        assert.match(isi, /muncul sebagai notifikasi di HP ini/);
        assert.doesNotMatch(isi, /sedang dimatikan/);
      } else {
        assert.match(isi, /Notifikasi HP untuk Nura LMS sedang dimatikan/);
      }
      await page.close();
    }
    // Di peramban biasa (tanpa aplikasi) tidak ada keterangan HP.
    const page = await halaman({ width: 390, height: 844 });
    await masuk(page, "ahmad", "siswa123");
    await page.locator("#btn-notif").click();
    await page.locator(".content h1", { hasText: "Notifikasi" }).waitFor();
    assert.doesNotMatch(await page.locator(".content").innerText(), /notifikasi di HP ini|sedang dimatikan/);
    await page.close();
  });

  it("aplikasi Android 1.2+: daftar periksa notifikasi saat aplikasi ditutup, diperbarui saat kembali dari Setelan HP", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.addInitScript(() => {
      window.NuraHP = { notifikasi: true, versi: "1.3.0", izin: true, bunyi: false, latar: false, otomatis: "Xiaomi", senyap: true, janganGanggu: false,
        uji: true, sesi: true, cekWaktu: Date.now() - 5 * 60000, cekTutup: 0, cekHasil: "ok", cekKet: "" };
    });
    await page.goto(srv.url);
    await masuk(page, "ahmad", "siswa123");
    await page.locator("#btn-notif").click();
    const kartu = page.locator("#info-hp");
    await kartu.waitFor();
    assert.equal(await kartu.evaluate((el) => el.tagName + ":" + el.open), "DETAILS:true", "langkah yang belum beres langsung terlihat");
    const isi = await kartu.innerText();
    assert.match(isi, /Atur HP agar notifikasi tetap berbunyi saat aplikasi ditutup/);
    assert.match(isi, /Nada notifikasi Nura LMS dimatikan/);
    assert.match(isi, /Penghemat baterai HP menunda/);
    assert.match(isi, /Mulai otomatis \(HP Xiaomi\)/);
    assert.match(isi, /mode getar\/senyap/);
    assert.match(isi, /kira-kira setiap 15 menit/);
    assert.match(isi, /Pemeriksaan saat aplikasi ditutup[\s\S]*Belum tercatat/);
    assert.match(isi, /Pengirim tidak menerima pesannya sendiri/);
    const tautan = await kartu.locator("a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    assert.deepEqual(tautan, ["nurahp://bunyi", "nurahp://latar", "nurahp://otomatis", "nurahp://uji", "nurahp://coba"]);

    // Pengguna mengizinkan di Setelan HP lalu kembali: aplikasi memperbarui window.NuraHP & memicu event "nurahp".
    await page.evaluate(() => {
      window.NuraHP = { notifikasi: true, versi: "1.3.0", izin: true, bunyi: true, latar: true, otomatis: false, senyap: false, janganGanggu: false,
        uji: true, sesi: true, cekWaktu: Date.now() - 3 * 60000, cekTutup: Date.now() - 3 * 60000, cekHasil: "ok", cekKet: "" };
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /Notifikasi HP siap/.test(document.querySelector("#info-hp").innerText));
    assert.equal(await page.locator("#info-hp").evaluate((el) => el.open), true, "kartu yang sedang terbuka tetap terbuka");
    assert.deepEqual(await page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["nurahp://bunyi", "nurahp://uji", "nurahp://coba"]);
    assert.match(await page.locator("#info-hp").innerText(), /Terakhir berjalan 3 menit lalu saat aplikasi ditutup/);
    assert.doesNotMatch(await page.locator("#info-hp").innerText(), /Mulai otomatis|senyap|⚠️/);

    // Pemeriksaan latar belakang gagal: tanda ⚠️ beserta sebabnya, kartu tidak lagi "siap".
    await page.evaluate(() => {
      window.NuraHP = Object.assign({}, window.NuraHP, { cekWaktu: Date.now() - 2 * 3600000, cekHasil: "galat", cekKet: "Tidak ada internet atau server tidak menjawab." });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /gagal: Tidak ada internet/.test(document.querySelector("#info-hp").innerText));
    assert.match(await page.locator("#info-hp").innerText(), /Pemeriksaan terakhir \(2 jam lalu\) gagal/);
    assert.match(await page.locator("#info-hp summary").innerText(), /Atur HP/);
    // Status yang sama tidak menggambar ulang kartu (event dipicu setiap pindah halaman).
    await page.evaluate(() => { document.querySelector("#info-hp").setAttribute("data-tanda", "1"); window.dispatchEvent(new Event("nurahp")); });
    assert.equal(await page.locator("#info-hp").getAttribute("data-tanda"), "1");

    // Semua beres sejak awal: kartu ringkas (tertutup).
    await page.reload();
    await page.locator("#btn-notif").click();
    await page.locator("#info-hp").waitFor();
    await page.evaluate(() => {
      window.NuraHP = { notifikasi: true, versi: "1.2.0", izin: true, bunyi: true, latar: true, otomatis: false, senyap: false, janganGanggu: false };
    });
    await page.evaluate(() => go("beranda", {}));
    await page.locator("#btn-notif").click();
    await page.waitForFunction(() => /Notifikasi HP siap/.test((document.querySelector("#info-hp") || {}).innerText || ""));
    assert.equal(await page.locator("#info-hp").evaluate((el) => el.open), false);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("aplikasi Android 1.4+: alarm, Penghemat Data, Pemantau pesan, hasil uji, dan identitas HP", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.addInitScript(() => {
      const kini = Date.now();
      window.NuraHP = { notifikasi: true, versi: "1.4.0", perangkat: "Xiaomi Redmi Note 12 · Android 14 (API 34)", izin: true, bunyi: true, latar: true,
        otomatis: false, senyap: false, janganGanggu: false, uji: true, sesi: true, cekWaktu: kini - 12 * 60000, cekTutup: 0, cekHasil: "ok", cekKet: "",
        alarmTepat: false, dataDibatasi: true, pemantau: true, pemantauJalan: false, alarmBerikut: kini + 5 * 60000,
        ujiJadwal: kini - 10 * 60000, ujiJalan: 0, ujiHasil: "" };
    });
    await page.goto(srv.url);
    await masuk(page, "ahmad", "siswa123");
    await page.locator("#btn-notif").click();
    const kartu = page.locator("#info-hp");
    await kartu.waitFor();
    const isi = await kartu.innerText();
    assert.match(await kartu.locator("summary").innerText(), /Atur HP/);
    assert.match(isi, /Alarm & pengingat/);
    assert.match(isi, /Penghemat Data/);
    assert.match(isi, /Pemantau pesan belum berjalan/);
    assert.match(isi, /Uji saat aplikasi ditutup tidak berjalan[\s\S]*pukul \d\d\.\d\d tidak muncul/);
    assert.match(isi, /kira-kira setiap 10 menit/);
    assert.match(isi, /Aplikasi Android 1\.4\.0 · Xiaomi Redmi Note 12 · Android 14 \(API 34\)/);
    assert.deepEqual(await kartu.locator("a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))),
      ["nurahp://bunyi", "nurahp://alarm", "nurahp://data", "nurahp://pantau-nyala", "nurahp://uji", "nurahp://coba"]);

    // Semua beres & uji berhasil: kartu siap, Pemantau pesan berjalan (dapat dimatikan).
    await page.evaluate(() => {
      const kini = Date.now();
      window.NuraHP = Object.assign({}, window.NuraHP, { alarmTepat: true, dataDibatasi: false, pemantauJalan: true,
        ujiJadwal: kini - 3 * 60000, ujiJalan: kini - 2 * 60000, ujiHasil: "ok", cekTutup: kini - 2 * 60000, cekWaktu: kini - 2 * 60000 });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /Notifikasi HP siap/.test(document.querySelector("#info-hp summary").innerText));
    assert.match(await page.locator("#info-hp").innerText(), /Uji berhasil 2 menit lalu; pemeriksaan terakhir saat ditutup 2 menit lalu/);
    assert.match(await page.locator("#info-hp").innerText(), /Nura LMS memantau pesan baru/);
    assert.deepEqual(await page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["nurahp://bunyi", "nurahp://pantau-mati", "nurahp://uji", "nurahp://coba"]);

    // Uji baru saja ditekan: menunggu (bukan galat), tanpa tombol uji.
    await page.evaluate(() => {
      window.NuraHP = Object.assign({}, window.NuraHP, { ujiJadwal: Date.now() + 40000, ujiJalan: 0, ujiHasil: "" });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /Uji sedang berjalan/.test(document.querySelector("#info-hp").innerText));
    assert.match(await page.locator("#info-hp summary").innerText(), /Notifikasi HP siap/);
    assert.deepEqual(await page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["nurahp://bunyi", "nurahp://pantau-mati", "nurahp://coba"]);

    // Pemantau pesan dimatikan pengguna: saran (ℹ️), bukan galat.
    await page.evaluate(() => {
      window.NuraHP = Object.assign({}, window.NuraHP, { pemantau: false, pemantauJalan: false, ujiJadwal: Date.now() - 20 * 60000, ujiJalan: Date.now() - 19 * 60000, ujiHasil: "ok" });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /Pemantau pesan mati/.test(document.querySelector("#info-hp").innerText));
    assert.match(await page.locator("#info-hp summary").innerText(), /Notifikasi HP siap/);
    assert.ok((await page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href")))).includes("nurahp://pantau-nyala"));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("aplikasi Android 1.5+: baterai Dibatasi, kelompok standby, volume, sebab uji gagal, dan tombol Laporan", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.addInitScript(() => {
      const kini = Date.now();
      window.NuraHP = { notifikasi: true, versi: "1.5.0", perangkat: "Xiaomi Redmi Note 12 · Android 14 (API 34)", izin: true, bunyi: true, latar: false,
        otomatis: "Xiaomi", senyap: false, janganGanggu: false, uji: true, sesi: true, cekWaktu: kini - 30 * 60000, cekTutup: 0, cekHasil: "ok", cekKet: "",
        alarmTepat: true, dataDibatasi: false, pemantau: true, pemantauJalan: true, alarmBerikut: kini - 20 * 60000,
        ujiJadwal: kini - 4 * 60000, ujiJalan: 0, ujiHasil: "", ujiBerbunyi: 0, ujiTerbuka: false,
        dibatasi: true, ember: 45, hematBaterai: true, volume: 0, berhentiWaktu: kini - 3 * 60000 - 30000, berhentiKode: 10,
        berhentiKet: "dihentikan paksa (Paksa berhenti, digeser dari aplikasi terbaru, atau pembersih HP)", laporan: true };
    });
    await page.goto(srv.url);
    await masuk(page, "ahmad", "siswa123");
    await page.locator("#btn-notif").click();
    const kartu = page.locator("#info-hp");
    await kartu.waitFor();
    const isi = await kartu.innerText();
    assert.match(await kartu.locator("summary").innerText(), /Atur HP/);
    assert.match(isi, /Baterai Nura LMS “Dibatasi”[\s\S]*Tidak dibatasi/);
    assert.doesNotMatch(isi, /Android membatasi Nura LMS/); // sudah tercakup baris "Dibatasi"
    assert.match(isi, /Penghemat Baterai menyala/);
    assert.match(isi, /Volume notifikasi 0/);
    // Uji tidak berjalan (> 2,5 menit) dan Android 11+ mencatat Nura LMS dihentikan paksa sesudah uji dijadwalkan.
    assert.match(isi, /tidak muncul: HP menghentikan Nura LMS pukul \d\d\.\d\d — dihentikan paksa \(Paksa berhenti[^)]*\)\. Jangan menggeser Nura LMS/);
    assert.match(isi, /📋 Laporan/);
    assert.deepEqual(await kartu.locator("a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))),
      ["nurahp://bunyi", "nurahp://latar", "nurahp://otomatis", "nurahp://pantau-mati", "nurahp://uji", "nurahp://volume", "nurahp://coba", "nurahp://laporan"]);

    // Alarm uji berbunyi tetapi pemeriksaan tidak selesai; kelompok standby "dibatasi" tanpa pilihan baterai Dibatasi.
    await page.evaluate(() => {
      const kini = Date.now();
      window.NuraHP = Object.assign({}, window.NuraHP, { dibatasi: false, latar: true, hematBaterai: false, volume: 7,
        ujiBerbunyi: kini - 3 * 60000, berhentiWaktu: kini - 60 * 60000, berhentiKode: 13, berhentiKet: "dihentikan sistem atau pengelola baterai HP" });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /Alarm uji berbunyi pukul/.test(document.querySelector("#info-hp").innerText));
    const isi2 = await page.locator("#info-hp").innerText();
    assert.match(isi2, /Android membatasi Nura LMS/);
    assert.match(isi2, /pemeriksaan pesan tidak selesai\. HP menghentikan Nura LMS saat memeriksa pesan\./);
    assert.doesNotMatch(isi2, /Volume notifikasi 0|Penghemat Baterai menyala|Jangan menggeser|pengelola baterai/);
    assert.deepEqual(await page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))),
      ["nurahp://bunyi", "nurahp://rincian", "nurahp://otomatis", "nurahp://pantau-mati", "nurahp://uji", "nurahp://coba", "nurahp://laporan"]);

    // Uji baru saja berbunyi saat aplikasi ditutup: menunggu hasil, bukan galat.
    await page.evaluate(() => {
      const kini = Date.now();
      window.NuraHP = Object.assign({}, window.NuraHP, { ember: 10, ujiJadwal: kini - 30000, ujiBerbunyi: kini - 20000 });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /menunggu hasil pemeriksaan/.test(document.querySelector("#info-hp").innerText));
    assert.match(await page.locator("#info-hp summary").innerText(), /Notifikasi HP siap/);

    // Uji berjalan saat aplikasi sedang dibuka: belum membuktikan apa-apa (ℹ️), kartu tetap siap.
    await page.evaluate(() => {
      const kini = Date.now();
      window.NuraHP = Object.assign({}, window.NuraHP, { ujiJalan: kini - 10000, ujiHasil: "ok", ujiTerbuka: true, cekWaktu: kini - 10000 });
      window.dispatchEvent(new Event("nurahp"));
    });
    await page.waitForFunction(() => /belum membuktikan notifikasi saat aplikasi ditutup/.test(document.querySelector("#info-hp").innerText));
    assert.match(await page.locator("#info-hp summary").innerText(), /Notifikasi HP siap/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("aplikasi Android 1.6+: baris Notifikasi langsung (aktif, uji, didaftarkan, gagal, tanpa layanan Google Play)", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.addInitScript(() => {
      const kini = Date.now();
      window.NuraHP = { notifikasi: true, versi: "1.6.0", perangkat: "Samsung SM-A145F · Android 14 (API 34)", izin: true, bunyi: true, latar: true,
        otomatis: false, senyap: false, janganGanggu: false, uji: true, sesi: true, cekWaktu: kini - 6 * 60000, cekTutup: kini - 6 * 60000, cekHasil: "ok", cekKet: "",
        alarmTepat: true, dataDibatasi: false, pemantau: true, pemantauJalan: true, alarmBerikut: kini + 4 * 60000, ujiJadwal: 0, ujiJalan: 0, ujiHasil: "", ujiBerbunyi: 0, ujiTerbuka: false,
        dibatasi: false, ember: 10, hematBaterai: false, volume: 7, berhentiWaktu: 0, berhentiKode: 0, berhentiKet: "", laporan: true,
        push: "aktif", pushWaktu: kini - 3 * 60000, pushJeda: 1234, pushKet: "", pushUji: 0, pushUjiKet: "" };
    });
    await page.goto(srv.url);
    await masuk(page, "ahmad", "siswa123");
    await page.locator("#btn-notif").click();
    const kartu = page.locator("#info-hp");
    await kartu.waitFor();
    await kartu.evaluate((el) => (el.open = true));
    const baris = kartu.locator(".hp-cek li", { hasText: "Notifikasi langsung" });
    const tautan = () => page.locator("#info-hp a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    const ubah = async (perubahan, cocok) => {
      await page.evaluate((p) => {
        window.NuraHP = Object.assign({}, window.NuraHP, p);
        window.dispatchEvent(new Event("nurahp"));
      }, perubahan);
      await page.locator("#info-hp .hp-cek li", { hasText: cocok }).waitFor({ timeout: 5000 });
      return page.locator("#info-hp").innerText();
    };
    assert.match(await kartu.locator("summary").innerText(), /pesan baru & pengingat les langsung muncul dan berbunyi walau aplikasi ditutup/);
    assert.match(await baris.innerText(), /✅[\s\S]*begitu dibuat, juga saat aplikasi ditutup\. Terakhir tiba 3 menit lalu, 1,2 detik setelah dikirim server\./);
    const isi = await kartu.innerText();
    assert.match(isi, /Pesan baru dikirim langsung ke HP ini\. Sebagai cadangan, pesan juga diperiksa kira-kira setiap 10 menit/);
    assert.match(isi, /Pemeriksaan cadangan saat aplikasi ditutup/);
    assert.doesNotMatch(isi, /beberapa menit setelah dikirim/);
    assert.deepEqual(await tautan(), ["nurahp://bunyi", "nurahp://uji-push", "nurahp://pantau-mati", "nurahp://uji", "nurahp://coba", "nurahp://laporan"]);
    await foto(page, "hp-push-aktif");

    // Uji: menunggu → tiba; tidak tiba dalam 1 menit atau ditolak server → ⚠️ beserta sebabnya.
    const kini = await page.evaluate(() => Date.now());
    await ubah({ pushUji: kini - 5000 }, /Tutup aplikasi: notifikasinya tiba beberapa detik lagi/);
    assert.match(await ubah({ pushWaktu: kini - 1000, pushJeda: 640 }, /Uji berhasil baru saja/), /Terakhir tiba baru saja, kurang dari 1 detik setelah dikirim server\./);
    assert.match(await ubah({ pushUji: kini - 90000, pushWaktu: kini - 3600000 }, /belum tiba di HP ini/), /⚠️[\s\S]*Pesan uji pukul \d\d\.\d\d belum tiba/);
    await ubah({ pushUjiKet: "layanan push menolak <b>kiriman</b>" }, /gagal: layanan push menolak <b>kiriman<\/b>/);

    // Belum aktif: keterangan (ℹ️), bukan peringatan; pesan tetap diperiksa berkala.
    const didaftarkan = await ubah({ push: "daftar", pushUji: 0, pushUjiKet: "" }, /sedang didaftarkan/);
    assert.match(didaftarkan, /Notifikasi HP siap/);
    assert.match(didaftarkan, /jadi notifikasi dapat tiba beberapa menit setelah dikirim/);
    assert.ok(!(await tautan()).some((x) => /push/.test(x)));
    await ubah({ push: "gagal", pushKet: "Tidak ada internet atau server tidak menjawab." }, /belum aktif[\s\S]*server tidak menjawab\. Pendaftaran dicoba lagi otomatis/);
    assert.ok((await tautan()).includes("nurahp://push"));
    await foto(page, "hp-push-gagal");
    await ubah({ push: "tanpa-layanan" }, /Layanan Google Play di HP ini tidak ada/);
    await ubah({ push: "server-lama" }, /Server LMS perlu diperbarui/);
    await ubah({ push: "aktif", pushWaktu: 0, pushJeda: -1 }, /Notifikasi langsung/);
    assert.doesNotMatch(await page.locator("#info-hp").innerText(), /Terakhir tiba|⚠️/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  it("tampilan GitHub Pages yang lebih baru dari server Apps Script (< 1.6): pesan jelas, tanpa galat", async () => {
    for (const [user, sandi, re] of [["admin", "admin123", /Perbarui kode Apps Script ke versi 1\.6/], ["ahmad", "siswa123", /sedang disiapkan admin/]]) {
      const page = await halaman();
      await masuk(page, user, sandi);
      // Tiru server lama: rute notif.* belum ada.
      await page.evaluate(() => {
        const asli = window.kirimKeServer;
        window.jumlahNotifLama = 0;
        window.kirimKeServer = (req) => {
          if (/^notif\./.test(req.action)) {
            window.jumlahNotifLama++;
            return Promise.resolve({ ok: false, error: "Aksi tidak dikenal." });
          }
          return asli(req);
        };
      });
      await page.evaluate(() => cekNotif(true));
      await page.waitForFunction(() => NOTIF.tidakAda === true);
      await page.locator(".nav a[data-r=notifikasi]").click();
      await page.locator(".alert.warn", { hasText: re }).waitFor();
      if (user === "admin") {
        await page.locator(".tabs button[data-tab=kirim]").click();
        await page.locator(".alert.warn", { hasText: re }).waitFor();
      }
      // Setelah tahu server belum mendukung, pemeriksaan berkala berhenti.
      const sebelum = await page.evaluate(() => window.jumlahNotifLama);
      await page.evaluate(() => cekNotif(true));
      assert.equal(await page.evaluate(() => window.jumlahNotifLama), sebelum);
      assert.equal(await page.locator(".toast.err").count(), 0);
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });
});
