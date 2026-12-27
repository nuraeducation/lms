/**
 * Tiruan layanan Google Apps Script untuk simulasi di browser (berjalan di Web Worker).
 * Meniru perilaku penting Google Sheets: teks mirip angka/tanggal/jam dikonversi otomatis
 * kecuali diawali apostrof, dan teks berawalan "=" dianggap rumus.
 */
var SIM = (function () {
  var TZ = 'Asia/Jakarta';
  var logs = [];
  var seq = 1;
  var spreadsheets = {};

  // ---------- SHA-256 sinkron (Utilities.computeDigest) ----------
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = bytes.length;
    var withPad = new Uint8Array(((len + 9 + 63) >> 6) << 6);
    withPad.set(bytes);
    withPad[len] = 0x80;
    var bits = len * 8;
    var dv = new DataView(withPad.buffer);
    dv.setUint32(withPad.length - 4, bits >>> 0);
    dv.setUint32(withPad.length - 8, Math.floor(bits / 0x100000000));
    var w = new Uint32Array(64);
    for (var off = 0; off < withPad.length; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var a0 = w[i - 15], a1 = w[i - 2];
        var s0 = ((a0 >>> 7) | (a0 << 25)) ^ ((a0 >>> 18) | (a0 << 14)) ^ (a0 >>> 3);
        var s1 = ((a1 >>> 17) | (a1 << 15)) ^ ((a1 >>> 19) | (a1 << 13)) ^ (a1 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H = [(H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0, (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0];
    }
    var out = [];
    H.forEach(function (x) { out.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    return out;
  }
  var signed = function (arr) { return Array.prototype.map.call(arr, function (b) { return b > 127 ? b - 256 : b; }); };

  function formatDate(date, tz, pattern) {
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .forEach(function (p) { parts[p.type] = p.value; });
    return pattern
      .replace(/'([^']*)'/g, '\u0000$1\u0000')
      .replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
      .replace('HH', parts.hour).replace('mm', parts.minute).replace('ss', parts.second)
      .replace(/\u0000/g, '');
  }

  // ---------- Google Sheets ----------
  function konversi(v) {
    if (typeof v !== 'string') return v;
    if (v.charAt(0) === "'") return { text: v.slice(1) };
    if (v.charAt(0) === '=') return { formula: v };
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (/^(true|false)$/i.test(v)) return v.toUpperCase() === 'TRUE';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - 7 * 3600e3);
    m = /^(\d{1,2}):(\d{2})$/.exec(v);
    if (m) return new Date(Date.UTC(1899, 11, 30, +m[1], +m[2]) - 7 * 3600e3);
    return v;
  }
  function nilai(c) {
    if (c === undefined || c === null) return '';
    if (typeof c === 'object' && !(c instanceof Date) && 'text' in c) return c.text;
    if (typeof c === 'object' && !(c instanceof Date) && 'formula' in c) return '#ERROR!';
    return c;
  }
  function Range(sheet, row, col, rows, cols) {
    this.sheet = sheet; this.row = row; this.col = col; this.rows = rows; this.cols = cols;
  }
  Range.prototype.getValues = function () {
    var out = [];
    for (var r = 0; r < this.rows; r++) {
      var line = [];
      for (var c = 0; c < this.cols; c++) line.push(nilai((this.sheet.data[this.row - 1 + r] || [])[this.col - 1 + c]));
      out.push(line);
    }
    return out;
  };
  Range.prototype.getValue = function () { return this.getValues()[0][0]; };
  Range.prototype.setValues = function (values) {
    var self = this;
    if (values.length !== this.rows) throw new Error('Jumlah baris tidak cocok dengan rentang');
    values.forEach(function (line, r) {
      if (line.length !== self.cols) throw new Error('Jumlah kolom tidak cocok dengan rentang');
      var idx = self.row - 1 + r;
      self.sheet.data[idx] = self.sheet.data[idx] || [];
      line.forEach(function (v, c) { self.sheet.data[idx][self.col - 1 + c] = konversi(v); });
    });
    return this;
  };
  Range.prototype.setValue = function (v) { return this.setValues([[v]]); };
  Range.prototype.clearContent = function () {
    for (var r = 0; r < this.rows; r++) for (var c = 0; c < this.cols; c++) if (this.sheet.data[this.row - 1 + r]) this.sheet.data[this.row - 1 + r][this.col - 1 + c] = '';
    return this;
  };
  Range.prototype.setFontWeight = Range.prototype.setBackground = Range.prototype.setNumberFormat = function () { return this; };
  Range.prototype.createTextFinder = function (teks) {
    var self = this;
    return {
      matchEntireCell: function () { return this; },
      findNext: function () {
        for (var r = 0; r < self.rows; r++) {
          for (var c = 0; c < self.cols; c++) {
            var row = self.sheet.data[self.row - 1 + r] || [];
            var v = row[self.col - 1 + c];
            if (String(nilai(v === undefined ? '' : v)) === String(teks)) {
              var baris = self.row + r;
              return { getRow: function () { return baris; } };
            }
          }
        }
        return null;
      },
    };
  };

  function Sheet(name) { this.name = name; this.data = []; }
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.getLastRow = function () {
    for (var r = this.data.length - 1; r >= 0; r--) if ((this.data[r] || []).some(function (c) { return nilai(c) !== ''; })) return r + 1;
    return 0;
  };
  Sheet.prototype.getLastColumn = function () {
    var max = 0;
    this.data.forEach(function (row) { (row || []).forEach(function (c, i) { if (nilai(c) !== '') max = Math.max(max, i + 1); }); });
    return max;
  };
  Sheet.prototype.getRange = function (row, col, rows, cols) { return new Range(this, row, col, rows || 1, cols || 1); };
  Sheet.prototype.getDataRange = function () { return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); };
  Sheet.prototype.appendRow = function (arr) { this.getRange(this.getLastRow() + 1, 1, 1, arr.length).setValues([arr]); };
  Sheet.prototype.deleteRow = function (r) { this.data.splice(r - 1, 1); };
  Sheet.prototype.deleteRows = function (r, n) { this.data.splice(r - 1, n); };
  Sheet.prototype.setFrozenRows = function () {};
  Sheet.prototype.tabel = function () {
    var self = this;
    var rows = [];
    for (var r = 0; r < this.getLastRow(); r++) {
      rows.push((self.data[r] || []).slice(0, self.getLastColumn()).map(function (c) {
        var v = nilai(c);
        return v instanceof Date ? formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss') : v;
      }));
    }
    return rows;
  };

  function Spreadsheet(name) {
    this.id = 'ss' + seq++;
    this.name = name;
    this.sheets = [new Sheet('Sheet1')];
    spreadsheets[this.id] = this;
  }
  Spreadsheet.prototype.getId = function () { return this.id; };
  Spreadsheet.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.id; };
  Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Spreadsheet.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };
  Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
  Spreadsheet.prototype.deleteSheet = function (sh) { this.sheets = this.sheets.filter(function (s) { return s !== sh; }); };

  var bound = new Spreadsheet('Nura LMS - Database');
  self.SpreadsheetApp = {
    openById: function (id) { if (!spreadsheets[id]) throw new Error('Spreadsheet tidak ditemukan'); return spreadsheets[id]; },
    getActiveSpreadsheet: function () { return bound; },
    create: function (n) { return new Spreadsheet(n); },
    flush: function () {},
    getUi: function () { throw new Error('Tidak ada UI Spreadsheet di simulasi.'); },
  };

  // ---------- Properties, Cache, Lock ----------
  var props = {};
  self.PropertiesService = {
    getScriptProperties: function () {
      return {
        getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; },
        setProperty: function (k, v) { props[k] = String(v); },
        deleteProperty: function (k) { delete props[k]; },
      };
    },
  };
  var store = {};
  var cache = {
    get: function (k) { var e = store[k]; return e && e.exp > Date.now() ? e.v : null; },
    put: function (k, v, ttl) {
      if (String(v).length > 100 * 1024) throw new Error('Argument too large: value');
      store[k] = { v: String(v), exp: Date.now() + (ttl || 600) * 1000 };
    },
    putAll: function (isi, ttl) { Object.keys(isi).forEach(function (k) { cache.put(k, isi[k], ttl); }); },
    remove: function (k) { delete store[k]; },
    removeAll: function (ks) { ks.forEach(function (k) { delete store[k]; }); },
    getAll: function (ks) {
      var o = {};
      ks.forEach(function (k) { var v = cache.get(k); if (v !== null) o[k] = v; });
      return o;
    },
  };
  self.CacheService = { getScriptCache: function () { return cache; } };
  self.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () {}, releaseLock: function () {} }; } };

  // ---------- Utilities, Session ----------
  var uuid = function () {
    if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });
  };
  self.Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: function (alg, str) { return signed(sha256(new TextEncoder().encode(String(str)))); },
    getUuid: uuid,
    formatDate: formatDate,
    base64Decode: function (s) {
      var bin = atob(String(s));
      var out = new Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return signed(out);
    },
    base64Encode: function (b) {
      var bin = '';
      for (var i = 0; i < b.length; i++) bin += String.fromCharCode(b[i] & 255);
      return btoa(bin);
    },
    newBlob: function (bytes, mime, name) {
      if (typeof bytes === 'string') bytes = signed(new TextEncoder().encode(bytes));
      var blob = { bytes: bytes, mime: mime, name: name, getBytes: function () { return bytes; }, getContentType: function () { return mime; }, setName: function (n) { blob.name = n; return blob; } };
      return blob;
    },
    sleep: function () {},
  };

  // ---------- UrlFetchApp: gateway WhatsApp tiruan (mirip Fonnte) ----------
  // Pesan tidak benar-benar dikirim; semuanya masuk "kotak keluar" yang dapat dilihat di panel simulasi.
  var waKeluar = [];
  var grupWa = [
    { id: '120363025550000001@g.us', name: 'X Reguler · Nura Education' },
    { id: '120363025550000002@g.us', name: 'XI Reguler · Nura Education' },
    { id: '120363025550000003@g.us', name: 'XII Reguler · Nura Education' },
    { id: '120363025550000004@g.us', name: 'Kedinasan 2027 · Nura Education' },
  ];
  self.UrlFetchApp = {
    fetch: function (url, opsi) {
      opsi = opsi || {};
      var balas = function (isi) { var t = JSON.stringify(isi); return { getResponseCode: function () { return 200; }, getContentText: function () { return t; } }; };
      var token = (opsi.headers || {}).Authorization;
      var p = opsi.payload || {};
      if (/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\//.test(url)) {
        // Drive API (konversi PDF/DOC/foto, unggahan bertahap file besar) memakai Google Drive sungguhan;
        // di simulasi offline tidak tersedia. File hingga 25 MB tetap dapat diunggah sekali kirim.
        var galat = JSON.stringify({ error: { code: 503, message: 'Google Drive API tidak tersedia di simulasi offline: membaca PDF, foto soal, dan hasil scan, serta unggahan file di atas 25 MB hanya berjalan di aplikasi sungguhan. Di simulasi, gunakan file Word (.docx atau .doc) atau Excel (.xlsx)' } });
        return { getResponseCode: function () { return 503; }, getContentText: function () { return galat; } };
      }
      if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = {}; } }
      if (/api\.fonnte\.com/.test(url)) {
        if (!token) return balas({ status: false, reason: 'token invalid' });
        if (/fetch-group/.test(url)) return balas({ status: true, detail: 'update whatsapp group list success' });
        if (/get-whatsapp-group/.test(url)) return balas({ status: true, data: grupWa });
      }
      if (!p.target || !p.message) return balas({ status: false, reason: 'target/message kosong' });
      waKeluar.push({ waktu: new Date().toISOString(), target: String(p.target), message: String(p.message) });
      return balas({ status: true, detail: 'success! message in queue', id: [String(waKeluar.length)], process: 'pending' });
    },
  };
  self.Session = {
    getScriptTimeZone: function () { return TZ; },
    getActiveUser: function () { return { getEmail: function () { return 'pemilik@nura.sim'; } }; },
    getEffectiveUser: function () { return { getEmail: function () { return 'pemilik@nura.sim'; } }; },
  };

  // ---------- Drive ----------
  var files = {};
  var folders = {};
  function folder(name, parent) {
    var id = 'fd' + seq++;
    var f = {
      id: id, name: name, parent: parent,
      getId: function () { return id; },
      getUrl: function () { return 'https://drive.google.com/drive/folders/' + id; },
      getFoldersByName: function (n) {
        var list = Object.keys(folders).map(function (k) { return folders[k]; }).filter(function (x) { return x.parent === id && x.name === n; });
        var i = 0;
        return { hasNext: function () { return i < list.length; }, next: function () { return list[i++]; } };
      },
      createFolder: function (n) { return folder(n, id); },
      createFile: function (blob) { return file(blob.name, blob.bytes.length, blob.mime, blob.bytes); },
    };
    folders[id] = f;
    return f;
  }
  function file(name, size, mime, bytes) {
    var id = 'fl' + seq++;
    var f = {
      id: id, name: name, size: size, mime: mime, bytes: bytes || [], trashed: false,
      getId: function () { return id; },
      getName: function () { return f.name; },
      getSize: function () { return f.size; },
      getMimeType: function () { return f.mime; },
      getBlob: function () { return self.Utilities.newBlob(f.bytes, f.mime, f.name); },
      makeCopy: function (n) { return file(n || f.name, f.size, f.mime, f.bytes); },
      getUrl: function () { return 'https://drive.google.com/file/d/' + id + '/view'; },
      setSharing: function () {},
      setTrashed: function (t) { f.trashed = t; },
      moveTo: function () {},
      getEditors: function () { return []; },
      getOwner: function () { return { getEmail: function () { return 'pemilik@nura.sim'; } }; },
    };
    files[id] = f;
    return f;
  }
  self.DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' },
    Permission: { VIEW: 'VIEW', EDIT: 'EDIT', NONE: 'NONE' },
    createFolder: function (n) { return folder(n, null); },
    getFolderById: function (id) { if (!folders[id]) throw new Error('Folder tidak ditemukan'); return folders[id]; },
    getFileById: function (id) {
      if (files[id]) return files[id];
      if (spreadsheets[id]) return file(spreadsheets[id].name, 0, 'sheet');
      throw new Error('File tidak ditemukan');
    },
  };

  // ---------- ScriptApp ----------
  var triggers = [];
  self.ScriptApp = {
    WeekDay: { MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY', SATURDAY: 'SATURDAY', SUNDAY: 'SUNDAY' },
    getOAuthToken: function () { return 'token-simulasi'; },
    getScriptId: function () { return 'simulasi'; },
    getProjectTriggers: function () { return triggers.slice(); },
    deleteTrigger: function (t) { triggers.splice(triggers.indexOf(t), 1); },
    newTrigger: function (fn) {
      var buat = function () { var t = { getHandlerFunction: function () { return fn; }, getEventType: function () { return 'CLOCK'; } }; triggers.push(t); return t; };
      return {
        timeBased: function () {
          return {
            onWeekDay: function () { return { atHour: function () { return { create: buat }; } }; },
            everyDays: function () { return { atHour: function () { return { create: buat }; } }; },
            everyMinutes: function () { return { create: buat }; },
            at: function () { return { create: buat }; },
          };
        },
      };
    },
    getService: function () { return { getUrl: function () { return 'https://script.google.com/macros/s/SIMULASI/exec'; } }; },
  };
  self.HtmlService = {};
  self.Logger = { log: function () {} };
  var asli = self.console;
  self.console = {
    log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
    info: function () {},
    warn: function () {},
    error: function () { asli.error.apply(asli, arguments); },
  };

  return {
    logs: logs,
    files: files,
    spreadsheets: spreadsheets,
    waKeluar: waKeluar,
    grupWa: grupWa,
    today: function () { return formatDate(new Date(), TZ, 'yyyy-MM-dd'); },
  };
})();
