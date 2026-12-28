/**
 * Tes server Unggah Jadwal v1.16: jadwal dari file (model aSc TimeTables) menjadi pertemuan, menggantikan pola mingguan pada
 * pekan yang sama, lalu siswa tiap kelas otomatis menerima pemberitahuannya.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";

const ok = (res, msg) => {
  assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
  return res.data;
};
const err = (res, pola) => {
  assert.equal(res.ok, false, "seharusnya gagal");
  if (pola) assert.match(res.error, pola);
};

/** Jadwal dua pekan bersusunan seperti cetakan aSc: enam kelas, tiga pertemuan sepekan, pukul 19.00–20.30. Kelas dan isinya karangan. */
const CONTOH = {
  "Nura Melati": [[1, "yoga", 3, "asmar", 5, "novita"], [1, "meylissa", 3, "riana", 5, "wahyuni"]],
  "Nura Mawar": [[2, "yoga", 4, "novita", 6, "meylissa"], [2, "wahyuni", 4, "asmar", 6, "riana"]],
  "Nura Anggrek": [[1, "wahyuni", 3, "riana", 4, "miswar"], [1, "riana", 3, "yoga", 4, "meylissa"]],
  "Nura Kenanga": [[2, "novita", 3, "yoga", 5, "riana"], [2, "miswar", 3, "asmar", 5, "meylissa"]],
  "Nura Cempaka": [[1, "meylissa", 4, "wahyuni", 5, "asmar"], [1, "asmar", 4, "miswar", 5, "yoga"]],
  "Nura Dahlia": [[2, "asmar", 3, "miswar", 6, "riana"], [2, "yoga", 3, "novita", 6, "wahyuni"]],
};

/** LMS dengan data awal Nura, enam kelas (kecuali `tanpa`), dan satu siswa per kelas ("s-melati" dst.) + satu siswa di dua kelas. */
function siapkan(opsi = {}) {
  const g = createGas();
  g.ctx.setup();
  const awal = g.logs.join("\n").match(/kata sandi: (\S+)/)[1];
  let admin = ok(g.call("auth.login", null, { username: "admin", sandi: awal })).token;
  ok(g.call("auth.gantiSandi", admin, { sandiLama: awal, sandiBaru: "admin123", konfirmasi: "admin123" }));
  admin = ok(g.call("auth.login", null, { username: "admin", sandi: "admin123" })).token;
  ok(g.call("admin.dataAwal.nura", admin, {}));
  const orang = Object.fromEntries([ok(g.call("admin.pengguna", admin))].flat().flatMap((r) => r.pengguna || r).map((u) => [u.username, u.id]));
  const kelas = {};
  const jenjang = { "Nura Melati": "XII", "Nura Mawar": "XI", "Nura Anggrek": "X" };
  for (const nama of Object.keys(CONTOH)) if (!(opsi.tanpa || []).includes(nama)) kelas[nama] = ok(g.call("admin.kelas.simpan", admin, { nama, program: "Reguler", jenjang: jenjang[nama] || "" })).id;
  const masuk = (u, p, baru) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: baru, konfirmasi: baru }));
    return ok(g.call("auth.login", null, { username: u, sandi: baru })).token;
  };
  const t = { admin };
  for (const [nama, id] of Object.entries(kelas)) {
    const u = "s-" + nama.split(" ")[1].toLowerCase();
    ok(g.call("admin.pengguna.simpan", admin, { peran: "SISWA", nama: "Siswa " + nama, username: u, sandi: "awal123", kelasIds: [id] }));
    t[u] = masuk(u, "awal123", "siswa123");
  }
  for (const u of ["asmar", "riana"]) {
    const sandi = ok(g.call("admin.pengguna.resetSandi", admin, { id: orang[u] })).sandi;
    t[u] = masuk(u, sandi, "trainer123");
  }
  const L = g.ctx;
  // Senin berikutnya: semua pertemuan contoh selalu di masa depan, kapan pun tes dijalankan.
  const senin = L.logicAddDays_(L.logicMondayOf_(g.today()), 7);
  const tgl = (pekan, hari) => L.logicAddDays_(senin, pekan * 7 + hari - 1);
  const sesi = (ubah = (x) => x) =>
    Object.entries(CONTOH).flatMap(([nama, pekan]) =>
      pekan.flatMap((p, w) => [0, 2, 4].map((i) => ubah({ kelasId: kelas[nama] || "baru:" + nama, tanggal: tgl(w, p[i]), mulai: "19:00", selesai: "20:30", trainerId: orang[p[i + 1]] }, nama, w, p[i])).filter(Boolean)));
  const kelasBaru = (opsi.tanpa || []).map((nama) => ({ id: "baru:" + nama, nama }));
  const kotak = (u) => ok(g.call("notif.daftar", t[u])).item;
  /** Kotak masuk tanpa pengingat les. */
  const kabar = (u) => kotak(u).filter((n) => n.jenis === "JADWAL");
  const jadwal = (u) => ok(g.call("siswa.jadwal", t[u], { dari: senin, sampai: tgl(3, 7) }));
  const tabel = (nama) => { L.dbReset_(); const r = JSON.parse(JSON.stringify(L.dbSemua_(nama))); L.dbReset_(); return r; };
  return { g, L, t, admin, orang, kelas, senin, tgl, sesi, kelasBaru, kotak, kabar, jadwal, tabel };
}

describe("Unggah jadwal: simpan & kabarkan", () => {
  const x = siapkan();
  const { g, t, admin, orang, kelas, senin, tgl, sesi, kotak, kabar, jadwal, tabel, L } = x;
  const kirim = (isi) => g.call("admin.unggahan.simpan", admin, { namaFile: "Jadwal.xls", sesi: sesi(), kabar: {}, ...isi });
  let pertama;

  before(() => {
    // Melati sudah punya pola mingguan (Senin 19.00 & Kamis 16.00), jadi LMS sudah membuat pertemuannya.
    ok(g.call("admin.pola.simpan", admin, { kelasId: kelas["Nura Melati"], hari: 1, mulai: "19:00", selesai: "20:30", mapel: "Matematika", trainerId: orang.asmar }));
    ok(g.call("admin.pola.simpan", admin, { kelasId: kelas["Nura Melati"], hari: 4, mulai: "16:00", selesai: "17:30", mapel: "Fisika", trainerId: orang.miswar }));
  });

  it("halaman unggah: nama-nama di LMS, jam yang biasa dipakai, riwayat kosong; hanya untuk admin", () => {
    const d = ok(g.call("admin.unggahan", admin));
    assert.deepEqual(d.kelas.map((k) => [k.nama, k.siswa]), Object.keys(CONTOH).sort().map((n) => [n, 1]));
    assert.deepEqual(d.trainer.filter((x) => /Meylissa|Administrator/.test(x.nama)).map((x) => [x.nama, x.peran]), [["Administrator", "ADMIN"], ["Ms. Meylissa", "TRAINER"]], "perannya ikut dikirim: contoh Excel tidak menawarkan akun admin");
    assert.deepEqual(d.ruang.map((r) => r.nama), ["Ruang 1", "Ruang 4", "Teras Cafe", "Ruang 2"], "nama asli tanpa keterangan cadangan");
    assert.deepEqual(d.jam, [{ mulai: "16:00", selesai: "17:30" }, { mulai: "19:00", selesai: "20:30" }]);
    assert.deepEqual(d.riwayat, []);
    assert.equal(d.pengingat, 180);
    for (const aksi of ["admin.unggahan", "admin.unggahan.periksa", "admin.unggahan.simpan", "admin.unggahan.kirim", "admin.unggahan.hapus"]) {
      for (const u of ["asmar", "s-melati"]) err(g.call(aksi, t[u], { sesi: sesi() }), /akses/);
    }
  });

  it("pratinjau menghitung semuanya tanpa menulis apa pun", () => {
    const sebelum = [tabel("Pertemuan"), tabel("Notifikasi")];
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: sesi() }));
    assert.deepEqual([tabel("Pertemuan"), tabel("Notifikasi")], sebelum);
    assert.equal(p.dari, senin);
    assert.equal(p.sampai, tgl(1, 7));
    assert.equal(p.depan, 36);
    assert.equal(p.tambah, 34);
    assert.equal(p.ubah, 2, "dua Senin Melati yang sudah dibuat pola: trainernya mengikuti file");
    assert.equal(p.jumlahHapus, 2, "dua Kamis Melati dari pola tidak ada di file");
    assert.match(p.hapus[0], /^Nura Melati · Kamis .* · 16:00–17:30 · Fisika/);
    assert.equal(p.jumlahKonflik, 0, JSON.stringify(p.konflik));
    const s0 = p.sesi[0];
    assert.deepEqual([s0.status, s0.trainer, s0.mapel], ["UBAH", "Mr. Yoga", "Bahasa Inggris"], "mapel diambil dari pengampu");
    assert.ok(p.sesi.every((s) => s.ruang && s.mapel));
    const melati = p.kelas.find((k) => k.nama === "Nura Melati");
    assert.deepEqual([melati.status, melati.siswa, melati.jumlah, melati.id], ["BARU", 1, 6, kelas["Nura Melati"]]);
    assert.equal(new Set(p.kelas.flatMap((k) => k.anggota)).size, 6, "satu nomor untuk satu siswa, agar siswa di dua kelas tidak terhitung dua kali");
  });

  it("menyimpan 36 pertemuan; empat kelas pada jam yang sama mendapat ruang berbeda, termasuk ruang cadangan", () => {
    pertama = ok(kirim({ kunciKirim: "k-1" }));
    assert.deepEqual([pertama.jumlah, pertama.tambah, pertama.ubah, pertama.hapus], [36, 34, 2, 2]);
    const m = tabel("Pertemuan").filter((m) => m.tanggal >= senin && m.tanggal <= tgl(1, 7));
    assert.equal(m.length, 36);
    assert.ok(m.every((x) => x.sumber === "UNGGAHAN" && x.unggahanId === pertama.id && !x.slotId && !x.terkunci && x.status === "TERJADWAL" && x.ruangId));
    const rabu = m.filter((x) => x.tanggal === tgl(0, 3));
    assert.equal(rabu.length, 4);
    assert.equal(new Set(rabu.map((x) => x.ruangId)).size, 4);
    assert.equal(ok(g.call("admin.pertemuan", admin, { dari: senin, sampai: tgl(1, 7) })).jumlahKonflik, 0);
    // Trainer dari file ikut menjadi pengampu kelas agar dapat mengunggah materi & evaluasi.
    assert.ok(tabel("Kelas").find((k) => k.nama === "Nura Melati").trainerIds.includes(orang.riana));
  });

  it("setiap siswa langsung menerima satu pemberitahuan berisi jadwal kelasnya; trainer tidak", () => {
    assert.equal(pertama.kabar.kelas.length, 6);
    assert.equal(pertama.kabar.penerima, 6);
    const [n, ...lain] = kotak("s-melati");
    assert.equal(lain.length, 0);
    assert.equal(n.judul, `Jadwal belajar ${L.logicRentangTanggal_(senin, tgl(1, 7))} — Nura Melati`);
    assert.equal(n.tautan, "jadwal");
    assert.equal(n.untuk, "Nura Melati");
    const baris = n.pesan.split("\n");
    assert.equal(baris[0], "📅 Pekan " + L.logicRentangTanggal_(senin, tgl(0, 7)));
    const [, bl, hr] = senin.split("-").map(Number);
    assert.match(baris[1], new RegExp(`^• Senin ${hr}/${bl} · 19:00–20:30 · Bahasa Inggris · Mr\\. Yoga · 📍 `));
    assert.equal(baris.filter((b) => b.startsWith("• ")).length, 6);
    assert.equal(baris.filter((b) => b.startsWith("📅")).length, 2);
    assert.match(baris.at(-1), /^⏰ Pengingat dikirim 3 jam sebelum setiap pertemuan dimulai\.$/);
    assert.deepEqual(kotak("asmar"), []);
    assert.deepEqual(kotak("riana"), []);
    const j = jadwal("s-melati").filter((m) => m.tanggal <= tgl(1, 7));
    assert.deepEqual(j.map((m) => [m.tanggal, m.trainerNama]), [[tgl(0, 1), "Mr. Yoga"], [tgl(0, 3), "Mr. Asmar"], [tgl(0, 5), "Ms. Novita"], [tgl(1, 1), "Ms. Meylissa"], [tgl(1, 3), "Riana"], [tgl(1, 5), "Ms. Wahyuni"]]);
  });

  it("riwayat menunjukkan jumlah penerima dan yang sudah membaca", () => {
    ok(g.call("notif.dibaca", t["s-melati"], {}));
    const [u] = ok(g.call("admin.unggahan", admin)).riwayat;
    assert.deepEqual([u.id, u.namaFile, u.jumlah, u.sisa, u.kelas.length], [pertama.id, "Jadwal.xls", 36, 36, 6]);
    assert.deepEqual([u.kabar.penerima, u.kabar.dibaca, u.kabar.kelas, u.kabar.terjadwal], [6, 1, 6, false]);
    const terkirim = ok(g.call("notif.terkirim", admin)).item;
    assert.equal(terkirim.length, 6);
    assert.ok(terkirim.every((n) => /^Siswa Nura /.test(n.untuk) && n.penerima === 1));
  });

  it("pola mingguan tidak membuat pertemuan ganda selama masa file, dan berlaku lagi sesudahnya", () => {
    ok(g.call("admin.jadwal.buat", admin, { minggu: 4 }));
    const melati = tabel("Pertemuan").filter((m) => m.kelasId === kelas["Nura Melati"] && m.tanggal >= senin);
    assert.equal(melati.filter((m) => m.tanggal <= tgl(1, 7)).length, 6);
    const sesudah = melati.filter((m) => m.tanggal > tgl(1, 7));
    assert.ok(sesudah.length >= 2 && sesudah.every((m) => m.sumber === "OTOMATIS"));
  });

  it("pengingat 3 jam sebelum kelas berjalan untuk jadwal dari file", () => {
    L.dbReset_();
    L.jalankanBerkala_(null, L.waMs_(tgl(0, 5), "16:00"));
    L.dbReset_();
    const n = kotak("s-melati").find((n) => n.jenis === "PENGINGAT");
    assert.match(n.judul, /pukul 19:00 — Nura Melati$/);
    assert.match(n.pesan, /Biologi[\s\S]*Ms\. Novita/);
  });

  it("permintaan yang sama terkirim dua kali: tidak disimpan dan tidak dikabarkan lagi", () => {
    const n = tabel("Notifikasi").length;
    const r = ok(kirim({ kunciKirim: "k-1" }));
    assert.deepEqual([r.id, r.sudah], [pertama.id, true]);
    assert.equal(tabel("Notifikasi").length, n);
    assert.equal(tabel("UnggahanJadwal").length, 1);
  });

  it("file yang sama diunggah lagi: tidak ada yang berubah, jadi siswa tidak dikabari ulang", () => {
    const sebelum = tabel("Pertemuan").map((m) => [m.id, m.tanggal, m.mulai, m.ruangId, m.trainerId]);
    const n = tabel("Notifikasi").length;
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: sesi() }));
    assert.ok(p.kelas.every((k) => k.status === "SAMA"));
    const r = ok(kirim({}));
    assert.deepEqual([r.tambah, r.ubah, r.hapus, r.tetap], [0, 0, 0, 36]);
    assert.equal(r.kabar.penerima, 0);
    assert.deepEqual(tabel("Pertemuan").map((m) => [m.id, m.tanggal, m.mulai, m.ruangId, m.trainerId]), sebelum);
    assert.equal(tabel("Notifikasi").length, n);
    // Unggahan pertama digantikan sepenuhnya: tidak lagi mencakup kelas mana pun.
    const u = tabel("UnggahanJadwal");
    assert.deepEqual(u.find((y) => y.id === pertama.id).cakupan, {});
    assert.equal(Object.keys(u.find((y) => y.id === r.id).cakupan).length, 6);
  });

  it("jadwal direvisi: hanya kelas yang berubah yang dikabari, dengan rincian perubahannya", () => {
    // Melati: Senin pertama pindah ke 16.00, Rabu pertama ganti trainer, Jumat kedua ditiadakan, tambahan Sabtu kedua.
    const id = (hari, pekan = 0) => tabel("Pertemuan").find((m) => m.kelasId === kelas["Nura Melati"] && m.tanggal === tgl(pekan, hari))?.id;
    const lama = [id(1), id(3)];
    const revisi = sesi((s, nama, w, h) => {
      if (nama !== "Nura Melati") return s;
      if (w === 0 && h === 1) return { ...s, mulai: "16:00", selesai: "17:30" };
      if (w === 0 && h === 3) return { ...s, trainerId: orang.wahyuni };
      if (w === 1 && h === 5) return null;
      return s;
    }).concat([{ kelasId: kelas["Nura Melati"], tanggal: tgl(1, 6), mulai: "19:00", selesai: "20:30", trainerId: orang.yoga, mapel: "Bahasa Inggris", catatan: "Try out" }]);
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: revisi }));
    assert.deepEqual(p.kelas.map((k) => k.status).sort(), ["BERUBAH", "SAMA", "SAMA", "SAMA", "SAMA", "SAMA"]);
    const r = ok(kirim({ sesi: revisi }));
    assert.deepEqual([r.tambah, r.ubah, r.hapus], [1, 2, 1]);
    assert.deepEqual(r.kabar.kelas, ["Nura Melati"]);
    assert.deepEqual([id(1), id(3)], lama, "pertemuan digeser di tempat, bukan dibuat ulang");
    const n = kotak("s-melati")[0];
    assert.match(n.judul, /^Perubahan jadwal .* — Nura Melati$/);
    const [atas, bawah] = n.pesan.split("\n\nJadwal lengkap:\n");
    assert.match(atas, /^• Berubah: Senin .* · 16:00–17:30 · Bahasa Inggris · Mr\. Yoga · 📍 .* \(semula 19:00–20:30/m);
    assert.match(atas, /^• Berubah: Rabu .* · Kimia · Ms\. Wahyuni · 📍 .* \(semula Matematika, Mr\. Asmar\)$/m);
    assert.match(atas, /^• Ditiadakan: Jumat .* · Kimia · Ms\. Wahyuni/m);
    assert.match(atas, /^• Baru: Sabtu .* · Bahasa Inggris · Mr\. Yoga · 📍 .* · Try out$/m);
    assert.equal(bawah.split("\n").filter((b) => b.startsWith("• ")).length, 6);
    assert.equal(kabar("s-mawar").length, 1);
  });

  it("pertemuan yang diubah atau dibatalkan admin tetap; bisa diminta mengikuti file", () => {
    const cari = (nama, pekan, hari) => tabel("Pertemuan").find((m) => m.kelasId === kelas[nama] && m.tanggal === tgl(pekan, hari));
    const a = cari("Nura Mawar", 0, 2);
    ok(g.call("admin.pertemuan.simpan", admin, { id: a.id, kelasId: a.kelasId, tanggal: a.tanggal, mulai: a.mulai, selesai: a.selesai, mapel: "Fisika", trainerId: orang.miswar, ruangId: a.ruangId, paksa: true }));
    const b = cari("Nura Mawar", 0, 4);
    ok(g.call("admin.pertemuan.status", admin, { id: b.id, aksi: "BATAL", alasan: "Libur" }));
    const c = ok(g.call("admin.pertemuan.simpan", admin, { kelasId: kelas["Nura Mawar"], tanggal: tgl(0, 7), mulai: "09:00", selesai: "10:30", mapel: "Matematika", trainerId: orang.asmar, ruangId: "AUTO" })).id;

    const mawar = sesi((s, nama) => (nama === "Nura Mawar" ? s : null));
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: mawar }));
    assert.equal(p.terkunci.length, 1);
    assert.match(p.terkunci[0], /Fisika · Mr\. Miswar .* → di file: .* Bahasa Inggris · Mr\. Yoga/);
    assert.equal(p.batal, 1);
    assert.equal(p.tahan.length, 1, "pertemuan manual hari Minggu dipertahankan");
    ok(kirim({ sesi: mawar, kabar: { siswa: false } }));
    assert.equal(cari("Nura Mawar", 0, 2).trainerId, orang.miswar);
    assert.equal(cari("Nura Mawar", 0, 4).status, "BATAL");
    assert.ok(tabel("Pertemuan").some((m) => m.id === c));
    assert.equal(kabar("s-mawar").length, 1, "tidak dikabari bila tidak diminta");

    ok(kirim({ sesi: mawar, timpa: true, kabar: { siswa: false } }));
    const d = cari("Nura Mawar", 0, 2);
    assert.deepEqual([d.id, d.trainerId, d.terkunci], [a.id, orang.yoga, false]);
    assert.equal(cari("Nura Mawar", 0, 4).status, "BATAL", "yang dibatalkan tidak hidup lagi");
  });

  it("pertemuan yang jamnya dipindahkan admin tetap satu pertemuan saat file diunggah lagi", () => {
    const hari = (nama, pekan, h) => tabel("Pertemuan").filter((m) => m.kelasId === kelas[nama] && m.tanggal === tgl(pekan, h));
    const [a] = hari("Nura Mawar", 1, 2);
    ok(g.call("admin.pertemuan.simpan", admin, { id: a.id, kelasId: a.kelasId, tanggal: a.tanggal, mulai: "17:00", selesai: "18:30", mapel: a.mapel, trainerId: a.trainerId, ruangId: a.ruangId, paksa: true }));
    const isi = sesi((s, nama) => (nama === "Nura Mawar" ? s : null));
    const i = isi.findIndex((s) => s.tanggal === tgl(1, 2));
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: isi }));
    assert.deepEqual([p.sesi[i].status, p.sesi[i].jam, p.jumlahKonflik], ["TERKUNCI", "17:00–18:30", 0], JSON.stringify(p.konflik));
    assert.match(p.terkunci[0], /17:00–18:30 .* → di file: .* 19:00–20:30/);
    ok(kirim({ sesi: isi, kabar: { siswa: false } }));
    assert.deepEqual(hari("Nura Mawar", 1, 2).map((m) => [m.id, m.mulai, m.terkunci]), [[a.id, "17:00", true]]);
    const q = ok(g.call("admin.unggahan.periksa", admin, { sesi: isi, timpa: true }));
    assert.deepEqual([q.sesi[i].status, q.sesi[i].jam, q.terkunci.length], ["UBAH", "", 0]);
    ok(kirim({ sesi: isi, timpa: true, kabar: { siswa: false } }));
    assert.deepEqual(hari("Nura Mawar", 1, 2).map((m) => [m.id, m.mulai, m.terkunci]), [[a.id, "19:00", false]]);
  });

  it("kirim ulang memakai isi jadwal terkini", () => {
    const u = ok(g.call("admin.unggahan", admin)).riwayat.find((y) => y.kelas.length === 1 && y.kelas[0] === "Nura Mawar");
    const r = ok(g.call("admin.unggahan.kirim", admin, { id: u.id, kabar: { tambahan: "Bawa modul baru." } }));
    assert.deepEqual([r.kelas, r.penerima], [["Nura Mawar"], 1]);
    const n = kotak("s-mawar")[0];
    assert.match(n.judul, /^Jadwal belajar /);
    assert.match(n.pesan, /\n\nBawa modul baru\.\n\n⏰ /);
    assert.match(n.pesan, /• Minggu .* · 09:00–10:30 · Matematika · Mr\. Asmar/, "pertemuan manual pada masa itu ikut disebut");
    assert.doesNotMatch(n.pesan, new RegExp("Kamis " + Number(tgl(0, 4).slice(8)) + "/"), "yang dibatalkan tidak disebut");
  });

  it("hapus unggahan: pertemuan & pemberitahuannya ditarik, siswa dikabari, pola mingguan berlaku lagi", () => {
    const u = ok(g.call("admin.unggahan", admin)).riwayat.find((y) => y.kelas.includes("Nura Melati") && y.sisa > 0);
    const r = ok(g.call("admin.unggahan.hapus", admin, { id: u.id, kabari: true }));
    assert.equal(r.dikabari, 5, "semua kelas yang jadwalnya kini milik unggahan ini, walaupun dikabari lewat unggahan sebelumnya");
    const melati = tabel("Pertemuan").filter((m) => m.kelasId === kelas["Nura Melati"] && m.tanggal >= senin && m.tanggal <= tgl(1, 7));
    assert.deepEqual(melati.map((m) => m.sumber), ["OTOMATIS", "OTOMATIS", "OTOMATIS", "OTOMATIS"]);
    const n = kotak("s-melati");
    assert.match(n[0].judul, /ditarik$/);
    assert.equal(n.some((y) => /^(Perubahan jadwal|Jadwal belajar)/.test(y.judul)), false);
    err(g.call("admin.unggahan.hapus", admin, { id: u.id }), /tidak ditemukan/);
  });
});

describe("Unggah jadwal: kelas baru, nama yang berbeda, pesan terjadwal, WhatsApp", () => {
  const x = siapkan({ tanpa: ["Nura Cempaka", "Nura Dahlia"] });
  const { g, t, admin, orang, kelas, tgl, sesi, kelasBaru, kotak, tabel, L } = x;

  it("kelas yang belum ada dibuat; nama trainer tanpa akun ditulis di catatan; pasangan nama diingat", () => {
    const isi = sesi((s, nama, w, h) => (nama === "Nura Anggrek" && w === 0 && h === 4 ? { ...s, trainerId: "", namaTrainer: "Ms. Tamu" } : s));
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: isi, kelasBaru }));
    assert.equal(tabel("Kelas").length, 4, "pratinjau belum membuat kelas");
    assert.deepEqual(p.kelas.filter((k) => k.baru).map((k) => [k.id, k.nama, k.siswa, k.jumlah]), [["baru:Nura Cempaka", "Nura Cempaka", 0, 6], ["baru:Nura Dahlia", "Nura Dahlia", 0, 6]]);
    const r = ok(g.call("admin.unggahan.simpan", admin, {
      sesi: isi, kelasBaru, namaLain: { trainer: { "ms lisa": orang.meylissa, "ms tamu": "-", asal: "tidak-ada" }, kelas: { cempaka: "baru:Nura Cempaka" }, mapel: { "b ing": "Bahasa Inggris" } },
    }));
    assert.deepEqual(r.kelasBaru, ["Nura Cempaka", "Nura Dahlia"]);
    const semua = tabel("Kelas");
    assert.equal(semua.length, 6);
    const cempaka = semua.find((k) => k.nama === "Nura Cempaka");
    assert.equal(tabel("Pertemuan").filter((m) => m.kelasId === cempaka.id).length, 6);
    assert.deepEqual(r.kelas.filter((k) => !k.siswa).map((k) => k.nama), ["Nura Cempaka", "Nura Dahlia"]);
    assert.equal(r.kabar.penerima, 4);
    assert.match(kotak("s-anggrek")[0].pesan, /• Kamis .* · 19:00–20:30 · 📍 .* · Trainer: Ms\. Tamu/);
    assert.deepEqual(ok(g.call("admin.unggahan", admin)).namaLain, { kelas: { cempaka: cempaka.id }, trainer: { "ms lisa": orang.meylissa, "ms tamu": "-" }, ruang: {}, mapel: { "b ing": "Bahasa Inggris" }, siswa: {} });
    // Nama kelas "baru" yang ternyata sudah ada memakai kelas itu, tidak membuat kembarannya.
    ok(g.call("admin.unggahan.simpan", admin, { sesi: isi, kelasBaru, kabar: { siswa: false } }));
    assert.equal(tabel("Kelas").length, 6);
  });

  it("pesan terjadwal baru terlihat siswa pada waktunya, dan pemicunya terpasang", () => {
    const besok = L.logicAddDays_(g.today(), 1) + "T07:00";
    const isi = sesi((s, nama, w) => (nama === "Nura Kenanga" ? { ...s, selesai: w ? "21:00" : s.selesai } : null));
    const sebelum = kotak("s-kenanga").length;
    const r = ok(g.call("admin.unggahan.simpan", admin, { sesi: isi, kabar: { waktu: besok } }));
    assert.ok(r.kabar.terjadwal);
    assert.equal(kotak("s-kenanga").length, sebelum);
    const [u] = ok(g.call("admin.unggahan", admin)).riwayat;
    assert.equal(u.kabar.terjadwal, true);
    // Dihapus sebelum terkirim: pesan terjadwalnya batal, dan jadwal yang sebelumnya sudah dilihat siswa dinyatakan ditarik.
    const h = ok(g.call("admin.unggahan.hapus", admin, { id: r.id, kabari: true }));
    assert.deepEqual([h.notifikasi, h.dikabari], [2, 1]);
    assert.deepEqual(kotak("s-kenanga").map((n) => /ditarik$/.test(n.judul)), [true]);
  });

  it("trainer menerima jadwal mengajarnya sendiri bila diminta", () => {
    const isi = sesi((s, nama) => (nama === "Nura Anggrek" || nama === "Nura Melati" ? s : null));
    const r = ok(g.call("admin.unggahan.simpan", admin, { sesi: isi, kabar: { siswa: false, trainer: true, kelasIds: [kelas["Nura Anggrek"], kelas["Nura Melati"]] } }));
    assert.equal(r.kabar.penerima, 0);
    assert.ok(r.kabar.trainer >= 6);
    const [n] = kotak("riana");
    assert.match(n.judul, /^Jadwal mengajar /);
    assert.match(n.pesan, /• Rabu .* · 19:00–20:30 · Nura Melati · Bahasa Inggris · 📍/);
    assert.match(n.pesan, /• Senin .* · 19:00–20:30 · Nura Anggrek · Bahasa Inggris · 📍/);
    assert.equal(n.pesan.split("\n").filter((b) => b.startsWith("• ")).length, 3);
  });

  it("grup WhatsApp: pesan diantrekan untuk kelas yang punya grup, sisanya disebutkan", () => {
    const isi = sesi((s, nama) => (nama === "Nura Anggrek" || nama === "Nura Melati" ? s : null));
    err(g.call("admin.unggahan.simpan", admin, { sesi: isi, kabar: { wa: true } }), /WhatsApp belum aktif/);
    L.dbReset_();
    L.waDalamKunci_(() => {
      L.pengaturanSimpan_({ waAktif: "TRUE" });
      L.dbUbah_("Kelas", kelas["Nura Anggrek"], { waGrup: "120363000000000001@g.us" });
    });
    L.dbReset_();
    const r = ok(g.call("admin.unggahan.simpan", admin, { sesi: isi, kabar: { wa: true, kelasIds: [kelas["Nura Anggrek"], kelas["Nura Melati"]] } }));
    assert.deepEqual([r.kabar.waIds.length, r.kabar.tanpaGrup], [1, ["Nura Melati"]]);
    const w = tabel("PesanWA").at(-1);
    assert.equal(w.tujuan, "120363000000000001@g.us");
    assert.match(w.pesan, /^📢 \*Jadwal belajar .* — Nura Anggrek\*\n\n📅 Pekan /);
  });

  it("bentrok trainer & kiriman yang tidak masuk akal ditolak atau ditandai dengan jelas", () => {
    const dua = ["Nura Anggrek", "Nura Melati"].map((n) => ({ kelasId: kelas[n], tanggal: tgl(4, 1), mulai: "19:00", selesai: "20:30", trainerId: orang.asmar }));
    const p = ok(g.call("admin.unggahan.periksa", admin, { sesi: dua }));
    assert.deepEqual(p.konflik.map((k) => k.jenis), ["TRAINER"]);
    assert.match(p.konflik[0].teks, /^Senin, .*: Mr\. Asmar mengajar Nura \S+ \(19:00–20:30\) dan Nura \S+ \(19:00–20:30\)$/);
    const satu = dua[0];
    const coba = (ubah) => g.call("admin.unggahan.simpan", admin, { sesi: [{ ...satu, ...ubah }] });
    err(g.call("admin.unggahan.simpan", admin, { sesi: [] }), /Belum ada pertemuan/);
    err(coba({ tanggal: "2020-01-06" }), /sudah lewat/);
    err(coba({ tanggal: "2026-02-30" }), /Tanggal .* tidak valid/);
    err(coba({ selesai: "18:00" }), /Jam selesai harus setelah/);
    err(coba({ kelasId: "Kxx" }), /Kelas tidak ditemukan \(pertemuan ke-1\)/);
    err(coba({ trainerId: "Uxx" }), /Trainer tidak ditemukan/);
    err(g.call("admin.unggahan.simpan", admin, { sesi: [satu, { ...satu, tanggal: L.logicAddDays_(satu.tanggal, 400) }] }), /terlalu panjang/);
    err(g.call("admin.unggahan.simpan", admin, { sesi: Array.from({ length: 1501 }, () => satu) }), /Paling banyak 1500/);
    const g2 = ok(g.call("admin.unggahan.periksa", admin, { sesi: [satu, satu] }));
    assert.deepEqual([g2.ganda, g2.tambah], [1, 1]);
  });
});

describe("Unggah jadwal: ruang bergiliran", () => {
  const x = siapkan();
  const { g, admin, kelas, senin, tgl, sesi, kotak, tabel, L } = x;
  const kirim = (isi) => g.call("admin.unggahan.simpan", admin, { sesi: sesi(), kabar: {}, ...isi });
  const periksa = (isi) => ok(g.call("admin.unggahan.periksa", admin, { sesi: sesi(), ...isi }));
  const ruang = () => Object.fromEntries(tabel("Ruang").map((r) => [r.nama, r]));
  const punya = (nama) => tabel("Pertemuan").filter((m) => m.kelasId === kelas[nama] && m.tanggal >= senin && m.tanggal <= tgl(1, 7)).sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));
  /** {kelas: {ruang: berapa kali}} */
  const pakai = () => Object.fromEntries(Object.keys(kelas).map((nama) => {
    const n = {};
    const r = Object.fromEntries(tabel("Ruang").map((y) => [y.id, y.nama]));
    punya(nama).forEach((m) => (n[r[m.ruangId]] = (n[r[m.ruangId]] || 0) + 1));
    return [nama, n];
  }));
  const rata = (n, utama = ["Ruang 1", "Ruang 4", "Teras Cafe"]) => {
    for (const [nama, y] of Object.entries(n)) {
      const l = utama.map((r) => y[r] || 0);
      assert.ok(Math.max(...l) - Math.min(...l) <= 1, nama + " " + JSON.stringify(y));
    }
  };

  it("tanpa keterangan di file: semua ruang aktif digilir merata, Ruang 2 hanya pada malam dengan empat kelas", () => {
    const p = periksa({});
    assert.deepEqual(p.ruang, [["Ruang 1", false], ["Ruang 4", false], ["Teras Cafe", false], ["Ruang 2", true]].map(([nama, cadangan]) => ({ nama, cadangan, baru: false })));
    assert.deepEqual([p.ruangDariFile, p.ruangUbah, p.ruangNonaktif, p.ruangTetap], [false, [], [], 0]);
    const cadangan = p.sesi.map((s, i) => [s.ruang, sesi()[i].tanggal]).filter((s) => s[0] === "Ruang 2").map((s) => s[1]);
    assert.deepEqual(cadangan.sort(), [tgl(0, 3), tgl(1, 3)], "dua Rabu dengan empat kelas");
    ok(kirim({}));
    const n = pakai();
    rata(n);
    assert.equal(Object.values(n).filter((y) => y["Ruang 2"]).length, 2, "dua kelas yang berbeda");
  });

  it("ruang yang sudah dikabarkan tetap; bila diminta, dibagi ulang dan siswa dikabari ruang barunya", () => {
    // Keadaan sesudah pembagian lama yang tidak merata: Melati selalu di Ruang 1, padahal sudah dikabarkan.
    const r = ruang();
    const satu = punya("Nura Melati").map((m) => m.id);
    L.dbReset_();
    L.waDalamKunci_(() => L.dbUbahBanyak_("Pertemuan", tabel("Pertemuan").filter((m) => m.tanggal <= tgl(1, 7)).map((m) => ({ id: m.id, ruangId: satu.includes(m.id) ? r["Ruang 1"].id : m.ruangId === r["Ruang 1"].id ? r["Ruang 2"].id : m.ruangId }))));
    L.dbReset_();
    const sebelum = tabel("Pertemuan").map((m) => m.ruangId);
    const p = periksa({});
    assert.equal(p.ruangTetap, 36);
    assert.ok(p.kelas.every((k) => k.status === "SAMA"));
    ok(kirim({}));
    assert.deepEqual(tabel("Pertemuan").map((m) => m.ruangId), sebelum);

    const q = periksa({ ruangUlang: true });
    assert.equal(q.ruangTetap, 0);
    assert.equal(q.kelas.find((k) => k.nama === "Nura Melati").status, "BERUBAH");
    // Yang dikunci admin tidak ikut pindah.
    const [kunci] = punya("Nura Mawar");
    const semula = kunci.ruangId;
    ok(g.call("admin.pertemuan.simpan", admin, { id: kunci.id, kelasId: kunci.kelasId, tanggal: kunci.tanggal, mulai: kunci.mulai, selesai: kunci.selesai, mapel: kunci.mapel, trainerId: kunci.trainerId, ruangId: semula, paksa: true }));
    ok(kirim({ ruangUlang: true }));
    const n = pakai();
    rata(n);
    assert.equal(tabel("Pertemuan").find((m) => m.id === kunci.id).ruangId, semula);
    assert.deepEqual(punya("Nura Melati").map((m) => m.id), satu, "pertemuannya tetap yang sama");
    const [k] = kotak("s-melati");
    assert.match(k.judul, /^Perubahan jadwal /);
    assert.match(k.pesan, /^• Berubah: Rabu .* · 📍 (Ruang 4|Teras Cafe|Ruang 2) \(semula Ruang 1\)$/m);
    assert.equal(ok(g.call("admin.pertemuan", admin, { dari: senin, sampai: tgl(1, 7) })).jumlahKonflik, 0);
  });

  it("ruang prioritas dan cadangan mengikuti file: ruang baru dibuat, perannya disimpan, ruang lain tidak dipakai", () => {
    const r = ruang();
    const lama = tabel("Ruang").length;
    ok(g.call("admin.ruang.simpan", admin, { id: r["Teras Cafe"].id, nama: "Teras Cafe", urutan: 3, aktif: false }));
    const isi = {
      ruangUlang: true,
      ruang: { utama: ["baru:aula", r["Ruang 4"].id, r["Teras Cafe"].id, r["Ruang 2"].id, "tidak-ada"], cadangan: [r["Ruang 1"].id, r["Ruang 4"].id] },
      ruangBaru: [{ id: "baru:aula", nama: "Aula  Lantai 2" }],
    };
    const p = periksa(isi);
    assert.deepEqual(p.ruang, [
      { nama: "Aula Lantai 2", cadangan: false, baru: true }, { nama: "Ruang 4", cadangan: false, baru: false }, { nama: "Ruang 2", cadangan: false, baru: false }, { nama: "Ruang 1", cadangan: true, baru: false },
    ]);
    assert.equal(p.ruangDariFile, true);
    assert.deepEqual(p.ruangUbah, [{ nama: "Ruang 2", cadangan: false }, { nama: "Ruang 1", cadangan: true }]);
    assert.deepEqual(p.ruangNonaktif, ["Teras Cafe"]);
    assert.equal(tabel("Ruang").length, lama, "pratinjau belum membuat ruang");
    const h = ok(kirim({ ...isi, namaLain: { ruang: { aula: "baru:aula" } } }));
    assert.deepEqual(h.ruangBaru, ["Aula Lantai 2"]);
    const kini = ruang();
    assert.deepEqual(["Aula Lantai 2", "Ruang 4", "Ruang 2", "Ruang 1"].map((nama) => [kini[nama].aktif, kini[nama].cadangan]), [[true, false], [true, false], [true, false], [true, true]]);
    assert.equal(kini["Aula Lantai 2"].urutan, 5);
    assert.equal(ok(g.call("admin.unggahan", admin)).namaLain.ruang.aula, kini["Aula Lantai 2"].id);
    const n = pakai();
    assert.ok(Object.values(n).every((y) => !y["Teras Cafe"]));
    // Mengunggah lagi dengan nama ruang yang kini sudah ada tidak membuat kembarannya.
    ok(kirim(isi));
    assert.equal(tabel("Ruang").length, lama + 1);
    // Beberapa ruang baru sekaligus (dikirim menurut abjad): urutannya tetap mengikuti prioritas di file.
    const urut = { ruangUlang: true, ruang: { utama: ["baru:z", "baru:m"], cadangan: ["baru:a"] }, ruangBaru: ["a", "m", "z"].map((y) => ({ id: "baru:" + y, nama: "Ruang " + y.toUpperCase() })) };
    assert.deepEqual(periksa(urut).ruang.map((y) => y.nama), ["Ruang Z", "Ruang M", "Ruang A"]);
    assert.deepEqual(ok(kirim(urut)).ruangBaru, ["Ruang Z", "Ruang M", "Ruang A"]);
    assert.deepEqual(["Ruang Z", "Ruang M", "Ruang A"].map((nama) => [ruang()[nama].urutan, ruang()[nama].cadangan]), [[6, false], [7, false], [8, true]]);
  });
});

describe("Unggah jadwal: siswa dari file yang sama", () => {
  const x = siapkan({ tanpa: ["Nura Dahlia"] });
  const { g, t, admin, orang, kelas, senin, tgl, sesi, kelasBaru, kotak, tabel, L } = x;
  const K = (nama) => kelas["Nura " + nama];
  const siswaLms = () => Object.fromEntries(tabel("Pengguna").filter((u) => u.peran === "SISWA").map((u) => [u.username, u]));
  const awal = siswaLms();
  const daftar = [
    { id: awal["s-melati"].id, kelas: [K("Melati")] }, // sudah di kelasnya
    { id: awal["s-mawar"].id, kelas: [K("Kenanga")], lepas: [K("Mawar")] }, // pindah kelas
    { nama: "Rizky  Pratama Putra", kelas: [K("Melati")] },
    { nama: "Rizky Pratama", kelas: [K("Mawar"), K("Anggrek")] }, // username bentrok dengan yang di atas, dan ikut dua kelas
    { nama: "M. Nur A’yun", kelas: ["baru:Nura Dahlia"] },
    { nama: "Li", kelas: ["baru:Nura Dahlia"] },
    { nama: "Dewi Lestari", username: "DEWI.L", sandi: "rahasia1", kelas: ["baru:Nura Flamboyan"] }, // kelasnya belum punya jadwal
  ];
  const isi = { sesi: sesi(), kelasBaru: [...kelasBaru, { id: "baru:Nura Flamboyan", nama: "Nura Flamboyan" }], siswa: daftar };
  let hasil;

  it("halaman unggah menerima daftar siswa untuk dicocokkan", () => {
    const d = ok(g.call("admin.unggahan", admin));
    assert.deepEqual(d.siswa.find((s) => s.username === "s-melati"), { id: awal["s-melati"].id, nama: "Siswa Nura Melati", username: "s-melati", kelas: [K("Melati")], aktif: true });
    assert.ok(d.siswa.every((s) => !/^(admin|asmar)$/.test(s.username)));
    assert.deepEqual(d.ruang.map((r) => r.cadangan), [false, false, false, true]);
  });

  it("pratinjau menghitung siswa barunya tanpa menulis apa pun", () => {
    const sebelum = tabel("Pengguna");
    const p = ok(g.call("admin.unggahan.periksa", admin, isi));
    assert.deepEqual(tabel("Pengguna"), sebelum);
    assert.deepEqual(p.siswa, { baru: 5, pindah: 1, masuk: 0, lepas: 0, tetap: 1, aktif: 0 });
    const n = Object.fromEntries(p.kelas.map((k) => [k.nama, [k.siswa, k.masuk.length]]));
    assert.deepEqual(n, { "Nura Anggrek": [2, 1], "Nura Cempaka": [1, 0], "Nura Dahlia": [2, 2], "Nura Kenanga": [2, 1], "Nura Mawar": [1, 1], "Nura Melati": [2, 1] });
    assert.equal(new Set(p.kelas.flatMap((k) => k.anggota)).size, 9, "yang ikut dua kelas dihitung satu orang");
  });

  it("satu simpanan: akun dibuat, siswa pindah kelas, kelas yang belum ada dibuat", () => {
    hasil = ok(g.call("admin.unggahan.simpan", admin, { ...isi, kunciKirim: "satu", kabar: {} }));
    assert.deepEqual(hasil.siswa, { baru: 5, pindah: 1, masuk: 0, lepas: 0, tetap: 1, aktif: 0 });
    assert.deepEqual(hasil.kelasBaru, ["Nura Dahlia", "Nura Flamboyan"]);
    assert.deepEqual(hasil.akun.map((a) => [a.nama, a.kelas, a.username]), [
      ["Rizky Pratama", "Nura Mawar, Nura Anggrek", "rizky.pratama2"], ["Rizky Pratama Putra", "Nura Melati", "rizky.pratama"],
      ["Li", "Nura Dahlia", "siswa.li"], ["M. Nur A’yun", "Nura Dahlia", "nur.ayun"], ["Dewi Lestari", "Nura Flamboyan", "dewi.l"],
    ].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])));
    assert.equal(hasil.akun.find((a) => a.username === "dewi.l").sandi, "rahasia1");
    assert.ok(hasil.akun.every((a) => a.sandi.length === 8));
    const s = siswaLms();
    const nama = Object.fromEntries(tabel("Kelas").map((k) => [k.id, k.nama]));
    assert.deepEqual(s["s-mawar"].kelasIds.map((id) => nama[id]), ["Nura Kenanga"]);
    assert.deepEqual(s["dewi.l"].kelasIds.map((id) => nama[id]), ["Nura Flamboyan"]);
    assert.ok(hasil.akun.every((a) => s[a.username].aktif && s[a.username].wajibGantiSandi && !("baru" in s[a.username])));
    assert.equal(tabel("UnggahanJadwal").at(-1).cakupan[s["dewi.l"].kelasIds[0]], undefined, "kelas tanpa jadwal tidak ikut dicakup file");
    const log = tabel("Log").at(-1);
    assert.match(log.detail, /"baru":5/);
    assert.doesNotMatch(JSON.stringify(tabel("Log")), new RegExp(hasil.akun.map((a) => a.sandi).join("|")), "kata sandi tidak masuk catatan");
  });

  it("siswa baru dapat masuk dengan akunnya, dan jadwalnya sudah menunggu sebagai pesan baru", () => {
    for (const a of hasil.akun) {
      const r = ok(g.call("auth.login", null, { username: a.username, sandi: a.sandi }));
      assert.equal(r.user.wajibGantiSandi, true);
      ok(g.call("auth.gantiSandi", r.token, { sandiLama: a.sandi, sandiBaru: "siswa123", konfirmasi: "siswa123" }));
      t[a.username] = ok(g.call("auth.login", null, { username: a.username, sandi: "siswa123" })).token;
    }
    const n = ok(g.call("notif.daftar", t["rizky.pratama2"]));
    assert.equal(n.baru, 2);
    assert.deepEqual(n.item.map((i) => i.untuk).sort(), ["Nura Anggrek", "Nura Mawar"]);
    assert.equal(ok(g.call("siswa.jadwal", t["rizky.pratama2"], { dari: senin, sampai: tgl(1, 7) })).length, 12);
    assert.equal(ok(g.call("notif.daftar", t["dewi.l"])).item.length, 0);
    assert.deepEqual(kotak("s-mawar").map((i) => i.untuk), ["Nura Kenanga"], "yang pindah menerima jadwal kelas barunya saja");
  });

  it("permintaan yang sama terkirim dua kali: tidak ada akun ganda, daftar akunnya dikirim lagi", () => {
    const n = tabel("Pengguna").length;
    const r = ok(g.call("admin.unggahan.simpan", admin, { ...isi, kunciKirim: "satu", kabar: {} }));
    assert.equal(r.sudah, true);
    assert.deepEqual(r.akun, hasil.akun);
    assert.equal(tabel("Pengguna").length, n);
    // Diunggah lagi dari perangkat lain yang belum memuat daftar siswa terbaru: nama yang sama di kelas yang sama = orang yang sama.
    const q = ok(g.call("admin.unggahan.simpan", admin, { ...isi, kunciKirim: "dua", kabar: {} }));
    assert.deepEqual([q.akun, q.siswa.baru, q.siswa.tetap, q.kabar.penerima, q.kabar.susulan], [[], 0, 7, 0, 0]);
    assert.equal(tabel("Pengguna").length, n);
  });

  it("siswa yang baru masuk ke kelas yang jadwalnya tidak berubah tetap menerima jadwal kelasnya; yang lain tidak dikabari ulang", () => {
    const s = siswaLms();
    ok(g.call("admin.pengguna.hapus", admin, { id: s["s-cempaka"].id })); // dinonaktifkan
    const lama = kotak("s-anggrek").length;
    const siswa = [{ id: s["s-cempaka"].id, kelas: [K("Cempaka")] }, { nama: "Bagus Satria", kelas: [K("Anggrek")] }, { id: s["s-kenanga"].id, kelas: [], lepas: [K("Kenanga")] }];
    const p = ok(g.call("admin.unggahan.periksa", admin, { ...isi, siswa }));
    assert.deepEqual(p.siswa, { baru: 1, pindah: 0, masuk: 1, lepas: 1, tetap: 0, aktif: 1 });
    assert.ok(p.kelas.every((k) => k.status === "SAMA"));
    const r = ok(g.call("admin.unggahan.simpan", admin, { ...isi, siswa, kabar: {} }));
    assert.deepEqual([r.kabar.penerima, r.kabar.susulan, r.kabar.kelas], [0, 2, []]);
    assert.equal(kotak("s-anggrek").length, lama);
    t["s-cempaka"] = ok(g.call("auth.login", null, { username: "s-cempaka", sandi: "siswa123" })).token;
    assert.match(kotak("s-cempaka")[0].judul, /^Jadwal belajar .* — Nura Cempaka$/);
    const [b] = r.akun;
    const masuk = ok(g.call("auth.login", null, { username: b.username, sandi: b.sandi })).token;
    ok(g.call("auth.gantiSandi", masuk, { sandiLama: b.sandi, sandiBaru: "siswa123", konfirmasi: "siswa123" }));
    t.bagus = ok(g.call("auth.login", null, { username: b.username, sandi: "siswa123" })).token;
    assert.match(kotak("bagus")[0].judul, /— Nura Anggrek$/);
    assert.deepEqual(siswaLms()["s-kenanga"].kelasIds, []);
    assert.equal(siswaLms()["s-kenanga"].aktif, true, "hanya dikeluarkan dari kelas, akunnya tetap ada");
  });

  it("pasangan nama siswa diingat menurut kelasnya", () => {
    const s = siswaLms();
    ok(g.call("admin.unggahan.simpan", admin, {
      ...isi, siswa: [], kabar: { siswa: false }, kelasBaru: [...kelasBaru, { id: "baru:Nura Gladiol", nama: "Nura Gladiol" }],
      namaLain: { siswa: { [K("Melati") + "|rizky"]: s["rizky.pratama"].id, "baru:Nura Dahlia|ayun": s["nur.ayun"].id, [K("Melati") + "|asal"]: "tidak-ada" } },
    }));
    const dahlia = tabel("Kelas").find((k) => k.nama === "Nura Dahlia").id;
    assert.deepEqual(ok(g.call("admin.unggahan", admin)).namaLain.siswa, { [K("Melati") + "|rizky"]: s["rizky.pratama"].id, [dahlia + "|ayun"]: s["nur.ayun"].id });
    assert.ok(!tabel("Kelas").some((k) => k.nama === "Nura Gladiol"), "kelas yang tidak dipakai jadwal maupun siswa tidak dibuat");
  });

  it("daftar siswa yang keliru ditolak seluruhnya dengan keterangan yang jelas", () => {
    const n = [tabel("Pengguna").length, tabel("Pertemuan").length, tabel("UnggahanJadwal").length];
    const coba = (siswa, pola) => err(g.call("admin.unggahan.simpan", admin, { ...isi, siswa: [].concat(siswa) }), pola);
    coba({ nama: "Budi", username: "asmar", kelas: [K("Melati")] }, /^Username "asmar" untuk Budi sudah dipakai Mr\. Asmar\. Ganti username itu di file\.$/);
    coba({ nama: "Budi", username: "a b", kelas: [K("Melati")] }, /Username/);
    coba({ nama: "", kelas: [K("Melati")] }, /Nama siswa \(siswa ke-1\) wajib diisi/);
    coba({ nama: "Budi", sandi: "123", kelas: [K("Melati")] }, /[Kk]ata sandi.* \(Budi\)\.$/);
    coba([{ nama: "Budi", kelas: [K("Melati")] }, { nama: "Ani", kelas: ["Kxx"] }], /Kelas tidak ditemukan \(siswa ke-2\)/);
    coba({ id: orang.asmar, kelas: [K("Melati")] }, /Siswa tidak ditemukan/);
    coba(Array.from({ length: 1001 }, (_, i) => ({ nama: "Siswa " + i, kelas: [K("Melati")] })), /Paling banyak 1000 siswa/);
    assert.deepEqual([tabel("Pengguna").length, tabel("Pertemuan").length, tabel("UnggahanJadwal").length], n);
  });

  it("kata sandi awal yang dihitung dengan cara cepat sama persis dengan cara biasa", () => {
    for (const sandi of ["rahasia1", "a b!~\"'", "x".repeat(100)]) assert.equal(L.hashSandiCepat_(sandi, "garam-" + sandi.length), L.hashSandi_(sandi, "garam-" + sandi.length));
    const s = L.unggahSandiSiswa_({ siswa: [{ nama: "A" }, { id: "U1" }, { nama: "B", sandi: "kédua-π-sandi" }, { nama: "C" }] });
    assert.deepEqual(Object.keys(s), ["0", "2", "3"]);
    for (const u of Object.values(s)) assert.equal(u.hashSandi, L.hashSandi_(u.sandi, u.garam));
    assert.equal(s[2].sandi, "kédua-π-sandi");
  });
});

describe("Unggah jadwal di tengah pekan", () => {
  const { g, L, kelas, senin, tgl, sesi } = siapkan();
  /** Rencana seolah-olah diunggah hari Kamis pekan pertama pukul 18.00. */
  const rencana = (ubah, sebelum) => {
    L.dbReset_();
    return L.waDalamKunci_(() => {
      if (sebelum) sebelum();
      const k = L.unggahBaca_({ sesi: sesi(ubah) });
      const r = L.unggahRencana_(k, "J1", false, L.waMs_(tgl(0, 4), "18:00"));
      return JSON.parse(JSON.stringify({ ...r, status: r.hasil.map((h) => h.status) }));
    });
  };
  const melati = (s, nama) => (nama === "Nura Melati" ? s : null);

  it("yang sudah lewat dicatat sebagai selesai tanpa dikabarkan; yang akan datang dikabarkan", () => {
    const r = rencana(melati);
    assert.equal(r.tambah.length, 6);
    assert.deepEqual(r.tambah.map((m) => m.status), ["SELESAI", "SELESAI", "TERJADWAL", "TERJADWAL", "TERJADWAL", "TERJADWAL"]);
    assert.equal(r.lewat, 2);
    assert.equal(r.depan.length, 4);
    assert.equal(r.perubahan[kelas["Nura Melati"]].length, 4);
  });

  it("pertemuan yang sudah berlangsung tidak diubah, dihapus, atau digandakan", () => {
    const lama = { slotId: "S1", kelasId: kelas["Nura Melati"], mulai: "18:30", selesai: "20:00", mapel: "Kimia", trainerId: "", ruangId: "", status: "SELESAI", sumber: "OTOMATIS", terkunci: false, jenis: "" };
    const r = rencana(melati, () => L.dbTambahBanyak_("Pertemuan", [{ ...lama, id: "T-senin", tanggal: senin }, { ...lama, id: "T-kamis", tanggal: tgl(0, 4), status: "TERJADWAL" }]));
    assert.deepEqual(r.status, ["LEWAT", "BARU", "BARU", "BARU", "BARU", "BARU"], "Senin sudah ada pertemuan yang bertumpuk jamnya");
    assert.deepEqual(r.hapus.map((m) => m.id), ["T-kamis"], "Kamis malam belum berlangsung dan tidak ada di file");
    assert.ok(r.akhir.some((m) => m.id === "T-senin" && m.mapel === "Kimia"));
    g.ctx.dbReset_();
  });
});

describe("Unggah jadwal: logika", () => {
  const { L } = siapkan({ tanpa: Object.keys(CONTOH) });
  it("mapel trainer menurut pengampu dan jenjang", () => {
    const d = [{ mapel: "Bahasa Inggris", jenjang: "X", trainerId: "y" }, { mapel: "Bahasa Inggris", jenjang: "XI", trainerId: "y" }, { mapel: "Kimia", jenjang: "", trainerId: "w" }, { mapel: "Biologi", jenjang: "XII", trainerId: "w" }];
    assert.equal(L.logicMapelTrainer_(d, "y", "Kelas X"), "Bahasa Inggris");
    assert.equal(L.logicMapelTrainer_(d, "y", ""), "Bahasa Inggris");
    assert.equal(L.logicMapelTrainer_(d, "y", "XII"), "Bahasa Inggris", "jenjang lain: satu-satunya mapelnya");
    assert.equal(L.logicMapelTrainer_(d, "w", "XII"), "Biologi");
    assert.equal(L.logicMapelTrainer_(d, "w", "X"), "Kimia");
    assert.equal(L.logicMapelTrainer_([{ mapel: "Kimia", trainerId: "w" }, { mapel: "Fisika", trainerId: "w" }], "w", "X"), "", "dua kemungkinan: tidak ditebak");
    assert.equal(L.logicMapelTrainer_(d, "", "X"), "");
  });

  it("rentang tanggal & pola yang dilewati selama masa file", () => {
    assert.equal(L.logicRentangTanggal_("2026-08-10", "2026-08-23"), "10–23 Agustus 2026");
    assert.equal(L.logicRentangTanggal_("2026-09-28", "2026-10-11"), "28 September – 11 Oktober 2026");
    assert.equal(L.logicRentangTanggal_("2026-12-28", "2027-01-10"), "28 Desember 2026 – 10 Januari 2027");
    assert.equal(L.logicRentangTanggal_("2026-08-10", "2026-08-10"), "10 Agustus 2026");
    const dasar = { slots: [{ id: "S", kelasId: "A", hari: 1, mulai: "19:00", selesai: "20:30" }, { id: "T", kelasId: "B", hari: 1, mulai: "19:00", selesai: "20:30" }], classes: [{ id: "A", nama: "A" }, { id: "B", nama: "B" }], rooms: [{ id: "r", nama: "R" }, { id: "s", nama: "S" }], startDate: "2026-08-10", endDate: "2026-08-23", covered: { A: [["2026-08-10", "2026-08-16"]] } };
    const r = L.logicPlanSchedule_({ ...dasar, existing: [{ id: "M", slotId: "S", kelasId: "A", tanggal: "2026-08-10", mulai: "19:00", selesai: "20:30", sumber: "OTOMATIS", status: "TERJADWAL" }] });
    assert.deepEqual([...r.create].map((m) => m.kelasId + m.tanggal), ["B2026-08-10", "A2026-08-17", "B2026-08-17"]);
    assert.deepEqual([...r.remove].map((m) => m.id), ["M"]);
  });

  it("jadwal yang sangat panjang tetap muat dalam satu pemberitahuan", () => {
    const list = Array.from({ length: 90 }, (_, i) => ({ kelasId: "A", tanggal: L.logicAddDays_("2026-08-10", i), mulai: "19:00", selesai: "20:30", mapel: "Bahasa Indonesia", trainerId: "m", ruangId: "" }));
    const peta = { kelas: { A: { nama: "Nura" } }, ruang: {}, pengguna: { m: { nama: "Ms. Meylissa" } } };
    L.dbReset_();
    const { pesan } = L.unggahPesan_({ kelas: { nama: "Nura" }, status: "BARU", dari: "2026-08-10", sampai: "2026-11-08", daftar: list, perubahan: [] }, peta, "");
    assert.ok(pesan.length <= 2000, String(pesan.length));
    const n = pesan.split("\n").filter((b) => b.startsWith("• ")).length;
    assert.match(pesan, new RegExp(`… dan ${90 - n} pertemuan berikutnya, lihat menu Jadwal\\.\\n\\n⏰ `));
  });
});
