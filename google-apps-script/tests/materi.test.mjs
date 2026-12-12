/**
 * Tes penyuntingan materi v1.7: ubah oleh trainer pendamping, cegah perubahan saling menimpa,
 * hak akses, terbit/draf, salin ke kelas lain (file Drive dipakai bersama), dan notifikasi ke siswa.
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

describe("Penyuntingan materi", () => {
  const g = createGas();
  const t = {};
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const materi = (tok) => ok(g.call("trainer.materi", tok));
  const cari = (tok, judul) => materi(tok).find((m) => m.judul === judul);
  const materiSiswa = (tok) => ok(g.call("siswa.materi", tok));
  const notif = (tok) => ok(g.call("notif.daftar", tok)).item;
  /** Data formulir dari baris daftar, seperti yang dikirim halaman Ubah materi. */
  const form = (m, ubah) => Object.assign({ id: m.id, kelasId: m.kelasId, mapel: m.mapel, judul: m.judul, tipe: m.tipe, url: m.url, deskripsi: m.deskripsi, terbit: m.terbit, diubahSebelum: m.diubah || "" }, ubah);

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    t.rina = masuk("rina", "trainer123");
    t.dimas = masuk("dimas", "trainer123");
    for (const s of ["ahmad", "siti", "rizky", "nabila", "fajar"]) t[s] = masuk(s, "siswa123");
  });

  it("trainer pendamping dapat mengubah materi rekannya; tercatat siapa yang mengubah", () => {
    const m = cari(t.dimas, "Ringkasan Bab Eksponen");
    assert.ok(m, "dimas mengampu X IPA 1 sehingga melihat materi Rina");
    assert.equal(m.trainerNama, "Rina Kartika, S.Pd.");
    const r = ok(g.call("trainer.materi.simpan", t.dimas, form(m, { judul: "Ringkasan Bab Eksponen (revisi)", deskripsi: m.deskripsi + "\n\nTambahan: aⁿ × bⁿ = (ab)ⁿ" })));
    assert.equal(r.id, m.id);
    assert.equal(r.notifId, "", "tanpa centang kabari, tidak ada notifikasi");
    const baru = cari(t.rina, "Ringkasan Bab Eksponen (revisi)");
    assert.equal(baru.diubahNama, "Dimas Prasetyo, S.Si.");
    assert.equal(baru.trainerNama, "Rina Kartika, S.Pd.", "pembuat tidak berubah");
    assert.match(baru.deskripsi, /\(ab\)ⁿ/);
    // Siswa melihat tanda "diperbarui" karena isi materi yang sudah terbit berubah.
    const s = materiSiswa(t.ahmad).find((x) => x.id === m.id);
    assert.ok(s.diperbarui, "lencana Diperbarui untuk siswa");
  });

  it("perubahan yang saling menimpa ditolak dengan keterangan siapa yang mengubah", () => {
    const dibukaRina = cari(t.rina, "Referensi: Logaritma (Wikipedia)");
    const dibukaDimas = cari(t.dimas, "Referensi: Logaritma (Wikipedia)");
    ok(g.call("trainer.materi.simpan", t.dimas, form(dibukaDimas, { deskripsi: "Baca bagian Sifat-sifat logaritma." })));
    const r = err(g.call("trainer.materi.simpan", t.rina, form(dibukaRina, { judul: "Logaritma — bacaan" })), /sudah diubah oleh Dimas Prasetyo, S\.Si\..*Muat ulang/);
    assert.equal(r.kode, "BENTROK");
    assert.equal(cari(t.rina, "Referensi: Logaritma (Wikipedia)").deskripsi, "Baca bagian Sifat-sifat logaritma.", "perubahan Dimas tidak tertimpa");
    // Setelah memuat ulang, simpan berhasil.
    ok(g.call("trainer.materi.simpan", t.rina, form(cari(t.rina, "Referensi: Logaritma (Wikipedia)"), { judul: "Logaritma — bacaan" })));
    // Klien lama (tanpa diubahSebelum) tetap dapat menyimpan.
    const m = cari(t.rina, "Logaritma — bacaan");
    const lama = form(m, { mapel: "Matematika Wajib" });
    delete lama.diubahSebelum;
    ok(g.call("trainer.materi.simpan", t.rina, lama));
  });

  it("hak akses: hanya kelas yang diampu; siswa tidak dapat mengubah", () => {
    const utbk = ok(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kU, mapel: "Penalaran", judul: "Strategi Penalaran Matematika", tipe: "TEKS", deskripsi: "Kerjakan soal mudah lebih dulu.", terbit: true }));
    const m = cari(t.rina, "Strategi Penalaran Matematika");
    err(g.call("trainer.materi.simpan", t.dimas, form(m, { judul: "Diubah Dimas" })), /kelas/i);
    err(g.call("trainer.materi.hapus", t.dimas, { id: utbk.id }), /kelas/i);
    err(g.call("trainer.materi.terbit", t.dimas, { id: utbk.id, terbit: false }), /kelas/i);
    // Memindahkan materi ke kelas yang tidak diampu juga ditolak.
    const kA = cari(t.dimas, "Modul Bab 1 (PDF)");
    err(g.call("trainer.materi.simpan", t.dimas, form(kA, { kelasId: t.demo.kelas.kU })), /kelas/i);
    err(g.call("trainer.materi.simpan", t.ahmad, form(kA, { judul: "x" })));
    err(g.call("trainer.materi.simpan", t.rina, { id: "M-tidak-ada", kelasId: t.demo.kelas.kA, judul: "x", tipe: "TEKS", deskripsi: "x" }), /tidak ditemukan/);
    // Admin dapat mengubah materi kelas mana pun.
    ok(g.call("trainer.materi.simpan", t.admin, form(m, { judul: "Strategi Penalaran Matematika UTBK" })));
    assert.equal(cari(t.admin, "Strategi Penalaran Matematika UTBK").diubahNama, "Administrator");
  });

  it("materi baru dengan centang kabari: siswa kelas itu menerima notifikasi yang langsung membuka materinya", () => {
    const draf = ok(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kA, mapel: "Matematika", judul: "Catatan Draf", tipe: "TEKS", deskripsi: "belum selesai", terbit: false, kabari: true }));
    assert.equal(draf.notifId, "", "draf tidak dikabarkan walau dicentang");
    const r = ok(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kA, mapel: "Matematika", judul: "Video Fungsi Kuadrat", tipe: "LINK", url: "https://www.youtube.com/watch?v=abcdefgh", deskripsi: "Tonton sebelum kelas Senin.", terbit: true, kabari: true }));
    assert.ok(r.notifId);
    const n = notif(t.ahmad).find((x) => x.judul === "Materi baru: Video Fungsi Kuadrat");
    assert.ok(n, "ahmad menerima");
    assert.equal(n.jenis, "MATERI");
    assert.equal(n.tautan, "materi");
    assert.equal(n.tautanId, r.id);
    assert.match(n.pesan, /X IPA 1 · Matematika · Tautan\/video\n\nTonton sebelum kelas Senin\./);
    assert.ok(notif(t.dimas).some((x) => x.id === n.id), "trainer pendamping ikut tahu");
    for (const s of ["nabila", "rizky"]) assert.ok(!notif(t[s]).some((x) => x.id === n.id), s);
    assert.ok(!notif(t.rina).some((x) => x.id === n.id), "pengirim tidak menerima pesannya sendiri");
    // Perubahan materi yang sudah terbit: judul "Materi diperbarui".
    const m = cari(t.rina, "Video Fungsi Kuadrat");
    ok(g.call("trainer.materi.simpan", t.rina, form(m, { deskripsi: "Tonton menit 3–10 saja.", kabari: true })));
    assert.ok(notif(t.siti).some((x) => x.judul === "Materi diperbarui: Video Fungsi Kuadrat"));
  });

  it("terbitkan / jadikan draf tanpa membuka formulir", () => {
    const m = cari(t.rina, "Catatan Draf");
    assert.ok(!materiSiswa(t.ahmad).some((x) => x.id === m.id), "draf tidak terlihat siswa");
    const r = ok(g.call("trainer.materi.terbit", t.dimas, { id: m.id, terbit: true, kabari: true }));
    assert.equal(r.terbit, true);
    assert.ok(r.notifId);
    const s = materiSiswa(t.ahmad).find((x) => x.id === m.id);
    assert.ok(s, "kini terlihat");
    assert.equal(s.diperbarui, "", "menerbitkan bukan perubahan isi");
    assert.ok(notif(t.fajar).some((x) => x.judul === "Materi baru: Catatan Draf"));
    ok(g.call("trainer.materi.terbit", t.rina, { id: m.id, terbit: false }));
    assert.ok(!materiSiswa(t.ahmad).some((x) => x.id === m.id), "disembunyikan lagi");
    assert.equal(cari(t.rina, "Catatan Draf").diubahNama, "Rina Kartika, S.Pd.");
    // Status berubah → formulir yang dibuka sebelumnya dianggap bentrok.
    err(g.call("trainer.materi.simpan", t.dimas, form(m, { judul: "Catatan" })), /sudah diubah oleh Rina/);
  });

  it("salin ke kelas lain: file Drive dipakai bersama dan baru dibuang bila tak dipakai materi mana pun", () => {
    const asal = cari(t.rina, "Modul Bab 1 (PDF)");
    const fileId = asal.fileId;
    err(g.call("trainer.materi.salin", t.rina, { id: asal.id, kelasIds: [t.demo.kelas.kB] }), /kelas/i);
    err(g.call("trainer.materi.salin", t.rina, { id: asal.id, kelasIds: [] }), /minimal satu kelas/);
    const r = ok(g.call("trainer.materi.salin", t.rina, { id: asal.id, kelasIds: [t.demo.kelas.kU], terbit: true, kabari: true }));
    assert.equal(r.ids.length, 1);
    assert.equal(r.notifIds.length, 1);
    const salinan = materi(t.rina).find((m) => m.id === r.ids[0]);
    assert.equal(salinan.kelasId, t.demo.kelas.kU);
    assert.equal(salinan.fileId, fileId, "file tidak diunggah ulang");
    assert.ok(materiSiswa(t.rizky).some((x) => x.id === salinan.id), "siswa XII UTBK melihat salinan");
    assert.ok(notif(t.rizky).some((x) => x.judul === "Materi baru: Modul Bab 1 (PDF)" && x.tautanId === salinan.id));
    assert.ok(!materiSiswa(t.ahmad).some((x) => x.id === salinan.id), "salinan tidak muncul di X IPA 1");

    // Mengganti file pada salinan: file lama tetap ada karena masih dipakai materi asal.
    ok(g.call("trainer.materi.simpan", t.rina, form(salinan, { file: { nama: "modul-utbk.pdf", mime: "application/pdf", data: Buffer.from("%PDF-1.4 utbk").toString("base64") } })));
    const salinanBaru = materi(t.rina).find((m) => m.id === salinan.id);
    assert.notEqual(salinanBaru.fileId, fileId);
    assert.equal(salinanBaru.namaFile, "modul-utbk.pdf");
    assert.equal(g.files.get(fileId).trashed, false, "file asal masih dipakai");

    // Salin lagi, lalu hapus materi asal: file tetap karena salinan kedua memakainya.
    const r2 = ok(g.call("trainer.materi.salin", t.rina, { id: asal.id, kelasIds: [t.demo.kelas.kU], terbit: false }));
    assert.deepEqual(r2.notifIds, [], "salinan draf tidak dikabarkan");
    ok(g.call("trainer.materi.hapus", t.rina, { id: asal.id }));
    assert.equal(g.files.get(fileId).trashed, false, "masih dipakai salinan kedua");
    ok(g.call("trainer.materi.hapus", t.rina, { id: r2.ids[0] }));
    assert.equal(g.files.get(fileId).trashed, true, "tidak dipakai lagi → ke sampah");
  });

  it("menghapus materi juga menghapus notifikasi yang menautkannya", () => {
    const m = cari(t.rina, "Video Fungsi Kuadrat");
    assert.ok(notif(t.ahmad).some((x) => x.tautanId === m.id));
    ok(g.call("trainer.materi.hapus", t.rina, { id: m.id }));
    assert.ok(!notif(t.ahmad).some((x) => x.tautanId === m.id));
    err(g.call("trainer.materi.hapus", t.rina, { id: m.id }), /tidak ditemukan/);
  });
});
