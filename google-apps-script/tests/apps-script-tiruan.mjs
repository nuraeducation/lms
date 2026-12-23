/** Tiruan Apps Script API + server /exec untuk menguji pembaruan otomatis tanpa menyentuh Google. */
const SCOPE = ["script.projects", "script.deployments", "script.webapp.deploy", "userinfo.email"].map((s) => "https://www.googleapis.com/auth/" + s);
const jawab = (status, isi) => new Response(typeof isi === "string" ? isi : JSON.stringify(isi), { status });
const galat = (status, message) => jawab(status, { error: { code: status, message } });

export const ID_PENERAPAN = "AKfycbTiruanPenerapanServerNura0001";
export const ALAMAT = `https://script.google.com/macros/s/${ID_PENERAPAN}/exec`;
export const ID_PROYEK = "1TiruanProyekNuraLmsXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX";
export const MANIFES_LAMA = {
  timeZone: "Asia/Makassar",
  dependencies: { enabledAdvancedServices: [{ userSymbol: "Drive", version: "v3", serviceId: "drive" }] },
  exceptionLogging: "STACKDRIVER",
  runtimeVersion: "V8",
  webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" },
};
/** Manifes bawaan repositori: layanan Drive belum pernah ditambahkan. */
export const MANIFES_TANPA_DRIVE = { timeZone: "Asia/Makassar", exceptionLogging: "STACKDRIVER", runtimeVersion: "V8", webapp: MANIFES_LAMA.webapp };
export const berkasProyek = (versi, manifes = MANIFES_LAMA) => [
  { name: "appsscript", type: "JSON", source: JSON.stringify(manifes) },
  { name: "Kode", type: "SERVER_JS", source: `var VERSI = '${versi}';` },
  { name: "Index", type: "HTML", source: `<p>${versi}</p>` },
];

/**
 * opsi: { sekarang, terpasang, apiMati, lingkup, izinHabis, rusakSetelahPasang, lambat, milik }
 * Pembaca Google Drive: lapor (server mengenal app.info {layanan}), driveNyala ("manual" = API sudah aktif tanpa layanan,
 * angka = API menyala setelah sekian pertanyaan sejak layanannya terpasang, false = tidak pernah), rusakDenganDrive.
 */
export function buatTiruan(opsi = {}) {
  const terpasang = opsi.terpasang || berkasProyek("1.0.0");
  const t = {
    versi: { 7: terpasang },
    ket: {},
    nomorAkhir: 7,
    isi: opsi.sekarang || terpasang,
    penerapan: 7,
    apiMati: !!opsi.apiMati,
    izinHabis: !!opsi.izinHabis,
    lingkup: opsi.lingkup || SCOPE,
    tulis: [],
    sisaLambat: opsi.lambat || 0,
    tanyaDrive: 0,
  };
  t.ambil = async (url, o = {}) => {
    const u = new URL(url);
    const metode = o.method || "GET";
    if (u.host === "oauth2.googleapis.com") {
      const p = new URLSearchParams(o.body);
      if (t.izinHabis || p.get("refresh_token") !== "segar-1") return jawab(400, { error: "invalid_grant" });
      return jawab(200, { access_token: "akses-1", scope: t.lingkup.join(" ") });
    }
    if (u.host === "www.googleapis.com") return jawab(200, { email: "pemilik@contoh.id" });
    if (u.host === "script.google.com") {
      if (url !== ALAMAT) return jawab(404, "tidak ada");
      let n = t.penerapan;
      if (t.sisaLambat > 0 && n !== 7) {
        t.sisaLambat--;
        n = 7;
      }
      if (opsi.rusakSetelahPasang && n !== 7) return jawab(200, "<html>Error</html>");
      if (opsi.rusakDariAwal) return jawab(500, "<html>Error</html>");
      const kode = t.versi[n].find((f) => f.name === "Kode").source;
      const data = { versi: /VERSI = '([\d.]+)'/.exec(kode)[1], nama: "Uji" };
      const manifes = JSON.parse(t.versi[n].find((f) => f.name === "appsscript").source);
      const terpasang = (manifes.dependencies?.enabledAdvancedServices || []).some((x) => x.serviceId === "drive");
      if (terpasang && opsi.rusakDenganDrive) return jawab(200, "<html>Authorization is required to perform that action.</html>");
      if (opsi.lapor && JSON.parse(o.body).payload?.layanan === true) {
        if (terpasang) t.tanyaDrive++;
        data.drive = { terpasang, aktif: opsi.driveNyala === "manual" || (terpasang && typeof opsi.driveNyala === "number" && t.tanyaDrive > opsi.driveNyala) };
      }
      return jawab(200, { ok: true, data });
    }
    if (u.host !== "script.googleapis.com") throw new Error("host tak terduga " + u.host);
    if (o.headers?.Authorization !== "Bearer akses-1") return galat(401, "Request had invalid authentication credentials.");
    if (t.apiMati) return galat(403, "User has not enabled the Apps Script API. Enable it by visiting https://script.google.com/home/usersettings then retry.");
    const m = /^\/v1\/projects\/([^/]+)(\/.*)?$/.exec(u.pathname);
    const jalur = m[2] || "";
    if (m[1] === "1ProyekLainYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY") {
      return jalur ? galat(404, "Requested entity was not found.") : jawab(200, { scriptId: m[1], title: "Coba-coba" });
    }
    if (m[1] !== ID_PROYEK) return galat(404, "Requested entity was not found.");
    const isi = o.body ? JSON.parse(o.body) : null;
    if (metode !== "GET") t.tulis.push(metode + " " + jalur);
    if (!jalur) return jawab(200, { scriptId: ID_PROYEK, title: "LMS", creator: { email: opsi.milik || "pemilik@contoh.id" } });
    if (jalur === "/deployments/" + ID_PENERAPAN) {
      if (metode === "PUT") {
        if (isi.deploymentConfig.scriptId !== ID_PROYEK) return galat(400, "scriptId is required");
        if (!t.versi[isi.deploymentConfig.versionNumber]) return galat(400, "Version not found");
        t.penerapan = isi.deploymentConfig.versionNumber;
      }
      return jawab(200, { deploymentId: ID_PENERAPAN, deploymentConfig: { versionNumber: t.penerapan }, entryPoints: [{ entryPointType: "WEB_APP" }] });
    }
    if (jalur === "/content") {
      if (metode === "PUT") t.isi = isi.files;
      const n = u.searchParams.get("versionNumber");
      return jawab(200, { scriptId: ID_PROYEK, files: n ? t.versi[n] : t.isi });
    }
    if (jalur === "/versions" && metode === "GET") {
      return jawab(200, { versions: Object.keys(t.versi).map((n) => ({ versionNumber: Number(n), description: t.ket[n] })).reverse() });
    }
    if (jalur === "/versions" && metode === "POST") {
      if (opsi.versiPenuh) return galat(400, "Cannot create more versions: limit exceeded for this script.");
      t.versi[++t.nomorAkhir] = t.isi;
      t.ket[t.nomorAkhir] = isi.description;
      return jawab(200, { versionNumber: t.nomorAkhir });
    }
    return galat(404, "Requested entity was not found.");
  };
  return t;
}
