/* ==========================================================================
 * TAMPILAN UNGGAH JADWAL (admin)
 * Pilih file jadwal → periksa → simpan. Satu file Excel cukup untuk semua kelas: jadwalnya, siswanya, dan ruang yang
 * dipakai bergiliran. Ekspor aSc TimeTables juga dapat dibaca. Siswa tiap kelas otomatis menerima jadwal kelasnya.
 *
 * File dibaca di peramban ini (FileJadwal.js → BacaSiswa.js → BacaJadwal.js). Pembagian ruang, bentrok, perbandingan dengan
 * jadwal yang sudah ada, dan isi pemberitahuannya dihitung server (src/20_JadwalUnggah.js) dan diperlihatkan sebelum disimpan.
 * ========================================================================== */
var UNGGAH_MINIMAL = '1.17.0'; // versi server yang mengenal siswa dan ruang di file jadwal
var UNGGAH_PEKAN = 4; // masa bawaan jadwal mingguan yang filenya tidak menyebut tanggal
var UNGGAH_PEKAN_MAKS = 26;

VIEWS['ADMIN:unggah-jadwal'] = {
  baca: function () { return serverSebelum(UNGGAH_MINIMAL) ? [] : [['admin.unggahan']]; },
  penyunting: true,
  render: function (el) {
    var kepala = pageHead('Unggah Jadwal', 'Satu file Excel untuk jadwal semua kelas beserta siswanya. LMS membagi ruangnya bergiliran, lalu setiap siswa otomatis menerima jadwal kelasnya.');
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
/**
 * Semua nama di file beserta padanannya di LMS → {kelas, trainer, ruang: [{kunci, teks, id, nama, pasti, jumlah: pertemuan, siswa: jumlah siswa,
 * peran: 'utama' | 'cadangan' bila ruang itu disebut pada baris Ruang prioritas / Ruang cadangan}]}.
 */
function namaDiFile(hasil, namaLain) {
  var out = { kelas: [], trainer: [], ruang: [] };
  var ada = {};
  var catat = function (j, x) {
    if (!x || (j !== 'kelas' && !x.teks)) return {};
    var k = polosJd(x.teks);
    var n = ada[j + '|' + k];
    if (!n) {
      n = ada[j + '|' + k] = { kunci: k, teks: x.teks, id: x.id || '', nama: x.nama || x.teks, pasti: j === 'kelas' ? !!x.id : !!(x.id && x.pasti), jumlah: 0, siswa: 0, peran: '' };
      // Pernah dipilih admin: trainer ini memang tidak punya akun.
      if (j === 'trainer' && namaLain.trainer[k] === '-') { n.id = '-'; n.pasti = true; }
      out[j].push(n);
    }
    return n;
  };
  hasil.sesi.forEach(function (s) { Object.keys(out).forEach(function (j) { catat(j, s[j]).jumlah++; }); });
  hasil.siswa.forEach(function (x) { catat('kelas', x.kelas).siswa++; });
  Object.keys(hasil.ruang || {}).forEach(function (peran) { hasil.ruang[peran].forEach(function (x) { catat('ruang', x).peran = peran; }); });
  Object.keys(out).forEach(function (j) { out[j].sort(function (a, b) { return a.teks.localeCompare(b.teks); }); });
  return out;
}
/** Nama kelas tidak tertulis, atau masih "Nama Kelas 1" dari contoh Excel. */
function kelasTanpaNama(n) { return /^(?:nama kelas(?: \d+)?)?$/.test(n.kunci); }
/**
 * Padanan yang berlaku: pilihan admin, atau bawaannya. kelas: id | 'baru' | 'baru:<kunci kelas baru lain di file ini>' | 'lewati' | '' (belum
 * dipilih); trainer: id | '-'; ruang: id | 'baru' | '' (dipilihkan LMS).
 */
function pilihanNama(U, j, n) {
  var p = U.pilih[j][n.kunci];
  if (p !== undefined) return p;
  return n.id || (j === 'kelas' ? (kelasTanpaNama(n) ? '' : 'baru') : j === 'trainer' ? '-' : n.peran ? 'baru' : '');
}
/** Padanan sebagai id: yang akan dibuat ditulis 'baru:<kunci>', sama dengan yang dikirim ke server. */
function idPilihan(U, j, n) {
  var p = pilihanNama(U, j, n);
  if (p === 'baru') return 'baru:' + n.kunci;
  var sama = /^baru:/.test(p) ? U.nama[j].filter(function (x) { return 'baru:' + x.kunci === p; })[0] : null;
  return sama ? idPilihan(U, j, sama) : p;
}
/** Id untuk sebuah nama di file: jenis 'kelas' | 'trainer' | 'ruang', x = {teks}. */
function idNamaUnggah(U) {
  var padanan = {};
  Object.keys(U.nama).forEach(function (j) { U.nama[j].forEach(function (n) { padanan[j + '|' + n.kunci] = idPilihan(U, j, n); }); });
  return function (j, x) { return padanan[j + '|' + polosJd(x.teks)]; };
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
  var pilih = idNamaUnggah(U);
  var out = [];
  jadwalkanJd(U.hasil, U.atur).forEach(function (s) {
    var kelas = pilih('kelas', s.kelas);
    if (kelas === 'lewati') return;
    var geser = Math.round((jdMs(s.tanggal) - jdMs(awal)) / 86400000);
    var kunci = s.no + '/' + geser;
    if (U.ubah[kunci] === null) return; // dihapus admin
    var trainer = s.trainer && s.trainer.teks ? pilih('trainer', s.trainer) : '';
    var x = {
      kunci: kunci, geser: geser, kelasId: kelas, mulai: s.mulai, selesai: s.selesai,
      trainerId: trainer === '-' ? '' : trainer, namaTrainer: trainer === '-' ? s.trainer.teks.replace(/\n/g, ' ') : '',
      mapel: s.mapel ? (s.mapel.id ? s.mapel.nama : s.mapel.teks) : '', ruangId: s.ruang && s.ruang.teks ? pilih('ruang', s.ruang) : '', catatan: s.catatan || '', dobel: !!s.dobel,
    };
    out.push(U.ubah[kunci] ? Object.assign(x, U.ubah[kunci], { dobel: false }) : x);
  });
  out = out.concat(U.tambah.map(function (x) { return Object.assign({}, x); }));
  out.forEach(function (x) { x.tanggal = jdTambah(awal, x.geser); });
  return out.sort(function (a, b) { var x = a.tanggal + a.mulai; var y = b.tanggal + b.mulai; return x < y ? -1 : x > y ? 1 : 0; });
}
/** Daftar siswa di file dipasangkan dengan akun LMS → hasil cocokkanSiswaJd(). d = isi admin.unggahan. */
function siswaUnggah(U, d) {
  var pilih = idNamaUnggah(U);
  return cocokkanSiswaJd({
    siswa: U.hasil.siswa.map(function (x) { return { nama: x.nama, kelas: pilih('kelas', x.kelas), username: x.username, sandi: x.sandi }; }).filter(function (x) { return x.kelas && x.kelas !== 'lewati'; }),
    akun: d.siswa, alias: d.namaLain.siswa, pilih: U.pilih.siswa,
  });
}
/** Penulisan nama yang diputuskan admin, agar file berikutnya langsung dikenali: {kelas: {teks: id}, trainer, ruang, siswa: {'idKelas|teks': id akun}}. */
function ingatNamaUnggah(U) {
  var out = { kelas: {}, trainer: {}, ruang: {}, siswa: {} };
  Object.keys(U.nama).forEach(function (j) {
    U.nama[j].forEach(function (n) {
      var p = pilihanNama(U, j, n);
      if (!n.kunci || !p || p === 'lewati' || p === 'baru' || (n.pasti && p === n.id)) return;
      if (p === '-' && U.pilih[j][n.kunci] === undefined) return; // belum diputuskan admin: mungkin akunnya menyusul
      out[j][n.kunci] = idPilihan(U, j, n);
    });
  });
  U.siswa.orang.forEach(function (o) {
    if (o.akun) o.baris.forEach(function (b) { if (b.ragu) out.siswa[b.kelas + '|' + polosJd(b.nama)] = o.akun.id; });
  });
  return out;
}
/** Letak sel yang rumusnya gagal atau isinya tidak terbaca → pesan untuk admin. */
function pesanRusakJd(rusak) {
  var letak = rusak.map(function (x) { return x.replace(' (#BELUM DIHITUNG)', ''); });
  var sel = letak.slice(0, 5).join(', ') + (letak.length > 5 ? ', dan ' + (letak.length - 5) + ' sel lain' : '');
  return /BELUM DIHITUNG/.test(rusak[0]) ? 'Hasil rumus di sel ' + sel + ' belum tersimpan di file. Buka file itu di Excel, simpan sekali lagi, lalu unggah.'
    : 'Isi sel ' + sel + ' tidak terbaca karena rumusnya gagal. Perbaiki di Excel, simpan, lalu unggah lagi.';
}

/* ---------------------------------------------------------------- Halaman */
function halamanUnggah(el, kepala, d) {
  el.innerHTML = kepala + '<div id="uj"></div>';
  var isi = $('#uj', el);
  var U = null; // file yang sedang diperiksa
  var namaTrainer = {};
  d.trainer.forEach(function (t) { namaTrainer[t.id] = t.nama; });
  var banyak = function (n, kata) { return n + ' ' + kata; };
  /** Kelas atau ruang yang akan dibuat bersama jadwal ini → [{id: 'baru:…', nama}]. */
  var yangBaru = function (j) {
    return U.nama[j].filter(function (n) { return pilihanNama(U, j, n) === 'baru'; }).map(function (n) { return { id: 'baru:' + n.kunci, nama: n.teks.replace(/\n/g, ' ') }; });
  };
  /** Nama menurut id, termasuk yang baru akan dibuat. */
  var namaMenurutId = function (j) {
    var out = {};
    d[j].concat(yangBaru(j)).forEach(function (x) { out[x.id] = x.nama; });
    return out;
  };
  var daftarHtml = function (list, lebih) { return '<ul class="daftar-bantu">' + list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + (lebih > 0 ? '<li>… dan ' + lebih + ' lainnya</li>' : '') + '</ul>'; };

  /* ---------- Langkah 1: pilih file ---------- */
  var tampilAwal = function (atas) {
    U = null;
    S.jaga = null;
    isi.innerHTML = (atas || '') + akunBaruHtml() + '<div class="card" id="uj-zona"><div class="card-body"><div class="zona-impor"><div class="zona-ikon">🗓️</div><h2>Pilih file jadwal</h2>' +
      '<p class="muted">Satu file Excel untuk semua kelas: hari, tanggal, waktu, trainer, dan nama siswanya. Ekspor aSc TimeTables, cetakan PDF, dan CSV juga bisa. Boleh beberapa file sekaligus.</p>' +
      '<div class="actions"><label class="btn file-btn">' + ikon('unggah') + 'Pilih file<input type="file" multiple id="uj-file" accept="' + TERIMA_JADWAL + '"></label>' +
      '<button type="button" class="btn out" id="uj-contoh">' + ikon('sheet') + 'Unduh Excel untuk diisi</button></div>' +
      '<p class="muted small">' + (window.NuraHP ? 'Excel yang diunduh lewat aplikasi Android masih kosong. Buka LMS di Chrome untuk mendapatkan yang sudah berisi kelas, trainer, dan siswa Anda.' : 'Kelas, trainer, dan siswa yang sudah terdaftar di LMS otomatis tertulis di dalamnya.') + '</p></div><div id="uj-galat"></div>' +
      '<details class="cara-manual"><summary>Cara mengisi Excel-nya</summary><ol class="langkah-server">' +
      '<li>Lembar <b>Jadwal</b>: ubah tanggal mulainya, lalu pilih atau ketik nama trainer di bawah kelasnya, pada baris hari, tanggal, dan waktunya. Sel kosong berarti tidak ada kelas.</li>' +
      '<li>Lembar <b>Siswa</b>: tulis nama siswa di bawah kelasnya. Yang belum punya akun dibuatkan LMS, yang pindah kelas dipindahkan. Boleh dikosongkan bila siswanya tidak berubah.</li>' +
      '<li><b>Ruang</b> tidak perlu ditulis per pertemuan. LMS menggilir ruang prioritas secara merata; ruang cadangan hanya dipakai bila semua ruang prioritas terisi pada jam yang sama.</li>' +
      '<li>Simpan, lalu unggah ke sini. Semuanya diperlihatkan dulu sebelum disimpan dan dikirim ke siswa.</li></ol></details>' +
      '<details class="cara-manual"><summary>Memakai file dari aSc TimeTables</summary><ol class="langkah-server">' +
      '<li><b>Excel</b>: buka jadwal Anda di <b>Online timetables</b> (aSc), pilih jadwalnya, lalu <b>Export → XLS</b> dan unduh. File itu langsung diunggah ke sini, tidak perlu dibuka atau disimpan ulang di Excel. <a href="https://help.asctimetables.com/text.php?id=985" target="_blank" rel="noopener">Petunjuk resmi aSc</a></li>' +
      '<li><b>PDF</b>: cetak jadwal kelas seperti biasa dengan printer PDF, lalu unggah file PDF-nya.</li></ol></details></div></div>' + riwayatHtml();
    $('#uj-file', isi).onchange = function () { bacaFile(this.files); };
    $('#uj-contoh', isi).onclick = function () { var b = this; sibuk(b, unduhContoh); };
    pasangSeretFile($('#uj-zona', isi), bacaFile);
    pasangAkunBaru();
    pasangRiwayat();
  };
  var unduhContoh = function () {
    if (unduhDariSitus('contoh-jadwal.xlsx')) return null;
    return muatBagian('soal').then(function () {
      var senin = seninDari(d.hariIni);
      var ruang = function (cadangan) { return d.ruang.filter(function (r) { return !!r.cadangan === cadangan; }).map(function (r) { return r.nama; }); };
      var kelas = d.kelas.slice(0, 60).map(function (k) {
        return { nama: k.nama, siswa: d.siswa.filter(function (x) { return x.aktif && x.kelas.indexOf(k.id) >= 0; }).map(function (x) { return x.nama; }).sort(function (a, b) { return a.localeCompare(b); }) };
      });
      unduhBerkas(new File([xlsxJadwal({
        lembaga: d.lembaga, kelas: kelas.length ? kelas : [1, 2, 3, 4, 5, 6].map(function (n) { return { nama: 'Nama Kelas ' + n }; }),
        trainer: d.trainer.filter(function (t) { return t.peran !== 'ADMIN'; }).map(function (t) { return { nama: t.nama }; }),
        ruang: d.ruang.length ? { utama: ruang(false), cadangan: ruang(true) } : { utama: ['Ruang 1', 'Ruang 4', 'Teras Cafe'], cadangan: ['Ruang 2'] },
        mulai: d.hariIni === senin ? senin : tambahHari(senin, 7), hari: 14, jam: d.jam.map(function (j) { return j.mulai + ' - ' + j.selesai; }),
      })], 'Jadwal semua kelas.xlsx', { type: MIME_XLSX }));
      toast(d.kelas.length ? 'Excel diunduh: ' + kelas.length + ' kelas dan ' + jumlahExcel(kelas.map(function (k) { return k.siswa.length; })) + ' siswa sudah tertulis.' : 'Excel diunduh. Ganti "Nama Kelas 1" dan seterusnya dengan nama kelas Anda.', 'ok');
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
      var hasil = uraiBerkasJadwal(lembar, {
        kelas: d.kelas, trainer: d.trainer, ruang: d.ruang, mapel: d.mapel.map(function (m) { return { id: m, nama: m }; }), alias: d.namaLain, lembaga: d.lembaga, hariIni: d.hariIni,
        durasi: d.jam.length ? jdMenit(d.jam[0]) : 90,
      });
      if (hasil.rusak.length) throw new Error(pesanRusakJd(hasil.rusak));
      if (!hasil.sesi.length) {
        throw new Error('Tidak ada jadwal yang dikenali di file ini. Isi hari atau tanggal, waktu, dan nama trainer di bawah kelasnya, seperti pada Excel yang diunduh dari halaman ini.' +
          (hasil.siswa.length ? ' Yang sudah terbaca: ' + hasil.siswa.length + ' nama siswa.' : ''));
      }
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
      pilih: { kelas: {}, trainer: {}, ruang: {}, siswa: {} }, siswa: { orang: [], hilang: [] }, keluarkan: false, ruangUlang: false, ubah: {}, tambah: [], nTambah: 0, timpa: false,
      kabar: { siswa: true, trainer: false, wa: false, nanti: false, waktu: '', tambahan: '', kelas: {} },
      sesi: [], cek: null, cekSesi: {}, galat: null, ke: 0, tunda: 0, kunci: '',
    };
    S.jaga = function () { return !!U; };
    S.jagaPesan = { judul: 'Jadwal belum disimpan', pesan: 'File jadwal sudah dibaca tetapi belum disimpan. Tinggalkan halaman ini?' };
    isi.innerHTML = '<div class="stack">' + ['berkas', 'nama', 'siswa', 'dampak', 'ruang', 'kelas', 'kabar'].map(function (n) { return '<div id="uj-' + n + '"></div>'; }).join('') + '</div><div class="aksi-lengket" id="uj-aksi"></div>';
    gambarBerkas();
    gambarNama();
    gambarSiswa();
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
    if (U.nama.kelas.some(function (n) { return !idPilihan(U, 'kelas', n); })) return 'Pilih kelasnya dulu.';
    if (!U.sesi.length) return 'Tidak ada pertemuan yang akan disimpan.';
    if (sudahLewat()) return 'Pilih pekan pertama yang benar dulu.';
    return '';
  };
  var sudahLewat = function () {
    var hari = hariIniLokal();
    return U.sesi.length > 0 && (U.sesi.every(function (s) { return s.tanggal < hari; }) || !!(U.cek && !U.cek.depan));
  };
  /** Ruang prioritas & cadangan yang tertulis di file; tidak tertulis → undefined, jadi server memakai semua ruang aktif di LMS. */
  var ruangDiFile = function () {
    if (!U.hasil.ruang) return undefined;
    var id = idNamaUnggah(U);
    var out = {};
    Object.keys(U.hasil.ruang).forEach(function (peran) { out[peran] = U.hasil.ruang[peran].map(function (x) { return id('ruang', x); }).filter(Boolean); });
    return out;
  };
  var muatanSiswa = function () {
    return U.siswa.orang.map(function (o) {
      return o.akun ? { id: o.akun.id, kelas: o.kelas, lepas: o.lepas } : { nama: o.nama, username: o.username, sandi: o.sandi, kelas: o.kelas };
    }).concat(U.keluarkan ? U.siswa.hilang.map(function (x) { return { id: x.akun.id, kelas: [], lepas: x.kelas }; }) : []);
  };
  var muatan = function (denganKabar) {
    var k = U.kabar;
    return {
      namaFile: U.namaFile, kunciKirim: U.kunci, timpa: U.timpa, kelasBaru: yangBaru('kelas'), namaLain: ingatNamaUnggah(U), siswa: muatanSiswa(), ruang: ruangDiFile(), ruangBaru: yangBaru('ruang'), ruangUlang: U.ruangUlang,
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
  var gambarSetelahPeriksa = function () { gambarRingkas(); gambarDampak(); gambarRuang(); segarKabar(); gambarAksi(); };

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
    $('#uj-ringkas', isi).textContent = banyak(Object.keys(kelas).length, 'kelas') + ' · ' + banyak(U.sesi.length, 'pertemuan') + (U.siswa.orang.length ? ' · ' + banyak(U.siswa.orang.length, 'siswa') : '') + (akhir ? ' · ' + fmtTgl(U.sesi[0].tanggal) + ' – ' + fmtTgl(akhir) : '');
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
    var terbuka = !!$('details[open]', w);
    var perlu = [];
    var kenal = [];
    Object.keys(JENIS_NAMA).forEach(function (j) { U.nama[j].forEach(function (n) { (n.pasti ? kenal : perlu).push([j, n]); }); });
    var buat = function (jenis, teks, p) { return '<option value="baru"' + (p === 'baru' ? ' selected' : '') + '>➕ Buat ' + jenis + ' baru “' + esc(teks) + '”</option>'; };
    var baris = function (x) {
      var j = x[0];
      var n = x[1];
      var p = pilihanNama(U, j, n);
      var teks = n.teks.replace(/\n/g, ' ');
      var opsi;
      if (j === 'kelas') {
        // Kelas baru lain di file ini juga dapat dipilih: satu kelas yang ditulis dengan dua cara.
        var lain = yangBaru('kelas').filter(function (k) { return k.id !== 'baru:' + n.kunci; }).map(function (k) { return { id: k.id, nama: k.nama + ' (kelas baru di file ini)' }; });
        opsi = (kelasTanpaNama(n) ? '<option value="">— pilih kelas —</option>' : buat('kelas', teks, p)) + opsiHtml(d.kelas.concat(lain), p) + '<option value="lewati"' + (p === 'lewati' ? ' selected' : '') + '>Lewati, tidak disimpan</option>';
      } else if (j === 'trainer') opsi = '<option value="-">Belum punya akun, tulis namanya saja</option>' + opsiHtml(d.trainer, p);
      else opsi = buat('ruang', teks, p) + '<option value=""' + (p ? '' : ' selected') + '>' + (n.jumlah ? 'Pilih otomatis (ruang kosong)' : 'Lewati, tidak dipakai') + '</option>' + opsiHtml(d.ruang, p);
      var ket = [n.peran ? 'ruang ' + (n.peran === 'utama' ? 'prioritas' : 'cadangan') : '', n.jumlah ? banyak(n.jumlah, 'pertemuan') : '', n.siswa ? banyak(n.siswa, 'siswa') : '',
        n.pasti ? '' : n.id ? 'mirip, mohon dipastikan' : j === 'kelas' && kelasTanpaNama(n) ? 'nama kelas belum ditulis' : 'belum ada di LMS'];
      return '<label class="pasang-nama"><span><b>' + esc(teks || 'Tanpa nama kelas') + '</b><small class="muted">' + [JENIS_NAMA[j]].concat(ket).filter(Boolean).join(' · ') + '</small></span>' +
        '<select class="input" data-jenis="' + j + '" data-kunci="' + esc(n.kunci) + '" aria-label="Padanan ' + esc(teks) + ' di LMS">' + opsi + '</select></label>';
    };
    w.innerHTML = '<div class="card"><div class="card-body">' +
      (perlu.length ? '<h2>Pastikan nama berikut</h2><p class="muted small">Nama yang tertulis di file, dan padanannya di LMS. Pilihan ini diingat untuk file berikutnya.</p>' + perlu.map(baris).join('') : '') +
      (kenal.length ? '<details class="nama-kenal"' + (terbuka ? ' open' : '') + '><summary>' + (perlu.length ? 'Nama lain yang sudah dikenali' : '✅ Semua nama di file dikenali') + ' (' + kenal.length + ')</summary>' + kenal.map(baris).join('') + '</details>' : '') + '</div></div>';
    $all('select[data-jenis]', w).forEach(function (s) {
      s.onchange = function () {
        U.pilih[s.dataset.jenis][s.dataset.kunci] = s.value;
        if (s.dataset.jenis === 'kelas') { gambarNama(); gambarSiswa(); }
        berubah();
      };
    });
  };

  /* Siswa di file ↔ akun di LMS */
  var gambarSiswa = function () {
    var w = $('#uj-siswa', isi);
    var terbuka = !!$('details.nama-kenal[open]', w);
    var h = U.hasil;
    U.siswa = siswaUnggah(U, d);
    var orang = U.siswa.orang;
    if (!orang.length && !h.tanpaKelas.length) { w.innerHTML = ''; return; }
    var nama = namaMenurutId('kelas');
    var sebut = function (ids) { return ids.map(function (id) { return nama[id]; }).filter(Boolean).join(', '); };
    var hitung = function (fn) { return orang.filter(fn).length; };
    var baru = hitung(function (o) { return !o.akun; });
    var pindah = hitung(function (o) { return o.akun && o.lepas.length; });
    var masuk = hitung(function (o) { return o.akun && o.masuk.length && !o.lepas.length; });
    var tanda = function (n, teks, kelas) { return n ? '<span class="badge ' + (kelas || '') + '">' + n + ' ' + teks + '</span>' : ''; };
    var pilihan = function (o, i, ket, atribut, opsi) {
      var tulis = o.baris.map(function (b) { return b.nama; }).filter(function (x, n, a) { return a.indexOf(x) === n; }).join(' / ');
      return '<label class="pasang-nama"><span><b>' + esc(tulis) + '</b><small class="muted">' + esc(ket) + '</small></span><select class="input" ' + atribut + '="' + i + '" aria-label="Akun untuk ' + esc(tulis) + '">' + opsi + '</select></label>';
    };
    var perlu = [];
    orang.forEach(function (o, i) {
      if (o.ragu) {
        var akun = (o.akun && o.calon.indexOf(o.akun) < 0 ? [o.akun] : []).concat(o.calon).map(function (a) {
          return { id: a.id, nama: a.nama + ' (' + a.username + ')' + (a.kelas.length ? ' · ' + sebut(a.kelas) : ' · tanpa kelas') + (a.aktif ? '' : ' · nonaktif') };
        });
        perlu.push(pilihan(o, i, sebut(o.kelas), 'data-siswa', '<option value="baru">➕ Buat akun baru</option>' + opsiHtml(akun, o.akun ? o.akun.id : '')));
      }
      if (o.dua) {
        var dua = !!U.pilih.siswa['dua|' + o.kunci];
        var senama = orang.filter(function (x) { return !x.akun && polosJd(x.nama) === polosJd(o.nama); });
        perlu.push(pilihan(o, i, 'tertulis di ' + sebut(senama.reduce(function (a, x) { return a.concat(x.kelas); }, [])), 'data-dua', '<option value="">Satu siswa yang ikut kelas-kelas itu</option><option value="1"' + (dua ? ' selected' : '') + '>Siswa berbeda yang namanya sama</option>'));
      }
    });
    var perKelas = {};
    orang.forEach(function (o) { o.kelas.forEach(function (k) { (perKelas[k] = perKelas[k] || []).push(o); }); });
    var tanpaJadwal = Object.keys(perKelas).filter(function (k) { return !U.nama.kelas.some(function (n) { return n.jumlah && idPilihan(U, 'kelas', n) === k; }); });
    var nonaktif = orang.filter(function (o) { return o.akun && !o.akun.aktif; });
    var hilang = U.siswa.hilang;
    var info = [];
    if (h.tanpaKelas.length) info.push('<b>' + h.tanpaKelas.length + ' nama tidak disimpan karena kelasnya tidak tertulis:</b> ' + esc(h.tanpaKelas.slice(0, 20).join(', ')) + (h.tanpaKelas.length > 20 ? ', …' : '') + '.');
    if (tanpaJadwal.length) info.push('<b>Tidak ada jadwal untuk kelas ' + esc(sebut(tanpaJadwal)) + '</b> di file ini. Siswanya tetap dimasukkan ke kelas itu.');
    if (nonaktif.length) info.push('<b>' + nonaktif.length + ' akun nonaktif diaktifkan lagi</b> karena tertulis di file: ' + esc(nonaktif.map(function (o) { return o.akun.nama; }).join(', ')) + '.');
    if (hilang.length) {
      info.push('<b>' + hilang.length + ' siswa LMS tidak tercantum lagi di kelasnya:</b> ' + esc(hilang.slice(0, 20).map(function (x) { return x.akun.nama + ' (' + sebut(x.kelas) + ')'; }).join(', ')) + (hilang.length > 20 ? ', …' : '') + '.' +
        '<label class="check" style="margin-top:6px"><input type="checkbox" id="uj-keluarkan"' + (U.keluarkan ? ' checked' : '') + '><span>Keluarkan dari kelas itu. Akunnya tetap ada.</span></label>');
    }
    w.innerHTML = '<div class="card"><div class="card-head"><h2>👥 Siswa</h2><div class="pill-list">' + tanda(baru, 'akun baru', 'b-accent') + tanda(pindah, 'pindah kelas', 'b-info') + tanda(masuk, 'masuk kelas', 'b-info') + tanda(orang.length - baru - pindah - masuk, 'sudah di kelasnya') + '</div></div><div class="card-body">' +
      (perlu.length ? '<p><b>Pastikan siswa berikut.</b> <span class="muted">Namanya mirip atau sama dengan siswa lain.</span></p>' + perlu.join('') : '') +
      (baru ? '<p class="muted small">Akun baru dibuat saat jadwal disimpan. Username dan kata sandi awalnya ditampilkan sesudah itu untuk Anda bagikan.</p>' : '') +
      (info.length ? '<div class="catatan-unggah">' + info.map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>' : '') +
      (orang.length ? '<details class="nama-kenal"' + (terbuka ? ' open' : '') + '><summary>Lihat semua siswa di file (' + orang.length + ')</summary>' + Object.keys(perKelas).sort(function (a, b) { return nama[a].localeCompare(nama[b]); }).map(function (k) {
        var semuaBaru = perKelas[k].every(function (o) { return !o.akun; });
        return '<p class="siswa-kelas"><b>' + esc(nama[k]) + '</b> <span class="muted">· ' + banyak(perKelas[k].length, 'siswa') + (semuaBaru ? ', semuanya akun baru' : '') + '</span><br>' + perKelas[k].map(function (o) {
          var ket = !o.akun ? (semuaBaru ? '' : 'akun baru') : o.masuk.indexOf(k) < 0 ? '' : o.lepas.length ? 'pindah dari ' + sebut(o.lepas) : 'baru masuk';
          return '<span class="nama-siswa">' + esc(o.akun ? o.akun.nama : o.nama) + (ket ? ' <em>' + esc(ket) + '</em>' : '') + '</span>';
        }).join('') + '</p>';
      }).join('') + '</details>' : '') + '</div></div>';
    $all('[data-siswa]', w).forEach(function (x) {
      x.onchange = function () { orang[+x.dataset.siswa].baris.forEach(function (b) { if (b.ragu) U.pilih.siswa[b.kunci] = x.value; }); gambarSiswa(); berubah(); };
    });
    $all('[data-dua]', w).forEach(function (x) {
      x.onchange = function () { U.pilih.siswa['dua|' + orang[+x.dataset.dua].kunci] = !!x.value; gambarSiswa(); berubah(); };
    });
    if ($('#uj-keluarkan', w)) $('#uj-keluarkan', w).onchange = function () { U.keluarkan = this.checked; periksa(); };
  };

  /* Ruang yang dibagikan server: satu baris untuk tiap malam, satu kolom untuk tiap ruang */
  var gambarRuang = function () {
    var w = $('#uj-ruang', isi);
    var terbuka = !!$('details[open]', w);
    var c = U.cek;
    if (c && !U.galat && !U.selesai && !sudahLewat()) return; // sedang diperiksa ulang: tabel sebelumnya dibiarkan
    if (!c || U.galat || sudahLewat()) { w.innerHTML = ''; return; }
    var nama = namaMenurutId('kelas');
    var ruang = c.ruang.slice();
    var tambahRuang = function (n) { if (!ruang.some(function (r) { return r.nama === n; })) ruang.push({ nama: n }); };
    var baris = {};
    var hitung = {};
    U.sesi.forEach(function (s) {
      var x = U.cekSesi[s.kunci];
      if (!x || x.status === 'GANDA' || x.status === 'BATAL' || x.status === 'LEWAT') return;
      var jam = x.jam || s.mulai + '–' + s.selesai;
      var b = baris[s.tanggal + '|' + jam] = baris[s.tanggal + '|' + jam] || { tanggal: s.tanggal, jam: jam, isi: {} };
      tambahRuang(x.ruang);
      (b.isi[x.ruang] = b.isi[x.ruang] || []).push(nama[s.kelasId]);
      var n = hitung[nama[s.kelasId]] = hitung[nama[s.kelasId]] || {};
      n[x.ruang] = (n[x.ruang] || 0) + 1;
    });
    var urut = Object.keys(baris).sort().map(function (k) { return baris[k]; });
    if (!urut.length) { w.innerHTML = ''; return; }
    var kelas = Object.keys(hitung).sort(function (a, b) { return a.localeCompare(b); });
    var warna = pewarnaJadwal();
    kelas.forEach(warna);
    var sebut = function (cadangan) { return ruang.filter(function (r) { return r.nama && !!r.cadangan === cadangan; }).map(function (r) { return r.nama; }); };
    var cadangan = sebut(true);
    var pakai = kelas.reduce(function (n, k) { return n + cadangan.reduce(function (m, r) { return m + (hitung[k][r] || 0); }, 0); }, 0);
    var kepala = function (pojok) {
      return '<thead><tr><th>' + pojok + '</th>' + ruang.map(function (r) { return '<th scope="col">' + (r.nama ? esc(r.nama) + (r.cadangan ? '<br><span class="muted">cadangan</span>' : r.baru ? '<br><span class="muted">ruang baru</span>' : '') : '<span class="teks-bahaya">Belum ada ruang</span>') + '</th>'; }).join('') + '</tr></thead>';
    };
    var info = [];
    if (c.ruangTetap || U.ruangUlang) {
      info.push('<label class="check"><input type="checkbox" id="uj-ruang-ulang"' + (U.ruangUlang ? ' checked' : '') + '><span><b>Bagi ulang ruang yang sudah dikabarkan</b><br><span class="muted small">' +
        (U.ruangUlang ? 'Siswa yang ruangnya berubah menerima pemberitahuannya.' : c.ruangTetap + ' pertemuan masih memakai ruang yang sudah diterima siswa. Centang agar semua ruangnya digilir lagi dari awal.') + '</span></span></label>');
    }
    if (c.ruangUbah.length) info.push('Peran ruang di LMS disesuaikan dengan file: ' + c.ruangUbah.map(function (r) { return '<b>' + esc(r.nama) + '</b> menjadi ruang ' + (r.cadangan ? 'cadangan' : 'prioritas'); }).join(', ') + '.');
    if (c.ruangNonaktif.length) info.push('<b>' + esc(c.ruangNonaktif.join(', ')) + '</b> nonaktif di LMS, jadi tidak dipakai. Aktifkan lagi di menu Ruang bila ingin digilir.');
    w.innerHTML = '<div class="card"><div class="card-head"><div class="grow"><h2>📍 Ruang</h2><p class="muted small">' + (sebut(false).length ? 'Digilir bergantian: ' + esc(sebut(false).join(', ')) + '. ' : '') +
      (cadangan.length ? esc(cadangan.join(', ')) + ' cadangan: ' + (pakai ? 'dipakai ' + pakai + ' kali, saat ruang prioritas terisi semua.' : 'tidak terpakai pada jadwal ini.') : '') + '</p></div></div><div class="card-body">' +
      '<div class="kisi-wrap"><table class="kisi kisi-ruang">' + kepala('') + '<tbody>' + urut.map(function (b) {
        return '<tr><th scope="row">' + esc(fmtTgl(b.tanggal, { tanpaTahun: true })) + '<br><span class="muted">' + esc(b.jam) + '</span></th>' + ruang.map(function (r) {
          return '<td>' + (b.isi[r.nama] || []).map(function (k) { return '<div class="kisi-sel" style="border-left-color:' + warna(k) + '"><b>' + esc(k) + '</b></div>'; }).join('') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<details class="nama-kenal"' + (terbuka ? ' open' : '') + '><summary>Berapa kali tiap kelas memakai tiap ruang</summary><div class="kisi-wrap"><table class="kisi kisi-ruang hitung">' + kepala('') + '<tbody>' + kelas.map(function (k) {
        return '<tr><th scope="row">' + esc(k) + '</th>' + ruang.map(function (r) { return '<td>' + (hitung[k][r.nama] || '–') + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></details>' +
      (info.length ? '<div class="catatan-unggah">' + info.map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>' : '') + '</div></div>';
    if ($('#uj-ruang-ulang', w)) $('#uj-ruang-ulang', w).onchange = function () { U.ruangUlang = this.checked; periksa(); };
  };

  /* Tabel per kelas, bersusunan seperti cetakan aSc */
  var TANDA_SESI = { TERKUNCI: '🔒 pernah Anda ubah, dipertahankan', BATAL: 'dibatalkan', LEWAT: 'sudah lewat', GANDA: 'ganda, dilewati' };
  var kelasDiFile = function () {
    var per = {};
    var urut = [];
    var nama = namaMenurutId('kelas');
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
    var namaRuang = namaMenurutId('ruang');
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
      var n = x ? x.siswa : siswa[k.id] || 0;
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
        '<label class="field"><span>Ruang</span><select class="input" name="ruangId">' + opsiHtml(d.ruang.concat(yangBaru('ruang')), x.ruangId, 'Pilih otomatis (ruang kosong)') + '</select></label></div>' +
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
      return '<label><input type="checkbox" name="kelas" value="' + esc(x.id) + '"' + (dikabari(x) ? ' checked' : '') + '><span class="grow"><b>' + esc(x.nama) + '</b> <span class="muted small">' + (x.siswa ? x.siswa + ' siswa' : 'belum ada siswa') +
        (x.status === 'SAMA' && x.masuk.length && x.jumlah ? ' · ' + x.masuk.length + ' siswa yang baru masuk tetap dikabari' : '') + '</span></span>' + statusKelasHtml(x) + '</label>';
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
    // Kelas yang jadwalnya tidak berubah: hanya siswa yang baru masuk yang dikabari.
    var susulan = c && U.selesai && U.kabar.siswa ? c.kelas.filter(function (x) { return x.status === 'SAMA' && x.masuk.length && x.jumlah && !dikabari(x); }) : [];
    var orang = {}; // siswa di dua kelas tetap satu orang
    kirim.forEach(function (x) { x.anggota.forEach(function (i) { orang[i] = true; }); });
    susulan.forEach(function (x) { x.masuk.forEach(function (i) { orang[i] = true; }); });
    kirim = kirim.concat(susulan);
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
          if (r.akun.length) {
            var lama = S.akunBaru && !S.akunBaru.disimpan ? S.akunBaru.list : [];
            S.akunBaru = { disimpan: false, list: lama.filter(function (a) { return !r.akun.some(function (b) { return b.username === a.username; }); }).concat(r.akun) };
          }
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

  /* ---------- Akun siswa baru ---------- */
  /** Kata sandi awal hanya ada di jawaban penyimpanan, jadi daftarnya tetap tampil di halaman ini sampai admin menutupnya. */
  var akunBaruHtml = function () {
    if (!S.akunBaru) return '';
    var list = S.akunBaru.list;
    var kelas = '';
    return '<div class="card hasil-unggah" id="uj-akun"><div class="card-head"><h2>🔑 ' + list.length + ' akun siswa baru</h2></div><div class="card-body">' +
      alertHtml('<b>Simpan daftar ini sekarang.</b> Kata sandinya tidak dapat dilihat lagi setelah daftar ini ditutup. Setiap siswa diminta membuat kata sandi sendiri saat pertama kali masuk.', 'warn') +
      '<div class="actions">' + (window.NuraHP ? '' : '<button type="button" class="btn" id="uj-akun-unduh">' + ikon('sheet') + 'Unduh Excel</button>') +
      '<button type="button" class="btn out" id="uj-akun-salin">Salin semua</button><button type="button" class="btn ghost" id="uj-akun-tutup">Tutup daftar</button></div>' +
      '<details class="nama-kenal"' + (list.length > 12 ? '' : ' open') + '><summary>Lihat daftarnya</summary><div class="table-wrap"><table class="t"><thead><tr><th>Nama</th><th>Username</th><th>Kata sandi</th></tr></thead><tbody>' + list.map(function (a) {
        var judul = a.kelas === kelas ? '' : '<tr><td colspan="3" class="muted small"><b>' + esc(a.kelas) + '</b></td></tr>';
        kelas = a.kelas;
        return judul + '<tr><td>' + esc(a.nama) + '</td><td><code>' + esc(a.username) + '</code></td><td><code><b>' + esc(a.sandi) + '</b></code></td></tr>';
      }).join('') + '</tbody></table></div></details></div></div>';
  };
  var pasangAkunBaru = function () {
    var a = S.akunBaru;
    if (!a) return;
    var alamat = /^https:/.test(location.href) ? location.href.split('#')[0] : '';
    if ($('#uj-akun-unduh', isi)) {
      $('#uj-akun-unduh', isi).onclick = function () {
        sibuk(this, function () {
          return muatBagian('soal').then(function () {
            unduhBerkas(new File([xlsxTabel('Akun siswa', 'Akun siswa baru' + (alamat ? ' · ' + alamat : ''), [{ judul: 'Kelas', lebar: 26 }, { judul: 'Nama', lebar: 34 }, { judul: 'Username', lebar: 28 }, { judul: 'Kata sandi awal', lebar: 18 }],
              a.list.map(function (x) { return [x.kelas, x.nama, x.username, x.sandi]; }))], 'Akun siswa baru.xlsx', { type: MIME_XLSX }));
            a.disimpan = true;
          });
        });
      };
    }
    $('#uj-akun-salin', isi).onclick = function () {
      var kelas = '';
      salinTeks('Akun LMS ' + d.lembaga + (alamat ? '\n' + alamat : '') + '\n' + a.list.map(function (x) {
        var judul = x.kelas === kelas ? '' : '\n' + x.kelas + '\n';
        kelas = x.kelas;
        return judul + x.nama + ' | username: ' + x.username + ' | kata sandi: ' + x.sandi;
      }).join('\n')).then(function (ya) { if (ya) a.disimpan = true; });
    };
    $('#uj-akun-tutup', isi).onclick = function () {
      (a.disimpan ? Promise.resolve(true) : konfirmasi('Daftar ini belum diunduh atau disalin. Setelah ditutup, kata sandinya hanya dapat diatur ulang satu per satu di menu Pengguna.', { judul: 'Tutup daftar akun?', ya: 'Tutup', bahaya: true })).then(function (ya) {
        if (!ya) return;
        S.akunBaru = null;
        var k = $('#uj-akun', isi);
        if (k) k.parentNode.removeChild(k);
      });
    };
  };

  /* ---------- Langkah 3: hasil & riwayat ---------- */
  var kabarTeks = function (k) {
    if (!k || !k.kelas.length) return '';
    var orang = k.penerima ? banyak(k.penerima, 'siswa') + ' di ' + banyak(k.kelas.length, 'kelas') : banyak(k.kelas.length, 'kelas') + ' (belum ada siswa di dalamnya)';
    return k.terjadwal ? 'Pemberitahuan dijadwalkan ' + fmtWaktu(k.terjadwal) + ' untuk ' + orang + '.' : 'Pemberitahuan terkirim ke ' + orang + '.';
  };
  var hasilHtml = function (r) {
    var kosong = (r.kelas || []).filter(function (k) { return !k.siswa; }).map(function (k) { return k.nama; });
    var s = r.siswa || {};
    var siswa = [[s.baru, 'akun baru'], [s.pindah, 'pindah kelas'], [s.masuk, 'masuk kelas'], [s.lepas, 'dikeluarkan dari kelasnya'], [s.tetap, 'tetap di kelasnya']].filter(function (x) { return x[0]; }).map(function (x) { return x.join(' '); });
    var kabar = r.kabar ? [kabarTeks(r.kabar), r.kabar.susulan ? 'Jadwal kelasnya dikirim ke ' + r.kabar.susulan + ' siswa yang baru masuk.' : ''].filter(Boolean).join(' ') : '';
    var baris = r.sudah ? ['Jadwal ini sudah tersimpan sebelumnya, jadi tidak disimpan atau dikirim dua kali.'] : [
      banyak(r.jumlah, 'pertemuan') + ' untuk ' + banyak(r.kelas.length, 'kelas') + ': ' + [r.tambah ? r.tambah + ' baru' : '', r.ubah ? r.ubah + ' diubah' : '', r.tetap ? r.tetap + ' tetap' : '', r.hapus ? r.hapus + ' dihapus' : ''].filter(Boolean).join(', ') + '.',
      kabar || 'Siswa tidak dikabari.',
      siswa.length ? 'Siswa di file: ' + siswa.join(', ') + '.' : '',
      r.kabar.trainer ? 'Jadwal mengajar terkirim ke ' + r.kabar.trainer + ' trainer.' : '',
      d.pengingat ? 'Setiap siswa juga diingatkan ' + labelMenit(d.pengingat) + ' sebelum pertemuannya dimulai.' : '',
      r.kelasBaru.length ? 'Kelas baru dibuat: ' + r.kelasBaru.join(', ') + '.' : '',
      r.ruangBaru.length ? 'Ruang baru dibuat: ' + r.ruangBaru.join(', ') + '.' : '',
      r.kabar.tanpaGrup.length ? 'Tidak diteruskan ke WhatsApp karena belum ada grupnya: ' + r.kabar.tanpaGrup.join(', ') + '.' : '',
    ].filter(Boolean);
    return '<div class="card hasil-unggah"><div class="card-body"><h2>✅ Jadwal ' + esc(fmtRentang(r.dari, r.sampai)) + ' tersimpan</h2>' + daftarHtml(baris, 0) +
      (kosong.length ? alertHtml('<b>Belum ada siswa di kelas ' + esc(kosong.join(', ')) + '.</b> Tulis nama siswanya di file lalu unggah lagi, atau masukkan lewat menu Pengguna; jadwalnya langsung terlihat di akun mereka.', 'warn') : '') +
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
