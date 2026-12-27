/* ==========================================================================
 * TAMPILAN UNGGAH JADWAL (admin)
 * Pilih file jadwal (Excel dari aSc TimeTables) → periksa → simpan. Siswa tiap kelas otomatis menerima jadwal kelasnya.
 *
 * File dibaca di peramban ini (FileJadwal.js → BacaJadwal.js). Pilihan ruang, bentrok, perbandingan dengan jadwal yang
 * sudah ada, dan isi pemberitahuannya dihitung server (src/20_JadwalUnggah.js) dan diperlihatkan sebelum disimpan.
 * ========================================================================== */
var UNGGAH_MINIMAL = '1.16.0'; // versi server yang mengenal unggah jadwal
var UNGGAH_PEKAN = 4; // masa bawaan jadwal mingguan yang filenya tidak menyebut tanggal
var UNGGAH_PEKAN_MAKS = 26;

VIEWS['ADMIN:unggah-jadwal'] = {
  baca: function () { return serverSebelum(UNGGAH_MINIMAL) ? [] : [['admin.unggahan']]; },
  penyunting: true,
  render: function (el) {
    var kepala = pageHead('Unggah Jadwal', 'Unggah file jadwal dari aSc TimeTables. LMS menyusun pertemuannya, lalu setiap siswa otomatis menerima jadwal kelasnya.');
    if (serverSebelum(UNGGAH_MINIMAL)) {
      el.innerHTML = kepala + alertHtml('Menu ini memerlukan server LMS versi ' + UNGGAH_MINIMAL + '; server saat ini versi ' + esc(S.info.versi) + '. Pembaruan server biasanya berjalan sendiri dalam beberapa menit. Bila tidak:', 'warn') +
        '<div class="card" style="margin-top:12px"><div class="card-body">' + langkahPerbaruiServer() + '</div></div>';
      return null;
    }
    siapkanBagian('soal'); // pembuka file Excel & PDF
    return rpc('admin.unggahan').then(function (d) { halamanUnggah(el, kepala, d); });
  },
};

/* ---------------------------------------------------------------- Menyusun pertemuan dari isi file */
/** Lama sesi {mulai, selesai} dalam menit. */
function jdMenit(j) { return menitJd(j.selesai) - menitJd(j.mulai); }
/** '2026-12-28' → '28 Des – 3 Jan'. */
function fmtPekan(senin) { return fmtTgl(senin, { tanpaHari: true, tanpaTahun: true }) + ' – ' + fmtTgl(tambahHari(senin, 6), { tanpaHari: true, tanpaTahun: true }); }
/** Semua nama di file beserta padanannya di LMS → {kelas, trainer, ruang: [{kunci, teks, id, nama, pasti, jumlah}]}. */
function namaDiFile(hasil, namaLain) {
  var out = { kelas: [], trainer: [], ruang: [] };
  var ada = {};
  hasil.sesi.forEach(function (s) {
    Object.keys(out).forEach(function (j) {
      var x = s[j];
      if (!x || (j !== 'kelas' && !x.teks)) return;
      var k = polosJd(x.teks);
      var n = ada[j + '|' + k];
      if (!n) {
        n = ada[j + '|' + k] = { kunci: k, teks: x.teks, id: x.id || '', nama: x.nama || x.teks, pasti: j === 'kelas' ? !!x.id : !!(x.id && x.pasti), jumlah: 0 };
        // Pernah dipilih admin: trainer ini memang tidak punya akun.
        if (j === 'trainer' && namaLain.trainer[k] === '-') { n.id = '-'; n.pasti = true; }
        out[j].push(n);
      }
      n.jumlah++;
    });
  });
  Object.keys(out).forEach(function (j) { out[j].sort(function (a, b) { return a.teks.localeCompare(b.teks); }); });
  return out;
}
/** Nama kelas tidak tertulis, atau masih "Nama Kelas 1" dari contoh Excel. */
function kelasTanpaNama(n) { return /^(?:nama kelas(?: \d+)?)?$/.test(n.kunci); }
/** Padanan yang berlaku: pilihan admin, atau bawaannya. kelas: id | 'baru' | 'lewati' | ''; trainer: id | '-'; ruang: id | ''. */
function pilihanNama(U, j, n) {
  var p = U.pilih[j][n.kunci];
  if (p !== undefined) return p;
  return n.id || (j === 'kelas' ? (kelasTanpaNama(n) ? '' : 'baru') : j === 'trainer' ? '-' : '');
}
/** Pengaturan awal: pekan pertama, jumlah pekan, dan jam untuk kolom yang jamnya tidak tertulis di file. */
function aturAwalUnggah(hasil, d) {
  var senin = seninDari(d.hariIni);
  var atur = { mulai: hasil.dari ? '' : d.hariIni === senin ? senin : tambahHari(senin, 7), pekan: 1, jam: {} };
  // Empat kolom tanpa jam di LMS yang biasa memakai dua jam = dua pekan, seperti susunan cetakan aSc.
  var n = hasil.kolomTanpaJam.length;
  var nJam = d.jam.length;
  var rapi = n % nJam === 0;
  hasil.kolomTanpaJam.forEach(function (k, i) {
    var j = rapi || i < nJam ? d.jam[i % nJam] : { mulai: '', selesai: '' };
    atur.jam[k] = { mulai: j.mulai, selesai: j.selesai, ke: rapi ? Math.floor(i / nJam) + 1 : 1 };
  });
  if (hasil.tanpaTanggal && putaranJd(hasil, atur) === 1) atur.pekan = UNGGAH_PEKAN;
  return atur;
}
/** Senin pekan pertama jadwal ini. */
function awalUnggah(U) { return U.atur.mulai || (U.hasil.dari ? jdSenin(U.hasil.dari) : ''); }
/**
 * Daftar pertemuan akhir: isi file + padanan nama + perbaikan admin → [{kunci, kelasId, tanggal, mulai, selesai, trainerId,
 * namaTrainer, mapel, ruangId, catatan}]. Perbaikan disimpan menurut jarak hari dari pekan pertama, jadi tetap berlaku
 * setelah pekan pertamanya digeser.
 */
function susunUnggah(U) {
  var awal = awalUnggah(U);
  var padanan = {};
  Object.keys(U.nama).forEach(function (j) { U.nama[j].forEach(function (n) { padanan[j + '|' + n.kunci] = pilihanNama(U, j, n); }); });
  var pilih = function (j, x) { return padanan[j + '|' + polosJd(x.teks)]; };
  var out = [];
  jadwalkanJd(U.hasil, U.atur).forEach(function (s) {
    var kelas = pilih('kelas', s.kelas);
    if (kelas === 'lewati') return;
    var geser = Math.round((jdMs(s.tanggal) - jdMs(awal)) / 86400000);
    var kunci = s.no + '/' + geser;
    if (U.ubah[kunci] === null) return; // dihapus admin
    var trainer = s.trainer && s.trainer.teks ? pilih('trainer', s.trainer) : '';
    var x = {
      kunci: kunci, geser: geser, kelasId: kelas === 'baru' ? 'baru:' + polosJd(s.kelas.teks) : kelas, mulai: s.mulai, selesai: s.selesai,
      trainerId: trainer === '-' ? '' : trainer, namaTrainer: trainer === '-' ? s.trainer.teks.replace(/\n/g, ' ') : '',
      mapel: s.mapel ? (s.mapel.id ? s.mapel.nama : s.mapel.teks) : '', ruangId: s.ruang && s.ruang.teks ? pilih('ruang', s.ruang) : '', catatan: s.catatan || '', dobel: !!s.dobel,
    };
    out.push(U.ubah[kunci] ? Object.assign(x, U.ubah[kunci], { dobel: false }) : x);
  });
  out = out.concat(U.tambah.map(function (x) { return Object.assign({}, x); }));
  out.forEach(function (x) { x.tanggal = jdTambah(awal, x.geser); });
  return out.sort(function (a, b) { var x = a.tanggal + a.mulai; var y = b.tanggal + b.mulai; return x < y ? -1 : x > y ? 1 : 0; });
}
/** Penulisan nama yang diputuskan admin, agar file berikutnya langsung dikenali: {kelas: {teks: id}, trainer, ruang}. */
function ingatNamaUnggah(U) {
  var out = { kelas: {}, trainer: {}, ruang: {} };
  Object.keys(out).forEach(function (j) {
    U.nama[j].forEach(function (n) {
      var p = pilihanNama(U, j, n);
      if (!n.kunci || !p || p === 'lewati' || p === 'baru' || (n.pasti && p === n.id)) return;
      if (p === '-' && U.pilih[j][n.kunci] === undefined) return; // belum diputuskan admin: mungkin akunnya menyusul
      out[j][n.kunci] = p;
    });
  });
  return out;
}

/* ---------------------------------------------------------------- Halaman */
function halamanUnggah(el, kepala, d) {
  el.innerHTML = kepala + '<div id="uj"></div>';
  var isi = $('#uj', el);
  var U = null; // file yang sedang diperiksa
  var namaTrainer = {};
  var namaRuang = {};
  d.trainer.forEach(function (t) { namaTrainer[t.id] = t.nama; });
  d.ruang.forEach(function (r) { namaRuang[r.id] = r.nama; });
  var banyak = function (n, kata) { return n + ' ' + kata; };
  var daftarHtml = function (list, lebih) { return '<ul class="daftar-bantu">' + list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + (lebih > 0 ? '<li>… dan ' + lebih + ' lainnya</li>' : '') + '</ul>'; };

  /* ---------- Langkah 1: pilih file ---------- */
  var tampilAwal = function (atas) {
    U = null;
    S.jaga = null;
    isi.innerHTML = (atas || '') + '<div class="card" id="uj-zona"><div class="card-body"><div class="zona-impor"><div class="zona-ikon">🗓️</div><h2>Pilih file jadwal</h2>' +
      '<p class="muted">Excel (.xlsx atau .xls) dari aSc TimeTables. Cetakan PDF dan CSV juga bisa. Boleh beberapa file sekaligus, misalnya satu file per kelas.</p>' +
      '<div class="actions"><label class="btn file-btn">' + ikon('unggah') + 'Pilih file<input type="file" multiple id="uj-file" accept="' + TERIMA_JADWAL + '"></label>' +
      '<button type="button" class="btn out" id="uj-contoh">' + ikon('sheet') + 'Unduh contoh Excel</button></div></div><div id="uj-galat"></div>' +
      '<details class="cara-manual"><summary>Cara mengambil file dari aSc TimeTables</summary><ol class="langkah-server">' +
      '<li><b>Excel</b>: buka jadwal Anda di <b>Online timetables</b> (aSc), pilih jadwalnya, lalu <b>Export → XLS</b> dan unduh. File itu langsung diunggah ke sini, tidak perlu dibuka atau disimpan ulang di Excel. <a href="https://help.asctimetables.com/text.php?id=985" target="_blank" rel="noopener">Petunjuk resmi aSc</a></li>' +
      '<li><b>PDF</b>: cetak jadwal kelas seperti biasa dengan printer PDF, lalu unggah file PDF-nya.</li>' +
      '<li><b>Tanpa aSc</b>: unduh contoh Excel di atas, isi nama trainer pada hari dan jamnya, lalu unggah.</li></ol></details></div></div>' + riwayatHtml();
    $('#uj-file', isi).onchange = function () { bacaFile(this.files); };
    $('#uj-contoh', isi).onclick = function () { var b = this; sibuk(b, unduhContoh); };
    pasangSeretFile($('#uj-zona', isi), bacaFile);
    pasangRiwayat();
  };
  var unduhContoh = function () {
    if (unduhDariSitus('contoh-jadwal.xlsx')) return null;
    return muatBagian('soal').then(function () {
      var senin = seninDari(d.hariIni);
      var awal = d.hariIni === senin ? senin : tambahHari(senin, 7);
      var kolom = [];
      [awal, tambahHari(awal, 7)].forEach(function (s) { d.jam.forEach(function (j) { kolom.push({ judul: fmtPekanPanjang(s), jam: j.mulai + ' - ' + j.selesai }); }); });
      var kelas = d.kelas.length ? d.kelas.slice(0, 60) : [{ nama: 'Nama Kelas' }];
      unduhBerkas(new File([xlsxJadwal({
        lembaga: d.lembaga, kelas: kelas.map(function (k) { return { nama: k.nama }; }), kolom: kolom, petunjuk: PETUNJUK_CONTOH_JADWAL,
        trainer: d.trainer.filter(function (t) { return t.peran !== 'ADMIN'; }).map(function (t) { return t.nama; }),
      })], 'Contoh jadwal.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      toast('Contoh Excel diunduh: satu lembar untuk satu kelas.', 'ok');
    });
  };
  var bacaFile = function (files) {
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return;
    HALAMAN.disentuh = true; // file yang dilepas ke halaman tidak memicu klik
    var ulang = !!U;
    var kabar = function (teks) { var p = $('#uj-proses', isi); if (p) p.textContent = teks; };
    if (!ulang) $('#uj-galat', isi).innerHTML = '';
    var tirai = document.createElement('div');
    tirai.className = 'impor-proses';
    tirai.innerHTML = '<div class="spinner"></div><span id="uj-proses">Membaca ' + esc(files.length > 1 ? files.length + ' file' : files[0].name) + '…</span>';
    isi.insertBefore(tirai, isi.firstChild);
    window.scrollTo(0, 0);
    muatBagian('soal').then(function () { return lembarBanyakFileJadwal(files, kabar); }).then(function (lembar) {
      var hasil = uraiJadwal(lembar, {
        kelas: d.kelas, trainer: d.trainer, ruang: d.ruang, mapel: d.mapel.map(function (m) { return { id: m, nama: m }; }), alias: d.namaLain, lembaga: d.lembaga, hariIni: d.hariIni,
        durasi: d.jam.length ? jdMenit(d.jam[0]) : 90,
      });
      if (!hasil.sesi.length) throw new Error('Tidak ada jadwal yang dikenali di file ini. Isinya harus berupa tabel dengan hari, pekan atau tanggal, jam, dan nama trainer, seperti pada contoh Excel.');
      if (el.parentNode) mulaiPeriksa(files, hasil);
    }).catch(function (e) {
      if (!el.parentNode) return;
      tirai.parentNode.removeChild(tirai);
      if (ulang) toast(e.message, 'err');
      else $('#uj-galat', isi).innerHTML = '<div style="height:12px"></div>' + alertHtml('<b>File belum dapat dibaca.</b> ' + esc(e.message), 'err');
      if ($('#uj-file', isi)) $('#uj-file', isi).value = '';
    });
  };

  /* ---------- Langkah 2: periksa ---------- */
  var mulaiPeriksa = function (files, hasil) {
    hasil.sesi.forEach(function (s, i) { s.no = i; });
    U = {
      namaFile: files.map(function (f) { return f.name; }).join(', ').slice(0, 300), hasil: hasil, nama: namaDiFile(hasil, d.namaLain), atur: aturAwalUnggah(hasil, d),
      pilih: { kelas: {}, trainer: {}, ruang: {} }, ubah: {}, tambah: [], nTambah: 0, timpa: false, kabar: { siswa: true, trainer: false, wa: false, nanti: false, waktu: '', tambahan: '', kelas: {} },
      sesi: [], cek: null, cekSesi: {}, galat: null, ke: 0, tunda: 0, kunci: '',
    };
    S.jaga = function () { return !!U; };
    S.jagaPesan = { judul: 'Jadwal belum disimpan', pesan: 'File jadwal sudah dibaca tetapi belum disimpan. Tinggalkan halaman ini?' };
    isi.innerHTML = '<div class="stack"><div id="uj-berkas"></div><div id="uj-nama"></div><div id="uj-dampak"></div><div id="uj-kelas"></div><div id="uj-kabar"></div></div><div class="aksi-lengket" id="uj-aksi"></div>';
    gambarBerkas();
    gambarNama();
    gambarKabar();
    berubah();
    window.scrollTo(0, 0);
  };
  /** Dipanggil setiap kali pertemuannya berubah: susun ulang, gambar, lalu minta server memeriksanya. */
  var berubah = function () {
    U.sesi = susunUnggah(U);
    gambarRingkas();
    gambarKelas();
    periksa();
  };
  /** Yang membuat jadwal ini belum dapat disimpan ('' = siap). */
  var hambatan = function () {
    var jam = U.hasil.kolomTanpaJam.filter(function (k) { var j = U.atur.jam[k]; return !j.mulai || !j.selesai || j.selesai <= j.mulai; });
    if (jam.length) return 'Isi jam untuk ' + jam.join(', ') + '.';
    if (U.sesi.some(function (s) { return !s.kelasId; })) return 'Pilih kelasnya dulu.';
    if (!U.sesi.length) return 'Tidak ada pertemuan yang akan disimpan.';
    if (sudahLewat()) return 'Pilih pekan pertama yang benar dulu.';
    return '';
  };
  var sudahLewat = function () {
    var hari = hariIniLokal();
    return U.sesi.length > 0 && (U.sesi.every(function (s) { return s.tanggal < hari; }) || !!(U.cek && !U.cek.depan));
  };
  var kelasBaru = function () {
    return U.nama.kelas.filter(function (n) { return pilihanNama(U, 'kelas', n) === 'baru'; }).map(function (n) { return { id: 'baru:' + n.kunci, nama: n.teks.replace(/\n/g, ' ') }; });
  };
  var muatan = function (denganKabar) {
    var k = U.kabar;
    return {
      namaFile: U.namaFile, kunciKirim: U.kunci, timpa: U.timpa, kelasBaru: kelasBaru(), namaLain: ingatNamaUnggah(U),
      sesi: U.sesi.map(function (s) { return { kelasId: s.kelasId, tanggal: s.tanggal, mulai: s.mulai, selesai: s.selesai, trainerId: s.trainerId, namaTrainer: s.namaTrainer, mapel: s.mapel, ruangId: s.ruangId, catatan: s.catatan }; }),
      kabar: {
        siswa: k.siswa, trainer: k.trainer, wa: denganKabar && k.wa, waktu: k.nanti ? k.waktu : '', tambahan: k.tambahan,
        kelasIds: U.cek && denganKabar ? U.cek.kelas.filter(dikabari).map(function (x) { return x.id; }) : null,
      },
    };
  };
  /** Kelas ini akan dikabari? Bawaan: jadwalnya baru atau berubah. */
  var dikabari = function (x) { var p = U.kabar.kelas[x.id]; return p === undefined ? x.status !== 'SAMA' : p; };
  var periksa = function () {
    clearTimeout(U.tunda);
    var ke = ++U.ke;
    var ini = U;
    U.kunci = 'U' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); // isi berbeda = penyimpanan berbeda
    U.galat = null;
    U.selesai = false;
    if (hambatan() && !sudahLewat()) { gambarSetelahPeriksa(); return; }
    gambarAksi();
    U.tunda = setTimeout(function () {
      if (U !== ini || ke !== U.ke) return;
      var dikirim = U.sesi;
      rpc('admin.unggahan.periksa', muatan(false)).then(function (c) {
        if (U !== ini || ke !== U.ke) return;
        U.cek = c;
        U.cekSesi = {};
        dikirim.forEach(function (s, i) { U.cekSesi[s.kunci] = c.sesi[i]; });
        U.selesai = true;
        gambarKelas();
        gambarSetelahPeriksa();
      }, function (e) {
        if (U !== ini || ke !== U.ke || e.kode === 'AUTH' || e.kode === 'GANTI_SANDI') return;
        U.galat = e;
        gambarSetelahPeriksa();
      });
    }, 300);
  };
  var gambarSetelahPeriksa = function () { gambarRingkas(); gambarDampak(); segarKabar(); gambarAksi(); };

  /* File, pekan pertama, dan jam */
  var gambarBerkas = function () {
    var h = U.hasil;
    var w = $('#uj-berkas', isi);
    /** Masa berlaku file tanpa tanggal. Jadwal dua pekan bergantian: 2, 4, 6 pekan, … */
    var opsiPekan = function () {
      var n = putaranJd(h, U.atur);
      var list = [];
      for (var i = 1; i * n <= Math.max(n, UNGGAH_PEKAN_MAKS); i++) list.push({ id: String(i), nama: i * n + ' pekan' + (n > 1 ? ' (' + i + ' putaran)' : '') });
      U.atur.pekan = Math.min(U.atur.pekan, list.length);
      return opsiHtml(list, String(U.atur.pekan));
    };
    var berke = h.tanpaTanggal && h.kolomTanpaJam.length > 1;
    w.innerHTML = '<div class="card"><div class="card-head"><div class="grow"><h2 class="nama-berkas">📄 ' + esc(U.namaFile) + '</h2><p class="muted small" id="uj-ringkas"></p></div>' +
      '<label class="btn sm out file-btn">Ganti file<input type="file" multiple id="uj-ganti" accept="' + TERIMA_JADWAL + '"></label></div><div class="card-body form"><div id="uj-lewat" class="hidden"></div>' +
      '<div class="row"><label class="field"><span>Pekan pertama</span><input class="input" type="date" id="uj-mulai"><small id="uj-ket-mulai"></small></label>' +
      (h.tanpaTanggal ? '<label class="field"><span>Berlaku selama</span><select class="input" id="uj-pekan">' + opsiPekan() + '</select><small>File ini tidak menyebut tanggal, jadi masanya ditentukan di sini.</small></label>' : '') + '</div>' +
      (h.kolomTanpaJam.length ? '<div class="field"><span>Jam yang tidak tertulis di file</span><div class="atur-jam">' + h.kolomTanpaJam.map(function (k, i) {
        var j = U.atur.jam[k];
        return '<div data-jam="' + i + '"><b>' + esc(k) + '</b><input class="input" type="time" name="mulai" aria-label="Jam mulai ' + esc(k) + '" value="' + esc(j.mulai) + '"><span>–</span><input class="input" type="time" name="selesai" aria-label="Jam selesai ' + esc(k) + '" value="' + esc(j.selesai) + '">' +
          (berke ? '<select class="input" name="ke" aria-label="Pekan ' + esc(k) + '">' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<option value="' + n + '"' + (n === j.ke ? ' selected' : '') + '>Pekan ke-' + n + '</option>'; }).join('') + '</select>' : '') + '</div>';
      }).join('') + '</div></div>' : '') + '</div></div>';
    $('#uj-ganti', w).onchange = function () { bacaFile(this.files); };
    $('#uj-mulai', w).onchange = function () { if (this.value) aturMulai(seninDari(this.value)); else tulisMulai(); };
    if ($('#uj-pekan', w)) $('#uj-pekan', w).onchange = function () { U.atur.pekan = +this.value; berubah(); };
    $all('[data-jam]', w).forEach(function (b) {
      b.onchange = function () {
        var j = U.atur.jam[h.kolomTanpaJam[+b.dataset.jam]];
        j.mulai = $('[name=mulai]', b).value;
        j.selesai = $('[name=selesai]', b).value;
        if ($('[name=ke]', b)) { j.ke = +$('[name=ke]', b).value; $('#uj-pekan', w).innerHTML = opsiPekan(); }
        berubah();
      };
    });
    tulisMulai();
  };
  var aturMulai = function (senin) {
    U.atur.mulai = U.hasil.dari && senin === jdSenin(U.hasil.dari) ? '' : senin;
    tulisMulai();
    berubah();
  };
  var tulisMulai = function () {
    var senin = awalUnggah(U);
    var asal = U.hasil.dari ? jdSenin(U.hasil.dari) : '';
    $('#uj-mulai', isi).value = senin;
    $('#uj-ket-mulai', isi).textContent = (senin ? 'Mulai Senin, ' + fmtTgl(senin, { tanpaHari: true }) : '') + (asal ? (senin === asal ? ', sesuai file.' : '. Di file: ' + fmtTgl(asal, { tanpaHari: true }) + '.') : '.');
  };
  var gambarRingkas = function () {
    var kelas = {};
    U.sesi.forEach(function (s) { if (s.kelasId) kelas[s.kelasId] = true; });
    var akhir = U.sesi.length ? U.sesi[U.sesi.length - 1].tanggal : '';
    $('#uj-ringkas', isi).textContent = banyak(Object.keys(kelas).length, 'kelas') + ' · ' + banyak(U.sesi.length, 'pertemuan') + (akhir ? ' · ' + fmtTgl(U.sesi[0].tanggal) + ' – ' + fmtTgl(akhir) : '');
    var w = $('#uj-lewat', isi);
    var lewat = sudahLewat();
    w.classList.toggle('hidden', !lewat);
    if (!lewat || w.firstChild) return;
    var senin = seninDari(hariIniLokal());
    w.innerHTML = alertHtml('<b>Semua tanggal pada jadwal ini sudah lewat.</b> Jadwal ini berlaku mulai pekan yang mana?<div class="actions" style="margin-top:8px"><button type="button" class="btn sm" data-pekan="' + senin + '">Pekan ini (' + esc(fmtPekan(senin)) + ')</button>' +
      '<button type="button" class="btn sm" data-pekan="' + tambahHari(senin, 7) + '">Pekan depan (' + esc(fmtPekan(tambahHari(senin, 7))) + ')</button></div>', 'warn');
    $all('[data-pekan]', w).forEach(function (b) { b.onclick = function () { aturMulai(b.dataset.pekan); }; });
  };

  /* Nama di file ↔ nama di LMS */
  var JENIS_NAMA = { kelas: 'Kelas', trainer: 'Trainer', ruang: 'Ruang' };
  var gambarNama = function () {
    var w = $('#uj-nama', isi);
    var perlu = [];
    var kenal = [];
    Object.keys(JENIS_NAMA).forEach(function (j) { U.nama[j].forEach(function (n) { (n.pasti ? kenal : perlu).push([j, n]); }); });
    var baris = function (x) {
      var j = x[0];
      var n = x[1];
      var p = pilihanNama(U, j, n);
      var teks = n.teks.replace(/\n/g, ' ');
      var opsi = j === 'kelas' ? (kelasTanpaNama(n) ? '<option value="">— pilih kelas —</option>' : '<option value="baru"' + (p === 'baru' ? ' selected' : '') + '>➕ Buat kelas baru “' + esc(teks) + '”</option>') + opsiHtml(d.kelas, p) + '<option value="lewati"' + (p === 'lewati' ? ' selected' : '') + '>Lewati, tidak disimpan</option>'
        : j === 'trainer' ? '<option value="-">Belum punya akun, tulis namanya saja</option>' + opsiHtml(d.trainer, p) : opsiHtml(d.ruang, p, 'Pilih otomatis (ruang kosong)');
      var ket = n.pasti ? '' : n.id ? 'mirip, mohon dipastikan' : j === 'kelas' && kelasTanpaNama(n) ? 'nama kelas belum ditulis' : 'belum ada di LMS';
      return '<label class="pasang-nama"><span><b>' + esc(teks || 'Tanpa nama kelas') + '</b><small class="muted">' + JENIS_NAMA[j] + ' · ' + n.jumlah + ' pertemuan' + (ket ? ' · ' + ket : '') + '</small></span>' +
        '<select class="input" data-jenis="' + j + '" data-kunci="' + esc(n.kunci) + '" aria-label="Padanan ' + esc(teks) + ' di LMS">' + opsi + '</select></label>';
    };
    w.innerHTML = '<div class="card"><div class="card-body">' +
      (perlu.length ? '<h2>Pastikan nama berikut</h2><p class="muted small">Nama yang tertulis di file, dan padanannya di LMS. Pilihan ini diingat untuk file berikutnya.</p>' + perlu.map(baris).join('') : '') +
      (kenal.length ? '<details class="nama-kenal"><summary>' + (perlu.length ? 'Nama lain yang sudah dikenali' : '✅ Semua nama di file dikenali') + ' (' + kenal.length + ')</summary>' + kenal.map(baris).join('') + '</details>' : '') + '</div></div>';
    $all('select[data-jenis]', w).forEach(function (s) {
      s.onchange = function () { U.pilih[s.dataset.jenis][s.dataset.kunci] = s.value; berubah(); };
    });
  };

  /* Tabel per kelas, bersusunan seperti cetakan aSc */
  var TANDA_SESI = { TERKUNCI: '🔒 pernah Anda ubah, dipertahankan', BATAL: 'dibatalkan', LEWAT: 'sudah lewat', GANDA: 'ganda, dilewati' };
  var kelasDiFile = function () {
    var per = {};
    var urut = [];
    var nama = {};
    d.kelas.forEach(function (k) { nama[k.id] = k.nama; });
    kelasBaru().forEach(function (k) { nama[k.id] = k.nama; });
    U.sesi.forEach(function (s) {
      if (!per[s.kelasId]) { per[s.kelasId] = { id: s.kelasId, nama: s.kelasId ? nama[s.kelasId] || '?' : 'Kelas belum dipilih', sesi: [] }; urut.push(per[s.kelasId]); }
      per[s.kelasId].sesi.push(s);
    });
    return urut.sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  };
  var trainerSesi = function (s) {
    var c = U.cekSesi[s.kunci];
    return c && (c.status === 'TERKUNCI' || c.status === 'BATAL' || c.status === 'LEWAT') && c.trainer ? c.trainer : s.trainerId ? namaTrainer[s.trainerId] || '' : s.namaTrainer;
  };
  var gambarKelas = function () {
    var w = $('#uj-kelas', isi);
    var warna = pewarnaJadwal();
    U.nama.trainer.forEach(function (n) { var p = pilihanNama(U, 'trainer', n); warna(p === '-' ? n.teks : namaTrainer[p]); });
    var sel = function (s) {
      var c = U.cekSesi[s.kunci] || {};
      var t = trainerSesi(s);
      var mapel = c.status === 'TERKUNCI' ? c.mapel : s.mapel || c.mapel || '';
      var ruang = c.status !== 'TERKUNCI' && s.ruangId ? namaRuang[s.ruangId] : c.ruang || '';
      return '<button type="button" class="kisi-sel" style="border-left-color:' + warna(t) + '" data-sesi="' + esc(s.kunci) + '" title="Ketuk untuk mengubah"><b>' + esc(t || 'Tanpa trainer') + '</b>' + (c.jam ? '<span>🕒 ' + esc(c.jam) + '</span>' : '') + (mapel ? '<span>' + esc(mapel) + '</span>' : '') +
        (ruang ? '<span class="muted">📍 ' + esc(ruang) + '</span>' : '') + (s.catatan ? '<span class="muted">' + esc(s.catatan) + '</span>' : '') +
        (TANDA_SESI[c.status] ? '<em>' + TANDA_SESI[c.status] + '</em>' : '') + (s.dobel ? '<em>periksa isinya</em>' : '') + '</button>';
    };
    var cek = {};
    ((U.cek && U.cek.kelas) || []).forEach(function (x) { cek[x.id] = x; });
    var siswa = {};
    d.kelas.forEach(function (k) { siswa[k.id] = k.siswa; });
    w.innerHTML = '<div class="kisi-daftar">' + kelasDiFile().map(function (k) {
      var x = cek[k.id];
      var n = siswa[k.id] || 0;
      return '<div class="card"><div class="card-head"><h2>' + esc(k.nama) + '</h2><div class="pill-list">' + (/^baru:/.test(k.id) ? '<span class="badge b-accent">Kelas baru</span>' : '') +
        (k.id ? '<span class="badge ' + (n ? '' : 'b-warn') + '">' + (n ? n + ' siswa' : 'Belum ada siswa') + '</span>' : '') + (x ? statusKelasHtml(x) : '') + '</div></div>' +
        '<div class="card-body">' + tabelJadwalHtml(k.sesi, sel) + (k.id ? '<button type="button" class="linkbtn" data-tambah="' + esc(k.id) + '">+ Tambah pertemuan</button>' : '') + '</div></div>';
    }).join('') + '</div>';
    $all('[data-sesi]', w).forEach(function (b) { b.onclick = function () { formSesi(U.sesi.filter(function (s) { return s.kunci === b.dataset.sesi; })[0]); }; });
    $all('[data-tambah]', w).forEach(function (b) { b.onclick = function () { formSesi(null, b.dataset.tambah); }; });
  };
  var statusKelasHtml = function (x) {
    if (x.status === 'BARU') return '<span class="badge b-brand">Jadwal baru</span>';
    if (x.status === 'SAMA') return '<span class="badge">Tidak berubah</span>';
    return '<span class="badge b-info">' + [x.tambah ? x.tambah + ' baru' : '', x.ubah ? x.ubah + ' berubah' : '', x.hapus ? x.hapus + ' ditiadakan' : ''].filter(Boolean).join(', ') + '</span>';
  };
  var formSesi = function (s, kelasId) {
    var k = kelasDiFile().filter(function (x) { return x.id === (s ? s.kelasId : kelasId); })[0];
    var c = (s && U.cekSesi[s.kunci]) || {};
    var x = s || { tanggal: k.sesi[0].tanggal, mulai: k.sesi[0].mulai, selesai: k.sesi[0].selesai, trainerId: '', namaTrainer: '', mapel: '', ruangId: '', catatan: '' };
    var awal = awalUnggah(U);
    modal({
      judul: (s ? 'Ubah pertemuan' : 'Tambah pertemuan') + ' · ' + k.nama,
      isi: '<form class="form" id="form-uj"><div class="row"><label class="field"><span>Tanggal</span><input class="input" type="date" name="tanggal" required min="' + awal + '" value="' + esc(x.tanggal) + '"></label>' +
        '<label class="field"><span>Mulai</span><input class="input" type="time" name="mulai" required value="' + esc(x.mulai) + '"></label><label class="field"><span>Selesai</span><input class="input" type="time" name="selesai" required value="' + esc(x.selesai) + '"></label></div>' +
        '<label class="field"><span>Trainer</span><select class="input" name="trainerId">' + opsiHtml(d.trainer, x.trainerId, '— belum punya akun / belum ditentukan —') + '</select></label>' +
        '<label class="field" id="uj-nama-trainer"' + (x.trainerId ? ' hidden' : '') + '><span>Nama trainer</span><input class="input" name="namaTrainer" maxlength="100" value="' + esc(x.namaTrainer) + '" placeholder="Kosongkan bila belum ditentukan"></label>' +
        '<div class="row"><label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" maxlength="80" list="uj-mapel" value="' + esc(x.mapel) + '" placeholder="' + esc(!x.mapel && c.mapel ? 'Otomatis: ' + c.mapel : 'Otomatis sesuai pengampu') + '"></label>' +
        '<label class="field"><span>Ruang</span><select class="input" name="ruangId">' + opsiHtml(d.ruang, x.ruangId, 'Pilih otomatis (ruang kosong)') + '</select></label></div>' +
        '<datalist id="uj-mapel">' + d.mapel.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' +
        '<label class="field"><span>Catatan (opsional)</span><input class="input" name="catatan" maxlength="300" value="' + esc(x.catatan) + '"></label></form>',
      tombol: (s ? [{ teks: 'Hapus', kelas: 'danger', aksi: function () { hapusSesi(s); } }] : []).concat([{ teks: 'Batal', kelas: 'out' }, {
        teks: s ? 'Terapkan' : 'Tambahkan',
        aksi: function (m) {
          var f = $('#form-uj', m.el);
          if (!f.reportValidity()) return false;
          var b = bacaForm(f);
          if (b.selesai <= b.mulai) { toast('Jam selesai harus setelah jam mulai.', 'err'); return false; }
          var baru = {
            geser: Math.round((jdMs(b.tanggal) - jdMs(awal)) / 86400000), mulai: b.mulai, selesai: b.selesai, trainerId: b.trainerId, namaTrainer: b.trainerId ? '' : b.namaTrainer.trim(),
            mapel: b.mapel.trim(), ruangId: b.ruangId, catatan: b.catatan.trim(),
          };
          if (!s) U.tambah.push(Object.assign({ kunci: 'baru/' + (++U.nTambah), kelasId: kelasId }, baru));
          else {
            var t = U.tambah.filter(function (y) { return y.kunci === s.kunci; })[0];
            if (t) Object.assign(t, baru);
            else U.ubah[s.kunci] = baru;
          }
          berubah();
          return true;
        },
      }]),
    });
    var f = $('#form-uj');
    f.trainerId.onchange = function () { $('#uj-nama-trainer', f).hidden = !!this.value; };
    f.onsubmit = function (e) { e.preventDefault(); };
  };
  var hapusSesi = function (s) {
    var n = U.tambah.length;
    U.tambah = U.tambah.filter(function (y) { return y.kunci !== s.kunci; });
    if (n === U.tambah.length) U.ubah[s.kunci] = null;
    berubah();
  };

  /* Yang perlu diketahui sebelum menyimpan */
  var gambarDampak = function () {
    var w = $('#uj-dampak', isi);
    var c = U.cek || {};
    var h = U.hasil;
    var out = [];
    if (U.galat) {
      w.innerHTML = alertHtml('<b>Jadwal belum dapat diperiksa:</b> ' + esc(U.galat.message) + ' <button type="button" class="linkbtn" id="uj-ulang">Periksa lagi</button>', 'err');
      $('#uj-ulang', w).onclick = periksa;
      return;
    }
    if (c.jumlahKonflik) out.push(alertHtml('<b>⚠️ ' + c.jumlahKonflik + ' hal perlu dilihat pada jadwal ini.</b> Ketuk pertemuannya di tabel untuk mengganti trainer, jam, atau ruang.' + daftarHtml(c.konflik.map(function (k) { return k.teks; }), c.jumlahKonflik - c.konflik.length), 'warn'));
    var info = [];
    if (c.jumlahHapus) info.push(['<b>' + c.jumlahHapus + ' pertemuan yang tidak ada di file akan dihapus</b> dari jadwal LMS.', c.hapus, c.jumlahHapus - c.hapus.length]);
    if (c.terkunci && c.terkunci.length) {
      info.push(['<b>' + c.terkunci.length + ' pertemuan pernah Anda ubah sendiri</b> dan isinya berbeda dengan file.<label class="check" style="margin:6px 0"><input type="checkbox" id="uj-timpa"' + (U.timpa ? ' checked' : '') + '><span>Ikuti isi file untuk pertemuan ini</span></label>', c.terkunci, 0]);
    } else if (U.timpa) info.push(['<label class="check"><input type="checkbox" id="uj-timpa" checked><span>Pertemuan yang pernah Anda ubah sendiri ikut disesuaikan dengan file</span></label>', [], 0]);
    if (c.tahan && c.tahan.length) info.push(['<b>' + c.tahan.length + ' pertemuan lain tetap ada</b> walau tidak ada di file, karena dibuat atau diubah admin, atau sudah berisi presensi.', c.tahan, 0]);
    if (c.batal) info.push(['<b>' + c.batal + ' pertemuan yang pernah dibatalkan</b> tetap dibatalkan.', [], 0]);
    if (c.lewat && c.depan) info.push(['<b>' + c.lewat + ' pertemuan sudah lewat</b>, jadi tidak ikut dikabarkan.', [], 0]);
    if (c.ganda) info.push(['<b>' + c.ganda + ' pertemuan ganda</b> (kelas, tanggal, dan jam mulainya sama) dilewati.', [], 0]);
    if (h.tebakSelesai) info.push(['<b>Jam selesai tidak tertulis</b> pada ' + h.tebakSelesai + ' pertemuan, jadi dihitung ' + (d.jam.length ? jdMenit(d.jam[0]) : 90) + ' menit.', [], 0]);
    if (h.bedaHari.length) info.push(['<b>Nama hari tidak cocok dengan tanggalnya</b>; yang dipakai tanggalnya.', h.bedaHari, 0]);
    if (h.abai.length) info.push(['<b>Tulisan di file yang tidak dipakai:</b>', h.abai, 0]);
    if (info.length) out.push('<div class="card"><div class="card-body catatan-unggah">' + info.map(function (x) { return '<div>' + x[0] + (x[1].length ? (x[1].length > 3 ? '<details><summary>Lihat ' + x[1].length + ' baris</summary>' + daftarHtml(x[1], x[2]) + '</details>' : daftarHtml(x[1], x[2])) : '') + '</div>'; }).join('') + '</div></div>');
    w.innerHTML = out.join('<div style="height:12px"></div>');
    if ($('#uj-timpa', w)) $('#uj-timpa', w).onchange = function () { U.timpa = this.checked; periksa(); };
  };

  /* Pemberitahuan */
  var pilihanKirimHtml = function (k) {
    return '<label class="check"><input type="checkbox" name="trainer"' + (k.trainer ? ' checked' : '') + '><span>Kirim juga jadwal mengajar ke trainer<br><span class="muted small">Setiap trainer hanya menerima jadwalnya sendiri.</span></span></label>' +
      (d.wa ? '<label class="check"><input type="checkbox" name="wa"' + (k.wa ? ' checked' : '') + '><span>💬 Teruskan ke grup WhatsApp kelas<br><span class="muted small">Hanya kelas yang sudah memiliki grup di menu WhatsApp.</span></span></label>' : '') +
      '<div class="row"><label class="field"><span>Waktu kirim</span><select class="input" name="kapan"><option value="">Sekarang</option><option value="nanti">Jadwalkan…</option></select></label>' +
      '<label class="field" data-waktu hidden><span>Kirim pada</span><input class="input" type="datetime-local" name="waktu"></label></div>' +
      '<label class="field"><span>Pesan tambahan (opsional)</span><input class="input" name="tambahan" maxlength="400" placeholder="mis. Bawa buku latihan pekan lalu"></label>';
  };
  var gambarKabar = function () {
    var w = $('#uj-kabar', isi);
    w.innerHTML = '<div class="card"><div class="card-head"><h2>🔔 Pemberitahuan otomatis</h2></div><div class="card-body"><form class="form" id="form-kabar">' +
      '<label class="check"><input type="checkbox" name="siswa" checked><span><b>Kirim jadwal ke siswa</b><br><span class="muted small">Setiap siswa menerima jadwal kelasnya sendiri, di aplikasi dan sebagai notifikasi HP.</span></span></label>' +
      '<div class="checklist" id="uj-pilih-kelas"></div>' + pilihanKirimHtml(U.kabar) + '</form><div id="uj-pratinjau"></div></div></div>';
    var f = $('#form-kabar', w);
    f.onsubmit = function (e) { e.preventDefault(); };
    f.onchange = function (e) {
      var k = U.kabar;
      if (e.target.name === 'kelas') { k.kelas[e.target.value] = e.target.checked; gambarAksi(); return; }
      k.siswa = f.siswa.checked;
      k.trainer = f.trainer.checked;
      k.wa = !!(f.wa && f.wa.checked);
      k.nanti = f.kapan.value === 'nanti';
      k.waktu = f.waktu.value;
      k.tambahan = f.tambahan.value.trim();
      $('[data-waktu]', f).hidden = !k.nanti;
      if (e.target.name === 'tambahan' || e.target.name === 'waktu' || e.target.name === 'kapan') periksa(); // isi pesannya ikut berubah
      segarKabar();
      gambarAksi();
    };
  };
  var segarKabar = function () {
    var w = $('#uj-kabar', isi);
    var daftar = (U.cek && !sudahLewat() && U.cek.kelas) || [];
    var p = $('#uj-pilih-kelas', w);
    p.hidden = !U.kabar.siswa || !daftar.length;
    p.innerHTML = daftar.map(function (x) {
      return '<label><input type="checkbox" name="kelas" value="' + esc(x.id) + '"' + (dikabari(x) ? ' checked' : '') + '><span class="grow"><b>' + esc(x.nama) + '</b> <span class="muted small">' + (x.siswa ? x.siswa + ' siswa' : 'belum ada siswa') + '</span></span>' + statusKelasHtml(x) + '</label>';
    }).join('');
    var t = $('#uj-pratinjau', w);
    if (!daftar.length) { t.innerHTML = ''; return; }
    var ada = daftar.filter(function (x) { return x.id === U.lihat; })[0] || daftar.filter(function (x) { return x.siswa && dikabari(x); })[0] || daftar.filter(dikabari)[0] || daftar[0];
    t.innerHTML = '<details class="contoh-pesan"' + (U.bukaPesan === false ? '' : ' open') + '><summary>Contoh pesan yang diterima siswa</summary><select class="input" aria-label="Kelas pada contoh pesan">' + opsiHtml(daftar, ada.id) + '</select>' +
      '<div class="pesan-notif"><b>🗓️ ' + esc(ada.judul) + '</b><div class="pre">' + esc(ada.pesan) + '</div></div></details>';
    $('select', t).onchange = function () { U.lihat = this.value; segarKabar(); };
    $('details', t).ontoggle = function () { U.bukaPesan = this.open; };
  };

  /* Tombol simpan */
  var gambarAksi = function () {
    var w = $('#uj-aksi', isi);
    var tahan = hambatan();
    var c = U.cek;
    var kirim = c && U.selesai ? c.kelas.filter(function (x) { return U.kabar.siswa && dikabari(x) && (x.jumlah || x.hapus); }) : [];
    var orang = {}; // siswa di dua kelas tetap satu orang
    kirim.forEach(function (x) { x.anggota.forEach(function (i) { orang[i] = true; }); });
    var siswa = Object.keys(orang).length;
    var ket = tahan ? tahan : U.galat ? 'Belum dapat diperiksa.' : !U.selesai ? 'Memeriksa jadwal…'
      : banyak(c.depan, 'pertemuan') + ' · ' + (kirim.length ? (siswa ? banyak(siswa, 'siswa') + ' dikabari' + (U.kabar.nanti && U.kabar.waktu ? ' ' + fmtTgl(U.kabar.waktu.slice(0, 10), { tanpaTahun: true }) + ' ' + U.kabar.waktu.slice(11) : '') : 'belum ada siswa di kelasnya') : 'siswa tidak dikabari');
    w.innerHTML = '<span class="grow">' + (!tahan && !U.galat && !U.selesai ? '<i class="spinner"></i>' : '') + esc(ket) + '</span><button type="button" class="btn out" id="uj-batal">Batal</button>' +
      '<button type="button" class="btn" id="uj-simpan"' + (tahan || U.galat || !U.selesai ? ' disabled' : '') + '>' + (kirim.length ? ikon('kirim') + 'Simpan & kirim' : 'Simpan jadwal') + '</button>';
    $('#uj-batal', w).onclick = function () { tanyaTinggalkan(function () { tampilAwal(); window.scrollTo(0, 0); }); };
    $('#uj-simpan', w).onclick = function () { simpan(this); };
  };
  var simpan = function (b) {
    if (U.kabar.nanti && !U.kabar.waktu) return toast('Isi waktu kirimnya, atau pilih "Sekarang".', 'err');
    var n = U.cek.jumlahKonflik;
    var lanjut = n ? konfirmasi('Masih ada <b>' + n + '</b> bentrok atau kekurangan ruang pada jadwal ini. Tetap simpan?', { judul: 'Tetap simpan?', ya: 'Tetap simpan' }) : Promise.resolve(true);
    return lanjut.then(function (ya) {
      if (!ya) return null;
      return sibuk(b, function () {
        return rpc('admin.unggahan.simpan', muatan(true)).then(function (r) {
          U = null;
          S.jaga = null;
          if (r.kabar) kirimKabarWa(r.kabar.waIds, 'Jadwal diteruskan ke grup WhatsApp.');
          return rpc('admin.unggahan').then(function (x) { d = x; }, function () { /* riwayatnya menyusul */ }).then(function () {
            tampilAwal(hasilHtml(r));
            window.scrollTo(0, 0);
            $('#uj-lihat', isi).onclick = function () { bukaJadwal(r); };
          });
        });
      });
    });
  };

  /* ---------- Langkah 3: hasil & riwayat ---------- */
  var kabarTeks = function (k) {
    if (!k || !k.kelas.length) return '';
    var orang = k.penerima ? banyak(k.penerima, 'siswa') + ' di ' + banyak(k.kelas.length, 'kelas') : banyak(k.kelas.length, 'kelas') + ' (belum ada siswa di dalamnya)';
    return k.terjadwal ? 'Pemberitahuan dijadwalkan ' + fmtWaktu(k.terjadwal) + ' untuk ' + orang + '.' : 'Pemberitahuan terkirim ke ' + orang + '.';
  };
  var hasilHtml = function (r) {
    var kosong = (r.kelas || []).filter(function (k) { return !k.siswa; }).map(function (k) { return k.nama; });
    var baris = r.sudah ? ['Jadwal ini sudah tersimpan sebelumnya, jadi tidak disimpan atau dikirim dua kali.'] : [
      banyak(r.jumlah, 'pertemuan') + ' untuk ' + banyak(r.kelas.length, 'kelas') + ': ' + [r.tambah ? r.tambah + ' baru' : '', r.ubah ? r.ubah + ' diubah' : '', r.tetap ? r.tetap + ' tetap' : '', r.hapus ? r.hapus + ' dihapus' : ''].filter(Boolean).join(', ') + '.',
      kabarTeks(r.kabar) || 'Siswa tidak dikabari.',
      r.kabar.trainer ? 'Jadwal mengajar terkirim ke ' + r.kabar.trainer + ' trainer.' : '',
      d.pengingat ? 'Setiap siswa juga diingatkan ' + labelMenit(d.pengingat) + ' sebelum pertemuannya dimulai.' : '',
      r.kelasBaru.length ? 'Kelas baru dibuat: ' + r.kelasBaru.join(', ') + '.' : '',
      r.kabar.tanpaGrup.length ? 'Tidak diteruskan ke WhatsApp karena belum ada grupnya: ' + r.kabar.tanpaGrup.join(', ') + '.' : '',
    ].filter(Boolean);
    return '<div class="card hasil-unggah"><div class="card-body"><h2>✅ Jadwal ' + esc(fmtRentang(r.dari, r.sampai)) + ' tersimpan</h2>' + daftarHtml(baris, 0) +
      (kosong.length ? alertHtml('<b>Belum ada siswa di kelas ' + esc(kosong.join(', ')) + '.</b> Masukkan siswanya lewat menu Pengguna; jadwalnya langsung terlihat di akun mereka.', 'warn') : '') +
      (r.jumlahKonflik ? alertHtml('<b>' + r.jumlahKonflik + ' hal masih perlu ditangani:</b>' + daftarHtml(r.konflik.slice(0, 5).map(function (k) { return k.teks; }), r.jumlahKonflik - Math.min(5, r.konflik.length)), 'warn') : '') +
      '<div class="actions"><button type="button" class="btn" id="uj-lihat">' + ikon('cal') + 'Lihat jadwal</button></div></div></div>';
  };
  var fmtRentang = function (a, b) { return a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) + '–' + fmtTgl(b, { tanpaHari: true }) : fmtTgl(a, { tanpaHari: true, tanpaTahun: a.slice(0, 4) === b.slice(0, 4) }) + ' – ' + fmtTgl(b, { tanpaHari: true }); };
  var bukaJadwal = function (u) {
    var kini = seninDari(hariIniLokal());
    go('jadwal', { minggu: u.dari < kini && u.sampai >= kini ? kini : u.dari });
  };
  var riwayatHtml = function () {
    if (!d.riwayat.length) return '';
    return '<div class="card"><div class="card-head"><h2>Jadwal yang sudah diunggah</h2></div><ul class="list">' + d.riwayat.map(function (u, i) {
      var k = u.kabar;
      return '<li class="baris-unggahan"><div class="grow"><b>' + esc(fmtRentang(u.dari, u.sampai)) + '</b> <span class="muted">· ' + u.jumlah + ' pertemuan</span>' +
        '<div class="small">' + (u.kelas.length ? esc(u.kelas.join(', ')) : '<span class="muted">Sudah digantikan unggahan yang lebih baru</span>') + '</div>' +
        '<div class="pill-list">' + (!k ? '<span class="badge">Siswa tidak dikabari</span>' : k.terjadwal ? '<span class="badge b-warn">Dikirim ' + esc(fmtWaktu(k.tampil)) + '</span>' : '<span class="badge b-info">Dilihat ' + k.dibaca + ' dari ' + k.penerima + ' siswa</span>') + '</div>' +
        '<div class="muted small nama-berkas">' + esc(u.namaFile || 'File jadwal') + ' · ' + esc(fmtWaktu(u.dibuat)) + (u.oleh ? ' · ' + esc(u.oleh) : '') + '</div></div>' +
        '<div class="actions">' + (u.sisa && u.kelas.length ? '<button type="button" class="btn sm out" data-lihat="' + i + '">Lihat</button><button type="button" class="btn sm out" data-kirim="' + i + '">Kirim ulang</button>' : '') +
        '<button type="button" class="btn sm ghost teks-bahaya" data-hapus="' + i + '">Hapus</button></div></li>';
    }).join('') + '</ul></div>';
  };
  var pasangRiwayat = function () {
    var tiap = function (nama, fn) { $all('[data-' + nama + ']', isi).forEach(function (b) { b.onclick = function () { fn(d.riwayat[+b.dataset[nama]]); }; }); };
    tiap('lihat', bukaJadwal);
    tiap('kirim', kirimUlang);
    tiap('hapus', hapusUnggahan);
  };
  var kirimUlang = function (u) {
    modal({
      judul: 'Kirim ulang jadwal',
      isi: '<p style="margin-bottom:12px">Siswa ' + esc(u.kelas.join(', ')) + ' menerima lagi jadwal <b>' + esc(fmtRentang(u.dari, u.sampai)) + '</b> sesuai isinya saat ini.</p><form class="form" id="form-ulang">' + pilihanKirimHtml({}) + '</form>',
      tombol: [{ teks: 'Batal', kelas: 'out' }, {
        teks: 'Kirim',
        aksi: function (m) {
          var b = bacaForm($('#form-ulang', m.el));
          if (b.kapan === 'nanti' && !b.waktu) { toast('Isi waktu kirimnya, atau pilih "Sekarang".', 'err'); return false; }
          return rpc('admin.unggahan.kirim', { id: u.id, kabar: { trainer: b.trainer, wa: !!b.wa, waktu: b.kapan === 'nanti' ? b.waktu : '', tambahan: b.tambahan } }).then(function (r) {
            toast(kabarTeks(r) || 'Terkirim.', 'ok');
            kirimKabarWa(r.waIds, 'Jadwal diteruskan ke grup WhatsApp.');
            renderView();
          });
        },
      }],
    });
    var f = $('#form-ulang');
    f.kapan.onchange = function () { $('[data-waktu]', f).hidden = this.value !== 'nanti'; };
    f.onsubmit = function (e) { e.preventDefault(); };
  };
  var hapusUnggahan = function (u) {
    var kabari = u.kabar && !u.kabar.terjadwal && u.sisa && u.kelas.length;
    modal({
      judul: 'Hapus unggahan jadwal',
      isi: '<p>' + (u.sisa ? '<b>' + u.sisa + ' pertemuan mendatang</b> dari unggahan ' + esc(fmtRentang(u.dari, u.sampai)) + ' dihapus dan pemberitahuannya ditarik. Pertemuan yang sudah lewat atau sudah berisi presensi tetap ada. Kelasnya kembali mengikuti pola mingguan.'
        : 'Catatan unggahan ' + esc(fmtRentang(u.dari, u.sampai)) + ' dihapus. Pertemuan yang sudah lewat tetap ada.') + '</p>' +
        (kabari ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="uj-kabari" checked><span>🔔 Beri tahu siswa bahwa jadwal ini ditarik</span></label>' : ''),
      tombol: [{ teks: 'Batal', kelas: 'out' }, {
        teks: 'Hapus', kelas: 'danger',
        aksi: function (m) {
          return rpc('admin.unggahan.hapus', { id: u.id, kabari: !!(kabari && $('#uj-kabari', m.el).checked) }).then(function (r) {
            toast('Unggahan dihapus' + (r.pertemuan ? ': ' + r.pertemuan + ' pertemuan' : '') + '.' + ringkasSinkron(r.sinkron), 'ok');
            renderView();
          });
        },
      }],
    });
  };

  tampilAwal();
}
