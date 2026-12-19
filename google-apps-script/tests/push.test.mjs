/**
 * Tes notifikasi push v1.11 (Web Push untuk iPhone/iPad dari Layar Utama, Chrome, Edge, Firefox):
 * kriptografi VAPID (ECDSA P-256, RFC 6979) di Apps Script, langganan per perangkat, push kosong ke perangkat
 * penerima saat notifikasi dibuat, notifikasi terjadwal & pengingat les lewat pemicu berkala, dan pembersihan.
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
    assert.deepEqual(hasil, { kode: 201, ok: true, alasan: "", layanan: "web.push.apple.com" });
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
    ok(g.call("admin.pengguna.simpan", t.admin, { ...nabila, aktif: false }));
    g.ctx.dbReset_();
    const h = JSON.parse(JSON.stringify(g.ctx.denganKunci_(() => g.ctx.jalankanOtomasiHarian_(null))));
    g.ctx.dbReset_();
    assert.equal(h.langgananPushDipangkas, 1);
    assert.ok(!langganan().some((l) => l.userId === nabila.id));
    assert.ok(langganan().some((l) => l.userId === id.ahmad));
  });
});
