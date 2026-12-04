/** Isi data contoh lewat API (dipakai dev server, uji E2E, dan simulasi di browser). */
const b64 = (s) => (typeof Buffer !== "undefined" ? Buffer.from(s).toString("base64") : btoa(s));
export function seedDemo(g) {
  const ok = (r, ket) => {
    if (!r.ok) throw new Error((ket || "") + ": " + r.error);
    return r.data;
  };
  g.ctx.setup();
  const sandiAwal = g.logs.join("\n").match(/kata sandi: (\S+)/)[1];
  let admin = ok(g.call("auth.login", null, { username: "admin", sandi: sandiAwal })).token;
  ok(g.call("auth.gantiSandi", admin, { sandiLama: sandiAwal, sandiBaru: "admin123", konfirmasi: "admin123" }), "ganti sandi admin");

  const akun = (peran, nama, username, sandi, kelasIds) => {
    const r = ok(g.call("admin.pengguna.simpan", admin, { peran, nama, username, sandi: "awal123", kelasIds }), "akun " + username);
    const t = ok(g.call("auth.login", null, { username, sandi: "awal123" })).token;
    ok(g.call("auth.gantiSandi", t, { sandiLama: "awal123", sandiBaru: sandi, konfirmasi: sandi }));
    return r.id;
  };
  const ruang = ["Ruang Al-Fatih", "Ruang Ibnu Sina", "Ruang Al-Khawarizmi"].map((nama, i) => ok(g.call("admin.ruang.simpan", admin, { nama, kapasitas: 20, urutan: i + 1, lokasi: "Lantai " + (i < 2 ? 1 : 2) })).id);
  const rina = akun("TRAINER", "Rina Kartika, S.Pd.", "rina", "trainer123");
  const dimas = akun("TRAINER", "Dimas Prasetyo, S.Si.", "dimas", "trainer123");
  const kA = ok(g.call("admin.kelas.simpan", admin, { nama: "X IPA 1", program: "Reguler", jenjang: "Kelas X", trainerIds: [rina, dimas] })).id;
  const kB = ok(g.call("admin.kelas.simpan", admin, { nama: "XI IPA 2", program: "Reguler", jenjang: "Kelas XI", trainerIds: [dimas] })).id;
  const kU = ok(g.call("admin.kelas.simpan", admin, { nama: "XII UTBK Intensif", program: "UTBK", jenjang: "Kelas XII", trainerIds: [rina] })).id;
  akun("SISWA", "Ahmad Fauzi", "ahmad", "siswa123", [kA]);
  akun("SISWA", "Siti Nurhaliza", "siti", "siswa123", [kA]);
  ok(g.call("admin.pengguna.impor", admin, { teks: "Rizky Pratama;rizky;XII UTBK Intensif;siswa123\nNabila Putri;nabila;XI IPA 2;siswa123\nFajar Ramadhan;fajar;X IPA 1|XII UTBK Intensif;siswa123" }));
  const pola = [
    [kA, 1, "15:30", "17:00", "Matematika", rina],
    [kB, 1, "15:30", "17:00", "Fisika", dimas],
    [kU, 1, "15:30", "17:00", "Penalaran Matematika", ""],
    [kA, 3, "15:30", "17:00", "Fisika", dimas],
    [kB, 4, "15:30", "17:00", "Kimia", dimas],
    [kU, 2, "19:00", "20:30", "Literasi B. Indonesia", rina],
    [kU, 5, "15:30", "17:00", "Penalaran Matematika", rina],
  ];
  for (const [kelasId, hari, mulai, selesai, mapel, trainerId] of pola) ok(g.call("admin.pola.simpan", admin, { kelasId, hari, mulai, selesai, mapel, trainerId }), "pola");
  const hari = g.today();
  ok(g.call("admin.pertemuan.simpan", admin, { kelasId: kA, tanggal: hari, mulai: "08:00", selesai: "09:30", mapel: "Pembahasan Ujian", trainerId: rina, ruangId: "AUTO", catatan: "Kelas tambahan" }));

  const t = ok(g.call("auth.login", null, { username: "rina", sandi: "trainer123" })).token;
  ok(g.call("trainer.materi.simpan", t, { kelasId: kA, mapel: "Matematika", judul: "Referensi: Logaritma (Wikipedia)", tipe: "LINK", url: "https://id.wikipedia.org/wiki/Logaritma", deskripsi: "Baca sebagai pengantar sebelum pertemuan Senin.", terbit: true }));
  ok(g.call("trainer.materi.simpan", t, { kelasId: kA, mapel: "Matematika", judul: "Ringkasan Bab Eksponen", tipe: "TEKS", deskripsi: "aᵐ × aⁿ = aᵐ⁺ⁿ\naᵐ : aⁿ = aᵐ⁻ⁿ\n(aᵐ)ⁿ = aᵐⁿ\na⁰ = 1\n\nLatihan: https://contoh.id/latihan", terbit: true }));
  ok(g.call("trainer.materi.simpan", t, { kelasId: kA, mapel: "Matematika", judul: "Modul Bab 1 (PDF)", tipe: "FILE", terbit: true, file: { nama: "modul-bab-1.pdf", mime: "application/pdf", data: b64("%PDF-1.4 contoh") } }));
  ok(g.call("trainer.evaluasi.simpan", t, {
    kelasId: kA, mapel: "Matematika", judul: "Kuis Eksponen", tipe: "KUIS", durasiMenit: 20, kkm: 70, tampilkanKunci: true, terbit: true,
    deskripsi: "Kerjakan dengan jujur. Waktu 20 menit.",
    soal: [
      { tipe: "PG", pertanyaan: "Hasil dari 2³ × 2⁴ adalah …", opsi: ["64", "128", "256", "2¹²"], kunci: 1, bobot: 1, pembahasan: "2³⁺⁴ = 2⁷ = 128" },
      { tipe: "PG", pertanyaan: "Bentuk sederhana (3²)³ adalah …", opsi: ["3⁵", "3⁶", "9⁵", "3⁸"], kunci: 1, bobot: 1 },
      { tipe: "ESAI", pertanyaan: "Jelaskan mengapa a⁰ = 1 untuk a ≠ 0.", bobot: 2 },
    ],
  }));
  ok(g.call("trainer.evaluasi.simpan", t, { kelasId: kA, mapel: "Matematika", judul: "Tugas Latihan Logaritma", tipe: "TUGAS", deskripsi: "Kerjakan latihan hal. 24 no. 1–10. Unggah foto/scan jawaban.", tenggat: hari + "T23:59", terbit: true }));
  return { admin: ["admin", "admin123"], trainer: ["rina", "trainer123"], siswa: ["ahmad", "siswa123"], kelas: { kA, kB, kU }, ruang };
}
