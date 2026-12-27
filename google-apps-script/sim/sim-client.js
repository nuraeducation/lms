/**
 * Sisi halaman simulasi: menggantikan google.script.run dengan Web Worker yang menjalankan
 * kode server Apps Script asli, lalu menambahkan panel simulasi.
 */
(function () {
  var kode = document.getElementById('kode-server').textContent;
  var worker = null;
  var antre = {};
  var nomor = 0;

  function mulaiWorker() {
    if (worker) worker.terminate();
    antre = {};
    worker = new Worker(URL.createObjectURL(new Blob([kode], { type: 'text/javascript' })));
    worker.onmessage = function (e) {
      var p = antre[e.data.id];
      if (!p) return;
      delete antre[e.data.id];
      // Jeda kecil agar terasa seperti server; aslinya Apps Script butuh ±0,5–2 detik per permintaan.
      setTimeout(function () {
        if (e.data.error) { if (p.gagal) p.gagal(new Error(e.data.error)); } else if (p.ok) p.ok(e.data.result);
      }, 150);
    };
    worker.onerror = function (e) {
      var app = document.getElementById('app');
      if (app) app.innerHTML = '<div class="content"><div class="alert err">Simulasi gagal dimulai di browser ini: ' + String(e.message || e) + '</div></div>';
    };
  }
  function kirim(fn, args, ok, gagal) {
    var id = ++nomor;
    antre[id] = { ok: ok, gagal: gagal };
    worker.postMessage({ id: id, fn: fn, args: args });
  }
  function runner(ok, gagal) {
    return new Proxy({}, {
      get: function (_, nama) {
        if (nama === 'withSuccessHandler') return function (f) { return runner(f, gagal); };
        if (nama === 'withFailureHandler') return function (f) { return runner(ok, f); };
        if (nama === 'withUserObject') return function () { return runner(ok, gagal); };
        return function () { kirim(nama, Array.prototype.slice.call(arguments), ok, gagal); };
      },
    });
  }
  mulaiWorker();
  window.google = {
    script: {
      run: runner(null, null),
      history: { push: function () {}, replace: function () {}, setChangeHandler: function () {} },
      url: { getLocation: function (cb) { cb({ hash: '', parameter: {}, parameters: {} }); } },
    },
  };
  var panggil = function (fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (ok, gagal) { kirim(fn, args, ok, gagal); });
  };

  // Gambar soal yang diunggah hanya ada di memori simulasi, bukan di Google Drive: diambil dari worker saat <img> gagal.
  var gambarSim = {};
  document.addEventListener('error', function (e) {
    var img = e.target;
    var m = img && img.tagName === 'IMG' && /^https:\/\/drive\.google\.com\/thumbnail\?id=(fl\d+)/.exec(img.src || '');
    if (!m) return;
    e.stopImmediatePropagation();
    gambarSim[m[1]] = gambarSim[m[1]] || panggil('__isi', m[1]).then(function (f) {
      return f ? URL.createObjectURL(new Blob([f.bytes], { type: f.mime })) : 'data:,';
    });
    gambarSim[m[1]].then(function (url) { img.src = url; });
  }, true);

  // ------------------------------------------------------------------ Panel simulasi
  var AKUN = [
    { peran: 'Admin', u: 'admin', p: 'admin123', ket: 'Kelas, ruang, jadwal bergiliran & permintaan PTS' },
    { peran: 'Trainer', u: 'asmar', p: 'trainer123', ket: 'Mr. Asmar — Matematika (semua jenjang)' },
    { peran: 'Trainer', u: 'yoga', p: 'trainer123', ket: 'Mr. Yoga — Bahasa Inggris Kelas X & XI' },
    { peran: 'Siswa', u: 'ahmad', p: 'siswa123', ket: 'Ahmad — X Reguler, PTS menunggu konfirmasi' },
    { peran: 'Siswa', u: 'rizky', p: 'siswa123', ket: 'Rizky — XII Reguler & UTBK, PTS sudah terjadwal' },
    { peran: 'Siswa baru', u: 'fajar', p: 'siswa123', ket: 'Fajar — login pertama, wajib ganti sandi' },
  ];


  function masukSebagai(u, p) {
    var keluar = S.token ? rpc('auth.logout').catch(function () {}) : Promise.resolve();
    return keluar.then(function () {
      simpanToken('');
      S.user = null;
      return rpc('auth.login', { username: u, sandi: p });
    }).then(function (res) {
      simpanToken(res.token);
      S.user = res.user;
      tutupPanel();
      if (S.user.wajibGantiSandi) return renderGantiSandiWajib();
      document.getElementById('app').innerHTML = '';
      go('beranda', {});
    }).catch(function (e) {
      toast(e.message.indexOf('salah') >= 0 && u === 'fajar' ? 'Sandi Fajar sudah Anda ganti — gunakan sandi baru di halaman login.' : e.message, 'err');
    });
  }

  function tombolAkunHtml() {
    return AKUN.map(function (a, i) {
      return '<button class="sim-akun" data-akun="' + i + '"><b>' + esc(a.peran) + '</b><span>' + esc(a.ket) + '</span><code>' + esc(a.u) + ' / ' + esc(a.p) + '</code></button>';
    }).join('');
  }
  function pasangTombolAkun(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-akun]'), function (b) {
      b.onclick = function () { var a = AKUN[+b.dataset.akun]; masukSebagai(a.u, a.p); };
    });
  }

  function panduan() {
    var langkah = [
      ['Admin', '<b>Ruang</b>: Ruang 1, Ruang 4, dan Teras Cafe adalah ruang <b>utama</b>; Ruang 2 bertanda <b>Cadangan</b>. Trainer & ruang ini diisi dengan tombol <b>Isi data awal Nura</b> (Pengaturan).'],
      ['Admin', '<b>Jadwal & Rotasi → Pertemuan</b>: hari Senin 15:30 ada 4 kelas bersamaan sehingga <b>Ruang 2</b> dipakai; hari Rabu hanya 3 kelas sehingga cukup ruang utama. Klik → untuk melihat ruang bergiliran tiap pekan.'],
      ['Admin', 'Perhatikan kolom mapel X/XI/XII Reguler: 3 pertemuan sepekan, mapel <b>bergiliran</b> (Matematika → Fisika → Kimia → Biologi → Bahasa Inggris → Bahasa Indonesia) dan trainernya otomatis sesuai pengampu. Bahasa Inggris Kelas X/XI oleh Mr. Yoga, Kelas XII oleh Riana.'],
      ['Admin', '<b>Kelas → Ubah</b> pada X Reguler: lihat urutan mapel bergiliran & pratinjau per pekan. Tab <b>Pola mingguan</b> menampilkan slot "🔁 Bergiliran".'],
      ['Admin', '<b>Jadwal & Rotasi → Pengampu mapel → Tambah pengampu</b>: isi mapel "TIU (Tes Intelegensi Umum)" dan pilih trainer. Pertemuan Persiapan Kedinasan langsung mendapat trainer.'],
      ['Admin', '<b>Unggah Jadwal</b> (jadwal dari aSc TimeTables): klik <b>Unduh contoh Excel</b>, isi nama trainer pada beberapa hari di lembar <b>X Reguler</b>, simpan, lalu <b>Pilih file</b>. Periksa tabel dan contoh pesannya, klik <b>Simpan & kirim</b>. Masuk sebagai Ahmad: jadwalnya ada di <b>Notifikasi</b> dan <b>Jadwal → Tabel</b>.'],
      ['Admin', '<b>Request PTS</b>: klik <b>Jadwalkan</b> pada permintaan Ahmad. Trainer otomatis Mr. Yoga (pengampu Bahasa Inggris Kelas X), ruang dipilih otomatis, dan konfirmasi dikirim ke WhatsApp pribadi Ahmad. Permintaan Dinda (TIU) belum punya pengampu, jadi pilih trainernya secara manual atau <b>Tolak</b> dengan alasan.'],
      ['Siswa', 'Masuk sebagai Ahmad. Buka <b>Request PTS</b> untuk melihat status & jadwal sesi, lalu coba <b>Ajukan PTS</b> baru. Sesi yang terjadwal juga muncul di <b>Jadwal</b> dengan tanda PTS.'],
      ['Trainer', 'Masuk sebagai Mr. Yoga. <b>Jadwal & Presensi</b>: sesi "PTS · Ahmad Fauzi" tampil di jadwal, dan daftar presensinya hanya berisi Ahmad.'],
      ['Siswa', 'Sebagai Ahmad: <b>Materi</b>, lalu <b>Evaluasi → Kuis Eksponen → Mulai kuis</b> (ada hitung mundur), dan kumpulkan <b>Latihan Soal Logaritma</b>.'],
      ['Trainer', 'Sebagai Mr. Asmar: <b>Materi → ✏️ Ubah</b> pada "Ringkasan Bab Eksponen" membuka halaman <b>Ubah materi</b>. Ubah isinya, centang <b>Beri tahu siswa</b>, lalu <b>Simpan perubahan</b>. Menu <b>Lainnya ▾</b> berisi Terbitkan/Jadikan draf, <b>Salin ke kelas lain</b>, dan Hapus.'],
      ['Trainer', 'Masuk sebagai Mr. Asmar. <b>Evaluasi → Hasil</b> pada Kuis Eksponen: statistik, analisis butir, beri skor esai. <b>Buat evaluasi</b>: lampirkan file jenis apa saja (PDF, audio, GeoGebra, ZIP…).'],
      ['Siswa', 'Masuk sebagai Dinda: <b>Evaluasi → Try Out SKD #1</b> (Ujian CBT). Isi token <b>SKD2026</b>, lalu kerjakan: satu soal per layar, <b>☰ Soal</b> untuk panel nomor, <b>Ragu-ragu</b>, ukuran huruf, dan sisa waktu. Pindah tab sebentar untuk melihat peringatan pelanggaran. Setelah <b>Selesai ujian</b>, skor per bagian (TWK/TIU/TKP) dan ambang batas tampil.'],
      ['Trainer', 'Sebagai Mr. Asmar: <b>Evaluasi → ⚡ CBT otomatis dari file soal → Pilih file soal</b>, lalu pilih naskah soal Word (.docx atau .doc) atau Excel milik Anda. Soal, pilihan, kunci, dan gambarnya langsung menjadi CBT. Coba juga <b>👁 Tampilan siswa</b>, <b>🔑 Isi kunci sekaligus</b>, dan <b>⚡ Jadikan CBT</b> pada tugas yang berlampiran. (PDF, foto, dan hasil scan dibaca di aplikasi sungguhan.)'],
      ['Admin', '<b>Evaluasi → Pantau</b> pada Try Out SKD #1: token besar untuk ditayangkan, jumlah peserta per status, progres & sisa waktu tiap siswa, catatan keluar halaman, serta tombol <b>Buka kunci</b>, <b>Pindah perangkat</b>, <b>+ Waktu</b>, <b>Akhiri</b>. <b>Hasil</b>: skor Galih per bagian & status lolos ambang batas.'],
      ['Trainer', 'Sebagai Mr. Asmar: <b>Evaluasi → Mini Try Out UTBK</b> memakai <b>waktu per bagian</b> (Penalaran Umum lalu Pengetahuan Kuantitatif) dan nilai disembunyikan. Masuk sebagai Rizky (token <b>UTBK01</b>) untuk mencoba, lalu di <b>Hasil</b> klik <b>Umumkan nilai</b>. <b>Buat evaluasi → Ujian CBT → Tempel soal → Lihat contoh</b> menampilkan format soal PG, PG kompleks, Benar/Salah, isian, dan poin TKP.'],
      ['Admin', '<b>WhatsApp</b>: grup X/XI/XII Reguler tersambung ke gateway tiruan; Kotak keluar berisi konfirmasi PTS pribadi ke Rizky. Untuk Persiapan Kedinasan, klik <b>Ambil daftar grup</b>, pilih grupnya, <b>Simpan</b>, lalu <b>Uji</b>.'],
      ['Siswa', 'Sebagai Ahmad: lencana merah pada menu <b>Notifikasi</b> berisi pengumuman admin dan jadwal X Reguler dari Mr. Asmar. Pesan terbaru juga tampil di <b>Beranda</b>; lencana hilang setelah dibuka.'],
      ['Trainer', 'Masuk sebagai Mr. Asmar. <b>Jadwal & Presensi</b>: tombol <b>🔔 Kabari</b> pada pertemuan mendatang membuka <b>Notifikasi → Kirim</b> dengan jadwal kelas sudah terisi. Kirim, lalu lihat <b>Terkirim</b> (jumlah yang sudah melihat). Masuk lagi sebagai Ahmad untuk melihat pesannya.'],
      ['Admin', '<b>Notifikasi</b>: kabar permintaan PTS baru masuk otomatis. Tab <b>Kirim</b>: kirim ke semua pengguna, per peran, per kelas (bisa diteruskan ke grup WhatsApp), atau orang tertentu, sekarang atau terjadwal.'],
      ['Siswa baru', 'Masuk sebagai Fajar: aplikasi mewajibkan ganti kata sandi awal sebelum melanjutkan.'],
    ];

    modal({
      judul: 'Panduan simulasi',
      lebar: true,
      isi: '<p class="muted" style="margin-bottom:12px">Ikuti urutan ini untuk melihat alur lengkap. Gunakan tombol <b>Simulasi</b> di pojok kanan bawah untuk berganti peran kapan saja.</p>' +
        '<ol class="sim-langkah">' + langkah.map(function (l) { return '<li><span class="badge b-brand">' + l[0] + '</span> ' + l[1] + '</li>'; }).join('') + '</ol>' +
        '<p class="muted small" style="margin-top:14px">Catatan simulasi: file tidak benar-benar diunggah ke Google Drive, pesan WhatsApp tidak benar-benar dikirim (masuk ke <b>Kotak keluar WhatsApp</b>), ekspor ditampilkan sebagai tabel di halaman ini, dan semua data kembali ke awal saat halaman dimuat ulang.</p>',
      tombol: [{ teks: 'Mulai' }],
    });
  }

  /** Tampilkan isi Google Spreadsheet (database atau hasil ekspor) sebagai tabel bertab. */
  function lihatSheet(id) {
    panggil('__sheet', id || '').then(function (ss) {
      if (!ss) return toast('Spreadsheet tidak ditemukan di simulasi.', 'err');
      var tab = ss.tab.filter(function (t) { return t.baris.length; });
      var tabel = function (t) {
        var baris = t.baris.slice(0, 150);
        return '<div class="table-wrap" style="max-height:420px;overflow:auto;border:1px solid var(--line);border-radius:8px"><table class="t sim-sheet"><thead><tr><th>#</th>' +
          (baris[0] || []).map(function (h, i) { return '<th>' + String.fromCharCode(65 + (i % 26)) + ' · ' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          baris.slice(1).map(function (r, i) {
            return '<tr><td class="muted">' + (i + 2) + '</td>' + r.map(function (c) { var v = String(c === null || c === undefined ? '' : c); return '<td title="' + esc(v) + '">' + esc(v.length > 40 ? v.slice(0, 40) + '…' : v) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>' + (t.baris.length > 150 ? '<p class="muted small">Menampilkan 150 baris pertama.</p>' : '');
      };
      var m = modal({
        judul: ss.nama + ' (Google Sheets)',
        lebar: true,
        isi: (id ? '' : '<p class="muted small" style="margin-bottom:10px">Inilah "database" aplikasi: setiap tab adalah satu tabel. Admin dapat memeriksa atau mengubahnya langsung bila perlu.</p>') +
          '<div class="tabs">' + tab.map(function (t, i) { return '<button data-tab="' + i + '" class="' + (i === 0 ? 'active' : '') + '">' + esc(t.nama) + '</button>'; }).join('') + '</div><div id="sim-tabel"></div>',
      });
      var pilih = function (i) {
        Array.prototype.forEach.call(m.el.querySelectorAll('[data-tab]'), function (b) { b.classList.toggle('active', +b.dataset.tab === i); });
        m.el.querySelector('#sim-tabel').innerHTML = tab[i] ? tabel(tab[i]) : '<div class="empty">Kosong.</div>';
      };
      Array.prototype.forEach.call(m.el.querySelectorAll('[data-tab]'), function (b) { b.onclick = function () { pilih(+b.dataset.tab); }; });
      pilih(id ? 0 : Math.max(0, tab.map(function (t) { return t.nama; }).indexOf('Pertemuan')));
    }).catch(function (e) { toast(e.message, 'err'); });
  }

  /** Kotak keluar gateway WhatsApp tiruan: pesan yang "terkirim" ke grup kelas. */
  function kotakKeluarWa() {
    panggil('__wa').then(function (daftar) {
      modal({
        judul: 'Kotak keluar WhatsApp (simulasi)',
        lebar: true,
        isi: '<p class="muted small" style="margin-bottom:12px">Pada aplikasi asli, pesan ini dikirim gateway (Fonnte) dari nomor WhatsApp lembaga ke grup kelas. Pengingat otomatis diperiksa setiap menit selama halaman simulasi terbuka.</p>' +
          (daftar.length ? '<div class="stack">' + daftar.map(function (m) {
            return '<div><p class="small" style="margin-bottom:4px"><b>' + esc(m.nama || m.target) + '</b> <span class="muted">· ' + fmtWaktu(m.waktu) + '</span></p>' + waBubble(m.pesan) + '</div>';
          }).join('') + '</div>' : kosongHtml('Belum ada pesan.')),
        tombol: [{ teks: 'Tutup' }],
      });
    }).catch(function (e) { toast(e.message, 'err'); });
  }

  function infoFile(id) {
    panggil('__file', id).then(function (f) {
      modal({
        judul: 'File di Google Drive',
        isi: '<p>' + (f ? '<b>' + esc(f.nama) + '</b> (' + ukuranTeks(f.ukuran) + ')' + (f.dibuang ? ' — sudah dipindahkan ke sampah.' : '') : 'File ini') + '</p>' +
          '<p class="muted" style="margin-top:8px">Pada aplikasi asli, file disimpan di folder Google Drive lembaga dan terbuka di pratinjau Google Drive. Di simulasi, file tidak benar-benar diunggah.</p>',
        tombol: [{ teks: 'Tutup' }],
      });
    });
  }

  // Tangkap tautan ke Google Sheets/Drive tiruan agar tetap bisa "dibuka" di simulasi.
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var m = /docs\.google\.com\/spreadsheets\/d\/(ss\d+)/.exec(href);
    if (m) { e.preventDefault(); return lihatSheet(m[1]); }
    m = /drive\.google\.com\/file\/d\/(fl\d+)/.exec(href) || /drive\.google\.com\/uc\?export=download&(?:amp;)?id=(fl\d+)/.exec(href);
    if (m) { e.preventDefault(); return infoFile(m[1]); }
    if (/drive\.google\.com\/drive\/folders\/fd\d+/.test(href)) { e.preventDefault(); return toast('Pada aplikasi asli, ini membuka folder "Nura LMS - File" di Google Drive.', 'ok'); }
    if (/script\.google\.com\/macros\/s\/SIMULASI/.test(href)) { e.preventDefault(); return toast('Pada aplikasi asli, ini tautan web app yang dibagikan ke siswa & trainer.', 'ok'); }
  }, true);

  var panel = null;
  function tutupPanel() { if (panel) panel.classList.remove('buka'); }
  function buatPanel() {
    panel = document.createElement('div');
    panel.className = 'sim-panel';
    panel.innerHTML =
      '<button class="sim-pil" id="sim-pil" aria-expanded="false"><span class="sim-titik"></span>Simulasi</button>' +
      '<div class="sim-isi" role="dialog" aria-label="Panel simulasi"><div class="sim-kepala"><b>Mode simulasi</b><button class="btn ghost icon sm" id="sim-tutup" aria-label="Tutup">✕</button></div>' +
      '<p class="muted small">Kode server Apps Script asli berjalan di browser Anda dengan tiruan Google Sheets. Data kembali ke awal saat halaman dimuat ulang.</p>' +
      '<p class="small" style="margin:10px 0 6px"><b>Masuk sebagai</b></p><div class="sim-akun-list">' + tombolAkunHtml() + '</div>' +
      '<div class="sim-aksi"><button class="btn sec sm" id="sim-panduan">Panduan skenario</button><button class="btn out sm" id="sim-db">Lihat isi Google Sheets</button><button class="btn out sm" id="sim-wa">💬 Kotak keluar WhatsApp</button><button class="btn ghost sm" id="sim-reset">Atur ulang data</button></div></div>';
    document.body.appendChild(panel);
    var pil = panel.querySelector('#sim-pil');
    pil.onclick = function () { var buka = !panel.classList.contains('buka'); panel.classList.toggle('buka', buka); pil.setAttribute('aria-expanded', String(buka)); };
    panel.querySelector('#sim-tutup').onclick = tutupPanel;
    panel.querySelector('#sim-panduan').onclick = function () { tutupPanel(); panduan(); };
    panel.querySelector('#sim-db').onclick = function () { tutupPanel(); lihatSheet(''); };
    panel.querySelector('#sim-wa').onclick = function () { tutupPanel(); kotakKeluarWa(); };
    panel.querySelector('#sim-reset').onclick = function () {
      tutupPanel();
      konfirmasi('Kembalikan semua data simulasi ke kondisi awal?', { ya: 'Atur ulang' }).then(function (ya) {
        if (!ya) return;
        mulaiWorker();
        simpanToken('');
        S.user = null;
        renderLogin();
        toast('Data simulasi dikembalikan ke awal.', 'ok');
      });
    };
    pasangTombolAkun(panel);
  }

  document.addEventListener('DOMContentLoaded', function () {
    simpanToken('');
    panggil('__siap').then(function (r) {
      if (r && !r.ok) { console.error(r.error); toast('Data contoh simulasi gagal disiapkan: ' + String(r.error).split('\n')[0], 'err'); }
    });
    // Halaman login: tampilkan akun contoh untuk masuk dengan satu klik.
    var loginAsli = renderLogin;
    renderLogin = function (pesan) {
      loginAsli(pesan);
      var box = document.querySelector('.login-form .box');
      if (!box) return;
      var d = document.createElement('div');
      d.className = 'sim-login';
      d.innerHTML = '<p class="small"><b>Simulasi</b> — pilih akun untuk masuk dengan satu klik:</p><div class="sim-akun-list">' + tombolAkunHtml() + '</div>' +
        '<button class="linkbtn small" id="sim-panduan-login" style="margin-top:8px">Lihat panduan skenario →</button>';
      box.appendChild(d);
      pasangTombolAkun(d);
      d.querySelector('#sim-panduan-login').onclick = panduan;
    };
    // Materi berupa file Drive atau video YouTube tidak dapat disematkan di simulasi.
    var materiAsli = bukaMateri;
    bukaMateri = function (m) {
      if (m.fileId || youtubeId(m.url)) {
        return modal({
          judul: m.judul,
          lebar: true,
          isi: '<p class="muted small" style="margin-bottom:10px">' + esc(m.kelasNama) + (m.mapel ? ' · ' + esc(m.mapel) : '') + '</p>' +
            (m.deskripsi ? '<p class="pre" style="margin-bottom:12px">' + linkify(m.deskripsi) + '</p>' : '') +
            '<div class="alert info">' + (m.fileId ? 'File <b>' + esc(m.namaFile) + '</b> (' + ukuranTeks(m.ukuran) + '). Pada aplikasi asli, pratinjau PDF/dokumen dari Google Drive tampil di sini.' : 'Pada aplikasi asli, video YouTube diputar langsung di sini.') + '</div>',
          tombol: [{ teks: 'Tutup' }],
        });
      }
      return materiAsli(m);
    };
    // Pratinjau gambar/audio/video dari Google Drive tidak tersedia di simulasi: tampilkan kartu file saja.
    var lampiranAsli = lampiranHtml;
    lampiranHtml = function (l, opts) { return lampiranAsli(l, Object.assign({}, opts || {}, { pratinjau: false })); };
    buatPanel();
  });
})();
