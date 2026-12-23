// Notifikasi push (Web Push): LMS di Layar Utama iPhone/iPad (iOS 16.4+), Chrome, Edge, Firefox.
// Isi pesan ikut di dalam push (terenkripsi; dibuka oleh browser), jadi langsung ditampilkan tanpa bertanya ke server.
// Push tanpa isi (perangkat yang belum dikonfirmasi, atau layanan push menolak isinya): service worker mengambil isi
// notifikasi terbaru lewat aksi notif.ringkas, memakai token yang disimpan halaman di IndexedDB perangkat ini.
// Disisipkan ke sw.js oleh tools/build-pages.mjs (API_BAWAAN = alamat server saat halaman disusun).

const IKON_NOTIF = { PESAN: "📢", JADWAL: "🗓️", PENGINGAT: "⏰", PTS: "🎓", MATERI: "📚", NILAI: "🏆", SISTEM: "🔔" };
const GETAR = { pesan: [120, 80, 120], pengingat: [250, 120, 250, 120, 400] };
const BATAS_AMBIL_MS = 20000;
const BATAS_SIMPANAN_MS = 1500; // pesan tidak boleh tertahan bila penyimpanan perangkat sedang macet
const VERSI_PUSH = 2; // 2 = mengenal push yang berisi; halaman baru mendaftarkan kunci enkripsi setelah versi ini aktif

function idbPush(mode, kerja) {
  return new Promise((ok, gagal) => {
    const buka = indexedDB.open("nura-push", 1);
    buka.onupgradeneeded = () => buka.result.createObjectStore("kv");
    buka.onerror = () => gagal(buka.error);
    buka.onsuccess = () => {
      const db = buka.result;
      const tx = db.transaction("kv", mode);
      const hasil = kerja(tx.objectStore("kv"));
      tx.oncomplete = () => { db.close(); ok(hasil); };
      tx.onerror = tx.onabort = () => { db.close(); gagal(tx.error); };
    };
  });
}
function bacaPush(kunci) {
  return idbPush("readonly", (s) => {
    const o = {};
    kunci.forEach((k) => { const q = s.get(k); q.onsuccess = () => { o[k] = q.result; }; });
    return o;
  });
}
function simpanPush(isi) {
  return idbPush("readwrite", (s) => Object.keys(isi).forEach((k) => s.put(isi[k], k)));
}
/** Simpan `sejak` hanya bila lebih baru (halaman & service worker sama-sama memperbaruinya). */
function simpanSejak(t) {
  if (!t) return Promise.resolve();
  return idbPush("readwrite", (s) => {
    const q = s.get("sejak");
    q.onsuccess = () => { if (!q.result || q.result < t) s.put(t, "sejak"); };
  });
}
function batasWaktu(janji, ms) {
  return Promise.race([janji, new Promise((_, gagal) => setTimeout(() => gagal(new Error("waktu habis")), ms))]);
}
function ambilServer(api, isi) {
  return batasWaktu(
    fetch(api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(isi), redirect: "follow", credentials: "omit", cache: "no-store" })
      .then((r) => r.json()),
    BATAS_AMBIL_MS,
  );
}
function lencanaAplikasi(n) {
  try {
    const nav = self.navigator;
    if (n > 0 && nav.setAppBadge) nav.setAppBadge(n).catch(() => {});
    else if (!n && nav.clearAppBadge) nav.clearAppBadge().catch(() => {});
  } catch (e) { /* tidak didukung */ }
}
/** ulang = notifikasi yang sama sudah pernah muncul: diperbarui tanpa berbunyi lagi. */
function tampilkanPush(n, ulang) {
  const pengingat = n.jenis === "PENGINGAT";
  return self.registration.showNotification((IKON_NOTIF[n.jenis] || "🔔") + " " + n.judul, {
    body: String(n.pesan || "").slice(0, 240),
    tag: "nura-" + n.id,
    renotify: !ulang,
    silent: !!ulang,
    icon: "icon-192.png",
    badge: "favicon-32.png",
    data: { url: "./#notifikasi" },
    requireInteraction: pengingat,
    vibrate: ulang ? undefined : GETAR[pengingat ? "pengingat" : "pesan"],
    timestamp: Date.parse(n.tampil) || Date.now(),
  });
}
function tampilkanUmum(judul, isi) {
  return self.registration.showNotification(judul, { body: isi, tag: "nura-umum", renotify: true, icon: "icon-192.png", badge: "favicon-32.png", data: { url: "./#notifikasi" } });
}
async function kabariHalaman(pesan) {
  const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  cs.forEach((c) => c.postMessage(pesan));
}

/** Isi push yang sudah dibuka browser: {v, u, w, item, siap?} (lihat pushIsi_ di server); null untuk push kosong. */
function bacaIsi(data) {
  try {
    const d = data ? data.json() : null;
    return d && d.v === 1 && Array.isArray(d.item) ? d : null;
  } catch (e) {
    return null;
  }
}
/** Pesan ada di dalam push: tampilkan sekarang juga, baru setelah itu mencatat dan mengabari halaman yang terbuka. */
async function terimaIsi(isi) {
  let d = {};
  try {
    d = await batasWaktu(bacaPush(["uid", "lencana", "tampil"]), BATAS_SIMPANAN_MS);
  } catch (e) {
    d = {};
  }
  // Perangkat sudah dipakai akun lain: isi pesan milik akun sebelumnya tidak ditampilkan.
  if (d.uid && isi.u !== d.uid) return tampilkanUmum("Nura LMS", "Ada pemberitahuan baru. Ketuk untuk membuka.");
  const sudah = d.tampil || [];
  // Yang terlama lebih dulu, sehingga notifikasi terbaru berada paling atas.
  for (const n of isi.item.slice().reverse()) await tampilkanPush(n, sudah.includes(n.id));
  const ids = isi.item.map((n) => n.id);
  const baru = ids.filter((x) => !sudah.includes(x));
  const lencana = (d.lencana || 0) + baru.length;
  lencanaAplikasi(lencana);
  await kabariHalaman({ nura: "push", u: isi.u, item: isi.item });
  await batasWaktu(simpanPush({ lencana, tampil: baru.concat(sudah).slice(0, 40) }), BATAS_SIMPANAN_MS).catch(() => {});
}
/** Push konfirmasi setelah mendaftar: terbukti dapat dibuka di perangkat ini, laporkan agar isi pesan mulai ikut. */
async function terimaKonfirmasi(isi) {
  await tampilkanUmum("✅ Notifikasi langsung aktif", "Pesan baru dan pengingat les akan langsung muncul di perangkat ini, walaupun Nura LMS ditutup.");
  const d = await bacaPush(["token", "api"]);
  const api = d.api || API_BAWAAN;
  if (!d.token || !api) return;
  await ambilServer(api, { action: "push.siap", token: d.token, payload: { id: isi.siap } });
  await kabariHalaman({ nura: "push-siap" });
}

/** Push tanpa isi: ambil notifikasi terbaru dari server. */
async function terimaKosong() {
  let d = {};
  try {
    d = await bacaPush(["token", "api", "sejak", "tampil"]);
  } catch (e) {
    d = {};
  }
  const api = d.api || API_BAWAAN;
  let r = null;
  let sesiHabis = false;
  if (d.token && api) {
    try {
      const j = await ambilServer(api, { action: "notif.ringkas", token: d.token, payload: d.sejak ? { sejak: d.sejak } : {} });
      if (j && j.ok && j.data && Array.isArray(j.data.item)) r = j.data;
      else if (j && j.kode === "AUTH") sesiHabis = true;
    } catch (e) {
      r = null;
    }
  }
  // Safari/iPhone mewajibkan setiap push menampilkan notifikasi; bila tidak, langganan dicabut.
  if (!r) {
    return tampilkanUmum("Nura LMS", sesiHabis
      ? "Ada pemberitahuan baru. Sesi login di perangkat ini sudah berakhir: buka Nura LMS dan masuk kembali untuk membacanya."
      : "Ada pemberitahuan baru. Ketuk untuk membuka.");
  }
  lencanaAplikasi(r.baru || 0);
  try {
    await simpanSejak(r.terakhir);
    await simpanPush({ lencana: r.baru || 0 });
  } catch (e) { /* abaikan */ }
  // Yang sudah muncul lewat push berisi tidak dimunculkan lagi.
  const item = r.item.filter((n) => !(d.tampil || []).includes(n.id)).slice(0, 3);
  if (!item.length) {
    // Sudah dimunculkan halaman yang sedang terbuka atau oleh push sebelumnya.
    return tampilkanUmum("Nura LMS", r.baru > 0 ? "Ada " + r.baru + " pemberitahuan belum dibaca." : "Pemberitahuan terbaru sudah dibaca. Ketuk untuk membuka.");
  }
  for (const n of item.slice().reverse()) await tampilkanPush(n);
  await kabariHalaman({ nura: "push", item });
}
function terimaPush(isi) {
  if (isi && isi.siap) return terimaKonfirmasi(isi).catch(() => {});
  return isi && isi.item.length ? terimaIsi(isi) : terimaKosong();
}
self.addEventListener("push", (e) => {
  e.waitUntil(terimaPush(bacaIsi(e.data)).catch(() => tampilkanUmum("Nura LMS", "Ada pemberitahuan baru. Ketuk untuk membuka.")));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(simpanPush({ sw: VERSI_PUSH }).catch(() => {}));
});

// Layanan push mengganti alamat langganan (Chrome/Firefox): daftarkan alamat baru ke server.
async function gantiLangganan(e) {
  const d = await bacaPush(["token", "api", "kunci", "perangkat"]);
  const api = d.api || API_BAWAAN;
  if (!d.token || !api || !d.kunci) return;
  let baru = e.newSubscription || null;
  if (!baru) {
    const b64 = d.kunci.replace(/-/g, "+").replace(/_/g, "/");
    const biner = atob(b64 + "===".slice((b64.length + 3) % 4));
    const kunci = new Uint8Array(biner.length);
    for (let i = 0; i < biner.length; i++) kunci[i] = biner.charCodeAt(i);
    baru = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunci });
  }
  const k = (baru.toJSON && baru.toJSON().keys) || {};
  await ambilServer(api, { action: "push.daftar", token: d.token, payload: { endpoint: baru.endpoint, kunci: d.kunci, p256dh: k.p256dh, auth: k.auth, perangkat: d.perangkat || "", asal: self.location.origin } });
  if (e.oldSubscription && e.oldSubscription.endpoint !== baru.endpoint) {
    await ambilServer(api, { action: "push.hapus", token: d.token, payload: { endpoint: e.oldSubscription.endpoint } });
  }
}
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(gantiLangganan(e).catch(() => {}));
});
