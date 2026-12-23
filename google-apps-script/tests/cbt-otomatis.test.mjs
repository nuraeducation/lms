/**
 * Tes server CBT otomatis (v1.13): file soal di Evaluasi dibaca staf, file sumber tidak bocor ke siswa,
 * gambar di dalam teks soal ([GAMBAR n]), salin gambar dari tautan, status pembaca Google Drive,
 * dan aturan "terjawab" & rekap Benar/Salah/Kosong seperti model CBT Try Out.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

describe("CBT otomatis dari file Evaluasi (server)", () => {
  const g = createGas();
  const t = {};
  let kelas = "";
  const ok = (res, msg) => {
    assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
    return res.data;
  };
  const gagal = (res, re) => {
    assert.equal(res.ok, false, "seharusnya ditolak");
    assert.match(res.error, re);
  };
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const unggah = (nama, isi, untuk = "EVALUASI", mime = "", tok = t.rina) => ok(g.call("file.unggah", tok, { file: { nama, mime, data: Buffer.from(isi).toString("base64") }, untuk }));
  const gambar = (nama) => unggah(nama, PNG, "EVALUASI", "image/png");
  const dasar = (tambah) => ({ kelasId: kelas, judul: "Ujian", tipe: "KUIS", cbt: true, terbit: true, soal: [], ...tambah });
  const simpan = (p, tok = t.rina) => ok(g.call("trainer.evaluasi.simpan", tok, p)).id;
  const detail = (id) => ok(g.call("trainer.evaluasi.detail", t.rina, { id }));
  const file = (id) => g.files.get(id);

  before(() => {
    seedDemo(g);
    t.rina = masuk("rina", "trainer123");
    t.admin = masuk("admin", "admin123");
    t.siswa = masuk("ahmad", "siswa123");
    kelas = ok(g.call("trainer.kelas", t.rina)).find((k) => /X IPA 1/.test(k.nama)).id;
  });

  it("lampiran Tugas dibaca staf per potongan; siswa & file di luar evaluasi ditolak", () => {
    const isi = Buffer.alloc(300, "soal PDF ");
    const l = unggah("Latihan.pdf", isi, "EVALUASI", "application/pdf");
    const id = simpan({ kelasId: kelas, judul: "Latihan 1", tipe: "TUGAS", terbit: true, lampiran: [l] });
    const r = ok(g.call("trainer.evaluasi.berkas", t.rina, { evaluasiId: id, fileId: l.fileId }));
    assert.deepEqual([r.nama, r.mime, r.ukuran, r.awal, r.selesai], ["Latihan.pdf", "application/pdf", 300, 0, true]);
    assert.deepEqual(Buffer.from(r.data, "base64"), isi);
    gagal(g.call("trainer.evaluasi.berkas", t.rina, { evaluasiId: id, fileId: "flTidakAda" }), /tidak ditemukan di evaluasi ini/);
    gagal(g.call("trainer.evaluasi.berkas", t.siswa, { evaluasiId: id, fileId: l.fileId }), /akses/);
    gagal(g.call("trainer.evaluasi.berkas", t.rina, { fileId: l.fileId.replace(/\d+$/, "99999") }), /kedaluwarsa atau tidak valid/);
    // Unggahan baru milik sendiri dapat dibaca sebelum evaluasinya disimpan; milik orang lain tidak.
    const baru = unggah("Baru.doc", "isi", "EVALUASI", "application/msword");
    assert.equal(ok(g.call("trainer.evaluasi.berkas", t.rina, { fileId: baru.fileId })).nama, "Baru.doc");
    gagal(g.call("trainer.evaluasi.berkas", t.admin, { fileId: baru.fileId }), /kedaluwarsa atau tidak valid/);
  });

  it("file besar dibaca per rentang lewat Drive API, dan tetap terbaca bila Drive API belum aktif", () => {
    g.ctx.POTONGAN_BACA_BYTE = 1000;
    try {
      const isi = Buffer.from(Array.from({ length: 2500 }, (_, i) => i % 251));
      const l = unggah("Besar.pdf", isi, "EVALUASI", "application/pdf");
      const ambil = () => {
        const bagian = [];
        let awal = 0;
        for (let n = 0; n < 5; n++) {
          const r = ok(g.call("trainer.evaluasi.berkas", t.rina, { fileId: l.fileId, awal }));
          bagian.push(Buffer.from(r.data, "base64"));
          awal += bagian.at(-1).length;
          if (r.selesai) return { isi: Buffer.concat(bagian), n: n + 1 };
        }
        throw new Error("tidak selesai");
      };
      const n0 = g.driveApi.permintaan.length;
      assert.deepEqual(ambil(), { isi, n: 3 });
      assert.deepEqual(
        g.driveApi.permintaan.slice(n0).map((x) => x.headers.Range),
        ["bytes=0-999", "bytes=1000-1999", "bytes=2000-2999"],
      );
      g.driveApi.aktif = false;
      assert.deepEqual(ambil(), { isi, n: 3 });
      g.driveApi.blobMaks = 2000;
      gagal(g.call("trainer.evaluasi.berkas", t.rina, { fileId: l.fileId }), /terlalu besar atau tidak dapat dibaca[\s\S]*perangkat/);
    } finally {
      g.driveApi.aktif = true;
      g.driveApi.blobMaks = 50 * 1024 * 1024;
      g.ctx.POTONGAN_BACA_BYTE = 6 * 1024 * 1024;
    }
  });

  it("file sumber soal: privat, tidak dikirim ke siswa, dilepas → masuk sampah", () => {
    const sumber = unggah("Naskah + kunci.pdf", "rahasia", "SUMBER", "application/pdf");
    assert.equal(file(sumber.fileId).sharing, null, "file sumber tidak dibagikan lewat tautan");
    const id = simpan(dasar({ judul: "Dengan sumber", berkasSumber: [sumber], soal: [{ tipe: "PG", pertanyaan: "1 + 1", opsi: ["1", "2"], kunci: 1 }] }));
    assert.deepEqual(detail(id).evaluasi.berkasSumber, [sumber]);
    for (const aksi of ["siswa.evaluasi", "siswa.beranda"]) assert.doesNotMatch(JSON.stringify(ok(g.call(aksi, t.siswa))), new RegExp(sumber.fileId + "|berkasSumber"));
    assert.doesNotMatch(JSON.stringify(ok(g.call("siswa.evaluasi.detail", t.siswa, { id }))), new RegExp(sumber.fileId + "|berkasSumber"));
    assert.equal(ok(g.call("trainer.evaluasi.berkas", t.rina, { evaluasiId: id, fileId: sumber.fileId })).data, Buffer.from("rahasia").toString("base64"));
    // Tampilan lama yang tidak mengenal berkasSumber tidak menghapusnya.
    const p = dasar({ id, judul: "Dengan sumber", soal: detail(id).soal });
    simpan(p);
    assert.equal(detail(id).evaluasi.berkasSumber.length, 1);
    assert.equal(file(sumber.fileId).trashed, false);
    simpan({ ...p, berkasSumber: [] });
    assert.equal(file(sumber.fileId).trashed, true);
  });

  it("lampiran kuis yang sudah dibaca dipindah menjadi file sumber: tautan berbaginya dicabut", () => {
    const l = unggah("UTS.doc", "isi", "EVALUASI", "application/msword");
    const id = simpan(dasar({ judul: "Pindah", lampiran: [l], terbit: false }));
    assert.equal(file(l.fileId).sharing, "ANYONE_WITH_LINK/VIEW");
    simpan(dasar({ id, judul: "Pindah", lampiran: [], berkasSumber: [l], soal: [{ tipe: "PG", pertanyaan: "x", opsi: ["1", "2"], kunci: 0 }] }));
    const ev = detail(id).evaluasi;
    assert.deepEqual([ev.lampiran, ev.berkasSumber.map((x) => x.fileId)], [[], [l.fileId]]);
    assert.equal(file(l.fileId).sharing, null);
    assert.equal(file(l.fileId).trashed, false);
  });

  it("CBT dari lampiran Tugas: file disalin privat, Tugas asalnya utuh walau CBT dihapus", () => {
    const l = unggah("Tugas.pdf", "isi tugas", "EVALUASI", "application/pdf");
    const tugas = simpan({ kelasId: kelas, judul: "Tugas asal", tipe: "TUGAS", terbit: true, lampiran: [l] });
    const id = simpan(dasar({ judul: "CBT dari tugas", berkasSumber: [{ ...l, dari: tugas }], soal: [{ tipe: "PG", pertanyaan: "x", opsi: ["1", "2"], kunci: 0 }] }));
    const s = detail(id).evaluasi.berkasSumber[0];
    assert.notEqual(s.fileId, l.fileId);
    assert.equal(s.namaFile, "Tugas.pdf");
    assert.equal(file(s.fileId).sharing, null);
    assert.equal(ok(g.call("trainer.evaluasi.berkas", t.rina, { evaluasiId: id, fileId: s.fileId })).data, Buffer.from("isi tugas").toString("base64"));
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id }));
    assert.equal(file(s.fileId).trashed, true, "salinannya ikut dihapus");
    assert.equal(file(l.fileId).trashed, false, "file tugas tetap ada");
    assert.equal(ok(g.call("siswa.evaluasi.detail", t.siswa, { id: tugas })).evaluasi.lampiran.length, 1);
    // fileId karangan dengan "dari" evaluasi lain tidak dapat menyalin file sembarang.
    gagal(g.call("trainer.evaluasi.simpan", t.rina, dasar({ berkasSumber: [{ fileId: "flRahasia", dari: tugas }] , terbit: false })), /tidak ditemukan di evaluasi ini/);
  });

  it("gambar soal: banyak gambar, lebar, penanda bernomor; gambar pembahasan tidak bocor sebelum kunci dibuka", () => {
    const [a, b, c, d] = ["a.png", "b.png", "c.png", "d.png"].map(gambar);
    const id = simpan(
      dasar({
        judul: "Bergambar",
        tampilkanKunci: true,
        soal: [
          {
            tipe: "PG",
            pertanyaan: "Perhatikan [GAMBAR] dan [gambar] berikut!",
            opsi: ["[GAMBAR]", "teks"],
            kunci: 0,
            pembahasan: "Lihat [GAMBAR 4]",
            lampiran: { ...a, lebar: 321.4 },
            gambar: [b, { ...c, lebar: 99999 }, d],
          },
          { tipe: "PG", pertanyaan: "Tanpa penanda", opsi: ["1", "2"], kunci: 0 },
        ],
      }),
    );
    const q = detail(id).soal[0];
    assert.equal(q.pertanyaan, "Perhatikan [GAMBAR 1] dan [GAMBAR 2] berikut!");
    assert.equal(q.opsi[0], "[GAMBAR 3]");
    assert.equal(q.pembahasan, "Lihat [GAMBAR 4]");
    assert.deepEqual([q.lampiran.fileId, q.lampiran.lebar], [a.fileId, 321]);
    assert.deepEqual(q.gambar.map((x) => [x.fileId, x.lebar]), [[b.fileId, undefined], [c.fileId, undefined], [d.fileId, undefined]]);
    // Selama ujian, gambar yang hanya dipakai pembahasan diganti null (nomor gambar tetap).
    const kerja = ok(g.call("siswa.evaluasi.mulai", t.siswa, { id, perangkat: "hp-1" }));
    assert.deepEqual(kerja.soal[0].daftarGambar.map((x) => x && x.fileId), [a.fileId, b.fileId, c.fileId, null]);
    assert.doesNotMatch(JSON.stringify(kerja), new RegExp(d.fileId));
    assert.equal(kerja.soal[1].daftarGambar, undefined);
    ok(g.call("siswa.evaluasi.kirim", t.siswa, { id, perangkat: "hp-1", jawaban: { [kerja.soal[0].id]: 0 } }));
    const hasil = ok(g.call("siswa.evaluasi.detail", t.siswa, { id }));
    assert.equal(hasil.soal[0].daftarGambar[3].fileId, d.fileId);
    assert.deepEqual(hasil.skor.rekap, { benar: 1, salah: 0, kosong: 1, poin: 0, esai: 0 });
    // Gambar yang dilepas dari soal masuk sampah; yang masih dipakai tetap.
    const soal = detail(id).soal;
    soal[0].gambar = [soal[0].gambar[0]];
    soal[0].opsi = ["satu", "dua"];
    soal[0].pembahasan = "";
    simpan(dasar({ id, judul: "Bergambar", soal }));
    assert.deepEqual([a, b, c, d].map((x) => file(x.fileId).trashed), [false, false, true, true]);
  });

  it("gambar pembahasan di urutan pertama (lampiran) juga disembunyikan", () => {
    const a = gambar("kunci.png");
    const id = simpan(dasar({ judul: "Gambar kunci", soal: [{ tipe: "PG", pertanyaan: "x", opsi: ["1", "2"], kunci: 0, pembahasan: "[GAMBAR 1]", lampiran: a }] }));
    const kerja = ok(g.call("siswa.evaluasi.mulai", t.siswa, { id, perangkat: "hp-1" }));
    assert.doesNotMatch(JSON.stringify(kerja), new RegExp(a.fileId));
  });

  it("Benar/Salah dihitung terjawab hanya bila semua pernyataan diisi; rekap benar/salah/kosong", () => {
    const L = g.ctx;
    const bs = { id: "q", tipe: "BS", opsi: ["a", "b", "c"], kunciJamak: [true, false, true], bobot: 3 };
    assert.equal(L.logicSudahDijawab_(bs, [true, null, false]), false);
    assert.equal(L.logicSudahDijawab_(bs, [true, false]), false);
    assert.equal(L.logicSudahDijawab_(bs, [true, false, false]), true);
    const soal = [
      { id: "1", tipe: "PG", opsi: ["a", "b"], kunci: 0, bobot: 1 },
      { id: "2", tipe: "PG", opsi: ["a", "b"], kunci: 0, bobot: 1 },
      { ...bs, id: "3" },
      { id: "4", tipe: "PG", opsi: ["a", "b"], poinOpsi: [1, 5], kunci: 1, bobot: 5 },
      { id: "5", tipe: "ESAI", bobot: 2 },
      { id: "6", tipe: "ISIAN", kunciJamak: ["x"], bobot: 1 },
    ];
    const r = JSON.parse(JSON.stringify(L.logicGradeQuiz_(soal, { 1: 0, 2: 1, 3: [true, null, null], 4: 0, 5: "esai" }, {})));
    assert.deepEqual(r.rekap, { benar: 1, salah: 1, kosong: 2, poin: 1, esai: 1 });
  });

  it("gambar dari tautan (kolom URL Gambar Soal pada database Try Out) disalin ke Drive LMS", () => {
    // Google Drive: salinan dibuat di folder LMS & dibagikan; asalnya tidak diubah.
    const asal = gambar("Grafik asal.png");
    file(asal.fileId).sharing = null;
    const idPanjang = asal.fileId + "abcdefghijklmnopqrstuvwx";
    g.files.set(idPanjang, file(asal.fileId));
    const r = ok(g.call("trainer.soal.gambar", t.rina, { url: "https://drive.google.com/file/d/" + idPanjang + "/view?usp=sharing" }));
    assert.equal(r.namaFile, "Grafik asal.png");
    assert.notEqual(r.fileId, asal.fileId);
    assert.equal(file(r.fileId).sharing, "ANYONE_WITH_LINK/VIEW");
    assert.equal(file(asal.fileId).sharing, null);
    // Situs lain: hanya gambar yang diterima.
    const lama = g.wa.balas;
    g.wa.balas = (req) => (/gambar\.jpg/.test(req.url) ? { kode: 200, isi: "", bytes: PNG, mime: "image/jpeg; charset=binary" } : { kode: 200, isi: "<html>", mime: "text/html" });
    try {
      const u = ok(g.call("trainer.soal.gambar", t.rina, { url: "https://contoh.id/gambar.jpg", nama: "Soal 3.png" }));
      assert.deepEqual([u.namaFile, u.mime, u.ukuran], ["Soal 3.jpg", "image/jpeg", PNG.length]);
      gagal(g.call("trainer.soal.gambar", t.rina, { url: "https://contoh.id/halaman" }), /tidak dapat diambil/);
      gagal(g.call("trainer.soal.gambar", t.rina, { url: "javascript:alert(1)" }), /https:/);
      gagal(g.call("trainer.soal.gambar", t.siswa, { url: "https://contoh.id/gambar.jpg" }), /akses/);
      // Dipakai di soal seperti unggahan biasa.
      const id = simpan(dasar({ judul: "Dari tautan", soal: [{ tipe: "PG", pertanyaan: "x", opsi: ["1", "2"], kunci: 0, lampiran: u }] }));
      assert.equal(detail(id).soal[0].lampiran.fileId, u.fileId);
    } finally {
      g.wa.balas = lama;
    }
  });

  it("status pembaca Google Drive: aktif, atau petunjuk mengaktifkannya (tautan editor hanya untuk admin)", () => {
    const cek = () => g.driveApi.permintaan.filter((x) => /\/about\?/.test(x.url)).length;
    const info = (payload) => ok(g.call("app.info", "", payload)).drive;
    g.driveApi.aktif = false;
    const r = ok(g.call("trainer.soal.layanan", t.rina, {}));
    assert.deepEqual([r.aktif, r.terpasang, r.editor], [false, false, undefined]);
    assert.match(r.pesan, /Drive API\) belum aktif/);
    assert.match(ok(g.call("trainer.soal.layanan", t.admin, {})).editor, /^https:\/\/script\.google\.com\/home\/projects\/\w+\/edit$/);
    // Info publik: hanya bila diminta, tanpa pesan, dan hasil "belum aktif" diingat sebentar agar kuota tidak terpakai.
    assert.equal(info({}), undefined);
    const n = cek();
    assert.deepEqual([info({ layanan: true }), info({ layanan: true })], [{ terpasang: false, aktif: false }, { terpasang: false, aktif: false }]);
    assert.equal(cek(), n);
    g.driveApi.aktif = true;
    assert.equal(ok(g.call("trainer.soal.layanan", t.rina, {})).aktif, false);
    assert.deepEqual(ok(g.call("trainer.soal.layanan", t.rina, { ulang: true })), { terpasang: false, aktif: true, pesan: "" });
    assert.deepEqual(info({ layanan: true }), { terpasang: false, aktif: true });
    // Dimatikan lagi: percobaan membaca yang gagal membuat keadaannya diperiksa ulang.
    g.driveApi.aktif = false;
    gagal(g.call("trainer.soal.konversi", t.rina, { file: { nama: "scan.pdf", mime: "application/pdf", data: Buffer.from("x").toString("base64") } }), /Drive API/);
    assert.equal(info({ layanan: true }).aktif, false);
    g.driveApi.aktif = true;
    gagal(g.call("trainer.soal.layanan", t.siswa), /akses/);
  });

  it("tipe TUGAS tidak menyimpan file sumber; kuis diubah menjadi tugas membuang file sumbernya", () => {
    const s = unggah("a.pdf", "x", "SUMBER");
    const id = simpan(dasar({ judul: "Jadi tugas", terbit: false, berkasSumber: [s] }));
    simpan({ id, kelasId: kelas, judul: "Jadi tugas", tipe: "TUGAS", berkasSumber: [s] });
    assert.deepEqual(detail(id).evaluasi.berkasSumber, []);
    assert.equal(file(s.fileId).trashed, true);
  });
});
