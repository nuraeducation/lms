/**
 * Tes fitur notifikasi v1.6: pesan trainer/admin ke kelas/peran/pengguna, lencana belum dibaca,
 * pengiriman terjadwal, penerusan ke grup WhatsApp, dan pemberitahuan otomatis jadwal & PTS.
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
};
/** "YYYY-MM-DDTHH:MM" waktu Jakarta, n menit dari sekarang. */
const lokalNanti = (menit) => new Date(Date.now() + menit * 60000 + 7 * 3600e3).toISOString().slice(0, 16);

describe("Notifikasi di aplikasi", () => {
  const g = createGas();
  const t = {};
  const id = {};
  /** Masuk; akun hasil impor yang wajib ganti sandi langsung diganti agar dapat memakai aplikasi. */
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const ringkas = (tok, sejak) => ok(g.call("notif.ringkas", tok, sejak ? { sejak } : {}));
  const judulMasuk = (tok) => ok(g.call("notif.daftar", tok)).item.map((n) => n.judul);
  const pengguna = (username) => {
    const u = g.ctx.cariPenggunaByUsername_(username);
    g.ctx.dbReset_();
    return u.id;
  };

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    t.rina = masuk("rina", "trainer123");
    t.dimas = masuk("dimas", "trainer123");
    for (const s of ["ahmad", "siti", "rizky", "nabila", "fajar"]) t[s] = masuk(s, "siswa123");
    for (const u of ["rina", "dimas", "ahmad", "nabila", "rizky"]) id[u] = pengguna(u);
  });

  it("trainer mengirim ke kelasnya: siswa kelas & trainer pendamping menerima, yang lain tidak", () => {
    const r = ok(g.call("notif.kirim", t.rina, { judul: "Kelas malam ini pindah ruang", pesan: "Kita belajar di Ruang Ibnu Sina ya.", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA] }));
    assert.equal(r.penerima, 4, "ahmad, siti, fajar + dimas");
    assert.equal(r.terjadwal, "");
    for (const s of ["ahmad", "siti", "fajar", "dimas"]) assert.ok(judulMasuk(t[s]).includes("Kelas malam ini pindah ruang"), s);
    for (const s of ["nabila", "rizky", "rina", "admin"]) assert.ok(!judulMasuk(t[s]).includes("Kelas malam ini pindah ruang"), s);

    const d = ok(g.call("notif.daftar", t.ahmad));
    assert.equal(d.item[0].pengirim, "Rina Kartika, S.Pd.");
    assert.equal(d.item[0].untuk, "X IPA 1");
    assert.equal(d.item[0].baru, true);
    assert.equal(d.bolehKirim, false);
  });

  it("hak akses: trainer hanya ke kelas yang diampu, siswa tidak dapat mengirim", () => {
    err(g.call("notif.kirim", t.rina, { judul: "Tes", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kB] }), /kelas yang Anda ampu/);
    err(g.call("notif.kirim", t.rina, { judul: "Tes", pesan: "x", sasaran: "SEMUA" }), /Penerima/);
    err(g.call("notif.kirim", t.ahmad, { judul: "Tes", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA] }), /akses/);
    err(g.call("notif.kirim", t.rina, { judul: "", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA] }), /Judul wajib/);
    err(g.call("notif.kirim", t.rina, { judul: "Tes", pesan: "x", sasaran: "KELAS", sasaranIds: [] }), /minimal satu kelas/);
    err(g.call("notif.opsi", t.ahmad), /akses/);
    const o = ok(g.call("notif.opsi", t.rina));
    assert.deepEqual(o.sasaran, ["KELAS"]);
    assert.deepEqual(o.kelas.map((k) => k.nama).sort(), ["X IPA 1", "XII UTBK Intensif"]);
    assert.deepEqual(o.pengguna, []);
    assert.equal(o.wa, false);
  });

  it("lencana belum dibaca, pemeriksaan 'sejak', dan tandai sudah dibaca", () => {
    const a = ringkas(t.ahmad);
    assert.equal(a.baru, 1);
    assert.equal(a.item.length, 1);
    assert.equal(a.item[0].judul, "Kelas malam ini pindah ruang");
    assert.ok(a.terakhir);
    // Pemeriksaan berikutnya dengan `sejak` tidak memunculkan notifikasi yang sama dua kali.
    const b = ringkas(t.ahmad, a.terakhir);
    assert.equal(b.baru, 1);
    assert.equal(b.item.length, 0);
    assert.equal(b.terakhir, a.terakhir);

    ok(g.call("notif.dibaca", t.ahmad, { sampai: a.terakhir }));
    assert.equal(ringkas(t.ahmad).baru, 0);
    assert.equal(ok(g.call("notif.daftar", t.ahmad)).item[0].baru, false);
    assert.equal(ringkas(t.siti).baru, 1, "siswa lain belum membaca");

    const kirim = ok(g.call("notif.terkirim", t.rina)).item[0];
    assert.equal(kirim.penerima, 4);
    assert.equal(kirim.dibaca, 1);
    assert.equal(kirim.milikSaya, true);
  });

  it("admin mengirim ke semua, ke peran, dan ke pengguna tertentu", () => {
    const semua = ok(g.call("notif.kirim", t.admin, { judul: "Libur Natal", pesan: "Kegiatan belajar libur 24–26 Desember.", sasaran: "SEMUA" }));
    assert.equal(semua.penerima, 7, "2 trainer + 5 siswa, admin pengirim tidak termasuk");
    const peran = ok(g.call("notif.kirim", t.admin, { judul: "Rapat trainer", pesan: "Sabtu pukul 09.00.", sasaran: "PERAN", sasaranIds: ["TRAINER"] }));
    assert.equal(peran.penerima, 2);
    const pribadi = ok(g.call("notif.kirim", t.admin, { judul: "Pembayaran", pesan: "Mohon konfirmasi pembayaran bulan ini.", sasaran: "PENGGUNA", sasaranIds: [id.nabila] }));
    assert.equal(pribadi.penerima, 1);

    assert.deepEqual(judulMasuk(t.nabila).slice(0, 2), ["Pembayaran", "Libur Natal"]);
    assert.equal(ok(g.call("notif.daftar", t.nabila)).item[0].untuk, "Pesan pribadi");
    assert.ok(judulMasuk(t.dimas).includes("Rapat trainer"));
    assert.ok(!judulMasuk(t.ahmad).includes("Rapat trainer"));
    assert.ok(!judulMasuk(t.admin).includes("Libur Natal"), "pengirim tidak menerima pesannya sendiri");
    err(g.call("notif.kirim", t.admin, { judul: "x", pesan: "x", sasaran: "PERAN", sasaranIds: ["TAMU"] }), /minimal satu peran/);
    err(g.call("notif.kirim", t.admin, { judul: "x", pesan: "x", sasaran: "PENGGUNA", sasaranIds: ["Uxxx"] }), /minimal satu penerima/);

    const o = ok(g.call("notif.opsi", t.admin));
    assert.deepEqual(o.sasaran, ["SEMUA", "PERAN", "KELAS", "PENGGUNA"]);
    assert.ok(o.pengguna.some((u) => u.nama === "Nabila Putri" && u.kelas === "XI IPA 2"));
    // Admin melihat semua notifikasi terkirim, trainer hanya miliknya.
    assert.ok(ok(g.call("notif.terkirim", t.admin)).item.some((n) => n.judul === "Kelas malam ini pindah ruang" && !n.milikSaya));
    assert.ok(ok(g.call("notif.terkirim", t.rina)).item.every((n) => n.milikSaya));
  });

  it("pengguna baru tidak menerima tumpukan notifikasi lama sebagai 'baru'", () => {
    ok(g.call("admin.pengguna.simpan", t.admin, { peran: "SISWA", nama: "Dewi Lestari", username: "dewi", sandi: "awal123", kelasIds: [t.demo.kelas.kA] }));
    const tok = masuk("dewi", "awal123");
    assert.ok(judulMasuk(tok).includes("Libur Natal"), "tetap terlihat di daftar");
    assert.equal(ringkas(tok).baru, 0);
  });

  it("pengiriman terjadwal baru terlihat saat waktunya tiba dan dapat ditarik", () => {
    const r = ok(g.call("notif.kirim", t.dimas, { judul: "Jadwal malam ini", pesan: "Fisika 19.00", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kB], tampil: lokalNanti(120) }));
    assert.ok(r.terjadwal);
    assert.ok(!judulMasuk(t.nabila).includes("Jadwal malam ini"));
    const n = ok(g.call("notif.terkirim", t.dimas)).item.find((x) => x.id === r.id);
    assert.equal(n.terjadwal, true);
    assert.equal(n.dibaca, 0);
    err(g.call("notif.kirim", t.dimas, { judul: "x", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kB], tampil: lokalNanti(60 * 24 * 40) }), /30 hari/);

    // Waktu kirim tiba.
    g.ctx.dbUbah_("Notifikasi", r.id, { tampil: new Date(Date.now() - 1000).toISOString() });
    g.ctx.dbReset_();
    assert.ok(judulMasuk(t.nabila).includes("Jadwal malam ini"));

    err(g.call("notif.hapus", t.rina, { id: r.id }), /yang Anda kirim/);
    ok(g.call("notif.hapus", t.dimas, { id: r.id }));
    assert.ok(!judulMasuk(t.nabila).includes("Jadwal malam ini"));
    err(g.call("notif.hapus", t.dimas, { id: r.id }), /tidak ditemukan/);
  });

  it("isi otomatis 'jadwal malam ini' dari jadwal kelas", () => {
    const kM = ok(g.call("admin.kelas.simpan", t.admin, { nama: "Kelas Malam", program: "UTBK", jenjang: "Kelas XII", trainerIds: [id.rina] })).id;
    ok(g.call("admin.kelas.anggota", t.admin, { kelasId: kM, siswaIds: [id.rizky] }), "anggota");
    const hari = g.today();
    const tambah = ok(g.call("admin.pertemuan.simpan", t.admin, { kelasId: kM, tanggal: hari, mulai: "20:45", selesai: "22:00", mapel: "Penalaran Umum", trainerId: id.rina, ruangId: "AUTO", kabariApp: true }));
    assert.ok(tambah.notifId, "pertemuan tambahan dikabarkan lewat notifikasi: " + JSON.stringify(tambah));
    assert.ok(judulMasuk(t.rizky).includes("Pertemuan tambahan — Kelas Malam"));

    const tp = ok(g.call("notif.templatJadwal", t.rina, { kelasId: kM, tanggal: hari }));
    assert.equal(tp.judul, "Jadwal malam ini — Kelas Malam");
    assert.match(tp.pesan, /20:45–22:00 · Penalaran Umum/);
    assert.match(tp.pesan, /Rina Kartika/);
    assert.equal(tp.tautan, "jadwal");
    err(g.call("notif.templatJadwal", t.dimas, { kelasId: kM, tanggal: hari }), /akses/);
    err(g.call("notif.templatJadwal", t.rina, { kelasId: kM, tanggal: "2030-01-01" }), /Tidak ada pertemuan/);
    const kirim = ok(g.call("notif.kirim", t.rina, { ...tp, sasaran: "KELAS", sasaranIds: [kM] }));
    assert.equal(kirim.penerima, 1);
    assert.equal(ok(g.call("notif.daftar", t.rizky)).item[0].tautan, "jadwal");
  });

  it("perubahan & pembatalan pertemuan dikabarkan ke kelas bila dipilih", () => {
    const hari = g.today();
    const m = ok(g.call("admin.pertemuan", t.admin, { dari: hari, sampai: hari })).pertemuan.find((x) => x.mapel === "Pembahasan Ujian" && x.kelasId === t.demo.kelas.kA);
    const sebelum = judulMasuk(t.siti).length;
    // Tanpa pilihan kabari: tidak ada notifikasi.
    ok(g.call("admin.pertemuan.simpan", t.admin, { ...m, catatan: "Bawa kalkulator" }));
    assert.equal(judulMasuk(t.siti).length, sebelum);
    const ubah = ok(g.call("admin.pertemuan.simpan", t.admin, { ...m, mulai: "09:00", selesai: "10:30", kabariApp: true }));
    assert.ok(ubah.notifId);
    const d = ok(g.call("notif.daftar", t.siti)).item[0];
    assert.equal(d.judul, "Perubahan jadwal — X IPA 1");
    assert.match(d.pesan, /semula .* pukul 08:00–09:30/);
    assert.match(d.pesan, /menjadi .* pukul 09:00–10:30/);
    assert.equal(d.jenis, "JADWAL");

    ok(g.call("admin.pertemuan.status", t.admin, { id: m.id, aksi: "BATAL", alasan: "Trainer sakit", kabariApp: true }));
    const b = ok(g.call("notif.daftar", t.siti)).item[0];
    assert.equal(b.judul, "Pertemuan dibatalkan — X IPA 1");
    assert.match(b.pesan, /DIBATALKAN[\s\S]*Trainer sakit/);
    assert.ok(judulMasuk(t.dimas).includes("Pertemuan dibatalkan — X IPA 1"), "trainer kelas ikut tahu");
  });

  it("alur PTS: admin diberi tahu permintaan baru; siswa & trainer diberi tahu jadwal/penolakan", () => {
    const tanggal = g.ctx.logicAddDays_(g.today(), 3);
    const q = ok(g.call("siswa.pts.ajukan", t.ahmad, { mapel: "Matematika", topik: "Limit fungsi", tanggal, mulai: "13:00", durasi: 90 })).id;
    const a = ok(g.call("notif.daftar", t.admin)).item[0];
    assert.equal(a.judul, "Permintaan PTS baru — Ahmad Fauzi");
    assert.equal(a.tautan, "pts");
    assert.ok(!judulMasuk(t.rina).includes("Permintaan PTS baru — Ahmad Fauzi"));

    const j = ok(g.call("admin.pts.jadwalkan", t.admin, { id: q, tanggal, mulai: "13:00", selesai: "14:30", trainerId: id.rina, ruangId: "AUTO", paksa: true }));
    assert.equal(j.notifIds.length, 2);
    const s = ok(g.call("notif.daftar", t.ahmad)).item[0];
    assert.equal(s.judul, "PTS Anda dijadwalkan");
    assert.match(s.pesan, /13:00–14:30/);
    assert.equal(s.untuk, "Pesan pribadi");
    assert.equal(ok(g.call("notif.daftar", t.rina)).item[0].judul, "Sesi PTS baru — Ahmad Fauzi");

    const q2 = ok(g.call("siswa.pts.ajukan", t.ahmad, { mapel: "Fisika", topik: "Vektor", tanggal, mulai: "16:00", durasi: 60 })).id;
    ok(g.call("admin.pts.tolak", t.admin, { id: q2, alasan: "Trainer penuh" }));
    const tolak = ok(g.call("notif.daftar", t.ahmad)).item[0];
    assert.equal(tolak.judul, "Permintaan PTS belum dapat dijadwalkan");
    assert.match(tolak.pesan, /Trainer penuh/);
  });

  it("diteruskan ke grup WhatsApp kelas (langsung & terjadwal), dapat dimatikan untuk trainer", () => {
    ok(g.call("admin.wa.simpan", t.admin, { aktif: true, penyedia: "FONNTE", token: "TOKENRAHASIA1234", h1Aktif: true, h1Jam: "19:00", hariHAktif: true, hariHMenit: 120, kabarPerubahan: true }));
    ok(g.call("admin.wa.kelas", t.admin, { kelasId: t.demo.kelas.kA, waGrup: "120363000000000001@g.us" }));
    assert.equal(ok(g.call("notif.opsi", t.rina)).wa, true);
    const awal = g.wa.permintaan.length;
    const r = ok(g.call("notif.kirim", t.rina, { judul: "Jadwal malam ini — X IPA 1", pesan: "Matematika 19.00", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA, t.demo.kelas.kU], kirimWa: true }));
    assert.deepEqual(r.wa, { terkirim: 1, gagal: 0, alasan: "" });
    assert.deepEqual(r.tanpaGrup, ["XII UTBK Intensif"]);
    const req = g.wa.permintaan[awal];
    assert.equal(req.payload.target, "120363000000000001@g.us");
    assert.match(req.payload.message, /^📢 \*Jadwal malam ini — X IPA 1\*\n\nMatematika 19\.00\n\n— Rina Kartika, S\.Pd\., Nura Education$/);
    assert.deepEqual(ok(g.call("notif.terkirim", t.rina)).item[0].wa, { terkirim: 1, antre: 0, gagal: 0 });
    err(g.call("notif.kirim", t.admin, { judul: "x", pesan: "x", sasaran: "SEMUA", kirimWa: true }), /hanya untuk penerima berupa kelas/);

    // Terjadwal: masuk antrean dengan jadwal kirim, tidak dikirim sekarang; batal bila ditarik.
    const nanti = ok(g.call("notif.kirim", t.rina, { judul: "Besok libur", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA], kirimWa: true, tampil: lokalNanti(90) }));
    assert.equal(nanti.wa, null);
    assert.equal(nanti.waTerjadwal, 1);
    assert.equal(g.wa.permintaan.length, awal + 1);
    ok(g.call("notif.hapus", t.rina, { id: nanti.id }));
    const baris = g.ctx.dbFilter_("PesanWA", (w) => w.jenis === "NOTIF");
    g.ctx.dbReset_();
    assert.deepEqual(Array.from(baris, (w) => w.status).sort(), ["BATAL", "TERKIRIM"]);

    ok(g.call("admin.pengaturan.simpan", t.admin, { ...ok(g.call("admin.pengaturan", t.admin)).pengaturan, notifWaTrainer: false, notifSimpanHari: 60 }));
    assert.equal(ok(g.call("notif.opsi", t.rina)).wa, false);
    err(g.call("notif.kirim", t.rina, { judul: "x", pesan: "x", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA], kirimWa: true }), /tidak tersedia/);
    assert.equal(ok(g.call("notif.opsi", t.admin)).wa, true, "admin tetap boleh");
  });

  it("notifikasi lama dihapus oleh pemeliharaan harian", () => {
    const lama = ok(g.call("notif.kirim", t.admin, { judul: "Pengumuman lama", pesan: "x", sasaran: "SEMUA" })).id;
    g.ctx.dbUbah_("Notifikasi", lama, { tampil: new Date(Date.now() - 61 * 86400000).toISOString() });
    g.ctx.dbReset_();
    const h = ok(g.call("admin.otomasi.jalankan", t.admin, { jenis: "harian" }));
    assert.equal(h.notifikasiDipangkas, 1);
    assert.ok(!judulMasuk(t.ahmad).includes("Pengumuman lama"));
    assert.ok(judulMasuk(t.ahmad).includes("Libur Natal"));
  });
});
