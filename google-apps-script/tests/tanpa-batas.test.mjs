/**
 * Tes v1.9.1 "tanpa batas": teks soal/pilihan/pembahasan/jawaban sepanjang apa pun (melebihi batas
 * 50.000 karakter per sel Google Sheets), lampiran tanpa batas jumlah, dan unggahan file tanpa batas
 * ukuran lewat unggahan bertahap (resumable upload) Google Drive.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

const ok = (res, msg) => {
  assert.equal(res.ok, true, (msg || "") + " → " + (res.error || ""));
  return res.data;
};
const err = (res, pola) => {
  assert.equal(res.ok, false, "seharusnya gagal");
  if (pola) assert.match(res.error, pola);
  return res;
};
const KB = 1024;

describe("Tanpa batas: teks panjang & unggahan besar", () => {
  const g = createGas();
  const t = {};
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const barisTp = () => g.sheet("TeksPanjang").getLastRow() - 1;
  /** Unggah bertahap seperti peramban: mulai, lalu kirim potongan sesuai ukuran dari server. */
  const unggah = (tok, buf, nama, untuk, evaluasiId, opsi = {}) => {
    const s = ok(g.call("file.bertahap.mulai", tok, { nama, mime: opsi.mime || "application/octet-stream", ukuran: buf.length, untuk, evaluasiId }));
    let awal = 0;
    for (let n = 0; n < 1000; n++) {
      const r = ok(g.call("file.bertahap.kirim", tok, { id: s.id, awal, data: buf.subarray(awal, awal + s.potongan).toString("base64") }));
      if (r.selesai) return r.hasil;
      awal = r.diterima;
    }
    throw new Error("unggahan tidak selesai");
  };

  before(() => {
    t.demo = seedDemo(g);
    t.rina = masuk("rina", "trainer123");
    t.rizky = masuk("rizky", "siswa123");
    t.admin = masuk("admin", "admin123");
    // Potongan kecil agar tes cepat (aslinya 8 MB); tetap kelipatan 256 KB seperti aturan Drive.
    g.ctx.POTONGAN_UNGGAH_BYTE = 256 * KB;
  });

  it("soal, pilihan, pembahasan, kunci isian, dan petunjuk sepanjang apa pun tersimpan utuh", () => {
    const wacana = "Bacalah teks berikut. " + "Pada suatu hari 😀 si Kancil berjalan di hutan. ".repeat(3000); // ±150.000 karakter
    const pilihanPanjang = "1) " + "pilihan panjang ".repeat(4000); // ±64.000 karakter, diawali angka
    const bahas = "=" + "pembahasan rinci ".repeat(5000);
    const petunjuk = "Petunjuk umum. ".repeat(6000);
    const isian = "jawaban isian yang sangat panjang ".repeat(10);
    const r = ok(
      g.call("trainer.evaluasi.simpan", t.rina, {
        kelasId: t.demo.kelas.kU, judul: "Ujian teks panjang", tipe: "KUIS", cbt: true, terbit: true, durasiMenit: 60, deskripsi: petunjuk,
        soal: [
          { tipe: "PG", pertanyaan: wacana, opsi: [pilihanPanjang, "B singkat", "C", "D", "E"], kunci: 0, pembahasan: bahas },
          { tipe: "ISIAN", pertanyaan: "Isian dengan kunci panjang", kunciJamak: [isian, "alternatif 2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] },
          { tipe: "ESAI", pertanyaan: "Jelaskan " + "x".repeat(60000) },
        ],
      }),
    );
    t.ev = r.id;
    assert.ok(barisTp() >= 8, "teks panjang dipindah ke tab TeksPanjang: " + barisTp());
    const d = ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id }));
    assert.equal(d.evaluasi.deskripsi, petunjuk.trim());
    assert.equal(d.soal[0].pertanyaan, wacana.trim());
    assert.equal(d.soal[0].opsi[0], pilihanPanjang.trim());
    assert.equal(d.soal[0].pembahasan, bahas.trim());
    assert.equal(d.soal[1].kunciJamak.length, 12, "variasi jawaban isian tidak dibatasi 10");
    assert.equal(d.soal[1].kunciJamak[0], isian.trim());
    assert.equal(d.soal[2].pertanyaan.length, "Jelaskan ".length + 60000);
    // Tidak ada sel yang melebihi batas Google Sheets (harness menolak seperti Sheets sungguhan).
    for (const nama of ["Soal", "Evaluasi"]) {
      const sh = g.sheet(nama);
      const isi = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
      assert.ok(isi.every((b) => b.every((v) => String(v).length <= 50000)));
    }
  });

  it("siswa melihat soal utuh, dan jawaban esai/isian panjang tidak dipotong", () => {
    ok(g.call("siswa.evaluasi.mulai", t.rizky, { id: t.ev, perangkat: "HP-RIZKY" }));
    const det = ok(g.call("siswa.evaluasi.detail", t.rizky, { id: t.ev, perangkat: "HP-RIZKY" }));
    const soal = det.soal || (det.cbt && det.cbt.soal) || [];
    assert.ok(soal.some((q) => q.pertanyaan.length > 140000), "soal panjang sampai ke siswa utuh");
    const esaiId = soal.find((q) => q.tipe === "ESAI").id;
    const isianId = soal.find((q) => q.tipe === "ISIAN").id;
    const jawabEsai = "Jawaban esai panjang. ".repeat(4000); // ±88.000 karakter
    const jawabIsian = "jawaban isian yang sangat panjang ".repeat(10).trim();
    ok(g.call("siswa.evaluasi.kirim", t.rizky, { id: t.ev, perangkat: "HP-RIZKY", selesai: true, jawaban: { [esaiId]: jawabEsai, [isianId]: jawabIsian } }));
    g.ctx.dbReset_();
    const j = JSON.parse(JSON.stringify(g.ctx.dbFilter_("Jawaban", (x) => x.evaluasiId === t.ev && x.siswaId)))[0];
    g.ctx.dbReset_();
    assert.equal(j.jawaban[esaiId], jawabEsai, "jawaban esai > 5.000 karakter tersimpan utuh");
    assert.equal(j.jawaban[isianId], jawabIsian);
  });

  it("teks panjang yang diubah atau dihapus tidak meninggalkan sisa di tab TeksPanjang", () => {
    const d = ok(g.call("trainer.evaluasi.detail", t.rina, { id: t.ev }));
    const sebelum = barisTp();
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id: t.ev }));
    assert.ok(barisTp() < sebelum, "potongan teks ikut terhapus");
    assert.equal(d.soal.length, 3);
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "Pendek", tipe: "KUIS", terbit: false, durasiMenit: 10, deskripsi: "y".repeat(70000), soal: [{ tipe: "ESAI", pertanyaan: "z".repeat(90000) }] }));
    const ada = barisTp();
    ok(g.call("trainer.evaluasi.simpan", t.rina, { id: r.id, kelasId: t.demo.kelas.kU, judul: "Pendek", tipe: "KUIS", terbit: false, durasiMenit: 10, deskripsi: "pendek", soal: [{ tipe: "ESAI", pertanyaan: "pendek" }] }));
    assert.ok(barisTp() < ada);
    ok(g.call("trainer.evaluasi.hapus", t.rina, { id: r.id }));
    assert.equal(barisTp(), 0, "tab TeksPanjang bersih");
  });

  it("unggahan bertahap: lampiran besar terkirim per potongan 256 KB kelipatan, dibagikan dengan tautan, dan dapat dilampirkan", () => {
    const buf = Buffer.alloc(700 * KB + 123, 7);
    const awalPermintaan = g.driveApi.permintaan.length;
    const meta = unggah(t.rina, buf, "video pembahasan.mp4", "EVALUASI", "", { mime: "video/mp4" });
    assert.equal(meta.namaFile, "video pembahasan.mp4");
    assert.equal(meta.ukuran, buf.length);
    assert.equal(meta.mime, "video/mp4");
    const rentang = g.driveApi.permintaan.slice(awalPermintaan).filter((x) => x.rentang).map((x) => x.rentang);
    assert.deepEqual(rentang, [`bytes 0-262143/${buf.length}`, `bytes 262144-524287/${buf.length}`, `bytes 524288-${buf.length - 1}/${buf.length}`]);
    assert.equal(g.files.get(meta.fileId).sharing, "ANYONE_WITH_LINK/VIEW");
    assert.equal(g.driveApi.isiFile.get(meta.fileId).equals(buf), true, "isi file utuh");
    // Lebih dari 10 lampiran per evaluasi kini diterima.
    const lampiran = [meta];
    for (let i = 0; i < 11; i++) lampiran.push(ok(g.call("file.unggah", t.rina, { untuk: "EVALUASI", file: { nama: "lembar" + i + ".pdf", mime: "application/pdf", data: "JVBERi0=" } })));
    const r = ok(g.call("trainer.evaluasi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "Banyak lampiran", tipe: "TUGAS", terbit: true, lampiran }));
    const d = ok(g.call("trainer.evaluasi.detail", t.rina, { id: r.id }));
    assert.equal(d.evaluasi.lampiran.length, 12);
    t.tugas = r.id;
  });

  it("posisi potongan yang tidak cocok dijawab dengan posisi yang benar (melanjutkan unggahan)", () => {
    const buf = Buffer.alloc(600 * KB, 3);
    const s = ok(g.call("file.bertahap.mulai", t.rina, { nama: "modul.pdf", mime: "application/pdf", ukuran: buf.length, untuk: "MATERI" }));
    let r = ok(g.call("file.bertahap.kirim", t.rina, { id: s.id, awal: 0, data: buf.subarray(0, s.potongan).toString("base64") }));
    assert.deepEqual(r, { selesai: false, diterima: 256 * KB });
    r = ok(g.call("file.bertahap.kirim", t.rina, { id: s.id, awal: 0, data: buf.subarray(0, s.potongan).toString("base64") }));
    assert.deepEqual(r, { selesai: false, diterima: 256 * KB }, "potongan ganda diabaikan");
    err(g.call("file.bertahap.kirim", t.rizky, { id: s.id, awal: 256 * KB, data: "AAAA" }), /Sesi unggahan sudah berakhir/);
    let awal = r.diterima;
    while (!(r = ok(g.call("file.bertahap.kirim", t.rina, { id: s.id, awal, data: buf.subarray(awal, awal + s.potongan).toString("base64") }))).selesai) awal = r.diterima;
    t.fileMateri = r.hasil;
  });

  it("materi & tugas memakai file yang diunggah bertahap; file milik orang lain atau tujuan lain ditolak", () => {
    const m = ok(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "Modul besar", tipe: "FILE", terbit: true, file: { fileId: t.fileMateri.fileId } }));
    const daftar = ok(g.call("trainer.materi", t.rina, {}));
    const materi = daftar.find((x) => x.id === m.id);
    assert.equal(materi.fileId, t.fileMateri.fileId);
    assert.equal(materi.namaFile, "modul.pdf");
    assert.equal(materi.ukuran, 600 * KB);
    // Siswa tidak boleh memulai unggahan untuk materi/lampiran/konversi.
    for (const untuk of ["MATERI", "EVALUASI", "KONVERSI"]) err(g.call("file.bertahap.mulai", t.rizky, { nama: "x.pdf", ukuran: 10, untuk }), /akses/);
    // File tugas siswa (besar) → dikumpulkan; file materi tidak dapat dipakai sebagai file tugas.
    err(g.call("siswa.evaluasi.kirim", t.rizky, { id: t.tugas, teks: "", file: { fileId: t.fileMateri.fileId } }), /kedaluwarsa atau tidak valid/);
    const tugas = unggah(t.rizky, Buffer.alloc(300 * KB, 9), "laporan.pdf", "TUGAS", t.tugas, { mime: "application/pdf" });
    ok(g.call("siswa.evaluasi.kirim", t.rizky, { id: t.tugas, teks: "Terlampir", file: { fileId: tugas.fileId } }));
    err(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kU, judul: "Curang", tipe: "FILE", file: { fileId: tugas.fileId } }), /kedaluwarsa atau tidak valid/);
  });

  it("konversi soal bertahap (PDF besar) dan cadangan teks bila hasil konversi melebihi batas ekspor Google", () => {
    const teks = ["1. Hasil dari 2 + 2 adalah ...", "A. 3", "B. 4", "Kunci: B"].join("\n") + "\n" + "Catatan panjang. ".repeat(20000);
    const pdf = Buffer.from(teks, "utf8");
    const hasil = unggah(t.rina, pdf, "UTS besar.pdf", "KONVERSI", "");
    assert.equal(hasil.nama, "UTS besar.pdf");
    assert.equal(Buffer.from(hasil.docx, "base64").subarray(0, 2).toString("latin1"), "PK");
    assert.equal(g.driveApi.dokumen.size, 0, "dokumen sementara dihapus");
    g.driveApi.eksporMaks = 1000;
    try {
      const h2 = unggah(t.rina, pdf, "UTS besar.pdf", "KONVERSI", "");
      assert.equal(h2.docx, undefined);
      assert.match(h2.teks, /^1\. Hasil dari 2 \+ 2/);
      assert.equal(g.driveApi.dokumen.size, 0);
    } finally {
      g.driveApi.eksporMaks = 10 * 1024 * 1024;
    }
    err(g.call("file.bertahap.mulai", t.rina, { nama: "soal.pptx", ukuran: 10, untuk: "KONVERSI" }), /\.pptx tidak dapat dibaca/);
  });

  it("Drive API belum aktif: unggahan bertahap memberi petunjuk mengaktifkannya; ekstensi terblokir tetap ditolak", () => {
    g.driveApi.aktif = false;
    try {
      err(g.call("file.bertahap.mulai", t.rina, { nama: "besar.zip", ukuran: 50 * 1024 * KB, untuk: "EVALUASI" }), /Drive API\) belum aktif[\s\S]*file besar[\s\S]*Pembaca Google Drive/);
    } finally {
      g.driveApi.aktif = true;
    }
    const atur = ok(g.call("admin.pengaturan", t.admin, {})).pengaturan;
    ok(g.call("admin.pengaturan.simpan", t.admin, Object.assign({}, atur, { ekstensiDiblokir: "exe" })));
    err(g.call("file.bertahap.mulai", t.rina, { nama: "setup.EXE", ukuran: 10, untuk: "EVALUASI" }), /tidak diizinkan/);
    ok(g.call("admin.pengaturan.simpan", t.admin, Object.assign({}, atur, { ekstensiDiblokir: "" })));
  });
});
