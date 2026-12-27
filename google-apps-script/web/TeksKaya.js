/* ==========================================================================
 * TEKS SOAL: rumus, pangkat/indeks, tebal/miring, tabel, dan gambar di dalam teks
 * Aturan penulisannya sama dengan model CBT Try Out:
 *   $\frac{1}{2}$ atau $$…$$        rumus (LaTeX), ditampilkan dengan KaTeX
 *   H<sub>2</sub>O, x<sup>2</sup>   indeks & pangkat; juga <b>, <i>, <u>
 *   [GAMBAR 1], [GAMBAR 2], …       letak gambar di pertanyaan, pilihan, atau pembahasan ([GAMBAR] = gambar berikutnya)
 *   | sel | sel |                   baris tabel
 * Teks lain selalu diamankan (esc), jadi isi file yang diunggah tidak dapat menyisipkan HTML atau skrip.
 * ========================================================================== */

/** Folder pustaka (pdf.js, KaTeX) di situs LMS; halaman yang disajikan Apps Script mengambilnya dari situs yang sama. */
var ALAMAT_PUSTAKA = window.NURA_PUSTAKA !== undefined ? window.NURA_PUSTAKA : 'pustaka/';

/* ---------------------------------------------------------------- Rumus */
var janjiKatex = null;
var KATEX = null;
/** Muat KaTeX sekali (±280 KB, hanya bila ada rumus). Gagal → rumus tetap terbaca sebagai teks biasa. */
function muatKatex() {
  if (janjiKatex) return janjiKatex;
  if (!ALAMAT_PUSTAKA) return Promise.reject(new Error('Pustaka rumus tidak tersedia.'));
  // Gaya dimuat bersamaan; rumus baru dipasang setelah keduanya siap agar tidak sempat tampil berantakan.
  var gaya = new Promise(function (ok, gagal) {
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = ALAMAT_PUSTAKA + 'katex/katex.min.css';
    l.onload = ok;
    l.onerror = function () { l.remove(); gagal(new Error('Gaya rumus tidak dapat dimuat.')); };
    document.head.appendChild(l);
  });
  var kode = new Promise(function (ok, gagal) {
    var s = document.createElement('script');
    s.src = ALAMAT_PUSTAKA + 'katex/katex.min.js';
    s.onload = ok;
    s.onerror = function () { s.remove(); gagal(new Error('Pustaka rumus tidak dapat dimuat.')); };
    document.head.appendChild(s);
  });
  janjiKatex = Promise.all([gaya, kode]).then(function () {
    if (!window.katex) throw new Error('Pustaka rumus tidak dapat dimuat.');
    KATEX = window.katex;
    return KATEX;
  });
  janjiKatex.catch(function () { setTimeout(function () { janjiKatex = null; }, 15000); });
  return janjiKatex;
}

var SIMBOL_LATEX = {
  times: '×', div: '÷', cdot: '·', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '•', le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠',
  approx: '≈', equiv: '≡', cong: '≅', sim: '∼', simeq: '≃', propto: '∝', ll: '≪', gg: '≫', infty: '∞', partial: '∂', nabla: '∇', angle: '∠', triangle: '△', square: '□', degree: '°',
  perp: '⊥', parallel: '∥', mid: '|', in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃',
  neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', oplus: '⊕', otimes: '⊗', to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Longrightarrow: '⇒',
  Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', uparrow: '↑', downarrow: '↓', rightleftharpoons: '⇌', mapsto: '↦', sum: '∑', prod: '∏', int: '∫', iint: '∬', oint: '∮', ldots: '…', cdots: '⋯', dots: '…', vdots: '⋮',
  prime: '′', therefore: '∴', because: '∵', ell: 'ℓ', hbar: 'ℏ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', vert: '|', Vert: '‖', backslash: '\\',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ',
  sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  quad: '  ', qquad: '    ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '%': '%', '{': '{', '}': '}', '$': '$', '&': '&', '#': '#', _: '_', '|': '‖', '\\': '\u0001',
};
var AKSEN_LATEX = { overline: '\u0305', bar: '\u0304', hat: '\u0302', widehat: '\u0302', tilde: '\u0303', widetilde: '\u0303', vec: '\u20d7', overrightarrow: '\u20d7', dot: '\u0307', ddot: '\u0308', underline: '\u0332' };
var PANGKAT_UNICODE = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' };
var INDEKS_UNICODE = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎' };

/**
 * LaTeX → bentuk yang tetap terbaca tanpa pustaka rumus: \frac{a}{b} → a/b, \sqrt{x+1} → √(x+1), x^{2} → x².
 * html = true: pangkat/indeks memakai <sup>/<sub> (hasilnya sudah diamankan); selain itu teks biasa.
 */
function latexKeTeks(latex, html) {
  var s = String(latex || '');
  var p = 0;
  var aman = function (t) { return html ? esc(t) : t; };
  var panjang = function (t) { return String(t).replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').replace(/[\u0300-\u036f\u20d0-\u20ff]/g, '').length; };
  var kurung = function (t) { return panjang(t) > 1 && !/^(?:[\d.,]+|[A-Za-zα-ωΑ-Ω]+|\([^()]*\))$/.test(t) ? '(' + t + ')' : t; };
  var skrip = function (t, atas) {
    if (!t) return '';
    if (html) return '<' + (atas ? 'sup' : 'sub') + '>' + t + '</' + (atas ? 'sup' : 'sub') + '>';
    var peta = atas ? PANGKAT_UNICODE : INDEKS_UNICODE;
    var bisa = t.split('').every(function (c) { return peta[c] !== undefined; });
    return bisa ? t.split('').map(function (c) { return peta[c]; }).join('') : (atas ? '^' : '_') + (t.length > 1 ? '(' + t + ')' : t);
  };
  var lewatiSpasi = function () { while (p < s.length && /\s/.test(s.charAt(p))) p++; };
  /** Satu argumen: {…} atau satu huruf/perintah. */
  var argumen = function () {
    lewatiSpasi();
    if (s.charAt(p) === '{') { p++; return isi('}'); }
    return satu();
  };
  var mentah = function () {
    lewatiSpasi();
    if (s.charAt(p) !== '{') return '';
    var dalam = 0;
    var awal = p + 1;
    for (; p < s.length; p++) {
      var c = s.charAt(p);
      if (c === '\\') p++;
      else if (c === '{') dalam++;
      else if (c === '}' && !--dalam) { p++; return s.slice(awal, p - 1); }
    }
    return s.slice(awal);
  };
  var satu = function () {
    var c = s.charAt(p++);
    if (c === '{') return isi('}');
    if (c === '^' || c === '_') {
      var t = argumen();
      if (c === '^' && (t === '∘' || t === '°')) return '°';
      if (c === '^' && /^[′]+$/.test(t)) return t;
      return skrip(t, c === '^');
    }
    if (c === "'") return '′';
    if (c === '~') return ' ';
    if (c === '&') return ' ';
    if (c !== '\\') return aman(c);
    var m = /^(?:[A-Za-z]+\*?|[\s\S])/.exec(s.slice(p));
    if (!m) return '';
    var nama = m[0];
    p += nama.length;
    if (/^[A-Za-z]/.test(nama)) lewatiSpasi();
    if (nama === 'frac' || nama === 'dfrac' || nama === 'tfrac' || nama === 'cfrac') { var a = argumen(); var b = argumen(); return kurung(a) + '/' + kurung(b); }
    if (nama === 'binom') { var n = argumen(); var r = argumen(); return 'C(' + n + ', ' + r + ')'; }
    if (nama === 'sqrt') {
      var derajat = '';
      if (s.charAt(p) === '[') { p++; derajat = isi(']'); }
      return (derajat ? skrip(derajat, true) : '') + '√' + kurung(argumen());
    }
    if (nama === 'left' || nama === 'right' || nama === 'middle') {
      var k = s.charAt(p);
      if (k === '.') { p++; return ''; }
      return '';
    }
    if (/^(?:big|Big|bigg|Bigg)[lrm]?$/.test(nama) || /^(?:displaystyle|textstyle|scriptstyle|limits|nolimits|hline|boldsymbol|bm|mathbf|mathrm|mathit|mathsf|mathbb|mathcal|mathfrak|operatorname\*?|rm|bf|it|tiny|small|large)$/.test(nama)) return '';
    if (/^(?:text|textbf|textit|textrm|mbox|hbox)$/.test(nama)) return aman(mentah());
    if (AKSEN_LATEX[nama]) {
      var x = argumen();
      return nama === 'overrightarrow' || panjang(x) > 3 ? x + (nama === 'overline' || nama === 'underline' ? '' : AKSEN_LATEX[nama]) : x.replace(/([^\s<>&;/])(?![^<]*>)/g, '$1' + AKSEN_LATEX[nama]);
    }
    if (nama === 'overset' || nama === 'stackrel') { var atas = argumen(); var dasar = argumen(); return dasar + skrip(atas, true); }
    if (nama === 'underset') { var bawah = argumen(); var utama = argumen(); return utama + skrip(bawah, false); }
    if (nama === 'xrightarrow' || nama === 'xleftarrow') {
      if (s.charAt(p) === '[') { p++; isi(']'); }
      return ' ' + (nama === 'xrightarrow' ? '→' : '←') + skrip(argumen(), true) + ' ';
    }
    if (nama === 'begin') {
      var env = mentah();
      if (/^array/.test(env)) mentah();
      var badan = isi('\\end');
      mentah();
      var baris = badan.split('\u0001').map(function (t) { return t.trim(); }).filter(Boolean).join('; ');
      return /^[pbB]?matrix$|^array/.test(env) ? '[' + baris + ']' : env === 'vmatrix' ? '|' + baris + '|' : env === 'cases' ? '{ ' + baris : baris;
    }
    if (/^(?:hspace|vspace|kern|phantom|color|label|tag)$/.test(nama)) { mentah(); return nama === 'hspace' ? ' ' : ''; }
    if (SIMBOL_LATEX[nama] !== undefined) return aman(SIMBOL_LATEX[nama]);
    // Nama fungsi (sin, cos, log, lim, …) dan perintah yang tidak dikenal ditulis apa adanya.
    return aman(nama) + (/^[A-Za-z]/.test(s.charAt(p)) ? ' ' : '');
  };
  var isi = function (akhir) {
    var out = '';
    while (p < s.length) {
      if (akhir && s.substr(p, akhir.length) === akhir) { p += akhir.length; return out; }
      if (!akhir && s.charAt(p) === '}') { p++; continue; }
      out += satu();
    }
    return out;
  };
  return isi('').replace(/\u0001/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Satu rumus LaTeX → HTML. Sebelum KaTeX termuat, tampil dulu sebagai teks yang terbaca lalu diganti otomatis (pasangRumus). */
function rumusHtml(latex, blok) {
  latex = String(latex || '').trim();
  if (!latex) return '';
  if (KATEX) {
    try {
      // Pecahan, sigma, integral, dan limit di dalam kalimat ditampilkan ukuran penuh agar terbaca di layar HP.
      var besar = !blok && /\\(?:d?frac|sum|prod|int|iint|oint|lim|binom|begin)(?![A-Za-z])/.test(latex) && !/\\(?:text|script|display)style/.test(latex);
      return KATEX.renderToString((besar ? '\\displaystyle ' : '') + latex, { displayMode: !!blok, throwOnError: true, strict: 'ignore', trust: false, maxSize: 30, maxExpand: 500 });
    } catch (e) { /* rumus tidak sah: tampilkan bentuk teksnya */ }
    return '<span class="rumus rumus-teks' + (blok ? ' rumus-blok' : '') + '">' + latexKeTeks(latex, true) + '</span>';
  }
  return '<span class="rumus rumus-teks' + (blok ? ' rumus-blok' : '') + '" data-rumus="' + esc(latex) + '">' + latexKeTeks(latex, true) + '</span>';
}
/** Ganti semua rumus di halaman yang masih berupa teks setelah KaTeX termuat. */
function pasangRumus() {
  if (!document.querySelector('[data-rumus]')) return;
  muatKatex().then(function () {
    $all('[data-rumus]').forEach(function (x) {
      var t = document.createElement('span');
      t.innerHTML = rumusHtml(x.getAttribute('data-rumus'), x.classList.contains('rumus-blok'));
      if (x.parentNode && t.firstChild) x.parentNode.replaceChild(t.firstChild, x);
    });
  }, function () { /* teks pengganti tetap tampil */ });
}
if (window.MutationObserver) {
  var rumusTertunda = false;
  new MutationObserver(function () {
    if (rumusTertunda) return;
    rumusTertunda = true;
    (window.requestAnimationFrame || setTimeout)(function () { rumusTertunda = false; pasangRumus(); });
  }).observe(document.body, { childList: true, subtree: true });
}

/** Bagi teks menjadi potongan biasa dan rumus: [{t}|{r, blok}]. Tanda $ untuk uang (Rp, $5 dan $10) dibiarkan. */
function pisahRumus(teks) {
  var out = [];
  var re = /\\\$|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\s$](?:[^$\n]*[^\s$\\])?)\$(?!\d)/g;
  var akhir = 0;
  var m;
  var tambah = function (t) { if (t) { var u = out[out.length - 1]; if (u && u.t !== undefined) u.t += t; else out.push({ t: t }); } };
  while ((m = re.exec(teks))) {
    tambah(teks.slice(akhir, m.index));
    akhir = m.index + m[0].length;
    if (m[0] === '\\$') tambah('$');
    else if (m[1] !== undefined || m[2] !== undefined) out.push({ r: m[1] !== undefined ? m[1] : m[2], blok: true });
    else out.push({ r: m[3] !== undefined ? m[3] : m[4], blok: false });
  }
  tambah(teks.slice(akhir));
  return out;
}

/* ---------------------------------------------------------------- Gambar */
/** Semua gambar satu soal berurutan: lampiran bergambar (bila ada) lalu q.gambar. Penanda [GAMBAR n] merujuk urutan ini. */
function daftarGambarSoal(q) {
  if (Array.isArray(q.daftarGambar)) return q.daftarGambar;
  return (q.lampiran && q.lampiran.fileId && jenisFile(q.lampiran) === 'gambar' ? [q.lampiran] : []).concat(q.gambar || []);
}
function urlGambar(id, lebar) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (lebar || 1600); }
/** Gambar gagal dimuat: coba alamat Google Drive lain; terakhir tampilkan tombol muat ulang agar soal tetap dapat dikerjakan. */
function gambarGagal(img) {
  var id = img.getAttribute('data-id');
  var ke = Number(img.getAttribute('data-coba') || 0) + 1;
  img.setAttribute('data-coba', ke);
  if (ke === 1) { img.src = 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(id) + '=w1600'; return; }
  if (ke === 2) { setTimeout(function () { img.src = urlGambar(id) + '&ulang=1'; }, 1500); return; }
  var w = img.closest ? img.closest('.gbr') : img.parentNode;
  if (w) w.classList.add('gagal');
}
function muatUlangGambar(w) {
  var img = $('img', w);
  w.classList.remove('gagal');
  img.setAttribute('data-coba', 0);
  img.src = urlGambar(img.getAttribute('data-id')) + '&ulang=' + Date.now();
}
/** opts: {blok: di baris sendiri, opsi: di dalam pilihan jawaban (diketuk = memilih, tombol ⤢ = memperbesar), malas: dimuat saat terlihat} */
function gambarSoalHtml(g, opts) {
  opts = opts || {};
  if (!g) return '';
  if (!g.fileId && !g.pratinjau) return g.status ? '<span class="gbr-kosong">' + (g.status === 'gagal' ? '⚠ gambar tidak dapat diambil' : '⏳ menyiapkan gambar…') + '</span>' : '';
  var lebar = Number(g.lebar) > 0 ? Math.round(g.lebar) : 0;
  var src = g.pratinjau || urlGambar(g.fileId);
  var img = '<img' + (opts.malas ? ' loading="lazy"' : '') + ' alt="' + esc(g.namaFile || 'Gambar soal') + '" src="' + esc(src) + '" data-id="' + esc(g.fileId || '') + '"' + (lebar ? ' style="width:' + lebar + 'px"' : '') + (g.pratinjau ? '' : ' onerror="gambarGagal(this)"') + '>';
  var kelas = 'gbr' + (opts.blok ? ' gbr-blok' : '') + (lebar && lebar < 60 ? ' gbr-kecil' : '');
  var ulang = '<button type="button" class="gbr-ulang" data-muat-ulang>🖼️ Gambar belum termuat — ketuk untuk memuat ulang</button>';
  if (opts.opsi) return '<span class="' + kelas + '">' + img + '<button type="button" class="gbr-zoom" data-zoom="' + esc(g.fileId || '') + '" title="Perbesar gambar" aria-label="Perbesar gambar">⤢</button>' + ulang + '</span>';
  return '<span class="' + kelas + '"><button type="button" class="gbr-buka" data-zoom="' + esc(g.fileId || '') + '" title="Ketuk untuk memperbesar">' + img + '</button>' + ulang + '</span>';
}
// Ketuk gambar di mana pun = memperbesar (satu pendengar untuk semua layar).
document.addEventListener('click', function (e) {
  var t = e.target && e.target.closest ? e.target : null;
  if (!t) return;
  var ulang = t.closest('[data-muat-ulang]');
  if (ulang) { e.preventDefault(); muatUlangGambar(ulang.closest('.gbr')); return; }
  var z = t.closest('[data-zoom]');
  if (!z) return;
  e.preventDefault();
  var img = $('img', z.closest('.gbr') || z) || {};
  // Gambar yang baru diunggah masih ada di perangkat ini; pratinjau besarnya di Google Drive mungkin belum jadi.
  var lokal = /^(?:blob|data):/.test(img.src || '');
  modal({ judul: 'Gambar', lebar: true, isi: '<div class="zoom-wadah"><img class="zoom-besar" alt="" src="' + esc(z.dataset.zoom && !lokal ? urlGambar(z.dataset.zoom, 2400) : img.src) + '"></div>' });
});

/* ---------------------------------------------------------------- Teks → HTML */
var RE_PENANDA_GAMBAR = /\[\s*(?:GAMBAR|GBR)\s*(\d{0,2})\s*\]/gi;
var RE_BARIS_TABEL = /^\s*\|\s.*\s\|\s*$/;
var RE_GARIS_TABEL = /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/;
function selTabel(baris) { return baris.trim().replace(/^\|/, '').replace(/\|$/, '').split(' | ').map(function (x) { return x.trim(); }); }

/** Keadaan bersama satu soal: gambar, gambar yang sudah dipakai, dan hitungan penanda [GAMBAR] tanpa nomor. */
function konteksTeks(gambar, malas) { return { gambar: gambar || [], pakai: {}, n: 0, malas: !!malas }; }

/** Potongan teks biasa (di luar rumus) → HTML: tag yang diizinkan & penanda gambar. */
function potonganHtml(t, k, opts, tumpuk) {
  var out = '';
  var akhir = 0;
  var re = new RegExp('<(/?)\\s*(sub|sup|b|strong|i|em|u)\\s*>|<br\\s*/?>|' + RE_PENANDA_GAMBAR.source, 'gi');
  var m;
  while ((m = re.exec(t))) {
    out += esc(t.slice(akhir, m.index));
    akhir = m.index + m[0].length;
    if (m[2]) {
      var tag = { strong: 'b', em: 'i' }[m[2].toLowerCase()] || m[2].toLowerCase();
      if (!m[1]) { tumpuk.push(tag); out += '<' + tag + '>'; } else if (tumpuk.indexOf(tag) >= 0) {
        // Tutup juga tag di dalamnya agar susunan HTML selalu sah.
        while (tumpuk.length) { var x = tumpuk.pop(); out += '</' + x + '>'; if (x === tag) break; }
      }
    } else if (m[0].charAt(0) === '<') out += '\n';
    else {
      var no = m[3] ? Number(m[3]) : ++k.n;
      if (m[3]) k.n = Math.max(k.n, no);
      var g = k.gambar[no - 1];
      k.pakai[no - 1] = true;
      if (g) {
        var sebelum = t.slice(0, m.index);
        var sesudah = t.slice(akhir);
        var sendiri = /(?:^|\n)[ \t]*$/.test(sebelum) && /^[ \t]*(?:\n|$)/.test(sesudah) && !opts.sebaris;
        out += gambarSoalHtml(g, { blok: sendiri, opsi: opts.opsi, malas: k.malas });
        if (sendiri) { out = out.replace(/\n(<span class="gbr[^>]*>(?:(?!<\/span>)[\s\S])*<\/span>)$/, '$1'); akhir += (/^[ \t]*\n?/.exec(sesudah) || [''])[0].length; re.lastIndex = akhir; }
      } else if (g === undefined && !opts.diam) out += '<span class="gbr-kosong">[gambar ' + no + ' belum ada]</span>';
    }
  }
  return out + esc(t.slice(akhir));
}
/** Satu bagian teks (tanpa tabel) → HTML. */
function barisHtml(teks, k, opts) {
  var tumpuk = [];
  var out = pisahRumus(teks).map(function (x) { return x.r !== undefined ? rumusHtml(x.r, x.blok && !opts.sebaris) : potonganHtml(x.t, k, opts, tumpuk); }).join('');
  while (tumpuk.length) out += '</' + tumpuk.pop() + '>';
  return out;
}
/**
 * Teks soal → HTML aman. k = konteksTeks(daftarGambarSoal(q)) (dipakai bersama pertanyaan, pilihan, pembahasan).
 * opts: {opsi: teks pilihan jawaban, sebaris: tanpa blok/tabel, diam: penanda gambar yang tidak ada disembunyikan}
 */
function teksKaya(teks, k, opts) {
  opts = opts || {};
  k = k || konteksTeks();
  var s = String(teks === undefined || teks === null ? '' : teks).replace(/\r\n?/g, '\n');
  if (opts.sebaris || s.indexOf('|') < 0) return barisHtml(s, k, opts);
  var out = [];
  var biasa = [];
  var baris = s.split('\n');
  var buang = function () { if (biasa.length) { out.push(barisHtml(biasa.join('\n'), k, opts)); biasa = []; } };
  for (var i = 0; i < baris.length; i++) {
    if (!RE_BARIS_TABEL.test(baris[i]) || selTabel(baris[i]).length < 2) { biasa.push(baris[i]); continue; }
    var r = [];
    var kepala = false;
    while (i < baris.length && (RE_BARIS_TABEL.test(baris[i]) || RE_GARIS_TABEL.test(baris[i]))) {
      if (RE_GARIS_TABEL.test(baris[i])) kepala = kepala || r.length === 1;
      else r.push(selTabel(baris[i]));
      i++;
    }
    i--;
    buang();
    var n = Math.max.apply(null, r.map(function (x) { return x.length; }));
    out.push('<div class="table-wrap tabel-soal-wrap"><table class="tabel-soal"><tbody>' + r.map(function (sel, b) {
      var tag = kepala && b === 0 ? 'th' : 'td';
      var h = '';
      for (var c = 0; c < n; c++) h += '<' + tag + '>' + barisHtml(sel[c] || '', k, { opsi: opts.opsi, diam: opts.diam }) + '</' + tag + '>';
      return '<tr>' + h + '</tr>';
    }).join('') + '</tbody></table></div>');
  }
  buang();
  return out.join('');
}
/** Teks soal → teks biasa satu gaya (cuplikan di tabel, judul, ekspor). */
function teksPolos(teks) {
  var skrip = function (peta, awalan) {
    return function (_, t) { return t.split('').every(function (c) { return peta[c] !== undefined; }) ? t.split('').map(function (c) { return peta[c]; }).join('') : awalan + t; };
  };
  return pisahRumus(String(teks || '')).map(function (x) { return x.r !== undefined ? latexKeTeks(x.r) : x.t; }).join('')
    .replace(/<sup>([^<]*)<\/sup>/gi, skrip(PANGKAT_UNICODE, '^')).replace(/<sub>([^<]*)<\/sub>/gi, skrip(INDEKS_UNICODE, ''))
    .replace(/<\/?\s*(?:sub|sup|b|strong|i|em|u)\s*>/gi, '').replace(/<br\s*\/?>/gi, ' ').replace(RE_PENANDA_GAMBAR, '🖼').trim();
}
/** Apakah teks memakai rumus, tag, tabel, atau penanda gambar (perlu pratinjau di editor)? */
function pakaiTeksKaya(teks) {
  var s = String(teks || '');
  return /<\/?\s*(?:sub|sup|b|strong|i|em|u|br)\s*\/?>|\[\s*(?:GAMBAR|GBR)\s*\d*\s*\]/i.test(s) || pisahRumus(s).some(function (x) { return x.r !== undefined; }) || s.split('\n').some(function (b) { return RE_BARIS_TABEL.test(b); });
}

/**
 * Bagian soal yang siap tampil → {tanya, opsi: [html], pembahasan}.
 * Gambar yang tidak disebut penandanya ditaruh setelah pertanyaan; lampiran bukan gambar (audio, PDF, video) menyusul di bawahnya.
 * opts.ujian = lampiran disematkan tanpa tombol Buka/Unduh; opts.malas = gambar baru dimuat saat terlihat.
 */
function isiSoal(q, opts) {
  opts = opts || {};
  var k = konteksTeks(daftarGambarSoal(q), opts.malas);
  var tanya = teksKaya(q.pertanyaan, k, { diam: opts.diam !== false });
  var opsi = (q.opsi || []).map(function (o) { return teksKaya(o, k, { opsi: true, diam: opts.diam !== false }); });
  var bahas = q.pembahasan ? teksKaya(q.pembahasan, k, { diam: opts.diam !== false }) : '';
  var sisa = k.gambar.map(function (g, i) { return g && !k.pakai[i] ? gambarSoalHtml(g, { blok: true, malas: k.malas }) : ''; }).join('');
  var lamp = q.lampiran && q.lampiran.fileId && jenisFile(q.lampiran) !== 'gambar' ? '<div class="lamp-soal">' + (opts.ujian ? lampiranUjianHtml(q.lampiran) : lampiranHtml(q.lampiran, { pratinjau: true })) + '</div>' : '';
  return { tanya: '<div class="teks-soal pre">' + tanya + '</div>' + (sisa ? '<div class="gambar-soal">' + sisa + '</div>' : '') + lamp, opsi: opsi, pembahasan: bahas };
}
