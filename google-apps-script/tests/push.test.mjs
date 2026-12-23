/**
 * Tes notifikasi push (Web Push untuk aplikasi Android, iPhone/iPad dari Layar Utama, Chrome, Edge, Firefox):
 * kriptografi VAPID (ECDSA P-256, RFC 6979) dan enkripsi isi (RFC 8291) di Apps Script, langganan per perangkat,
 * push ke perangkat penerima saat notifikasi dibuat (berisi, atau kosong untuk perangkat yang belum siap), notifikasi
 * terjadwal & pengingat les lewat pemicu waktu, dan pembersihan.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
const lokalNanti = (menit) => new Date(Date.now() + menit * 60000 + 7 * 3600e3).toISOString().slice(0, 16);
const apple = (x) => "https://web.push.apple.com/QGuQyavXutnMH0Uh" + x + "Rk9fdFj0QFrVR9Gi3m";
const chrome = (x) => "https://fcm.googleapis.com/fcm/send/dS1e" + x + ":APA91bHqzLpTkCPSj2Xj";
const firefox = (x) => "https://updates.push.services.mozilla.com/wpush/v2/gAAAAABl" + x;

/** Seolah-olah alamat ini sudah lama terdaftar: alamat yang baru didaftarkan belum dihapus saat ditolak (404/410). */
function lamakan(g, endpoint, menit = 11) {
  g.ctx.dbReset_();
  g.ctx.denganKunci_(() => {
    for (const l of g.ctx.dbFilter_("LanggananPush", (x) => x.endpoint === endpoint)) {
      g.ctx.dbUbah_("LanggananPush", l.id, { diperbarui: new Date(Date.now() - menit * 60000).toISOString() });
    }
  });
  g.ctx.dbReset_();
}

/** Verifikasi tanda tangan ES256 mentah (r‖s) dengan kunci publik titik tak terkompresi base64url. */
function sahMenurutNode(pesan, sig, pubB64) {
  const pb = Buffer.from(pubB64, "base64url");
  const kunci = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: pb.subarray(1, 33).toString("base64url"), y: pb.subarray(33).toString("base64url") }, format: "jwk" });
  return crypto.verify("sha256", Buffer.from(pesan), { key: kunci, dsaEncoding: "ieee-p1363" }, Buffer.from(sig));
}

describe("Notifikasi push (Web Push)", () => {
  const g = createGas();
  const t = {};
  const id = {};
  let kunci = "";
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const daftar = (tok, endpoint, perangkat = "iPhone · Layar Utama") => ok(g.call("push.daftar", tok, { endpoint, kunci, perangkat, asal: "https://nuraeducation.github.io" }), "daftar " + endpoint);
  const langganan = () => {
    g.ctx.dbReset_();
    const rows = JSON.parse(JSON.stringify(g.ctx.dbSemua_("LanggananPush")));
    g.ctx.dbReset_();
    return rows;
  };
  /** Jalankan fn, kembalikan alamat yang dikirimi push selama fn berjalan (urut). */
  const pushSelama = (fn) => {
    const awal = g.pushApi.permintaan.length;
    const hasil = fn();
    return { hasil, alamat: g.pushApi.permintaan.slice(awal).map((r) => r.url).sort(), permintaan: g.pushApi.permintaan.slice(awal) };
  };
  const berkala = (ms) => {
    g.ctx.dbReset_();
    const r = g.ctx.jalankanBerkala_(null, ms);
    g.ctx.dbReset_();
    return JSON.parse(JSON.stringify(r));
  };

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    for (const u of ["rina", "dimas"]) t[u] = masuk(u, "trainer123");
    for (const u of ["ahmad", "siti", "fajar", "nabila", "rizky"]) t[u] = masuk(u, "siswa123");
    for (const u of ["admin", "rina", "dimas", "ahmad", "siti", "nabila"]) id[u] = ok(g.call("auth.saya", t[u], {})).user.id;
    // Server yang diperbarui tanpa menjalankan setup ulang belum punya tab LanggananPush.
    g.db().deleteSheet(g.sheet("LanggananPush"));
  });

  it("kriptografi P-256: kunci publik & tanda tangan RFC 6979 sama dengan vektor resmi, tanda tangan acak sah menurut Node", () => {
    const d = "c9afa9d845ba75166b5c215767b1d6934e50c3db36e89b127b8a622b120f6721"; // RFC 6979 A.2.5
    const k = g.ctx.pushKunciDari_(BigInt("0x" + d));
    const pub = Buffer.from(k.pub, "base64url");
    assert.equal(pub.length, 65);
    assert.equal(pub[0], 4);
    assert.equal(pub.subarray(1, 33).toString("hex"), "60fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb6");
    assert.equal(pub.subarray(33).toString("hex"), "7903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299");
    const vektor = {
      sample: ["efd48b2aacb6a8fd1140dd9cd45e81d69d2c877b56aaf991c34d0ea84eaf3716", "f7cb1c942d657c41d436c7a1b6e29f65f3e900dbb9aff4064dc4ab2f843acda8"],
      test: ["f1abb023518351cd71d881567b1ea663ed3efcf6c5132b354f28d3b0b7d38367", "019f4113742a2b14bd25926b49c649155f267e60d3814b4c0cc84250e46f0083"],
    };
    for (const [pesan, [r, s]] of Object.entries(vektor)) {
      const sig = Buffer.from(Array.from(g.ctx.pushTandaTangan_(pesan, d)));
      assert.equal(sig.subarray(0, 32).toString("hex"), r, "r " + pesan);
      assert.equal(sig.subarray(32).toString("hex"), s, "s " + pesan);
      assert.ok(sahMenurutNode(pesan, sig, k.pub));
    }
    const ecdh = crypto.createECDH("prime256v1");
    for (let i = 0; i < 12; i++) {
      const kb = g.ctx.pushKunciBaru_();
      assert.match(kb.d, /^[0-9a-f]{64}$/);
      ecdh.setPrivateKey(Buffer.from(kb.d, "hex"));
      assert.equal(kb.pub, ecdh.getPublicKey("base64url"), "kunci publik = d·G");
      const pesan = "uji " + i + " " + crypto.randomBytes(12).toString("hex") + " ✓";
      assert.ok(sahMenurutNode(pesan, Array.from(g.ctx.pushTandaTangan_(pesan, kb.d)), kb.pub), "tanda tangan " + i);
    }
  });

  it("push.kunci: kunci VAPID dibuat sekali di Script Properties, tidak pernah dikirim atau disimpan di Spreadsheet", () => {
    assert.equal(g.props.get("PUSH_VAPID"), undefined);
    const a = ok(g.call("push.kunci", t.ahmad, {}));
    assert.match(a.kunci, /^[A-Za-z0-9_-]{87}$/);
    assert.equal(Buffer.from(a.kunci, "base64url")[0], 4);
    assert.equal(a.terdaftar, false);
    assert.equal(a.perangkat, 0);
    kunci = a.kunci;
    const simpan = JSON.parse(g.props.get("PUSH_VAPID"));
    assert.equal(simpan.pub, kunci);
    assert.match(simpan.d, /^[0-9a-f]{64}$/);
    assert.equal(ok(g.call("push.kunci", t.rina, {})).kunci, kunci, "kunci tetap sama");
    assert.ok(!JSON.stringify(a).includes(simpan.d), "kunci privat tidak pernah dikirim");
    for (const sh of g.db().getSheets()) assert.ok(!JSON.stringify(sh.data).includes(simpan.d), "kunci privat tidak ada di tab " + sh.getName());
    assert.equal(g.db().getSheetByName("LanggananPush"), null, "membaca kunci tidak membuat tab");
    err(g.call("push.kunci", "token-palsu", {}), /Sesi/);
  });

  it("server tanpa langganan push: notifikasi biasa tidak menyentuh layanan push maupun tab LanggananPush", () => {
    const { alamat } = pushSelama(() => ok(g.call("notif.kirim", t.rina, { judul: "Belum ada push", pesan: "Tes", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA] })));
    assert.deepEqual(alamat, []);
    assert.equal(g.db().getSheetByName("LanggananPush"), null);
  });

  it("push.daftar: hanya alamat layanan push resmi & kunci server; satu baris per alamat; pemicu berkala dipasang", () => {
    err(g.call("push.daftar", t.ahmad, { endpoint: "https://contoh.id/push/abc12345", kunci }), /tidak dikenal/);
    err(g.call("push.daftar", t.ahmad, { endpoint: "http://fcm.googleapis.com/fcm/send/abc12345", kunci }), /tidak dikenal/);
    err(g.call("push.daftar", t.ahmad, { endpoint: "https://web.push.apple.com.contoh.id/abc12345", kunci }), /tidak dikenal/);
    err(g.call("push.daftar", t.ahmad, { endpoint: "https://web.push.apple.com/ab", kunci }), /tidak dikenal/);
    err(g.call("push.daftar", t.ahmad, {}), /tidak dikenal/);
    const lama = ok(g.call("push.daftar", t.ahmad, { endpoint: apple("A1"), kunci: "kunci-lama" }));
    assert.deepEqual(lama, { terdaftar: false, kunciBerubah: true, kunci });
    assert.equal(g.db().getSheetByName("LanggananPush"), null);

    // Server tanpa pengingat les & WhatsApp tetap butuh pemicu berkala untuk notifikasi terjadwal.
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: false, menit: 180, trainer: true }));
    for (const x of g.triggers.filter((x) => x.fn === "otomasiPengingat")) g.ctx.ScriptApp.deleteTrigger(x);
    g.ctx.dbReset_();
    assert.equal(g.ctx.perluPemicuBerkala_(), false);

    const r = daftar(t.ahmad, apple("A1"), "iPhone · <b>Layar Utama</b>");
    assert.equal(r.terdaftar, true);
    assert.equal(r.perangkat, 1);
    assert.ok(r.terakhir, "waktu notifikasi terbaru untuk perangkat");
    assert.equal(g.props.get("PUSH_ADA"), "1");
    assert.equal(g.props.get("PUSH_KONTAK"), "https://nuraeducation.github.io");
    g.ctx.dbReset_();
    assert.equal(g.ctx.perluPemicuBerkala_(), true);
    assert.equal(g.triggers.filter((x) => x.fn === "otomasiPengingat").length, 1, "pemicu berkala terpasang");
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 180, trainer: true }));

    let l = langganan();
    assert.equal(l.length, 1);
    assert.equal(l[0].userId, id.ahmad);
    assert.equal(l[0].perangkat, "iPhone · bLayar Utama/b", "nama perangkat dibersihkan");
    assert.equal(l[0].endpoint, apple("A1"));

    // Daftar ulang alamat yang sama: tetap satu baris.
    daftar(t.ahmad, apple("A1"));
    assert.equal(langganan().length, 1);
    // HP dipakai akun lain (setelah keluar tanpa sempat melepas langganan): alamat pindah ke akun itu.
    daftar(t.siti, apple("A1"));
    l = langganan();
    assert.equal(l.length, 1);
    assert.equal(l[0].userId, id.siti);
    assert.equal(ok(g.call("push.kunci", t.siti, { endpoint: apple("A1") })).terdaftar, true);
    assert.equal(ok(g.call("push.kunci", t.ahmad, { endpoint: apple("A1") })).terdaftar, false);
    daftar(t.ahmad, apple("A1"));
    assert.equal(langganan()[0].userId, id.ahmad);
  });

  it("paling banyak 10 perangkat per akun: perangkat yang paling lama tidak diperbarui dilepas", () => {
    for (let i = 0; i < 10; i++) daftar(t.fajar, chrome("F" + i), "Windows · Chrome");
    const r = daftar(t.fajar, chrome("F10"), "Windows · Chrome");
    assert.equal(r.perangkat, 10);
    const milik = langganan().filter((l) => l.endpoint.includes("dS1eF"));
    assert.equal(milik.length, 10);
    assert.ok(!milik.some((l) => l.endpoint === chrome("F0")), "yang paling lama dilepas");
    for (const l of milik) ok(g.call("push.hapus", t.fajar, { endpoint: l.endpoint }));
    assert.ok(!langganan().some((l) => l.endpoint.includes("dS1eF")));
  });

  it("notif.kirim: push kosong ber-VAPID sah hanya ke perangkat penerima (bukan pengirim, bukan kelas lain)", () => {
    daftar(t.ahmad, chrome("A2"), "Android · Chrome");
    daftar(t.nabila, firefox("N1"), "Windows · Firefox");
    daftar(t.rina, apple("R1"));
    const { alamat, permintaan, hasil } = pushSelama(() =>
      ok(g.call("notif.kirim", t.rina, { judul: "Kelas malam ini pindah ruang", pesan: "Ruang Ibnu Sina.", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA] })),
    );
    assert.equal(hasil.penerima, 4);
    assert.deepEqual(alamat, [apple("A1"), chrome("A2")].sort(), "dua perangkat Ahmad saja");
    for (const r of permintaan) {
      assert.equal(r.method, "post");
      assert.equal(r.payload, "", "push tanpa isi: pesan tidak melewati layanan push");
      assert.equal(r.vapid.alasan, "", "VAPID sah");
      assert.equal(r.vapid.kunci, kunci);
      assert.equal(r.vapid.klaim.aud, new URL(r.url).origin);
      assert.equal(r.vapid.klaim.sub, "https://nuraeducation.github.io");
      assert.ok(r.vapid.klaim.exp - Date.now() / 1000 <= 3600 + 5);
      assert.equal(r.headers.TTL, "86400");
      assert.equal(r.headers.Urgency, "high");
      assert.match(r.headers.Topic, /^[A-Za-z0-9_-]{1,32}$/);
    }
    // JWT per layanan disimpan sementara: kiriman berikutnya ke layanan yang sama memakai JWT yang sama.
    const jwtApple = permintaan.find((r) => r.url === apple("A1")).headers.Authorization;
    const ke2 = pushSelama(() => ok(g.call("notif.kirim", t.admin, { judul: "Pengumuman siswa", pesan: "Libur.", sasaran: "PERAN", sasaranIds: ["SISWA"] })));
    assert.deepEqual(ke2.alamat, [apple("A1"), chrome("A2"), firefox("N1")].sort());
    assert.equal(ke2.permintaan.find((r) => r.url === apple("A1")).headers.Authorization, jwtApple);
    // Pesan admin ke trainer: perangkat Rina menerima.
    const ke3 = pushSelama(() => ok(g.call("notif.kirim", t.admin, { judul: "Rapat trainer", pesan: "Sabtu pagi.", sasaran: "PENGGUNA", sasaranIds: [id.rina] })));
    assert.deepEqual(ke3.alamat, [apple("R1")]);
  });

  it("pemberitahuan otomatis (materi baru, status PTS) juga dikirimi push", () => {
    const { alamat } = pushSelama(() =>
      ok(g.call("trainer.materi.simpan", t.rina, { kelasId: t.demo.kelas.kA, mapel: "Matematika", judul: "Ringkasan limit", tipe: "TEKS", deskripsi: "Baca sebelum kelas.", terbit: true, kabari: true })),
    );
    assert.deepEqual(alamat, [apple("A1"), chrome("A2")].sort());
  });

  it("notifikasi terjadwal: push dikirim pemicu berkala setelah waktunya tiba, sekali saja", () => {
    // Pengingat les data contoh dimatikan sementara agar hanya notifikasi terjadwal yang dikirimi push.
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: false, menit: 180, trainer: true }));
    assert.equal(g.triggers.filter((x) => x.fn === "otomasiPengingat").length, 1, "pemicu tetap ada untuk push");
    const { alamat, hasil } = pushSelama(() =>
      ok(g.call("notif.kirim", t.admin, { judul: "Tryout besok", pesan: "Bawa pensil 2B.", sasaran: "KELAS", sasaranIds: [t.demo.kelas.kB], tampil: lokalNanti(30) })),
    );
    assert.ok(hasil.terjadwal);
    assert.deepEqual(alamat, [], "belum waktunya");
    const tampil = new Date(hasil.terjadwal).getTime();
    assert.deepEqual(pushSelama(() => berkala(tampil - 60000)).alamat, [], "satu menit sebelum tampil");
    const tiba = pushSelama(() => berkala(tampil + 5 * 60000));
    assert.deepEqual(tiba.alamat, [firefox("N1")]);
    assert.equal(tiba.hasil.pushTerkirim, 1);
    assert.deepEqual(pushSelama(() => berkala(tampil + 15 * 60000)).alamat, [], "tidak dikirim dua kali");
    g.props.delete("PUSH_JADWAL_TERAKHIR");
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 180, trainer: true }));
  });

  it("pengingat les otomatis: siswa kelas & trainer pengajar menerima push dari pemicu berkala", () => {
    let D = g.ctx.logicAddDays_(g.today(), 1);
    while (g.ctx.logicWeekday_(D) !== 6) D = g.ctx.logicAddDays_(D, 1);
    ok(g.call("admin.pertemuan.simpan", t.admin, { ruangId: "AUTO", paksa: true, kelasId: t.demo.kelas.kA, tanggal: D, mulai: "16:00", selesai: "17:30", mapel: "Matematika", trainerId: id.rina }));
    const { alamat, hasil } = pushSelama(() => berkala(g.ctx.waMs_(D, "13:00")));
    assert.equal(hasil.pengingatAplikasi, 1);
    assert.deepEqual(alamat, [apple("A1"), apple("R1"), chrome("A2")].sort(), "Ahmad (2 perangkat) + Rina");
    assert.equal(hasil.pushTerkirim, 3);
    assert.equal(hasil.pushGagal, 0);
    assert.deepEqual(pushSelama(() => berkala(g.ctx.waMs_(D, "13:10"))).alamat, [], "pengingat tidak diulang");
    g.props.delete("PUSH_JADWAL_TERAKHIR");
  });

  it("jawaban layanan push: 404/410 = langganan dihapus, 400/401/403 dihitung (5x = dihapus), 429/5xx tidak mengubah apa pun", () => {
    const kirim = () => ok(g.call("notif.kirim", t.admin, { judul: "Info " + Math.random(), pesan: "x", sasaran: "PERAN", sasaranIds: ["SISWA"] }));
    const baris = (ep) => langganan().find((l) => l.endpoint === ep);
    lamakan(g, chrome("A2"));
    g.pushApi.balas = (req) => (req.url === chrome("A2") ? { kode: 410, isi: "push subscription has unsubscribed or expired." } : req.url === firefox("N1") ? { kode: 503, isi: "" } : null);
    kirim();
    assert.equal(baris(chrome("A2")), undefined, "410: dihapus");
    assert.equal(baris(firefox("N1")).gagal, 0, "503: sementara");
    assert.ok(baris(apple("A1")));

    g.pushApi.balas = (req) => (req.url === firefox("N1") ? { kode: 403, isi: { reason: "BadJwtToken" } } : null);
    for (let i = 1; i <= 4; i++) {
      kirim();
      assert.equal(baris(firefox("N1")).gagal, i);
      assert.equal(baris(firefox("N1")).kodeTerakhir, 403);
    }
    kirim();
    assert.equal(baris(firefox("N1")), undefined, "403 lima kali berturut-turut: dihapus");

    // Berhasil lagi setelah gagal: hitungan kembali nol.
    daftar(t.nabila, firefox("N2"), "Windows · Firefox");
    g.pushApi.balas = (req) => (req.url === firefox("N2") ? { kode: 401, isi: "" } : null);
    kirim();
    assert.equal(baris(firefox("N2")).gagal, 1);
    g.pushApi.balas = null;
    kirim();
    assert.equal(baris(firefox("N2")).gagal, 0);

    // Layanan tidak dapat dihubungi (fetchAll melempar galat): perangkat lain tetap dikirimi.
    g.pushApi.balas = (req) => (req.url === firefox("N2") ? new Error("DNS error") : null);
    const { alamat } = pushSelama(kirim);
    assert.ok(alamat.includes(apple("A1")));
    assert.ok(baris(firefox("N2")), "galat jaringan tidak menghapus langganan");
    g.pushApi.balas = null;
  });

  it("push.uji: hanya perangkat sendiri, membuat notifikasi uji, jeda antar-uji, dan mengembalikan kode layanan", () => {
    err(g.call("push.uji", t.ahmad, {}), /belum terdaftar/);
    err(g.call("push.uji", t.ahmad, { endpoint: apple("R1") }), /belum terdaftar/, "perangkat milik akun lain");
    const { alamat, hasil } = pushSelama(() => ok(g.call("push.uji", t.ahmad, { endpoint: apple("A1"), tunda: 3 })));
    assert.deepEqual(alamat, [apple("A1")], "hanya perangkat ini");
    assert.deepEqual(hasil, { kode: 201, ok: true, isi: false, alasan: "", layanan: "web.push.apple.com" });
    const masuk = ok(g.call("notif.daftar", t.ahmad)).item;
    assert.equal(masuk[0].judul, "Uji notifikasi push");
    assert.equal(masuk[0].pengirim, "Sistem");
    assert.ok(!ok(g.call("notif.daftar", t.siti)).item.some((n) => n.judul === "Uji notifikasi push"), "hanya untuk akun ini");
    err(g.call("push.uji", t.ahmad, { endpoint: apple("A1") }), /Tunggu/);
    const k = ok(g.call("push.kunci", t.ahmad, { endpoint: apple("A1") }));
    assert.equal(k.terdaftar, true);
    assert.equal(k.uji.kode, 201);
    assert.ok(k.uji.waktu);
    assert.ok(g.sheet("Log").data.some((r) => r.includes("PUSH_UJI")));

    // Galat dari layanan push dijelaskan tanpa alamat apa pun.
    g.cacheStore.delete("pushuji:" + id.rina);
    g.pushApi.balas = () => ({ kode: 403, isi: { reason: "BadJwtToken https://web.push.apple.com/rahasia" } });
    const gagal = ok(g.call("push.uji", t.rina, { endpoint: apple("R1") }));
    g.pushApi.balas = null;
    assert.equal(gagal.ok, false);
    assert.equal(gagal.kode, 403);
    assert.equal(gagal.alasan, "HTTP 403: BadJwtToken [alamat]");
  });

  it("push.hapus & pemeliharaan harian: langganan dilepas saat keluar, langganan akun nonaktif dipangkas", () => {
    assert.deepEqual(ok(g.call("push.hapus", t.rina, { endpoint: apple("R1") })), { dihapus: 1 });
    assert.deepEqual(ok(g.call("push.hapus", t.rina, { endpoint: apple("R1") })), { dihapus: 0 });
    assert.equal(ok(g.call("push.kunci", t.rina, { endpoint: apple("R1") })).terdaftar, false);

    const nabila = ok(g.call("admin.pengguna", t.admin, {})).find((u) => u.username === "nabila");
    const barisN = langganan().find((l) => l.userId === nabila.id);
    assert.match(barisN.sesi, /^[0-9a-f]{32}$/);
    ok(g.call("admin.pengguna.simpan", t.admin, { ...nabila, aktif: false }));
    assert.ok(!langganan().some((l) => l.userId === nabila.id), "akun dinonaktifkan: perangkatnya langsung dilepas");
    // Langganan dari versi 1.11 belum mencatat sesinya: dipangkas pemeliharaan harian.
    g.ctx.dbReset_();
    g.ctx.denganKunci_(() => g.ctx.dbTambah_("LanggananPush", { ...barisN, sesi: "" }));
    g.ctx.dbReset_();
    const h = JSON.parse(JSON.stringify(g.ctx.denganKunci_(() => g.ctx.jalankanOtomasiHarian_(null))));
    g.ctx.dbReset_();
    assert.equal(h.langgananPushDipangkas, 1);
    assert.ok(!langganan().some((l) => l.userId === nabila.id));
    assert.ok(langganan().some((l) => l.userId === id.ahmad));
  });
});

describe("Isi pesan di dalam push (RFC 8291) & pengiriman tepat waktu", () => {
  const g = createGas();
  const t = {};
  const id = {};
  let kunci = "";
  const HP = chrome("HP");
  const IP = apple("IP");
  const masuk = (u, p) => {
    const r = ok(g.call("auth.login", null, { username: u, sandi: p }));
    if (!r.user.wajibGantiSandi) return r.token;
    ok(g.call("auth.gantiSandi", r.token, { sandiLama: p, sandiBaru: "belajar123", konfirmasi: "belajar123" }));
    return ok(g.call("auth.login", null, { username: u, sandi: "belajar123" })).token;
  };
  const langganan = () => {
    g.ctx.dbReset_();
    const rows = JSON.parse(JSON.stringify(g.ctx.dbSemua_("LanggananPush")));
    g.ctx.dbReset_();
    return rows;
  };
  const pushSelama = (fn) => {
    const awal = g.pushApi.permintaan.length;
    const hasil = fn();
    return { hasil, permintaan: g.pushApi.permintaan.slice(awal) };
  };
  const daftar = (tok, endpoint, kunciHp, perangkat = "Aplikasi Android") => ok(g.call("push.daftar", tok, { endpoint, kunci, ...kunciHp, perangkat }));
  /** Daftarkan perangkat, buka push konfirmasinya, lalu lapor siap (seperti service worker / aplikasi Android). */
  const daftarSiap = (tok, endpoint, kunciHp = g.pushApi.perangkat(endpoint)) => {
    const { hasil, permintaan } = pushSelama(() => daftar(tok, endpoint, kunciHp));
    assert.equal(hasil.siap, false);
    assert.equal(permintaan.length, 1);
    assert.deepEqual(ok(g.call("push.siap", tok, { id: permintaan[0].isi.siap })), { siap: true });
    return permintaan[0];
  };
  const kirim = (isi = {}) => ok(g.call("notif.kirim", t.admin, { judul: "Les pindah ruang", pesan: "Ruang Ibnu Sina, 16.00.", sasaran: "PENGGUNA", sasaranIds: [id.ahmad], ...isi }));

  before(() => {
    t.demo = seedDemo(g);
    t.admin = masuk("admin", "admin123");
    t.rina = masuk("rina", "trainer123");
    for (const u of ["ahmad", "siti", "fajar"]) t[u] = masuk(u, "siswa123");
    for (const u of ["admin", "rina", "ahmad", "siti", "fajar"]) id[u] = ok(g.call("auth.saya", t[u], {})).user.id;
    kunci = ok(g.call("push.kunci", t.ahmad, {})).kunci;
  });

  it("enkripsi sama dengan contoh RFC 8291 lampiran A; SHA-256, HMAC, AES-128-GCM sama dengan Node; kunci perangkat palsu ditolak", () => {
    const b64 = (b) => Buffer.from(Array.from(b)).toString("base64url");
    const sementara = {
      d: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url").toString("hex"),
      pub: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    };
    const p256dh = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    const garam = Array.from(Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"));
    assert.equal(
      b64(g.ctx.pushEnkripsi_("When I grow up, I want to be a watermelon", p256dh, "BTBZMqHH6r4Tts7J_aSIgg", sementara, garam)),
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
    for (let i = 0; i < 80; i++) {
      const [d, k, kunciAes, iv] = [crypto.randomBytes(i * 3), crypto.randomBytes(i + 1), crypto.randomBytes(16), crypto.randomBytes(12)];
      assert.equal(b64(g.ctx.pushSha256Bita_([...d])), crypto.createHash("sha256").update(d).digest("base64url"));
      assert.equal(b64(g.ctx.pushHmacBita_([...k], [...d])), crypto.createHmac("sha256", k).update(d).digest("base64url"));
      const e = crypto.createCipheriv("aes-128-gcm", kunciAes, iv);
      assert.equal(b64(g.ctx.pushAesGcm_([...kunciAes], [...iv], [...d])), Buffer.concat([e.update(d), e.final(), e.getAuthTag()]).toString("base64url"));
    }
    assert.ok(g.ctx.pushTitik_(p256dh));
    const rusak = Buffer.from(p256dh, "base64url");
    rusak[40] ^= 1;
    for (const x of [rusak.toString("base64url"), p256dh.slice(0, 86), "", null, 5, Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url")]) assert.equal(g.ctx.pushTitik_(x), null, String(x));
    for (const x of ["", "pendek", null, "BTBZMqHH6r4Tts7J_aSIggAA"]) assert.equal(g.ctx.pushRahasia_(x), null);
  });

  it("perangkat baru: push konfirmasi terenkripsi; isi pesan baru ikut setelah perangkat melapor dapat membukanya", () => {
    const kunciHp = g.pushApi.perangkat(HP);
    const { hasil, permintaan } = pushSelama(() => daftar(t.ahmad, HP, kunciHp));
    assert.equal(hasil.siap, false);
    assert.equal(permintaan.length, 1, "langsung dikirimi push konfirmasi");
    const [k] = permintaan;
    assert.equal(k.url, HP);
    assert.equal(k.vapid.alasan, "");
    assert.equal(k.headers["Content-Encoding"], "aes128gcm");
    assert.equal(k.isi.v, 1);
    assert.equal(k.isi.u, id.ahmad);
    assert.deepEqual(k.isi.item, []);
    const l = langganan().find((x) => x.endpoint === HP);
    assert.equal(k.isi.siap, l.id);
    assert.deepEqual([l.p256dh, l.auth, l.siap], [kunciHp.p256dh, kunciHp.auth, false]);

    // Belum melapor: push tetap kosong, perangkat mengambil isinya sendiri.
    const a = pushSelama(() => kirim());
    assert.equal(a.permintaan.length, 1);
    assert.equal(a.permintaan[0].payload, "");
    assert.equal(a.permintaan[0].headers.Topic, "nura-lms");

    // Hanya pemilik langganan yang dapat melapor.
    assert.deepEqual(ok(g.call("push.siap", t.siti, { id: l.id })), { siap: false });
    assert.deepEqual(ok(g.call("push.siap", t.ahmad, { id: "LPtidakada" })), { siap: false });
    assert.deepEqual(ok(g.call("push.siap", t.ahmad, {})), { siap: false });
    assert.equal(ok(g.call("push.kunci", t.ahmad, { endpoint: HP })).siap, false);
    assert.deepEqual(ok(g.call("push.siap", t.ahmad, { id: l.id })), { siap: true });
    assert.equal(ok(g.call("push.kunci", t.ahmad, { endpoint: HP })).siap, true);

    const sebelum = Date.now();
    const b = pushSelama(() => kirim({ tautan: "jadwal" }));
    assert.equal(b.permintaan.length, 1);
    const r = b.permintaan[0];
    assert.equal(r.vapid.alasan, "");
    assert.equal(r.headers.TTL, "86400");
    assert.equal(r.headers.Urgency, "high");
    assert.equal(r.headers.Topic, undefined, "pesan berisi tidak saling menggantikan");
    assert.ok(!Buffer.from(Array.from(r.payload, (x) => x & 255)).toString("latin1").includes("Ibnu"), "terenkripsi");
    assert.equal(r.isi.u, id.ahmad);
    assert.ok(r.isi.w >= sebelum && r.isi.w <= Date.now());
    const [n] = ok(g.call("notif.ringkas", t.ahmad, {})).item;
    assert.deepEqual(r.isi.item, [{ id: n.id, jenis: "PESAN", judul: "Les pindah ruang", pesan: "Ruang Ibnu Sina, 16.00.", pengirim: n.pengirim, tampil: n.tampil, tautan: "jadwal", tautanId: "" }]);

    // Daftar ulang dengan kunci yang sama: tetap siap, tanpa konfirmasi lagi. Kunci baru: konfirmasi diulang.
    const c = pushSelama(() => daftar(t.ahmad, HP, kunciHp));
    assert.equal(c.hasil.siap, true);
    assert.equal(c.permintaan.length, 0);
    daftarSiap(t.ahmad, HP, g.pushApi.perangkat(HP));
    // Kunci tidak sah diabaikan: perangkat tetap terdaftar dan mendapat push kosong.
    const d = pushSelama(() => daftar(t.ahmad, HP, { p256dh: "BB", auth: "x" }));
    assert.equal(d.hasil.terdaftar, true);
    assert.equal(d.permintaan.length, 0);
    assert.equal(pushSelama(() => kirim()).permintaan[0].payload, "");
    daftarSiap(t.ahmad, HP);
  });

  it("beberapa perangkat & penerima: setiap orang hanya menerima isi untuknya; satu putaran dengan beberapa notifikasi digabung", () => {
    daftarSiap(t.ahmad, IP);
    daftarSiap(t.rina, apple("RN"));
    const { permintaan } = pushSelama(() => kirim({ judul: "Khusus Ahmad" }));
    assert.deepEqual(permintaan.map((r) => r.url).sort(), [HP, IP].sort());
    for (const r of permintaan) assert.equal(r.isi.item[0].judul, "Khusus Ahmad");

    // Dua pengingat dalam satu putaran: Rina mengajar keduanya, Ahmad hanya ikut satu.
    let D = g.ctx.logicAddDays_(g.today(), 1);
    while (g.ctx.logicWeekday_(D) !== 6) D = g.ctx.logicAddDays_(D, 1);
    const { kA, kB } = t.demo.kelas;
    for (const kelasId of [kA, kB]) ok(g.call("admin.pertemuan.simpan", t.admin, { ruangId: "AUTO", paksa: true, kelasId, tanggal: D, mulai: "16:00", selesai: "17:30", mapel: "Matematika", trainerId: id.rina }));
    g.ctx.dbReset_();
    const p = pushSelama(() => g.ctx.jalankanBerkala_(null, g.ctx.waMs_(D, "13:00")));
    g.ctx.dbReset_();
    const milik = Object.fromEntries(p.permintaan.map((r) => [r.url, r.isi.item.map((n) => n.jenis)]));
    assert.deepEqual(milik, { [HP]: ["PENGINGAT"], [IP]: ["PENGINGAT"], [apple("RN")]: ["PENGINGAT", "PENGINGAT"] });
    g.props.delete("PUSH_JADWAL_TERAKHIR");
    ok(g.call("push.hapus", t.ahmad, { endpoint: IP }));
    ok(g.call("push.hapus", t.rina, { endpoint: apple("RN") }));
  });

  it("isi push selalu muat (≤ 4096 bita): pesan panjang dipotong tanpa membelah emoji, paling banyak 5 notifikasi", () => {
    const { permintaan } = pushSelama(() => kirim({ judul: "J".repeat(100), pesan: "a".repeat(398) + "\u{1F4E2}".repeat(200) }));
    const [n] = permintaan[0].isi.item;
    assert.equal(n.pesan, "a".repeat(398) + "\u2026", "emoji yang tidak muat utuh dibuang");
    const daftarN = Array.from({ length: 9 }, (_, i) => ({ id: "N" + i, jenis: "PESAN", judul: "\u0001\u6f22".repeat(50), pesan: "\u{1F4E2}".repeat(900), pengirimNama: "P", tampil: new Date(1.7e12 + i * 1000).toISOString() }));
    for (let i = 1; i <= 9; i++) {
      const teks = g.ctx.pushIsi_(id.ahmad, daftarN.slice(0, i));
      assert.ok(Buffer.byteLength(teks) <= 3000, i + " notifikasi: " + Buffer.byteLength(teks));
      const isi = JSON.parse(teks);
      assert.ok(isi.item.length >= 1 && isi.item.length <= 5);
      assert.equal(isi.item[0].id, "N" + (i - 1), "terbaru lebih dulu");
      assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])/.test(isi.item[0].pesan));
    }
  });

  it("isi ditolak atau gangguan sementara: diulang sekali sebagai push kosong; alamat mati & kiriman dibatasi tidak diulang", () => {
    const uji = (balas) => {
      g.pushApi.balas = balas;
      const p = pushSelama(() => kirim()).permintaan.map((r) => (r.payload === "" ? "kosong" : "isi"));
      g.pushApi.balas = null;
      return p;
    };
    const baris = () => langganan().find((l) => l.endpoint === HP);
    for (const kode of [400, 413, 415, 500, 503]) {
      assert.deepEqual(uji((r) => (r.payload === "" ? null : { kode, isi: "ditolak" })), ["isi", "kosong"], "HTTP " + kode);
      assert.equal(baris().gagal, 0);
    }
    assert.deepEqual(uji((r) => (r.payload === "" ? null : new Error("Attribute provided with invalid value: Header"))).at(-1), "kosong", "UrlFetchApp menolak kepala push berisi");
    assert.deepEqual(uji(() => ({ kode: 429, isi: "" })), ["isi"]);
    assert.deepEqual(uji(() => ({ kode: 403, isi: { reason: "BadJwtToken" } })), ["isi"]);
    assert.equal(baris().gagal, 1);
    assert.deepEqual(uji(null), ["isi"]);
    assert.equal(baris().gagal, 0);
    // Uji dari perangkat ikut memberi tahu apakah isinya sampai.
    const u = ok(g.call("push.uji", t.ahmad, { endpoint: HP }));
    assert.deepEqual([u.ok, u.isi], [true, true]);
    assert.equal(g.pushApi.permintaan.at(-1).isi.item[0].judul, "Uji notifikasi push");
    lamakan(g, HP);
    assert.equal(uji(() => ({ kode: 410, isi: "" })).length, 1);
    assert.equal(baris(), undefined, "410: dihapus");
    daftarSiap(t.ahmad, HP);
  });

  it("alamat yang baru dibuat belum dikenal layanan push (410): konfirmasi diulang beberapa detik kemudian, alamatnya tidak langsung dihapus", () => {
    const BARU = chrome("BARU");
    const baris = () => langganan().find((l) => l.endpoint === BARU);
    const tidur = [];
    const asli = g.ctx.Utilities.sleep;
    g.ctx.Utilities.sleep = (ms) => tidur.push(ms);
    try {
      // Google mengenali alamatnya pada kiriman ketiga: perangkat langsung aktif, tanpa mendaftar ulang.
      let ke = 0;
      g.pushApi.balas = (r) => (r.url === BARU && ++ke <= 2 ? { kode: 410, isi: "push subscription has unsubscribed or expired." } : null);
      const kunciHp = g.pushApi.perangkat(BARU);
      const a = pushSelama(() => daftar(t.siti, BARU, kunciHp));
      assert.deepEqual(a.hasil.terdaftar, true);
      assert.equal(a.permintaan.length, 3);
      assert.deepEqual(tidur, [2000, 4000]);
      assert.equal(a.permintaan[2].isi.siap, baris().id);
      assert.deepEqual(ok(g.call("push.siap", t.siti, { id: baris().id })), { siap: true });

      // Tidak kunjung dikenali: berhenti setelah 12 detik, alamat disimpan, dan pesan yang dikirim saat itu pun tidak menghapusnya.
      tidur.length = 0;
      g.pushApi.balas = (r) => (r.url === BARU ? { kode: 404, isi: "" } : null);
      const b = pushSelama(() => daftar(t.siti, BARU, g.pushApi.perangkat(BARU)));
      assert.equal(b.permintaan.length, 4);
      assert.deepEqual(tidur, [2000, 4000, 6000]);
      assert.equal(b.hasil.siap, false);
      assert.equal(pushSelama(() => kirim({ sasaranIds: [id.siti] })).permintaan.filter((r) => r.url === BARU).length, 1);
      assert.equal(baris().siap, false);
      // Perangkat mendaftar ulang sesaat kemudian: konfirmasi tiba, isi pesan ikut di dalam push.
      g.pushApi.balas = null;
      daftarSiap(t.siti, BARU, g.pushApi.perangkat(BARU));
      assert.ok(pushSelama(() => kirim({ sasaranIds: [id.siti], judul: "Sudah aktif" })).permintaan.some((r) => r.url === BARU && r.isi.item[0].judul === "Sudah aktif"));

      // Penolakan lain tidak diulang; setelah 10 menit alamat yang mati dihapus seperti biasa.
      tidur.length = 0;
      g.pushApi.balas = () => ({ kode: 403, isi: { reason: "BadJwtToken" } });
      assert.equal(pushSelama(() => daftar(t.siti, BARU, g.pushApi.perangkat(BARU))).permintaan.length, 1);
      assert.deepEqual(tidur, []);
      lamakan(g, BARU);
      g.pushApi.balas = (r) => (r.url === BARU ? { kode: 410, isi: "" } : null);
      kirim({ sasaranIds: [id.siti] });
      assert.equal(baris(), undefined);
    } finally {
      g.ctx.Utilities.sleep = asli;
      g.pushApi.balas = null;
    }
  });

  it("push dikirim sebelum pesan diteruskan ke gateway WhatsApp", () => {
    ok(g.call("admin.wa.simpan", t.admin, { aktif: true, penyedia: "FONNTE", token: "token-uji", h1Aktif: false, h1Jam: "19:00", hariHAktif: false, hariHMenit: 120, kabarPerubahan: true }));
    ok(g.call("admin.wa.kelas", t.admin, { kelasId: t.demo.kelas.kA, waGrup: "120363000000000001@g.us", waDijeda: false }));
    const urut = [];
    const balas = g.wa.balas;
    g.pushApi.kirim = () => urut.push("push");
    g.wa.balas = (r) => (urut.push("wa"), balas(r));
    const h = kirim({ sasaran: "KELAS", sasaranIds: [t.demo.kelas.kA], kirimWa: true });
    g.pushApi.kirim = null;
    g.wa.balas = balas;
    assert.equal(h.wa.terkirim, 1);
    assert.deepEqual(urut, ["push", "wa"]);
  });

  it("sesi diakhiri = perangkatnya dilepas; sesi yang habis sendiri tetap menerima notifikasi", () => {
    const punya = (ep) => langganan().some((l) => l.endpoint === ep);
    // Keluar dari akun tanpa sempat melepas langganan.
    const s1 = masuk("siti", "siswa123");
    daftarSiap(s1, chrome("S1"));
    daftarSiap(t.siti, chrome("S2"));
    ok(g.call("auth.logout", s1, {}));
    assert.deepEqual([punya(chrome("S1")), punya(chrome("S2"))], [false, true]);
    // Sandi diganti dari satu perangkat: perangkat lain keluar, perangkat itu sendiri tetap.
    const s3 = masuk("siti", "siswa123");
    daftarSiap(s3, chrome("S3"));
    ok(g.call("auth.gantiSandi", s3, { sandiLama: "siswa123", sandiBaru: "rahasia456", konfirmasi: "rahasia456" }));
    assert.deepEqual([punya(chrome("S2")), punya(chrome("S3"))], [false, true]);
    // Sandi direset admin: semua perangkatnya dilepas; perangkat orang lain tidak tersentuh.
    ok(g.call("admin.pengguna.resetSandi", t.admin, { id: id.siti }));
    assert.equal(punya(chrome("S3")), false);
    assert.equal(punya(HP), true);
    // Sesi 14 hari habis lalu dibersihkan pemeliharaan harian: notifikasi tetap sampai, lengkap dengan isinya.
    const fajar = masuk("fajar", "belajar123");
    daftarSiap(fajar, chrome("J1"));
    g.ctx.dbReset_();
    g.ctx.denganKunci_(() => {
      g.ctx.dbUbah_("Sesi", fajar, { kedaluwarsa: new Date(Date.now() - 1000).toISOString() });
      g.ctx.jalankanOtomasiHarian_(null);
    });
    g.ctx.dbReset_();
    g.cacheStore.delete("sesi:" + fajar);
    assert.equal(g.call("notif.ringkas", fajar, {}).kode, "AUTH");
    const { permintaan } = pushSelama(() => kirim({ sasaranIds: [id.fajar], judul: "Tetap sampai" }));
    assert.equal(permintaan.length, 1);
    assert.equal(permintaan[0].isi.item[0].judul, "Tetap sampai");
  });

  it("pesan terjadwal & pengingat les: pemicu sekali jalan dipasang untuk jatuh tempo berikutnya, lalu dilepas", () => {
    const tepat = () => g.triggers.filter((x) => x.fn === "otomasiTepatWaktu");
    const atur = (now, terpakai) => {
      g.ctx.dbReset_();
      const r = g.ctx.aturPemicuTepat_(now, terpakai);
      g.ctx.dbReset_();
      return r;
    };
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: false, menit: 180, trainer: true }));
    assert.equal(atur(Date.now()), 0);
    assert.equal(tepat().length, 0);

    // Lebih dari 25 menit lagi: menunggu putaran berkala.
    const jauh = kirim({ judul: "Nanti sore", tampil: lokalNanti(90) });
    assert.equal(tepat().length, 0);
    // Sebentar lagi: pemicu dipasang saat pesan disimpan, semenit lebih dini daripada waktunya.
    const dekat = kirim({ judul: "Sebentar lagi", tampil: lokalNanti(15) });
    const waktu = Date.parse(dekat.terjadwal);
    assert.deepEqual(tepat().map((x) => x.at), [waktu - 60000]);
    assert.equal(Number(g.props.get("PEMICU_TEPAT")), waktu);
    // Pesan yang lebih awal menggantikan pemicunya; yang lebih lambat tidak mengubah apa pun.
    const lebihAwal = Date.parse(kirim({ judul: "Lebih awal", tampil: lokalNanti(8) }).terjadwal);
    kirim({ judul: "Lebih lambat", tampil: lokalNanti(20) });
    assert.deepEqual(tepat().map((x) => x.at), [lebihAwal - 60000]);
    assert.equal(atur(Date.now()), lebihAwal, "putaran berkala membiarkan pemicu yang masih menunggu");

    // Setelah terpakai: pemicu untuk jatuh tempo sesudahnya, terakhir dilepas bersih.
    assert.equal(atur(lebihAwal, true), waktu);
    assert.deepEqual(tepat().map((x) => x.at), [waktu - 60000]);
    assert.equal(atur(waktu + 11 * 60000, true), 0);
    assert.equal(tepat().length, 0);
    assert.equal(g.props.get("PEMICU_TEPAT"), undefined);
    assert.equal(atur(Date.parse(jauh.terjadwal) - 10 * 60000), Date.parse(jauh.terjadwal));
    atur(Date.parse(jauh.terjadwal) + 1, true);

    // Pengingat les: 3 jam sebelum mulai; dua kelas yang menyambung cukup satu pemicu.
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: true, menit: 180, trainer: true }));
    let D = g.ctx.logicAddDays_(g.today(), 8);
    while (g.ctx.logicWeekday_(D) !== 7) D = g.ctx.logicAddDays_(D, 1);
    ok(g.call("admin.pertemuan.simpan", t.admin, { ruangId: "AUTO", paksa: true, kelasId: t.demo.kelas.kA, tanggal: D, mulai: "15:40", selesai: "17:00", mapel: "Fisika", trainerId: id.rina }));
    const jam = (x) => g.ctx.waMs_(D, x);
    assert.equal(atur(jam("12:00")), 0, "masih 40 menit lagi");
    assert.equal(atur(jam("12:20")), jam("12:40"));
    assert.deepEqual(tepat().map((x) => x.at), [jam("12:39")]);
    g.ctx.dbReset_();
    const r = pushSelama(() => g.ctx.jalankanBerkala_(null, jam("12:40")));
    g.ctx.dbReset_();
    assert.equal(r.hasil.pengingatAplikasi, 1);
    assert.ok(r.permintaan.some((x) => x.url === HP && x.isi.item[0].jenis === "PENGINGAT"));
    assert.equal(atur(jam("12:40"), true), 0, "sudah diingatkan");
    assert.equal(tepat().length, 0);
    g.props.delete("PUSH_JADWAL_TERAKHIR");
  });

  it("otomasiTepatWaktu: menunggu sampai waktunya, mengirim push terjadwal, lalu melepas pemicunya", () => {
    let jam = 0;
    const tidur = [];
    const TanggalServer = g.ctx.api.constructor("return Date")(); // Date milik konteks server
    const asli = { sleep: g.ctx.Utilities.sleep, now: TanggalServer.now };
    for (const n of ok(g.call("notif.terkirim", t.admin)).item.filter((x) => x.terjadwal)) ok(g.call("notif.hapus", t.admin, { id: n.id }));
    // Tanpa pengingat les: jadwal data contoh hari ini bisa saja sedang jatuh tempo saat tes dijalankan.
    ok(g.call("notif.pengingat.simpan", t.admin, { aktif: false, menit: 180, trainer: true }));
    const h = kirim({ judul: "Tepat waktu", tampil: lokalNanti(5) });
    const waktu = Date.parse(h.terjadwal);
    assert.equal(g.triggers.filter((x) => x.fn === "otomasiTepatWaktu").length, 1);
    jam = waktu - 42000; // Google menjalankan pemicunya 18 detik setelah waktu yang diminta
    TanggalServer.now = () => jam;
    g.ctx.Utilities.sleep = (ms) => {
      tidur.push(ms);
      jam += ms;
    };
    try {
      const { permintaan } = pushSelama(() => g.ctx.otomasiTepatWaktu());
      assert.deepEqual(tidur, [42200]);
      const p = permintaan.filter((x) => x.url === HP);
      assert.equal(p.length, 1);
      assert.equal(p[0].isi.item[0].judul, "Tepat waktu");
      assert.ok(p[0].isi.w - waktu < 1000, "dikirim pada waktunya");
      assert.equal(g.triggers.filter((x) => x.fn === "otomasiTepatWaktu").length, 0);
      assert.equal(pushSelama(() => g.ctx.otomasiPengingat()).permintaan.length, 0, "tidak dikirim dua kali");
    } finally {
      g.ctx.Utilities.sleep = asli.sleep;
      TanggalServer.now = asli.now;
    }
  });
});
