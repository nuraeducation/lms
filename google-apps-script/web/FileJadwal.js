/* ==========================================================================
 * FILE JADWAL
 * Membuka file jadwal di peramban dan mengubahnya menjadi lembar {nama, berkas, baris: [[teks]], gabung} untuk
 * uraiJadwal() (BacaJadwal.js): Excel .xlsx/.xlsm, Excel lama .xls (Excel 95–2003, dan .xls dari aSc TimeTables yang
 * isinya sebenarnya tabel HTML atau XML), OpenDocument .ods, HTML, CSV, serta cetakan PDF dari aSc.
 * Juga membuat contoh Excel bersusunan sama dengan jadwal aSc. Pembuka ZIP, OLE, dan PDF memakai ImporSoal.js,
 * BacaDoc.js, dan BacaPdf.js.
 * ========================================================================== */
var TERIMA_JADWAL = '.xlsx,.xlsm,.xls,.ods,.csv,.htm,.html,.xml,.pdf';
/** Tertulis di bawah setiap lembar contoh; awalan "Petunjuk" membuatnya dilewati saat file dibaca (RE_BISING_JD). */
var PETUNJUK_CONTOH_JADWAL = 'Petunjuk: satu lembar untuk satu kelas, nama kelas di baris paling atas. Isi nama trainer pada hari dan jamnya; mata pelajaran dan ruang boleh ditulis di bawah nama trainer (Alt+Enter). Pekan dan jam di kepala kolom boleh diubah atau ditambah. Sel yang kosong berarti tidak ada kelas.';
var PESAN_FORMAT_JADWAL = 'Gunakan file Excel (.xlsx atau .xls) dari aSc TimeTables, atau PDF cetakannya.';

/* ---------------------------------------------------------------- Tanggal & jam bertipe angka di Excel */
/** Kode format angka Excel → 'tgl', 'jam', 'tgljam', atau ''. */
function jenisFormatJd(id, kode) {
  if ((id >= 14 && id <= 17) || (id >= 27 && id <= 31) || id === 36 || (id >= 50 && id <= 54) || id === 57 || id === 58) return 'tgl';
  if ((id >= 18 && id <= 21) || (id >= 32 && id <= 35) || (id >= 45 && id <= 47) || id === 55 || id === 56) return 'jam';
  if (id === 22) return 'tgljam';
  var k = String(kode || '').split(';')[0].replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/[_*]./g, '');
  if (!k || /^(?:general|standard|umum|@)$/i.test(k)) return '';
  var lama = /\[(?:h+|m+|s+)\]/i.test(k);
  k = k.replace(/\[[^\]]*\]/g, '');
  var jam = lama || /[hs]|am\/pm|a\/p/i.test(k);
  var tgl = /[dy]/i.test(k) || (/m/i.test(k) && !jam);
  return tgl && jam ? 'tgljam' : tgl ? 'tgl' : jam ? 'jam' : '';
}
function angkaExcelJd(v, jenis, d1904) {
  var n = +v;
  if (!jenis || !isFinite(n) || n < 0 || n > 2958466) return String(v);
  var menit = Math.round((n - Math.floor(n)) * 1440);
  var hari = Math.floor(n) + (menit === 1440 ? 1 : 0);
  if (menit === 1440) menit = 0;
  var jam = ('0' + Math.floor(menit / 60)).slice(-2) + ':' + ('0' + menit % 60).slice(-2);
  if (jenis === 'jam' || hari < 1) return jenis === 'tgl' ? String(v) : jam;
  var tgl = new Date((d1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + hari * 86400000).toISOString().slice(0, 10);
  return jenis === 'tgljam' && menit ? tgl + ' ' + jam : tgl;
}

/* ---------------------------------------------------------------- .xlsx */
function acuanSelJd(ref) {
  var m = /^\$?([A-Z]+)\$?(\d+)$/.exec(String(ref || '').toUpperCase());
  return m ? [+m[2] - 1, kolomExcel(m[1])] : null;
}
function lembarXlsxJd(buf) {
  var zip = bacaZip(buf);
  return relasiZip(zip, '').then(function (ra) {
    var wb = cariRelasi(ra, 'officeDocument') || 'xl/workbook.xml';
    return Promise.all([xmlZip(zip, wb), relasiZip(zip, wb)]).then(function (r) {
      if (!r[0]) throw galatImpor('Isi buku kerja Excel tidak ditemukan.', 'XLSX');
      var rel = r[1];
      var d1904 = /^(?:1|true)$/i.test(xAttr(xSatu(r[0].documentElement, 's:workbookPr'), 'date1904') || '');
      var lembar = xSemua(r[0], 's:sheet').map(function (s) {
        var t = rel[xAttr(s, 'r:id')];
        return { nama: s.getAttribute('name') || '', jalur: t ? t.target : '', sembunyi: /hidden/i.test(s.getAttribute('state') || '') };
      }).filter(function (s) { return s.jalur && !s.sembunyi; });
      return Promise.all([
        xmlZip(zip, cariRelasi(rel, 'sharedStrings') || 'xl/sharedStrings.xml').catch(nolImpor),
        xmlZip(zip, cariRelasi(rel, 'styles') || 'xl/styles.xml').catch(nolImpor),
      ].concat(lembar.map(function (s) { return xmlZip(zip, s.jalur); }))).then(function (h) {
        var ss = h[0] ? xAnak(h[0].documentElement, 's:si').map(teksSiXlsx) : [];
        var kode = {};
        var gaya = [];
        if (h[1]) {
          xSemua(h[1], 's:numFmt').forEach(function (f) { kode[xAttr(f, 'numFmtId')] = xAttr(f, 'formatCode'); });
          gaya = xAnak(xSatu(h[1].documentElement, 's:cellXfs'), 's:xf').map(function (x) { var id = +xAttr(x, 'numFmtId') || 0; return jenisFormatJd(id, kode[id]); });
        }
        return lembar.map(function (s, i) { return isiLembarXlsxJd(h[i + 2], s.nama, ss, gaya, d1904); });
      });
    });
  });
}
function isiLembarXlsxJd(dok, nama, ss, gaya, d1904) {
  var L = { nama: nama, baris: [], gabung: [] };
  if (!dok) return L;
  var sembunyi = {};
  xSemua(dok, 's:col').forEach(function (c) { if (/^(?:1|true)$/i.test(xAttr(c, 'hidden') || '')) for (var k = +xAttr(c, 'min'); k <= Math.min(+xAttr(c, 'max'), 600); k++) sembunyi[k - 1] = true; });
  var kini = -1;
  xSemua(dok, 's:row').forEach(function (row) {
    var no = +xAttr(row, 'r');
    kini = no > 0 ? no - 1 : kini + 1;
    if (kini > 5000 || /^(?:1|true)$/i.test(xAttr(row, 'hidden') || '')) return;
    var out = L.baris[kini] = [];
    xAnak(row, 's:c').forEach(function (c, i) {
      var p = acuanSelJd(c.getAttribute('r'));
      var k = p ? p[1] : i;
      if (k > 600 || sembunyi[k]) return;
      var t = c.getAttribute('t');
      var v = xSatu(c, 's:v');
      var isi = v ? v.textContent : '';
      if (t === 's') isi = ss[+isi] || '';
      else if (t === 'inlineStr') isi = teksSiXlsx(xSatu(c, 's:is') || c);
      else if (t === 'd') isi = isi.replace(/T(\d\d:\d\d).*$/, ' $1');
      else if (t === 'b' || t === 'e') isi = '';
      else if (!t || t === 'n') isi = isi === '' ? '' : angkaExcelJd(isi, gaya[+c.getAttribute('s') || 0], d1904);
      out[k] = isi;
    });
  });
  xSemua(dok, 's:mergeCell').forEach(function (m) {
    var a = String(xAttr(m, 'ref') || '').split(':').map(acuanSelJd);
    if (a[0] && a[1]) L.gabung.push([a[0][0], a[0][1], a[1][0], a[1][1]]);
  });
  return rapatkanLembarJd(L);
}
/** Isi lubang larik (baris/kolom yang tidak tertulis di file) dengan sel kosong. */
function rapatkanLembarJd(L) {
  for (var r = 0; r < L.baris.length; r++) {
    var b = L.baris[r] = L.baris[r] || [];
    for (var k = 0; k < b.length; k++) if (b[k] === undefined || b[k] === null) b[k] = '';
  }
  return L;
}

/* ---------------------------------------------------------------- .xls (Excel 5–2003, BIFF) */
function lembarXlsJd(ole) {
  var u8 = (ole.workbook || ole.book).baca();
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  var u16 = function (o) { return o + 2 <= u8.length ? dv.getUint16(o, true) : 0; };
  var u32 = function (o) { return o + 4 <= u8.length ? dv.getUint32(o, true) : 0; };
  var biff8 = u16(4) !== 0x0500;
  /** Pembaca teks yang meloncati batas rekaman CONTINUE: potong = [[awal, akhir], …]. */
  var pembaca = function (potong) {
    var i = 0;
    var o = potong[0][0];
    var maju = function () { while (i < potong.length - 1 && o >= potong[i][1]) { i++; o = potong[i][0]; return true; } return false; };
    var bita = function () { maju(); return u8[o++] || 0; };
    var b16 = function () { var a = bita(); return a | (bita() << 8); };
    return {
      habis: function () { return i >= potong.length - 1 && o >= potong[potong.length - 1][1]; },
      b16: b16,
      teks: function (n) {
        var f = bita();
        var lebar = f & 1;
        var gaya = f & 8 ? b16() : 0;
        var ekstra = f & 4 ? b16() | (b16() << 16) : 0;
        var s = '';
        for (var k = 0; k < n; k++) {
          if (maju()) lebar = u8[o++] & 1; // bagian lanjutan diawali tanda lebar hurufnya sendiri
          var c = u8[o++] || 0;
          if (lebar) c |= (u8[o++] || 0) << 8;
          s += String.fromCharCode(c);
        }
        for (var lewat = gaya * 4 + ekstra; lewat > 0; lewat--) bita();
        return s;
      },
    };
  };
  var teks8 = function (o, n) { var s = ''; for (var i = 0; i < n; i++) { var c = u8[o + i] || 0; s += c >= 0x80 && c < 0xa0 ? CP1252_ATAS.charAt(c - 0x80) : String.fromCharCode(c); } return s; };
  var teks = function (o, akhir, kecil) {
    var n = kecil ? u8[o] : u16(o);
    o += kecil ? 1 : 2;
    return biff8 ? pembaca([[o, akhir]]).teks(n) : teks8(o, Math.min(n, akhir - o));
  };
  var ss = [];
  var format = {};
  var xf = [];
  var d1904 = false;
  var daftar = [];
  var o = 0;
  for (; o + 4 <= u8.length; ) {
    var jenis = u16(o);
    var a = o + 4;
    var z = a + u16(o + 2);
    if (jenis === 0x2F) throw galatImpor('File Excel ini dikunci kata sandi. Buka di Excel, hapus kata sandinya, simpan, lalu unggah lagi.', 'SANDI');
    if (jenis === 0x22) d1904 = u16(a) === 1;
    else if (jenis === 0x85) { if (!(u8[a + 4] & 3) && !u8[a + 5]) daftar.push({ awal: u32(a), nama: teks(a + 6, z, true) }); }
    else if (jenis === 0x41E) format[u16(a)] = teks(a + 2, z, !biff8);
    else if (jenis === 0xE0) xf.push(u16(a + 2));
    else if (jenis === 0xFC) {
      var potong = [[a + 8, z]];
      while (u16(z) === 0x3C) { potong.push([z + 4, z + 4 + u16(z + 2)]); z += 4 + u16(z + 2); }
      var p = pembaca(potong);
      for (var n = u32(a + 4); n > 0 && !p.habis(); n--) ss.push(p.teks(p.b16()));
    } else if (jenis === 0x0A) break;
    o = z;
  }
  var gaya = xf.map(function (id) { return jenisFormatJd(id, format[id]); });
  var rk = function (o) {
    var v = u32(o);
    var x;
    if (v & 2) x = (v | 0) >> 2;
    else { var b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); x = b.getFloat64(0, true); }
    return v & 1 ? x / 100 : x;
  };
  return daftar.map(function (d) {
    var L = { nama: d.nama, baris: [], gabung: [] };
    var taruh = function (r, k, v) { if (r <= 5000 && k <= 600) (L.baris[r] = L.baris[r] || [])[k] = v; };
    var rumus = null;
    var dalam = 0;
    for (var o = d.awal; o + 4 <= u8.length; ) {
      var j = u16(o);
      var a = o + 4;
      var z = a + u16(o + 2);
      var r = u16(a);
      var k = u16(a + 2);
      var g = gaya[u16(a + 4)];
      if (j === 0x809) dalam++;
      else if (j === 0x0A) { if (--dalam <= 0) break; }
      else if (dalam > 1) { /* bagan yang tertanam di lembar */ }
      else if (j === 0xFD) taruh(r, k, ss[u32(a + 6)] || '');
      else if (j === 0x204 || j === 0xD6) taruh(r, k, teks(a + 6, z, false));
      else if (j === 0x203) taruh(r, k, angkaExcelJd(dv.getFloat64(a + 6, true), g, d1904));
      else if (j === 0x27E) taruh(r, k, angkaExcelJd(rk(a + 6), g, d1904));
      else if (j === 0xBD) for (var n = 0; a + 4 + 6 * n + 6 <= z - 2; n++) taruh(r, k + n, angkaExcelJd(rk(a + 4 + 6 * n + 2), gaya[u16(a + 4 + 6 * n)], d1904));
      else if (j === 0x06) {
        if (u16(a + 12) === 0xFFFF) rumus = u8[a + 6] === 0 ? [r, k] : null;
        else taruh(r, k, angkaExcelJd(dv.getFloat64(a + 6, true), g, d1904));
      } else if (j === 0x207 && rumus) { taruh(rumus[0], rumus[1], teks(a, z, false)); rumus = null; }
      else if (j === 0xE5) for (var m = 0; m < r; m++) { var q = a + 2 + 8 * m; L.gabung.push([u16(q), u16(q + 4), u16(q + 2), u16(q + 6)]); }
      o = z;
    }
    return rapatkanLembarJd(L);
  });
}

/* ---------------------------------------------------------------- HTML (ekspor aSc "XLS"/"HTML", simpan sebagai halaman web) */
var BLOK_HTML_JD = /^(?:ADDRESS|ARTICLE|BLOCKQUOTE|CAPTION|CENTER|DD|DIV|DL|DT|FIELDSET|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|OL|P|PRE|SECTION|TABLE|TBODY|TD|TH|THEAD|TFOOT|TR|UL)$/;
function teksHtmlJd(el) {
  var out = '';
  var jalan = function (n) {
    for (var c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) out += c.nodeValue.replace(/\s+/g, ' ');
      else if (c.nodeType === 1) {
        var tag = c.tagName.toUpperCase();
        if (/^(?:SCRIPT|STYLE|TITLE|HEAD|TEMPLATE|NOSCRIPT)$/.test(tag) || /display\s*:\s*none/i.test(c.getAttribute('style') || '')) continue;
        if (tag === 'BR') { out += '\n'; continue; }
        var blok = BLOK_HTML_JD.test(tag);
        if (blok) out += '\n';
        jalan(c);
        if (blok) out += '\n';
      }
    }
  };
  jalan(el);
  return out;
}
function lembarHtmlJd(teks, nama) {
  var dok = new DOMParser().parseFromString(teks, 'text/html');
  var L = { nama: '', berkas: nama, baris: [], gabung: [] };
  var tulisan = '';
  var tutup = function () { rapiSelJd(tulisan).split('\n').forEach(function (t) { if (t) L.baris.push([t]); }); tulisan = ''; };
  var tabel = function (t) {
    // Tabel yang memuat tabel jadwal lain hanya mengatur tata letak halaman: isinya dibaca satu per satu.
    var anak = Array.prototype.filter.call(t.querySelectorAll('table'), function (x) { return x.rows.length >= 2 && Math.max.apply(null, Array.prototype.map.call(x.rows, function (r) { return r.cells.length; })) >= 3; });
    if (anak.length) { Array.prototype.forEach.call(t.rows, function (r) { Array.prototype.forEach.call(r.cells, function (c) { jalan(c); tutup(); }); }); return; }
    var dasar = L.baris.length;
    if (t.caption) L.baris.push([teksHtmlJd(t.caption)]);
    dasar = L.baris.length;
    var isi = [];
    Array.prototype.forEach.call(t.rows, function (r, i) {
      isi[i] = isi[i] || [];
      var k = 0;
      Array.prototype.forEach.call(r.cells, function (c) {
        while (isi[i][k] !== undefined) k++;
        var kol = Math.max(1, Math.min(c.colSpan || 1, 400));
        var bar = c.rowSpan === 0 ? t.rows.length - i : Math.max(1, Math.min(c.rowSpan || 1, t.rows.length - i));
        for (var a = 0; a < bar; a++) { isi[i + a] = isi[i + a] || []; for (var b = 0; b < kol; b++) isi[i + a][k + b] = a || b ? '' : teksHtmlJd(c); }
        if (kol > 1 || bar > 1) L.gabung.push([dasar + i, k, dasar + i + bar - 1, k + kol - 1]);
        k += kol;
      });
    });
    isi.forEach(function (b) { L.baris.push(b); });
    L.baris.push([]);
  };
  var jalan = function (n) {
    for (var c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) tulisan += c.nodeValue.replace(/\s+/g, ' ');
      else if (c.nodeType === 1) {
        var tag = c.tagName.toUpperCase();
        if (tag === 'TABLE') { tutup(); tabel(c); }
        else if (tag === 'BR') tulisan += '\n';
        else if (!/^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(tag) && !/display\s*:\s*none/i.test(c.getAttribute('style') || '')) {
          var blok = BLOK_HTML_JD.test(tag);
          if (blok) tutup();
          jalan(c);
          if (blok) tutup();
        }
      }
    }
  };
  jalan(dok.body || dok.documentElement);
  tutup();
  // Judul dokumen dipakai bila tabelnya sendiri tidak menyebut nama kelas.
  L.nama = rapiSelJd(dok.title || '').split('\n')[0].slice(0, 80);
  return [rapatkanLembarJd(L)];
}

/* ---------------------------------------------------------------- XML Spreadsheet 2003 & OpenDocument */
function atributJd(el, nama) {
  for (var i = 0; i < el.attributes.length; i++) if (el.attributes[i].localName === nama) return el.attributes[i].value;
  return '';
}
function anakBernamaJd(el, nama) {
  var out = [];
  for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === nama) out.push(c);
  return out;
}
function lembarXml2003Jd(teks) {
  var dok = new DOMParser().parseFromString(teks, 'application/xml');
  if (dok.getElementsByTagName('parsererror').length) return null;
  return Array.prototype.map.call(dok.getElementsByTagNameNS('*', 'Worksheet'), function (w) {
    var L = { nama: atributJd(w, 'Name'), baris: [], gabung: [] };
    var r = -1;
    var tabel = anakBernamaJd(w, 'Table')[0];
    (tabel ? anakBernamaJd(tabel, 'Row') : []).forEach(function (row) {
      r = +atributJd(row, 'Index') ? +atributJd(row, 'Index') - 1 : r + 1;
      if (r > 5000) return;
      var k = -1;
      var b = L.baris[r] = L.baris[r] || [];
      anakBernamaJd(row, 'Cell').forEach(function (c) {
        k = +atributJd(c, 'Index') ? +atributJd(c, 'Index') - 1 : k + 1;
        var d = anakBernamaJd(c, 'Data')[0];
        var isi = d ? d.textContent : '';
        if (d && atributJd(d, 'Type') === 'DateTime') isi = isi.replace(/^1899-12-3[01]T(\d\d:\d\d).*$/, '$1').replace(/T00:00(?::00)?.*$/, '').replace(/T(\d\d:\d\d).*$/, ' $1');
        b[k] = isi;
        var kol = +atributJd(c, 'MergeAcross') || 0;
        var bar = +atributJd(c, 'MergeDown') || 0;
        if (kol || bar) L.gabung.push([r, k, r + bar, k + kol]);
        k += kol;
      });
    });
    return rapatkanLembarJd(L);
  });
}
function lembarOdsJd(buf) {
  return xmlZip(bacaZip(buf), 'content.xml').then(function (dok) {
    if (!dok) throw galatImpor('Isi file OpenDocument tidak ditemukan.', 'ODS');
    return Array.prototype.map.call(dok.getElementsByTagNameNS('*', 'table'), function (t) {
      var L = { nama: atributJd(t, 'name'), baris: [], gabung: [] };
      var r = 0;
      Array.prototype.forEach.call(t.getElementsByTagNameNS('*', 'table-row'), function (row) {
        var ulangBaris = Math.max(1, +atributJd(row, 'number-rows-repeated') || 1);
        var b = [];
        var k = 0;
        for (var c = row.firstElementChild; c; c = c.nextElementSibling) {
          if (c.localName !== 'table-cell' && c.localName !== 'covered-table-cell') continue;
          var n = Math.max(1, +atributJd(c, 'number-columns-repeated') || 1);
          var isi = anakBernamaJd(c, 'p').map(function (p) { return p.textContent; }).join('\n');
          var jenis = atributJd(c, 'value-type');
          var jam = /^PT(\d+)H(\d+)M/.exec(atributJd(c, 'time-value'));
          if (jenis === 'date') isi = atributJd(c, 'date-value').replace(/T00:00(?::00)?.*$/, '').replace(/T(\d\d:\d\d).*$/, ' $1');
          else if (jenis === 'time' && jam) isi = ('0' + jam[1]).slice(-2) + ':' + ('0' + jam[2]).slice(-2);
          var kol = +atributJd(c, 'number-columns-spanned') || 1;
          var bar = +atributJd(c, 'number-rows-spanned') || 1;
          if (kol > 1 || bar > 1) L.gabung.push([r, k, r + bar - 1, k + kol - 1]);
          for (var i = 0; i < n && k < 600; i++) b[k++] = isi;
        }
        while (b.length && !b[b.length - 1]) b.pop();
        for (var u = 0; u < (b.length ? Math.min(ulangBaris, 400) : 1) && r < 5000; u++) L.baris[r + u] = b.slice();
        r += ulangBaris;
      });
      return rapatkanLembarJd(L);
    }).filter(function (L) { return L.baris.length < 5001; });
  });
}

/* ---------------------------------------------------------------- PDF cetakan aSc */
function lembarPdfJd(buf, kabar) {
  return bukaPdf(buf).then(function (x) {
    var out = [];
    var foto = 0;
    var satu = function (no) {
      if (no > x.dok.numPages) return Promise.resolve();
      kabar('Membaca PDF halaman ' + no + ' dari ' + x.dok.numPages + '…');
      return x.dok.getPage(no).then(function (page) {
        return page.getOperatorList({ annotationMode: 0 }).then(function (ol) {
          var font = function (id) { try { return page.commonObjs.get(id); } catch (e) { return null; } };
          var hal = isiHalamanPdf(x.lib.OPS, ol, font, page.getViewport({ scale: 1 }));
          var putar = Object.keys(hal.putar).sort(function (a, b) { return hal.putar[b] - hal.putar[a]; })[0];
          if (putar && hal.putar[putar] > hal.huruf.length) hal = isiHalamanPdf(x.lib.OPS, ol, font, page.getViewport({ scale: 1, rotation: (page.rotate + +putar) % 360 }));
          if (hal.huruf.length < 10 && hal.citra.length) foto++;
          out = out.concat(lembarHalamanPdfJd(hal, no));
          page.cleanup();
          return satu(no + 1);
        });
      });
    };
    return satu(1).then(function () {
      if (!out.length) throw galatImpor(foto ? 'PDF ini hanya berisi gambar (hasil pindai), jadi tulisannya tidak dapat dibaca. ' + PESAN_FORMAT_JADWAL : 'Tabel jadwal tidak ditemukan di PDF ini. ' + PESAN_FORMAT_JADWAL, 'JADWAL');
      return out;
    });
  }, function (e) { throw e && e.kode === 'PDFJS' ? galatImpor('Browser ini terlalu lama untuk membaca PDF. Unggah file Excel jadwalnya, atau perbarui browser Anda.', 'JADWAL') : galatPdf(e); });
}
/** Satu halaman PDF → lembar: setiap tabel bergaris beserta tulisan di atasnya (nama kelas) dan di bawahnya. */
function lembarHalamanPdfJd(hal, no) {
  var pot = potonganPdf(hal.huruf.filter(function (c) { return !c.gaib; }));
  var tabel = tabelPdf(hal).filter(function (t) { return t.xs.length > 2 && t.ys.length > 2; }).sort(function (a, b) { return a.k.y0 - b.k.y0 || a.k.x0 - b.k.x0; });
  var tengah = function (p) { return { x: (p.x0 + p.x1) / 2, y: p.y - 0.3 * p.s }; };
  var dipakai = [];
  var keluar = tabel.map(function (t) {
    var L = { nama: '', baris: [], gabung: [], kisi: [] };
    var R = t.ys.length - 1;
    var K = t.xs.length - 1;
    var letak = function (nilai, v) { for (var i = 0; i + 1 < nilai.length; i++) if (v >= nilai[i] - 1 && v < nilai[i + 1]) return i; return -1; };
    for (var r = 0; r < R; r++) { L.kisi.push([]); for (var k = 0; k < K; k++) L.kisi[r].push([]); }
    pot.forEach(function (p) {
      var q = tengah(p);
      var r = letak(t.ys, q.y);
      var k = letak(t.xs, q.x);
      if (r < 0 || k < 0) return;
      L.kisi[r][k].push(p);
      dipakai.push(p);
    });
    // Garis pemisah yang tidak ada di antara dua sel berarti sel itu bergabung (mis. les yang melewati dua kolom jam).
    var garisH = t.garis.filter(function (g) { return g.jenis === 'H'; });
    var tertutup = function (daftar, letakGaris, titik, a, b, x0, x1) {
      var n = 0;
      daftar.forEach(function (g) { if (Math.abs(g[letakGaris] - titik) < 4) n += Math.max(0, Math.min(g[x1], b) - Math.max(g[x0], a)); });
      return n > 0.5 * (b - a);
    };
    var teks = L.kisi.map(function (b) {
      return b.map(function (isi) { return larikPdf(isi).map(teksLarik).join('\n'); });
    });
    for (r = 0; r < R; r++) {
      for (k = 0; k < K; k++) {
        if (!teks[r][k]) continue;
        var k0 = k;
        var k1 = k;
        while (k0 > 0 && !teks[r][k0 - 1] && !tertutup(t.V, 'x', t.xs[k0], t.ys[r], t.ys[r + 1], 'y0', 'y1')) k0--;
        while (k1 + 1 < K && !teks[r][k1 + 1] && !tertutup(t.V, 'x', t.xs[k1 + 1], t.ys[r], t.ys[r + 1], 'y0', 'y1')) k1++;
        var r1 = r;
        while (k0 === k1 && r1 + 1 < R && !teks[r1 + 1][k] && !tertutup(garisH, 'y', t.ys[r1 + 1], t.xs[k], t.xs[k + 1], 'x0', 'x1')) r1++;
        if (k0 === k1 && r1 === r) continue;
        if (k0 < k) { teks[r][k0] = teks[r][k]; teks[r][k] = ''; }
        L.gabung.push([r, k0, r1, k1]);
        k = k1;
      }
    }
    L.teks = teks;
    L.k = t.k;
    return L;
  });
  if (!keluar.length) return lembarTanpaGarisJd(pot, no);
  // Tulisan di luar tabel: judul ada di atas tabel terdekat di bawahnya.
  var sisa = larikPdf(pot.filter(function (p) { return dipakai.indexOf(p) < 0; }));
  return keluar.map(function (L, i) {
    var atas = [];
    var bawah = [];
    sisa.forEach(function (l) {
      if (l.x1 < L.k.x0 - 20 || l.x0 > L.k.x1 + 20) return;
      var berikut = keluar.filter(function (x) { return x.k.y0 >= l.y - 3 && !(l.x1 < x.k.x0 - 20 || l.x0 > x.k.x1 + 20); })[0];
      if (berikut === L) atas.push([teksLarik(l)]);
      else if (!berikut && i === keluar.length - 1) bawah.push([teksLarik(l)]);
    });
    return { nama: '', halaman: no, baris: atas.concat(L.teks, bawah), gabung: L.gabung.map(function (g) { return [g[0] + atas.length, g[1], g[2] + atas.length, g[3]]; }) };
  });
}

/** Halaman PDF yang tabelnya tidak bergaris: kolom dikenali dari letak tulisan yang berjajar di baris-barisnya. */
function lembarTanpaGarisJd(pot, no) {
  var larik = larikPdf(pot);
  var kolom = [];
  larik.filter(function (l) { return l.pot.length >= 3; }).forEach(function (l) {
    l.pot.forEach(function (p) {
      var k = { x0: p.x0, x1: p.x1 };
      kolom = kolom.filter(function (q) { if (q.x1 < k.x0 - 2 || q.x0 > k.x1 + 2) return true; k.x0 = Math.min(k.x0, q.x0); k.x1 = Math.max(k.x1, q.x1); return false; });
      kolom.push(k);
    });
  });
  kolom.sort(function (a, b) { return a.x0 - b.x0; });
  if (kolom.length < 3 || !larik.some(function (l) { return hariDiDalamJd(teksLarik(l)); })) return [];
  var baris = larik.map(function (l) {
    var out = kolom.map(function () { return ''; });
    l.pot.slice().sort(function (a, b) { return a.x0 - b.x0; }).forEach(function (p) {
      var x = (p.x0 + p.x1) / 2;
      var i = 0;
      kolom.forEach(function (k, n) { if (Math.abs((k.x0 + k.x1) / 2 - x) < Math.abs((kolom[i].x0 + kolom[i].x1) / 2 - x)) i = n; });
      if (l.pot.length > 1) kolom.forEach(function (k, n) { if (x >= k.x0 && x <= k.x1) i = n; });
      out[i] = out[i] ? out[i] + ' ' + teksPotongan(p) : teksPotongan(p);
    });
    return out;
  });
  return [{ nama: '', halaman: no, baris: baris, gabung: [] }];
}

/* ---------------------------------------------------------------- Membuka file apa pun */
function lembarFileJadwal(f, kabar) {
  kabar = kabar || function () {};
  if (!f.size) return Promise.reject(galatImpor('File "' + f.name + '" kosong.'));
  var eks = eksFileImpor(f.name);
  return bacaBufferImpor(f).then(function (buf) {
    var jenis = jenisIsiImpor(buf, eks);
    if (jenis === 'xlsx') return lembarXlsxJd(buf);
    if (jenis === 'ods') return lembarOdsJd(buf);
    if (jenis === 'pdf') return lembarPdfJd(buf, kabar);
    if (jenis === 'ole') {
      var ole = null;
      try { ole = bukaOle(buf); } catch (e) { ole = null; }
      if (ole && ole.encryptedpackage) throw galatImpor('File ini dikunci kata sandi. Buka di Excel, hapus kata sandinya, simpan, lalu unggah lagi.', 'SANDI');
      if (ole && (ole.workbook || ole.book)) return lembarXlsJd(ole);
      throw galatImpor('File "' + f.name + '" bukan file Excel. ' + PESAN_FORMAT_JADWAL);
    }
    if (/^(?:docx|rtf|pptx|odt|odp|zip|png|jpg|gif|webp|heic|bmp)$/.test(jenis)) throw galatImpor((/^(?:png|jpg|gif|webp|heic|bmp)$/.test(jenis) ? 'Foto atau tangkapan layar jadwal tidak dapat dibaca. ' : 'File "' + f.name + '" bukan file Excel. ') + PESAN_FORMAT_JADWAL);
    var teks = teksBuffer(buf);
    if (/<Workbook[\s>]/.test(teks.slice(0, 4000)) && /schemas-microsoft-com:office:spreadsheet/.test(teks)) { var x = lembarXml2003Jd(teks); if (x) return x; }
    if (jenis === 'html' || jenis === 'mht' || /<table[\s>]/i.test(teks)) {
      if (jenis === 'mht') throw galatImpor('File ini halaman web arsip (.mht). Buka di Excel, simpan sebagai .xlsx, lalu unggah lagi.');
      return lembarHtmlJd(teks, f.name);
    }
    if (eks === 'csv' || eks === 'txt' || eks === 'xls' || eks === 'tsv') return [rapatkanLembarJd({ nama: '', baris: barisCsvImpor(teks), gabung: [] })];
    throw galatImpor('File "' + f.name + '" tidak dapat dibaca sebagai jadwal. ' + PESAN_FORMAT_JADWAL);
  }).then(function (lembar) {
    lembar.forEach(function (L) { L.berkas = f.name; });
    return lembar;
  });
}
/** Buka satu atau beberapa file (aSc mengekspor satu file per kelas) → semua lembarnya. */
function lembarBanyakFileJadwal(daftar, kabar) {
  var files = Array.prototype.slice.call(daftar);
  var out = [];
  return files.reduce(function (p, f) {
    return p.then(function () {
      return lembarFileJadwal(f, kabar).then(function (l) { out = out.concat(l); }, function (e) {
        throw files.length > 1 ? galatImpor(f.name + ': ' + e.message, e.kode) : e;
      });
    });
  }, Promise.resolve()).then(function () { return out; });
}

/* ---------------------------------------------------------------- Membuat file Excel bersusunan jadwal aSc */
function hurufKolomJd(k) { var s = ''; for (k++; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; }
/** Nama lembar Excel: paling panjang 31 huruf, tanpa []:*?/\ dan tidak kembar. */
function namaLembarJd(nama, pernah) {
  var n = String(nama || 'Kelas').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Kelas';
  for (var i = 2, dasar = n; pernah[n.toLowerCase()]; i++) n = dasar.slice(0, 31 - String(i).length - 1) + ' ' + i;
  pernah[n.toLowerCase()] = true;
  return n;
}
/**
 * Berkas .xlsx bersusunan jadwal aSc: satu lembar per kelas, baris Senin–Minggu, kolom pekan + jam.
 * d = {lembaga, kelas: [{nama, isi: {'hari|kolom': teks}}], kolom: [{judul, jam}], trainer: [nama], petunjuk}. → Blob
 */
function xlsxJadwal(d) {
  var x = xmlAman;
  var pernah = { daftar: true };
  var lembar = d.kelas.map(function (k) { return namaLembarJd(k.nama, pernah); });
  var nK = d.kolom.length;
  var akhir = hurufKolomJd(nK);
  var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var sel = function (r, k, gaya, isi) { return '<c r="' + hurufKolomJd(k) + r + '" s="' + gaya + '"' + (isi ? ' t="inlineStr"><is><t xml:space="preserve">' + x(isi) + '</t></is></c>' : '/>'); };
  var isiLembar = function (k) {
    var baris = '<row r="1" ht="36" customHeight="1">' + sel(1, 0, 1, k.nama) + '</row><row r="2" ht="18" customHeight="1">' + sel(2, 0, 2, d.lembaga || '') + '</row>' +
      '<row r="3" ht="54" customHeight="1">' + sel(3, 0, 3, '') + d.kolom.map(function (c, i) { return sel(3, i + 1, 3, c.judul + '\n' + c.jam); }).join('') + '</row>' +
      [1, 2, 3, 4, 5, 6, 7].map(function (h) {
        return '<row r="' + (h + 3) + '" ht="44" customHeight="1">' + sel(h + 3, 0, 4, NAMA_HARI_JD[h]) + d.kolom.map(function (c, i) { return sel(h + 3, i + 1, 5, (k.isi && k.isi[h + '|' + i]) || ''); }).join('') + '</row>';
      }).join('') + (d.petunjuk ? '<row r="12" ht="48" customHeight="1">' + sel(12, 0, 6, d.petunjuk) + '</row>' : '');
    return XML_AWAL + '<worksheet ' + NS + '><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
      '<cols><col min="1" max="1" width="13" customWidth="1"/><col min="2" max="' + (nK + 1) + '" width="25" customWidth="1"/></cols><sheetData>' + baris + '</sheetData>' +
      '<mergeCells count="' + (d.petunjuk ? 3 : 2) + '"><mergeCell ref="A1:' + akhir + '1"/><mergeCell ref="A2:' + akhir + '2"/>' + (d.petunjuk ? '<mergeCell ref="A12:' + akhir + '12"/>' : '') + '</mergeCells>' +
      '<conditionalFormatting sqref="B4:' + akhir + '10"><cfRule type="expression" dxfId="0" priority="1"><formula>LEN(B4)&gt;0</formula></cfRule></conditionalFormatting>' +
      (d.trainer && d.trainer.length ? '<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="B4:' + akhir + '10"><formula1>Daftar!$A$1:$A$' + d.trainer.length + '</formula1></dataValidation></dataValidations>' : '') +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/></worksheet>';
  };
  var garis = '<border><left style="thin"><color rgb="FF444444"/></left><right style="thin"><color rgb="FF444444"/></right><top style="thin"><color rgb="FF444444"/></top><bottom style="thin"><color rgb="FF444444"/></bottom><diagonal/></border>';
  var rata = function (h, v) { return '<alignment horizontal="' + h + '" vertical="' + v + '" wrapText="1"/>'; };
  var gaya = XML_AWAL + '<styleSheet ' + NS + '><fonts count="7"><font><sz val="11"/><name val="Calibri"/></font><font><b/><i/><sz val="24"/><name val="Calibri"/></font><font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font><font><sz val="12"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF667085"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + garis + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    [[1, 0, 'center', 'center'], [2, 0, 'center', 'center'], [3, 1, 'center', 'center'], [4, 1, 'center', 'center'], [5, 1, 'right', 'top'], [6, 0, 'left', 'top']].map(function (g) {
      return '<xf numFmtId="49" fontId="' + g[0] + '" fillId="0" borderId="' + g[1] + '" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">' + rata(g[2], g[3]) + '</xf>';
    }).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFE3F4EE"/><bgColor rgb="FFE3F4EE"/></patternFill></fill></dxf></dxfs></styleSheet>';
  var berkas = [];
  var daftar = d.trainer && d.trainer.length;
  var n = lembar.length + (daftar ? 1 : 0);
  berkas.push({ nama: '[Content_Types].xml', isi: XML_AWAL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    Array.apply(null, Array(n)).map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' });
  berkas.push({ nama: '_rels/.rels', isi: XML_AWAL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
  berkas.push({ nama: 'xl/workbook.xml', isi: XML_AWAL + '<workbook ' + NS + ' xmlns:r="' + REL + '"><sheets>' + lembar.map(function (l, i) { return '<sheet name="' + x(l) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + (daftar ? '<sheet name="Daftar" sheetId="' + n + '" state="hidden" r:id="rId' + n + '"/>' : '') + '</sheets></workbook>' });
  berkas.push({ nama: 'xl/_rels/workbook.xml.rels', isi: XML_AWAL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + Array.apply(null, Array(n)).map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (n + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>' });
  berkas.push({ nama: 'xl/styles.xml', isi: gaya });
  d.kelas.forEach(function (k, i) { berkas.push({ nama: 'xl/worksheets/sheet' + (i + 1) + '.xml', isi: isiLembar(k) }); });
  if (daftar) berkas.push({ nama: 'xl/worksheets/sheet' + n + '.xml', isi: XML_AWAL + '<worksheet ' + NS + '><sheetData>' + d.trainer.map(function (t, i) { return '<row r="' + (i + 1) + '">' + sel(i + 1, 0, 0, t) + '</row>'; }).join('') + '</sheetData></worksheet>' });
  return zipSimpanImpor(berkas, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
