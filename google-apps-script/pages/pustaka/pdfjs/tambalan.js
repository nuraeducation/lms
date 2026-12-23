/*
 * Fungsi pengganti untuk peramban yang belum memilikinya, dibuat untuk LMS ini (bukan bagian pdf.js).
 * Tanpa ini pdf.js 6 hanya berjalan di Chrome 119+ dan Safari 17.4+; dengan ini juga di Chrome 94+ (termasuk Chrome 109,
 * versi terakhir untuk Windows 7/8) dan Safari 16.4+ (iPhone 8/X berhenti di iOS 16). Peramban yang lebih lama lagi tidak
 * mengenal sintaks pdf.js; LMS membaca PDF-nya lewat Google Drive.
 * Dimuat sebelum pdf.js: di halaman oleh src/BacaPdf.html, di pekerjanya oleh pekerja.js.
 */
(function (g) {
  'use strict';
  function tambah(o, nama, fn) {
    if (o && !o[nama]) Object.defineProperty(o, nama, { value: fn, writable: true, configurable: true });
  }

  tambah(g.Promise, 'withResolvers', function () { // Chrome 119, Safari 17.4, Firefox 121
    var r = {};
    r.promise = new this(function (ok, gagal) { r.resolve = ok; r.reject = gagal; });
    return r;
  });
  tambah(Array.prototype, 'findLast', function (cocok, ini) { // Chrome 97
    for (var i = this.length - 1; i >= 0; i--) if (cocok.call(ini, this[i], i, this)) return this[i];
    return undefined;
  });
  tambah(Array.prototype, 'toSpliced', function () { // Chrome 110, Firefox 115
    var a = Array.prototype.slice.call(this);
    a.splice.apply(a, arguments);
    return a;
  });
  tambah(g.ArrayBuffer.prototype, 'transferToFixedLength', function (panjang) { // Chrome 114, Safari 17.4, Firefox 122
    var n = panjang === undefined ? this.byteLength : panjang;
    var b = new ArrayBuffer(n);
    new Uint8Array(b).set(new Uint8Array(this, 0, Math.min(n, this.byteLength)));
    return b;
  });

  var byte = function () { // Chrome 132, Safari 18, Firefox 128
    return this.arrayBuffer().then(function (b) { return new Uint8Array(b); });
  };
  if (g.Response) tambah(g.Response.prototype, 'bytes', byte);
  if (g.Blob) tambah(g.Blob.prototype, 'bytes', byte);

  function salin(v, sudah) {
    if (typeof v !== 'object' || v === null) return v;
    if (sudah.has(v)) return sudah.get(v);
    var h;
    if (v instanceof ArrayBuffer) h = v.slice(0);
    else if (ArrayBuffer.isView(v)) {
      var b = salin(v.buffer, sudah);
      h = v instanceof DataView ? new DataView(b, v.byteOffset, v.byteLength) : new v.constructor(b, v.byteOffset, v.length);
    } else if (v instanceof Date) h = new Date(v.getTime());
    else if (v instanceof Map) {
      sudah.set(v, h = new Map());
      v.forEach(function (x, k) { h.set(salin(k, sudah), salin(x, sudah)); });
    } else if (v instanceof Set) {
      sudah.set(v, h = new Set());
      v.forEach(function (x) { h.add(salin(x, sudah)); });
    } else if (Array.isArray(v)) {
      sudah.set(v, h = new Array(v.length));
      for (var i = 0; i < v.length; i++) h[i] = salin(v[i], sudah);
    } else if (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null) {
      sudah.set(v, h = {});
      Object.keys(v).forEach(function (k) { h[k] = salin(v[k], sudah); });
    } else h = v; // mis. ImageBitmap: dipakai bersama
    sudah.set(v, h);
    return h;
  }
  tambah(g, 'structuredClone', function (v) { return salin(v, new Map()); }); // Chrome 98
})(typeof self !== 'undefined' ? self : this);
