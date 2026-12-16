/**
 * Tes fitur v1.1: lampiran file apa saja pada evaluasi & jawaban esai, dan pengingat jadwal ke grup WhatsApp.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const b64 = (s) => Buffer.from(s).toString("base64");

describe("Lampiran evaluasi (semua jenis file)", () => {
  const g = createGas();
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const err = (res, pola) => {
    assert.equal(res.ok, false, "seharusnya gagal");
    if (pola) assert.match(res.error, pola);
  };
  const s = {};
  const unggah = (token, nama, untuk, evaluasiId) =>
    g.call("file.unggah", token, { untuk, evaluasiId, file: { nama, mime: nama.endsWith(".png") ? "image/png" : "application/octet-stream", data: b64("isi " + nama) } });

  before(() => {
    s.demo = seedDemo(g);
    s.rina = ok(g.call("auth.login", null, { username: "rina", sandi: "trainer123" })).token;
    s.dimas = ok(g.call("auth.login", null, { username: "dimas", sandi: "trainer123" })).token;
    s.ahmad = ok(g.call("auth.login", null, { username: "ahmad", sandi: "siswa123" })).token;
  });

  it("trainer melampirkan beberapa file ke kuis dan ke soal; lampiran palsu/milik orang lain ditolak", () => {
    const soalPdf = ok(unggah(s.rina, "Paket Soal.pdf", "EVALUASI"));
    const audio = ok(unggah(s.rina, "listening.mp3", "EVALUASI"));
    const grafik = ok(unggah(s.rina, "grafik.png", "EVALUASI"));
    const applet = ok(unggah(s.rina, "fungsi.ggb", "EVALUASI"));
    assert.equal(grafik.mime, "image/png");
    assert.equal(applet.namaFile, "fungsi.ggb");
    err(unggah(s.ahmad, "contekan.pdf", "EVALUASI"), /akses/);

    const dasar = {
      kelasId: s.demo.kelas.kA,
      judul: "Kuis Grafik Fungsi",
      tipe: "KUIS",
      terbit: true,
      tampilkanKunci: true,
      soal: [
        { tipe: "PG", pertanyaan: "Perhatikan grafik. Titik potong sumbu-y adalah …", opsi: ["1", "2", "3"], kunci: 1, bobot: 1, lampiran: { fileId: grafik.fileId } },
        { tipe: "ESAI", pertanyaan: "Tuliskan langkah penyelesaian Anda.", bobot: 2 },
      ],
    };
    err(g.call("trainer.evaluasi.simpan", s.rina, { ...dasar, lampiran: [{ fileId: "flPALSU" }] }), /kedaluwarsa atau tidak valid/);
    err(g.call("trainer.evaluasi.simpan", s.dimas, { ...dasar, kelasId: s.demo.kelas.kB, lampiran: [soalPdf] }), /kedaluwarsa atau tidak valid/);
    s.ev = ok(g.call("trainer.evaluasi.simpan", s.rina, { ...dasar, lampiran: [soalPdf, audio, applet] })).id;

    const d = ok(g.call("trainer.evaluasi.detail", s.rina, { id: s.ev }));
    assert.deepEqual(d.evaluasi.lampiran.map((l) => l.namaFile), ["Paket Soal.pdf", "listening.mp3", "fungsi.ggb"]);
    assert.equal(d.soal[0].lampiran.namaFile, "grafik.png");
    s.files = { soalPdf, audio, grafik, applet };
  });

  it("siswa baru melihat lampiran kuis setelah mulai; jawaban esai dapat berupa file", () => {
    const awal = ok(g.call("siswa.evaluasi.detail", s.ahmad, { id: s.ev }));
    assert.equal(awal.statusSaya, "TERBUKA");
    assert.deepEqual(awal.evaluasi.lampiran, []);
    assert.equal(awal.evaluasi.jumlahLampiran, 3);
    err(unggah(s.ahmad, "foto-jawaban.jpg", "ESAI", s.ev), /tidak sedang dikerjakan/);

    const mulai = ok(g.call("siswa.evaluasi.mulai", s.ahmad, { id: s.ev }));
    assert.equal(mulai.evaluasi.lampiran.length, 3);
    const pg = mulai.soal.find((q) => q.tipe === "PG");
    const esai = mulai.soal.find((q) => q.tipe === "ESAI");
    assert.equal(pg.lampiran.namaFile, "grafik.png");
    assert.equal(pg.kunci, undefined);

    const foto = ok(unggah(s.ahmad, "foto-jawaban.jpg", "ESAI", s.ev));
    const sitiTok = ok(g.call("auth.login", null, { username: "siti", sandi: "siswa123" })).token;
    // Lampiran milik siswa lain tidak dapat dipakai.
    ok(g.call("siswa.evaluasi.mulai", sitiTok, { id: s.ev }));
    err(g.call("siswa.evaluasi.kirim", sitiTok, { id: s.ev, jawaban: {}, lampiranEsai: { [esai.id]: foto } }), /kedaluwarsa atau tidak valid/);

    ok(g.call("siswa.evaluasi.kirim", s.ahmad, { id: s.ev, jawaban: { [pg.id]: 1 }, lampiranEsai: { [esai.id]: { fileId: foto.fileId, namaFile: "nama-palsu.exe" } } }));
    const hasil = ok(g.call("trainer.evaluasi.hasil", s.rina, { id: s.ev }));
    const baris = hasil.baris.find((b) => b.username === "ahmad");
    const detail = ok(g.call("trainer.jawaban.detail", s.rina, { id: baris.jawabanId }));
    assert.equal(detail.jawaban.lampiranEsai[esai.id].namaFile, "foto-jawaban.jpg", "metadata diambil dari server, bukan dari browser");
    const lihat = ok(g.call("siswa.evaluasi.detail", s.ahmad, { id: s.ev }));
    assert.equal(lihat.lampiranEsai[esai.id].fileId, foto.fileId);
    s.foto = foto;
  });

  it("melepas lampiran & menghapus evaluasi memindahkan file ke sampah Drive", () => {
    const d = ok(g.call("trainer.evaluasi.detail", s.rina, { id: s.ev }));
    const soal = d.soal.map((q) => ({ ...q, lampiran: null }));
    ok(g.call("trainer.evaluasi.simpan", s.rina, { ...d.evaluasi, mulai: "", tenggat: "", soal, lampiran: d.evaluasi.lampiran.slice(0, 1) }));
    const sampah = (id) => g.files.get(id).trashed;
    assert.equal(sampah(s.files.soalPdf.fileId), false);
    assert.equal(sampah(s.files.audio.fileId), true);
    assert.equal(sampah(s.files.applet.fileId), true);
    assert.equal(sampah(s.files.grafik.fileId), true);
    ok(g.call("trainer.evaluasi.hapus", s.rina, { id: s.ev }));
    assert.equal(sampah(s.files.soalPdf.fileId), true);
    assert.equal(sampah(s.foto.fileId), true);
  });

  it("tugas/latihan soal: lampiran langsung terlihat siswa", () => {
    const lembar = ok(unggah(s.rina, "Latihan Soal Bab 3.docx", "EVALUASI"));
    const id = ok(g.call("trainer.evaluasi.simpan", s.rina, { kelasId: s.demo.kelas.kA, judul: "Latihan Bab 3", tipe: "TUGAS", terbit: true, lampiran: [lembar] })).id;
    const d = ok(g.call("siswa.evaluasi.detail", s.ahmad, { id }));
    assert.equal(d.evaluasi.lampiran[0].namaFile, "Latihan Soal Bab 3.docx");
  });
});

describe("Pengingat jadwal ke grup WhatsApp", () => {
  const g = createGas();
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const err = (res, pola) => {
    assert.equal(res.ok, false, "seharusnya gagal");
    if (pola) assert.match(res.error, pola);
  };
  const s = {};
  const pesanWa = () => ok(g.call("admin.wa", s.admin, {})).pesan;
  const jalankan = (tanggal, jam) => {
    g.ctx.dbReset_();
    const r = g.ctx.jalankanWhatsApp_(null, g.ctx.waMs_(tanggal, jam));
    g.ctx.dbReset_();
    return JSON.parse(JSON.stringify(r));
  };

  before(() => {
    s.demo = seedDemo(g);
    s.admin = ok(g.call("auth.login", null, { username: "admin", sandi: "admin123" })).token;
    s.hari = g.today();
    s.besok = g.ctx.logicAddDays_(s.hari, 1);
    const rina = ok(g.call("auth.login", null, { username: "rina", sandi: "trainer123" })).token;
    s.rinaId = ok(g.call("auth.saya", rina, {})).user.id;
    // Dua pertemuan besok untuk X IPA 1 (agar pengingat H-1 memuat daftar).
    s.p1 = ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.demo.kelas.kA, tanggal: s.besok, mulai: "13:00", selesai: "14:30", mapel: "Kimia", trainerId: s.rinaId, ruangId: "AUTO", paksa: true })).id;
    s.p2 = ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.demo.kelas.kA, tanggal: s.besok, mulai: "18:30", selesai: "20:00", mapel: "Biologi", trainerId: s.rinaId, ruangId: "AUTO", paksa: true })).id;
  });

  it("pengaturan: token wajib, disimpan terpisah & tidak dikirim ke browser; pemicu 10 menit dipasang", () => {
    const awal = ok(g.call("admin.wa", s.admin, {}));
    assert.equal(awal.pengaturan.aktif, false);
    assert.equal(awal.tokenTerpasang, false);
    const atur = { aktif: true, penyedia: "FONNTE", h1Aktif: true, h1Jam: "19:00", hariHAktif: true, hariHMenit: 120, kabarPerubahan: true };
    err(g.call("admin.wa.simpan", s.admin, atur), /token/i);
    const r = ok(g.call("admin.wa.simpan", s.admin, { ...atur, token: "TOKENRAHASIA1234" }));
    assert.equal(r.tokenTerpasang, true);
    assert.equal(r.tokenAkhir, "1234");
    assert.equal(JSON.stringify(r).includes("TOKENRAHASIA"), false);
    assert.equal(g.props.get("WA_TOKEN"), "TOKENRAHASIA1234");
    const pemicu = g.triggers.find((t) => t.fn === "otomasiPengingat");
    assert.equal(g.triggers.filter((t) => t.fn === "otomasiPengingat" || t.fn === "otomasiWhatsApp").length, 1, "satu pemicu berkala");
    assert.equal(pemicu.everyMinutes, 10);
    // Menyimpan lagi tanpa token tidak menghapus token lama.
    ok(g.call("admin.wa.simpan", s.admin, atur));
    assert.equal(g.props.get("WA_TOKEN"), "TOKENRAHASIA1234");
    err(g.call("admin.wa.simpan", s.admin, { ...atur, penyedia: "KUSTOM", urlKustom: "http://tidak-aman" }), /https/);
  });

  it("ID grup per kelas dinormalisasi; daftar grup diambil dari Fonnte; uji kirim tercatat", () => {
    err(g.call("admin.wa.kelas", s.admin, { kelasId: s.demo.kelas.kA, waGrup: "grup kelas" }), /tidak valid/);
    const r = ok(g.call("admin.wa.kelas", s.admin, { kelasId: s.demo.kelas.kA, waGrup: "120363000000000001" }));
    assert.equal(r.waGrup, "120363000000000001@g.us");
    const grup = ok(g.call("admin.wa.grup", s.admin, {}));
    assert.deepEqual(grup, [{ id: "120363000000000001@g.us", nama: "X IPA 1 Nura" }]);

    g.wa.permintaan.length = 0;
    const tes = ok(g.call("admin.wa.tes", s.admin, { tujuan: "0812-3456-7890" }));
    assert.equal(tes.ok, true);
    const req = g.wa.permintaan[0];
    assert.equal(req.url, "https://api.fonnte.com/send");
    assert.equal(req.headers.Authorization, "TOKENRAHASIA1234");
    assert.equal(req.payload.target, "6281234567890");
    assert.match(req.payload.message, /Uji coba/);
    assert.equal(pesanWa()[0].status, "TERKIRIM");
    assert.equal(pesanWa()[0].jenis, "TES");
  });

  it("pengingat H-1 & hari-H terkirim tepat waktu, sekali saja, hanya ke kelas yang punya grup", () => {
    g.wa.permintaan.length = 0;
    assert.equal(jalankan(s.hari, "18:50").pengingatDibuat, 0, "belum waktunya");
    const h1 = jalankan(s.hari, "19:05");
    assert.equal(h1.pengingatDibuat, 1);
    assert.equal(h1.terkirim, 1);
    const kirim = g.wa.permintaan.find((r) => /send$/.test(r.url));
    assert.equal(kirim.payload.target, "120363000000000001@g.us");
    assert.match(kirim.payload.message, /Pengingat Jadwal — X IPA 1/);
    assert.match(kirim.payload.message, /Besok/);
    assert.match(kirim.payload.message, /13:00–14:30\* — Kimia/);
    assert.match(kirim.payload.message, /18:30–20:00\* — Biologi/);
    assert.equal(jalankan(s.hari, "19:20").pengingatDibuat, 0, "tidak terkirim dua kali");
    assert.equal(jalankan(s.hari, "23:30").pengingatDibuat, 0, "lewat jendela 3 jam");

    // Hari-H: 120 menit sebelum mulai.
    assert.equal(jalankan(s.besok, "10:50").pengingatDibuat, 0);
    const hh = jalankan(s.besok, "11:05");
    assert.equal(hh.pengingatDibuat, 1);
    const terakhir = g.wa.permintaan.filter((r) => /send$/.test(r.url)).pop();
    assert.match(terakhir.payload.message, /hari ini pukul 13:00/);
    assert.equal(jalankan(s.besok, "16:40").pengingatDibuat, 1, "pertemuan kedua (18:30)");
    assert.equal(jalankan(s.besok, "16:50").pengingatDibuat, 0);
  });

  it("kelas dijeda atau pertemuan dibatalkan tidak diingatkan", () => {
    // Hari uji: ≥ 2 hari lagi, tanpa pertemuan lain X IPA 1 (pola mingguan demo jatuh pada Senin & Rabu),
    // agar hasilnya tidak bergantung pada hari tes dijalankan.
    g.ctx.dbReset_();
    const pertemuanKelasA = (tgl) => g.ctx.dbSemua_("Pertemuan").filter((m) => m.kelasId === s.demo.kelas.kA && m.tanggal === tgl && m.status !== "BATAL");
    let hariUji = g.ctx.logicAddDays_(s.hari, 2);
    while (pertemuanKelasA(hariUji).length) hariUji = g.ctx.logicAddDays_(hariUji, 1);
    const malamSebelum = g.ctx.logicAddDays_(hariUji, -1);
    const p3 = ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.demo.kelas.kA, tanggal: hariUji, mulai: "10:00", selesai: "11:00", mapel: "Fisika", ruangId: "AUTO", paksa: true })).id;
    g.ctx.dbReset_();
    assert.deepEqual(Array.from(pertemuanKelasA(hariUji), (m) => m.id), [p3], "hanya pertemuan uji pada hari itu");
    ok(g.call("admin.wa.kelas", s.admin, { kelasId: s.demo.kelas.kA, waGrup: "120363000000000001@g.us", waDijeda: true }));
    assert.equal(jalankan(malamSebelum, "19:05").pengingatDibuat, 0, "kelas dijeda");
    ok(g.call("admin.wa.kelas", s.admin, { kelasId: s.demo.kelas.kA, waGrup: "120363000000000001@g.us", waDijeda: false }));
    ok(g.call("admin.pertemuan.status", s.admin, { id: p3, aksi: "BATAL", alasan: "Libur" }));
    const sebelum = pesanWa().length;
    assert.equal(jalankan(malamSebelum, "19:05").pengingatDibuat, 0, "pertemuan dibatalkan");
    assert.equal(pesanWa().length, sebelum);
  });

  it("gagal kirim tercatat beserta alasannya, lalu dapat dikirim ulang manual", () => {
    const asli = g.wa.balas;
    g.wa.balas = () => ({ kode: 200, isi: { status: false, reason: "device disconnected" } });
    const r = ok(g.call("admin.wa.kirim", s.admin, { kelasIds: [s.demo.kelas.kA], pesan: "Pengumuman {kelas}: besok libur." }));
    assert.equal(r.gagal, 1);
    const baris = pesanWa().find((p) => p.jenis === "MANUAL");
    assert.equal(baris.status, "GAGAL");
    assert.match(baris.respons, /device disconnected/);
    assert.equal(baris.pesan, "Pengumuman X IPA 1: besok libur.");
    g.wa.balas = asli;
    const ulang = ok(g.call("admin.wa.proses", s.admin, { ids: [baris.id] }));
    assert.equal(ulang.terkirim, 1);
    assert.equal(pesanWa().find((p) => p.id === baris.id).status, "TERKIRIM");
    err(g.call("admin.wa.kirim", s.admin, { kelasIds: [s.demo.kelas.kB], pesan: "x" }), /belum memiliki ID grup/);
    err(g.call("admin.wa.batal", s.admin, { id: baris.id }), /sudah terkirim/);
  });

  it("admin mengubah/membatalkan pertemuan → kabar perubahan ke grup bila dipilih", () => {
    const ubah = ok(g.call("admin.pertemuan.simpan", s.admin, { id: s.p1, kelasId: s.demo.kelas.kA, tanggal: s.besok, mulai: "14:00", selesai: "15:30", mapel: "Kimia", trainerId: s.rinaId, ruangId: "AUTO", paksa: true, kabariWa: true }));
    assert.equal(ubah.waIds.length, 1);
    const antre = pesanWa().find((p) => p.id === ubah.waIds[0]);
    assert.equal(antre.status, "ANTRE");
    assert.match(antre.pesan, /Perubahan Jadwal — X IPA 1/);
    assert.match(antre.pesan, /semula \*.*13:00–14:30\*/);
    assert.match(antre.pesan, /berubah menjadi \*.*14:00–15:30\*/);
    assert.equal(ok(g.call("admin.wa.proses", s.admin, { ids: ubah.waIds })).terkirim, 1);

    // Tanpa centang "kabari", atau tanpa perubahan penting, tidak ada pesan.
    const tanpa = ok(g.call("admin.pertemuan.simpan", s.admin, { id: s.p1, kelasId: s.demo.kelas.kA, tanggal: s.besok, mulai: "14:00", selesai: "15:30", mapel: "Kimia (bab 2)", trainerId: s.rinaId, ruangId: "AUTO", paksa: true, kabariWa: true }));
    assert.deepEqual(tanpa.waIds, []);

    const batal = ok(g.call("admin.pertemuan.status", s.admin, { id: s.p2, aksi: "BATAL", alasan: "Trainer sakit", kabariWa: true }));
    const pesanBatal = pesanWa().find((p) => p.id === batal.waIds[0]);
    assert.match(pesanBatal.pesan, /DIBATALKAN/);
    assert.match(pesanBatal.pesan, /Trainer sakit/);
    ok(g.call("admin.wa.batal", s.admin, { id: pesanBatal.id }));
    assert.equal(pesanWa().find((p) => p.id === pesanBatal.id).status, "BATAL");
    // Pesan yang dibatalkan tidak ikut terkirim oleh otomasi.
    jalankan(s.besok, "08:00");
    assert.equal(pesanWa().find((p) => p.id === pesanBatal.id).status, "BATAL");
  });

  it("templat dapat diubah & dipratinjau; hanya admin yang mengakses WhatsApp", () => {
    const pr = ok(g.call("admin.wa.pratinjau", s.admin, { jenis: "HARI_H", templat: "Halo {kelas}, {hari} pukul {mulai} di {ruang}. {tidakdikenal}" }));
    assert.match(pr.pesan, /^Halo .+, \w+ pukul \d\d:\d\d di .+\. \{tidakdikenal\}$/);
    const rina = ok(g.call("auth.login", null, { username: "rina", sandi: "trainer123" })).token;
    err(g.call("admin.wa", rina, {}), /akses/);
    err(g.call("admin.wa.tes", rina, { tujuan: "08123456789" }), /akses/);
  });

  it("menonaktifkan WhatsApp tidak mematikan pengingat les; pemeliharaan memangkas riwayat lama", () => {
    ok(g.call("admin.wa.simpan", s.admin, { aktif: false, penyedia: "FONNTE", h1Aktif: true, h1Jam: "19:00", hariHAktif: true, hariHMenit: 120 }));
    // Pemicu berkala tetap ada karena pengingat les di aplikasi masih aktif.
    assert.deepEqual(g.triggers.filter((t) => t.fn === "otomasiPengingat" || t.fn === "otomasiWhatsApp").map((t) => t.fn), ["otomasiPengingat"]);
    const sh = g.sheet("PesanWA");
    const jumlah = pesanWa().length;
    // Jadikan satu riwayat berumur 100 hari.
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    sh.getRange(2, header.indexOf("dibuat") + 1).setValue(new Date(Date.now() - 100 * 86400000).toISOString());
    g.ctx.dbBumpVersi_("PesanWA");
    const h = ok(g.call("admin.otomasi.jalankan", s.admin, { jenis: "harian" }));
    assert.equal(h.riwayatWaDipangkas, 1);
    assert.equal(pesanWa().length, jumlah - 1);
  });
});

describe("Pembaruan dari versi lama", () => {
  it("kolom & tab baru ditambahkan otomatis tanpa menjalankan setup ulang", () => {
    const g = createGas();
    g.ctx.setup();
    // Tiru database v1.0: tanpa tab PesanWA dan tanpa kolom baru.
    const ss = g.db();
    ss.deleteSheet(ss.getSheetByName("PesanWA"));
    for (const [tab, kolom] of [["Kelas", ["waGrup", "waDijeda"]], ["Evaluasi", ["lampiran"]], ["Soal", ["lampiran"]], ["Jawaban", ["lampiranEsai"]]]) {
      const sh = ss.getSheetByName(tab);
      const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      kolom.forEach((k) => sh.getRange(1, header.indexOf(k) + 1).setValue(""));
    }
    g.cacheStore.clear();
    const m = g.logs.join("\n").match(/kata sandi: (\S+)/);
    const t = g.call("auth.login", null, { username: "admin", sandi: m[1] }).data.token;
    assert.equal(g.call("auth.gantiSandi", t, { sandiLama: m[1], sandiBaru: "AdminBaru1", konfirmasi: "AdminBaru1" }).ok, true);
    const k = g.call("admin.kelas.simpan", t, { nama: "Kelas Lama" }).data;
    assert.equal(g.call("admin.wa.kelas", t, { kelasId: k.id, waGrup: "120363000000000009@g.us" }).ok, true);
    assert.equal(g.call("admin.wa", t, {}).data.kelas[0].waGrup, "120363000000000009@g.us");
    const header = g.sheet("Kelas").getRange(1, 1, 1, g.sheet("Kelas").getLastColumn()).getValues()[0];
    assert.ok(header.includes("waGrup") && header.includes("waDijeda"));
    assert.ok(g.sheet("PesanWA"), "tab PesanWA dibuat otomatis");
  });
});
