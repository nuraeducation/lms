/**
 * Memperbarui server Nura LMS di Google Apps Script lewat Apps Script API resmi, tanpa salin-tempel kode.
 *
 * Yang dilakukan:
 *   1. memastikan proyeknya benar (memuat penerapan yang dipakai pages/alamat-server.txt) sebelum mengubah apa pun;
 *   2. mengganti isi proyek dengan dist/Kode.gs (manifes: layanan & zona waktu yang ada dipertahankan). Tampilan tidak ikut:
 *      ia terbit di GitHub Pages, jadi Index.html lama di proyek dibuang (isinya tetap ada di Riwayat proyek);
 *   3. membuat versi baru dan memasangnya pada penerapan yang SAMA, sehingga alamat /exec tidak berubah;
 *   4. menanyakan versi ke server; bila server jadi rusak, penerapan dikembalikan ke versi sebelumnya;
 *   5. sesudah itu, terpisah: menyalakan layanan Google Drive (OCR hasil scan & foto soal) bila belum aktif. Langkah ini
 *      hanya tambahan: bila server menolaknya, proyek dikembalikan ke keadaan sebelum langkah ini.
 * Isi proyek yang belum tersimpan sebagai versi dicadangkan dulu (Apps Script → Riwayat proyek).
 *
 * Dipakai oleh alur kerja .github/workflows/server.yml dan pengaturan awal (pasang.sh).
 * Jalankan: NURA_APPS_SCRIPT='{"scriptId":…}' node tools/pasang-server.mjs
 * Izin Google hanya dibaca dari variabel lingkungan dan tidak pernah dicetak.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://script.googleapis.com/v1/projects/";
export const NAMA_SECRET = "NURA_APPS_SCRIPT";
export const URL_SETELAN_API = "https://script.google.com/home/usersettings";

export class GalatPasang extends Error {
  /** kode: IZIN_HABIS | IZIN_KURANG | API_MATI | AKSES | TIDAK_ADA | PROYEK_SALAH | VERSI_PENUH | RUSAK | LAIN */
  constructor(kode, pesan) {
    super(pesan);
    this.kode = kode;
  }
}

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const rapi = (s) => String(s ?? "").replace(/\r\n?/g, "\n").trim();

/** Alamat server (…/exec) dari pages/alamat-server.txt. */
export function bacaAlamat(berkas = path.join(root, "pages/alamat-server.txt")) {
  const baris = fs.existsSync(berkas) ? fs.readFileSync(berkas, "utf8").split(/\r?\n/).map((s) => s.trim()) : [];
  return baris.find((s) => s && !s.startsWith("#")) || "";
}

export function idPenerapan(alamat) {
  const m = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/([A-Za-z0-9_-]{20,})\/exec$/.exec(String(alamat || "").trim());
  if (!m) throw new GalatPasang("LAIN", "Alamat server di pages/alamat-server.txt belum diisi atau bukan URL aplikasi web Apps Script (…/exec).");
  return m[1];
}

/** Kode yang akan dipasang, dari folder dist/. */
export function bacaBerkas() {
  const baca = (f) => fs.readFileSync(path.join(root, "dist", f), "utf8");
  return {
    kode: baca("Kode.gs"),
    manifes: JSON.parse(baca("appsscript.json")),
    versi: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version,
  };
}

/** Menukar izin tersimpan dengan token akses sementara (±1 jam). Hasil: { token, lingkup: [...] }. */
export async function ambilToken(izin, ambil = fetch) {
  const res = await ambil("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: izin.clientId,
      client_secret: izin.clientSecret,
      refresh_token: izin.refreshToken,
    }).toString(),
    signal: AbortSignal.timeout(60000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) {
    if (j.error === "invalid_grant") {
      throw new GalatPasang("IZIN_HABIS", "Izin Google sudah tidak berlaku (dicabut, atau lebih dari 6 bulan tidak dipakai). Ulangi pengaturan awal pembaruan otomatis satu kali.");
    }
    throw new GalatPasang("LAIN", `Google menolak izin tersimpan (HTTP ${res.status}${j.error ? ", " + j.error : ""}).`);
  }
  return { token: j.access_token, lingkup: String(j.scope || "").split(/\s+/).filter(Boolean) };
}

/** Pemanggil Apps Script API untuk satu proyek, dengan coba ulang saat Google sibuk. */
export function klienProyek({ token, scriptId, ambil = fetch, jeda = 3000 }) {
  return async (metode, jalur, isi) => {
    for (let ke = 1; ; ke++) {
      let res;
      try {
        res = await ambil(API + encodeURIComponent(scriptId) + jalur, {
          method: metode,
          headers: { Authorization: "Bearer " + token, ...(isi ? { "Content-Type": "application/json" } : {}) },
          body: isi ? JSON.stringify(isi) : undefined,
          signal: AbortSignal.timeout(120000),
        });
      } catch (e) {
        if (ke < 4) {
          await tidur(jeda * ke);
          continue;
        }
        throw new GalatPasang("LAIN", "Apps Script API tidak dapat dihubungi: " + (e?.message || e));
      }
      if ((res.status === 429 || res.status >= 500) && ke < 4) {
        await tidur(jeda * ke);
        continue;
      }
      const teks = await res.text();
      let j = {};
      try {
        j = JSON.parse(teks);
      } catch {
        /* bukan JSON */
      }
      if (res.ok) return j;
      const pesan = j.error?.message || `HTTP ${res.status}`;
      if (res.status === 403 && /has not enabled the Apps Script API/i.test(pesan)) {
        throw new GalatPasang("API_MATI", `Google Apps Script API belum dinyalakan di akun ini. Buka ${URL_SETELAN_API} dan nyalakan.`);
      }
      if (res.status === 403 && /insufficient authentication scopes/i.test(pesan)) {
        throw new GalatPasang("IZIN_KURANG", "Izin Google belum lengkap. Ulangi pengaturan awal dan centang semua kotak izin.");
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        throw new GalatPasang(res.status === 404 ? "TIDAK_ADA" : "AKSES", pesan);
      }
      if (/version/i.test(pesan) && /limit|maximum|too many|exceed/i.test(pesan)) {
        throw new GalatPasang("VERSI_PENUH", `Jumlah versi di proyek Apps Script sudah penuh (maksimal 200). Buka proyek → Riwayat proyek → hapus versi lama, lalu ulangi. (${pesan})`);
      }
      throw new GalatPasang("LAIN", `Apps Script API menolak (HTTP ${res.status}): ${pesan}`);
    }
  };
}

/** Memastikan proyek dapat dibuka akun ini dan memuat penerapan yang dipakai LMS. Tidak mengubah apa pun. */
export async function periksaProyek(api, alamat) {
  const id = idPenerapan(alamat);
  let proyek;
  try {
    proyek = await api("GET", "");
  } catch (e) {
    if (e.kode === "TIDAK_ADA" || e.kode === "AKSES") {
      throw new GalatPasang("AKSES", "Akun Google ini tidak dapat membuka proyek tersebut. Pastikan tautannya benar dan akunnya sama dengan akun yang dipakai memasang LMS.");
    }
    throw e;
  }
  let penerapan;
  try {
    penerapan = await api("GET", "/deployments/" + id);
  } catch (e) {
    if (e.kode === "TIDAK_ADA" || e.kode === "AKSES") {
      throw new GalatPasang("PROYEK_SALAH", `Proyek "${proyek.title || "tanpa nama"}" bukan proyek yang menjalankan LMS (penerapan …${id.slice(-8)} tidak ada di sana). Belum ada yang diubah.`);
    }
    throw e;
  }
  const nomor = Number(penerapan.deploymentConfig?.versionNumber || 0);
  const web = (penerapan.entryPoints || []).some((x) => x.entryPointType === "WEB_APP");
  if (!nomor || (penerapan.entryPoints?.length && !web)) {
    throw new GalatPasang("PROYEK_SALAH", `Penerapan …${id.slice(-8)} bukan aplikasi web berversi. Belum ada yang diubah.`);
  }
  return { id, proyek, penerapan, nomor };
}

/** Manifes baru: setelan yang sudah ada (layanan Drive, zona waktu, cakupan) dipertahankan. */
export function gabungManifes(lama, bawaan) {
  return {
    ...bawaan,
    ...(lama && typeof lama === "object" ? lama : {}),
    runtimeVersion: bawaan.runtimeVersion,
    webapp: { ...bawaan.webapp },
  };
}

const urut = (x) =>
  Array.isArray(x) ? x.map(urut) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, urut(x[k])])) : x;
function bacaManifes(files) {
  const f = (files || []).find((x) => x.type === "JSON" && x.name === "appsscript");
  try {
    return f ? JSON.parse(f.source) : null;
  } catch {
    return null;
  }
}
/** Bentuk isi proyek yang bisa dibandingkan (urutan file, akhir baris & spasi manifes diabaikan). */
function sidik(files) {
  return JSON.stringify(
    (files || [])
      .map((f) => {
        let isi = rapi(f.source);
        if (f.type === "JSON") {
          try {
            isi = JSON.stringify(urut(JSON.parse(f.source)));
          } catch {
            /* bandingkan apa adanya */
          }
        }
        return [f.name, f.type, isi];
      })
      .sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)),
  );
}

/**
 * Menanyakan versi ke server seperti tampilan LMS. Hasil: { versi } atau { galat }.
 * Dengan payload { layanan: true }, server 1.13+ menyertakan drive: { terpasang, aktif } (pembaca Google Drive).
 */
export async function tanyaServer(alamat, ambil = fetch, payload = {}) {
  try {
    const res = await ambil(alamat, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "app.info", token: "", payload }),
      redirect: "follow",
      signal: AbortSignal.timeout(60000),
    });
    const teks = await res.text();
    let j = null;
    try {
      j = JSON.parse(teks);
    } catch {
      /* halaman kesalahan / halaman masuk Google */
    }
    if (res.ok && j?.ok && j.data?.versi) return { versi: String(j.data.versi), ...(j.data.drive ? { drive: j.data.drive } : {}) };
    if (/accounts\.google\.com|ServiceLogin/i.test(teks)) return { galat: "server meminta login Google" };
    return { galat: `jawaban tidak dikenal (HTTP ${res.status})` };
  } catch (e) {
    return { galat: e?.message || String(e) };
  }
}

/**
 * Memperbarui server. Hasil: { status: "sama" | "diperbarui" | "menunggu", dari, versi, nomor }.
 * "menunggu": versi baru sudah dipasang tetapi server masih menjawab dengan versi lama.
 */
export async function perbaruiServer({ api, alamat, berkas, ambil = fetch, catat = () => {}, jeda = 8000, maksTanya = 15 }) {
  const { id, proyek, nomor } = await periksaProyek(api, alamat);
  const sebelum = await tanyaServer(alamat, ambil);
  catat(sebelum.versi ? `Server sekarang versi ${sebelum.versi}.` : `Server sekarang belum menjawab dengan baik: ${sebelum.galat}.`);

  const [terpasang, sekarang] = [(await api("GET", "/content?versionNumber=" + nomor)).files || [], (await api("GET", "/content")).files || []];
  const manifes = gabungManifes(bacaManifes(sekarang) || bacaManifes(terpasang), berkas.manifes);
  const tujuan = [
    { name: "appsscript", type: "JSON", source: JSON.stringify(manifes, null, 2) },
    { name: "Kode", type: "SERVER_JS", source: berkas.kode },
  ];
  if (sidik(terpasang) === sidik(tujuan)) {
    catat("Kode di server sudah sama dengan kode di GitHub.");
    return { status: "sama", dari: sebelum.versi || "", versi: berkas.versi, nomor };
  }

  if (sidik(sekarang) !== sidik(tujuan)) {
    // Isi editor yang berbeda dari versi terpasang hanya ada di editor: simpan dulu agar bisa dilihat lagi.
    if (sekarang.length && sidik(sekarang) !== sidik(terpasang)) {
      const c = await api("POST", "/versions", { description: "Cadangan sebelum pembaruan otomatis" });
      catat(`Isi editor yang lama dicadangkan sebagai versi ${c.versionNumber}.`);
    }
    const lain = sekarang.filter((f) => !tujuan.some((t) => t.name === f.name && t.type === f.type)).map((f) => f.name);
    if (lain.length) catat(`File lama yang tidak dipakai lagi: ${lain.join(", ")}.`);
    await api("PUT", "/content", { files: tujuan });
    catat("Kode baru sudah masuk ke Apps Script.");
  }

  const keterangan = `Nura LMS ${berkas.versi} (pembaruan otomatis)`;
  const baru = Number((await api("POST", "/versions", { description: keterangan })).versionNumber);
  if (!baru) throw new GalatPasang("LAIN", "Apps Script tidak memberi nomor versi baru. Server masih memakai versi lama.");
  const pasang = (n, ket) =>
    api("PUT", "/deployments/" + id, { deploymentConfig: { scriptId: proyek.scriptId, versionNumber: n, manifestFileName: "appsscript", description: ket } });
  await pasang(baru, keterangan);
  catat(`Versi ${baru} dipasang di alamat yang sama. Memeriksa server…`);

  let hasil = {};
  for (let ke = 1; ke <= maksTanya; ke++) {
    hasil = await tanyaServer(alamat, ambil);
    if (hasil.versi === berkas.versi) {
      catat(`Server menjawab dengan versi ${hasil.versi}.`);
      return { status: "diperbarui", dari: sebelum.versi || "", versi: hasil.versi, nomor: baru };
    }
    if (ke < maksTanya) await tidur(jeda);
  }
  if (hasil.versi) return { status: "menunggu", dari: sebelum.versi || "", versi: hasil.versi, nomor: baru };
  if (sebelum.versi) {
    try {
      await pasang(nomor, `Nura LMS ${sebelum.versi} (dikembalikan otomatis)`);
    } catch (e) {
      throw new GalatPasang("RUSAK", `Server tidak menjawab dengan benar setelah diperbarui (${hasil.galat}) dan gagal dikembalikan (${e.message}). Buka Apps Script → Terapkan → Kelola penerapan → ✏️ → pilih versi ${nomor} → Terapkan.`);
    }
    throw new GalatPasang("RUSAK", `Setelah diperbarui, server tidak menjawab dengan benar (${hasil.galat}). Server sudah dikembalikan ke versi ${sebelum.versi}, jadi LMS tetap bisa dipakai.`);
  }
  throw new GalatPasang("RUSAK", `Kode baru sudah dipasang, tetapi server belum menjawab dengan benar (${hasil.galat}). Sebelum diperbarui pun server sudah bermasalah.`);
}

const LAYANAN_DRIVE = { userSymbol: "Drive", version: "v3", serviceId: "drive" };
const KET_DRIVE = "layanan Google Drive";
const daftarLayanan = (manifes) => manifes?.dependencies?.enabledAdvancedServices || [];

/**
 * Menyalakan layanan "Drive API" di proyek bila server melaporkan belum aktif: menambahkannya ke manifes, sama seperti
 * menekan + Layanan → Drive API di editor. Dijalankan SETELAH kode baru terbukti jalan. Bila server menolak (mis. meminta
 * izin baru), isi proyek & penerapan dikembalikan; setelah dua kali ditolak tidak dicoba lagi.
 * Hasil: { status: "aktif" | "belum" | "dikembalikan" | "dilewati", baru: true bila baru saja dinyalakan, sebab }
 */
export async function nyalakanDrive({ api, alamat, ambil = fetch, catat = () => {}, jeda = 8000, maksTanya = 20 }) {
  const tanya = () => tanyaServer(alamat, ambil, { layanan: true });
  const kini = await tanya();
  if (!kini.versi) return { status: "dilewati", sebab: kini.galat };
  if (!kini.drive) return { status: "dilewati", sebab: `server versi ${kini.versi} belum dapat melaporkan keadaan Google Drive` };
  if (kini.drive.aktif) return { status: "aktif" };

  const { id, proyek, nomor } = await periksaProyek(api, alamat);
  const terpasang = (await api("GET", "/content?versionNumber=" + nomor)).files || [];
  const manifes = bacaManifes(terpasang);
  if (!manifes) return { status: "dilewati", sebab: "manifes proyek tidak terbaca" };
  if (daftarLayanan(manifes).some((x) => x.serviceId === "drive")) return { status: "belum", sebab: "layanannya sudah terpasang, tetapi API-nya belum aktif" };
  const riwayat = (await api("GET", "/versions?pageSize=200")).versions || [];
  if (riwayat.filter((v) => String(v.description || "").includes(KET_DRIVE)).length >= 2) return { status: "belum", sebab: "sudah dua kali dicoba dan ditolak server" };

  const bersih = terpasang.map(({ name, type, source }) => ({ name, type, source }));
  const berubah = bersih.map((f) =>
    f.type === "JSON" && f.name === "appsscript"
      ? { ...f, source: JSON.stringify({ ...manifes, dependencies: { ...manifes.dependencies, enabledAdvancedServices: [...daftarLayanan(manifes), LAYANAN_DRIVE] } }, null, 2) }
      : f,
  );
  const sekarang = (await api("GET", "/content")).files || [];
  if (sidik(sekarang) !== sidik(terpasang)) {
    const c = await api("POST", "/versions", { description: "Cadangan sebelum pembaruan otomatis" });
    catat(`Isi editor yang lama dicadangkan sebagai versi ${c.versionNumber}.`);
  }
  const pasang = (n, ket) =>
    api("PUT", "/deployments/" + id, { deploymentConfig: { scriptId: proyek.scriptId, versionNumber: n, manifestFileName: "appsscript", description: ket } });
  let terpasangBaru = false;
  const kembalikan = async (sebab) => {
    try {
      await api("PUT", "/content", { files: bersih });
      if (terpasangBaru) await pasang(nomor, `Nura LMS ${kini.versi} (dikembalikan otomatis)`);
    } catch (e) {
      throw new GalatPasang("RUSAK", `Server bermasalah setelah layanan Google Drive ditambahkan (${sebab}) dan gagal dikembalikan (${e.message}). Buka Apps Script → Terapkan → Kelola penerapan → ✏️ → pilih versi ${nomor} → Terapkan.`);
    }
    return { status: "dikembalikan", sebab };
  };

  catat("Menyalakan layanan Google Drive (pembaca hasil scan & foto soal)…");
  try {
    await api("PUT", "/content", { files: berubah });
    const keterangan = `Nura LMS ${kini.versi} + ${KET_DRIVE}`;
    const baru = Number((await api("POST", "/versions", { description: keterangan })).versionNumber);
    if (!baru) throw new Error("Apps Script tidak memberi nomor versi baru");
    terpasangBaru = true;
    await pasang(baru, keterangan);
  } catch (e) {
    return kembalikan(e.message);
  }
  // Server lama dapat masih menjawab sebentar; versi baru dikenali dari layanan yang sudah "terpasang".
  let gagal = 0;
  let akhir = {};
  for (let ke = 1; ke <= maksTanya; ke++) {
    await tidur(jeda);
    akhir = await tanya();
    gagal = akhir.versi ? 0 : gagal + 1;
    if (gagal >= 3) break;
    if (akhir.drive?.terpasang && akhir.drive.aktif) return { status: "aktif", baru: true };
  }
  if (gagal) return kembalikan(akhir.galat);
  return { status: "belum", baru: true, sebab: akhir.drive?.terpasang ? "layanannya sudah dipasang, API-nya belum menyala" : "versi dengan layanan itu belum terbaca" };
}

/** Membaca secret JSON { scriptId, clientId, clientSecret, refreshToken }. */
export function bacaIzin(teks) {
  let j;
  try {
    j = JSON.parse(teks);
  } catch {
    j = null;
  }
  const kunci = ["scriptId", "clientId", "clientSecret", "refreshToken"];
  if (!j || kunci.some((k) => typeof j[k] !== "string" || !j[k])) {
    throw new GalatPasang("LAIN", `Isi secret ${NAMA_SECRET} tidak lengkap. Ulangi pengaturan awal pembaruan otomatis.`);
  }
  return j;
}

const CARA_DRIVE = 'Cara manual: buka editor Apps Script → + di samping "Layanan" → Drive API → Tambahkan (bila "Drive" sudah ada di daftar itu: ⋮ → Hapus, lalu tambahkan lagi). Statusnya terlihat di LMS → Pengaturan & Otomasi → "Pembaca Google Drive". PDF, Word, dan Excel yang teksnya dapat disorot tetap terbaca tanpa layanan ini.';
/** Menyalakan pembaca Google Drive lalu melaporkannya. Masalah di sini tidak menggagalkan pembaruan, kecuali server ikut rusak. */
async function laporDrive({ api, lapor, menunggu }) {
  if (menunggu) return 0;
  let d;
  try {
    d = await nyalakanDrive({ api, alamat: bacaAlamat(), catat: (s) => console.log(s) });
  } catch (e) {
    if (e.kode === "RUSAK") throw e;
    d = { status: "dilewati", sebab: e?.message || String(e) };
  }
  if (d.status === "aktif") lapor("notice", "Pembaca Google Drive (OCR) aktif", (d.baru ? "Baru saja dinyalakan. " : "") + "Hasil scan dan foto soal dapat dibaca.");
  else lapor("warning", d.status === "dikembalikan" ? "Pembaca Google Drive (OCR) belum dapat dinyalakan otomatis" : "Pembaca Google Drive (OCR) belum aktif", `${d.sebab ? "Sebab: " + d.sebab + ". " : ""}${d.status === "dikembalikan" ? "Server sudah dikembalikan dan tetap berjalan. " : ""}${CARA_DRIVE}`);
  return 0;
}

/** Jalur alur kerja GitHub. */
async function utama() {
  const keluaran = (s) => process.env.GITHUB_STEP_SUMMARY && fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + "\n");
  const lapor = (jenis, judul, isi) => {
    console.log(`::${jenis} title=${judul}::${String(isi).replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
    keluaran(`**${judul}**\n\n${isi}`);
  };
  const teks = String(process.env[NAMA_SECRET] || "").trim();
  if (!teks) {
    lapor("notice", "Pembaruan server otomatis belum disiapkan", 'Server Apps Script tidak diubah. Panduan sekali atur (bisa dari HP): google-apps-script/README.md → "Pembaruan otomatis".');
    return 0;
  }
  try {
    const izin = bacaIzin(teks);
    // GitHub hanya menyamarkan isi secret secara utuh, jadi bagian-bagiannya disamarkan sendiri.
    for (const k of ["clientSecret", "refreshToken"]) console.log("::add-mask::" + izin[k]);
    const { token } = await ambilToken(izin);
    console.log("::add-mask::" + token);
    const berkas = bacaBerkas();
    const api = klienProyek({ token, scriptId: izin.scriptId });
    const h = await perbaruiServer({ api, alamat: bacaAlamat(), berkas, catat: (s) => console.log(s) });
    if (h.status === "sama") lapor("notice", `Server sudah versi ${h.versi}`, "Kode di Apps Script sama dengan kode di GitHub, tidak ada yang diubah.");
    else if (h.status === "diperbarui") lapor("notice", `Server diperbarui ke versi ${h.versi}`, `Sebelumnya: ${h.dari || "tidak menjawab"}. Dipasang sebagai versi ${h.nomor} pada alamat yang sama.`);
    else lapor("warning", `Server masih menjawab versi ${h.versi}`, `Versi ${berkas.versi} sudah dipasang (versi ${h.nomor}); biasanya terbaca dalam beberapa menit.`);
    return await laporDrive({ api, lapor, menunggu: h.status === "menunggu" });
  } catch (e) {
    lapor("error", "Server belum diperbarui", e?.message || String(e));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await utama();
