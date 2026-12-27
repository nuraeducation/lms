/* ==========================================================================
 * BACA PDF DI PERAMBAN (tanpa server, tanpa Drive API)
 * PDF hasil ketikan (Word, LibreOffice, InDesign, dsb.) dibaca langsung dengan pdf.js: posisi, ukuran, tebal,
 * dan warna setiap huruf dipakai untuk menyusun kembali baris, kolom, pangkat/indeks, pecahan, akar, tabel,
 * serta menandai kunci yang ditebalkan/disorot. Gambar & diagram dipotong dari halaman aslinya.
 * Rumus yang terlalu rumit untuk diketik ulang dipotong sebagai gambar, sehingga tampil persis seperti aslinya.
 * Hasilnya berbentuk sama dengan bacaDocx(): {baris, gambar, sumber}, lalu diurai uraiSoal().
 * PDF hasil pindaian (berisi foto halaman) tidak punya teks; bacaFileSoal() meneruskannya ke OCR Google Drive.
 * ========================================================================== */

var janjiPdfJs = null;
/** Alamat lengkap folder pdf.js. (Tidak dapat dititipkan pada objek pustakanya: namespace modul tidak dapat ditambahi.) */
function dasarPdfJs() { return new URL(ALAMAT_PUSTAKA + 'pdfjs/', document.baseURI).href; }

/** Apakah peramban mengenal sintaks pdf.js (blok static: Chrome 94, Safari 16.4, Firefox 93)? Dicoba lewat skrip kecil, tanpa mengunduh pustakanya. */
function kenalSintaksPdfJs() {
  var s = document.createElement('script');
  s.textContent = '{ class A { static { window.nuraSintaksPdf = true; } } }';
  document.head.appendChild(s);
  document.head.removeChild(s);
  return !!window.nuraSintaksPdf;
}
/**
 * Muat pdf.js sekali (±1,9 MB, hanya saat file PDF dibaca). tambalan.js melengkapi fungsi yang belum ada di Chrome < 119
 * dan Safari < 17.4. Gagal → kode 'PDFJS' agar pemanggil memakai cara lain.
 */
function muatPdfJs() {
  if (janjiPdfJs) return janjiPdfJs;
  if (!kenalSintaksPdfJs()) return Promise.reject(galatImpor('Pembaca PDF belum didukung browser ini. Perbarui browser Anda (Chrome/Safari terbaru).', 'PDFJS'));
  janjiPdfJs = new Promise(function (ok, gagal) {
    if (!ALAMAT_PUSTAKA) { gagal(galatImpor('Pembaca PDF tidak tersedia di halaman ini.', 'PDFJS')); return; }
    var dasar = dasarPdfJs();
    var s = document.createElement('script');
    var batas = null;
    var tutup = function (e) {
      clearTimeout(batas);
      window.removeEventListener('error', diJendela);
      delete window.nuraPdfSiap;
      if (e) gagal(galatImpor('Pembaca PDF tidak dapat dimuat (' + e + ').', 'PDFJS'));
    };
    // Pustaka yang gagal diurai atau dijalankan: galatnya muncul di window, bukan di elemen skrip.
    var diJendela = function (e) { if (String((e && e.filename) || '').indexOf(dasar) === 0) tutup('browser ini belum mendukungnya; perbarui browser Anda'); };
    window.nuraPdfSiap = function (lib) {
      tutup();
      lib.GlobalWorkerOptions.workerSrc = dasar + 'pekerja.js';
      ok(lib);
    };
    window.addEventListener('error', diJendela);
    batas = setTimeout(function () { tutup('koneksi terlalu lambat'); }, 60000);
    s.type = 'module';
    s.onerror = function () { tutup('periksa koneksi internet, atau perbarui browser Anda'); };
    s.textContent = 'import ' + JSON.stringify(dasar + 'tambalan.js') + '; import * as p from ' + JSON.stringify(dasar + 'pdf.min.js') + '; window.nuraPdfSiap(p);';
    document.head.appendChild(s);
  });
  janjiPdfJs.catch(function () { janjiPdfJs = null; });
  return janjiPdfJs;
}

/* ---------------------------------------------------------------- Isi halaman: huruf, garis, gambar */
function kaliMatriks(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
function kotakMatriks(m, x0, y0, x1, y1) {
  var xs = [m[0] * x0 + m[2] * y0 + m[4], m[0] * x1 + m[2] * y0 + m[4], m[0] * x0 + m[2] * y1 + m[4], m[0] * x1 + m[2] * y1 + m[4]];
  var ys = [m[1] * x0 + m[3] * y0 + m[5], m[1] * x1 + m[3] * y0 + m[5], m[1] * x0 + m[3] * y1 + m[5], m[1] * x1 + m[3] * y1 + m[5]];
  return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) };
}
function irisKotak(a, b) {
  var k = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return k.x1 > k.x0 && k.y1 > k.y0 ? k : null;
}
function gabungKotak(a, b) {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}
function luasKotak(k) { return Math.max(0, k.x1 - k.x0) * Math.max(0, k.y1 - k.y0); }

/** Simbol berkode khusus (F0xx). OpenSymbol pada PDF LibreOffice memuat simbol Wingdings sekaligus Symbol dengan kode aslinya. */
function simbolPdf(kode, namaFont) {
  if (!/opensymbol|starsymbol/i.test(namaFont)) return simbolWord(kode.toString(16), namaFont);
  return (kode & 0xff) === 0xb7 ? '•' : simbolWord(kode.toString(16), 'Wingdings') || simbolWord(kode.toString(16), 'Symbol');
}

/** Satu glyph PDF → huruf biasa: huruf miring matematika, ligatur, simbol Word/Wingdings, spasi khusus. */
function hurufPdf(u, namaFont) {
  if (!u) return '';
  var out = '';
  for (var i = 0; i < u.length; i++) {
    var c = u.charAt(i);
    var k = c.charCodeAt(0);
    if (k >= 0xd800 && k < 0xdc00 && i + 1 < u.length) { c += u.charAt(++i); out += c.normalize ? c.normalize('NFKC') : c; continue; }
    if (k === 0xe020 && /katex|mathjax/i.test(namaFont)) { out += '\u0338'; continue; }
    if (k >= 0xe000 && k < 0xf900) { out += simbolPdf(k, namaFont) || '�'; continue; }
    // Font simbol Word tanpa peta Unicode: "o" pada Wingdings adalah kotak, "ü" adalah centang.
    if (k > 0x20 && k < 0x100 && /wingdings|webdings/i.test(namaFont)) { out += simbolWord(k.toString(16), namaFont) || '•'; continue; }
    if (k === 0x210e || (k >= 0xfb00 && k <= 0xfb06)) { out += c.normalize ? c.normalize('NFKC') : c; continue; }
    if (k === 0x20 || k === 0xa0 || k === 9 || k === 10 || k === 13 || (k >= 0x2000 && k <= 0x200a) || k === 0x202f || k === 0x205f || k === 0x3000) { out += ' '; continue; }
    if (k < 0x20 || k === 0xad || (k >= 0x200b && k <= 0x200f) || k === 0xfeff || k === 0x2061 || k === 0x2062) continue;
    out += c;
  }
  return out;
}

/**
 * Jalankan daftar perintah gambar satu halaman (pdf.js getOperatorList) dan kumpulkan isinya dalam koordinat halaman
 * (titik/pt, y ke bawah): huruf, garis mendatar/tegak, bidang berwarna, bentuk vektor, dan gambar.
 */
function isiHalamanPdf(OPS, ol, ambilFont, vp) {
  var hal = { w: vp.width, h: vp.height, huruf: [], garisH: [], garisV: [], isi: [], vek: [], citra: [], miring: [], putar: {}, asing: 0 };
  var g = { ctm: vp.transform.slice(), klip: { x0: 0, y0: 0, x1: vp.width, y1: vp.height }, tm: [1, 0, 0, 1, 0, 0], lx: 0, ly: 0, x: 0, y: 0, fs: 0, font: null, arah: 1, cs: 0, ws: 0, hs: 1, ld: 0, rise: 0, mode: 0, fill: '#000000', stroke: '#000000', lw: 1 };
  var tumpuk = [];
  var mc = [];
  var artefak = 0;
  var klipTunda = false;
  var simpan = function () { tumpuk.push(Object.assign({}, g)); };
  var pulih = function () { if (tumpuk.length) g = tumpuk.pop(); };
  var pindah = function (x, y) { g.x = g.lx += x; g.y = g.ly += y; };
  var pakaiFont = function (nama, uk) { g.font = ambilFont(nama); g.arah = uk < 0 ? -1 : 1; g.fs = Math.abs(uk); };

  var tulis = function (glyphs) {
    var f = g.font || {};
    var fm = (f.fontMatrix && f.fontMatrix[0]) || 0.001;
    var hs = g.hs * g.arah;
    var T = kaliMatriks(g.ctm, g.tm);
    var ux = T[0] * hs;
    var uy = T[1] * hs;
    var uk = g.fs * Math.sqrt(T[2] * T[2] + T[3] * T[3]);
    var rebah = Math.abs(uy) > 0.08 * Math.abs(ux);
    var nama = f.name || '';
    var m2;
    var tebal = f.bold || f.black || /bold|black|heavy|semibold|demi(?!li)/i.test(nama) || g.mode === 2;
    var m = (tebal ? 1 : 0) | (warnaMenonjol(String(g.fill).replace('#', '')) ? 8 : 0);
    var gaib = g.mode === 3 || g.mode === 7;
    var besar = (m2 = /size([1-4])/i.exec(nama)) ? [1.2, 1.8, 2.4, 3][m2[1] - 1] : /cmex|mathext/i.test(nama) ? 2.4 : 0;
    var x = 0;
    var awal = true;
    var by = g.y + g.rise;
    for (var i = 0; i < glyphs.length; i++) {
      var gl = glyphs[i];
      if (typeof gl === 'number') { x -= gl * g.fs / 1000; continue; }
      if (!gl) continue;
      var lebar = (gl.width || 0) * g.fs * fm;
      var a = g.x + x * hs;
      var b = g.x + (x + lebar) * hs;
      x += lebar + g.cs + (gl.isSpace ? g.ws : 0);
      // gl.isSpace hanya berarti kode karakter 32 (untuk spasi kata); hurufnya bisa apa saja pada font sebagian.
      var c = hurufPdf(gl.unicode, nama);
      if (!c) continue;
      var ax = T[0] * a + T[2] * by + T[4];
      var ay = T[1] * a + T[3] * by + T[5];
      var bx = T[0] * b + T[2] * by + T[4];
      if (rebah || ux <= 0) {
        if (c !== ' ') {
          var sudut = Math.abs(ux) > Math.abs(uy) ? 180 : uy < 0 ? 90 : 270;
          hal.putar[sudut] = (hal.putar[sudut] || 0) + 1;
          hal.miring.push({ x0: Math.min(ax, bx) - uk * 0.4, y0: ay - uk * 0.6, x1: Math.max(ax, bx) + uk * 0.4, y1: ay + uk * 0.6 });
        }
        continue;
      }
      if (c.indexOf('�') >= 0) hal.asing++;
      hal.huruf.push({ c: c, x0: ax, x1: Math.max(bx, ax + 0.01), y: ay, s: uk, m: m, gaib: gaib, art: artefak > 0, bsr: besar, bawah: besar && /cmex|mathext/i.test(nama), awal: awal });
      awal = false;
    }
    g.x += x * hs;
  };

  var catatGambar = function (m, x0, y0, x1, y1) {
    var k = irisKotak(kotakMatriks(m, x0, y0, x1, y1), g.klip);
    if (k) hal.citra.push(k);
  };
  var catatGaris = function (k, warna) {
    // Garis tipis → mendatar/tegak; selain itu bidang berwarna.
    var w = k.x1 - k.x0;
    var h = k.y1 - k.y0;
    if (/^#f{6}$/i.test(warna)) return;
    if (h <= 2.4 && w > h * 1.5 && w >= 2) hal.garisH.push({ x0: k.x0, x1: k.x1, y: (k.y0 + k.y1) / 2, tb: h, y0: k.y0, y1: k.y1 });
    else if (w <= 2.4 && h > w * 1.5 && h >= 2) hal.garisV.push({ y0: k.y0, y1: k.y1, x: (k.x0 + k.x1) / 2, tb: w, x0: k.x0, x1: k.x1 });
    else if (w > 2.4 && h > 2.4) hal.isi.push({ x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1, warna: warna });
  };
  var jalur = function (op, data, mm) {
    var klip = klipTunda;
    klipTunda = false;
    if (klip && mm) {
      var kk = irisKotak(kotakMatriks(g.ctm, mm[0], mm[1], mm[2], mm[3]), g.klip);
      g.klip = kk || { x0: 0, y0: 0, x1: 0, y1: 0 };
    }
    if (op === OPS.endPath || !data || !mm) return;
    var garis = op === OPS.stroke || op === OPS.closeStroke;
    var isi = op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke;
    var campur = isi && op !== OPS.fill && op !== OPS.eoFill;
    var tb = g.lw * Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2]));
    var sub = [];
    var kini = null;
    var M = g.ctm;
    var p = function (x, y) { return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; };
    for (var i = 0; i < data.length;) {
      var d = data[i++];
      if (d === 0) { kini = { t: [p(data[i], data[i + 1])], ujung: [], lurus: 0, lengkung: false, tutup: false }; kini.ujung.push(kini.t[0]); sub.push(kini); i += 2; }
      else if (d === 1) { if (kini) { var pl = kini.t[kini.t.length - 1]; kini.t.push(p(data[i], data[i + 1])); var pb = kini.t[kini.t.length - 1]; kini.ujung.push(pb); kini.lurus += Math.abs(pb[0] - pl[0]) + Math.abs(pb[1] - pl[1]); } i += 2; }
      else if (d === 2) { if (kini) { kini.t.push(p(data[i], data[i + 1]), p(data[i + 2], data[i + 3]), p(data[i + 4], data[i + 5])); kini.ujung.push(kini.t[kini.t.length - 1]); kini.lengkung = true; } i += 6; }
      else if (d === 3) { if (kini) { kini.t.push(p(data[i], data[i + 1]), p(data[i + 2], data[i + 3])); kini.ujung.push(kini.t[kini.t.length - 1]); kini.lengkung = true; } i += 4; }
      else if (d === 4) { if (kini) kini.tutup = true; }
      else break;
    }
    if (sub.length > 3000) sub = sub.slice(0, 3000);
    var warna = isi ? g.fill : g.stroke;
    sub.forEach(function (s) {
      if (s.t.length < 2) return;
      var k = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      var lurus = !s.lengkung;
      s.t.forEach(function (q, j) {
        k.x0 = Math.min(k.x0, q[0]); k.y0 = Math.min(k.y0, q[1]); k.x1 = Math.max(k.x1, q[0]); k.y1 = Math.max(k.y1, q[1]);
        if (j && lurus && Math.abs(q[0] - s.t[j - 1][0]) > 0.6 && Math.abs(q[1] - s.t[j - 1][1]) > 0.6) lurus = false;
      });
      var bentuk = s.lengkung ? bentukKecilPdf(s, k) : lurus ? '' : 'miring';
      if (garis) { k.x0 -= tb / 2; k.x1 += tb / 2; k.y0 -= tb / 2; k.y1 += tb / 2; }
      var terpotong = irisKotak({ x0: k.x0 - 0.05, y0: k.y0 - 0.05, x1: k.x1 + 0.05, y1: k.y1 + 0.05 }, g.klip);
      if (!terpotong) return;
      if (luasKotak(k) > 0.9 * hal.w * hal.h) return; // latar satu halaman penuh
      if (!lurus) { hal.vek.push(Object.assign(terpotong, { warna: warna, bentuk: bentuk })); return; }
      if (!garis) catatGaris(terpotong, warna);
      if (garis || campur) {
        // Garis tepi: pecah menjadi garis mendatar & tegak.
        var titik = s.tutup ? s.t.concat([s.t[0]]) : s.t;
        for (var j = 1; j < titik.length; j++) {
          var a = titik[j - 1];
          var b = titik[j];
          var gr = irisKotak({ x0: Math.min(a[0], b[0]) - tb / 2 - 0.05, y0: Math.min(a[1], b[1]) - tb / 2 - 0.05, x1: Math.max(a[0], b[0]) + tb / 2 + 0.05, y1: Math.max(a[1], b[1]) + tb / 2 + 0.05 }, g.klip);
          if (gr) catatGaris(gr, garis || campur ? g.stroke : warna);
        }
      }
    });
  };

  for (var n = 0; n < ol.fnArray.length; n++) {
    var a = ol.argsArray[n] || [];
    switch (ol.fnArray[n]) {
      case OPS.save: simpan(); break;
      case OPS.restore: pulih(); break;
      case OPS.transform: g.ctm = kaliMatriks(g.ctm, a.length === 6 ? a : a[0]); break;
      case OPS.setLineWidth: g.lw = a[0]; break;
      case OPS.setGState:
        (a[0] || []).forEach(function (x) { if (x[0] === 'LW') g.lw = x[1]; else if (x[0] === 'Font' && x[1]) pakaiFont(x[1][0], x[1][1]); });
        break;
      case OPS.beginText: g.tm = [1, 0, 0, 1, 0, 0]; g.x = g.y = g.lx = g.ly = 0; break;
      case OPS.setTextMatrix: g.tm = Array.prototype.slice.call(a.length === 6 ? a : a[0]); g.x = g.y = g.lx = g.ly = 0; break;
      case OPS.moveText: pindah(a[0], a[1]); break;
      case OPS.setLeadingMoveText: g.ld = a[1]; pindah(a[0], a[1]); break;
      case OPS.setLeading: g.ld = -a[0]; break;
      case OPS.nextLine: pindah(0, g.ld); break;
      case OPS.setCharSpacing: g.cs = a[0]; break;
      case OPS.setWordSpacing: g.ws = a[0]; break;
      case OPS.setHScale: g.hs = a[0] / 100; break;
      case OPS.setTextRise: g.rise = a[0]; break;
      case OPS.setTextRenderingMode: g.mode = a[0]; break;
      case OPS.setFont: pakaiFont(a[0], a[1]); break;
      case OPS.showText: tulis(a[0]); break;
      case OPS.setFillRGBColor: g.fill = warnaPdf(a); break;
      case OPS.setStrokeRGBColor: g.stroke = warnaPdf(a); break;
      case OPS.setFillColorN: case OPS.setFillTransparent: g.fill = '#ffffff'; break;
      case OPS.setStrokeColorN: case OPS.setStrokeTransparent: g.stroke = '#ffffff'; break;
      case OPS.clip: case OPS.eoClip: klipTunda = true; break;
      case OPS.constructPath: jalur(a[0], a[1] && a[1][0], a[2]); break;
      case OPS.paintFormXObjectBegin:
        simpan();
        if (a[0]) g.ctm = kaliMatriks(g.ctm, a[0]);
        if (a[1]) g.klip = irisKotak(kotakMatriks(g.ctm, a[1][0], a[1][1], a[1][2], a[1][3]), g.klip) || { x0: 0, y0: 0, x1: 0, y1: 0 };
        break;
      case OPS.paintFormXObjectEnd: pulih(); break;
      case OPS.beginMarkedContent: case OPS.beginMarkedContentProps:
        var ar = a[0] === 'Artifact' || (a[0] && a[0].name === 'Artifact');
        mc.push(ar);
        if (ar) artefak++;
        break;
      case OPS.endMarkedContent: if (mc.pop()) artefak--; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject:
        catatGambar(g.ctm, 0, 0, 1, 1);
        break;
      case OPS.paintSolidColorImageMask: catatGaris(irisKotak(kotakMatriks(g.ctm, 0, 0, 1, 1), g.klip) || { x0: 0, x1: 0, y0: 0, y1: 0 }, g.fill); break;
      case OPS.paintImageXObjectRepeat:
        for (var r = 0; r + 1 < a[3].length; r += 2) catatGambar(kaliMatriks(g.ctm, [a[1], 0, 0, a[2], a[3][r], a[3][r + 1]]), 0, 0, 1, 1);
        break;
      case OPS.paintImageMaskXObjectRepeat:
        for (var q = 0; q + 1 < a[5].length; q += 2) catatGambar(kaliMatriks(g.ctm, [a[1], a[2], a[3], a[4], a[5][q], a[5][q + 1]]), 0, 0, 1, 1);
        break;
      case OPS.paintInlineImageXObjectGroup: case OPS.paintImageMaskXObjectGroup:
        ((ol.fnArray[n] === OPS.paintInlineImageXObjectGroup ? a[1] : a[0]) || []).forEach(function (z) { if (z.transform) catatGambar(kaliMatriks(g.ctm, z.transform), 0, 0, 1, 1); });
        break;
    }
  }
  return hal;
}
function warnaPdf(a) {
  if (typeof a[0] === 'string') return a[0];
  var h = function (v) { var s = Math.max(0, Math.min(255, Math.round(v || 0))).toString(16); return s.length < 2 ? '0' + s : s; };
  return '#' + h(a[0]) + h(a[1]) + h(a[2]);
}

/* ---------------------------------------------------------------- Huruf → potongan teks, pangkat, pecahan, akar */
function potonganPdf(huruf) {
  var out = [];
  var k = null;
  huruf.forEach(function (c) {
    if (k) {
      var jarak = c.x0 - k.x1;
      if (k.h[k.h.length - 1].c !== '√' && Math.abs(c.y - k.y) <= 0.12 * k.s && Math.abs(c.s - k.s) <= 0.08 * Math.max(c.s, k.s) && jarak > -0.45 * k.s && jarak < 0.9 * k.s) {
        // Huruf yang dicetak dua kali di tempat yang (hampir) sama = penebalan buatan.
        var akhir = k.h[k.h.length - 1];
        if (akhir.c === c.c && c.c !== ' ' && Math.abs(akhir.x0 - c.x0) < 0.12 * k.s) { akhir.m |= 1; return; }
        if (jarak > 0.17 * k.s && c.c !== ' ' && akhir.c !== ' ') k.h.push({ c: ' ', x0: k.x1, x1: c.x0, m: 0, buatan: true });
        k.h.push(c);
        k.x1 = Math.max(k.x1, c.x1);
        return;
      }
    }
    k = { x0: c.x0, x1: c.x1, y: c.y, s: c.s, h: [c], gaib: c.gaib, art: c.art };
    out.push(k);
  });
  out.forEach(function (p) {
    while (p.h.length && p.h[p.h.length - 1].c === ' ') p.h.pop();
    while (p.h.length && p.h[0].c === ' ') p.h.shift();
    if (!p.h.length) return;
    p.x0 = p.h[0].x0;
    p.x1 = p.h[p.h.length - 1].x1;
  });
  return out.filter(function (p) { return p.h.length; });
}
function teksPotongan(p) { return p.h.map(function (c) { return c.c; }).join(''); }
/** Batas atas/bawah tampak satu potongan teks (perkiraan tinggi huruf besar & ekor huruf). */
function atasPotongan(p) { return p.atas !== undefined ? p.atas : p.y - 0.72 * p.s; }
function bawahPotongan(p) { return p.bawah !== undefined ? p.bawah : p.y + 0.22 * p.s; }

/** Isi pecahan/akar → LaTeX: huruf diurutkan dari kiri, huruf kecil di atas/bawah menjadi pangkat/indeks. */
function latexPotongan(daftar) {
  var utama = Math.max.apply(null, daftar.map(function (p) { return p.s; }));
  var dasar = daftar.filter(function (p) { return p.s > 0.85 * utama; }).sort(function (a, b) { return a.x0 - b.x0; })[0] || daftar[0];
  var h = [];
  daftar.forEach(function (p) {
    var va = p.s <= 0.86 * utama && p !== dasar ? (p.y < dasar.y - 0.12 * utama ? '^' : p.y > dasar.y + 0.04 * utama ? '_' : '') : '';
    p.vaL = va;
  });
  daftar.forEach(function (p) {
    var u = urutSkripPdf(p, daftar, 'vaL');
    p.h.forEach(function (c, i) {
      if (p.latex !== undefined) h.push({ x0: p.x0, x1: p.x1, va: p.vaL, latex: p.latex, u: u[i] });
      else if (!c.buatan) h.push({ x0: c.x0, x1: c.x1, va: p.vaL, c: c.c, u: u[i] });
    });
  });
  h.sort(function (a, b) { return a.u - b.u; });
  for (var n = h.length - 1; n > 0; n--) if (h[n].c && h[n - 1].c && !h[n].va && !h[n - 1].va && h[n].x0 - h[n - 1].x1 > 0.17 * utama && h[n].c !== ' ' && h[n - 1].c !== ' ') h.splice(n, 0, { x0: h[n - 1].x1, va: '', c: ' ' });
  var out = '';
  for (var i = 0; i < h.length;) {
    var isi = '';
    var teks = '';
    var va = h[i].va;
    for (; i < h.length && h[i].va === va; i++) {
      if (h[i].latex === undefined) { teks += h[i].c; continue; }
      isi += teksKeLatex(teks) + h[i].latex;
      teks = '';
    }
    isi += teksKeLatex(teks);
    if (va) out += (out ? '' : '{}') + va + '{' + isi.trim() + '}';
    else out += isi;
  }
  return out.trim();
}
/** Indeks akar (³√): huruf kecil yang menumpang di kiri atas tanda akar. */
function indeksAkarPdf(pot, x0, x1, y, s) {
  var i = pot.filter(function (p) { return !p.buang && p.s <= 0.82 * s && p.x1 > x0 + 0.08 * s && p.x1 < x1 + 0.1 * s && p.x0 > x0 - 0.6 * s && p.y < y - 0.2 * s && p.y > y - 1.6 * s && teksPotongan(p).length < 4; })[0];
  if (!i) return '';
  i.buang = true;
  return '[' + teksKeLatex(teksPotongan(i)) + ']';
}
function potonganRumus(latex, k, y, s, m) {
  return { x0: k.x0, x1: k.x1, y: y, s: s, atas: k.y0, bawah: k.y1, latex: latex, h: [{ c: '$' + latex + '$', x0: k.x0, x1: k.x1, m: m || 0 }] };
}
function kotakPotongan(daftar) {
  return daftar.reduce(function (k, p) {
    var q = { x0: p.x0, y0: atasPotongan(p), x1: p.x1, y1: bawahPotongan(p) };
    return k ? gabungKotak(k, q) : q;
  }, null);
}

/** Tanda akar yang digambar sebagai bentuk (KaTeX/MathJax): teks di dalamnya rapat ke kanan, longgar di kiri. */
function akarVektorPdf(pot, vek) {
  vek.slice().sort(function (a, b) { return luasKotak(a) - luasKotak(b); }).forEach(function (k) {
    var isi = pot.filter(function (p) { return !p.buang && p.x0 > k.x0 && p.x1 < k.x1 + 0.3 * p.s && p.y - 0.3 * p.s > k.y0 && p.y - 0.3 * p.s < k.y1; });
    if (!isi.length) return;
    var kI = kotakPotongan(isi);
    var s = Math.max.apply(null, isi.map(function (p) { return p.s; }));
    if (kI.x0 - k.x0 < 0.45 * s || kI.x0 - k.x0 > 1.6 * s || k.x1 - kI.x1 > 0.4 * s || k.y1 - k.y0 > 5 * s || k.y0 > kI.y0 + 0.4 * s) return;
    isi.forEach(function (p) { p.buang = true; });
    var utama = isi.slice().sort(function (a, b) { return b.s - a.s; })[0];
    pot.push(potonganRumus('\\sqrt' + indeksAkarPdf(pot, k.x0, kI.x0, utama.y, s) + '{' + latexPotongan(isi) + '}', gabungKotak(kI, k), utama.y, s, isi[0].h[0].m));
    k.pakai = true;
  });
}
/** Kenali pecahan (garis dengan teks di atas & bawahnya) dan akar (√ dengan garis di atas teks). */
function rumusPdf(pot, garisH, vek) {
  akarVektorPdf(pot, vek);
  var sisa = garisH.filter(function (r) { return r.x1 - r.x0 <= 320 && r.tb <= 1.8; }).sort(function (a, b) { return (a.x1 - a.x0) - (b.x1 - b.x0); });
  sisa.forEach(function (r) {
    if (r.pakai || r.tabel) return;
    var w = r.x1 - r.x0;
    var dalam = function (p) { var t = (p.x0 + p.x1) / 2; return t > r.x0 - 1 && t < r.x1 + 1 && p.x0 > r.x0 - 0.3 * p.s - 1 && p.x1 < r.x1 + 0.3 * p.s + 1; };
    // Akar: tanda √ tepat di kiri ujung garis.
    var tanda = null;
    pot.forEach(function (p) {
      if (tanda || p.buang) return;
      var ch = p.h[p.h.length - 1];
      if (/√$/.test(ch.c) && Math.abs(r.x0 - ch.x1) < 0.45 * p.s && r.y < p.y + 0.3 * p.s && r.y > p.y - 2.2 * p.s) tanda = p;
    });
    if (tanda) {
      var isi = pot.filter(function (p) { return !p.buang && p !== tanda && dalam(p) && atasPotongan(p) > r.y - 0.35 * p.s && p.y < r.y + 2.2 * tanda.s && p.y > r.y; });
      if (isi.length) {
        var ka = kotakPotongan(isi);
        var ch2 = tanda.h.pop();
        ka = gabungKotak(ka, { x0: ch2.x0, y0: r.y, x1: r.x1, y1: ka.y1 });
        isi.forEach(function (p) { p.buang = true; });
        var utama = isi.slice().sort(function (a, b) { return b.s - a.s; })[0];
        pot.push(potonganRumus('\\sqrt' + indeksAkarPdf(pot, ch2.x0, r.x0, utama.y, utama.s) + '{' + latexPotongan(isi) + '}', ka, utama.y, utama.s, isi[0].h[0].m));
        if (!tanda.h.length) tanda.buang = true;
        else { while (tanda.h.length && tanda.h[tanda.h.length - 1].c === ' ') tanda.h.pop(); if (tanda.h.length) tanda.x1 = tanda.h[tanda.h.length - 1].x1; else tanda.buang = true; }
        r.pakai = 'akar';
        return;
      }
    }
    var atas = pot.filter(function (p) { var d = r.y - bawahPotongan(p); return !p.buang && dalam(p) && r.y > p.y && d > -0.3 * p.s && d < 0.42 * p.s; });
    var bawah = pot.filter(function (p) { var d = atasPotongan(p) - r.y; return !p.buang && dalam(p) && p.y > r.y && d > -0.3 * p.s && d < 0.5 * p.s; });
    if (!atas.length || !bawah.length) return;
    var kA = kotakPotongan(atas);
    var kB = kotakPotongan(bawah);
    var s = Math.max.apply(null, atas.concat(bawah).map(function (p) { return p.s; }));
    // Pangkat/indeks (huruf kecil) milik pembilang & penyebut.
    var dasarY = function (d) { return d.slice().sort(function (a, b) { return b.s - a.s; })[0].y; };
    var yA = dasarY(atas);
    var yB = dasarY(bawah);
    pot.forEach(function (p) {
      if (p.buang || p.s > 0.86 * s || atas.indexOf(p) >= 0 || bawah.indexOf(p) >= 0 || !dalam(p)) return;
      if (p.y > yA - 0.75 * s && p.y < yA + 0.32 * s && p.y < r.y) atas.push(p);
      else if (p.y > r.y && p.y > yB - 0.75 * s && p.y < yB + 0.32 * s) bawah.push(p);
    });
    kA = kotakPotongan(atas);
    kB = kotakPotongan(bawah);
    if (w > Math.max(kA.x1 - kA.x0, kB.x1 - kB.x0) + 1.6 * s) return;
    // Teks utama di kiri/kanan pecahan (garisnya sejajar tengah huruf teks itu).
    var induk = null;
    pot.forEach(function (p) {
      if (p.buang || atas.indexOf(p) >= 0 || bawah.indexOf(p) >= 0) return;
      var d = p.y - r.y;
      var sela = Math.max(p.x0 - r.x1, r.x0 - p.x1);
      if (d > 0.08 * p.s && d < 0.5 * p.s && p.s >= 0.8 * s && sela > -1 && sela < 60 && (!induk || sela < induk.sela)) induk = { p: p, sela: sela };
    });
    // Tanpa teks utama, bisa jadi itu teks bergaris bawah yang diikuti baris berikutnya, bukan pecahan.
    if (!induk) {
      var a0 = atas[0];
      var rapat = r.y - a0.y < 0.17 * a0.s && Math.abs(kA.x0 - r.x0) < 1.2 && Math.abs(kA.x1 - r.x1) < 1.2;
      if (rapat || /[A-Za-z]{4,}/.test(atas.map(teksPotongan).join(' ') + bawah.map(teksPotongan).join(' '))) return;
    }
    atas.concat(bawah).forEach(function (p) { p.buang = true; });
    var k = gabungKotak(gabungKotak(kA, kB), { x0: r.x0, y0: r.y, x1: r.x1, y1: r.y });
    pot.push(potonganRumus('\\frac{' + latexPotongan(atas) + '}{' + latexPotongan(bawah) + '}', k, induk ? induk.p.y : r.y + 0.26 * s, induk ? induk.p.s : s, atas[0].h[0].m));
    r.pakai = 'pecahan';
  });
  return pot.filter(function (p) { return !p.buang; });
}

/** Huruf besar yang langsung mengikuti angka kecil: basis logaritma (²log 8) atau nomor massa (²³⁵U). */
function dikananPdf(pot, p) {
  if (!/^[−+-]?\w{1,4}$/.test(teksPotongan(p))) return null;
  return pot.filter(function (q) {
    var d = q.y - p.y;
    return q !== p && !q.va && q.latex === undefined && q.s >= p.s * 1.14 && q.x0 - p.x1 > -0.15 * q.s && q.x0 - p.x1 < 0.3 * q.s &&
      ((d > 0.14 * q.s && d < 0.85 * q.s) || (d < -0.03 * q.s && d > -0.5 * q.s)) && /^(?:log\b|[A-Z][a-z]?(?![a-z]))/.test(teksPotongan(q));
  })[0] || null;
}
/** Pasang pangkat/indeks (huruf kecil di atas/bawah garis dasar) ke potongan teks induknya. */
function skripPdf(pot) {
  var urut = pot.slice().sort(function (a, b) { return a.x0 - b.x0; });
  urut.forEach(function (p) {
    if (p.latex !== undefined ? p.h[0].c.length > 40 : p.h.length > 16) return;
    var terbaik = null;
    pot.forEach(function (q) {
      if (q === p || q.va || q.s < p.s * 1.14 || q.h[q.h.length - 1].bsr) return;
      if (q.s < p.s * 1.24 && p.h.length > 6) return;
      var d = q.y - p.y;
      var va = d > 0.14 * q.s && d < 0.85 * q.s ? 'sup' : d < -0.06 * q.s && d > -0.5 * q.s ? 'sub' : '';
      if (!va) return;
      var sela = p.x0 - q.x1;
      if (p.x0 < q.x0 - 0.1 * q.s || sela > 0.4 * q.s) return;
      var nilai = Math.abs(sela) + (sela < -0.3 * q.s ? 20 : 0);
      if (!terbaik || nilai < terbaik.nilai) terbaik = { q: q, va: va, nilai: nilai };
    });
    if (terbaik && !(p.x0 - terbaik.q.x1 > 0.12 * terbaik.q.s && dikananPdf(pot, p))) { p.va = terbaik.va; p.induk = terbaik.q; return; }
    var kanan = dikananPdf(pot, p);
    if (kanan) { p.va = kanan.y - p.y > 0.14 * kanan.s ? 'sup' : 'sub'; p.induk = kanan; }
  });
  // Pangkat dari pangkat ikut induk terluar.
  pot.forEach(function (p) { for (var n = 0; p.induk && p.induk.induk && n < 4; n++) p.induk = p.induk.induk; });
  return pot;
}

/* ---------------------------------------------------------------- Potongan → baris */
var RE_OPERATOR_BESAR = /[∑∏∫∬∭∮⋃⋂⋁⋀]/;
var RE_KURUNG_BESAR = /[()[\]{}|‖⎛-⎳]/;
function barisDariPotongan(pot) {
  var utama = pot.filter(function (p) { return !p.induk || pot.indexOf(p.induk) < 0; }).sort(function (a, b) { return a.y - b.y || a.x0 - b.x0; });
  var baris = [];
  utama.forEach(function (p) {
    for (var i = baris.length - 1; i >= 0 && i >= baris.length - 6; i--) {
      var b = baris[i];
      if (Math.abs(b.y - p.y) <= 0.28 * Math.min(b.s, p.s) + 0.4) { b.pot.push(p); if (p.s > b.s) { b.s = p.s; b.y = p.y; } return; }
    }
    baris.push({ y: p.y, s: p.s, pot: [p], inti: [] });
  });
  pot.forEach(function (p) {
    if (!p.induk || pot.indexOf(p.induk) < 0) return;
    baris.some(function (b) { if (b.pot.indexOf(p.induk) >= 0) { b.pot.push(p); return true; } return false; });
  });
  // Ukuran & garis dasar baris mengikuti huruf terbanyak (rumus sering dicetak sedikit lebih besar).
  baris.forEach(function (b) {
    var u = b.pot.filter(function (p) { return p.latex === undefined && !p.va && !p.h[0].bsr; }).sort(function (p, q) { return q.h.length - p.h.length; })[0];
    if (u) { b.s = u.s; b.y = u.y; }
    b.k = kotakPotongan(b.pot);
  });
  baris.sort(function (a, b) { return a.y - b.y; });
  serapRumusPdf(baris);
  return baris.filter(function (b) { return !b.serap; }).map(rapikanBarisPdf);
}
/**
 * Rumus bertingkat (∑ dengan batas, matriks, sistem persamaan berkurung kurawal): baris-baris kecil di atas/bawah
 * diserap ke baris utamanya dan dicatat sebagai inti rumus, yang nanti dipotong sebagai gambar di tengah kalimat.
 */
function serapRumusPdf(baris) {
  var serap = function (b, c, k) {
    c.serap = true;
    b.pot = b.pot.concat(c.pot);
    if (k === c.k) c.pot.forEach(function (p) { b.inti.push({ x0: p.x0, x1: p.x1, y0: atasPotongan(p), y1: bawahPotongan(p) }); });
    else b.inti.push(gabungKotak(k, c.k));
    if (c.inti.length) b.inti = b.inti.concat(c.inti);
    b.k = gabungKotak(b.k, gabungKotak(k, c.k));
  };
  // Tanda besar beserta tinggi sebenarnya; potongan kurung tinggi (⎛⎜⎝) yang bertumpuk disatukan.
  var tanda = [];
  baris.forEach(function (b) {
    b.pot.forEach(function (p) {
      p.h.forEach(function (c) {
        var op = RE_OPERATOR_BESAR.test(c.c);
        if (!op && !(RE_KURUNG_BESAR.test(c.c) && (c.bsr || /[⎛-⎳]/.test(c.c)))) return;
        var t = c.bsr || (op ? 1.4 : 1.2);
        var y0 = c.bawah ? p.y : p.y - 0.25 * p.s - t * p.s / 2;
        var k = { x0: c.x0, x1: c.x1, y0: y0, y1: y0 + t * p.s, s: p.s, op: op, b: [b] };
        var sama = !op && tanda.filter(function (q) { return !q.op && Math.abs(q.x0 - k.x0) < 0.3 * p.s && k.y0 < q.y1 + 3 && k.y1 > q.y0 - 3; })[0];
        if (sama) { sama.y0 = Math.min(sama.y0, k.y0); sama.y1 = Math.max(sama.y1, k.y1); if (sama.b.indexOf(b) < 0) sama.b.push(b); } else tanda.push(k);
      });
    });
  });
  tanda.forEach(function (t) {
    var cy = (t.y0 + t.y1) / 2;
    // Pemilik tanda: baris teks (bukan hanya kurung) yang garis tengahnya paling dekat.
    var calon = t.b.filter(function (b) { return !b.serap; });
    if (t.b.length > 1 || !calon.length) {
      calon = baris.filter(function (b) { return !b.serap && b.k.x0 < t.x1 + 60 && b.k.x1 > t.x0 - 60 && b.k.y0 < t.y1 && b.k.y1 > t.y0 && b.pot.some(function (p) { return !/^[⎛-⎳\s]*$/.test(teksPotongan(p)); }); });
    }
    var b = calon.sort(function (p, q) { return Math.abs(p.y - 0.3 * p.s - cy) - Math.abs(q.y - 0.3 * q.s - cy) || (q.k.x1 - q.k.x0) - (p.k.x1 - p.k.x0); })[0];
    if (!b) return;
    baris.forEach(function (c) {
      if (c === b || c.serap) return;
      var y = c.y - 0.3 * c.s;
      if (t.op) {
        var tengah = Math.abs((c.k.x0 + c.k.x1) / 2 - (t.x0 + t.x1) / 2) < 1.7 * t.s;
        if (tengah && c.s <= 0.86 * t.s && Math.abs(c.y - b.y) < 2.4 * t.s && c.k.x1 - c.k.x0 < 6 * t.s) serap(b, c, t);
      } else if (y > t.y0 - 1 && y < t.y1 + 1 && c.k.x0 < t.x1 + 1.8 * t.s && c.k.x1 > t.x0 - 1.8 * t.s) serap(b, c, t);
    });
  });
  // Dua baris biasa tidak pernah serapat ini; berarti salah satunya bagian rumus di baris lainnya.
  baris.forEach(function (b) {
    if (b.serap) return;
    baris.forEach(function (c) {
      if (c === b || c.serap || b.serap) return;
      if (c.k.x0 < b.k.x0 - 2 || c.k.x1 > b.k.x1 + 2 || c.k.x1 - c.k.x0 > 0.8 * (b.k.x1 - b.k.x0)) return;
      if (Math.abs(b.y - c.y) < 0.86 * Math.max(b.s, c.s)) serap(b, c, c.k);
    });
  });
}
/**
 * Kunci urut tiap huruf satu potongan. Teks biasa: posisi x. Pangkat/indeks diurutkan per rangkaian (x⁶y⁴ dapat berbagi
 * satu potongan "6 4"), dan yang bertumpuk tidak saling menyela: indeks dulu, lalu pangkat di atasnya (SO₄²⁻).
 */
function urutSkripPdf(p, pot, sifat) {
  var va = p[sifat];
  var u = null;
  var n = 0;
  var akhir = 0;
  return p.h.map(function (c) {
    if (!va) return c.x0;
    if (u === null || (c.c !== ' ' && c.x0 - akhir > 0.3 * p.s)) {
      u = c.x0;
      n = 0;
      pot.forEach(function (q) { if (q !== p && q[sifat] && q[sifat] !== va) q.h.forEach(function (d) { if (Math.abs(d.x0 - c.x0) < 0.7 * p.s) u = Math.min(u, d.x0); }); });
      if (va === 'sup' || va === '^') u += 1e-2;
    }
    if (c.c !== ' ') akhir = c.x1;
    return u + (n++) * 1e-5;
  });
}
/** "d) Minyak bumi" + tab yang kebetulan sangat sempit + "e) Air": potongan teks baru yang meneruskan huruf pilihan di baris ini. */
function pilihanMenempelPdf(h, i, out, s) {
  if (/[*✓✔]/.test(h[i].c)) i++;
  var k = h[i] && h[i].c === '(' ? 1 : 0;
  var huruf = h[i + k] && h[i + k].c;
  var tanda = h[i + k + 1] && h[i + k + 1].c;
  var sesudah = h[i + k + 2];
  if (!/^[B-Hb-h]$/.test(huruf || '') || !/^[.)]$/.test(tanda || '') || !sesudah || !(sesudah.c === ' ' || sesudah.x0 - h[i + k + 1].x1 > 0.17 * s)) return false;
  return new RegExp('(?:^|\\s)[*✓✔]?' + (k ? '\\(' : '') + String.fromCharCode(huruf.charCodeAt(0) - 1) + '\\' + tanda + '\\s').test(out.map(function (c) { return c.c; }).join(''));
}
/** Susun huruf satu baris dari kiri ke kanan; sela lebar menjadi tab. Inti rumus bertingkat menjadi satu gambar. */
function rapikanBarisPdf(b) {
  var h = [];
  b.pot.forEach(function (p) {
    var u = urutSkripPdf(p, b.pot, 'va');
    var kn = !!(p.va && p.induk && p.induk.x0 > p.x0);
    p.h.forEach(function (c, i) { if (!c.buatan) h.push({ c: c.c, x0: c.x0, x1: c.x1, m: c.m || 0, va: p.va || '', s: p.s, g: c.g, u: u[i], kn: kn, awal: c.awal }); });
  });
  h.sort(function (p, q) { return p.u - q.u; });
  // Garis miring "bukan" yang ditumpuk di atas tanda lain: = → ≠, ∈ → ∉.
  h.forEach(function (c, i) {
    if (c.c !== '\u0338') return;
    [h[i - 1], h[i + 1]].some(function (t) {
      if (!t || !/^[=<>∈≡∼~≤≥⊂⊆∃]$/.test(t.c) || !t.c.normalize) return false;
      t.c = (t.c + '\u0338').normalize('NFC');
      c.c = '';
      return true;
    });
  });
  h = h.filter(function (c) { return c.c; });
  h.forEach(function (c) { if (c.c.indexOf('�') >= 0 && h.length > 1 && c !== h[0]) b.inti.push({ x0: c.x0, x1: c.x1, y0: b.y - 0.8 * b.s, y1: b.y + 0.3 * b.s }); });
  if (b.inti.length) h = gambarRumusPdf(b, h);
  var out = [];
  h.forEach(function (c, i) {
    var a = out[out.length - 1];
    if (a) {
      if (a.c === c.c && c.c !== ' ' && a.va === c.va && Math.abs(a.x0 - c.x0) < 0.1 * b.s) { a.m |= 1; return; }
      var sela = c.x0 - a.x1;
      // Basis logaritma "²log 8": angka kecil menempel pada kata di kanannya, bukan kata sebelumnya.
      var basis = c.kn && !a.va;
      if (a.kn && !c.va) sela = Math.min(sela, 0);
      if (sela > 1.5 * b.s) { while (out.length && out[out.length - 1].c === ' ') out.pop(); out.push({ c: '\t', x0: a.x1, x1: c.x0, m: 0, va: '' }); }
      else if (sela > (basis ? 0.1 : 0.17) * b.s && a.c !== ' ' && c.c !== ' ' && (!c.va || basis)) out.push({ c: ' ', x0: a.x1, x1: c.x0, m: 0, va: '' });
      else if (c.awal && a.c !== ' ' && pilihanMenempelPdf(h, i, out, b.s)) out.push({ c: '\t', x0: a.x1, x1: c.x0, m: 0, va: '' });
    }
    out.push(c);
  });
  b.h = out;
  b.x0 = b.k.x0;
  b.x1 = b.k.x1;
  return b;
}
/** Perluas inti rumus ke bagian matematis di sekitarnya (A =, (2k+1), dx) lalu ganti dengan satu penanda gambar. */
function gambarRumusPdf(b, h) {
  var kata = [];
  h.forEach(function (c) {
    var k = kata[kata.length - 1];
    if (c.c === ' ') { kata.push(null); return; }
    if (!k || c.x0 - k.x1 > 0.17 * b.s && !c.va) { k = { x0: c.x0, x1: c.x1, t: '', h: [] }; kata.push(k); }
    k.t += c.c;
    k.h.push(c);
    k.x1 = Math.max(k.x1, c.x1);
  });
  kata = kata.filter(Boolean);
  var matematis = function (k, i) {
    if (/^\(?[A-Ha-h]\s*[.)]$|^\d{1,3}[.)]$/.test(k.t) && (i === 0 || k.x0 - kata[i - 1].x1 > 1.2 * b.s)) return false;
    if (/[.…]{2,}|[?!;:]$/.test(k.t) || /^(?:di|ke|si|yg|dg|dr|is|of|to|in|if)$/i.test(k.t)) return false;
    return (k.t.replace(/\$[^$]*\$/g, '').match(/[A-Za-z]{3,}/g) || []).every(function (w) { return FUNGSI_LATEX.test(w); });
  };
  var rentang = [];
  b.inti.forEach(function (n) {
    var a = -1;
    var z = -1;
    kata.forEach(function (k, i) { if (k.x1 > n.x0 - 0.5 && k.x0 < n.x1 + 0.5) { if (a < 0) a = i; z = i; } });
    if (a < 0) return;
    while (a > 0 && kata[a].x0 - kata[a - 1].x1 < 1.1 * b.s && matematis(kata[a - 1], a - 1)) a--;
    while (z + 1 < kata.length && kata[z + 1].x0 - kata[z].x1 < 1.1 * b.s && matematis(kata[z + 1], z + 1)) z++;
    rentang.push({ a: a, z: z, k: n });
  });
  rentang.sort(function (p, q) { return p.a - q.a; });
  var gabung = [];
  rentang.forEach(function (r) {
    var u = gabung[gabung.length - 1];
    if (u && r.a <= u.z) { u.z = Math.max(u.z, r.z); u.k = gabungKotak(u.k, r.k); } else gabung.push(r);
  });
  gabung.forEach(function (r) {
    var isi = kata.slice(r.a, r.z + 1);
    var x0 = Math.min.apply(null, isi.map(function (k) { return k.x0; }).concat([r.k.x0]));
    var x1 = Math.max.apply(null, isi.map(function (k) { return k.x1; }).concat([r.k.x1]));
    var k = { x0: x0, x1: x1, y0: r.k.y0, y1: r.k.y1 };
    b.pot.forEach(function (p) { if ((p.x0 + p.x1) / 2 > x0 && (p.x0 + p.x1) / 2 < x1 || (p.x0 >= x0 - 1 && p.x1 <= x1 + 1)) { k.y0 = Math.min(k.y0, atasPotongan(p)); k.y1 = Math.max(k.y1, bawahPotongan(p)); } });
    var buang = [];
    isi.forEach(function (w) { buang = buang.concat(w.h); });
    h = h.filter(function (c) { return buang.indexOf(c) < 0 && !(c.x0 >= x0 - 0.1 && c.x1 <= x1 + 0.1); });
    h.push({ c: '⟦?⟧', x0: x0, x1: x1, m: 0, va: '', g: { k: { x0: x0 - 0.5, x1: x1 + 0.5, y0: k.y0 - 0.5, y1: k.y1 + 0.5 } }, alt: isi.map(function (w) { return w.t; }).join(' ') });
  });
  h.forEach(function (c) { if (c.u === undefined) c.u = c.x0; });
  return h.sort(function (p, q) { return p.u - q.u; });
}
/** Pangkat setelah angka: lingkaran kecil berarti derajat (30°). */
function pangkatPdf(sebelum) {
  return function (x) { return /^[∘◦°ºo]$/.test(x) && /\d$/.test(sebelum) ? '°' : keAtas(x); };
}
/** Huruf → {t, mk, xs}: pangkat/indeks menjadi karakter Unicode atau tag, penanda format per karakter. */
function teksDariHuruf(h) {
  var t = '';
  var mk = [];
  var xs = [];
  for (var i = 0; i < h.length;) {
    var c = h[i];
    var isi = c.c;
    var j = i + 1;
    if (c.va) {
      while (j < h.length && h[j].va === c.va) { isi += h[j].c; j++; }
      var ekor = /\s+$/.exec(isi);
      isi = isi.replace(/\s+$/, '');
      isi = c.g || !isi ? isi : (c.va === 'sup' ? pangkatPdf(t) : keBawah)(isi.replace(/^\$(.*)\$$/, '$1')) + (ekor ? ' ' : '');
    }
    t += isi;
    for (var n = 0; n < isi.length; n++) { mk.push(c.m || 0); xs.push(c.x0); }
    i = j;
  }
  return { t: t, mk: mk, xs: xs };
}

/* ---------------------------------------------------------------- Tabel, gambar, kolom */
/** Kelompokkan kotak yang berdekatan (jarak ≤ sela). */
function kelompokKotak(daftar, sela) {
  var grup = [];
  daftar.forEach(function (k) {
    var kena = grup.filter(function (g) { return g.k.x0 - sela <= k.x1 && g.k.x1 + sela >= k.x0 && g.k.y0 - sela <= k.y1 && g.k.y1 + sela >= k.y0; });
    if (!kena.length) { grup.push({ k: { x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 }, isi: [k] }); return; }
    // Kelompok terbesar menampung yang lain, sehingga halaman dengan ribuan garis tetap cepat.
    var induk = kena.reduce(function (a, g) { return g.isi.length > a.isi.length ? g : a; });
    induk.k = gabungKotak(induk.k, k);
    induk.isi.push(k);
    kena.forEach(function (g) { if (g === induk) return; induk.k = gabungKotak(induk.k, g.k); g.isi.forEach(function (x) { induk.isi.push(x); }); });
    if (kena.length > 1) grup = grup.filter(function (g) { return g === induk || kena.indexOf(g) < 0; });
  });
  // Penggabungan dapat membuat dua kelompok saling bersentuhan.
  for (var ulang = true; ulang;) {
    ulang = false;
    for (var i = 0; i < grup.length && !ulang; i++) {
      for (var j = i + 1; j < grup.length; j++) {
        var a = grup[i].k;
        var b = grup[j].k;
        if (a.x0 - sela <= b.x1 && a.x1 + sela >= b.x0 && a.y0 - sela <= b.y1 && a.y1 + sela >= b.y0) {
          grup[i] = { k: gabungKotak(a, b), isi: grup[i].isi.concat(grup[j].isi) };
          grup.splice(j, 1);
          ulang = true;
          break;
        }
      }
    }
  }
  return grup;
}
function posisiUnik(nilai, toleransi) {
  var out = [];
  nilai.sort(function (a, b) { return a - b; }).forEach(function (v) { if (!out.length || v - out[out.length - 1] > toleransi) out.push(v); });
  return out;
}
/** Tabel bergaris → {k, xs, ys, V, H}. Kotak berisi satu sel (bingkai) tidak dianggap tabel. */
function tabelPdf(hal) {
  var H = hal.garisH.filter(function (r) { return !r.pakai && r.x1 - r.x0 >= 8; });
  var V = hal.garisV.filter(function (r) { return r.y1 - r.y0 >= 6; });
  if (V.length < 2 || H.length < 2) return [];
  var semua = H.map(function (r) { return Object.assign({ jenis: 'H' }, r, { asli: r }); }).concat(V.map(function (r) { return Object.assign({ jenis: 'V' }, r, { asli: r }); }));
  return kelompokKotak(semua, 2.5).map(function (g) {
    var gh = g.isi.filter(function (r) { return r.jenis === 'H'; });
    var gv = g.isi.filter(function (r) { return r.jenis === 'V'; });
    var ys = posisiUnik(gh.map(function (r) { return r.y; }), 4);
    var xs = posisiUnik(gv.map(function (r) { return r.x; }), 4);
    if (ys.length < 2 || xs.length < 2 || (ys.length - 1) * (xs.length - 1) < 2) return null;
    return { k: g.k, xs: xs, ys: ys, V: gv, garis: g.isi };
  }).filter(Boolean);
}
/** Bagi isi tabel (teks & gambar) ke dalam sel; sel gabungan mengikuti garis tegak yang benar-benar ada di barisnya. */
function selTabelPdf(tb, pot, gambar) {
  var rows = [];
  var kosong = function () { return tb.xs.slice(1).map(function () { return { pot: [], gbr: [] }; }); };
  var garisX = tb.xs.map(function (x) { return tb.V.filter(function (v) { return Math.abs(v.x - x) < 4; }); });
  for (var r = 0; r + 1 < tb.ys.length; r++) {
    var batas = tb.xs.filter(function (x, i) {
      var tutup = 0;
      garisX[i].forEach(function (v) { tutup += Math.max(0, Math.min(v.y1, tb.ys[r + 1]) - Math.max(v.y0, tb.ys[r])); });
      return tutup > 0.5 * (tb.ys[r + 1] - tb.ys[r]);
    });
    if (batas.length < 2) batas = [tb.xs[0], tb.xs[tb.xs.length - 1]];
    var sel = kosong();
    var taruh = function (jenis, x, y, isi) {
      if (y < tb.ys[r] || y >= tb.ys[r + 1]) return;
      var k = 0;
      for (var b = batas.length - 2; b >= 0; b--) if (x >= batas[b] - 1) { k = tb.xs.indexOf(batas[b]); break; }
      sel[Math.max(0, Math.min(sel.length - 1, k))][jenis].push(isi);
    };
    pot.forEach(function (p) { taruh('pot', Math.min((p.x0 + p.x1) / 2, p.x0 + 12), p.y - 0.3 * p.s, p); });
    gambar.forEach(function (g) { taruh('gbr', (g.k.x0 + g.k.x1) / 2, (g.k.y0 + g.k.y1) / 2, g); });
    rows.push({ gabung: batas.length < tb.xs.length, sel: sel.map(function (x, c) { return kolomPdf(x.pot, x.gbr, tb.xs[c], tb.xs[c + 1]); }) });
  }
  return rows;
}

/** Kelompokkan potongan teks menjadi larik mendatar (y sama) untuk mengenali kolom halaman. */
function larikPdf(pot) {
  var out = [];
  pot.filter(function (p) { return !p.induk; }).sort(function (a, b) { return a.y - b.y; }).forEach(function (p) {
    var b = out[out.length - 1];
    if (b && Math.abs(b.y - p.y) <= 0.35 * Math.max(b.s, p.s)) { b.pot.push(p); b.x0 = Math.min(b.x0, p.x0); b.x1 = Math.max(b.x1, p.x1); }
    else out.push({ y: p.y, s: p.s, pot: [p], x0: p.x0, x1: p.x1 });
  });
  return out;
}
function teksLarik(l) {
  if (l.t === undefined) l.t = l.pot.slice().sort(function (a, b) { return a.x0 - b.x0; }).map(teksPotongan).join(' ').trim();
  return l.t;
}
/** Celah antarkolom di antara x0–x1: rentang x yang (hampir) tidak dilewati teks, dengan isi soal di kiri & kanannya. */
function celahKolomPdf(larik, x0, x1, petunjuk) {
  var W = x1 - x0;
  var pot = [];
  larik.forEach(function (l) { pot = pot.concat(l.pot); });
  if (W < 180) return null;
  var n = Math.ceil(W);
  var lewat = [];
  for (var i = 0; i <= n; i++) lewat.push(0);
  pot.forEach(function (p) { for (var x = Math.max(0, Math.floor(p.x0 - x0) + 1); x < Math.min(n, Math.ceil(p.x1 - x0)); x++) lewat[x]++; });
  var batas = petunjuk ? 0 : Math.max(1, Math.floor(0.08 * larik.length));
  var calon = [];
  for (var a = Math.floor(0.2 * n); a < 0.8 * n;) {
    if (lewat[a] > batas) { a++; continue; }
    var z = a;
    while (z < n && lewat[z] <= batas) z++;
    if (z - a >= 7 && z < 0.86 * n) calon.push([x0 + a, x0 + z]);
    a = z + 1;
  }
  var minimal = petunjuk ? 1 : 4;
  var terbaik = null;
  calon.forEach(function (c) {
    if (petunjuk && (c[0] > petunjuk.b - 3 || c[1] < petunjuk.a + 3)) return;
    var kiri = larikPdf(pot.filter(function (p) { return p.x1 <= c[0] + 2; }));
    var kanan = larikPdf(pot.filter(function (p) { return p.x0 >= c[1] - 2; }));
    // Deretan kotak/bulatan di kanan pernyataan (kisi Benar | Salah) bukan kolom halaman.
    kanan = kanan.filter(function (l) { return !/^(?:[☐☑○◉]\s*)+$/.test(teksLarik(l)); });
    if (kiri.length < minimal || kanan.length < minimal) return;
    var nomor = kanan.filter(function (l) { return /^(?:\(?\d{1,3}\s*[.)]|(?:soal|pertanyaan|question)\s*\d)/i.test(teksLarik(l)); }).length;
    var opsi = kanan.filter(function (l) { return /^\(?[A-Ha-h]\s*[.)]/.test(teksLarik(l)); }).length;
    var opsiA = kanan.some(function (l) { return /^\(?[Aa]\s*[.)]/.test(teksLarik(l)); });
    var lebar = kanan.map(function (l) { return l.x1 - l.x0; }).sort(function (p, q) { return p - q; });
    var panjang = lebar[Math.floor(lebar.length * 0.7)] > 0.42 * (x1 - c[1]);
    // Pilihan ganda dua lajur (A|C, B|D) dalam satu kolom: sisi kanan hanya berisi pilihan C, D, E.
    if (opsi && !nomor && !opsiA) return;
    if (!nomor && !panjang) return;
    var nilai = Math.min(kiri.length, kanan.length) + (c[1] - c[0]) / 20;
    if (!terbaik || nilai > terbaik.nilai) terbaik = { a: c[0], b: c[1], nilai: nilai };
  });
  return terbaik;
}
/** Satu kolom utuh: susun potongan menjadi baris, tempatkan gambar di dekat teksnya, urut dari atas ke bawah. */
function kolomPdf(pot, lain, x0, x1) {
  var baris = barisDariPotongan(pot);
  var out = lain.filter(function (b) { return !b.gambar; });
  baris.forEach(function (b) { b.jangkar = b.y - 0.35 * b.s; out.push(b); });
  lain.forEach(function (g) {
    if (!g.gambar) return;
    // Gambar tepat di kanan penanda pilihan ("A. [gambar]") menyatu dengan baris itu.
    var tuan = null;
    baris.forEach(function (b) {
      var cy = b.y - 0.35 * b.s;
      if (cy < g.k.y0 - 3 || cy > g.k.y1 + 0.9 * b.s) return;
      b.h.forEach(function (c, i) {
        var sela = g.k.x0 - c.x1;
        if (sela < -4 || sela > 45 || !/(?:^|\s)\(?[A-Ha-h]\s*[.)]$/.test(teksDariHuruf(b.h.slice(0, i + 1)).t)) return;
        var berikut = b.h.slice(i + 1).filter(function (x) { return !/\s/.test(x.c); })[0];
        if ((!berikut || berikut.x0 > g.k.x1 - 4) && (!tuan || sela < tuan.sela)) tuan = { b: b, sela: sela };
      });
    });
    // Gambar kecil di dalam kalimat (rumus berupa gambar): disisipkan tepat di tempatnya pada baris itu.
    if (!tuan) {
      baris.forEach(function (b) {
        var tinggi = g.k.y1 - g.k.y0;
        if (tinggi > 3.4 * b.s || b.y < g.k.y0 + 0.4 * tinggi || b.y > g.k.y1 + 0.3 * b.s) return;
        var dekat = 1e9;
        var tindih = b.h.some(function (c) {
          if (/\s/.test(c.c)) return false;
          dekat = Math.min(dekat, Math.max(g.k.x0 - c.x1, c.x0 - g.k.x1));
          return c.x0 < g.k.x1 - 1.5 && c.x1 > g.k.x0 + 1.5;
        });
        var nilai = Math.abs(b.y - 0.3 * b.s - (g.k.y0 + g.k.y1) / 2);
        if (!tindih && dekat < 1.3 * b.s && (!tuan || nilai < tuan.sela)) tuan = { b: b, sela: nilai };
      });
    }
    if (tuan) {
      var tb = tuan.b;
      tb.sisip = (tb.sisip || []).concat([g]);
      tb.k = gabungKotak(tb.k, g.k);
      tb.x0 = Math.min(tb.x0, g.k.x0);
      tb.x1 = Math.max(tb.x1, g.k.x1);
      return;
    }
    // Gambar di samping teks: tempatkan setelah baris yang sejajar dengan tepi atasnya.
    var samping = baris.filter(function (b) { return b.y > g.k.y0 - 2 && b.y < g.k.y1 && (b.x1 < g.k.x0 + 3 || b.x0 > g.k.x1 - 3); }).sort(function (a, b) { return a.y - b.y; })[0];
    g.jangkar = samping && samping.y - g.k.y0 < 34 ? samping.jangkar + 0.5 : g.k.y0;
    g.apung = !!samping;
    out.push(g);
  });
  baris.forEach(function (b) {
    if (!b.sisip) return;
    b.h = b.h.filter(function (c) { return !(/\s/.test(c.c) && b.sisip.some(function (g) { return c.x0 < g.k.x1 && c.x1 > g.k.x0; })); });
    b.sisip.forEach(function (g) {
      var kanan = b.h.filter(function (c) { return c.x0 > g.k.x0; }).concat(b.sisip.filter(function (q) { return q.x0 > g.x0; })).reduce(function (m, c) { return Math.min(m, c.x0); }, 1e9);
      var kiri = b.h.filter(function (c) { return c.x0 < g.k.x0; }).reduce(function (m, c) { return Math.max(m, c.x1); }, -1e9);
      b.h.push({ c: g.k.x0 - kiri > 0.12 * b.s ? ' ' : '', x0: g.k.x0 - 0.02, x1: g.k.x0 - 0.01, m: 0, va: '' }, { c: '⟦?⟧', x0: g.k.x0, x1: g.k.x1, m: 0, va: '', g: g },
        { c: kanan - g.k.x1 > 1.5 * b.s ? '\t' : kanan - g.k.x1 > 0.12 * b.s ? ' ' : '', x0: g.k.x0 + 0.01, x1: g.k.x1, m: 0, va: '' });
    });
    b.h = b.h.filter(function (c) { return c.c; }).sort(function (p, q) { return p.x0 - q.x0; });
    while (b.h.length && /\s/.test(b.h[0].c)) b.h.shift();
    while (b.h.length && /\s/.test(b.h[b.h.length - 1].c)) b.h.pop();
  });
  out.forEach(function (b) { b.kolX0 = x0; b.kolX1 = x1; });
  return out.sort(function (a, b) { return a.jangkar - b.jangkar || a.x0 - b.x0; });
}
/**
 * Urutan baca satu halaman. Halaman dibagi menjadi pita mendatar oleh teks/gambar selebar halaman; pita yang memuat
 * celah antarkolom dibaca kolom kiri dulu lalu kanan (berulang untuk tiga kolom).
 */
function urutBacaPdf(pot, lain, x0, x1, dalam, petunjuk) {
  var W = x1 - x0;
  var butir = larikPdf(pot).map(function (l) {
    return { l: l, y: l.y - 0.35 * l.s, y0: l.y - 0.75 * l.s, y1: l.y + 0.22 * l.s, lebar: l.pot.some(function (p) { return p.x1 - p.x0 > 0.56 * W; }) };
  }).concat(lain.map(function (g) { return { g: g, y: g.gambar ? (g.k.y0 + g.k.y1) / 2 : g.k.y0, y0: g.k.y0, y1: g.k.y1, lebar: g.k.x1 - g.k.x0 > 0.56 * W }; }));
  butir.sort(function (a, b) { return a.y - b.y; });
  var pita = [];
  butir.forEach(function (b) {
    var p = pita[pita.length - 1];
    if (!p || p.lebar !== b.lebar) { p = { lebar: b.lebar, isi: [] }; pita.push(p); }
    p.isi.push(b);
  });
  var larikPita = function (p) { return p.isi.filter(function (b) { return b.l; }).map(function (b) { return b.l; }); };
  var celah = null;
  if (dalam < 2) {
    pita.forEach(function (p) { if (!p.lebar) { p.celah = celahKolomPdf(larikPita(p), x0, x1); if (p.celah && (!celah || p.celah.nilai > celah.nilai)) celah = p.celah; } });
    var acuan = celah || petunjuk;
    if (acuan) pita.forEach(function (p) { if (!p.lebar && !p.celah) p.celah = celahKolomPdf(larikPita(p), x0, x1, acuan); });
  }
  var out = [];
  var satu = { pot: [], lain: [] };
  var tutupSatu = function () { if (satu.pot.length || satu.lain.length) out = out.concat(kolomPdf(lengkapiSkrip(satu.pot, pot), satu.lain, x0, x1)); satu = { pot: [], lain: [] }; };
  pita.forEach(function (p, np) {
    if (!p.celah) { p.isi.forEach(function (b) { if (b.l) satu.pot = satu.pot.concat(b.l.pot); else satu.lain.push(b.g); }); return; }
    var a = p.celah.a;
    var z = p.celah.b;
    var tengah = (a + z) / 2;
    var sisi = { kiri: [], kanan: [] };
    var tutup = function (batasBawah) {
      if (!sisi.kiri.length && !sisi.kanan.length) return;
      var pindah = [];
      if (batasBawah !== null && sisi.kanan.length) {
        // Judul pendek tepat di atas teks selebar halaman (mis. "B. URAIAN") milik pita berikutnya, bukan kolom kiri.
        var bawahKanan = sisi.kanan.reduce(function (m, b) { return Math.max(m, b.y1); }, -1);
        var atas = batasBawah;
        while (sisi.kiri.length) {
          var b = sisi.kiri[sisi.kiri.length - 1];
          if (!b.l || b.y0 < bawahKanan - 2 || atas - b.y1 > 1.3 * b.l.s) break;
          pindah.unshift(sisi.kiri.pop());
          atas = b.y0;
        }
        var sblm = sisi.kiri[sisi.kiri.length - 1];
        if (sblm && pindah.length && pindah[0].y0 - sblm.y1 < 0.55 * pindah[0].l.s) { sisi.kiri = sisi.kiri.concat(pindah); pindah = []; }
      }
      tutupSatu();
      ['kiri', 'kanan'].forEach(function (k) {
        var pk = [];
        var lk = [];
        sisi[k].forEach(function (b) { if (b.l) pk = pk.concat(b.l.pot); else lk.push(b.g); });
        if (pk.length || lk.length) out = out.concat(urutBacaPdf(lengkapiSkrip(pk, pot), lk, k === 'kiri' ? x0 : z, k === 'kiri' ? a : x1, dalam + 1, null));
      });
      sisi = { kiri: [], kanan: [] };
      pindah.forEach(function (b) { satu.pot = satu.pot.concat(b.l.pot); });
    };
    var kunciKiri = null;
    p.isi.forEach(function (b) { if (b.l && !kunciKiri && b.l.x1 <= tengah && RE_SEKSI_KUNCI.test(teksLarik(b.l))) kunciKiri = b; });
    if (kunciKiri && p.isi.some(function (b) { return b.y > kunciKiri.y - 3 && (b.l ? b.l.x1 : b.g.x1) > z; })) kunciKiri = null;
    // Judul di tengah halaman yang berada di atas isi semua kolom.
    var pusat = (x0 + x1) / 2;
    var kepala = [];
    p.isi.some(function (b, i) {
      if (!b.l || Math.abs((b.l.x0 + b.l.x1) / 2 - pusat) > 6 || b.l.x0 < x0 + 12) return true;
      var berikut = p.isi[i + 1];
      if (berikut && berikut.y0 < b.y1 - 1) return true;
      kepala.push(b);
      return false;
    });
    if (np > 0 || kepala.length > 4 || kepala.length === p.isi.length) kepala = [];
    p.isi.forEach(function (b) {
      if (b === kunciKiri) tutup(null);
      var lintas = kepala.indexOf(b) >= 0 || (b.l ? b.l.pot : [b.g]).some(function (q) { return q.x0 < a - 3 && q.x1 > z + 3; });
      if (lintas) { tutup(b.y0); if (b.l) satu.pot = satu.pot.concat(b.l.pot); else satu.lain.push(b.g); return; }
      if (satu.pot.length || satu.lain.length) tutupSatu();
      if (!b.l) { sisi[(b.g.x0 + b.g.x1) / 2 < tengah ? 'kiri' : 'kanan'].push(b); return; }
      ['kiri', 'kanan'].forEach(function (k) {
        var q = b.l.pot.filter(function (x) { return ((x.x0 + x.x1) / 2 < tengah) === (k === 'kiri'); });
        if (q.length) sisi[k].push(q.length === b.l.pot.length ? b : { l: larikPdf(q)[0], y: b.y, y0: b.y0, y1: b.y1 });
      });
    });
    tutup(pita[np + 1] ? pita[np + 1].isi[0].y0 : null);
  });
  tutupSatu();
  out.celah = celah;
  return out;
}
/** Sertakan pangkat/indeks milik potongan yang terpilih. */
function lengkapiSkrip(terpilih, semua) {
  return terpilih.concat(semua.filter(function (p) { return p.induk && terpilih.indexOf(p) < 0 && terpilih.indexOf(p.induk) >= 0; }));
}

/** Daerah gambar pada halaman: foto/ilustrasi, diagram vektor, beserta label teks di dalamnya. */
function daerahGambarPdf(hal, pot, tabel, latar) {
  var luasHal = hal.w * hal.h;
  var dlmTabel = function (k) { return tabel.some(function (t) { return t.k.x0 - 3 < k.x0 && t.k.x1 + 3 > k.x1 && t.k.y0 - 3 < k.y0 && t.k.y1 + 3 > k.y1; }); };
  var bagian = hal.citra.filter(function (k) {
    return k.x1 - k.x0 >= 9 && k.y1 - k.y0 >= 9 && luasKotak(k) < 0.6 * luasHal && !latar(k);
  }).map(function (k) { return Object.assign({ citra: true }, k); });
  var vek = hal.vek.filter(function (k) { return !k.pakai && luasKotak(k) < 0.6 * luasHal && !latar(k); }).map(function (k) { return Object.assign({ lengkung: true }, k); });
  var garis = hal.garisH.concat(hal.garisV).filter(function (r) { return !r.pakai && !r.bawah && !r.tabel; });
  var isi = hal.isi.filter(function (k) { return !k.sorot && luasKotak(k) < 0.35 * luasHal && !dlmTabel(k); });
  bagian = bagian.concat(vek, garis, isi);
  return kelompokKotak(bagian, 5).filter(function (g) {
    var w = g.k.x1 - g.k.x0;
    var h = g.k.y1 - g.k.y0;
    var citra = g.isi.some(function (x) { return x.citra; });
    if (citra) return w >= 14 && h >= 14;
    if (w < 16 || h < 16) return false;
    return g.isi.some(function (x) { return x.lengkung; }) ? w * h > 500 : g.isi.length >= 5 && w >= 30 && h >= 30;
  }).map(function (g) {
    var k = g.k;
    // Bingkai/latar yang memuat paragraf (kotak wacana) bukan gambar; label pendek ikut menjadi bagian gambar.
    var dalam = pot.filter(function (b) { var cy = b.y - 0.3 * b.s; var cx = (b.x0 + b.x1) / 2; return cx > k.x0 - 2 && cx < k.x1 + 2 && cy > k.y0 - 2 && cy < k.y1 + 2; });
    var panjang = dalam.filter(function (b) { return teksPotongan(b).length > 45; }).length;
    var tanda = dalam.filter(function (b) { return /^\(?(?:\d{1,3}|[A-E])\s*[.)](?:\s|$)/.test(teksPotongan(b)); }).length;
    if (panjang >= 2 || (tanda >= 2 && dalam.length >= 3)) return null;
    var satukan = function (b) { b.label = true; k = gabungKotak(k, { x0: b.x0, x1: b.x1, y0: atasPotongan(b), y1: bawahPotongan(b) }); };
    dalam.forEach(satukan);
    // Label di luar garis (A, B, 6 cm, sumbu x) hanya dicari untuk diagram vektor; foto sudah memuat labelnya sendiri.
    for (var ulang = 0; ulang < 2 && !g.isi.some(function (x) { return x.citra; }); ulang++) {
      pot.forEach(function (b) {
        if (b.label) return;
        var t = teksPotongan(b);
        if (t.length > 14 || /^\(?(?:\d{1,3}|[A-Ha-h])\s*[.)]/.test(t) || /[.…]{2,}/.test(t)) return;
        // Potongan pendek di ujung kalimat panjang pada baris yang sama bukan label gambar.
        if (pot.some(function (q) {
          if (q === b || q.label || Math.abs(q.y - b.y) > 0.2 * b.s) return false;
          var sela = Math.max(q.x0 - b.x1, b.x0 - q.x1);
          return (sela < 1.6 * b.s && teksPotongan(q).length > 14) || (q.x1 <= b.x0 && sela < 4 * b.s && /^\(?(?:\d{1,3}|[A-Ha-h])\s*[.)]$/.test(teksPotongan(q)));
        })) return;
        var dx = Math.max(k.x0 - b.x1, b.x0 - k.x1);
        var dy = Math.max(k.y0 - bawahPotongan(b), atasPotongan(b) - k.y1);
        if (dx < 9 && dy < 7 && (dx < 0 || dy < 0)) satukan(b);
      });
    }
    hal.miring.forEach(function (m) { if (m.x0 > k.x0 - 14 && m.x1 < k.x1 + 14 && m.y0 > k.y0 - 14 && m.y1 < k.y1 + 14) k = gabungKotak(k, m); });
    return { gambar: true, x0: k.x0, x1: k.x1, k: k };
  }).filter(Boolean);
}

/* ---------------------------------------------------------------- Satu halaman → butir siap baca */
function halamanPdf(hal, opsi) {
  var huruf = hal.huruf;
  var tampak = huruf.filter(function (c) { return !c.gaib && c.c !== ' '; }).length;
  var fotoPenuh = hal.citra.some(function (k) { return luasKotak(k) > 0.5 * hal.w * hal.h; });
  // Hasil pindaian: teks tak terlihat (lapisan OCR) dipakai bila ada; tanpa itu halaman perlu OCR.
  if (tampak < 12) {
    if (fotoPenuh && huruf.length < 40) return { pindai: true, pot: [], lain: [] };
    if (!huruf.length) return { pindai: hal.citra.length > 0 || hal.vek.length > 200, pot: [], lain: [] };
  } else huruf = huruf.filter(function (c) { return !c.gaib; });
  huruf = huruf.filter(function (c) { return !(c.art && (c.y < 0.11 * hal.h || c.y > 0.9 * hal.h)); });
  huruf = kotakGambarPdf(hal, huruf, opsi.kotak || (opsi.kotak = []));
  var pot = potonganPdf(huruf).filter(function (p) { return !opsi.ulang || !opsi.ulang(p, hal); });
  var didalam = function (k, x, y) { return x > k.x0 - 1 && x < k.x1 + 1 && y > k.y0 - 1 && y < k.y1 + 1; };
  // Kisi tanpa teks (kertas berpetak, bagan) bukan tabel, melainkan bagian gambar.
  var tabel = tabelPdf(hal).filter(function (t) {
    var ada = pot.some(function (p) { return didalam(t.k, (p.x0 + p.x1) / 2, p.y - 0.3 * p.s); });
    if (ada) t.garis.forEach(function (r) { r.asli.tabel = true; });
    return ada;
  });
  pot = rumusPdf(pot, hal.garisH, hal.vek);
  skripPdf(pot);

  // Sorotan (bidang berwarna di belakang teks) & garis bawah menjadi penanda format per huruf.
  hal.isi.forEach(function (k) {
    if (!warnaMenonjol(String(k.warna).replace('#', ''))) return;
    pot.forEach(function (p) {
      if (p.y < k.y0 || p.y - 0.4 * p.s > k.y1 || k.y1 - k.y0 > 3.2 * p.s || p.x1 < k.x0 || p.x0 > k.x1) return;
      p.h.forEach(function (c) { var t = (c.x0 + c.x1) / 2; if (t > k.x0 - 0.5 && t < k.x1 + 0.5) { c.m |= 2; k.sorot = true; } });
    });
  });
  hal.garisH.forEach(function (r) {
    if (r.pakai || r.tabel) return;
    pot.forEach(function (p) {
      var d = r.y - p.y;
      if (d < -0.02 * p.s || d > 0.32 * p.s || p.x1 < r.x0 || p.x0 > r.x1) return;
      p.h.forEach(function (c) { var t = (c.x0 + c.x1) / 2; if (t > r.x0 - 0.5 && t < r.x1 + 0.5) { c.m |= 4; r.bawah = true; } });
    });
  });

  var lain = daerahGambarPdf(hal, pot, tabel, opsi.latar);
  pot = pot.filter(function (p) { return !p.label && !(p.induk && p.induk.label); });
  tabel.forEach(function (t) {
    var isi = pot.filter(function (p) { return didalam(t.k, (p.x0 + p.x1) / 2, p.y - 0.3 * p.s); });
    var gbr = lain.filter(function (g) { return g.gambar && didalam(t.k, (g.k.x0 + g.k.x1) / 2, (g.k.y0 + g.k.y1) / 2); });
    if (!isi.length) return;
    t.rows = selTabelPdf(t, isi, gbr);
    // Bingkai satu lajur berisi banyak baris (kotak wacana, bingkai halaman) dibaca sebagai teks biasa.
    if (t.xs.length === 2 && t.rows.some(function (r) { return r.sel[0].length > 6; })) return;
    t.bergambar = gbr.length > 0;
    pot = pot.filter(function (p) { return isi.indexOf(p) < 0; });
    lain = lain.filter(function (g) { return gbr.indexOf(g) < 0; });
    lain.push({ tabel: t, x0: t.k.x0, x1: t.k.x1, k: t.k, jangkar: t.k.y0 });
  });
  return { pindai: false, pot: pot, lain: lain, foto: fotoPenuh };
}

/** Garis lengkung kecil yang berupa bulatan/oval → 'bulat', kotak bersudut tumpul → 'kotak', selain itu ''. */
function bentukKecilPdf(s, k) {
  var w = k.x1 - k.x0;
  var h = k.y1 - k.y0;
  if (w < 5 || h < 5 || w > 45 || h > 24 || s.ujung.length < 4) return '';
  var cx = (k.x0 + k.x1) / 2;
  var cy = (k.y0 + k.y1) / 2;
  if (s.lurus < 0.04 * (w + h)) return s.ujung.every(function (q) { return Math.abs(Math.sqrt(Math.pow((q[0] - cx) * 2 / w, 2) + Math.pow((q[1] - cy) * 2 / h, 2)) - 1) < 0.1; }) ? 'bulat' : '';
  return s.lurus > 0.5 * (w + h) && s.ujung.every(function (q) { return Math.min(q[0] - k.x0, k.x1 - q[0], q[1] - k.y0, k.y1 - q[1]) < 0.12 * Math.min(w, h); }) ? 'kotak' : '';
}
/**
 * Kotak centang dan bulatan pilihan yang digambar (bukan huruf) — cetakan Google Formulir, halaman web, formulir Word — diganti huruf
 * ☐ ☑ ○ ◉ (atau • untuk gambar kecil) di depan teksnya, sehingga terbaca sebagai penanda pilihan. → daftar huruf yang baru.
 *   ingat: kotak yang sudah dikenali di halaman-halaman sebelumnya (pilihan terakhir bisa sendirian di halaman berikutnya).
 */
function kotakGambarPdf(hal, huruf, ingat) {
  var calon = [];
  var ukuran = function (k) { return [k.x1 - k.x0, k.y1 - k.y0]; };
  var pas = function (w, h) { return h >= 5.5 && h <= 20 && w >= 5.5 && w >= 0.8 * h; };
  hal.vek.forEach(function (k) { var u = ukuran(k); if ((k.bentuk === 'bulat' || k.bentuk === 'kotak') && pas(u[0], u[1]) && u[0] <= (k.bentuk === 'bulat' ? 2.4 : 1.25) * u[1]) calon.push({ x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1, jenis: k.bentuk }); });
  hal.citra.forEach(function (k) { var u = ukuran(k); if (pas(u[0], u[1]) && u[0] <= 2.4 * u[1]) calon.push({ x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1, jenis: 'gambar' }); });
  var pendek = hal.garisH.filter(function (r) { var w = r.x1 - r.x0; return w >= 5.5 && w <= 21; });
  if (pendek.length <= 600) pendek.forEach(function (a) {
    var w = a.x1 - a.x0;
    pendek.forEach(function (b) {
      var h = b.y - a.y;
      if (h < 5 || h > 20 || Math.abs(h - w) > 0.25 * w + 1 || Math.abs(a.x0 - b.x0) > 1 || Math.abs(a.x1 - b.x1) > 1) return;
      var sisi = function (x) { return hal.garisV.some(function (v) { return Math.abs(v.x - x) <= 1.2 && v.y0 <= a.y + 1.5 && v.y1 >= b.y - 1.5 && v.y1 - v.y0 <= h + 4; }); };
      if (sisi(a.x0) && sisi(a.x1)) calon.push({ x0: a.x0, y0: a.y0, x1: a.x1, y1: b.y1, jenis: 'kotak' });
    });
  });
  if (!calon.length || calon.length > 1500) return huruf;

  var dalam = function (k, r) { return r.x0 >= k.x0 - 1 && r.x1 <= k.x1 + 1 && r.y0 >= k.y0 - 1 && r.y1 <= k.y1 + 1; };
  // Tepi luar, tepi dalam, dan isi putih sebuah kotak tercatat terpisah: cukup yang terluar.
  calon.sort(function (a, b) { return luasKotak(b) - luasKotak(a); });
  var unik = [];
  calon.forEach(function (k) { if (!unik.some(function (u) { return dalam(u, k); })) unik.push(k); });
  var bentuk = hal.vek.concat(hal.isi);
  unik = unik.filter(function (k) {
    var u = ukuran(k);
    // Garis yang menyentuhnya dari luar berarti bagian dari tabel, bagan, atau rangkaian.
    if (hal.garisH.concat(hal.garisV).some(function (r) { return r.x0 < k.x1 + 1 && r.x1 > k.x0 - 1 && r.y0 < k.y1 + 1 && r.y1 > k.y0 - 1 && !dalam(k, r); })) return false;
    if (hal.vek.some(function (r) { return r.x0 < k.x1 + 1 && r.x1 > k.x0 - 1 && r.y0 < k.y1 + 1 && r.y1 > k.y0 - 1 && !dalam(k, r) && !dalam(r, k); })) return false;
    var isi = huruf.filter(function (c) { var x = (c.x0 + c.x1) / 2; var y = c.y - 0.32 * c.s; return c.c !== ' ' && x > k.x0 && x < k.x1 && y > k.y0 && y < k.y1; });
    if (isi.length > 1 || (isi.length && !/^[✓✔√✗✘xXvV]$/.test(isi[0].c))) return false;
    k.tanda = isi[0] || null;
    k.isi = !!k.tanda || bentuk.some(function (r) { var v = ukuran(r); return dalam(k, r) && Math.max(v[0] / u[0], v[1] / u[1]) > 0.25 && (r.bentuk === 'miring' || Math.min(v[0] / u[0], v[1] / u[1]) < 0.8); });
    // Teks di kanannya pada baris yang sama; teks di kirinya untuk kisi "pernyataan  ○  ○".
    var tengah = (k.y0 + k.y1) / 2;
    huruf.forEach(function (c) {
      if (c.c === ' ' || c === k.tanda || Math.abs(c.y - 0.32 * c.s - tengah) > 0.55 * c.s || u[1] < 0.4 * c.s || u[1] > 2.2 * c.s) return;
      if (c.x0 >= k.x1 - 0.5) { if (!k.kanan || c.x0 < k.kanan.x0) k.kanan = c; } else if (c.x1 <= k.x0 + 0.5 && (!k.kiri || c.x1 > k.kiri.x1)) k.kiri = c;
    });
    if (k.kanan && k.kanan.x0 - k.x1 > Math.max(16, 2.2 * k.kanan.s)) k.jauh = true;
    // Ikon kecil di dalam kalimat ("Nama◉, …") bukan penanda pilihan.
    if (k.kanan && !k.jauh && (/^[,.;:)\]!?]/.test(k.kanan.c) || (k.kiri && k.x0 - k.kiri.x1 < 0.12 * k.kiri.s))) return false;
    return k.kanan || k.kiri;
  });
  var sama = function (a, b) { var u = ukuran(a); var v = ukuran(b); return a.jenis === b.jenis && Math.abs(u[0] - v[0]) <= 0.12 * u[0] + 0.5 && Math.abs(u[1] - v[1]) <= 0.12 * u[1] + 0.5; };
  var sebaris = function (a, b) { return Math.abs(a.y0 + a.y1 - b.y0 - b.y1) <= 5; };
  // Penanda pilihan selalu berteman: berderet ke bawah, atau sebaris ("☐ Benar  ☐ Salah").
  var pilihan = unik.filter(function (k) {
    return k.kanan && !k.jauh && (unik.some(function (o) { return o !== k && o.kanan && !o.jauh && sama(k, o) && (Math.abs(o.x0 - k.x0) <= 2 || sebaris(k, o)); }) || ingat.some(function (o) { return sama(k, o) && Math.abs(o.x0 - k.x0) <= 2; }));
  });
  // Kisi tanpa garis: tiap baris berisi teks lalu dua bulatan atau lebih yang lurus ke bawah.
  var kisi = unik.filter(function (k) {
    if (pilihan.indexOf(k) >= 0 || k.jenis === 'gambar') return false;
    var teman = unik.filter(function (o) { return o !== k && sama(k, o) && sebaris(k, o); });
    return k.kiri && (!k.kanan || k.jauh) && teman.length && unik.some(function (o) { return !sebaris(k, o) && sama(k, o) && Math.abs(o.x0 - k.x0) <= 2; });
  });
  var pakai = pilihan.concat(kisi);
  if (!pakai.length) return huruf;
  pakai.forEach(function (k) {
    if (k.jenis !== 'gambar' && ingat.length < 60) ingat.push(k);
    var acu = kisi.indexOf(k) >= 0 ? k.kiri : k.kanan;
    k.huruf = { c: k.jenis === 'gambar' ? '•' : k.jenis === 'bulat' ? (k.isi ? '◉' : '○') : k.isi ? '☑' : '☐', x0: k.x0, x1: k.x1, y: acu.y, s: acu.s, m: 0, gaib: false, art: false, bsr: 0, bawah: false };
  });
  ['vek', 'isi', 'garisH', 'garisV', 'citra'].forEach(function (n) { hal[n] = hal[n].filter(function (r) { return !pakai.some(function (k) { return dalam(k, r); }); }); });
  var out = [];
  huruf.forEach(function (c) {
    pakai.forEach(function (k) { if (kisi.indexOf(k) < 0 && k.kanan === c) out.push(k.huruf); });
    if (!pakai.some(function (k) { return k.tanda === c; })) out.push(c);
  });
  return out.concat(kisi.map(function (k) { return k.huruf; }));
}

/* ---------------------------------------------------------------- Dokumen → baris untuk uraiSoal() */
var RE_AWAL_BUTIR = /^(?:\(?\d{1,3}\s*[.)]|[*✓✔☑✅]\s?\(?[A-Ha-h]\s*[.)]|\(?[A-Ja-j]\s*[.)]|[-•–●▪◦*]\s|[☐□◻◽❏❑❒☑☒✅○◯◉⦿]\s*\S|\[\s*[xv√✓]?\s*\]|\(\s*[xv√✓]?\s*\)\s|(?:tandai|pilih)\s+satu\s+oval|centang\s+semua\s+yang|mark\s+only\s+one|check\s+all\s+that|\(?[ivx]{1,4}[.)]|(?:soal|pertanyaan|question)\s*(?:no\w*\.?\s*|ke\s*-?\s*|#\s*)?\d|no\.?\s*\d|kunci\b|jawaban\b|pembahasan\b|penjelasan\b|bagian\b|sub\s*tes\b|petunjuk\b|waktu\b|mata\s*pelajaran\b|[IVX]{1,4}\s*[.)])/i;
/** Baris yang diakhiri tempat menandai: "… ○ ○", "… ☐", "… (B/S)". */
var RE_UJUNG_TANDA = /(?:[☐☑○◉]|\(\s*(?:B\s*[\/|–-]\s*S|Benar\s*[\/|–-]\s*Salah)\s*\))\s*$/i;
function susunBarisPdf(halaman, buatGambar) {
  var out = [];
  var kata = {};
  var sBadan = {};
  var catatKata = function (t) { (t.toLowerCase().match(/[a-z]{3,}(?:-[a-z]{2,})?/g) || []).forEach(function (w) { kata[w] = (kata[w] || 0) + 1; }); };
  halaman.forEach(function (H) {
    H.butir.forEach(function (b) {
      if (b.tabel) b.tabel.rows.forEach(function (r) { r.sel.forEach(function (sel) { sel.forEach(function (l) { if (l.h) catatKata(teksDariHuruf(l.h).t); }); }); });
      if (!b.h) return;
      var r = teksDariHuruf(b.h);
      b.isi = r;
      catatKata(r.t);
      var s = Math.round(b.s * 2) / 2;
      sBadan[s] = (sBadan[s] || 0) + r.t.length;
    });
  });
  var badan = +Object.keys(sBadan).sort(function (a, b) { return sBadan[b] - sBadan[a]; })[0] || 11;
  // Jarak antarbaris yang lazim pada dokumen ini (satuan: ukuran huruf); dokumen berspasi ganda tetap menyatu.
  var jarak = [];
  halaman.forEach(function (H) {
    var a = null;
    H.butir.forEach(function (b) {
      if (b.h && a && a.kolX0 === b.kolX0 && b.y > a.y) jarak.push(celahBaris(a, b));
      a = b.h ? b : null;
    });
  });
  jarak.sort(function (p, q) { return p - q; });
  var lazim = Math.max(1.05, Math.min(2.6, jarak.length ? jarak[Math.floor(jarak.length * 0.3)] : 1.2));
  var sBesar = 0;
  if (halaman[0]) halaman[0].butir.slice(0, 8).forEach(function (b) { if (b.h) sBesar = Math.max(sBesar, b.s); });
  var par = null;
  var tunda = [];
  var tutup = function () {
    if (par) keluarkanParagraf(par, out, buatGambar);
    par = null;
    tunda.forEach(function (b) { out.push(barisImpor('⟦G' + buatGambar(b.hal, b.k, '') + '⟧', { apung: true, asal: [asalPdf(b)] })); });
    tunda = [];
  };
  halaman.forEach(function (H, nh) {
    var akhir = null;
    H.butir.forEach(function (b) {
      b.hal = H.no;
      if (b.tabel) { tutup(); tabelKeBaris(b, out, buatGambar); akhir = null; return; }
      // Gambar di samping paragraf ditaruh setelah paragraf itu selesai.
      if (!b.h && b.apung && par) { tunda.push(b); return; }
      if (!b.h) { tutup(); out.push(barisImpor('⟦G' + buatGambar(H.no, b.k, '') + '⟧', { asal: [asalPdf(b)] })); akhir = null; return; }
      var t = b.isi.t.trim();
      if (!t) return;
      // "… Pilih tiga" lalu "jawaban yang benar!", atau "… untuk" lalu "soal nomor 8–9!": sambungan kalimat, bukan label.
      var awalButir = RE_AWAL_BUTIR.test(t) && !(/^[a-z]{2,}\b/.test(t) && !/^[a-z]+(?:\s+[a-z]+)?\s*[:=]|^(?:soal|no\w*)\.?\s*(?:no\w*\.?\s*)?\d+\s*[.):]/.test(t));
      var pemisah = akhir && akhir.kolX0 === b.kolX0 && celahBaris(akhir, b) > Math.max(1.9, 1.7 * lazim);
      var sambung = false;
      if (par && !awalButir) {
        var a = par.baris[par.baris.length - 1];
        var beda = a.hal !== b.hal || a.kolX0 !== b.kolX0;
        var kataAwal = lebarKataAwal(b);
        // Baris sebelumnya penuh sampai tepi kanan → baris ini lanjutan kalimat yang sama.
        var tepi = tepiKananKolom(H, halaman[nh - 1], a);
        var penuh = a.x1 + kataAwal + 0.25 * a.s >= tepi - 0.6 * a.s;
        // Hampir penuh dan disambung huruf kecil: tetap kalimat yang sama (kata yang tidak boleh dipisah turun bersama).
        if (!penuh && !beda && /^[a-z]/.test(t) && !/[.!?:;…]$/.test(a.isi.t.trim())) penuh = a.x1 - a.kolX0 >= 0.8 * (tepi - a.kolX0);
        var gayaSama = Math.abs(a.s - b.s) < 0.12 * a.s && par.tebal === tebalSemua(b.isi);
        var tengah = Math.abs((b.x0 + b.x1) / 2 - (b.kolX0 + b.kolX1) / 2) < 4 && b.x0 > a.x0 + 30;
        // "4) … sitoplasma" lalu "Ciri-ciri …" di kiri teks butirnya: paragraf baru, bukan sambungan butir 4.
        var keluar = !beda && par.gantung !== null && b.x0 < par.gantung - 3 && par.baris.length === 1 && /^[A-Z]/.test(t) && !/[,\-–]$/.test(a.isi.t.trim());
        if (par.judul && gayaSama && tebalSemua(b.isi) && !RE_LEMBAGA.test(t) && !pemisah && Math.abs((a.x0 + a.x1) - (b.x0 + b.x1)) < 8 && a.isi.t.length + t.length < 110) { par.baris.push(b); akhir = b; return; }
        sambung = penuh && gayaSama && !tengah && !pemisah && !keluar && !/^(?:[A-Z][a-z]+\s*){1,3}:/.test(t) && (beda || celahBaris(a, b) < Math.max(1.75, 1.45 * lazim));
        if (beda && sambung && !/^[a-z0-9(“"'‘,–-]/.test(t) && /[.!?:]$/.test(a.isi.t.trim())) sambung = false;
        // "… turun kembali ke bumi" lalu "Isilah titik-titik berikut ini!" atau "ISIAN SINGKAT": bagian baru, bukan sambungan kalimatnya.
        if (sambung && /^[A-Z]/.test(t) && (RE_INSTRUKSI.test(t) ? !/[.,;:?!…\-–(]$/.test(a.isi.t.trim()) :
          (namaBentukSoal(t) || labelDariNama(t)) && !/(?:[,;:\-–(]|\b(?:dan|atau|soal|bentuk|jenis|tipe|berupa))$/i.test(a.isi.t.trim()))) sambung = false;
        // Baris "pernyataan  ○  ○" dan judul kolomnya berdiri sendiri.
        if (sambung && (RE_UJUNG_TANDA.test(t) || RE_UJUNG_TANDA.test(a.isi.t) || kepalaBs(t) || kepalaBs(a.isi.t.trim()))) sambung = false;
      }
      if (sambung) par.baris.push(b);
      else {
        tutup();
        if (pemisah) out.push(barisImpor(''));
        var tebal = tebalSemua(b.isi);
        var besar = b.s > 1.07 * badan;
        var tj = t.replace(/\s+/g, ' ');
        var judul = nh === 0 && b.s >= 1.18 * badan && (b.s >= sBesar - 0.4 || tampakJudulSoal(tj)) && !RE_LEMBAGA.test(tj) && !out.some(function (l) { return l.judul; }) && tj.length <= 120 && !awalButir;
        var kepala = !judul && !awalButir && tj.length <= 80 && (besar || (tebal && semuaKapital(tj))) && (tebal || b.s > 1.15 * badan) && !/[.…]{2,}|[?!,;]$/.test(tj);
        var ma = awalButir && /^\s*\(?(?:\d{1,3}|[A-Za-z])\s*[.)]\s*/.exec(b.isi.t);
        par = { baris: [b], tebal: tebal, judul: judul, h: kepala ? 1 : 0, gantung: ma ? b.isi.xs[Math.min(ma[0].length, b.isi.xs.length - 1)] : null };
      }
      akhir = b;
    });
  });
  tutup();
  return { baris: out, kata: kata };

  /** Jarak dua baris dalam satuan ukuran huruf; pecahan/akar yang tinggi tidak dihitung sebagai jarak. */
  function celahBaris(a, b) { return (Math.max(0, b.k.y0 - a.k.y1)) / Math.max(a.s, b.s) + 0.94; }
  function tebalSemua(isi) { return (tandaFormatImpor(isi.t, isi.mk) & 1) > 0; }
  /** Lebar kata pertama; "adalah ...." dihitung satu kata karena titik-titiknya biasanya ikut turun. */
  function lebarKataAwal(b) {
    var teks = b.h.map(function (c) { return c.c; }).join('');
    var m = /^\s*[^\s]+(?:\s+[.…_]+\s*$)?/.exec(teks);
    var n = m ? m[0].length : 0;
    for (var i = 0, w = 0; i < b.h.length && n > 0; i++) { n -= b.h[i].c.length; w = b.h[i].x1 - b.h[0].x0; }
    return w || 0;
  }
  function tepiKananKolom(H, Hs, a) {
    var kunci = Math.round(a.kolX0) + ':' + Math.round(a.kolX1);
    var cari = function (X) {
      if (!X) return 0;
      if (!X.tepi) X.tepi = {};
      if (X.tepi[kunci] === undefined) {
        var isi = X.butir.filter(function (b) { return b.h && Math.abs(b.kolX0 - a.kolX0) < 2 && Math.abs(b.kolX1 - a.kolX1) < 2; });
        var x = isi.map(function (b) { return b.x1; }).sort(function (p, q) { return q - p; });
        var tepi = x.length ? x[Math.min(x.length - 1, x.length > 12 ? 1 : 0)] : 0;
        // Bila tak satu baris pun jelas terlipat (disambung huruf kecil), baris terpanjang belum tentu sampai tepi: marjin kanan ditaksir dari marjin kiri.
        var terlipat = isi.some(function (b, i) { return i && /^\s*[a-z]{2}/.test(b.isi.t) && !/[.!?:;…]\s*$/.test(isi[i - 1].isi.t) && isi[i - 1].x1 - a.kolX0 >= 0.8 * (tepi - a.kolX0); });
        if (tepi && X.w && !terlipat && !X.butir.some(function (b) { return b.h && b.kolX0 > a.kolX1 - 2; })) tepi = Math.max(tepi, X.w - isi.reduce(function (m, b) { return Math.min(m, b.x0); }, X.w));
        X.tepi[kunci] = tepi;
      }
      return X.tepi[kunci];
    };
    return Math.max(cari(a.hal === H.no ? H : Hs), 0) || a.kolX1;
  }
  function keluarkanParagraf(p, out, buat) {
    var h = [];
    p.baris.forEach(function (b, i) {
      if (i) {
        var akhirH = h[h.length - 1];
        var hub = ' ';
        if (akhirH && akhirH.c === '-' && h.length > 1) hub = sambunganHubung(h, b.h);
        if (hub === null) h.pop();
        else if (hub) h.push({ c: ' ', x0: akhirH.x1, x1: akhirH.x1, m: akhirH.m & 1, va: '' });
      }
      b.h.forEach(function (c) { h.push(Object.assign({ b: b }, c)); });
    });
    var asal = p.baris.map(asalPdf);
    var info = { h: p.h, judul: p.judul, asal: asal };
    var r = teksDariHuruf(pasangGambar(h, function (c) { return c.b.hal; }, buat));
    out.push(Object.assign(barisImpor(r.t, { mk: r.mk }), info));
  }
  /** Kata terpenggal di ujung baris: null = buang tanda hubung, '' = biarkan "anak-anak". */
  function sambunganHubung(h, lanjut) {
    var kiri = '';
    for (var i = h.length - 2; i >= 0 && /[A-Za-z]/.test(h[i].c); i--) kiri = h[i].c + kiri;
    var kanan = '';
    for (var j = 0; j < lanjut.length && /[A-Za-z]/.test(lanjut[j].c); j++) kanan += lanjut[j].c;
    if (!kiri) return ' ';
    if (!kanan || !/^[a-z]/.test(kanan)) return '';
    var a = kiri.toLowerCase();
    var b = kanan.toLowerCase();
    if (kata[a + '-' + b] || a === b || a.slice(0, 3) === b.slice(0, 3) || /^(non|anti|pra|pasca|semi|multi|sub|pro|ultra|super|se|ke)$/.test(a)) return '';
    return kata[a + b] || !kata[a] ? null : '';
  }
  function pasangGambar(h, hal, buat) {
    h.forEach(function (c) { if (c.g) c.c = '⟦G' + buat(hal(c), c.g.k, c.alt || '') + '⟧'; });
    return h;
  }
  function tabelKeBaris(b, out, buat) {
    var asal = [asalPdf(b)];
    var teksSel = function (sel) { return sel.map(function (l) { return l.h ? teksDariHuruf(l.h).t : ''; }).join(' ').replace(/\s+/g, ' ').trim(); };
    var teks = b.tabel.rows.map(function (r) { return r.sel.map(teksSel); });
    var gabung = b.tabel.rows.some(function (r) { return r.gabung; });
    var berumus = b.tabel.rows.some(function (r) { return r.sel.some(function (sel) { return sel.some(function (l) { return l.h && l.h.some(function (c) { return c.g; }); }); }); });
    var tataLetak = tabelSoalImpor(teks, out.slice(-6).map(function (l) { return l.t; }).join('\n'));
    // Tabel data bergambar/bersel gabungan ditampilkan persis seperti aslinya.
    if (!tataLetak && (b.tabel.bergambar || berumus || (gabung && teks.length > 1) || teks[0].length > 9)) {
      out.push(barisImpor('⟦G' + buat(b.hal, { x0: b.k.x0 - 2, y0: b.k.y0 - 2, x1: b.k.x1 + 2, y1: b.k.y1 + 2 }, '') + '⟧', { asal: asal }));
      return;
    }
    if (!tataLetak) { tabelDataImpor(teks).forEach(function (t) { out.push(barisImpor(t, { asal: asal })); }); return; }
    susunTabelImpor(b.tabel.rows.map(function (r) {
      return r.sel.map(function (sel, c) {
        return gabungBarisSel(sel, b.tabel.xs[c + 1]).map(function (l) {
          if (!l.h) return barisImpor('⟦G' + buat(b.hal, l.k, '') + '⟧', { asal: asal });
          var x = teksDariHuruf(pasangGambar(l.h, function () { return b.hal; }, buat));
          return barisImpor(x.t.trim(), { mk: x.mk.slice(x.t.length - x.t.replace(/^\s+/, '').length), asal: asal });
        });
      });
    }), out);
  }
  function gabungBarisSel(sel, kanan) {
    // Teks terbungkus di dalam sel disatukan; pilihan/nomor/gambar tetap di baris sendiri.
    var out = [];
    sel.forEach(function (l, i) {
      if (!l.h) { out.push(l); return; }
      var a = out[out.length - 1];
      var t = teksDariHuruf(l.h).t.trim();
      if (!a || !a.h || RE_AWAL_BUTIR.test(t)) { out.push({ h: l.h.slice() }); return; }
      // "mitokondr" + "ia": kata dipenggal paksa karena memenuhi sel, bukan dua kata.
      var ta = teksDariHuruf(sel[i - 1].h).t.trim();
      var penggal = /^[A-Za-z]{4,}$/.test(ta) && /^[a-z]/.test(t) && sel[i - 1].x1 > kanan - 1.15 * l.s - 1 && kata[ta.toLowerCase()] === 1;
      a.h = a.h.concat(penggal ? [] : [{ c: ' ', x0: 0, x1: 0, m: 0, va: '' }], l.h);
    });
    return out;
  }
}
function asalPdf(b) {
  var k = b.k;
  return { hal: b.hal, x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 };
}

/** Kop/kaki halaman & logo/cap air: teks atau gambar yang berulang di posisi yang sama pada beberapa halaman. */
function polaUlangPdf(halaman) {
  var teks = {};
  var gbr = [];
  halaman.forEach(function (H) {
    var ada = {};
    potonganPdf(H.huruf).forEach(function (p) {
      if (p.y > 0.12 * H.h && p.y < 0.9 * H.h) return;
      var k = kunciUlang(p, H);
      if (!ada[k]) { ada[k] = true; teks[k] = (teks[k] || 0) + 1; }
    });
    var kena = [];
    H.citra.concat(H.vek).forEach(function (c) {
      var s = null;
      gbr.some(function (x) { if (Math.abs(x.x0 - c.x0) < 3 && Math.abs(x.y0 - c.y0) < 3 && Math.abs(x.x1 - c.x1) < 3 && Math.abs(x.y1 - c.y1) < 3) { s = x; return true; } return false; });
      if (!s) { s = { x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, n: 0 }; if (gbr.length < 4000) gbr.push(s); }
      if (kena.indexOf(s) < 0) { kena.push(s); s.n++; }
    });
  });
  function kunciUlang(p, H) { return Math.round(p.y / 4) + '|' + (p.y > H.h / 2) + '|' + teksPotongan(p).replace(/\d+/g, '#').toLowerCase(); }
  var perlu = Math.max(2, Math.ceil(halaman.length * 0.4));
  return {
    ulang: function (p, H) {
      if (p.y > 0.12 * H.h && p.y < 0.9 * H.h) return false;
      var n = teks[kunciUlang(p, H)] || 0;
      if (n >= perlu) return true;
      return (p.y > 0.93 * H.h || p.y < 0.06 * H.h) && /^(?:-?\s*\d{1,3}\s*-?|(?:halaman|hal\.?|page)\s*\d.*|\d{1,3}\s*(?:\/|dari|of|\|)\s*\d{1,3})$/i.test(teksPotongan(p).trim());
    },
    latar: function (c) { return gbr.some(function (x) { return x.n >= perlu && Math.abs(x.x0 - c.x0) < 3 && Math.abs(x.y0 - c.y0) < 3 && Math.abs(x.x1 - c.x1) < 3 && Math.abs(x.y1 - c.y1) < 3; }); },
  };
}

/* ---------------------------------------------------------------- Pintu masuk */
/**
 * Baca PDF → {baris, gambar, sumber: 'pdf', tataLetak: true, halaman, pindai: [nomor halaman], kanvas(no), potong(asal)}.
 * pindai berisi halaman yang hanya berupa foto (perlu OCR). kanvas() = gambar satu halaman; potong() = bagian halaman menjadi file PNG.
 */
function bacaPdf(buf, kabar) {
  kabar = kabar || function () {};
  kabar('Membuka PDF…');
  return bukaPdf(buf).then(function (x) { return bacaDokumenPdf(x.lib, x.dok, kabar); }).catch(function (e) { throw galatPdf(e); });
}
/**
 * Galat pembaca PDF → pesan untuk pengguna. Yang bukan salah filenya (fungsi yang belum ada di peramban, pekerja gagal
 * dimuat, dsb.) diberi kode 'PDFJS' agar pembacaannya dialihkan ke Google Drive.
 */
function galatPdf(e) {
  if (e && e.kode) return e;
  var nama = (e && e.name) || '';
  if (nama === 'PasswordException') return galatImpor('PDF ini dikunci dengan kata sandi. Buka dulu kuncinya (mis. cetak ulang sebagai PDF), lalu unggah lagi.', 'SANDI');
  if (nama === 'InvalidPDFException') return galatImpor('PDF tidak dapat dibuka: file rusak atau bukan PDF.', 'PDF');
  if (window.console && console.warn) console.warn('Pembaca PDF gagal:', e);
  return galatImpor('PDF tidak dapat dibaca di browser ini. Perbarui browser Anda (Chrome/Safari terbaru), atau buka LMS dari perangkat lain.', 'PDFJS');
}
/** Buka PDF tanpa mengurai isinya → {lib, dok}. */
function bukaPdf(buf) {
  return muatPdfJs().then(function (lib) {
    var dasar = dasarPdfJs();
    return lib.getDocument({ data: new Uint8Array(buf), fontExtraProperties: true, wasmUrl: dasar + 'wasm/', standardFontDataUrl: dasar + 'fonts/', useSystemFonts: true, verbosity: 0 }).promise.then(function (dok) {
      return { lib: lib, dok: dok };
    });
  }).catch(function (e) { throw galatPdf(e); });
}
function bacaDokumenPdf(lib, dok, kabar) {
  var mentah = [];
  var n = dok.numPages;
  var satu = function (no) {
    if (no > n) return Promise.resolve();
    kabar('Membaca PDF halaman ' + no + ' dari ' + n + '…');
    return dok.getPage(no).then(function (page) {
      return page.getOperatorList({ annotationMode: 0 }).then(function (ol) {
        var font = function (id) { try { return page.commonObjs.get(id); } catch (e) { return null; } };
        var hal = isiHalamanPdf(lib.OPS, ol, font, page.getViewport({ scale: 1 }));
        var tegak = hal.huruf.length;
        var putar = Object.keys(hal.putar).sort(function (a, b) { return hal.putar[b] - hal.putar[a]; })[0];
        var rotasi = 0;
        if (putar && hal.putar[putar] > 40 && hal.putar[putar] > 2 * tegak) {
          rotasi = +putar;
          hal = isiHalamanPdf(lib.OPS, ol, font, page.getViewport({ scale: 1, rotation: (page.rotate + rotasi) % 360 }));
        }
        hal.no = no;
        hal.rotasi = (page.rotate + rotasi) % 360;
        mentah.push(hal);
        page.cleanup();
        return satu(no + 1);
      });
    });
  };
  return satu(1).then(function () { return hasilPdf(dok, mentah); });
}
function hasilPdf(dok, mentah) {
  var pola = polaUlangPdf(mentah);
  var pindai = [];
  var asing = 0;
  var jumlah = 0;
  var halaman = mentah.map(function (hal) {
    var r = halamanPdf(hal, pola);
    r.no = hal.no;
    r.w = hal.w;
    if (r.pindai) pindai.push(hal.no);
    asing += hal.asing;
    jumlah += hal.huruf.length;
    return r;
  });
  urutkanHalamanPdf(halaman, mentah);
  var rotasi = {};
  mentah.forEach(function (h) { rotasi[h.no] = h.rotasi; });
  var kanvas = kanvasHalamanPdf(dok, rotasi);
  var potong = pemotongHalaman(kanvas);
  var gambar = [];
  var buat = function (no, k, teks) {
    var id = gambar.length;
    gambar.push({
      nama: 'hal' + no + '-gambar' + (id + 1) + '.png', eks: 'png', didukung: true, rumus: false, teks: teks || '', asal: { hal: no, x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 },
      lebar: Math.round((k.x1 - k.x0 + 2 * TEPI_POTONG) * 96 / 72),
      ambil: function () { return potong([{ hal: no, x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 }], this.nama, TEPI_POTONG); },
    });
    return id;
  };
  var r = susunBarisPdf(halaman, buat);
  // Teks yang hurufnya tidak punya padanan (font tanpa peta karakter) hanya bisa dibaca lewat OCR.
  var rusak = jumlah > 60 && asing > 0.2 * jumlah;
  return { baris: r.baris, gambar: gambar, sumber: 'pdf', tataLetak: true, halaman: mentah.length, pindai: rusak ? mentah.map(function (h) { return h.no; }) : pindai, kanvas: kanvas, potong: potong };
}
/** Tentukan urutan baca tiap halaman; celah kolom halaman tetangga dipakai untuk halaman yang isinya sedikit. */
function urutkanHalamanPdf(halaman, mentah) {
  var tepi = {};
  halaman.forEach(function (H, i) {
    var t = tepi[Math.round(mentah[i].w)] || (tepi[Math.round(mentah[i].w)] = { x0: 1e9, x1: -1e9 });
    H.tepi = t;
    H.pot.concat(H.lain).forEach(function (b) { t.x0 = Math.min(t.x0, b.x0); t.x1 = Math.max(t.x1, b.x1); });
  });
  var baca = function (H, petunjuk) { return urutBacaPdf(H.pot, H.lain, H.tepi.x0 - 1, H.tepi.x1 + 1, 0, petunjuk); };
  halaman.forEach(function (H) { H.butir = baca(H, null); });
  halaman.forEach(function (H, i) {
    if (H.butir.celah || !H.pot.length) return;
    var dekat = null;
    halaman.forEach(function (T, j) { if (T.butir.celah && T.tepi === H.tepi && (!dekat || Math.abs(j - i) < dekat.jarak)) dekat = { celah: T.butir.celah, jarak: Math.abs(j - i) }; });
    if (dekat) H.baru = baca(H, dekat.celah);
  });
  halaman.forEach(function (H) { if (H.baru) H.butir = H.baru; });
}
/** Ruang kosong di sekeliling potongan gambar (titik/pt); sempit agar huruf di sebelahnya tidak ikut terpotong. */
var TEPI_POTONG = 1.2;
/** Penggambar halaman PDF: kanvas(no) → Promise<{c: canvas, skala: piksel per titik}>. Tiga halaman terakhir disimpan agar cepat. */
function kanvasHalamanPdf(dok, rotasi) {
  var simpanan = [];
  return function (no) {
    for (var i = 0; i < simpanan.length; i++) if (simpanan[i].no === no) return simpanan[i].janji;
    var janji = dok.getPage(no).then(function (page) {
      var vp1 = page.getViewport({ scale: 1, rotation: rotasi[no] });
      var skala = Math.min(3, 2600 / Math.max(vp1.width, vp1.height));
      var vp = page.getViewport({ scale: skala, rotation: rotasi[no] });
      var c = document.createElement('canvas');
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      return page.render({ canvas: c, viewport: vp, background: '#ffffff', annotationMode: 0 }).promise.then(function () { return { c: c, skala: skala }; });
    });
    simpanan.push({ no: no, janji: janji });
    if (simpanan.length > 3) simpanan.shift();
    return janji;
  };
}
/** Pemotong halaman: potong([{hal, x0, y0, x1, y1}, …], nama, tepi = 3) → Promise<File PNG>. kanvasHalaman = kanvas(no) milik PDF/foto. */
function pemotongHalaman(kanvasHalaman) {
  var antre = Promise.resolve();
  return function (asal, nama, tepi) {
    if (tepi === undefined) tepi = 3;
    var kerja = antre.then(function () {
      var urut = [];
      asal.forEach(function (a) {
        var u = urut[urut.length - 1];
        if (u && u.hal === a.hal && a.y0 > u.y0 - 4 && a.x0 < u.x1 && a.x1 > u.x0) { var g = gabungKotak(u, a); u.x0 = g.x0; u.y0 = g.y0; u.x1 = g.x1; u.y1 = g.y1; } else urut.push({ hal: a.hal, x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 });
      });
      var bagian = [];
      return urut.reduce(function (p, a) {
        return p.then(function () { return kanvasHalaman(a.hal); }).then(function (h) {
          var x = Math.max(0, Math.floor((a.x0 - tepi) * h.skala));
          var y = Math.max(0, Math.floor((a.y0 - tepi) * h.skala));
          var w = Math.min(h.c.width - x, Math.ceil((a.x1 - a.x0 + 2 * tepi) * h.skala));
          var t = Math.min(h.c.height - y, Math.ceil((a.y1 - a.y0 + 2 * tepi) * h.skala));
          var k = document.createElement('canvas');
          k.width = Math.max(1, w);
          k.height = Math.max(1, t);
          k.getContext('2d').drawImage(h.c, x, y, k.width, k.height, 0, 0, k.width, k.height);
          bagian.push(k);
        });
      }, Promise.resolve()).then(function () {
        var c = bagian[0];
        if (bagian.length > 1) {
          c = document.createElement('canvas');
          c.width = Math.max.apply(null, bagian.map(function (k) { return k.width; }));
          c.height = bagian.reduce(function (s, k) { return s + k.height; }, 0);
          var g = c.getContext('2d');
          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, c.width, c.height);
          var y = 0;
          bagian.forEach(function (k) { g.drawImage(k, 0, y); y += k.height; });
        }
        return new Promise(function (ok, gagal) { c.toBlob(function (b) { if (b) ok(new File([b], nama || 'potongan.png', { type: 'image/png' })); else gagal(galatImpor('Gambar tidak dapat dipotong dari PDF.')); }, 'image/png'); });
      });
    });
    antre = kerja.catch(nolImpor);
    return kerja;
  };
}
