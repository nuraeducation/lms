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

  // ------------------------------------------------------------------ Panel simulasi
  var AKUN = [
    { peran: 'Admin', u: 'admin', p: 'admin123', ket: 'Mengelola kelas, siswa, ruang & jadwal' },
    { peran: 'Trainer', u: 'rina', p: 'trainer123', ket: 'Rina — Matematika, X IPA 1 & UTBK' },
    { peran: 'Siswa', u: 'ahmad', p: 'siswa123', ket: 'Ahmad — X IPA 1, kuis belum dikerjakan' },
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
      ['Admin', 'Buka <b>Beranda</b>: ada peringatan "Belum ada ruang" karena 4 kelas belajar Senin 15:30 sementara ruang hanya 3.'],
      ['Admin', 'Buka <b>Ruang → Tambah ruang</b>, isi nama mis. "Ruang Al-Biruni". Jadwal langsung diperbarui otomatis dan peringatan hilang.'],
      ['Admin', 'Buka <b>Jadwal & Rotasi</b>, klik → untuk minggu berikutnya: ruang tiap kelas bergiliran setiap minggu tanpa bentrok.'],
      ['Admin', 'Klik <b>Ubah</b> pada satu pertemuan, pilih ruang yang sedang dipakai kelas lain → sistem memperingatkan bentrok. Pertemuan yang diubah manual dikunci 🔒.'],
      ['Admin', 'Klik <b>Lainnya → Batalkan pertemuan</b> (mis. libur), atau <b>Pertemuan tambahan</b> dengan ruang "Pilih otomatis".'],
      ['Admin', '<b>Pengguna → Impor siswa</b>: tempel beberapa baris "nama; username; kelas". Kata sandi awal dibuat otomatis.'],
      ['Siswa', 'Masuk sebagai Ahmad. Buka <b>Materi</b>, lalu <b>Evaluasi → Kuis Eksponen → Mulai kuis</b> (ada hitung mundur), dan kumpulkan <b>Tugas Latihan Logaritma</b>.'],
      ['Trainer', 'Masuk sebagai Rina. <b>Evaluasi → Hasil</b> pada Kuis Eksponen: statistik, analisis butir, lalu beri skor esai Ahmad. Coba <b>Ekspor ke Google Sheets</b>.'],
      ['Trainer', '<b>Evaluasi → Buat evaluasi → Tempel soal</b> untuk membuat kuis dari teks. <b>Jadwal & Presensi</b>: isi presensi pertemuan hari ini.'],
      ['Siswa', 'Masuk lagi sebagai Ahmad: lihat <b>Nilai Saya</b>, umpan balik, kunci & pembahasan.'],
      ['Siswa baru', 'Masuk sebagai Fajar: aplikasi mewajibkan ganti kata sandi awal sebelum melanjutkan.'],
      ['Trainer', '<b>Evaluasi → Buat evaluasi</b>: pilih <b>Tugas / latihan soal</b> atau <b>Kuis</b>, lalu lampirkan file jenis apa saja (PDF, audio, GeoGebra, ZIP…) ke evaluasi atau ke tiap soal.'],
      ['Admin', '<b>WhatsApp</b>: tiga grup kelas sudah tersambung ke gateway tiruan. Coba <b>Pratinjau</b> templat dan <b>Kirim pengumuman</b>. Untuk kelas Persiapan Kedinasan, klik <b>Ambil daftar grup</b>, pilih grupnya, <b>Simpan</b>, lalu <b>Uji</b>.'],
      ['Admin', '<b>Jadwal & Rotasi</b>: klik <b>Ubah</b> pada pertemuan minggu ini dan ganti jamnya. Opsi <b>Kabari grup WhatsApp</b> sudah tercentang. Atau klik <b>Lainnya ▾ → Kirim pengingat</b>. Semua pesan terlihat di panel Simulasi → <b>Kotak keluar WhatsApp</b>.'],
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
