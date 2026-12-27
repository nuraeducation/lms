/**
 * Harness pengujian: menjalankan kode Apps Script (src/*.js) di Node dengan tiruan layanan Google.
 * Tiruan Sheets meniru perilaku penting Google Sheets:
 *  - teks yang tampak seperti angka/tanggal/jam/boolean dikonversi otomatis (kecuali diawali apostrof)
 *  - teks berawalan "=" dianggap rumus (dikembalikan sebagai #ERROR! agar celah injeksi terdeteksi)
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { docxDariTeks } from "./docx-tulis.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SRC = path.resolve(here, "../src");
const TZ = "Asia/Jakarta";

/** Muat hanya file logika murni (untuk unit test). */
export function loadLogic() {
  const ctx = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(path.join(SRC, "02_Logic.js"), "utf8"), ctx, { filename: "02_Logic.js" });
  return ctx;
}

function formatDate(date, tz, pattern) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[parts.weekday];
  return pattern
    .replace(/'([^']*)'/g, "\u0000$1\u0000")
    .replace("yyyy", parts.year)
    .replace("MM", parts.month)
    .replace("dd", parts.day)
    .replace("HH", parts.hour)
    .replace("mm", parts.minute)
    .replace("ss", parts.second)
    .replace(/\bu\b/, String(wd))
    .replace(/\u0000/g, "");
}

export const DIST = path.resolve(here, "../dist");

export function createGas(options = {}) {
  const asal = options.bundle ? DIST : SRC;
  const logs = [];
  const recConsole = {
    log: (...a) => logs.push(a.join(" ")),
    warn: (...a) => logs.push("WARN " + a.join(" ")),
    error: (...a) => {
      logs.push("ERROR " + a.join(" "));
      if (options.echoErrors) console.error(...a);
    },
    info: (...a) => logs.push(a.join(" ")),
  };
  const ctx = vm.createContext({ console: recConsole });
  const VmDate = vm.runInContext("Date", ctx);
  const vmArray = (arr) => vm.runInContext("(function(a){return Array.from(a)})", ctx)(arr);

  // ---------------- Sheets ----------------
  let idSeq = 1;
  const spreadsheets = new Map();
  // reads/writes = panggilan ke Sheets; cache = panggilan ke CacheService; urutan = catatan flush & pelepasan kunci.
  const stats = { reads: 0, writes: 0, cache: 0, urutan: [] };

  function sheetsConvert(v) {
    if (typeof v !== "string") return v instanceof Date ? new VmDate(v.getTime()) : v;
    if (v.startsWith("'")) return { text: v.slice(1) };
    if (v.startsWith("=")) return { formula: v };
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (/^(true|false)$/i.test(v)) return v.toUpperCase() === "TRUE";
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return new VmDate(Date.UTC(+m[1], +m[2] - 1, +m[3]) - 7 * 3600e3);
    m = /^(\d{1,2}):(\d{2})$/.exec(v);
    if (m) return new VmDate(Date.UTC(1899, 11, 30, +m[1], +m[2]) - 7 * 3600e3);
    return v;
  }
  function cellValue(c) {
    if (c === undefined || c === null) return "";
    if (typeof c === "object" && !(c instanceof VmDate) && "text" in c) return c.text;
    if (typeof c === "object" && !(c instanceof VmDate) && "formula" in c) return "#ERROR!";
    return c;
  }

  class FakeRange {
    constructor(sheet, row, col, rows, cols) {
      Object.assign(this, { sheet, row, col, rows, cols });
    }
    getValues() {
      stats.reads++;
      const out = [];
      for (let r = 0; r < this.rows; r++) {
        const line = [];
        for (let c = 0; c < this.cols; c++) line.push(cellValue((this.sheet.data[this.row - 1 + r] || [])[this.col - 1 + c]));
        out.push(vmArray(line));
      }
      return vmArray(out);
    }
    getValue() {
      return this.getValues()[0][0];
    }
    setValues(values) {
      stats.writes++;
      if (values.length !== this.rows || values.some((r) => r.length !== this.cols)) {
        throw new Error(`Jumlah baris/kolom data tidak cocok dengan rentang (${values.length}x${values[0]?.length} vs ${this.rows}x${this.cols})`);
      }
      for (const line of values) {
        for (const v of line) {
          if (typeof v === "string" && v.length > 50000) throw new Error("Your input contains more than the maximum of 50000 characters in a single cell.");
        }
      }
      values.forEach((line, r) => {
        const rowIdx = this.row - 1 + r;
        this.sheet.data[rowIdx] ||= [];
        line.forEach((v, c) => (this.sheet.data[rowIdx][this.col - 1 + c] = sheetsConvert(v)));
      });
      return this;
    }
    setValue(v) {
      return this.setValues([[v]]);
    }
    clearContent() {
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.sheet.data[this.row - 1 + r]) this.sheet.data[this.row - 1 + r][this.col - 1 + c] = "";
      return this;
    }
    setFontWeight() {
      return this;
    }
    setBackground() {
      return this;
    }
    setNumberFormat() {
      return this;
    }
    /** TextFinder sederhana: cari sel yang isinya sama persis (matchEntireCell). */
    createTextFinder(teks) {
      const self = this;
      return {
        matchEntireCell() {
          return this;
        },
        findNext() {
          for (let r = 0; r < self.rows; r++) {
            for (let c = 0; c < self.cols; c++) {
              const row = self.sheet.data[self.row - 1 + r] || [];
              if (String(cellValue(row[self.col - 1 + c] ?? "")) === String(teks)) {
                const baris = self.row + r;
                return { getRow: () => baris };
              }
            }
          }
          return null;
        },
      };
    }
  }

  class FakeSheet {
    constructor(ss, name) {
      Object.assign(this, { ss, name, data: [] });
    }
    getName() {
      return this.name;
    }
    getLastRow() {
      for (let r = this.data.length - 1; r >= 0; r--) if ((this.data[r] || []).some((c) => cellValue(c) !== "")) return r + 1;
      return 0;
    }
    getLastColumn() {
      let max = 0;
      this.data.forEach((row) => row && row.forEach((c, i) => cellValue(c) !== "" && (max = Math.max(max, i + 1))));
      return max;
    }
    getRange(row, col, rows = 1, cols = 1) {
      if (row < 1 || col < 1 || rows < 1 || cols < 1) throw new Error("Koordinat rentang tidak valid");
      return new FakeRange(this, row, col, rows, cols);
    }
    getDataRange() {
      return new FakeRange(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1));
    }
    appendRow(arr) {
      this.getRange(this.getLastRow() + 1, 1, 1, arr.length).setValues([arr]);
    }
    deleteRow(r) {
      stats.writes++;
      this.data.splice(r - 1, 1);
    }
    deleteRows(r, n) {
      stats.writes++;
      this.data.splice(r - 1, n);
    }
    setFrozenRows() {}
    /** Untuk pengujian: isi mentah baris (setelah konversi Sheets). */
    raw(row) {
      return (this.data[row - 1] || []).map(cellValue);
    }
  }

  class FakeSpreadsheet {
    constructor(name) {
      this.id = "ss" + idSeq++;
      this.name = name;
      this.sheets = [new FakeSheet(this, "Sheet1")];
      spreadsheets.set(this.id, this);
    }
    getId() {
      return this.id;
    }
    getUrl() {
      return "https://docs.google.com/spreadsheets/d/" + this.id;
    }
    getSheetByName(n) {
      return this.sheets.find((s) => s.name === n) || null;
    }
    insertSheet(n) {
      const s = new FakeSheet(this, n);
      this.sheets.push(s);
      return s;
    }
    getSheets() {
      return vmArray(this.sheets);
    }
    deleteSheet(sh) {
      this.sheets = this.sheets.filter((s) => s !== sh);
    }
  }

  const bound = options.bound === false ? null : new FakeSpreadsheet("Database (terikat)");
  const ui = { alerts: [] };
  const SpreadsheetApp = {
    openById: (id) => {
      const s = spreadsheets.get(id);
      if (!s) throw new Error("Spreadsheet tidak ditemukan");
      return s;
    },
    getActiveSpreadsheet: () => bound,
    create: (name) => new FakeSpreadsheet(name),
    flush: () => void stats.urutan.push("flush"),
    getUi: () => {
      if (!options.withUi) throw new Error("Cannot call SpreadsheetApp.getUi() from this context.");
      return {
        alert: (title, msg) => ui.alerts.push({ title, msg }),
        ButtonSet: { OK: "OK" },
        createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }),
      };
    },
  };

  // ---------------- Properties, Cache, Lock ----------------
  const props = new Map();
  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => props.set(k, String(v)),
      deleteProperty: (k) => props.delete(k),
    }),
  };
  const cacheStore = new Map();
  // Seperti aslinya: kunci paling panjang 250 aksara, isi paling besar 100 KB (dihitung dalam bita), paling lama 6 jam.
  const ambilCache = (k) => {
    if (String(k).length > 250) throw new Error("Argument too large: key");
    const e = cacheStore.get(String(k));
    return e && e.exp >= Date.now() ? e.v : null;
  };
  const taruhCache = (k, v, ttl = 600) => {
    if (String(k).length > 250) throw new Error("Argument too large: key");
    if (Buffer.byteLength(String(v)) > 100 * 1024) throw new Error("Argument too large: value");
    if (ttl < 1 || ttl > 21600) throw new Error("Argument invalid: expirationInSeconds");
    cacheStore.set(String(k), { v: String(v), exp: Date.now() + ttl * 1000 });
    if (k.startsWith("v:")) stats.urutan.push("versi " + k.slice(2));
  };
  const hitungCache = (fn) => (...a) => (stats.cache++, fn(...a));
  const cache = {
    get: hitungCache(ambilCache),
    put: hitungCache(taruhCache),
    putAll: hitungCache((isi, ttl) => Object.keys(isi).forEach((k) => taruhCache(k, isi[k], ttl))),
    remove: hitungCache((k) => void cacheStore.delete(k)),
    removeAll: hitungCache((ks) => ks.forEach((k) => cacheStore.delete(k))),
    getAll: hitungCache((ks) => Object.fromEntries(ks.map((k) => [k, ambilCache(k)]).filter(([, v]) => v !== null))),
  };
  const CacheService = { getScriptCache: () => cache };
  const lock = { held: false, tryLock: () => (stats.urutan.push("kunci"), true), waitLock() {}, releaseLock: () => void stats.urutan.push("lepas"), hasLock: () => true };
  const LockService = { getScriptLock: () => lock };

  // ---------------- Utilities, Session ----------------
  const toSigned = (buf) => vmArray(Array.from(buf, (b) => (b > 127 ? b - 256 : b)));
  // Teks (UTF-8) atau Byte[] Apps Script (bertanda -128..127) → Buffer.
  const keBuffer = (v) => (v !== null && typeof v === "object" && typeof v.length === "number" ? Buffer.from(Array.from(v, (x) => x & 255)) : Buffer.from(String(v), "utf8"));
  const buatBlob = (bytes, mime, name) => {
    const b = {
      bytes,
      mime,
      name,
      getBytes: () => b.bytes,
      getContentType: () => b.mime,
      getName: () => b.name,
      setName: (n) => ((b.name = n), b),
      getDataAsString: () => keBuffer(b.bytes).toString("utf8"),
    };
    return b;
  };
  const Utilities = {
    DigestAlgorithm: { SHA_256: "sha256" },
    Charset: { UTF_8: "utf8" },
    computeDigest: (alg, isi) => toSigned(crypto.createHash(alg).update(keBuffer(isi)).digest()),
    computeHmacSha256Signature: (nilai, kunci) => toSigned(crypto.createHmac("sha256", keBuffer(kunci)).update(keBuffer(nilai)).digest()),
    getUuid: () => crypto.randomUUID(),
    formatDate: (d, tz, pattern) => formatDate(d, tz, pattern),
    base64Decode: (s) => toSigned(Buffer.from(String(s), "base64")),
    base64Encode: (b) => Buffer.from(typeof b === "string" ? Buffer.from(b, "utf8") : Array.from(b, (x) => x & 255)).toString("base64"),
    newBlob: (bytes, mime, name) => {
      if (typeof bytes === "string") bytes = toSigned(Buffer.from(bytes, "utf8"));
      return buatBlob(bytes, mime, name);
    },
    gzip: (blob, nama) => buatBlob(toSigned(zlib.gzipSync(keBuffer(blob.getBytes()))), "application/x-gzip", nama),
    // Seperti aslinya, blob tanpa jenis application/x-gzip ditolak.
    ungzip: (blob) => {
      if (blob.getContentType() !== "application/x-gzip") throw new Error("Invalid argument: blob");
      return buatBlob(toSigned(zlib.gunzipSync(keBuffer(blob.getBytes()))), "application/octet-stream");
    },
    sleep: () => {},
  };

  // ---------------- UrlFetchApp (gateway WhatsApp tiruan) ----------------
  // Setiap permintaan dicatat; balasan dapat diatur lewat wa.balas = (req) => ({kode, isi}).
  const wa = {
    permintaan: [],
    balas: (req) => {
      if (/get-whatsapp-group/.test(req.url)) return { kode: 200, isi: { status: true, data: [{ id: "120363000000000001@g.us", name: "X IPA 1 Nura" }] } };
      if (/fetch-group/.test(req.url)) return { kode: 200, isi: { status: true, detail: "update whatsapp group list success" } };
      return { kode: 200, isi: { status: true, detail: "success! message in queue", id: ["1"], process: "pending" } };
    },
  };
  // Tiruan Google Drive API v3 (konversi file soal): unggahan multipart dikonversi menjadi .docx.
  // Isi PDF/gambar tiruan dianggap teks biasa; file .docx diteruskan apa adanya.
  // Unggahan bertahap (resumable): sesi → {meta, total, data[]}; eksporMaks meniru batas ekspor 10 MB Google.
  // driveApi.ocr(nama, buf) (opsional): teks yang "terbaca" dari foto/halaman hasil scan.
  const driveApi = { aktif: true, ocr: null, dokumen: new Map(), permintaan: [], dihapus: [], sesi: new Map(), eksporMaks: 10 * 1024 * 1024, isiFile: new Map(), blobMaks: 50 * 1024 * 1024 };
  const balasDrive = (url, opsi) => {
    const req = { url, method: String(opsi.method || "get").toLowerCase(), headers: { ...(opsi.headers || {}) } };
    driveApi.permintaan.push(req);
    const jawab = (kode, isi, bytes, kepala) => ({
      getResponseCode: () => kode,
      getContentText: () => (typeof isi === "string" ? isi : JSON.stringify(isi)),
      getBlob: () => ({ getBytes: () => toSigned(bytes || Buffer.alloc(0)) }),
      getHeaders: () => ({ ...(kepala || {}) }),
    });
    const ambilBytes = (payload) => Buffer.from(Array.from(payload || [], (b) => b & 255));
    const konversiDok = (meta, buf) => {
      const id = "gdoc" + driveApi.dokumen.size + "_" + crypto.randomBytes(3).toString("hex");
      const pk = buf.subarray(0, 2).toString("latin1") === "PK";
      const teks = pk ? "(isi dokumen Word)" : driveApi.ocr ? driveApi.ocr(meta.name, buf) : buf.toString("utf8");
      driveApi.dokumen.set(id, { docx: pk ? Buffer.from(buf) : docxDariTeks(teks), teks });
      return id;
    };
    let ms;
    // Potongan unggahan ke alamat sesi (alamat sesi sudah membawa izin, tanpa header Authorization).
    if ((ms = /[?&]upload_id=([^&]+)/.exec(url)) && req.method === "put") {
      const sesi = driveApi.sesi.get(ms[1]);
      if (!sesi) return jawab(404, { error: { code: 404, message: "Upload session not found" } });
      const rentang = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(req.headers["Content-Range"] || "");
      const potong = ambilBytes(opsi.payload);
      req.rentang = req.headers["Content-Range"];
      if (!rentang || +rentang[3] !== sesi.total || +rentang[2] - +rentang[1] + 1 !== potong.length) return jawab(400, { error: { code: 400, message: "Invalid Content-Range" } });
      const akhir = +rentang[2] + 1;
      if (akhir < sesi.total && potong.length % 262144 !== 0) return jawab(400, { error: { code: 400, message: "Chunk size must be a multiple of 256 KiB" } });
      if (+rentang[1] !== sesi.diterima) return jawab(308, "", null, sesi.diterima ? { Range: "bytes=0-" + (sesi.diterima - 1) } : {});
      sesi.data.push(potong);
      sesi.diterima = akhir;
      if (akhir < sesi.total) return jawab(308, "", null, { Range: "bytes=0-" + (akhir - 1) });
      driveApi.sesi.delete(ms[1]);
      const buf = Buffer.concat(sesi.data);
      if (sesi.meta.mimeType === "application/vnd.google-apps.document") return jawab(200, { id: konversiDok(sesi.meta, buf) });
      const f = makeFile(sesi.meta.name, buf.length, (sesi.meta.parents || [])[0] || null);
      f.mime = sesi.mime;
      driveApi.isiFile.set(f.id, buf);
      return jawab(200, { id: f.id });
    }
    if (!/^Bearer \S+/.test(req.headers.Authorization || "")) return jawab(401, { error: { code: 401, message: "Request is missing required authentication credential." } });
    if (!driveApi.aktif) {
      return jawab(403, { error: { code: 403, message: "Google Drive API has not been used in project 123 before or it is disabled.", errors: [{ reason: "accessNotConfigured" }] } });
    }
    let m;
    if (/\/upload\/drive\/v3\/files\?uploadType=resumable/.test(url) && req.method === "post") {
      const meta = JSON.parse(String(opsi.payload));
      const total = Number(req.headers["X-Upload-Content-Length"]);
      if (!meta.name || !(total > 0)) return jawab(400, { error: { code: 400, message: "Bad resumable request" } });
      const id = "sesi" + crypto.randomBytes(6).toString("hex");
      driveApi.sesi.set(id, { meta, total, mime: req.headers["X-Upload-Content-Type"], diterima: 0, data: [] });
      req.meta = meta;
      return jawab(200, "", null, { Location: "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&upload_id=" + id });
    }
    if (/\/upload\/drive\/v3\/files\?uploadType=multipart/.test(url) && req.method === "post") {
      const batas = /boundary=(.+)$/.exec(opsi.contentType || "")[1];
      const buf = Buffer.from(Array.from(opsi.payload, (b) => b & 255));
      const bagian = [];
      let pos = buf.indexOf("--" + batas);
      while (pos >= 0) {
        const mulai = pos + batas.length + 2;
        const berikut = buf.indexOf("--" + batas, mulai);
        if (berikut < 0) break;
        bagian.push(buf.subarray(mulai, berikut - 2));
        pos = berikut;
      }
      const pisah = (b) => { const i = b.indexOf("\r\n\r\n"); return { kepala: b.subarray(0, i).toString("utf8"), isi: b.subarray(i + 4) }; };
      const meta = JSON.parse(pisah(bagian[0]).isi.toString("utf8"));
      const media = pisah(bagian[1]);
      req.meta = meta;
      req.mime = /Content-Type: (\S+)/.exec(media.kepala)[1];
      if (meta.mimeType !== "application/vnd.google-apps.document") return jawab(400, { error: { code: 400, message: "mimeType tidak dikenal" } });
      return jawab(200, { id: konversiDok(meta, Buffer.from(media.isi)) });
    }
    if ((m = /\/drive\/v3\/files\/([^/?]+)\/export\?mimeType=(.+)$/.exec(url))) {
      const doc = driveApi.dokumen.get(decodeURIComponent(m[1]));
      if (!doc) return jawab(404, { error: { code: 404, message: "File not found" } });
      if (decodeURIComponent(m[2]) === "text/plain") return jawab(200, doc.teks, Buffer.from(doc.teks, "utf8"));
      if (doc.docx.length > driveApi.eksporMaks) {
        return jawab(403, { error: { code: 403, message: "This file is too large to be exported.", errors: [{ reason: "exportSizeLimitExceeded" }] } });
      }
      return jawab(200, "", doc.docx);
    }
    if (/\/drive\/v3\/about\?fields=kind$/.test(url)) return jawab(200, { kind: "drive#about" });
    if ((m = /\/drive\/v3\/files\/([^/?]+)\?alt=media/.exec(url))) {
      const isi = driveApi.isiFile.get(decodeURIComponent(m[1]));
      const r = /^bytes=(\d+)-(\d+)$/.exec(req.headers.Range || "");
      if (!isi) return jawab(404, { error: { code: 404, message: "File not found" } });
      return r ? jawab(206, "", isi.subarray(+r[1], +r[2] + 1)) : jawab(200, "", isi);
    }
    if ((m = /\/drive\/v3\/files\/([^/?]+)$/.exec(url)) && req.method === "delete") {
      const id = decodeURIComponent(m[1]);
      driveApi.dihapus.push(id);
      driveApi.dokumen.delete(id);
      return jawab(204, "");
    }
    return jawab(404, { error: { code: 404, message: "Tidak dikenal: " + url } });
  };
  // ---------------- Layanan push tiruan (Apple / Google / Mozilla) ----------------
  // Seperti layanan aslinya, header VAPID diperiksa: JWT ES256 sah untuk kunci k, aud = origin alamat langganan,
  // exp paling lama 24 jam, sub berupa URL https/mailto. Jawaban bawaan 201; dapat diatur lewat pushApi.balas.
  // pushApi.kirim(req) (opsional) dipanggil setiap push diterima, mis. untuk meneruskannya ke browser uji.
  // pushApi.perangkat(alamat) membuat kunci perangkat {p256dh, auth}; push berisi ke alamat itu dibuka seperti yang
  // dilakukan browser (RFC 8291, dengan kripto Node) dan isinya dicatat di req.isi.
  const kunciPerangkat = new Map();
  const pushApi = {
    permintaan: [],
    balas: null,
    kirim: null,
    perangkat: (alamat) => {
      const ecdh = crypto.createECDH("prime256v1");
      ecdh.generateKeys();
      const k = { ecdh, auth: crypto.randomBytes(16) };
      kunciPerangkat.set(alamat, k);
      return { p256dh: ecdh.getPublicKey("base64url"), auth: k.auth.toString("base64url") };
    },
  };
  /** Buka badan push aes128gcm dengan kunci perangkat. Melempar galat bila tidak dapat dibuka. */
  function bukaPush(b, { ecdh, auth }) {
    const garam = b.subarray(0, 16);
    if (b.readUInt32BE(16) !== 4096 || b[20] !== 65) throw new Error("Kepala aes128gcm tidak sah");
    const pub = b.subarray(21, 86);
    const isi = b.subarray(86);
    const hkdf = (ikm, salt, info, n) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, n));
    const ikm = hkdf(ecdh.computeSecret(pub), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), pub]), 32);
    const d = crypto.createDecipheriv("aes-128-gcm", hkdf(ikm, garam, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(ikm, garam, Buffer.from("Content-Encoding: nonce\0"), 12));
    d.setAuthTag(isi.subarray(-16));
    const polos = Buffer.concat([d.update(isi.subarray(0, -16)), d.final()]);
    let i = polos.length - 1;
    while (i >= 0 && polos[i] === 0) i--;
    if (polos[i] !== 2) throw new Error("Pembatas rekaman tidak ada");
    return polos.subarray(0, i).toString("utf8");
  }
  const POLA_PUSH = /^https:\/\/(web\.push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
  const dariB64url = (s) => Buffer.from(String(s), "base64url");
  function periksaVapid(url, kepala) {
    const m = /^vapid t=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/.exec(kepala.Authorization || "");
    if (!m) return { kunci: "", alasan: "Header Authorization VAPID tidak valid" };
    const kunci = m[4];
    let h, klaim;
    try {
      h = JSON.parse(dariB64url(m[1]).toString("utf8"));
      klaim = JSON.parse(dariB64url(m[2]).toString("utf8"));
    } catch {
      return { kunci, alasan: "JWT tidak dapat dibaca" };
    }
    const pub = dariB64url(kunci);
    if (h.alg !== "ES256" || h.typ !== "JWT") return { kunci, alasan: "Header JWT bukan ES256" };
    if (pub.length !== 65 || pub[0] !== 4) return { kunci, alasan: "Kunci k bukan titik P-256 tak terkompresi" };
    let sah = false;
    try {
      const kunciPublik = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
      sah = crypto.verify("sha256", Buffer.from(m[1] + "." + m[2]), { key: kunciPublik, dsaEncoding: "ieee-p1363" }, dariB64url(m[3]));
    } catch {
      sah = false;
    }
    if (!sah) return { kunci, alasan: "BadJwtToken" };
    const kini = Date.now() / 1000;
    if (klaim.aud !== new URL(url).origin) return { kunci, alasan: "BadJwtToken: aud" };
    if (!(klaim.exp > kini) || klaim.exp > kini + 86400) return { kunci, alasan: "BadJwtToken: exp" };
    if (!/^(https:\/\/|mailto:)/.test(String(klaim.sub || ""))) return { kunci, alasan: "BadJwtToken: sub" };
    return { kunci, alasan: "", klaim };
  }
  function balasPush(url, opsi) {
    const kepala = { ...(opsi.headers || {}) };
    const vapid = periksaVapid(url, kepala);
    const req = { url, method: String(opsi.method || "get").toLowerCase(), headers: kepala, payload: opsi.payload, vapid };
    pushApi.permintaan.push(req);
    req.isi = "";
    let tolak = "";
    if (req.payload !== undefined && req.payload !== "") {
      // Isi push berupa Byte[] Apps Script (bertanda) dan wajib dienkripsi; push tanpa isi boleh polos.
      if (typeof req.payload === "string" || !Array.from(req.payload).every((x) => Number.isInteger(x) && x >= -128 && x <= 127)) throw new Error("Payload push harus berupa Byte[]");
      const badan = keBuffer(req.payload);
      req.bita = badan.length;
      if (kepala["Content-Encoding"] !== "aes128gcm") tolak = "Payload tanpa enkripsi";
      else if (badan.length > 4096) tolak = "Payload terlalu besar";
      else if (kunciPerangkat.has(url)) req.isi = JSON.parse(bukaPush(badan, kunciPerangkat.get(url)));
    }
    let r = pushApi.balas ? pushApi.balas(req) : null;
    if (!r) r = req.method !== "post" ? { kode: 405, isi: "" } : vapid.alasan ? { kode: 403, isi: { reason: vapid.alasan } } : tolak ? { kode: 400, isi: { reason: tolak } } : { kode: 201, isi: "" };
    if (r instanceof Error) throw r;
    if (r.kode >= 200 && r.kode < 300 && pushApi.kirim) pushApi.kirim(req);
    const teks = typeof r.isi === "string" ? r.isi : JSON.stringify(r.isi);
    return { getResponseCode: () => r.kode, getContentText: () => teks, getHeaders: () => ({}) };
  }
  const UrlFetchApp = {
    fetchAll: (daftar) => vmArray(Array.from(daftar, (q) => UrlFetchApp.fetch(q.url, q))),
    fetch: (url, opsi = {}) => {
      if (POLA_PUSH.test(url)) return balasPush(url, opsi);
      if (/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\//.test(url)) return balasDrive(url, opsi);
      const req = { url, method: opsi.method, headers: { ...(opsi.headers || {}) }, payload: opsi.payload, contentType: opsi.contentType };
      if (typeof req.payload === "string" && /json/.test(String(opsi.contentType))) req.json = JSON.parse(req.payload);
      wa.permintaan.push(req);
      const r = wa.balas(req);
      if (r instanceof Error) throw r;
      const teks = typeof r.isi === "string" ? r.isi : JSON.stringify(r.isi);
      return { getResponseCode: () => r.kode, getContentText: () => teks, getBlob: () => buatBlob(toSigned(r.bytes || Buffer.from(teks)), r.mime || "text/plain", "unduhan") };
    },
  };
  const users = { active: options.activeUser ?? "pemilik@contoh.id", effective: "pemilik@contoh.id" };
  const Session = {
    getScriptTimeZone: () => TZ,
    getActiveUser: () => ({ getEmail: () => users.active }),
    getEffectiveUser: () => ({ getEmail: () => users.effective }),
  };

  // ---------------- Drive ----------------
  const files = new Map();
  const folders = new Map();
  function makeFolder(name, parent) {
    const id = "fd" + idSeq++;
    const f = {
      id,
      name,
      parent,
      getId: () => id,
      getUrl: () => "https://drive.google.com/drive/folders/" + id,
      getFoldersByName: (n) => {
        const list = [...folders.values()].filter((x) => x.parent === id && x.name === n);
        let i = 0;
        return { hasNext: () => i < list.length, next: () => list[i++] };
      },
      createFolder: (n) => makeFolder(n, id),
      createFile: (blob) => {
        const f = makeFile(blob.name, blob.bytes.length, id);
        f.mime = blob.mime;
        driveApi.isiFile.set(f.id, keBuffer(blob.bytes));
        return f;
      },
    };
    folders.set(id, f);
    return f;
  }
  function makeFile(name, size, folderId) {
    const id = "fl" + idSeq++;
    const f = {
      id,
      name,
      size,
      folderId,
      trashed: false,
      sharing: null,
      getId: () => id,
      getName: () => f.name,
      getSize: () => f.size,
      getMimeType: () => f.mime || "application/octet-stream",
      getUrl: () => "https://drive.google.com/file/d/" + id + "/view",
      // Seperti DriveApp aslinya: Permission.NONE hanya sah bersama Access.ANYONE.
      setSharing: (a, p) => {
        if (!a || !p || (p === "NONE" && a !== "ANYONE")) throw new Error("Invalid argument: permissionType");
        f.sharing = a === "PRIVATE" ? null : a + "/" + p;
        return f;
      },
      getBlob: () => {
        const isi = driveApi.isiFile.get(f.id) || Buffer.alloc(0);
        if (isi.length > driveApi.blobMaks) throw new Error("File " + f.name + " exceeds the maximum file size.");
        return buatBlob(toSigned(isi), f.getMimeType(), f.name);
      },
      makeCopy: (nama, folder) => {
        const c = makeFile(nama || "Salinan " + f.name, f.size, folder ? folder.getId() : f.folderId);
        c.mime = f.mime;
        driveApi.isiFile.set(c.id, driveApi.isiFile.get(f.id) || Buffer.alloc(0));
        return c;
      },
      setTrashed: (t) => (f.trashed = t),
      moveTo: (folder) => (f.folderId = folder.getId()),
      getEditors: () => vmArray([]),
      getOwner: () => ({ getEmail: () => users.effective }),
    };
    files.set(id, f);
    return f;
  }
  const DriveApp = {
    Access: { ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK", PRIVATE: "PRIVATE" },
    Permission: { VIEW: "VIEW", EDIT: "EDIT", NONE: "NONE" },
    createFolder: (n) => makeFolder(n, null),
    getFolderById: (id) => {
      if (!folders.has(id)) throw new Error("Folder tidak ditemukan");
      return folders.get(id);
    },
    getFileById: (id) => {
      if (files.has(id)) return files.get(id);
      if (spreadsheets.has(id)) {
        if (!files.has(id)) {
          const f = makeFile(spreadsheets.get(id).name, 0, null);
          files.delete(f.id);
          f.id = id;
          f.getId = () => id;
          files.set(id, f);
        }
        return files.get(id);
      }
      throw new Error("File tidak ditemukan: " + id);
    },
  };

  // ---------------- ScriptApp, Html ----------------
  const triggers = [];
  const ScriptApp = {
    WeekDay: { MONDAY: "MONDAY", TUESDAY: "TUESDAY", WEDNESDAY: "WEDNESDAY", THURSDAY: "THURSDAY", FRIDAY: "FRIDAY", SATURDAY: "SATURDAY", SUNDAY: "SUNDAY" },
    getOAuthToken: () => "token-tiruan-drive",
    getScriptId: () => "1TiruanIdProyekAppsScript",
    getProjectTriggers: () => vmArray(triggers),
    deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
    newTrigger: (fn) => {
      const spec = { fn };
      const create = () => {
        const t = { ...spec, getHandlerFunction: () => fn, getEventType: () => spec.peristiwa || "CLOCK" };
        triggers.push(t);
        return t;
      };
      return {
        timeBased: () => ({
          onWeekDay: (d) => ({ atHour: (h) => ({ create: () => Object.assign(spec, { day: d, hour: h }) && create() }) }),
          everyDays: (n) => ({ atHour: (h) => ({ create: () => Object.assign(spec, { every: n, hour: h }) && create() }) }),
          everyMinutes: (n) => ({ create: () => Object.assign(spec, { everyMinutes: n }) && create() }),
          at: (d) => ({ create: () => Object.assign(spec, { at: d.getTime() }) && create() }),
        }),
        forSpreadsheet: (id) => {
          if (!spreadsheets.has(id)) throw new Error("Spreadsheet tidak ditemukan");
          return { onChange: () => ({ create: () => Object.assign(spec, { peristiwa: "ON_CHANGE", spreadsheet: id }) && create() }) };
        },
      };
    },
    getService: () => ({ getUrl: () => "https://script.google.com/macros/s/UJI/exec" }),
  };
  // Proyek Apps Script tidak lagi memuat file HTML: hanya halaman petunjuk yang disusun oleh kode server.
  const HtmlService = {
    createHtmlOutput: (html) => {
      const out = { title: "", getContent: () => html, setTitle: (t) => ((out.title = t), out), addMetaTag: () => out };
      return out;
    },
  };

  const ContentService = {
    MimeType: { JSON: "application/json", TEXT: "text/plain" },
    createTextOutput: (isi) => {
      const out = { mime: "text/plain", getContent: () => isi, getMimeType: () => out.mime, setMimeType: (m) => ((out.mime = m), out) };
      return out;
    },
  };

  Object.assign(ctx, {
    ContentService,
    SpreadsheetApp,
    PropertiesService,
    CacheService,
    LockService,
    Utilities,
    Session,
    DriveApp,
    ScriptApp,
    HtmlService,
    UrlFetchApp,
    Logger: { log: recConsole.log },
  });

  const fileNames = options.bundle ? ["Kode.gs"] : fs.readdirSync(SRC).filter((f) => f.endsWith(".js")).sort();
  for (const f of fileNames) vm.runInContext(fs.readFileSync(path.join(asal, f), "utf8"), ctx, { filename: f });

  /** Panggil api() seperti doPost (hasil harus JSON murni). lalu = aksi baca yang menyertai penyimpanan. */
  function call(action, token, payload, lalu) {
    const res = ctx.api(lalu ? { action, token, payload, lalu } : { action, token, payload });
    const json = JSON.stringify(res);
    if (json === undefined) throw new Error("Respons tidak dapat diserialisasi");
    const clone = JSON.parse(json);
    assertNoDate(res, action);
    return clone;
  }
  function assertNoDate(v, where) {
    if (v && typeof v === "object") {
      if (v instanceof VmDate || v instanceof Date) throw new Error("Objek Date dalam respons " + where + " (jawaban harus JSON murni)");
      Object.values(v).forEach((x) => assertNoDate(x, where));
    }
  }

  /** Beberapa aksi baca dalam satu permintaan: [[aksi, payload], …] → daftar hasil. */
  function banyak(token, daftar) {
    const r = call("banyak", token, { daftar: daftar.map(([action, payload]) => ({ action, payload })) });
    if (!r.ok) throw new Error(r.error);
    return r.data.hasil;
  }

  return {
    ctx,
    call,
    banyak,
    logs,
    ui,
    users,
    files,
    triggers,
    wa,
    driveApi,
    pushApi,
    props,
    stats,
    cacheStore,
    spreadsheets,
    db: () => spreadsheets.get(props.get("DB_ID")),
    sheet: (name) => spreadsheets.get(props.get("DB_ID")).getSheetByName(name),
    /** Hari ini (zona waktu skrip). */
    today: () => formatDate(new Date(), TZ, "yyyy-MM-dd"),
  };
}
