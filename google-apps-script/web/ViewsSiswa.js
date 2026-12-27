/* =========================================================================
 * Tampilan SISWA
 * ========================================================================= */

/**
 * Trainer dan catatan sebuah pertemuan. Trainer dari file jadwal yang belum punya akun ditulis server di awal catatannya
 * ("Trainer: Nama · …"). Catatan sesi PTS hanya untuk trainernya.
 */
function trainerCatatan(m) {
  var x = m.trainerNama ? null : /^Trainer: ([^·]+)(?:· )?([\s\S]*)$/.exec(m.catatan || '');
  return { trainer: x ? x[1].trim() : m.trainerNama || '', catatan: m.jenis === 'PTS' ? '' : x ? x[2] : m.catatan || '' };
}
function itemPertemuanHtml(m, opts) {
  opts = opts || {};
  var p = m.tanggal.split('-');
  var t = trainerCatatan(m);
  return '<li><div class="datebox"><span>' + HARI_PENDEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] + '</span><b>' + Number(p[2]) + '</b><span>' + BULAN[+p[1] - 1] + '</span></div>' +
    '<div class="grow"><b>' + esc(m.mapel || 'Pertemuan') + '</b> ' + (m.jenis === 'PTS' ? '<span class="badge b-accent">PTS</span> ' : '') + '<span class="muted">· ' + esc(m.kelasNama) + '</span>' +
    '<div class="muted small">' + esc(m.mulai) + '–' + esc(m.selesai) + ' · ' + (m.ruangNama ? '📍 <b>' + esc(m.ruangNama) + '</b>' : 'Ruang belum ditentukan') +
    (t.trainer ? ' · ' + esc(t.trainer) : '') + '</div>' + (m.status === 'BATAL' ? (m.catatan ? '<div class="small" style="color:var(--danger)">' + esc(m.catatan) + '</div>' : '') : t.catatan ? '<div class="muted small">📝 ' + esc(t.catatan) + '</div>' : '') + '</div>' +
    '<div class="actions">' + (m.status !== 'TERJADWAL' ? badgeStatus(m.status) : '') + (opts.ekstra ? opts.ekstra(m) : '') + '</div></li>';
}

function youtubeId(url) {
  var m = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/.exec(url || '');
  return m ? m[1] : '';
}
function driveId(url) {
  var m = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(url || '');
  return m ? m[1] : '';
}

/**
 * Modal detail materi dengan pratinjau video YouTube / Google Drive.
 * opts.ubah: tampilkan tombol "Ubah materi" (trainer/admin); opts.catatan: keterangan di atas (pratinjau).
 */
function bukaMateri(m, opts) {
  opts = opts || {};
  var isi = (opts.catatan ? alertHtml(esc(opts.catatan), 'info') + '<div style="height:10px"></div>' : '') +
    '<p class="muted small" style="margin-bottom:10px">' + esc(m.kelasNama) + (m.mapel ? ' · ' + esc(m.mapel) : '') + (m.trainerNama ? ' · ' + esc(m.trainerNama) : '') + '</p>';
  var yt = youtubeId(m.url);
  var dr = m.fileId || driveId(m.url);
  if (m.tipe === 'TEKS') {
    isi += m.deskripsi ? '<div class="pre">' + linkify(m.deskripsi) + '</div>' : '<p class="muted">Belum ada isi bacaan.</p>';
  } else {
    if (m.deskripsi) isi += '<p class="pre" style="margin-bottom:12px">' + linkify(m.deskripsi) + '</p>';
    if (yt) isi += '<div class="embed"><iframe src="https://www.youtube-nocookie.com/embed/' + esc(yt) + '" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture"></iframe></div>';
    else if (dr) isi += '<div class="embed" style="padding-top:70%"><iframe src="https://drive.google.com/file/d/' + esc(dr) + '/preview" allow="autoplay"></iframe></div>';
    if (m.url) {
      isi += '<p style="margin-top:12px" class="actions"><a class="btn sec" href="' + esc(m.url) + '" target="_blank" rel="noopener">' + ikon('ext') + (m.tipe === 'FILE' ? 'Buka file' : 'Buka tautan') + '</a>' +
        (m.fileId ? '<a class="btn out" href="' + esc(urlUnduh(m.fileId)) + '" target="_blank" rel="noopener">Unduh</a>' : '') +
        (m.namaFile ? ' <span class="muted small">' + esc(m.namaFile) + ' ' + ukuranTeks(m.ukuran) + '</span>' : '') + '</p>';
    } else if (m.namaFile) {
      isi += '<p class="muted small" style="margin-top:12px">📄 ' + esc(m.namaFile) + ' ' + ukuranTeks(m.ukuran) + '</p>';
    }
  }
  modal({
    judul: m.judul,
    isi: isi,
    lebar: true,
    tombol: opts.ubah ? [{ teks: 'Tutup', kelas: 'out' }, { teks: '✏️ Ubah materi', aksi: function () { opts.ubah(); } }] : null,
  });
}

/** Isi materi diubah trainer setelah diterbitkan (diisi server sebagai `diperbarui`). */
function materiDiperbarui(m) {
  return !!m.diperbarui;
}

var TIPE_MATERI = { FILE: ['File', 'b-info'], LINK: ['Tautan / Video', 'b-brand'], TEKS: ['Bacaan', 'b-accent'] };
function kartuMateriHtml(m, i) {
  var t = TIPE_MATERI[m.tipe] || ['', ''];
  return '<div class="card mcard ' + esc(m.tipe) + '"><div class="thumb"></div><div class="card-body">' +
    '<div class="pill-list"><span class="badge ' + t[1] + '">' + t[0] + '</span>' + (m.mapel ? '<span class="badge">' + esc(m.mapel) + '</span>' : '') + (materiDiperbarui(m) ? '<span class="badge b-warn">Diperbarui</span>' : '') + '</div>' +
    '<h3>' + esc(m.judul) + '</h3><p class="muted small">' + esc(m.kelasNama) + ' · ' + (materiDiperbarui(m) ? 'diperbarui ' + fmtWaktu(m.diperbarui) : fmtWaktu(m.dibuat)) + '</p>' +
    '<div style="margin-top:auto;padding-top:8px"><button class="btn sec sm" data-buka="' + i + '">Buka materi</button></div></div></div>';
}

VIEWS['SISWA:beranda'] = {
  baca: function () { return [['siswa.beranda']]; },
  render: function (el) {
    return rpc('siswa.beranda').then(function (d) {
      el.innerHTML = pageHead('Halo, ' + S.user.nama.split(' ')[0] + '!', d.kelas.length ? 'Kelas Anda: ' + d.kelas.map(esc).join(', ') : 'Anda belum terdaftar di kelas mana pun. Hubungi admin.') +
        '<div class="grid g3" style="margin-bottom:16px">' +
        '<div class="card stat"><div class="label">Pertemuan 7 hari ke depan</div><div class="value">' + d.jadwal.filter(function (m) { return m.status !== 'BATAL'; }).length + '</div></div>' +
        '<div class="card stat"><div class="label">Evaluasi perlu dikerjakan</div><div class="value">' + d.evaluasi.length + '</div></div>' +
        '<div class="card stat"><div class="label">Rata-rata nilai</div><div class="value">' + nilaiTeks(d.rataRata) + '</div></div></div>' +
        '<div class="grid g-main"><div class="stack">' +
        '<div class="card"><div class="card-head"><h2>Jadwal minggu ini</h2><div class="actions"><button class="linkbtn" data-go="pts">Ajukan PTS</button><button class="linkbtn" data-go="jadwal">Semua jadwal</button></div></div>' +
        (d.jadwal.length ? '<ul class="list">' + d.jadwal.map(function (m) { return itemPertemuanHtml(m); }).join('') + '</ul>' : kosongHtml('Tidak ada pertemuan dalam 7 hari ke depan.')) + '</div>' +
        '<div class="card"><div class="card-head"><h2>Materi terbaru</h2><button class="linkbtn" data-go="materi">Semua materi</button></div><div class="card-body">' +
        (d.materi.length ? '<div class="grid g2">' + d.materi.map(kartuMateriHtml).join('') + '</div>' : kosongHtml('Belum ada materi.')) + '</div></div></div>' +
        '<div class="card" style="align-self:start"><div class="card-head"><h2>Evaluasi aktif</h2></div>' +
        (d.evaluasi.length ? '<ul class="list">' + d.evaluasi.map(function (e) {
          return '<li><div class="grow"><b>' + esc(e.judul) + '</b><div class="muted small">' + esc(e.kelasNama) + ' · ' + labelEv(e) +
            (e.tenggat ? ' · tenggat ' + fmtWaktu(e.tenggat) : '') + '</div></div><button class="btn sm" data-ev="' + esc(e.id) + '">' + (e.statusSaya === 'DIKERJAKAN' ? 'Lanjutkan' : 'Kerjakan') + '</button></li>';
        }).join('') + '</ul>' : kosongHtml('Tidak ada evaluasi yang perlu dikerjakan. 🎉')) + '</div></div>';
      $all('[data-go]', el).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      $all('[data-ev]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-detail', { id: b.dataset.ev }); }; });
      $all('[data-buka]', el).forEach(function (b) { b.onclick = function () { bukaMateri(d.materi[+b.dataset.buka]); }; });
    });
  },
};

VIEWS['SISWA:materi'] = {
  baca: function () { return [['siswa.materi']]; },
  render: function (el, params) {
    return rpc('siswa.materi').then(function (list) {
      var kelas = [];
      var mapel = [];
      list.forEach(function (m) {
        if (kelas.indexOf(m.kelasNama) < 0) kelas.push(m.kelasNama);
        if (m.mapel && mapel.indexOf(m.mapel) < 0) mapel.push(m.mapel);
      });
      el.innerHTML = pageHead('Materi', 'Materi dapat diakses kapan saja dan di mana saja.') +
        '<div class="toolbar"><input class="input grow" id="cari" placeholder="Cari judul materi…">' +
        '<select class="input" id="f-kelas"><option value="">Semua kelas</option>' + kelas.map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('') + '</select>' +
        '<select class="input" id="f-mapel"><option value="">Semua mapel</option>' + mapel.map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('') + '</select></div>' +
        '<div id="daftar"></div>';
      var tampil = function () {
        var q = $('#cari', el).value.toLowerCase();
        var k = $('#f-kelas', el).value;
        var mp = $('#f-mapel', el).value;
        var hasil = list.filter(function (m) {
          return (!q || m.judul.toLowerCase().indexOf(q) >= 0) && (!k || m.kelasNama === k) && (!mp || m.mapel === mp);
        });
        $('#daftar', el).innerHTML = hasil.length ? '<div class="grid g3">' + hasil.map(function (m) { return kartuMateriHtml(m, list.indexOf(m)); }).join('') + '</div>' : '<div class="card">' + kosongHtml('Belum ada materi.') + '</div>';
        $all('[data-buka]', el).forEach(function (b) { b.onclick = function () { bukaMateri(list[+b.dataset.buka]); }; });
      };
      ['#cari', '#f-kelas', '#f-mapel'].forEach(function (s) { $(s, el).oninput = tampil; });
      tampil();
      if (params.id && !S.route.dibuka) {
        var m = list.filter(function (x) { return x.id === params.id; })[0];
        if (m) { S.route.dibuka = true; bukaMateri(m); }
      }
    });
  },
};

VIEWS['SISWA:evaluasi'] = {
  baca: function () { return [['siswa.evaluasi']]; },
  render: function (el) {
    return rpc('siswa.evaluasi').then(function (list) {
      el.innerHTML = pageHead('Evaluasi', 'Kuis dan tugas dari trainer di kelas Anda.') +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Judul</th><th>Jenis</th><th>Kelas</th><th>Tenggat</th><th>Status</th><th>Nilai</th><th></th></tr></thead><tbody>' +
        (list.length ? list.map(function (e) {
          var aksi = { TERBUKA: 'Kerjakan', DIKERJAKAN: 'Lanjutkan', DIKUMPULKAN: 'Lihat', DINILAI: 'Lihat hasil', BELUM_DIBUKA: 'Detail', DITUTUP: 'Detail' }[e.statusSaya];
          return '<tr><td><b>' + esc(e.judul) + '</b>' + (e.mapel ? '<div class="muted small">' + esc(e.mapel) + '</div>' : '') + '</td><td>' + labelEv(e) + '</td><td>' + esc(e.kelasNama) +
            '</td><td class="nowrap">' + (e.tenggat ? fmtWaktu(e.tenggat) : '–') + '</td><td>' + badgeStatus(e.statusSaya) + (e.jawaban && e.jawaban.terlambat ? ' <span class="badge b-warn">Terlambat</span>' : '') +
            '</td><td><b>' + nilaiTeks(e.jawaban ? e.jawaban.nilaiAkhir : null) + '</b></td><td class="right"><button class="btn sm ' + (e.statusSaya === 'TERBUKA' || e.statusSaya === 'DIKERJAKAN' ? '' : 'out') + '" data-ev="' + esc(e.id) + '">' + aksi + '</button></td></tr>';
        }).join('') : '<tr><td colspan="7">' + kosongHtml('Belum ada evaluasi.') + '</td></tr>') + '</tbody></table></div></div>';
      $all('[data-ev]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-detail', { id: b.dataset.ev }); }; });
    });
  },
};

/* ---------- Detail evaluasi: kuis / ujian CBT / tugas ---------- */
var TIMER = null;
function hentikanTimer() { if (TIMER) { clearInterval(TIMER); TIMER = null; } }

function fmtSisa(detik) {
  detik = Math.max(0, Math.floor(detik));
  return (detik >= 3600 ? Math.floor(detik / 3600) + ':' : '') + String(Math.floor((detik % 3600) / 60)).padStart(2, '0') + ':' + String(detik % 60).padStart(2, '0');
}
/** "14.05" dalam zona waktu lembaga. */
function pukul(t) {
  try {
    return new Intl.DateTimeFormat('id-ID', { timeZone: S.info.zonaWaktu, hour: '2-digit', minute: '2-digit' }).format(new Date(t)).replace(':', '.');
  } catch (e) {
    return new Date(t).toTimeString().slice(0, 5);
  }
}

/* ---------- Soal: input jawaban & pembahasan (dipakai kuis, ujian CBT, dan penilaian trainer) ---------- */
/** Urutan tampil pilihan: urutOpsi (diacak server) atau urutan asli. Nilai jawaban tetap indeks asli. */
function urutanOpsi(q) {
  return q.urutOpsi && q.urutOpsi.length === (q.opsi || []).length ? q.urutOpsi : (q.opsi || []).map(function (x, i) { return i; });
}
/** Tulisan dua pilihan soal Benar/Salah: ["Benar", "Salah"], atau mis. ["Ya", "Tidak"] sesuai naskahnya. */
function labelBsSoal(q) {
  var l = q && q.labelBs;
  return Array.isArray(l) && l[0] && l[1] ? l : ['Benar', 'Salah'];
}
/** Nama bentuk soal untuk ditampilkan: "Pilihan ganda kompleks", "Benar/Salah", atau "Ya/Tidak". */
function namaBentukTampil(q) { return q.tipe === 'BS' && q.labelBs ? labelBsSoal(q).join('/') : LABEL_TIPE_SOAL[q.tipe || 'PG']; }
/* Penilaian isian singkat: sama persis dengan logicNormIsian_ s.d. logicIsianBenar_ di server (dijaga tes). */
function normIsian(s) {
  var t = rapiIsian(s);
  var angka = angkaIsian(t);
  if (angka !== null) return angka;
  var m = /^(rp\.? ?)?([-+]?\d[\d.,]*)(?: ?([a-z°%].*))?$/.exec(t);
  angka = m && (m[1] || m[3]) ? angkaIsian(m[2]) : null;
  return angka === null ? t : (m[1] ? 'rp' : '') + angka + (m[3] || '').replace(/\b([kcdm]?m|s)\^(-?\d)/g, '$1$2');
}
function rapiIsian(s) {
  return String(s === undefined || s === null ? '' : s).toLowerCase().replace(/[‐-―−]/g, '-')
    .replace(/<sup>([^<]*)<\/sup>/g, '^$1').replace(/<\/?(?:sub|b|i|u|em|strong)>/g, '')
    .replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, function (x) { return '^' + x.split('').map(function (c) { return '0123456789+-'.charAt('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'.indexOf(c)); }).join(''); })
    .replace(/[₀-₉]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); })
    .replace(/\s+/g, ' ').trim().replace(/[.]+$/, '').trim()
    .replace(/(\d) ?[x×] ?(?=\d)/g, '$1×').replace(/ ?([=+×÷*\/^<>≤≥≠:°%()[\]{}-]) ?/g, '$1');
}
function angkaIsian(t) {
  var r = t.replace(/\s/g, '');
  if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(r)) r = r.replace(/\./g, '').replace(',', '.');
  else if (/^[-+]?\d+([.,]\d+)?$/.test(r)) r = r.replace(',', '.');
  else return null;
  return String(Number(r));
}
function daftarIsian(s) {
  return rapiIsian(s).split(/[\s,;&]+/).filter(function (x) { return x && x !== 'dan' && x !== 'and'; }).map(normIsian).join(' ');
}
function isianBenar(jawaban, diterima) {
  var a = normIsian(jawaban);
  if (!a) return false;
  var berdaftar = function (s) { return /[;&]|,\D|\D,|\s(?:dan|and)\s/i.test(String(s)); };
  return (diterima || []).some(function (k) {
    return normIsian(k) === a || ((berdaftar(k) || berdaftar(jawaban)) && daftarIsian(k) === daftarIsian(jawaban));
  });
}
/** Benar/Salah baru terhitung terjawab bila semua pernyataannya diisi (sama dengan logicSudahDijawab_ di server). */
function soalDijawab(q, a) {
  if (a === undefined || a === null || a === '') return false;
  if (q.tipe === 'PGK') return Array.isArray(a) && a.length > 0;
  if (q.tipe === 'BS') return Array.isArray(a) && a.length > 0 && (q.opsi || a).every(function (_, i) { return a[i] === true || a[i] === false; });
  if (q.tipe === 'ISIAN' || q.tipe === 'ESAI') return String(a).trim() !== '';
  return !isNaN(Number(a));
}

/** Hasil satu soal yang sudah dikumpulkan: 'benar' | 'salah' | 'kosong' | 'poin' (poin per pilihan, mis. TKP) | 'esai'. */
function hasilSoal(q, a) {
  var tipe = q.tipe || 'PG';
  if (tipe === 'ESAI') return 'esai';
  if (!soalDijawab(q, a)) return 'kosong';
  if (tipe === 'PG' && Array.isArray(q.poinOpsi) && q.poinOpsi.length) return 'poin';
  var kunci = q.kunciJamak || [];
  var benar = tipe === 'ISIAN' ? isianBenar(a, kunci) :
    tipe === 'PGK' ? kunci.length === a.length && kunci.every(function (k) { return a.indexOf(k) >= 0; }) :
      tipe === 'BS' ? kunci.length > 0 && kunci.every(function (k, i) { return a[i] === k; }) : Number(a) === Number(q.kunci);
  return benar ? 'benar' : 'salah';
}
var LABEL_HASIL = { benar: ['Benar', 'b-ok'], salah: ['Salah', 'b-danger'], kosong: ['Tidak dijawab', ''], poin: ['Berpoin', 'b-info'], esai: ['Esai', 'b-info'] };

/** Kolom jawaban satu soal sesuai tipenya; a = jawaban tersimpan, isi = isiSoal(q) (dibuat sendiri bila tidak diberikan). */
function inputSoalHtml(q, a, isi) {
  var nama = 'j-' + q.id;
  if (q.tipe === 'ESAI') {
    return '<textarea class="input" data-jwb="esai" rows="5" placeholder="Tulis jawaban Anda…">' + esc(a || '') + '</textarea>' +
      '<div class="berkas-esai" data-berkas="' + esc(q.id) + '"></div>';
  }
  if (q.tipe === 'ISIAN') {
    return '<input class="input isian" data-jwb="isian" autocomplete="off" spellcheck="false" placeholder="Ketik jawaban singkat…" value="' + esc(a || '') + '">';
  }
  isi = isi || isiSoal(q);
  if (q.tipe === 'BS') {
    var label = labelBsSoal(q).map(esc);
    return '<p class="muted small petunjuk-pgk">Tentukan <b>' + label[0] + '</b> atau <b>' + label[1] + '</b> untuk ' + (q.opsi.length > 1 ? 'setiap pernyataan' : 'pernyataan ini') + '.</p><div class="bs-daftar' + (label[0] === 'Benar' ? '' : ' netral') + '">' + q.opsi.map(function (o, i) {
      var ada = Array.isArray(a) && (a[i] === true || a[i] === false);
      return '<div class="bs-baris' + (ada ? ' isi' : '') + '" role="radiogroup" aria-label="Pernyataan ' + (i + 1) + '"><span class="bs-no">' + (i + 1) + '</span><span class="bs-teks pre">' + isi.opsi[i] + '</span><span class="bs-tombol">' +
        [true, false].map(function (v) {
          return '<label class="' + (v ? 'benar' : 'salah') + '"><input type="radio" name="' + nama + '-' + i + '" data-jwb="bs" data-i="' + i + '" value="' + v + '"' + (ada && a[i] === v ? ' checked' : '') +
            ' aria-label="Pernyataan ' + (i + 1) + ' ' + label[v ? 0 : 1].toLowerCase() + '"><span>' + label[v ? 0 : 1] + '</span></label>';
        }).join('') + '</span></div>';
    }).join('') + '</div>';
  }
  var jamak = q.tipe === 'PGK';
  return (jamak ? '<p class="muted small petunjuk-pgk">Pilih <b>semua</b> jawaban yang benar (bisa lebih dari satu).</p>' : '') + urutanOpsi(q).map(function (asli, pos) {
    var cek = jamak ? Array.isArray(a) && a.indexOf(asli) >= 0 : a !== undefined && a !== null && a !== '' && Number(a) === asli;
    return '<label class="opt' + (jamak ? ' jamak' : ' tunggal') + (cek ? ' sel' : '') + '"><input type="' + (jamak ? 'checkbox' : 'radio') + '" name="' + nama + '" data-jwb="' + (jamak ? 'pgk' : 'pg') + '" value="' + asli + '"' + (cek ? ' checked' : '') + '>' +
      '<b class="huruf">' + huruf(pos) + '</b><span class="isi-opsi pre">' + isi.opsi[asli] + '</span></label>';
  }).join('');
}
/** Warnai pilihan yang sedang dipilih. */
function tandaiPilihan(root) {
  $all('.opt', root).forEach(function (o) { var i = $('input', o); if (i) o.classList.toggle('sel', i.checked); });
  $all('.bs-baris', root).forEach(function (b) { b.classList.toggle('isi', !!$('input:checked', b)); });
}

/** Baca jawaban satu soal dari kotaknya; undefined = belum dijawab. */
function bacaJawabanSoal(q, box) {
  if (q.tipe === 'ESAI') {
    var v = $('[data-jwb=esai]', box).value;
    return v.trim() ? v : undefined;
  }
  if (q.tipe === 'ISIAN') {
    var s = $('[data-jwb=isian]', box).value.trim();
    return s || undefined;
  }
  if (q.tipe === 'BS') {
    var arr = q.opsi.map(function (o, i) {
      var c = $('input[data-i="' + i + '"]:checked', box);
      return c ? c.value === 'true' : null;
    });
    return arr.some(function (x) { return x !== null; }) ? arr : undefined;
  }
  if (q.tipe === 'PGK') {
    var p = $all('[data-jwb=pgk]:checked', box).map(function (x) { return Number(x.value); }).sort(function (x, y) { return x - y; });
    return p.length ? p : undefined;
  }
  var c = $('[data-jwb=pg]:checked', box);
  return c ? Number(c.value) : undefined;
}

/** Tampilan jawaban + kunci satu soal (pembahasan siswa & penilaian trainer). */
function jawabanDanKunciHtml(q, a, isi) {
  var html = '';
  var tipe = q.tipe || 'PG';
  isi = isi || isiSoal(q);
  if (tipe === 'ISIAN') {
    var kosong = a === undefined || a === null || a === '';
    var benar = isianBenar(a, q.kunciJamak);
    html += '<div class="opt ' + (kosong ? '' : benar ? 'correct' : 'wrong') + '"><span class="grow">Jawaban: <b>' + esc(kosong ? '(kosong)' : a) + '</b></span>' +
      (kosong ? '' : benar ? '<span class="badge b-ok">Benar</span>' : '<span class="badge b-danger">Salah</span>') + '</div>' +
      '<p class="small" style="margin-top:6px">Jawaban yang diterima: <b>' + (q.kunciJamak || []).map(esc).join('</b> · <b>') + '</b></p>';
  } else if (tipe === 'BS') {
    html += '<div class="table-wrap"><table class="t bs-tabel"><thead><tr><th>Pernyataan</th><th>Jawaban</th><th>Kunci</th></tr></thead><tbody>' + q.opsi.map(function (o, i) {
      var x = Array.isArray(a) ? a[i] : null;
      var k = (q.kunciJamak || [])[i];
      var lbl = function (v) { return v === true ? esc(labelBsSoal(q)[0]) : v === false ? esc(labelBsSoal(q)[1]) : '–'; };
      return '<tr class="' + (x === null || x === undefined ? '' : x === k ? 'baris-ok' : 'baris-salah') + '"><td class="pre bs-teks">' + isi.opsi[i] + '</td><td>' + lbl(x) + '</td><td><b>' + lbl(k) + '</b></td></tr>';
    }).join('') + '</tbody></table></div>';
  } else {
    var jamak = tipe === 'PGK';
    var kunciSet = jamak ? q.kunciJamak || [] : [q.kunci];
    var pilihSet = jamak ? (Array.isArray(a) ? a : []) : a === undefined || a === null || a === '' ? [] : [Number(a)];
    html += urutanOpsi(q).map(function (asli, pos) {
      var kunci = kunciSet.indexOf(asli) >= 0;
      var pilih = pilihSet.indexOf(asli) >= 0;
      var kls = q.poinOpsi ? (pilih ? 'sel' : '') : kunci ? 'correct' : pilih ? 'wrong' : '';
      return '<div class="opt' + (jamak ? ' jamak' : '') + ' ' + kls + '"><b class="huruf">' + huruf(pos) + '</b><span class="isi-opsi pre">' + isi.opsi[asli] + '</span>' +
        (pilih ? '<span class="small">Dipilih</span>' : '') +
        (q.poinOpsi ? '<span class="badge' + (kunci ? ' b-ok' : '') + '">' + nilaiTeks(q.poinOpsi[asli]) + ' poin</span>' : kunci ? '<span class="badge b-ok">Kunci</span>' : '') + '</div>';
    }).join('');
    if (!pilihSet.length) html += '<p class="muted small" style="margin-top:6px">Tidak dijawab.</p>';
  }
  return html;
}

VIEWS['SISWA:evaluasi-detail'] = {
  induk: 'evaluasi',
  baca: function (params) { return [['siswa.evaluasi.detail', { id: params.id, perangkat: idPerangkat() }]]; },
  render: function (el, params) {
    hentikanTimer();
    return rpc('siswa.evaluasi.detail', { id: params.id, perangkat: idPerangkat() }).then(function (d) {
      var ev = d.evaluasi;
      if (ev.cbt && d.statusSaya === 'DIKERJAKAN') return renderUjianCbt(el, d);
      var info = '<div class="pill-list" style="margin-bottom:12px">' + badgeStatus(d.statusSaya) + '<span class="badge">' + labelEv(ev) + '</span>' +
        (ev.mapel ? '<span class="badge">' + esc(ev.mapel) + '</span>' : '') + (ev.tenggat ? '<span class="badge b-warn">Tenggat ' + fmtWaktu(ev.tenggat) + '</span>' : '') +
        (ev.durasiMenit ? '<span class="badge b-info">' + ev.durasiMenit + ' menit</span>' : '') + '<span class="badge">KKM ' + nilaiTeks(ev.kkm) + '</span></div>';
      var head = '<button class="linkbtn" id="kembali">← Kembali ke daftar evaluasi</button><div style="height:10px"></div>' + pageHead(ev.judul) + info;
      var petunjuk = (ev.deskripsi ? '<div class="card" style="margin-bottom:16px"><div class="card-body pre">' + linkify(ev.deskripsi) + '</div></div>' : '') + lampiranEvaluasiHtml(ev, d.statusSaya);
      var hasil = hasilEvaluasiHtml(d);

      if (ev.tipe === 'KUIS') {
        if (d.statusSaya === 'DIKERJAKAN') return renderKerjakanKuis(el, head, d);
        if (ev.cbt && d.statusSaya === 'TERBUKA') {
          el.innerHTML = head + petunjuk + persiapanCbtHtml(d);
          pasangPersiapanCbt(el, d);
          $('#kembali', el).onclick = function () { go('evaluasi'); };
          return;
        }
        var nama = ev.cbt ? 'Ujian' : 'Kuis';
        var tombol = '';
        if (d.statusSaya === 'TERBUKA') tombol = '<button class="btn" id="mulai" style="height:42px">Mulai kuis</button>';
        else if (d.statusSaya === 'BELUM_DIBUKA') tombol = alertHtml(nama + ' dibuka pada ' + fmtWaktu(ev.mulai) + '.', 'info');
        else if (d.statusSaya === 'DITUTUP') tombol = alertHtml(nama + ' sudah ditutup.', 'warn');
        el.innerHTML = head + hasil + petunjuk +
          (d.statusSaya === 'TERBUKA' ? '<div class="card"><div class="card-body"><p><b>' + (d.jumlahSoal || 0) + ' soal</b>' + (ev.durasiMenit ? ' · waktu ' + ev.durasiMenit + ' menit sejak dimulai' : '') + '.</p>' +
            '<p class="muted small" style="margin:6px 0 14px">Pastikan koneksi internet stabil. Jawaban tersimpan sementara di perangkat ini dan dikumpulkan otomatis saat waktu habis. Kuis hanya dapat dikerjakan satu kali.</p>' + tombol + '</div></div>' : tombol) +
          daftarPembahasanHtml(d);
        pasangSaringPembahasan(el);
        if ($('#mulai', el)) $('#mulai', el).onclick = function () {
          konfirmasi('Mulai mengerjakan kuis sekarang?' + (ev.durasiMenit ? ' Waktu ' + ev.durasiMenit + ' menit akan langsung berjalan.' : ''), { ya: 'Mulai' }).then(function (ya) {
            if (!ya) return;
            sibuk($('#mulai', el), function () { return rpc('siswa.evaluasi.mulai', { id: ev.id }).then(function () { renderView(); }); });
          });
        };
      } else {
        el.innerHTML = head + hasil + petunjuk + formTugasHtml(d);
        pasangFormTugas(el, d);
      }
      $('#kembali', el).onclick = function () { go('evaluasi'); };
    });
  },
};

/** Ringkasan hasil (nilai, skor per bagian & ambang batas, umpan balik) setelah dikumpulkan. */
function hasilEvaluasiHtml(d) {
  var ev = d.evaluasi;
  var j = d.jawaban;
  if (d.statusSaya === 'DINILAI' && j.nilaiDisembunyikan) {
    return '<div class="card" style="margin-bottom:16px"><div class="card-body" style="text-align:center"><div style="font-size:40px">✅</div><h2>' + (ev.cbt ? 'Ujian selesai' : 'Jawaban terkumpul') + '</h2>' +
      '<p class="muted" style="margin-top:6px">Jawaban Anda dikumpulkan pada ' + fmtWaktu(j.dikumpulkan) + '. Nilai akan diumumkan oleh trainer.</p>' +
      (j.umpanBalik ? '<div class="alert info" style="margin-top:12px;text-align:left"><b>Umpan balik trainer:</b><div class="pre">' + linkify(j.umpanBalik) + '</div></div>' : '') + '</div></div>';
  }
  if (d.statusSaya === 'DINILAI') {
    var tuntas = j.nilaiAkhir >= (ev.kkm || 0);
    return '<div class="card" style="margin-bottom:16px"><div class="card-body" style="text-align:center"><p class="muted">Nilai Anda</p><p style="font-size:44px;font-weight:800;color:' + (tuntas ? 'var(--ok)' : 'var(--danger)') + '">' + nilaiTeks(j.nilaiAkhir) + '</p>' +
      '<p>' + (tuntas ? '<span class="badge b-ok">Tuntas</span>' : '<span class="badge b-danger">Belum tuntas</span>') + (j.terlambat ? ' <span class="badge b-warn">Dikumpulkan terlambat</span>' : '') + '</p>' +
      rekapJawabanHtml(d.skor) +
      (j.umpanBalik ? '<div class="alert info" style="margin-top:12px;text-align:left"><b>Umpan balik trainer:</b><div class="pre">' + linkify(j.umpanBalik) + '</div></div>' : '') + '</div></div>' +
      skorBagianHtml(d.skor);
  }
  if (d.statusSaya === 'DIKUMPULKAN') {
    return alertHtml('Jawaban sudah dikumpulkan pada ' + fmtWaktu(j.dikumpulkan) + (j.terlambat ? ' (terlambat)' : '') + '. Menunggu penilaian trainer.', 'ok') + '<div style="height:16px"></div>' + skorBagianHtml(d.skor) +
      (d.skor && d.skor.rekap ? '<div class="card" style="margin-bottom:16px"><div class="card-body rekap-sementara">' + rekapJawabanHtml(d.skor) + '</div></div>' : '');
  }
  return '';
}

/** Jumlah soal benar, salah, dan kosong (soal berpoin per pilihan & esai dihitung terpisah). */
function rekapJawabanHtml(skor) {
  var r = skor && skor.rekap;
  if (!r) return '';
  var kotak = function (n, label, kls) { return '<div class="' + kls + '"><b>' + n + '</b><span class="small">' + label + '</span></div>'; };
  return '<div class="rekap-jawaban">' + kotak(r.benar, 'Benar', 'r-benar') + kotak(r.salah, 'Salah', 'r-salah') + kotak(r.kosong, 'Kosong', 'r-kosong') +
    (r.poin ? kotak(r.poin, 'Soal berpoin', '') : '') + (r.esai ? kotak(r.esai, 'Esai', '') : '') + '</div>';
}

/** Tabel skor per bagian (subtes) beserta ambang batas. */
function skorBagianHtml(skor, opts) {
  if (!skor) return '';
  var staf = opts && opts.staf;
  var bagian = skor.bagian || [];
  var gagal = bagian.filter(function (b) { return b.lulus === false; }).map(function (b) { return b.nama; });
  return '<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Skor' + (skor.sementara ? ' sementara' : '') + '</h2><span class="muted small">Total <b>' + nilaiTeks(skor.poin) + '</b> dari ' + nilaiTeks(skor.total) + ' poin</span></div>' +
    (bagian.length ? '<div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Bagian</th><th>Benar</th><th>Skor</th><th>Ambang batas</th><th>Status</th></tr></thead><tbody>' +
      bagian.map(function (b) {
        return '<tr><td><b>' + esc(b.nama || 'Umum') + '</b></td><td>' + b.benar + ' / ' + b.jumlah + '</td><td><b>' + nilaiTeks(b.poin) + '</b> / ' + nilaiTeks(b.total) + '</td><td>' +
          (b.ambang === null ? '–' : nilaiTeks(b.ambang)) + '</td><td>' + (b.lulus === null ? '–' : b.lulus ? '<span class="badge b-ok">Memenuhi</span>' : '<span class="badge b-danger">Di bawah ambang</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '') +
    (skor.lulusAmbang === null || skor.lulusAmbang === undefined ? '' : '<div class="card-body">' + (skor.lulusAmbang ? alertHtml(staf ? 'Skor memenuhi ambang batas semua bagian.' : '🎉 Skor Anda memenuhi ambang batas semua bagian.', 'ok') :
      alertHtml('Skor belum memenuhi ambang batas pada: <b>' + gagal.map(esc).join(', ') + '</b>.', 'warn')) + '</div>') + '</div>';
}

/** Lampiran evaluasi untuk siswa. Pada kuis, lampiran baru dikirim server setelah kuis dimulai. */
function lampiranEvaluasiHtml(ev, status) {
  var list = ev.lampiran || [];
  if (list.length) {
    return '<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Lampiran (' + list.length + ')</h2></div><div class="card-body lamp-list">' +
      list.map(function (l) { return lampiranHtml(l, { pratinjau: true }); }).join('') + '</div></div>';
  }
  if (ev.jumlahLampiran && ev.tipe === 'KUIS' && status === 'TERBUKA') {
    return alertHtml((ev.cbt ? 'Ujian' : 'Kuis') + ' ini memiliki ' + ev.jumlahLampiran + ' lampiran yang dapat dibuka setelah dimulai.', 'info') + '<div style="height:16px"></div>';
  }
  return '';
}

/** Daftar pembahasan beserta saringan Benar/Salah/Kosong. */
function daftarPembahasanHtml(d) {
  if (!d.soal || !d.soal.length) return '';
  var saya = d.jawabanSaya || {};
  var n = {};
  d.soal.forEach(function (q) { var h = hasilSoal(q, saya[q.id]); n[h] = (n[h] || 0) + 1; });
  var pilihan = [['', 'Semua', d.soal.length], ['benar', 'Benar', n.benar], ['salah', 'Salah', n.salah], ['kosong', 'Kosong', n.kosong]].filter(function (x) { return x[2]; });
  return '<div class="saring-bahas"><h2>Pembahasan</h2>' + (pilihan.length > 2 ? '<div class="seg">' + pilihan.map(function (x, i) {
    return '<label><input type="radio" name="saring-bahas" value="' + x[0] + '"' + (i ? '' : ' checked') + '><span>' + x[1] + ' (' + x[2] + ')</span></label>';
  }).join('') + '</div>' : '') + '</div><div id="daftar-bahas">' + d.soal.map(function (q) { return soalPembahasanHtml(q, saya, d.skorEsai || {}, d.lampiranEsai || {}); }).join('') + '</div>';
}
function pasangSaringPembahasan(el) {
  $all('input[name=saring-bahas]', el).forEach(function (r) {
    r.onchange = function () { $all('#daftar-bahas > .q', el).forEach(function (q) { q.classList.toggle('hidden', !!r.value && q.dataset.hasil !== r.value); }); };
  });
}

function soalPembahasanHtml(q, jawabanSaya, skorEsai, lampiranEsai) {
  var isi = isiSoal(q);
  var hasil = hasilSoal(q, jawabanSaya[q.id]);
  var html = '<div class="q" data-hasil="' + hasil + '"><div class="q-head"><div class="q-num">' + q.nomor + '</div><div class="grow">' +
    '<div class="pill-list" style="margin-bottom:6px"><span class="badge ' + LABEL_HASIL[hasil][1] + '">' + LABEL_HASIL[hasil][0] + '</span>' + (q.bagian ? '<span class="muted small">' + esc(q.bagian) + '</span>' : '') + '</div>' + isi.tanya;
  if (q.tipe === 'ESAI') {
    var berkas = (lampiranEsai || {})[q.id];
    html += '<div class="alert info" style="margin-top:10px"><b>Jawaban Anda:</b><div class="pre">' + esc(jawabanSaya[q.id] || (berkas ? '' : '(kosong)')) + '</div></div>' +
      (berkas ? lampiranHtml(berkas) : '') +
      (skorEsai[q.id] !== undefined ? '<p class="small" style="margin-top:6px">Skor: <b>' + skorEsai[q.id] + '</b> / ' + q.bobot + '</p>' : '');
  } else {
    html += jawabanDanKunciHtml(q, jawabanSaya[q.id], isi);
  }
  if (isi.pembahasan) html += '<div class="bahas pre"><b>Pembahasan</b>\n' + isi.pembahasan + '</div>';
  return html + '</div></div></div>';
}

function renderKerjakanKuis(el, head, d) {
  var ev = d.evaluasi;
  var kunciDraf = 'nura_draf_' + d.jawaban.id;
  var draf = {};
  try { draf = JSON.parse(localStorage.getItem(kunciDraf) || '{}'); } catch (e) { draf = {}; }
  // File jawaban esai yang sudah diunggah (disimpan di draf agar tidak hilang saat halaman dimuat ulang).
  var berkasEsai = draf.__lampiran || {};
  var selisih = d.sekarang ? new Date(d.sekarang).getTime() - Date.now() : 0;
  var bagianSebelum = '';
  el.innerHTML = head + lampiranEvaluasiHtml(ev, d.statusSaya) +
    '<div class="timer"><span><b id="terjawab">0</b> / ' + d.soal.length + ' soal terjawab</span>' + (d.batasWaktu ? '<span class="clock" id="jam">--:--</span>' : '') + '</div>' +
    '<form id="form-kuis">' + d.soal.map(function (q) {
      var judul = q.bagian && q.bagian !== bagianSebelum ? '<h2 class="judul-bagian">' + esc(q.bagian) + '</h2>' : '';
      bagianSebelum = q.bagian || '';
      var isi = isiSoal(q);
      return judul + '<div class="q" data-q="' + esc(q.id) + '"><div class="q-head"><div class="q-num">' + q.nomor + '</div><div class="grow">' + isi.tanya +
        '<div class="muted small">' + nilaiTeks(q.bobot) + ' poin' + (q.tipe !== 'PG' ? ' · ' + esc(namaBentukTampil(q).toLowerCase()) : '') + '</div>' +
        '<div class="jawab">' + inputSoalHtml(q, draf[q.id], isi) + '</div></div></div></div>';
    }).join('') +
    '<div class="actions" style="justify-content:flex-end;margin-top:16px"><button class="btn" type="submit" style="height:42px">Kumpulkan jawaban</button></div></form>';
  $('#kembali', el).onclick = function () { hentikanTimer(); go('evaluasi'); };
  var form = $('#form-kuis', el);
  var simpanDraf = function () {};
  var gambarBerkas = function (qid) {
    var box = $('[data-berkas="' + qid + '"]', form);
    var b = berkasEsai[qid];
    box.innerHTML = b ? '<div style="margin-top:6px">' + lampiranHtml(b, { hapus: qid }) + '</div>' :
      '<div style="margin-top:6px"><label class="linkbtn small file-btn">📎 Unggah file jawaban (foto, PDF, dll.)<input type="file" data-unggah-esai></label></div>';
    var inp = $('[data-unggah-esai]', box);
    if (inp) pasangUnggahBanyak(inp, 'ESAI', ev.id, function (meta) { berkasEsai[qid] = meta; gambarBerkas(qid); simpanDraf(); }, { label: $('label', box) });
    var lepas = $('[data-hapus-lamp]', box);
    if (lepas) lepas.onclick = function () { delete berkasEsai[qid]; gambarBerkas(qid); simpanDraf(); };
  };
  d.soal.forEach(function (q) { if (q.tipe === 'ESAI') gambarBerkas(q.id); });
  var kumpulkanJawaban = function () {
    var j = {};
    d.soal.forEach(function (q) {
      var v = bacaJawabanSoal(q, $('[data-q="' + q.id + '"] .jawab', form));
      if (v !== undefined) j[q.id] = v;
    });
    return j;
  };
  var terjawab = function (j) {
    return d.soal.filter(function (q) { return soalDijawab(q, j[q.id]) || berkasEsai[q.id]; }).length;
  };
  simpanDraf = function () {
    var j = kumpulkanJawaban();
    $('#terjawab', el).textContent = terjawab(j);
    try { localStorage.setItem(kunciDraf, JSON.stringify(Object.assign({}, j, { __lampiran: berkasEsai }))); } catch (e) { /* abaikan */ }
  };
  var perbarui = function () {
    tandaiPilihan(form);
    simpanDraf();
  };
  form.oninput = perbarui;
  form.onchange = perbarui;
  perbarui();
  var terkirim = false;
  var kirim = function (otomatis) {
    if (terkirim) return Promise.resolve();
    terkirim = true;
    hentikanTimer();
    return rpc('siswa.evaluasi.kirim', { id: ev.id, jawaban: kumpulkanJawaban(), lampiranEsai: berkasEsai }).then(function () {
      try { localStorage.removeItem(kunciDraf); } catch (e) { /* abaikan */ }
      toast(otomatis ? 'Waktu habis — jawaban dikumpulkan otomatis.' : 'Jawaban berhasil dikumpulkan.', 'ok');
      renderView();
    }).catch(function (e) {
      terkirim = false;
      toast(e.message, 'err');
    });
  };
  form.onsubmit = function (e) {
    e.preventDefault();
    var belum = d.soal.length - terjawab(kumpulkanJawaban());
    konfirmasi(belum > 0 ? 'Masih ada <b>' + belum + '</b> soal belum dijawab. Kumpulkan sekarang?' : 'Kumpulkan jawaban sekarang? Jawaban tidak dapat diubah lagi.', { ya: 'Kumpulkan' }).then(function (ya) {
      if (ya) sibuk($('button[type=submit]', form), function () { return kirim(false); });
    });
  };
  if (d.batasWaktu) {
    var akhir = new Date(d.batasWaktu).getTime();
    var tick = function () {
      var sisa = Math.max(0, Math.floor((akhir - Date.now() - selisih) / 1000));
      var jam = $('#jam');
      if (!jam) return hentikanTimer();
      jam.textContent = fmtSisa(sisa);
      jam.classList.toggle('low', sisa < 60);
      if (sisa <= 0) kirim(true);
    };
    tick();
    TIMER = setInterval(tick, 1000);
  }
}

/* ---------- Ujian CBT ---------- */
/** Halaman persiapan: konfirmasi data peserta, tata tertib, token. */
function persiapanCbtHtml(d) {
  var ev = d.evaluasi;
  var bagian = (d.bagian || []).filter(function (b) { return b.nama; });
  var waktu = ev.waktuPerBagian ? 'Tiap bagian memiliki waktu sendiri (total ' + ev.durasiMenit + ' menit)' :
    ev.durasiMenit ? ev.durasiMenit + ' menit' : 'Tanpa batas durasi' + (ev.tenggat ? ' (sampai ' + fmtWaktu(ev.tenggat) + ')' : '');
  var aturan = [
    'Soal tampil satu per satu. Pindah soal dengan tombol <b>Sebelumnya/Berikutnya</b> atau <b>Daftar soal</b>.',
    'Centang <b>Ragu-ragu</b> pada soal yang ingin ditinjau kembali.',
    'Jawaban <b>tersimpan otomatis</b>. Bila koneksi terputus, tetap kerjakan; jawaban aman di perangkat ini dan terkirim saat koneksi kembali.',
    ev.waktuPerBagian ? 'Bagian dikerjakan <b>berurutan</b>. Bagian yang sudah ditutup atau habis waktunya tidak dapat dibuka kembali.' : '',
    'Jangan meninggalkan halaman ujian (berpindah aplikasi/tab). Setiap kali keluar tercatat sebagai pelanggaran' +
      (ev.maksPelanggaran ? '; setelah <b>' + ev.maksPelanggaran + ' kali</b> ujian terkunci sampai dibuka pengawas.' : '.'),
    ev.kunciPerangkat ? 'Ujian hanya dapat dikerjakan di <b>satu perangkat</b>. Untuk pindah perangkat, minta izin pengawas.' : '',
    ev.minMenit ? 'Tombol <b>Selesai</b> aktif setelah ' + ev.minMenit + ' menit.' : '',
    'Saat waktu habis, jawaban dikumpulkan otomatis.',
  ].filter(Boolean);
  return '<div class="grid g2 cbt-siap">' +
    '<div class="card"><div class="card-head"><h2>Konfirmasi data peserta</h2></div><div class="card-body"><dl class="data-list">' +
    '<dt>Nama</dt><dd><b>' + esc(S.user.nama) + '</b></dd><dt>Username</dt><dd>' + esc(S.user.username) + '</dd><dt>Kelas</dt><dd>' + esc(ev.kelasNama || '-') + '</dd>' +
    '<dt>Ujian</dt><dd>' + esc(ev.judul) + '</dd>' + (ev.mapel ? '<dt>Mata pelajaran</dt><dd>' + esc(ev.mapel) + '</dd>' : '') +
    '<dt>Jumlah soal</dt><dd>' + (d.jumlahSoal || 0) + '</dd><dt>Waktu</dt><dd>' + waktu + '</dd></dl>' +
    (bagian.length ? '<div class="table-wrap" style="margin-top:12px"><table class="t"><thead><tr><th>Bagian</th><th>Soal</th>' + (ev.waktuPerBagian ? '<th>Waktu</th>' : '') + '</tr></thead><tbody>' +
      bagian.map(function (b) { return '<tr><td>' + esc(b.nama) + '</td><td>' + b.jumlah + '</td>' + (ev.waktuPerBagian ? '<td>' + b.durasiMenit + ' menit</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' : '') +
    '</div></div>' +
    '<div class="card"><div class="card-head"><h2>Tata tertib</h2></div><div class="card-body"><ol class="aturan">' + aturan.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ol>' +
    '<form class="form" id="form-mulai-cbt" style="margin-top:14px">' +
    (ev.pakaiToken ? '<label class="field"><span>Token ujian</span><input class="input token-input" name="token" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="Minta token dari pengawas"></label>' : '') +
    '<label class="check"><input type="checkbox" name="setuju" required><span>Data saya sudah benar dan saya siap mengikuti ujian.</span></label>' +
    '<button class="btn" type="submit" style="height:44px">Mulai ujian</button></form></div></div></div>';
}

function mintaLayarPenuh() {
  var de = document.documentElement;
  try {
    var f = de.requestFullscreen || de.webkitRequestFullscreen;
    if (f && !document.fullscreenElement) {
      var r = f.call(de);
      if (r && r.catch) r.catch(function () { /* tidak diizinkan: abaikan */ });
    }
  } catch (e) { /* abaikan */ }
}

function pasangPersiapanCbt(el, d) {
  var form = $('#form-mulai-cbt', el);
  form.onsubmit = function (e) {
    e.preventDefault();
    if (!form.reportValidity()) return;
    var data = bacaForm(form);
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) mintaLayarPenuh();
    sibuk($('button[type=submit]', form), function () {
      return rpc('siswa.evaluasi.mulai', { id: d.evaluasi.id, token: data.token || '', perangkat: idPerangkat() }).then(function () { renderView(); });
    });
  };
}

function layarPerangkatLain(el, d) {
  el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar evaluasi</button><div style="height:10px"></div>' + pageHead(d.evaluasi.judul) +
    '<div class="card"><div class="card-body" style="text-align:center;max-width:560px;margin:0 auto"><div style="font-size:44px">📱</div><h2>Ujian sedang dikerjakan di perangkat lain</h2>' +
    '<p style="margin:8px 0 14px">Ujian ini terkunci ke perangkat tempat Anda memulainya. Untuk melanjutkan di perangkat ini, minta pengawas menekan <b>Izinkan pindah perangkat</b>, lalu tekan <b>Coba lagi</b>. Jawaban yang sudah tersimpan tidak hilang.</p>' +
    '<button class="btn" id="coba">Coba lagi</button></div></div>';
  $('#kembali', el).onclick = function () { go('evaluasi'); };
  $('#coba', el).onclick = function () { renderView(); };
}

/**
 * Muat semua gambar soal lebih awal (dua sekaligus, mulai dari soal yang sedang dibuka) agar soal berikutnya langsung
 * tampil lengkap dan gambarnya tetap ada bila koneksi terputus di tengah ujian.
 */
function muatAwalGambar(soal, dari) {
  var antre = [];
  soal.slice(dari).concat(soal.slice(0, dari)).forEach(function (q) {
    daftarGambarSoal(q).forEach(function (g) { if (g && g.fileId && antre.indexOf(urlGambar(g.fileId)) < 0) antre.push(urlGambar(g.fileId)); });
  });
  var simpan = [];
  var lanjut = function () {
    if (!antre.length) return;
    var i = new Image();
    i.onload = i.onerror = lanjut;
    simpan.push(i);
    i.src = antre.shift();
  };
  lanjut();
  lanjut();
  return { gambar: simpan, berhenti: function () { antre = []; } };
}

/**
 * Layar ujian CBT: satu soal per layar, panel nomor soal, ragu-ragu, ukuran huruf, sisa waktu (mengikuti jam
 * server), simpan otomatis (lokal seketika, ke server berkala), pelanggaran saat meninggalkan halaman,
 * layar terkunci, bagian berwaktu, dan pengumpulan otomatis saat waktu habis.
 * coba = {tutup, mulai}: "Tampilan siswa" untuk trainer — tampilannya sama persis, tetapi tidak ada yang disimpan,
 * dikirim ke server, atau dihitung waktunya.
 */
function renderUjianCbt(el, d, coba) {
  var ev = d.evaluasi;
  if (!coba) hentikanTimer();
  if (d.perangkatLain) return layarPerangkatLain(el, d);
  var jumlahBagian = ev.waktuPerBagian ? (d.bagian || []).length : 0;
  var U = {
    soal: d.soal || [],
    idx: 0,
    jawaban: {},
    ragu: {},
    lampiranEsai: {},
    t: 0,
    kunci: 'nura_cbt_' + d.jawaban.id,
    kotor: false,
    kotorSejak: 0,
    sibuk: false,
    kirimLagi: false,
    antre: [],
    selisih: d.sekarang ? new Date(d.sekarang).getTime() - Date.now() : 0,
    batas: d.batasWaktu ? new Date(d.batasWaktu).getTime() : 0,
    minSelesai: d.minSelesai ? new Date(d.minSelesai).getTime() : 0,
    bagianAktif: d.bagianAktif === undefined || d.bagianAktif === null ? -1 : d.bagianAktif,
    selesai: false,
    prosesAkhir: false,
    terkunci: false,
    pelanggaran: d.pelanggaran || 0,
    tersimpan: '',
    gagal: '',
    peringatan: {},
    keluarSejak: 0,
    abaikanKeluarSampai: 0,
    timerSimpan: 0,
    terakhirKirim: Date.now(),
  };
  var bagianTerakhir = !jumlahBagian || U.bagianAktif >= jumlahBagian - 1;
  var namaBagian = jumlahBagian ? d.bagian[U.bagianAktif].nama : '';
  if (!U.soal.length) {
    el.innerHTML = alertHtml('Soal ujian tidak dapat dimuat. <button class="linkbtn" id="ulang">Muat ulang</button>', 'err');
    $('#ulang', el).onclick = renderView;
    return;
  }
  // Progres: server vs. salinan di perangkat ini — pakai yang paling baru.
  var srv = d.progres || {};
  var lok = null;
  try { lok = coba ? null : JSON.parse(localStorage.getItem(U.kunci) || 'null'); } catch (e) { lok = null; }
  var pakai = srv;
  if (lok && (lok.t || 0) > (srv.t || 0) && (lok.bagian === undefined ? -1 : lok.bagian) === U.bagianAktif) {
    pakai = lok;
    U.kotor = true;
    U.kotorSejak = Date.now();
  }
  var adaSoal = {};
  U.soal.forEach(function (q) { adaSoal[q.id] = true; });
  Object.keys(pakai.jawaban || {}).forEach(function (k) { if (adaSoal[k]) U.jawaban[k] = pakai.jawaban[k]; });
  Object.keys(pakai.lampiranEsai || {}).forEach(function (k) { if (adaSoal[k]) U.lampiranEsai[k] = pakai.lampiranEsai[k]; });
  (pakai.ragu || []).forEach(function (id) { if (adaSoal[id]) U.ragu[id] = true; });
  U.t = pakai.t || 0;
  U.idx = Math.max(0, Math.min(U.soal.length - 1, Number(coba ? coba.mulai : pakai.posisi) || 0));
  if (lok && Array.isArray(lok.antre)) U.antre = lok.antre.slice(0, 20);

  var ukuran = 1;
  try { ukuran = Math.max(0, Math.min(3, Number(localStorage.getItem('nura_cbt_huruf') || 1))); } catch (e) { ukuran = 1; }
  var lampiranUjian = ev.lampiran || [];
  if (!coba) document.body.classList.add('mode-ujian');
  el.innerHTML = '<div class="cbt" data-ukuran="' + ukuran + '">' +
    (coba ? '<div class="cbt-coba"><span>👁 <b>Tampilan siswa</b> — hanya pratinjau, jawaban tidak disimpan.</span><button type="button" class="btn sm" data-keluar>Tutup</button></div>' : '') +
    '<header class="cbt-head"><div class="cbt-judul"><b>' + esc(ev.judul) + '</b><span>' + esc(S.user.nama) + (ev.mapel ? ' · ' + esc(ev.mapel) : '') + '</span></div>' +
    '<div class="cbt-alat"><span class="cbt-simpan" aria-live="polite"></span>' +
    '<span class="cbt-huruf"><button type="button" class="btn sm ghost" data-huruf="-1" title="Perkecil huruf" aria-label="Perkecil huruf">A−</button><button type="button" class="btn sm ghost" data-huruf="1" title="Perbesar huruf" aria-label="Perbesar huruf">A+</button></span>' +
    (lampiranUjian.length ? '<button type="button" class="btn sm ghost cbt-alat-dt" data-lampiran-ujian title="Lampiran ujian">📎 ' + lampiranUjian.length + '</button>' : '') +
    (U.batas ? '<span class="clock" id="jam" title="Sisa waktu' + (jumlahBagian ? ' bagian ini' : '') + '">--:--</span>' : coba && ev.durasiMenit ? '<span class="clock" title="Waktu ujian">' + fmtSisa(ev.durasiMenit * 60) + '</span>' : '') +
    '<button type="button" class="btn sm sec cbt-btn-daftar" id="cbt-buka-daftar">☰ Soal</button>' +
    '<button type="button" class="btn sm ghost cbt-alat-dt" data-keluar title="Keluar dari layar ujian" aria-label="Keluar dari layar ujian">✕</button></div></header>' +
    (jumlahBagian ? '<div class="cbt-bagian">Bagian ' + (U.bagianAktif + 1) + ' dari ' + jumlahBagian + ': <b>' + esc(namaBagian) + '</b></div>' : '') +
    '<div class="cbt-kemajuan"><div class="bar" aria-hidden="true"><i></i></div><span><b class="n-jawab">0</b> dari ' + U.soal.length + ' soal terjawab</span></div>' +
    '<div class="cbt-body"><main class="cbt-soal" id="cbt-soal"></main><aside class="cbt-panel" id="cbt-panel" aria-label="Daftar soal"><div id="cbt-panel-isi"></div>' +
    '<div class="cbt-alat-hp"><div class="cbt-simpan"></div><div class="actions"><span class="small grow">Ukuran huruf</span><button type="button" class="btn sm out" data-huruf="-1" aria-label="Perkecil huruf">A−</button><button type="button" class="btn sm out" data-huruf="1" aria-label="Perbesar huruf">A+</button></div>' +
    (lampiranUjian.length ? '<button type="button" class="btn sm sec" data-lampiran-ujian>📎 Lampiran ujian (' + lampiranUjian.length + ')</button>' : '') +
    '<button type="button" class="btn sm ghost" data-keluar>Keluar dari layar ujian</button></div></aside><div class="cbt-tirai" id="cbt-tirai"></div></div>' +
    '<footer class="cbt-foot"><button type="button" class="btn out" id="cbt-sebelum">‹ Sebelumnya</button>' +
    '<label class="cbt-ragu"><input type="checkbox" id="cbt-ragu"><span>Ragu-ragu</span></label>' +
    '<button type="button" class="btn" id="cbt-berikut">Berikutnya ›</button></footer></div>';
  var akar = $('.cbt', el);

  var sudahDijawab = function (q) { return soalDijawab(q, U.jawaban[q.id]) || !!U.lampiranEsai[q.id]; };
  var daftarRagu = function () { return Object.keys(U.ragu).filter(function (k) { return U.ragu[k]; }); };
  var muatan = function () {
    return {
      id: ev.id, jawabanId: d.jawaban.id, perangkat: idPerangkat(), bagian: U.bagianAktif,
      jawaban: U.jawaban, ragu: daftarRagu(), lampiranEsai: U.lampiranEsai, posisi: U.idx, t: U.t,
    };
  };
  var simpanLokal = function () {
    if (coba) return;
    try {
      localStorage.setItem(U.kunci, JSON.stringify({ jawaban: U.jawaban, ragu: daftarRagu(), lampiranEsai: U.lampiranEsai, posisi: U.idx, t: U.t, bagian: U.bagianAktif, antre: U.antre }));
    } catch (e) { /* penyimpanan penuh/privat */ }
  };
  var statusSimpan = function () {
    var teks = U.gagal ? '⚠ ' + U.gagal : U.sibuk ? 'Menyimpan…' : U.kotor ? 'Tersimpan di perangkat' : U.tersimpan ? '✓ Tersimpan ' + pukul(U.tersimpan) : '✓ Tersimpan';
    $all('.cbt-simpan', el).forEach(function (s) {
      s.textContent = teks;
      s.title = teks;
      s.className = 'cbt-simpan' + (U.gagal ? ' gagal' : U.kotor || U.sibuk ? ' tunggu' : ' ok');
    });
  };
  var jadwalkanKirim = function (ms) {
    if (U.selesai) return;
    clearTimeout(U.timerSimpan);
    var tunggu = U.kotorSejak && Date.now() - U.kotorSejak > 20000 ? 0 : ms;
    U.timerSimpan = setTimeout(kirimProgres, tunggu);
  };
  var tandaiUbah = function () {
    if (coba) return;
    U.t = Date.now();
    if (!U.kotor) U.kotorSejak = Date.now();
    U.kotor = true;
    simpanLokal();
    statusSimpan();
    jadwalkanKirim(4000);
  };

  var bersih = function () {
    U.selesai = true;
    awalGambar.berhenti();
    if (coba) return;
    hentikanTimer();
    clearTimeout(U.timerSimpan);
    document.removeEventListener('visibilitychange', diVisibilitas);
    document.body.classList.remove('mode-ujian');
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); } catch (e) { /* abaikan */ }
  };
  var ujianBerakhir = function (pesan) {
    bersih();
    try { localStorage.removeItem(U.kunci); } catch (e) { /* abaikan */ }
    toast(pesan, 'info');
    renderView();
  };

  var aturKunci = function (kunci, diam) {
    U.terkunci = kunci;
    var ada = $('#cbt-kunci', el);
    if (kunci && !ada) {
      var div = document.createElement('div');
      div.id = 'cbt-kunci';
      div.className = 'cbt-layar-kunci';
      div.innerHTML = '<div class="card"><div class="card-body" style="text-align:center"><div style="font-size:44px">🔒</div><h2>Ujian terkunci</h2>' +
        '<p style="margin:8px 0">Anda meninggalkan halaman ujian sebanyak <b>' + U.pelanggaran + '</b> kali' + (ev.maksPelanggaran ? ' (batas ' + ev.maksPelanggaran + ')' : '') + '. Minta pengawas membuka kunci ujian Anda.</p>' +
        '<p class="muted small" style="margin-bottom:14px">Layar terbuka otomatis setelah kunci dibuka. Jawaban tetap tersimpan dan waktu tetap berjalan.</p>' +
        '<button type="button" class="btn" id="cbt-cek">Periksa sekarang</button></div></div>';
      akar.appendChild(div);
      $('#cbt-cek', div).onclick = function () { kirimProgres(); };
    } else if (!kunci && ada) {
      ada.remove();
      if (!diam) toast('Kunci ujian telah dibuka pengawas. Silakan lanjutkan.', 'ok');
    }
  };

  var kirimProgres = function (opsi) {
    opsi = opsi || {};
    if (U.selesai || coba) return Promise.resolve();
    if (U.sibuk) { U.kirimLagi = true; return Promise.resolve(); }
    clearTimeout(U.timerSimpan);
    U.sibuk = true;
    U.terakhirKirim = Date.now();
    var tKirim = U.t;
    var antreKirim = U.antre.slice();
    var m = muatan();
    m.pelanggaran = antreKirim;
    if (opsi.permanen) m.permanen = true;
    statusSimpan();
    return rpc('siswa.cbt.simpan', m).then(function (r) {
      U.sibuk = false;
      U.gagal = '';
      if (U.selesai) return;
      U.antre = U.antre.filter(function (x) { return antreKirim.indexOf(x) < 0; });
      if (r.sekarang) U.selisih = new Date(r.sekarang).getTime() - Date.now();
      if (r.status === 'SELESAI') {
        return ujianBerakhir(r.waktuHabis ? 'Waktu ujian habis. Jawaban yang tersimpan sudah dikumpulkan.' : 'Ujian Anda telah diakhiri pengawas. Jawaban yang tersimpan sudah dikumpulkan.');
      }
      if (r.perangkatLain) { bersih(); return layarPerangkatLain(el, d); }
      if (r.muatUlang || (U.bagianAktif >= 0 && r.bagianAktif !== undefined && r.bagianAktif !== U.bagianAktif)) {
        bersih();
        if (U.bagianAktif >= 0 && r.bagianAktif !== U.bagianAktif) toast('Waktu bagian ini habis. Lanjut ke bagian berikutnya.', 'info');
        return renderView();
      }
      if (r.batasWaktu !== undefined) U.batas = r.batasWaktu ? new Date(r.batasWaktu).getTime() : 0;
      U.pelanggaran = r.pelanggaran || 0;
      aturKunci(!!r.terkunci);
      if (r.tersimpan) {
        U.tersimpan = r.tersimpan;
        if (U.t === tKirim) { U.kotor = false; U.kotorSejak = 0; }
      }
      simpanLokal();
      statusSimpan();
      if (U.kirimLagi || U.kotor) { U.kirimLagi = false; jadwalkanKirim(3000); }
    }, function (e) {
      U.sibuk = false;
      if (U.selesai) return;
      if (e && (e.kode === 'AUTH' || e.kode === 'GANTI_SANDI')) { bersih(); return; }
      var jaringan = /Gagal terhubung|HTTP|Respons server/.test(e && e.message);
      U.gagal = jaringan ? 'Offline: jawaban aman di perangkat ini' : e.message;
      statusSimpan();
      jadwalkanKirim(jaringan ? 10000 : 30000);
    });
  };

  var gambarPanel = function () {
    var terjawab = 0;
    var ragu = 0;
    var grup = [];
    U.soal.forEach(function (q, i) {
      var isi = sudahDijawab(q);
      if (isi) terjawab++;
      if (U.ragu[q.id]) ragu++;
      var nama = jumlahBagian ? '' : q.bagian || '';
      var g = grup[grup.length - 1];
      if (!g || g.nama !== nama) { g = { nama: nama, isi: [] }; grup.push(g); }
      g.isi.push('<button type="button" class="cbt-nomor' + (U.ragu[q.id] ? ' ragu' : isi ? ' isi' : '') + (i === U.idx ? ' kini' : '') + '" data-ke="' + i + '" aria-label="Soal ' + q.nomor + '">' + q.nomor + '</button>');
    });
    $('#cbt-panel-isi', el).innerHTML = '<div class="cbt-panel-head"><b>Daftar soal</b><button type="button" class="btn icon sm ghost cbt-tutup" data-tutup-panel aria-label="Tutup">✕</button></div>' +
      grup.map(function (g) { return (g.nama ? '<div class="cbt-grup">' + esc(g.nama) + '</div>' : '') + '<div class="cbt-grid">' + g.isi.join('') + '</div>'; }).join('') +
      '<div class="cbt-legenda"><span><i class="isi"></i>Dijawab</span><span><i class="ragu"></i>Ragu-ragu</span><span><i></i>Belum</span></div>' +
      '<div class="cbt-ringkas"><b>' + terjawab + '</b> dari ' + U.soal.length + ' terjawab' + (ragu ? ' · <b>' + ragu + '</b> ragu-ragu' : '') + '</div>' +
      '<button type="button" class="btn ok blok" id="cbt-selesai">' + (bagianTerakhir ? 'Selesai ujian' : 'Lanjut ke bagian berikutnya') + '</button>' +
      '<div class="muted small" id="cbt-info-selesai"></div>';
    $('.cbt-kemajuan .n-jawab', el).textContent = terjawab;
    $('.cbt-kemajuan .bar > i', el).style.width = Math.round(terjawab / U.soal.length * 100) + '%';
    $all('[data-ke]', el).forEach(function (b) { b.onclick = function () { pindah(+b.dataset.ke); tutupPanel(); }; });
    $('[data-tutup-panel]', el).onclick = tutupPanel;
    $('#cbt-selesai', el).onclick = selesaiAtauLanjut;
    perbaruiTombolSelesai(Date.now() + U.selisih);
  };
  var bukaPanel = function () { $('#cbt-panel', el).classList.add('buka'); $('#cbt-tirai', el).classList.add('buka'); };
  var tutupPanel = function () { $('#cbt-panel', el).classList.remove('buka'); $('#cbt-tirai', el).classList.remove('buka'); };
  var perbaruiTombolSelesai = function (now) {
    var b = $('#cbt-selesai', el);
    var info = $('#cbt-info-selesai', el);
    if (!b) return;
    var tunggu = bagianTerakhir && U.minSelesai && now < U.minSelesai;
    b.disabled = !!tunggu;
    if (info) info.textContent = tunggu ? 'Tombol selesai aktif mulai pukul ' + pukul(U.minSelesai) + '.' : '';
  };

  var pasangBerkasEsai = function (q, box) {
    var wadah = $('[data-berkas]', box);
    if (!wadah) return;
    if (coba) { wadah.innerHTML = '<div class="muted small" style="margin-top:8px">📎 Di sini siswa dapat mengunggah file jawaban (foto, PDF, dll.).</div>'; return; }
    var b = U.lampiranEsai[q.id];
    wadah.innerHTML = b ? '<div class="lamp" style="margin-top:8px"><span class="lamp-ikon">📎</span><span class="grow"><b>' + esc(b.namaFile || 'File jawaban') + '</b></span>' +
      '<button type="button" class="btn icon sm ghost" data-hapus-berkas title="Lepas file" style="color:var(--danger)">✕</button></div>' :
      '<div style="margin-top:8px"><label class="linkbtn small file-btn">📎 Unggah file jawaban (foto, PDF, dll.)<input type="file" data-unggah-esai></label></div>';
    var inp = $('[data-unggah-esai]', wadah);
    if (inp) {
      // Memilih file/kamera membuat halaman tersembunyi sebentar: jangan dihitung pelanggaran.
      inp.addEventListener('click', function () { U.abaikanKeluarSampai = Date.now() + 120000; });
      pasangUnggahBanyak(inp, 'ESAI', ev.id, function (meta) {
        U.lampiranEsai[q.id] = meta;
        tandaiUbah();
        pasangBerkasEsai(q, box);
        gambarPanel();
      }, { label: $('label', wadah) });
    }
    var lepas = $('[data-hapus-berkas]', wadah);
    if (lepas) lepas.onclick = function () { delete U.lampiranEsai[q.id]; tandaiUbah(); pasangBerkasEsai(q, box); gambarPanel(); };
  };

  var gambarSoal = function () {
    var q = U.soal[U.idx];
    var isi = isiSoal(q, { ujian: true, diam: !coba });
    $('#cbt-soal', el).innerHTML = '<div class="cbt-soal-head"><span class="cbt-no">Soal No. ' + q.nomor + '<span class="muted small"> dari ' + U.soal.length + '</span></span>' +
      '<span class="cbt-bobot">Bobot: ' + nilaiTeks(q.bobot) + '</span>' + (!jumlahBagian && q.bagian ? '<span class="badge">' + esc(q.bagian) + '</span>' : '') +
      (String(q.bagian || '').toLowerCase() === namaBentukTampil(q).toLowerCase() ? '' : '<span class="badge b-info">' + esc(namaBentukTampil(q)) + '</span>') + '</div>' +
      '<div class="cbt-tanya">' + isi.tanya + '</div>' +
      '<div class="cbt-jawab" data-q="' + esc(q.id) + '">' + inputSoalHtml(q, U.jawaban[q.id], isi) + '</div>';
    var box = $('.cbt-jawab', el);
    var ubah = function () {
      var v = bacaJawabanSoal(q, box);
      var sebelum = sudahDijawab(q);
      if (v === undefined) delete U.jawaban[q.id];
      else U.jawaban[q.id] = v;
      tandaiPilihan(box);
      tandaiUbah();
      if (sebelum !== sudahDijawab(q) || q.tipe === 'PG' || q.tipe === 'PGK' || q.tipe === 'BS') gambarPanel();
    };
    box.oninput = ubah;
    box.onchange = ubah;
    if (q.tipe === 'ESAI') pasangBerkasEsai(q, box);
    $('#cbt-ragu', el).checked = !!U.ragu[q.id];
    $('#cbt-sebelum', el).disabled = U.idx === 0;
    var akhir = U.idx === U.soal.length - 1;
    var lanjut = $('#cbt-berikut', el);
    lanjut.textContent = akhir ? (bagianTerakhir ? 'Selesai ujian' : 'Lanjut bagian ›') : 'Berikutnya ›';
    lanjut.classList.toggle('ok', akhir);
    $('#cbt-soal', el).scrollTop = 0;
    if (coba) el.scrollTop = 0; else window.scrollTo(0, 0);
    gambarPanel();
  };
  var pindah = function (i) {
    if (i < 0 || i >= U.soal.length) return;
    U.idx = i;
    simpanLokal();
    gambarSoal();
  };

  var ringkasanHtml = function () {
    var kosong = [];
    var ragu = [];
    U.soal.forEach(function (q, i) {
      if (!sudahDijawab(q)) kosong.push(i);
      if (U.ragu[q.id]) ragu.push(i);
    });
    var chip = function (list, kls) {
      return '<div class="cbt-grid">' + list.map(function (i) { return '<button type="button" class="cbt-nomor ' + kls + '" data-lompat="' + i + '">' + U.soal[i].nomor + '</button>'; }).join('') + '</div>';
    };
    return '<div class="grid g3 cbt-rekap"><div class="card stat"><div class="label">Terjawab</div><div class="value">' + (U.soal.length - kosong.length) + '</div></div>' +
      '<div class="card stat"><div class="label">Ragu-ragu</div><div class="value">' + ragu.length + '</div></div>' +
      '<div class="card stat"><div class="label">Belum dijawab</div><div class="value">' + kosong.length + '</div></div></div>' +
      (kosong.length ? '<p class="small" style="margin:12px 0 6px">Belum dijawab (ketuk untuk membuka):</p>' + chip(kosong, '') : '') +
      (ragu.length ? '<p class="small" style="margin:12px 0 6px">Ragu-ragu:</p>' + chip(ragu, 'ragu') : '');
  };
  var akhiri = function (aksi, otomatis) {
    // aksi: 'kirim' (selesai ujian) atau 'bagian' (lanjut ke bagian berikutnya)
    U.prosesAkhir = true;
    clearTimeout(U.timerSimpan);
    hentikanTimer();
    var m = muatan();
    m.pelanggaran = U.antre;
    if (aksi === 'bagian') m.dari = U.bagianAktif;
    var tirai = document.createElement('div');
    tirai.className = 'cbt-layar-kunci';
    tirai.innerHTML = '<div class="card"><div class="card-body" style="text-align:center">' + loadingHtml(otomatis ? 'Waktu habis — menyimpan jawaban…' : 'Menyimpan jawaban…') + '</div></div>';
    akar.appendChild(tirai);
    var simpanDulu = U.antre.length ? kirimProgres({ permanen: true }) : Promise.resolve();
    return simpanDulu.then(function () {
      if (U.selesai) return null;
      U.selesai = true;
      return rpc(aksi === 'bagian' ? 'siswa.cbt.bagian' : 'siswa.evaluasi.kirim', m);
    }).then(function (r) {
      if (r === null) return;
      bersih();
      try { localStorage.removeItem(U.kunci); } catch (e) { /* abaikan */ }
      if (aksi === 'bagian') toast(otomatis ? 'Waktu bagian ' + namaBagian + ' habis. Lanjut ke bagian berikutnya.' : 'Bagian ' + namaBagian + ' selesai.', 'ok');
      else toast(otomatis ? 'Waktu habis — jawaban dikumpulkan otomatis.' : 'Ujian selesai. Jawaban berhasil dikumpulkan.', 'ok');
      renderView();
    }).catch(function (e) {
      tirai.remove();
      U.selesai = false;
      U.prosesAkhir = false;
      if (e && (e.kode === 'AUTH' || e.kode === 'GANTI_SANDI')) return bersih();
      if (/Muat ulang/.test(e.message)) { bersih(); return renderView(); }
      toast(e.message, 'err');
      mulaiTimer();
      if (otomatis) setTimeout(function () { if (!U.selesai && !U.prosesAkhir) waktuHabis(); }, 15000);
    });
  };
  var waktuHabis = function () {
    if (U.prosesAkhir || U.selesai) return;
    akhiri(bagianTerakhir ? 'kirim' : 'bagian', true);
  };
  var selesaiAtauLanjut = function () {
    var lanjut = !bagianTerakhir;
    if (!lanjut && U.minSelesai && Date.now() + U.selisih < U.minSelesai) return toast('Tombol selesai aktif mulai pukul ' + pukul(U.minSelesai) + '.', 'info');
    tutupPanel();
    var m = coba ? modal({
      judul: 'Selesai ujian?',
      lebar: true,
      isi: ringkasanHtml() + '<div class="alert info" style="margin-top:14px">Ini hanya pratinjau. Pada ujian sungguhan, siswa mengonfirmasi di sini lalu jawabannya dikumpulkan dan dinilai otomatis.</div>',
      tombol: [{ teks: 'Kembali ke soal', kelas: 'out' }, { teks: 'Tutup pratinjau', kelas: 'ok', aksi: function () { keluar(); } }],
    }) : modal({
      judul: lanjut ? 'Tutup bagian ' + namaBagian + '?' : 'Selesai ujian?',
      lebar: true,
      isi: ringkasanHtml() + '<div class="alert ' + (lanjut ? 'warn' : 'info') + '" style="margin-top:14px">' +
        (lanjut ? 'Bagian <b>' + esc(namaBagian) + '</b> akan ditutup dan jawabannya tidak dapat diubah lagi. Sisa waktu bagian ini tidak dipindahkan ke bagian berikutnya.' :
          'Setelah selesai, jawaban tidak dapat diubah lagi.') + '</div>' +
        '<label class="check" style="margin-top:12px"><input type="checkbox" id="yakin"><span>' + (lanjut ? 'Saya yakin menutup bagian ini.' : 'Saya yakin telah selesai mengerjakan ujian.') + '</span></label>',
      tombol: [
        { teks: 'Kembali ke soal', kelas: 'out' },
        {
          teks: lanjut ? 'Ya, lanjut' : 'Ya, selesai',
          kelas: 'ok',
          aksi: function (mm) {
            if (!$('#yakin', mm.el).checked) { toast('Centang pernyataan "Saya yakin" terlebih dahulu.', 'err'); return false; }
            mm.tutup();
            akhiri(lanjut ? 'bagian' : 'kirim', false);
          },
        },
      ],
    });
    $all('[data-lompat]', m.el).forEach(function (b) { b.onclick = function () { m.tutup(); pindah(+b.dataset.lompat); }; });
  };

  var peringatanTerbuka = null;
  var diVisibilitas = function () {
    if (U.selesai || U.prosesAkhir) return;
    if (document.hidden) {
      U.keluarSejak = Date.now();
      if (U.kotor) kirimProgres();
      return;
    }
    if (!U.keluarSejak) return;
    var detik = Math.round((Date.now() - U.keluarSejak) / 1000);
    U.keluarSejak = 0;
    if (Date.now() < U.abaikanKeluarSampai) { U.abaikanKeluarSampai = 0; return; }
    if (detik < 1) return;
    U.antre.push({ id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), jenis: 'KELUAR', detik: detik });
    U.pelanggaran++;
    simpanLokal();
    kirimProgres();
    if (peringatanTerbuka) peringatanTerbuka.tutup();
    var batas = ev.maksPelanggaran;
    peringatanTerbuka = modal({
      judul: '⚠ Anda meninggalkan halaman ujian',
      wajib: true,
      isi: '<p>Anda keluar dari halaman ujian selama ±' + detik + ' detik. Ini tercatat sebagai <b>pelanggaran ke-' + U.pelanggaran + '</b>' +
        (batas ? ' dari batas <b>' + batas + '</b>.</p><p style="margin-top:8px">' + (U.pelanggaran >= batas ? 'Ujian Anda terkunci. Minta pengawas membuka kunci.' : 'Setelah ' + batas + ' kali, ujian akan terkunci sampai dibuka pengawas.') : '.') +
        '</p><p class="muted small" style="margin-top:8px">Catatan pelanggaran terlihat oleh pengawas.</p>',
      tombol: [{ teks: 'Saya mengerti', kelas: '' }],
    });
  };

  var tick = function () {
    if (U.selesai) return hentikanTimer();
    var now = Date.now() + U.selisih;
    if (U.batas) {
      var sisa = (U.batas - now) / 1000;
      var jam = $('#jam', el);
      if (jam) {
        jam.textContent = fmtSisa(sisa);
        jam.classList.toggle('low', sisa < 300);
      }
      if (sisa <= 300 && sisa > 60 && !U.peringatan[5]) { U.peringatan[5] = true; toast('Sisa waktu' + (jumlahBagian ? ' bagian ini' : '') + ' 5 menit.', 'info'); }
      if (sisa <= 60 && sisa > 0 && !U.peringatan[1]) { U.peringatan[1] = true; toast('Sisa waktu 1 menit!', 'err'); }
      if (sisa <= 0) return waktuHabis();
    }
    perbaruiTombolSelesai(now);
    var jeda = U.terkunci ? 10000 : 30000;
    if (!U.sibuk && Date.now() - U.terakhirKirim > jeda) kirimProgres();
  };
  var mulaiTimer = function () {
    hentikanTimer();
    TIMER = setInterval(tick, 1000);
    tick();
  };

  // Tombol & kontrol
  $('#cbt-sebelum', el).onclick = function () { pindah(U.idx - 1); };
  $('#cbt-berikut', el).onclick = function () {
    if (U.idx < U.soal.length - 1) pindah(U.idx + 1);
    else selesaiAtauLanjut();
  };
  $('#cbt-ragu', el).onchange = function () {
    var q = U.soal[U.idx];
    if (this.checked) U.ragu[q.id] = true;
    else delete U.ragu[q.id];
    tandaiUbah();
    gambarPanel();
  };
  $('#cbt-buka-daftar', el).onclick = function () { if ($('#cbt-panel', el).classList.contains('buka')) tutupPanel(); else bukaPanel(); };
  $('#cbt-tirai', el).onclick = tutupPanel;
  $all('button[data-huruf]', el).forEach(function (b) {
    b.onclick = function () {
      ukuran = Math.max(0, Math.min(3, ukuran + Number(b.dataset.huruf)));
      akar.setAttribute('data-ukuran', ukuran);
      try { localStorage.setItem('nura_cbt_huruf', String(ukuran)); } catch (e) { /* abaikan */ }
    };
  });
  $all('[data-lampiran-ujian]', el).forEach(function (b) {
    b.onclick = function () {
      tutupPanel();
      modal({ judul: 'Lampiran ujian', lebar: true, isi: lampiranUjian.map(function (l) { return '<div style="margin-bottom:14px">' + lampiranUjianHtml(l) + '</div>'; }).join('') });
    };
  });
  var keluar = function () {
    if (!coba) return go('evaluasi');
    bersih();
    coba.tutup();
  };
  $all('[data-keluar]', el).forEach(function (b) { b.onclick = function () { tutupPanel(); keluar(); }; });
  var awalGambar = muatAwalGambar(U.soal, U.idx);
  if (coba) {
    gambarSoal();
    $all('.cbt-simpan', el).forEach(function (x) { x.textContent = 'Pratinjau'; });
    return;
  }

  // Keluar lewat menu/tombol kembali: tanyakan dulu; progres terakhir dikirim sebelum meninggalkan layar.
  S.jaga = function () { return !U.selesai; };
  S.jagaPesan = { judul: 'Keluar dari layar ujian?', pesan: 'Waktu ujian tetap berjalan. Jawaban Anda tersimpan dan ujian dapat dilanjutkan dari menu Evaluasi sebelum waktu habis.', ya: 'Keluar' };
  S.bersihkan = function () {
    if (!U.selesai) {
      var m = muatan();
      m.pelanggaran = U.antre;
      bersih();
      if (U.kotor || U.antre.length) rpc('siswa.cbt.simpan', m).catch(function () { /* tersimpan di perangkat */ });
    }
  };
  document.addEventListener('visibilitychange', diVisibilitas);

  gambarSoal();
  aturKunci(!!d.terkunci, true);
  statusSimpan();
  mulaiTimer();
  if (U.kotor || U.antre.length) kirimProgres();
}

function formTugasHtml(d) {
  var j = d.jawaban || {};
  var sudah = d.jawaban ? '<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Pengumpulan Anda</h2><span class="muted small">' + fmtWaktu(j.dikumpulkan) + '</span></div><div class="card-body stack">' +
    (j.teks ? '<div class="pre">' + linkify(j.teks) + '</div>' : '') +
    (j.url ? '<p>Tautan: <a href="' + esc(j.url) + '" target="_blank" rel="noopener">' + esc(j.url) + '</a></p>' : '') +
    (j.namaFile ? '<p>File: <a href="' + esc(j.fileUrl) + '" target="_blank" rel="noopener">' + esc(j.namaFile) + '</a></p>' : '') + '</div></div>' : '';
  if (d.statusSaya === 'DINILAI') return sudah;
  if (d.statusSaya === 'BELUM_DIBUKA') return sudah + alertHtml('Tugas dibuka pada ' + fmtWaktu(d.evaluasi.mulai) + '.', 'info');
  return sudah + '<div class="card"><div class="card-head"><h2>' + (d.jawaban ? 'Perbarui pengumpulan' : 'Kumpulkan tugas') + '</h2></div><div class="card-body">' +
    (d.statusSaya === 'DITUTUP' ? alertHtml('Tenggat sudah lewat. Pengumpulan akan ditandai terlambat.', 'warn') + '<div style="height:12px"></div>' : '') +
    '<form class="form" id="form-tugas"><label class="field"><span>Jawaban</span><textarea class="input" name="teks" rows="6">' + esc(j.teks || '') + '</textarea></label>' +
    '<label class="field"><span>Tautan (opsional)</span><input class="input" name="url" type="url" placeholder="https://…" value="' + esc(j.url || '') + '"></label>' +
    '<label class="field"><span>Unggah file (opsional)</span><input class="input" type="file" id="file-tugas" style="padding:6px"><small>' + teksBantuFile() + (j.namaFile ? ' File baru akan menggantikan ' + esc(j.namaFile) + '.' : '') + '</small></label>' +
    '<div><button class="btn" type="submit">' + (d.jawaban ? 'Perbarui' : 'Kumpulkan') + '</button></div></form></div></div>';
}

function pasangFormTugas(el, d) {
  var form = $('#form-tugas', el);
  if (!form) return;
  form.onsubmit = function (e) {
    e.preventDefault();
    var tombol = $('button[type=submit]', form);
    sibuk(tombol, function () {
      var input = $('#file-tugas', form);
      var kabar = function (persen) { tombol.textContent = 'Mengunggah file ' + persen + '%…'; };
      return berkasUntukForm(input.files && input.files[0], 'TUGAS', d.evaluasi.id, kabar).then(function (file) {
        tombol.textContent = 'Memproses…';
        var data = bacaForm(form);
        data.id = d.evaluasi.id;
        data.file = file;
        return rpc('siswa.evaluasi.kirim', data);
      }).then(function (r) {
        toast(r.terlambat ? 'Tugas terkumpul (terlambat).' : 'Tugas berhasil dikumpulkan.', 'ok');
        renderView();
      });
    });
  };
}

VIEWS['SISWA:nilai'] = {
  baca: function () { return [['siswa.nilai']]; },
  render: function (el) {
    return rpc('siswa.nilai').then(function (d) {
      var r = d.ringkasan;
      el.innerHTML = pageHead('Nilai Saya', 'Rekap nilai seluruh evaluasi di kelas Anda.') +
        '<div class="grid g4" style="margin-bottom:16px">' +
        '<div class="card stat"><div class="label">Rata-rata</div><div class="value">' + nilaiTeks(r.rataRata) + '</div></div>' +
        '<div class="card stat"><div class="label">Tertinggi</div><div class="value">' + nilaiTeks(r.tertinggi) + '</div></div>' +
        '<div class="card stat"><div class="label">Terendah</div><div class="value">' + nilaiTeks(r.terendah) + '</div></div>' +
        '<div class="card stat"><div class="label">Sudah dinilai</div><div class="value">' + r.jumlah + '</div></div></div>' +
        '<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Evaluasi</th><th>Kelas</th><th>Jenis</th><th>Status</th><th>KKM</th><th>Nilai</th><th>Ketuntasan</th></tr></thead><tbody>' +
        (d.evaluasi.length ? d.evaluasi.map(function (e) {
          var n = e.jawaban ? e.jawaban.nilaiAkhir : null;
          return '<tr><td><button class="linkbtn" data-ev="' + esc(e.id) + '">' + esc(e.judul) + '</button></td><td>' + esc(e.kelasNama) + '</td><td>' + labelEv(e) + '</td><td>' + badgeStatus(e.statusSaya) +
            '</td><td>' + nilaiTeks(e.kkm) + '</td><td><b>' + nilaiTeks(n) + '</b></td><td>' + (n === null ? '–' : n >= (e.kkm || 0) ? '<span class="badge b-ok">Tuntas</span>' : '<span class="badge b-danger">Belum tuntas</span>') + '</td></tr>';
        }).join('') : '<tr><td colspan="7">' + kosongHtml('Belum ada evaluasi.') + '</td></tr>') + '</tbody></table></div></div>';
      $all('[data-ev]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-detail', { id: b.dataset.ev }); }; });
    });
  },
};

var PRESENSI_LABEL = { H: ['Hadir', 'b-ok'], I: ['Izin', 'b-info'], S: ['Sakit', 'b-warn'], A: ['Alpa', 'b-danger'] };
function kelompokkanPerTanggal(list) {
  var out = [];
  list.forEach(function (m) {
    var g = out[out.length - 1];
    if (!g || g.tanggal !== m.tanggal) out.push((g = { tanggal: m.tanggal, items: [] }));
    g.items.push(m);
  });
  return out;
}

/* ---------- Tabel jadwal bersusunan cetakan aSc TimeTables: kolom = pekan + jam, baris = Senin–Minggu ---------- */
/** '2026-08-10' → '10-16 Agustus 2026'. */
function fmtPekanPanjang(senin) {
  var a = senin.split('-').map(Number);
  var b = tambahHari(senin, 6).split('-').map(Number);
  var akhir = b[2] + ' ' + BULAN_PANJANG[b[1] - 1] + ' ' + b[0];
  return a[1] === b[1] ? a[2] + '-' + akhir : a[2] + ' ' + BULAN_PANJANG[a[1] - 1] + (a[0] === b[0] ? '' : ' ' + a[0]) + ' - ' + akhir;
}
var WARNA_JADWAL = ['#8b5cf6', '#06b6d4', '#ec4899', '#84a336', '#eab308', '#22c55e', '#f97316', '#3b82f6', '#ef4444', '#14b8a6', '#a16207', '#64748b'];
/** Pemberi warna garis tepi: satu trainer satu warna, sesuai urutan kemunculannya. */
function pewarnaJadwal() {
  var warna = {};
  var n = 0;
  return function (nama) {
    var k = String(nama || '').toLowerCase();
    if (!k) return 'var(--line)';
    if (!warna[k]) warna[k] = WARNA_JADWAL[n++ % WARNA_JADWAL.length];
    return warna[k];
  };
}
/** list = [{tanggal, mulai, selesai, …}] satu kelas (atau satu siswa); sel(m) → HTML satu pertemuan di dalam tabel. */
function tabelJadwalHtml(list, sel) {
  var kolom = {};
  list.forEach(function (m) {
    var senin = seninDari(m.tanggal);
    var k = kolom[senin + '|' + m.mulai + '|' + m.selesai] = kolom[senin + '|' + m.mulai + '|' + m.selesai] || { senin: senin, jam: m.mulai + ' - ' + m.selesai, hari: {} };
    var h = 1;
    while (tambahHari(senin, h - 1) !== m.tanggal) h++;
    (k.hari[h] = k.hari[h] || []).push(m);
  });
  var urut = Object.keys(kolom).sort().map(function (k) { return kolom[k]; });
  return '<div class="kisi-wrap"><table class="kisi"><thead><tr><th></th>' + urut.map(function (k) { return '<th scope="col">' + fmtPekanPanjang(k.senin) + '<br>' + esc(k.jam) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    [1, 2, 3, 4, 5, 6, 7].map(function (h) {
      var ada = urut.some(function (k) { return k.hari[h]; });
      return '<tr' + (ada ? '' : ' class="sepi"') + '><th scope="row">' + HARI_PANJANG[h] + '</th>' + urut.map(function (k) { return '<td>' + (k.hari[h] || []).map(sel).join('') + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
}

VIEWS['SISWA:jadwal'] = {
  baca: function () { return [['siswa.jadwal']]; },
  render: function (el) {
    return rpc('siswa.jadwal').then(function (list) {
      var hari = hariIniLokal();
      var depan = list.filter(function (m) { return m.tanggal >= hari; });
      var lalu = list.filter(function (m) { return m.tanggal < hari; }).reverse();
      var blok = function (items) {
        return kelompokkanPerTanggal(items).map(function (g) {
          return '<div class="day-group"><h3>' + fmtTgl(g.tanggal) + (g.tanggal === hari ? ' · Hari ini' : '') + '</h3><div class="card"><ul class="list">' +
            g.items.map(function (m) {
              return itemPertemuanHtml(m, { ekstra: function (x) { var p = PRESENSI_LABEL[x.presensiSaya]; return p ? '<span class="badge ' + p[1] + '">' + p[0] + '</span>' : ''; } });
            }).join('') + '</ul></div></div>';
        }).join('');
      };
      // Tabel dimulai dari pekan ini, termasuk hari yang sudah lewat, agar susunannya sama dengan jadwal cetak.
      var warna = pewarnaJadwal();
      var tabel = list.filter(function (m) { return m.tanggal >= seninDari(hari); });
      var banyakKelas = tabel.some(function (m) { return m.kelasId && tabel.some(function (x) { return x.kelasId && x.kelasId !== m.kelasId; }); });
      var sel = function (m) {
        var batal = m.status === 'BATAL';
        var t = trainerCatatan(m);
        return '<div class="kisi-sel' + (batal ? ' batal' : m.tanggal < hari ? ' lewat' : '') + '" style="border-left-color:' + warna(t.trainer) + '"><i>' + +m.tanggal.slice(8) + '/' + +m.tanggal.slice(5, 7) + '</i><b>' + esc(t.trainer || (m.jenis === 'PTS' ? 'PTS' : 'Trainer menyusul')) + '</b>' +
          (m.mapel ? '<span>' + esc(m.mapel) + (m.jenis === 'PTS' ? ' (PTS)' : '') + '</span>' : '') + (banyakKelas && m.kelasId ? '<span class="muted">' + esc(m.kelasNama) + '</span>' : '') +
          (batal ? '<em>Dibatalkan</em>' : (m.ruangNama ? '<span class="muted">📍 ' + esc(m.ruangNama) + '</span>' : '') + (t.catatan ? '<span class="muted">' + esc(t.catatan) + '</span>' : '')) + '</div>';
      };
      el.innerHTML = pageHead('Jadwal Pertemuan', 'Ruang dapat berganti setiap minggu — selalu cek jadwal sebelum datang.') +
        '<div class="tabs"><button class="active" data-tab="depan">Mendatang (' + depan.length + ')</button><button data-tab="tabel">Tabel</button><button data-tab="lalu">Riwayat & presensi (' + lalu.length + ')</button></div>' +
        '<div id="tab-depan">' + (depan.length ? blok(depan) : '<div class="card">' + kosongHtml('Belum ada jadwal.') + '</div>') + '</div>' +
        '<div id="tab-tabel" class="hidden"><div class="card">' + (tabel.length ? '<div class="card-body">' + tabelJadwalHtml(tabel, sel) + '</div>' : kosongHtml('Belum ada jadwal.')) + '</div></div>' +
        '<div id="tab-lalu" class="hidden">' + (lalu.length ? blok(lalu) : '<div class="card">' + kosongHtml('Belum ada riwayat pertemuan.') + '</div>') + '</div>';
      $all('[data-tab]', el).forEach(function (b) {
        b.onclick = function () {
          $all('[data-tab]', el).forEach(function (x) {
            x.classList.toggle('active', x === b);
            $('#tab-' + x.dataset.tab, el).classList.toggle('hidden', x !== b);
          });
        };
      });
    });
  },
};
/* ---------------------------------------------------------------- Request PTS (Private Tutoring Session) */
function tambahMenit(jam, n) {
  var p = String(jam || '00:00').split(':');
  var t = Math.min(23 * 60 + 59, (+p[0] * 60 + +p[1]) + n);
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
function dateboxHtml(tanggal) {
  var p = tanggal.split('-');
  return '<div class="datebox"><span>' + HARI_PENDEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] + '</span><b>' + Number(p[2]) + '</b><span>' + BULAN[+p[1] - 1] + '</span></div>';
}

VIEWS['SISWA:pts'] = {
  baca: function () { return [['siswa.pts']]; },
  render: function (el) {
    return rpc('siswa.pts').then(function (d) {
      var aktif = d.daftar.filter(function (x) { return x.status === 'MENUNGGU' || x.status === 'DIJADWALKAN'; });
      var riwayat = d.daftar.filter(function (x) { return aktif.indexOf(x) < 0; });
      var item = function (x) {
        var i = d.daftar.indexOf(x);
        var m = x.pertemuan;
        var bisaBatal = x.status === 'MENUNGGU' || (x.status === 'DIJADWALKAN' && m && m.tanggal >= hariIniLokal());
        return '<li>' + dateboxHtml(m && x.status !== 'MENUNGGU' ? m.tanggal : x.tanggal) + '<div class="grow"><b>' + esc(x.mapel) + '</b> ' + badgeStatus(x.status) +
          '<div class="small pre" style="margin-top:2px">' + esc(x.topik) + '</div>' +
          (m && x.status !== 'MENUNGGU'
            ? '<div class="small" style="margin-top:4px">🗓 <b>' + esc(m.hari) + ', ' + fmtTgl(m.tanggal, { tanpaHari: true }) + ' · ' + esc(m.mulai) + '–' + esc(m.selesai) + '</b>' + (m.trainerNama ? ' · 👤 ' + esc(m.trainerNama) : '') + (m.ruangNama ? ' · 📍 ' + esc(m.ruangNama) : '') + '</div>'
            : '<div class="muted small" style="margin-top:4px">Usulan: ' + fmtTgl(x.tanggal) + ' · ' + esc(x.mulai) + ' · ' + x.durasi + ' menit' + (x.alternatif ? ' · alternatif: ' + esc(x.alternatif) : '') + '</div>') +
          (x.alasan && (x.status === 'DITOLAK' || x.status === 'DIBATALKAN') ? '<div class="small" style="color:var(--danger);margin-top:2px">' + esc(x.alasan) + '</div>' : '') +
          '</div><div class="actions">' + (bisaBatal ? '<button class="btn sm ghost" data-batal="' + i + '" style="color:var(--danger)">Batalkan</button>' : '') + '</div></li>';
      };
      el.innerHTML = pageHead('Request PTS', 'Private Tutoring Session — sesi belajar privat bersama trainer Nura. Ajukan mapel, topik, dan waktu yang Anda inginkan; admin mengonfirmasi trainer, waktu, dan ruangnya.',
        d.aktif ? '<button class="btn" id="ajukan">' + ikon('plus') + 'Ajukan PTS</button>' : '') +
        (!d.aktif ? alertHtml('Pengajuan PTS sedang ditutup.' + (d.info ? '<div style="margin-top:4px">' + linkify(d.info) + '</div>' : ''), 'warn') + '<div style="height:12px"></div>'
          : d.info ? alertHtml(linkify(d.info), 'info') + '<div style="height:12px"></div>' : '') +
        (d.aktif && !d.adaTelepon ? alertHtml('💬 Isi nomor WhatsApp di <a href="#profil" data-go-profil>Profil Saya</a> agar konfirmasi PTS juga dikirim ke WhatsApp Anda.', 'info') + '<div style="height:12px"></div>' : '') +
        '<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Permintaan aktif</h2><span class="muted small">' + aktif.length + '</span></div>' +
        (aktif.length ? '<ul class="list">' + aktif.map(item).join('') + '</ul>' : kosongHtml(d.aktif ? 'Belum ada permintaan. Klik "Ajukan PTS" untuk meminta sesi privat.' : 'Belum ada permintaan.')) + '</div>' +
        (riwayat.length ? '<div class="card"><div class="card-head"><h2>Riwayat</h2></div><ul class="list">' + riwayat.map(item).join('') + '</ul></div>' : '');

      if ($('#ajukan', el)) $('#ajukan', el).onclick = function () { formAjukanPts(d); };
      $all('[data-batal]', el).forEach(function (b) {
        b.onclick = function () {
          var x = d.daftar[+b.dataset.batal];
          konfirmasi('Batalkan permintaan PTS <b>' + esc(x.mapel) + '</b>' + (x.status === 'DIJADWALKAN' ? ' yang sudah dijadwalkan? Sesi dengan trainer juga dibatalkan.' : '?'), { ya: 'Batalkan PTS', bahaya: true }).then(function (ya) {
            if (ya) rpc('siswa.pts.batal', { id: x.id }).then(function () { toast('Permintaan PTS dibatalkan.', 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
          });
        };
      });
    });
  },
};

function formAjukanPts(d) {
  var besok = tambahHari(hariIniLokal(), 1);
  modal({
    judul: 'Ajukan Private Tutoring Session',
    lebar: true,
    isi: '<form class="form" id="form-pts">' +
      '<label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" list="dl-mapel-pts" required maxlength="80" placeholder="Pilih atau ketik, mis. Matematika, Penalaran UTBK, TPA Kedinasan"></label>' +
      '<datalist id="dl-mapel-pts">' + d.mapel.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' +
      '<label class="field"><span>Topik / materi yang ingin dibahas</span><textarea class="input" name="topik" rows="3" required maxlength="1000" placeholder="mis. Latihan soal Hukum Newton untuk ulangan Jumat; pembahasan tryout UTBK no. 12–20"></textarea></label>' +
      '<div class="row"><label class="field"><span>Tanggal yang diinginkan</span><input class="input" type="date" name="tanggal" required min="' + besok + '" max="' + tambahHari(hariIniLokal(), 60) + '" value="' + besok + '"></label>' +
      '<label class="field"><span>Jam mulai</span><input class="input" type="time" name="mulai" required value="15:30"></label>' +
      '<label class="field"><span>Durasi</span><select class="input" name="durasi">' + d.durasi.map(function (n) { return '<option value="' + n + '"' + (n === 90 ? ' selected' : '') + '>' + n + ' menit</option>'; }).join('') + '</select></label></div>' +
      '<label class="field"><span>Waktu alternatif (opsional)</span><input class="input" name="alternatif" maxlength="300" placeholder="mis. Sabtu pagi atau Minggu sore"><small>Membantu admin bila waktu utama tidak tersedia.</small></label></form>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Kirim permintaan',
        aksi: function (m) {
          var f = $('#form-pts', m.el);
          if (!f.reportValidity()) return false;
          return rpc('siswa.pts.ajukan', bacaForm(f)).then(function () {
            toast('Permintaan PTS terkirim. Admin akan mengonfirmasi jadwalnya.', 'ok');
            renderView();
          });
        },
      },
    ],
  });
}
