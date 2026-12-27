// Service worker Nura LMS. Disusun menjadi sw.js oleh tools/build-pages.mjs, yang mengisi RILIS, PUSTAKA, INTI, BAGIAN,
// dan API_BAWAAN di atas berkas ini serta menyambungkan penerima notifikasi push (sw-push.js) di bawahnya.
//
// Aplikasi dibuka dari simpanan perangkat, tidak menunggu jaringan. Setiap kali LMS dibuka, browser memeriksa sw.js; bila
// ada rilis baru, seluruh isinya diunduh dulu di latar belakang, baru dipakai. Halaman yang sedang terbuka diberi tahu
// (pesan "rilis") lalu memuat ulang dirinya pada saat yang tidak mengganggu. Permintaan ke server Apps Script tidak
// pernah disentuh.
const CACHE = "nura-lms-" + RILIS;
const alamat = (x) => new URL(x, self.location).pathname;
const BERANDA = ["./", "index.html"].map(alamat);
const FOLDER_ASET = alamat("aset/");
const FOLDER_PUSTAKA = alamat("pustaka/");
/** Melewati simpanan HTTP browser: isi rilis baru tidak boleh tercampur dengan berkas lama. */
const segar = (u) => new Request(u, { cache: "reload" });

/** Bagian aplikasi (trainer, admin, soal) yang pernah dipakai di perangkat ini. */
async function bagianDipakai() {
  const ada = new Set();
  for (const k of await caches.keys()) {
    if (!k.startsWith("nura-lms-")) continue;
    for (const r of await (await caches.open(k)).keys()) {
      const m = /\/aset\/([a-z]+)\.[0-9a-f]+\.js$/.exec(new URL(r.url).pathname);
      if (m && BAGIAN[m[1]]) ada.add(m[1]);
    }
  }
  return [...ada];
}
async function pasangRilis() {
  const dipakai = await bagianDipakai();
  const c = await caches.open(CACHE);
  try {
    await c.addAll(INTI.map(segar));
    const halaman = await (await c.match("./")).text();
    if (!halaman.includes('"' + RILIS + '"')) throw new Error("rilis " + RILIS + " belum terbit utuh");
  } catch (e) {
    await caches.delete(CACHE); // dicoba lagi pada pemeriksaan berikutnya; rilis yang lama tetap dipakai
    throw e;
  }
  await Promise.all(dipakai.map((b) => c.add(segar(BAGIAN[b])).catch(() => {})));
}
self.addEventListener("install", (e) => {
  e.waitUntil(pasangRilis().then(() => self.skipWaiting()));
});
async function pakaiRilis() {
  const semua = await caches.keys();
  // Satu rilis sebelumnya dipertahankan: halaman yang masih terbuka mungkin belum mengunduh semua bagiannya.
  const lama = semua.filter((k) => k.startsWith("nura-lms-") && k !== CACHE).slice(0, -1);
  const pustaka = semua.filter((k) => k.startsWith("nura-pustaka-") && k !== PUSTAKA);
  await Promise.all(lama.concat(pustaka).map((k) => caches.delete(k)));
  await self.clients.claim();
  for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage({ nura: "rilis", rilis: RILIS });
}
self.addEventListener("activate", (e) => {
  e.waitUntil(pakaiRilis());
});
self.addEventListener("message", (e) => {
  if (e.data && e.data.nura === "rilis?" && e.source) e.source.postMessage({ nura: "rilis", rilis: RILIS });
});

/** Isi simpanan rilis ini, atau undefined (juga bila penyimpanan perangkat sedang bermasalah). */
const simpanan = (kunci) => caches.open(CACHE).then((c) => c.match(kunci)).catch(() => undefined);
/** Berkas yang isinya tidak pernah berubah untuk alamat yang sama: sekali diunduh, seterusnya dari simpanan. */
async function ambilTetap(r, nama) {
  const c = await caches.open(nama).catch(() => null);
  const ada = c && ((await c.match(r.url).catch(() => null)) || (await caches.match(r.url).catch(() => null)));
  if (ada) return ada;
  const res = await fetch(r);
  if (c && res.status === 200) c.put(r.url, res.clone()).catch(() => {});
  return res;
}
self.addEventListener("fetch", (e) => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (r.mode === "navigate") {
    // Hanya halaman LMS yang dibuka dari simpanan; halaman lain (mis. kode.html) selalu yang terbaru.
    if (BERANDA.includes(u.pathname)) e.respondWith(simpanan("./").then((ada) => ada || fetch(r)));
    else e.respondWith(fetch(r).catch(() => simpanan("./").then((ada) => ada || Response.error())));
    return;
  }
  if (u.pathname.startsWith(FOLDER_PUSTAKA)) e.respondWith(ambilTetap(r, PUSTAKA));
  else if (u.pathname.startsWith(FOLDER_ASET)) e.respondWith(ambilTetap(r, CACHE));
  else e.respondWith(simpanan(r).then((ada) => ada || fetch(r)));
});

// Notifikasi perangkat diketuk: buka LMS (atau tampilkan jendela yang sudah terbuka) di halaman Notifikasi.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
      const c = cs.find((x) => x.url.startsWith(self.registration.scope));
      if (!c) return self.clients.openWindow("./#notifikasi");
      c.postMessage({ nura: "buka-notifikasi" });
      return c.focus();
    }),
  );
});
