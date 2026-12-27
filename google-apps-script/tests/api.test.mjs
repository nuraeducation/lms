import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";

const PDF_B64 = Buffer.from("%PDF-1.4\n% materi uji\n").toString("base64");

describe("Nura LMS — API server (Apps Script tiruan)", () => {
  const g = createGas();
  const s = {}; // status bersama antar-langkah
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const err = (res, pattern) => {
    assert.equal(res.ok, false, "seharusnya gagal");
    if (pattern) assert.match(res.error, pattern);
    return res;
  };
  const login = (username, sandi) => ok(g.call("auth.login", null, { username, sandi }), "login " + username).token;
  /** Login pertama: wajib ganti sandi. */
  const loginBaru = (username, sandiAwal, sandiBaru) => {
    const t = login(username, sandiAwal);
    assert.equal(g.call("trainer.beranda", t, {}).kode ?? g.call("siswa.beranda", t, {}).kode, "GANTI_SANDI");
    ok(g.call("auth.gantiSandi", t, { sandiLama: sandiAwal, sandiBaru, konfirmasi: sandiBaru }));
    return t;
  };

  before(() => {
    g.ctx.setup();
    const m = g.logs.join("\n").match(/kata sandi: (\S+)/);
    assert.ok(m, "kata sandi admin tercatat di log");
    s.adminSandiAwal = m[1];
  });

  it("hanya fungsi yang memang perlu publik yang dapat dipanggil dari browser", () => {
    const publik = Object.keys(g.ctx)
      .filter((k) => typeof g.ctx[k] === "function" && !k.endsWith("_"))
      .sort();
    assert.deepEqual(publik, ["api", "cekVersi", "doGet", "doPost", "menuBuatJadwal", "menuPemeliharaan", "menuRotasiUlang", "menuSandiAdmin", "menuTautan", "menuWhatsApp", "onEdit", "onOpen", "otomasiHarian", "otomasiMingguan", "otomasiPengingat", "otomasiPerubahan", "otomasiTepatWaktu", "otomasiWhatsApp", "setup"]);
    // setup & menu ditolak bila dipanggil pengunjung web (tanpa identitas Google pemilik/editor)
    g.users.active = "";
    assert.throws(() => g.ctx.setup(), /pemilik\/editor/);
    assert.throws(() => g.ctx.menuRotasiUlang(), /pemilik\/editor/);
    assert.throws(() => g.ctx.cekVersi(), /pemilik\/editor/);
    g.users.active = "orang.lain@contoh.id";
    assert.throws(() => g.ctx.menuBuatJadwal(), /tidak berhak/);
    assert.throws(() => g.ctx.cekVersi(), /tidak berhak/);
    g.users.active = "pemilik@contoh.id";
  });

  it("setup membuat semua tab, pengaturan, folder, dan admin; aman dijalankan ulang", () => {
    for (const t of ["Pengguna", "Kelas", "Ruang", "PolaJadwal", "Pertemuan", "Presensi", "Materi", "Evaluasi", "Soal", "Jawaban", "Sesi", "Pengaturan", "Log"]) {
      assert.ok(g.sheet(t), "tab " + t);
    }
    assert.equal(g.db().getSheetByName("Sheet1"), null);
    g.ctx.setup();
    assert.equal(g.sheet("Pengguna").getLastRow(), 2, "admin tidak dibuat dua kali");
  });

  it("doGet hanya petunjuk alamat tampilan: tanpa skrip, tanpa halaman LMS, nama lembaga aman", () => {
    const html = g.ctx.doGet();
    assert.match(html.getContent(), /<html/i);
    assert.match(html.title, /Nura Education/);
    assert.equal(/<script/i.test(html.getContent()), false, "tampilan LMS tidak ada di server");
    assert.match(html.getContent(), /Tampilannya dibuka dari GitHub Pages/);
    g.ctx.ALAMAT_TAMPILAN_ = "https://contoh.github.io/lms/";
    const nama = g.ctx.pengaturanSemua_;
    g.ctx.pengaturanSemua_ = () => ({ namaLembaga: 'Bimbel <b>"A&B"</b>' });
    try {
      const isi = g.ctx.doGet().getContent();
      // Halaman Apps Script tidak boleh berpindah sendiri: tombolnya membuka jendela utama, dan ada tautan cadangan.
      assert.match(isi, /<a class="tombol" href="https:\/\/contoh\.github\.io\/lms\/" target="_top">Buka Nura LMS<\/a>/);
      assert.match(isi, /<a href="https:\/\/contoh\.github\.io\/lms\/" target="_blank" rel="noopener">https:\/\/contoh\.github\.io\/lms\/<\/a>/);
      assert.ok(isi.includes("<h1>Bimbel &lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;</h1>"));
    } finally {
      g.ctx.pengaturanSemua_ = nama;
      g.ctx.ALAMAT_TAMPILAN_ = "";
    }
  });

  it("doPost (tampilan di GitHub Pages) meneruskan ke api() dengan hak akses yang sama", () => {
    const kirim = (isi) => {
      g.users.active = ""; // pengunjung web app tanpa identitas Google
      try {
        const out = g.ctx.doPost({ postData: { contents: typeof isi === "string" ? isi : JSON.stringify(isi), type: "text/plain" } });
        assert.equal(out.getMimeType(), "application/json");
        return JSON.parse(out.getContent());
      } finally {
        g.users.active = "pemilik@contoh.id";
      }
    };
    const info = kirim({ action: "app.info" });
    assert.equal(info.ok, true);
    assert.equal(info.data.nama, "Nura Education");
    assert.ok(Number.isInteger(info.ms) && info.ms >= 0, "lama pengerjaan di server (ms) disertakan");
    for (const rusak of ["", "bukan json", "[]", "null", '{"token":"x"}', '{"action":1}']) {
      const { ms, ...jawab } = kirim(rusak);
      assert.deepEqual(jawab, { ok: false, error: "Permintaan tidak valid." });
    }
    assert.equal(JSON.parse(g.ctx.doPost(undefined).getContent()).error, "Permintaan tidak valid.");
    for (const aksi of ["setup", "constructor", "__proto__", "toString"]) assert.equal(kirim({ action: aksi }).error, "Aksi tidak dikenal.", "hanya aksi api() yang dapat dipanggil: " + aksi);
    assert.equal(kirim({ action: "admin.pengguna", token: "palsu", payload: {} }).kode, "AUTH");
    assert.equal(kirim({ action: "auth.login", payload: { username: "tidak.ada", sandi: "salah" } }).ok, false);
  });

  it("login admin, wajib ganti sandi, sesi & pembatasan percobaan login", () => {
    err(g.call("auth.login", null, { username: "admin", sandi: "salah" }), /salah/);
    err(g.call("admin.beranda", "token-palsu-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", {}));
    assert.equal(g.call("admin.beranda", null, {}).kode, "AUTH");
    s.admin = login("admin", s.adminSandiAwal);
    assert.equal(g.call("admin.beranda", s.admin, {}).kode, "GANTI_SANDI");
    err(g.call("auth.gantiSandi", s.admin, { sandiLama: s.adminSandiAwal, sandiBaru: "abc", konfirmasi: "abc" }), /minimal 6/);
    ok(g.call("auth.gantiSandi", s.admin, { sandiLama: s.adminSandiAwal, sandiBaru: "AdminBaru1", konfirmasi: "AdminBaru1" }));
    ok(g.call("admin.beranda", s.admin, {}));
    for (let i = 0; i < 6; i++) g.call("auth.login", null, { username: "nobody", sandi: "x" });
    err(g.call("auth.login", null, { username: "nobody", sandi: "x" }), /Terlalu banyak/);
  });

  it("admin menambah ruang, trainer, kelas, dan siswa (tunggal & impor massal)", () => {
    s.ruang = ["Ruang A", "Ruang B", "Ruang C"].map((nama, i) => ok(g.call("admin.ruang.simpan", s.admin, { nama, kapasitas: 20, urutan: i + 1 })).id);
    const t1 = ok(g.call("admin.pengguna.simpan", s.admin, { peran: "TRAINER", nama: "Rina Trainer", username: "rina" }));
    const t2 = ok(g.call("admin.pengguna.simpan", s.admin, { peran: "TRAINER", nama: "Dimas Trainer", username: "dimas", sandi: "dimas123" }));
    assert.equal(t2.sandiAwal, "dimas123");
    assert.ok(t1.sandiAwal.length >= 8);
    Object.assign(s, { t1: t1.id, t1Sandi: t1.sandiAwal, t2: t2.id });
    err(g.call("admin.pengguna.simpan", s.admin, { peran: "TRAINER", nama: "Duplikat", username: "RINA" }), /sudah dipakai/);

    s.kA = ok(g.call("admin.kelas.simpan", s.admin, { nama: "X-A", program: "Reguler", jenjang: "Kelas X", trainerIds: [s.t1] })).id;
    s.kB = ok(g.call("admin.kelas.simpan", s.admin, { nama: "X-B", program: "Reguler", jenjang: "Kelas X", trainerIds: [s.t2] })).id;
    s.kU = ok(g.call("admin.kelas.simpan", s.admin, { nama: "UTBK Intensif", program: "UTBK", trainerIds: [s.t1, s.t2] })).id;
    err(g.call("admin.kelas.simpan", s.admin, { nama: "x-a" }), /sudah dipakai/);

    const siswa = ok(g.call("admin.pengguna.simpan", s.admin, { peran: "SISWA", nama: "Ahmad", username: "007", telepon: "081234567890", kelasIds: [s.kA, s.kU] }));
    Object.assign(s, { sAhmad: siswa.id, sAhmadSandi: siswa.sandiAwal });
    const imp = ok(
      g.call("admin.pengguna.impor", s.admin, {
        teks: "nama;username;kelas;sandi\nSiti;siti;X-A;siti1234\nBudi;budi;X-B|UTBK Intensif;\n=HYPERLINK(\"http://jahat\");formula;X-A;formula1\nAhmad Lagi;007;X-A;\nCitra;citra;Kelas Z;",
      }),
    );
    assert.equal(imp.dibuat.length, 3);
    assert.equal(imp.galat.length, 2);
    assert.match(imp.galat.join(" "), /sudah dipakai/);
    assert.match(imp.galat.join(" "), /Kelas Z/);
    s.sSiti = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" })).find((u) => u.username === "siti").id;
  });

  it("teks yang rawan diubah Google Sheets (angka berawalan 0, rumus) tersimpan apa adanya", () => {
    const users = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" }));
    const ahmad = users.find((u) => u.username === "007");
    assert.equal(ahmad.telepon, "081234567890");
    assert.deepEqual(ahmad.kelasNama.sort(), ["UTBK Intensif", "X-A"]);
    const jahat = users.find((u) => u.username === "formula");
    assert.equal(jahat.nama, '=HYPERLINK("http://jahat")', "tidak dieksekusi sebagai rumus");
    s.sAhmadLogin = login("007", s.sAhmadSandi);
  });

  it("pola jadwal membuat pertemuan otomatis dengan rotasi ruang tanpa bentrok", () => {
    // Ketiga kelas belajar bersamaan setiap Senin & Kamis
    for (const [kelasId, trainerId] of [[s.kA, s.t1], [s.kB, s.t2], [s.kU, s.t1]]) {
      const hasil = ok(g.call("admin.pola.simpan", s.admin, { kelasId, hari: 1, mulai: "15:30", selesai: "17:00", mapel: "Matematika", trainerId }));
      assert.ok(hasil.sinkron, "sinkron otomatis berjalan");
    }
    err(g.call("admin.pola.simpan", s.admin, { kelasId: s.kA, hari: 4, mulai: "17:00", selesai: "16:00" }), /setelah jam mulai/);
    s.pola = ok(g.call("admin.pola.simpan", s.admin, { kelasId: s.kA, hari: 4, mulai: "13:00", selesai: "14:30", mapel: "Fisika", trainerId: s.t2 })).id;

    const r = ok(g.call("admin.pertemuan", s.admin, { dari: g.today(), sampai: g.ctx.logicAddDays_(g.today(), 27) }));
    const senin = r.pertemuan.filter((m) => m.hari === "Senin");
    assert.ok(senin.length >= 9, "≥3 minggu × 3 kelas");
    const perTanggal = {};
    for (const m of senin) (perTanggal[m.tanggal] ||= []).push(m);
    for (const list of Object.values(perTanggal)) {
      assert.equal(new Set(list.map((m) => m.ruangId)).size, list.length, "ruang berbeda pada jam yang sama");
      assert.ok(list.every((m) => m.ruangId && m.status === "TERJADWAL"));
    }
    const ruangXA = Object.keys(perTanggal).sort().map((d) => perTanggal[d].find((m) => m.kelasId === s.kA).ruangNama);
    assert.ok(new Set(ruangXA).size >= 2, "ruang X-A berganti antarminggu: " + ruangXA.join(", "));
    // Tidak ada bentrok ruang, tetapi Rina mengajar X-A & UTBK bersamaan → terdeteksi sebagai bentrok trainer
    assert.ok(senin.every((m) => !m.konflik.includes("RUANG")));
    const rina = senin.filter((m) => m.trainerNama === "Rina Trainer");
    assert.ok(rina.length > 0 && rina.every((m) => m.konflik.includes("TRAINER")));
    assert.ok(r.jumlahKonflik > 0);
    s.pertemuanSenin = senin;
  });

  it("deteksi bentrok saat admin mengubah jadwal manual; perubahan manual dikunci dari otomasi", () => {
    const m = s.pertemuanSenin.find((x) => x.kelasId === s.kB);
    const lain = s.pertemuanSenin.find((x) => x.tanggal === m.tanggal && x.kelasId === s.kA);
    const coba = ok(
      g.call("admin.pertemuan.simpan", s.admin, { id: m.id, kelasId: m.kelasId, tanggal: m.tanggal, mulai: m.mulai, selesai: m.selesai, mapel: m.mapel, trainerId: m.trainerId, ruangId: lain.ruangId }),
    );
    assert.equal(coba.perluKonfirmasi, true);
    assert.match(coba.konflik[0], /sudah dipakai/);
    ok(g.call("admin.pertemuan.simpan", s.admin, { id: m.id, kelasId: m.kelasId, tanggal: m.tanggal, mulai: "18:00", selesai: "19:30", mapel: "Matematika (pindah jam)", trainerId: m.trainerId, ruangId: lain.ruangId }));
    const rot = ok(g.call("admin.jadwal.buat", s.admin, { rotasiUlang: true }));
    assert.equal(rot.dibuat, 0);
    const setelah = ok(g.call("admin.pertemuan", s.admin, { dari: m.tanggal, sampai: m.tanggal })).pertemuan.find((x) => x.id === m.id);
    assert.equal(setelah.mulai, "18:00");
    assert.equal(setelah.terkunci, true);
    assert.equal(setelah.ruangId, lain.ruangId, "pertemuan terkunci tidak dirotasi ulang");

    // Batalkan → tidak dibuat ulang; hapus pertemuan dari pola ditolak
    const target = s.pertemuanSenin.find((x) => x.kelasId === s.kU);
    ok(g.call("admin.pertemuan.status", s.admin, { id: target.id, aksi: "BATAL", alasan: "Libur nasional" }));
    err(g.call("admin.pertemuan.hapus", s.admin, { id: target.id }), /Batalkan/);
    ok(g.call("admin.jadwal.buat", s.admin, {}));
    const hari = ok(g.call("admin.pertemuan", s.admin, { dari: target.tanggal, sampai: target.tanggal })).pertemuan.filter((x) => x.kelasId === s.kU && x.mulai === "15:30");
    assert.equal(hari.length, 1);
    assert.equal(hari[0].status, "BATAL");

    // Buka kunci → kembali mengikuti pola
    ok(g.call("admin.pertemuan.status", s.admin, { id: m.id, aksi: "BUKA_KUNCI" }));
    const balik = ok(g.call("admin.pertemuan", s.admin, { dari: m.tanggal, sampai: m.tanggal })).pertemuan.find((x) => x.id === m.id);
    assert.equal(balik.mulai, "15:30");
    assert.equal(balik.terkunci, false);
  });

  it("menghapus ruang membuat jadwal otomatis memilih ruang lain; kekurangan ruang ditandai", () => {
    const hasil = ok(g.call("admin.ruang.hapus", s.admin, { id: s.ruang[2] }));
    assert.ok(hasil.terdampak > 0);
    const r = ok(g.call("admin.pertemuan", s.admin, { dari: g.today(), sampai: g.ctx.logicAddDays_(g.today(), 27) }));
    const aktifSenin = r.pertemuan.filter((m) => m.hari === "Senin" && m.mulai === "15:30" && m.status !== "BATAL");
    assert.ok(aktifSenin.some((m) => m.status === "KONFLIK"), "3 kelas bersamaan hanya punya 2 ruang");
    const beranda = ok(g.call("admin.beranda", s.admin, {}));
    assert.ok(beranda.konflik.some((c) => c.jenis === "TANPA_RUANG"));
    // Tambah ruang lagi → konflik terselesaikan otomatis
    ok(g.call("admin.ruang.simpan", s.admin, { nama: "Ruang D", kapasitas: 30 }));
    const r2 = ok(g.call("admin.pertemuan", s.admin, { dari: g.today(), sampai: g.ctx.logicAddDays_(g.today(), 27) }));
    assert.ok(r2.pertemuan.filter((m) => m.hari === "Senin" && m.status !== "BATAL").every((m) => m.ruangId));
  });

  it("trainer mengunggah materi (tautan & file) hanya untuk kelasnya; siswa melihat yang terbit", () => {
    s.t1Login = loginBaru("rina", s.t1Sandi, "rinaBaru1");
    const kelas = ok(g.call("trainer.kelas", s.t1Login, {})).map((k) => k.nama).sort();
    assert.deepEqual(kelas, ["UTBK Intensif", "X-A"]);
    ok(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, mapel: "Matematika", judul: "Video Eksponen", tipe: "LINK", url: "https://www.youtube.com/watch?v=abc123", terbit: true }));
    const f = ok(
      g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, mapel: "Matematika", judul: "Modul Bab 1", tipe: "FILE", terbit: true, file: { nama: "modul.pdf", mime: "application/pdf", data: PDF_B64 } }),
    );
    ok(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Draf", tipe: "TEKS", deskripsi: "belum siap", terbit: false }));
    err(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kB, judul: "Bukan kelas saya", tipe: "TEKS", deskripsi: "x" }), /akses/);
    // Semua jenis file diterima (mis. GeoGebra, file tanpa ekstensi); admin dapat memblokir ekstensi tertentu.
    ok(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Applet", tipe: "FILE", file: { nama: "fungsi.ggb", mime: "", data: "AAAA" } }));
    ok(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Tanpa ekstensi", tipe: "FILE", file: { nama: "CATATAN", mime: "x", data: "AAAA" } }));
    assert.ok([...g.files.values()].some((x) => x.name === "fungsi.ggb" && !x.trashed));
    err(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Kosong", tipe: "FILE", file: { nama: "kosong.txt", mime: "text/plain", data: "" } }), /Pilih file|kosong/);
    const atur = ok(g.call("admin.pengaturan", s.admin, {})).pengaturan;
    ok(g.call("admin.pengaturan.simpan", s.admin, Object.assign({}, atur, { ekstensiDiblokir: ".exe, BAT" })));
    assert.deepEqual(ok(g.call("app.info", null, {})).ekstensiDiblokir, ["exe", "bat"]);
    err(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Skrip", tipe: "FILE", file: { nama: "a.EXE", mime: "x", data: "AAAA" } }), /tidak diizinkan/);
    // Ukuran file tidak dibatasi (file besar dikirim bertahap; lihat tes unggahan bertahap).
    ok(g.call("trainer.materi.simpan", s.t1Login, { kelasId: s.kA, judul: "Besar", tipe: "FILE", file: { nama: "video.mp4", mime: "video/mp4", data: "A".repeat(1500000) } }));
    assert.equal("maksUnggahMb" in ok(g.call("app.info", null, {})), false);
    ok(g.call("admin.pengaturan.simpan", s.admin, Object.assign({}, atur, { ekstensiDiblokir: "" })));
    for (const m of ok(g.call("trainer.materi", s.t1Login, {})).filter((x) => ["Applet", "Tanpa ekstensi", "Besar"].includes(x.judul))) {
      ok(g.call("trainer.materi.hapus", s.t1Login, { id: m.id }));
    }
    const file = [...g.files.values()].find((x) => x.name === "modul.pdf");
    assert.equal(file.sharing, "ANYONE_WITH_LINK/VIEW");
    s.materiFile = f.id;

    const materi = ok(g.call("siswa.materi", loginSiswa(), {}));
    assert.deepEqual(materi.map((m) => m.judul).sort(), ["Modul Bab 1", "Video Eksponen"]);
    assert.ok(materi.find((m) => m.judul === "Modul Bab 1").url.includes(file.id));
  });

  function loginSiswa() {
    if (!s.ahmad) {
      const t = s.sAhmadLogin;
      ok(g.call("auth.gantiSandi", t, { sandiLama: s.sAhmadSandi, sandiBaru: "ahmad123", konfirmasi: "ahmad123" }));
      s.ahmad = t;
    }
    return s.ahmad;
  }

  it("kuis: siswa tidak melihat kunci, PG dinilai otomatis, esai dinilai trainer, statistik & analisis butir", () => {
    const soal = [
      { tipe: "PG", pertanyaan: "2³ = ?", opsi: ["6", "8", "9"], kunci: 1, bobot: 1, pembahasan: "2×2×2" },
      { tipe: "PG", pertanyaan: "²log 8 = ?", opsi: ["2", "3", "4"], kunci: 1, bobot: 1 },
      { tipe: "ESAI", pertanyaan: "Jelaskan sifat aᵐ·aⁿ", bobot: 2 },
    ];
    err(g.call("trainer.evaluasi.simpan", s.t1Login, { kelasId: s.kA, judul: "Kosong", tipe: "KUIS", terbit: true, soal: [] }), /minimal satu soal/);
    err(g.call("trainer.evaluasi.simpan", s.t1Login, { kelasId: s.kA, judul: "Salah", tipe: "KUIS", soal: [{ tipe: "PG", pertanyaan: "?", opsi: ["a"], kunci: 0 }] }), /minimal 2 pilihan/);
    s.kuis = ok(g.call("trainer.evaluasi.simpan", s.t1Login, { kelasId: s.kA, mapel: "Matematika", judul: "Kuis Eksponen", tipe: "KUIS", durasiMenit: 30, kkm: 70, tampilkanKunci: true, terbit: true, soal })).id;

    const siswa = loginSiswa();
    const daftar = ok(g.call("siswa.evaluasi", siswa, {}));
    assert.equal(daftar.find((e) => e.id === s.kuis).statusSaya, "TERBUKA");
    const mulai = ok(g.call("siswa.evaluasi.mulai", siswa, { id: s.kuis }));
    assert.equal(mulai.statusSaya, "DIKERJAKAN");
    assert.equal(mulai.soal.length, 3);
    assert.ok(mulai.soal.every((q) => q.kunci === undefined && q.pembahasan === undefined), "kunci tidak dikirim ke siswa");
    assert.ok(mulai.batasWaktu);
    const id = (t) => mulai.soal.find((q) => q.pertanyaan.startsWith(t)).id;
    const kirim = ok(g.call("siswa.evaluasi.kirim", siswa, { id: s.kuis, jawaban: { [id("2³")]: 1, [id("²log")]: 0, [id("Jelaskan")]: "aᵐ·aⁿ = aᵐ⁺ⁿ" } }));
    assert.equal(kirim.status, "DIKUMPULKAN");
    assert.equal(kirim.nilaiAkhir, null, "menunggu penilaian esai");
    err(g.call("siswa.evaluasi.kirim", siswa, { id: s.kuis, jawaban: {} }), /sudah dikumpulkan/);

    const hasil = ok(g.call("trainer.evaluasi.hasil", s.t1Login, { id: s.kuis }));
    const baris = hasil.baris.find((b) => b.username === "007");
    assert.equal(baris.status, "DIKUMPULKAN");
    assert.equal(baris.nilaiOtomatis, 25);
    assert.equal(hasil.analisisButir.length, 2);
    assert.equal(hasil.analisisButir.find((a) => a.pertanyaan === "2³ = ?").persenBenar, 100);
    const beranda = ok(g.call("trainer.beranda", s.t1Login, {}));
    assert.ok(beranda.perluDinilai.some((p) => p.id === baris.jawabanId));

    ok(g.call("trainer.jawaban.nilai", s.t1Login, { id: baris.jawabanId, skorEsai: { [id("Jelaskan")]: 2 }, umpanBalik: "Bagus" }));
    const h2 = ok(g.call("trainer.evaluasi.hasil", s.t1Login, { id: s.kuis }));
    assert.equal(h2.baris.find((b) => b.username === "007").nilaiAkhir, 75);
    assert.equal(h2.statistik.rataRata, 75);
    assert.equal(h2.statistik.tuntas, 1);

    const detail = ok(g.call("siswa.evaluasi.detail", siswa, { id: s.kuis }));
    assert.equal(detail.statusSaya, "DINILAI");
    assert.equal(detail.jawaban.nilaiAkhir, 75);
    assert.equal(detail.soal.find((q) => q.pertanyaan === "2³ = ?").kunci, 1, "kunci tampil setelah dinilai");
    assert.equal(detail.jawaban.umpanBalik, "Bagus");

    // Trainer memperbaiki kunci soal 2 → nilai dihitung ulang otomatis
    const ed = ok(g.call("trainer.evaluasi.detail", s.t1Login, { id: s.kuis }));
    const soalBaru = ed.soal.map((q) => (q.pertanyaan.startsWith("²log") ? { ...q, kunci: 0 } : q));
    ok(g.call("trainer.evaluasi.simpan", s.t1Login, { ...ed.evaluasi, mulai: ed.evaluasi.mulaiLokal, tenggat: ed.evaluasi.tenggatLokal, soal: soalBaru }));
    assert.equal(ok(g.call("trainer.evaluasi.hasil", s.t1Login, { id: s.kuis })).baris.find((b) => b.username === "007").nilaiAkhir, 100);

    const eks = ok(g.call("trainer.evaluasi.ekspor", s.t1Login, { id: s.kuis }));
    assert.match(eks.url, /spreadsheets/);
    const sheetEkspor = [...g.spreadsheets.values()].find((x) => x.name.startsWith("Nilai Kuis Eksponen"));
    const sh = sheetEkspor.sheets[0];
    assert.equal(sh.raw(1)[0], "No");
    const rows = [2, 3, 4, 5].map((r) => sh.raw(r));
    assert.ok(rows.some((r) => r[2] === "007"), "username berawalan nol tetap teks");
    assert.ok(rows.some((r) => r[1] === '=HYPERLINK("http://jahat")'), "nama berawalan = tidak menjadi rumus di file ekspor");
  });

  it("kuis berwaktu: waktu habis → jawaban tidak diterima & otomasi harian menutup percobaan", () => {
    const kuis2 = ok(g.call("trainer.evaluasi.simpan", s.t1Login, { kelasId: s.kA, judul: "Kuis Kilat", tipe: "KUIS", durasiMenit: 5, terbit: true, soal: [{ tipe: "PG", pertanyaan: "1+1", opsi: ["1", "2"], kunci: 1 }] })).id;
    const siti = login("siti", "siti1234");
    ok(g.call("auth.gantiSandi", siti, { sandiLama: "siti1234", sandiBaru: "sitiBaru1", konfirmasi: "sitiBaru1" }));
    const mulai = ok(g.call("siswa.evaluasi.mulai", siti, { id: kuis2 }));
    // Majukan waktu mulai 1 jam ke belakang langsung di Sheets
    const sh = g.sheet("Jawaban");
    const header = sh.raw(1);
    for (let r = 2; r <= sh.getLastRow(); r++) {
      if (sh.raw(r)[header.indexOf("evaluasiId")] === kuis2) sh.getRange(r, header.indexOf("mulai") + 1).setValue("'" + new Date(Date.now() - 3600e3).toISOString());
    }
    g.cacheStore.clear();
    const kirim = ok(g.call("siswa.evaluasi.kirim", siti, { id: kuis2, jawaban: { [mulai.soal[0].id]: 1 } }));
    assert.equal(kirim.waktuHabis, true);
    assert.equal(kirim.nilaiAkhir, 0);

    const budi = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" })).find((u) => u.username === "formula");
    assert.ok(budi);
    const harian = ok(g.call("admin.otomasi.jalankan", s.admin, { jenis: "harian" }));
    assert.equal(typeof harian.sesiDibersihkan, "number");
  });

  it("tugas dengan unggah file; trainer menilai; reset agar siswa mengerjakan ulang", () => {
    const tugas = ok(g.call("trainer.evaluasi.simpan", s.t1Login, { kelasId: s.kA, judul: "Tugas Logaritma", tipe: "TUGAS", deskripsi: "Kerjakan hal. 20", terbit: true })).id;
    const siswa = loginSiswa();
    err(g.call("siswa.evaluasi.kirim", siswa, { id: tugas }), /Isi jawaban/);
    ok(g.call("siswa.evaluasi.kirim", siswa, { id: tugas, teks: "Jawaban saya", file: { nama: "jawaban.pdf", mime: "application/pdf", data: PDF_B64 } }));
    const det = ok(g.call("siswa.evaluasi.detail", siswa, { id: tugas }));
    assert.equal(det.jawaban.namaFile, "jawaban.pdf");
    const hasil = ok(g.call("trainer.evaluasi.hasil", s.t1Login, { id: tugas }));
    const j = hasil.baris.find((b) => b.username === "007");
    err(g.call("trainer.jawaban.nilai", s.t1Login, { id: j.jawabanId }), /Isi nilai/);
    ok(g.call("trainer.jawaban.nilai", s.t1Login, { id: j.jawabanId, nilaiManual: 88, umpanBalik: "Rapi" }));
    err(g.call("siswa.evaluasi.kirim", siswa, { id: tugas, teks: "ubah" }), /sudah dinilai/);
    ok(g.call("trainer.jawaban.reset", s.t1Login, { id: j.jawabanId }));
    assert.equal(ok(g.call("siswa.evaluasi.detail", siswa, { id: tugas })).statusSaya, "TERBUKA");
    assert.equal([...g.files.values()].find((f) => f.name === "jawaban.pdf").trashed, true);
  });

  it("presensi & jurnal pertemuan hari ini, rekap nilai kelas, jadwal siswa", () => {
    const hari = g.today();
    const m = ok(g.call("admin.pertemuan.simpan", s.admin, { kelasId: s.kA, tanggal: hari, mulai: "06:00", selesai: "07:00", mapel: "Kelas tambahan", trainerId: s.t1, ruangId: "AUTO" }));
    const pres = ok(g.call("trainer.presensi", s.t1Login, { pertemuanId: m.id }));
    assert.ok(pres.siswa.length >= 3);
    const data = pres.siswa.map((x, i) => ({ siswaId: x.id, status: i === 0 ? "S" : "H" }));
    ok(g.call("trainer.presensi.simpan", s.t1Login, { pertemuanId: m.id, data, jurnal: "Membahas latihan soal" }));
    const jad = ok(g.call("trainer.jadwal", s.t1Login, { dari: hari, sampai: hari })).find((x) => x.id === m.id);
    assert.equal(jad.status, "SELESAI");
    assert.equal(jad.jurnal, "Membahas latihan soal");
    const rekap = ok(g.call("trainer.rekap", s.t1Login, { kelasId: s.kA }));
    const ahmad = rekap.baris.find((b) => b.username === "007");
    assert.equal(rekap.pertemuanTercatat, 1);
    assert.ok(ahmad.hadir + ahmad.sakit === 1);
    ok(g.call("trainer.rekap.ekspor", s.t1Login, { kelasId: s.kA }));
    const jadwalSiswa = ok(g.call("siswa.jadwal", loginSiswa(), {}));
    assert.ok(jadwalSiswa.some((x) => x.id === m.id && x.presensiSaya));
    err(g.call("trainer.presensi", login("dimas", "dimas123"), { pertemuanId: m.id }), /ganti kata sandi/i);
  });

  it("hak akses antarperan", () => {
    const siswa = loginSiswa();
    err(g.call("admin.pengguna", siswa, {}), /tidak memiliki akses/);
    err(g.call("trainer.materi", siswa, {}), /tidak memiliki akses/);
    err(g.call("admin.kelas", s.t1Login, {}), /tidak memiliki akses/);
    err(g.call("trainer.evaluasi.hasil", s.t1Login, { id: "tidak-ada" }), /tidak ditemukan/);
    const budiId = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" })).find((u) => u.username === "budi").id;
    const reset = ok(g.call("admin.pengguna.resetSandi", s.admin, { id: budiId }));
    const budi = loginBaru("budi", reset.sandi, "budiBaru1");
    // Siswa X-B tidak dapat melihat kuis kelas X-A
    err(g.call("siswa.evaluasi.detail", budi, { id: s.kuis }), /tidak ditemukan/);
  });

  it("admin menonaktifkan & menghapus siswa, menghapus kelas beserta datanya", () => {
    const siti = ok(g.call("admin.pengguna", s.admin, { peran: "SISWA" })).find((u) => u.username === "siti");
    ok(g.call("admin.pengguna.hapus", s.admin, { id: siti.id }));
    err(g.call("auth.login", null, { username: "siti", sandi: "sitiBaru1" }), /dinonaktifkan/);
    const sebelum = g.sheet("Jawaban").getLastRow();
    const hapus = ok(g.call("admin.pengguna.hapus", s.admin, { id: siti.id, permanen: true }));
    assert.ok(hapus.ringkasan.jawaban >= 1);
    assert.ok(g.sheet("Jawaban").getLastRow() < sebelum);
    err(g.call("admin.pengguna.hapus", s.admin, { id: ok(g.call("auth.saya", s.admin, {})).user.id }), /akun sendiri/);

    err(g.call("admin.kelas.hapus", s.admin, { id: s.kB, konfirmasi: "salah" }), /Ketik nama kelas/);
    const r = ok(g.call("admin.kelas.hapus", s.admin, { id: s.kB, konfirmasi: "X-B" }));
    assert.ok(r.pola >= 1 && r.pertemuan >= 1);
    assert.equal(ok(g.call("admin.pertemuan", s.admin, { dari: g.today(), sampai: g.ctx.logicAddDays_(g.today(), 27) })).pertemuan.filter((m) => m.kelasId === s.kB).length, 0);
  });

  it("otomasi: memasang/melepas pemicu waktu dan menjalankan otomasi mingguan", () => {
    const st = ok(g.call("admin.otomasi.atur", s.admin, { mingguan: true, hariMingguan: 7, jamMingguan: 20, harian: true, jamHarian: 1 }));
    assert.equal(st.mingguan && st.harian, true);
    // otomasiPengingat (pengingat les 10 menit) sudah dipasang oleh setup dan tidak tersentuh pengaturan ini.
    const waktu = () => g.triggers.filter((t) => t.getEventType() === "CLOCK").map((t) => t.fn).sort();
    assert.deepEqual(waktu(), ["otomasiHarian", "otomasiMingguan", "otomasiPengingat"]);
    // Pemicu saat Spreadsheet diubah langsung (cache tabel dibuang).
    assert.deepEqual(g.triggers.filter((t) => t.getEventType() === "ON_CHANGE").map((t) => [t.fn, t.spreadsheet]), [["otomasiPerubahan", g.db().getId()]]);
    assert.equal(g.triggers.find((t) => t.fn === "otomasiMingguan").day, "SUNDAY");
    ok(g.call("admin.otomasi.atur", s.admin, { mingguan: false, harian: true, jamHarian: 2 }));
    assert.deepEqual(waktu(), ["otomasiHarian", "otomasiPengingat"]);
    const hasil = g.ctx.otomasiMingguan();
    assert.equal(typeof hasil.dibuat, "number");
    const peng = ok(g.call("admin.pengaturan", s.admin, {}));
    assert.ok(peng.pengaturan.otomasiTerakhirMingguan);
    assert.match(peng.info.spreadsheetUrl, /spreadsheets/);
    const log = ok(g.call("admin.log", s.admin, {}));
    assert.ok(log.some((l) => l.aksi === "OTOMASI_MINGGUAN"));
  });

  it("pengaturan rotasi & minggu ke depan; ubah data langsung di Sheets terbaca aplikasi", () => {
    ok(g.call("admin.pengaturan.simpan", s.admin, { namaLembaga: "Bimbel Nura", mingguKeDepan: 6, unitRotasi: "PERTEMUAN", sinkronOtomatis: true, tandaiSelesaiOtomatis: true, kkmDefault: 75 }));
    assert.equal(ok(g.call("app.info", null, {})).nama, "Bimbel Nura");
    const r = ok(g.call("admin.jadwal.buat", s.admin, {}));
    assert.ok(r.sampai >= g.ctx.logicAddDays_(g.today(), 41));
    err(g.call("admin.pengaturan.simpan", s.admin, { namaLembaga: "x", mingguKeDepan: 20, unitRotasi: "MINGGUAN", kkmDefault: 70 }), /maksimal 12/);

    // Admin mengganti nama ruang langsung di Google Sheets (penanganan manual)
    const sh = g.sheet("Ruang");
    const header = sh.raw(1);
    sh.getRange(2, header.indexOf("nama") + 1).setValue("Ruang A (Lt. 2)");
    g.ctx.onEdit({ range: { getSheet: () => sh } });
    assert.ok(ok(g.call("admin.ruang", s.admin, {})).some((x) => x.nama === "Ruang A (Lt. 2)"));
  });
});

describe("Lupa kata sandi admin (menu Nura LMS → Atur ulang sandi admin)", () => {
  const g = createGas();
  const logBaru = (fn) => {
    g.logs.length = 0;
    fn();
    return g.logs.join("\n");
  };
  const sandiDariLog = (teks) => teks.match(/Kata sandi sementara: (\S+)/)[1];
  const masuk = (sandi) => g.call("auth.login", null, { username: "admin", sandi });
  let tokenLama;

  it("setup ulang tidak membuat sandi baru, tetapi menunjuk ke menu atur ulang", () => {
    const awal = logBaru(() => g.ctx.setup()).match(/kata sandi: (\S+)/)[1];
    const t = masuk(awal).data.token;
    assert.equal(g.call("admin.beranda", t, {}).kode, "GANTI_SANDI");
    const ulang = logBaru(() => g.ctx.setup());
    assert.doesNotMatch(ulang, /AKUN ADMIN DIBUAT/);
    assert.match(ulang, /Atur ulang sandi admin/);
    tokenLama = t;
  });

  it("hanya pemilik/editor; sandi tidak dikembalikan ke pemanggil; sesi lama berakhir; blokir login dibuka", () => {
    for (const [akun, pola] of [["", /Hanya dapat dijalankan/], ["orang.lain@contoh.id", /tidak berhak/]]) {
      g.users.active = akun;
      try {
        assert.throws(() => g.ctx.menuSandiAdmin(), pola);
      } finally {
        g.users.active = "pemilik@contoh.id";
      }
    }
    for (let i = 0; i < 7; i++) masuk("tebakan-salah");
    assert.match(masuk("tebakan-salah").error, /Terlalu banyak/);

    let hasil = "belum";
    const teks = logBaru(() => (hasil = g.ctx.menuSandiAdmin()));
    assert.equal(hasil, undefined, "kata sandi hanya di dialog/log");
    const sandi = sandiDariLog(teks);
    assert.equal(g.call("admin.beranda", tokenLama, {}).kode, "AUTH", "sesi lama diakhiri");
    const r = masuk(sandi);
    assert.equal(r.ok, true, r.error);
    assert.equal(g.call("admin.beranda", r.data.token, {}).kode, "GANTI_SANDI", "wajib ganti sandi");
  });

  it("admin nonaktif diaktifkan kembali; bila tidak ada admin sama sekali, akun admin dibuat", () => {
    g.ctx.dbReset_();
    const id = g.ctx.dbFilter_("Pengguna", (u) => u.username === "admin")[0].id;
    g.ctx.dbPastikanModeTulis_();
    g.ctx.dbUbah_("Pengguna", id, { aktif: false });
    g.ctx.dbReset_();
    const aktifLagi = masuk(sandiDariLog(logBaru(() => g.ctx.menuSandiAdmin())));
    assert.equal(aktifLagi.ok, true, aktifLagi.error);

    g.sheet("Pengguna").deleteRow(2);
    g.ctx.dbReset_();
    const r = masuk(sandiDariLog(logBaru(() => g.ctx.menuSandiAdmin())));
    assert.equal(r.ok, true, r.error);
    assert.equal(r.data.user.peran, "ADMIN");
  });
});
