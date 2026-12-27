/**
 * Kecepatan server: pembacaan gabungan ("banyak"), data yang ikut terkirim sesudah menyimpan (`lalu`), dan salinan tabel
 * di CacheService — yang harus cepat tanpa pernah menampilkan data lama.
 */
import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const g = createGas();
let demo;
const T = {};
const ok = (r, ket = "") => {
  assert.equal(r.ok, true, ket + " → " + (r.error || ""));
  return r.data;
};
const masuk = (u, p) => {
  const r = ok(g.call("auth.login", null, { username: u, sandi: p }), "login " + u);
  if (!r.user.wajibGantiSandi) return r.token;
  ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
  return masuk(u, "belajar123");
};
/** Isi objek dari dalam mesin Apps Script tiruan sebagai objek biasa (agar deepEqual membandingkan isinya saja). */
const polos = (x) => JSON.parse(JSON.stringify(x));

/** Semua aksi yang boleh digabung, per peran, dengan payload seperti yang dikirim halaman. */
function aksiBaca() {
  const hari = g.today();
  const { kA } = demo.kelas;
  const umum = [["app.info"], ["auth.saya"], ["kelas.daftar"], ["notif.ringkas"], ["notif.daftar"]];
  const { kuis, ujian, jawaban, pertemuan } = demo.contoh;
  const staf = [
    ["trainer.beranda"], ["trainer.kelas"], ["trainer.materi"], ["trainer.evaluasi"], ["trainer.jadwal", { dari: hari, sampai: hari }],
    ["trainer.rekap", { kelasId: kA }], ["notif.opsi"], ["notif.terkirim"],
    ["trainer.jawaban.detail", { id: jawaban }], ["trainer.evaluasi.detail", { id: ujian }], ["trainer.evaluasi.hasil", { id: ujian }],
    ["trainer.cbt.pantau", { id: ujian }], ["trainer.presensi", { pertemuanId: pertemuan }], ["notif.templatJadwal", { kelasId: kA, tanggal: hari }],
  ];
  return {
    SISWA: [...umum, ["siswa.beranda"], ["siswa.materi"], ["siswa.evaluasi"], ["siswa.nilai"], ["siswa.jadwal"], ["siswa.pts"], ["siswa.evaluasi.detail", { id: kuis, perangkat: "hp-1" }]],
    TRAINER: [...umum, ...staf],
    ADMIN: [
      ...umum, ...staf, ["notif.pengingat"], ["admin.beranda"], ["admin.pengguna", { peran: "SISWA" }], ["admin.kelas"], ["admin.ruang"], ["admin.pengampu"],
      ["admin.pts"], ["admin.pola"], ["admin.pertemuan", { dari: hari, sampai: hari }], ["admin.unggahan"], ["admin.pengaturan"], ["admin.log", { batas: 50 }], ["admin.wa"],
    ],
  };
}
/** Jam server ikut di beberapa jawaban; bagian itu tidak dibandingkan. */
const tanpaJam = (r) => {
  if (!r.data || typeof r.data !== "object") return r;
  const data = { ...r.data };
  for (const k of ["sekarang", "jam"]) if (k in data) data[k] = "";
  return { ...r, data };
};
const potong = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

before(() => {
  demo = seedDemo(g);
  T.SISWA = masuk("ahmad", "siswa123");
  T.TRAINER = masuk("rina", "trainer123");
  T.ADMIN = masuk("admin", "admin123");
  // Ujian CBT di kelas lain dengan satu jawaban terkumpul & satu yang sedang dikerjakan.
  const buat = ok(g.call("trainer.evaluasi.simpan", T.TRAINER, {
    kelasId: demo.kelas.kU, mapel: "Penalaran", judul: "Try Out", tipe: "KUIS", cbt: true, terbit: true, durasiMenit: 60,
    soal: [{ tipe: "PG", pertanyaan: "1 + 1 = …", opsi: ["1", "2"], kunci: 1, bobot: 1 }, { tipe: "ESAI", pertanyaan: "Jelaskan.", bobot: 2 }],
  }));
  const rizky = masuk("rizky", "siswa123");
  const fajar = masuk("fajar", "siswa123");
  for (const token of [rizky, fajar]) ok(g.call("siswa.evaluasi.mulai", token, { id: buat.id, perangkat: "hp" }), "mulai ujian");
  ok(g.call("siswa.evaluasi.kirim", rizky, { id: buat.id, jawaban: {}, perangkat: "hp" }), "kumpulkan ujian");
  const pekanDepan = g.ctx.logicAddDays_(g.today(), 7);
  ok(g.call("admin.unggahan.simpan", T.ADMIN, { namaFile: "Jadwal.xlsx", sesi: [{ kelasId: demo.kelas.kA, tanggal: pekanDepan, mulai: "19:00", selesai: "20:30" }] }), "unggah jadwal");
  demo.contoh = {
    ujian: buat.id,
    kuis: ok(g.call("trainer.evaluasi", T.TRAINER, {})).find((e) => e.judul === "Kuis Eksponen").id,
    jawaban: ok(g.call("trainer.evaluasi.hasil", T.TRAINER, { id: buat.id })).baris.find((x) => x.dikumpulkan).jawabanId,
    pertemuan: ok(g.call("trainer.jadwal", T.TRAINER, { dari: g.today(), sampai: g.today() }))[0].id,
  };
});

describe("Pembacaan gabungan", () => {
  it("semua aksi bertanda paket teruji, hanya membaca, dan hasilnya sama persis dengan satu per satu", () => {
    const rute = g.ctx.daftarRute_();
    const bertanda = Object.keys(rute).filter((a) => rute[a].paket).sort();
    const teruji = [...new Set(Object.values(aksiBaca()).flat().map(([a]) => a))].sort();
    assert.deepEqual(teruji, bertanda, "setiap aksi yang boleh digabung harus ada di tes ini");
    for (const a of bertanda) assert.equal(!!rute[a].tulis, false, a);
    for (const [peran, daftar] of Object.entries(aksiBaca())) {
      const satu = daftar.map(([a, p]) => tanpaJam(g.call(a, T[peran], p)));
      g.stats.writes = 0;
      const gabung = potong(daftar, g.ctx.MAKS_PAKET).flatMap((d) => g.banyak(T[peran], d)).map(tanpaJam);
      assert.equal(g.stats.writes, 0, peran + ": tidak menulis apa pun ke Sheets");
      daftar.forEach(([a], i) => {
        assert.equal(satu[i].ok, true, `${peran} ${a}: ${satu[i].error}`);
        assert.deepEqual(gabung[i], satu[i], `${peran} ${a}`);
      });
    }
  });

  it("hak akses, sesi, dan ganti sandi tetap diperiksa per aksi; satu yang gagal tidak menggagalkan yang lain", () => {
    const [info, admin, materi, asing] = g.banyak(T.SISWA, [["app.info"], ["admin.pengguna", {}], ["siswa.materi"], ["tidak.ada"]]);
    assert.equal(info.data.nama, "Nura Education");
    assert.match(admin.error, /tidak memiliki akses/);
    assert.equal(materi.data.length, 3);
    assert.equal(asing.kode, "PAKET");

    // Aksi yang menulis, mengirim, atau berat tidak dapat diselipkan ke dalam gabungan.
    const terlarang = ["auth.login", "auth.logout", "profil.simpan", "notif.kirim", "notif.pengingat.jalankan", "push.uji", "file.unggah", "admin.wa.kirim", "admin.pengguna.hapus", "siswa.cbt.simpan", "siswa.evaluasi.mulai", "banyak", "constructor", ""];
    for (const r of g.banyak(T.ADMIN, terlarang.map((a) => [a]))) assert.deepEqual(r, { ok: false, kode: "PAKET", error: "Aksi ini tidak dapat digabung." });

    for (const token of ["", "x".repeat(64), "y".repeat(400), null, 7]) {
      const [a, b] = g.banyak(token, [["app.info"], ["auth.saya"]]);
      assert.equal(a.ok, true, "app.info tidak butuh login");
      assert.equal(b.kode, "AUTH");
    }
    for (const payload of [{}, { daftar: [] }, { daftar: "x" }, { daftar: Array(g.ctx.MAKS_PAKET + 1).fill({ action: "app.info" }) }]) {
      const r = g.call("banyak", T.SISWA, payload);
      assert.deepEqual(r, { ok: false, error: "Permintaan gabungan tidak valid." });
    }
    // Isi daftar yang rusak tidak melempar galat.
    const rusak = g.call("banyak", T.SISWA, { daftar: [null, 5, "x", { action: "siswa.materi", payload: "bukan objek" }] });
    assert.deepEqual(rusak.data.hasil.map((x) => x.kode || x.ok), ["PAKET", "PAKET", "PAKET", true]);
  });

  it("beranda sesuai peran; akun yang wajib ganti sandi hanya mendapat data akunnya", () => {
    for (const [peran, aksi] of [["SISWA", "siswa.beranda"], ["TRAINER", "trainer.beranda"], ["ADMIN", "admin.beranda"]]) {
      const [r] = g.banyak(T[peran], [["beranda"]]);
      assert.equal(r.action, aksi);
      assert.deepEqual(r.data, g.call(aksi, T[peran], {}).data);
    }
    assert.equal(g.banyak("", [["beranda"]])[0].kode, "AUTH");
    ok(g.call("admin.pengguna.simpan", T.ADMIN, { peran: "SISWA", nama: "Baru Sekali", username: "baru.sekali", sandi: "awal123", kelasIds: [demo.kelas.kA] }));
    const r = g.call("auth.login", null, { username: "baru.sekali", sandi: "awal123" }, [{ action: "beranda" }, { action: "auth.saya" }]);
    assert.equal(ok(r).user.wajibGantiSandi, true);
    assert.deepEqual(r.lalu.map((x) => x.kode || x.ok), ["GANTI_SANDI", true]);
  });
});

describe("Data yang ikut terkirim sesudah menyimpan (lalu)", () => {
  it("login langsung membawa isi beranda dan jumlah notifikasi", () => {
    const r = g.call("auth.login", null, { username: "ahmad", sandi: "siswa123" }, [{ action: "beranda" }, { action: "notif.ringkas" }, { action: "app.info" }]);
    assert.equal(ok(r).token.length, 64);
    assert.equal(r.lalu[0].action, "siswa.beranda");
    assert.deepEqual(r.lalu[0].data, g.call("siswa.beranda", r.data.token, {}).data);
    assert.equal(r.lalu[1].ok, true);
    assert.equal(r.lalu[2].data.versi, g.ctx.APP.VERSI);
    const gagal = g.call("auth.login", null, { username: "ahmad", sandi: "salah" }, [{ action: "beranda" }]);
    assert.equal(gagal.ok, false);
    assert.equal("lalu" in gagal, false, "login gagal: tidak ada data yang ikut");
  });

  it("simpan, ubah, dan hapus: daftarnya langsung yang terbaru, sama dengan yang dibaca permintaan berikutnya", () => {
    const daftar = [{ action: "trainer.materi" }, { action: "kelas.daftar" }];
    const judul = () => g.call("trainer.materi", T.TRAINER, {}).data.map((m) => m.judul);
    const buat = g.call("trainer.materi.simpan", T.TRAINER, { kelasId: demo.kelas.kA, mapel: "Kimia", judul: "Materi Segar", tipe: "TEKS", deskripsi: "isi", terbit: true }, daftar);
    ok(buat);
    assert.ok(buat.lalu[0].data.some((m) => m.judul === "Materi Segar"));
    assert.deepEqual(buat.lalu[0].data, g.call("trainer.materi", T.TRAINER, {}).data);
    assert.equal(buat.lalu[1].data.length, 2);

    const id = buat.lalu[0].data.find((m) => m.judul === "Materi Segar").id;
    const terbit = g.call("trainer.materi.terbit", T.TRAINER, { id, terbit: false }, daftar);
    assert.equal(ok(terbit) !== undefined && terbit.lalu[0].data.find((m) => m.id === id).terbit, false);
    const hapus = g.call("trainer.materi.hapus", T.TRAINER, { id }, daftar);
    assert.equal(ok(hapus) !== undefined && hapus.lalu[0].data.some((m) => m.id === id), false);
    assert.equal(judul().includes("Materi Segar"), false);
  });

  it("'$id' pada payload lalu menjadi id yang baru disimpan: penyunting langsung mendapat isi evaluasinya", () => {
    const lalu = [{ action: "trainer.evaluasi.detail", payload: { id: "$id" } }, { action: "kelas.daftar" }];
    const soal = [{ tipe: "PG", pertanyaan: "Baru?", opsi: ["ya", "tidak"], kunci: 0, bobot: 1 }];
    const r = g.call("trainer.evaluasi.simpan", T.TRAINER, { kelasId: demo.kelas.kA, mapel: "Kimia", judul: "Baru dibuat", tipe: "KUIS", soal }, lalu);
    const { id } = ok(r);
    assert.equal(r.lalu[0].data.evaluasi.id, id);
    assert.equal(r.lalu[0].data.soal[0].pertanyaan, "Baru?");
    assert.deepEqual(r.lalu[0].data, g.call("trainer.evaluasi.detail", T.TRAINER, { id }).data);
    assert.deepEqual(lalu[0].payload, { id: "$id" }, "permintaan aslinya tidak diubah");
    // Tanpa id di jawabannya, hanya bagian itu yang gagal.
    const hapus = g.call("trainer.evaluasi.hapus", T.TRAINER, { id }, lalu);
    assert.equal(ok(hapus) !== undefined && hapus.lalu[0].ok, false);
    assert.equal(hapus.lalu[1].ok, true);
  });

  it("memulai kuis langsung membawa soal-soalnya", () => {
    const { kuis } = demo.contoh;
    const r = g.call("siswa.evaluasi.mulai", masuk("siti", "siswa123"), { id: kuis }, [{ action: "siswa.evaluasi.detail", payload: { id: kuis, perangkat: "hp-2" } }]);
    ok(r);
    assert.equal(r.lalu[0].data.statusSaya, "DIKERJAKAN");
    assert.equal(r.lalu[0].data.soal.length, 3);
    assert.ok(r.lalu[0].data.soal.every((q) => q.kunci === undefined), "kunci jawaban tidak ikut");
  });

  it("hanya aksi baca yang dijalankan, dan masalah di sana tidak membuat penyimpanan tampak gagal", () => {
    const r = g.call("profil.simpan", T.SISWA, { telepon: "0812" }, [{ action: "auth.saya" }, { action: "trainer.materi.hapus", payload: { id: "x" } }, { action: "admin.pengguna" }]);
    assert.equal(ok(r).user.telepon, "0812");
    assert.equal(r.lalu[0].data.user.telepon, "0812");
    assert.equal(r.lalu[1].kode, "PAKET");
    assert.match(r.lalu[2].error, /tidak memiliki akses/);

    const asli = g.ctx.apiBaca_;
    g.ctx.apiBaca_ = () => { throw new Error("Sheets sedang bermasalah"); };
    try {
      const x = g.call("profil.simpan", T.SISWA, { telepon: "0813" }, [{ action: "auth.saya" }]);
      assert.equal(ok(x).user.telepon, "0813");
      assert.equal(x.lalu, null);
    } finally {
      g.ctx.apiBaca_ = asli;
    }
    assert.equal(g.call("auth.saya", T.SISWA, {}).data.user.telepon, "0813");
  });

  it("doPost meneruskan lalu dan menyertakan lama pengerjaan", () => {
    const kirim = (isi) => JSON.parse(g.ctx.doPost({ postData: { contents: JSON.stringify(isi) } }).getContent());
    const r = kirim({ action: "profil.simpan", token: T.SISWA, payload: { telepon: "0814" }, lalu: [{ action: "auth.saya" }] });
    assert.equal(r.lalu[0].data.user.telepon, "0814");
    assert.equal(typeof r.ms, "number");
    assert.equal("lalu" in kirim({ action: "profil.simpan", token: T.SISWA, payload: { telepon: "" }, lalu: "x" }), false);
  });
});

describe("Salinan tabel di CacheService", () => {
  beforeEach(() => g.ctx.dbReset_());

  it("sekali disegarkan, setiap halaman terbaca tanpa menyentuh Sheets dan dengan satu panggilan cache", () => {
    for (const [peran, daftar] of Object.entries(aksiBaca())) {
      for (const [a, p] of daftar) g.call(a, T[peran], p); // tabel yang tidak ikut dihangatkan (Log, PesanWA)
      g.ctx.dbHangatkanCache_();
      for (const [a, p] of daftar) {
        g.stats.reads = 0;
        g.stats.cache = 0;
        ok(g.call(a, T[peran], p), a);
        assert.equal(g.stats.reads, 0, `${peran} ${a}: membaca Sheets`);
        // Status pemicu & WhatsApp, soal satu evaluasi, dan kemajuan ujian punya penanda cache sendiri; selebihnya cukup satu.
        const lebih = { "admin.beranda": 1, "notif.pengingat": 1, "siswa.evaluasi.detail": 1, "trainer.evaluasi.detail": 1, "trainer.evaluasi.hasil": 1, "trainer.jawaban.detail": 1, "trainer.cbt.pantau": 2 }[a] || 0;
        assert.ok(g.stats.cache <= 1 + lebih, `${peran} ${a}: ${g.stats.cache} panggilan cache`);
      }
      // Satu permintaan gabungan untuk satu halaman penuh: tetap satu panggilan.
      g.stats.cache = 0;
      g.stats.reads = 0;
      g.banyak(T[peran], [["app.info"], ["auth.saya"], [peran === "SISWA" ? "siswa.beranda" : "trainer.beranda"], ["notif.ringkas"]]);
      assert.deepEqual([g.stats.reads, g.stats.cache], [0, 1], peran);
    }
  });

  it("isi dari cache sama persis dengan isi dari Sheets, untuk semua tabel", () => {
    ok(g.call("siswa.evaluasi.mulai", T.SISWA, { id: g.call("siswa.evaluasi", T.SISWA, {}).data.find((e) => e.tipe === "KUIS").id }));
    ok(g.call("siswa.pts.ajukan", T.SISWA, { mapel: "Matematika", topik: "Logaritma", tanggal: g.ctx.logicAddDays_(g.today(), 3), mulai: "19:00", durasi: 60 }));
    ok(g.call("notif.kirim", T.TRAINER, { judul: "Info", pesan: "Halo", sasaran: "KELAS", sasaranIds: [demo.kelas.kA] }));
    for (const t of Object.keys(g.ctx.SKEMA)) {
      g.ctx.dbReset_();
      const sheets = polos(g.ctx.dbBacaSheet_(t));
      g.cacheStore.delete("tbl:" + t);
      g.ctx.dbReset_();
      g.ctx.dbMuat_(t);
      g.ctx.dbReset_();
      g.stats.reads = 0;
      assert.deepEqual(polos(g.ctx.dbMuat_(t)), sheets, t);
      assert.equal(g.stats.reads, 0, t + " dari cache");
    }
  });

  it("tabel besar dimampatkan dan dipotong; potongan yang hilang membuatnya dibaca ulang dari Sheets", () => {
    const acak = (n) => Array.from({ length: n }, () => Math.random().toString(36).slice(2)).join(" ");
    const isi = (n, buat) => {
      g.ctx.dbReset_();
      g.ctx.dbTambahBanyak_("Materi", Array.from({ length: n }, (_, i) => ({ id: "MB" + n + "_" + i, kelasId: "K?", judul: "Bab " + i, tipe: "TEKS", deskripsi: buat(i), terbit: false })));
      // Versi dibuat tampak sudah lama agar tabel besar boleh disimpan (lihat JEDA_BESAR_MS).
      g.cacheStore.get("v:Materi").v = String(Date.now() - 60000) + "lama";
      g.ctx.dbReset_();
    };
    const uji = (ket, cara, minPotong) => {
      const sheets = polos(g.ctx.dbBacaSheet_("Materi"));
      g.ctx.dbReset_();
      g.ctx.dbMuat_("Materi");
      const kepala = g.cacheStore.get("tbl:Materi")?.v.split("|").slice(1, 3);
      assert.equal(kepala[0], cara, ket);
      assert.ok(Number(kepala[1]) >= minPotong, `${ket}: ${kepala[1]} potong`);
      g.ctx.dbReset_();
      g.stats.reads = 0;
      assert.deepEqual(polos(g.ctx.dbMuat_("Materi")), sheets, ket);
      assert.equal(g.stats.reads, 0, ket + " dari cache");
      return Number(kepala[1]);
    };
    isi(60, () => "teks yang berulang-ulang ".repeat(80));
    uji("teks biasa 120 KB", "G", 1);
    isi(12, () => "🎓📐".repeat(1000));
    uji("emoji", "G", 1);
    isi(90, () => acak(250));
    const n = uji("isi acak yang sulit dimampatkan", "G", 3);
    g.cacheStore.delete("tbl:Materi:" + (n - 1));
    g.ctx.dbReset_();
    g.stats.reads = 0;
    assert.ok(g.ctx.dbMuat_("Materi").rows.length > 100);
    assert.equal(g.stats.reads, 1, "potongan hilang: dibaca ulang dari Sheets");
    isi(400, () => acak(400));
    g.ctx.dbMuat_("Materi");
    assert.equal(g.cacheStore.get("tbl:Materi"), undefined, "terlalu besar: tidak disimpan, tetapi tetap terbaca");
    g.ctx.dbHapusBanyak_("Materi", g.ctx.dbFilter_("Materi", (m) => m.id.startsWith("MB")).map((m) => m.id));
  });

  it("tabel besar yang baru saja berubah belum disimpan; tabel kecil langsung disimpan", () => {
    g.ctx.dbReset_();
    g.ctx.dbTambah_("Materi", { id: "MBARU", kelasId: "K?", judul: "Besar", tipe: "TEKS", deskripsi: "x ".repeat(20000), terbit: false });
    g.ctx.dbTambah_("Materi", { id: "MBARU2", kelasId: "K?", judul: "Besar", tipe: "TEKS", deskripsi: "y ".repeat(22000), terbit: false });
    g.ctx.dbTambah_("Materi", { id: "MBARU3", kelasId: "K?", judul: "Besar", tipe: "TEKS", deskripsi: "z ".repeat(22000), terbit: false });
    g.ctx.dbReset_();
    g.ctx.dbMuat_("Materi");
    assert.equal(g.cacheStore.get("tbl:Materi"), undefined);
    g.ctx.dbHapusBanyak_("Materi", ["MBARU", "MBARU2", "MBARU3"]);
    g.ctx.dbReset_();
    g.ctx.dbMuat_("Materi");
    assert.match(g.cacheStore.get("tbl:Materi").v, /^\d+[a-z0-9]+\|J\|1\|/);
  });

  it("salinan dari versi kode dengan kolom berbeda, atau yang rusak, tidak dipakai", () => {
    g.ctx.dbMuat_("Ruang");
    const v = g.cacheStore.get("v:Ruang")?.v || "0";
    const benar = polos(g.ctx.dbBacaSheet_("Ruang"));
    for (const isi of [`${v}|J|1|{"k":["id","nama"],"h":["id","nama"],"r":[[2,"R1","Palsu"]]}`, `${v}|J|1|{rusak`, `${v}|G|1|bukan-gzip`, "tanpa kepala", `lain|J|1|{}`]) {
      g.cacheStore.set("tbl:Ruang", { v: isi, exp: Date.now() + 60000 });
      g.ctx.dbReset_();
      assert.deepEqual(polos(g.ctx.dbMuat_("Ruang")), benar, isi.slice(0, 30));
    }
  });

  it("semua tulisan sampai di Sheets dulu, baru cache dinyatakan berganti, baru kunci dilepas", () => {
    g.stats.urutan.length = 0;
    ok(g.call("trainer.materi.simpan", T.TRAINER, { kelasId: demo.kelas.kA, mapel: "Fisika", judul: "Urutan", tipe: "TEKS", deskripsi: "a", terbit: false }));
    const u = g.stats.urutan;
    const flush = u.lastIndexOf("flush");
    assert.equal(u[0], "kunci");
    assert.equal(u.at(-1), "lepas");
    assert.ok(u.indexOf("versi Materi") < flush && u.lastIndexOf("versi Materi") > flush && u.lastIndexOf("versi Log") > flush, u.join(", "));
    assert.equal(u.filter((x) => x === "flush").length, 1, "Sheets hanya ditunggu sekali per penyimpanan");
  });

  it("pembaca yang menyimpan data lama ke cache di tengah penulisan tidak membuat data lama tertinggal", () => {
    const flush = g.ctx.SpreadsheetApp.flush;
    ok(g.call("trainer.materi", T.TRAINER, {}));
    const lama = g.cacheStore.get("tbl:Materi")?.v;
    g.ctx.SpreadsheetApp.flush = () => {
      // Permintaan lain membaca Sheets sebelum tulisannya sampai, lalu menyimpannya dengan nomor versi yang berlaku saat itu.
      const versi = g.cacheStore.get("v:Materi").v;
      g.cacheStore.set("tbl:Materi", { v: versi + lama.slice(lama.indexOf("|")), exp: Date.now() + 600000 });
    };
    try {
      ok(g.call("trainer.materi.simpan", T.TRAINER, { kelasId: demo.kelas.kA, mapel: "Fisika", judul: "Tidak boleh hilang", tipe: "TEKS", deskripsi: "a", terbit: true }));
    } finally {
      g.ctx.SpreadsheetApp.flush = flush;
    }
    assert.ok(g.call("trainer.materi", T.TRAINER, {}).data.some((m) => m.judul === "Tidak boleh hilang"));
    assert.ok(g.call("siswa.materi", T.SISWA, {}).data.some((m) => m.judul === "Tidak boleh hilang"));
  });

  it("Sheets gagal menyimpan: pengguna diberi tahu (bukan 'tersimpan'), dan kunci tetap dilepas", () => {
    const flush = g.ctx.SpreadsheetApp.flush;
    g.stats.urutan.length = 0;
    g.ctx.SpreadsheetApp.flush = () => { throw new Error("Service Spreadsheets timed out"); };
    try {
      const r = g.call("profil.simpan", T.SISWA, { telepon: "0899" }, [{ action: "auth.saya" }]);
      assert.equal(r.ok, false);
      assert.match(r.error, /Terjadi kesalahan pada server/);
      assert.equal("lalu" in r, false);
      assert.equal(g.stats.urutan.at(-1), "lepas");
      // Galat asli dari fungsi penulis tidak tertutup oleh kegagalan Sheets.
      assert.match(g.call("trainer.materi.hapus", T.TRAINER, { id: "tidak-ada" }).error, /tidak ditemukan/);
    } finally {
      g.ctx.SpreadsheetApp.flush = flush;
    }
    ok(g.call("profil.simpan", T.SISWA, { telepon: "0815" }));
  });

  it("suntingan manual di Spreadsheet langsung terbaca: sel (onEdit) maupun baris yang dihapus (pemicu perubahan)", () => {
    g.ctx.dbHangatkanCache_();
    const nama = () => { g.ctx.dbReset_(); return polos(g.ctx.dbSemua_("Ruang").map((r) => r.nama)); };
    const sh = g.sheet("Ruang");
    const kolom = sh.raw(1).indexOf("nama") + 1;
    sh.getRange(2, kolom).setValue("Ruang Diganti Manual");
    g.ctx.onEdit({ range: { getSheet: () => sh } });
    assert.equal(nama()[0], "Ruang Diganti Manual");

    const jumlah = nama().length;
    sh.deleteRow(sh.getLastRow());
    assert.equal(nama().length, jumlah, "Google tidak memberi tahu onEdit saat baris dihapus");
    g.ctx.otomasiPerubahan();
    assert.equal(nama().length, jumlah - 1);

    // Tanpa pemicu perubahan pun, putaran 10 menit berikutnya membaca ulang dari Sheets.
    sh.getRange(2, kolom).setValue("Ruang Diganti Lagi");
    g.ctx.dbHangatkanCache_();
    assert.equal(nama()[0], "Ruang Diganti Lagi");
  });

  it("putaran 10 menit menyegarkan cache pada jam buka saja, dan memasang pemicu perubahan sekali", () => {
    const format = g.ctx.Utilities.formatDate;
    const putar = (jam) => {
      g.cacheStore.clear();
      g.ctx.Utilities.formatDate = (d, tz, pola) => (pola === "HH" ? jam : format(d, tz, pola));
      try {
        g.ctx.otomasiPengingat();
      } finally {
        g.ctx.Utilities.formatDate = format;
      }
      return ["Pengguna", "Soal", "Jawaban", "Pertemuan"].filter((t) => g.cacheStore.has("tbl:" + t)).length;
    };
    assert.equal(putar("08"), 4);
    assert.ok(g.cacheStore.has("soal:jumlah"));
    assert.ok(putar("02") < 4, "tengah malam: hanya yang dibutuhkan pengingat");
    ok(g.call("admin.beranda", T.ADMIN, {}));
    g.cacheStore.delete("pemicuBerkalaOk");
    ok(g.call("admin.beranda", T.ADMIN, {}));
    assert.equal(g.triggers.filter((t) => t.fn === "otomasiPerubahan").length, 1);
  });

  it("jumlah soal per evaluasi tidak perlu memuat isi soal, dan mengikuti perubahan soal", () => {
    g.ctx.dbHangatkanCache_();
    g.ctx.dbReset_();
    g.cacheStore.delete("tbl:Soal");
    g.stats.reads = 0;
    const ev = ok(g.call("trainer.evaluasi", T.TRAINER, {})).find((e) => e.id === demo.contoh.kuis);
    assert.equal(ev.jumlahSoal, 3);
    assert.equal(g.stats.reads, 0, "isi soal tidak dibaca");
    const d = ok(g.call("trainer.evaluasi.detail", T.TRAINER, { id: ev.id }));
    ok(g.call("trainer.evaluasi.simpan", T.TRAINER, { ...d.evaluasi, mulai: "", tenggat: "", soal: [...d.soal, { tipe: "PG", pertanyaan: "Tambahan", opsi: ["a", "b"], kunci: 0, bobot: 1 }] }));
    assert.equal(ok(g.call("trainer.evaluasi", T.TRAINER, {})).find((e) => e.id === ev.id).jumlahSoal, 4);
    assert.equal(ok(g.call("siswa.evaluasi", T.SISWA, {})).find((e) => e.id === ev.id).jumlahSoal, 4);
  });

  it("CacheService mati total: semuanya tetap jalan, langsung dari Sheets", () => {
    const cache = g.ctx.CacheService.getScriptCache();
    const asli = { ...cache };
    for (const k of Object.keys(cache)) cache[k] = () => { throw new Error("Service unavailable: Cache"); };
    try {
      assert.equal(g.ctx.dbMuat_("Kelas").rows.length, 3);
      assert.equal(Object.keys(g.ctx.jumlahSoal_()).length, 2);
      g.ctx.dbReset_();
      g.ctx.dbTambah_("Log", { waktu: new Date().toISOString(), aksi: "UJI" });
    } finally {
      Object.assign(cache, asli);
    }
  });
});
