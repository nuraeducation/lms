// Notifikasi push (Web Push): LMS di Layar Utama iPhone/iPad (iOS 16.4+), Chrome, Edge, Firefox.
// Server Apps Script hanya mengirim "ketukan" push tanpa isi. Service worker mengambil isi notifikasi terbaru dari
// server (aksi notif.ringkas) memakai token yang disimpan halaman di IndexedDB perangkat ini, lalu menampilkannya.
// Disisipkan ke sw.js oleh tools/build-pages.mjs (API_BAWAAN = alamat server saat halaman disusun).

const IKON_NOTIF = { PESAN: "📢", JADWAL: "🗓️", PENGINGAT: "⏰", PTS: "🎓", MATERI: "📚", NILAI: "🏆", SISTEM: "🔔" };
const GETAR = { pesan: [120, 80, 120], pengingat: [250, 120, 250, 120, 400] };
const BATAS_AMBIL_MS = 20000;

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
function tampilkanPush(n) {
  const pengingat = n.jenis === "PENGINGAT";
  return self.registration.showNotification((IKON_NOTIF[n.jenis] || "🔔") + " " + n.judul, {
    body: String(n.pesan || "").slice(0, 240),
    tag: "nura-" + n.id,
    renotify: true,
    icon: "icon-192.png",
    badge: "favicon-32.png",
    data: { url: "./#notifikasi" },
    requireInteraction: pengingat,
    vibrate: GETAR[pengingat ? "pengingat" : "pesan"],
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

async function terimaPush() {
  let d = {};
  try {
    d = await bacaPush(["token", "api", "sejak"]);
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
  } catch (e) { /* abaikan */ }
  const item = r.item.slice(0, 3);
  if (!item.length) {
    // Sudah dimunculkan halaman yang sedang terbuka atau oleh push sebelumnya.
    return tampilkanUmum("Nura LMS", r.baru > 0 ? "Ada " + r.baru + " pemberitahuan belum dibaca." : "Pemberitahuan terbaru sudah dibaca. Ketuk untuk membuka.");
  }
  // Yang terlama lebih dulu, sehingga notifikasi terbaru berada paling atas.
  for (const n of item.slice().reverse()) await tampilkanPush(n);
  await kabariHalaman({ nura: "push", ids: item.map((n) => n.id) });
}
self.addEventListener("push", (e) => {
  e.waitUntil(terimaPush().catch(() => tampilkanUmum("Nura LMS", "Ada pemberitahuan baru. Ketuk untuk membuka.")));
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
  await ambilServer(api, { action: "push.daftar", token: d.token, payload: { endpoint: baru.endpoint, kunci: d.kunci, perangkat: d.perangkat || "", asal: self.location.origin } });
  if (e.oldSubscription && e.oldSubscription.endpoint !== baru.endpoint) {
    await ambilServer(api, { action: "push.hapus", token: d.token, payload: { endpoint: e.oldSubscription.endpoint } });
  }
}
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(gantiLangganan(e).catch(() => {}));
});
