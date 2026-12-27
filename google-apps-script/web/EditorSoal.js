/* ==========================================================================
 * EDITOR SOAL (halaman Buat/Ubah evaluasi)
 * Kartu soal beserta alat bantunya: gambar di dalam soal, rumus, pratinjau, melihat & memotong gambar dari file
 * aslinya, mengisi kunci sekaligus, dan "Tampilan siswa". Cara menulis isinya dijelaskan di TeksKaya.js.
 * ========================================================================== */

/* ---------------------------------------------------------------- Soal: server ↔ editor */
/**
 * Di editor semua gambar soal berada di satu daftar berurutan (q.gambar); q.lampiran hanya untuk file bukan gambar
 * (audio, video, PDF). Di server gambar pertama disimpan sebagai lampiran, seperti sebelum soal boleh bergambar banyak.
 */
function soalUntukEditor(q) {
  var salin = function (x) { return Array.isArray(x) ? x.slice() : x === undefined ? null : x; };
  return {
    id: q.id, tipe: q.tipe || 'PG', pertanyaan: q.pertanyaan || '', opsi: (q.opsi || []).slice(), kunci: q.kunci, kunciJamak: salin(q.kunciJamak), poinOpsi: salin(q.poinOpsi), labelBs: salin(q.labelBs),
    bobot: q.bobot, pembahasan: q.pembahasan || '', bagian: q.bagian || '',
    gambar: daftarGambarSoal(q).slice(), lampiran: q.lampiran && jenisFile(q.lampiran) !== 'gambar' ? q.lampiran : null,
  };
}
function soalUntukServer(q) {
  var gambar = (q.gambar || []).filter(function (g) { return g.fileId; }).map(function (g) {
    var m = { fileId: g.fileId, namaFile: g.namaFile, ukuran: g.ukuran, mime: g.mime };
    if (g.lebar) m.lebar = g.lebar;
    return m;
  });
  var berpilihan = q.tipe === 'PG' || q.tipe === 'PGK' || q.tipe === 'BS';
  return {
    id: q.id || '', tipe: q.tipe, pertanyaan: q.pertanyaan, opsi: berpilihan ? q.opsi : [], kunci: q.tipe === 'PG' ? q.kunci : null,
    kunciJamak: q.tipe === 'PG' || q.tipe === 'ESAI' ? null : q.kunciJamak, poinOpsi: q.tipe === 'PG' && Array.isArray(q.poinOpsi) ? q.poinOpsi : null,
    labelBs: q.tipe === 'BS' && q.labelBs ? q.labelBs : null,
    bobot: q.bobot, pembahasan: q.pembahasan, bagian: String(q.bagian || '').trim(),
    lampiran: q.lampiran || gambar[0] || null, gambar: q.lampiran ? gambar : gambar.slice(1),
  };
}

/* ---------------------------------------------------------------- Gambar soal */
/** Lepas gambar ke-n (mulai dari 0): penandanya dihapus dan nomor gambar sesudahnya disesuaikan. */
function lepasGambarSoal(q, n) {
  var ubah = function (t) {
    return String(t || '').replace(/[ \t]*\[\s*(?:GAMBAR|GBR)\s*(\d{1,2})\s*\]/gi, function (x, no) {
      no = Number(no);
      return no === n + 1 ? '' : no > n + 1 ? x.replace(/\d{1,2}/, no - 1) : x;
    }).replace(/\n{3,}/g, '\n\n');
  };
  q.gambar.splice(n, 1);
  q.pertanyaan = ubah(q.pertanyaan);
  q.opsi = (q.opsi || []).map(ubah);
  q.pembahasan = ubah(q.pembahasan);
}
/** Dapatkah peramban menampilkan file gambar ini tanpa bantuan Google Drive? */
function bisaDitampilkan(f) { return /^image\/(?:png|jpe?g|gif|webp|bmp|svg\+xml)$/i.test(f.type || ''); }

/**
 * Unggahan gambar soal di latar belakang: gambar langsung tampil dari perangkat ini, lalu disalin ke Google Drive
 * beberapa sekaligus. Menyimpan evaluasi menunggu antrean ini. kabarGambar(g) dipanggil setiap keadaan satu gambar berubah.
 * Gambar: {nama, berkas | ambil() → File | url, lebar?} → setelah selesai berisi {fileId, namaFile, ukuran, mime}.
 */
function antreanGambar(kabarGambar) {
  var SERENTAK = 3;
  var semua = [];
  var siap = Promise.resolve();
  var menunggu = 0;
  var antre = [];
  var jalan = 0;
  var alamat = [];
  var penunggu = [];
  var A = {
    sisa: function () { return menunggu + antre.length + jalan; },
    tambah: function (g) {
      if (g.fileId || g.status === 'antre' || g.status === 'unggah') return g;
      g.status = 'antre';
      g.galat = '';
      g.batal = false;
      if (semua.indexOf(g) < 0) semua.push(g);
      menunggu++;
      // Gambar diambil satu per satu (memotong halaman PDF cukup berat), mendahului unggahannya agar cepat tampil.
      siap = siap.then(function () { return g.batal || g.url || g.berkas ? g.berkas : g.ambil(); }).then(function (file) {
        if (file) tampilkan(g, file);
        menunggu--;
        antre.push(g);
        lanjut();
      }, function (e) { menunggu--; gagal(g, e); });
      return g;
    },
    /** Selesai bila semua gambar sudah terunggah atau gagal. */
    tunggu: function () { return new Promise(function (ok) { if (A.sisa()) penunggu.push(ok); else ok(); }); },
    /** Gambar yang tidak jadi dipakai (impor dibatalkan) tidak perlu diunggah. */
    batalkan: function (daftar) { daftar.forEach(function (g) { g.batal = true; }); },
    tutup: function () { A.batalkan(semua); alamat.forEach(function (u) { URL.revokeObjectURL(u); }); },
  };
  var kabar = function (g) { try { kabarGambar(g); } catch (e) { /* halaman editor sudah ditutup */ } };
  var tampilkan = function (g, file) {
    g.berkas = file;
    if (!g.pratinjau && bisaDitampilkan(file)) { g.pratinjau = URL.createObjectURL(file); alamat.push(g.pratinjau); }
    g.ukuran = file.size;
    kabar(g);
  };
  var gagal = function (g, e) {
    g.status = 'gagal';
    g.galat = e.message;
    kabar(g);
    periksa();
  };
  var periksa = function () { if (!A.sisa()) penunggu.splice(0).forEach(function (ok) { ok(); }); };
  var lanjut = function () {
    while (jalan < SERENTAK && antre.length) kerjakan(antre.shift());
    periksa();
  };
  var kerjakan = function (g) {
    if (g.batal) { g.status = ''; return; }
    jalan++;
    g.status = 'unggah';
    (g.url ? rpc('trainer.soal.gambar', { url: g.url, nama: g.nama }) : unggahLampiran(g.berkas, 'EVALUASI', '')).then(function (meta) {
      jalan--;
      ['fileId', 'namaFile', 'ukuran', 'mime'].forEach(function (k) { g[k] = meta[k]; });
      g.status = '';
      kabar(g);
      lanjut();
    }, function (e) { jalan--; gagal(g, e); lanjut(); });
  };
  return A;
}

/** Daftar gambar satu soal di editor: letakkan di kursor, coba lagi, atau hapus. */
function stripGambarHtml(q) {
  return (q.gambar || []).map(function (g, n) {
    var ket = g.status === 'gagal' ? '<span class="teks-bahaya">' + esc(g.galat || 'gagal diunggah') + '</span>' : g.status ? 'menyimpan ke Google Drive…' : ukuranTeks(g.ukuran);
    return '<div class="item-gambar' + (g.status === 'gagal' ? ' gagal' : '') + '" data-g="' + n + '">' + gambarSoalHtml(g, { malas: true }) +
      '<div class="grow"><b>Gambar ' + (n + 1) + '</b> <span class="nama">' + esc(g.namaFile || g.nama || '') + '</span><div class="muted small">' + ket + '</div></div>' +
      (g.status === 'gagal' ? '<button type="button" class="btn sm sec" data-g-ulang>Coba lagi</button>' : '') +
      '<button type="button" class="btn sm out" data-g-sisip title="Tulis [GAMBAR ' + (n + 1) + '] di posisi kursor: di pertanyaan, pilihan, atau pembahasan">Letakkan di kursor</button>' +
      '<button type="button" class="btn icon sm ghost" data-g-hapus title="Hapus gambar" aria-label="Hapus gambar ' + (n + 1) + '" style="color:var(--danger)">✕</button></div>';
  }).join('');
}

/* ---------------------------------------------------------------- Bentuk soal */
var URUT_TIPE_SOAL = ['PG', 'PGK', 'BS', 'ISIAN', 'ESAI'];
/** Catatan "perlu dicek" untuk kunci yang masih kosong; '' bila kuncinya sudah ada. */
function catatanKunci(q) {
  var k = Array.isArray(q.kunciJamak) ? q.kunciJamak : [];
  if (q.tipe === 'PG') return typeof q.kunci === 'number' || (q.poinOpsi || []).some(Number) ? '' : CEK_KUNCI_KOSONG;
  if (q.tipe === 'PGK') return k.length ? '' : CEK_KUNCI_KOSONG;
  if (q.tipe === 'BS') return q.opsi.every(function (_, j) { return k[j] === true || k[j] === false; }) ? '' : cekBsKosong(labelBsSoal(q));
  return q.tipe === 'ISIAN' && !k.length ? 'isi jawaban benar' : '';
}
/** Pilihan atau pernyataan yang masih tertulis di dalam pertanyaan isian/esai → {tanya, isi}; null bila tidak ada. */
function butirDariPertanyaan(baris, tipe, kt) {
  if (tipe === 'BS') {
    var a = -1;
    baris.forEach(function (t, j) { if (/(?:[?!:]|\.{3}|…|_{3})[\s.]*$/.test(t) || RE_PERINTAH.test(t)) a = j; });
    if (a === baris.length - 1) return butirPernyataan(baris);
    return butirPernyataan(baris) || (a >= 0 ? { tanya: baris.slice(0, a + 1), isi: baris.slice(a + 1).filter(Boolean) } : pernyataanAkhir(baris));
  }
  var huruf = [];
  for (var i = baris.length - 1, m; i >= 0 && (m = /^\s*[(\[]?([A-Ha-h])[.)\]]\s+(\S.*)$/.exec(baris[i])); i--) huruf.unshift(m);
  if (huruf.length > 1 && huruf.every(function (x, j) { return x[1].toUpperCase().charCodeAt(0) - 65 === j; })) return { tanya: baris.slice(0, i + 1), isi: huruf.map(function (x) { return x[2]; }) };
  var polos = pilihanPolos(baris, kt, tipe, '');
  return polos && { tanya: polos.tanya, isi: polos.isi.map(function (o) { return o.teks; }) };
}
/**
 * Ubah bentuk soal tanpa membuang isi yang masih bermakna: pilihan benar ↔ pernyataan benar, "A. Benar  B. Salah" ↔ satu
 * pernyataan, jawaban isian ↔ pilihan pertama atau pembahasan, baris pilihan di dalam pertanyaan ↔ pilihan jawaban. Kunci yang
 * tidak dapat dipastikan dikosongkan, bukan ditebak.
 */
function ubahTipeSoal(q, tipe) {
  if (q.tipe === tipe) return;
  var berpilihan = tipe === 'PG' || tipe === 'PGK' || tipe === 'BS';
  var kunciKini = function () { return JSON.stringify([q.kunci, q.kunciJamak]); };
  // Baris yang tadi dipindahkan dari pertanyaan kembali ke tempatnya selama belum disunting, jadi berganti-ganti bentuk tidak menghilangkan isinya.
  var pindah = q.pindahan && q.pindahan.tanya === q.pertanyaan && q.pindahan.opsi === JSON.stringify(q.opsi) ? q.pindahan : null;
  if (pindah && berpilihan && pindah.kunci === kunciKini()) {
    Object.keys(pindah.semula).forEach(function (k) { q[k] = pindah.semula[k]; });
    pindah = null;
    if (q.tipe === tipe) { q.pindahan = null; return; }
  }
  if (!berpilihan) q.pindahan = null;
  var lama = q.tipe;
  var opsi = q.opsi || [];
  var nilai = Array.isArray(q.kunciJamak) ? q.kunciJamak : [];
  var benar = lama === 'PG' ? (typeof q.kunci === 'number' && !q.poinOpsi ? [q.kunci] : []) : lama === 'PGK' ? nilai :
    lama === 'BS' ? opsi.map(function (_, j) { return j; }).filter(function (j) { return nilai[j] === true; }) : [];
  var jawab = lama === 'ISIAN' ? nilai : [];
  var kosong = !opsi.some(function (o) { return String(o || '').trim(); });
  var semula = { tipe: lama, pertanyaan: q.pertanyaan, opsi: q.opsi, kunci: q.kunci, kunciJamak: q.kunciJamak, labelBs: q.labelBs };
  var kt = jawab[0] || (lama === 'ESAI' && (/^Kunci jawaban:[ \t]*([^\n]+)/i.exec(q.pembahasan || '') || [])[1]) || '';
  var butir = berpilihan && kosong && (lama === 'ISIAN' || lama === 'ESAI') && String(q.pertanyaan || '').trim() ? butirDariPertanyaan(String(q.pertanyaan).trim().split('\n'), tipe, kt) : null;
  if (butir && butir.isi.length <= (tipe === 'PG' ? 6 : tipe === 'PGK' ? 8 : MAKS_PERNYATAAN)) {
    q.opsi = opsi = butir.isi;
    q.pertanyaan = butir.tanya.join('\n').trim() || (tipe === 'BS' ? pertanyaanBsBawaan(q.labelBs, opsi.length) : '');
    q.tipe = tipe;
    q.poinOpsi = null;
    q.kunci = null;
    var pilih = tipe === 'BS' ? [] : hurufDariKunci(kt, opsi.length, opsi.map(function (o) { return { teks: o }; }));
    if (tipe === 'PG') { q.kunci = pilih.length === 1 ? pilih[0] : null; q.kunciJamak = null; }
    else q.kunciJamak = tipe === 'PGK' ? pilih : bsDariKunci(kt, opsi.length, q.labelBs) || opsi.map(function () { return null; });
    q.pindahan = { tanya: q.pertanyaan, opsi: JSON.stringify(opsi), kunci: kunciKini(), semula: semula };
    return;
  }
  var pasangan = tipe === 'BS' && opsi.length === 2 ? pasanganBs(opsi[0], opsi[1]) : null;
  var ujung = pasangan && pernyataanAkhir(String(q.pertanyaan || '').split('\n'));
  if (ujung) {
    q.labelBs = pasangan.label;
    q.opsi = ujung.isi;
    q.pertanyaan = ujung.tanya.join('\n').trim() || pertanyaanBsBawaan(q.labelBs, 1);
    nilai = [benar.length === 1 ? (benar[0] === 0) !== pasangan.balik : null];
  } else if (lama === 'BS' && tipe === 'PG' && opsi.length === 1 && !kosong) {
    q.pertanyaan = (q.pertanyaan === pertanyaanBsBawaan(q.labelBs, 1) ? '' : q.pertanyaan + '\n') + opsi[0];
    q.opsi = labelBsSoal(q).slice();
    benar = nilai[0] === true ? [0] : nilai[0] === false ? [1] : [];
  } else if (tipe === 'BS') {
    if (kosong) q.opsi = ['', ''];
    nilai = q.opsi.map(function (_, j) { return kosong || !benar.length ? null : benar.indexOf(j) >= 0; });
  } else if (tipe === 'PG' || tipe === 'PGK') {
    if (kosong) q.opsi = [jawab[0] || '', '', '', ''];
    if (jawab.length) benar = q.opsi.indexOf(jawab[0]) >= 0 ? [q.opsi.indexOf(jawab[0])] : [];
  }
  if (tipe === 'PG') nilai = null;
  else if (tipe === 'PGK') nilai = benar;
  else if (tipe === 'ISIAN') {
    var m = lama === 'ESAI' ? /^Kunci jawaban:[ \t]*([^\n]+)\n?/i.exec(q.pembahasan || '') : null;
    if (m) q.pembahasan = q.pembahasan.slice(m[0].length);
    nilai = m ? m[1].split(/\s*\|\s*|\s+atau\s+/i).filter(Boolean) : lama !== 'BS' && benar.length === 1 && opsi[benar[0]] ? [teksPolos(opsi[benar[0]])] : [];
  } else if (tipe === 'ESAI') {
    if (jawab.length) q.pembahasan = 'Kunci jawaban: ' + jawab.join(' | ') + (q.pembahasan ? '\n' + q.pembahasan : '');
    nilai = null;
  }
  if (pindah && !berpilihan) { q.pertanyaan = pindah.semula.pertanyaan; q.opsi = []; }
  q.kunci = tipe === 'PG' && benar.length === 1 ? benar[0] : null;
  if (tipe !== 'PG') q.poinOpsi = null;
  q.kunciJamak = nilai;
  q.tipe = tipe;
}

/* ---------------------------------------------------------------- Kartu soal */
/** Tulisan yang lazim untuk dua pilihan soal Benar/Salah; yang lain ditulis sendiri. */
var PASANGAN_BS = [['Benar', 'Salah'], ['Ya', 'Tidak'], ['Sesuai', 'Tidak sesuai'], ['Tepat', 'Tidak tepat'], ['Setuju', 'Tidak setuju'], ['Fakta', 'Opini']];
function pilihLabelBsHtml(q) {
  if (serverSebelum('1.14.0')) return '';
  var kini = labelBsSoal(q).join(' / ');
  var sendiri = !!q.labelBs && !PASANGAN_BS.some(function (p) { return p.join(' / ') === q.labelBs.join(' / '); });
  return '<label class="small label-bs">Pilihannya <select class="input sm-input" data-label-bs>' + PASANGAN_BS.map(function (p, n) {
    return '<option value="' + n + '"' + (!sendiri && p.join(' / ') === kini ? ' selected' : '') + '>' + p.join(' / ') + '</option>';
  }).join('') + '<option value="lain"' + (sendiri ? ' selected' : '') + '>Tulis sendiri…</option></select></label>' + (sendiri ? [0, 1].map(function (n) {
    return '<input class="input label-bs-isi" maxlength="30" data-label-isi="' + n + '" value="' + esc(q.labelBs[n] || '') + '" placeholder="' + (n ? 'mis. Mustahil' : 'mis. Mungkin') + '" aria-label="Tulisan pilihan ' + (n + 1) + '">';
  }).join('') : '');
}
/** Editor pilihan/pernyataan untuk soal PG, PG kompleks, dan Benar/Salah. */
function opsiEditorHtml(q, i) {
  var maks = q.tipe === 'BS' ? (serverSebelum('1.14.0') ? 10 : MAKS_PERNYATAAN) : q.tipe === 'PGK' ? 8 : 6;
  var label = labelBsSoal(q).map(esc);
  var poin = q.tipe === 'PG' && Array.isArray(q.poinOpsi);
  var min = q.tipe === 'BS' ? 1 : 2;
  var baris = q.opsi.map(function (o, j) {
    var tanda = '';
    if (poin) {
      var pv = q.poinOpsi[j];
      tanda = '<input class="input poin-input" type="number" min="0" max="100" step="any" data-poin="' + j + '" value="' + esc(pv === null || pv === undefined ? '' : pv) + '" placeholder="poin" title="Poin pilihan ' + huruf(j) + '" aria-label="Poin pilihan ' + huruf(j) + '">';
    } else if (q.tipe === 'PG') {
      tanda = '<input type="radio" class="tanda-kunci" name="kunci-' + i + '" data-kunci="' + j + '"' + (q.kunci === j ? ' checked' : '') + ' title="Tandai sebagai jawaban benar" aria-label="Jawaban benar ' + huruf(j) + '">';
    } else if (q.tipe === 'PGK') {
      tanda = '<input type="checkbox" class="tanda-kunci" data-kunci-jamak="' + j + '"' + ((q.kunciJamak || []).indexOf(j) >= 0 ? ' checked' : '') + ' title="Tandai sebagai jawaban benar" aria-label="Jawaban benar ' + huruf(j) + '">';
    }
    var nilai = (q.kunciJamak || [])[j];
    var bs = q.tipe === 'BS' ? '<span class="seg seg-bs"><label><input type="radio" name="bs-' + i + '-' + j + '" data-bs="' + j + '" value="1"' + (nilai === true ? ' checked' : '') + '><span data-label-0>' + label[0] + '</span></label>' +
      '<label><input type="radio" name="bs-' + i + '-' + j + '" data-bs="' + j + '" value="0"' + (nilai === false ? ' checked' : '') + '><span data-label-1>' + label[1] + '</span></label></span>' : '';
    var isi = ' class="input" data-opsi="' + j + '" placeholder="' + (q.tipe === 'BS' ? 'Pernyataan ' + (j + 1) : 'Pilihan ' + huruf(j)) + '"';
    return '<div class="opsi-edit' + (bs ? ' baris-bs' : '') + '">' + tanda + '<b class="opsi-huruf">' + (q.tipe === 'BS' ? j + 1 : huruf(j)) + '</b>' +
      (String(o).length > 30 || /\n/.test(o) ? '<textarea rows="' + Math.min(6, Math.max(2, Math.ceil(String(o).length / 60), String(o).split('\n').length)) + '"' + isi + '>' + esc(o) + '</textarea>' : '<input value="' + esc(o) + '"' + isi + '>') + bs +
      (q.opsi.length > min ? '<button type="button" class="btn icon sm ghost" data-delopsi="' + j + '" title="Hapus" aria-label="Hapus">✕</button>' : '') + '</div>';
  }).join('');
  var bantu = q.tipe === 'PG' ? (poin ? 'isi poin tiap pilihan; pilihan berpoin tertinggi menjadi kunci' : 'pilih bulatan untuk menandai jawaban benar') :
    q.tipe === 'PGK' ? 'centang semua jawaban benar; skor penuh bila pilihan siswa tepat sama' : 'pilih jawaban benar tiap pernyataan; skor penuh bila semuanya tepat';
  return baris + '<div class="opsi-bantu">' + (q.opsi.length < maks ? '<button type="button" class="linkbtn small" data-addopsi>+ Tambah ' + (q.tipe === 'BS' ? 'pernyataan' : 'pilihan') + '</button> ' : '') +
    '<span class="muted small">· ' + bantu + '</span>' + (q.tipe === 'BS' ? pilihLabelBsHtml(q) : '') +
    (q.tipe === 'PG' ? '<label class="check small"><input type="checkbox" data-pakai-poin' + (poin ? ' checked' : '') + '><span>Poin per pilihan (mis. TKP)</span></label>' : '') + '</div>';
}

/**
 * Satu kartu soal di editor. o: {bagian: [nama], potong: ada file asli yang halamannya dapat dipotong,
 * asli: letak soal di file asli diketahui}
 */
function kartuSoalHtml(q, i, o) {
  var nb = o.bagian;
  var poin = q.tipe === 'PG' && Array.isArray(q.poinOpsi);
  var cek = q.perluCek && q.perluCek.length;
  var tinggi = function (t, min, maks) { return Math.min(maks, Math.max(min, String(t || '').split('\n').length)); };
  var alat = function (nama, teks, judul) { return '<button type="button" class="btn sm ghost" data-alat="' + nama + '" title="' + judul + '">' + teks + '</button>'; };
  return '<div class="q' + (cek ? ' perlu-cek' : '') + '" data-i="' + i + '"><div class="q-head"><div class="q-num">' + (i + 1) + '</div><div class="grow form" style="gap:10px">' +
    '<div class="q-alat"><span class="actions"><label class="small">Bentuk <select class="input sm-input" data-tipe aria-label="Tipe soal">' +
    URUT_TIPE_SOAL.map(function (t) { return '<option value="' + t + '"' + (q.tipe === t ? ' selected' : '') + '>' + LABEL_TIPE_SOAL[t] + '</option>'; }).join('') + '</select></label>' +
    (nb.length ? '<label class="small">Bagian <select class="input sm-input" data-f="bagian" aria-label="Bagian soal">' + (nb.indexOf(q.bagian) < 0 ? '<option value="">— pilih bagian —</option>' : '') +
      nb.map(function (n) { return '<option' + (n === q.bagian ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' : '') + '</span><span class="actions">' +
    (poin ? '<span class="small muted">Bobot = poin tertinggi</span>' :
      '<label class="small">Bobot <input class="input" style="width:70px;height:30px" type="number" min="0.5" max="100" step="any" data-f="bobot" value="' + esc(q.bobot || 1) + '"></label>') +
    '<button type="button" class="btn icon sm ghost" data-up title="Naik">↑</button><button type="button" class="btn icon sm ghost" data-down title="Turun">↓</button><button type="button" class="btn icon sm ghost" data-del title="Hapus" style="color:var(--danger)">✕</button></span></div>' +
    (cek ? '<div class="cek-impor small"><span>⚠ ' + esc(q.perluCek.join('; ')) + '</span> <button type="button" class="linkbtn small" data-cek-ok>Sudah dicek</button></div>' : '') +
    '<textarea class="input" rows="' + tinggi(q.pertanyaan, 2, 10) + '" data-f="pertanyaan" data-teks placeholder="Tulis pertanyaan…">' + esc(q.pertanyaan) + '</textarea>' +
    '<div class="alat-teks" role="toolbar" aria-label="Alat isi soal">' + alat('sup', 'x²', 'Pangkat, mis. x² atau 10⁻³') + alat('sub', 'x₂', 'Indeks, mis. H₂O') + alat('rumus', '√ Rumus', 'Sisipkan rumus, atau ubah rumus di posisi kursor') +
    '<label class="btn sm ghost file-btn" data-label-lamp title="Gambar masuk ke soal; audio, video, PDF, dll. dilampirkan">🖼 Gambar / file<input type="file" multiple data-lamp-soal></label>' +
    (o.potong ? alat('potong', '✂ Potong dari file', 'Ambil gambar dari halaman file asli') : '') + (o.asli ? alat('asli', '🔍 Lihat asli', 'Bandingkan dengan soal di file asli') : '') +
    alat('siswa', '👁 Tampilan siswa', 'Lihat soal ini seperti yang dilihat siswa') + '</div>' +
    '<div class="strip-gambar" data-strip>' + stripGambarHtml(q) + '</div>' +
    (q.lampiran ? lampiranHtml(q.lampiran, { pratinjau: true, hapus: i }) : '') +
    (q.tipe === 'PG' || q.tipe === 'PGK' || q.tipe === 'BS' ? opsiEditorHtml(q, i) : '') +
    (q.tipe === 'ISIAN' ? '<label class="field"><span>Jawaban benar</span><input class="input" data-isian value="' + esc((q.kunciJamak || []).join(' | ')) + '" placeholder="mis. 300 | tiga ratus">' +
      '<small>Pisahkan beberapa jawaban yang diterima dengan tanda <b>|</b>. Huruf besar/kecil & spasi diabaikan; 3,5 = 3.5, 1.000 = 1000, x = 5 sama dengan x=5, dan “11 dan 13” sama dengan “11, 13”.</small></label>' : '') +
    '<textarea class="input" rows="' + tinggi(q.pembahasan, 1, 6) + '" data-f="pembahasan" data-teks placeholder="Pembahasan (opsional)">' + esc(q.pembahasan || '') + '</textarea>' +
    '<details class="pratinjau-soal' + (butuhPratinjau(q) ? '' : ' hidden') + '" open><summary>Pratinjau</summary><div data-pratinjau>' + (butuhPratinjau(q) ? pratinjauSoalHtml(q) : '') + '</div></details>' +
    '</div></div></div>';
}
/** Pratinjau hanya perlu bila yang diketik berbeda dari yang tampil: rumus, pangkat, tabel, atau gambar. */
function butuhPratinjau(q) {
  return !!(q.gambar || []).length || [q.pertanyaan, q.pembahasan].concat(q.opsi || []).some(pakaiTeksKaya);
}
function pratinjauSoalHtml(q) {
  var isi = isiSoal({ pertanyaan: q.pertanyaan, opsi: q.tipe === 'ISIAN' || q.tipe === 'ESAI' ? [] : q.opsi, pembahasan: q.pembahasan, gambar: q.gambar }, { diam: false, malas: true });
  return isi.tanya + isi.opsi.map(function (h, j) {
    return '<div class="opt' + (q.tipe === 'PGK' ? ' jamak' : '') + '"><b class="huruf">' + (q.tipe === 'BS' ? j + 1 : huruf(j)) + '</b><span class="isi-opsi pre">' + h + '</span></div>';
  }).join('') + (isi.pembahasan ? '<div class="bahas pre"><b>Pembahasan</b>\n' + isi.pembahasan + '</div>' : '');
}
/** Tulis di posisi kursor; teks yang sedang dipilih diapit awal–akhir. Editor diberi tahu lewat kejadian "input". */
function sisipTeks(inp, awal, akhir) {
  var a = inp.selectionStart === null ? inp.value.length : inp.selectionStart;
  var z = inp.selectionEnd === null ? a : inp.selectionEnd;
  var isi = inp.value.slice(a, z);
  inp.value = inp.value.slice(0, a) + awal + isi + (akhir || '') + inp.value.slice(z);
  inp.focus();
  var p = a + awal.length;
  inp.setSelectionRange(p, akhir ? p + isi.length : p);
  inp.dispatchEvent(new Event('input', { bubbles: true }));
}

/* ---------------------------------------------------------------- Rumus */
var TEMPLAT_RUMUS = [
  ['Pecahan', '\\frac{a}{b}'], ['Akar', '\\sqrt{x}'], ['Akar n', '\\sqrt[n]{x}'], ['Pangkat', 'x^{n}'], ['Indeks', 'x_{n}'], ['Integral', '\\int_{a}^{b} f(x)\\,dx'], ['Sigma', '\\sum_{i=1}^{n} x_i'],
  ['Limit', '\\lim_{x \\to a} f(x)'], ['Logaritma', '{}^{a}\\log b'], ['Trigonometri', '\\sin^{2} x + \\cos^{2} x'], ['Vektor', '\\vec{a}'], ['Nilai mutlak', '\\left|x\\right|'], ['Rata-rata', '\\bar{x}'],
  ['Matriks', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'], ['Sistem persamaan', '\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}'], ['Kombinasi', '\\binom{n}{r}'], ['Reaksi kimia', '2\\text{H}_2 + \\text{O}_2 \\rightarrow 2\\text{H}_2\\text{O}'],
];
var SIMBOL_RUMUS = ['\\times', '\\div', '\\pm', '\\cdot', '\\leq', '\\geq', '\\neq', '\\approx', '\\infty', '^{\\circ}', '\\pi', '\\theta', '\\alpha', '\\beta', '\\gamma', '\\Delta', '\\lambda', '\\mu', '\\rho', '\\sigma', '\\omega', '\\Omega',
  '\\rightarrow', '\\rightleftharpoons', '\\in', '\\cup', '\\cap', '\\perp', '\\parallel', '\\angle'];

/** Letak rumus $…$ atau $$…$$ yang memuat posisi p → {a, z, isi}, atau null. */
function rumusDiPosisi(teks, p) {
  var re = /\$\$([\s\S]+?)\$\$|\$([^\s$](?:[^$\n]*[^\s$\\])?)\$(?!\d)/g;
  var m;
  while ((m = re.exec(teks))) if (m.index <= p && m.index + m[0].length >= p) return { a: m.index, z: m.index + m[0].length, isi: m[1] || m[2] };
  return null;
}
/** Tulis/ubah rumus pada kolom teks: rumus di posisi kursor dibuka untuk diubah; selain itu rumus baru disisipkan. */
function dialogRumus(inp) {
  var teks = inp.value;
  var a = inp.selectionStart || 0;
  var kini = rumusDiPosisi(teks, a) || { a: a, z: inp.selectionEnd || a, isi: teks.slice(a, inp.selectionEnd || a) };
  var m = modal({
    judul: 'Rumus',
    lebar: true,
    isi: '<div class="rumus-templat">' + TEMPLAT_RUMUS.map(function (t, i) { return '<button type="button" class="btn sm out" data-templat-rumus="' + i + '">' + esc(t[0]) + '</button>'; }).join('') + '</div>' +
      '<div class="rumus-simbol">' + SIMBOL_RUMUS.map(function (s, i) { return '<button type="button" class="btn sm ghost" data-simbol="' + i + '" title="' + esc(s) + '">' + esc(s === '^{\\circ}' ? '°' : latexKeTeks(s)) + '</button>'; }).join('') + '</div>' +
      '<textarea class="input mono" id="isi-rumus" rows="3" spellcheck="false" autocapitalize="off" placeholder="mis. \\frac{1}{2} atau x^{2}">' + esc(kini.isi) + '</textarea>' +
      '<div class="rumus-hasil" id="hasil-rumus"></div>' +
      '<p class="muted small">Pilih templat lalu ganti huruf contohnya. Penulisannya memakai LaTeX, sama seperti rumus di CBT Try Out.</p>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Pakai rumus',
        aksi: function () {
          var isi = kotak.value.replace(/\s*\n\s*/g, ' ').trim();
          if (!isi) { toast('Rumus masih kosong.', 'err'); return false; }
          var sisa = teks.slice(kini.z);
          inp.value = teks.slice(0, kini.a) + '$' + isi + '$' + (/^\d/.test(sisa) ? ' ' : '') + sisa;
          inp.focus();
          var p = kini.a + isi.length + 2;
          inp.setSelectionRange(p, p);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        },
      },
    ],
  });
  var kotak = $('#isi-rumus', m.el);
  var perbarui = function () { $('#hasil-rumus', m.el).innerHTML = kotak.value.trim() ? rumusHtml(kotak.value.replace(/\s*\n\s*/g, ' '), true) : '<span class="muted small">Hasilnya tampil di sini.</span>'; };
  kotak.addEventListener('input', perbarui);
  $all('[data-templat-rumus], [data-simbol]', m.el).forEach(function (b) {
    b.onmousedown = function (e) { e.preventDefault(); };
    b.onclick = function () {
      sisipTeks(kotak, b.dataset.simbol !== undefined ? SIMBOL_RUMUS[+b.dataset.simbol] + ' ' : TEMPLAT_RUMUS[+b.dataset.templatRumus][1]);
      var akhir = kotak.selectionStart;
      if (b.dataset.templatRumus !== undefined) kotak.setSelectionRange(akhir, akhir);
    };
  });
  perbarui();
}

/* ---------------------------------------------------------------- File asli: ambil, lihat, potong */
/** Ambil file evaluasi (lampiran atau file sumber soal) dari Google Drive lewat server → File. evaluasiId '' = unggahan sendiri yang belum disimpan. */
function ambilBerkasEvaluasi(l, evaluasiId, kabar) {
  var potongan = [];
  var ambil = function (awal) {
    if (kabar) kabar('Mengambil "' + l.namaFile + '" dari Google Drive' + (awal && l.ukuran ? ' ' + Math.min(99, Math.floor(awal * 100 / l.ukuran)) + '%' : '') + '…');
    return rpc('trainer.evaluasi.berkas', { evaluasiId: evaluasiId || '', fileId: l.fileId, awal: awal }).then(function (r) {
      var u8 = bytesBase64(r.data);
      potongan.push(u8);
      if (r.selesai || !u8.length) return new File(potongan, r.nama || l.namaFile, { type: r.mime || l.mime || '' });
      return ambil(awal + u8.length);
    });
  };
  return ambil(0);
}
function unduhBerkas(f) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/**
 * Buka halaman file asli (PDF/foto). sumber = {nama, halaman, kanvas(no), potong(asal, nama, tepi)}.
 * opts: {hal: halaman awal, pakai(file): bila diisi, pengguna menarik kotak untuk mengambil sebagian halaman sebagai gambar}
 */
function dialogHalaman(sumber, opts) {
  opts = opts || {};
  var no = Math.min(sumber.halaman || 1, Math.max(1, opts.hal || 1));
  var kini = null;
  var kotak = null;
  var m = modal({
    judul: (opts.pakai ? 'Potong gambar dari ' : '') + sumber.nama,
    lebar: true,
    isi: '<div class="halaman-alat"><button type="button" class="btn sm out" data-geser="-1" aria-label="Halaman sebelumnya">‹</button><span>Halaman <b data-no></b> dari ' + (sumber.halaman || 1) + '</span>' +
      '<button type="button" class="btn sm out" data-geser="1" aria-label="Halaman berikutnya">›</button><button type="button" class="btn sm out" data-besar>🔍 Perbesar</button>' +
      (opts.pakai ? '<span class="seg"><label><input type="radio" name="mode-potong" value="kotak" checked><span>✂ Tarik kotak</span></label><label><input type="radio" name="mode-potong" value="geser"><span>✋ Geser</span></label></span></div>' +
        '<p class="muted small" style="margin-bottom:8px">Tarik kotak di sekeliling gambar yang diperlukan. Di HP: perbesar dan geser dahulu ke gambarnya, lalu pilih "Tarik kotak".</p>' : '</div>') +
      '<div class="halaman-gulir"><div class="halaman-wadah' + (opts.pakai ? ' potong' : '') + '"><div class="halaman-isi"></div><div class="halaman-kotak hidden"></div></div></div>',
    tombol: opts.pakai ? [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Pakai gambar ini',
        aksi: function () {
          if (!kini || !kotak || kotak.w < 8 || kotak.t < 8) { toast('Tarik kotak di sekeliling gambarnya dahulu.', 'err'); return false; }
          // Piksel di layar → titik halaman.
          var s = kini.c.width / wadah.clientWidth / kini.skala;
          return sumber.potong([{ hal: no, x0: kotak.x * s, y0: kotak.y * s, x1: (kotak.x + kotak.w) * s, y1: (kotak.y + kotak.t) * s }], 'gambar-hal' + no + '.png', 0).then(function (f) { opts.pakai(f); });
        },
      },
    ] : [{ teks: 'Tutup' }],
  });
  var wadah = $('.halaman-wadah', m.el);
  var isi = $('.halaman-isi', m.el);
  var garis = $('.halaman-kotak', m.el);
  var gambarKotak = function () {
    garis.classList.toggle('hidden', !kotak);
    if (kotak) { garis.style.left = kotak.x + 'px'; garis.style.top = kotak.y + 'px'; garis.style.width = kotak.w + 'px'; garis.style.height = kotak.t + 'px'; }
  };
  var buka = function (n) {
    no = n;
    kini = null;
    kotak = null;
    gambarKotak();
    $('[data-no]', m.el).textContent = no;
    $all('[data-geser]', m.el).forEach(function (b) { b.disabled = no + Number(b.dataset.geser) < 1 || no + Number(b.dataset.geser) > (sumber.halaman || 1); });
    isi.innerHTML = loadingHtml('Membuka halaman…');
    sumber.kanvas(no).then(function (h) {
      if (no !== n) return;
      var c = document.createElement('canvas');
      var k = Math.min(1, 1700 / h.c.width);
      c.width = Math.round(h.c.width * k);
      c.height = Math.round(h.c.height * k);
      c.getContext('2d').drawImage(h.c, 0, 0, c.width, c.height);
      isi.innerHTML = '';
      isi.appendChild(c);
      kini = h;
    }, function (e) { if (no === n) isi.innerHTML = alertHtml(esc(e.message), 'err'); });
  };
  $all('[data-geser]', m.el).forEach(function (b) { b.onclick = function () { buka(no + Number(b.dataset.geser)); }; });
  var aturMode = function (mode) {
    $all('[name=mode-potong]', m.el).forEach(function (r) { r.checked = r.value === mode; });
    wadah.classList.toggle('potong', mode === 'kotak');
  };
  $('[data-besar]', m.el).onclick = function () {
    var besar = !wadah.classList.contains('besar');
    var lama = wadah.clientWidth;
    wadah.classList.toggle('besar', besar);
    this.textContent = besar ? '🔍 Perkecil' : '🔍 Perbesar';
    if (kotak) { var k = wadah.clientWidth / lama; kotak = { x: kotak.x * k, y: kotak.y * k, w: kotak.w * k, t: kotak.t * k }; }
    gambarKotak();
    // Setelah diperbesar di layar sentuh, halaman perlu digeser dahulu ke bagian yang dicari.
    if (opts.pakai && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) aturMode(besar ? 'geser' : 'kotak');
  };
  if (opts.pakai) {
    $all('[name=mode-potong]', m.el).forEach(function (r) { r.onchange = function () { aturMode(r.value); }; });
    var asal = null;
    var titik = function (e) {
      var r = wadah.getBoundingClientRect();
      return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) };
    };
    wadah.addEventListener('pointerdown', function (e) {
      if (!kini || !wadah.classList.contains('potong') || (e.button !== undefined && e.button > 0)) return;
      e.preventDefault();
      asal = titik(e);
      kotak = { x: asal.x, y: asal.y, w: 0, t: 0 };
      try { wadah.setPointerCapture(e.pointerId); } catch (g) { /* peramban lama */ }
      gambarKotak();
    });
    wadah.addEventListener('pointermove', function (e) {
      if (!asal) return;
      var p = titik(e);
      kotak = { x: Math.min(asal.x, p.x), y: Math.min(asal.y, p.y), w: Math.abs(p.x - asal.x), t: Math.abs(p.y - asal.y) };
      gambarKotak();
    });
    var lepas = function () { asal = null; };
    wadah.addEventListener('pointerup', lepas);
    wadah.addEventListener('pointercancel', lepas);
  }
  buka(no);
  return m;
}

/** Lihat isi file sumber soal: PDF & foto per halaman, dokumen lain sebagai teks yang terbaca. */
function dialogBerkas(f) {
  var jenis = jenisFile({ namaFile: f.name, mime: f.type });
  if (jenis === 'pdf' || jenis === 'gambar') return bukaHalamanFile(f).then(function (s) { dialogHalaman(s); });
  return bacaFileSoal(f).then(function (dok) {
    modal({
      judul: f.name,
      lebar: true,
      isi: '<p class="muted small" style="margin-bottom:8px">Teks yang terbaca dari file ini. Tata letak dan gambarnya tidak ditampilkan.</p><div class="pre isi-berkas">' +
        esc(dok.baris.map(function (L) { return L.t.replace(PENANDA_GAMBAR, '[gambar]'); }).join('\n')) + '</div>',
      tombol: [{ teks: 'Tutup' }],
    });
  });
}

/* ---------------------------------------------------------------- Isi kunci sekaligus */
/** "BCADE…" (berurutan) atau "1. B  2. A, C  3. B-S-B" → {berurutan: [teks]} atau {nomor: {n: teks}}. */
function uraiKunciCepat(teks) {
  teks = String(teks || '').trim();
  // "1B 2C 3AC", sebaris atau satu kunci tiap baris
  var renggang = renggangKunciRapat(teks);
  if (renggang !== teks) teks = renggang;
  if (/\d{1,3}\s*(?:[.):=\-–]\s*|\s+)[A-Za-z(\[]/.test(teks)) {
    var peta = {};
    teks.split('\n').forEach(function (b) { (uraiEntriKunci(b) || []).forEach(function (e) { peta[e.n] = e.v; }); });
    return { nomor: peta };
  }
  return { berurutan: (teks.replace(/\b(?:kunci|jawaban)\b:?/gi, ' ').toUpperCase().match(/[A-H]|[-?_]/g) || []).map(function (h) { return /[A-H]/.test(h) ? h : ''; }) };
}
/** Pasang teks kunci pada satu soal. Mengembalikan true bila kuncinya dikenali. */
function pasangKunciSoal(q, teks) {
  var n = (q.opsi || []).length;
  if (q.tipe === 'PG' || q.tipe === 'PGK') {
    var idx = hurufDariKunci(teks, n, q.opsi.map(function (o) { return { teks: o }; }));
    if (!idx.length) return false;
    if (idx.length > 1 && q.tipe === 'PG') ubahTipeSoal(q, 'PGK');
    if (q.tipe === 'PGK') q.kunciJamak = idx;
    else { q.kunci = idx[0]; q.poinOpsi = null; }
    return true;
  }
  if (q.tipe === 'BS') {
    var bs = bsDariKunci(teks, n, q.labelBs);
    if (bs) q.kunciJamak = bs;
    return !!bs;
  }
  if (q.tipe === 'ISIAN') {
    // Beberapa tempat kosong dijawab berurutan dalam satu kotak: hanya "|" yang memisahkan jawaban lain.
    var berurutan = /jawaban berurutan, pisahkan dengan koma/.test(q.pertanyaan);
    q.kunciJamak = berurutan ? String(teks).split('|').map(function (x) { return x.trim().replace(/\s*;\s*/g, ', '); }).filter(Boolean) : luaskanKunciIsian(pecahKunciIsian(String(teks).trim()));
    return q.kunciJamak.length > 0;
  }
  return false;
}
/** Hasil kunci cepat terhadap daftar soal → [{i, teks}] (i = urutan soal di editor). */
function cocokkanKunciCepat(soal, teks) {
  var k = uraiKunciCepat(teks);
  var out = [];
  if (k.nomor) soal.forEach(function (q, i) { if (k.nomor[i + 1] !== undefined && q.tipe !== 'ESAI') out.push({ i: i, teks: k.nomor[i + 1] }); });
  else {
    var pg = [];
    soal.forEach(function (q, i) { if (q.tipe === 'PG' || q.tipe === 'PGK') pg.push(i); });
    k.berurutan.forEach(function (h, x) { if (h && pg[x] !== undefined) out.push({ i: pg[x], teks: h }); });
  }
  return out;
}
/** Kotak "Isi kunci sekaligus". selesai(jumlah) dipanggil setelah kunci dipasang. */
function dialogKunciCepat(soal, selesai) {
  var pg = soal.filter(function (q) { return q.tipe === 'PG' || q.tipe === 'PGK'; }).length;
  var m = modal({
    judul: 'Isi kunci jawaban sekaligus',
    lebar: true,
    isi: '<p class="small">Ketik huruf kuncinya berurutan, atau tempel daftar bernomor. Contoh: <b>BCADE CBADA</b> atau <b>1. B&nbsp; 2. A, C&nbsp; 3. D</b>. Untuk Benar/Salah tulis satu baris per soal, mis. <b>4. B-S-B</b>.</p>' +
      '<textarea class="input mono" id="teks-kunci" rows="6" spellcheck="false" style="margin-top:10px" placeholder="BCADE CBADA …"></textarea>' +
      '<div class="actions" style="margin-top:8px"><label class="btn sm out file-btn" id="label-file-kunci">📄 Ambil dari file kunci<input type="file" id="file-kunci" accept="' + TERIMA_IMPOR + '"></label><span class="muted small" id="info-kunci"></span></div>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Pasang kunci',
        aksi: function () {
          var jadi = cocokkanKunciCepat(soal, kotak.value).filter(function (x) { return pasangKunciSoal(soal[x.i], x.teks); });
          if (!jadi.length) { toast('Belum ada kunci yang cocok dengan soal di editor.', 'err'); return false; }
          selesai(jadi.map(function (x) { return soal[x.i]; }));
        },
      },
    ],
  });
  var kotak = $('#teks-kunci', m.el);
  var info = $('#info-kunci', m.el);
  var perbarui = function () {
    var cocok = cocokkanKunciCepat(soal, kotak.value);
    info.textContent = !kotak.value.trim() ? 'Editor berisi ' + soal.length + ' soal' + (pg !== soal.length ? ', ' + pg + ' di antaranya pilihan ganda' : '') + '.' :
      cocok.length ? cocok.length + ' kunci: ' + cocok.slice(0, 12).map(function (x) { return (x.i + 1) + '. ' + x.teks; }).join('  ') + (cocok.length > 12 ? ' …' : '') : 'Belum ada kunci yang cocok.';
  };
  kotak.oninput = perbarui;
  $('#file-kunci', m.el).onchange = function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    info.textContent = 'Membaca ' + f.name + '…';
    bacaFileSoal(f, function (t) { info.textContent = t; }).then(function (dok) {
      // Tabel kunci "1 | B | 2 | C" dijadikan pasangan nomor–huruf; judul dan kalimat lain diabaikan saat diurai.
      kotak.value = dok.baris.map(function (L) { return tanpaGambar(L.t).replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ' ').trim(); }).filter(function (t) { return uraiEntriKunci(t); }).join('\n');
      perbarui();
      if (!kotak.value) info.textContent = 'Tidak ada daftar kunci (mis. "1. B") di file itu.';
    }).catch(function (e) { info.textContent = e.message; });
  };
  perbarui();
}

/* ---------------------------------------------------------------- Tampilan siswa */
/** Layar siswa di atas editor. d = {evaluasi, soal, …} seperti jawaban server untuk siswa; cbt menentukan layar ujian atau kuis biasa. */
function bukaTampilanSiswa(d, mulai) {
  var w = document.createElement('div');
  w.className = 'pratinjau-ujian';
  document.body.appendChild(w);
  document.body.classList.add('tanpa-gulir');
  var tutup = function () {
    document.removeEventListener('keydown', esc27);
    document.body.classList.remove('tanpa-gulir');
    w.remove();
  };
  var esc27 = function (e) { if (e.key === 'Escape' && !$('.modal-wrap')) tutup(); };
  document.addEventListener('keydown', esc27);
  if (d.evaluasi.cbt) renderUjianCbt(w, d, { tutup: tutup, mulai: mulai });
  else {
    var bagian = '';
    w.innerHTML = '<div class="cbt-coba"><span>👁 <b>Tampilan siswa</b> — hanya pratinjau, jawaban tidak disimpan.</span><button type="button" class="btn sm" data-keluar>Tutup</button></div><div class="content">' +
      pageHead(d.evaluasi.judul) + lampiranEvaluasiHtml(d.evaluasi, 'DIKERJAKAN') + d.soal.map(function (q) {
        var judul = q.bagian && q.bagian !== bagian ? '<h2 class="judul-bagian">' + esc(q.bagian) + '</h2>' : '';
        bagian = q.bagian || '';
        var isi = isiSoal(q, { diam: false });
        return judul + '<div class="q" data-ke="' + q.nomor + '"><div class="q-head"><div class="q-num">' + q.nomor + '</div><div class="grow">' + isi.tanya + '<div class="jawab">' + inputSoalHtml(q, undefined, isi) + '</div></div></div></div>';
      }).join('') + '</div>';
    w.onchange = function () { tandaiPilihan(w); };
    $('[data-keluar]', w).onclick = tutup;
    if (mulai) { var ke = $('[data-ke="' + (mulai + 1) + '"]', w); if (ke) ke.scrollIntoView(); }
  }
  return tutup;
}
