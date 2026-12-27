/* ==========================================================================
 * IMPOR SOAL DARI FILE
 * PDF (BacaPdf.js), Word .docx & .doc (BacaDoc.js), Excel, CSV, dan teks dibaca langsung di peramban.
 * Hasil scan & foto soal dibaca dengan OCR Google Drive milik lembaga, satu halaman demi satu halaman; ODT, RTF,
 * dan file yang tidak mampu dibuka peramban dikonversi server lewat Google Drive menjadi .docx.
 * Hasil bacaan (baris teks + format + gambar) diurai uraiSoal() menjadi soal CBT.
 * ========================================================================== */

function galatImpor(pesan, kode) {
  var e = new Error(pesan);
  e.kode = kode || 'IMPOR';
  return e;
}
function nolImpor() { return null; }
var PESAN_SANDI_WORD = 'File Word ini dikunci kata sandi. Buka di Word, hapus kata sandinya, simpan, lalu unggah lagi.';

/* ---------------------------------------------------------------- ZIP (arsip Office) */
function bacaZip(buf) {
  var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  var akhir = -1;
  for (var i = u8.length - 22; i >= 0 && i >= u8.length - 65557; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { akhir = i; break; }
  }
  if (akhir < 0) throw galatImpor('File tidak dapat dibuka: bukan dokumen Office (.docx/.xlsx) yang valid, atau file rusak.', 'ZIP');
  var jumlah = dv.getUint16(akhir + 10, true);
  var p = dv.getUint32(akhir + 16, true);
  var dek = new TextDecoder('utf-8');
  var isi = {};
  for (var k = 0; k < jumlah && p + 46 <= u8.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    var nNama = dv.getUint16(p + 28, true);
    var nEkstra = dv.getUint16(p + 30, true);
    var nKomentar = dv.getUint16(p + 32, true);
    var lokal = dv.getUint32(p + 42, true);
    var nama = dek.decode(u8.subarray(p + 46, p + 46 + nNama)).replace(/\\/g, '/').replace(/^\/+/, '');
    if (lokal + 30 <= u8.length) {
      var mulai = lokal + 30 + dv.getUint16(lokal + 26, true) + dv.getUint16(lokal + 28, true);
      isi[nama] = { metode: dv.getUint16(p + 10, true), data: u8.subarray(mulai, mulai + dv.getUint32(p + 20, true)), ukuran: dv.getUint32(p + 24, true) };
    }
    p += 46 + nNama + nEkstra + nKomentar;
  }
  return isi;
}
function entriZip(zip, nama) {
  if (!nama) return null;
  if (zip[nama]) return zip[nama];
  var kecil = nama.toLowerCase();
  for (var k in zip) if (k.toLowerCase() === kecil) return zip[k];
  return null;
}
function bukaEntriZip(e) {
  if (!e) return Promise.resolve(null);
  if (e.metode === 0) return Promise.resolve(e.data);
  if (e.metode !== 8) return Promise.reject(galatImpor('Metode kompresi file tidak didukung.', 'ZIP'));
  var pembuka = null;
  try { pembuka = new DecompressionStream('deflate-raw'); } catch (x) { pembuka = null; } // baru ada di Chrome 103, Safari 16.4, Firefox 113
  if (!pembuka) return new Promise(function (ok) { ok(bukaDeflate(e.data, e.ukuran)); });
  return new Response(new Blob([e.data]).stream().pipeThrough(pembuka)).arrayBuffer().then(function (b) { return new Uint8Array(b); }, function () {
    return bukaDeflate(e.data, e.ukuran); // pembuka bawaan menolak dokumen yang berekor data sisa; yang benar-benar rusak → kode 'ZIP'
  });
}
/** Tabel pencarian kode Huffman (kanonis, bit dibalik) dari panjang kodenya → {t: (simbol << 4 | panjang), b: panjang terbesar}. */
function tabelHuffman(pjg) {
  var jml = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var kodeAwal = [0];
  var maks = 0;
  var i;
  for (i = 0; i < pjg.length; i++) if (pjg[i]) { jml[pjg[i]]++; maks = Math.max(maks, pjg[i]); }
  for (i = 1; i <= 15; i++) kodeAwal[i] = (kodeAwal[i - 1] + jml[i - 1]) << 1;
  var t = new Uint16Array(1 << maks);
  for (i = 0; i < pjg.length; i++) {
    var p = pjg[i];
    if (!p) continue;
    var kode = kodeAwal[p]++;
    var balik = 0;
    for (var b = 0; b < p; b++) balik |= ((kode >> b) & 1) << (p - 1 - b);
    for (; balik < t.length; balik += 1 << p) t[balik] = (i << 4) | p;
  }
  return { t: t, b: maks };
}
var DEFLATE_PANJANG = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
var DEFLATE_JARAK = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
var DEFLATE_URUTAN = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
/** Buka data DEFLATE (RFC 1951) untuk peramban tanpa DecompressionStream('deflate-raw'). ukuran = perkiraan hasil. */
function bukaDeflate(src, ukuran) {
  var out = new Uint8Array(Math.min(Math.max(ukuran || 0, 256), Math.max(65536, src.length * 1100)));
  var op = 0;
  var ip = 0;
  var bit = 0;
  var nbit = 0;
  var rusak = function () { throw galatImpor('File tidak dapat dibuka: isi dokumen rusak.', 'ZIP'); };
  var muat = function (n) {
    if (op + n <= out.length) return;
    var b = new Uint8Array(Math.max(out.length * 2, op + n));
    b.set(out);
    out = b;
  };
  var ambil = function (n) {
    while (nbit < n) { if (ip >= src.length) rusak(); bit |= src[ip++] << nbit; nbit += 8; }
    var v = bit & ((1 << n) - 1);
    bit >>>= n;
    nbit -= n;
    return v;
  };
  var simbol = function (h) {
    while (nbit < h.b) { bit |= (ip < src.length ? src[ip] : 0) << nbit; ip++; nbit += 8; }
    var e = h.t[bit & ((1 << h.b) - 1)];
    if (!e || ip > src.length + 3) rusak();
    bit >>>= e & 15;
    nbit -= e & 15;
    return e >> 4;
  };
  var tetap = null;
  for (;;) {
    var akhir = ambil(1);
    var jenis = ambil(2);
    var i;
    if (jenis === 0) { // disimpan tanpa kompresi, mulai di batas byte berikutnya
      ip -= nbit >> 3;
      bit = nbit = 0;
      var n = src[ip] | (src[ip + 1] << 8);
      ip += 4;
      if (!(ip + n <= src.length)) rusak();
      muat(n);
      out.set(src.subarray(ip, ip + n), op);
      op += n;
      ip += n;
    } else if (jenis === 3) rusak();
    else {
      var huruf;
      var jarak;
      if (jenis === 1) {
        if (!tetap) {
          var a = [];
          for (i = 0; i < 288; i++) a.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
          var d = [];
          for (i = 0; i < 30; i++) d.push(5);
          tetap = { huruf: tabelHuffman(a), jarak: tabelHuffman(d) };
        }
        huruf = tetap.huruf;
        jarak = tetap.jarak;
      } else {
        var nh = ambil(5) + 257;
        var nj = ambil(5) + 1;
        var nk = ambil(4) + 4;
        var pk = [];
        for (i = 0; i < 19; i++) pk.push(0);
        for (i = 0; i < nk; i++) pk[DEFLATE_URUTAN[i]] = ambil(3);
        var hk = tabelHuffman(pk);
        var pjg = [];
        while (pjg.length < nh + nj) {
          var s = simbol(hk);
          if (s < 16) { pjg.push(s); continue; }
          if (s === 16 && !pjg.length) rusak();
          var isi = s === 16 ? pjg[pjg.length - 1] : 0;
          for (var ul = s === 16 ? 3 + ambil(2) : s === 17 ? 3 + ambil(3) : 11 + ambil(7); ul > 0; ul--) pjg.push(isi);
        }
        if (pjg.length > nh + nj) rusak();
        huruf = tabelHuffman(pjg.slice(0, nh));
        jarak = tabelHuffman(pjg.slice(nh));
      }
      for (;;) {
        var c = simbol(huruf);
        if (c < 256) {
          if (op >= out.length) muat(1);
          out[op++] = c;
          continue;
        }
        if (c === 256) break;
        c -= 257;
        if (c > 28) rusak();
        var pj = DEFLATE_PANJANG[c] + (c < 8 || c === 28 ? 0 : ambil((c - 4) >> 2));
        var j = simbol(jarak);
        if (j > 29) rusak();
        var mundur = DEFLATE_JARAK[j] + (j < 4 ? 0 : ambil((j - 2) >> 1));
        if (mundur > op) rusak();
        muat(pj);
        for (; pj > 0; pj--, op++) out[op] = out[op - mundur];
      }
    }
    if (akhir) return out.subarray(0, op);
  }
}
function xmlZip(zip, nama) {
  return bukaEntriZip(entriZip(zip, nama)).then(function (u) {
    if (!u) return null;
    var d = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(u), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw galatImpor('Sebagian isi file rusak sehingga tidak dapat dibaca (' + nama + ').', 'XML');
    return d;
  });
}

/* ---------------------------------------------------------------- XML Office */
var NS_IMPOR = {
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w',
  'http://purl.oclc.org/ooxml/wordprocessingml/main': 'w',
  'http://schemas.openxmlformats.org/officeDocument/2006/math': 'm',
  'http://purl.oclc.org/ooxml/officeDocument/math': 'm',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r',
  'http://purl.oclc.org/ooxml/officeDocument/relationships': 'r',
  'http://schemas.openxmlformats.org/drawingml/2006/main': 'a',
  'http://purl.oclc.org/ooxml/drawingml/main': 'a',
  'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing': 'wp',
  'urn:schemas-microsoft-com:vml': 'v',
  'urn:schemas-microsoft-com:office:office': 'o',
  'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc',
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main': 's',
  'http://purl.oclc.org/ooxml/spreadsheetml/main': 's',
};
function xn(el) { return (NS_IMPOR[el.namespaceURI] || '') + ':' + el.localName; }
function xAttr(el, nama) {
  if (!el) return null;
  var i = nama.indexOf(':');
  var pfx = i >= 0 ? nama.slice(0, i) : '';
  var lok = i >= 0 ? nama.slice(i + 1) : nama;
  for (var k = 0; k < el.attributes.length; k++) {
    var a = el.attributes[k];
    if (a.localName === lok && (!pfx || NS_IMPOR[a.namespaceURI] === pfx)) return a.value;
  }
  return null;
}
function xAnak(el, nama) {
  var out = [];
  for (var c = el ? el.firstElementChild : null; c; c = c.nextElementSibling) if (!nama || xn(c) === nama) out.push(c);
  return out;
}
function xSatu(el, nama) {
  for (var c = el ? el.firstElementChild : null; c; c = c.nextElementSibling) if (xn(c) === nama) return c;
  return null;
}
function xSemua(el, nama) {
  if (!el) return [];
  return Array.prototype.filter.call(el.getElementsByTagNameNS('*', nama.split(':')[1]), function (x) { return xn(x) === nama; });
}
function xVal(el, nama) { return xAttr(xSatu(el, nama), 'w:val'); }

function gabungJalur(dir, t) {
  var out = [];
  (t.charAt(0) === '/' ? t.slice(1) : dir + t).split('/').forEach(function (x) {
    if (x === '..') out.pop();
    else if (x && x !== '.') out.push(x);
  });
  return out.join('/');
}
/** Relasi sebuah bagian paket Office → {rId: {tipe, target, luar}}. */
function relasiZip(zip, bagian) {
  var dir = bagian.replace(/[^/]*$/, '');
  return xmlZip(zip, dir + '_rels/' + bagian.slice(dir.length) + '.rels').then(function (d) {
    var out = {};
    if (!d) return out;
    Array.prototype.forEach.call(d.getElementsByTagNameNS('*', 'Relationship'), function (r) {
      var luar = r.getAttribute('TargetMode') === 'External';
      var t = r.getAttribute('Target') || '';
      out[r.getAttribute('Id')] = { tipe: String(r.getAttribute('Type') || '').replace(/^.*\//, ''), target: luar ? t : gabungJalur(dir, t), luar: luar };
    });
    return out;
  });
}
function cariRelasi(rel, tipe) {
  for (var k in rel) if (rel[k].tipe === tipe && !rel[k].luar) return rel[k].target;
  return '';
}

/* ---------------------------------------------------------------- Teks khusus */
var PETA_ATAS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', ' ': '' };
var PETA_BAWAH = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', n: 'ₙ', i: 'ᵢ', ' ': '' };
/** Pangkat/indeks: karakter Unicode bila ada (x², H₂O), selain itu tag <sup>/<sub> yang ditampilkan TeksKaya. */
function petaSkrip(s, peta, tag) {
  s = String(s || '');
  var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  if (!m[2]) return s;
  var bisa = m[2].split('').every(function (c) { return peta[c] !== undefined; });
  return m[1] + (bisa ? m[2].split('').map(function (c) { return peta[c]; }).join('') : '<' + tag + '>' + m[2] + '</' + tag + '>') + m[3];
}
function keAtas(s) { return /^[∘◦°]$/.test(s) ? '°' : petaSkrip(s, PETA_ATAS, 'sup'); }
function keBawah(s) { return petaSkrip(s, PETA_BAWAH, 'sub'); }

/** Font Symbol: karakter untuk kode 0x20–0x7E dan 0xA0–0xFE. */
var FONT_SYMBOL = " !∀#∃%&∋()*+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼";
var FONT_SYMBOL_ATAS = "€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√·¬∧∨⇔⇐⇑⇒⇓◊⟨®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪\ufffd⟩∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭";
var SIMBOL_WINGDINGS = { FC: '✓', FB: '✗', FE: '☑', FD: '☒', '78': '☒', '6C': '●', A7: '▪', D8: '➢', E0: '→', '6F': '□', '70': '❑', '71': '❑', '72': '❒', A8: '◻', '6E': '■', A1: '○', '6D': '○', A4: '◉', '4A': '☺' };
var SIMBOL_WINGDINGS_2 = { '50': '✓', '4F': '✗', '51': '☒', '52': '☑', '53': '☒', '54': '☒', A3: '□', '2A': '□', '98': '●', '99': '○' };
var SIMBOL_WEBDINGS = { '61': '✓', '63': '□', '72': '✗', '6E': '●', '67': '■' };
/** Karakter font Symbol (kode 0x20–0xFE, boleh berawalan F0) → Unicode, '' bila tidak dikenal. */
function karakterSymbol(kode) {
  kode &= 0xFF;
  var c = kode < 0x7F ? FONT_SYMBOL.charAt(kode - 0x20) : FONT_SYMBOL_ATAS.charAt(kode - 0xA0);
  return c === '\ufffd' ? '' : c;
}
/** Simbol yang disisipkan Word: kode heksadesimal pada font Symbol / Wingdings → Unicode. */
function simbolWord(kode, font) {
  var k = String(kode || '').toUpperCase();
  if (/^[0-9A-E][0-9A-F]{3}$/.test(k)) { var u = parseInt(k, 16); return u >= 0x20 && u < 0xE000 ? String.fromCharCode(u) : ''; }
  k = k.slice(-2);
  if (/wingdings\s*2/i.test(font || '')) return SIMBOL_WINGDINGS_2[k] || '';
  return (/webdings/i.test(font || '') ? SIMBOL_WEBDINGS[k] : /wingdings/i.test(font || '') ? SIMBOL_WINGDINGS[k] : karakterSymbol(parseInt(k, 16))) || '';
}
/** Huruf berfont simbol di dalam teks biasa (kode F020–F0FF, atau font Symbol) → Unicode. */
function teksSimbolWord(t, font) {
  if (/^symbol$/i.test(font || '')) t = t.replace(/[\u0021-\u00fe]/g, function (c) { return karakterSymbol(c.charCodeAt(0)) || c; });
  return t.replace(/[\uf020-\uf0ff]/g, function (c) { return simbolWord(c.charCodeAt(0).toString(16), font); });
}
function warnaMenonjol(hex) {
  if (!/^[0-9a-f]{6}$/i.test(hex || '')) return false;
  var r = parseInt(hex.slice(0, 2), 16);
  var g = parseInt(hex.slice(2, 4), 16);
  var b = parseInt(hex.slice(4, 6), 16);
  var maks = Math.max(r, g, b);
  return maks - Math.min(r, g, b) > 70 && maks > 100;
}
function hurufUrut(n, besar) {
  var s = '';
  n = Math.max(1, n);
  while (n > 0) { n--; s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26); }
  return besar ? s : s.toLowerCase();
}
function angkaRomawi(n) {
  var t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  var s = '';
  t.forEach(function (x) { while (n >= x[0]) { s += x[1]; n -= x[0]; } });
  return s;
}
function formatNomorWord(n, fmt) {
  switch (fmt) {
    case 'upperLetter': return hurufUrut(n, true);
    case 'lowerLetter': return hurufUrut(n, false);
    case 'upperRoman': return angkaRomawi(n);
    case 'lowerRoman': return angkaRomawi(n).toLowerCase();
    case 'decimalZero': return (n < 10 ? '0' : '') + n;
    case 'none': return '';
    default: return String(n);
  }
}

/** Atribut m:val dari properti elemen persamaan, mis. propMath(el, 'm:dPr', 'm:begChr', '('). */
function propMath(el, prNama, nama, bawaan) {
  var x = xSatu(xSatu(el, prNama), nama);
  if (!x) return bawaan;
  var v = xAttr(x, 'm:val');
  return v === null ? bawaan : v;
}
/**
 * Persamaan Word (OMML). Yang sederhana (x² + 2x, H₂O) menjadi teks biasa agar mudah diedit; yang bertingkat
 * (pecahan, akar, limit, sigma, matriks) menjadi LaTeX $…$ yang ditampilkan sebagai rumus.
 */
function teksMath(el) {
  var lurus = lurusMath(el);
  if (lurus !== null) return lurus;
  var t = latexMath(el).trim();
  return t ? '$' + t + '$' : '';
}
function lurusMath(el) {
  var n = xn(el);
  if (n === 'm:t') return el.textContent;
  if (n === 'm:sSup' || n === 'm:sSub' || n === 'm:sSubSup') {
    var e = lurusMath(xSatu(el, 'm:e') || el);
    var skrip = [['m:sub', PETA_BAWAH, keBawah], ['m:sup', PETA_ATAS, keAtas]].map(function (x) {
      var k = xSatu(el, x[0]);
      if (!k) return '';
      var t = lurusMath(k);
      return t !== null && t.split('').every(function (c) { return x[1][c] !== undefined; }) ? x[2](t) : null;
    });
    return e === null || skrip[0] === null || skrip[1] === null ? null : e + skrip[0] + skrip[1];
  }
  if (n === 'm:d') {
    if (propMath(el, 'm:dPr', 'm:begChr', '(') !== '(' || propMath(el, 'm:dPr', 'm:endChr', ')') !== ')') return null;
    var isi = xAnak(el, 'm:e').map(lurusMath);
    return isi.indexOf(null) >= 0 ? null : '(' + isi.join('|') + ')';
  }
  if (['m:oMath', 'm:oMathPara', 'm:r', 'm:e', 'm:sub', 'm:sup', 'm:box'].indexOf(n) < 0) return null;
  var s = '';
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
    if (/Pr$/.test(c.localName)) continue;
    var t = lurusMath(c);
    if (t === null) return null;
    s += t;
  }
  return s;
}
var FUNGSI_LATEX = /^(?:arc)?(?:sin|cos|tan|cot|sec|csc|sinh|cosh|tanh)$|^(?:log|ln|lg|lim|max|min|det|gcd|exp)$/;
var NARY_LATEX = { '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '⋃': '\\bigcup', '⋂': '\\bigcap' };
var KURUNG_LATEX = { '{': '\\{', '}': '\\}', '⟨': '\\langle', '⟩': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '‖': '\\|', '': '.' };
/** LaTeX yang tingginya melebihi satu baris sehingga kurungnya harus ikut membesar. */
var RE_LATEX_TINGGI = /\\(?:frac|sum|prod|coprod|o?i+nt|sqrt|begin|over|under|left|lim|big|atop|x\w+arrow)|\^\{[^{}]{4,}/;
/** Teks biasa → LaTeX: karakter khusus diamankan, koma desimal rapat, kata biasa tetap tegak. */
function teksKeLatex(t) {
  return String(t)
    .replace(/\\/g, '\\backslash ')
    .replace(/([%#&_{}$])/g, '\\$1')
    .replace(/(\d),(?=\d)/g, '$1{,}')
    .replace(/[A-Za-z]{2,}(?:[ \u00a0]+[A-Za-z]{2,})*/g, function (w) { return FUNGSI_LATEX.test(w) ? '\\' + (/^(?:arc(?:cot|sec|csc))$/.test(w) ? 'operatorname{' + w + '}' : w) + ' ' : w.length > 2 || /\s/.test(w) ? '\\text{' + w + '}' : w; });
}
function latexMath(el) {
  var n = xn(el);
  var a = function (nama) { var x = xSatu(el, nama); return x ? latexMath(x).trim() : ''; };
  var kelompok = function (s) { return /^(?:[A-Za-z0-9]|\\[A-Za-z]+)$/.test(s) ? s : '{' + s + '}'; };
  switch (n) {
    case 'm:t': return teksKeLatex(el.textContent);
    case 'm:f': {
      var jenis = propMath(el, 'm:fPr', 'm:type', 'bar');
      if (jenis === 'lin' || jenis === 'skw') return kelompok(a('m:num')) + '/' + kelompok(a('m:den'));
      if (jenis === 'noBar') return '{' + a('m:num') + ' \\atop ' + a('m:den') + '}';
      return '\\frac{' + a('m:num') + '}{' + a('m:den') + '}';
    }
    case 'm:sSup': return kelompok(a('m:e')) + '^{' + a('m:sup') + '}';
    case 'm:sSub': return kelompok(a('m:e')) + '_{' + a('m:sub') + '}';
    case 'm:sSubSup': return kelompok(a('m:e')) + '_{' + a('m:sub') + '}^{' + a('m:sup') + '}';
    case 'm:sPre': return '{}_{' + a('m:sub') + '}^{' + a('m:sup') + '}' + kelompok(a('m:e'));
    case 'm:rad': return '\\sqrt' + (a('m:deg') ? '[' + a('m:deg') + ']' : '') + '{' + a('m:e') + '}';
    case 'm:d': {
      var kurung = function (nama, bawaan) { var c = propMath(el, 'm:dPr', nama, bawaan); return KURUNG_LATEX[c] !== undefined ? KURUNG_LATEX[c] : c; };
      var pisah = propMath(el, 'm:dPr', 'm:sepChr', '|');
      var polos = xAnak(el, 'm:e').map(latexMath);
      var k1 = propMath(el, 'm:dPr', 'm:begChr', '(');
      var k2 = propMath(el, 'm:dPr', 'm:endChr', ')');
      if (polos.length === 1 && /^[(\[|]$/.test(k1) && /^[)\]|]$/.test(k2) && !RE_LATEX_TINGGI.test(polos[0])) return k1 + polos[0].trim() + k2;
      return '\\left' + kurung('m:begChr', '(') + ' ' + xAnak(el, 'm:e').map(latexMath).join(pisah === '|' ? '\\middle|' : pisah) + ' \\right' + kurung('m:endChr', ')');
    }
    case 'm:nary': {
      var op = propMath(el, 'm:naryPr', 'm:chr', '∫');
      return (NARY_LATEX[op] || op) + (a('m:sub') ? '_{' + a('m:sub') + '}' : '') + (a('m:sup') ? '^{' + a('m:sup') + '}' : '') + ' ' + a('m:e');
    }
    case 'm:func': return a('m:fName') + ' ' + a('m:e');
    case 'm:limLow': return /^\\(?:lim|max|min)$/.test(a('m:e')) ? a('m:e') + '_{' + a('m:lim') + '}' : '\\underset{' + a('m:lim') + '}{' + a('m:e') + '}';
    case 'm:limUpp': return '\\overset{' + a('m:lim') + '}{' + a('m:e') + '}';
    case 'm:m': return '\\begin{matrix}' + xAnak(el, 'm:mr').map(function (r) { return xAnak(r, 'm:e').map(latexMath).join(' & '); }).join(' \\\\ ') + '\\end{matrix}';
    case 'm:eqArr': return '\\begin{aligned}' + xAnak(el, 'm:e').map(function (e) { return latexMath(e).replace(/\\&/g, '&'); }).join(' \\\\ ') + '\\end{aligned}';
    case 'm:bar': return (propMath(el, 'm:barPr', 'm:pos', 'bot') === 'top' ? '\\overline{' : '\\underline{') + a('m:e') + '}';
    case 'm:groupChr': return (propMath(el, 'm:groupChrPr', 'm:pos', 'bot') === 'top' ? '\\overbrace{' : '\\underbrace{') + a('m:e') + '}';
    case 'm:borderBox': return '\\boxed{' + a('m:e') + '}';
    case 'm:acc': {
      var ch = propMath(el, 'm:accPr', 'm:chr', '̂');
      var isi = a('m:e');
      var panjang = isi.replace(/\\[a-z]+/g, 'x').length > 1;
      if (ch === '⃗' || ch === '→' || ch === '⃑') return (panjang ? '\\overrightarrow{' : '\\vec{') + isi + '}';
      if (ch === '̅' || ch === '¯' || ch === '̄') return (panjang ? '\\overline{' : '\\bar{') + isi + '}';
      if (ch === '̃') return '\\tilde{' + isi + '}';
      if (ch === '̇') return '\\dot{' + isi + '}';
      return (panjang ? '\\widehat{' : '\\hat{') + isi + '}';
    }
  }
  var s = '';
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
    if (/Pr$/.test(c.localName)) continue;
    var t = latexMath(c);
    s += (/\\[A-Za-z]+$/.test(s) && /^[A-Za-z]/.test(t) ? ' ' : '') + t;
  }
  return s;
}

/* ---------------------------------------------------------------- Word (.docx) */
var PENANDA_GAMBAR = /⟦G(\d+)⟧/g;
/** Teks tanpa penanda gambar; kosong berarti barisnya hanya berisi gambar. */
function tanpaGambar(t) { return String(t || '').replace(PENANDA_GAMBAR, '').trim(); }
function idGambarDalam(t) {
  var ids = [];
  String(t || '').replace(PENANDA_GAMBAR, function (_, n) { ids.push(+n); return ''; });
  return ids;
}
var MIME_GAMBAR_IMPOR = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', wmf: 'image/x-wmf', emf: 'image/x-emf' };

/**
 * Baca .docx → {baris: [{t, mk, h, judul, daftar, otomatis}], gambar: [{nama, eks, didukung, rumus, ambil()}], sumber}.
 * mk = penanda format per karakter (1 tebal, 2 sorot, 4 garis bawah, 8 berwarna) untuk mengenali kunci jawaban.
 */
function bacaDocx(buf, opsi) { return bacaDocxZip(bacaZip(buf), opsi); }
function bacaDocxZip(zip, opsi) {
  opsi = opsi || {};
  var ctx = { gaya: {}, N: { abs: {}, num: {} }, hitung: {}, rel: {}, gambar: [], petaGambar: {}, rumus: {}, bentuk: 0 };
  return relasiZip(zip, '').then(function (relAkar) {
    var utama = cariRelasi(relAkar, 'officeDocument') || 'word/document.xml';
    if (!entriZip(zip, utama)) throw galatImpor('Isi dokumen Word tidak ditemukan. Pastikan file berformat .docx.', 'DOCX');
    return Promise.all([xmlZip(zip, utama), relasiZip(zip, utama)]).then(function (r) {
      ctx.rel = r[1];
      return Promise.all([
        xmlZip(zip, cariRelasi(ctx.rel, 'styles') || 'word/styles.xml').catch(nolImpor),
        xmlZip(zip, cariRelasi(ctx.rel, 'numbering') || 'word/numbering.xml').catch(nolImpor),
        rumusOleDocx(zip, ctx.rel),
      ]).then(function (s) {
        ctx.gaya = gayaDocx(s[0]);
        ctx.N = penomoranDocx(s[1]);
        ctx.rumus = s[2];
        if (zip['nura/bentuk']) ctx.bentuk = +new TextDecoder('utf-8').decode(zip['nura/bentuk'].data);
        var body = xSemua(r[0], 'w:body')[0];
        var baris = [];
        if (body) blokDocx(body, ctx, baris);
        return { baris: baris, gambar: ctx.gambar.map(function (g) { return berkasGambarZip(zip, g); }), sumber: opsi.sumber || 'docx', bentuk: ctx.bentuk };
      });
    });
  });
}
/** Rumus Equation Editor / MathType yang ditanam di dokumen → {jalur bagian: teks atau $LaTeX$} (lihat BacaDoc). */
function rumusOleDocx(zip, rel) {
  var out = {};
  return Promise.all(Object.keys(rel).map(function (k) {
    var r = rel[k];
    if (r.tipe !== 'oleObject' || r.luar) return null;
    return bukaEntriZip(entriZip(zip, r.target)).then(function (u) { if (u) out[r.target] = latexObjekOle(u); }).catch(nolImpor);
  })).then(function () { return out; });
}

function gayaDocx(d) {
  var gaya = {};
  if (!d) return gaya;
  xAnak(d.documentElement, 'w:style').forEach(function (s) {
    var pPr = xSatu(s, 'w:pPr');
    var numPr = xSatu(pPr, 'w:numPr');
    gaya[xAttr(s, 'w:styleId')] = {
      nama: String(xVal(s, 'w:name') || '').toLowerCase(),
      induk: xVal(s, 'w:basedOn'),
      numId: numPr ? xVal(numPr, 'w:numId') : null,
      ilvl: numPr ? xVal(numPr, 'w:ilvl') : null,
      outline: xSatu(pPr, 'w:outlineLvl') ? +xVal(pPr, 'w:outlineLvl') : null,
      rPr: xSatu(s, 'w:rPr'),
    };
  });
  return gaya;
}
function infoGayaDocx(ctx, id) {
  var hasil = { judul: false, h: 0, numId: null, ilvl: null };
  for (var n = 0; id && n < 8; n++) {
    var g = ctx.gaya[id];
    if (!g) break;
    if (!hasil.judul && !hasil.h) {
      var mh = /^(?:heading|judul)\s*(\d)$/.exec(g.nama);
      if (g.nama === 'title' || g.nama === 'judul') hasil.judul = true;
      else if (mh) hasil.h = +mh[1];
      else if (g.outline !== null && g.outline >= 0 && g.outline < 9) hasil.h = g.outline + 1;
    }
    if (hasil.numId === null && g.numId !== null) { hasil.numId = g.numId; hasil.ilvl = g.ilvl; }
    id = g.induk;
  }
  return hasil;
}

function penomoranDocx(d) {
  var N = { abs: {}, num: {} };
  if (!d) return N;
  var level = function (l) {
    var ulang = xVal(l, 'w:lvlRestart');
    var huruf = xSatu(xSatu(l, 'w:rPr'), 'w:rFonts');
    var butir = teksSimbolWord(xVal(l, 'w:lvlText') || '', huruf ? xAttr(huruf, 'w:ascii') || xAttr(huruf, 'w:hAnsi') : '');
    return {
      mulai: +(xVal(l, 'w:start') || 1), fmt: xVal(l, 'w:numFmt') || 'decimal', teks: xVal(l, 'w:lvlText'), ulang: ulang === null ? null : +ulang, legal: !!xSatu(l, 'w:isLgl') && nyalaW(xSatu(l, 'w:isLgl')),
      butir: /^[☐□◻◽❏❑❒○◯]$/.test(butir) ? butir : '•',
    };
  };
  xAnak(d.documentElement, 'w:abstractNum').forEach(function (a) {
    var lv = {};
    xAnak(a, 'w:lvl').forEach(function (l) { lv[+(xAttr(l, 'w:ilvl') || 0)] = level(l); });
    N.abs[xAttr(a, 'w:abstractNumId')] = lv;
  });
  xAnak(d.documentElement, 'w:num').forEach(function (n) {
    var ov = {};
    xAnak(n, 'w:lvlOverride').forEach(function (o) {
      var penuh = xSatu(o, 'w:lvl');
      var mulai = xSatu(o, 'w:startOverride') ? +xVal(o, 'w:startOverride') : null;
      ov[+(xAttr(o, 'w:ilvl') || 0)] = { mulai: mulai, lv: penuh ? level(penuh) : null };
    });
    N.num[xAttr(n, 'w:numId')] = { abs: xVal(n, 'w:abstractNumId'), ov: ov };
  });
  return N;
}
/** Nomor otomatis Word untuk satu paragraf (mis. "3." atau "B."), mengikuti hitungan seperti Word. */
function nomorDocx(ctx, numId, ilvl) {
  var n = ctx.N.num[numId];
  if (!n || numId === '0') return null;
  var lvAbs = ctx.N.abs[n.abs] || {};
  var lv = function (k) { return (n.ov[k] && n.ov[k].lv) || lvAbs[k] || null; };
  var def = lv(ilvl);
  if (!def) return null;
  var c = ctx.hitung[n.abs] || (ctx.hitung[n.abs] = []);
  if (!ctx.hitung['#' + numId]) {
    ctx.hitung['#' + numId] = true;
    Object.keys(n.ov).forEach(function (k) {
      if (n.ov[k].mulai === null) return;
      c[+k] = n.ov[k].mulai - 1;
      for (var j = +k + 1; j < 10; j++) c[j] = undefined;
    });
  }
  // Tingkat di atasnya yang dilompati dianggap sudah terpakai (2.a.I lalu 2.b), seperti di Word.
  for (var a = 0; a < ilvl; a++) if (c[a] === undefined) c[a] = lv(a) ? lv(a).mulai : 1;
  if (c[ilvl] === undefined) c[ilvl] = def.mulai - 1;
  c[ilvl]++;
  for (var j = ilvl + 1; j < 10; j++) { var lj = lv(j); if (!lj || lj.ulang === null || ilvl < lj.ulang) c[j] = undefined; }
  var daftar = n.abs + ':' + ilvl;
  if (def.fmt === 'none') return null;
  if (def.fmt === 'bullet') return { teks: def.butir, daftar: daftar };
  var teks = String(def.teks === null ? '%' + (ilvl + 1) + '.' : def.teks).replace(/%(\d)/g, function (_, d) {
    var k = +d - 1;
    var v = c[k] === undefined ? (lv(k) ? lv(k).mulai : 1) : c[k];
    return formatNomorWord(v, def.legal && k < ilvl ? 'decimal' : (lv(k) || def).fmt);
  });
  return { teks: teks, daftar: daftar };
}

function nyalaW(el) { return !/^(0|false|off)$/i.test(xAttr(el, 'w:val') || 'true'); }
function formatRunDocx(rPr, ctx) {
  var f = {};
  var terap = function (pr) {
    if (!pr) return;
    var x;
    if ((x = xSatu(pr, 'w:b'))) f.tebal = nyalaW(x);
    if ((x = xSatu(pr, 'w:highlight'))) f.sorot = !/^(none|white)$/i.test(xAttr(x, 'w:val') || 'none');
    if ((x = xSatu(pr, 'w:shd'))) {
      var isi = String(xAttr(x, 'w:fill') || 'auto').toLowerCase();
      if (isi !== 'auto' && isi !== 'ffffff' && isi !== 'none') f.sorot = true;
    }
    if ((x = xSatu(pr, 'w:u'))) f.garis = !/^none$/i.test(xAttr(x, 'w:val') || 'single');
    if ((x = xSatu(pr, 'w:color'))) f.warna = warnaMenonjol(xAttr(x, 'w:val'));
    if ((x = xSatu(pr, 'w:vertAlign'))) f.va = xAttr(x, 'w:val');
    if ((x = xSatu(pr, 'w:position'))) f.naik = +xAttr(x, 'w:val') || 0;
    if ((x = xSatu(pr, 'w:rFonts'))) f.font = xAttr(x, 'w:ascii') || xAttr(x, 'w:hAnsi') || f.font;
    if ((x = xSatu(pr, 'w:caps'))) f.caps = nyalaW(x);
    if ((x = xSatu(pr, 'w:vanish'))) f.sembunyi = nyalaW(x);
  };
  var rs = rPr ? xVal(rPr, 'w:rStyle') : null;
  var rantai = [];
  for (var n = 0; rs && n < 6 && ctx.gaya[rs]; n++) { rantai.unshift(ctx.gaya[rs].rPr); rs = ctx.gaya[rs].induk; }
  rantai.forEach(terap);
  terap(rPr);
  f.m = (f.tebal ? 1 : 0) | (f.sorot ? 2 : 0) | (f.garis ? 4 : 0) | (f.warna ? 8 : 0);
  return f;
}

function blokDocx(el, ctx, out) {
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
    var n = xn(c);
    if (n === 'w:p') paragrafDocx(c, ctx).forEach(function (l) { out.push(l); });
    else if (n === 'w:tbl') tabelDocx(c, ctx, out);
    else if (n === 'w:sdt') { var sc = xSatu(c, 'w:sdtContent'); if (sc) blokDocx(sc, ctx, out); }
    else if (n === 'w:customXml' || n === 'w:ins' || n === 'w:moveTo') blokDocx(c, ctx, out);
    else if (n === 'mc:AlternateContent') { var pil = xSatu(c, 'mc:Choice') || xSatu(c, 'mc:Fallback'); if (pil) blokDocx(pil, ctx, out); }
  }
}
function paragrafDocx(p, ctx) {
  var pPr = xSatu(p, 'w:pPr');
  var g = infoGayaDocx(ctx, pPr ? xVal(pPr, 'w:pStyle') : null);
  var numPr = xSatu(pPr, 'w:numPr');
  var numId = numPr ? xVal(numPr, 'w:numId') : null;
  var ilvl = numPr && xVal(numPr, 'w:ilvl') !== null ? +xVal(numPr, 'w:ilvl') : null;
  if (numId === null && g.numId !== null) numId = g.numId;
  if (ilvl === null) ilvl = g.ilvl !== null ? +g.ilvl : 0;
  var nomor = numId !== null ? nomorDocx(ctx, numId, ilvl) : null;
  var seg = [];
  isiParagrafDocx(p, ctx, seg);
  if (nomor) seg.unshift({ t: nomor.teks + ' ', m: 0 });
  // Gambar mengambang (di samping teks) ditaruh setelah paragraf tempat ia ditambatkan.
  var apung = seg.filter(function (x) { return x.apung; });
  var out = pecahBarisSegmen(seg.filter(function (x) { return !x.apung; }), { h: g.h, judul: g.judul, daftar: nomor ? nomor.daftar : null, otomatis: !!nomor });
  apung.forEach(function (x) { out.push(barisImpor(x.t, { apung: true })); });
  return out;
}
function isiParagrafDocx(el, ctx, seg) {
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
    var n = xn(c);
    if (n === 'w:r') {
      var f = formatRunDocx(xSatu(c, 'w:rPr'), ctx);
      if (!f.sembunyi) isiRunDocx(c, ctx, seg, f);
    } else if (n === 'w:hyperlink' || n === 'w:smartTag' || n === 'w:ins' || n === 'w:moveTo' || n === 'w:fldSimple' || n === 'w:customXml' || n === 'w:dir' || n === 'w:bdo') {
      isiParagrafDocx(c, ctx, seg);
    } else if (n === 'w:sdt') {
      var sc = xSatu(c, 'w:sdtContent');
      if (sc) isiParagrafDocx(sc, ctx, seg);
    } else if (n === 'm:oMathPara') {
      xAnak(c, 'm:oMath').forEach(function (o, i) { seg.push({ t: (i ? '; ' : '') + teksMath(o), m: 0 }); });
    } else if (n === 'm:oMath') {
      seg.push({ t: teksMath(c), m: 0 });
    } else if (n === 'mc:AlternateContent') {
      var pil = xSatu(c, 'mc:Choice') || xSatu(c, 'mc:Fallback');
      if (pil) isiParagrafDocx(pil, ctx, seg);
    }
  }
}
function isiRunDocx(el, ctx, seg, f) {
  var tambah = function (t) {
    if (!t) return;
    t = teksSimbolWord(t, f.font);
    if (f.caps) t = t.toUpperCase();
    // Pangkat/indeks yang dibuat dengan "posisi dinaikkan/diturunkan" (gaya lama) hanya untuk teks pendek.
    var geser = !f.va && Math.abs(f.naik || 0) >= 4 && /^[^\s]{1,3}$/.test(t) ? f.naik : 0;
    if (f.va === 'superscript' || geser > 0) t = keAtas(t);
    else if (f.va === 'subscript' || geser < 0) t = keBawah(t);
    seg.push({ t: t, m: f.m });
  };
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
    var n = xn(c);
    if (n === 'w:t') tambah(c.textContent);
    else if (n === 'w:tab' || n === 'w:ptab') seg.push({ t: '\t', m: 0 });
    else if (n === 'w:br' || n === 'w:cr') seg.push({ t: '\n', m: 0 });
    else if (n === 'w:noBreakHyphen') tambah('-');
    else if (n === 'w:sym') tambah(simbolWord(xAttr(c, 'w:char'), xAttr(c, 'w:font')));
    else if (n === 'w:drawing' || n === 'w:pict' || n === 'w:object') gambarDocx(c, ctx, seg, n === 'w:object');
    else if (n === 'w:fldChar') {
      // Kotak centang formulir Word lama (FORMCHECKBOX).
      var cb = xSatu(xSatu(c, 'w:ffData'), 'w:checkBox');
      if (cb) { var isiCb = xSatu(cb, 'w:checked') || xSatu(cb, 'w:default'); seg.push({ t: isiCb && nyalaW(isiCb) ? '☑ ' : '☐ ', m: 0 }); }
    }
    else if (n === 'mc:AlternateContent') { var pil = xSatu(c, 'mc:Choice') || xSatu(c, 'mc:Fallback'); if (pil) isiRunDocx(pil, ctx, seg, f); }
    else if (n === 'm:oMath') seg.push({ t: teksMath(c), m: 0 });
  }
}
function dalamKotakTeks(x, batas) {
  for (var p = x.parentNode; p && p !== batas; p = p.parentNode) if (p.nodeType === 1 && xn(p) === 'w:txbxContent') return true;
  return false;
}
/** Gambar & kotak teks dalam paragraf: gambar menjadi penanda ⟦Gn⟧, isi kotak teks ikut dibaca. */
function gambarDocx(el, ctx, seg, ole) {
  if (ole) {
    var oo = ctx.rel[xAttr(xSemua(el, 'o:OLEObject')[0], 'r:id')];
    if (oo && ctx.rumus[oo.target]) { seg.push({ t: ctx.rumus[oo.target], m: 0 }); return; }
  }
  var ext = xSemua(el, 'wp:extent')[0];
  var kecil = ext && +xAttr(ext, 'cx') < 180000 && +xAttr(ext, 'cy') < 180000 && !ole; // ikon < 0,5 cm diabaikan
  var apung = !!xSatu(el, 'wp:anchor');
  var lebar = ext ? Math.round(+xAttr(ext, 'cx') / 9525) : lebarVml(el);
  var ids = [];
  xSemua(el, 'a:blip').forEach(function (b) { if (!dalamKotakTeks(b, el) && xAttr(b, 'r:embed')) ids.push(xAttr(b, 'r:embed')); });
  xSemua(el, 'v:imagedata').forEach(function (v) { if (!dalamKotakTeks(v, el) && xAttr(v, 'r:id')) ids.push(xAttr(v, 'r:id')); });
  if (!kecil) {
    ids.forEach(function (id) {
      var r = ctx.rel[id];
      if (!r || r.luar) return;
      var k = ctx.petaGambar[r.target];
      if (k === undefined) {
        k = ctx.gambar.length;
        ctx.petaGambar[r.target] = k;
        ctx.gambar.push({ jalur: r.target, ole: ole, lebar: ids.length === 1 ? lebar : 0 });
      }
      seg.push({ t: '⟦G' + k + '⟧', m: 0, apung: apung });
    });
  }
  var kotak = xSemua(el, 'w:txbxContent');
  if (!ids.length && !kotak.length && !kecil) ctx.bentuk++; // garis, bangun, diagram: tidak dapat diambil dari Word
  kotak.forEach(function (tb) {
    if (dalamKotakTeks(tb, el)) return;
    var b = [];
    blokDocx(tb, ctx, b);
    b.forEach(function (l) {
      if (!l.t) return;
      seg.push({ t: '\n', m: 0 });
      for (var i = 0; i < l.t.length; i++) seg.push({ t: l.t.charAt(i), m: l.mk ? l.mk[i] : 0 });
    });
    if (b.length) seg.push({ t: '\n', m: 0 });
  });
}
/** Lebar tampil gambar format lama (VML: style="width:120pt") dalam piksel layar. */
function lebarVml(el) {
  var s = xSemua(el, 'v:shape')[0];
  var m = s && /(?:^|;)\s*width:\s*([\d.]+)(pt|in|cm|mm|px)?/i.exec(s.getAttribute('style') || '');
  if (!m) return 0;
  return Math.round(+m[1] * ({ pt: 96 / 72, in: 96, cm: 37.8, mm: 3.78, px: 1 }[(m[2] || 'px').toLowerCase()]));
}
function berkasGambarZip(zip, g) {
  var nama = g.jalur.replace(/^.*\//, '');
  var eks = nama.indexOf('.') >= 0 ? nama.replace(/^.*\./, '').toLowerCase() : '';
  return {
    nama: nama,
    eks: eks,
    didukung: /^(png|jpe?g|jpe|gif|bmp|webp|svg)$/.test(eks),
    rumus: !!g.ole || /^(wmf|emf)$/.test(eks),
    lebar: g.lebar || 0,
    ambil: function () {
      return bukaEntriZip(entriZip(zip, g.jalur)).then(function (u) {
        if (!u) throw galatImpor('Gambar ' + nama + ' tidak ditemukan di dalam dokumen.');
        return new File([u], nama, { type: MIME_GAMBAR_IMPOR[eks] || 'application/octet-stream' });
      });
    },
  };
}
/** Pecah segmen paragraf menjadi baris (Shift+Enter = baris baru) beserta penanda format per karakter. */
function pecahBarisSegmen(seg, info) {
  var out = [];
  var kini = { t: '', mk: [] };
  var dorong = function () {
    out.push(Object.assign({ t: kini.t, mk: kini.mk }, info));
    kini = { t: '', mk: [] };
    info = { h: info.h, judul: info.judul, daftar: null, otomatis: false };
  };
  seg.forEach(function (s) {
    s.t.split('\n').forEach(function (b, i) {
      if (i > 0) dorong();
      kini.t += b;
      for (var k = 0; k < b.length; k++) kini.mk.push(s.m);
    });
  });
  dorong();
  return out;
}

/* ---------------------------------------------------------------- Tabel (Word, Excel, CSV) */
function barisImpor(t, lain) { return Object.assign({ t: t, mk: null }, lain || {}); }
function teksSelImpor(sel) { return (sel || []).map(function (l) { return l.t; }).join(' ').replace(/\s+/g, ' ').trim(); }
function awaliBaris(l, awalan) {
  var mk = null;
  if (l.mk) { mk = []; for (var i = 0; i < awalan.length; i++) mk.push(0); mk = mk.concat(l.mk); }
  return Object.assign({}, l, { t: awalan + l.t, mk: mk, daftar: null, otomatis: false });
}
function gabungSelImpor(list, pemisah) {
  var t = '';
  var mk = [];
  list.forEach(function (l, i) {
    if (i) { t += pemisah; for (var k = 0; k < pemisah.length; k++) mk.push(0); }
    t += l.t;
    for (var j = 0; j < l.t.length; j++) mk.push(l.mk ? l.mk[j] || 0 : 0);
  });
  return { t: t, mk: mk };
}
function tabelDocx(tbl, ctx, out) {
  var baris = [];
  var ambilBaris = function (wadah) {
    xAnak(wadah).forEach(function (tr) {
      var n = xn(tr);
      if (n === 'w:tr') {
        var sel = [];
        var ambilSel = function (w) {
          xAnak(w).forEach(function (tc) {
            var m = xn(tc);
            if (m === 'w:tc') { var isi = []; blokDocx(tc, ctx, isi); sel.push(isi); }
            else if (m === 'w:sdt') { var sc = xSatu(tc, 'w:sdtContent'); if (sc) ambilSel(sc); }
            else if (m === 'w:customXml') ambilSel(tc);
          });
        };
        ambilSel(tr);
        baris.push(sel);
      } else if (n === 'w:sdt') {
        var sc = xSatu(tr, 'w:sdtContent');
        if (sc) ambilBaris(sc);
      } else if (n === 'w:customXml') {
        ambilBaris(tr);
      }
    });
  };
  ambilBaris(tbl);
  susunTabelImpor(baris, out);
}
/** Kenali kepala tabel bank soal: No | Soal | A | B | … | Kunci | Pembahasan | Bobot | Bagian | Tipe | URL Gambar. */
function petaKolomImpor(kepala) {
  var p = { opsi: {} };
  var cocok = 0;
  kepala.forEach(function (x, i) {
    var t = String(x).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    var m;
    if (/^(no|nomor|no soal|nomor soal|nomor butir|no urut|no butir)$/.test(t)) p.no = i;
    else if (/^(soal|pertanyaan|butir soal|teks soal|uraian soal|isi soal|question|stem)$/.test(t)) p.soal = i;
    else if ((m = /^(?:opsi|pilihan|option|pil|jawaban|choice)? ?([a-h])$/.exec(t))) p.opsi[m[1].charCodeAt(0) - 97] = i;
    else if (/^(kunci|kunci jawaban|jawaban benar|jawaban|kj|answer|answer key|key)$/.test(t)) p.kunci = i;
    else if (/^(pembahasan|penjelasan|explanation)(?: (?:ringkas|singkat|soal))?$/.test(t)) p.bahas = i;
    else if (/^(bobot|skor|poin|nilai|score|weight)(?: soal)?$/.test(t)) p.bobot = i;
    else if (/^(?:url |link |tautan )?(?:gambar|image)(?: soal)?$/.test(t)) p.gambar = i;
    else if (/^(bagian|subtes|sub tes|section|kelompok|kategori)$/.test(t)) p.bagian = i;
    else if (/^(tipe|jenis|bentuk|model|format|type)(?: soal)?$/.test(t)) p.tipe = i;
    else if (/^(pernyataan|statement)$/.test(t) && p.pernyataan === undefined) { p.pernyataan = i; return; }
    else return;
    cocok++;
  });
  if (p.soal !== undefined && cocok >= 2) return p;
  // "No | Pernyataan | Kunci | Pembahasan": tiap baris satu soal Benar/Salah.
  if (p.soal === undefined && p.pernyataan !== undefined && p.kunci !== undefined && Object.keys(p.opsi).length === 0) { p.soal = p.pernyataan; p.bs = true; return p; }
  if (p.soal === undefined && p.no !== undefined && p.kunci !== undefined) return p;
  return null;
}
/** Kepala tabel bank soal boleh didahului beberapa baris judul (mis. "DATABASE SOAL TRY OUT …"). */
function cariKepalaImpor(teks) {
  var p = petaKolomImpor(teks[0] || []);
  if (p) return { i: 0, peta: p };
  for (var i = 1; i < teks.length && i < 8; i++) {
    p = petaKolomImpor(teks[i]);
    if (p && p.soal !== undefined && (Object.keys(p.opsi).length >= 2 || p.kunci !== undefined)) return { i: i, peta: p };
  }
  return null;
}
/* Sel tabel tempat menjawab: masih kosong ("", "…", "☐", "( )") atau sudah diberi tanda. */
function selKosongImpor(t) { return /^[\s.…_\-–—☐□◻◽❏❑❒○◯⚪()\[\]]*$/.test(t || ''); }
function selCentangImpor(t) { return /^[(\[]?\s*[✓✔√☑☒✅●■◉⦿xXvV]\s*[)\]]?$/.test(String(t || '').trim()); }
/** Kepala kolom tanpa keterangan dalam kurung: "Benar (B)" → "Benar". */
function kepalaPolosImpor(t) { t = String(t || '').trim(); return t.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[✓✔√:]/g, ' ').trim() || t; }
/**
 * Tabel pernyataan yang dinilai per baris: "Pernyataan | Benar | Salah", "No | Pernyataan | B/S", "… | Ya | Tidak", dua kolom kategori
 * lain yang masih kosong ("… | Mendukung | Melemahkan"), atau tanpa kepala dengan "Benar | Salah" di tiap baris.
 * → {mulai: baris isi pertama, teks, no, b, s, satu: kolom-kolomnya (-1 bila tidak ada), kunci, label} atau null.
 */
function kolomBsImpor(teks, sebelum) {
  var p;
  var n = Math.max.apply(null, teks.map(function (r) { return r.length; }));
  if (n < 2) return null;
  // Tanpa kepala: setiap baris berakhir "Benar | Salah" atau "B / S".
  var tanpaKotak = function (t) { return String(t || '').replace(/[☐□◻◽❏❑❒○◯⚪☑☒✅●■◉✓✔√()\[\]]/g, ' ').trim(); };
  var dua = teks.filter(function (r) { return r.length > 2 && pasanganBs(tanpaKotak(r[n - 2]), tanpaKotak(r[n - 1])); });
  var satu = teks.filter(function (r) { var c = tanpaKotak(r[n - 1]); return c.length <= 24 && tandaBsDalam('x x ' + c); });
  p = { mulai: 0, teks: -1, no: -1, b: -1, s: -1, satu: -1, kunci: -1, label: null, tanpaKepala: true };
  if (dua.length && dua.length === teks.length) {
    var x = pasanganBs(tanpaKotak(dua[0][n - 2]), tanpaKotak(dua[0][n - 1]));
    p.b = x.balik ? n - 1 : n - 2;
    p.s = x.balik ? n - 2 : n - 1;
    p.label = x.label;
  } else if (satu.length && satu.length === teks.length) {
    p.satu = n - 1;
    p.label = tandaBsDalam('x x ' + tanpaKotak(satu[0][n - 1])).label;
  }
  if (p.b >= 0 || p.satu >= 0) return kolomTeksBs(p, teks, [], n) ? p : null;
  // Kepala "Benar | Salah" bisa berada di baris kedua, di bawah "Pernyataan | Jawaban"; baru kemudian bentuk kepala lainnya.
  for (var tahap = 1; tahap <= 2; tahap++) for (var h = 0; h < 3 && h < teks.length - 1; h++) if ((p = kepalaBsImpor(teks, h, sebelum, tahap))) return p;
  return null;
}
function kepalaBsImpor(teks, h, sebelum, tahap) {
  var isi = teks.slice(h + 1);
  var n = Math.max.apply(null, isi.map(function (r) { return r.length; }).concat([teks[h].length]));
  var geser = n - teks[h].length; // sel kepala yang digabung tidak ikut terhitung
  var kepala = [];
  for (var i = 0; i < n; i++) kepala.push(i < geser ? '' : kepalaPolosImpor(teks[h][i - geser]));
  var p = { mulai: h + 1, teks: -1, no: -1, b: -1, s: -1, satu: -1, kunci: -1, label: null };
  var kolom = function (j) { return isi.map(function (r) { return r[j] || ''; }); };
  var lain = /^(?:no|nomor|no\.|pernyataan|uraian|keterangan|informasi|kalimat|pertanyaan|deskripsi|alasan|penjelasan|skor|nilai|bobot|kunci|pembahasan|statement)\b/i;
  var x;
  for (i = 0; i < n && p.b < 0; i++) {
    if (!kepala[i]) continue;
    for (var j = i + 1; j < n && !kepala[j]; j++);
    if (j < n && (x = pasanganBs(kepala[i], kepala[j]))) { p.b = x.balik ? j : i; p.s = x.balik ? i : j; p.label = x.label; }
  }
  if (tahap === 1 && p.b < 0) return null;
  for (i = 0; i < n && p.b < 0 && p.satu < 0; i++) {
    x = /^(?:(?:jawaban|keterangan|ket|pilihan|nilai|tanda|isian|pilih|kunci|tulis)\.?\s*[:(]?\s*)?([A-Za-z]+)\s*(?:\/|–|-|atau)\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)$/i.exec(kepala[i]) || (geser === 0 && /\(\s*(B|Benar)\s*(?:\/|–|-|atau)\s*(S|Salah)\s*\)/i.exec(teks[h][i]));
    if (x && (x = pasanganBs(x[1], x[2]))) { p.satu = i; p.label = x.label; }
  }
  var berisiPernyataan = kepala.some(function (t) { return /^(?:pernyataan|statement|kalimat)\b/i.test(t); });
  for (i = 0; i < n && p.b < 0 && p.satu < 0 && berisiPernyataan; i++) {
    var nilai = kolom(i).filter(function (t) { return !selKosongImpor(t); });
    if (/^(?:jawaban|kunci(?:\s+jawaban)?|nilai|penilaian|keterangan|ket\.?|b\s+atau\s+s)$/i.test(kepala[i]) && nilai.length && nilai.every(function (t) { return /^\W*(?:B|S|benar|salah)\W*$/i.test(t); })) p.satu = i;
  }
  if (p.b < 0 && p.satu < 0) {
    // Dua kategori bebas ("Mendukung | Melemahkan"): kolomnya kosong semua dan petunjuk soalnya memang meminta memilih/menandai.
    var kategori = [];
    for (i = 0; i < n; i++) if (kepala[i] && kepala[i].length <= 30 && !lain.test(kepala[i]) && !/^\d/.test(kepala[i]) && kolom(i).every(selKosongImpor)) kategori.push(i);
    var kotakSemua = kategori.length === 2 && isi.every(function (r) { return kategori.every(function (c) { return /[☐□◻○◯()\[\]]/.test(r[c] || ''); }); });
    if (kategori.length !== 2 || kategori[1] !== kategori[0] + 1 || isi.length < 2 ||
      !(kotakSemua || (/centang|ceklis|tanda\s*\(?\s*[√✓✔v]|\bklik|\bpilih|\btentukan|\bkategori|\bkelompok/i.test(sebelum || '') && !/\blengkapi|\bisilah\b|\bsalin/i.test(sebelum || '')))) return null;
    p.b = kategori[0];
    p.s = kategori[1];
    p.label = [rapikanLabelBs(kepala[p.b]), rapikanLabelBs(kepala[p.s])];
  }
  // Kategori ketiga (mis. "Tidak dapat ditentukan") tidak dapat dinilai sebagai Benar/Salah.
  for (i = 0; i < n; i++) if (p.b >= 0 && i !== p.b && i !== p.s && kepala[i] && kepala[i].length <= 30 && !lain.test(kepala[i]) && kolom(i).every(function (t) { return selKosongImpor(t) || selCentangImpor(t); })) return null;
  for (i = 0; i < n; i++) if (/^kunci/i.test(kepala[i]) && i !== p.satu) p.kunci = i;
  return kolomTeksBs(p, isi, kepala, n) ? p : null;
}
/** Kolom nomor dan kolom pernyataannya (berjudul, atau yang isinya paling panjang). */
function kolomTeksBs(p, isi, kepala, n) {
  var panjang = [];
  for (var i = 0; i < n; i++) {
    var c = isi.map(function (r) { return r[i] || ''; });
    var ada = c.filter(Boolean);
    if (i === p.b || i === p.s || i === p.satu || i === p.kunci) { panjang.push(-1); continue; }
    if (/^(?:no|nomor|no\.)\b/i.test(kepala[i] || '') || (ada.length && ada.every(function (t) { return /^\(?(?:\d{1,3}|[a-j])[.)]?$/i.test(t); }) && nomorBerurutan(ada))) { if (p.no < 0) p.no = i; panjang.push(-1); continue; }
    panjang.push(ada.reduce(function (s, t) { return s + t.length; }, 0));
    if (p.teks < 0 && ada.length && /^(?:pernyataan|uraian|keterangan|informasi|kalimat|pertanyaan|deskripsi|statement)\b/i.test(kepala[i] || '')) p.teks = i;
  }
  if (p.teks < 0) for (i = 0; i < n; i++) if (panjang[i] > 0 && (p.teks < 0 || panjang[i] > panjang[p.teks])) p.teks = i;
  // "Bilangan | Ganjil | Genap" berisi 1, 2, 3: angkanya yang dinilai, bukan nomor urut.
  if (p.teks < 0 && p.no >= 0 && kepala[p.no] && !/^(?:no|nomor)\b/i.test(kepala[p.no])) { p.teks = p.no; p.no = -1; }
  return p.teks >= 0;
}
/** "1, 2, 3" atau "a. b. c." berurutan → nomor; "27, 35, 111" → isi tabel. */
function nomorBerurutan(daftar) {
  var nilai = daftar.map(function (t) { t = t.replace(/[().\s]/g, '').toLowerCase(); return /^\d/.test(t) ? +t : t.charCodeAt(0); });
  return nilai.every(function (v, i) { return i === 0 || v === nilai[i - 1] + 1; });
}
/** Tabel kotak centang: "☐ | Memiliki membran sel" tiap baris, atau berkepala "Pernyataan | Centang (√)" → {mulai, teks, tanda, huruf} atau null. */
function tabelCentangImpor(teks) {
  var n = Math.max.apply(null, teks.map(function (r) { return r.length; }));
  if (n < 2 || n > 4) return null;
  var kotak = function (t) { return /^(?:[☐□◻◽❏❑❒○◯☑☒✅◉]|[(\[]\s*[xXvV√✓✔]?\s*[)\]])$/.test(String(t || '').trim()); };
  var kepala = -1;
  var tanda = -1;
  for (var i = 0; i < n; i++) {
    if (teks.length > 1 && teks.every(function (r) { return kotak(r[i]); })) tanda = i;
    else if (teks.length > 2 && !/\d/.test(teks[0][i] || '') && /centang|ceklis|checklist|^[\s(]*[√✓✔][\s)]*$|^(?:tanda|pilih|pilihan\s*anda)\b|[√✓✔]/i.test(teks[0][i] || '') && teks.slice(1).every(function (r) { return selKosongImpor(r[i]) || selCentangImpor(r[i]); })) { tanda = i; kepala = 0; }
  }
  if (tanda < 0) return null;
  var p = { mulai: kepala + 1, teks: -1, no: -1, b: tanda, s: -1, satu: -1, kunci: -1, tanda: tanda };
  if (!kolomTeksBs(p, teks.slice(p.mulai), kepala < 0 ? [] : teks[0], n)) return null;
  return teks.slice(p.mulai).every(function (r) { return r[p.teks]; }) ? p : null;
}
/** Kunci berhuruf atau benar/salah dalam sel: "B", "A, C", "ACD", "B-S-B", "Benar". */
function kunciSelImpor(x) {
  x = String(x || '').trim();
  return new RegExp('^' + POLA_KUNCI + '[.)]?$', 'i').test(x) && (!/^[A-Za-z]{2,}$/.test(x) || /^(?:benar|salah)$/i.test(x) || hurufRapat(x));
}
/** Tabel kunci jawaban: nomor di atas huruf, atau pasangan No | Kunci berulang ke samping → [[nomor, kunci], …]. */
function tabelKunciImpor(teks) {
  var no = function (x) { return /^\d{1,3}[.)]?$/.test(x); };
  var kj = kunciSelImpor;
  // "No | Kunci | No | Kunci": pasangan kolom berjudul, isinya boleh kata atau angka.
  var judul = teks[0].map(function (x) { return /^(?:no|nomor)(?:\s*soal)?\.?$/i.test(x) ? 'n' : /^(?:kunci(?:\s*jawaban)?|jawaban|kj)\.?$/i.test(x) ? 'k' : 'x'; }).join('');
  if (teks.length > 1 && /^(?:nk){2,}$/.test(judul)) {
    var berjudul = [];
    for (var q = 0; q < judul.length; q += 2) for (var w = 1; w < teks.length; w++) if (no(teks[w][q] || '') && teks[w][q + 1]) berjudul.push([teks[w][q].replace(/[.)]$/, ''), teks[w][q + 1]]);
    if (berjudul.length > 1) return berjudul;
  }
  var bersih = teks.map(function (r) {
    var i = 0;
    while (i < r.length && !r[i]) i++;
    return /^(no|nomor|nomor soal|no soal|soal|kunci|kunci jawaban|jawaban|kj)[.:]?$/i.test(r[i] || '') ? r.slice(0, i).concat([''], r.slice(i + 1)) : r;
  });
  var isi = function (r) { return r.filter(Boolean); };
  var out = [];
  if (bersih.length >= 2 && bersih.length % 2 === 0 && bersih.every(function (r, i) { return i % 2 ? isi(r).length : isi(r).length >= 2 && isi(r).every(no); })) {
    for (var i = 0; i < bersih.length; i += 2) bersih[i].forEach(function (x, j) { if (x && bersih[i + 1][j]) out.push([x.replace(/[.)]$/, ''), bersih[i + 1][j]]); });
    return out.length >= 2 ? out : null;
  }
  var kepala = /^(no|nomor)/i.test(teks[0][0] || '') && !no(teks[0][0]) ? 1 : 0;
  var semua = 0;
  teks.slice(kepala).forEach(function (r) {
    for (var j = 0; j < r.length; j++) {
      if (!r[j]) continue;
      semua++;
      if (no(r[j]) && j + 1 < r.length && kj(r[j + 1])) { out.push([r[j].replace(/[.)]$/, ''), r[j + 1]]); semua++; j++; }
    }
  });
  return out.length >= 2 && out.length * 2 >= 0.9 * semua ? out : null;
}
/**
 * Apakah tabel ini tata letak soal (memuat soal, pilihan, kunci, atau pernyataan Benar/Salah) sehingga dibaca
 * sebagai teks? Selain itu berarti tabel data di dalam soal, yang ditampilkan sebagai tabel.
 */
function tabelSoalImpor(teks, sebelum) {
  teks = teks.filter(function (r) { return r.some(Boolean); });
  if (!teks.length || teks.length === 1 || !teks.some(function (r) { return r.filter(Boolean).length > 1; })) return true;
  if (cariKepalaImpor(teks) || kolomBsImpor(teks, sebelum) || tabelCentangImpor(teks) || tabelKunciImpor(teks)) return true;
  if (tabelKartuImpor(teks)) return true;
  var opsi = 0;
  var soal = /^\d{1,3}[.)]?$/.test(teks[0][0] || '') && (teks[0][1] || '').length >= 15 ? 1 : 0;
  // "Benda | Massa (kg)" di atas "A | 2", "B | 4": huruf di bawah kepala kolom adalah nama benda, bukan pilihan jawaban.
  var berjudul = teks[0].filter(Boolean).length > 1 && teks[0].every(function (x) { return !/^\(?(?:\d{1,3}|[A-Ha-h])(?:[.)]|$)|\?\s*$|\.{3,}\s*$|…\s*$/.test(x); });
  teks.forEach(function (r) {
    r.forEach(function (x, j) {
      if (/^\(?[A-Ha-h][.)]\s*\S/.test(x) || (/^\(?[A-Ea-e][.)]?$/.test(x) && r[j + 1] && !(berjudul && teks[0][j] && !/[.)]/.test(x)))) opsi++;
      if (/^\d{1,3}[.)]\s*\S.{14,}/.test(x)) soal++;
    });
  });
  return opsi >= 2 || soal >= 1;
}
/** Kartu soal: "Indikator Soal | …", "Nomor Soal | 1", "Rumusan Butir Soal | …". */
function tabelKartuImpor(teks) {
  var label = function (x) { return RE_SEL_KARTU.test(x); };
  var tegak = teks.filter(function (r) { return label(r.filter(Boolean)[0] || ''); }).length;
  var isian = teks.reduce(function (n, r) { return n + r.filter(function (x) { return label(x) && /:\s*\S/.test(x); }).length; }, 0);
  if (tegak < 3 && isian < 3 && !(teks.length === 2 && teks[0].length > 2 && teks[0].every(label) && !teks[1].some(label))) return false;
  var kepala = cariKepalaImpor(teks);
  return !(kepala && (kepala.peta.soal !== undefined || kepala.i === 0));
}
/** Tabel data → baris "| sel | sel |" yang ditampilkan TeksKaya sebagai tabel dan tetap mudah diedit. */
function tabelDataImpor(teks) {
  var n = Math.max.apply(null, teks.map(function (r) { return r.length; }));
  return teks.filter(function (r) { return r.some(Boolean); }).map(function (r) {
    var sel = [];
    for (var i = 0; i < n; i++) sel.push(String(r[i] || '').replace(/\|/g, '∣') || ' ');
    return '| ' + sel.join(' | ') + ' |';
  });
}
/** bank: tabel dari lembar Excel/CSV, yaitu daftar soal ("No | Pernyataan | Kunci" = satu soal tiap baris). */
function susunTabelImpor(rows, out, gambar, bank) {
  rows = rows.map(function (r) { return r.map(function (sel) { return (sel || []).filter(function (l) { return l.t.trim(); }); }); })
    .filter(function (r) { return r.some(function (sel) { return sel.length; }); });
  if (!rows.length) return;
  var teks = rows.map(function (r) { return r.map(teksSelImpor); });
  var kartu = tabelKartuImpor(teks);
  // Label kartu di atas isinya: "Indikator Soal | Bentuk Soal | Nomor Soal" lalu "… | PG | 1".
  if (kartu) rows.forEach(function (r, i) {
    var n = rows[i + 1];
    if (!n || r.length < 2 || r.length !== n.length || !teks[i].every(function (x) { return RE_SEL_KARTU.test(x); }) || teks[i + 1].some(function (x) { return RE_SEL_KARTU.test(x); })) return;
    r.forEach(function (sel, j) { r[j] = sel.concat(n[j]); n[j] = []; });
  });
  var kepala = kartu ? null : cariKepalaImpor(teks);
  var pasangan = kartu ? null : tabelKunciImpor(teks);
  var sebelum = out.slice(-6).map(function (l) { return l.t; }).join('\n');
  var bs = kartu ? null : kolomBsImpor(teks, sebelum);
  // "Pernyataan | Jawaban" tanpa pembahasan/bobot adalah tabel pernyataan, bukan bank soal.
  if (!bank && kepala && kepala.peta.bs && bs && [kepala.peta.bahas, kepala.peta.bobot, kepala.peta.bagian, kepala.peta.tipe].every(function (x) { return x === undefined; })) kepala = null;
  if (kepala && !(pasangan && kepala.peta.soal === undefined)) {
    rows.slice(0, kepala.i).forEach(function (r) { r.forEach(function (sel) { sel.forEach(function (l) { out.push(l); }); }); });
    susunTabelBerkepala(rows.slice(kepala.i + 1), kepala.peta, out, gambar);
    return;
  }
  if (pasangan) {
    out.push(barisImpor('', { kendali: 'kunci' }));
    pasangan.forEach(function (x) { out.push(barisImpor(x[0] + '. ' + x[1])); });
    return;
  }
  if (bs) {
    rows.slice(0, Math.max(0, bs.mulai - 1)).forEach(function (r) { if (r.filter(function (sel) { return sel.length; }).length === 1) r.forEach(function (sel) { sel.forEach(function (l) { out.push(l); }); }); });
    var tabel = { asli: tabelDataImpor(teks) };
    rows.slice(bs.mulai).forEach(function (r, i) {
      var c = teks[bs.mulai + i];
      var isi = c[bs.teks] || '';
      if (!isi) return;
      var no = /^\(?(\d{1,3})[.)]?$/.exec(c[bs.no] || '');
      var awal = /^(?:\(?(\d{1,3})[.)]|\(?[A-Ja-j][.)]|[-•])\s*(?=\S)/.exec(isi);
      if (awal) isi = isi.slice(awal[0].length);
      var nilai = null;
      if (bs.satu >= 0) {
        var x = tandaBsDalam('x x ' + (c[bs.satu] || '')) || bsDariKunci(c[bs.satu], 1, bs.label);
        if (x) nilai = x.length ? x[0] : x.nilai;
      } else {
        var b = !selKosongImpor(c[bs.b]) && (!bs.tanpaKepala || /[☑☒✅●■◉✓✔√]|[(\[]\s*[xXvV]\s*[)\]]/.test(c[bs.b]));
        var s = !selKosongImpor(c[bs.s]) && (!bs.tanpaKepala || /[☑☒✅●■◉✓✔√]|[(\[]\s*[xXvV]\s*[)\]]/.test(c[bs.s]));
        if (b !== s) nilai = b;
      }
      if (nilai === null && bs.kunci >= 0 && c[bs.kunci]) nilai = (bsDariKunci(c[bs.kunci], 1, bs.label) || [null])[0];
      out.push(barisImpor(isi, { bs: { no: no ? +no[1] : awal && awal[1] ? +awal[1] : 0, nilai: nilai, label: bs.label, tabel: tabel }, asal: (r[bs.teks] && r[bs.teks][0] && r[bs.teks][0].asal) || null }));
    });
    return;
  }
  var ct = kartu ? null : tabelCentangImpor(teks);
  if (ct) {
    rows.slice(ct.mulai).forEach(function (r, i) {
      var c = teks[ct.mulai + i];
      var huruf = ct.no >= 0 && /^\(?([A-Ha-h])[.)]?$/.exec(c[ct.no] || '');
      out.push(barisImpor((selCentangImpor(c[ct.tanda]) || /[☑☒✅◉]|[xXvV√✓✔]/.test(c[ct.tanda]) ? '☑ ' : '☐ ') + (huruf ? huruf[1] + '. ' : '') + c[ct.teks], { asal: (r[ct.teks] && r[ct.teks][0] && r[ct.teks][0].asal) || null }));
    });
    return;
  }
  if (!tabelSoalImpor(teks, sebelum)) {
    tabelDataImpor(teks).forEach(function (t) { out.push(barisImpor(t)); });
    return;
  }
  rows.forEach(function (r) {
    var sel = r.filter(function (s) { return s.length; });
    var mNo = sel.length >= 2 && sel[0].length === 1 && /^(\d{1,3})[.)]?$/.exec(sel[0][0].t.trim());
    var sisa = mNo ? sel.slice(1) : sel;
    // Huruf pilihan di sel sendiri ("A" | "Mitokondria") disatukan dengan isinya.
    for (var h = 0; h + 1 < sisa.length; h++) {
      var mh = sisa[h].length === 1 && /^\(?([A-Ha-h])[.)]?$/.exec(sisa[h][0].t.trim());
      if (mh && sisa[h + 1].length) {
        sisa[h + 1] = [awaliBaris(sisa[h + 1][0], mh[1] + '. ')].concat(sisa[h + 1].slice(1));
        sisa.splice(h, 1);
      }
    }
    var pendek = sisa.length >= 2 && sisa.every(function (s) { return s.length === 1 && s[0].t.length <= 100; });
    if (pendek || (mNo && sisa.length === 1 && sisa[0].length === 1)) {
      var g = gabungSelImpor(sisa.map(function (s) { return s[0]; }), '\t');
      var l = barisImpor(g.t, { mk: g.mk, asal: sisa[0][0].asal || null });
      out.push(mNo ? awaliBaris(l, mNo[1] + '. ') : l);
      return;
    }
    sisa.forEach(function (s, i) {
      s.forEach(function (l, j) { out.push(mNo && i === 0 && j === 0 ? awaliBaris(l, mNo[1] + '. ') : l); });
    });
  });
  out.push(barisImpor(''));
}
/** Tautan gambar pada kolom "URL Gambar Soal" didaftarkan sebagai gambar yang nanti disalin server. */
function gambarUrlImpor(teks, gambar) {
  var url = (String(teks || '').match(/https?:\/\/[^\s"'<>]+/g) || []);
  return url.map(function (u) { gambar.push({ nama: 'gambar-soal', eks: '', didukung: true, rumus: false, url: u }); return '⟦G' + (gambar.length - 1) + '⟧'; });
}
function susunTabelBerkepala(rows, p, out, gambar) {
  var sel = function (r, k) { return k === undefined ? [] : r[k] || []; };
  if (p.soal === undefined) {
    out.push(barisImpor('', { kendali: 'kunci' }));
    rows.forEach(function (r) {
      var no = teksSelImpor(sel(r, p.no)).replace(/[.)]$/, '');
      var k = teksSelImpor(sel(r, p.kunci));
      if (/^\d{1,3}$/.test(no) && k) out.push(barisImpor(no + '. ' + k));
      var b = teksSelImpor(sel(r, p.bahas));
      if (b) out.push(barisImpor('Pembahasan: ' + b));
    });
    return;
  }
  var bagianKini = '';
  var urut = 0;
  // Kolom "Pernyataan" berkunci B/S atau Benar/Salah.
  var semuaBs = p.bs && rows.every(function (r) { var k = teksSelImpor(sel(r, p.kunci)); return !k || /^\W*(?:B|S|T|F|benar|salah|true|false)\W*$/i.test(k); });
  var hurufOpsi = Object.keys(p.opsi).map(Number).sort(function (a, b) { return a - b; });
  rows.forEach(function (r) {
    var soal = sel(r, p.soal);
    var opsi = hurufOpsi.map(function (j) { return sel(r, p.opsi[j]); }).filter(function (o) { return o.length; });
    if (!soal.length && !opsi.length) return;
    var bg = teksSelImpor(sel(r, p.bagian));
    if (bg && bg !== bagianKini) { bagianKini = bg; out.push(barisImpor('Bagian: ' + bg)); }
    urut++;
    var no = teksSelImpor(sel(r, p.no)).replace(/[.)]$/, '');
    // Gambar soal: pada tanda [GAMBAR] bila ada, selain itu setelah teks soal.
    var tanda = gambar ? gambarUrlImpor(teksSelImpor(sel(r, p.gambar)), gambar) : [];
    if (tanda.length) {
      soal = soal.map(function (l) {
        return Object.assign({}, l, { t: l.t.replace(/\[GAMBAR(?:\s*\d+)?\]/gi, function (x) { return tanda.length ? tanda.shift() : x; }), mk: null });
      }).concat(tanda.map(function (t) { return barisImpor(t); }));
    }
    var pertama = soal[0] || barisImpor('');
    out.push(Object.assign({}, pertama, { kendali: 'soal', nomor: /^\d{1,4}$/.test(no) ? +no : urut, daftar: null, otomatis: false }));
    soal.slice(1).forEach(function (l) { out.push(l); });
    var tp = teksSelImpor(sel(r, p.tipe));
    if (tp || semuaBs) out.push(barisImpor('Tipe: ' + (tp || 'Benar/Salah')));
    opsi.forEach(function (o, j) {
      var g = gabungSelImpor(o, ' ');
      out.push(awaliBaris(barisImpor(g.t, { mk: g.mk }), hurufUrut(j + 1, true) + '. '));
    });
    var k = teksSelImpor(sel(r, p.kunci));
    if (k) out.push(barisImpor('Kunci: ' + k));
    var bh = sel(r, p.bahas);
    if (bh.length) {
      out.push(barisImpor('Pembahasan: ' + bh[0].t));
      bh.slice(1).forEach(function (l) { out.push(barisImpor(l.t)); });
    }
    var bb = teksSelImpor(sel(r, p.bobot));
    if (/^\d+(?:[.,]\d+)?$/.test(bb)) out.push(barisImpor('Bobot: ' + bb));
  });
  out.push(barisImpor(''));
}

/* ---------------------------------------------------------------- Excel (.xlsx) & CSV */
function teksSiXlsx(si) {
  return xSemua(si, 's:t').filter(function (t) { return xn(t.parentNode) !== 's:rPh'; }).map(function (t) { return t.textContent; }).join('');
}
function kolomExcel(ref) {
  var m = /^([A-Z]+)/.exec(ref);
  var n = 0;
  for (var i = 0; m && i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64;
  return n - 1;
}
function barisLembarXlsx(dok, ss) {
  if (!dok) return [];
  var rows = [];
  xSemua(dok, 's:row').forEach(function (row) {
    var r = [];
    xAnak(row, 's:c').forEach(function (c, i) {
      var ref = c.getAttribute('r') || '';
      var kol = ref ? kolomExcel(ref) : i;
      var t = c.getAttribute('t');
      var v = xSatu(c, 's:v');
      var nilai = '';
      if (t === 's') nilai = ss[+(v ? v.textContent : -1)] || '';
      else if (t === 'inlineStr') nilai = teksSiXlsx(xSatu(c, 's:is') || c);
      else if (t === 'b') nilai = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
      else nilai = v ? v.textContent : '';
      if (!t && /^-?\d+\.\d{9,}$/.test(nilai)) nilai = String(+(+nilai).toPrecision(12));
      if (kol >= 0) r[kol] = nilai;
    });
    var o = [];
    for (var i = 0; i < r.length; i++) o.push(r[i] === undefined ? '' : String(r[i]));
    rows.push(o);
  });
  return rows;
}
function selDariTeks(v) {
  return v ? String(v).replace(/\r\n?/g, '\n').split('\n').map(function (x) { return barisImpor(x); }) : [];
}
function bacaXlsx(buf) {
  var zip = bacaZip(buf);
  return relasiZip(zip, '').then(function (ra) {
    var wb = cariRelasi(ra, 'officeDocument') || 'xl/workbook.xml';
    return Promise.all([xmlZip(zip, wb), relasiZip(zip, wb)]).then(function (r) {
      if (!r[0]) throw galatImpor('Isi buku kerja Excel tidak ditemukan.', 'XLSX');
      var rel = r[1];
      var lembar = xSemua(r[0], 's:sheet').map(function (s) {
        var t = rel[xAttr(s, 'r:id')];
        return { nama: s.getAttribute('name') || '', jalur: t ? t.target : '' };
      }).filter(function (s) { return s.jalur; });
      var muat = [xmlZip(zip, cariRelasi(rel, 'sharedStrings') || 'xl/sharedStrings.xml').catch(nolImpor)].concat(lembar.map(function (s) { return xmlZip(zip, s.jalur); }));
      return Promise.all(muat).then(function (h) {
        var ss = h[0] ? xAnak(h[0].documentElement, 's:si').map(teksSiXlsx) : [];
        var tabel = lembar.map(function (s, i) { return { nama: s.nama, baris: barisLembarXlsx(h[i + 1], ss) }; })
          .filter(function (t) { return t.baris.some(function (b) { return b.some(Boolean); }); });
        var berkepala = function (t) {
          return !!cariKepalaImpor(t.baris.filter(function (b) { return b.some(Boolean); }));
        };
        var banyak = tabel.filter(berkepala).length > 1;
        var out = [];
        var gambar = [];
        // Lembar lain (pengaturan, hasil, daftar siswa) diabaikan bila ada lembar berisi tabel soal.
        if (tabel.some(berkepala)) tabel = tabel.filter(berkepala);
        tabel.forEach(function (t) {
          if (banyak) out.push(barisImpor('Bagian: ' + t.nama));
          susunTabelImpor(t.baris.map(function (b) { return b.map(selDariTeks); }), out, gambar, true);
        });
        return { baris: out, gambar: gambar, sumber: 'xlsx' };
      });
    });
  });
}
function barisCsvImpor(teks) {
  teks = String(teks || '').replace(/^﻿/, '');
  var pertama = teks.split('\n')[0];
  var hitung = function (c) { return pertama.split(c).length; };
  var pem = hitung('\t') > hitung(';') && hitung('\t') > hitung(',') ? '\t' : hitung(';') > hitung(',') ? ';' : ',';
  var rows = [[]];
  var sel = '';
  var kutip = false;
  for (var i = 0; i < teks.length; i++) {
    var c = teks.charAt(i);
    if (kutip) {
      if (c === '"' && teks.charAt(i + 1) === '"') { sel += '"'; i++; }
      else if (c === '"') kutip = false;
      else sel += c;
    } else if (c === '"' && !sel) kutip = true;
    else if (c === pem) { rows[rows.length - 1].push(sel); sel = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(sel.replace(/\r$/, '')); sel = ''; rows.push([]); }
    else sel += c;
  }
  rows[rows.length - 1].push(sel);
  return rows;
}
function barisTeksImpor(teks) {
  return rapikanMarkdown(String(teks || '').replace(/\r\n?/g, '\n').split('\n').map(function (t) { return { t: t, mk: null }; }), true);
}

/* ---------------------------------------------------------------- Teks Markdown (ChatGPT, Gemini, Google Docs) & tabel tempelan */
/*
 * Soal yang disalin dari ChatGPT, Gemini, atau Google Docs sering membawa tanda Markdown: "### Soal 1", "**Jawaban:** B", "- A. …", "1\. …",
 * "\_\_\_", tabel "| … |". Tandanya dibuang (tebal tetap dicatat, sebab pilihan yang ditebalkan = kunci) dan tabelnya dibaca seperti tabel
 * Word. Rumus $…$ dan \(…\) tidak disentuh.
 */
var RE_LINDUNG_MD = /\$\$[^$]{1,2000}\$\$|\$[^\s$](?:[^$\n]*[^\s$\\])?\$(?!\d)|\\\([^\n]{1,2000}?\\\)|\\\[[^\n]{1,2000}?\\\]|⟦G\d+⟧|https?:\/\/[^\s)*]+/g;
var RE_CIRI_MD = /^\s{0,3}#{1,6}\s+\S|(?:^|[^*\w)\]])\*\*[^\s*][^*]*\*\*(?!\*)|^\s*```|^\s*\(?\d{1,3}\\[.)]|\\_|!\[[^\]]*\]\[[^\]]*\]/;
function samarkanMd(t, x) { return t.replace(RE_LINDUNG_MD, function (y) { return new Array(y.length + 1).join(x || '\ue000'); }); }
/** Pemisah kepala tabel Markdown: "|---|:---:|". */
function pemisahTabelMd(t) { return t.indexOf('|') >= 0 && /-{2}/.test(t) && !/[^\s|:\-]/.test(t); }
/** Buang tanda Markdown di dalam satu baris; penanda format per huruf (mk) tetap selaras dan bagian tebal ditandai (bit 1). */
function polosMarkdown(L) {
  var t = String(L.t || '');
  if (!/[*_`\\]/.test(t)) return L;
  var m = samarkanMd(t);
  var buang = [];
  var tebal = [];
  var isi = function (n) { return new Array(n + 1).join('\ue000'); };
  var hapus = function (a, n) { for (var k = a; k < a + n; k++) buang[k] = 1; };
  // re: (sebelumnya)tanda(isi)tanda; panjang tanda = n huruf.
  var lepas = function (re, n, sah) {
    m = m.replace(re, function (x, depan, dalam, i) {
      var a = i + depan.length;
      var z = i + x.length;
      var bold = sah(dalam);
      if (bold === null) return x;
      hapus(a, n);
      hapus(z - n, n);
      if (bold) for (var k = a + n; k < z - n; k++) tebal[k] = 1;
      return depan + isi(n) + dalam + isi(n);
    });
  };
  m = m.replace(/\\[*_#+\-.)(!|>~=&]/g, function (x, i) { if (/[()]/.test(x) && !/^\s*\(?\d{0,3}$/.test(m.slice(0, i))) return x; hapus(i, 1); return isi(2); });
  var ya = function () { return true; };
  lepas(/(^|[^*\w)\]])\*\*\*(?=[^\s*])([^*]*)\*\*\*(?!\*)/g, 3, ya);
  lepas(/(^|[^*\w)\]])\*\*(?=[^\s*])((?:[^*]|\*(?!\*))*?)\*\*(?!\*)/g, 2, ya);
  lepas(/(^|[^_\w])__(?=[^\s_])([^_]*)__(?![_\w])/g, 2, function (x) { return /[A-Za-z]{2}/.test(x) ? true : null; });
  // Tebal yang dibuka atau ditutup di baris lain.
  var sisa = m.split('**').length - 1;
  var x;
  if (sisa === 1 && (x = /^(\s*(?:[-•]\s+)?(?:\(?\d{1,3}[.)]\s*)?)\*\*[^\s*]/.exec(m))) {
    hapus(x[1].length, 2);
    for (var k = x[1].length + 2; k < t.length; k++) tebal[k] = 1;
  } else if (sisa === 1 && (x = /[^\s*]\*\*\s*$/.exec(m))) hapus(x.index + 1, 2);
  // Miring; "*B. Jantung*" yang mencakup hurufnya dianggap ditandai.
  lepas(/(^|[\s(["'“‘.,;:!?\-–—\/>\ue000])\*(?=[^\s*)\]}.,;:!?])([^*]*[^\s*])\*(?![\w*])/g, 1, function (y) { return /^\(?[A-Ha-h][.)]\s/.test(y); });
  lepas(/(^|[\s("'“‘])_(?=[^\s_])([^_]*[^\s_])_(?=$|[\s.,;:!?)"'”’])/g, 1, function (y) { return /[A-Za-z]{2}/.test(y) ? false : null; });
  lepas(/(^|[^`])`(?=[^`])([^`]*)`(?!`)/g, 1, function () { return false; });
  if (!buang.length) return L;
  var hasil = '';
  var mk = [];
  for (var i = 0; i < t.length; i++) if (!buang[i]) { hasil += t.charAt(i); mk.push((L.mk ? L.mk[i] || 0 : 0) | (tebal[i] ? 1 : 0)); }
  return Object.assign({}, L, { t: hasil, mk: L.mk || tebal.length ? mk : null });
}
/** Sel-sel satu baris tabel Markdown → [[{t, mk}], …]; "\|" dan garis tegak di dalam rumus bukan pemisah sel. */
function selTabelMd(t) {
  t = t.replace(RE_LINDUNG_MD, function (x) { return x.replace(/\|/g, '\ue001'); }).replace(/\\\|/g, '\ue001').trim();
  if (t.charAt(0) === '|') t = t.slice(1);
  if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
  return t.split('|').map(function (x) {
    return x.replace(/\ue001/g, '|').split(/<br\s*\/?>/i).map(function (y) { return polosMarkdown(barisImpor(y.trim())); });
  });
}
/** tempel: teks tempelan/.txt; selain itu (Word, PDF, foto) hanya dirapikan bila tanda Markdown-nya jelas. */
function rapikanMarkdown(baris, tempel) {
  var teks = function (L) { return L.kendali || L.bs ? '' : String(L.t || ''); };
  var ciri = 0;
  baris.forEach(function (L) { var t = teks(L); if (/[#*`\\|!]/.test(t) && (pemisahTabelMd(t) || RE_CIRI_MD.test(samarkanMd(t)))) ciri++; });
  var md = ciri >= (tempel ? 1 : 2);
  if (!md && !tempel) return baris;
  var out = [];
  var HIAS = '(?:\\*\\*|__|\\*)?';
  var RE_BINTANG_OPSI = new RegExp('^\\s*\\*\\s+(?=' + HIAS + '\\(?([A-Ha-h])\\s*[.)])');
  var RE_BUTIR_PENANDA = new RegExp('^\\s*[-+•●▪◦‣·]\\s+(?=' + HIAS + '(?:\\(?[A-Ha-h]\\s*[.)]|\\d{1,3}\\s*[.)]\\s*\\S|(?:kunci|jawaban|jawab|pembahasan|penjelasan)\\b[^:]{0,20}:))', 'i');
  var RE_EMOJI = new RegExp('^\\s*(?:[-*•]\\s+)?(?:(?:[\\ud83c-\\ud83e][\\udc00-\\udfff]|[\\u2190-\\u21ff\\u2600-\\u27bf\\u2b00-\\u2bff])\\ufe0f?\\s*)+(?=' + HIAS + '(?:kunci|jawaban|jawab|pembahasan|penjelasan|alasan|soal|pertanyaan)\\b)', 'i');
  // "* A. …  * B. …  * C. …": bila semua pilihannya berbintang, bintangnya tanda butir; bila hanya sebagian, itulah kuncinya.
  var butir = {};
  for (var i = 0; i < baris.length; i++) {
    var h = RE_BINTANG_OPSI.exec(teks(baris[i]));
    if (!h || h[1].toUpperCase() !== 'A') continue;
    var deret = [i];
    var semua = true;
    for (var j = i + 1; j < baris.length && semua; j++) {
      var tj = teks(baris[j]);
      if (!tj.trim()) continue;
      if (!(h = RE_BINTANG_OPSI.exec(tj))) {
        // "D. …" tanpa bintang meneruskan pilihannya; "D. Berilah tanda …" / "D. URAIAN" adalah judul bagian berikutnya.
        tj = polosMarkdown(barisImpor(tj)).t.trim();
        var o = cocokOpsiSoal(tj);
        semua = !(o && o.i === deret.length && !RE_INSTRUKSI.test(tj.slice(o.awal)) && !namaBentukSoal(tj.slice(o.awal)));
        break;
      }
      // Huruf yang melompat ("*A. 9 ⇥ B. 10" lalu "*C. 12") berarti hanya sebagian yang berbintang; huruf yang mundur memulai hal baru.
      var urut = h[1].toUpperCase().charCodeAt(0) - 65 - deret.length;
      if (urut < 0) break;
      if (urut > 0) semua = false;
      else deret.push(j);
    }
    if (semua && deret.length >= 2) deret.forEach(function (x) { butir[x] = true; });
    i = deret[deret.length - 1];
  }
  var bersihkan = function (L, i) {
    var t = teks(L);
    if (!t.trim()) { out.push(L); return; }
    L = Object.assign({}, L);
    var potong = function (re, ganti) {
      var x = re.exec(L.t);
      if (!x) return null;
      ganti = ganti || '';
      L.mk = L.mk ? ganti.split('').map(function () { return 0; }).concat(L.mk.slice(x[0].length)) : null;
      L.t = ganti + L.t.slice(x[0].length);
      return x;
    };
    if (md) {
      if (/^\s*```/.test(t) || /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,})$/.test(t)) { out.push(barisImpor('')); return; }
      if (/^\s*\[[^\]]{1,60}\]:\s*[<]?data:/.test(t)) return;
      potong(/^\s{0,3}(?:>\s?)+/);
      var h = potong(/^\s{0,3}(#{1,6})\s+(?=\S)/);
      if (h) L.h = h[1].length;
      if (/&nbsp;/.test(L.t)) gantiSelaras(L, /&nbsp;/g, ' ');
      if (/!\[[^\]]*\]\[[^\]]*\]/.test(L.t)) gantiSelaras(L, /!\[[^\]]*\]\[[^\]]*\]/g, '');
    }
    potong(RE_EMOJI);
    if (butir[i]) potong(RE_BINTANG_OPSI);
    potong(RE_BUTIR_PENANDA);
    potong(/^\s*[*+](?=\s+\[[ xXvV√✓✔]?\]\s)/, '-');
    if (!md) { out.push(L); return; }
    potong(/^\s*[*+](?=\s+[^\s*])(?!\s*\(?[A-Ha-h]\s*[.)])/, '-');
    if (/<br\s*\/?>/i.test(L.t)) {
      L.t.split(/<br\s*\/?>/i).forEach(function (x, k) { out.push(polosMarkdown(k ? barisImpor(x) : Object.assign({}, L, { t: x, mk: null }))); });
      return;
    }
    out.push(polosMarkdown(L));
  };
  var bank = function () { return !out.some(function (L) { return !L.kendali && cocokNomorSoal(String(L.t || '').trim()); }); };
  for (i = 0; i < baris.length; i++) {
    var t = teks(baris[i]);
    var z = i;
    if (t.indexOf('|') >= 0) {
      // Tabel Markdown (berbaris pemisah), atau baris-baris "| … |" pada teks tempelan.
      var pisah = i + 1 < baris.length && pemisahTabelMd(teks(baris[i + 1]));
      var bertepi = /^\s*\|.*\|\s*$/;
      while (z < baris.length && (pisah ? teks(baris[z]).indexOf('|') >= 0 : bertepi.test(teks(baris[z])))) z++;
      if (pisah || (tempel && z - i >= 2)) {
        susunTabelImpor(baris.slice(i, z).map(teks).filter(function (x) { return !pemisahTabelMd(x); }).map(selTabelMd), out, null, bank());
        i = z - 1;
        continue;
      }
    } else if (tempel && t.indexOf('\t') >= 0) {
      // Tabel yang disalin dari Word, Excel, atau Google Docs: sel dipisah tab. Hanya yang berkepala jelas; "A. 2 ⇥ B. 4" tetap baris pilihan.
      while (z < baris.length && teks(baris[z]).indexOf('\t') >= 0) z++;
      var rows = z - i >= 2 ? baris.slice(i, z).map(function (L) { return teks(L).split('\t').map(function (x) { return polosMarkdown(barisImpor(x.trim())); }); }) : [];
      var isi = rows.map(function (r) { return r.map(function (x) { return x.t; }); });
      var kepala = rows.length && cariKepalaImpor(isi);
      var bs = rows.length && !kepala && kolomBsImpor(isi, out.slice(-6).map(function (l) { return l.t; }).join('\n'));
      if ((kepala && (kepala.peta.soal !== undefined || kepala.i === 0)) || (bs && !bs.tanpaKepala) || (rows.length && tabelKunciImpor(isi))) {
        susunTabelImpor(rows.map(function (r) { return r.map(function (x) { return [x]; }); }), out, null, bank());
        i = z - 1;
        continue;
      }
    }
    bersihkan(baris[i], i);
  }
  return out;
}

/* ---------------------------------------------------------------- Pengurai soal */
var RE_KATA_ESAI = /^(jelaskan|uraikan|sebutkan|tuliskan|tentukan|hitunglah|hitung|buatlah|bandingkan|analisislah|analisis|deskripsikan|gambarkan|berikan|mengapa|bagaimana|bagaimanakah|kemukakan|identifikasi|simpulkan|rumuskan|ceritakan|tunjukkan|buktikan|apa\s+yang\s+dimaksud|apakah\s+yang\s+dimaksud|apa\s+perbedaan)\b/i;
var RE_LABEL_BAHAS = /^(pembahasan(?=\s*$)|(?:pembahasan|penjelasan|alasan|solusi|explanation)(?=\s*[:=]))\s*[:=]?\s*(.*)$/i;
var RE_LABEL_KUNCI = /^(kunci(?:\s*jawaban)?|jawaban(?:\s*(?:benar|yang\s*benar))?|jawab|answer|ans|key|kj)\s*[:=]\s*(.*)$/i;
var RE_LABEL_BOBOT = /^(bobot|poin|skor|nilai|score)(?:\s*soal)?\s*[:=]\s*(\d+(?:[.,]\d+)?)\s*$/i;
var RE_LABEL_TIPE = /^(tipe|jenis|bentuk|model|format)(\s*soal)?\s*[:=]\s*(.+)$/i;
var RE_BOBOT_AKHIR = /\s*\(\s*(?:bobot|skor|poin|nilai)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*\)\s*$/i;
/** Butir daftar di dalam soal: "- …", "• …", "a. …", "(1) …", "iv) …". */
var RE_BUTIR_DAFTAR = /^(?:[-–](?:\s+|(?=[A-Za-z"“(]))|[•*●▪◦‣➢✓✔☐□◻❑❒○]\s*(?=[^\s\-–.])|\(?(?:[A-Ja-j]|\d{1,2}|[ivx]{1,4})[.)]\s*(?=[^\s\d]|\d+\D))/i;
var RE_OPSI = /^([*✓✔☑☒✅☐□◻○◯❑❒❏]\s*)?(?:[(\[]\s*([A-Ha-h])\s*[)\]]|([A-Ha-h])\s*[.)](?![A-Za-z]\.)|([A-Ha-h])(?=\t))\s*/;
var RE_SEKSI_KUNCI = /^(?:[IVX]{1,4}[.)]\s*)?(kunci(?:\s+jawaban)?|jawaban\s+soal|answer\s*key|kunci\s+dan\s+pembahasan)\b\s*(.*)$/i;
var RE_SEKSI_BAHAS = /^(?:(?:[IVX]{1,4}|[A-H])[.)]\s*)?(?:pembahasan|penyelesaian)(?:\s+(?:soal|jawaban|lengkap|latihan|kunci|paket|ujian|evaluasi|tes|kuis|try\s*out|dan)\b[^.!?]{0,60})?\s*:?\s*$/i;
var RE_RENTANG_SOAL = /(?:soal|pertanyaan|questions?|nomor|no\.?)\s*(?:nomor\s*|no\.?\s*)?(\d{1,3})\s*(?:[-–—]|s\.?\s*[\/.]?\s*d\.?|sampai(?:\s+dengan)?|hingga|dan|to|and)\s*(\d{1,3})/i;
var RE_STIMULUS = /^(bacalah|perhatikan|cermatilah|cermati|simaklah|simak|amatilah|amati|teks\b|wacana|bacaan|kutipan|cerita|puisi|gambar\b|tabel\b|grafik|diagram|informasi|data\s+berikut)/i;
/** Kalimat perintah di awal kelompok soal. Kata perintah pendek ("Pilih", "Isi", "Jawab") hanya bila diikuti yang diperintahkan, agar "Isi rumah" bukan perintah. */
var RE_INSTRUKSI = new RegExp('^(?:(?:pilihlah|berilah|berikanlah|bubuhkan(?:lah)?|jawablah|isilah|kerjakan(?:lah)?|tentukan(?:lah)?|nyatakan(?:lah)?|tulislah|tuliskan(?:lah)?|lengkapi(?:lah)?|jodohkan(?:lah)?|pasangkan(?:lah)?|cocokkan(?:lah)?|centang(?:lah)?|lingkari(?:lah)?|silang(?:lah)?|untuk\\s+(?:soal|nomor))\\b' + [
  'pilih\\s+(?:(?:salah\\s+)?satu|dua|tiga|empat|lima|[2-5]|semua|seluruh|beberapa|lebih|minimal|jawaban|pilihan|huruf|opsi|pernyataan|yang|(?:B|benar|ya|sesuai)\\s+(?:jika|bila|apabila|atau))',
  '(?:beri|berikan|bubuhi)\\s+(?:tanda|centang|ceklis|silang|lingkaran|jawaban|huruf)',
  'jawab\\s+(?:(?:semua|setiap)\\s+)?(?:pertanyaan|soal|pernyataan|dengan|secara|singkat|(?:B|benar|ya|sesuai)\\s+(?:jika|bila|apabila|atau))',
  'isi\\s+(?:titik|kotak|kolom|tabel|bagian\\s+(?:yang|kosong)|kalimat\\s+(?:yang|berikut|di|rumpang)|pernyataan|jawaban|huruf|tanda|dengan)',
  'tulis\\s+(?:jawaban|huruf|angka|tanda|(?:B|benar|ya|sesuai)\\s+(?:jika|bila|apabila|atau|pada))',
  '(?:tandai|klik|coret)(?:lah)?\\s+(?:pada\\s+)?(?:semua|setiap|jawaban|pernyataan|pilihan|kotak|kolom|huruf|yang)',
  '(?:uraikan|jelaskan|selesaikan|kerjakan|hitung)(?:lah)?\\s+(?:jawaban(?:mu|nya)?|pertanyaan|soal|persoalan|operasi)',
  '(?:hubungkan|kelompokkan)(?:lah)?\\s+(?:pernyataan|kalimat|kolom|gambar|soal|setiap|kata)',
  '(?:susun|urutkan|terjemahkan|ubah)(?:lah)?\\s+(?:kata|kalimat|huruf)',
  '(?:choose|select|answer|fill|decide|match|write|circle|complete|tick|check|mark|cross|put|state|determine|rewrite|arrange|give)\\b(?=.*\\b(?:answers?|options?|questions?|blanks?|gaps?|statements?|sentences?|words?|true|false)\\b)',
].map(function (x) { return '|' + x + '\\b'; }).join('') + ')', 'i');
/** Menunjuk soal-soal di bawahnya: "… pernyataan berikut", "… titik-titik di bawah ini", "… pada jawaban yang benar". */
var RE_TUNJUK_SOAL = /\b(?:soal|pertanyaan|titik|pernyataan|kalimat|jawaban|kolom|kotak|pilihan|huruf|questions?|answers?|statements?|blanks?|sentences?)\b/i;
var RE_LEMBAGA = /\b(sekolah|sma|smk|smp|sd|mts|ma|madrasah|yayasan|lembaga|dinas|kementerian|pemerintah|universitas|bimbel|bimbingan\s+belajar|kursus|education|edukasi|akademi|institut)\b/i;
/** Nama subtes SKD, UTBK-SNBT, dan TKA yang lazim dipakai sebagai judul bagian. */
var RE_NAMA_SUBTES = /^(?:(?:sub\s*tes|tes|bagian)\s*[:.\-–]?\s*)?(?:(?:wawasan\s+kebangsaan|intelegensi?a?\s+umum|inteligensia?\s+umum|karakteristik\s+pribadi|potensi\s+(?:skolastik|akademik|kognitif)|penalaran\s+(?:umum|matematika|induktif|deduktif|kuantitatif|verbal|logis|analitis)|pengetahuan\s+(?:kuantitatif|umum|dan\s+pemahaman\s+umum)|pemahaman\s+(?:umum|bacaan(?:\s+dan\s+menulis)?)|literasi\s+(?:dalam\s+)?bahasa\s+(?:indonesia|inggris)|kemampuan\s+(?:verbal|numerik|figural|kuantitatif))\s*(?:\(\s*[A-Z]{2,5}\s*\))?|twk|tiu|tkp)$/i;
/** Nama topik tes yang juga lazim menjadi jawaban ("Antonim", "Deret", "Reading"): hanya judul bila berhuruf besar dan tepat di atas soal. */
var RE_NAMA_TOPIK_TES = /^(?:(?:sub\s*tes|tes|bagian)\s*[:.\-–]?\s*)?(?:sinonim|antonim|analogi|silogisme|(?:persamaan|lawan|padanan|hubungan)\s+kata|deret(?:\s+(?:angka|huruf|bilangan|gambar))?|berhitung|aritmati?ka(?:\s+sosial)?|soal\s+cerita|structure(?:\s+and\s+written\s+expressions?)?|(?:reading|listening)(?:\s+(?:comprehension|section))?|vocabulary|grammar|cloze(?:\s+test)?|error\s+(?:recognition|analysis))$/i;
var RE_NAMA_MAPEL = /^(?:(?:tes|materi|mata\s+pelajaran|mapel)\s*:?\s*)?(?:matematika|fisika|kimia|biologi|ekonomi|sosiologi|geografi|sejarah|antropologi|informatika|ipas?|ips|ppkn|pkn|pendidikan\s+(?:pancasila|agama(?:\s+\w+)?)|bahasa\s+(?:indonesia|inggris|arab|jawa|sunda|daerah))(?:\s+(?:dasar|wajib|peminatan|umum|tingkat\s+lanjut|saintek|soshum|ipa|ips|indonesia))?$/i;
var RE_HALAMAN = /^(?:(?:halaman|hal\.?|page)\s*\d+(?:\s*(?:dari|of|\/)\s*\d+)?|-\s*\d{1,3}\s*-)$/i;
var RE_PENUTUP = /^[\s*~\-–—=_.!o0O☺]*(selamat\s+(mengerjakan|bekerja|ujian)|semoga\s+(sukses|berhasil)|good\s+luck)[\s*~\-–—=_.!o0O☺]*$|^(?:[*~\-–—=_]\s*){3,}$/i;

/* ---------------------------------------------------------------- Bentuk soal: PG, PG kompleks, Benar/Salah, isian, esai */
/*
 * Bentuk tiap soal ditentukan di jadikanSoalImpor() dari semua petunjuk yang ada, dari yang paling pasti:
 *   1. label pada soalnya  — "[Pilihan Ganda Kompleks]", "Bentuk soal: Isian singkat", kolom Tipe di Excel
 *   2. susunan jawabannya  — kolom/tanda Benar–Salah, "A. Benar B. Salah", kotak centang ☐, titik-titik kosong
 *   3. kuncinya            — "A, C" = PG kompleks; "B, S, B" = Benar/Salah; kata/angka pendek = isian
 *   4. kalimat soalnya     — "Pilih semua jawaban yang benar", "Tentukan benar atau salah …"
 *   5. petunjuk rentang    — "Soal nomor 21–25: pilihlah lebih dari satu jawaban"
 *   6. judul bagian        — "B. ISIAN SINGKAT", "III. Jawablah pertanyaan berikut!"
 */
/** Kode bentuk bila teksnya HANYA nama bentuk soal ("B. Soal Pilihan Ganda Kompleks (Nomor 21–25)"); kalimat lain → ''. */
function namaBentukSoal(t) {
  var s = String(t || '').toLowerCase().replace(/[‐-―−]/g, '-').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 120 || /[\[(]\s*[xv√✓✔]?\s*[)\]]|[☐□◻☑☒○◯◉]/.test(s)) return '';
  var kurung = '';
  s = s.replace(/^(?:[ivx]{1,4}|[a-h])\s*[.)]\s+/, '').replace(/[(\[]([^)\]]*)[)\]]/g, function (_, x) { kurung += ' ' + x; return ' '; });
  if (/^(?:(?:bentuk|tipe|jenis)\s+)?soal\s*[:=]?\s*is(?![a-z])/.test(s) || /^(?:IS|I\.S\.?)$/.test(String(t).trim())) s = s.replace(/\bis\b/, 'isian singkat');
  s = s.replace(/^(?:(?:bentuk|tipe|jenis|model|format|butir)\s+)?soal(?:-soal)?\s*[:=]?\s*/, '')
    .replace(/[\s:,-]*(?:(?:soal\s+)?(?:nomor|no\b\.?)\s*\d{1,3}\s*(?:-|s\.?\s*[\/.]?\s*d\.?|sampai(?:\s+dengan)?|hingga|dan)?\s*\d{0,3}|\d{1,3}\s*(?:butir\s+|nomor\s+)?(?:soal|butir|nomor|poin)|(?:skor|bobot|nilai)\b.*)\s*$/, '')
    .replace(/[\s.:;-]+$/, '').replace(/^[\s:-]+/, '').replace(/\s+/g, ' ');
  if (/^(?:(?:pilihan|pernyataan|soal)\s+)?(?:benar|betul)\s*(?:atau|\/|-|dan|\s)\s*salah$|^b\s*[\/-]\s*s$|^bs$|^true\s*(?:or|\/|-|and|\s)\s*false$/.test(s)) return 'BS';
  if (/^(?:pilihan\s+(?:ber)?ganda|pg|pilihan)\s*[-_\/]?\s*(?:kompleks|majemuk|jamak)(?:\s+kompleks)?(?:\s*[-:,\/]?\s*(?:(?:model|bentuk|tipe|jenis)\s+)?(?:mcma|jamak|kategori|benar\s*(?:atau|\/|-|\s)\s*salah))*$|^(?:pgk|mcma)(?:\s*[-:\/]?\s*(?:mcma|kategori|benar\s*(?:atau|\/|-|\s)\s*salah))?$|^(?:complex|compound)\s+multiple\s+choices?$|^multiple\s+(?:answers?|responses?|choices?\s+(?:with\s+)?multiple\s+answers?)$/.test(s)) {
    return /kategori|benar\s*(?:atau|\/|-|\s)\s*salah|ya\s*(?:atau|\/|-)\s*tidak/.test(s + ' ' + kurung) ? 'BS' : 'PGK';
  }
  if (/^(?:pilihan\s+(?:ber)?ganda|pg|pilgan|multiple\s+choices?)(?:\s+(?:biasa|sederhana|tunggal|reguler|umum))?$/.test(s)) return /kompleks|majemuk|mcma|lebih dari (?:satu|1)/.test(kurung) ? 'PGK' : 'PG';
  if (/^(?:isian|mengisi|melengkapi)(?:\s*(?:\/|dan|atau)?\s*(?:singkat|pendek|melengkapi|titik[\s-]*titik|kalimat|rumpang|jawaban\s+singkat))*$|^(?:jawaban|jawab|uraian)\s+singkat$|^short\s+answers?$|^fill\s+(?:in(?:\s+the\s+(?:blanks?|gaps?))?|the\s+(?:blanks?|gaps?))$/.test(s)) return 'ISIAN';
  if (/^(?:uraian|esai|essai|esei|ess?ay)(?:\s*(?:\/|-|dan|atau)?\s*(?:uraian|esai|ess?ay|terbatas|bebas|objektif|terstruktur|panjang))*$/.test(s)) return 'ESAI';
  if (/^(?:menjodohkan|mencocokkan|penjodohan|jodohkan|matching)$/.test(s)) return 'JODOH';
  return '';
}
/** Nama bagian yang rapi: "SOAL ISIAN SINGKAT (Nomor 31–35)" → "ISIAN SINGKAT". */
function namaBagianBentuk(t) {
  return t.replace(/^[IVX]{1,4}\s*[.)]\s*/, '').replace(/^(?:(?:bentuk|tipe|jenis|model|format)\s+)?soal\s*[:=]?\s+/i, '').replace(/\s*\(\s*(?:soal|nomor|no\b|jumlah|skor|bobot|\d)[^)]*\)/ig, '')
    .replace(/[\s:,\-–—]*(?:(?:soal\s+)?(?:nomor|no\b\.?)\s*\d{1,3}\s*(?:[-–—]|s\.?\s*[\/.]?\s*d\.?|sampai(?:\s+dengan)?|hingga)\s*\d{1,3}|\d{1,3}\s*(?:butir\s+)?(?:soal|butir|nomor))\s*$/i, '').trim();
}

/** Kalimat-kalimat dalam teks (tanpa memecah angka desimal). */
function kalimatImpor(t) { return String(t || '').replace(/\n(?=[a-z]{2,}\b)/g, ' ').replace(/\b(tentukan(?:lah)?|pilih(?:lah)?|nyatakan(?:lah)?|tulis(?:lah|kan)?)\n(?=[A-Z])/gi, '$1 ').match(/(?:[^.!?\n]|\.(?=\d))+[.!?]*/g) || []; }
var RE_BANYAK = new RegExp([
  '\\bpilih(?:lah)?\\s+(?:semua|seluruh|beberapa|setiap)\\b',
  '\\b(?:klik|tandai|centang|ceklis|checklist|lingkari|silang)(?:lah)?\\s+(?:pada\\s+)?(?:semua|setiap|tiap|seluruh|lebih\\s+dari\\s+(?:satu|1))\\b',
  '\\bjawaban(?:nya)?(?:\\s+(?:yang\\s+)?(?:paling\\s+)?(?:benar|tepat|sesuai))?(?:nya)?\\s+(?:(?:bisa|dapat|boleh|mungkin|ada|adalah|terdiri\\s+(?:dari|atas)|memiliki|berjumlah)\\s+){0,2}lebih\\s+dari\\s+(?:satu|1)\\b',
  '\\blebih\\s+dari\\s+(?:satu|1)\\s+(?:jawaban|pilihan)\\b|\\bpilihan(?:nya)?\\s+(?:jawaban\\s+)?(?:(?:bisa|dapat|boleh|benar)\\s+){0,2}lebih\\s+dari\\s+(?:satu|1)\\b',
  '\\b(?:pilih|klik|tandai|tentukan|memilih)(?:lah)?\\s+(?:\\w+\\s+)?lebih\\s+dari\\s+(?:satu|1)\\b',
  '\\bsatu\\s+atau\\s+lebih\\s+(?:jawaban|pilihan|opsi|pernyataan)\\b|\\bjawaban\\b[^.!?\\n]{0,30}\\bsatu\\s+atau\\s+lebih\\b',
  '\\bpilih(?:lah)?\\s+(?:minimal\\s+|paling\\s+sedikit\\s+|sebanyak\\s+|sekurang-kurangnya\\s+)?(?:dua|tiga|empat|lima|[2-5])\\s+(?:\\([^)]{1,8}\\)\\s*)?(?:buah\\s+|di\\s*antara\\s+|dari\\s+\\w+\\s+)?(?:jawaban|pilihan|opsi|pernyataan)\\b',
  '\\b(?:dua|tiga|empat|[2-5])\\s+(?:\\([^)]{1,8}\\)\\s*)?(?:jawaban|pilihan)\\s+(?:yang\\s+)?(?:benar|tepat)\\b',
  '\\ball\\s+that\\s+apply\\b|\\b(?:select|choose|check|tick|mark|pick|circle|cross)\\s+(?:\\([^)]{1,6}\\)\\s*)?(?:the\\s+)?(?:all|two|three|four|more\\s+than\\s+one|[2-5])\\b|\\bwhich\\s+(?:two|three|four)\\b|\\bmore\\s+than\\s+one\\s+(?:correct\\s+)?(?:answer|option|choice)',
].join('|'), 'i');
var RE_CENTANG_JAWABAN = /\bcentang(?:lah|kan)?\s+(?:pada\s+|di\s+)?(?:jawaban|pilihan|pernyataan|kotak|opsi)\b|\btanda\s*(?:centang|cek|ceklis|checklist|\(?\s*[√✓✔]\s*\)?)[^.!?\n]{0,70}\b(?:jawaban|pilihan|pernyataan|kotak|opsi)\b/i;
/** Meminta lebih dari satu jawaban? "Pilih semua …", "Jawaban benar lebih dari satu", "Pilihlah dua jawaban", "select all that apply". */
function mintaBanyakJawaban(t) {
  return kalimatImpor(t).some(function (k) {
    if (/\b(?:dianggap|dinyatakan|dilarang|jangan|tidak\s+(?:boleh|diperbolehkan|diperkenankan|dinilai))\b/i.test(k)) return false;
    if (RE_BANYAK.test(k)) return true;
    return RE_CENTANG_JAWABAN.test(k) && !/\bsatu\s+(?:jawaban|huruf|pilihan|opsi)\b|\bhuruf\s+a\b|\bkolom\b/i.test(k);
  });
}
/** Tegas meminta satu jawaban saja? */
function mintaSatuJawaban(t) {
  var s = String(t || '').replace(/lebih\s+dari\s+(?:satu|1)|satu\s+atau\s+lebih/ig, '#');
  return /\bpilih(?:lah)?\s+(?:salah\s+)?satu\b|\b(?:hanya\s+)?(?:ada\s+)?satu\s+jawaban\s+(?:yang\s+)?(?:paling\s+)?(?:benar|tepat)\b|\b(?:choose|select|pick)\s+(?:only\s+)?(?:one|the\s+(?:best|correct))\b/i.test(s);
}

/** "sesuai", "Tidak Sesuai", "TIDAK SESUAI" → "Sesuai", "Tidak sesuai", "Tidak sesuai". */
function rapikanLabelBs(t) {
  t = String(t || '').replace(/\s+/g, ' ').replace(/^[\s([]+|[\s)\].:]+$/g, '').toLowerCase().trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/**
 * Dua kata yang berpasangan sebagai pilihan sebuah pernyataan: {balik: urutannya terbalik, label: null = Benar/Salah biasa,
 * atau ["Ya", "Tidak"], ["Sesuai", "Tidak sesuai"], ["Fakta", "Opini"], …}. Bukan pasangan → null.
 */
function pasanganBs(a, b) {
  var rapi = function (x) { return String(x || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim(); };
  var asli = [a, b];
  a = rapi(a);
  b = rapi(b);
  if (!a || !b || a === b) return null;
  var biasa = function (x, y) {
    return (/^(?:benar|betul|true|right|correct)$/.test(x) && /^(?:salah|keliru|false|wrong|incorrect|tidak benar|tidak betul)$/.test(y)) || (x === 'b' && y === 's') || (x === 't' && y === 'f');
  };
  if (biasa(a, b)) return { balik: false, label: null };
  if (biasa(b, a)) return { balik: true, label: null };
  var lawan = function (x, y) {
    return (x.length > 2 && /^(?:tidak|bukan|non|kurang|tak)$/.test(y.split(' ')[0]) && y.split(' ').slice(1).join(' ') === x) || (/^(?:ya|iya|sesuai|setuju|tepat|mungkin|termasuk)$/.test(x) && /^(?:tidak|bukan)$/.test(y)) ||
      (x === 'yes' && y === 'no') || (x === 'fakta' && y === 'opini') || (x === 'mungkin' && y === 'mustahil');
  };
  if (lawan(a, b)) return { balik: false, label: asli.map(rapikanLabelBs) };
  if (lawan(b, a)) return { balik: true, label: asli.map(rapikanLabelBs).reverse() };
  return null;
}
/** Nama bentuk yang ditulis dengan pasangan pilihannya: "Ya/Tidak", "FAKTA ATAU OPINI" → ["Ya", "Tidak"]; selain itu null. */
function labelDariNama(t) {
  var m = /^\s*(?:(?:soal|bentuk|tipe|pilihan)\s+){0,2}([a-z]{2,14})\s*(?:\/|\||[-–—]|\batau\b)\s*([a-z]{2,14}(?:\s+[a-z]{2,14})?)\s*[.:]?\s*$/i.exec(String(t || '').slice(0, 80));
  var p = m && pasanganBs(m[1], m[2]);
  return p && !p.balik ? p.label : null;
}
/** "Tulislah Ya jika pernyataan sesuai dan Tidak jika tidak sesuai!" */
var RE_JIKA_BS = /\b(ya|sesuai|setuju|tepat|fakta)["'”’)]?\s+(?:jika|bila|apabila|kalau|untuk)\b[^.!?\n]{3,120}?\b(tidak(?:\s+(?:sesuai|setuju|tepat))?|opini)["'”’)]?\s+(?:jika|bila|apabila|kalau|untuk)\b/i;
var RE_PASANGAN_KALIMAT = /\b(?:benar|betul|true)\b\s*(?:\([^)]{1,6}\)\s*)?(?:atau|ataukah|or|dan|and|\/|-|–)\s*(?:(?:mana(?:kah)?\s+)?yang\s+)?(?:salah|keliru|false|tidak\s+(?:benar|tepat|betul))\b|\b(iya|ya|yes)\s*(?:atau|or|\/|-|–)\s*(tidak|bukan|no)\b|\b([a-z]{4,14})\s*(?:atau|ataukah|\/|-|–)\s*((?:tidak|bukan|kurang)\s+\3)\b|\b(sesuai|setuju|tepat|mungkin)\s*(?:atau|\/)\s*(tidak|mustahil)\b|\b(fakta)\s*(?:atau|\/|-|–|dan)\s*(opini)\b/i;
var RE_HURUF_BS = /(?:^|[^A-Za-z])B(?![A-Za-z])[^.!?\n]{0,50}\b(?:[Bb]enar|BENAR|[Bb]etul|BETUL)\b[^!?\n]{0,70}[^A-Za-z]S(?![A-Za-z])[^.!?\n]{0,50}\b(?:[Ss]alah|SALAH)\b|\b(?:[Bb]enar|BENAR|[Bb]etul|BETUL)\b[^.!?\n]{0,30}[^A-Za-z]B(?![A-Za-z])[^!?\n]{0,70}\b(?:[Ss]alah|SALAH)\b[^.!?\n]{0,30}[^A-Za-z]S(?![A-Za-z])/;
var RE_PERINTAH_BS = /^\s*(?:[(\[]?(?:\d{1,3}|[A-Za-z]|[ivxIVX]{1,4})[.)\]]\s*)?(?:(?:petunjuk|instruksi|perintah|soal|catatan)\b[^:]{0,40}:\s*)?(?:(?:untuk|pada|berdasarkan|menurut|sesuai\s+dengan|dari|dengan|setelah)\b[^,.!?]{0,120},\s*)?(?:tentukan|nyatakan|pilih|klik|beri|berikan|bubuhkan|tulis|tuliskan|isi|jawab|centang|lingkari|silang|tandai|cocokkan|putuskan|identifikasi|periksa|apakah|are|is|decide|state|write|mark|choose|circle|determine|tick|put|check)(?:lah|kanlah)?\b/i;
/** "Write T if the statement is true and F if it is false" */
var RE_HURUF_TF = /(?:^|[^A-Za-z])T(?![A-Za-z])[^.!?\n]{0,50}\b(?:[Tt]rue|TRUE|[Cc]orrect)\b[^!?\n]{0,70}[^A-Za-z]F(?![A-Za-z])[^.!?\n]{0,50}\b(?:[Ff]alse|FALSE|[Ii]ncorrect|[Ww]rong)\b|\b(?:[Tt]rue|TRUE)\b[^.!?\n]{0,30}[^A-Za-z]T(?![A-Za-z])[^!?\n]{0,70}\b(?:[Ff]alse|FALSE)\b[^.!?\n]{0,30}[^A-Za-z]F(?![A-Za-z])/;
/** "Pernyataan berikut benar atau salah?", "Kalimat di bawah ini termasuk fakta atau opini?", "Manakah yang benar dan mana yang salah?", "Benar atau salah?" */
var RE_TANYA_BS = /^\s*(?:(?:semua|setiap|tiap|masing-masing|beberapa)\s+)?(?:pernyataan|kalimat|ungkapan|simpulan|kesimpulan|informasi)(?:-\w+)?\s+(?:berikut|di\s*bawah)\b[^.!?\n]*\?\s*$|^\s*mana(?:kah)?\b[^.!?\n]*\b(?:benar|sesuai|tepat)\b[^.!?\n]*\bmana(?:kah)?\s+yang\s+(?:salah|keliru|tidak)\b|^\s*(?:benar|betul|ya|sesuai|setuju|tepat|fakta)\s*(?:atau|ataukah|\/)\s*(?:salah|tidak(?:\s+\w+)?|opini)\s*\?\s*$/i;
/** Kalimat yang meminta siswa menetapkan benar atau salah: "Tentukan benar atau salah …", "Tulislah B jika benar dan S jika salah". */
function mintaBenarSalah(t) {
  return kalimatImpor(t).some(function (k) { return RE_HURUF_BS.test(k) || RE_HURUF_TF.test(k) || (RE_PASANGAN_KALIMAT.test(k) && (RE_PERINTAH_BS.test(k) || RE_TANYA_BS.test(k))) || (RE_PERINTAH_BS.test(k) && RE_JIKA_BS.test(k)); });
}
/** Label selain Benar/Salah yang diminta kalimatnya: "Tentukan sesuai atau tidak sesuai" → ["Sesuai", "Tidak sesuai"]. */
function labelBsDariTeks(t) {
  var label = null;
  kalimatImpor(t).some(function (k) {
    var j = RE_PERINTAH_BS.test(k) && RE_JIKA_BS.exec(k);
    if (j) { label = [rapikanLabelBs(j[1]), rapikanLabelBs(/^tidak$/i.test(j[2]) && !/^ya$/i.test(j[1]) ? 'tidak ' + j[1] : j[2])]; return true; }
    var m = (RE_PERINTAH_BS.test(k) || RE_TANYA_BS.test(k)) && RE_PASANGAN_KALIMAT.exec(k);
    var a = m && (m[1] || m[3] || m[5] || m[7]);
    if (a) label = [a, m[5] && /^tidak$/i.test(m[6]) ? 'tidak ' + a : m[2] || m[4] || m[6] || m[8]].map(function (x) { return rapikanLabelBs(x.toLowerCase()); });
    return !!m;
  });
  return label;
}
/** Bentuk soal menurut judul bagian atau kalimat petunjuk; '' bila tidak disebut atau menyebut lebih dari satu bentuk. */
function bentukDariPetunjuk(t) {
  t = String(t || '');
  var nama = namaBentukSoal(t) || (labelDariNama(t) ? 'BS' : '');
  if (nama) return nama;
  var pgk = /pilihan\s+(?:ber)?ganda\s*[-\/]?\s*(?:kompleks|majemuk|jamak)|\bpg\s*[-_\/]?\s*kompleks\b|\bpgk\b|\bmcma\b|pilihan\s+majemuk|multiple\s+answers?/i.test(t);
  var pg = /pilihan\s+(?:ber)?ganda\b(?!\s*[-\/]?\s*(?:kompleks|majemuk|jamak))|\bpg\b(?!\s*[-_\/]?\s*kompleks)|\bpilgan\b|multiple\s+choice(?!\s+multiple)/i.test(t);
  var isian = /\bisian\b|\bisilah\b(?![^.!?\n]*\b(?:B\b.*\bS\b|benar\b.*\bsalah\b))|\bisi\s+(?:kotak|kolom|bagian|kalimat|dengan\s+(?:kata|jawaban|angka|bilangan))\b(?![^.!?\n]*\b(?:B\b.*\bS\b|benar\b.*\bsalah\b))|titik[\s-]*titik|\bmelengkapi\b|\blengkapi(?:lah)?\b|\bjawaban\s+singkat\b|\bshort\s+answers?\b|\bfill\s+(?:in|the)\b|\bcomplete\s+(?:the|these|each)\b[^.!?\n]{0,60}\b(?:sentences?|statements?|blanks?|gaps?|words?|paragraph|dialogues?|text|table)\b/i.test(t);
  var esai = /\buraian\b|\besai\b|\bess?ay\b|\buraikan\b|\bjelaskan\b|\bexplain\b|\bdescribe\b/i.test(t);
  var bs = mintaBenarSalah(t) || /\bbenar\s*(?:\/|-|–|atau)\s*salah\b|\btrue\s*(?:\/|or)\s*false\b|\bB\s*[\/–-]\s*S\b/.test(t) || /\bkategori\b[^.!?\n]{0,30}(?:benar|ya|sesuai)/i.test(t);
  if ((pg && pgk) || (isian && esai) || ((pg || pgk) && (isian || esai)) || (bs && (pg || isian || esai) && !pgk)) return '';
  if (bs) return 'BS';
  if (pgk || mintaBanyakJawaban(t)) return 'PGK';
  if (isian) return 'ISIAN';
  if (/\bjodohkan|\bmenjodohkan|\bpasangkan(?:lah)?\b|^\W*match\b/i.test(t)) return 'JODOH';
  if (pg || /\b(?:pilih|pilihlah|memilih|silang|silanglah|menyilang|lingkari|lingkarilah|melingkari)\b|\bhuruf\s+a\b|\b(?:choose|choosing|circle|select|cross|mark|pick)\b[^.!?\n]{0,40}\b(?:answers?|options?|letters?|alternatives?|words?)\b/i.test(t)) return 'PG';
  if (/\bjawab(?:lah|an)?\b[^.!?\n]{0,60}\bsingkat\b/i.test(t)) return /\bjelas\b/i.test(t) ? 'ESAI' : 'ISIAN';
  if (/\banswer\b[^.!?\n]{0,40}\b(?:briefly|shortly|in\s+(?:one|a\s+single)\s+word)\b/i.test(t)) return 'ISIAN';
  if (esai || /\bjawablah\b|\bjawab\s+(?:semua\s+)?(?:pertanyaan|soal)|\banswer\s+(?:all\s+)?(?:the|these)\b[^.!?\n]{0,40}\bquestions?\b/i.test(t)) return 'ESAI';
  return '';
}
function namaBagianDariPetunjuk(t, cadangan) {
  return { BS: 'Benar/Salah', PGK: 'Pilihan Ganda Kompleks', PG: 'Pilihan Ganda', ISIAN: 'Isian', ESAI: 'Uraian', JODOH: 'Menjodohkan' }[bentukDariPetunjuk(t)] || cadangan;
}
/** Petunjuk untuk beberapa nomor: "Soal nomor 21–25 pilihan ganda kompleks", "Untuk soal 5–6, isilah …" → {a, z, bentuk, judul, wacana}. */
function rentangBentuk(t) {
  var m = t.length <= 300 && RE_RENTANG_SOAL.exec(t);
  if (!m) return null;
  var a = +m[1];
  var z = +m[2];
  var sisa = t.replace(m[0], ' ').replace(/^[\s:.,()\-–—]+|[\s(]+$/g, '');
  var bentuk = bentukDariPetunjuk(sisa) || bentukDariPetunjuk(sisa.replace(/^(?:untuk|pada)\b\s*,?\s*/i, ''));
  if (!bentuk || z <= a || z - a > 100) return null;
  return { a: a, z: z, bentuk: bentuk, judul: namaBentukSoal(sisa) ? sisa : '', wacana: /bacaan|\bteks\b|wacana|bacalah|cermati|simak|gambar|tabel|grafik|informasi|cerita|puisi|kutipan|paragraf|\bperhatikan\b/i.test(t) };
}
/** "Soal nomor 1–20 pilihan ganda, nomor 21–25 isian singkat, dan nomor 26 uraian" → [{a, z, bentuk}, …]; kurang dari dua → []. */
function daftarRentangBentuk(t) {
  var re = /(?:\bsoal\s+)?\b(?:nomor|no\b\.?)\s*(\d{1,3})(?:\s*(?:[-–—]|s\.?\s*[\/.]?\s*d\.?|sampai(?:\s+dengan)?|hingga)\s*(\d{1,3}))?/gi;
  var pos = [];
  for (var m = t.length <= 500 && re.exec(t); m; m = re.exec(t)) pos.push({ a: +m[1], z: +(m[2] || m[1]), i: m.index, akhir: m.index + m[0].length });
  if (pos.length < 2 || pos.some(function (x, j) { return x.z < x.a || (j && x.a <= pos[j - 1].z); })) return [];
  var rapi = function (x) { return x.replace(/^[\s:,.;()\-–—]*(?:(?:adalah|berupa|berbentuk|merupakan|ialah|yaitu)\s+)?|[\s:,.;()\-–—]*(?:\bdan)?[\s:,.;()\-–—]*$/gi, ''); };
  // Bentuknya disebut sesudah nomornya, atau sebelumnya ("Pilihan ganda nomor 1–20, isian nomor 21–25").
  return [pos.map(function (x, j) { return t.slice(x.akhir, j + 1 < pos.length ? pos[j + 1].i : t.length); }), pos.map(function (x, j) { return t.slice(j ? pos[j - 1].akhir : 0, x.i); })].map(function (isi) {
    return pos.map(function (x, j) { return { a: x.a, z: x.z, bentuk: bentukDariPetunjuk(rapi(isi[j])) }; });
  }).filter(function (d) { return d.every(function (x) { return x.bentuk; }); })[0] || [];
}
/** Gabungan judul bagian dan petunjuk di bawahnya: petunjuk hanya memperjelas ("PILIHAN GANDA" + "jawaban benar lebih dari satu"). */
function gabungBentuk(lama, baru) {
  if (!lama || (lama === 'PG' && (baru === 'PGK' || baru === 'BS')) || (lama === 'PGK' && baru === 'BS')) return baru || lama;
  return lama;
}
/** Label bentuk di awal soal: "[Pilihan Ganda Kompleks] …", "Isian singkat: …", "Bentuk soal: PG" → {bentuk, sisa}. */
function labelBentukDepan(t) {
  var m = RE_LABEL_TIPE.exec(t);
  var x;
  var label;
  if (m && (label = labelDariNama(m[3]))) return { bentuk: 'BS', sisa: '', label: label };
  if ((m = /^[(\[]\s*([^)\]]{4,40}?)\s*[)\]]\s*[:.\-–]?\s*/.exec(t)) && (label = labelDariNama(m[1]))) return { bentuk: 'BS', sisa: t.slice(m[0].length), label: label };
  m = RE_LABEL_TIPE.exec(t);
  if (m && (x = m[2] || /^(?:tipe|jenis)$/i.test(m[1]) ? namaBentukSoal(m[3]) || (m[3].length <= 40 ? tipeDariTeks(m[3]) : '') : namaBentukSoal(m[3]))) return { bentuk: x, sisa: '' };
  if ((m = /^[(\[]\s*([^)\]]{2,60}?)\s*[)\]]\s*[:.\-–]?\s*/.exec(t)) && (x = namaBentukSoal(m[1]))) return { bentuk: x, sisa: t.slice(m[0].length) };
  if ((m = /^([^:–—]{2,45}?)\s*(?::|\s[–—-]\s)\s*/.exec(t)) && (x = namaBentukSoal(m[1])) && !/^b\s*[\/–-]\s*s$/i.test(m[1])) return { bentuk: x, sisa: t.slice(m[0].length) };
  return (x = namaBentukSoal(t)) ? { bentuk: x, sisa: '' } : null;
}

/* Tanda Benar/Salah pada sebuah pernyataan */
var TANDA_KOTAK = '(?:[☐☑☒✅□◻◽⬜▢❏❐❑❒■○◯⚪◉⦿●]|[(\\[]\\s*[xXvV√✓✔]?\\s*[)\\]])';
var KATA_YA = '(benar|betul|true|ya|yes|sesuai|setuju|tepat|mungkin|fakta|b|t)';
var KATA_TIDAK = '(salah|false|tidak(?:\\s+(?:sesuai|setuju|tepat|benar|mungkin))?|no|opini|s|f)';
var RE_EKOR_KURUNG = new RegExp('^([\\s\\S]*?\\S)\\s*[(\\[]\\s*' + KATA_YA + '\\s*(?:[\\/|,–-]|atau|or)\\s*' + KATA_TIDAK + '\\s*[)\\]]\\s*[.…]*$', 'i');
var RE_EKOR_GARIS = new RegExp('^([\\s\\S]*?\\S)\\s+' + KATA_YA + '\\s*[\\/|–-]\\s*' + KATA_TIDAK + '\\s*[.…]*$', 'i');
var RE_EKOR_KOTAK = new RegExp('^([\\s\\S]*?\\S)\\s*(' + TANDA_KOTAK + ')\\s*' + KATA_YA + '\\s*(' + TANDA_KOTAK + ')\\s*' + KATA_TIDAK + '\\s*$', 'i');
var RE_EKOR_KOTAK2 = new RegExp('^([\\s\\S]*?\\S)\\s+' + KATA_YA + '\\s*(' + TANDA_KOTAK + ')\\s*' + KATA_TIDAK + '\\s*(' + TANDA_KOTAK + ')\\s*$', 'i');
var RE_EKOR_LAJUR = new RegExp('^([\\s\\S]*?\\S)(?:\\t\\s*|\\s{2,})' + KATA_YA + '(?:\\t\\s*|\\s{2,})' + KATA_TIDAK + '\\s*$', 'i');
var RE_KEPALA_BS = new RegExp('^[(\\[]?\\s*' + KATA_YA + '\\s*[\\/|–-]\\s*' + KATA_TIDAK + '\\s*[)\\]]?\\s*[:.]?\\s+(?![=<>+×])(\\S[\\s\\S]{5,})$', 'i');
var RE_NILAI_BS = /^([\s\S]*?\S)\s*(?:\[\s*(B|S|T|F|Y|O|TS|TT|\?|(?:Tidak\s+)?(?:Benar|Betul|Sesuai|Setuju|Tepat|Mungkin)|Salah|Keliru|True|False|Ya|Iya|Yes|No|Tidak|Mustahil|Fakta|Opini)\s*\]|\(\s*((?:Tidak\s+)?Benar|Salah|True|False)\s*\))\s*$/i;
var POLA_KATA_BS = '(?:tidak\\s+(?:benar|betul|sesuai|setuju|tepat|mungkin)|benar|betul|salah|keliru|true|false|sesuai|setuju|tepat|mungkin|mustahil|fakta|opini|iya|ya|yes|no|tidak)';
/** Kunci di ujung pernyataan tanpa kurung siku: "Paus adalah mamalia : B", "… → Salah", "… (S)", "Paus adalah mamalia. Benar". */
var RE_UJUNG_BS = new RegExp('^([\\s\\S]*?\\S)\\s*(?:(?::|→|➔|⇒|[-=]>|\\s[-–—]\\s)\\s*(' + POLA_KATA_BS + '|ts|[bstfy])|=\\s*(' + POLA_KATA_BS + ')|\\(\\s*(' + POLA_KATA_BS + '|ts|[bstfy])\\s*\\))\\s*\\.?$', 'i');
var RE_UJUNG_KALIMAT_BS = new RegExp('^([\\s\\S]*?\\S[.!?])\\s+(' + POLA_KATA_BS + ')\\s*\\.?$', 'i');
/** Berlaku hanya bila semua pernyataannya bertanda → [{teks, tanda}]; selain itu null. */
function tandaUjungBs(daftar) {
  var hasil = daftar.map(function (t) {
    var m = RE_UJUNG_BS.exec(t) || RE_UJUNG_KALIMAT_BS.exec(t);
    if (!m || (daftar.length === 1 && !/[.!?…]\s*$/.test(m[1]))) return null;
    return { teks: m[1].trim(), tanda: (m[2] || m[3] || m[4]).toUpperCase().replace(/\s+/g, ' ') };
  });
  return daftar.length && hasil.every(Boolean) ? hasil : null;
}
/** Pasangan label dari kata-kata kuncinya: YA, TIDAK → ["Ya", "Tidak"]; S, TS → ["Sesuai", "Tidak sesuai"]; Benar/Salah biasa → null. */
var LABEL_KATA_BS = [[/SESUAI|^TS$/, 'Sesuai', 'Tidak sesuai'], [/SETUJU/, 'Setuju', 'Tidak setuju'], [/TEPAT|^TT$/, 'Tepat', 'Tidak tepat'], [/FAKTA|OPINI|^O$/, 'Fakta', 'Opini'], [/MUSTAHIL/, 'Mungkin', 'Mustahil'], [/MUNGKIN/, 'Mungkin', 'Tidak mungkin'], [/^(?:YES|NO)$/, 'Yes', 'No'], [/^(?:YA|IYA|Y|TIDAK)$/, 'Ya', 'Tidak']];
function labelDariKata(kata) {
  if (kata.some(function (k) { return /BENAR|BETUL|^(?:SALAH|KELIRU|TRUE|FALSE|B)$/.test(k); })) return null;
  var x = LABEL_KATA_BS.filter(function (l) { return kata.some(function (k) { return l[0].test(k); }); })[0];
  return x ? x.slice(1) : null;
}
/**
 * Kata-kata pada kunci yang seluruhnya nilai pernyataan: "Ya, Tidak, Ya" atau "1. Sesuai 2. Tidak sesuai" → ["YA", "TIDAK", "YA"].
 * Singkatan (Y/T, S/TS, F/O) hanya bila soalnya menyebut pilihannya. Ada isi lain → [].
 */
function kataKunciBs(kt, tanya) {
  var kata = [];
  var sisa = String(kt || '').replace(new RegExp('(^|[^A-Za-z])' + POLA_KATA_BS.replace('(?:', '(') + '(?![A-Za-z])', 'gi'), function (_, d, k) { kata.push(k.toUpperCase().replace(/\s+/g, ' ')); return d; });
  sisa = sisa.replace(/(^|[^A-Za-z0-9])(?:[A-Ja-j]|\d{1,2})\s*[:=.)\-–]/g, '$1').replace(/\b(?:pernyataan|nomor)\b/gi, '');
  if (!kata.length && tanya) {
    var huruf = sisa.match(/[A-Za-z]+/g) || [];
    var kunci = huruf.join(' ');
    if ((/^(?:[YT] ?)+$/.test(kunci) && /Y/.test(kunci) && /\b(?:ya|tidak|apakah)\b/i.test(tanya)) || (/^(?:T?S ?)+$/.test(kunci) && /T/.test(kunci) && /\b(?:sesuai|setuju|sikap)\b/i.test(tanya)) ||
      (/^(?:[FO] ?)+$/.test(kunci) && /\b(?:fakta|opini)\b/i.test(tanya))) { kata = huruf; sisa = sisa.replace(/[A-Za-z]+/g, ''); }
  }
  return sisa.replace(/[\s,;.\-–|\/()]+/g, '') ? [] : kata;
}
/** Pernyataan dengan tanda benar/salah di ujung atau di depannya → {teks, nilai: true/false/null, label, tanda: kata kuncinya}; tanpa tanda → null. */
function tandaBsDalam(t) {
  var m;
  var p;
  var sah = function (a, b) { return a.length > 1 || a !== a.toLowerCase() ? pasanganBs(a, b) : null; };
  var isi = function (x) { return /[☑☒✅■◉⦿●xXvV√✓✔]/.test(x); };
  var nilai = function (a, b) { return isi(a) === isi(b) ? null : isi(a); };
  if ((m = RE_NILAI_BS.exec(t))) {
    var v = (m[2] || m[3]).toUpperCase().replace(/\s+/g, ' ');
    p = labelDariKata([v]);
    return { teks: m[1].trim(), nilai: v === '?' ? null : (bsDariKunci(v, 1, p) || [null])[0], label: p, tanda: v === '?' ? '' : v };
  }
  if ((m = RE_EKOR_KURUNG.exec(t)) && (p = sah(m[2], m[3]))) return { teks: m[1].trim(), nilai: null, label: p.label };
  if ((m = RE_EKOR_KOTAK.exec(t)) && (p = sah(m[3], m[5]))) return { teks: m[1].trim(), nilai: nilai(m[2], m[4]), label: p.label };
  if ((m = RE_EKOR_KOTAK2.exec(t)) && (p = sah(m[2], m[4]))) return { teks: m[1].trim(), nilai: nilai(m[3], m[5]), label: p.label };
  if ((m = RE_EKOR_GARIS.exec(t)) && (p = sah(m[2], m[3]))) return { teks: m[1].trim(), nilai: null, label: p.label };
  if ((m = RE_EKOR_LAJUR.exec(t)) && (p = sah(m[2], m[3]))) return { teks: m[1].trim(), nilai: null, label: p.label };
  if ((m = RE_KEPALA_BS.exec(t)) && (p = sah(m[1], m[2]))) return { teks: m[3].trim(), nilai: null, label: p.label };
  return null;
}
/** Kalimat perintah bukan pernyataan yang dinilai benar/salahnya. */
var RE_PERINTAH = /^(?:tentukan|nyatakan|pilihlah|pilih|klik|berilah|berikan|tuliskan|tulislah|isilah|centanglah|lingkarilah|silanglah|jawablah|perhatikan|bacalah|cermati|cermatilah|simaklah|amati|amatilah|jelaskan|sebutkan|uraikan|bandingkan|analisislah|tandai|tandailah|lengkapi|lengkapilah|apakah\s+(?:pernyataan|kalimat)|manakah)\b/i;
/** Butir pernyataan bertanda: "- 2 + 2 = 4 [B]", "a. Paus bernapas dengan paru-paru (B/S)", "Ikan bertelur. [ ] Benar [ ] Salah". */
function cocokBsSoal(t) {
  var m = RE_BUTIR_DAFTAR.exec(t);
  var p = tandaBsDalam(m ? t.slice(m[0].length) : t);
  return p && p.teks && (m || !RE_PERINTAH.test(p.teks)) ? p : null;
}
/** Satu pernyataan langsung setelah nomor soal: "1. Paus adalah ikan. (B/S)", boleh didahului kalimat perintahnya. */
function pernyataanTunggal(t) {
  var p = tandaBsDalam(t);
  if (!p || p.teks.length < 5) return null;
  p.tanya = '';
  if (RE_PERINTAH.test(p.teks)) {
    var k = kalimatImpor(p.teks);
    if (k.length < 2) return null;
    p.tanya = k[0].trim();
    p.teks = p.teks.slice(p.teks.indexOf(k[0]) + k[0].length).trim();
    if (!p.teks || RE_PERINTAH.test(p.teks)) return null;
  }
  return p;
}
/** Huruf atau kata yang ditebalkan, diwarnai, disorot, atau digarisbawahi pada "(B – S)" adalah kuncinya → true/false; tidak ada → null. */
function nilaiFormatBs(t, mk) {
  if (!mk) return null;
  var kecil = t.toLowerCase();
  var m = RE_EKOR_KURUNG.exec(t) || RE_EKOR_GARIS.exec(t) || RE_EKOR_LAJUR.exec(t);
  var a = -1;
  var b = -1;
  if (m) { m = [m[2], m[3]]; b = kecil.lastIndexOf(m[1].toLowerCase()); a = kecil.lastIndexOf(m[0].toLowerCase(), b - 1); }
  else if ((m = RE_KEPALA_BS.exec(t))) { m = [m[1], m[2]]; a = kecil.indexOf(m[0].toLowerCase()); b = kecil.indexOf(m[1].toLowerCase(), a + m[0].length); }
  if (a < 0 || b < 0) return null;
  var x = tandaFormatImpor(m[0], mk.slice(a, a + m[0].length));
  var y = tandaFormatImpor(m[1], mk.slice(b, b + m[1].length));
  var u = [2, 8, 1, 4].filter(function (bit) { return (x & bit) !== (y & bit); })[0];
  return u ? !!(x & u) : null;
}
/** Baris yang isinya hanya dua pilihan sebuah pernyataan: "Benar / Salah", "( B – S )", "Ya atau Tidak" → {label, nilai}; selain itu null. */
function barisPasangan(t, mk) {
  if (t.length > 60 || new RegExp(TANDA_KOTAK).test(t)) return null;
  var p = tandaBsDalam('x   ' + t.replace(/\s+atau\s+/i, '/'));
  return p && p.teks === 'x' && !p.tanda ? { label: p.label, nilai: nilaiFormatBs('x   ' + t, mk && [0, 0, 0, 0].concat(mk)) } : null;
}
/** Buang tempat menulis B/S ("(.....)", "( )", "____") di awal/akhir pernyataan; "( S ) …" sekaligus memberi nilainya. */
function buangTempatBs(t) {
  var p = tandaBsDalam(t);
  if (p) return p;
  var nilai = null;
  t = t.replace(/^[(\[]\s*([BS])\s*[)\]]\s*(?=\S)/, function (_, h) { nilai = h === 'B'; return ''; })
    .replace(/^(?:[(\[][\s.…_]*[)\]]|(?:[.…_]\s?){2,}|[☐□◻○])\s*(?=\S)/, '')
    .replace(/\s*(?:[(\[][\s.…_]*[)\]]|(?:[.…_]\s?){4,}|…+|(?:[☐□◻○]\s*){1,2})\s*$/, '');
  return { teks: t.trim(), nilai: nilai, label: null };
}

/* Kotak centang dan bulatan sebagai penanda pilihan */
/** "☐ Memiliki membran sel", "[x] 4", "( ) Paris" → {awal: letak isinya, isi: sudah ditandai, bulat, lemah: belum tentu pilihan}. */
function cocokKotakSoal(t) {
  var m = /^([☐□◻◽⬜▢❏❐❑❒☑☒✅■✓✔√○◯⚪◉⦿●])\s*(?=[^\s+\-−–×÷:=<>*\/^.,;)\]])/.exec(t);
  if (m) return { awal: m[0].length, isi: /[☑☒✅■✓✔√◉⦿●]/.test(m[1]), bulat: /[○◯⚪◉⦿●]/.test(m[1]), lemah: /[■✓✔√●]/.test(m[1]) };
  if ((m = /^\[\s*([xXvV√✓✔*]?)\s*\]\s+(?=\S)/.exec(t)) || (m = /^\[\s*([√✓✔]?)\s*\](?=[A-Za-z0-9⟦$])/.exec(t))) return { awal: m[0].length, isi: !!m[1], bulat: false, lemah: false };
  if ((m = /^\(\s*([xXvV√✓✔]?)\s*\)\s+(?=\S)/.exec(t))) return { awal: m[0].length, isi: !!m[1], bulat: true, lemah: !!m[1] };
  return null;
}
/** Butir daftar biasa yang mungkin sebenarnya pilihan jawaban: "• Paris", "- Roma". */
/** Keterangan kunci di ujung pilihan: "Tokyo (benar)", "Tokyo [kunci]", "Tokyo (jawaban yang benar)", "Tokyo ← jawaban". */
var RE_CATATAN_KUNCI = /\s*(?:[(\[]\s*(?:(?:kunci(?:\s+jawaban)?|jawaban)(?:nya)?(?:\s+(?:yang\s+)?(?:benar|tepat))?|(?:yang\s+)?benar|correct(?:\s+answer)?)\s*[)\]]|(?:<[-=–—]+|←|⇐|⬅)\s*(?:\(?\s*(?:kunci|jawaban|benar)[^()\[\]]{0,20}\)?)?)\s*$/i;
var RE_TANDA_BUTIR = /^([•●▪◦‣➢❖➔♦*\-–])\s+(?=[^\s\-–.])/;
/**
 * Pilihan jawaban yang ditulis sebagai butir daftar ("• Paris • Roma • Berlin"): butirnya di akhir soal dan kalimat di atasnya rumpang,
 * bertanya "manakah …", atau menyuruh memilih. Butir di bawah "Jelaskan istilah berikut!" tetap bahan soal.
 */
function butirPilihanSoal(butir, baris, x) {
  var n = butir.length;
  var a = n ? butir[0].i : 0;
  if (n < 2 || n > 8 || !a || !butir.every(function (y, k) { return y.i === a + k && y.tanda === butir[0].tanda; }) || a + n !== baris.length) return false;
  var akhir = tanpaGambar(baris[a - 1]);
  if (/^[(\[]?[A-Ha-h][)\].]?(?:\s*(?:,|dan|&)\s*[(\[]?[A-Ha-h][)\].]?)*$/.test(x.kt) && hurufDariKunci(x.kt, n, butir.map(function (y) { return y.o; })).length) return true;
  if (x.minta === 'PG' || x.minta === 'PGK') return true;
  if (x.minta || x.bagian === 'ESAI' || x.bagian === 'ISIAN' || RE_ESAI_KUAT.test(x.tanya)) return false;
  if (x.banyak || x.bagian === 'PG' || x.bagian === 'PGK' || butir.some(function (y) { return y.o.benar; })) return true;
  if (n < 3) return false;
  if (/(?:\.{3,}|…|_{3,})\s*[.:]?$/.test(akhir)) return true;
  return /\?$/.test(akhir) && (/\b(?:manakah|yang\s+mana(?:kah)?|mana\s+yang|kecuali|which)\b/i.test(akhir) || !/\b(?:berikut|di\s*bawah|ini|tersebut|following|below|these)\b/i.test(akhir));
}
/** Beberapa kotak dalam satu baris: "☐ Merkurius   ☐ Venus   ☐ Jupiter" → [{pos, awal}] (kosong bila kurang dari dua). */
function kotakSebaris(t) {
  var re = /(^|\s)(?:[☐□◻◽⬜▢❏❐❑❒☑☒✅○◯⚪◉⦿]|\[\s*[xXvV√✓✔]?\s*\]|\(\s*[xXvV√✓✔]?\s*\))(?=\s*[^\s+\-−–×÷:=<>*\/^.,;)\]])/g;
  var out = [];
  var m;
  while ((m = re.exec(t))) out.push(m.index + m[1].length);
  return out.length >= 2 ? out : [];
}

/** Google Formulir: (1) satu jawaban, (2) beberapa jawaban, (3) satu jawaban per baris (kisi). */
var RE_FORMULIR = /^(?:((?:tandai|pilih)\s+satu\s+(?:oval|jawaban)(?:\s+saja)?|mark\s+only\s+one\s+oval)|((?:centang|pilih|tandai)\s+semua\s+yang\s+(?:sesuai|berlaku)|(?:check|tick)\s+all\s+that\s+apply)|((?:tandai|pilih)\s+satu\s+(?:oval|jawaban)\s+(?:saja\s+)?(?:per|untuk\s+setiap)\s+baris|mark\s+only\s+one\s+oval\s+per\s+row))\s*\.?$/i;
var RE_KAKI_FORMULIR = /^(?:\*\s*(?:wajib(?:\s+diisi)?|menunjukkan\s+pertanyaan\s+yang\s+wajib\s+diisi|(?:indicates\s+)?required(?:\s+question)?)|(?:konten|formulir)\s+ini\s+tidak\s+dibuat\s+(?:atau|maupun)\s+didukung\s+oleh\s+google\.?|this\s+content\s+is\s+neither\s+created\s+nor\s+endorsed\s+by\s+google\.?|google\s+(?:formulir|forms))$/i;
/** Baris judul kolom tanpa garis tabel: "No  Pernyataan   Benar   Salah" → {label}. */
function kepalaBs(t) {
  var m = /^(?:no(?:mor)?\.?\s+)?(?:(?:pernyataan|uraian|keterangan|kalimat)\s+)?(\S+)\s+((?:tidak\s+)?\S+)\s*$/i.exec(t);
  return m && t.length <= 60 && (m[1].length > 1 || /^[A-Z]$/.test(m[1])) && /pernyataan|uraian|keterangan|kalimat|^\s*\S+(?:\t|\s{2,})/i.test(t) ? pasanganBs(m[1], m[2]) : null;
}
var RE_DUA_KOTAK = new RegExp('\\S\\s+' + TANDA_KOTAK + '\\s*' + TANDA_KOTAK + '$');
/** Tanda di bawah kolom Benar | Salah tanpa garis tabel: "… ○ ○" → "… [?]", "… ◉ ○" → "… [Benar]", "… ☐ ☑" → "… [Salah]". */
function tandaKolomBs(t) {
  return t.replace(new RegExp('\\s*((?:' + TANDA_KOTAK + '\\s*)+)$'), function (_, x) {
    var y = (x.match(new RegExp(TANDA_KOTAK, 'g')) || []).map(function (z) { return /[☑☒✅■◉⦿●xXvV√✓✔]/.test(z); });
    return y.length === 2 && y[0] !== y[1] ? (y[0] ? ' [Benar]' : ' [Salah]') : ' [?]';
  });
}
var RE_PETUNJUK_SOAL = /^(?:petunjuk\b[^:]{0,40}:|(?:untuk|pada)\s+(?:soal|nomor)\b|pilih|pilihlah|berilah|berikanlah|bubuhkan|jawab|jawablah|isi|isilah|kerjakan|kerjakanlah|tentukan|tentukanlah|nyatakan|lingkari|lingkarilah|silang|silanglah|centang|centanglah|lengkapi|lengkapilah|klik|tulislah|tuliskan|choose|select|answer|fill|decide)\b/i;

/* Tempat jawaban singkat */
/** Isi yang hanya tempat kosong: "………", "______", "[      ]", "☐☐☐". */
var RE_TEMPAT_SATUAN = /^[^\s_.…]{0,4}\s*(?:_{3}|\.{4}|…{2})[\s.…_]*[^_…]{0,24}$/;
var RE_TEMPAT_KOSONG = /^(?:[\s.…_\-–—:|,;]|\[[\s.…_]*\]|\([\s.…_]*\)|[☐□◻])+$/;
var RE_BARIS_TITIK = /^\s*(?:(?:[.…_]\s*){5,}|…+)\s*$/;
var RE_ESAI_KUAT = /\b(?:jelaskan(?:lah)?|uraikan(?:lah)?|deskripsikan(?:lah)?|ceritakan(?:lah)?|mengapa(?:kah)?|bagaimana(?:kah)?|bandingkan(?:lah)?|analisis(?:lah)?|buktikan(?:lah)?|gambarkan(?:lah)?|kemukakan(?:lah)?|simpulkan(?:lah)?|alasan(?:nya|mu|kan)?|langkah[\s-]*langkah(?:nya)?|cara\s+(?:kerja|penyelesaian|mengerjakan)|(?:tuliskan|berikan|sertakan)\s+(?:langkah|pendapat|contoh|alasan|penjelasan)|apa(?:kah)?\s+yang\s+(?:di)?maksud(?:kan)?|buatlah|explain|describe|discuss|why|how\s+(?:do|does|did|can|could|should|would)|in\s+your\s+own\s+words|write\s+(?:an?|the)\s+(?:short\s+)?(?:paragraph|essay|summary|description|letter|story|dialogue))\b/i;
var RE_MINTA_ISIAN = /\b(?:fill\s+in|complete)\s+(?:the|these|each)\b[^.!?\n]{0,40}\b(?:blanks?|gaps?|sentences?|statements?)\b|\b(?:isilah|lengkapi(?:lah)?)\b[^.!?\n]{0,60}(?:titik|kalimat|pernyataan|kotak|bagian|rumpang)|\b(?:tulis(?:kan|lah)?|jawab(?:lah|an)?(?:mu)?|nyatakan(?:lah)?)\b[^.!?\n]{0,50}\b(?:dalam\s+(?:bentuk\s+)?(?:angka|bilangan(?:\s+\w+)?|satu\s+kata|desimal|pecahan)|dengan\s+(?:angka|singkat))\b|\bjawaban\s+(?:berupa\s+|dalam\s+)?(?:angka|bilangan|singkat)\b/i;
/** Soal tanpa pilihan yang menyediakan tempat jawaban singkat ("adalah ….", "= ____", "tanggal ............ di Jakarta"). */
function adaTempatIsian(baris) {
  var isi = baris.map(tanpaGambar).filter(function (t) { return t && t.charAt(0) !== '|'; });
  var t = isi.join('\n');
  if (!t || RE_ESAI_KUAT.test(t)) return false;
  if (/(?:\.\s?){4,}|_{2,}|…\s*[.…]|\[\s{2,}\]|\(\s{3,}\)/.test(t)) return true;
  return /\.{3}|…/.test(isi[isi.length - 1]) && !/\?\s*$/.test(isi[isi.length - 1]);
}
function angkaImpor(s) { return Number(String(s).replace(',', '.')); }
function cocokNomorSoal(t) {
  var m;
  if ((m = /^(?:soal|pertanyaan)\s*(?:no(?:mor)?\.?)?\s*[:#]\s*(\d{1,3})\s*$/i.exec(t))) return { n: +m[1], sisa: '', gaya: 'soal' };
  if ((m = /^(?:soal|pertanyaan|question)\s*(?:no(?:mor)?\.?\s*|ke\s*-?\s*|#\s*)?(\d{1,3})(?!\d|\s*(?:s\.?\s*[\/.]?\s*d\b|sampai\b|hingga\b|[-–—]\s*\d{1,3}\b(?!\s*[+×x*:÷=\/.,°^²³])))\s*[.:)\-–]?\s*(.*)$/i.exec(t))) return { n: +m[1], sisa: m[2], gaya: 'soal' };
  if ((m = /^no(?:mor)?\.?\s*(\d{1,3})\s*[.:)]\s*(.*)$/i.exec(t))) return { n: +m[1], sisa: m[2], gaya: 'no' };
  if ((m = /^\(\s*(\d{1,3})\s*\)\s*(.*)$/.exec(t))) return { n: +m[1], sisa: m[2], gaya: '()' };
  if ((m = /^(\d{1,3})\s*([.)])(?!\d)\s*(.*)$/.exec(t))) return { n: +m[1], sisa: m[3], gaya: m[2] };
  if ((m = /^(\d{1,3})\t\s*(.*)$/.exec(t))) return { n: +m[1], sisa: m[2], gaya: '.' };
  return null;
}
function cocokOpsiSoal(t) {
  var m = RE_OPSI.exec(t);
  if (!m) return null;
  var h = m[2] || m[3] || m[4];
  return { i: h.toUpperCase().charCodeAt(0) - 65, besar: h === h.toUpperCase(), awal: m[0].length, bintangDepan: /[*✓✔☑☒✅]/.test(m[1] || ''), kotak: /[☑☒✅☐□◻❑❒❏]/.test(m[1] || '') };
}
/** Cari penanda pilihan berikutnya dalam satu baris: "A. 2   B. 4   C. 6". */
function pecahOpsiSebaris(t, dari, iBerikut, besar) {
  var hasil = [];
  var pos = dari;
  for (var i = iBerikut; i < 8; i++) {
    var h = String.fromCharCode((besar ? 65 : 97) + i);
    var re = new RegExp('(^|\\s)([*✓✔☑✅]?)(?:\\(\\s*' + h + '\\s*\\)|' + h + '\\s*[.)])(?=\\s)', 'g');
    re.lastIndex = pos;
    var m = re.exec(t);
    if (!m) break;
    var mulai = m.index + m[1].length;
    var badan = m.index + m[0].length;
    while (badan < t.length && /\s/.test(t.charAt(badan))) badan++;
    hasil.push({ pos: mulai, awal: badan, i: i, depan: !!m[2] });
    pos = badan;
  }
  return hasil;
}
function cariOpsiSebaris(t) {
  for (var k = 0; k < 2; k++) {
    var p = pecahOpsiSebaris(t, 0, 0, k === 0);
    if (p.length >= 2 && p[0].pos > 0) return { daftar: p, besar: k === 0 };
  }
  return null;
}
/** Semua penanda pilihan pada baris yang dipisah tab/sela lebar: [{i, besar, pos, awal}]. */
function penandaLajurImpor(t) {
  var re = /(^|\t\s*|\s{3,})([*✓✔☑]\s*)?(?:[(\[]\s*([A-Ha-h])\s*[)\]]|([A-Ha-h])\s*[.)])(?=\s|⟦)\s*/g;
  var out = [];
  var m;
  while ((m = re.exec(t))) {
    var h = m[3] || m[4];
    out.push({ i: h.toUpperCase().charCodeAt(0) - 65, besar: h === h.toUpperCase(), pos: m.index + m[1].length });
  }
  return out;
}
/** Pilihan yang disusun per lajur (A C di atas B D) diurutkan kembali menjadi satu pilihan per baris. */
function urutkanLajurImpor(B) {
  var out = [];
  for (var i = 0; i < B.length; i++) {
    var L = B[i];
    var p = L.kendali || L.tabel ? [] : penandaLajurImpor(L.t);
    if (!(p.length >= 2 && p[0].pos === 0 && p[0].i === 0 && p[1].i > 1)) { out.push(L); continue; }
    var semua = [];
    var j = i;
    for (; j < B.length && j < i + 4; j++) {
      var q = B[j].kendali || B[j].tabel ? [] : penandaLajurImpor(B[j].t);
      if (!q.length || q[0].pos !== 0 || q[0].i !== j - i || q[0].besar !== p[0].besar) break;
      q.forEach(function (x, k) { semua.push({ i: x.i, a: x.pos, z: k + 1 < q.length ? q[k + 1].pos : B[j].t.length, L: B[j] }); });
    }
    semua.sort(function (a, b) { return a.i - b.i; });
    if (semua.length < 3 || !semua.every(function (x, k) { return x.i === k; })) { out.push(L); continue; }
    semua.forEach(function (x) {
      var mentah = x.L.t.slice(x.a, x.z);
      var t = mentah.replace(/\s+$/, '');
      out.push(Object.assign({}, x.L, { t: t, mk: x.L.mk ? x.L.mk.slice(x.a, x.a + t.length) : null, gbr: idGambarDalam(t), kosong: false }));
    });
    i = j - 1;
  }
  return out;
}
function tandaFormatImpor(teks, mk) {
  if (!mk || !mk.length) return 0;
  var hasil = 0;
  [1, 2, 4, 8].forEach(function (bit) {
    var n = 0;
    var ya = 0;
    for (var i = 0; i < teks.length; i++) {
      var c = teks.charAt(i);
      if (c === '⟦') { while (i < teks.length && teks.charAt(i) !== '⟧') i++; continue; }
      if (/\s/.test(c)) continue;
      n++;
      if (mk[i] & bit) ya++;
    }
    if (n && ya / n >= 0.6) hasil |= bit;
  });
  return hasil;
}
/** Kunci berhuruf dalam daftar: "B", "A, C", "A dan C", "ACD", "B-S-B", "BSB", "benar". Huruf rapat harus urut (ACD) atau semuanya B/S. */
var POLA_KUNCI = '(?:[A-H](?:(?:\\s*[,&\\/;+]\\s*|\\s*[\\-–]\\s*|\\s+dan\\s+|\\s*,\\s*dan\\s+)[A-H](?![A-Za-z]))+|[BS](?:(?:\\s*[,\\/;]\\s*|\\s*[\\-–]\\s*|\\s+)[BS](?![A-Za-z]))+|[BS]{2,10}|[A-H]{2,6}|[A-HST]|benar|salah)';
/** "1 B", "2 A, B, D" (nomor tanpa titik). */
var RE_KUNCI_POLOS = new RegExp('^(\\d{1,3})\\s+(' + POLA_KUNCI + ')$', 'i');
function hurufRapat(v) {
  if (!/^[A-Za-z]{2,10}$/.test(v) || /^(?:benar|salah)$/i.test(v)) return false;
  v = v.toUpperCase();
  if (/^[BS]+$/.test(v)) return true;
  for (var i = 1; i < v.length; i++) if (v.charAt(i) <= v.charAt(i - 1)) return false;
  return /^[A-H]+$/.test(v);
}
/** "1b 2c 3a,c 4S", "1C, 2ACE, 3Benar, 4. 2", "1B2A3C" (kunci menempel pada nomornya, nomornya berurutan) → "1. b 2. c 3. a,c 4. S"; teks lain tetap. */
function renggangKunciRapat(t) {
  if (!/^\d{1,3}[A-Za-z]/.test(t)) return t;
  var asli = t;
  t = t.replace(/\s+/g, ' ');
  if (/^(?:\d{1,3}[A-HS]){3,}$/i.test(t)) t = t.replace(/([A-HS])(?=\d)/gi, '$1 ');
  var re = /(?:^|[\s,;|]+)(\d{1,3})(?:\s*[.):]\s*(?=\S)|(?=[A-Za-z]))/g;
  var pos = [];
  for (var m = re.exec(t); m; m = re.exec(t)) if (!pos.length || +m[1] === pos[pos.length - 1].n + 1) pos.push({ n: +m[1], a: m.index, z: re.lastIndex, rapat: /\d$/.test(m[0]) });
  var isi = pos.map(function (p, j) { return t.slice(p.z, j + 1 < pos.length ? pos[j + 1].a : t.length).replace(/^[\s,;|]+|[\s,;|.]+$/g, ''); });
  var huruf = /^[A-HS](?:[\s,&\/]*[A-HS])*$|^(?:benar|salah)$/i;
  if (pos.length < 3 || pos.filter(function (p) { return p.rapat; }).length < 2 || pos.some(function (p, j) { return p.rapat ? !huruf.test(isi[j]) : !isi[j] || isi[j].length > 60; })) return asli;
  return pos.map(function (p, j) { return p.n + '. ' + isi[j]; }).join(' ');
}
/** "BACAB", "B A C A B", "B, A, C, A, B" → tepat n huruf kunci; selain itu null. */
function hurufBerurut(t, n) {
  var h = String(t || '').replace(/[\s,;|.\-–]+/g, '');
  return n > 1 && h.length === n && /^[A-HST]+$/i.test(h) ? h.toUpperCase().split('') : null;
}
/** "1-5: BACAB", "1 – 3  B A C   4 – 5  A B" → satu kunci tiap nomor; null bila jumlah hurufnya tidak pas. */
function kunciRentang(t) {
  var re = /(?:^|[\s,;|]+)(?:(?:nomor|no\.?|soal)\s*)?(\d{1,3})\s*(?:[-–—]|s\.?\s*[\/.]?\s*d\.?|sampai(?:\s+dengan)?|hingga)\s*(\d{1,3})\s*[:.)=]?\s*/gi;
  var pos = [];
  t = t.replace(/\s+/g, ' ');
  for (var m = re.exec(t); m; m = re.exec(t)) pos.push({ a: +m[1], z: +m[2], i: m.index, akhir: re.lastIndex });
  if (!pos.length || pos[0].i > 0) return null;
  var out = [];
  return pos.every(function (p, j) {
    var v = hurufBerurut(t.slice(p.akhir, j + 1 < pos.length ? pos[j + 1].i : t.length), p.z - p.a + 1);
    if (v) v.forEach(function (x, k) { out.push({ n: p.a + k, v: x }); });
    return !!v;
  }) ? out : null;
}
/**
 * Daftar kunci tanpa nomor: "B A C A B", "BACAB", "B, A, 26, B", atau satu kunci tiap baris → [{n, v}] menurut urutan soalnya. Jumlahnya harus sama
 * dengan jumlah soal (atau jumlah soal pilihan ganda) dan tiap kunci harus cocok dengan bentuk soalnya; selain itu null.
 */
function kunciTanpaNomor(baris, semua) {
  baris = baris.map(function (t) { return tanpaGambar(t).trim(); }).filter(Boolean);
  var gabung = baris.join(' ');
  var hasil = null;
  [semua, semua.filter(function (b) { return b.opsi.length > 1; })].some(function (blok) {
    var n = blok.length;
    if (n < 3 || !baris.length) return false;
    var daftar = hurufBerurut(gabung, n) || (baris.length === n ? baris : null);
    if (!daftar && baris.length === 1) daftar = [/\s*[,;|]\s*/, /\s+/].map(function (re) { return gabung.split(re); }).filter(function (x) { return x.length === n; })[0];
    var pilihan = 0;
    if (!daftar || !daftar.every(function (v, j) {
      var b = blok[j];
      if (b.opsi.length > 1) { pilihan++; return /^[(\[]?[A-Ha-h](?![A-Za-z]{3})/.test(v) && hurufDariKunci(v, b.opsi.length, b.opsi).length > 0; }
      return v.length <= 60 && (!b.pernyataan.length || !!bsDariKunci(v, b.pernyataan.length, b.label));
    }) || !pilihan) return false;
    hasil = daftar.map(function (v, j) { return { n: blok[j].nomor, v: v, bahas: [], grup: blok[j].grup }; });
    return true;
  });
  return hasil;
}
function uraiEntriKunci(t) {
  t = renggangKunciRapat(String(t || '').trim());
  var rentang = /^\D{0,8}\d{1,3}\s*(?:[-–—s]|sampai|hingga)/i.test(t) && kunciRentang(t);
  if (rentang) return rentang;
  // "… 3. C   4." yang terlipat: isi nomor 4 ada di baris berikutnya.
  var gantung = /\s(\d{1,3})\s*[.)]$/.exec(t);
  var depan = gantung && uraiEntriKunci(t.slice(0, gantung.index));
  if (depan && depan[depan.length - 1].n === gantung[1] - 1) return depan.concat([{ n: +gantung[1], v: '' }]);
  var re = new RegExp('(\\d{1,3})\\s*(?:[.):=\\-–]\\s*|\\s+)(' + POLA_KUNCI + ')(?![A-Za-z0-9])', 'gi');
  var daftar = [];
  var m;
  var sah = true;
  // "6. 1) B 2) S   7. termometer": gaya nomor soal berbeda dari nomor butirnya.
  if ((m = /^\d{1,3}\s*([.)])/.exec(t)) && (m[1] === '.' ? /[\s.](?:\(1\)|1\s*\))/ : /[\s)](?:\(1\)|1\s*\.)/).test(t) && (daftar = entriBerurutan(t, m[1]))) return daftar;
  daftar = [];
  // "1. 1) Benar 2) Salah 3) Benar" → satu kunci untuk soal nomor 1.
  if ((m = /^(\d{1,3})\s*[.):]\s*((?:\(1\)|1\s*[.):]).*\D2\s*[.):].*)$/.exec(t))) return [{ n: +m[1], v: m[2].trim() }];
  while ((m = re.exec(t))) {
    if (/^[A-Za-z]{2,}$/.test(m[2]) && !/^(?:benar|salah)$/i.test(m[2]) && !hurufRapat(m[2])) sah = false;
    daftar.push({ n: +m[1], v: m[2] });
  }
  if (sah && daftar.length >= 2 && !t.replace(re, '').replace(/[\s,;.|\/]+/g, '')) return daftar;
  if ((daftar = entriBerurutan(t))) return daftar;
  if ((m = /^(\d{1,3})\s*(?:[.):=\-–]|\t)\s*(.+)$/.exec(t)) || ((m = RE_KUNCI_POLOS.exec(t)) && (!/^[A-Za-z]{2,}$/.test(m[2]) || /^(?:benar|salah)$/i.test(m[2]) || hurufRapat(m[2])))) return [{ n: +m[1], v: m[2].trim() }];
  return null;
}
/** Kunci satu soal yang terpotong ke baris berikutnya: "C", "C dan D", "Salah, Benar"; RE_SISA_KUNCI bila diikuti nomor berikutnya. */
var POLA_BUTIR_KUNCI = '(?:[A-HS]|benar|salah|ya|(?:tidak\\s+)?(?:sesuai|setuju|tepat)|tidak|fakta|opini)';
var RE_KUNCI_LEPAS = new RegExp('^' + POLA_BUTIR_KUNCI + '(?:\\s*(?:[,;&]|\\bdan\\b)\\s*' + POLA_BUTIR_KUNCI + ')*\\s*[.;]?$', 'i');
var RE_KUNCI_GANTUNG = new RegExp('(?:^|[\\s.):,;&])' + POLA_BUTIR_KUNCI + '\\s*(?:[,;&]|\\bdan)$', 'i');
var RE_SISA_KUNCI = new RegExp('^(' + POLA_BUTIR_KUNCI + '(?:\\s*(?:[,;&]|\\bdan\\b)\\s*' + POLA_BUTIR_KUNCI + ')*[;,.]?\\s+)(\\d{1,3})\\s*[.)]\\s*\\S', 'i');
/** Panjang awalan bagian di depan daftar kunci: "B. " pada "B. 1. B 2. S", "A. Pilihan ganda: " pada "A. Pilihan ganda: 1. a, 2. b"; 0 bila tidak ada. */
function awalanBagianKunci(t) {
  var m = /\d{1,3}\s*[.):=\-–]/.exec(String(t || '').slice(0, 80));
  var depan = m ? t.slice(0, m.index) : '';
  if (!/[\s:.)]$/.test(depan)) return 0;
  return /^(?:[IVX]{1,4}|[A-H])\s*[.):]\s+$/.test(depan) || /^bagian\s+\S{1,4}\s*[:.\-–]?\s*$/i.test(depan) || namaBentukSoal(depan) ? m.index : 0;
}
/** "KUNCI B", "Jawaban A dan C", "Jawaban yang benar adalah (C)" (tanpa titik dua; hurufnya kapital) → "B", "A dan C", "C"; selain itu ''. */
function kunciTanpaTitikDua(t) {
  var m = /^(?:kunci(?:nya)?(?:\s+jawaban(?:nya)?)?|jawaban(?:nya)?(?:\s+(?:yang\s+)?(?:paling\s+)?(?:benar|tepat))?|jawab|answer|kj)(?:\s+(?:adalah|ialah|yaitu))?\s+([BS]{2,10}|[(\[]?[A-HST][)\]]?(?:(?:\s*(?:[,;&\/]|\bdan\b)\s*(?:dan\s+)?|\s+)[(\[]?[A-HST][)\]]?)*)\s*\.?$/i.exec(String(t || ''));
  return m && !/[a-z]/.test(m[1].replace(/\bdan\b/gi, '')) ? m[1].replace(/[()\[\]]/g, '') : '';
}
/** Isi satu nomor di daftar kunci: "Jawaban: A. Pembahasan: …" → {v: "A", bahas: ["…"]}. */
function isiEntriKunci(v) {
  v = String(v || '').trim().replace(/^(?:kunci(?:\s*jawaban)?|jawab(?:an)?(?:nya)?(?:\s+(?:yang\s+)?(?:benar|tepat))?|jwb|answer|ans)\s*(?:\.?\s*[:=]\s*|\s+adalah\s+|\s+(?=[(\[]?[A-HST](?![A-Za-z])))/i, '');
  var m = /^(.{0,80}?)[\s.;,]*(?:^|\s)(?:pembahasan|penjelasan|alasan|solusi)\s*[:=]\s*(.+)$/i.exec(v);
  return m ? { v: m[1].trim(), bahas: [m[2].trim()] } : { v: v, bahas: [] };
}
/** Kunci yang hanya disebut di pembahasan: "Jadi, jawaban yang tepat adalah B." → "B"; yang terakhir disebut yang dipakai. */
function kunciDariBahas(t) {
  var re = /\b(?:jawaban(?:nya)?|kunci(?:nya)?|(?:pilihan|opsi|pernyataan)(?=\s+yang))(?:\s+(?:yang\s+)?(?:paling\s+)?(?:benar|tepat|sesuai))?\s*(?:adalah|ialah|yaitu|[:=])\s*(?:(?:pilihan|opsi|huruf|jawaban)\s+)?[("“]?([A-H](?![A-Za-z])(?:(?:\s*,\s*(?:dan\s+)?|\s+dan\s+|\s*&\s*)[A-H](?![A-Za-z]))*)/gi;
  var hasil = '';
  var m;
  while ((m = re.exec(t))) if (!/[a-h]/.test(m[1].replace(/\bdan\b/gi, ''))) hasil = m[1];
  return hasil;
}
/** Kunci campuran dalam satu baris dengan nomor berurutan: "31. termometer   32. Bandung   33. 25"; nomor boleh melompat (uraian tanpa kunci) bila jaraknya lebar. */
function entriBerurutan(t, gaya) {
  var re = /(^|\s)(\d{1,3})\s*([.)])\s+(?=\S)/g;
  var tanda = [];
  var m;
  while ((m = re.exec(t))) {
    if (gaya && m[3] !== gaya) continue;
    if (!tanda.length && m.index > 0) return null;
    gaya = m[3];
    var lebarIni = !tanda.length || m[1] === '\t' || /\s\s$/.test(t.slice(Math.max(0, m.index - 1), m.index + m[1].length));
    var selisih = tanda.length ? m[2] - tanda[tanda.length - 1].n : 1;
    if (selisih === 1 || (lebarIni && selisih > 1 && selisih <= 30)) tanda.push({ n: +m[2], a: m.index + m[1].length, i: m.index + m[0].length, lebar: lebarIni });
  }
  if (tanda.length < 2) return null;
  var out = tanda.map(function (x, k) { return { n: x.n, v: t.slice(x.i, k + 1 < tanda.length ? tanda[k + 1].a : t.length).replace(/[\s;,|]+$/, '') }; });
  var lebar = tanda.every(function (x) { return x.lebar; });
  return out.every(function (x) { return x.v && (lebar || x.v.length <= 40); }) ? out : null;
}
function rentangWacana(t) {
  if (t.length > 300) return null;
  var m = RE_RENTANG_SOAL.exec(t);
  if (!m || !/(berikut|bacaan|teks|wacana|bacalah|perhatikan|cermati|simak|gambar|tabel|grafik|informasi|cerita|puisi|kutipan|paragraf|untuk|passage|text\b|following)/i.test(t)) return null;
  var a = +m[1];
  var z = +m[2];
  return z > a && z - a <= 30 ? [a, z] : null;
}
/** Nomor soal pada baris ini; petunjuk bacaan "Soal nomor 4–5: bacalah …" bukan soal, "4. Bacalah teks … untuk soal nomor 4 dan 5!" soal nomor 4. */
function nomorSoalBaris(t) {
  var c = cocokNomorSoal(t);
  var r = c && rentangWacana(t);
  return !r || (c.n === r[0] && !/^(?:soal|no)$/.test(c.gaya)) ? c : null;
}
function semuaKapital(t) { return /[A-Z]/.test(t) && !/[a-z]/.test(t) && t.replace(/[^A-Za-z]/g, '').length >= 3; }
function tampakJudulSoal(t) {
  return t.length <= 120 && (semuaKapital(t) || /\b(ujian|ulangan|tes|test|try\s*out|tryout|kuis|quiz|latihan|penilaian|asesmen|assessment|evaluasi|pts|pas|pat|uts|uas|usp|usbn|skd|utbk|snbt|tka|sumatif|formatif|olimpiade|simulasi)\b/i.test(t));
}
function rapikanNamaBagian(t) {
  t = String(t || '').replace(/\s+/g, ' ').replace(/[:.\s]+$/, '').trim();
  if (semuaKapital(t) && t.length > 4) {
    t = t.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, function (_, a, b) { return a + b.toUpperCase(); })
      .replace(/\(([A-Za-z]{2,5})\)/g, function (x) { return x.toUpperCase(); })
      .replace(/\b(?:twk|tiu|tkp|skd|skb|utbk|snbt|tps|tka|ipa|ips|ppkn|pkn|pjok|hots|akm|un|pg|bs|ii|iii|iv|vi|vii|viii|ix)\b/gi, function (x) { return x.toUpperCase(); });
  }
  return t.slice(0, 60);
}
/** "pertama", "ketiga" → "1", "3". */
function angkaUrutan(t) {
  return t.replace(/\b(?:pertama|ke(?:satu|dua|tiga|empat|lima|enam|tujuh|delapan))\b/gi, function (x) { return Math.max(1, ['kesatu', 'kedua', 'ketiga', 'keempat', 'kelima', 'keenam', 'ketujuh', 'kedelapan'].indexOf(x.toLowerCase()) + 1); });
}
/** "pernyataan 1 dan 3", "pilihan A dan C", "pernyataan pertama dan ketiga" → "1 dan 3", "A dan C", "1 dan 3"; teks lain tetap. */
function tanpaKataNomor(t) {
  var m = /^(?:(?:jawaban|pernyataan|pilihan|opsi|butir|kotak)\s+)?(?:(?:nomor|no\.?)\s*)?((?:[(\[]?(?:\d{1,2}|[A-H])[)\].]?(?:\s*(?:[,;&]|\bdan\b)\s*|\s*$))+)$/i.exec(angkaUrutan(t).replace(/,\s*dan\b/gi, ' dan'));
  return m ? m[1] : t;
}
var RE_JODOHKAN = /(?:^|[.!?\n]\s*)(?:pasangkan|jodohkan|cocokkan)(?:lah)?\b|(?:^|[.!?\n]\s*)(?:tarik(?:lah)?\s+garis|hubungkan(?:lah)?\s+dengan\s+garis|match\s+(?:the|each)\b)/i;
/** Kunci pilihan → nomor urut pilihan benar: "B", "A, C", "ACD", "(A) dan (C)", "A. paus; C. kelelawar", isi pilihannya, atau "1, 3" untuk pilihan tanpa huruf. */
function hurufDariKunci(kt, n, opsi, tanpaHuruf) {
  var s = tanpaKataNomor(String(kt || '').trim());
  var bersih = s.replace(/\b(dan|and|atau|or|serta)\b/gi, ',').replace(/[+;–-]/g, ',');
  var idx = [];
  var tambah = function (k) { if (k >= 0 && k < n && idx.indexOf(k) < 0) idx.push(k); };
  var dariHuruf = function (h) { tambah(h.toUpperCase().charCodeAt(0) - 65); };
  var norm = function (x) { return String(x).toLowerCase().replace(/[()"'“”‘’]/g, '').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.;,]+$/g, ''); };
  var isi = opsi.map(function (o) { return norm(o.teks); });
  var m;
  if (/^[\s,&\/]*(?:[(\[]?[A-Ha-h][)\].]?(?=[\s,&\/)\].]|$)[\s,&\/]*)+$/.test(bersih)) (bersih.match(/[A-Ha-h]/g) || []).forEach(dariHuruf);
  else if (hurufRapat(s.replace(/\s+/g, '')) && isi.indexOf(norm(s)) < 0) s.replace(/\s+/g, '').split('').forEach(dariHuruf);
  else {
    // "A. paus; C. kelelawar": huruf di awal atau setelah pemisah, isinya sama dengan pilihannya.
    var re = /(^|[;,|\n]\s*|\s)[(\[]?([A-Ha-h])[.)\]:]\s*([^\s;,|]*)/g;
    var pasti = [];
    while ((m = re.exec(s))) { var k = m[2].toUpperCase().charCodeAt(0) - 65; if (k < n && (!m[1].trim() ? !m[1] || isi[k].indexOf(norm(m[3])) === 0 : true)) pasti.push(m[2]); }
    if (pasti.length > 1) pasti.forEach(dariHuruf);
    else if ((m = /^[(\[]?([A-Ha-h])(?:[.)\]:]|\s|$)/.exec(s))) dariHuruf(m[1]);
  }
  if (!idx.length && s) {
    if (isi.indexOf(norm(s)) >= 0) tambah(isi.indexOf(norm(s)));
    else {
      var bagian = s.split(/\s*[;|\n]\s*/).length > 1 ? s.split(/\s*[;|\n]\s*/) : s.split(/\s*,\s*(?:dan\s+)?|\s+dan\s+/i);
      bagian = bagian.map(norm).filter(Boolean);
      if (bagian.length > 1 && bagian.every(function (x) { return isi.indexOf(x) >= 0; })) bagian.forEach(function (x) { tambah(isi.indexOf(x)); });
      else if (tanpaHuruf && /^[\s,&\/()]*(?:\d{1,2}[\s,&\/().]*)+$/.test(bersih)) (bersih.match(/\d{1,2}/g) || []).forEach(function (x) { tambah(+x - 1); });
    }
  }
  return idx.sort(function (a, b) { return a - b; });
}
function poinDariKunci(kt, n) {
  var re = /\b([A-Ha-h])\s*[=:(]\s*(\d+(?:[.,]\d+)?)/g;
  var p = [];
  var c = 0;
  var m;
  for (var i = 0; i < n; i++) p.push(0);
  while ((m = re.exec(String(kt || '')))) {
    var k = m[1].toUpperCase().charCodeAt(0) - 65;
    if (k < n) { p[k] = angkaImpor(m[2]); c++; }
  }
  // "a. 5 b. 4 c. 3 d. 2 e. 1": poin tiap pilihan ditulis seperti daftar.
  var daftar = c < 2 && n > 2 ? kunciAnakSoal(String(kt || ''), n) : null;
  return c >= 2 ? p : daftar && daftar.every(function (v) { return /^\d$/.test(v); }) ? daftar.map(Number) : null;
}
/**
 * Kunci pernyataan → [true, false, …] untuk n pernyataan; null bila jumlahnya tidak cocok. Mengenali "B, S, B", "BSB", "B-S-B",
 * "A. Benar, B. Salah", "A:B, B:S" (format Try Out), "1-B 2-S", "Pernyataan 1: Benar", "1 dan 3 benar", serta label lain ("Ya, Tidak, Ya").
 */
function bsDariKunci(kt, n, label) {
  var s = angkaUrutan(String(kt || '')).toUpperCase().replace(/[‐-―]/g, '-').trim();
  if (!s || !n) return null;
  if (label) {
    // Singkatan label: "Y, T, Y" untuk Ya/Tidak, "F, O" untuk Fakta/Opini, "S, TS" untuk Sesuai/Tidak sesuai.
    var h = label.map(function (x) { return [x.charAt(0).toUpperCase(), x.split(' ').map(function (k) { return k.charAt(0); }).join('').toUpperCase()]; });
    var singkat = s.replace(/(?:^|[\s,;])(?:[A-J]|\d{1,2})\s*[:=.)]\s*/g, ' ').match(/[A-Z]+/g) || [];
    if (h[0][0] !== h[1][0] && singkat.length === n && singkat.every(function (x) { return h[0].concat(h[1]).indexOf(x) >= 0; })) return singkat.map(function (x) { return h[0].indexOf(x) >= 0; });
    var ganti = function (x, ke) { s = s.replace(new RegExp('(^|[^A-Z])' + x.toUpperCase().replace(/[^A-Z0-9 ]/g, '.') + '(?![A-Z])', 'g'), '$1' + ke); };
    (label[1].length > label[0].length ? [[label[1], 'SALAH'], [label[0], 'BENAR']] : [[label[0], 'BENAR'], [label[1], 'SALAH']]).forEach(function (x) { ganti(x[0], x[1]); });
  }
  s = s.replace(/[✓√✔]/g, ' BENAR ').replace(/[✗✘]/g, ' SALAH ').replace(/TIDAK\s+(?:BENAR|SESUAI|TEPAT|SETUJU)|\b(?:TIDAK|BUKAN|KELIRU|NO|OPINI)\b/g, 'SALAH').replace(/\b(?:BETUL|YA|IYA|YES|SESUAI|TEPAT|SETUJU|FAKTA)\b/g, 'BENAR');
  var ya = function (x) { return /^(?:B|T)/.test(x); };
  var ber = s.match(/(?:[A-J]|\d{1,2})\s*[:=.)-]+\s*(?:BENAR|SALAH|TRUE|FALSE|B|S|T|F)(?![A-Z])/g) || [];
  if (ber.length === n) return ber.map(function (x) { return ya(x.replace(/^(?:[A-J]|\d{1,2})\s*[:=.)-]+\s*/, '')); });
  // "Benar: 1, 3; Salah: 2" atau "1 dan 3 benar" (yang tidak disebut berarti salah).
  var nomor = function (x) { return (x.match(/\d{1,2}|\b[A-J]\b/g) || []).map(function (y) { return /\d/.test(y) ? +y - 1 : y.charCodeAt(0) - 65; }).filter(function (y) { return y >= 0 && y < n; }); };
  var DAFTAR = '((?:\\(?(?:\\d{1,2}|[A-J])\\)?(?:\\s*,\\s*(?:DAN\\s+)?|\\s*&\\s*|\\s+DAN\\s+)?)+)';
  var mb = new RegExp('^(?:YANG\\s+)?BENAR\\s*[:=]?\\s*(?:NOMOR\\s+|PERNYATAAN\\s+)?' + DAFTAR + '(?![A-Z])').exec(s) || new RegExp('^(?:NOMOR\\s+|PERNYATAAN\\s+)?' + DAFTAR + '\\s*(?:YANG\\s+)?BENAR\\s*[.;,]?\\s*(?:$|(?=[\\d(]|SISANYA|LAINNYA))').exec(s);
  if (mb && n > 1 && /\d|,|DAN/.test(mb[1])) { var b = nomor(mb[1]); if (b.length) return Array.apply(null, Array(n)).map(function (_, i) { return b.indexOf(i) >= 0; }); }
  var token = /^[BS]+$/.test(s.replace(/\s+/g, '')) ? s.replace(/\s+/g, '').split('') : s.match(/\b(?:BENAR|SALAH|TRUE|FALSE|B|S|T|F)\b/g) || [];
  return token.length === n ? token.map(ya) : null;
}
/** Isi kolom/label "Tipe soal" → kode bentuk; lebih longgar daripada namaBentukSoal (mis. "PG_Kompleks", "BS", "Soal isian"). */
function tipeDariTeks(t) {
  var nama = namaBentukSoal(String(t || '').replace(/_/g, ' '));
  if (nama && nama !== 'JODOH') return nama;
  if (labelDariNama(t)) return 'BS';
  t = String(t || '').toLowerCase().replace(/[_\s]+/g, ' ');
  if (/benar\s*(?:atau|dan|\/|-|–|\s)\s*salah|\bb\s*[\/–-]?\s*s\b|true\s*(?:or|\/|-)?\s*false|kategori/.test(t)) return 'BS';
  if (/kompleks|pgk|jamak|majemuk|mcma|lebih dari (?:satu|1)/.test(t)) return 'PGK';
  if (/isian|singkat|short/.test(t)) return 'ISIAN';
  if (/esai|essay|uraian/.test(t)) return 'ESAI';
  if (/pilihan|ganda|\bpg\b|\bmc\b|multiple/.test(t)) return 'PG';
  return '';
}

/** "B – S  1. Paus …" → "1. (B – S) Paus …"; "(....) 1. Paus …" → "1. Paus …"; "( B ) 1. Paus …" → kuncinya dicatat di kunciDepan. */
function pindahTempatJawab(baris) {
  var PASANGAN = /^(?:[(\[]\s*)?((?:B|Benar|Betul|Ya)\s*(?:[-–—\/|]\s*|\s+)(?:S|Salah|Tidak))(?:\s*[)\]])?\s*(?=\d{1,3}\s*[.)]\s*[^\s\d.,)])/;
  var KOSONG = /^(?:[(\[][\s.…_]*[)\]]|(?:[.…_]\s?){3,}|…+|[(\[]\s*([A-HST]|Benar|Salah|Ya|Tidak)\s*[)\]]|[._…]+\s*([A-HST])\s*[._…]+)\s*(?=\d{1,3}\s*[.)]\s*[^\s\d.,)])/;
  var cocok = [];
  baris.forEach(function (L) {
    var m = !L.kendali && !L.bs && (PASANGAN.exec(L.t) || KOSONG.exec(L.t));
    if (m) cocok.push({ L: L, m: m, n: parseInt(L.t.slice(m[0].length), 10) });
  });
  var urut = cocok.filter(function (x, i) { return i && x.n === cocok[i - 1].n + 1; }).length;
  // "(A) 1. …", "(B) 2. …" adalah daftar pilihan, bukan kunci di depan nomor.
  if (!urut || cocok.every(function (x) { return x.m[1] && x.m[1].length === 1 && x.m[1].charCodeAt(0) - 64 === x.n; })) return baris;
  cocok.forEach(function (x) {
    var L = x.L;
    var nomor = /^\d{1,3}\s*[.)]\s*/.exec(L.t.slice(x.m[0].length))[0];
    var a = x.m[0].length;
    var pasang = PASANGAN.test(L.t);
    var mulai = pasang ? L.t.indexOf(x.m[1]) : 0;
    var potong = [[a, a + nomor.length]].concat(pasang ? [[mulai, mulai + x.m[1].length]] : [], [[a + nomor.length, L.t.length]]);
    var isi = potong.map(function (r) { return L.t.slice(r[0], r[1]); });
    var mk = L.mk && potong.map(function (r) { return L.mk.slice(r[0], r[1]); });
    if (pasang) {
      isi[0] = isi[0].replace(/\s*$/, ' ');
      if (mk) { while (mk[0].length > isi[0].length) mk[0].pop(); while (mk[0].length < isi[0].length) mk[0].push(0); mk[1] = [0].concat(mk[1], [0, 0]); }
      isi[1] = '(' + isi[1] + ') ';
    } else { L.kunciDepan = x.m[1] || x.m[2] || ''; L.tempatDepan = !L.kunciDepan; }
    L.t = isi.join('');
    L.mk = mk ? [].concat.apply([], mk) : null;
  });
  return baris;
}
/**
 * Baris yang terlipat tepat setelah penandanya: "… C) Tidak memerlukan cahaya D)" lalu "Memerlukan karbon dioksida E) …", atau kunci
 * "… 3. C 4." lalu "A, C, E 5. 1945". Penandanya dipindah ke baris berikutnya bila penanda sebelumnya ada di baris yang sama.
 */
function pindahPenandaUjung(baris) {
  baris.forEach(function (L, i) {
    var N = baris[i + 1];
    if (!N || L.kendali || N.kendali || L.tabel || N.tabel || L.bs || N.bs || N.gbr.length || N.kosong || N.h || N.judul) return;
    var m = /\s([*✓✔]?(\(?)([B-Hb-h]|[1-9]\d?)([.)]))$/.exec(L.t);
    if (!m || (m[2] === '(' && m[4] === '.') || /(?:[,&\/–-]|\b(?:dan|atau|serta|nomor|no|huruf|pernyataan|pilihan|s\.?d\.?|sampai|hingga))\s*$/i.test(L.t.slice(0, m.index))) return;
    var berikut = cocokNomorSoal(N.t);
    if (berikut ? !(berikut.n === 1 && /\d/.test(m[3]) && berikut.gaya !== (m[2] ? '()' : m[4])) : awalBarisBaru(N.t)) return;
    var sebelum = /\d/.test(m[3]) ? String(m[3] - 1) : String.fromCharCode(m[3].charCodeAt(0) - 1);
    if (sebelum === '0' || !new RegExp('(?:^|\\s)[*✓✔]?\\' + (m[2] || m[4]) + (m[2] ? sebelum + '\\)' : '')).test(m[2] ? L.t : '') && !new RegExp('(?:^|\\s)[*✓✔]?' + sebelum + '\\' + m[4] + '\\s').test(m[2] ? '' : L.t)) return;
    var mkUjung = L.mk ? L.mk.slice(m.index + 1) : N.mk ? m[1].split('').map(function () { return 0; }) : null;
    L.t = L.t.slice(0, m.index).replace(/\s+$/, '');
    if (L.mk) L.mk = L.mk.slice(0, L.t.length);
    if (mkUjung) N.mk = mkUjung.concat([0], N.mk || N.t.split('').map(function () { return 0; }));
    N.t = m[1] + ' ' + N.t;
  });
  return baris;
}
/** Ganti potongan teks sambil menjaga penanda format per huruf (mk) tetap selaras. */
function gantiSelaras(L, re, ganti) {
  var t = '';
  var mk = L.mk ? [] : null;
  var akhir = 0;
  L.t.replace(re, function (x) {
    var i = arguments[arguments.length - 2];
    var baru = typeof ganti === 'function' ? ganti.apply(null, arguments) : ganti;
    t += L.t.slice(akhir, i) + baru;
    if (mk) { mk = mk.concat(L.mk.slice(akhir, i)); for (var k = 0; k < baru.length; k++) mk.push(L.mk[Math.min(i + k, i + x.length - 1)] || 0); }
    akhir = i + x.length;
    return x;
  });
  if (!akhir) return;
  L.t = t + L.t.slice(akhir);
  if (mk) L.mk = mk.concat(L.mk.slice(akhir));
}
/** Ketikan rapat & hasil OCR: "A.Kutai" → "A. Kutai", "1 . Ibu kota" → "1. Ibu kota", ". . . ." → "....". */
function longgarkanPenanda(L) {
  if (/^[*✓✔]?\(?\s?(?:\d{1,3}|[A-Ha-h])\s+[.)]\s+(?:[A-Z(\d]|[a-z]{3})/.test(L.t)) gantiSelaras(L, /^([*✓✔]?\(?)\s?(\d{1,3}|[A-Ha-h])\s+([.)])/, function (x, a, b, c) { return a + b + c; });
  if (/^[*✓✔]?(?:\(?(?:\d{1,3}|[A-Ha-h])[.)]|[IVX]{1,4}\.)(?=[A-Za-z]{3})/.test(L.t)) gantiSelaras(L, /^[*✓✔]?(?:\(?(?:\d{1,3}|[A-Ha-h])[.)]|[IVX]{1,4}\.)(?=[A-Za-z]{3})/, function (x) { return x + ' '; });
  if (/\. \. \./.test(L.t)) gantiSelaras(L, /\.(?: \.){2,}/g, function (x) { return x.replace(/ /g, ''); });
  // "- [x] B. 3" → "☑ B. 3": kotak centang di depan huruf pilihan.
  if (/^(?:[-•]\s+)?\[\s*[xXvV√✓✔]?\s*\]\s*\(?[A-Ha-h]\s*[.)]\s*\S/.test(L.t)) gantiSelaras(L, /^(?:[-•]\s+)?\[\s*[xXvV√✓✔]?\s*\]\s*/, function (x) { return /[xXvV√✓✔]/.test(x) ? '☑ ' : '☐ '; });
}
/** Perkiraan lebar cetak teks (satuan: lebar huruf rata-rata), untuk mengenali baris yang penuh sampai tepi kanan. */
function lebarTeksImpor(t) {
  var n = 0;
  for (var i = 0; i < t.length; i++) {
    var c = t.charAt(i);
    n += /[iljt.,:;'|!()\[\]\s]/.test(c) ? 0.6 : /[mwMW@%]/.test(c) ? 1.6 : /[A-Z]/.test(c) ? 1.35 : /[frI\-]/.test(c) ? 0.75 : 1;
  }
  return n;
}
/** Judul bagian "SOAL B: ISIAN SINGKAT", "Kelompok II – Benar/Salah", "Part 2: Multiple Choice" → [semua, "B", nama bentuknya] atau null. */
function judulSoalBerhuruf(t) {
  var m = /^(?:soal|kelompok|part|section|paket\s+soal)\s+([A-H]|[IVX]{1,4})\s*[.:\-–—)]\s*(.+)$/i.exec(t) || /^(?:kelompok|part|section)\s+(\d{1,2})\s*[.:\-–—)]\s*(.+)$/i.exec(t);
  return m && namaBentukSoal(m[2]) ? m : null;
}
/** Baris yang memulai hal baru (nomor, pilihan, butir, label, judul, petunjuk), jadi tidak pernah sambungan kalimat di atasnya. */
function awalBarisBaru(t) {
  return /^[|⟦]/.test(t) || /^(?:bagian|sub\s*tes|subtes|section|[IVX]{1,4}\.)\s+\S+(?:\s*$|\s*[.:\-–—)]|\s+[A-Z])/i.test(t) || !!judulSoalBerhuruf(t) || !!cocokNomorSoal(t) || !!cocokOpsiSoal(t) || !!cocokKotakSoal(t) || RE_BUTIR_DAFTAR.test(t) || RE_TANDA_BUTIR.test(t) || RE_LABEL_KUNCI.test(t) || RE_LABEL_BAHAS.test(t) ||
    RE_LABEL_BOBOT.test(t) || RE_LABEL_TIPE.test(t) || RE_SEKSI_KUNCI.test(t) || !!kunciTanpaTitikDua(t) || RE_SEKSI_BAHAS.test(t) || RE_FORMULIR.test(t) || /^[(\[]?[\s.…_]{3,}/.test(t) || (!/^[a-z]/.test(t) && (!!namaBentukSoal(t) || !!labelDariNama(t))) || !!kepalaBs(t) || (/^[A-Z]/.test(t) && (RE_INSTRUKSI.test(t) || RE_STIMULUS.test(t)));
}
/** Sambungkan dua potong baris; kata yang dipenggal ("foto-" + "sintesis") disatukan, kata ulang ("sifat-" + "sifat") tetap. */
function hubungBarisImpor(a, b) {
  var m = /([A-Za-z]+)-$/.exec(a);
  var n = m && /^[a-z]+/.exec(b);
  if (!m) return { a: a, hub: ' ' };
  if (!n || m[1].slice(0, 3).toLowerCase() === n[0].slice(0, 3) || /^(?:non|anti|pra|pasca|semi|multi|sub|pro|ultra|super|se|ke)$/i.test(m[1])) return { a: a, hub: '' };
  return { a: a.slice(0, -1), hub: '' };
}
/**
 * Hasil OCR dan tempelan dari PDF memotong kalimat di tepi kanan halaman. Baris yang jelas terlipat (disambung huruf kecil, atau penuh
 * sampai tepi tanpa tanda akhir kalimat) disatukan lagi; tepi kanannya diperkirakan dari baris-baris yang pasti terlipat.
 */
function sambungBarisTerlipat(baris, teksTempel) {
  var halaman = function (L) { return L.asal && L.asal[0] ? L.asal[0].hal : 0; };
  // "Berilah tanda centang" lalu "(✓) pada semua jawaban yang benar!", atau "Nyatakan benar" lalu "(B) atau salah (S) …": bukan kotak/pilihan.
  var tandaCentang = function (L, N) {
    // "e. (1), (2), dan" lalu "(3)".
    if (/\(\d{1,2}\)\s*(?:,|,?\s*\b(?:dan|atau))$/i.test(L.t) && /^\(\d{1,2}\)\s*(?:$|[.,;]|(?:dan|atau|saja)\b|[*✓✔]?\(?[B-Hb-h]\s*[.)])/i.test(N.t)) return true;
    // "… data berikut: 4, 6, 7," lalu "5.": sambungan deret angka, bukan nomor soal.
    if (/\d\s*(?:[,;]|,?\s*\bdan)$/i.test(L.t) && /^\d{1,4}\s*[.)]?$/.test(N.t)) return true;
    return (/\btanda(?:\s+[A-Za-z]+)?$/i.test(L.t) && /^[(\[]?\s*[✓✔√xXvV]\s*[)\]]?\s+(?:pada|di|untuk)\b/.test(N.t)) ||
      (/\b(?:benar|betul|salah|sesuai|setuju|tepat|ya|tidak)$/i.test(L.t) && /^\(\s*(?:B|S|T|F|Y|TS|TT)\s*\)\s+(?:atau|dan|jika|bila|untuk|pada|setiap|pernyataan|di)\b/.test(N.t));
  };
  // Ujung baris yang mustahil mengakhiri kalimat: "…, nomor" lalu "6–9 isian singkat".
  var menggantung = function (L) { return /(?:,|\b(?:nomor|no|dan|atau|yang|dari|pada|untuk|dengan|oleh|dalam|sebagai|sampai|hingga|karena|bahwa|jika|antara))$/i.test(L.t); };
  var boleh = function (L, N) {
    return !!N && !!L.t && !!N.t && !L.kendali && !N.kendali && !L.tabel && !N.tabel && !L.bs && !N.bs && !N.kosong && !L.h && !N.h && !L.judul && !N.judul && !N.gbr.length && !N.daftar && !N.nomor && (!awalBarisBaru(N.t) || tandaCentang(L, N)) &&
      !/(?:[.?!:;…]|\.{2,}|_{2,}|⟧)["'”’)\]]*$/.test(L.t) && !/^(?:[IVX]{1,4}[.)]\s*)?(?:kunci(?:\s+jawaban)?|jawaban\s+soal|answer\s*key)\b.{0,24}$/i.test(L.t) && !namaBentukSoal(L.t) && !(semuaKapital(L.t) ? !semuaKapital(N.t) : semuaKapital(N.t) && /\s/.test(N.t) && N.t.length > 8) && !/^[(\[][\s.…_]*[)\]]$/.test(N.t);
  };
  var tepi = {};
  var pasti = {};
  baris.forEach(function (L, i) {
    var N = baris[i + 1];
    var h = halaman(L);
    tepi[h] = tepi[h] || [];
    tepi[h].push(lebarTeksImpor(L.t));
    if (boleh(L, N) && /^[a-z]/.test(N.t) && L.t.length >= 30) (pasti[h] = pasti[h] || []).push(lebarTeksImpor(L.t));
  });
  var batas = {};
  Object.keys(tepi).forEach(function (h) {
    var p = (pasti[h] || []).sort(function (a, b) { return b - a; });
    var semua = tepi[h].sort(function (a, b) { return b - a; });
    // Teks tempelan baru dianggap terlipat bila baris-baris yang tersambung huruf kecil itu memang yang terpanjang di teksnya.
    batas[h] = p.length ? (teksTempel && !(p.length >= 2 && p[p.length - 1] >= 0.8 * semua[0]) ? 0 : p[0]) : 0;
  });
  var out = [];
  baris.forEach(function (N) {
    var L = out[out.length - 1];
    var b = L && batas[halaman(L)];
    var kata = /^\S+/.exec(N.t || '');
    // Teks tempelan: "e. (1), (2), dan" lalu "(3)" pasti satu kalimat, walau baris-baris lainnya tidak terlipat.
    var pastiSatu = teksTempel && L && N.t && (tandaCentang(L, N) || (menggantung(L) && !/,$/.test(L.t) && L.t.split(/\s+/).length >= 4));
    if (!L || !(L.lunak || (teksTempel && (b || pastiSatu))) || !boleh(L, N) || !(/^[a-z]/.test(N.t) || menggantung(L) || tandaCentang(L, N) ? !teksTempel || pastiSatu || (b && lebarTeksImpor(L.akhir || L.t) >= 0.75 * b) : b && lebarTeksImpor((L.akhir || L.t) + ' ' + kata[0]) >= 0.97 * b)) { out.push(N); return; }
    var hub = hubungBarisImpor(L.t, N.t);
    if (L.mk || N.mk) {
      var nol = function (t) { return t.split('').map(function () { return 0; }); };
      L.mk = (L.mk || nol(L.t)).slice(0, hub.a.length).concat(nol(hub.hub), N.mk || nol(N.t));
    }
    L.t = hub.a + hub.hub + N.t;
    L.akhir = N.t;
    L.asal = L.asal.concat(N.asal);
  });
  return out;
}
/*
 * Kartu soal sekolah: tiap soal didahului keterangan ("Kompetensi Dasar: …", "Indikator Soal: …", "Level Kognitif: L2", "Nomor Soal: 1",
 * "Bentuk Soal: Isian Singkat"). Keterangannya dibuang; nomor, bentuk soal, isi, kunci, dan pembahasannya dipakai.
 */
var RE_SEL_KARTU = /^(?:(?:nomor|no\.?)\s*(?:butir\s*)?soal|bentuk\s+soal|(?:rumusan\s+)?butir\s+soal|rumusan\s+soal|indikator(?:\s+soal)?|level(?:\s+kognitif)?|kompetensi(?:\s+dasar)?|capaian\s+pembelajaran|materi(?:\s+pokok)?|kunci(?:\s+jawaban)?|stimulus|pembahasan|pedoman\s+penskoran|kartu\s+soal)\s*(?::|$)/i;
var RE_KARTU_SOAL = /^kartu\s+(?:butir\s+)?soal\b/i;
var RE_NOMOR_KARTU = /^(?:nomor|no\b\.?)\s*(?:butir\s*|urut\s*)?(?:soal|butir)(?:\s*:\s*|\s+)(\d{1,3})\s*$/i;
var RE_KET_KARTU = /^(?:kompetensi(?:\s+(?:dasar|inti|yang\s+diuji))?(?:\s*\((?:KD|KI)\))?|KD|KI|CP|TP|ATP|capaian\s+pembelajaran|tujuan\s+pembelajaran|elemen|domain|(?:sub\s*)?materi(?:\s+(?:pokok|pembelajaran|esensial))?|indikator(?:\s+(?:soal|asesmen|pencapaian\s+kompetensi))?|level(?:\s+kognitif)?|(?:ranah|proses|aspek|dimensi)\s+kognitif|tingkat\s+(?:kesukaran|kesulitan)|kelas(?:\s*[\/&]\s*(?:semester|smt|fase))?|fase(?:\s*[\/&]\s*kelas)?|semester|mata\s+pelajaran|mapel|muatan\s+pelajaran|penyusun|penulis\s+soal|nama\s+(?:sekolah|penyusun|guru|penulis)|satuan\s+pendidikan|buku\s+(?:sumber|acuan)|sumber\s+(?:buku|belajar)|alokasi\s+waktu|jenis\s+(?:sekolah|tes|ujian|penilaian)|kurikulum|tahun\s+(?:pelajaran|ajaran)|bahan\s+kelas|jumlah\s+soal|(?:sub\s*)?konten|konteks|keterampilan\s+proses)\s*(?:[:\t]\s*(.*)|\s{2,}(\S.*))?$/i;
var RE_ISI_KARTU = /^(?:(?:rumusan\s+)?(?:butir\s+)?soal|rumusan\s+(?:soal|butir)|stimulus|pertanyaan|pernyataan(?=\s*:\s*\S)|pokok\s+soal|teks\s+soal)\s*(?:[:\t]\s*(.*))?$/i;
/** Naskah tanpa nomor yang tiap soalnya diawali "Soal: …", "Pertanyaan: …", atau "Pernyataan: …" (boleh didahului "Tipe Soal: …"). */
function soalBerlabel(baris) {
  var bernomor = baris.findIndex(function (t) { return !!cocokNomorSoal(t); });
  var awal = [];
  baris.forEach(function (t, i) { if (/^(?:(?:rumusan\s+|butir\s+)?soal|pertanyaan|pernyataan)\s*:\s*(?=\S)(?!\d{1,3}\s*$)/i.test(t)) awal.push(i); });
  return awal.length >= 2 && (bernomor < 0 || bernomor > awal[0]) && awal.slice(1).every(function (z, k) {
    return baris.slice(awal[k] + 1, z).some(function (t) { return RE_LABEL_KUNCI.test(t) || cocokOpsiSoal(t) || RE_LABEL_TIPE.test(t); });
  });
}
function rapikanKartuSoal(baris) {
  var teks = function (L) { return L.kendali || L.bs || L.tabel ? '' : L.t; };
  var n = { kartu: 0, nomor: 0, ket: 0 };
  baris.forEach(function (L, i) {
    var t = teks(L);
    if (RE_KARTU_SOAL.test(t)) n.kartu++;
    else if (RE_NOMOR_KARTU.test(t) || (/^(?:nomor|no\.?)\s*(?:butir\s*)?soal\s*:?$/i.test(t) && baris[i + 1] && /^\d{1,3}$/.test(teks(baris[i + 1])))) n.nomor++;
    else if (/^(?:kompetensi|indikator|level|ranah|proses|capaian|tujuan\s+pembelajaran|KD\b)/i.test(t) && RE_KET_KARTU.test(t)) n.ket++;
  });
  if (!(n.ket && (n.kartu || n.nomor)) && !(n.kartu && n.nomor) && !soalBerlabel(baris.map(teks))) return baris;
  // Label di selnya sendiri: "Nomor Soal ⇥ 3" → "Nomor Soal: 3"; "Kunci Jawaban" lalu "B" di baris berikutnya → "Kunci Jawaban: B".
  var B = [];
  baris.forEach(function (L) {
    var t = teks(L);
    var x = B[B.length - 1];
    if (t === ':') return;
    var m = /^(?:(?:nomor|no\.?)\s*(?:butir\s*)?soal|(?:bentuk|tipe|jenis)\s+soal|kunci(?:\s+jawaban)?|pembahasan|penjelasan|pedoman\s+penskoran|skor|bobot)(?=[\s:]|$)/i.exec(t);
    if (m) {
      var ekor = t.slice(m[0].length);
      var nilai = ekor.replace(/^[\s:]+/, '');
      if (!nilai || /^\s*[\t:]/.test(ekor)) { B.push(nilai ? Object.assign({}, L, { t: m[0] + ': ' + nilai, mk: null }) : L); return; }
    }
    if (x && t && !L.kosong && /^(?:(?:nomor|no\.?)\s*(?:butir\s*)?soal|(?:bentuk|tipe|jenis)\s+soal|kunci(?:\s+jawaban)?)\s*:?$/i.test(teks(x)) && !RE_KET_KARTU.test(t) && !RE_ISI_KARTU.test(t) && !(/^kunci/i.test(teks(x)) && cocokNomorSoal(t))) {
      B[B.length - 1] = Object.assign({}, x, { t: x.t.replace(/\s*:?$/, ': ') + t, mk: null });
      return;
    }
    B.push(L);
  });
  // Baris isi kartu masih akan datang ("Butir Soal: …", "Stimulus: …")?
  var labelIsi = [];
  var ada = false;
  for (var i = B.length - 1; i >= 0; i--) {
    var t0 = teks(B[i]);
    labelIsi[i] = ada;
    if (RE_ISI_KARTU.test(t0)) ada = true;
    else if (RE_KARTU_SOAL.test(t0) || RE_LABEL_KUNCI.test(t0) || cocokOpsiSoal(t0)) ada = false;
  }
  var out = [];
  var urut = 0;
  var kini = null;
  var sudah = false;
  // Kunci yang ditulis di kop kartu, sebelum soalnya, ditaruh setelah isi soal itu.
  var baru = function (tipe) {
    if (kini && kini.mulai && !kini.selesai) kini.kunci.forEach(function (L) { out.push(L); });
    kini = { nomor: 0, tipe: tipe || null, kunci: kini && !kini.mulai && tipe ? kini.kunci : [], siap: false, mulai: false, selesai: false };
  };
  var buangNilai = false;
  baru();
  var mulai = function (L, t) {
    kini.mulai = sudah = true;
    urut = kini.nomor || urut + 1;
    var c = cocokNomorSoal(t);
    var sisa = c && (c.n === urut || !kini.nomor) && c.gaya !== '()' ? c.sisa : t;
    if (c && sisa !== t && !kini.nomor) urut = c.n;
    out.push(Object.assign({}, L, { kendali: 'soal', nomor: urut, t: sisa, mk: L.mk && L.mk.length === L.t.length ? L.mk.slice(L.t.length - sisa.length) : null, kosong: true }));
    if (kini.tipe) out.push(kini.tipe);
  };
  var isikan = function (L) { if (kini.mulai) out.push(L); else mulai(L, L.t); };
  B.forEach(function (L, i) {
    var t = teks(L);
    var m;
    if (!t) {
      if (L.kendali) { baru(); out.push(L); } else if (kini.siap && L.t) isikan(L); else if (kini.mulai || !sudah || L.bs || L.tabel) out.push(L);
      return;
    }
    if ((m = RE_KARTU_SOAL.exec(t))) {
      baru();
      buangNilai = false;
      var sisaJudul = t.slice(m[0].length).replace(/^\s*[:\-–]?\s*/, '');
      var no = /^(?:(?:nomor|no\.?)\s*:?\s*)?(\d{1,3})(?!\d)/i.exec(sisaJudul);
      if (no) kini.nomor = +no[1];
      else if (namaBentukSoal(sisaJudul)) kini.tipe = Object.assign({}, L, { t: 'Tipe: ' + sisaJudul, mk: null, h: 0, judul: false });
      return;
    }
    if ((m = RE_NOMOR_KARTU.exec(t))) {
      if (kini.mulai || (kini.siap && kini.nomor)) baru(kini.mulai ? null : kini.tipe);
      kini.nomor = +m[1];
      kini.siap = true;
      buangNilai = false;
      return;
    }
    if ((m = RE_KET_KARTU.exec(t)) && !(kini.mulai && !kini.selesai)) {
      if (kini.mulai) baru();
      buangNilai = !(m[1] || m[2]);
      return;
    }
    if (RE_LABEL_TIPE.test(t)) {
      if (kini.mulai && kini.selesai) baru();
      buangNilai = false;
      kini.siap = true;
      if (kini.mulai) out.push(L); else kini.tipe = L;
      return;
    }
    if ((m = RE_ISI_KARTU.exec(t))) {
      if (kini.mulai && kini.selesai) baru();
      buangNilai = false;
      kini.siap = true;
      var isi = (m[1] || '').trim();
      if (isi) isikan(Object.assign({}, L, { t: isi, mk: L.mk ? L.mk.slice(L.t.length - isi.length) : null }));
      return;
    }
    // Nilai keterangan yang ditulis di baris/sel berikutnya.
    if (buangNilai) { buangNilai = false; return; }
    if (!kini.mulai) {
      // Kop kartu dan keterangan lain ("Dimensi Pengetahuan: Faktual") sebelum isi soalnya.
      if (RE_LABEL_KUNCI.test(t) && RE_LABEL_KUNCI.exec(t)[2]) { kini.kunci.push(L); return; }
      if (!kini.siap && !cocokNomorSoal(t)) { if (!sudah) out.push(L); return; }
      if (labelIsi[i] && /^[A-Z][A-Za-z\s\/().&-]{2,40}?\s*:\s*\S/.test(t)) return;
    }
    if ((m = /^(?:pedoman\s+penskoran|rubrik(?:\s+(?:penilaian|penskoran))?)\s*:?\s*/i.exec(t))) L = Object.assign({}, L, { t: ('Pembahasan: ' + t.slice(m[0].length)).trim(), mk: null });
    if (kini.mulai && (RE_LABEL_KUNCI.test(L.t) || RE_LABEL_BAHAS.test(L.t) || kunciTanpaTitikDua(L.t))) kini.selesai = true;
    isikan(L);
  });
  baru();
  return out;
}
/** Dua baris atau lebih yang diawali huruf "o"/"O" lalu spasi: bulatan daftar Word yang tersalin sebagai huruf, atau ○ yang terbaca huruf O. → "○ …" */
function bulatanHurufO(baris) {
  var huruf = function (L) { var m = L && !L.kendali && !L.tabel && !L.bs && /^\s*([oO])[\t ]+(?=[^\s=<>+])/.exec(L.t || ''); return m ? m[1] : ''; };
  return baris.map(function (L, i) {
    var h = huruf(L);
    return h && (huruf(baris[i - 1]) === h || huruf(baris[i + 1]) === h) ? Object.assign({}, L, { t: L.t.replace(/^(\s*)[oO]/, '$1○') }) : L;
  });
}
/**
 * Rapikan baris masukan: spasi, nomor halaman, dan baris yang berulang di tiap halaman. Penanda gambar ⟦Gn⟧ tetap di
 * tempatnya (gbr = daftar nomornya); yang mendahului nomor soal/huruf pilihan dipindah ke akhir baris.
 */
function siapkanBarisImpor(masuk, opsi) {
  masuk = bulatanHurufO(masuk || []);
  var out = [];
  var kosong = true;
  // Hasil OCR/konversi Drive memotong kalimat di ujung baris (lunak); pembaca PDF di peramban sudah menyambungnya.
  var lunak = (opsi.sumber === 'pdf' || opsi.sumber === 'gambar') && !opsi.tataLetak;
  rapikanMarkdown(masuk || [], false).forEach(function (L) {
    if (L.kendali && L.kendali !== 'soal') { out.push({ t: '', mk: null, gbr: [], kendali: L.kendali, kosong: kosong, asal: [] }); return; }
    var mentah = String(L.t || '');
    var src = L.mk || null;
    if (opsi.abaikanGambar && mentah.indexOf('⟦') >= 0) { mentah = mentah.replace(PENANDA_GAMBAR, ''); src = null; }
    var t = '';
    var mk = [];
    for (var i = 0; i < mentah.length; i++) {
      var c = mentah.charAt(i);
      if (c === '​' || c === '﻿' || c === '­') continue;
      t += c === ' ' || c === ' ' || c === ' ' ? ' ' : c;
      mk.push(src ? src[i] || 0 : 0);
    }
    var a = 0;
    var b = t.length;
    while (a < b && /\s/.test(t.charAt(a))) a++;
    while (b > a && /\s/.test(t.charAt(b - 1))) b--;
    t = t.slice(a, b);
    mk = src ? mk.slice(a, b) : null;
    if (!t && L.kendali !== 'soal') { kosong = true; return; }
    if (RE_HALAMAN.test(t) || (RE_PENUTUP.test(t) && !/^(?:_\s*){5,}$/.test(t)) || RE_KAKI_FORMULIR.test(t)) return;
    var depan = /^(?:⟦G\d+⟧\s*)+/.exec(t);
    if (depan && depan[0].length < t.length) {
      var sisa = t.slice(depan[0].length);
      if (cocokNomorSoal(sisa) || cocokOpsiSoal(sisa) || RE_LABEL_BAHAS.test(sisa) || RE_LABEL_KUNCI.test(sisa)) {
        var tanda = depan[0].replace(/\s+/g, '');
        t = sisa + ' ' + tanda;
        if (mk) { mk = mk.slice(depan[0].length); while (mk.length < t.length) mk.push(0); }
      }
    }
    out.push({
      t: t, mk: mk, gbr: idGambarDalam(t), h: L.h || 0, judul: !!L.judul, daftar: L.daftar || null, otomatis: !!L.otomatis, kendali: L.kendali || null, nomor: L.nomor, kosong: kosong,
      apung: !!L.apung, tabel: /^\|.*\|$/.test(t), asal: L.asal || [], lunak: !!L.lunak || lunak, bs: L.bs || null,
    });
    kosong = false;
  });
  out = rapikanKartuSoal(out);
  out.forEach(function (L) { if (!L.kendali && !L.tabel) longgarkanPenanda(L); });
  out = pindahPenandaUjung(out);
  // Hasil OCR/konversi Drive memuat kop & kaki di tiap halaman; pembaca PDF di peramban sudah membuangnya.
  if (out.some(function (L) { return L.lunak; })) {
    var hitung = {};
    out.forEach(function (L, i) {
      if (!L.lunak || L.t.length < 8 || L.gbr.length) return;
      var hal = L.asal && L.asal[0] ? L.asal[0].hal : 0;
      // Tanpa nomor halaman, kalimat yang berulang (bacaan, perintah) dibiarkan; hanya baris mirip kop/kaki yang dihitung.
      if (!hal && (/[.,;]$/.test(L.t) || (L.t.length > 60 && !semuaKapital(L.t)))) return;
      var h = hitung[L.t] || (hitung[L.t] = { n: 0 });
      if (!h.n || (hal ? h.hal !== hal : i - h.i >= 12)) { h.n++; h.hal = hal; h.i = i; }
    });
    out = out.filter(function (L) { return !(L.lunak && hitung[L.t] && hitung[L.t].n >= 3 && !awalBarisBaru(L.t) && !RE_STIMULUS.test(L.t) && !/[!?:…]$|\.{2,}$/.test(L.t)); });
  }
  if (opsi.sumber === 'teks' || out.some(function (L) { return L.lunak; })) out = sambungBarisTerlipat(out, opsi.sumber === 'teks');
  return pindahTempatJawab(urutkanLajurImpor(out));
}

/**
 * Pilihan yang ditulis sekali untuk beberapa soal (UTBK lama): "Soal nomor 11–15: (A) jika (1), (2), dan (3) benar …" atau hubungan
 * sebab–akibat. Baris petunjuk dan pilihannya diganti satu penanda {kendali: 'bersama'} berisi pilihan-pilihan dan rentang nomornya.
 */
function ambilOpsiBersama(B) {
  var RE_JIKA = /^(?:jika|bila|apabila|kalau)\b\s*/i;
  var syarat = function (t) { return RE_JIKA.test(t) && /\b(?:benar|salah|tepat|betul)\b/i.test(t) && /\d|\b(?:pernyataan|alasan|semua|pilihan)/i.test(t); };
  var out = [];
  for (var i = 0; i < B.length; i++) {
    var L = B[i];
    var daftar = [];
    var depan = '';
    var z = i;
    if (!L.kendali && !L.tabel && !L.bs) {
      var o = cocokOpsiSoal(L.t);
      if (o && o.i === 0 && syarat(L.t.slice(o.awal))) {
        for (; z < B.length && z <= i + 12 && !B[z].kendali; z++) {
          var x = cocokOpsiSoal(B[z].t);
          if (x && x.i === daftar.length) {
            var lanjut = pecahOpsiSebaris(B[z].t, x.awal, daftar.length + 1, x.besar);
            [{ awal: x.awal }].concat(lanjut).forEach(function (y, k) { daftar.push(B[z].t.slice(y.awal, k < lanjut.length ? lanjut[k].pos : B[z].t.length)); });
          } else if (/^[a-z(]/.test(B[z].t) && !cocokNomorSoal(B[z].t)) daftar[daftar.length - 1] += ' ' + B[z].t;
          else break;
        }
        z--;
      } else {
        var p = cariOpsiSebaris(L.t);
        if (p) { depan = L.t.slice(0, p.daftar[0].pos).trim(); daftar = p.daftar.map(function (y, k) { return L.t.slice(y.awal, k + 1 < p.daftar.length ? p.daftar[k + 1].pos : L.t.length); }); }
      }
    }
    if (daftar.length < 3 || daftar.filter(syarat).length < daftar.length - 1) { out.push(L); continue; }
    var n = out.length;
    while (n > 0 && out.length - n < 5 && !out[n - 1].kendali && !out[n - 1].tabel && !cocokNomorSoal(out[n - 1].t) && !cocokOpsiSoal(out[n - 1].t) && !RE_LABEL_KUNCI.test(out[n - 1].t) && !RE_LABEL_BAHAS.test(out[n - 1].t) &&
      /petunjuk|\bpilih|\bjawab|soal\s+(?:nomor|no\b)|digunakan|\bsebab\b|\balasan\b/i.test(out[n - 1].t)) n--;
    var petunjuk = out.slice(n).map(function (y) { return y.t; }).concat(depan || []).join(' ');
    var r = RE_RENTANG_SOAL.exec(petunjuk);
    // Tanpa petunjuk atau rentang nomor, ini pilihan milik soal di atasnya sendiri.
    if (!r && !/petunjuk/i.test(petunjuk)) { out.push(L); continue; }
    out.length = n;
    out.push({ t: '', mk: null, gbr: [], kendali: 'bersama', kosong: L.kosong, asal: [], bersama: {
      opsi: daftar.map(function (t) { t = t.trim().replace(RE_JIKA, '').replace(/[\s;.,]+$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); }),
      a: r ? +r[1] : 0, z: r ? +r[2] : 0, petunjuk: petunjuk,
    } });
    i = z;
  }
  return out;
}

/**
 * Urai baris dokumen/tempelan menjadi soal.
 *   masuk: [{t, mk?, h?, judul?, daftar?, kendali?, nomor?}] (lihat bacaDocx/bacaXlsx/barisTeksImpor)
 *   opsi:  {sumber: 'docx'|'pdf'|'gambar'|'xlsx'|'teks', abaikanGambar, tataLetak: paragraf sudah utuh (bacaPdf)}
 * Hasil: {soal, bagian, judul, mapel, durasiMenit, petunjuk, peringatan, kunciTakTerpakai}
 *   soal[i]: {tipe, pertanyaan, opsi, kunci, kunciJamak, poinOpsi, bobot, pembahasan, bagian, nomorAsli, gambar: [id], perluCek: [alasan], sumberKunci, asal}
 *   Letak gambar di soal/pilihan/pembahasan ditandai [GAMBAR n] (n = urutan dalam gambar); satu gambar di akhir soal tanpa tanda.
 */
function uraiSoal(masuk, opsi) {
  opsi = opsi || {};
  var B = ambilOpsiBersama(siapkanBarisImpor(masuk, opsi));
  var hasil = { soal: [], bagian: [], judul: '', mapel: '', durasiMenit: null, petunjuk: '', peringatan: [], kunciTakTerpakai: 0 };
  var stimulus = function (t) { return RE_STIMULUS.test(t.replace(/^(?:⟦G\d+⟧\s*)+/, '')); };
  var barisNomor = B.filter(function (L) { return !L.kendali && ((L.bs && L.bs.no) || nomorSoalBaris(L.t)); });
  // Satu nomor saja pun cukup bila sebelumnya belum ada soal lain (dokumen berisi satu soal).
  var tunggalBernomor = barisNomor.length === 1 && !barisNomor[0].bs && cocokNomorSoal(barisNomor[0].t).n === 1 &&
    !B.slice(0, B.indexOf(barisNomor[0])).some(function (L) { return cocokOpsiSoal(L.t) || RE_LABEL_KUNCI.test(L.t) || /\?\s*$|\.{3,}\s*$|…\s*$/.test(L.t); });
  var bernomor = B.some(function (L) { return L.kendali === 'soal'; }) || barisNomor.length >= 2 || tunggalBernomor;
  var st = {
    blok: null, zona: 'pembuka', bagian: '', bentuk: '', bentukBagian: '', rentang: [], tabelBs: null, bersama: null, setelahBagian: false, tolak: null, gayaTolak: '', daftarTolak: null, gaya: '', grup: 0, nomorTerakhir: null,
    antara: null, wacana: [], kunci: [], grupKunci: 0, grupKunciBaru: false, kunciTerakhir: null, pembuka: [], catatan: [], modePetunjuk: false, nPetunjuk: 0, daftarBlok: [],
    zonaBahas: false, soalUlang: false, kunciMentah: [], lewati: -1,
  };

  var blokBaru = function (n) {
    return {
      nomor: n, grup: st.grup, bagian: st.bagian, teks: [], opsi: [], pernyataan: [], kunci: [], bahas: [], bobot: null, tipe: '', mode: null, hurufBesar: true, tertutup: false, asal: [],
      bentuk: st.bentuk, labelBagian: st.labelBagian || null, kotak: [], butir: [], tempat: 0, label: null, formulir: '',
      bersama: st.bersama && (!st.bersama.a || (n >= st.bersama.a && n <= st.bersama.z)) ? st.bersama.opsi : null,
    };
  };
  /** Sudah punya pilihan, pernyataan, kunci, atau tempat jawaban — baris berikutnya boleh memulai hal baru. */
  var lengkapBlok = function (b) {
    return !b || !!b.pasangan || b.opsi.length >= 2 || b.pernyataan.length > 0 || b.kunci.length > 0 || b.tertutup || b.kotak.length >= 2 || b.tempat > 0;
  };
  var tutupBlok = function () {
    if (!st.blok) return;
    st.daftarBlok.push(st.blok);
    st.nomorTerakhir = st.blok.nomor;
    st.blok = null;
  };
  /** "A. Pilihlah jawaban yang tepat!" / "B. URAIAN" — judul bagian, bukan pilihan jawaban. */
  /** Gaya huruf pilihan pada awal baris: "A." → ".", "A)" → ")", "(A)" → "(". */
  var gayaHuruf = function (t) { var m = /^\s*[*✓✔☑✅]?\s*(\(?)\s*[A-Ha-h]\s*([.)])/.exec(t); return m ? m[1] || m[2] : ''; };
  var judulBerhuruf = function (i) {
    var m = /^([A-H])\s*[.)]\s+(.+)$/.exec(B[i].t);
    if (!m) return null;
    // Huruf yang meneruskan pilihan soal sebelumnya baru dianggap judul bila kalimatnya jelas menunjuk soal-soal berikutnya.
    var urut = st.blok && st.blok.opsi.length && st.blok.hurufBesar && st.blok.opsi.length === m[1].charCodeAt(0) - 65 && (!st.blok.gayaOpsi || st.blok.gayaOpsi === gayaHuruf(B[i].t));
    var bernama = namaBentukSoal(m[2]) || labelDariNama(m[2]);
    if (!(bernama || (RE_INSTRUKSI.test(m[2]) && (RE_TUNJUK_SOAL.test(m[2]) || ((!urut || (bentukDariPetunjuk(m[2]) && !st.blok.opsi.some(function (x) { return /!$/.test(x.teks); }))) && /[!.:]$/.test(m[2])))))) return null;
    for (var j = i + 1; j < B.length && j <= i + 3; j++) {
      var o = cocokOpsiSoal(B[j].t);
      if (o && o.i === m[1].charCodeAt(0) - 64) return null;
      if (B[j].kendali || B[j].bs || cocokNomorSoal(B[j].t) || soalSetelahWacana(j, bernama)) return m;
    }
    return null;
  };
  var adaOpsiSetelah = function (i) {
    if (cariOpsiSebaris(B[i].t)) return true;
    var g = cocokNomorSoal(B[i].t);
    var butir = 0;
    for (var j = i + 1; j < B.length && j <= i + 14 + butir; j++) {
      var L = B[j];
      var c = !L.kendali && cocokNomorSoal(L.t);
      // "(1) Paus … (2) Hiu …" di dalam soal nomor "1." bukan soal berikutnya.
      if (c && g && c.gaya !== g.gaya && c.n === butir + 1) { butir++; if (cariOpsiSebaris(L.t)) return true; continue; }
      if (L.kendali || c) return false;
      var o = cocokOpsiSoal(L.t);
      if (o && o.i === 0) return !judulBerhuruf(j);
    }
    return false;
  };
  /** Baris j membuka bacaan ("Teks berikut untuk soal nomor 4–5."; umum = juga "Perhatikan …"): soalnya baru muncul sesudah bacaan itu. */
  var soalSetelahWacana = function (j, umum) {
    if (B[j].kendali || !(rentangWacana(B[j].t) || (umum && stimulus(B[j].t)))) return false;
    for (var k = j + 1; k < B.length && k <= j + 25; k++) {
      if (B[k].kendali === 'soal' || B[k].bs || cocokNomorSoal(B[k].t)) return true;
      if (B[k].h || B[k].judul || cocokOpsiSoal(B[k].t)) return false;
    }
    return false;
  };
  var soalSegera = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 3; j++) {
      if (B[j].kendali === 'soal' || B[j].bs || cocokNomorSoal(B[j].t)) return true;
      if (B[j].h || B[j].judul) return false;
      if (soalSetelahWacana(j)) return true;
    }
    return false;
  };
  var daftarHurufSetelah = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 3; j++) {
      var e = uraiEntriKunci(B[j].t.slice(awalanBagianKunci(B[j].t)));
      if (e && (e.length >= 2 || /^[A-Ha-h]$/.test(e[0].v))) return true;
    }
    return false;
  };
  var barisBerikutDaftarKunci = function (i) {
    if (daftarHurufSetelah(i)) return true;
    var rapat = B[i + 1] && !B[i + 1].kendali && uraiKunciRapat(B[i + 1].t, i + 1);
    if (rapat && rapat.length > 1 && rapat[0].n === (st.daftarBlok[0] || st.blok || {}).nomor) return true;
    // Daftar kunci berisi kata/kalimat: nomornya mulai dari 1 lagi dan berakhir pada nomor soal terakhir.
    var n = 0;
    for (var k = i + 1; k < B.length && !B[k].kendali; k++) {
      var c = cocokNomorSoal(B[k].t);
      if (c && c.n === n + 1) n = Math.max(n + 1, (uraiKunciRapat(B[k].t, k) || []).reduce(function (a, x) { return x.n === a + 1 ? x.n : a; }, n));
      else if (k === i + 1) return false;
      else if (!c) {
        var tengah = new RegExp('\\s' + (n + 1) + '\\s*[.)]\\s+\\S').exec(B[k].t);
        if (tengah) (uraiKunciRapat(B[k].t.slice(tengah.index + 1), k) || []).forEach(function (x) { if (x.n === n + 1) n++; });
      }
    }
    return n > 1 && !!st.blok && n === st.blok.nomor;
  };

  var bagianBaru = function (nama, catatan) {
    st.bentukBagian = gabungBentuk(bentukDariPetunjuk(nama), catatan ? bentukDariPetunjuk(catatan) : '');
    st.bentuk = st.bentukBagian;
    st.labelBagian = labelDariNama(nama.replace(/^(?:[IVX]{1,4}|[A-H])\s*[.)]\s+/, '')) || labelBsDariTeks(nama) || (catatan ? labelBsDariTeks(catatan) : null);
    if (st.bersama && !st.bersama.a) st.bersama = null;
    nama = rapikanNamaBagian(nama);
    if (!nama) return;
    tutupBlok();
    if (st.zona === 'kunci') st.zona = 'antara';
    st.bagian = nama;
    if (hasil.bagian.indexOf(nama) < 0) hasil.bagian.push(nama);
    st.setelahBagian = true;
    st.tolak = null;
    if (st.zona !== 'pembuka') st.zona = 'antara';
    if (catatan) st.catatan.push(catatan);
  };
  var cocokBagian = function (L, i) {
    var t = L.t;
    var m;
    if ((m = /^(?:bagian|sub\s*tes|subtes|section)\s*[:=]\s*(.+)$/i.exec(t))) return { nama: m[1] };
    if (t.length > 160) return null;
    var lengkap = lengkapBlok(st.blok);
    var segera = lengkap || soalSegera(i);
    var dariTeks = function (isi, cadangan) {
      isi = isi.trim();
      if (!isi) return { nama: cadangan };
      if (namaBentukSoal(isi)) return { nama: namaBagianBentuk(isi) };
      if (isi.length <= 40 && !RE_INSTRUKSI.test(isi)) return { nama: isi };
      return { nama: namaBagianDariPetunjuk(isi, cadangan), catatan: isi };
    };
    if ((m = /^bagian\s+([A-Z]|[IVX]{1,4}|\d{1,2})\s*(?:$|[.:\-–—)]\s*(.*)$)/i.exec(t)) && (lengkap || semuaKapital(t) || namaBentukSoal(m[2] || '') || labelDariNama(m[2]) || (segera && L.kosong))) return dariTeks(m[2] || '', 'Bagian ' + m[1].toUpperCase());
    if ((m = judulSoalBerhuruf(t))) return dariTeks(m[2], 'Bagian ' + m[1].toUpperCase());
    if ((m = /^([IVX]{1,4})\s*[.)]\s+(.+)$/.exec(t)) && (semuaKapital(m[2]) || namaBentukSoal(m[2]) || (segera && RE_INSTRUKSI.test(m[2])))) return dariTeks(m[2], 'Bagian ' + m[1]);
    if ((m = judulBerhuruf(i))) return dariTeks(m[2], 'Bagian ' + m[1]);
    if (namaBentukSoal(t) && !RE_LABEL_TIPE.test(t) && !/^[A-Ha-h]\s*[.)]/.test(t) && (segera || semuaKapital(t))) return { nama: namaBagianBentuk(t) };
    if (segera && semuaKapital(t) && labelDariNama(t)) return { nama: t };
    if (L.tabel || L.gbr.length || cocokNomorSoal(t) || cocokOpsiSoal(t) || !soalSegera(i)) return null;
    // Nama subtes di antara soal: "TES KARAKTERISTIK PRIBADI", "Penalaran Umum"; nama mapel hanya bila kapital atau didahului baris kosong.
    var sebelum = i ? B[i - 1].t.replace(/\s*[*✓✔√]$/, '') : '';
    if (/^[A-Z]/.test(t) && RE_NAMA_TOPIK_TES.test(t) && B[i + 1] && (B[i + 1].kendali === 'soal' || cocokNomorSoal(B[i + 1].t) || RE_INSTRUKSI.test(B[i + 1].t)) &&
      !RE_NAMA_TOPIK_TES.test(sebelum) && !/^(?:kunci(?:\s+jawaban)?|jawab(?:an)?|answers?|ans|key)\s*[:=]?$/i.test(sebelum)) return { nama: t };
    if (RE_NAMA_SUBTES.test(t) || ((semuaKapital(t) || L.kosong) && RE_NAMA_MAPEL.test(t))) return { nama: t };
    return null;
  };

  var mulaiKunci = function () {
    tutupBlok();
    if (st.zona === 'pembuka') selesaiPembuka();
    if (st.antara) simpanAntara(true);
    if (st.kunci.length) st.grupKunciBaru = true;
    st.zona = 'kunci';
    st.zonaBahas = false;
  };
  /** Bagian "PEMBAHASAN" setelah daftar kunci atau setelah soal terakhir (nomornya mulai dari awal lagi). */
  var seksiBahas = function (i) {
    if (!RE_SEKSI_BAHAS.test(B[i].t)) return false;
    if (st.zona === 'kunci') return true;
    var awal = st.daftarBlok[0] || st.blok;
    for (var j = i + 1; awal && j < B.length && j <= i + 3; j++) {
      var c = cocokNomorSoal(B[j].t);
      if (c) return c.n <= awal.nomor && !(st.blok && c.n === st.blok.nomor + 1);
    }
    return false;
  };
  /** Kunci bernomor n yang belum mendapat pembahasan. */
  var kunciBelumDibahas = function (n) {
    return st.kunci.filter(function (x) { return x.n === n && !x.dibahas; })[0];
  };
  var tambahEntri = function (e) {
    var akhir = st.kunci[st.kunci.length - 1];
    if (akhir && (e.n <= akhir.n || st.grupKunciBaru)) st.grupKunci++;
    st.grupKunciBaru = false;
    var isi = isiEntriKunci(e.v);
    // Di bagian pembahasan, kalimat panjang setelah nomor adalah pembahasannya, bukan kuncinya.
    if (st.zonaBahas && !isi.bahas.length && isi.v.length > 40 && !/^[(\[]?[A-Ha-h][.)\]]\s/.test(isi.v)) isi = { v: '', bahas: [isi.v] };
    var x = { n: e.n, v: isi.v, bahas: isi.bahas, grup: st.grupKunci, dibahas: st.zonaBahas };
    st.kunci.push(x);
    st.kunciTerakhir = x;
  };
  var seksiKunci = function (i) {
    var m = RE_SEKSI_KUNCI.exec(B[i].t);
    if (!m) {
      var ej = st.blok && /^(?:jawab(?:an)?|answers?|ans|keys?|kj)\s*[:=]\s*(?=\S)/i.test(B[i].t) && uraiEntriKunci(B[i].t.replace(/^[^:=]*[:=]\s*/, ''));
      if (ej && ej.length >= 2 && ej[ej.length - 1].n === st.blok.nomor && ej[0].n < st.blok.nomor && st.daftarBlok.filter(function (b) { return !b.kunci.length && ej.some(function (e) { return e.n === b.nomor; }); }).length === ej.length - 1) return ej;
      var e1 = /^(?:daftar\s+)?jawaban\s*:?$/i.test(B[i].t) && B[i + 1] && !B[i + 1].kendali && uraiEntriKunci(B[i + 1].t.slice(awalanBagianKunci(B[i + 1].t)));
      return e1 && (e1.length > 1 || (/^[A-Ha-h]$/.test(e1[0].v) && B[i + 2] && (uraiEntriKunci(B[i + 2].t.slice(awalanBagianKunci(B[i + 2].t))) || []).length)) ? [] : null;
    }
    var sisa = m[2].replace(/^(?:(?:dan|&)\s*pembahasan\b)?\s*(?:(?:soal\s+)?(?:pilihan\s+ganda(?:\s+kompleks)?|pg|esai|essay|uraian|isian(?:\s+singkat)?|benar[\s\-/]*salah|tkp|twk|tiu|bagian\s+\S+)|\([^)]*\))?\s*/i, '');
    var titikDua = /^[:.\-–]/.test(sisa);
    sisa = sisa.replace(/^[:.\-–]\s*/, '');
    if (!sisa) {
      if (titikDua && st.blok && !barisBerikutDaftarKunci(i)) return null;
      return [];
    }
    var e = uraiEntriKunci(sisa);
    if (e && (e.length >= 2 || /^\d/.test(sisa))) return e;
    // "KUNCI JAWABAN PAKET A", "KUNCI JAWABAN ULANGAN HARIAN IPA" yang langsung diikuti daftar kuncinya.
    return !titikDua && sisa.length <= 80 && daftarHurufSetelah(i) ? [] : null;
  };
  /**
   * "Kunci: 1. B 2. S 3. B" (sebaris atau menurun) di bawah soal berpernyataan: nomornya menunjuk pernyataan soal itu, bukan
   * daftar kunci semua soal. → banyaknya baris yang dipakai, 0 bila memang daftar kunci.
   */
  var kunciSendiri = function (i, entri) {
    var b = st.blok;
    if (!b || b.kunci.length) return 0;
    var n = b.pernyataan.length || (b.opsi.length > 1 ? b.opsi.length : 0) || (butirPernyataan(b.teks) || { isi: [] }).isi.length;
    var nilai = function (v) { return /^[BSTFY]$/.test(v) || kataKunciBs(v).length === 1; };
    var daftar = entri.slice();
    var akhir = i;
    while (daftar.length < n && B[akhir + 1] && !B[akhir + 1].kendali) {
      var e = uraiEntriKunci(B[akhir + 1].t);
      if (!e || e[0].n !== daftar.length + 1 || !nilai(e[0].v)) break;
      daftar = daftar.concat(e);
      akhir++;
    }
    if (n < 2 || daftar.length !== n || !daftar.every(function (x, j) { return x.n === j + 1 && nilai(x.v); })) return 0;
    var c = B[akhir + 1] && !B[akhir + 1].kendali && cocokNomorSoal(B[akhir + 1].t);
    if (c && ((c.n === n + 1 && c.n !== b.nomor + 1) || c.sisa.length <= 3 || nilai(c.sisa) || (uraiEntriKunci(B[akhir + 1].t) || []).length > 1)) return 0;
    return (c && c.n === b.nomor + 1) || st.daftarBlok.length + 1 !== n || st.daftarBlok.some(function (x) { return x.kunci.length; }) ? akhir - i + 1 : 0;
  };
  /** Isi kunci itu sebenarnya kalimat soalnya yang ditulis ulang? */
  var soalBernomorSama = function (x) {
    var polos = function (t) { return t.toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var v = polos(x.v);
    return v.length > 8 && st.daftarBlok.some(function (b) { return b.nomor === x.n && polos(b.teks.join('')).indexOf(v) >= 0; });
  };
  /**
   * Satu entri yang sebenarnya beberapa kunci dengan spasi tunggal (hasil OCR, tempelan dari PDF): "1. Karena air laut … 2. A, C, E 3. B".
   * Dipecah bila nomornya berurutan (soal uraian boleh dilompati), gayanya sama, soalnya memang ada, dan tidak ditulis lagi di baris berikutnya.
   */
  var uraiKunciRapat = function (t, i) {
    var e = uraiEntriKunci(t);
    var gaya = /^\d{1,3}\s*([.)])/.exec(t);
    var x = e && e[e.length - 1];
    if (!e || !gaya || x.v.length <= 3 || new RegExp('(?:^|\\s)1\\s*\\' + gaya[1]).test(x.v)) return e;
    var bernomor = function (n) { return st.daftarBlok.concat(st.blok || []).filter(function (b) { return b.nomor === n; }); };
    var tanpaKunci = function (b) { return b.kunci.length || (!b.opsi.length && !b.pernyataan.length && !/\.{3,}|…|_{3,}/.test(b.teks.join(' '))); };
    for (var n = x.n + 1, akhir = x.n + 60; n <= akhir; n++) {
      var soal = bernomor(n);
      if (!soal.length) break;
      var m = new RegExp('(^|\\s)' + n + '\\s*\\' + gaya[1] + '(?:\\s+(?=\\S)|$)').exec(x.v);
      if (!m && soal.every(tanpaKunci)) continue;
      if (!m || m.index === 0) break;
      var lanjut = { n: n, v: x.v.slice(m.index + m[0].length) };
      x.v = x.v.slice(0, m.index).replace(/[\s;,|]+$/, '');
      e.push(lanjut);
      x = lanjut;
    }
    var c = e.length > 1 && B[i + 1] && !B[i + 1].kendali && cocokNomorSoal(B[i + 1].t);
    return c && c.gaya === gaya[1] && c.n > e[0].n && c.n <= x.n ? uraiEntriKunci(t) : e;
  };
  /**
   * Baris bernomor di daftar kunci yang berisi jawaban bagian a, b, c ("1. a. 17 b. 12", "2. Ciri mamalia:" lalu "a. menyusui"),
   * bukan soal baru yang diikuti pilihan jawaban.
   */
  var jawabanBerhuruf = function (i, isi) {
    var tanya = function (t) { return /\?|\.{3,}|…|_{3,}|!\s*$/.test(t) || RE_KATA_ESAI.test(t); };
    var m = /^[(\[]?[Aa]\s*[.)\]]\s*(?=\S)/.exec(isi);
    if (m) return !tanya(isi.slice(m[0].length));
    if (tanya(isi) || RE_STIMULUS.test(isi)) return false;
    // Semua soal bernomor itu sudah berkunci: ini soal paket berikutnya ("PAKET B" lalu "1. Ibu kota Prancis", "a. Lyon", …).
    var nomor = (cocokNomorSoal(B[i].t) || {}).n;
    var bernomorSama = function (d) { return d.filter(function (x) { return (x.nomor || x.n) === nomor; }).length; };
    if (bernomorSama(st.daftarBlok.concat(st.blok || [])) <= bernomorSama(st.kunci)) return false;
    var n = 0;
    for (var j = i + 1; j < B.length && !B[j].kendali && !cocokNomorSoal(B[j].t); j++) {
      var o = cocokOpsiSoal(B[j].t);
      if (o && o.i === n) n++;
      else if (tanya(B[j].t)) return false;
    }
    return n > 0 && (n < 3 || /:$/.test(isi));
  };
  /** Kunci-kunci dari satu baris daftar; `gantung`: baris itu berakhir di tengah kunci jamak ("… 3. A, C,"), pemisahnya sudah dibuang. */
  var tambahDaftar = function (e, t) {
    e.forEach(tambahEntri);
    st.kunciTerakhir.gantung = RE_KUNCI_GANTUNG.test(t) && !/[,;&]$|\bdan$/.test(st.kunciTerakhir.v);
    st.kunciTerakhir.polos = /^\d{1,3}\s+[^\s.):=\-–]/.test(t);
    return true;
  };
  var barisKunci = function (i) {
    var L = B[i];
    var t = L.t;
    var m;
    if (!st.kunci.length && t) st.kunciMentah.push(t);
    // "No 1 2 3 4 5" lalu "Kunci B A C A B" di bawahnya (tabel mendatar yang garisnya hilang).
    m = /^(?:no(?:mor)?\b\.?(?:\s+soal)?\s*:?\s*)?(\d{1,3}(?:[\s|]+\d{1,3}){2,})$/i.exec(t);
    var kolom = m && m[1].split(/[\s|]+/);
    var isiKolom = kolom && kolom.every(function (x, j) { return !j || +x === kolom[j - 1] - 0 + 1; }) && B[i + 1] && !B[i + 1].kendali && hurufBerurut(B[i + 1].t.replace(/^(?:kunci(?:\s+jawaban)?|jawaban|jawab|jwb|kj)\b\.?\s*:?\s*/i, ''), kolom.length);
    if (isiKolom) { isiKolom.forEach(function (v, j) { tambahEntri({ n: +kolom[j], v: v }); }); st.kunciTerakhir = null; st.lewati = i + 1; return true; }
    var c = cocokNomorSoal(t);
    // Nomor yang diikuti pilihan berarti soal lagi, kecuali memang kunci berbutir ("2. A. Benar, B. Salah" atau "32." dengan a, b, c)
    // yang meneruskan daftar kunci untuk nomor yang soalnya sudah ada.
    var lanjutan = c && st.kunciTerakhir && c.n === st.kunciTerakhir.n + 1 && st.daftarBlok.some(function (b) { return b.nomor === c.n; });
    if (seksiBahas(i)) { st.zonaBahas = true; st.kunciTerakhir = null; return true; }
    if (c && c.sisa.length > 3 && !lanjutan && !kunciBenarSalah(c.sisa) && !kataKunciBs(c.sisa).length && !jawabanBerhuruf(i, c.sisa) && adaOpsiSetelah(i)) { st.zona = 'antara'; st.kunciTerakhir = null; st.soalUlang = true; return false; }
    var sudah = c && st.zonaBahas && kunciBelumDibahas(c.n);
    if (sudah) {
      // Pembahasan untuk nomor yang kuncinya sudah ada di daftar: "1. Jawaban: A" tidak perlu diulang.
      var isi = isiEntriKunci(c.sisa);
      isi.v = isi.v.replace(/^[(\[]?([A-Ha-h])[.)\]:]\s+/, function (x, h) { return h.toUpperCase() === sudah.v.trim().toUpperCase() ? '' : x; });
      sudah.dibahas = true;
      sudah.bahas = sudah.bahas.concat(isi.bahas);
      if (isi.v && isi.v.toUpperCase().replace(/[^A-Z0-9]/g, '') !== sudah.v.toUpperCase().replace(/[^A-Z0-9]/g, '')) sudah.bahas.push(isi.v);
      st.kunciTerakhir = sudah;
      return true;
    }
    // Lanjutan baris yang terlipat: "… 3. C   4." lalu "A, C, E   5. 1945", atau "… 4. A, C," lalu "E   5. 1945".
    var kt = st.kunciTerakhir;
    var butir = kt && c && c.n > 1 && /^\(?1\s*[.)]/.test(kt.v) && /(?:^|[\s,;])(\(?)(\d{1,2})\s*([.)])\s*\S+[\s,;]*$/.exec(kt.v);
    if (butir && !(+butir[2] + 1 === c.n && (butir[1] ? '()' : butir[3]) === c.gaya && c.n !== kt.n + 1)) butir = null;
    // "B. 1. B 2. S": huruf bagian di depan nomornya, bukan sambungan kunci bagian sebelumnya.
    var berawalan = awalanBagianKunci(t);
    if (berawalan && kt && /(?:[,;&]|\bdan)$/.test(kt.v)) berawalan = 0;
    if (kt && !berawalan && (!c || butir) && !st.zonaBahas && !RE_LABEL_BAHAS.test(t) && !RE_LABEL_KUNCI.test(t)) {
      var ml = new RegExp('(^|\\s)' + (kt.n + 1) + '\\s*[.)]\\s*\\S').exec(t);
      // "3. A, C," lalu "D   6. Paris": sisa kunci nomor 3, lalu nomor yang melompati uraian tanpa kunci.
      var ls = !ml && (kt.gantung || /(?:[,;&]|\bdan)$/.test(kt.v)) && RE_SISA_KUNCI.exec(t);
      var awal = ml ? ml.index + ml[1].length : ls && ls[2] > kt.n && ls[2] - kt.n <= 30 ? ls[1].length : -1;
      var el = awal >= 0 && uraiKunciRapat(t.slice(awal), i);
      if (el && (ls || el[0].n === kt.n + 1)) {
        kt.v = (kt.v + (kt.gantung && awal ? ', ' : ' ') + t.slice(0, awal)).trim();
        return tambahDaftar(el, t);
      }
      if (kt.gantung && RE_KUNCI_LEPAS.test(t)) { kt.v += ', ' + t; return true; }
      if ((butir || /(?:^|[,;&]|\bdan)$/.test(kt.v)) && (t.length <= 60 || (!kt.v && !kt.bahas.length)) && !L.h && (!namaBentukSoal(t) || (!kt.v && kunciBenarSalah(t)))) { kt.v = (kt.v + ' ' + t).trim(); return true; }
    }
    // Nomor sendirian tanpa titik (sel tabel yang tersalin satu baris tiap sel): "1", lalu "B".
    if (/^\d{1,3}$/.test(t) && B[i + 1] && !B[i + 1].kendali && !/^\d{1,3}$/.test(B[i + 1].t) && +t === (kt ? kt.n + 1 : (st.daftarBlok[0] || {}).nomor)) { tambahEntri({ n: +t, v: '' }); return true; }
    if (berawalan && st.kunci.length) st.grupKunciBaru = true;
    var e = uraiKunciRapat(t.slice(berawalan), i);
    if (e) return tambahDaftar(e, t);
    // Daftar yang nomornya tanpa titik: "1 B", lalu "5 Jakarta".
    var polos = !c && !st.zonaBahas && /^(\d{1,3})\s+(\S.*)$/.exec(t);
    if (polos && (kt ? kt.polos && +polos[1] > kt.n : !st.kunci.length && !st.daftarBlok.some(function (b) { return b.nomor < +polos[1]; })) && st.daftarBlok.some(function (b) { return b.nomor === +polos[1] && !b.kunci.length; })) {
      tambahEntri({ n: +polos[1], v: polos[2] });
      st.kunciTerakhir.polos = true;
      return true;
    }
    if (c && !c.sisa) { tambahEntri({ n: c.n, v: '' }); return true; }
    if ((m = RE_LABEL_BAHAS.exec(t))) { if (st.kunciTerakhir && m[2]) st.kunciTerakhir.bahas.push(m[2]); return true; }
    // "1. Ibu kota Jepang adalah …." lalu "Jawaban: A": soalnya ditulis ulang, kuncinya di baris berikutnya.
    if (st.kunciTerakhir && ((m = RE_LABEL_KUNCI.exec(t)) || kunciTanpaTitikDua(t)) && (!st.kunciTerakhir.v || /(?:\.{3,}|…|[?!]|_{3,})\s*$/.test(st.kunciTerakhir.v) || soalBernomorSama(st.kunciTerakhir))) {
      st.kunciTerakhir.v = m ? isiEntriKunci(m[2]).v : kunciTanpaTitikDua(t);
      return true;
    }
    // Kunci tiap pernyataan ditulis menurun: "26. A. Benar" lalu "B. Salah".
    if (st.kunciTerakhir && /^[(\[]?(?:[A-Ja-j]|\d{1,2})\s*[.):\]]\s*(?:benar|salah|true|false|ya|tidak(?:\s+\w+)?|sesuai|setuju|tepat|fakta|opini|[BS])\s*[.,;]?$/i.test(t) && /(?:benar|salah|true|false|ya|tidak|sesuai|setuju|tepat|fakta|opini|\b[BS])\b/i.test(st.kunciTerakhir.v)) { st.kunciTerakhir.v += ', ' + t; return true; }
    // Jawaban bagian a, b, c yang ditulis menurun: "1. a. 17" lalu "b. 12".
    var huruf = !L.h && !namaBentukSoal(t) && !labelDariNama(t.replace(/^\S+\s+/, '')) && /^([(\[]?)([B-Hb-h])(\s*[.)\]])\s*\S/.exec(t);
    if (huruf && kt && !kt.bahas.length) {
      var sebelum = String.fromCharCode(huruf[2].charCodeAt(0) - 1);
      if (new RegExp('(?:^|[\\s;,])' + (huruf[1] ? '\\' + huruf[1] : '') + sebelum + '\\s*\\' + huruf[3].trim() + '\\s*\\S').test(kt.v)) { kt.v += ' ' + t; return true; }
    }
    if (L.h || namaBentukSoal(t) || /^(?:bagian|sub\s*tes|subtes)\b/i.test(t) || /^(?:paket|tipe|kode)(?:\s+soal)?\s*:?\s*\S{1,3}$/i.test(t) || (/^([IVX]{1,4}|[A-E])\s*[.)]\s+\S/.test(t) && t.length < 60 && !/[a-z]{3}/.test(t.replace(/^\S+\s+/, '').slice(0, 1)))) {
      if (st.kunci.length) st.grupKunciBaru = true;
      st.kunciTerakhir = null;
      return true;
    }
    if (st.kunciTerakhir) st.kunciTerakhir.bahas.push(t);
    return true;
  };

  var simpanAntara = function (buang) {
    var a = st.antara;
    st.antara = null;
    if (!a || buang) return null;
    if (a.rentang) { a.mulai = st.daftarBlok.length; st.wacana.push(a); return null; }
    return a;
  };
  var teksAntara = function (L) {
    if (RE_BARIS_TITIK.test(L.t)) return;
    if (st.blok) st.blok.tertutup = true;
    var r = rentangWacana(L.t);
    if (!st.antara) st.antara = { teks: [], asal: [], rentang: r };
    else if (r && !st.antara.rentang) st.antara.rentang = r;
    else if (r) { simpanAntara(); st.antara = { teks: [], asal: [], rentang: r }; }
    if (L.t) st.antara.teks.push(L.t);
    st.antara.asal = st.antara.asal.concat(L.asal);
  };

  /** Petunjuk yang menyebut bentuk soal ("Pilihlah lebih dari satu jawaban …") berlaku untuk soal-soal sesudahnya. */
  var terimaPetunjuk = function (t) {
    var r = rentangBentuk(t);
    if (r) { st.rentang.push({ a: r.a, z: r.z, bentuk: r.bentuk, label: labelBsDariTeks(t), mulai: st.daftarBlok.length }); return; }
    var x = t.length <= 400 ? bentukDariPetunjuk(t) : '';
    if (x === 'BS') st.labelBagian = labelBsDariTeks(t) || st.labelBagian;
    if (x) st.bentuk = st.bentukBagian ? gabungBentuk(st.bentukBagian, x) : x;
  };
  var selesaiPembuka = function () {
    // Petunjuk sebelum judul bagian pertama hanya menjadi dugaan umum; yang sesudahnya memperjelas bagian itu.
    var bentukUmum = '';
    var catatBentuk = function (L, t) {
      if (L.banyakRentang) return;
      var x = L.sudahBagian || rentangBentuk(t) ? '' : bentukDariPetunjuk(t);
      if (x === 'BS' && !st.labelBagian && !st.bagian) st.labelBagian = labelBsDariTeks(t);
      if (L.sudahBagian || rentangBentuk(t)) terimaPetunjuk(t);
      else if (x) bentukUmum = gabungBentuk(bentukUmum, x);
    };
    var baris = [];
    st.pembuka.forEach(function (L) {
      if (!L.tabel) {
        // "Mata Pelajaran: Biologi     Waktu: 60 menit" → dua isian.
        L.t.split(/(?:\t\s*|\s{2,})(?=(?:mata\s*pelajaran|mapel|bidang\s*studi|waktu|alokasi|durasi|hari|tanggal|kelas|nama|semester|tahun|sekolah|program|jurusan|guru|kode|paket|sesi|ruang)\b[^:]{0,24}:)/i)
          .forEach(function (x, k) { baris.push(k || x !== L.t ? Object.assign({}, L, { t: x.trim(), mk: null }) : L); });
        return;
      }
      // Kop berbentuk tabel ("Mata Pelajaran | : | Biologi | Waktu | : 90 menit") → satu baris per isian.
      var kini = '';
      L.t.replace(/^\||\|$/g, '').split('|').map(function (x) { return x.trim(); }).concat(['']).forEach(function (x, k, semua) {
        if (!x && k < semua.length - 1) return;
        if (kini && (!x || /^(?:mata\s*pelajaran|mapel|bidang\s*studi|waktu|alokasi|durasi|hari|tanggal|kelas|nama|no\b|nomor|semester|tahun|sekolah|program|jurusan|guru|kode|paket|sesi|ruang)/i.test(x))) { baris.push(Object.assign({}, L, { t: kini, tabel: false, mk: null })); kini = ''; }
        kini = (kini + ' ' + x).trim();
      });
    });
    st.pembuka = [];
    var petunjuk = [];
    var kop = true;
    baris.forEach(function (L, k) {
      var t = L.t;
      var m;
      if ((m = /^(?:mata\s*pelajaran|mapel|bidang\s*studi|mata\s*kuliah)\s*[:=]\s*(.+)$/i.exec(t))) { if (!hasil.mapel) hasil.mapel = m[1].replace(/[._\s]+$/, '').trim().slice(0, 80); kop = false; return; }
      if ((m = /^(?:waktu|alokasi\s*waktu|durasi|lama\s*(?:ujian|mengerjakan|pengerjaan)|waktu\s*pengerjaan)\s*[:=]?\s*(\d{1,3})\s*(menit|mnt|min|jam)\b/i.exec(t))) { hasil.durasiMenit = +m[1] * (/jam/i.test(m[2]) ? 60 : 1); kop = false; return; }
      if (/^(?:nama|kelas|no\.?\s*(?:absen|peserta|ujian|induk)|nis|nisn|nomor\s*(?:peserta|absen)|hari|tanggal|hari\s*\/\s*tanggal|hari,?\s*tanggal|sekolah|ruang|tahun\s*(?:pelajaran|ajaran)|semester|jurusan|program|guru|pengampu|kode\s*soal|paket|sesi|waktu)\b[^:]{0,24}:/i.test(t)) return;
      if (/^[.\s_\-–—=]+$/.test(t)) return;
      if (/^petunjuk\b/i.test(t)) {
        var isi = t.replace(/^petunjuk[^:]*:?\s*/i, '');
        if (isi && isi !== t) { petunjuk.push(isi); catatBentuk(L, isi); }
        kop = false;
        return;
      }
      if (!hasil.judul && (L.judul || L.h || (kop && tampakJudulSoal(t))) &&
        (L.judul || !RE_LEMBAGA.test(t) || /\b(ujian|ulangan|try\s*out|tryout|penilaian|asesmen|latihan|kuis)\b/i.test(t))) {
        hasil.judul = t.slice(0, 200);
        catatBentuk(L, t);
        return;
      }
      if (kop && semuaKapital(t) && k < 6) { catatBentuk(L, t); return; }
      kop = false;
      petunjuk.push(t);
      catatBentuk(L, t);
    });
    if (!st.bentuk) st.bentuk = bentukUmum;
    st.catatan = petunjuk.concat(st.catatan);
    if (st.zona === 'pembuka') st.zona = 'antara';
  };

  var tambahTeksSoal = function (b, t, lunak) {
    if (!t) return;
    var akhir = b.teks.length ? b.teks[b.teks.length - 1] : null;
    if (lunak && akhir && !/[.:?!;|]$/.test(akhir) && t.charAt(0) !== '|' && !RE_BUTIR_DAFTAR.test(t) && !(RE_BUTIR_DAFTAR.test(akhir) && /^[A-Z]/.test(t)) && tanpaGambar(akhir) && tanpaGambar(t)) b.teks[b.teks.length - 1] = akhir + ' ' + t;
    else b.teks.push(t);
  };
  var buatOpsi = function (L, a, z, bintangDepan) {
    var raw = L.t.slice(a, z);
    var mk = L.mk ? L.mk.slice(a, z) : null;
    var teks = raw;
    var benar = !!bintangDepan;
    var poin = null;
    var m;
    var kotak = false;
    var tanda = '';
    // "A. ☐ Memiliki membran sel" atau kotak di ujung kanan pilihan.
    if ((m = cocokKotakSoal(teks.replace(/^\s+/, ''))) && !m.lemah) { kotak = !m.bulat; benar = benar || m.isi; m = teks.length - teks.replace(/^\s+/, '').length + m.awal; teks = teks.slice(m); raw = raw.slice(m); if (mk) mk = mk.slice(m); }
    else if ((m = /\s*([☐□◻❏❑❒☑☒✅])\s*$/.exec(teks)) && m.index > 0) { kotak = true; benar = benar || /[☑☒✅]/.test(m[1]); teks = teks.slice(0, m.index); }
    for (var u = 0; u < 2; u++) {
      if ((m = /\s*(?:\(\s*[*✓✔√]\s*\)|\*|[✓✔☑])\s*$/.exec(teks)) && m.index > 0) { benar = true; teks = teks.slice(0, m.index); }
      if ((m = RE_CATATAN_KUNCI.exec(teks)) && m.index > 0) { benar = true; tanda = tanda || (/benar\s*[)\]]\s*$/i.test(m[0]) ? 'BENAR' : ''); teks = teks.slice(0, m.index); }
      if ((m = /\s*\[\s*(\d+(?:[.,]\d+)?)\s*\]\s*$/.exec(teks)) || (m = /\s*\(\s*(?:skor|poin|nilai|bobot)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*\)\s*$/i.exec(teks))) { poin = angkaImpor(m[1]); teks = teks.slice(0, m.index); }
    }
    return { teks: teks.replace(/\t+/g, ' ').replace(/ {2,}/g, ' ').trim(), raw: raw, mk: mk, benar: benar, poin: poin, kotak: kotak, tanda: tanda };
  };
  /** "D. 42   Kunci: B" → kuncinya dipisahkan dari isi pilihan terakhir. */
  var pisahKunciOpsi = function (b) {
    var o = b.opsi[b.opsi.length - 1];
    var m = o && /^([\s\S]*?\S)\s+(?:kunci(?:\s+jawaban)?|jawaban|jawab|answer)\s*[:=]\s*((?:[(\[]?[A-Ha-h][)\]]?)(?:(?:\s*[,&]\s*|\s+dan\s+)[(\[]?[A-Ha-h][)\]]?)*)\s*\.?$/i.exec(o.teks);
    if (m) { o.teks = m[1]; b.kunci.push(m[2]); }
  };
  var tambahOpsi = function (b, o, L) {
    if (!b.opsi.length) { b.hurufBesar = o.besar; b.gayaOpsi = gayaHuruf(L.t); }
    var lanjut = pecahOpsiSebaris(L.t, o.awal, b.opsi.length + 1, o.besar);
    var batas = [{ a: o.awal, z: lanjut.length ? lanjut[0].pos : L.t.length, depan: o.bintangDepan }];
    lanjut.forEach(function (x, k) { batas.push({ a: x.awal, z: k + 1 < lanjut.length ? lanjut[k + 1].pos : L.t.length, depan: x.depan }); });
    batas.forEach(function (r) { b.opsi.push(buatOpsi(L, r.a, r.z, r.depan)); });
    if (o.kotak) b.opsi[b.opsi.length - batas.length].kotak = true;
    pisahKunciOpsi(b);
    b.mode = null;
  };
  /**
   * Pilihan berkotak centang/bulatan tanpa huruf ("☐ Memiliki membran sel") disimpan sebagai baris teks dulu: baru menjadi pilihan
   * di akhir soal bila tidak ada pilihan berhuruf, karena kotak kecil juga lazim dipakai sebagai tanda butir daftar.
   */
  var tambahKotak = function (b, L, dari) {
    var pos = kotakSebaris(L.t.slice(dari)).map(function (x) { return x + dari; });
    if (!pos.length || pos[0] !== dari) pos = [dari];
    pos.forEach(function (a, k) {
      var z = k + 1 < pos.length ? pos[k + 1] : L.t.length;
      var isi = L.t.slice(a, z);
      var c = cocokKotakSoal(isi);
      if (!c) return;
      b.kotak.push({ i: b.teks.length, o: buatOpsi(L, a + c.awal, z, c.isi), bulat: c.bulat, lemah: c.lemah });
      b.teks.push(isi.replace(/\t+/g, ' ').trim());
    });
  };
  var isiTeks = function (b, t, L) {
    // Garis titik-titik untuk menulis jawaban yang menyatu di belakang soalnya (lazim pada PDF).
    var mg = /^([\s\S]*?[.?!:)\]](?:\s*\*)?)((?:\s+(?:[.…_]\s?){10,})+)\s*$/.exec(t);
    if (mg && !/[.…_]{4}\s*$/.test(mg[1])) {
      b.garis = (b.garis || 0) + Math.max(1, mg[2].split(/\s+/).filter(function (x) { return x.length >= 8; }).length);
      if (b.garis === 1) b.tempat = b.tempat || 1;
      isiTeks(b, mg[1], { t: mg[1], mk: null, lunak: L.lunak });
      return;
    }
    if (!b.teks.length && !b.opsi.length && !b.pernyataan.length) {
      var lb = labelBentukDepan(t);
      if (lb) {
        // "(B – S) Paus …" dengan B ditebalkan: kuncinya ada pada format hurufnya.
        if (lb.bentuk === 'BS' && lb.sisa) b.nilaiDepan = nilaiFormatBs(t, L.mk && L.mk.slice(L.t.length - t.length));
        b.tipe = b.tipe || lb.bentuk;
        b.label = b.label || lb.label || null;
        t = lb.sisa;
        if (!t) return;
      }
      var tunggal = pernyataanTunggal(t);
      if (tunggal) {
        if (tunggal.tanya) b.teks.push(tunggal.tanya);
        b.pernyataan.push({ teks: tunggal.teks, nilai: tunggal.nilai === null && !tunggal.tanda ? nilaiFormatBs(t, L.mk && L.mk.slice(L.t.length - t.length)) : tunggal.nilai, tanda: tunggal.tanda, tunggal: true, asli: tunggal.tanya ? '' : t, pos: b.teks.length });
        b.label = b.label || (tunggal.tanda ? null : tunggal.label);
        return;
      }
    }
    // "… adalah …. Jawaban: Tokyo" dalam satu baris.
    var mj = /(?:kunci(?:\s+jawaban)?|jawaban|jawab|answer)\s*[:=]/i.test(t) && /^([\s\S]{6,}?(?:[.?!:…_)\]]|\s\s|\t))\s*(?:kunci(?:\s+jawaban)?|jawaban|jawab|answer)\s*[:=]\s*([\s\S]*)$/i.exec(t);
    if (mj && !cariOpsiSebaris(t) && mj[2].length <= 80) {
      isiTeks(b, mj[1].trim(), { t: mj[1].trim(), mk: null, lunak: L.lunak });
      if (!mj[2].trim() || RE_TEMPAT_KOSONG.test(mj[2])) b.tempat++;
      else b.kunci.push(mj[2].trim());
      return;
    }
    var lu = /^([\s\S]*\S)\s*(?:\(\s*([^()]{2,60})\)|\[\s*([^\[\]]{2,60})\])$/.exec(t);
    var bentukUjung = lu && !b.tipe && namaBentukSoal(lu[2] || lu[3]);
    if (bentukUjung && bentukUjung !== 'BS' && bentukUjung !== 'JODOH') { b.tipe = bentukUjung; isiTeks(b, lu[1], { t: lu[1], mk: null, lunak: L.lunak }); return; }
    var off = L.t.length - t.length;
    var mb = RE_BOBOT_AKHIR.exec(t);
    if (mb && mb.index > 0) { b.bobot = angkaImpor(mb[1]); t = t.slice(0, mb.index); }
    var p = cariOpsiSebaris(t);
    if (p) {
      tambahTeksSoal(b, t.slice(0, p.daftar[0].pos).trim(), L.lunak);
      b.hurufBesar = p.besar;
      b.gayaOpsi = gayaHuruf(t.slice(p.daftar[0].pos, p.daftar[0].awal));
      p.daftar.forEach(function (x, k) { b.opsi.push(buatOpsi(L, off + x.awal, off + (k + 1 < p.daftar.length ? p.daftar[k + 1].pos : t.length), x.depan)); });
      pisahKunciOpsi(b);
      return;
    }
    var pk = b.opsi.length || b.pernyataan.length ? [] : kotakSebaris(t);
    if (pk.length && (pk[0] > 0 || b.teks.length)) {
      if (pk[0] > 0) tambahTeksSoal(b, t.slice(0, pk[0]).trim(), L.lunak);
      tambahKotak(b, L, off + pk[0]);
      return;
    }
    tambahTeksSoal(b, t.replace(/\t+/g, ' '), L.lunak);
  };
  var lanjutkanOpsi = function (b, L) {
    var o = b.opsi.length ? b.opsi[b.opsi.length - 1] : null;
    var sisip = o && !L.gbr.length ? pecahOpsiSebaris(L.t, 0, b.opsi.length, b.hurufBesar) : [];
    // Pilihan sebaris yang terlipat: "a. … d. Memerlukan" lalu "karbon dioksida e. Terjadi hanya pada malam hari".
    if (sisip.length && sisip[0].pos > 0 && (!b.gayaOpsi || gayaHuruf(L.t.slice(sisip[0].pos)) === b.gayaOpsi)) {
      var depan = L.t.slice(0, sisip[0].pos).replace(/\s+$/, '');
      lanjutkanOpsi(b, Object.assign({}, L, { t: depan, mk: L.mk ? L.mk.slice(0, depan.length) : null }));
      sisip.forEach(function (x, k) { b.opsi.push(buatOpsi(L, x.awal, k + 1 < sisip.length ? sisip[k + 1].pos : L.t.length, x.depan)); });
      pisahKunciOpsi(b);
      return;
    }
    if (o) {
      o.teks = (o.teks + ' ' + L.t).trim();
      o.raw = o.raw + ' ' + L.t;
      if (o.mk && L.mk) o.mk = o.mk.concat([0], L.mk);
      else o.mk = null;
    } else if (b.pernyataan.length) {
      b.pernyataan[b.pernyataan.length - 1].teks += ' ' + L.t;
    }
  };

  var mulaiSoal = function (n, sisa, L, gaya) {
    tutupBlok();
    if (st.zona === 'pembuka') selesaiPembuka();
    if (st.nomorTerakhir !== null && n <= st.nomorTerakhir) st.grup++;
    var a = simpanAntara();
    var b = blokBaru(n);
    st.blok = b;
    st.zona = 'soal';
    st.setelahBagian = false;
    st.tolak = null;
    if (gaya) st.gaya = gaya;
    if (a) b.awalan = a;
    b.ulang = st.soalUlang;
    b.asal = b.asal.concat(L.asal);
    if (sisa) isiTeks(b, sisa, L);
  };
  var terimaNomor = function (c, L, i) {
    if (!bernomor) return false;
    var b = st.blok;
    if (!b) {
      if (st.zona === 'pembuka' && st.modePetunjuk && !(c.n <= st.nPetunjuk) && !adaOpsiSetelah(i)) { st.nPetunjuk = c.n; return false; }
      return true;
    }
    var harap = b.nomor + 1;
    var sub = st.tolak !== null && c.n === st.tolak + 1 && !b.opsi.length && (!b.pernyataan.length || b.pernyataan.length >= st.tolak) &&
      (!st.gayaTolak || c.gaya === st.gayaTolak) && !(L.daftar && st.daftarTolak && L.daftar !== st.daftarTolak);
    // "5." dari deret angka yang terlipat, padahal soal-soalnya ditulis "Soal 4." dan "Soal 5." masih ada di bawah.
    if (c.n === harap && !sub) return c.gaya === st.gaya || !(st.gaya === 'soal' || !c.sisa) || nomorSoalSetelah(i) !== harap;
    var lengkap = b.opsi.length >= 2 || b.pernyataan.length > 0 || b.kunci.length > 0;
    if (c.n === 1 && lengkap && c.gaya === st.gaya) return true;
    if (c.n > harap && c.n <= harap + 2 && lengkap && !sub && c.gaya === st.gaya && c.sisa) return true;
    return false;
  };
  /** Pilihan "B." masih ada setelah baris i (sebelum soal berikutnya)? */
  var adaOpsiB = function (i) {
    if (pecahOpsiSebaris(B[i].t, 2, 1, true).length || pecahOpsiSebaris(B[i].t, 2, 1, false).length) return true;
    for (var j = i + 1; j < B.length && j <= i + 6; j++) {
      if (B[j].kendali || B[j].bs) return false;
      var o = cocokOpsiSoal(B[j].t);
      if (o && o.i === 1) return true;
      if (cocokNomorSoal(B[j].t)) return false;
    }
    return false;
  };
  /** Nomor soal pada baris berisi sesudah baris i; 0 bila bukan soal. */
  var nomorBerikut = function (i) {
    var c = B[i + 1] && !B[i + 1].kendali && cocokNomorSoal(B[i + 1].t);
    return c ? c.n : 0;
  };
  /** Nomor soal pertama (bergaya nomor soal naskah ini) sesudah baris i; 0 bila tidak ada. */
  var nomorSoalSetelah = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 40; j++) {
      var c = !B[j].kendali && cocokNomorSoal(B[j].t);
      if (c && c.gaya === st.gaya) return c.n;
    }
    return 0;
  };
  /** Pilihan "B." setelah baris i juga diberi tanda benar/salah? */
  var opsiBTertanda = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 6 && !B[j].kendali; j++) {
      var o = cocokOpsiSoal(B[j].t);
      if (o && o.i === 1) return !!tandaBsDalam(B[j].t.slice(o.awal));
    }
    return false;
  };
  var isiBlok = function (L, i) {
    var b = st.blok;
    var t = L.t;
    var m;
    // "Perhatikan teks berikut untuk menjawab soal nomor 8–9!" sesudah soal 7: bacaan soal-soal berikutnya.
    var rw = !b.tertutup && rentangWacana(t);
    if (rw && (rw[0] > b.nomor || (rw[0] < b.nomor && nomorSoalSetelah(i) === rw[0]))) { teksAntara(L); return; }
    if (!b.tertutup && !b.mode) b.asal = b.asal.concat(L.asal);
    if ((m = RE_LABEL_BAHAS.exec(t))) { b.mode = 'bahas'; if (m[2] && !RE_TEMPAT_KOSONG.test(m[2])) b.bahas.push(m[2]); return; }
    if ((m = RE_LABEL_KUNCI.exec(t))) {
      m = m[2].trim();
      var bersatuan = RE_TEMPAT_SATUAN.test(m) && !RE_TEMPAT_KOSONG.test(m);
      // Satuannya ("Jawab: ______ minggu") ikut terbaca siswa.
      if (bersatuan && !b.opsi.length && !b.pernyataan.length && !b.kotak.length) b.teks.push(t);
      if (m && !bersatuan && !RE_TEMPAT_KOSONG.test(m)) { b.kunci.push(m); b.mode = null; } else { b.tempat++; b.mode = m ? null : 'kunci'; }
      return;
    }
    if ((b.opsi.length >= 2 || b.pernyataan.length || /^k/i.test(t)) && !(b.mode === 'bahas' && b.kunci.length) && (m = kunciTanpaTitikDua(t))) { b.kunci.push(m); b.mode = null; return; }
    if (!b.opsi.length && !b.kunci.length && !b.mode && b.teks.concat(b.pernyataan).length && (m = /^(?:kunci(?:\s+jawaban)?|jawaban)\s+(?:adalah\s+)?([^\s:=?!][^:=?!]{0,60})$/i.exec(t)) &&
      !/^(?:dalam|berupa|ditulis|harus|boleh|bisa|dapat|yang|singkat|lebih|kamu|anda|dengan|di|pada|tidak\s+(?:boleh|perlu)|soal|nomor|untuk|dari|paling|pilihan)\b/i.test(m[1]) &&
      (/^(?:benar|salah|ya|tidak)\s*\.?$/i.test(m[1]) || /(?:\.{3,}|…|_{3,}|\?)\s*\.?$/.test(b.teks[b.teks.length - 1] || '')) && (!B[i + 1] || B[i + 1].kendali || cocokNomorSoal(B[i + 1].t) || RE_LABEL_BAHAS.test(B[i + 1].t))) { b.kunci.push(m[1]); return; }
    if ((m = RE_LABEL_BOBOT.exec(t))) { b.bobot = angkaImpor(m[2]); return; }
    if (RE_LABEL_TIPE.test(t) && (m = labelBentukDepan(t)) && !m.sisa) { b.tipe = m.bentuk; b.label = b.label || m.label || null; return; }
    if (b.mode === 'bahas') { if (!RE_BARIS_TITIK.test(t)) b.bahas.push(t); return; }
    var o = cocokOpsiSoal(t);
    if (b.mode === 'kunci') {
      if (RE_TEMPAT_KOSONG.test(t)) { b.tempat++; return; }
      // "Jawaban:" yang diikuti pilihan-pilihannya, bukan kuncinya.
      if (!b.kunci.length && !b.opsi.length && o && o.i === 0 && o.besar && adaOpsiB(i) && !RE_ESAI_KUAT.test(b.teks.join(' '))) { b.mode = null; b.tempat--; } else { b.kunci.push(t); return; }
    }
    if (b.tertutup) { teksAntara(L); return; }
    // "(....)" sendirian di bawah soal: tempat menulis jawabannya.
    if (/^[(\[][\s.…_]*[)\]]$/.test(t) && b.teks.length) { b.tempatKurung = true; if (!b.tempat && !b.opsi.length && !b.pernyataan.length) b.tempat = 1; return; }
    // Garis titik-titik hanyalah tempat menulis; menyambung kalimatnya bila kalimat itu belum selesai ("Hasil 5 × 5 adalah" lalu ".......").
    if (RE_BARIS_TITIK.test(t)) {
      var ekor = b.teks[b.teks.length - 1] || '';
      if (b.opsi.length || b.pernyataan.length || !tanpaGambar(ekor)) return;
      if (/[.?!:;…_|)]\s*$/.test(ekor)) b.garis = (b.garis || 0) + 1; else b.teks[b.teks.length - 1] = ekor + ' ....';
      if (b.garis === 1 && !b.tempat) b.tempat = 1;
      return;
    }
    if (!b.opsi.length && b.teks.length && (m = kepalaBs(t))) { b.kolomBs = true; b.posKolomBs = b.posKolomBs || b.teks.length; b.label = b.label || m.label; return; }
    var bs = !b.opsi.length && (b.teks.length || b.pernyataan.length || b.awalan) ? cocokBsSoal(b.kolomBs ? tandaKolomBs(t) : t) : null;
    // "A. Tokyo (benar)" lalu "B. Kyoto": keterangan kunci pada pilihan, bukan pernyataan yang dinilai benar/salahnya.
    if (bs && o && o.i === 0 && !b.pernyataan.length && adaOpsiB(i) && (pecahOpsiSebaris(t, o.awal, 1, o.besar).length || !opsiBTertanda(i))) bs = null;
    if (bs && bs.nilai === null && !bs.tanda) bs.nilai = nilaiFormatBs(t, L.mk);
    if (bs) { bs.asli = t; bs.pos = b.teks.length; b.pernyataan.push(bs); b.label = b.label || (bs.tanda ? null : bs.label); return; }
    if (o && o.i === b.opsi.length && (!b.opsi.length || o.besar === b.hurufBesar) && (!b.pernyataan.length || b.opsi.length || adaOpsiB(i))) { tambahOpsi(b, o, L); return; }
    if (b.teks.length && (b.formulir || (!b.opsi.length && !b.pernyataan.length && RE_FORMULIR.test(t)))) { isiFormulir(b, t, L); return; }
    if (!b.opsi.length && !b.pernyataan.length && b.teks.length) {
      if (!o && (m = cocokKotakSoal(t))) { tambahKotak(b, L, 0); return; }
      if (!o && !L.tabel && (m = RE_TANDA_BUTIR.exec(t))) { b.butir.push({ i: b.teks.length, tanda: m[1], o: buatOpsi(L, m[0].length, t.length, false) }); b.teks.push(t.replace(/\t+/g, ' ')); return; }
      var akhirK = b.butir[b.butir.length - 1] || b.kotak[b.kotak.length - 1];
      if (akhirK && akhirK.i === b.teks.length - 1 && (L.lunak || /^[a-z(,]/.test(t)) && !L.tabel) { akhirK.o.teks += ' ' + t; b.teks[akhirK.i] += ' ' + t; return; }
    }
    if (b.opsi.length || b.pernyataan.length) {
      var tb = tabelTerakhir(b);
      // Kalimat tanya setelah tabel, lalu pilihan A, B, C: tabelnya hanyalah data soal ini.
      if (tb && adaOpsiSetelah(i)) { pulangkanPernyataan(b); isiTeks(b, t, L); return; }
      if (L.tabel || stimulus(t) || t.length > 160 || rentangWacana(t) || tb || (L.kosong && bernomor)) { cabutAsal(b, L); teksAntara(L); return; }
      if (b.kunci.length) { b.bahas.push(t); return; }
      lanjutkanOpsi(b, L);
      return;
    }
    // Lanjutan kunci esai/isian yang ditulis beberapa baris: masuk pembahasan, jangan sampai terbaca siswa sebagai bagian pertanyaan.
    if (b.kunci.length && b.teks.length) {
      if (stimulus(t) || rentangWacana(t) || RE_INSTRUKSI.test(t)) { cabutAsal(b, L); teksAntara(L); } else b.bahas.push(t);
      return;
    }
    isiTeks(b, t, L);
  };
  /** Cetakan Google Formulir: pilihan ditulis tanpa huruf setelah "Tandai satu oval saja." / "Centang semua yang sesuai." */
  var isiFormulir = function (b, t, L) {
    var m = RE_FORMULIR.exec(t);
    if (m) { b.formulir = m[1] ? 'PG' : m[2] ? 'PGK' : 'BS'; return; }
    if (b.formulir === 'BS') {
      if ((m = kepalaBs(t))) { b.label = b.label || m.label; b.kolomBs = true; return; }
      m = buangTempatBs(t);
      if (m.teks) b.pernyataan.push({ teks: m.teks, nilai: m.nilai, tanda: m.tanda });
      return;
    }
    m = cocokKotakSoal(t);
    var butir = !m && RE_TANDA_BUTIR.exec(t);
    // Baris isian "Yang lain: ____" bukan pilihan; baris tanpa penanda setelah pilihan berpenanda adalah sambungannya.
    if (/^\W*(?:yang\s+lain|lainnya|other)\s*:?[\s_.…]*$/i.test(t)) return;
    if (!m && !butir && b.opsi.length && b.opsi[b.opsi.length - 1].berpenanda) { lanjutkanOpsi(b, L); return; }
    b.opsi.push(Object.assign(buatOpsi(L, m ? m.awal : butir ? butir[0].length : 0, L.t.length, m && m.isi), { berpenanda: !!(m || butir) }));
  };
  /** Baris tabel Pernyataan | Benar | Salah: pernyataan milik soal yang sedang dibaca, atau soal tersendiri bila tabelnya berdiri sendiri. */
  var barisTabelBs = function (L) {
    var kini = st.blok ? st.blok.nomor : st.nomorTerakhir || 0;
    if (st.tabelBs !== L.bs.tabel) {
      st.tabelBs = L.bs.tabel;
      L.bs.tabel.sendiri = lengkapBlok(st.blok);
      L.bs.tabel.satu = L.bs.tabel.sendiri && !(L.bs.no && (L.bs.no === kini + 1 || st.bentuk === 'BS'));
    }
    var T = L.bs.tabel;
    if (T.sendiri && (!T.satu || !T.mulai)) {
      T.mulai = true;
      mulaiSoal((!T.satu && L.bs.no) || kini + 1, '', L, '');
      st.blok.bentuk = 'BS';
    }
    st.blok.pernyataan.push({ teks: L.t, nilai: L.bs.nilai, tunggal: T.sendiri && !T.satu, tabel: T, pos: st.blok.teks.length });
    st.blok.label = st.blok.label || L.bs.label;
    st.blok.asal = st.blok.asal.concat(L.asal);
  };
  /** Pernyataan terakhir berasal dari tabel, jadi baris sesudahnya bukan sambungannya. */
  var tabelTerakhir = function (b) { return !b.opsi.length && b.pernyataan.length > 0 && !!b.pernyataan[b.pernyataan.length - 1].tabel; };
  var cabutAsal = function (b, L) { b.asal = b.asal.filter(function (a) { return L.asal.indexOf(a) < 0; }); };
  /** Baris yang hanya berisi gambar: milik pembahasan, pilihan terakhir, soal ini, atau pengantar soal berikutnya. */
  var gambarLepas = function (L) {
    var b = st.blok;
    if (b && !b.tertutup) {
      var n = b.opsi.length;
      if (b.mode === 'bahas' || b.mode === 'kunci') { b.bahas.push(L.t); return; }
      if (!n && !b.pernyataan.length && !b.kunci.length) { b.teks.push(L.t); b.asal = b.asal.concat(L.asal); return; }
      if (n) {
        var akhir = b.opsi[n - 1];
        var bergambar = n > 1 && b.opsi.slice(0, n - 1).every(function (o) { return o.teks.indexOf('⟦') >= 0; });
        if (!akhir.teks || (!L.apung && akhir.teks.indexOf('⟦') < 0 && (n === 1 || bergambar))) { akhir.teks = (akhir.teks + ' ' + L.t).trim(); akhir.raw += ' ' + L.t; akhir.mk = akhir.mk ? akhir.mk.concat([0], L.t.split('').map(function () { return 0; })) : null; b.asal = b.asal.concat(L.asal); return; }
      }
      // Gambar mengambang ditambatkan pada salah satu paragraf soal ini.
      if (L.apung) { b.teks.push(L.t); return; }
    }
    if (b || st.antara || st.zona === 'antara') { teksAntara(L); return; }
    // gambar di kop/pembuka (logo) diabaikan
  };

  var prosesBaris = function (i) {
    var L = B[i];
    var t = L.t;
    if (L.kendali === 'kunci') { mulaiKunci(); return; }
    if (L.kendali === 'bersama') {
      if (st.zona === 'pembuka') selesaiPembuka();
      tutupBlok();
      simpanAntara();
      st.bersama = L.bersama;
      st.bentuk = '';
      return;
    }
    if (L.kendali === 'kunci-akhir') { if (st.zona === 'kunci') st.zona = 'antara'; return; }
    if (L.milikSoal && st.blok) { st.blok.kunci.push(t); st.blok.mode = null; return; }
    if (L.kendali === 'soal') { mulaiSoal(L.nomor || (st.nomorTerakhir || 0) + 1, t, L, ''); return; }
    if (L.bs) { barisTabelBs(L); return; }
    if (L.gbr.length && !tanpaGambar(t)) {
      if (st.zona !== 'kunci') gambarLepas(L);
      else if (st.kunciTerakhir) st.kunciTerakhir.bahas.push(t);
      return;
    }
    if (st.lewati === i) return;
    if (st.zona === 'kunci' && barisKunci(i)) return;
    var sk = seksiKunci(i);
    var lk = st.blok && RE_LABEL_KUNCI.exec(t);
    if (lk && (sk || !lk[2].trim())) {
      for (var ks = kunciSendiri(i, sk || []); ks > 0; ks--) B[i + ks - 1].milikSoal = true;
      if (L.milikSoal) { if (lk[2].trim()) st.blok.kunci.push(lk[2].trim()); return; }
    }
    if (sk) { mulaiKunci(); sk.forEach(tambahEntri); return; }
    if (seksiBahas(i)) { mulaiKunci(); st.zonaBahas = true; return; }
    // Kepala kisi tanpa garis: "Benar ⇥ Salah" di atas "Paus adalah mamalia. ○ ○".
    if (st.blok && st.blok.teks.length && !st.blok.opsi.length && kepalaBs(t) && B[i + 1] && !B[i + 1].kendali && RE_DUA_KOTAK.test(B[i + 1].t)) { isiBlok(L, i); return; }
    // "Benar / Salah" sendirian di bawah pernyataannya: pilihan jawaban soal itu, bukan judul bagian.
    var ps = st.blok && st.blok.teks.length && !lengkapBlok(st.blok) ? barisPasangan(t, L.mk) : null;
    if (ps) {
      var isiPs = st.blok.teks.map(tanpaGambar).join('\n');
      if (/\.{3,}|…|_{3,}/.test(isiPs) || RE_ESAI_KUAT.test(isiPs) || (/\?\s*$/.test(isiPs) && !/\b(?:apakah|benarkah)\b/i.test(isiPs)) ||
        (semuaKapital(t) && /[A-Z]{2}/.test(t) && !semuaKapital(isiPs) && !B.some(function (x, k) { return k !== i && !x.kendali && x.t === t; }))) ps = null;
    }
    if (ps && (!L.kosong || nomorBerikut(i) === st.blok.nomor + 1) && !(semuaKapital(t) && nomorBerikut(i) <= st.blok.nomor)) { st.blok.pasangan = ps; st.blok.label = st.blok.label || ps.label; return; }
    var nb = cocokBagian(L, i);
    if (nb) { bagianBaru(nb.nama, nb.catatan); return; }
    if (petunjukSoal(i)) return;
    var c = nomorSoalBaris(t);
    if (c && terimaNomor(c, L, i)) { mulaiSoal(c.n, c.sisa, L, c.gaya); st.blok.rentangWacana = rentangWacana(t); if (L.kunciDepan) st.blok.kunciDepan = L.kunciDepan; if (L.tempatDepan) st.blok.tempatKurung = true; return; }
    if (c && st.blok) { st.tolak = c.n; st.gayaTolak = c.gaya; st.daftarTolak = L.daftar; }
    if ((L.h || L.judul) && t.length <= 120 && !c) {
      if (st.zona === 'pembuka') {
        if (L.judul && !hasil.judul) { hasil.judul = t; return; }
        if (soalSegera(i) && (hasil.judul || st.pembuka.some(function (x) { return x.judul || x.h; }))) { selesaiPembuka(); bagianBaru(t); return; }
        st.pembuka.push(L);
        return;
      }
      var berikut = B[i + 1];
      if (berikut && !berikut.kendali && !cocokNomorSoal(berikut.t) && (berikut.t.length > 160 || stimulus(berikut.t))) { tutupBlok(); teksAntara(L); return; }
      if (t.length <= 80) { bagianBaru(t); return; }
    }
    if (!bernomor && st.blok && (L.kosong || (tabelTerakhir(st.blok) && !adaOpsiSetelah(i))) && !RE_LABEL_KUNCI.test(t) && !RE_LABEL_BAHAS.test(t) && !RE_LABEL_BOBOT.test(t)) tutupBlok();
    if (st.blok) { isiBlok(L, i); return; }
    if (!bernomor) {
      if (st.zona === 'pembuka' && !st.daftarBlok.length && /^(petunjuk|mata\s*pelajaran|mapel|waktu|alokasi|durasi|nama|kelas|hari|tanggal|sekolah|tahun)\b/i.test(t)) { st.pembuka.push(L); return; }
      var cn = cocokNomorSoal(t);
      mulaiSoal(cn ? cn.n : st.daftarBlok.length + 1, cn ? cn.sisa : t, L, '');
      return;
    }
    if (st.zona === 'pembuka') {
      if (st.antara || rentangWacana(t)) { teksAntara(L); return; }
      if (/^petunjuk\b[^:]*:?\s*$/i.test(t)) st.modePetunjuk = true;
      L.sudahBagian = !!st.bagian;
      st.pembuka.push(L);
      return;
    }
    if (st.antara || L.tabel || rentangWacana(t) || stimulus(t) || t.length > 160) { teksAntara(L); return; }
    terimaPetunjuk(t);
    st.catatan.push(t);
  };
  /** Isi soal yang sedang dibaca sudah utuh sebagai isian/uraian: "… adalah ....", "Mengapa …?", "Jelaskan …!". */
  var utuhTanpaPilihan = function (b) {
    var isi = b.teks.map(tanpaGambar).join('\n').trim();
    return !!(b.tempat || b.garis) || /\?$|\.{3,}|…|_{3,}/.test(isi) || RE_ESAI_KUAT.test(isi) || RE_KATA_ESAI.test(isi);
  };
  /** Pilihan "A." datang sesudah baris i, sebelum nomor soal berikutnya. */
  var opsiSetelah = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 3 && !B[j].kendali && !cocokNomorSoal(B[j].t); j++) {
      var o = cocokOpsiSoal(B[j].t);
      if (o && o.i === 0) return !judulBerhuruf(j);
    }
    return false;
  };
  /**
   * Sesudah perintah "Tentukan benar atau salah pernyataan berikut!" di bawah soal ini datang butir 1, 2, 3 milik soal itu sendiri:
   * gaya nomornya berbeda dari nomor soal, atau sesudah butir-butirnya nomor soal diteruskan (… 4) lalu 8.).
   */
  var pernyataanSetelah = function (i) {
    var b = st.blok;
    var j = i + 1;
    var c = B[j] && !B[j].kendali && cocokNomorSoal(B[j].t);
    if (!c || c.n !== 1 || b.nomor === 0 || utuhTanpaPilihan(b)) return false;
    if (c.gaya !== st.gaya) return true;
    for (var n = 1; j < B.length && j < i + 60; j++) {
      var x = !B[j].kendali && cocokNomorSoal(B[j].t);
      if (B[j].kendali || (x && x.gaya === c.gaya && x.n !== n)) return !!x && n > 2 && x.n === b.nomor + 1;
      if (x && x.gaya === c.gaya) n++;
    }
    return false;
  };
  /** Setelah kalimat petunjuk langsung ada pernyataan berbutir, pilihan a., atau kalimat rumpang (sebelum nomor berikutnya): petunjuk itu milik soal ini. */
  var isiPetunjukSetelah = function (i) {
    for (var j = i + 1; j < B.length && j <= i + 3; j++) {
      var t = B[j].t;
      if (B[j].kendali || B[j].tabel || cocokNomorSoal(t)) return false;
      var o = cocokOpsiSoal(t);
      if (RE_TANDA_BUTIR.test(t) || cocokKotakSoal(t) || (o && o.i === 0 && !namaBentukSoal(t) && !RE_INSTRUKSI.test(t.slice(o.awal))) || (/\.{3,}|…|_{3,}/.test(t) && !RE_BARIS_TITIK.test(t))) return true;
    }
    return false;
  };
  /** Petunjuk tanpa judul bagian setelah soal isian/uraian: soal itu sudah utuh, dan nomor berikutnya mulai lagi dari 1 atau meneruskannya. */
  var petunjukBagianBaru = function (i, bentuk) {
    var b = st.blok;
    var j = i + 1;
    // Bacaan "untuk soal nomor 1 dan 2" boleh berada di antara petunjuk dan nomor pertamanya.
    for (var batas = i + 3; j < batas && j < B.length - 1 && !cocokNomorSoal(B[j].t); j++) if (soalSetelahWacana(j)) batas = j + 25;
    var c = B[j] && !B[j].kendali && cocokNomorSoal(B[j].t);
    var isi = b.teks.map(tanpaGambar).join('\n').trim();
    if (!c || c.gaya !== st.gaya || (c.n !== 1 && c.n !== b.nomor + 1) || !(b.tempat || b.garis || /\?$|\.{3,}|…|_{3,}/.test(isi) || RE_ESAI_KUAT.test(isi) || RE_KATA_ESAI.test(isi) || (b.teks.length > 2 && mintaBenarSalah(isi)) || (b.bentuk === 'BS' && (b.teks.length > 1 || /\.$/.test(isi))))) return false;
    return bentuk === 'PG' || bentuk === 'PGK' ? adaOpsiSetelah(j) : bentuk === 'BS' || c.n === 1;
  };
  /**
   * Petunjuk di antara soal: "Untuk soal nomor 21–25, pilihlah lebih dari satu jawaban!" atau "Isilah titik-titik berikut!".
   * Mengubah bentuk soal sesudahnya dan tidak ikut menjadi isi soal. true = barisnya sudah dipakai.
   */
  var petunjukSoal = function (i) {
    var L = B[i];
    var t = L.t;
    var b = st.blok;
    var daftar = L.tabel || L.gbr.length ? [] : daftarRentangBentuk(t);
    if (daftar.length) {
      if (st.zona !== 'pembuka') tutupBlok();
      daftar.forEach(function (x) { st.rentang.push({ a: x.a, z: x.z, bentuk: x.bentuk, mulai: st.daftarBlok.length }); });
      L.banyakRentang = true;
      if (st.zona === 'pembuka') st.pembuka.push(L); else st.catatan.push(t);
      return true;
    }
    if (L.tabel || L.gbr.length || t.length > 300) return false;
    var r = rentangBentuk(t);
    if (r && (lengkapBlok(b) || soalSegera(i) || r.wacana)) {
      if (st.zona === 'pembuka' && !st.bagian && !(r.judul && soalSegera(i))) { st.pembuka.push(L); return true; }
      if (st.zona === 'pembuka') selesaiPembuka();
      tutupBlok();
      if (r.judul && soalSegera(i)) { bagianBaru(namaBagianBentuk(r.judul)); return true; }
      st.rentang.push({ a: r.a, z: r.z, bentuk: r.bentuk, label: labelBsDariTeks(t), mulai: st.daftarBlok.length });
      if (r.wacana) return false;
      st.catatan.push(t);
      return true;
    }
    if (!b || cocokNomorSoal(t) || cocokOpsiSoal(t) || !RE_PETUNJUK_SOAL.test(t) || !soalSegera(i)) return false;
    var bentuk = RE_LABEL_KUNCI.test(t) ? '' : bentukDariPetunjuk(t);
    if (!bentuk) return false;
    if (!lengkapBlok(b) && ((bentuk === 'BS' ? pernyataanSetelah(i) : opsiSetelah(i)) || isiPetunjukSetelah(i))) return false;
    // Setelah soal yang belum lengkap (isian/esai) kalimatnya harus jelas menunjuk soal-soal berikutnya.
    if (!lengkapBlok(b) && !/\b(?:soal|pertanyaan|pernyataan|titik|kalimat)(?:-\w+)?\b[^.!?\n]{0,30}\b(?:berikut|di\s*bawah|ini)\b/i.test(t) && !petunjukBagianBaru(i, bentuk)) return false;
    tutupBlok();
    terimaPetunjuk(t);
    st.catatan.push(t);
    return true;
  };

  for (var i = 0; i < B.length; i++) prosesBaris(i);
  tutupBlok();
  if (st.zona === 'pembuka') selesaiPembuka();
  var sisaAntara = simpanAntara();
  var teksSisa = sisaAntara ? sisaAntara.teks.map(tanpaGambar).filter(Boolean)[0] : '';
  if (teksSisa) hasil.peringatan.push('Teks setelah soal terakhir diabaikan: "' + teksSisa.slice(0, 60) + (teksSisa.length > 60 ? '…' : '') + '".');

  // "4. Bacalah teks berikut untuk menjawab soal nomor 4 dan 5!": bacaannya (semua kecuali kalimat tanya soal 4) juga milik soal 5.
  st.daftarBlok.forEach(function (b, k) {
    if (b.rentangWacana && b.teks.length > 2) st.wacana.push({ teks: b.teks.slice(0, -1), asal: [], rentang: [b.nomor + 1, b.rentangWacana[1]], mulai: k + 1 });
  });
  // Wacana untuk beberapa soal ("Teks berikut untuk soal nomor 5–7")
  st.wacana.forEach(function (w) {
    for (var k = w.mulai; k < st.daftarBlok.length; k++) {
      var bk = st.daftarBlok[k];
      if (k > w.mulai && bk.grup !== st.daftarBlok[k - 1].grup && st.daftarBlok[k - 1].nomor >= w.rentang[0]) break;
      if (bk.nomor >= w.rentang[0] && bk.nomor <= w.rentang[1]) { if (!bk.wacana) bk.wacana = w; }
      else if (bk.nomor > w.rentang[1] || k > w.mulai + 40) break;
    }
  });

  st.rentang.forEach(function (r) {
    for (var k = r.mulai; k < st.daftarBlok.length; k++) {
      var br = st.daftarBlok[k];
      if (k > r.mulai && br.grup !== st.daftarBlok[k - 1].grup && st.daftarBlok[k - 1].nomor >= r.z) break;
      if (br.nomor >= r.a && br.nomor <= r.z) { br.bentukRentang = r.bentuk; br.labelBagian = r.label || null; }
      else if (br.nomor > r.z) break;
    }
  });

  // "KUNCI DAN PEMBAHASAN" yang menulis ulang soalnya: kunci dan pembahasannya dipindahkan ke soal yang sama di atas.
  var ulang = st.daftarBlok.filter(function (b) { return b.ulang; });
  if (ulang.length) {
    var sidik = function (list) { return list.map(tanpaGambar).join('').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var pasangan = ulang.map(function (u) {
      var tu = sidik(u.teks);
      var ou = sidik(u.opsi.map(function (o) { return o.teks; }));
      return st.daftarBlok.filter(function (b) {
        return !b.ulang && b.nomor === u.nomor && ((tu.length > 5 && sidik(b.teks) === tu) || (u.opsi.length > 2 && ou.length > 5 && sidik(b.opsi.map(function (o) { return o.teks; })) === ou));
      })[0];
    });
    var cocok = pasangan.filter(Boolean).length;
    if (cocok * 2 > ulang.length) {
      ulang.forEach(function (u, k) {
        var b = pasangan[k] || st.daftarBlok.filter(function (x) { return !x.ulang && x.nomor === u.nomor; })[0];
        if (!b) return;
        var bertanda = function (x) { return x.kunci.length || x.opsi.concat(x.pernyataan).some(function (o) { return o.benar || o.poin || (o.nilai !== null && o.nilai !== undefined); }); };
        if (!bertanda(b)) {
          b.kunci = u.kunci;
          if (u.opsi.length === b.opsi.length) b.opsi = u.opsi;
          if (u.pernyataan.length && u.pernyataan.length === b.pernyataan.length) b.pernyataan = u.pernyataan;
        }
        b.bahas = b.bahas.concat(u.bahas);
        u.dibuang = true;
      });
      st.daftarBlok = st.daftarBlok.filter(function (b) { return !b.dibuang; });
    }
  }

  // Daftar kunci tanpa nomor: sesudah judul "KUNCI JAWABAN", atau sebaris ("Kunci: B, A, C, A, B") yang tampak seperti kunci soal terakhir.
  var ujung = st.daftarBlok[st.daftarBlok.length - 1];
  var satuKunci = st.kunci.length === 1 && st.daftarBlok.length && st.kunci[0].n === st.daftarBlok[0].nomor && /^[A-H](?:[\s,]+[A-H]){2,}$/i.test(st.kunci[0].v) ? st.kunci[0].v : '';
  if (ujung && (!st.kunci.length || satuKunci) && !st.daftarBlok.some(function (b) { return b.kunci.length && b !== ujung; })) {
    var urutan = satuKunci ? hurufBerurut(satuKunci, st.daftarBlok.length) && kunciTanpaNomor([satuKunci], st.daftarBlok) : ujung.kunci.length === 1 && !(mintaBanyakJawaban(ujung.teks.join('\n')) || ujung.bentuk === 'PGK' || ujung.tipe === 'PGK') ? kunciTanpaNomor(ujung.kunci, st.daftarBlok) : !ujung.kunci.length && kunciTanpaNomor(st.kunciMentah, st.daftarBlok);
    if (urutan) { st.kunci = urutan; ujung.kunci = []; }
  }
  // Kunci jawaban di bagian akhir dokumen
  if (st.kunci.length) {
    var blk = st.daftarBlok;
    var beda = [];
    var pasang = function (b, e) {
      if (!b) return false;
      e.dipakai = true;
      if (b.kunciSeksi && e.v) {
        // Nomor yang sama sudah punya kunci: yang pertama dipakai; pengguna diberi tahu hanya bila isinya berbeda.
        if (b.kunciSeksi.toUpperCase().replace(/[^A-Z0-9]/g, '') !== e.v.toUpperCase().replace(/[^A-Z0-9]/g, '') && beda.indexOf(b.nomor) < 0) beda.push(b.nomor);
        return false;
      }
      b.kunciSeksi = b.kunciSeksi || e.v;
      var isiBahas = e.bahas.join('\n').trim();
      if (isiBahas) b.bahasSeksi = (b.bahasSeksi ? b.bahasSeksi + '\n' : '') + isiBahas;
      return true;
    };
    var petaNomor = {};
    var kembar = false;
    blk.forEach(function (b) { if (petaNomor[b.nomor]) kembar = true; else petaNomor[b.nomor] = b; });
    if (!kembar) {
      st.kunci.forEach(function (e) { pasang(petaNomor[e.n], e); });
    } else {
      var kelompok = function (list) { var g = {}; var urut = []; list.forEach(function (x) { if (!g[x.grup]) { g[x.grup] = []; urut.push(x.grup); } g[x.grup].push(x); }); return urut.map(function (k) { return g[k]; }); };
      var gs = kelompok(blk);
      var gk = kelompok(st.kunci);
      if (gs.length === gk.length) {
        gk.forEach(function (entri, x) {
          var peta = {};
          gs[x].forEach(function (b) { if (!peta[b.nomor]) peta[b.nomor] = b; });
          entri.forEach(function (e) { pasang(peta[e.n], e); });
        });
      } else if (st.kunci.length === blk.length) {
        st.kunci.forEach(function (e, x) { pasang(blk[x], e); });
      } else {
        st.kunci.forEach(function (e) {
          for (var x = 0; x < blk.length; x++) if (blk[x].nomor === e.n && blk[x].kunciSeksi === undefined) { pasang(blk[x], e); break; }
        });
      }
    }
    hasil.kunciTakTerpakai = st.kunci.filter(function (e) { return !e.dipakai; }).length;
    if (hasil.kunciTakTerpakai) hasil.peringatan.push(hasil.kunciTakTerpakai + ' baris kunci jawaban tidak cocok dengan nomor soal mana pun.');
    if (beda.length) hasil.peringatan.push('Kunci ' + (beda.length > 12 ? beda.length + ' nomor' : 'nomor ' + beda.join(', ')) + ' tertulis lebih dari sekali dengan jawaban berbeda. Yang dipakai adalah yang tertulis lebih dahulu; periksa kembali.');
  }

  var jumlahOpsi = st.daftarBlok.map(function (b) { return b.opsi.length; }).filter(function (n) { return n >= 3; }).sort();
  var polaPg = {};
  st.daftarBlok.forEach(function (b) { if (b.opsi.length > 2 && (memintaPilihan(b.teks.map(tanpaGambar).join('\n')) || /^[(\[]?[A-Ha-h][)\].]?$/.test(b.kunciSeksi || b.kunci.join(' ')))) polaPg[b.opsi.length] = true; b.polaPg = polaPg; });
  st.daftarBlok.forEach(function (b) { b.lazimOpsi = jumlahOpsi.length * 2 > st.daftarBlok.length ? jumlahOpsi[Math.floor(jumlahOpsi.length / 2)] : 0; });
  // Soal tanpa pilihan yang kuncinya hanya B dan S (dan S memang ada) adalah pernyataan benar/salah.
  var hurufBs = st.daftarBlok.filter(function (b) { return !b.opsi.length && !b.bentuk && !b.tipe && /^[BS]$/.test((b.kunci.length ? b.kunci.join(' ') : b.kunciSeksi || '').trim()); });
  if (hurufBs.some(function (b) { return /S/.test(b.kunci.concat(b.kunciSeksi || '').join('')); })) hurufBs.forEach(function (b) { b.kunciDuaHuruf = true; });
  kunciDalamKurung(st.daftarBlok);
  if (st.daftarBlok.some(function (b) { return b.formulir; })) st.daftarBlok.forEach(function (b) { b.dariFormulir = true; });
  hasil.soal = st.daftarBlok.map(jadikanSoalImpor).filter(Boolean);
  hasil.petunjuk = st.catatan.map(tanpaGambar).join('\n').trim().slice(0, 5000);
  // Bagian yang tidak dipakai soal mana pun tidak perlu dibuat.
  hasil.bagian = hasil.bagian.filter(function (n) { return hasil.soal.some(function (q) { return q.bagian === n; }); });
  return hasil;
}

/**
 * Kunci isian yang ditulis dalam kurung di belakang tempat kosongnya: "… disebut …. (bintang)", "… adalah [bulan]". Baru dianggap kunci bila semua
 * isian yang belum berkunci ditulis begitu (paling sedikit dua); satu kurung saja lebih sering berupa satuan atau petunjuk.
 */
function kunciDalamKurung(blok) {
  var rumpang = /^([\s\S]*(?:\.{3}|…|_{3}|\b(?:adalah|ialah|yaitu|disebut|bernama|dinamakan|berjumlah|sebanyak))\s*\.?(?:(?:\.{3}|…|_)\s*[^\s()\[\]]{1,12})?)\s*(?:\(\s*([^()]{1,60})\)|\[\s*([^\[\]]{1,60})\])\s*\.?$/i;
  var bukan = /^(?:dalam|satuan|tulis|tuliskan|isi|isilah|jawab|jawaban|pilih|lihat|gunakan|catatan|petunjuk|skor|poin|bobot|nilai|C[1-6]|L[1-3]|HOTS|LOTS|MOTS|mudah|sedang|sulit|sukar|UN|UNBK|UTBK|SNBT|SBMPTN|SNMPTN|UTUL|OSN|KSN|ujian|tahun)\b/i;
  var calon = [];
  var sah = blok.every(function (b) {
    if (b.opsi.length || b.pernyataan.length || (b.kotak || []).length || b.kunci.length || b.kunciSeksi || b.kunciDepan || b.tipe === 'ESAI' || (b.bentuk === 'ESAI' && !b.tipe) || !b.teks.length) return true;
    var m = rumpang.exec(b.teks[b.teks.length - 1].replace(/\s+/g, ' '));
    var k = m && (m[2] || m[3]).trim();
    if (!m) return !adaTempatIsian(b.teks) && b.bentuk !== 'ISIAN';
    if (!/[A-Za-z0-9]/.test(k) || bukan.test(k) || new RegExp('^' + RE_SATUAN_UKUR.source + '$', 'i').test(k) || /[²³°%\/]/.test(k) || /^(?:[a-z]{1,2}|Rp)$/i.test(k) && !/^[A-Z][a-z]?$/.test(k)) return false;
    calon.push({ b: b, isi: m[1], k: k });
    return true;
  });
  if (sah && calon.length >= 2) calon.forEach(function (x) { x.b.kunci = [x.k]; x.b.teks[x.b.teks.length - 1] = /(?:\.{3,}|…|_{3,})/.test(x.isi) ? x.isi : x.isi + ' ....'; });
}
/** Apakah hasil baca memang berupa soal? Silabus atau modul yang sekadar berparagraf/bernomor bukan soal. */
function tampakSoal(hasil) {
  var ya = hasil.soal.filter(function (q) { return q.tipe !== 'ESAI' || /[?!]\s*$|\.{3,}|…|_{3,}/.test(q.pertanyaan) || RE_KATA_ESAI.test(q.pertanyaan); }).length;
  return ya > 0 && ya * 2 >= hasil.soal.length;
}
/** Kalimat yang merujuk gambar: "Perhatikan gambar berikut", "Berdasarkan grafik di atas", "pada diagram". */
var RE_SEBUT_GAMBAR = /\b(?:gambar|grafik|diagram|kurva|bagan|skema|denah|foto|ilustrasi)\b[^.?!\n]{0,60}\b(?:berikut|di\s*(?:bawah|atas|samping)|tersebut|ini)\b|\b(?:berdasarkan|perhatikan|amatilah|amati|cermati|pada)\s+(?:gambar|grafik|diagram|kurva|bagan|skema|denah|peta|foto|ilustrasi)\b/i;
var CEK_GAMBAR = 'soal menyebut gambar, tetapi gambarnya tidak ikut terbaca — tambahkan gambarnya';
var CEK_KUNCI_KOSONG = 'kunci jawaban belum terbaca — pilih jawaban yang benar';
function cekBsKosong(label) { return 'tentukan ' + (label || ['Benar', 'Salah']).join('/') + ' tiap pernyataan'; }
/** Pertanyaan untuk soal Benar/Salah yang di filenya hanya berisi pernyataan. */
function pertanyaanBsBawaan(label, n) {
  var isi = (n > 1 ? 'setiap pernyataan' : 'pernyataan') + ' berikut.';
  return label ? 'Tentukan "' + label[0] + '" atau "' + label[1] + '" untuk ' + isi : 'Tentukan benar atau salah ' + isi;
}
var MAKS_PERNYATAAN = 20;
/** "Manakah tiga negara …", "Apa saja …": kemungkinan meminta beberapa jawaban, asalkan tiap pilihannya bukan sudah berupa daftar. */
var RE_BANYAK_LEMAH = /\b(?:manakah|apakah|mana|pilih(?:lah)?|tentukan|klik)\s+(?:dari\s+)?(?:dua|tiga|empat)\s+(?!kali\b|per\b|ratus|puluh|ribu|belas|angka|digit)[a-z]+|\b(?:apa|siapa|mana|manakah|di\s*mana)\s+saja(?:kah)?\b/i;
/** Pilihan yang isinya gabungan pernyataan ("(1) dan (3)", "1, 2, dan 3 benar", "semua benar") atau deret "B – S – B": jawabannya pasti satu. */
function opsiGabungan(opsi) {
  var satu = '\\(?(?:\\d{1,2}|[ivx]{1,4})\\)?';
  var angka = new RegExp('^(?:(?:hanya|pernyataan|nomor|no\\.?)\\s+)*' + satu + '(?:(?:\\s*,\\s*(?=\\()|\\s*,\\s+|\\s*,?\\s*(?:dan|serta|&)\\s*)(?:dan\\s+)?' + satu + ')+(?:,?\\s*(?:saja|benar|salah|semua|semuanya))*[.;]?$', 'i');
  var n = opsi.filter(function (o) {
    var t = o.teks.trim();
    return angka.test(t) || /^(?:semua(?:nya)?\s+(?:pernyataan\s+|jawaban\s+|pilihan\s+)?(?:benar|salah)|(?:benar|salah)\s+semua(?:nya)?)[.;]?$/i.test(t) || /^(?:(?:b|s|benar|salah)(?:\s*[,\-–\/;]\s*(?:dan\s+)?|\s+dan\s+|\s+|$)){2,}$/i.test(t);
  }).length;
  return n >= 2 && n * 2 >= opsi.length;
}
/** Kunci yang jelas berupa penilaian pernyataan ("Benar", "S", "B, S, B", "A. Benar B. Salah"), bukan huruf pilihan. */
function kunciBenarSalah(kt) {
  var kata = kataKunciBs(kt);
  if (kata.length) return !labelDariKata(kata);
  return /S/.test(kt) && !String(kt).replace(/(^|[^A-Za-z0-9])(?:[A-Ja-j]|\d{1,2})\s*[:=.)\-–]\s*(?=[BS](?![a-z]))/g, '$1').replace(/(^|[^A-Za-z])[BS]{1,10}(?![A-Za-z])/g, '$1').replace(/[\s,;.\-–|\/()]+/g, '');
}
/**
 * Butir-butir pernyataan di dalam isi soal ("a. …", "(1) …", "- …"): kelompok terakhir yang penandanya sejenis.
 * → {tanya: baris selain butir, isi: […]} atau null bila kurang dari dua butir.
 */
function butirPernyataan(baris) {
  var jenis = function (t) {
    var m = t.charAt(0) !== '|' && RE_BUTIR_DAFTAR.exec(t);
    if (!m) return '';
    var x = m[0].replace(/[()\s.]/g, '');
    return /^\d/.test(x) ? 'angka' : /^[A-Za-z]/.test(x) ? 'huruf' : 'tanda';
  };
  var z = baris.length - 1;
  while (z >= 0 && !jenis(baris[z])) z--;
  if (z < 0) return null;
  var macam = jenis(baris[z]);
  var a = z;
  var isi = [];
  for (var i = z; i >= 0; i--) {
    var j = jenis(baris[i]);
    // Sambungan butir di atasnya: "- Air mengalir dari tempat" lalu "yang tinggi ke rendah."
    if (!j && i > 0 && jenis(baris[i - 1]) === macam && /^[a-z(,]/.test(baris[i])) continue;
    if (j !== macam) break;
    var t = baris[i].slice(RE_BUTIR_DAFTAR.exec(baris[i])[0].length);
    for (var k = i + 1; k <= z && !jenis(baris[k]); k++) t += ' ' + baris[k];
    isi.unshift(t);
    a = i;
  }
  return isi.length >= 2 ? { tanya: baris.slice(0, a).concat(baris.slice(z + 1)), isi: isi } : null;
}
/**
 * Pilihan yang diberi nomor, bukan huruf: "(1) Tripsin (2) Ptialin (3) Lipase" pada soal yang meminta beberapa jawaban, atau yang kuncinya
 * nomor butirnya ("1 dan 3"). → {tanya, isi} atau null. Kunci berhuruf berarti pilihan aslinya tidak terbaca, jadi butirnya bukan pilihan.
 */
function pilihanBernomor(baris, kt, bentuk) {
  var nomor = String(kt || '').replace(/\b(?:dan|and|saja|benar)\b/gi, ' ');
  var angka = nomor.match(/\d{1,2}/g) || [];
  if ((bentuk !== 'PG' && bentuk !== 'PGK') || (kt && !/^[\s,;&()\d.]+$/.test(nomor)) || (bentuk === 'PG' && angka.length !== 1)) return null;
  if (!butirPernyataan(baris)) baris = pecahButirSebaris(baris);
  var butir = butirPernyataan(baris);
  var urut = 0;
  baris.forEach(function (t) { var c = cocokNomorSoal(t); if (c && c.n === urut + 1 && c.sisa) urut++; });
  return butir && butir.isi.length >= (angka.length ? 2 : 3) && butir.isi.length <= 8 && urut === butir.isi.length && angka.every(function (x) { return +x >= 1 && +x <= urut; }) ? butir : null;
}
/**
 * Pilihan yang huruf A–E atau bulatannya hilang saat disalin: baris-baris pendek sesudah kalimat soal. Dikenali dari kuncinya (sama dengan salah
 * satu baris itu, atau berupa huruf) atau dari bentuk soalnya (pilihan ganda). → {tanya, isi} atau null.
 */
function pilihanPolos(baris, kt, bentuk, tanya) {
  if ((bentuk && bentuk !== 'PG' && bentuk !== 'PGK') || baris.length < 3 || RE_JODOHKAN.test(tanya)) return null;
  var polos = baris.map(function (t) { return tanpaGambar(t).trim(); });
  var a = -1;
  var kuat = false;
  polos.forEach(function (t, i) {
    if (!t && a === i - 1 && a >= 0) a = i;
    var rumpang = /(?:\.{3}|…|_{3}|\?|\b(?:adalah|ialah|yaitu|yakni|kecuali|disebut|dinamakan|merupakan))[\s.:]*$/i.test(t);
    if (rumpang || /[!:]$/.test(t)) { a = i; kuat = rumpang || mintaBanyakJawaban(t) || mintaSatuJawaban(t); }
  });
  var tanda = /\s*(?:\(\s*[*✓✔√]\s*\)|\*|[✓✔☑])$/;
  var isi = polos.slice(a + 1).map(function (t) { var m = tanda.exec(t); return { teks: m ? t.slice(0, m.index) : t, benar: !!m }; });
  var n = isi.length;
  if (a < 0 || n < 2 || n > 8 || !isi.every(function (x, i) { return x.teks && x.teks.length <= 120 && x.teks.charAt(0) !== '|' && !RE_BUTIR_DAFTAR.test(x.teks) && !(i && isi[i - 1].teks.length > 60 && /^[a-z]/.test(x.teks)); })) return null;
  var norm = function (x) { return String(x).toLowerCase().replace(/[()"'“”‘’]/g, '').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.;,]+$/g, ''); };
  var rapi = isi.map(function (x) { return norm(x.teks); });
  if (rapi.some(function (t, i) { return !t || rapi.indexOf(t) !== i; })) return null;
  var kunci = norm(kt);
  var bagian = !kunci ? [] : rapi.indexOf(kunci) >= 0 ? [kunci] : kt.split(/\s*[;|,\n]\s*(?:dan\s+)?|\s+dan\s+/i).map(norm).filter(Boolean);
  var sama = bagian.length > 0 && bagian.length < n && bagian.every(function (x) { return rapi.indexOf(x) >= 0; });
  var huruf = /^[A-Ha-h](?:\s*(?:,|&|dan)\s*[A-Ha-h])*$/.test(kt) && hurufDariKunci(kt, n, isi).length === kt.split(/\s*(?:,|&|dan)\s*/).length;
  var bertanda = isi.filter(function (x) { return x.benar; }).length;
  // Tanpa kunci dan tanpa keterangan bentuk: "Ibu kota Jepang adalah …" atau "Which …?" yang diikuti beberapa kata pendek.
  var kalimat = polos.slice(0, a + 1).filter(Boolean).pop() || '';
  var sepatah = n <= 5 && memintaPilihan(kalimat) && (/\?$/.test(kalimat) || !/\b(?:berikut|di\s*bawah|ini|following|below)\b/i.test(kalimat)) && isi.every(function (x) { return x.teks.split(/\s+/).length < 4 && !/[.,;:!?]$/.test(x.teks); });
  if (!sama && !(kuat && n >= 3 && n <= 6 && !RE_ESAI_KUAT.test(tanya) && (huruf || (!kt && (bentuk || sepatah || (bertanda && bertanda < n)))))) return null;
  return { tanya: baris.slice(0, a + 1), isi: baris.slice(a + 1).map(function (t, i) { return { teks: isi[i].benar ? t.replace(tanda, '') : t, raw: t, mk: null, benar: isi[i].benar, poin: null }; }) };
}
/** "Jamur termasuk tumbuhan. Pernyataan tersebut …." → ekornya hanya mengantar pilihan Benar/Salah, jadi dibuang. */
var RE_EKOR_PERNYATAAN = /(?:^|\s+)(?:(?:jadi|maka)\s*,?\s*)?(?:pernyataan|kalimat|ungkapan)\s+(?:tersebut|itu|ini|di\s*atas|di\s*samping)\s*(?:adalah|bernilai|merupakan|termasuk)?\s*(?:(?:pernyataan|kalimat)\s*)?(?:yang\s*)?[\s.…_:]*$/i;
function tanpaEkorPernyataan(baris) {
  baris = baris.slice();
  for (var i = baris.length - 1; i >= 0; i--) {
    if (!tanpaGambar(baris[i]) || baris[i].charAt(0) === '|') continue;
    var sisa = baris[i].replace(RE_EKOR_PERNYATAAN, '').trim();
    if (sisa) { baris[i] = sisa; return baris; }
    if (!baris.slice(0, i).some(function (t) { return tanpaGambar(t) && t.charAt(0) !== '|'; })) return baris;
    baris.splice(i, 1);
  }
  return baris;
}
/** "Tentukan benar atau salah! (1) Paus adalah mamalia. (2) Hiu adalah mamalia." dalam satu baris → satu baris tiap butir. */
function pecahButirSebaris(baris) {
  var out = [];
  baris.forEach(function (t) {
    var pos = [];
    if (t.charAt(0) !== '|') [/(^|\s)\((\d{1,2})\)\s*(?=\S)/g, /(^|\s)(\d{1,2})[.)]\s+(?=\S)/g].forEach(function (re) {
      if (pos.length > 1) return;
      pos = [];
      for (var m = re.exec(t); m; m = re.exec(t)) if (+m[2] === pos.length + 1) pos.push(m.index + m[1].length);
    });
    if (pos.length < 2) { out.push(t); return; }
    if (t.slice(0, pos[0]).trim()) out.push(t.slice(0, pos[0]).trim());
    pos.forEach(function (a, k) { out.push(t.slice(a, k + 1 < pos.length ? pos[k + 1] : t.length).trim()); });
  });
  return out;
}
/** Baris-baris di bawah judul kolom "Pernyataan  Benar  Salah": satu pernyataan tiap baris, kecuali sambungan kalimat di atasnya. → {tanya, isi} */
function barisKolomBs(baris, pos, kt, label) {
  var isi = baris.slice(pos).filter(tanpaGambar);
  if (!(kt && bsDariKunci(kt, isi.length, label))) {
    isi = isi.reduce(function (out, t) {
      if (out.length && /^[a-z]{2,}(?=[\s,.;:]|$)/.test(t) && !/[.!?]$/.test(out[out.length - 1])) out[out.length - 1] += ' ' + t; else out.push(t);
      return out;
    }, []);
  }
  if (isi.every(function (t, j) { return new RegExp('^' + (j + 1) + '\\s+\\S').test(t); })) isi = isi.map(function (t) { return t.replace(/^\d+\s+/, ''); });
  return isi.length >= 2 ? { tanya: baris.slice(0, pos), isi: isi } : null;
}
/** Satu pernyataan di akhir isi soal; kalimat perintah dan paragraf sebelumnya tetap menjadi pertanyaannya. → {tanya, isi} */
function pernyataanAkhir(baris) {
  baris = tanpaEkorPernyataan(baris);
  var z = baris.length - 1;
  while (z >= 0 && (!tanpaGambar(baris[z]) || baris[z].charAt(0) === '|')) z--;
  if (z < 0) return null;
  var tanya = baris.slice(0, z).concat(baris.slice(z + 1));
  var t = baris[z];
  // "Tentukan benar atau salah! Jakarta terletak di Pulau Jawa." → perintah dan pernyataannya dipisahkan.
  var k = kalimatImpor(t);
  if (k.length > 1 && (RE_PERINTAH.test(k[0].trim()) || mintaBenarSalah(k[0]))) {
    tanya.push(k[0].trim());
    t = t.slice(t.indexOf(k[0]) + k[0].length).trim();
  } else if (k.length === 1 && RE_PERINTAH_BS.test(t) && mintaBenarSalah(t)) return null;
  t = t.replace(/^pernyataan\s*:\s*(?=\S)/i, '');
  return t ? { tanya: tanya, isi: [t] } : null;
}

/** Kalimat berita yang utuh dengan tempat menjawab "(....)" di ujung, di bawah, atau di depan nomornya (kurung = tempatnya terpisah). */
function beritaBertempat(baris, kurung) {
  var t = baris.map(tanpaGambar).filter(Boolean).pop() || '';
  var m = /^([\s\S]*\S)\s*[(\[]([\s.…_]*)[)\]]\s*\.?$/.exec(t);
  if (!m && !kurung) return false;
  if (m) t = m[1];
  if (t.split(/\s+/).length < 3 || /[?!:]$|\.{2,}|…|_{2,}/.test(t) || RE_PERINTAH.test(t) || RE_KATA_ESAI.test(t) || RE_ESAI_KUAT.test(t) || RE_MINTA_ISIAN.test(t)) return false;
  return /\.$/.test(t) || ((!m || !/\S/.test(m[2])) && /\b(?:adalah|ialah|merupakan|termasuk|terletak)\s+\S|=\s*\S/i.test(t));
}

/** Tabel/daftar benar–salah yang diikuti pilihan A–E hanyalah bahan soalnya: dikembalikan ke isi soal di tempat semula. */
function pulangkanPernyataan(b) {
  var sudah = [];
  for (var i = b.teks.length; i >= 0; i--) {
    var sisip = [];
    b.pernyataan.forEach(function (p) {
      if ((p.pos || 0) !== i) return;
      if (!p.tabel) sisip.push(p.asli || p.teks);
      else if (sudah.indexOf(p.tabel) < 0) { sudah.push(p.tabel); sisip = sisip.concat(p.tabel.asli); }
    });
    b.teks = b.teks.slice(0, i).concat(sisip, b.teks.slice(i));
  }
  b.pernyataan = [];
  b.label = null;
}
/** Kalimat soal yang meminta memilih dari pilihannya: "… adalah ….", "Manakah …?", "Siapa penemu …?" (bukan "Apakah pernyataan …"). */
function bertanyaPilihan(t) {
  t = String(t || '').trim();
  return /(?:\.{3,}|…|_{3,})\s*[.:]?$/.test(t) || (/\?$/.test(t) && /\b(?:manakah|mana|siapa(?:kah)?|berapa(?:kah)?|kapan(?:kah)?|apa|bagaimana(?:kah)?|mengapa|which|what|who|when|where)\b/i.test(t.split('\n').pop()));
}
/** Kalimat soal yang jawabannya dipilih dari daftar di bawahnya: "Kalimat tanya yang tepat adalah ….", "Manakah …?". */
function memintaPilihan(tanya) {
  var akhir = String(tanya || '').trim().split('\n').pop();
  return /(?:\.{3,}|…|_{3,})\s*[.:]?$/.test(akhir) || /\b(?:manakah|mana|which)\b[^?]*\?$/i.test(akhir);
}
/** "Jelaskan istilah berikut!", "Hitunglah!": perintah untuk mengerjakan tiap butir di bawahnya. */
var RE_KERJAKAN_BUTIR = /^(?:jelaskan|uraikan|deskripsikan|ceritakan|bandingkan|buktikan|gambarkan|lukiskan|definisikan)(?:lah)?\b|^(?:hitung|tentukan|selesaikan|sederhanakan|cari|sebutkan|tuliskan|tulis|ubah|faktorkan|jabarkan|terjemahkan|lengkapi|jawab|kerjakan|isi)(?:lah)?(?:\s+\S+)?\s*[!.:]?$|^(?:hitung|tentukan|selesaikan|sederhanakan|cari|sebutkan|tuliskan|tulis|ubah|faktorkan|jabarkan|terjemahkan|lengkapi|jawab|kerjakan|isi)(?:lah)?\b.*(?:\bberikut\b|\bdi\s*bawah\b|\bmasing[\s-]*masing\b|\bdari\s*:?\s*$|:$)/i;
/**
 * "a. Jelaskan prosesnya! b. Berapa hasilnya?" atau "Jelaskan istilah berikut! a. respirasi b. fotosintesis": bagian-bagian soal
 * esai/isian, bukan pilihan jawaban. Kuncinya, bila ada, juga berbagian ("a. 17 b. 12"). polaPg: banyak pilihan yang dipakai soal
 * pilihan ganda lain di naskah ini.
 */
function anakSoal(opsi, tanya, kt, pg, polaPg) {
  if (memintaPilihan(tanya) || mintaBenarSalah(tanya) || mintaBanyakJawaban(tanya) || mintaSatuJawaban(tanya)) return false;
  if (/^[\s,&\/]*(?:[(\[]?[A-Ha-h][)\].]?(?=[\s,&\/)\].]|$)[\s,&\/]*)+$/.test(String(kt || '').replace(/\b(?:dan|atau|serta)\b/gi, ','))) return false;
  if (opsi.every(function (o) { return /\?$|\.{3,}|…|_{3,}/.test(o.teks) || RE_KATA_ESAI.test(o.teks); })) return true;
  if (pg) return false;
  var kunci = kt ? kunciAnakSoal(kt, opsi.length) : null;
  if (kunci) {
    var polos = function (t) { return tanpaGambar(t).toLowerCase().replace(/[^a-z0-9]/g, ''); };
    return !kunci.some(function (v, j) { return kataKunciBs(v).length || (polos(v) && polos(v) === polos(opsi[j].teks)); }) && !(opsi.length > 3 && kunci.every(function (v) { return /^\d$/.test(v); }));
  }
  var akhir = String(tanya || '').trim().split('\n').pop();
  var kalimat = kalimatImpor(akhir).pop() || '';
  return RE_KERJAKAN_BUTIR.test(kalimat.trim()) && !/⟦G\d+⟧/.test(tanya) && !(polaPg && polaPg[opsi.length] && !/^(?:jelaskan|uraikan|deskripsikan|definisikan)/i.test(kalimat.trim()));
}
/** Kunci "a. Tokyo b. Seoul" untuk n anak soal → ['Tokyo', 'Seoul']; null bila tidak bertanda huruf. */
function kunciAnakSoal(kt, n) {
  var pos = [];
  var re = /(^|[\s;,|])[(\[]?([A-Ha-h])[.)\]:]\s*(?=\S)/g;
  for (var m = re.exec(kt); m; m = re.exec(kt)) if (m[2].toUpperCase().charCodeAt(0) - 65 === pos.length) pos.push({ a: m.index, z: re.lastIndex });
  if (pos.length !== n || pos[0].a > 0) return null;
  return pos.map(function (p, j) { return kt.slice(p.z, j + 1 < n ? pos[j + 1].a : kt.length).replace(/^[\s;,|]+|[\s;,|]+$/g, ''); });
}
/**
 * Ubah satu blok mentah menjadi soal editor: bentuk soal, pilihan/pernyataan, kunci, poin, pembahasan, dan hal yang perlu dicek.
 * Urutan petunjuk bentuk soal dijelaskan di atas namaBentukSoal().
 */
function jadikanSoalImpor(b) {
  var perlu = [];
  var asal = b.asal.slice();
  var opsi = b.opsi;
  var pernyataan = b.pernyataan;
  var sendiri = b.teks.slice();
  if (sendiri.length) sendiri[0] = sendiri[0].replace(/^(?:pertanyaan|soal)\s*:\s*(?=\S)/i, '');
  var kotak = b.kotak || [];
  var bagian = b.bentukRentang || b.bentuk || '';
  var minta = b.tipe || (b.formulir === 'BS' ? '' : b.formulir) || '';
  var kt = tanpaGambar(b.kunci.length ? b.kunci.join(' ') : b.kunciSeksi || b.kunciDepan || '').trim();
  if (!kt && opsi.length >= 2 && !opsi.some(function (o) { return o.benar || o.poin !== null; })) kt = kunciDariBahas(b.bahas.concat(b.bahasSeksi || []).join('\n'));
  if (b.bersama && !opsi.length && !pernyataan.length && !kotak.length) {
    opsi = b.bersama.map(function (t) { return { teks: t, raw: t, mk: null, benar: false, poin: null }; });
    minta = minta || 'PG';
  }
  poinKurungImpor(opsi);
  if (opsi.length === 1 && !pernyataan.length && kotak.length < 2) { sendiri.push((b.hurufBesar ? 'A' : 'a') + '. ' + opsi[0].teks); opsi = []; }
  var anak = opsi.length >= 2 && !pernyataan.length && !kotak.length && ['PG', 'PGK', 'BS'].indexOf(minta) < 0 && bagian !== 'BS' && !opsi.some(function (o) { return o.benar || o.poin !== null || o.kotak || o.tanda; }) &&
    !kunciDariFormatImpor(opsi).length && anakSoal(opsi, sendiri.join('\n'), kt, bagian === 'PG' || bagian === 'PGK', b.polaPg) ? opsi.length : 0;
  if (anak) {
    // Soal esai atau isian dengan bagian a, b, c: bagian-bagiannya tetap di dalam pertanyaan.
    sendiri = sendiri.concat(opsi.map(function (o, j) { return hurufUrut(j + 1, !!b.hurufBesar) + '. ' + o.teks; }));
    opsi = [];
  }
  if (pernyataan.length && opsi.length >= 2) {
    pulangkanPernyataan(b);
    sendiri = b.teks.slice();
    pernyataan = [];
    kotak = [];
  }

  // Kalimat perintahnya bisa berada di pengantar soal ("Pilih semua jawaban yang benar!" sebelum wacana pendek).
  var tanya = (b.awalan ? b.awalan.teks : []).concat(sendiri).map(tanpaGambar).join('\n');
  var sebutBs = mintaBenarSalah(tanya);
  var banyak = mintaBanyakJawaban(tanya);
  var satu = mintaSatuJawaban(tanya);
  var konteksBs = minta === 'BS' || b.formulir === 'BS' || !!b.kolomBs || !!b.pasangan || (sebutBs && (!minta || minta === 'PGK')) || (!minta && bagian === 'BS' && !banyak);
  // "Hiu adalah mamalia. (....)" tanpa petunjuk apa pun: pernyataan yang dinilai benar atau salah.
  if (!konteksBs && !minta && !bagian && !kt && !opsi.length && !pernyataan.length && kotak.length < 2 && beritaBertempat(sendiri, b.tempatKurung)) konteksBs = true;
  // Soalnya meminta memilih jawaban ("… adalah ….", "Manakah …?"): "(benar)"/"(salah)" di ujung semua pilihan adalah kuncinya.
  var memilih = !konteksBs && (minta === 'PG' || minta === 'PGK' || (!minta && (bagian === 'PG' || bagian === 'PGK' || banyak || satu || bertanyaPilihan(tanya))));
  var bernilai = function (p) { return p && (p.nilai === true || p.nilai === false); };
  if (memilih && !opsi.length && pernyataan.length >= 2 && pernyataan.every(function (p) { return bernilai(p) && p.asli && cocokOpsiSoal(p.asli); })) {
    opsi = pernyataan.map(function (p) { return { teks: p.teks, raw: p.teks, mk: null, benar: p.nilai, poin: null }; });
    pernyataan = [];
  }
  // "Ibu kota Jepang adalah …. (B)": kuncinya di ujung kalimat soal.
  if (!kt && opsi.length >= 2 && sendiri.length && !opsi.some(function (o) { return o.benar || o.poin !== null; })) {
    var ujungKunci = /^([\s\S]*(?:\.{3,}|…\.*|[?:]))\s*[(\[]\s*((?:[A-H]|[a-h])(?:\s*(?:,|&|dan)\s*[A-Ha-h]){0,7})\s*[)\]]\s*\.?\s*$/.exec(sendiri[sendiri.length - 1]);
    var hurufUjung = ujungKunci ? ujungKunci[2].replace(/\s*(?:,|&|dan)\s*/g, '') : '';
    if (hurufUjung && (hurufUjung === hurufUjung.toUpperCase() || (!b.hurufBesar && hurufUjung === hurufUjung.toLowerCase())) &&
      hurufUjung.toUpperCase().split('').every(function (h, j, semua) { return h.charCodeAt(0) - 65 < opsi.length && semua.indexOf(h) === j; })) {
      kt = hurufUjung.toUpperCase().split('').join(', ');
      sendiri[sendiri.length - 1] = ujungKunci[1];
    }
  }

  // Kotak centang/bulatan tanpa huruf
  var dariKotak = '';
  var kotakDipilih = kt || kotak.some(function (x) { return x.o.benar; });
  var sesudahKotak = kotak.length ? sendiri.slice(kotak[kotak.length - 1].i + 1).map(tanpaGambar).filter(Boolean).join(' ') : '';
  if (kotak.length >= 2 && !kotakDipilih && (RE_ESAI_KUAT.test(tanya) || (sesudahKotak && !mintaBanyakJawaban(sesudahKotak) && !mintaBenarSalah(sesudahKotak)))) kotak = [];
  if (kotak.length >= 2 && opsi.length < 2 && !pernyataan.length && !kotak.every(function (x) { return x.lemah; })) {
    var berpasangan = kotak.length >= 4 && kotak.length % 2 === 0 && kotak.every(function (x, j) { return j % 2 || (kotak[j + 1] && kotak[j + 1].i === x.i + 1 && x.i > (j ? kotak[j - 1].i + 1 : 0) && pasanganBs(x.o.teks, kotak[j + 1].o.teks)); });
    if (berpasangan) {
      // Tiap pernyataan diikuti "☐ Benar ☐ Salah" pada baris di bawahnya.
      pernyataan = kotak.filter(function (_, j) { return j % 2 === 0; }).map(function (x) {
        var s = kotak[kotak.indexOf(x) + 1];
        return { teks: sendiri[x.i - 1].replace(RE_BUTIR_DAFTAR, ''), nilai: x.o.benar === s.o.benar ? null : pasanganBs(x.o.teks, s.o.teks).balik ? s.o.benar : x.o.benar, i: x.i - 1 };
      });
      b.label = b.label || pasanganBs(kotak[0].o.teks, kotak[1].o.teks).label;
      sendiri = sendiri.filter(function (_, i) { return !kotak.some(function (x) { return x.i === i; }) && !pernyataan.some(function (p) { return p.i === i; }); });
    } else {
      sendiri = sendiri.filter(function (_, i) { return !kotak.some(function (x) { return x.i === i; }); });
      var adaCentang = kotak.some(function (x) { return x.o.benar; });
      if (konteksBs && !pasanganBs(kotak[0].o.teks, kotak[1].o.teks)) pernyataan = kotak.map(function (x) { return { teks: x.o.teks, nilai: adaCentang ? x.o.benar : null }; });
      else { opsi = kotak.map(function (x) { return x.o; }); dariKotak = kotak.every(function (x) { return x.bulat; }) ? 'PG' : 'PGK'; }
    }
  } else if (opsi.length >= 2 && opsi.every(function (o) { return o.kotak; })) dariKotak = 'PGK';
  else if (!opsi.length && !pernyataan.length && !kotak.length && !konteksBs && butirPilihanSoal(b.butir, sendiri, { kt: kt, minta: minta, bagian: bagian, tanya: tanya, banyak: banyak })) {
    opsi = b.butir.map(function (x) { return x.o; });
    sendiri = sendiri.slice(0, b.butir[0].i);
    dariKotak = 'PG';
  } else if (!opsi.length && !pernyataan.length && !kotak.length && !konteksBs) {
    var bernomor = pilihanBernomor(sendiri, kt, minta || (banyak ? 'PGK' : bagian));
    if (bernomor) {
      opsi = bernomor.isi.map(function (t) { return { teks: t, raw: t, mk: null, benar: false, poin: null }; });
      sendiri = bernomor.tanya;
      dariKotak = minta === 'PG' || (!minta && !banyak && bagian === 'PG') ? 'PG' : 'PGK';
    }
    var polos = bernomor ? null : pilihanPolos(sendiri, kt, minta || bagian, tanya);
    if (polos) {
      opsi = polos.isi;
      sendiri = polos.tanya;
      dariKotak = 'PG';
    }
  }

  // Benar/Salah: pernyataannya bisa berupa pilihan berhuruf, butir daftar, satu kalimat, atau "A. Benar  B. Salah".
  var kataKunci = kataKunciBs(kt, tanya);
  var labelKunci = labelDariKata(kataKunci);
  // Kolom atau kalimatnya sudah menyebut Benar/Salah: kunci "Ya, Tidak" tidak mengubah tulisan pilihannya.
  var sudahBerlabel = (sebutBs && !labelBsDariTeks(tanya)) || !!b.kolomBs || !!b.pasangan || pernyataan.some(function (p) { return p.tabel; });
  var label = b.label || (konteksBs ? labelBsDariTeks(tanya) || (sebutBs || b.pasangan ? null : b.labelBagian) : null) || (sudahBerlabel ? null : labelKunci);
  var kunciNilai = kunciBenarSalah(kt) || !!labelKunci;
  // "Apakah benda berikut logam?" dengan butir "Besi (Ya)" dan "Kayu = Tidak": jawabannya ditulis di ujung tiap butir.
  var ujungYa = function (daftar) {
    var x = !konteksBs && !kt && daftar && daftar.length > 1 && /\bapakah\b/i.test(tanya) ? tandaUjungBs(daftar) : null;
    return x && x.every(function (y) { return /^(?:YA|IYA|TIDAK)$/.test(y.tanda); }) ? x : null;
  };
  var jadiPernyataan = function (daftar, centang) {
    var ujung = konteksBs && !daftar.some(tandaBsDalam) ? tandaUjungBs(daftar) : ujungYa(daftar);
    return daftar.map(function (t, j) {
      if (ujung) return { teks: ujung[j].teks, nilai: null, tanda: ujung[j].tanda };
      var p = buangTempatBs(t);
      if (!p.tanda) label = label || p.label;
      return { teks: p.teks, nilai: p.nilai === null && centang ? centang[j] : p.nilai, tanda: p.tanda };
    });
  };
  var nilaiTunggal;
  if (!pernyataan.length) {
    var pasangan = opsi.length === 2 ? pasanganBs(opsi[0].teks, opsi[1].teks) : null;
    var tanpaKalimat = !tanya.trim();
    if (pasangan && minta !== 'PG' && minta !== 'PGK' && (!pasangan.label || konteksBs) && !tanpaKalimat) {
      var ujung = pernyataanAkhir(sendiri);
      // "Nilai kebenaran p ∧ q adalah …." belum menjadi pernyataan: tetap pilihan ganda.
      if (ujung && (konteksBs || !/\b(?:adalah|ialah|yaitu|yakni|bernilai|merupakan|menjadi|hasilnya|nilainya|bersifat)\s*:?\s*(?:\.{3,}|…|_{3,})\s*\.?$/i.test(ujung.isi[0]))) {
        var pilih = [];
        opsi.forEach(function (o, j) { if (o.benar) pilih.push(j); });
        if (!pilih.length && kt) pilih = dariKotak && bsDariKunci(kt, 1, pasangan.label) ? [bsDariKunci(kt, 1, pasangan.label)[0] === !pasangan.balik ? 0 : 1] : hurufDariKunci(kt, 2, opsi);
        if (!pilih.length && kt && bsDariKunci(kt, 1, pasangan.label)) pilih = [bsDariKunci(kt, 1, pasangan.label)[0] === !pasangan.balik ? 0 : 1];
        if (!pilih.length) pilih = kunciDariFormatImpor(opsi);
        nilaiTunggal = pilih.length === 1 ? (pilih[0] === 0) === !pasangan.balik : null;
        pernyataan = [{ teks: buangTempatBs(ujung.isi[0]).teks, nilai: nilaiTunggal, tunggal: true }];
        sendiri = ujung.tanya;
        label = pasangan.label || label;
        opsi = [];
      }
    } else if (opsi.length >= 2) {
      var bertanda = opsi.map(function (o) { return o.tanda ? { teks: o.teks, nilai: true, tanda: o.tanda } : tandaBsDalam(o.teks); });
      var semuaTanda = bertanda.every(Boolean);
      if (bertanda.every(bernilai) ? memilih : !konteksBs && bertanda.some(function (x) { return x && x.nilai === true; })) {
        opsi.forEach(function (o, j) { if (bernilai(bertanda[j])) { o.teks = bertanda[j].teks; o.benar = bertanda[j].nilai; } });
        semuaTanda = false;
      }
      var hurufTunggal = /^[(\[]?[A-Ha-h][)\].]?$/.test(kt) && opsi.length > 2;
      var gayaPg = opsiGabungan(opsi) || hurufTunggal || (!sebutBs && minta !== 'BS' && /(?:\.{3,}|…|\?)\s*$/.test(tanya.trim()) && !semuaTanda) || opsi.some(function (o) { return o.poin !== null; });
      if (semuaTanda || (konteksBs && !gayaPg) || (minta !== 'PG' && ((kunciNilai && bsDariKunci(kt, opsi.length, label)) || ujungYa(opsi.map(function (o) { return o.teks; }))))) {
        pernyataan = jadiPernyataan(opsi.map(function (o) { return o.teks; }), opsi.some(function (o) { return o.benar; }) && opsi.map(function (o) { return o.benar; }));
        opsi = [];
      } else if (minta === 'BS' || bagian === 'BS') bagian = '';
    } else if (konteksBs || (minta !== 'ISIAN' && minta !== 'ESAI' && (kunciNilai || ujungYa((butirPernyataan(sendiri) || {}).isi))) || b.kunciDuaHuruf) {
      if (!butirPernyataan(sendiri)) sendiri = pecahButirSebaris(sendiri);
      var butir = butirPernyataan(sendiri) || (b.posKolomBs && !kotak.length ? barisKolomBs(sendiri, b.posKolomBs, kt, label) : null);
      if (butir && !konteksBs && !bsDariKunci(kt, butir.isi.length, label) && !ujungYa(butir.isi)) butir = null;
      if (butir && kt && bsDariKunci(kt, 1, label) && /^\W*(?:[BSTF]|benar|salah|true|false)\W*$/i.test(kt)) butir = null;
      // "Apakah hiu bernapas dengan paru-paru? Kunci: Tidak" adalah pertanyaan, bukan pernyataan yang dinilai.
      var hasilP = butir || (konteksBs || !labelKunci ? pernyataanAkhir(sendiri) : null);
      // Kunci berupa kalimat atau kata lain berarti soalnya memang bukan Benar/Salah.
      if (hasilP && (minta === 'BS' || sebutBs || !kt || bsDariKunci(kt, hasilP.isi.length, label))) {
        pernyataan = jadiPernyataan(hasilP.isi).filter(function (p) { return p.teks; });
        if (hasilP.isi.length === 1 && pernyataan.length) {
          pernyataan[0].tunggal = true;
          if (pernyataan[0].nilai === null) pernyataan[0].nilai = b.pasangan ? b.pasangan.nilai : typeof b.nilaiDepan === 'boolean' ? b.nilaiDepan : null;
        }
        if (pernyataan.length) sendiri = hasilP.tanya;
      }
    }
  }

  // Tanda di ujung tiap pernyataan dibaca bersama: [S] berarti Sesuai bila pasangannya [TS], Salah bila pasangannya [B].
  var bertandaKata = pernyataan.filter(function (p) { return p.tanda; });
  if (bertandaKata.length) {
    var kataTanda = bertandaKata.map(function (p) { return p.tanda; });
    label = label || (sudahBerlabel ? null : labelDariKata(kataTanda));
    var nilaiTanda = bsDariKunci(kataTanda.join(', '), kataTanda.length, label);
    if (nilaiTanda) bertandaKata.forEach(function (p, j) { p.nilai = nilaiTanda[j]; });
  }

  var teks = sendiri;
  if (b.awalan) { teks = b.awalan.teks.concat(teks.length && b.awalan.teks.length ? [''] : [], teks); asal = b.awalan.asal.concat(asal); }
  if (b.wacana) { teks = b.wacana.teks.concat(teks.length ? [''] : [], teks); asal = b.wacana.asal.concat(asal); }
  var bahas = b.bahas.join('\n').trim();
  if (b.bahasSeksi) bahas = (bahas ? bahas + '\n' : '') + b.bahasSeksi;
  var q = {
    tipe: 'PG', pertanyaan: teks.join('\n').replace(/\t+/g, ' ').replace(/ {2,}/g, ' ').trim(), opsi: [], kunci: null, kunciJamak: null, poinOpsi: null, labelBs: null,
    bobot: b.bobot > 0 ? Math.min(100, b.bobot) : 1, pembahasan: bahas, bagian: b.bagian, lampiran: null, nomorAsli: b.nomor, gambar: [], perluCek: perlu, sumberKunci: '', asal: asal,
  };
  if (!q.pertanyaan && !opsi.length && !pernyataan.length && !kt) return null;

  if (pernyataan.length && !opsi.length) {
    var kunciBs = bsDariKunci(kt, pernyataan.length, label);
    q.tipe = 'BS';
    q.labelBs = label;
    q.opsi = pernyataan.map(function (p) { return p.teks; });
    q.kunciJamak = pernyataan.map(function (p, j) { return p.nilai === null && kunciBs ? kunciBs[j] : p.nilai; });
    q.sumberKunci = pernyataan.some(function (p) { return p.nilai !== null; }) ? (nilaiTunggal === undefined || !kt ? 'tanda' : b.kunci.length ? 'kunci' : 'daftar') : kunciBs ? (b.kunci.length ? 'kunci' : 'daftar') : '';
    if (q.kunciJamak.indexOf(null) >= 0) perlu.push(cekBsKosong(label));
    if (pernyataan.length > MAKS_PERNYATAAN) perlu.push('pernyataannya lebih dari ' + MAKS_PERNYATAAN + ' — bagi menjadi beberapa soal');
    if (!q.pertanyaan) q.pertanyaan = pertanyaanBsBawaan(label, pernyataan.length);
  } else if (opsi.length >= 2) {
    var adaTanda = opsi.some(function (o) { return o.benar || o.poin !== null; });
    var subEsai = !kt && !adaTanda && !dariKotak && minta !== 'PG' && minta !== 'PGK' && !kunciDariFormatImpor(opsi).length && !memintaPilihan(tanya) &&
      (bagian === 'ESAI' || minta === 'ESAI' || (bagian === 'ISIAN' && !b.hurufBesar) || minta === 'ISIAN' || opsi.filter(function (o) { return RE_KATA_ESAI.test(o.teks); }).length * 2 >= opsi.length);
    if (subEsai || (kt && (minta === 'ESAI' || (bagian === 'ESAI' && !hurufDariKunci(kt, opsi.length, opsi).length)))) {
      q.tipe = 'ESAI';
      q.pertanyaan = (q.pertanyaan + '\n' + opsi.map(function (o, j) { return hurufUrut(j + 1, !!b.hurufBesar) + '. ' + o.teks; }).join('\n')).trim();
      if (kt) q.pembahasan = ('Kunci jawaban: ' + kt + (q.pembahasan ? '\n' + q.pembahasan : '')).trim();
    } else {
      var kompleks = '';
      if (minta === 'PG' || minta === 'PGK') kompleks = minta;
      else if (banyak) kompleks = 'PGK';
      else if (satu || opsiGabungan(opsi)) kompleks = 'PG';
      else if (dariKotak) kompleks = dariKotak === 'PGK' ? 'PGK?' : 'PG';
      else if (bagian === 'PG' || bagian === 'PGK') kompleks = bagian;
      if ((!kompleks || kompleks === 'PG') && !satu && minta !== 'PG' && RE_BANYAK_LEMAH.test(tanya) && !opsi.some(function (o) { return /,\s|\sdan\s|\s&\s/.test(o.teks); })) kompleks = 'PGK?';
      q.opsi = opsi.map(function (o) { return o.teks; });
      if (q.opsi.some(function (o) { return !o; })) perlu.push('ada pilihan jawaban yang masih kosong');
      terapkanKunciOpsiImpor(q, opsi, kt, kompleks, b.kunci.length ? 'kunci' : 'daftar', perlu, !!dariKotak && !b.opsi.length);
    }
  } else {
    bentukTanpaPilihan(b, q, { minta: minta, bagian: bagian, kt: kt, baris: sendiri, tanya: tanya, perlu: perlu, anak: anak });
  }
  if (!minta && (bagian === 'JODOH' || (!q.opsi.length && RE_JODOHKAN.test(q.pertanyaan)))) perlu.push('soal menjodohkan — ubah menjadi pilihan ganda atau isian singkat');
  if (!q.pertanyaan) perlu.push('pertanyaan masih kosong');
  if (b.formulir || b.dariFormulir) q.pertanyaan = q.pertanyaan.replace(/\s*\*?\s*(?:\(?\d+\s*(?:poin|points?)\)?)?\s*\*?\s*$/i, '');
  tempatkanGambarImpor(q);
  if (!q.gambar.length && RE_SEBUT_GAMBAR.test(q.pertanyaan) && !/^\s*\|\s/m.test(q.pertanyaan)) perlu.push(CEK_GAMBAR);
  return q;
}
/** Soal tanpa pilihan dan tanpa pernyataan: isian singkat, esai, atau pilihan ganda yang pilihannya tidak terbaca. */
function bentukTanpaPilihan(b, q, x) {
  var kt = x.kt;
  var minta = x.minta;
  var hurufKunci = /^[(\[]?[A-E][)\].]?(?:\s*(?:,|dan|&)\s*[(\[]?[A-E][)\].]?)*$/.test(kt) || (hurufRapat(kt) && kt === kt.toUpperCase() && !/^[BS]+$/.test(kt));
  var esaiKuat = RE_ESAI_KUAT.test(x.tanya);
  var pg = x.anak ? '' : minta === 'PG' || minta === 'PGK' ? minta : !minta && (!kt || hurufKunci) && !esaiKuat && (x.bagian === 'PG' || x.bagian === 'PGK') ? x.bagian : !minta && !x.bagian && hurufKunci && b.lazimOpsi ? 'PG' : '';
  if (pg) {
    // Pilihannya mungkin berupa gambar atau tertinggal di file: siapkan tempatnya agar bentuk dan kuncinya tidak hilang.
    var huruf = kt.replace(/\b(?:dan)\b/g, ' ').match(/[A-E]/g) || [];
    var n = Math.max(b.lazimOpsi || 4, huruf.length ? huruf.sort()[huruf.length - 1].charCodeAt(0) - 64 : 0);
    var kosong = [];
    while (kosong.length < n) kosong.push({ teks: '', raw: '', mk: null, benar: false, poin: null });
    q.opsi = kosong.map(function () { return ''; });
    x.perlu.push('pilihan jawabannya tidak terbaca — isi pilihannya atau ubah bentuk soal');
    terapkanKunciOpsiImpor(q, kosong, kt, pg, b.kunci.length ? 'kunci' : 'daftar', x.perlu);
    return;
  }
  var bagianIsian = x.bagian === 'ISIAN' || x.bagian === 'JODOH';
  var tempat = adaTempatIsian(x.baris) || (b.tempat > 0 && b.tempat < 3 && !(b.garis > 1));
  // "a. Ibu kota Jepang adalah …. b. Ibu kota Korea adalah …." dijawab berurutan dalam satu kotak.
  var rumpang = Math.max(x.anak || 0, (q.pertanyaan.replace(/^\|.*$/gm, '').match(/(?:\.\s?){3,}|…+|_{2,}/g) || []).length);
  var petunjukUrut = '\n(Tulis ' + rumpang + ' jawaban berurutan, pisahkan dengan koma.)';
  if (kt) {
    var bagianKunci = x.anak ? kunciAnakSoal(kt, x.anak) : null;
    var alternatif = bagianKunci || pecahKunciIsian(kt);
    var sebutan = bagianKunci ? [kt] : [].concat.apply([], alternatif.map(function (s) { return kunciBergaris(s).slice(0, Math.max(1, kunciBergaris(s).length - 1)); }));
    var kata = Math.max.apply(null, sebutan.map(function (s) { return s.split(/\s+/).length; }).concat([0]));
    var panjang = sebutan.length > 1 ? Math.max.apply(null, sebutan.map(function (s) { return s.length; })) : kt.length;
    var batas = bagianIsian ? [100, 12] : tempat || RE_MINTA_ISIAN.test(x.tanya) ? [60, 7] : [40, 4];
    var esai = minta === 'ESAI' || (minta !== 'ISIAN' && (x.bagian === 'ESAI' || panjang > batas[0] || kata > batas[1] ||
      (!bagianIsian && (esaiKuat || (RE_KATA_ESAI.test(q.pertanyaan) && kata > 2)))));
    if (esai || !alternatif.length) {
      q.tipe = 'ESAI';
      q.pembahasan = ('Kunci jawaban: ' + (b.kunci.length > 1 ? tanpaGambar(b.kunci.join('\n')).trim() : kt) + (q.pembahasan ? '\n' + q.pembahasan : '')).trim();
    } else {
      q.tipe = 'ISIAN';
      // "Ibu kota Jepang adalah …. dan Korea ….": dua tempat kosong dijawab dalam satu kotak (pemisahnya bebas, lihat isianBenar).
      var potong = bagianKunci || rumpang > 1 ? bagianKunci || kt.split(/\s*[;|\n]\s*|\s*,\s+(?:dan\s+)?|\s+dan\s+/i).map(function (s) { return s.trim(); }).filter(Boolean) : [];
      if (potong.length > 1 && potong.length === rumpang) {
        alternatif = [potong.join(', ')];
        q.pertanyaan += petunjukUrut;
      } else if (!bagianKunci) alternatif = luaskanKunciIsian(alternatif);
      q.kunciJamak = alternatif;
      if (hurufKunci && minta !== 'ISIAN' && /(?:\.{3}|…|_{3}|\?)[\s.]*\S+\s+\S[^.…_?]*$/.test(q.pertanyaan)) x.perlu.push('pilihan jawabannya tidak terbaca (kuncinya berupa huruf) — isi pilihannya atau ubah bentuk soal');
      else if (!minta && !bagianIsian && x.baris.length > 2 && !/(?:\.{3}|…|_{3}|[?!:])[\s.]*$/.test(x.baris[x.baris.length - 1]) && x.baris.slice(1).some(function (t) { return t.trim().toLowerCase() === kt.toLowerCase(); })) x.perlu.push('pilihan jawabannya mungkin masih menyatu dengan pertanyaan — bila ini pilihan ganda, ubah bentuk soalnya');
      q.sumberKunci = b.kunci.length ? 'kunci' : 'daftar';
    }
    return;
  }
  if (minta === 'ISIAN' || (minta !== 'ESAI' && (bagianIsian || (x.bagian !== 'ESAI' && !esaiKuat && !(b.garis > 2) && (tempat || RE_MINTA_ISIAN.test(x.tanya)))))) {
    q.tipe = 'ISIAN';
    q.kunciJamak = [];
    if (x.anak) q.pertanyaan += petunjukUrut;
    x.perlu.push('isi jawaban benar');
  } else {
    q.tipe = 'ESAI';
  }
}
/** "300 | tiga ratus", "Tokyo atau Tokio" → tiap jawaban yang diterima. */
function pecahKunciIsian(kt) {
  return kt.split(/\s*\|\s*|\s+atau\s+|\s*;\s*/i).map(function (s) { return s.replace(/^["'“]|["'”.]$/g, '').trim(); }).filter(Boolean);
}
/** Sebutan lain yang ditulis dengan garis miring atau di dalam kurung ikut diterima. */
function luaskanKunciIsian(daftar) {
  return daftar.reduce(function (semua, k) {
    return semua.concat(kunciBergaris(k).length > 1 ? kunciBergaris(k) : kunciBerkurung(k)).filter(function (x, i, d) { return d.indexOf(x) === i; });
  }, []);
}
/** Kunci isian "4 (empat)", "khatulistiwa (ekuator)", "12 (cm)" → jawaban lain yang juga diterima; keterangan di dalam kurung tidak ikut. */
var RE_KATA_BILANGAN = /^(?:(?:minus|negatif|nol|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|seribu|sejuta|setengah|seperempat|belas|puluh|ratus|ribu|juta|miliar|koma|per)(?:\s+|$))+$/i;
var RE_SATUAN_UKUR = /(?:^|[\s\d])(?:(?:kilo|hekto|deka|desi|senti|mili|mikro|mega)?(?:meter|gram|liter)|detik|sekon|jam|menit|hari|tahun|newton|joule|kalori|watt|volt|ampere|coulomb|pascal|kelvin|celcius|celsius|mol|orang|buah|kg|km|cm|mm|ml|dm)(?![a-z])/i;
/** "BPUPKI / Badan Penyelidik …", "Soekarno/Bung Karno" → tiap sebutan diterima, juga tulisan lengkapnya; "60 km/jam", "3/4", "dan/atau" tetap utuh. */
function kunciBergaris(k) {
  var x = k.split(/\s*\/\s*/);
  var berjarak = / \/ /.test(k);
  if (x.length < 2 || x.length > 5 || /[|]/.test(k) || !x.every(function (y) { return y.length >= (berjarak ? 2 : 4) && /[A-Za-z]{2}/.test(y) && !/[\d=<>()]/.test(y) && !RE_SATUAN_UKUR.test(y) && !/^(?:dan|atau)$/i.test(y); })) return [k];
  return x.concat([k]);
}
function kunciBerkurung(k) {
  var m = /^([^()]*[^()\s])\s+\(([^()]+)\)$/.exec(k);
  if (!m || m[1].length > 60 || m[2].length > 40) return [k];
  var angka = /^[-+−]?[\d.,\/]+$/;
  var dalam = m[2].trim();
  if (angka.test(m[1])) return RE_KATA_BILANGAN.test(dalam) ? [m[1], dalam] : /^[^\s\d=]{1,8}$/.test(dalam) ? [m[1], m[1] + ' ' + dalam] : [m[1]];
  if (angka.test(dalam)) return RE_KATA_BILANGAN.test(m[1]) ? [m[1], dalam] : [m[1]];
  return dalam.split(/\s+/).length > 4 || /^(?:dari|karena|yaitu|yakni|proses|bukan|lihat|hal|halaman|skor|nilai|poin|bobot|jawaban|kunci|huruf|tanpa|dengan|dalam|pada|untuk|misalnya|contoh|boleh|satuan|pembulatan|dibulatkan|sekitar|kira-kira|kurang|lebih)\b/i.test(dalam) ? [m[1]] : [m[1], dalam];
}
/** Poin TKP yang ditulis "(1)" … "(5)" di akhir setiap pilihan (tepat satu dari tiap angka 1–n). */
function poinKurungImpor(opsi) {
  if (opsi.length < 3) return;
  var angka = opsi.map(function (o) { var m = /\s*\((\d)\)\s*$/.exec(o.teks); return m && m.index > 0 && o.poin === null ? { n: +m[1], i: m.index } : null; });
  if (angka.indexOf(null) >= 0) return;
  var urut = angka.map(function (x) { return x.n; }).sort();
  if (!urut.every(function (x, i) { return x === i + 1; })) return;
  opsi.forEach(function (o, i) { o.poin = angka[i].n; o.teks = o.teks.slice(0, angka[i].i); });
}
/** Penanda ⟦Gn⟧ → [GAMBAR k] sesuai urutan kemunculan; satu gambar di akhir soal tidak perlu tanda. */
function tempatkanGambarImpor(q) {
  var semua = [q.pertanyaan].concat(q.opsi, [q.pembahasan]).map(idGambarDalam);
  semua.forEach(function (ids) { ids.forEach(function (g) { if (q.gambar.indexOf(g) < 0) q.gambar.push(g); }); });
  if (!q.gambar.length) return;
  var akhir = /\s*⟦G\d+⟧$/.exec(q.pertanyaan);
  if (q.gambar.length === 1 && akhir && semua.reduce(function (n, ids) { return n + ids.length; }, 0) === 1) {
    q.pertanyaan = q.pertanyaan.slice(0, akhir.index).trim() || 'Perhatikan gambar berikut.';
    return;
  }
  var ubah = function (t) { return t.replace(PENANDA_GAMBAR, function (_, g) { return '[GAMBAR ' + (q.gambar.indexOf(+g) + 1) + ']'; }); };
  q.pertanyaan = ubah(q.pertanyaan);
  q.opsi = q.opsi.map(ubah);
  q.pembahasan = ubah(q.pembahasan);
}
function kunciDariFormatImpor(opsi) {
  var masker = opsi.map(function (o) { return tandaFormatImpor(o.raw, o.mk); });
  var urutan = [2, 8, 1, 4]; // sorot, berwarna, tebal, garis bawah
  for (var u = 0; u < urutan.length; u++) {
    var pilih = [];
    masker.forEach(function (m, j) { if (m & urutan[u]) pilih.push(j); });
    if (pilih.length && pilih.length < opsi.length) return pilih;
  }
  return [];
}
/** tipeMinta: 'PG', 'PGK', 'PGK?' (dugaan dari kotak centang/kalimat; satu kunci saja berarti PG), atau '' (menurut jumlah kuncinya). */
function terapkanKunciOpsiImpor(q, opsi, kt, tipeMinta, sumberLabel, perlu, tanpaHuruf) {
  var n = opsi.length;
  var poinKunci = poinDariKunci(kt, n);
  if (opsi.some(function (o) { return o.poin !== null; }) || poinKunci) {
    q.tipe = 'PG';
    q.poinOpsi = poinKunci || opsi.map(function (o) { return o.poin === null ? 0 : o.poin; });
    var maks = Math.max.apply(null, q.poinOpsi);
    q.kunci = q.poinOpsi.indexOf(maks);
    q.sumberKunci = 'poin';
    if (!(maks > 0)) perlu.push('isi poin tiap pilihan');
    return;
  }
  var set = [];
  var sumber = '';
  opsi.forEach(function (o, j) { if (o.benar) set.push(j); });
  if (set.length) sumber = 'tanda';
  if (!set.length && kt) { set = hurufDariKunci(kt, n, opsi, tanpaHuruf); if (set.length) sumber = sumberLabel; }
  if (!set.length) { set = kunciDariFormatImpor(opsi); if (set.length) sumber = 'format'; }
  if (tipeMinta === 'PGK' || set.length > 1 || (tipeMinta === 'PGK?' && !set.length)) {
    q.tipe = 'PGK';
    q.kunciJamak = set;
  } else {
    q.tipe = 'PG';
    q.kunci = set.length ? set[0] : null;
  }
  q.sumberKunci = sumber;
  // "1. B. 2x = 4 maka x = 2" atau kunci yang tidak dikenali: keterangannya disimpan di pembahasan, bukan dibuang.
  var ket = kt && sumber !== 'tanda' ? (set.length ? (set.length === 1 && /^[(\[]?[A-Ha-h](?:[.)\]:]\s*|\s+)(\S.{4,})$/.exec(kt) || [])[1] : kt.length > 1 ? 'Kunci jawaban: ' + kt : '') : '';
  if (ket) {
    var polos = function (t) { return tanpaGambar(t).toLowerCase().replace(/[^a-z0-9]/g, ''); };
    if (!set.length || polos(opsi[set[0]].teks).indexOf(polos(ket)) < 0) q.pembahasan = (ket + (q.pembahasan ? '\n' + q.pembahasan : '')).trim();
  }
  if (!set.length) perlu.push(CEK_KUNCI_KOSONG);
  else if (q.tipe === 'PGK' && set.length === 1) perlu.push('kunci pilihan ganda kompleks ini baru satu — tandai jawaban benar lainnya bila ada');
  var maksOpsi = q.tipe === 'PGK' ? 8 : 6;
  if (n > maksOpsi) perlu.push('pilihan jawaban lebih dari ' + maksOpsi + ' — hapus yang berlebih');
}

/** Urai teks tempelan (kotak "Tempel soal") — memakai pengurai yang sama dengan impor file. */
function parseTempelSoal(teks) {
  return uraiSoal(barisTeksImpor(teks), { sumber: 'teks' });
}

/* ---------------------------------------------------------------- Membaca file apa pun */
function bacaBufferImpor(f) {
  if (f.arrayBuffer) return f.arrayBuffer();
  return new Promise(function (ok, gagal) {
    var r = new FileReader();
    r.onload = function () { ok(r.result); };
    r.onerror = function () { gagal(galatImpor('Gagal membaca file.')); };
    r.readAsArrayBuffer(f);
  });
}
function teksBuffer(buf) {
  var u8 = new Uint8Array(buf);
  // Berkas teks/CSV dari Windows: UTF-16 bila berawalan BOM, dan Windows-1252 bila bukan UTF-8 yang sah.
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}

/**
 * Jenis isi file dikenali dari byte awalnya, bukan dari namanya: file .doc bisa berisi .docx, RTF, atau halaman web,
 * dan file dari WhatsApp/Google Drive kadang tanpa ekstensi. eks hanya dipakai bila isinya tidak punya tanda khusus.
 */
function jenisIsiImpor(buf, eks) {
  var u8 = new Uint8Array(buf);
  var awal = '';
  for (var i = 0; i < Math.min(1024, u8.length); i++) awal += String.fromCharCode(u8[i]);
  if (awal.slice(0, 2) === 'PK') {
    var zip = bacaZip(buf);
    if (entriZip(zip, 'word/document.xml')) return 'docx';
    if (entriZip(zip, 'xl/workbook.xml')) return 'xlsx';
    if (entriZip(zip, 'ppt/presentation.xml')) return 'pptx';
    if (entriZip(zip, 'content.xml')) return /opendocument\.text/.test(awal) || eks === 'odt' ? 'odt' : /spreadsheet/.test(awal) ? 'ods' : 'odp';
    return EKS_WORD.indexOf(eks) >= 0 ? 'docx' : eks === 'xlsx' || eks === 'xlsm' ? 'xlsx' : 'zip';
  }
  if (awal.slice(0, 8) === '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1') return 'ole';
  if (awal.indexOf('%PDF-') >= 0) return 'pdf';
  if (/^\s*\{\\rtf/.test(awal)) return 'rtf';
  if (awal.slice(0, 4) === '\x89PNG') return 'png';
  if (awal.slice(0, 3) === '\xff\xd8\xff') return 'jpg';
  if (awal.slice(0, 4) === 'GIF8') return 'gif';
  if (awal.slice(0, 4) === 'RIFF' && awal.slice(8, 12) === 'WEBP') return 'webp';
  if (awal.slice(4, 8) === 'ftyp' && /hei|hev|mif1|avif/.test(awal.slice(8, 24))) return 'heic';
  if (awal.slice(0, 2) === 'BM' && eks === 'bmp') return 'bmp';
  if (/^MIME-Version:/i.test(awal) && /multipart\/related/i.test(awal)) return 'mht';
  if (/^(?:\xef\xbb\xbf)?\s*<(?:!doctype|html|head|body|\?xml|!--|div|p|table|meta)\b/i.test(awal) || eks === 'htm' || eks === 'html') return 'html';
  if (eks === 'csv' || eks === 'txt' || eks === 'md') return eks;
  return '';
}
var SARAN_FORMAT_SOAL = 'Gunakan PDF, Word (.docx/.doc), Excel (.xlsx), atau foto soal (JPG/PNG).';
var FORMAT_TAK_DIDUKUNG = {
  pptx: 'File PowerPoint belum dapat dibaca. Buka filenya, pilih Simpan sebagai PDF, lalu unggah PDF-nya.',
  ods: 'File OpenDocument Spreadsheet belum dapat dibaca. Simpan sebagai Excel (.xlsx), lalu unggah lagi.',
  odp: 'File presentasi belum dapat dibaca. Simpan sebagai PDF, lalu unggah PDF-nya.',
  xls: 'File Excel lama (.xls) belum dapat dibaca. Buka di Excel, simpan sebagai .xlsx, lalu unggah lagi.',
  mht: 'File ini halaman web yang disimpan Word. Buka di Word, simpan sebagai .docx atau PDF, lalu unggah lagi.',
};

/**
 * Baca satu file soal → Promise<dok>:
 *   {nama, baris, gambar, sumber, tataLetak?, abaikanGambar?, bentuk?, halaman?, ocr?: [halaman], gagalOcr?: [{hal, pesan}], potong?, kanvas?, ulangOcr?}
 * PDF, Word (.docx/.doc), Excel, dan teks dibaca di peramban. Yang butuh Google Drive milik lembaga (lewat server):
 * halaman hasil scan & foto (OCR), ODT/RTF/halaman web, serta cadangan bila peramban tidak mampu membacanya sendiri.
 */
function bacaFileSoal(f, kabar) {
  kabar = kabar || function () {};
  if (!f.size) return Promise.reject(galatImpor('File "' + f.name + '" kosong.'));
  var eks = eksFileImpor(f.name);
  return bacaBufferImpor(f).then(function (buf) {
    var jenis = jenisIsiImpor(buf, eks);
    var server = function (e) { return function (g) { if (g && ['ZIP', 'DOCX', 'DOC', 'DOCLAMA', 'PDFJS'].indexOf(g.kode) < 0) throw g; return konversiFileSoal(f, e, kabar, g); }; };
    if (jenis === 'docx') return bacaDocx(buf, { sumber: 'docx' }).catch(server('docx'));
    if (jenis === 'xlsx') return bacaXlsx(buf);
    if (jenis === 'pdf') return bacaPdfSoal(buf, kabar).catch(server('pdf'));
    if (jenis === 'ole') {
      var ole = null;
      try { ole = bukaOle(buf); } catch (e) { ole = null; }
      if (ole && ole.encryptedpackage) throw galatImpor('File ini dikunci kata sandi. Buka di Word/Excel, hapus kata sandinya, simpan, lalu unggah lagi.', 'SANDI');
      if (ole && !ole.worddocument && (ole.workbook || ole.book)) throw galatImpor(FORMAT_TAK_DIDUKUNG.xls);
      if (ole && !ole.worddocument && ole['powerpoint document']) throw galatImpor(FORMAT_TAK_DIDUKUNG.pptx);
      return bacaDoc(buf).catch(server('doc'));
    }
    if (jenis === 'rtf' || jenis === 'odt' || jenis === 'html') return konversiFileSoal(f, jenis, kabar);
    if (jenis === 'csv') {
      var out = [];
      susunTabelImpor(barisCsvImpor(teksBuffer(buf)).map(function (r) { return r.map(selDariTeks); }), out, null, true);
      return { baris: out, gambar: [], sumber: 'csv' };
    }
    if (jenis === 'txt' || jenis === 'md') return { baris: barisTeksImpor(teksBuffer(buf)), gambar: [], sumber: 'teks' };
    if (EKS_SOAL_FOTO.indexOf(jenis) >= 0) return bacaFotoSoal(f, jenis, kabar);
    if (FORMAT_TAK_DIDUKUNG[jenis]) throw galatImpor(FORMAT_TAK_DIDUKUNG[jenis]);
    if (EKS_SOAL_DOKUMEN.indexOf(eks) >= 0) throw galatImpor('File "' + f.name + '" tidak dapat dibuka: isinya bukan dokumen yang valid, atau file rusak.');
    if (EKS_SOAL_FOTO.indexOf(eks) >= 0) throw galatImpor('File "' + f.name + '" tidak dapat dibuka: isinya bukan foto yang valid, atau file rusak.');
    throw galatImpor('Format .' + (eks || '?') + ' belum didukung. ' + SARAN_FORMAT_SOAL);
  }).then(function (dok) {
    dok.nama = f.name;
    dok.gambar = dok.gambar || [];
    return dok;
  });
}

/** Baca beberapa file sekaligus (mis. foto tiap halaman, atau file soal + file kunci) menjadi satu dokumen. */
function bacaBanyakFileSoal(daftar, kabar) {
  kabar = kabar || function () {};
  var kunci = function (f) { return /kunci|jawaban|pembahasan|answer/i.test(f.name) && !/soal/i.test(f.name) ? 1 : 0; };
  var files = Array.prototype.slice.call(daftar).sort(function (a, b) {
    return kunci(a) - kunci(b) || a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' });
  });
  if (files.length < 2) return bacaFileSoal(files[0], kabar);
  var hasil = [];
  return files.reduce(function (p, f, i) {
    return p.then(function () {
      return bacaFileSoal(f, function (t) { kabar('File ' + (i + 1) + ' dari ' + files.length + ': ' + t); }).then(function (d) { d.kunci = !!kunci(f); hasil.push(d); }, function (e) {
        throw galatImpor(f.name + ': ' + e.message, e.kode);
      });
    });
  }, Promise.resolve()).then(function () { return gabungDokImpor(hasil); });
}
/** Gabungkan beberapa hasil baca: nomor gambar & halaman digeser agar tidak bertabrakan. */
function gabungDokImpor(daftar) {
  var out = { nama: daftar.map(function (d) { return d.nama; }).join(', '), baris: [], gambar: [], sumber: daftar[0].sumber, bentuk: 0, halaman: 0, ocr: [], gagalOcr: [], bagianDok: [] };
  daftar.forEach(function (d) {
    var geserG = out.gambar.length;
    var geserH = out.halaman;
    // Hasil konversi Google Drive: baris yang terpotong perlu disambung; yang dibaca di peramban sudah tersusun rapi.
    var lunak = (d.sumber === 'pdf' || d.sumber === 'gambar') && !d.tataLetak;
    if (d.kunci) out.baris.push({ t: '', kendali: 'kunci' });
    d.baris.forEach(function (L) {
      var B = {};
      for (var k in L) B[k] = L[k];
      if (B.t && !d.abaikanGambar) B.t = B.t.replace(PENANDA_GAMBAR, function (_, n) { return '⟦G' + (+n + geserG) + '⟧'; });
      if (B.t && d.abaikanGambar) { B.t = B.t.replace(PENANDA_GAMBAR, ''); B.mk = null; }
      if (B.mk && B.mk.length !== B.t.length) B.mk = null;
      if (B.asal) B.asal = B.asal.map(function (a) { return { hal: a.hal + geserH, x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 }; });
      if (lunak) B.lunak = true;
      out.baris.push(B);
    });
    d.gambar.forEach(function (g) { var x = {}; for (var k in g) x[k] = g[k]; if (x.asal) { x.asal = { hal: x.asal.hal + geserH, x0: x.asal.x0, y0: x.asal.y0, x1: x.asal.x1, y1: x.asal.y1 }; } x.ambil = function () { return g.ambil(); }; out.gambar.push(x); });
    out.bagianDok.push({ awal: geserH, dok: d });
    out.halaman += d.halaman || 1;
    out.bentuk += d.bentuk || 0;
    out.ocr = out.ocr.concat((d.ocr || []).map(function (h) { return h + geserH; }));
    out.gagalOcr = out.gagalOcr.concat((d.gagalOcr || []).map(function (x) { return { hal: x.hal + geserH, pesan: x.pesan }; }));
  });
  out.tataLetak = true;
  var cari = function (hal) { var x = null; out.bagianDok.forEach(function (b) { if (hal > b.awal) x = b; }); return x; };
  if (daftar.some(function (d) { return d.kanvas; })) {
    out.kanvas = function (no) { var b = cari(no); return b && b.dok.kanvas ? b.dok.kanvas(no - b.awal) : Promise.reject(galatImpor('Halaman asli tidak tersedia untuk file ini.')); };
    out.potong = pemotongHalaman(out.kanvas);
  }
  return out;
}

/* ---------------------------------------------------------------- OCR Google Drive (hasil scan & foto) */
var SISI_FOTO_OCR = 2600; // piksel; cukup untuk OCR dan tetap di bawah ±2 MB per halaman
var OCR_SERENTAK = 3;

/** PDF: halaman berteks dibaca langsung; halaman yang hanya berupa foto dikirim ke OCR, lalu digabung sesuai urutan halaman. */
function bacaPdfSoal(buf, kabar) {
  return bacaPdf(buf, kabar).then(function (dok) {
    dok.ulangOcr = function (kabarUlang) {
      var semua = [];
      for (var i = 1; i <= dok.halaman; i++) semua.push(i);
      return ocrHalamanSoal(dok, semua, kabarUlang || kabar, true);
    };
    return dok.pindai.length ? ocrHalamanSoal(dok, dok.pindai, kabar, false) : dok;
  });
}
/** Foto sebagai dokumen satu halaman. Sisi panjangnya dianggap setinggi A4 (842 titik) agar satuan potongannya sama dengan PDF. */
function dokFoto(f) {
  return kanvasDariGambar(f).then(function (c) {
    var skala = Math.max(1, Math.max(c.width, c.height) / 842);
    var kanvas = function () { return Promise.resolve({ c: c, skala: skala }); };
    return { baris: [], gambar: [], sumber: 'gambar', halaman: 1, kanvas: kanvas, potong: pemotongHalaman(kanvas) };
  });
}
/** Buka halaman file PDF/foto untuk dilihat atau dipotong, tanpa mengurai soalnya → {nama, halaman, kanvas(no), potong(asal, nama)}. */
function bukaHalamanFile(f) {
  return bacaBufferImpor(f).then(function (buf) {
    if (jenisIsiImpor(buf, eksFileImpor(f.name)) !== 'pdf') return dokFoto(f);
    return bukaPdf(buf).then(function (x) {
      var kanvas = kanvasHalamanPdf(x.dok, {});
      return { baris: [], gambar: [], sumber: 'pdf', halaman: x.dok.numPages, kanvas: kanvas, potong: pemotongHalaman(kanvas) };
    });
  }).then(function (d) { d.nama = f.name; return d; });
}
/** Foto soal: diperkecil di peramban (foto HP 4–12 MB → ±1 MB), lalu dibaca OCR. */
function bacaFotoSoal(f, jenis, kabar) {
  kabar('Menyiapkan foto…');
  return dokFoto(f).then(function (dok) {
    return ocrHalamanSoal(dok, [1], kabar, true);
  }, function (e) {
    // Peramban tidak dapat membuka gambarnya: kirim apa adanya bila Google Drive mengenal formatnya.
    if (jenis === 'png' || jenis === 'jpg' || jenis === 'gif') return konversiFileSoal(f, jenis, kabar);
    throw galatImpor('Foto .' + jenis + ' tidak dapat dibuka di browser ini. Simpan atau kirim ulang sebagai JPG, lalu unggah lagi.');
  });
}
function kanvasDariGambar(blob) {
  return new Promise(function (ok, gagal) {
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function () {
      var w = img.naturalWidth;
      var h = img.naturalHeight;
      var k = Math.min(1, SISI_FOTO_OCR / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      var g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      if (w && h) ok(c); else gagal(galatImpor('Gambar kosong.'));
    };
    img.onerror = function () { URL.revokeObjectURL(url); gagal(galatImpor('Gambar tidak dapat dibuka.')); };
    img.src = url;
  });
}
function blobKanvas(c, mime, mutu) {
  return new Promise(function (ok, gagal) { c.toBlob(function (b) { if (b) ok(b); else gagal(galatImpor('Gambar halaman tidak dapat dibuat.')); }, mime, mutu); });
}
/** JPEG satu halaman untuk OCR; mutunya diturunkan sampai di bawah 2 MB (batas yang disarankan Google). */
function jpegHalaman(c) {
  return blobKanvas(c, 'image/jpeg', 0.85).then(function (b) { return b.size <= 2000000 ? b : blobKanvas(c, 'image/jpeg', 0.6); });
}
/**
 * Baca halaman-halaman `perlu` dengan OCR Google Drive (beberapa sekaligus), lalu sisipkan ke dok sesuai urutan halaman.
 * semua = true: hasil OCR menggantikan seluruh isi dok. Halaman yang gagal dicatat di dok.gagalOcr.
 */
function ocrHalamanSoal(dok, perlu, kabar, semua) {
  var hasil = {};
  var gagal = [];
  var selesai = 0;
  var berhenti = null;
  var antre = perlu.slice();
  var lapor = function () { kabar('Membaca tulisan (OCR) di Google Drive: ' + (perlu.length > 1 ? 'halaman ' + Math.min(selesai + 1, perlu.length) + ' dari ' + perlu.length + '…' : 'mohon tunggu…')); };
  var satu = function (no) {
    return dok.kanvas(no).then(function (h) {
      var ukuran = { hal: no, x0: 0, y0: 0, x1: h.c.width / h.skala, y1: h.c.height / h.skala };
      return jpegHalaman(h.c).then(base64Blob).then(function (data) { return kirimOcr(no, data, 0); }).then(barisHasilKonversi).then(function (baris) {
        hasil[no] = baris.map(function (L) {
          var teks = String(L.t || '').replace(PENANDA_GAMBAR, '').trim();
          var B = { t: teks, lunak: true, asal: [{ hal: no, x0: ukuran.x0, y0: ukuran.y0, x1: ukuran.x1, y1: ukuran.y1 }] };
          if (L.mk && teks === L.t) B.mk = L.mk;
          if (L.kendali) { B.kendali = L.kendali; B.nomor = L.nomor; }
          ['h', 'judul', 'daftar', 'otomatis'].forEach(function (k) { if (L[k]) B[k] = L[k]; });
          return B;
        });
      });
    });
  };
  var kirimOcr = function (no, data, coba) {
    return rpc('trainer.soal.konversi', { file: { nama: 'halaman-' + no + '.jpg', mime: 'image/jpeg', data: data } }).catch(function (e) {
      if (berhenti || coba >= 2 || e.kode === 'AUTH' || /Drive API|akses|penuh|Izin Google Drive|belum memiliki kelas/i.test(e.message)) throw e;
      return new Promise(function (ok) { setTimeout(ok, 2500 * (coba + 1)); }).then(function () { return kirimOcr(no, data, coba + 1); });
    });
  };
  var pekerja = function () {
    var no = antre.shift();
    if (!no || berhenti) return Promise.resolve();
    lapor();
    return satu(no).then(function () { selesai++; lapor(); }, function (e) {
      gagal.push({ hal: no, pesan: e.message });
      if (e.kode === 'AUTH' || /Drive API|penuh|Izin Google Drive/i.test(e.message)) berhenti = e;
    }).then(pekerja);
  };
  var kerja = [];
  for (var i = 0; i < Math.min(OCR_SERENTAK, perlu.length); i++) kerja.push(pekerja());
  return Promise.all(kerja).then(function () {
    var ada = Object.keys(hasil).map(Number).sort(function (a, b) { return a - b; });
    if (!ada.length && (semua || !dok.baris.length)) {
      if (berhenti && berhenti.kode === 'AUTH') throw berhenti;
      var sebab = dok.sumber === 'pdf' && dok.pindai && dok.pindai.length ? 'PDF ini hasil scan (halamannya berupa foto), jadi tulisannya harus dibaca dengan OCR. ' : '';
      throw galatImpor(sebab + (berhenti ? berhenti.message : gagal.length ? gagal[0].pesan : 'Tulisan pada gambar tidak terbaca.'), 'OCR');
    }
    if (berhenti) perlu.forEach(function (no) { if (!hasil[no] && !gagal.some(function (x) { return x.hal === no; })) gagal.push({ hal: no, pesan: berhenti.message }); });
    var out = [];
    var tunggu = ada.slice();
    var sisip = function (sebelum) { while (tunggu.length && tunggu[0] < sebelum) out = out.concat(hasil[tunggu.shift()]); };
    if (!semua) dok.baris.forEach(function (L) { sisip(L.asal && L.asal[0] ? L.asal[0].hal : 0); out.push(L); });
    sisip(Infinity);
    var baru = {};
    for (var k in dok) baru[k] = dok[k];
    baru.baris = out;
    if (semua) { baru.gambar = []; baru.sumber = 'gambar'; }
    baru.ocr = (semua ? [] : dok.ocr || []).concat(ada).sort(function (a, b) { return a - b; });
    baru.gagalOcr = gagal.sort(function (a, b) { return a.hal - b.hal; });
    return baru;
  });
}

/* ---------------------------------------------------------------- Konversi file utuh lewat Google Drive */
/** Jawaban server {docx} atau {teks} → baris-baris dokumen (gambar halaman yang ikut tersalin diabaikan). */
function barisHasilKonversi(r) {
  if (!r.docx) return barisTeksImpor(r.teks || '');
  return bacaDocx(bytesBase64(r.docx), { sumber: 'gambar' }).then(function (d) { return d.baris; });
}
function bytesBase64(b64) {
  var bin = atob(b64);
  var u8 = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
var MIME_FILE_SOAL = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf', html: 'text/html', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif',
};
/** Kirim file utuh ke server untuk dikonversi Google Drive. jenis = jenis isi file yang sebenarnya; sebab = galat pembaca di peramban. */
function konversiFileSoal(f, jenis, kabar, sebab) {
  var foto = /^(png|jpg|gif)$/.test(jenis);
  var pesan = foto ? 'Membaca tulisan pada foto (OCR) di Google Drive…' : 'Mengonversi file di Google Drive…';
  kabar(pesan);
  // Server mengenali jenis file dari ekstensinya, jadi nama disamakan dengan isi file yang sebenarnya.
  var nama = f.name;
  if (eksFileImpor(nama) !== jenis && !(jenis === 'jpg' && eksFileImpor(nama) === 'jpeg') && !(jenis === 'html' && eksFileImpor(nama) === 'htm')) nama = nama.replace(/\.[A-Za-z0-9]{1,5}$/, '') + '.' + jenis;
  var kirimF = nama === f.name && f.type ? f : new File([f], nama, { type: MIME_FILE_SOAL[jenis] || f.type });
  // File besar dikirim bertahap ke Google Drive lalu dikonversi di sana; ukuran file tidak dibatasi.
  var kirim = typeof UNGGAH_SEKALI_BYTE !== 'undefined' && f.size > UNGGAH_SEKALI_BYTE
    ? unggahBertahap(kirimF, 'KONVERSI', '', function (persen) { kabar(persen < 100 ? 'Mengunggah ke Google Drive ' + persen + '%…' : pesan); })
    : bacaBerkas(kirimF).then(function (file) { return rpc('trainer.soal.konversi', { file: file }); });
  return kirim.then(function (r) {
    var sumber = jenis === 'pdf' ? 'pdf' : foto ? 'gambar' : 'docx';
    kabar('Membaca hasil konversi…');
    if (!r.docx) return { baris: barisTeksImpor(r.teks || ''), gambar: [], sumber: sumber, abaikanGambar: true };
    return bacaDocx(bytesBase64(r.docx), { sumber: sumber }).then(function (d) {
      if (sumber === 'gambar') d.abaikanGambar = true;
      return d;
    });
  }).catch(function (e) {
    // Peramban & Google Drive sama-sama tidak dapat membacanya: sebutkan juga kendala di peramban.
    if (sebab && /Drive API/.test(e.message)) throw galatImpor(sebab.message + ' ' + e.message, 'DRIVE');
    throw e;
  });
}

/* ---------------------------------------------------------------- Templat Word */
var TABEL_CRC_IMPOR = null;
function crc32Impor(u8) {
  if (!TABEL_CRC_IMPOR) {
    TABEL_CRC_IMPOR = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABEL_CRC_IMPOR[n] = c >>> 0;
    }
  }
  var crc = 0xffffffff;
  for (var i = 0; i < u8.length; i++) crc = TABEL_CRC_IMPOR[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
/** Arsip ZIP tanpa kompresi: [{nama, isi (teks)}] → Blob. */
function zipSimpanImpor(berkas, mime) {
  var enc = new TextEncoder();
  var potong = [];
  var pusat = [];
  var ofs = 0;
  berkas.forEach(function (f) {
    var nama = enc.encode(f.nama);
    var data = enc.encode(f.isi);
    var crc = crc32Impor(data);
    var h = new Uint8Array(30 + nama.length);
    var dh = new DataView(h.buffer);
    dh.setUint32(0, 0x04034b50, true); dh.setUint16(4, 20, true); dh.setUint16(6, 0x0800, true); dh.setUint16(12, 0x5821, true);
    dh.setUint32(14, crc, true); dh.setUint32(18, data.length, true); dh.setUint32(22, data.length, true); dh.setUint16(26, nama.length, true);
    h.set(nama, 30);
    var c = new Uint8Array(46 + nama.length);
    var dc = new DataView(c.buffer);
    dc.setUint32(0, 0x02014b50, true); dc.setUint16(4, 20, true); dc.setUint16(6, 20, true); dc.setUint16(8, 0x0800, true); dc.setUint16(14, 0x5821, true);
    dc.setUint32(16, crc, true); dc.setUint32(20, data.length, true); dc.setUint32(24, data.length, true); dc.setUint16(28, nama.length, true); dc.setUint32(42, ofs, true);
    c.set(nama, 46);
    potong.push(h, data);
    pusat.push(c);
    ofs += h.length + data.length;
  });
  var ukPusat = pusat.reduce(function (n, c) { return n + c.length; }, 0);
  var e = new Uint8Array(22);
  var de = new DataView(e.buffer);
  de.setUint32(0, 0x06054b50, true); de.setUint16(8, berkas.length, true); de.setUint16(10, berkas.length, true); de.setUint32(12, ukPusat, true); de.setUint32(16, ofs, true);
  return new Blob(potong.concat(pusat, [e]), { type: mime || 'application/zip' });
}
/** Contoh penulisan tiap bentuk soal dan tanda yang membuatnya dikenali; dipakai bantuan di editor (tes memastikan semuanya terbaca benar). */
var CONTOH_BENTUK_SOAL = [
  ['PG', 'Satu jawaban benar.', '1. Satuan gaya dalam SI adalah …\nA. Joule\nB. Newton\nC. Watt\nD. Pascal\nKunci: B'],
  ['PGK', 'Jawaban benar lebih dari satu. Dikenali dari kuncinya, kotak ☐, kalimat seperti “pilih semua jawaban yang benar”, atau judul bagiannya.', '2. Pilih semua bilangan prima!\nA. 2\nB. 4\nC. 5\nD. 9\nKunci: A, C'],
  ['BS', 'Setiap pernyataan dijawab sendiri. Boleh berupa daftar, tabel “Pernyataan | Benar | Salah”, atau pasangan lain seperti Ya/Tidak dan Sesuai/Tidak sesuai.', '3. Tentukan benar atau salah setiap pernyataan berikut!\n(1) 2 + 2 = 4\n(2) 3 × 3 = 6\nKunci: B, S'],
  ['ISIAN', 'Dijawab satu kata, angka, atau frasa. Jawaban lain yang juga diterima ditulis setelah tanda |.', '4. 25% dari 1.200 adalah …\nJawaban: 300 | tiga ratus'],
  ['ESAI', 'Meminta penjelasan atau uraian; dinilai trainer.', '5. Jelaskan perbedaan mitosis dan meiosis!'],
];
function dialogBentukSoal() {
  modal({
    judul: 'Cara menulis tiap bentuk soal',
    lebar: true,
    isi: '<p class="small">Pola yang lazim di naskah soal sudah dikenali. Contoh ini berlaku untuk Word, PDF, Excel, foto, maupun teks tempelan.</p><div class="contoh-bentuk">' + CONTOH_BENTUK_SOAL.map(function (c) {
      return '<div><b>' + LABEL_TIPE_SOAL[c[0]] + '</b><p class="muted small">' + esc(c[1]) + '</p><pre class="small">' + esc(c[2]) + '</pre></div>';
    }).join('') + '</div><ul class="daftar-bantu small"><li>Kunci juga boleh berupa tanda <b>*</b> di akhir pilihan, warna sorot/tebal, atau daftar <b>KUNCI JAWABAN</b> di akhir dokumen.</li>' +
      '<li>Agar pasti, sebutkan bentuknya: judul bagian <b>A. PILIHAN GANDA KOMPLEKS</b>, atau tulisan <b>[Benar/Salah]</b> maupun <b>[Isian]</b> di awal soal.</li>' +
      '<li>Soal dan tabel dari Word, Excel, ChatGPT, atau Gemini boleh langsung disalin ke <b>Tempel soal</b>. Kartu soal sekolah juga terbaca; kompetensi dan indikatornya tidak ikut menjadi pertanyaan.</li></ul>',
    tombol: [{ teks: 'Unduh templat Word', kelas: 'out', aksi: function () { unduhTemplatSoal(); return false; } }, { teks: 'Tutup' }],
  });
}

var TEMPLAT_SOAL = [
  { g: 'Title', t: 'Try Out CBT — Contoh Format Soal' },
  { t: 'Mata Pelajaran: Matematika' },
  { t: 'Waktu: 60 menit' },
  { t: 'Petunjuk: Baca setiap soal dengan teliti. Hapus contoh ini lalu ketik/tempel soal Anda dengan pola yang sama. Kunci boleh ditandai dengan tanda *, warna sorot/tebal, baris "Kunci: B", atau daftar KUNCI JAWABAN di akhir dokumen.' },
  { g: 'Heading1', t: 'Bagian: Pilihan Ganda' },
  { t: '1. Hasil dari 12 × 3 adalah …' }, { t: 'A. 32' }, { t: 'B. 36' }, { t: 'C. 38' }, { t: 'D. 42' },
  { t: 'Kunci: B' }, { t: 'Pembahasan: 12 × 3 = 36.' },
  { t: '2. Ibu kota Provinsi Jawa Barat adalah …' }, { t: 'A. Bandung', sorot: true }, { t: 'B. Semarang' }, { t: 'C. Surabaya' }, { t: 'D. Serang' },
  { t: '3. Satuan gaya dalam SI adalah …' }, { t: 'A. Joule    B. Newton    C. Watt    D. Pascal' },
  { g: 'Heading1', t: 'Bagian: Pilihan Ganda Kompleks' },
  { t: '4. Pilih semua bilangan prima.' }, { t: 'A. 2 *' }, { t: 'B. 4' }, { t: 'C. 5 *' }, { t: 'D. 9' },
  { g: 'Heading1', t: 'Bagian: Benar/Salah' },
  { t: '5. Tentukan benar atau salah setiap pernyataan.' }, { tabel: [['Pernyataan', 'Benar', 'Salah'], ['2 + 2 = 4', '✓', ''], ['3 × 3 = 6', '', '✓']] },
  { t: '6. Apakah bilangan berikut habis dibagi 3?' }, { tabel: [['Bilangan', 'Ya', 'Tidak'], ['27', '✓', ''], ['35', '', '✓'], ['111', '✓', '']] },
  { g: 'Heading1', t: 'Bagian: Isian Singkat' },
  { t: '7. 25% dari 1.200 adalah …' }, { t: 'Jawaban: 300 | tiga ratus' },
  { g: 'Heading1', t: 'Bagian: TKP' },
  { t: '8. Rekan kerja kesulitan menyelesaikan tugas. Sikap saya …' }, { t: 'A. Membiarkan saja [1]' }, { t: 'B. Membantu bila diminta [3]' }, { t: 'C. Menawarkan bantuan [5]' },
  { g: 'Heading1', t: 'Bagian: Uraian' },
  { t: '9. Jelaskan pengertian bilangan prima! (skor 5)' },
  { g: 'Heading1', t: 'KUNCI JAWABAN' },
  { t: '3. B' },
  { t: '9. Bilangan asli lebih dari 1 yang hanya habis dibagi 1 dan bilangan itu sendiri.' },
];
// Ditulis terpisah agar tidak dibaca sebagai scriptlet oleh HtmlService.
var XML_AWAL = '<' + '?xml version="1.0" encoding="UTF-8" standalone="yes"?' + '>';
function unduhTemplatSoal() {
  var x = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var garis = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (n) { return '<w:' + n + ' w:val="single" w:sz="4" w:space="0" w:color="808080"/>'; }).join('');
  var tabel = function (baris) {
    var lebar = [6000, 1500, 1500];
    return '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>' + garis + '</w:tblBorders></w:tblPr><w:tblGrid>' + lebar.map(function (n) { return '<w:gridCol w:w="' + n + '"/>'; }).join('') + '</w:tblGrid>' +
      baris.map(function (r, b) {
        return '<w:tr>' + r.map(function (t, k) {
          return '<w:tc><w:tcPr><w:tcW w:w="' + lebar[k] + '" w:type="dxa"/></w:tcPr><w:p>' + (k ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : '') + '<w:r>' + (b ? '' : '<w:rPr><w:b/></w:rPr>') + '<w:t>' + x(t) + '</w:t></w:r></w:p></w:tc>';
        }).join('') + '</w:tr>';
      }).join('') + '</w:tbl><w:p/>';
  };
  var isi = TEMPLAT_SOAL.map(function (p) {
    if (p.tabel) return tabel(p.tabel);
    return '<w:p>' + (p.g ? '<w:pPr><w:pStyle w:val="' + p.g + '"/></w:pPr>' : '') + '<w:r>' + (p.sorot ? '<w:rPr><w:highlight w:val="yellow"/></w:rPr>' : '') +
      '<w:t xml:space="preserve">' + x(p.t) + '</w:t></w:r></w:p>';
  }).join('');
  var gaya = function (id, nama, ukuran, tebal) {
    return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + nama + '"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="120"/>' +
      (id === 'Heading1' ? '<w:outlineLvl w:val="0"/>' : '') + '</w:pPr><w:rPr>' + (tebal ? '<w:b/>' : '') + '<w:sz w:val="' + ukuran + '"/></w:rPr></w:style>';
  };
  var blob = zipSimpanImpor([
    { nama: '[Content_Types].xml', isi: XML_AWAL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
    { nama: '_rels/.rels', isi: XML_AWAL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { nama: 'word/_rels/document.xml.rels', isi: XML_AWAL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { nama: 'word/styles.xml', isi: XML_AWAL + '<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' + gaya('Title', 'Title', 36, true) + gaya('Heading1', 'heading 1', 28, true) + '</w:styles>' },
    { nama: 'word/document.xml', isi: XML_AWAL + '<w:document xmlns:w="' + W + '"><w:body>' + isi + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>' },
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Templat soal CBT.docx';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return blob;
}
