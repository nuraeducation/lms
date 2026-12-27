/* ==========================================================================
 * PEMBACA WORD LAMA (.doc) & RUMUS EQUATION EDITOR / MATHTYPE
 * File .doc (Word 97–2003) dibaca langsung di peramban: isinya disusun ulang menjadi dokumen .docx di memori
 * lalu dibaca bacaDocxZip(), sehingga nomor otomatis, tabel, format kunci, dan gambar diperlakukan sama.
 * Rumus Equation Editor 3.0 / MathType (di .doc maupun .docx) diubah menjadi LaTeX $…$.
 * ========================================================================== */

/* ---------------------------------------------------------------- Wadah OLE2 (Compound File) */
/** Buka wadah OLE2 → {jalur (huruf kecil): {nama, ukuran, baca()}}, atau null bila bukan wadah OLE2. */
function bukaOle(buf) {
  var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 1024 || dv.getUint32(0, true) !== 0xE011CFD0 || dv.getUint32(4, true) !== 0xE11AB1A1) return null;
  var BATAS = 0xFFFFFFFA;
  var ss = 1 << dv.getUint16(0x1E, true);
  var ms = 1 << dv.getUint16(0x20, true);
  if (ss < 128 || ss > 65536 || ms > ss) return null;
  var u32 = function (o) { return o >= 0 && o + 4 <= u8.length ? dv.getUint32(o, true) : 0xFFFFFFFF; };
  var letak = function (n) { return (n + 1) * ss; };
  var per = ss / 4;
  var jumlah = Math.ceil(u8.length / ss);
  var tabel = [];
  var i;
  for (i = 0; i < 109; i++) { var f = u32(0x4C + 4 * i); if (f < BATAS) tabel.push(f); }
  for (var d = u32(0x44), k = 0; d < BATAS && k < jumlah; k++) {
    for (i = 0; i < per - 1; i++) { var g = u32(letak(d) + 4 * i); if (g < BATAS) tabel.push(g); }
    d = u32(letak(d) + ss - 4);
  }
  var lanjut = function (n) { var t = tabel[Math.floor(n / per)]; return t === undefined ? 0xFFFFFFFF : u32(letak(t) + 4 * (n % per)); };
  /** Isi rantai sektor; ukuran < 0 berarti sampai rantai habis. */
  var rantai = function (n, ukuran) {
    var bagian = [];
    var total = 0;
    for (var k = 0; n < BATAS && k < jumlah && (ukuran < 0 || total < ukuran); k++) {
      var b = u8.subarray(letak(n), ukuran < 0 ? letak(n) + ss : Math.min(letak(n) + ss, letak(n) + ukuran - total));
      if (!b.length) break;
      bagian.push(b);
      total += b.length;
      n = lanjut(n);
    }
    return gabungByte(bagian, total);
  };
  var dir = rantai(u32(0x30), -1);
  var dd = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  var n = Math.floor(dir.length / 128);
  if (!n) return null;
  var ambang = u32(0x38);
  var aliranMini = null;
  var fatMini = null;
  var bacaMini = function (awal, ukuran) {
    if (!aliranMini) {
      aliranMini = rantai(dd.getUint32(0x74, true), dd.getUint32(0x78, true));
      var fm = rantai(u32(0x3C), -1);
      fatMini = new DataView(fm.buffer, fm.byteOffset, fm.byteLength);
    }
    var bagian = [];
    var total = 0;
    for (var s = awal, k = 0; s < BATAS && total < ukuran && k <= ukuran / ms + 1; k++) {
      var b = aliranMini.subarray(s * ms, Math.min((s + 1) * ms, s * ms + ukuran - total));
      if (!b.length) break;
      bagian.push(b);
      total += b.length;
      s = 4 * s + 4 <= fatMini.byteLength ? fatMini.getUint32(4 * s, true) : 0xFFFFFFFF;
    }
    return gabungByte(bagian, total);
  };
  var isi = {};
  var pernah = {};
  var telusuri = function (id, awalan) {
    var antre = [id];
    while (antre.length) {
      id = antre.pop();
      if (id >= n || pernah[id]) continue;
      pernah[id] = true;
      var o = id * 128;
      antre.push(dd.getUint32(o + 0x44, true), dd.getUint32(o + 0x48, true));
      var pj = Math.min(64, dd.getUint16(o + 0x40, true));
      var nama = '';
      for (var j = 0; j + 2 < pj; j += 2) nama += String.fromCharCode(dd.getUint16(o + j, true));
      var tipe = dir[o + 0x42];
      var jalur = awalan + nama.toLowerCase();
      if (tipe === 1) telusuri(dd.getUint32(o + 0x4C, true), jalur + '/');
      else if (tipe === 2) isi[jalur] = entriOle(nama, dd.getUint32(o + 0x74, true), dd.getUint32(o + 0x78, true));
    }
  };
  var entriOle = function (nama, awal, ukuran) {
    return { nama: nama, ukuran: ukuran, baca: function () { return ukuran < ambang ? bacaMini(awal, ukuran) : rantai(awal, ukuran); } };
  };
  telusuri(dd.getUint32(0x4C, true), '');
  return isi;
}
function gabungByte(bagian, total) {
  if (bagian.length === 1) return bagian[0];
  var out = new Uint8Array(total);
  var p = 0;
  bagian.forEach(function (b) { out.set(b, p); p += b.length; });
  return out;
}

/* ---------------------------------------------------------------- Rumus: MTEF (Equation Editor 3.0, MathType) → LaTeX */
var FONT_MT_EXTRA = { 0x3A: '∼', 0x3B: '≃', 0x3C: '◁', 0x3D: '≪', 0x3E: '▷', 0x3F: '≫', 0x40: '≜', 0x41: '≙', 0x42: '≐', 0x43: '∐', 0x47: '⌐', 0x49: '⋂', 0x4B: '…', 0x4C: '⋯', 0x4D: '⋮', 0x4E: '⋰', 0x4F: '⋱', 0x50: '∥', 0x51: '∵', 0x52: '∡', 0x53: '∢', 0x55: '⋃', 0x56: '△', 0x57: '□', 0x61: '↦', 0x68: 'ℏ', 0x6C: 'ℓ', 0x6D: '∓', 0x6F: '∘' };
/** Data MTEF sebuah objek rumus di wadah OLE (di folder awalan), null bila bukan rumus. */
function mtefDariOle(ole, awalan) {
  var e = ole[awalan + 'equation native'];
  if (e) { var u = e.baca(); return u.subarray(u[0] | (u[1] << 8)); }
  e = ole[awalan + '\u0001ole10native']; // Equation Editor 2.x
  if (!e) return null;
  var n = e.baca();
  return n[4] >= 2 && n[4] <= 5 && n[5] <= 1 && n[6] <= 1 ? n.subarray(4) : null;
}
/** Objek rumus OLE (embeddings/oleObject1.bin di .docx), atau data MTEF mentah → teks atau $LaTeX$, '' bila tidak terbaca. */
function latexObjekOle(u8) {
  try {
    var ole = bukaOle(u8);
    var m = ole ? mtefDariOle(ole, '') : u8;
    return m ? latexMtef(m) : '';
  } catch (e) { return ''; }
}

function latexMtef(u8) {
  var p = 0;
  var b = function () { if (p >= u8.length) throw galatImpor('Rumus terpotong.', 'MTEF'); return u8[p++]; };
  var w = function () { var x = b(); return x | (b() << 8); };
  var sz = function () { var s = ''; for (var c = b(); c; c = b()) s += String.fromCharCode(c); return s; };
  var uint = function () { var x = b(); return x === 255 ? w() : x; };
  var v = b();
  if (v < 2 || v > 5) return '';
  p += 4;
  var v5 = v === 5;
  if (v5) { sz(); b(); }
  var geser = function () { if (b() === 128 && u8[p] === 128) { p += 5; } else p++; };
  var lewati = function (n) { p += n; };
  var penggaris = function () { if (u8[p] === 7) p++; lewati(3 * b()); };
  var dimensi = function () {
    var n = b();
    var tinggi = true;
    while (n > 0) {
      var nib = tinggi ? b() >> 4 : u8[p - 1] & 15;
      tinggi = !tinggi;
      if (nib === 15) n--;
    }
  };
  var fontNama = {};
  var fontKe = 0;

  /** Baca daftar objek sampai END. */
  var daftar = function (dalam) {
    if (dalam > 60) throw galatImpor('Rumus terlalu rumit.', 'MTEF');
    var out = [];
    while (p < u8.length) {
      var x = rekam(dalam);
      if (x === 0) return out;
      if (x) out.push(x);
    }
    return out;
  };
  /** Hiasan huruf (topi, panah, aksen). Pada MTEF 3 tiap hiasan diikuti satu byte nol tambahan. */
  var daftarHias = function () {
    var out = [];
    while (p < u8.length) {
      var t = b();
      if (t === 0) break;
      if ((v5 ? t : t & 15) !== 6) { p--; break; }
      if ((v5 ? b() : t >> 4) & 8) geser();
      out.push(b());
      if (!v5 && u8[p] === 0) { p++; if (u8[p] !== 0 && (u8[p] & 15) !== 6) break; }
    }
    return out;
  };
  var rekam = function (dalam) {
    var tag = b();
    var tipe = v5 ? tag : tag & 15;
    if (tipe === 0) return 0;
    if (tipe >= 10 && tipe <= 14) return null;
    var op = 0;
    if (!v5) op = tag >> 4;
    else if (tipe <= 6) op = b();
    if (tipe <= 6 && (op & 8)) geser();
    var h;
    switch (tipe) {
      case 1: {
        if (op & 4) w();
        if (op & 2) penggaris();
        return { k: 'baris', isi: op & 1 ? null : daftar(dalam + 1) };
      }
      case 2: {
        h = { k: 'huruf', f: b() - 128, c: 0, hias: [] };
        if (v5) {
          if (!(op & 0x20)) h.c = w();
          if (op & 4) { var x8 = b(); if (op & 0x20) { h.c = x8; h.posisi = true; } }
          if (op & 0x10) { var x16 = w(); if (op & 0x20) { h.c = x16; h.posisi = true; } }
        } else if (v === 2) {
          h.c = b();
          h.posisi = true;
        } else {
          h.c = w();
        }
        if (op & (v5 ? 1 : 2)) h.hias = v === 2 ? [b()] : daftarHias();
        if (h.f === 24) h.c = 0xEF00 | (h.c & 0xFF);
        return h;
      }
      case 3: {
        var sel = b();
        var vr = b();
        if (v5 && (vr & 0x80)) vr = (vr & 0x7F) | (b() << 8);
        b(); // pilihan perataan, tidak dipakai
        var anak = daftar(dalam + 1);
        h = v5 ? templatMtef5(sel, vr) : templatMtef3(sel, vr);
        h.k = 'templat';
        h.slot = anak.filter(function (x) { return x.k !== 'huruf'; });
        h.op = anak.filter(function (x) { return x.k === 'huruf'; });
        return h;
      }
      case 4: {
        var rata = b();
        b();
        if (op & 2) penggaris();
        return { k: 'tumpuk', rata: rata, isi: daftar(dalam + 1) };
      }
      case 5: {
        p += 3;
        var nb = b();
        var nk = b();
        p += Math.ceil((nb + 1) / 4);
        var garis = [];
        var po = p;
        for (var g = 0; g <= nk; g++) garis.push((u8[po + (g >> 2)] >> (2 * (g & 3))) & 3);
        p += Math.ceil((nk + 1) / 4);
        return { k: 'matriks', baris: nb, kolom: nk, garis: garis, isi: daftar(dalam + 1) };
      }
      case 7: lewati(3 * b()); return null;
      case 8:
        if (v5) { uint(); b(); } else { var tf = b(); b(); fontNama[-tf] = sz(); }
        return null;
      case 9: {
        var ls = b();
        if (ls === 101) w();
        else if (ls === 100) { b(); w(); } else b();
        return null;
      }
      case 15: uint(); return null;
      case 16: { var oc = b(); lewati(oc & 1 ? 8 : 6); if (oc & 4) sz(); return null; }
      case 17: uint(); fontKe++; fontNama[-fontKe] = sz(); return null;
      case 18: {
        b();
        dimensi();
        dimensi();
        for (var s = b(); s > 0; s--) if (uint()) b();
        return null;
      }
      case 19: sz(); return null;
      default:
        if (v5 && tipe >= 100) { lewati(uint()); return null; }
        throw galatImpor('Rumus memakai bagian yang belum dikenal.', 'MTEF');
    }
  };
  return susunMtef(daftar(0), fontNama);
}

var HIAS_MTEF = {
  2: '\\dot', 3: '\\ddot', 4: '\\dddot', 8: '\\tilde', 9: '\\hat', 11: '\\vec', 12: '\\overleftarrow', 13: '\\overleftrightarrow', 14: '\\overrightharpoon', 15: '\\overleftharpoon',
  16: '\\sout', 17: '\\bar', 19: '\\overset{\\frown}', 20: '\\overset{\\smile}', 10: '\\cancel', 21: '\\xcancel', 22: '\\cancel', 23: '\\bcancel', 24: '\\ddddot', 25: '\\underset{\\cdot}', 26: '\\underset{\\cdot\\cdot}', 27: '\\underset{\\cdot\\cdot\\cdot}', 28: '\\underset{\\cdot\\cdot\\cdot\\cdot}',
  29: '\\underline', 30: '\\underset{\\sim}', 31: '\\underset{\\frown}', 32: '\\underset{\\smile}', 33: '\\underrightarrow', 34: '\\underleftarrow', 35: '\\underleftrightarrow', 36: '\\underrightarrow', 37: '\\underleftarrow',
};
var PRIMA_MTEF = { 5: "'", 6: "''", 18: "'''" };
var OPERATOR_MTEF = { sum: '\\sum', prod: '\\prod', coprod: '\\coprod', union: '\\bigcup', inter: '\\bigcap', '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '⋃': '\\bigcup', '⋂': '\\bigcap', '∪': '\\bigcup', '∩': '\\bigcap', '∫': '\\int' };
/** Spasi khusus MathType → [teks, LaTeX]. */
var SPASI_MTEF = { 0xEF00: ['', '\u0002'], 0xEF01: ['', ''], 0xEF02: [' ', '\\,'], 0xEF03: [' ', '\\:'], 0xEF04: [' ', '\\;'], 0xEF05: [' ', '\\quad '], 0xEF06: ['  ', '\\qquad '], 0xEF07: ['', ''], 0xEF08: ['', ''] };
/** Templat MTEF 3 → {j: jenis, …} agar sama dengan MTEF 5. */
function templatMtef3(sel, v) {
  var kurung = { 0: '⟨⟩', 1: '()', 2: '{}', 3: '[]', 4: '||', 5: '‖‖', 6: '⌊⌋', 7: '⌈⌉', 8: '[[', 9: ']]', 10: '][', 11: '[)', 12: '(]' }[sel];
  if (kurung) return { j: 'kurung', kr: sel > 5 || v !== 2 ? kurung.charAt(0) : '', kn: sel > 5 || v !== 1 ? kurung.charAt(1) : '' };
  if (sel === 13) return { j: 'akar', n: v === 1 };
  if (sel === 14) return { j: 'pecahan' };
  if (sel === 41) return { j: 'pecahan', miring: true };
  if (sel === 15 || sel === 44) return { j: 'skrip', bawah: v !== 0, atas: v !== 1, depan: sel === 44 };
  if (sel === 16) return { j: 'garis', bawah: true };
  if (sel === 17) return { j: 'garis' };
  if (sel >= 18 && sel <= 20) return { j: 'panah', arah: ['kiri', 'kanan', 'dua'][sel - 18], atas: v === 0, bawah: v === 1 };
  if (sel >= 21 && sel <= 26) {
    var n = (sel - 21) % 3 + 1;
    var loop = sel === 21 ? v >= 3 : sel === 24 ? v === 2 : sel === 25 ? v === 0 : sel === 26 ? v === 0 : v >= 2;
    return { j: 'integral', n: n, loop: loop, tengah: sel >= 24 };
  }
  if (sel === 27 || sel === 28) return { j: 'kurawalDatar', atas: sel === 27 };
  if (sel >= 29 && sel <= 38) return { j: 'besar', op: ['sum', 'prod', 'coprod', 'union', 'inter'][(sel - 29) >> 1], samping: sel % 2 === 0 };
  if (sel === 39) return { j: 'limit' };
  if (sel === 40) return { j: 'bagi' };
  if (sel === 42) return { j: 'besar', op: '', samping: true };
  if (sel === 43) return { j: 'besar', op: '' };
  if (sel === 45) return { j: 'dirac', kiri: v !== 2, kanan: v !== 1 };
  if (sel === 46 || sel === 47) return { j: 'vektor', bawah: sel === 46, kiri: v !== 1, kanan: v !== 0 };
  if (sel === 48) return { j: 'busur' };
  return { j: '' };
}
function templatMtef5(sel, v) {
  var kurung = { 0: '⟨⟩', 1: '()', 2: '{}', 3: '[]', 4: '||', 5: '‖‖', 6: '⌊⌋', 7: '⌈⌉', 8: '⟦⟧' }[sel];
  if (kurung) return { j: 'kurung', kr: v & 1 ? kurung.charAt(0) : '', kn: v & 2 ? kurung.charAt(1) : '' };
  if (sel === 9) return { j: 'kurung', kr: '()[]'.charAt(v & 15), kn: '()[]'.charAt((v >> 4) & 15) };
  if (sel === 10) return { j: 'akar', n: v === 1 };
  if (sel === 11) return { j: 'pecahan', miring: !!(v & 2) };
  if (sel === 12) return { j: 'garis', bawah: true };
  if (sel === 13) return { j: 'garis' };
  if (sel === 14) return { j: 'panah', ganda: v & 1, harpun: v & 2, atas: v & 4, bawah: v & 8, arah: (v & 0x30) === 0x30 ? 'dua' : v & 0x10 ? 'kiri' : v & 0x20 ? 'kanan' : 'dua' };
  if (sel === 15) return { j: 'integral', n: v & 3 || 1, loop: !!(v & 0x0C), tengah: !!(v & 0x40) };
  if (sel >= 16 && sel <= 22) return { j: 'besar', op: ['sum', 'prod', 'coprod', 'union', 'inter', '', ''][sel - 16], samping: !(v & 0x40) };
  if (sel === 23) return { j: 'limit' };
  if (sel === 24 || sel === 25) return { j: 'kurawalDatar', atas: !!(v & 1) };
  if (sel === 26) return { j: 'bagi' };
  if (sel >= 27 && sel <= 29) return { j: 'skrip', bawah: sel !== 28, atas: sel !== 27, depan: !!(v & 1) };
  if (sel === 30) return { j: 'dirac', kiri: !!(v & 1), kanan: !!(v & 2) };
  if (sel === 31) return { j: 'vektor', bawah: !!(v & 4), kiri: !!(v & 1), kanan: !!(v & 2) };
  if (sel === 32) return { j: 'topi', p: '\\widetilde' };
  if (sel === 33) return { j: 'topi', p: '\\widehat' };
  if (sel === 34) return { j: 'busur' };
  if (sel === 35) return { j: 'garis' };
  if (sel === 36) return { j: 'topi', p: v & 1 ? '\\sout' : (v & 6) === 6 ? '\\xcancel' : v & 4 ? '\\bcancel' : '\\cancel' };
  if (sel === 37) return { j: 'topi', p: '\\boxed' };
  return { j: '' };
}

/** Pohon rumus MTEF → teks siap pakai: teks biasa bila sederhana (x² + 1), selain itu $LaTeX$. Tiap baris rumus menjadi satu baris. */
function susunMtef(akar, fontNama) {
  var baris = [];
  var lepas = [];
  var tampung = function (x) {
    if (x.k === 'tumpuk') x.isi.forEach(tampung);
    else if (x.k === 'baris') { if (x.isi) { if (x.isi.length === 1 && (x.isi[0].k === 'tumpuk' || x.isi[0].k === 'baris')) tampung(x.isi[0]); else baris.push(x.isi); } }
    else lepas.push(x);
  };
  akar.forEach(tampung);
  if (lepas.length) baris.push(lepas);
  return baris.map(function (isi) {
    var t = lurusMtef(isi, fontNama);
    if (t !== null) return t.replace(/ {2,}/g, ' ').trim();
    t = latexSlotMtef({ k: 'baris', isi: isi }, fontNama).replace(/\u0002/g, '').replace(/^(?:\\(?:q?quad|[,:;])\s*)+/, '');
    return t ? '$' + t + '$' : '';
  }).filter(Boolean).join('\n');
}
/** Karakter Unicode sebuah huruf MTEF; '' bila tidak dikenal, null bila tidak kelihatan. */
function hurufMtef(x, fontNama) {
  var c = x.c;
  var nama = x.f < 0 ? String(fontNama[x.f] || '') : '';
  var ekstra = x.f === 11 || /extra/i.test(nama);
  var simbol = /symbol/i.test(nama) || (x.posisi && x.f >= 4 && x.f <= 6);
  if (/wingdings/i.test(nama)) return simbolWord((c & 0xFF).toString(16), nama);
  if ((c >> 8) === 0xF0 || (c < 0x100 && (ekstra || simbol))) return ekstra ? FONT_MT_EXTRA[c & 0xFF] || '' : karakterSymbol(c);
  if ((x.f === 4 || x.f === 5) && /[A-Za-z]/.test(String.fromCharCode(c))) return karakterSymbol(c);
  if ((c >= 0x2060 && c <= 0x2064) || (c >= 0x200B && c <= 0x200F)) return null;
  if (c < 0x20 || (c >= 0xE000 && c < 0xF900)) return '';
  return String.fromCharCode(c);
}

/** Teks biasa bila rumusnya sederhana (tanpa pecahan, akar, dan sebagainya), selain itu null. */
function lurusMtef(isi, fontNama) {
  var out = '';
  for (var i = 0; isi && i < isi.length; i++) {
    var x = isi[i];
    if (x.k === 'huruf') {
      if (SPASI_MTEF[x.c]) { out += SPASI_MTEF[x.c][0]; continue; }
      if (x.hias.some(function (h) { return !PRIMA_MTEF[h]; })) return null;
      var t = hurufMtef(x, fontNama);
      if (t === null) continue;
      if (!t || /[∑∏∫√⎛-⎯]/.test(t)) return null;
      out += t + x.hias.map(function (h) { return PRIMA_MTEF[h]; }).join('');
      if (x.f === 2 && isi[i + 1] && isi[i + 1].k === 'huruf' && isi[i + 1].f !== 2 && /[A-Za-z0-9α-ω]/.test(hurufMtef(isi[i + 1], fontNama) || '')) out += ' ';
    } else if (x.k === 'templat' && x.j === 'skrip' && !x.depan) {
      var s = slotSkripMtef(x);
      var bw = s.bawah ? lurusMtef(s.bawah, fontNama) : '';
      var at = s.atas ? lurusMtef(s.atas, fontNama) : '';
      if (bw === null || at === null) return null;
      var bisa = function (t, peta) { return t.split('').every(function (c) { return peta[c] !== undefined; }); };
      if (!bisa(bw, PETA_BAWAH) || !(bisa(at, PETA_ATAS) || /^[∘◦°]$/.test(at))) return null;
      out += keBawah(bw) + keAtas(at);
    } else if (x.k === 'templat' && x.j === 'kurung' && /^[([|]?$/.test(x.kr) && /^[)\]|]?$/.test(x.kn) && x.kr && x.kn) {
      var d = lurusMtef(x.slot[0] && x.slot[0].isi, fontNama);
      if (d === null || !x.slot[0] || x.slot[0].k !== 'baris') return null;
      out += x.kr + d + x.kn;
    } else if (x.k === 'baris') {
      var g = lurusMtef(x.isi, fontNama);
      if (g === null) return null;
      out += g;
    } else return null;
  }
  return out;
}
function slotSkripMtef(x) {
  var s = x.slot;
  if (s.length === 1) return x.atas && !x.bawah ? { atas: s[0].isi } : { bawah: s[0].isi };
  return { bawah: x.bawah && s[0] ? s[0].isi : null, atas: x.atas && s[1] ? s[1].isi : null };
}

/** Teks tegak di dalam rumus: karakter khusus LaTeX diamankan. */
function teksLatexMtef(t) { return '\\text{' + t.replace(/[\\{}$%#&_^~]/g, function (c) { return c === '\\' ? '/' : c === '^' || c === '~' ? ' ' : '\\' + c; }) + '}'; }
function latexIsiMtef(isi, fontNama) {
  var out = '';
  var sambung = function (t) { out += (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(t) ? ' ' : '') + t; };
  var slot = function (x) { return latexSlotMtef(x, fontNama); };
  var polos = '';
  var tegak = '';
  var fungsi = '';
  var tebal = '';
  var tuang = function () {
    if (polos) sambung(teksKeLatex(polos));
    if (tegak) sambung(/[A-Za-z]{2}|^[A-Za-z]$|[A-Za-z] | [A-Za-z]/.test(tegak) ? teksLatexMtef(tegak) : teksKeLatex(tegak.trim()));
    if (fungsi) sambung(FUNGSI_LATEX.test(fungsi) ? '\\' + fungsi + ' ' : fungsi.length > 1 ? '\\operatorname{' + fungsi + '} ' : '\\mathrm{' + fungsi + '}');
    if (tebal) sambung('\\mathbf{' + tebal + '}');
    polos = tegak = fungsi = tebal = '';
  };
  (isi || []).forEach(function (x) {
    if (x.k === 'huruf') {
      var sp = SPASI_MTEF[x.c];
      if (sp) { if (tegak && sp[0]) { tegak += ' '; return; } tuang(); out += sp[1]; return; }
      var t = hurufMtef(x, fontNama);
      if (t === null) return;
      if (!t) { tuang(); out += '\\square '; return; }
      if (x.hias.length) {
        tuang();
        var dasar = /[A-Za-z]/.test(t) && x.f === 1 ? teksLatexMtef(t) : teksKeLatex(t);
        var prima = '';
        x.hias.forEach(function (h) { if (PRIMA_MTEF[h]) prima += PRIMA_MTEF[h]; else if (HIAS_MTEF[h]) dasar = HIAS_MTEF[h] + '{' + dasar + '}'; });
        sambung(dasar + prima);
        return;
      }
      var biasa = x.f < 0 && !/symbol|extra/i.test(fontNama[x.f] || '');
      if (x.f === 2) { if (polos || tegak || tebal) tuang(); if (/[A-Za-z]/.test(t)) fungsi += t; else { tuang(); polos += t; } }
      else if (x.f === 7 && /[A-Za-z0-9]/.test(t)) { if (polos || tegak || fungsi) tuang(); tebal += t; }
      else if (x.f === 1 || x.f === 12 || (biasa && (/[A-Za-z ]/.test(t) || tegak))) { if (polos || fungsi || tebal) tuang(); tegak += t; }
      else { if (tegak || fungsi || tebal) tuang(); polos += t; }
      return;
    }
    tuang();
    if (x.k === 'baris' || x.k === 'tumpuk' || x.k === 'matriks') { sambung(slot(x)); return; }
    if (x.k !== 'templat') return;
    if (x.j === 'skrip') {
      var s = slotSkripMtef(x);
      if (x.depan || !out.trim() || /[+\-−=<>≤≥(,]\s*$/.test(out)) out += '{}';
      out = out.replace(/\s+$/, '');
      if (s.bawah) out += '_{' + latexIsiMtef(s.bawah, fontNama).trim() + '}';
      if (s.atas) out += '^{' + latexIsiMtef(s.atas, fontNama).trim() + '}';
      return;
    }
    sambung(latexTemplatMtef(x, slot));
  });
  tuang();
  return out;
}
function latexSlotMtef(x, fontNama) {
  if (!x) return '';
  if (x.k === 'baris') return latexIsiMtef(x.isi, fontNama).replace(/(?:\\(?:q?quad|[,:;])\s*)+$/, '').trim();
  if (x.k === 'tumpuk') {
    var r = x.isi.map(function (l) { return latexSlotMtef(l, fontNama); });
    if (r.length < 2) return r[0] || '';
    if (x.rata === 4 || r.some(function (t) { return t.indexOf('\u0002') >= 0; })) {
      return '\\begin{aligned}' + r.map(function (t) { return t.indexOf('\u0002') >= 0 ? t.replace('\u0002', '&').replace(/\u0002/g, '') : t.replace(/=|≤|≥|<|>|≠|≈/, '&$&'); }).join(' \\\\ ') + '\\end{aligned}';
    }
    return '\\begin{array}{' + ({ 2: 'c', 3: 'r' }[x.rata] || 'l') + '}' + r.join(' \\\\ ') + '\\end{array}';
  }
  if (x.k === 'matriks') {
    var sel = x.isi.map(function (l) { return latexSlotMtef(l, fontNama).replace(/\u0002/g, ''); });
    var baris = [];
    for (var i = 0; i < x.baris; i++) baris.push(sel.slice(i * x.kolom, (i + 1) * x.kolom).join(' & '));
    var garis = x.garis.slice(1, -1).some(Boolean);
    var kol = '';
    for (var k = 0; k < x.kolom; k++) kol += (k && x.garis[k] ? '|' : '') + 'c';
    return (garis ? '\\begin{array}{' + kol + '}' : '\\begin{matrix}') + baris.join(' \\\\ ') + (garis ? '\\end{array}' : '\\end{matrix}');
  }
  return latexIsiMtef([x], fontNama).trim();
}
function latexTemplatMtef(x, slot) {
  var a = slot(x.slot[0]);
  var b = slot(x.slot[1]);
  var c = slot(x.slot[2]);
  var bk = function (t) { return KURUNG_LATEX[t] !== undefined ? KURUNG_LATEX[t] : t; };
  var kelompok = function (s) { return /^(?:[A-Za-z0-9]|\\[A-Za-z]+)$/.test(s) ? s : '{' + s + '}'; };
  var batas = function (bawah, atas) { return (bawah ? '_{' + bawah + '}' : '') + (atas ? '^{' + atas + '}' : ''); };
  switch (x.j) {
    case 'kurung': {
      var dalam = x.slot[0];
      var satu = dalam && dalam.k === 'baris' && dalam.isi && dalam.isi.length === 1 ? dalam.isi[0] : dalam;
      if (x.kr === '{' && !x.kn && satu && satu.k === 'tumpuk') return '\\begin{cases}' + satu.isi.map(slot).map(function (t) { return t.replace(/\u0002/g, ''); }).join(' \\\\ ') + '\\end{cases}';
      if (x.kr === '{' && !x.kn && satu && satu.k === 'matriks' && satu.kolom <= 2) return a.replace(/^\\begin\{matrix\}/, '\\begin{cases}').replace(/\\end\{matrix\}$/, '\\end{cases}');
      if (x.kr === '⟦' || x.kn === '⟧') return (x.kr ? '[\\![' : '') + a + (x.kn ? ']\\!]' : '');
      if (/^[([|{]$/.test(x.kr) && /^[)\]|}]$/.test(x.kn) && !RE_LATEX_TINGGI.test(a)) return (x.kr === '{' ? '\\{' : x.kr) + a + (x.kn === '}' ? '\\}' : x.kn);
      return '\\left' + bk(x.kr) + ' ' + a + ' \\right' + bk(x.kn);
    }
    case 'akar': return '\\sqrt' + (b ? '[' + b + ']' : '') + '{' + a + '}';
    case 'pecahan': return x.miring ? kelompok(a) + '/' + kelompok(b) : '\\frac{' + a + '}{' + b + '}';
    case 'garis': return (x.bawah ? '\\underline{' : '\\overline{') + a + '}';
    case 'panah': {
      var nama = x.harpun ? '\\xrightleftharpoons' : x.ganda ? '\\xtofrom' : x.arah === 'kiri' ? '\\xleftarrow' : x.arah === 'dua' ? '\\xleftrightarrow' : '\\xrightarrow';
      var atas = x.slot.length > 1 ? a : x.bawah && !x.atas ? '' : a;
      var bawah = x.slot.length > 1 ? b : x.bawah && !x.atas ? a : '';
      return nama + (bawah ? '[' + bawah + ']' : '') + '{' + atas + '}';
    }
    case 'integral': return ((x.loop ? ['\\oint', '\\oiint', '\\oiiint'] : ['\\int', '\\iint', '\\iiint'])[x.n - 1]) + (x.tengah ? '\\limits' : '') + batas(b, c) + ' ' + a;
    case 'besar': {
      var op = OPERATOR_MTEF[x.op[0] ? hurufMtef(x.op[0], {}) : ''] || OPERATOR_MTEF[x.op] || '\\sum';
      return op + (x.samping ? '\\nolimits' : '') + batas(b, c) + ' ' + a;
    }
    case 'limit': {
      var bs = /^\\(?:lim|max|min|sup|inf|det|gcd)$/.test(a) || /^\\operatorname\{[a-z]+\}$/.test(a);
      if (bs) return a + (/^\\operatorname/.test(a) ? '\\limits' : '') + batas(b, c);
      return (b ? '\\underset{' + b + '}{' : '') + (c ? '\\overset{' + c + '}{' : '') + a + (c ? '}' : '') + (b ? '}' : '');
    }
    case 'kurawalDatar': return x.atas ? '\\overbrace{' + a + '}' + batas('', b) : '\\underbrace{' + a + '}' + batas(b, '');
    case 'bagi': return (b ? '\\overset{' + b + '}{' : '') + '\\overline{\\smash{)}\\,' + a + '}' + (b ? '}' : '');
    case 'dirac': return (x.kiri ? '\\left\\langle ' + a : '\\left.') + '\\middle|' + (x.kanan ? (x.slot.length > 1 ? b : a) + '\\right\\rangle' : '\\right.');
    case 'vektor': return (x.bawah ? '\\under' : '\\over') + (x.kiri && x.kanan ? 'leftright' : x.kiri ? 'left' : 'right') + 'arrow{' + a + '}';
    case 'busur': return '\\overset{\\frown}{' + a + '}';
    case 'topi': return x.p + '{' + a + '}';
  }
  return x.slot.map(slot).join(' ');
}

/* ---------------------------------------------------------------- Word 97–2003 (.doc) */
var CP1252_ATAS = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
var WARNA_ICO = ['', '000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0'];
var NFC_WORD = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 5: 'ordinal', 22: 'decimalZero', 23: 'bullet', 255: 'none' };

/** Baca .doc (Word 97–2003) → hasil yang sama dengan bacaDocx. */
function bacaDoc(buf) {
  return Promise.resolve().then(function () {
    var ole = bukaOle(buf);
    if (!ole || !ole.worddocument) throw galatImpor('File .doc tidak dapat dibuka: bukan dokumen Word yang valid, atau file rusak.', 'DOC');
    return bacaDocxZip(docKeDocx(ole), { sumber: 'doc' });
  });
}
function xmlAman(t) { return String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/** Jalankan cb(kode, letakOperan, panjangOperan) untuk tiap sprm (perintah format) dalam grpprl. */
function tiapSprm(a, o, akhir, cb) {
  while (o + 2 < akhir + 1) {
    var kode = a[o] | (a[o + 1] << 8);
    o += 2;
    var n;
    switch (kode >> 13) {
      case 0: case 1: n = 1; break;
      case 2: case 4: case 5: n = 2; break;
      case 3: n = 4; break;
      case 7: n = 3; break;
      default:
        if (kode === 0xD608) { n = (a[o] | (a[o + 1] << 8)) - 1; o += 2; }
        else if (kode === 0xC615 && a[o] === 255) { var hapus = a[o + 1]; n = 2 + 4 * hapus + 3 * (a[o + 2 + 4 * hapus] || 0); o += 1; }
        else { n = a[o]; o += 1; }
    }
    if (!(n >= 0) || o + n > akhir) return;
    cb(kode, o, n);
    o += n;
  }
}

/** Susun ulang isi .doc menjadi paket .docx di memori: {nama: {metode, data}}. */
function docKeDocx(ole) {
  var wd = ole.worddocument.baca();
  var u16 = function (a, o) { return o >= 0 && o + 2 <= a.length ? a[o] | (a[o + 1] << 8) : 0; };
  var u32 = function (a, o) { return o >= 0 && o + 4 <= a.length ? (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0 : 0; };
  var i32 = function (a, o) { return u32(a, o) | 0; };
  var i16 = function (a, o) { var v = u16(a, o); return v > 32767 ? v - 65536 : v; };
  var bendera = u16(wd, 0x0A);
  if (u16(wd, 0) !== 0xA5EC || u16(wd, 2) < 0xC1) throw galatImpor('File ini dibuat Word versi sangat lama (Word 95 atau sebelumnya).', 'DOCLAMA');
  if (bendera & 0x0100) throw galatImpor(PESAN_SANDI_WORD, 'SANDI');
  var aliran = ole[bendera & 0x0200 ? '1table' : '0table'] || ole['1table'] || ole['0table'];
  if (!aliran) throw galatImpor('File .doc tidak lengkap atau rusak.', 'DOC');
  var tb = aliran.baca();
  var data = ole.data ? ole.data.baca() : new Uint8Array(0);
  /** Letak & panjang sebuah struktur di aliran tabel, dibatasi ukuran aliran agar file rusak tidak membuat perulangan tak berujung. */
  var fl = function (i) {
    var fc = i < u16(wd, 0x98) ? u32(wd, 0x9A + 8 * i) : tb.length;
    return fc < tb.length ? { fc: fc, lcb: Math.min(u32(wd, 0x9E + 8 * i), tb.length - fc) } : { fc: 0, lcb: 0 };
  };
  var ccp = function (k) { return u32(wd, 0x4C + 4 * k); };

  /* Potongan teks: urutan karakter → letaknya di file. */
  var potong = [];
  var prc = [];
  (function () {
    var c = fl(33);
    for (var p = c.fc; p < c.fc + c.lcb;) {
      if (tb[p] === 1) { var cb = u16(tb, p + 1); prc.push([p + 3, p + 3 + cb]); p += 3 + cb; continue; }
      if (tb[p] !== 2) break;
      var a = p + 5;
      var n = Math.floor((Math.min(u32(tb, p + 1), c.lcb) - 4) / 12);
      for (var i = 0; i < n; i++) {
        var pcd = a + 4 * (n + 1) + 8 * i;
        var fc = u32(tb, pcd + 2);
        var lebar = fc & 0x40000000 ? 1 : 2;
        fc = lebar === 1 ? (fc & 0x3FFFFFFF) >>> 1 : fc & 0x3FFFFFFF;
        var awal = u32(tb, a + 4 * i);
        var akhir = Math.min(u32(tb, a + 4 * i + 4), awal + Math.floor((wd.length - fc) / lebar));
        if (akhir > awal) potong.push({ a: awal, b: akhir, fc: fc, lebar: lebar, prm: u16(tb, pcd + 6) });
      }
      break;
    }
  })();
  if (!potong.length) throw galatImpor('File .doc tidak lengkap atau rusak.', 'DOC');

  /* Format karakter (CHPX) dan paragraf (PAPX) per rentang letak file. */
  var halamanFormat = function (idx, karakter) {
    var c = fl(idx);
    var n = Math.floor((c.lcb - 4) / 8);
    var out = [];
    for (var i = 0; i < n; i++) {
      var o = (u32(tb, c.fc + 4 * (n + 1) + 4 * i) & 0x3FFFFF) * 512;
      if (o + 512 > wd.length) continue;
      var m = wd[o + 511];
      for (var j = 0; j < m; j++) {
        var r = { a: u32(wd, o + 4 * j), b: u32(wd, o + 4 * j + 4), p: 0, q: 0 };
        var l = 2 * wd[o + 4 * (m + 1) + (karakter ? 1 : 13) * j];
        if (l && karakter) { r.p = o + l + 1; r.q = r.p + wd[o + l]; }
        else if (l && wd[o + l]) { r.p = o + l + 1; r.q = r.p + 2 * wd[o + l] - 1; }
        else if (l) { r.p = o + l + 2; r.q = r.p + 2 * wd[o + l + 1]; }
        if (r.b > r.a) out.push(r);
      }
    }
    return out.sort(function (x, y) { return x.a - y.a; });
  };
  var cari = function (list, fc) {
    var a = 0;
    var b = list.length - 1;
    while (a <= b) {
      var m = (a + b) >> 1;
      if (fc < list[m].a) b = m - 1;
      else if (fc >= list[m].b) a = m + 1;
      else return list[m];
    }
    return null;
  };
  var chpx = halamanFormat(12, true);
  var papx = halamanFormat(13, false);

  var hex2 = function (n) { return (n < 16 ? '0' : '') + n.toString(16); };
  var warnaRef = function (a, o) { return a[o + 3] === 255 ? '' : hex2(a[o]) + hex2(a[o + 1]) + hex2(a[o + 2]); };
  var sifatHuruf = function (a, p, q, s) {
    tiapSprm(a, p, q, function (kode, o, n) {
      switch (kode) {
        case 0x0800: s.hapus = a[o]; break;
        case 0x0835: s.b = a[o]; break;
        case 0x083B: s.kapital = a[o]; break;
        case 0x083C: s.sembunyi = a[o]; break;
        case 0x0855: s.khusus = a[o]; break;
        case 0x0806: s.data = a[o]; break;
        case 0x080A: s.ole = a[o]; break;
        case 0x2A0C: s.sorot = a[o]; break;
        case 0x2A3E: s.u = a[o]; break;
        case 0x2A42: s.warna = WARNA_ICO[a[o]] || ''; break;
        case 0x6870: s.warna = warnaRef(a, o); break;
        case 0x2A48: s.va = a[o]; break;
        case 0x4845: s.naik = i16(a, o); break;
        case 0x4866: { var v = u16(a, o); s.arsir = v && v !== 0xFFFF ? WARNA_ICO[(v >> 10) === 1 ? v & 31 : (v >> 5) & 31] || '' : ''; break; }
        case 0xCA71: if (n >= 10) s.arsir = u16(a, o + 8) === 1 ? warnaRef(a, o) : warnaRef(a, o + 4); break;
        case 0x6A03: s.gambar = i32(a, o); break;
        case 0x6A09: s.simbol = [u16(a, o), u16(a, o + 2)]; break;
        case 0x4A30: s.gaya = u16(a, o); break;
        case 0x4A4F: s.font = u16(a, o); break;
      }
    });
    return s;
  };
  var sifatParagraf = function (a, p, q, s) {
    tiapSprm(a, p, q, function (kode, o, n) {
      switch (kode) {
        case 0x4600: s.gaya = u16(a, o); break;
        case 0x260A: s.ilvl = a[o]; break;
        case 0x460B: s.ilfo = u16(a, o); break;
        case 0x2640: s.garisBesar = a[o]; break;
        case 0x2416: s.tabel = a[o]; break;
        case 0x2417: s.akhirBaris = a[o]; break;
        case 0x6649: s.dalam = i32(a, o); break;
        case 0x664A: s.dalam = (s.dalam || 0) + i32(a, o); break;
        case 0x244B: s.akhirSel = a[o]; break;
        case 0x244C: s.akhirBarisDalam = a[o]; break;
        case 0xD608: {
          var k = a[o];
          s.sel = [];
          for (var i = 0; i < k; i++) { var t = o + 1 + 2 * (k + 1) + 20 * i; s.sel.push(t + 2 <= o + n ? u16(a, t) & 3 : 0); }
          break;
        }
        case 0x6645: case 0x6646: case 0x646B: { var d = u32(a, o); if (a !== data && d + 2 < data.length) sifatParagraf(data, d + 2, d + 2 + u16(data, d), s); break; }
      }
    });
    return s;
  };
  var simpan = {};
  var hurufDi = function (fc, prm) {
    var r = cari(chpx, fc);
    var k = (r ? r.p : 0) + ':' + prm;
    if (!simpan[k]) {
      var s = r && r.p ? sifatHuruf(wd, r.p, r.q, {}) : {};
      if ((prm & 1) && prc[prm >> 1]) sifatHuruf(tb, prc[prm >> 1][0], prc[prm >> 1][1], s);
      simpan[k] = s;
      s.kunci = k;
    }
    return { s: simpan[k], b: r ? r.b : fc + 1 };
  };
  var paragrafDi = function (fc, prm) {
    var r = cari(papx, fc);
    var s = r && r.p ? sifatParagraf(wd, r.p + 2, r.q, { gaya: u16(wd, r.p) }) : { gaya: 0 };
    if ((prm & 1) && prc[prm >> 1]) sifatParagraf(tb, prc[prm >> 1][0], prc[prm >> 1][1], s);
    return s;
  };

  /* Daftar gaya & font. */
  var gaya = [];
  (function () {
    var c = fl(1);
    var o = c.fc + 2 + u16(tb, c.fc);
    var dasar = u16(tb, c.fc + 4);
    var n = u16(tb, c.fc + 2);
    for (var i = 0; i < n && o + 2 <= c.fc + c.lcb; i++) {
      var cb = u16(tb, o);
      o += 2;
      if (cb) {
        var g = { sti: u16(tb, o) & 0xFFF, jenis: u16(tb, o + 2) & 15, induk: u16(tb, o + 2) >> 4, p: {}, c: {} };
        var x = o + dasar;
        var pj = u16(tb, x);
        g.nama = '';
        for (var k = 0; k < pj && k < 255; k++) g.nama += String.fromCharCode(u16(tb, x + 2 + 2 * k));
        x += 2 + 2 * pj + 2;
        for (var u = u16(tb, o + 4) & 15, ke = 0; ke < u && x + 2 <= o + cb; ke++) {
          var pu = u16(tb, x);
          x += 2;
          if (g.jenis === 1 && ke === 0) sifatParagraf(tb, x + 2, x + pu, g.p);
          else if ((g.jenis === 1 && ke === 1) || (g.jenis === 2 && ke === 0)) sifatHuruf(tb, x, x + pu, g.c);
          x += pu + (pu & 1);
        }
        gaya[i] = g;
      }
      o += cb;
    }
  })();
  var font = [];
  (function () {
    var c = fl(15);
    var o = c.fc + 4;
    for (var n = u16(tb, c.fc); n > 0 && o < c.fc + c.lcb; n--) {
      var pj = tb[o];
      var nama = '';
      for (var k = o + 40; k + 1 <= o + pj && u16(tb, k); k += 2) nama += String.fromCharCode(u16(tb, k));
      font.push(nama);
      o += pj + 1;
    }
  })();
  var nyala = function (v, dasar) { return v === 0x80 ? dasar : v === 0x81 ? !dasar : v === undefined ? dasar : !!v; };
  var sifatGaya = function (id, nama) {
    var v = false;
    var rantai = [];
    for (var n = 0; n < 12 && gaya[id]; n++) { rantai.unshift(gaya[id]); id = gaya[id].induk; }
    rantai.forEach(function (g) { v = nyala(g.c[nama], v); });
    return v;
  };

  var rprSimpan = {};
  /** Format karakter sebagai <w:rPr>. Tebal relatif terhadap gaya paragraf dihitung dulu. */
  var rPr = function (s, istd) {
    var k = s.kunci + '|' + istd;
    if (rprSimpan[k] !== undefined) return rprSimpan[k];
    var x = '';
    if (s.gaya !== undefined && gaya[s.gaya] && gaya[s.gaya].jenis === 2) x += '<w:rStyle w:val="g' + s.gaya + '"/>';
    if (s.b !== undefined) x += '<w:b w:val="' + (nyala(s.b, sifatGaya(s.gaya !== undefined ? s.gaya : istd, 'b')) ? 1 : 0) + '"/>';
    if (s.kapital !== undefined && nyala(s.kapital, sifatGaya(istd, 'kapital'))) x += '<w:caps/>';
    if (s.sorot && s.sorot !== 8) x += '<w:highlight w:val="yellow"/>';
    if (s.arsir) x += '<w:shd w:val="clear" w:fill="' + s.arsir + '"/>';
    if (s.u !== undefined) x += '<w:u w:val="' + (s.u && s.u !== 5 ? 'single' : 'none') + '"/>';
    if (s.warna) x += '<w:color w:val="' + s.warna + '"/>';
    if (s.va) x += '<w:vertAlign w:val="' + (s.va === 1 ? 'superscript' : 'subscript') + '"/>';
    if (s.naik) x += '<w:position w:val="' + s.naik + '"/>';
    if (s.font !== undefined && font[s.font]) x += '<w:rFonts w:ascii="' + xmlAman(font[s.font]) + '"/>';
    return (rprSimpan[k] = x ? '<w:rPr>' + x + '</w:rPr>' : '');
  };

  /* Paket .docx yang sedang disusun. */
  var zip = {};
  var enk = new TextEncoder();
  var rel = [];
  var tulis = function (nama, isi) { zip[nama] = { metode: 0, data: typeof isi === 'string' ? enk.encode(isi) : isi }; };
  var tambahRel = function (tipe, target) {
    for (var i = 0; i < rel.length; i++) if (rel[i][1] === target) return 'r' + (i + 1);
    rel.push([tipe, target]);
    return 'r' + rel.length;
  };

  /* Gambar (OfficeArt). */
  var rekamOa = function (a, o, akhir, cb) {
    while (o + 8 <= akhir) {
      var pj = u32(a, o + 4);
      cb(u16(a, o + 2), o + 8, Math.min(akhir, o + 8 + pj), u16(a, o) >> 4, o);
      o += 8 + pj;
    }
  };
  /** Simpan gambar dari rekaman blip di letak o → nama bagian paket, '' bila bukan gambar. */
  var simpanBlip = function (a, o) {
    var tipe = u16(a, o + 2);
    var eks = { 0xF01A: 'emf', 0xF01B: 'wmf', 0xF01C: 'pict', 0xF01D: 'jpg', 0xF01E: 'png', 0xF01F: 'bmp', 0xF029: 'tif', 0xF02A: 'jpg' }[tipe];
    if (!eks) return '';
    var nama = 'media/gambar' + (a === data ? 'd' : 'w') + o + '.' + eks;
    if (zip['word/' + nama]) return nama;
    var akhir = Math.min(a.length, o + 8 + u32(a, o + 4));
    var p = o + 24 + (u16(a, o) & 0x10 ? 16 : 0);
    if (tipe <= 0xF01C) {
      var padat = a[p + 32] === 0;
      if (u32(a, p + 28)) akhir = Math.min(akhir, p + 34 + u32(a, p + 28));
      p += 34;
      // Metafile dipadatkan dengan zlib: buang 2 byte kepala dan 4 byte ekor agar menjadi deflate murni.
      zip['word/' + nama] = padat ? { metode: 8, data: a.subarray(p + 2, akhir - 4) } : { metode: 0, data: a.subarray(p, akhir) };
    } else {
      var isi = a.subarray(p + 1, akhir);
      if (eks === 'bmp') {
        var bit = u16(isi, 14);
        var warna = bit <= 8 ? u32(isi, 32) || 1 << bit : 0;
        var kepala = 14 + u32(isi, 0) + 4 * warna + (u32(isi, 16) === 3 && u32(isi, 0) === 40 ? 12 : 0);
        var bmp = new Uint8Array(14 + isi.length);
        var dvb = new DataView(bmp.buffer);
        bmp[0] = 0x42; bmp[1] = 0x4D;
        dvb.setUint32(2, bmp.length, true);
        dvb.setUint32(10, kepala, true);
        bmp.set(isi, 14);
        isi = bmp;
      }
      tulis('word/' + nama, isi);
    }
    return nama;
  };
  /** Gambar di letak o: rekaman blip langsung, atau FBSE yang membungkusnya. */
  var blipDi = function (a, o) {
    if (u16(a, o + 2) !== 0xF007) return simpanBlip(a, o);
    var tunda = u32(a, o + 8 + 28);
    var dalam = o + 8 + 36 + a[o + 8 + 33];
    if (dalam + 8 < o + 8 + u32(a, o + 4)) return simpanBlip(a, dalam);
    return tunda !== 0xFFFFFFFF && u32(a, o + 8 + 20) && tunda + 8 < wd.length ? simpanBlip(wd, tunda) : '';
  };
  var xmlGambar = function (nama, lebar, tinggi, apung) {
    var j = apung ? 'anchor' : 'inline';
    return '<w:drawing><wp:' + j + '><wp:extent cx="' + Math.round(lebar * 635) + '" cy="' + Math.round(tinggi * 635) + '"/><a:blip r:embed="' + tambahRel('image', nama) + '"/></wp:' + j + '></w:drawing>';
  };
  /** Gambar sebaris di aliran Data → {nama, lebar, tinggi} (twip), null bila tidak ada. */
  /** Kotak centang formulir (FORMCHECKBOX) di aliran Data sudah dicentang? iRes 25 berarti memakai nilai bawaannya. */
  var isiCentang = function (o) {
    if (!(o >= 0) || o + 78 > data.length || u32(data, o + 68) !== 0xFFFFFFFF) return false;
    var hasil = (data[o + 72] >> 2) & 31;
    return hasil === 25 ? u16(data, o + 82 + 2 * u16(data, o + 78)) === 1 : hasil === 1;
  };
  var gambarSebaris = function (o) {
    if (!(o >= 0) || o + 68 > data.length) return null;
    var akhir = Math.min(data.length, o + u32(data, o));
    var mm = u16(data, o + 6);
    var p = o + u16(data, o + 4);
    if (mm === 0x66) p += 1 + data[p];
    var h = { nama: '', lebar: u16(data, o + 28) * (u16(data, o + 32) || 1000) / 1000, tinggi: u16(data, o + 30) * (u16(data, o + 34) || 1000) / 1000 };
    if (mm === 0x64 || mm === 0x66) rekamOa(data, p, akhir, function (t, a, b, inst, awal) { if (!h.nama && (t === 0xF007 || t >= 0xF018)) h.nama = blipDi(data, awal); });
    return h;
  };

  /* Gambar mengambang & kotak teks. */
  var toko = [];
  var bentuk = {};
  var bentukLain = 0;
  var bacaSp = function (a, b) {
    var s = { id: 0, pib: 0, teks: 0, anak: [] };
    rekamOa(tb, a, b, function (t, o, q, inst) {
      if (t === 0xF00A) s.id = u32(tb, o);
      else if (t === 0xF00B || t === 0xF122) {
        for (var i = 0; i < inst && o + 6 * i + 6 <= q; i++) {
          var op = u16(tb, o + 6 * i) & 0x3FFF;
          var v = u32(tb, o + 6 * i + 2);
          if (op === 0x0104 && (u16(tb, o + 6 * i) & 0x4000)) s.pib = v;
          else if (op === 0x0186 && !s.pib && (u16(tb, o + 6 * i) & 0x4000)) s.pib = v;
          else if (op === 0x0080) s.teks = v;
        }
      }
    });
    return s;
  };
  var bacaGrup = function (a, b) {
    var g = null;
    rekamOa(tb, a, b, function (t, o, q) {
      var s = t === 0xF004 ? bacaSp(o, q) : t === 0xF003 ? bacaGrup(o, q) : null;
      if (!s) return;
      if (!g) g = s; else g.anak.push(s);
    });
    return g || { id: 0, pib: 0, teks: 0, anak: [] };
  };
  (function () {
    var c = fl(50);
    if (!c.lcb) return;
    var o = c.fc;
    var akhir = Math.min(tb.length, c.fc + c.lcb);
    rekamOa(tb, o, Math.min(akhir, o + 8 + u32(tb, o + 4)), function (t, a, b) {
      if (t === 0xF000) rekamOa(tb, a, b, function (t2, a2, b2) { if (t2 === 0xF001) rekamOa(tb, a2, b2, function (t3, a3, b3, inst, awal) { toko.push(awal); }); });
    });
    o += 8 + u32(tb, o + 4);
    while (o + 9 <= akhir) {
      var p = o + 1;
      var q = Math.min(akhir, p + 8 + u32(tb, p + 4));
      if (u16(tb, p + 2) === 0xF002) rekamOa(tb, p + 8, q, function (t, a, b) { if (t === 0xF003) bacaGrup(a, b).anak.forEach(function (s) { bentuk[s.id] = s; }); });
      o = q;
    }
  })();
  var jangkar = {};
  (function () {
    var c = fl(40);
    var n = Math.floor((c.lcb - 4) / 30);
    for (var i = 0; i < n; i++) {
      var s = c.fc + 4 * (n + 1) + 26 * i;
      jangkar[u32(tb, c.fc + 4 * i)] = { id: u32(tb, s), lebar: Math.abs(i32(tb, s + 12) - i32(tb, s + 4)), tinggi: Math.abs(i32(tb, s + 16) - i32(tb, s + 8)) };
    }
  })();
  var kotakTeks = {};
  var urutKotak = [];
  (function () {
    var c = fl(56);
    var n = Math.floor((c.lcb - 4) / 26);
    var awal = ccp(0) + ccp(1) + ccp(2) + ccp(4) + ccp(5);
    for (var i = 0; i < n; i++) {
      var r = [awal + u32(tb, c.fc + 4 * i), awal + u32(tb, c.fc + 4 * i + 4)];
      kotakTeks[u32(tb, c.fc + 4 * (n + 1) + 22 * i + 14)] = r;
      urutKotak.push(r);
    }
  })();
  var xmlBentuk = function (s, lebar, tinggi, dalam) {
    var x = '';
    if (s.pib && toko[s.pib - 1] !== undefined) {
      var nama = blipDi(tb, toko[s.pib - 1]);
      if (nama) x += '<w:r>' + xmlGambar(nama, s.anak.length || dalam ? 0 : lebar, s.anak.length || dalam ? 0 : tinggi, true).replace(/<wp:extent cx="0" cy="0"\/>/, '') + '</w:r>';
    }
    var r = kotakTeks[s.id] || (s.teks ? urutKotak[(s.teks >>> 16) - 1] : null);
    if (r && r[1] > r[0] && !r.dipakai) {
      r.dipakai = true;
      x += '<w:r><w:pict><w:txbxContent>' + rakit(bacaRentang(r[0], r[1])) + '</w:txbxContent></w:pict></w:r>';
    }
    s.anak.forEach(function (k) { x += xmlBentuk(k, 0, 0, true); });
    if (!x && !dalam) bentukLain++;
    return x;
  };

  /** Objek yang ditanam (rumus Equation Editor / MathType, dan lain-lain) beserta gambar pratinjaunya. */
  var xmlObjek = function (id, g) {
    var m = mtefDariOle(ole, 'objectpool/_' + id + '/');
    var x = '';
    if (g && g.nama) x += '<v:shape style="width:' + (g.lebar / 20) + 'pt;height:' + (g.tinggi / 20) + 'pt"><v:imagedata r:id="' + tambahRel('image', g.nama) + '"/></v:shape>';
    if (m) {
      var nama = 'embeddings/rumus' + id + '.bin';
      if (!zip['word/' + nama]) tulis('word/' + nama, m);
      x += '<o:OLEObject r:id="' + tambahRel('oleObject', nama) + '"/>';
    }
    return x ? '<w:r><w:object>' + x + '</w:object></w:r>' : '';
  };

  /** Karakter pada rentang urutan [a, b) → daftar paragraf {xml, p: sifat, tanda}. */
  var bacaRentang = function (a, b) {
    var out = [];
    var isi = [];
    var teks = '';
    var sifat = null;
    var medan = [];
    var tuang = function () { if (teks) isi.push({ s: sifat, x: '<w:t xml:space="preserve">' + xmlAman(teks) + '</w:t>' }); teks = ''; };
    var tambah = function (s, x) { tuang(); isi.push({ s: s, x: x }); };
    var mentah = function (x) { if (x) { tuang(); isi.push({ x: x }); } };
    var tutup = function (p, tanda) {
      tuang();
      var istd = p.gaya || 0;
      var angka = '';
      if (p.ilfo !== undefined || p.ilvl !== undefined) {
        angka = '<w:numPr>' + (p.ilvl !== undefined ? '<w:ilvl w:val="' + p.ilvl + '"/>' : '') + (p.ilfo !== undefined ? '<w:numId w:val="' + (p.ilfo > 0x7FE ? 0 : p.ilfo) + '"/>' : '') + '</w:numPr>';
      }
      var x = isi.map(function (r) { return r.s ? '<w:r>' + rPr(r.s, istd) + r.x + '</w:r>' : r.x; }).join('');
      out.push({ xml: '<w:p><w:pPr><w:pStyle w:val="g' + istd + '"/>' + angka + '</w:pPr>' + x + '</w:p>', p: p, tanda: tanda });
      isi = [];
    };
    for (var i = 0; i < potong.length; i++) {
      var pt = potong[i];
      if (pt.b <= a || pt.a >= b) continue;
      var cp = Math.max(pt.a, a);
      var akhir = Math.min(pt.b, b);
      while (cp < akhir) {
        var fc = pt.fc + (cp - pt.a) * pt.lebar;
        var h = hurufDi(fc, pt.prm);
        var s = h.s;
        var batas = Math.max(cp + 1, Math.min(akhir, pt.a + Math.ceil((h.b - pt.fc) / pt.lebar)));
        if (sifat !== s) { tuang(); sifat = s; }
        for (; cp < batas; cp++) {
          fc = pt.fc + (cp - pt.a) * pt.lebar;
          var c = pt.lebar === 1 ? wd[fc] : u16(wd, fc);
          if (pt.lebar === 1 && c >= 0x80 && c < 0xA0) c = CP1252_ATAS.charCodeAt(c - 0x80);
          if (c === 0x13) { medan.push({ kode: '', hasil: false, objek: null }); continue; }
          if (c === 0x14 && medan.length) {
            var m = medan[medan.length - 1];
            m.hasil = true;
            if (s.gambar !== undefined && (s.ole || /^\s*(EMBED|LINK)\b/i.test(m.kode))) m.objek = s.gambar >>> 0;
            continue;
          }
          if (c === 0x15 && medan.length) {
            var mm = medan.pop();
            if (mm.objek !== null) mentah(xmlObjek(mm.objek, null));
            else if (/^\s*FORMCHECKBOX\b/i.test(mm.kode)) tambah(s, '<w:t>' + (isiCentang(mm.formulir) ? '☑' : '☐') + '</w:t>');
            continue;
          }
          var kode = medan.length && !medan[medan.length - 1].hasil;
          if (kode && c === 0x01 && s.data) medan[medan.length - 1].formulir = s.gambar;
          if (kode && c !== 0x0D && c !== 0x07) { medan[medan.length - 1].kode += String.fromCharCode(c); continue; }
          if (c === 0x0D || c === 0x07 || c === 0x0C) {
            var pr = cari(papx, fc);
            if (c === 0x0C && pr && pr.b !== fc + pt.lebar) { tambah(s, '<w:br w:type="page"/>'); continue; }
            tutup(paragrafDi(fc, pt.prm), c);
            continue;
          }
          if (s.hapus || nyala(s.sembunyi, false)) continue;
          if (s.simbol && (c === 0x28 || s.khusus)) { tambah(s, '<w:sym w:font="' + xmlAman(font[s.simbol[0]] || '') + '" w:char="' + s.simbol[1].toString(16) + '"/>'); continue; }
          if (c === 0x01) {
            if (s.data || s.gambar === undefined) continue;
            var luar = medan.filter(function (x) { return x.objek !== null; })[0];
            var g = s.ole ? null : gambarSebaris(s.gambar);
            if (luar) { mentah(xmlObjek(luar.objek, g)); luar.objek = null; }
            else if (s.ole) mentah(xmlObjek(s.gambar >>> 0, null));
            else if (g && g.nama) mentah('<w:r>' + xmlGambar(g.nama, g.lebar, g.tinggi) + '</w:r>');
            continue;
          }
          if (c === 0x08) { var jk = jangkar[cp]; if (jk && bentuk[jk.id]) mentah(xmlBentuk(bentuk[jk.id], jk.lebar, jk.tinggi)); continue; }
          if (c === 0x09) { tambah(s, '<w:tab/>'); continue; }
          if (c === 0x0B || c === 0x0E) { tambah(s, '<w:br/>'); continue; }
          if (c === 0x1E) c = 0x2D;
          if (c < 0x20 || (s.khusus && c < 0x30)) continue;
          teks += String.fromCharCode(c);
        }
      }
    }
    if (isi.length || teks) tutup({ gaya: 0 }, 0x0D);
    return out;
  };

  /** Paragraf → XML, dengan sel dan baris tabel (termasuk tabel di dalam tabel) disusun kembali. */
  var rakit = function (par) {
    var badan = '';
    var tumpuk = [];
    var ke = function (x) { if (tumpuk.length) tumpuk[tumpuk.length - 1].isi += x; else badan += x; };
    var tutupBaris = function (t, sel) {
      if (t.isi) { t.sel.push(t.isi); t.isi = ''; }
      // Sel yang digabung ke samping disimpan Word sebagai sel kosong.
      if (t.sel.length) t.baris += '<w:tr>' + t.sel.map(function (x, i) { return sel && sel[i] === 2 && !/<w:t[ >]|<w:drawing|<w:object/.test(x) ? '' : '<w:tc>' + x + '</w:tc>'; }).join('') + '</w:tr>';
      t.sel = [];
    };
    var tingkat = function (n) {
      while (tumpuk.length > n) { var t = tumpuk.pop(); tutupBaris(t); if (t.baris) ke('<w:tbl>' + t.baris + '</w:tbl>'); }
      while (tumpuk.length < n) tumpuk.push({ baris: '', sel: [], isi: '' });
    };
    par.forEach(function (x) {
      var n = x.p.dalam > 0 ? Math.min(x.p.dalam, 8) : x.p.tabel ? 1 : 0;
      tingkat(n);
      var t = tumpuk[n - 1];
      if (n && (n === 1 ? x.p.akhirBaris : x.p.akhirBarisDalam)) { tutupBaris(t, x.p.sel); return; }
      ke(x.xml);
      if (n && (n === 1 ? x.tanda === 0x07 : x.p.akhirSel)) { t.sel.push(t.isi); t.isi = ''; }
    });
    tingkat(0);
    return badan;
  };

  /* Penomoran otomatis. */
  var abs = '';
  var num = '';
  (function () {
    var c = fl(73);
    var n = u16(tb, c.fc);
    if (!c.lcb) return;
    var ids = {};
    var o = c.fc + 2 + 28 * n;
    var lvl = function (k) {
      var awal = u32(tb, o);
      var nfc = tb[o + 4];
      var sifatLvl = (tb[o + 5] & 8 ? '<w:lvlRestart w:val="' + tb[o + 26] + '"/>' : '') + (tb[o + 5] & 4 ? '<w:isLgl/>' : '');
      var x = o + 28 + tb[o + 25] + tb[o + 24];
      var hrf = font[sifatHuruf(tb, x - tb[o + 24], x, {}).font];
      var pj = u16(tb, x);
      var teks = '';
      for (var i = 0; i < pj; i++) { var h = u16(tb, x + 2 + 2 * i); teks += h < 9 ? '%' + (h + 1) : String.fromCharCode(h); }
      o = x + 2 + 2 * pj;
      return '<w:lvl w:ilvl="' + k + '"><w:start w:val="' + awal + '"/><w:numFmt w:val="' + (NFC_WORD[nfc] || 'decimal') + '"/>' + sifatLvl + '<w:lvlText w:val="' + xmlAman(teks) + '"/>' + (hrf ? '<w:rPr><w:rFonts w:ascii="' + xmlAman(hrf) + '"/></w:rPr>' : '') + '</w:lvl>';
    };
    for (var i = 0; i < n && o < tb.length; i++) {
      var l = c.fc + 2 + 28 * i;
      ids[u32(tb, l)] = i;
      abs += '<w:abstractNum w:abstractNumId="' + i + '">';
      for (var k = 0, m = tb[l + 26] & 1 ? 1 : 9; k < m; k++) abs += lvl(k);
      abs += '</w:abstractNum>';
    }
    c = fl(74);
    var jm = c.lcb ? u32(tb, c.fc) : 0;
    o = c.fc + 4 + 16 * jm;
    for (var j = 0; j < jm && j < 4096; j++) {
      var f = c.fc + 4 + 16 * j;
      num += '<w:num w:numId="' + (j + 1) + '"><w:abstractNumId w:val="' + (ids[u32(tb, f)] === undefined ? -1 : ids[u32(tb, f)]) + '"/>';
      o += 4;
      for (var z = tb[f + 12]; z > 0 && o < tb.length; z--) {
        var mulai = u32(tb, o);
        var bd = tb[o + 4];
        o += 8;
        num += '<w:lvlOverride w:ilvl="' + (bd & 15) + '">' + (bd & 16 ? '<w:startOverride w:val="' + mulai + '"/>' : '') + (bd & 32 ? lvl(bd & 15) : '') + '</w:lvlOverride>';
      }
      num += '</w:num>';
    }
  })();

  var NS = ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
  tulis('word/document.xml', '<w:document' + NS + '><w:body>' + rakit(bacaRentang(0, ccp(0))) + '</w:body></w:document>');
  tulis('word/styles.xml', '<w:styles' + NS + '>' + gaya.map(function (g, i) {
    if (g.jenis !== 1 && g.jenis !== 2) return '';
    var nama = g.sti >= 1 && g.sti <= 9 ? 'heading ' + g.sti : g.sti === 62 ? 'title' : g.nama;
    var angka = g.p.ilfo !== undefined || g.p.ilvl !== undefined ? '<w:numPr>' + (g.p.ilvl !== undefined ? '<w:ilvl w:val="' + g.p.ilvl + '"/>' : '') + (g.p.ilfo !== undefined ? '<w:numId w:val="' + (g.p.ilfo > 0x7FE ? 0 : g.p.ilfo) + '"/>' : '') + '</w:numPr>' : '';
    g.c.kunci = 'gaya' + i;
    return '<w:style w:type="' + (g.jenis === 1 ? 'paragraph' : 'character') + '" w:styleId="g' + i + '"><w:name w:val="' + xmlAman(nama) + '"/>' + (g.induk !== 0xFFF ? '<w:basedOn w:val="g' + g.induk + '"/>' : '') +
      '<w:pPr>' + angka + (g.p.garisBesar !== undefined ? '<w:outlineLvl w:val="' + g.p.garisBesar + '"/>' : '') + '</w:pPr>' + (g.jenis === 2 ? rPr(g.c, 0) : '') + '</w:style>';
  }).join('') + '</w:styles>');
  tulis('word/numbering.xml', '<w:numbering' + NS + '>' + abs + num + '</w:numbering>');
  tulis('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rel.map(function (x, i) {
    return '<Relationship Id="r' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + x[0] + '" Target="' + xmlAman(x[1]) + '"/>';
  }).join('') + '</Relationships>');
  if (bentukLain) zip['nura/bentuk'] = { metode: 0, data: enk.encode(String(bentukLain)) };
  return zip;
}
