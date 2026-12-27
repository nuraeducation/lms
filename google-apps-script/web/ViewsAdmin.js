/* =========================================================================
 * Tampilan ADMIN
 * ========================================================================= */
var KONFLIK_LABEL = { RUANG: 'Ruang bentrok', TRAINER: 'Trainer bentrok', KELAS: 'Kelas bentrok', TANPA_RUANG: 'Belum ada ruang' };

/** Isi data awal Nura Education (trainer, ruang, pengampu) setelah konfirmasi. */
function isiDataAwalNura() {
  return rpc('admin.dataAwal.nura', { pratinjau: true }).then(function (d) {
    var mapel = function (t) { return t.mapel.map(function (m) { return m[0] + (m[1] ? ' ' + m[1].replace(/^Kelas\s+/i, '') : ''); }).join(', '); };
    return konfirmasi('Isi data awal <b>Nura Education</b>?' +
      '<p style="margin-top:10px"><b>Ruang</b>: ' + d.ruang.map(function (r) { return esc(r.nama) + (r.cadangan ? ' <span class="badge b-warn">cadangan</span>' : ''); }).join(', ') + '</p>' +
      '<p style="margin-top:8px"><b>Trainer & pengampu mapel</b>:</p><ul style="margin:4px 0 0 18px">' + d.trainer.map(function (t) { return '<li>' + esc(t.nama) + ' — ' + esc(mapel(t)) + ' <span class="muted small">(' + esc(t.username) + ')</span></li>'; }).join('') + '</ul>' +
      '<p class="muted small" style="margin-top:10px">Data yang sudah ada (nama ruang, username/nama trainer, pengampu) tidak digandakan. Kata sandi awal trainer ditampilkan sekali setelah ini.</p>', { ya: 'Isi data awal', judul: 'Data awal Nura Education' });
  }).then(function (ya) {
    if (!ya) return;
    return rpc('admin.dataAwal.nura').then(function (r) {
      toast('Data awal: ' + r.ruangDibuat.length + ' ruang, ' + r.trainerDibuat.length + ' trainer baru, ' + r.pengampuDibuat + ' pengampu mapel.' + ringkasSinkron(r.sinkron), 'ok');
      renderView();
      if (r.trainerDibuat.length) tampilkanSandi('Akun trainer dibuat', r.trainerDibuat);
    });
  }).catch(function (e) { toast(e.message, 'err'); });
}

VIEWS['ADMIN:beranda'] = {
  baca: function () { return [['admin.beranda']]; },
  render: function (el) {
    return rpc('admin.beranda').then(function (d) {
      var j = d.jumlah;
      var o = d.otomasi;
      el.innerHTML = pageHead('Panel Admin', 'Ringkasan lembaga hari ini.', '<button class="btn sec" data-go="pengguna">' + ikon('users') + 'Pengguna</button><button class="btn" data-go="jadwal">' + ikon('cal') + 'Jadwal & Rotasi</button>') +
        '<div class="grid g4" style="margin-bottom:16px">' +
        '<div class="card stat"><div class="label">Siswa aktif</div><div class="value">' + j.siswa + '</div></div>' +
        '<div class="card stat"><div class="label">Trainer aktif</div><div class="value">' + j.trainer + '</div></div>' +
        '<div class="card stat"><div class="label">Kelas aktif · ruang</div><div class="value">' + j.kelas + ' · ' + j.ruang + '</div></div>' +
        '<div class="card stat"><div class="label">Pertemuan minggu ini</div><div class="value">' + j.pertemuanMingguIni + '</div></div></div>' +
        (!j.ruang || !j.trainer ? '<div class="card" style="margin-bottom:16px"><div class="card-body actions" style="justify-content:space-between"><div><b>Mulai cepat</b><div class="muted small">Isi trainer Nura Education, ruang (Ruang 1, Ruang 4, Teras Cafe, Ruang 2 cadangan), dan pengampu mapel sekali klik.</div></div><button class="btn" id="data-awal">Isi data awal Nura</button></div></div>' : '') +
        (d.ptsMenunggu ? '<div class="card" style="margin-bottom:16px"><div class="card-body actions" style="justify-content:space-between"><div><b>🎓 ' + d.ptsMenunggu + ' permintaan PTS menunggu</b><div class="muted small">Siswa mengajukan Private Tutoring Session. Tentukan trainer, waktu, dan ruang.</div></div><button class="btn" data-go="pts">Tinjau permintaan</button></div></div>' : '') +
        (d.konflik.length ? '<div class="card" style="margin-bottom:16px;border-color:#fcd34d"><div class="card-head"><h2>⚠️ Perlu penanganan manual (' + d.konflik.length + ')</h2><span class="muted small">2 minggu ke depan</span></div><ul class="list">' +
          d.konflik.map(function (c) {
            return '<li><span class="badge b-warn">' + KONFLIK_LABEL[c.jenis] + '</span><div class="grow">' + fmtTgl(c.tanggal) + ' — ' + c.pertemuan.map(function (m) { return esc(m.kelasNama) + ' ' + esc(m.mulai) + (m.ruangNama ? ' (' + esc(m.ruangNama) + ')' : '') + (c.jenis === 'TRAINER' ? ' · ' + esc(m.trainerNama) : ''); }).join(' ↔ ') + '</div>' +
              '<button class="btn sm out" data-atur="' + esc(c.tanggal) + '">Atur</button></li>';
          }).join('') + '</ul></div>' : '') +
        '<div class="grid g-main"><div class="card"><div class="card-head"><h2>Pertemuan hari ini</h2></div>' +
        (d.hariIni.length ? '<ul class="list">' + d.hariIni.map(function (m) { return itemPertemuanHtml(m); }).join('') + '</ul>' : kosongHtml('Tidak ada pertemuan hari ini.')) + '</div>' +
        '<div class="stack"><div class="card"><div class="card-head"><h2>Otomasi</h2><button class="linkbtn" data-go="pengaturan">Atur</button></div><div class="card-body stack small">' +
        '<p>Jadwal mingguan: ' + (o.mingguan ? '<span class="badge b-ok">Aktif</span> ' + HARI_PANJANG[o.hariMingguan] + ' ' + String(o.jamMingguan).padStart(2, '0') + ':00' : '<span class="badge">Nonaktif</span>') + '</p>' +
        '<p>Pemeliharaan harian: ' + (o.harian ? '<span class="badge b-ok">Aktif</span> ' + String(o.jamHarian).padStart(2, '0') + ':00' : '<span class="badge">Nonaktif</span>') + '</p>' +
        '<p class="muted">Terakhir: mingguan ' + (o.terakhirMingguan ? fmtWaktu(o.terakhirMingguan) : '–') + ' · harian ' + (o.terakhirHarian ? fmtWaktu(o.terakhirHarian) : '–') + '</p></div></div>' +
        '<div class="card"><div class="card-head"><h2>Aktivitas terbaru</h2></div><ul class="list">' + (d.log.length ? d.log.map(function (l) {
          return '<li><div class="grow small"><b>' + esc(l.nama) + '</b> · ' + esc(l.aksi) + '<div class="muted">' + fmtWaktu(l.waktu) + '</div></div></li>';
        }).join('') : '<li class="muted">Belum ada aktivitas.</li>') + '</ul></div></div></div>';
      $all('[data-go]', el).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      $all('[data-atur]', el).forEach(function (b) { b.onclick = function () { go('jadwal', { minggu: seninDari(b.dataset.atur) }); }; });
      if ($('#data-awal', el)) $('#data-awal', el).onclick = isiDataAwalNura;
    });
  },
};

/* ---------------------------------------------------------------- Pengguna */
function tampilkanSandi(judul, baris) {
  var teks = baris.map(function (b) { return b.nama + '\t' + b.username + '\t' + b.sandi; }).join('\n');
  modal({
    judul: judul,
    lebar: baris.length > 1,
    isi: alertHtml('Catat dan bagikan kata sandi ini sekarang — kata sandi tidak dapat dilihat lagi. Pengguna wajib menggantinya saat login pertama.', 'warn') +
      '<div class="table-wrap" style="margin-top:12px"><table class="t"><thead><tr><th>Nama</th><th>Username</th><th>Kata sandi awal</th></tr></thead><tbody>' +
      baris.map(function (b) { return '<tr><td>' + esc(b.nama) + '</td><td><code>' + esc(b.username) + '</code></td><td><code><b>' + esc(b.sandi) + '</b></code></td></tr>'; }).join('') + '</tbody></table></div>',
    tombol: [{ teks: 'Salin semua', kelas: 'out', aksi: function () { salinTeks(teks); return false; } }, { teks: 'Selesai' }],
  });
}

VIEWS.pengguna = {
  baca: function (params) { return [['admin.pengguna', { peran: params.peran || 'SISWA' }], ['admin.kelas']]; },
  render: function (el, params) {
    var peran = params.peran || 'SISWA';
    return Promise.all([rpc('admin.pengguna', { peran: peran }), rpc('admin.kelas')]).then(function (r) {
      var list = r[0];
      var kelas = r[1];
      el.innerHTML = pageHead('Pengguna', 'Kelola akun siswa, trainer, dan admin.',
        (peran === 'SISWA' ? '<button class="btn out" id="impor">Impor siswa</button>' : '') + '<button class="btn" id="tambah">' + ikon('plus') + 'Tambah ' + PERAN_LABEL[peran].toLowerCase() + '</button>') +
        '<div class="tabs">' + ['SISWA', 'TRAINER', 'ADMIN'].map(function (p) { return '<button data-peran="' + p + '" class="' + (p === peran ? 'active' : '') + '">' + PERAN_LABEL[p] + '</button>'; }).join('') + '</div>' +
        '<div class="toolbar"><input class="input grow" id="cari" placeholder="Cari nama atau username…">' +
        (peran === 'SISWA' ? '<select class="input" id="f-kelas">' + opsiHtml(kelas, params.kelas || '', 'Semua kelas') + '</select>' : '') +
        '<select class="input" id="f-aktif"><option value="">Semua status</option><option value="1">Aktif</option><option value="0">Nonaktif</option></select></div>' +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Nama</th><th>Username</th><th>' + (peran === 'SISWA' ? 'Kelas' : peran === 'TRAINER' ? 'Mengampu' : 'Telepon') + '</th><th>Login terakhir</th><th>Status</th><th></th></tr></thead><tbody id="baris"></tbody></table></div></div>';
      var tampil = function () {
        var q = $('#cari', el).value.toLowerCase();
        var k = $('#f-kelas', el) ? $('#f-kelas', el).value : '';
        var a = $('#f-aktif', el).value;
        var hasil = list.filter(function (u) {
          return (!q || u.nama.toLowerCase().indexOf(q) >= 0 || u.username.indexOf(q) >= 0) && (!k || u.kelasIds.indexOf(k) >= 0) && (!a || String(u.aktif ? 1 : 0) === a);
        });
        $('#baris', el).innerHTML = hasil.length ? hasil.map(function (u) {
          var i = list.indexOf(u);
          var kol = peran === 'SISWA' ? u.kelasNama.map(esc).join(', ') || '<span class="muted">–</span>' : peran === 'TRAINER' ? u.mengampu.map(esc).join(', ') || '<span class="muted">–</span>' : esc(u.telepon || '–');
          return '<tr><td><b>' + esc(u.nama) + '</b>' + (u.telepon && peran !== 'ADMIN' ? '<div class="muted small">' + esc(u.telepon) + '</div>' : '') + '</td><td><code>' + esc(u.username) + '</code></td><td>' + kol + '</td>' +
            '<td class="small nowrap">' + (u.loginTerakhir ? fmtWaktu(u.loginTerakhir) : '<span class="muted">Belum pernah</span>') + '</td><td>' + (u.aktif ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge b-danger">Nonaktif</span>') +
            (u.wajibGantiSandi ? ' <span class="badge b-warn">Sandi awal</span>' : '') + '</td><td class="right nowrap"><button class="btn sm out" data-ubah="' + i + '">Ubah</button> <button class="btn sm ghost" data-reset="' + i + '">Reset sandi</button> <button class="btn sm ghost" data-hapus="' + i + '" style="color:var(--danger)">Hapus</button></td></tr>';
        }).join('') : '<tr><td colspan="6">' + kosongHtml('Tidak ada pengguna.') + '</td></tr>';
        $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { formPengguna(list[+b.dataset.ubah], peran, kelas); }; });
        $all('[data-reset]', el).forEach(function (b) {
          b.onclick = function () {
            var u = list[+b.dataset.reset];
            konfirmasi('Atur ulang kata sandi <b>' + esc(u.nama) + '</b>? Pengguna akan keluar dari semua perangkat.', { ya: 'Atur ulang' }).then(function (ya) {
              if (ya) rpc('admin.pengguna.resetSandi', { id: u.id }).then(function (r) { tampilkanSandi('Kata sandi baru', [{ nama: u.nama, username: r.username, sandi: r.sandi }]); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
            });
          };
        });
        $all('[data-hapus]', el).forEach(function (b) { b.onclick = function () { hapusPengguna(list[+b.dataset.hapus]); }; });
      };
      ['#cari', '#f-kelas', '#f-aktif'].forEach(function (s) { if ($(s, el)) $(s, el).oninput = tampil; });
      $all('[data-peran]', el).forEach(function (b) { b.onclick = function () { go('pengguna', { peran: b.dataset.peran }, true); }; });
      $('#tambah', el).onclick = function () { formPengguna(null, peran, kelas); };
      if ($('#impor', el)) $('#impor', el).onclick = function () { formImpor(kelas); };
      tampil();
    });
  },
};

function formPengguna(u, peran, kelas) {
  var baru = !u;
  u = u || { peran: peran, aktif: true, kelasIds: [] };
  modal({
    judul: baru ? 'Tambah ' + PERAN_LABEL[peran].toLowerCase() : 'Ubah pengguna',
    lebar: true,
    isi: '<form class="form" id="form-u"><div class="row"><label class="field"><span>Nama lengkap</span><input class="input" name="nama" required maxlength="100" value="' + esc(u.nama || '') + '"></label>' +
      '<label class="field"><span>Username</span><input class="input" name="username" required maxlength="60" value="' + esc(u.username || '') + '" autocapitalize="none"><small>Huruf kecil/angka, mis. NIS atau email.</small></label></div>' +
      '<div class="row"><label class="field"><span>Peran</span><select class="input" name="peran">' + ['SISWA', 'TRAINER', 'ADMIN'].map(function (p) { return '<option value="' + p + '"' + (u.peran === p ? ' selected' : '') + '>' + PERAN_LABEL[p] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Telepon / WhatsApp</span><input class="input" name="telepon" maxlength="30" value="' + esc(u.telepon || '') + '"></label></div>' +
      '<div class="field" id="pilih-kelas"><span>Kelas yang diikuti</span><div class="checklist">' + (kelas.length ? kelas.map(function (k) {
        return '<label><input type="checkbox" name="kelasIds" data-array value="' + esc(k.id) + '"' + (u.kelasIds.indexOf(k.id) >= 0 ? ' checked' : '') + '><span>' + esc(k.nama) + ' <span class="muted small">' + esc(k.program || '') + '</span></span></label>';
      }).join('') : '<div class="empty">Belum ada kelas.</div>') + '</div></div>' +
      '<label class="field"><span>' + (baru ? 'Kata sandi awal (opsional)' : 'Kata sandi baru (opsional)') + '</span><input class="input" name="sandi" minlength="6" autocomplete="new-password"><small>' + (baru ? 'Kosongkan untuk dibuat otomatis.' : 'Kosongkan bila tidak diubah.') + ' Pengguna wajib menggantinya saat login.</small></label>' +
      '<label class="check"><input type="checkbox" name="aktif"' + (u.aktif ? ' checked' : '') + '><span>Akun aktif</span></label></form>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Simpan',
        aksi: function (m) {
          var form = $('#form-u', m.el);
          if (!form.reportValidity()) return false;
          var data = bacaForm(form);
          data.id = u.id;
          data.kelasIds = data.kelasIds || [];
          return rpc('admin.pengguna.simpan', data).then(function (r) {
            toast('Pengguna disimpan.', 'ok');
            renderView();
            if (r.sandiAwal) setTimeout(function () { tampilkanSandi(baru ? 'Akun dibuat' : 'Kata sandi diperbarui', [{ nama: data.nama, username: data.username.toLowerCase(), sandi: r.sandiAwal }]); }, 50);
          });
        },
      },
    ],
  });
  var sel = $('#form-u select[name=peran]');
  var sesuaikan = function () { $('#pilih-kelas').classList.toggle('hidden', sel.value !== 'SISWA'); };
  sel.onchange = sesuaikan;
  sesuaikan();
}

function hapusPengguna(u) {
  modal({
    judul: 'Hapus ' + u.nama,
    isi: '<p>Pilih tindakan:</p><ul style="margin:10px 0 0 18px;padding:0"><li><b>Nonaktifkan</b> — akun tidak bisa login, seluruh data (nilai, presensi) tetap tersimpan. Disarankan.</li>' +
      '<li style="margin-top:6px"><b>Hapus permanen</b> — akun dan ' + (u.peran === 'SISWA' ? 'seluruh jawaban & presensinya' : 'penugasannya di kelas & pola jadwal') + ' dihapus. Tidak dapat dibatalkan.</li></ul>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      { teks: 'Nonaktifkan', kelas: 'sec', aksi: function () { return rpc('admin.pengguna.hapus', { id: u.id }).then(function () { toast('Akun dinonaktifkan.', 'ok'); renderView(); }); } },
      {
        teks: 'Hapus permanen',
        kelas: 'danger',
        aksi: function () {
          return rpc('admin.pengguna.hapus', { id: u.id, permanen: true }).then(function () { toast('Pengguna dihapus permanen.', 'ok'); renderView(); });
        },
      },
    ],
  });
}

function formImpor(kelas) {
  modal({
    judul: 'Impor siswa massal',
    lebar: true,
    isi: '<p class="muted small">Satu siswa per baris: <b>nama; username; kelas; kata sandi</b>. Beberapa kelas dipisah <b>|</b>. Kata sandi boleh dikosongkan (dibuat otomatis). Bisa langsung ditempel dari Excel/Google Sheets.</p>' +
      '<code class="copy" style="margin:10px 0">Ahmad Fauzi; ahmad.fauzi; ' + esc(kelas[0] ? kelas[0].nama : 'X IPA 1') + '\nSiti Rahma; 2024002; ' + esc(kelas[0] ? kelas[0].nama : 'X IPA 1') + (kelas[1] ? '|' + esc(kelas[1].nama) : '') + '; rahasia123</code>' +
      '<textarea class="input" id="teks-impor" rows="10" placeholder="Tempel data siswa di sini…"></textarea>' +
      '<p class="muted small" style="margin-top:6px">Nama kelas tersedia: ' + (kelas.map(function (k) { return esc(k.nama); }).join(', ') || '(belum ada kelas)') + '</p>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Impor',
        aksi: function (m) {
          return rpc('admin.pengguna.impor', { teks: $('#teks-impor', m.el).value }).then(function (r) {
            renderView();
            if (r.galat.length) toast(r.galat.length + ' baris dilewati: ' + r.galat.slice(0, 3).join(' · '), 'err');
            if (r.dibuat.length) setTimeout(function () { tampilkanSandi(r.dibuat.length + ' siswa diimpor', r.dibuat); }, 50);
            else if (!r.galat.length) toast('Tidak ada data untuk diimpor.', 'err');
          });
        },
      },
    ],
  });
}

/* ---------------------------------------------------------------- Kelas */
VIEWS.kelas = {
  baca: function () { return [['admin.kelas'], ['admin.pengguna', { peran: 'TRAINER' }], ['admin.ruang']]; },
  render: function (el) {
    return Promise.all([rpc('admin.kelas'), rpc('admin.pengguna', { peran: 'TRAINER' }), rpc('admin.ruang')]).then(function (r) {
      var list = r[0];
      var trainer = r[1].filter(function (u) { return u.aktif; });
      var ruang = r[2];
      el.innerHTML = pageHead('Kelas', 'Kelompok belajar siswa beserta trainer pengampu dan cara penentuan ruangnya.', '<button class="btn" id="tambah">' + ikon('plus') + 'Tambah kelas</button>') +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Kelas</th><th>Trainer</th><th>Siswa</th><th>Ruang</th><th>Pola jadwal</th><th>Status</th><th></th></tr></thead><tbody>' +
        (list.length ? list.map(function (k, i) {
          return '<tr><td><b>' + esc(k.nama) + '</b><div class="muted small">' + esc([k.program, k.jenjang].filter(Boolean).join(' · ')) + '</div></td><td>' + (k.trainerNama.map(esc).join(', ') || '<span class="muted">–</span>') +
            '</td><td>' + k.jumlahSiswa + '</td><td>' + (k.modeRuang === 'TETAP' ? '<span class="badge b-info">Tetap: ' + esc(k.ruangTetapNama) + '</span>' : '<span class="badge b-brand">Rotasi</span>') +
            '</td><td>' + k.jumlahPola + '× / minggu' + (k.rotasiMapel.length ? '<div class="muted small">🔁 ' + k.rotasiMapel.length + ' mapel bergiliran</div>' : '') + '</td><td>' + (k.aktif ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge">Nonaktif</span>') + '</td>' +
            '<td class="right nowrap"><button class="btn sm sec" data-anggota="' + i + '">Anggota</button> <button class="btn sm out" data-ubah="' + i + '">Ubah</button> <button class="btn sm ghost" data-hapus="' + i + '" style="color:var(--danger)">Hapus</button></td></tr>';
        }).join('') : '<tr><td colspan="7">' + kosongHtml('Belum ada kelas.') + '</td></tr>') + '</tbody></table></div></div>';
      $('#tambah', el).onclick = function () { formKelas(null, trainer, ruang); };
      $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { formKelas(list[+b.dataset.ubah], trainer, ruang); }; });
      $all('[data-anggota]', el).forEach(function (b) { b.onclick = function () { formAnggota(list[+b.dataset.anggota]); }; });
      $all('[data-hapus]', el).forEach(function (b) {
        b.onclick = function () {
          var k = list[+b.dataset.hapus];
          modal({
            judul: 'Hapus kelas ' + k.nama,
            isi: alertHtml('Seluruh pola jadwal, pertemuan, presensi, materi, evaluasi, dan nilai kelas ini akan dihapus permanen. Siswa tetap ada tetapi dikeluarkan dari kelas ini. Untuk menyimpan data, nonaktifkan kelas saja.', 'err') +
              '<label class="field" style="margin-top:12px"><span>Ketik <b>' + esc(k.nama) + '</b> untuk konfirmasi</span><input class="input" id="konf"></label>',
            tombol: [
              { teks: 'Batal', kelas: 'out' },
              {
                teks: 'Hapus permanen',
                kelas: 'danger',
                aksi: function (m) {
                  return rpc('admin.kelas.hapus', { id: k.id, konfirmasi: $('#konf', m.el).value }).then(function () { toast('Kelas dihapus.', 'ok'); renderView(); });
                },
              },
            ],
          });
        };
      });
    });
  },
};

/** Pratinjau urutan mapel bergiliran per pekan (sama dengan logicPratinjauRotasi_ di server). */
function pratinjauRotasiHtml(urutan, perPekan) {
  if (!urutan.length) return '';
  perPekan = perPekan || 3;
  var jumlahPekan = Math.min(4, Math.max(2, Math.ceil(urutan.length / perPekan)));
  var baris = [];
  for (var w = 0; w < jumlahPekan; w++) {
    var isi = [];
    for (var i = 0; i < perPekan; i++) isi.push(urutan[(w * perPekan + i) % urutan.length]);
    baris.push('<li><b>Pekan ' + (w + 1) + ':</b> ' + isi.map(esc).join(' → ') + '</li>');
  }
  return '<div class="muted" style="margin-bottom:4px">Pratinjau dengan ' + perPekan + ' pertemuan bergiliran per pekan:</div><ul style="margin:0 0 0 18px">' + baris.join('') + '</ul>';
}

function formKelas(k, trainer, ruang) {
  k = k || { aktif: true, modeRuang: 'ROTASI', trainerIds: [], rotasiMapel: [] };
  modal({
    judul: k.id ? 'Ubah kelas' : 'Tambah kelas',
    lebar: true,
    isi: '<form class="form" id="form-k"><label class="field"><span>Nama kelas</span><input class="input" name="nama" required maxlength="100" value="' + esc(k.nama || '') + '" placeholder="mis. XII IPA 1 – UTBK"></label>' +
      '<div class="row"><label class="field"><span>Program</span><input class="input" name="program" value="' + esc(k.program || '') + '" placeholder="mis. Reguler, UTBK, Kedinasan"></label>' +
      '<label class="field"><span>Jenjang</span><input class="input" name="jenjang" value="' + esc(k.jenjang || '') + '" placeholder="mis. Kelas XII"></label></div>' +
      '<div class="field"><span>Trainer pengampu</span><div class="checklist">' + (trainer.length ? trainer.map(function (t) {
        return '<label><input type="checkbox" name="trainerIds" data-array value="' + esc(t.id) + '"' + (k.trainerIds.indexOf(t.id) >= 0 ? ' checked' : '') + '><span>' + esc(t.nama) + '</span></label>';
      }).join('') : '<div class="empty">Belum ada trainer. Tambahkan di menu Pengguna.</div>') + '</div><small>Trainer pengampu dapat mengunggah materi & evaluasi untuk kelas ini.</small></div>' +
      '<div class="row"><label class="field"><span>Penentuan ruang</span><select class="input" name="modeRuang" id="mode"><option value="ROTASI"' + (k.modeRuang !== 'TETAP' ? ' selected' : '') + '>Rotasi otomatis (bergiliran)</option><option value="TETAP"' + (k.modeRuang === 'TETAP' ? ' selected' : '') + '>Ruang tetap</option></select></label>' +
      '<label class="field" id="ruang-tetap"><span>Ruang tetap</span><select class="input" name="ruangTetapId">' + opsiHtml(ruang.filter(function (r) { return r.aktif; }), k.ruangTetapId, '— pilih ruang —') + '</select></label></div>' +
      '<div class="field"><span>Mata pelajaran bergiliran <span class="muted small">(opsional, untuk kelas reguler)</span></span>' +
      '<textarea class="input" name="rotasiMapel" id="rotasi-mapel" rows="2" placeholder="mis. Matematika, Fisika, Kimia, Biologi, Bahasa Inggris, Bahasa Indonesia">' + esc((k.rotasiMapel || []).join(', ')) + '</textarea>' +
      '<div class="actions" style="margin-top:6px"><button type="button" class="btn sm out" id="isi-reguler">Isi 6 mapel reguler</button><button type="button" class="linkbtn small" id="kosong-rotasi">Kosongkan</button></div>' +
      '<small>Pola jadwal kelas ini yang <b>mapelnya dikosongkan</b> bergiliran mengikuti urutan ini (pisahkan dengan koma). Trainer dipilih otomatis dari <b>Jadwal & Rotasi → Pengampu mapel</b>.</small>' +
      '<div class="small" id="pratinjau-rotasi" style="margin-top:8px"></div></div>' +
      '<label class="field" id="f-mulai-rotasi"><span>Pekan pertama rotasi</span><input class="input" type="date" name="mulaiRotasi" value="' + esc(k.mulaiRotasi || '') + '"><small>Pada pekan ini rotasi dimulai dari mapel pertama. Kosong = pekan ini.</small></label>' +
      '<label class="field"><span>Deskripsi</span><textarea class="input" name="deskripsi" rows="2">' + esc(k.deskripsi || '') + '</textarea></label>' +
      '<label class="check"><input type="checkbox" name="aktif"' + (k.aktif ? ' checked' : '') + '><span>Kelas aktif (kelas nonaktif tidak dijadwalkan)</span></label></form>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Simpan',
        aksi: function (m) {
          var form = $('#form-k', m.el);
          if (!form.reportValidity()) return false;
          var data = bacaForm(form);
          data.id = k.id;
          data.trainerIds = data.trainerIds || [];
          return rpc('admin.kelas.simpan', data).then(function (r) { toast('Kelas disimpan.' + ringkasSinkron(r.sinkron), 'ok'); renderView(); });
        },
      },
    ],
  });
  var mode = $('#mode');
  var sesuaikan = function () { $('#ruang-tetap').classList.toggle('hidden', mode.value !== 'TETAP'); };
  mode.onchange = sesuaikan;
  sesuaikan();
  var rotasi = $('#rotasi-mapel');
  var gambarRotasi = function () {
    var urutan = rotasi.value.split(/[,\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
    $('#pratinjau-rotasi').innerHTML = pratinjauRotasiHtml(urutan, k.jumlahPolaBergilir || 3);
    $('#f-mulai-rotasi').classList.toggle('hidden', !urutan.length);
  };
  rotasi.oninput = gambarRotasi;
  $('#isi-reguler').onclick = function () { rotasi.value = S.info.mapelReguler.join(', '); gambarRotasi(); };
  $('#kosong-rotasi').onclick = function () { rotasi.value = ''; gambarRotasi(); };
  gambarRotasi();
}

function formAnggota(k) {
  modalMenunggu('Anggota ' + k.nama, rpc('admin.pengguna', { peran: 'SISWA' }), function (siswa) {
    siswa = siswa.filter(function (s) { return s.aktif || s.kelasIds.indexOf(k.id) >= 0; });
    var m = modal({
      judul: 'Anggota ' + k.nama,
      lebar: true,
      isi: '<div class="toolbar"><input class="input grow" id="cari-a" placeholder="Cari siswa…"><span class="muted small"><b id="jml-a">0</b> dipilih</span></div><div class="checklist" style="max-height:420px">' +
        (siswa.length ? siswa.map(function (s) {
          return '<label data-nama="' + esc((s.nama + ' ' + s.username).toLowerCase()) + '"><input type="checkbox" value="' + esc(s.id) + '"' + (s.kelasIds.indexOf(k.id) >= 0 ? ' checked' : '') + '><span>' + esc(s.nama) + ' <span class="muted small">' + esc(s.username) + (s.kelasNama.length ? ' · ' + s.kelasNama.map(esc).join(', ') : '') + '</span></span></label>';
        }).join('') : '<div class="empty">Belum ada siswa.</div>') + '</div>',
      tombol: [
        { teks: 'Batal', kelas: 'out' },
        {
          teks: 'Simpan anggota',
          aksi: function (mm) {
            var ids = $all('.checklist input:checked', mm.el).map(function (c) { return c.value; });
            return rpc('admin.kelas.anggota', { kelasId: k.id, siswaIds: ids }).then(function (r) { toast('Anggota disimpan (' + r.jumlah + ' siswa).', 'ok'); renderView(); });
          },
        },
      ],
    });
    var hitung = function () { $('#jml-a', m.el).textContent = $all('.checklist input:checked', m.el).length; };
    $('.checklist', m.el).onchange = hitung;
    $('#cari-a', m.el).oninput = function () {
      var q = this.value.toLowerCase();
      $all('.checklist label', m.el).forEach(function (l) { l.classList.toggle('hidden', q && l.dataset.nama.indexOf(q) < 0); });
    };
    hitung();
  });
}

/* ---------------------------------------------------------------- Ruang */
VIEWS.ruang = {
  baca: function () { return [['admin.ruang']]; },
  render: function (el) {
    return rpc('admin.ruang').then(function (list) {
      el.innerHTML = pageHead('Ruang', 'Ruang utama dipakai bergiliran. Ruang cadangan hanya dipakai bila ruang utama tidak cukup untuk kelas yang belajar bersamaan.', '<button class="btn" id="tambah">' + ikon('plus') + 'Tambah ruang</button>') +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Urutan</th><th>Ruang</th><th>Kapasitas</th><th>Lokasi</th><th>Pertemuan mendatang</th><th>Status</th><th></th></tr></thead><tbody>' +
        (list.length ? list.map(function (r, i) {
          return '<tr><td>' + esc(r.urutan) + '</td><td><b>' + esc(r.nama) + '</b> ' + (r.cadangan ? '<span class="badge b-warn">Cadangan</span>' : '<span class="badge b-brand">Utama</span>') + '</td><td>' + (r.kapasitas ? r.kapasitas + ' orang' : '<span class="muted">tak dibatasi</span>') + '</td><td>' + esc(r.lokasi || '–') + '</td><td>' + r.pertemuanMendatang +
            '</td><td>' + (r.aktif ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge">Nonaktif</span>') + '</td><td class="right nowrap"><button class="btn sm out" data-ubah="' + i + '">Ubah</button> <button class="btn sm ghost" data-hapus="' + i + '" style="color:var(--danger)">Hapus</button></td></tr>';
        }).join('') : '<tr><td colspan="7">' + kosongHtml('Belum ada ruang.') + '</td></tr>') + '</tbody></table></div></div>' +
        '<p class="muted small" style="margin-top:10px">Contoh: 3 ruang utama + 1 ruang cadangan. Bila hanya 3 kelas belajar bersamaan, hanya ruang utama yang digilir. Bila 4 kelas, ruang cadangan ikut digilir. Kapasitas juga diperhitungkan: kelas hanya ditempatkan di ruang yang muat. Ruang nonaktif (mis. sedang diperbaiki) tidak dipakai dan pertemuannya dipindah otomatis.</p>';
      var form = function (r) {
        r = r || { aktif: true };
        modal({
          judul: r.id ? 'Ubah ruang' : 'Tambah ruang',
          isi: '<form class="form" id="form-r"><label class="field"><span>Nama ruang</span><input class="input" name="nama" required maxlength="80" value="' + esc(r.nama || '') + '"></label>' +
            '<div class="row"><label class="field"><span>Kapasitas</span><input class="input" type="number" name="kapasitas" min="0" value="' + esc(r.kapasitas === null || r.kapasitas === undefined ? '' : r.kapasitas) + '"><small>Kosong = tidak dibatasi</small></label>' +
            '<label class="field"><span>Urutan rotasi</span><input class="input" type="number" name="urutan" min="0" value="' + esc(r.urutan === null || r.urutan === undefined ? '' : r.urutan) + '"></label></div>' +
            '<label class="field"><span>Lokasi</span><input class="input" name="lokasi" value="' + esc(r.lokasi || '') + '" placeholder="mis. Lantai 2"></label>' +
            '<label class="check"><input type="checkbox" name="cadangan"' + (r.cadangan ? ' checked' : '') + '><span><b>Ruang cadangan</b><br><span class="muted small">Hanya dipakai bila ruang utama penuh, mis. saat ada 4 kelas pada jam yang sama.</span></span></label>' +
            '<label class="check"><input type="checkbox" name="aktif"' + (r.aktif ? ' checked' : '') + '><span>Ruang dapat dipakai</span></label></form>',
          tombol: [
            { teks: 'Batal', kelas: 'out' },
            {
              teks: 'Simpan',
              aksi: function (m) {
                var f = $('#form-r', m.el);
                if (!f.reportValidity()) return false;
                var data = bacaForm(f);
                data.id = r.id;
                return rpc('admin.ruang.simpan', data).then(function (res) { toast('Ruang disimpan.' + ringkasSinkron(res.sinkron), 'ok'); renderView(); });
              },
            },
          ],
        });
      };
      $('#tambah', el).onclick = function () { form(null); };
      $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { form(list[+b.dataset.ubah]); }; });
      $all('[data-hapus]', el).forEach(function (b) {
        b.onclick = function () {
          var r = list[+b.dataset.hapus];
          konfirmasi('Hapus ruang <b>' + esc(r.nama) + '</b>? ' + r.pertemuanMendatang + ' pertemuan mendatang akan dipindah ke ruang lain secara otomatis (bila tersedia).', { bahaya: true, ya: 'Hapus' }).then(function (ya) {
            if (ya) rpc('admin.ruang.hapus', { id: r.id }).then(function (res) { toast('Ruang dihapus.' + ringkasSinkron(res.sinkron), 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
          });
        };
      });
    });
  },
};

function ringkasSinkron(s) {
  if (!s) return '';
  return ' Jadwal diperbarui: ' + s.dibuat + ' dibuat, ' + s.diperbarui + ' diubah, ' + s.dihapus + ' dihapus' + (s.tanpaRuang ? ', ' + s.tanpaRuang + ' belum dapat ruang' : '') + '.';
}

/* ---------------------------------------------------------------- Jadwal & rotasi */
/** Permintaan data tab Pertemuan (dua pekan) dan tab Pola mingguan (daftar pilihan kelas, ruang & trainer). */
function saringPertemuan(params) {
  var senin = params.minggu || seninDari(hariIniLokal());
  return { dari: senin, sampai: tambahHari(senin, 13), kelasId: params.kelas || '', ruangId: params.ruang || '', trainerId: params.trainer || '' };
}
function rentangPola() { return { dari: hariIniLokal(), sampai: hariIniLokal() }; }

VIEWS['ADMIN:jadwal'] = {
  baca: function (params) {
    if (params.tab === 'pengampu') return [['admin.pengampu']];
    if (params.tab === 'pola') return [['admin.pola'], ['admin.pertemuan', rentangPola()]];
    return [['admin.pertemuan', saringPertemuan(params)]];
  },
  render: function (el, params) {
    var tab = params.tab || 'pertemuan';
    el.innerHTML = pageHead('Jadwal & Rotasi Ruang', 'Pola mingguan diubah menjadi pertemuan nyata, lalu ruang dirotasi otomatis tanpa bentrok. Perubahan manual dikunci 🔒 agar tidak tertimpa otomasi.',
      '<button class="btn out" data-go="unggah-jadwal">' + ikon('unggah') + 'Unggah dari Excel</button><button class="btn out" id="btn-buat">' + ikon('refresh') + 'Buat / perbarui jadwal</button>') +
      '<div class="tabs"><button data-tab="pertemuan" class="' + (tab === 'pertemuan' ? 'active' : '') + '">Pertemuan</button><button data-tab="pola" class="' + (tab === 'pola' ? 'active' : '') + '">Pola mingguan</button><button data-tab="pengampu" class="' + (tab === 'pengampu' ? 'active' : '') + '">Pengampu mapel</button></div><div id="isi-tab"></div>';
    $all('[data-tab]', el).forEach(function (b) { b.onclick = function () { go('jadwal', { tab: b.dataset.tab }, true); }; });
    $('#btn-buat', el).onclick = formBuatJadwal;
    $('[data-go]', el).onclick = function () { go('unggah-jadwal'); };
    if (tab === 'pengampu') return renderPengampu($('#isi-tab', el));
    return tab === 'pola' ? renderPola($('#isi-tab', el)) : renderPertemuan($('#isi-tab', el), params);
  },
};

function formBuatJadwal() {
  modal({
    judul: 'Buat / perbarui jadwal otomatis',
    isi: '<form class="form" id="form-gen"><p class="muted small">Pertemuan dibuat dari pola mingguan. Pertemuan yang dikunci, dibatalkan, atau sudah berpresensi tidak diubah.</p>' +
      '<div class="row"><label class="field"><span>Mulai tanggal</span><input class="input" type="date" name="mulai" value="' + hariIniLokal() + '" min="' + hariIniLokal() + '"></label>' +
      '<label class="field"><span>Jumlah minggu</span><input class="input" type="number" name="minggu" min="1" max="12" value="4"></label></div>' +
      '<label class="check"><input type="checkbox" name="rotasiUlang"><span><b>Rotasi ulang ruang</b> untuk pertemuan otomatis yang belum dikunci (mis. setelah menambah ruang). Siswa akan melihat ruang baru.</span></label></form>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Jalankan',
        aksi: function (m) {
          return rpc('admin.jadwal.buat', bacaForm($('#form-gen', m.el))).then(function (r) {
            toast('Jadwal ' + fmtTgl(r.dari, { tanpaHari: true }) + ' – ' + fmtTgl(r.sampai, { tanpaHari: true }) + ': ' + r.dibuat + ' dibuat, ' + r.diperbarui + ' diubah, ' + r.dihapus + ' dihapus' + (r.tanpaRuang ? ', ' + r.tanpaRuang + ' belum dapat ruang' : '') + '.', 'ok');
            renderView();
          });
        },
      },
    ],
  });
}

function renderPertemuan(el, params) {
  var senin = params.minggu || seninDari(hariIniLokal());
  var sampai = tambahHari(senin, 13);
  el.innerHTML = loadingHtml();
  return rpc('admin.pertemuan', saringPertemuan(params)).then(function (d) {
    var o = d.opsi;
    var hari = hariIniLokal();
    var filter = function (k, v) {
      var p = Object.assign({}, params, { tab: 'pertemuan', minggu: senin });
      p[k] = v;
      go('jadwal', p, true);
    };
    el.innerHTML = '<div class="toolbar"><button class="btn out sm" id="prev">←</button><b>' + fmtTgl(senin, { tanpaHari: true }) + ' – ' + fmtTgl(sampai, { tanpaHari: true }) + '</b><button class="btn out sm" id="next">→</button>' +
      '<button class="btn ghost sm" id="ini">Minggu ini</button><select class="input" id="f-kelas">' + opsiHtml(o.kelas, params.kelas || '', 'Semua kelas') + '</select>' +
      '<select class="input" id="f-ruang">' + opsiHtml(o.ruang, params.ruang || '', 'Semua ruang') + '</select><select class="input" id="f-trainer">' + opsiHtml(o.trainer, params.trainer || '', 'Semua trainer') + '</select>' +
      '<button class="btn sm" id="tambah">' + ikon('plus') + 'Pertemuan tambahan</button></div>' +
      (d.jumlahKonflik ? alertHtml('⚠️ Ada <b>' + d.jumlahKonflik + '</b> bentrok/kekurangan ruang pada rentang ini. Baris bertanda kuning perlu ditangani: ubah ruang/jam, tambah ruang, atau batalkan.', 'warn') + '<div style="height:12px"></div>' : '') +
      (d.pertemuan.length ? kelompokkanPerTanggal(d.pertemuan).map(function (g) {
        return '<div class="day-group"><h3>' + fmtTgl(g.tanggal) + (g.tanggal === hari ? ' · Hari ini' : '') + '</h3><div class="card"><div class="table-wrap"><table class="t kartu-hp"><tbody>' + g.items.map(function (m) {
          var i = d.pertemuan.indexOf(m);
          return '<tr class="' + (m.konflik.length ? 'hl' : '') + '"><td class="nowrap" style="width:110px"><b>' + esc(m.mulai) + '–' + esc(m.selesai) + '</b></td><td><b>' + esc(m.kelasNama) + '</b><div class="muted small">' + esc(m.mapel || '') + (m.trainerNama ? ' · ' + esc(m.trainerNama) : '') + '</div></td>' +
            '<td>' + (m.ruangNama ? '<b>' + esc(m.ruangNama) + '</b>' : '<span class="muted">—</span>') + '</td><td>' + badgeStatus(m.status) + ' ' + (m.jenis === 'PTS' ? '<span class="badge b-brand">🎓 PTS</span> ' : m.sumber === 'MANUAL' ? '<span class="badge b-accent">Manual</span> ' : m.sumber === 'UNGGAHAN' ? '<span class="badge b-info">Dari file</span> ' : '<span class="badge">Otomatis</span> ') +
            (m.terkunci ? '<span class="badge" title="Dikunci: tidak diubah otomasi">🔒</span> ' : '') + m.konflik.map(function (c) { return '<span class="badge b-warn">' + KONFLIK_LABEL[c] + '</span>'; }).join(' ') +
            (m.catatan ? '<div class="muted small">' + esc(m.catatan) + '</div>' : '') + '</td><td class="right nowrap">' + (m.jenis === 'PTS' ? '<button class="btn sm out" data-pts="' + esc(m.ptsId) + '">Kelola PTS</button>' : '<button class="btn sm out" data-ubah="' + i + '">Ubah</button>') + ' <button class="btn sm ghost" data-menu="' + i + '">Lainnya ▾</button></td></tr>';
        }).join('') + '</tbody></table></div></div></div>';
      }).join('') : '<div class="card">' + kosongHtml('Tidak ada pertemuan. Buat pola mingguan lalu klik "Buat / perbarui jadwal".') + '</div>');
    $('#prev', el).onclick = function () { filter('minggu', tambahHari(senin, -14)); };
    $('#next', el).onclick = function () { filter('minggu', tambahHari(senin, 14)); };
    $('#ini', el).onclick = function () { filter('minggu', ''); };
    $('#f-kelas', el).onchange = function () { filter('kelas', this.value); };
    $('#f-ruang', el).onchange = function () { filter('ruang', this.value); };
    $('#f-trainer', el).onchange = function () { filter('trainer', this.value); };
    $('#tambah', el).onclick = function () { formPertemuan(null, o, d.wa); };
    $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { formPertemuan(d.pertemuan[+b.dataset.ubah], o, d.wa); }; });
    $all('[data-menu]', el).forEach(function (b) { b.onclick = function () { menuPertemuan(d.pertemuan[+b.dataset.menu], d.wa); }; });
    $all('[data-pts]', el).forEach(function (b) { b.onclick = function () { go('pts', { id: b.dataset.pts }); }; });
  });
}

/** Kabar WhatsApp diaktifkan bawaan bila pertemuan berada dalam beberapa hari ke depan. */
function kabarWaBawaan(wa, tanggal) {
  return !!(wa && wa.aktif && wa.kabarPerubahan && tanggal >= wa.hariIni && tanggal <= tambahHari(wa.hariIni, wa.hariKabar));
}
/** Notifikasi aplikasi dicentang bawaan untuk pertemuan hari ini sampai 14 hari ke depan. */
function cekKabarAppHtml(tanggal, teks) {
  var hari = hariIniLokal();
  var dekat = tanggal >= hari && tanggal <= tambahHari(hari, 14);
  return '<label class="check" style="margin-top:12px"><input type="checkbox" id="kabari-app"' + (dekat ? ' checked' : '') + '><span>🔔 ' + teks +
    '<br><span class="muted small">Muncul di menu Notifikasi siswa dan trainer kelas.</span></span></label>';
}
function kabariAppDipilih(el) {
  var c = $('#kabari-app', el);
  return !!(c && c.checked);
}
function cekKabarWaHtml(wa, tanggal, teks, ket) {
  if (!wa || !wa.aktif) return '';
  return '<label class="check" style="margin-top:12px"><input type="checkbox" name="kabariWa" id="kabari-wa"' + (kabarWaBawaan(wa, tanggal) ? ' checked' : '') + '><span>💬 ' + teks +
    '<br><span class="muted small">' + (ket || 'Hanya untuk kelas yang sudah memiliki ID grup di menu WhatsApp.') + '</span></span></label>';
}
/** Kirim kabar yang baru diantrekan server, lalu laporkan hasilnya. */
function kirimKabarWa(ids, teksOk) {
  if (!ids || !ids.length) return Promise.resolve();
  return rpc('admin.wa.proses', { ids: ids }, { ringan: true }).then(function (r) {
    if (r.terkirim) toast(teksOk || 'Kabar terkirim ke grup WhatsApp.', 'ok');
    else toast('Kabar WhatsApp gagal: ' + ((r.rincian[0] || {}).alasan || 'periksa menu WhatsApp').replace(/\.$/, '') + '. Akan dicoba ulang otomatis.', 'err');
  }).catch(function (e) { toast('Kabar WhatsApp: ' + e.message, 'err'); });
}

function formPertemuan(m, o, wa) {
  var baru = !m;
  m = m || { tanggal: hariIniLokal(), mulai: '15:30', selesai: '17:00', ruangId: 'AUTO' };
  var kirim = function (modalEl, paksa) {
    var data = bacaForm($('#form-p', modalEl));
    data.id = m.id;
    data.paksa = !!paksa;
    data.kabariWa = !!($('#kabari-wa', modalEl) && $('#kabari-wa', modalEl).checked);
    data.kabariApp = kabariAppDipilih(modalEl);
    return rpc('admin.pertemuan.simpan', data).then(function (r) {
      if (r.perluKonfirmasi) {
        return konfirmasi('Terdapat bentrok:<ul style="margin:8px 0 0 18px">' + r.konflik.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul><p style="margin-top:8px">Tetap simpan?</p>', { ya: 'Tetap simpan', bahaya: true }).then(function (ya) {
          if (!ya) return false;
          return kirim(modalEl, true);
        });
      }
      toast(baru ? 'Pertemuan tambahan dibuat.' : 'Pertemuan diperbarui & dikunci dari otomasi.', 'ok');
      renderView();
      kirimKabarWa(r.waIds);
    });
  };
  modal({
    judul: baru ? 'Pertemuan tambahan' : 'Ubah pertemuan',
    lebar: true,
    isi: (baru ? '' : alertHtml('Perubahan manual akan <b>mengunci</b> pertemuan ini sehingga tidak diubah oleh otomasi. Gunakan "Buka kunci" untuk mengembalikannya ke pola.', 'info') + '<div style="height:12px"></div>') +
      '<form class="form" id="form-p"><div class="row"><label class="field"><span>Kelas</span><select class="input" name="kelasId" required>' + opsiHtml(o.kelas, m.kelasId) + '</select></label>' +
      '<label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" value="' + esc(m.mapel || '') + '"></label></div>' +
      '<div class="row"><label class="field"><span>Tanggal</span><input class="input" type="date" name="tanggal" required value="' + esc(m.tanggal) + '"></label>' +
      '<label class="field"><span>Mulai</span><input class="input" type="time" name="mulai" required value="' + esc(m.mulai) + '"></label>' +
      '<label class="field"><span>Selesai</span><input class="input" type="time" name="selesai" required value="' + esc(m.selesai) + '"></label></div>' +
      '<div class="row"><label class="field"><span>Trainer</span><select class="input" name="trainerId"><option value="AUTO"' + (baru ? ' selected' : '') + '>Otomatis sesuai pengampu mapel</option><option value=""' + (!baru && !m.trainerId ? ' selected' : '') + '>— belum ditentukan —</option>' +
      o.trainer.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === m.trainerId ? ' selected' : '') + '>' + esc(t.nama) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Ruang</span><select class="input" name="ruangId"><option value="AUTO"' + (m.ruangId === 'AUTO' ? ' selected' : '') + '>Pilih otomatis (ruang kosong)</option>' + opsiHtml(o.ruang, m.ruangId === 'AUTO' ? '' : m.ruangId, '— tanpa ruang —') + '</select></label></div>' +
      '<label class="field"><span>Catatan</span><input class="input" name="catatan" value="' + esc(m.catatan || '') + '" placeholder="mis. Pengganti pertemuan 12 Des"></label></form>' +
      cekKabarAppHtml(m.tanggal, baru ? 'Beri tahu kelas lewat notifikasi aplikasi' : 'Beri tahu kelas lewat notifikasi aplikasi bila jam, tanggal, ruang, atau trainer berubah') +
      cekKabarWaHtml(wa, m.tanggal, baru ? 'Kabari grup WhatsApp kelas tentang pertemuan tambahan ini' : 'Kabari grup WhatsApp kelas bila jam, tanggal, ruang, atau trainer berubah'),
    tombol: [{ teks: 'Batal', kelas: 'out' }, { teks: 'Simpan', aksi: function (md) { return kirim(md.el, false); } }],
  });
}

function menuPertemuan(m, wa) {
  var kabari = function (md) { var c = $('#kabari-wa', md.el); return !!(c && c.checked); };
  var aksi = function (a, extra) {
    return function (md) {
      var data = Object.assign({ id: m.id, aksi: a, kabariWa: md ? kabari(md) : false, kabariApp: md ? kabariAppDipilih(md.el) : false }, extra || {});
      return rpc('admin.pertemuan.status', data).then(function (r) {
        toast('Pertemuan diperbarui.' + ringkasSinkron(r.sinkron), 'ok');
        renderView();
        kirimKabarWa(r.waIds);
      });
    };
  };
  var pts = m.jenis === 'PTS';
  var bergrup = pts ? !!(wa && wa.aktif) : wa && wa.kelasBergrup && wa.kelasBergrup[m.kelasId];
  var tombol = [{ teks: 'Tutup', kelas: 'out' }];
  if (pts) tombol.push({ teks: '🎓 Kelola di Request PTS', kelas: 'sec', aksi: function () { go('pts', { id: m.ptsId }); } });
  if (!pts && m.status !== 'BATAL' && m.tanggal >= hariIniLokal()) tombol.push({ teks: '🔔 Kirim notifikasi', kelas: 'sec', aksi: function () { go('notifikasi', { tab: 'kirim', kelas: m.kelasId, tanggal: m.tanggal }); } });
  if (!pts && bergrup && m.status === 'TERJADWAL') tombol.push({ teks: '💬 Kirim pengingat', kelas: 'sec', aksi: function (md) { md.tutup(); kirimPengingatWa(m); return false; } });
  if (m.status === 'BATAL') tombol.push({ teks: 'Aktifkan kembali', kelas: 'sec', aksi: aksi('AKTIFKAN') });
  else tombol.push({ teks: 'Batalkan pertemuan', kelas: 'danger', aksi: function (md) { return aksi('BATAL', { alasan: $('#alasan', md.el).value })(md); } });
  if (m.status !== 'SELESAI' && m.status !== 'BATAL') tombol.push({ teks: 'Tandai selesai', kelas: 'sec', aksi: aksi('SELESAI') });
  if (pts) {
    // Sesi PTS selalu terkunci.
  } else if (m.terkunci) tombol.push({ teks: 'Buka kunci', kelas: 'out', aksi: aksi('BUKA_KUNCI') });
  else tombol.push({ teks: 'Kunci', kelas: 'out', aksi: aksi('KUNCI') });
  if (!m.slotId || m.sumber === 'MANUAL') {
    tombol.push({
      teks: 'Hapus',
      kelas: 'danger',
      aksi: function () { return rpc('admin.pertemuan.hapus', { id: m.id }).then(function () { toast(pts ? 'Sesi dihapus; permintaan PTS kembali menunggu dijadwalkan.' : 'Pertemuan dihapus.', 'ok'); renderView(); }); },
    });
  }
  modal({
    judul: m.kelasNama + ' · ' + fmtTgl(m.tanggal) + ' ' + m.mulai,
    isi: '<p class="muted small">' + esc(m.mapel || '') + ' · ' + esc(m.trainerNama || 'tanpa trainer') + ' · ' + esc(m.ruangNama || 'tanpa ruang') + '</p>' +
      (pts ? '<p class="small" style="margin-top:12px">Sesi <b>Private Tutoring Session</b>. Ubah waktu, trainer, atau ruang dari menu <b>Request PTS</b>. Menghapus sesi mengembalikan permintaannya ke status menunggu.</p>' :
        '<ul class="small" style="margin:12px 0 0 18px;padding:0"><li><b>Batalkan</b>: pertemuan ditiadakan (mis. libur) dan tidak dibuat ulang otomatis.</li><li><b>Kunci</b>: otomasi tidak akan mengubah pertemuan ini.</li><li><b>Buka kunci</b>: kembali mengikuti pola mingguan & rotasi otomatis.</li></ul>') +
      (m.status !== 'BATAL' ? '<label class="field" style="margin-top:12px"><span>Alasan pembatalan (opsional)</span><input class="input" id="alasan" placeholder="mis. Libur nasional"></label>' : '') +
      (pts ? '<p class="muted small" style="margin-top:12px">🔔 Siswa dan trainer sesi ini otomatis menerima notifikasi bila sesi dibatalkan atau diaktifkan kembali.</p>'
        : cekKabarAppHtml(m.tanggal, m.status === 'BATAL' ? 'Beri tahu kelas lewat notifikasi aplikasi bila pertemuan diaktifkan kembali' : 'Beri tahu kelas lewat notifikasi aplikasi bila pertemuan dibatalkan')) +
      (bergrup ? (pts ? cekKabarWaHtml(wa, m.tanggal, m.status === 'BATAL' ? 'Kabari siswa bila sesi diaktifkan kembali' : 'Kabari siswa bila sesi dibatalkan', 'Dikirim ke nomor WhatsApp siswa (bila sudah diisi di profilnya).')
        : cekKabarWaHtml(wa, m.tanggal, m.status === 'BATAL' ? 'Kabari grup WhatsApp bila pertemuan diaktifkan kembali' : 'Kabari grup WhatsApp bila pertemuan dibatalkan')) : ''),
    tombol: tombol,
  });
}

/** Kirim pengingat satu pertemuan sekarang, dengan pratinjau yang dapat disunting. */
function kirimPengingatWa(m) {
  var md = modal({
    judul: 'Kirim pengingat WhatsApp',
    lebar: true,
    isi: '<p class="muted small" style="margin-bottom:8px">' + esc(m.kelasNama) + ' · ' + fmtTgl(m.tanggal) + ' ' + esc(m.mulai) + '</p>' +
      '<div class="seg" style="margin-bottom:10px"><label><input type="radio" name="jenis-wa" value="HARI_H" checked><span>Gaya hari-H</span></label><label><input type="radio" name="jenis-wa" value="H1"><span>Gaya H-1</span></label></div>' +
      '<textarea class="input" id="isi-wa" rows="10">Memuat…</textarea><p class="muted small" style="margin-top:6px">Teks dapat diubah sebelum dikirim. *teks* = tebal di WhatsApp.</p>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Kirim sekarang',
        aksi: function (mm) {
          return rpc('admin.wa.kirim', { pertemuanId: m.id, jenis: $('input[name="jenis-wa"]:checked', mm.el).value, pesan: $('#isi-wa', mm.el).value }).then(function (r) {
            if (r.terkirim) toast('Pengingat terkirim ke grup ' + m.kelasNama + '.', 'ok');
            else { toast('Gagal mengirim: ' + ((r.rincian[0] || {}).alasan || '') , 'err'); return false; }
          });
        },
      },
    ],
  });
  var muat = function () {
    var jenis = $('input[name="jenis-wa"]:checked', md.el).value;
    rpc('admin.wa.pratinjau', { pertemuanId: m.id, jenis: jenis }).then(function (r) { $('#isi-wa', md.el).value = r.pesan; }).catch(function (e) { toast(e.message, 'err'); });
  };
  $all('input[name="jenis-wa"]', md.el).forEach(function (r) { r.onchange = muat; });
  muat();
}

function renderPola(el) {
  el.innerHTML = loadingHtml();
  return Promise.all([rpc('admin.pola'), rpc('admin.pertemuan', rentangPola())]).then(function (r) {
    var list = r[0];
    var o = r[1].opsi;
    el.innerHTML = '<div class="toolbar"><span class="muted grow">Pola berulang setiap minggu. Setiap perubahan langsung memperbarui jadwal mendatang (bila sinkron otomatis aktif).</span><button class="btn" id="tambah">' + ikon('plus') + 'Tambah pola</button></div>' +
      '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Kelas</th><th>Hari</th><th>Jam</th><th>Mata pelajaran</th><th>Trainer</th><th>Status</th><th></th></tr></thead><tbody>' +
      (list.length ? list.map(function (s, i) {
        return '<tr><td><b>' + esc(s.kelasNama) + '</b></td><td>' + esc(s.hariNama) + '</td><td class="nowrap">' + esc(s.mulai) + '–' + esc(s.selesai) + '</td><td>' + (s.bergilir ? '<span class="badge b-brand" title="Mengikuti urutan mapel bergiliran kelas">🔁 Bergiliran</span>' : esc(s.mapel || '–')) + '</td><td>' + (s.trainerNama ? esc(s.trainerNama) : '<span class="muted">Otomatis (pengampu)</span>') +
          '</td><td>' + (s.aktif ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge">Nonaktif</span>') + '</td><td class="right nowrap"><button class="btn sm out" data-ubah="' + i + '">Ubah</button> <button class="btn sm ghost" data-hapus="' + i + '" style="color:var(--danger)">Hapus</button></td></tr>';
      }).join('') : '<tr><td colspan="7">' + kosongHtml('Belum ada pola jadwal. Contoh: Kelas X-A, Senin 15:30–17:00, Matematika.') + '</td></tr>') + '</tbody></table></div></div>';
    var form = function (s) {
      s = s || { hari: 1, mulai: '15:30', selesai: '17:00', aktif: true };
      modal({
        judul: s.id ? 'Ubah pola' : 'Tambah pola mingguan',
        isi: '<form class="form" id="form-s"><label class="field"><span>Kelas</span><select class="input" name="kelasId" required>' + opsiHtml(o.kelas, s.kelasId) + '</select></label>' +
          '<div class="row"><label class="field"><span>Hari</span><select class="input" name="hari">' + [1, 2, 3, 4, 5, 6, 7].map(function (h) { return '<option value="' + h + '"' + (s.hari === h ? ' selected' : '') + '>' + HARI_PANJANG[h] + '</option>'; }).join('') + '</select></label>' +
          '<label class="field"><span>Mulai</span><input class="input" type="time" name="mulai" required value="' + esc(s.mulai) + '"></label><label class="field"><span>Selesai</span><input class="input" type="time" name="selesai" required value="' + esc(s.selesai) + '"></label></div>' +
          '<div class="row"><label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" value="' + esc(s.mapel || '') + '" placeholder="Kosongkan = bergiliran" list="dl-mapel"><small>Kosongkan bila kelas memakai mapel bergiliran.</small></label>' +
          '<label class="field"><span>Trainer</span><select class="input" name="trainerId">' + opsiHtml(o.trainer, s.trainerId, 'Otomatis sesuai pengampu mapel') + '</select></label></div>' +
          '<datalist id="dl-mapel">' + S.info.mapelReguler.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' +
          '<label class="check"><input type="checkbox" name="aktif"' + (s.aktif ? ' checked' : '') + '><span>Aktif</span></label></form>',
        tombol: [
          { teks: 'Batal', kelas: 'out' },
          {
            teks: 'Simpan',
            aksi: function (m) {
              var f = $('#form-s', m.el);
              if (!f.reportValidity()) return false;
              var data = bacaForm(f);
              data.id = s.id;
              return rpc('admin.pola.simpan', data).then(function (res) { toast('Pola disimpan.' + ringkasSinkron(res.sinkron), 'ok'); renderView(); });
            },
          },
        ],
      });
    };
    $('#tambah', el).onclick = function () {
      if (!o.kelas.length) return toast('Tambahkan kelas terlebih dahulu.', 'err');
      form(null);
    };
    $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { form(list[+b.dataset.ubah]); }; });
    $all('[data-hapus]', el).forEach(function (b) {
      b.onclick = function () {
        var s = list[+b.dataset.hapus];
        konfirmasi('Hapus pola <b>' + esc(s.kelasNama) + ' · ' + esc(s.hariNama) + ' ' + esc(s.mulai) + '</b>? Pertemuan mendatang dari pola ini (yang belum dikunci/berpresensi) ikut dihapus.', { bahaya: true, ya: 'Hapus' }).then(function (ya) {
          if (ya) rpc('admin.pola.hapus', { id: s.id }).then(function (res) { toast('Pola dihapus.' + ringkasSinkron(res.sinkron), 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
        });
      };
    });
  });
}

/* ---------------------------------------------------------------- Pengampu mapel */
function renderPengampu(el) {
  el.innerHTML = loadingHtml();
  return rpc('admin.pengampu').then(function (d) {
    el.innerHTML = '<div class="toolbar"><span class="muted grow">Trainer yang dijadwalkan otomatis untuk setiap mata pelajaran. Jenjang kosong = berlaku untuk semua jenjang; pengampu khusus jenjang didahulukan.</span>' +
      (d.pengampu.length ? '' : '<button class="btn out" id="data-awal">Isi data awal Nura</button>') + '<button class="btn" id="tambah">' + ikon('plus') + 'Tambah pengampu</button></div>' +
      '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Mata pelajaran</th><th>Jenjang</th><th>Trainer</th><th></th></tr></thead><tbody>' +
      (d.pengampu.length ? d.pengampu.map(function (x, i) {
        return '<tr><td><b>' + esc(x.mapel) + '</b></td><td>' + (x.jenjang ? esc(x.jenjang) : '<span class="muted">Semua jenjang</span>') + '</td><td>' + esc(x.trainerNama || '(trainer dihapus)') + '</td>' +
          '<td class="right nowrap"><button class="btn sm out" data-ubah="' + i + '">Ubah</button> <button class="btn sm ghost" data-hapus="' + i + '" style="color:var(--danger)">Hapus</button></td></tr>';
      }).join('') : '<tr><td colspan="4">' + kosongHtml('Belum ada pengampu. Contoh: Matematika → Mr. Asmar; Bahasa Inggris (Kelas XII) → Riana.') + '</td></tr>') +
      '</tbody></table></div></div>' +
      '<p class="muted small" style="margin-top:10px">Dipakai untuk pola jadwal yang trainernya "Otomatis", termasuk mapel bergiliran pada kelas reguler, serta usulan trainer untuk permintaan PTS. Trainer yang dijadwalkan otomatis juga ditambahkan sebagai pengampu kelas agar dapat mengunggah materi & evaluasi.</p>';
    var form = function (x) {
      x = x || {};
      modal({
        judul: x.id ? 'Ubah pengampu' : 'Tambah pengampu mapel',
        isi: '<form class="form" id="form-g"><label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" required list="dl-mapel-g" value="' + esc(x.mapel || '') + '"></label>' +
          '<label class="field"><span>Jenjang</span><input class="input" name="jenjang" list="dl-jenjang-g" value="' + esc(x.jenjang || '') + '" placeholder="Kosong = semua jenjang"><small>Isi bila trainer berbeda per jenjang, mis. Bahasa Inggris Kelas XII.</small></label>' +
          '<label class="field"><span>Trainer</span><select class="input" name="trainerId" required>' + opsiHtml(d.trainer, x.trainerId, '— pilih trainer —') + '</select></label>' +
          '<datalist id="dl-mapel-g">' + d.mapelReguler.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' +
          '<datalist id="dl-jenjang-g">' + d.jenjang.map(function (j) { return '<option value="' + esc(j) + '">'; }).join('') + '</datalist></form>',
        tombol: [
          { teks: 'Batal', kelas: 'out' },
          {
            teks: 'Simpan',
            aksi: function (m) {
              var f = $('#form-g', m.el);
              if (!f.reportValidity()) return false;
              var data = bacaForm(f);
              data.id = x.id;
              return rpc('admin.pengampu.simpan', data).then(function (r) { toast('Pengampu disimpan.' + ringkasSinkron(r.sinkron), 'ok'); renderView(); });
            },
          },
        ],
      });
    };
    $('#tambah', el).onclick = function () { form(null); };
    if ($('#data-awal', el)) $('#data-awal', el).onclick = isiDataAwalNura;
    $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { form(d.pengampu[+b.dataset.ubah]); }; });
    $all('[data-hapus]', el).forEach(function (b) {
      b.onclick = function () {
        var x = d.pengampu[+b.dataset.hapus];
        konfirmasi('Hapus pengampu <b>' + esc(x.mapel) + (x.jenjang ? ' (' + esc(x.jenjang) + ')' : '') + '</b>? Pertemuan otomatis mendatang untuk mapel ini akan kehilangan trainernya.', { bahaya: true, ya: 'Hapus' }).then(function (ya) {
          if (ya) rpc('admin.pengampu.hapus', { id: x.id }).then(function (r) { toast('Pengampu dihapus.' + ringkasSinkron(r.sinkron), 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
        });
      };
    });
  });
}

/* ---------------------------------------------------------------- Pengaturan & otomasi */
/** Kartu "Pembaca Google Drive": keadaan OCR (scan & foto soal) di server, dan cara menyalakannya bila belum aktif. */
function pasangKartuDrive(wadah) {
  if (!wadah) return;
  var isi = function (html) {
    wadah.innerHTML = '<div class="card" id="kartu-drive"><div class="card-head"><h2>Pembaca Google Drive</h2></div><div class="card-body stack small">' +
      '<p>Dipakai <b>CBT otomatis</b> untuk membaca hasil scan dan foto soal (OCR), juga untuk file ODT/RTF dan unggahan di atas 10 MB. PDF, Word, dan Excel yang teksnya dapat disorot dibaca tanpa layanan ini.</p>' + html + '</div></div>';
  };
  var periksa = function (ulang) {
    return rpc('trainer.soal.layanan', { ulang: !!ulang }).then(function (r) {
      if (r.aktif) {
        isi('<p><span class="badge b-ok">Aktif</span> Hasil scan dan foto soal dapat dibaca.</p>');
        return r;
      }
      isi((/Drive API/.test(r.pesan)
        ? '<p><span class="badge b-warn">Belum aktif</span> Pembaruan server otomatis akan mencoba menyalakannya. Bila tetap belum aktif, nyalakan sekali dengan akun Google pemasang LMS:</p>' +
          '<ol class="langkah-server"><li>Buka ' + (r.editor ? '<a href="' + esc(r.editor) + '" target="_blank" rel="noopener">editor Apps Script</a>' : 'editor Apps Script') + ' (lebih mudah dari laptop).</li>' +
          (r.terpasang ? '<li>Di kolom kiri, bagian <b>Layanan</b>, klik <b>⋮</b> di samping <b>Drive</b> lalu <b>Hapus</b>. Layanannya sudah ada tetapi belum menyala, jadi perlu ditambahkan ulang.</li>' : '') +
          '<li>Di kolom kiri, klik <b>+</b> di samping <b>Layanan</b>.</li><li>Pilih <b>Drive API</b>, lalu klik <b>Tambahkan</b>.</li><li>Kembali ke sini dan tekan <b>Periksa lagi</b>.</li></ol>'
        : '<p><span class="badge b-danger">Bermasalah</span> ' + esc(r.pesan) + '</p>') +
        '<div class="actions"><button type="button" class="btn sec sm" data-periksa-drive>Periksa lagi</button></div>');
      $('[data-periksa-drive]', wadah).onclick = function () {
        sibuk(this, function () {
          return periksa(true).then(function (x) { toast(x.aktif ? 'Pembaca Google Drive aktif.' : 'Pembaca Google Drive masih belum aktif.', x.aktif ? 'ok' : 'err'); });
        });
      };
      return r;
    });
  };
  if (serverSebelum('1.13.0')) { wadah.parentNode.removeChild(wadah); return; }
  isi('<p class="muted">Memeriksa…</p>');
  periksa().catch(function (e) { isi('<p class="muted">Keadaannya tidak dapat diperiksa: ' + esc(e.message) + '</p>'); });
}

VIEWS.pengaturan = {
  baca: function () { return [['admin.pengaturan'], ['admin.log', { batas: 100 }]]; },
  render: function (el) {
    return Promise.all([rpc('admin.pengaturan'), rpc('admin.log', { batas: 100 })]).then(function (r) {
      var p = r[0].pengaturan;
      var o = r[0].otomasi;
      var info = r[0].info;
      var log = r[1];
      var jamOpsi = function (pilih) { var s = ''; for (var h = 0; h < 24; h++) s += '<option value="' + h + '"' + (h === pilih ? ' selected' : '') + '>' + String(h).padStart(2, '0') + ':00</option>'; return s; };
      el.innerHTML = pageHead('Pengaturan & Otomasi', 'Atur perilaku aplikasi dan tugas otomatis.') +
        '<div class="grid g2"><div class="card"><div class="card-head"><h2>Umum & jadwal</h2></div><div class="card-body"><form class="form" id="form-set">' +
        '<label class="field"><span>Nama lembaga</span><input class="input" name="namaLembaga" required value="' + esc(p.namaLembaga) + '"></label>' +
        '<div class="row"><label class="field"><span>Jadwal dibuat untuk</span><select class="input" name="mingguKeDepan">' + [1, 2, 3, 4, 6, 8, 12].map(function (n) { return '<option value="' + n + '"' + (n === p.mingguKeDepan ? ' selected' : '') + '>' + n + ' minggu ke depan</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>Rotasi ruang</span><select class="input" name="unitRotasi"><option value="MINGGUAN"' + (p.unitRotasi === 'MINGGUAN' ? ' selected' : '') + '>Berganti setiap minggu</option><option value="PERTEMUAN"' + (p.unitRotasi === 'PERTEMUAN' ? ' selected' : '') + '>Berganti setiap pertemuan</option></select></label></div>' +
        '<label class="field"><span>KKM bawaan evaluasi baru</span><input class="input" type="number" name="kkmDefault" min="0" max="100" value="' + esc(p.kkmDefault) + '"></label>' +
        '<label class="field"><span>Ekstensi yang diblokir</span><input class="input" name="ekstensiDiblokir" value="' + esc((p.ekstensiDiblokir || []).join(', ')) + '" placeholder="kosong = semua jenis file boleh"><small>Contoh: exe, bat, apk. Ukuran file unggahan tidak dibatasi; file besar dikirim bertahap ke Google Drive.</small></label>' +
        '<label class="check"><input type="checkbox" name="sinkronOtomatis"' + (p.sinkronOtomatis ? ' checked' : '') + '><span>Perbarui jadwal otomatis setiap kali pola/ruang/kelas diubah</span></label>' +
        '<label class="check"><input type="checkbox" name="tandaiSelesaiOtomatis"' + (p.tandaiSelesaiOtomatis ? ' checked' : '') + '><span>Tandai pertemuan yang sudah lewat sebagai selesai (pemeliharaan harian)</span></label>' +
        '<h3 style="margin-top:6px">🎓 Private Tutoring Session (PTS)</h3>' +
        '<label class="check"><input type="checkbox" name="ptsAktif" id="pts-aktif"' + (p.pts.aktif ? ' checked' : '') + '><span>Siswa dapat mengajukan PTS dari aplikasi</span></label>' +
        '<label class="field"><span>Keterangan untuk siswa</span><textarea class="input" name="ptsInfo" rows="3" maxlength="1000" placeholder="mis. Biaya PTS Rp75.000/sesi, dibayar di front office. Permintaan dikonfirmasi maksimal 1×24 jam.">' + esc(p.pts.info) + '</textarea><small>Tampil di halaman Request PTS siswa.</small></label>' +
        '<h3 style="margin-top:6px">🔔 Notifikasi</h3>' +
        '<label class="check"><input type="checkbox" name="notifWaTrainer"' + (p.notif.waTrainer ? ' checked' : '') + '><span>Trainer boleh meneruskan notifikasi ke grup WhatsApp kelasnya<br><span class="muted small">Berlaku bila pengingat WhatsApp aktif. Admin selalu boleh.</span></span></label>' +
        '<label class="field"><span>Simpan notifikasi selama</span><select class="input" name="notifSimpanHari">' + [30, 60, 90, 180, 365].map(function (n) { return '<option value="' + n + '"' + (n === p.notif.simpanHari ? ' selected' : '') + '>' + n + ' hari</option>'; }).join('') +
        ([30, 60, 90, 180, 365].indexOf(p.notif.simpanHari) < 0 ? '<option value="' + p.notif.simpanHari + '" selected>' + p.notif.simpanHari + ' hari</option>' : '') + '</select><small>Notifikasi yang lebih lama dihapus oleh pemeliharaan harian.</small></label>' +
        (p.notif.pengingat ? '<p class="small">⏰ Pengingat les otomatis: <b>' + (p.notif.pengingat.aktif ? labelMenit(p.notif.pengingat.menit) + ' sebelum kelas dimulai' : 'nonaktif') + '</b> · <button type="button" class="linkbtn" id="ke-pengingat">Atur di Notifikasi → Pengingat les</button></p>' : '') +
        '<div><button class="btn" type="submit">Simpan pengaturan</button></div></form></div></div>' +
        '<div class="stack">' + kartuVersiHtml() + '<div id="wadah-drive"></div><div class="card"><div class="card-head"><h2>Otomasi terjadwal</h2></div><div class="card-body"><form class="form" id="form-oto">' +
        '<label class="check"><input type="checkbox" name="mingguan"' + (o.mingguan ? ' checked' : '') + '><span><b>Buat jadwal & rotasi ruang mingguan</b><br><span class="muted small">Menambah pertemuan untuk minggu-minggu ke depan sesuai pola.</span></span></label>' +
        '<div class="row"><label class="field"><span>Hari</span><select class="input" name="hariMingguan">' + [1, 2, 3, 4, 5, 6, 7].map(function (h) { return '<option value="' + h + '"' + (h === o.hariMingguan ? ' selected' : '') + '>' + HARI_PANJANG[h] + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>Jam (perkiraan)</span><select class="input" name="jamMingguan">' + jamOpsi(o.jamMingguan) + '</select></label></div>' +
        '<label class="check"><input type="checkbox" name="harian"' + (o.harian ? ' checked' : '') + '><span><b>Pemeliharaan harian</b><br><span class="muted small">Menandai pertemuan selesai, menutup kuis yang waktunya habis, membersihkan sesi & log.</span></span></label>' +
        '<label class="field"><span>Jam (perkiraan)</span><select class="input" name="jamHarian">' + jamOpsi(o.jamHarian) + '</select></label>' +
        '<div class="actions"><button class="btn" type="submit">Simpan otomasi</button><button class="btn out" type="button" data-jalankan="mingguan">Jalankan jadwal sekarang</button><button class="btn out" type="button" data-jalankan="harian">Jalankan pemeliharaan</button></div>' +
        '<p class="muted small">Terakhir berjalan — mingguan: ' + (o.terakhirMingguan ? fmtWaktu(o.terakhirMingguan) : '–') + ' · harian: ' + (o.terakhirHarian ? fmtWaktu(o.terakhirHarian) : '–') + '</p>' +
        (o.berkala !== undefined ? '<p class="muted small">Pengingat les & WhatsApp: <b>' + (o.berkala ? 'aktif' : 'tidak aktif') + '</b>' + (o.terakhirBerkala ? ' · terakhir ' + fmtWaktu(o.terakhirBerkala) : '') + '</p>' : '') +
        '</form></div></div>' +
        '<div class="card"><div class="card-head"><h2>Data awal Nura Education</h2></div><div class="card-body stack small">' +
        '<p>Membuat akun 7 trainer (Mr. Miswar, Mr. Asmar, Ms. Wahyuni, Mr. Yoga, Riana, Ms. Novita, Ms. Meylissa), ruang Ruang 1, Ruang 4, Teras Cafe (utama) & Ruang 2 (cadangan), serta pengampu tiap mapel. Aman dijalankan ulang.</p>' +
        '<div class="actions"><button class="btn sec sm" type="button" id="data-awal">Isi data awal Nura</button></div></div></div>' +
        '<div class="card"><div class="card-head"><h2>Data & penanganan manual</h2></div><div class="card-body stack small">' +
        '<p>Semua data tersimpan di Google Spreadsheet dan dapat diperiksa/diedit langsung bila diperlukan. Menu <b>Nura LMS</b> di Spreadsheet menyediakan tombol jadwal & pemeliharaan.</p>' +
        '<div class="actions">' + (info.spreadsheetUrl ? '<a class="btn sec sm" target="_blank" rel="noopener" href="' + esc(info.spreadsheetUrl) + '">' + ikon('sheet') + 'Buka database</a>' : '') +
        (info.folderUrl ? '<a class="btn sec sm" target="_blank" rel="noopener" href="' + esc(info.folderUrl) + '">' + ikon('ext') + 'Folder file Drive</a>' : '') + '</div>' +
        (info.appUrl ? '<p>Tautan aplikasi untuk dibagikan:<code class="copy" style="margin-top:6px">' + esc(info.appUrl) + '</code></p>' : '') + '</div></div></div></div>' +
        '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Log aktivitas</h2><span class="muted small">100 terbaru</span></div><div class="table-wrap" style="max-height:420px;overflow-y:auto"><table class="t"><thead><tr><th>Waktu</th><th>Oleh</th><th>Aksi</th><th>Detail</th></tr></thead><tbody>' +
        (log.length ? log.map(function (l) { return '<tr><td class="nowrap small">' + fmtWaktu(l.waktu) + '</td><td>' + esc(l.nama) + '</td><td><code>' + esc(l.aksi) + '</code></td><td class="small muted" style="max-width:420px;word-break:break-word">' + esc(String(l.detail).slice(0, 200)) + '</td></tr>'; }).join('') : '<tr><td colspan="4">' + kosongHtml('Belum ada log.') + '</td></tr>') +
        '</tbody></table></div></div>';
      var fs = $('#form-set', el);
      fs.onsubmit = function (e) {
        e.preventDefault();
        sibuk($('button[type=submit]', fs), function () {
          return rpc('admin.pengaturan.simpan', bacaForm(fs)).then(function (pp) {
            S.info.nama = pp.namaLembaga;
            S.info.ekstensiDiblokir = pp.ekstensiDiblokir;
            toast('Pengaturan disimpan.', 'ok');
            renderShell();
            renderView();
          });
        });
      };
      if ($('#versi-perbarui', el)) $('#versi-perbarui', el).onclick = function () { infoServerLama(''); };
      pasangKartuDrive($('#wadah-drive', el));
      $('#data-awal', el).onclick = isiDataAwalNura;
      if ($('#ke-pengingat', el)) $('#ke-pengingat', el).onclick = function () { go('notifikasi', { tab: 'pengingat' }); };
      var fo = $('#form-oto', el);
      fo.onsubmit = function (e) {
        e.preventDefault();
        sibuk($('button[type=submit]', fo), function () {
          return rpc('admin.otomasi.atur', bacaForm(fo)).then(function () { toast('Otomasi disimpan.', 'ok'); renderView(); });
        });
      };
      $all('[data-jalankan]', el).forEach(function (b) {
        b.onclick = function () {
          sibuk(b, function () {
            return rpc('admin.otomasi.jalankan', { jenis: b.dataset.jalankan }).then(function (r) {
              toast(b.dataset.jalankan === 'mingguan' ? 'Jadwal diperbarui: ' + r.dibuat + ' dibuat, ' + r.diperbarui + ' diubah.' : 'Pemeliharaan selesai: ' + r.pertemuanSelesai + ' pertemuan selesai, ' + r.kuisDitutup + ' kuis ditutup.', 'ok');
              renderView();
            });
          });
        };
      });
    });
  },
};

/* ---------------------------------------------------------------- WhatsApp */
var WA_JENIS = { H1: 'Pengingat H-1', HARI_H: 'Pengingat hari-H', PERUBAHAN: 'Perubahan jadwal', MANUAL: 'Kirim manual', TES: 'Uji kirim', PTS: 'PTS (pribadi)', NOTIF: 'Notifikasi' };
var WA_TEMPLAT = [
  { k: 'templatH1', jenis: 'H1', judul: 'Pengingat H-1', ket: 'Dikirim sehari sebelum tatap muka, satu pesan per kelas berisi semua pertemuan hari itu.' },
  { k: 'templatHariH', jenis: 'HARI_H', judul: 'Pengingat hari-H', ket: 'Dikirim beberapa saat sebelum setiap pertemuan dimulai.' },
  { k: 'templatPerubahan', jenis: 'PERUBAHAN', judul: 'Kabar perubahan / pembatalan', ket: 'Dikirim saat admin mengubah, membatalkan, atau menambah pertemuan dan mencentang "Kabari grup WhatsApp".' },
];

/** Tampilkan teks seperti di WhatsApp (*tebal*, _miring_, ~coret~). */
function waFormat(teks) {
  return esc(teks)
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,!?:;)])/g, '$1<b>$2</b>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?:;)])/g, '$1<i>$2</i>')
    .replace(/(^|[\s(])~([^~\n]+)~(?=$|[\s.,!?:;)])/g, '$1<s>$2</s>');
}
function waBubble(teks) { return '<div class="wa-chat"><div class="wa-bubble">' + waFormat(teks) + '</div></div>'; }

function waToastHasil(r, okTeks) {
  if (r.gagal) {
    var x = (r.rincian || []).filter(function (i) { return !i.ok; })[0] || {};
    toast((r.terkirim ? r.terkirim + ' terkirim, ' : '') + r.gagal + ' gagal: ' + (x.alasan || 'lihat riwayat') + '. Akan dicoba ulang otomatis.', 'err');
  } else if (r.terkirim) toast(okTeks || r.terkirim + ' pesan terkirim.', 'ok');
  else toast('Tidak ada pesan yang perlu dikirim.', 'ok');
}

VIEWS.whatsapp = {
  baca: function () { return [['admin.wa']]; },
  render: function (el) {
    return rpc('admin.wa').then(function (d) { gambarWhatsApp(el, d); });
  },
};

function gambarWhatsApp(el, d) {
  var w = d.pengaturan;
  var kelasAktif = d.kelas.filter(function (k) { return k.aktif; });
  var bergrup = kelasAktif.filter(function (k) { return k.waGrup; });
  var tersambung = w.penyedia === 'KUSTOM' ? !!w.urlKustom : d.tokenTerpasang;
  var opsiMenit = [30, 60, 90, 120, 180, 240, 360];
  if (opsiMenit.indexOf(w.hariHMenit) < 0) opsiMenit.push(w.hariHMenit);
  var labelMenit = function (n) { return n < 60 ? n + ' menit' : (n % 60 ? (n / 60).toString().replace('.', ',') : n / 60) + ' jam'; };

  var langkah = '<ol class="small" style="padding-left:18px;display:grid;gap:6px;margin:0">' +
    '<li>Siapkan <b>satu nomor WhatsApp khusus lembaga</b> dan masukkan nomor itu ke semua grup kelas.</li>' +
    '<li>Daftar di <a href="https://fonnte.com" target="_blank" rel="noopener">fonnte.com</a>, tambahkan perangkat, lalu pindai kode QR dengan nomor tersebut.</li>' +
    '<li>Salin <b>token</b> perangkat dari dashboard Fonnte ke kolom Token di bawah, lalu simpan.</li>' +
    '<li>Isi ID grup tiap kelas (tombol <b>Ambil daftar grup</b>), lalu coba <b>Uji</b>.</li>' +
    '<li>Centang <b>Kirim pengingat otomatis</b> dan simpan.</li></ol>';

  el.innerHTML = pageHead('Pengingat WhatsApp', 'Pengingat jadwal tatap muka ke grup WhatsApp tiap kelas — otomatis, dan dapat dikirim manual kapan saja.',
    '<button class="btn sec" id="wa-jalankan">' + ikon('clock') + 'Jalankan sekarang</button>') +
    (!tersambung ? alertHtml('<b>WhatsApp belum tersambung.</b> Isi token Fonnte (atau alamat webhook kustom) pada kartu <b>Koneksi & jadwal</b> di bawah.', 'warn') + '<div style="height:12px"></div>' : '') +
    '<div class="grid g4" style="margin-bottom:16px">' +
    '<div class="card stat"><div class="label">Pengingat otomatis</div><div class="value">' + (w.aktif ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge">Nonaktif</span>') + '</div><div class="muted small">Cek terakhir: ' + (d.terakhir ? fmtWaktu(d.terakhir) : '–') + '</div></div>' +
    '<div class="card stat"><div class="label">Kelas dengan grup</div><div class="value">' + bergrup.length + ' / ' + kelasAktif.length + '</div></div>' +
    '<div class="card stat"><div class="label">Antre · gagal</div><div class="value">' + d.ringkasan.antre + ' · ' + (d.ringkasan.gagal ? '<span style="color:var(--danger)">' + d.ringkasan.gagal + '</span>' : 0) + '</div></div>' +
    '<div class="card stat"><div class="label">Terkirim 7 hari</div><div class="value">' + d.ringkasan.terkirim7 + '</div></div></div>' +

    '<div class="grid g2">' +
    // --- Koneksi & jadwal
    '<div class="card"><div class="card-head"><h2>Koneksi & jadwal pengingat</h2></div><div class="card-body"><form class="form" id="form-wa" autocomplete="off">' +
    '<label class="check"><input type="checkbox" name="aktif"' + (w.aktif ? ' checked' : '') + '><span><b>Kirim pengingat otomatis</b><br><span class="muted small">Diperiksa setiap ' + 10 + ' menit oleh pemicu Apps Script.</span></span></label>' +
    '<label class="field"><span>Layanan pengirim</span><select class="input" name="penyedia" id="wa-penyedia"><option value="FONNTE"' + (w.penyedia === 'FONNTE' ? ' selected' : '') + '>Fonnte (gateway WhatsApp)</option><option value="KUSTOM"' + (w.penyedia === 'KUSTOM' ? ' selected' : '') + '>Webhook kustom (gateway lain)</option></select></label>' +
    '<div id="wa-kustom"' + (w.penyedia === 'KUSTOM' ? '' : ' hidden') + '><label class="field"><span>Alamat webhook (https)</span><input class="input" name="urlKustom" value="' + esc(w.urlKustom) + '" placeholder="https://gateway-anda.example/send"><small>Menerima POST JSON <code>{"target": "...", "message": "..."}</code>. Token (bila diisi) dikirim di header Authorization.</small></label></div>' +
    '<label class="field"><span>Token</span><input class="input" type="password" name="token" placeholder="' + (d.tokenTerpasang ? 'Tersimpan (…' + esc(d.tokenAkhir) + ') — kosongkan bila tidak diganti' : 'Tempel token perangkat dari dashboard Fonnte') + '"><small>Disimpan di Script Properties, tidak pernah ditampilkan lagi.</small></label>' +
    (d.tokenTerpasang ? '<label class="check"><input type="checkbox" name="hapusToken"><span class="small">Hapus token yang tersimpan</span></label>' : '') +
    '<div class="row"><label class="check"><input type="checkbox" name="h1Aktif"' + (w.h1Aktif ? ' checked' : '') + '><span><b>Pengingat H-1</b><br><span class="muted small">Sehari sebelum tatap muka</span></span></label>' +
    '<label class="field"><span>Jam kirim H-1</span><input class="input" type="time" name="h1Jam" value="' + esc(w.h1Jam) + '"></label></div>' +
    '<div class="row"><label class="check"><input type="checkbox" name="hariHAktif"' + (w.hariHAktif ? ' checked' : '') + '><span><b>Pengingat hari-H</b><br><span class="muted small">Menjelang pertemuan dimulai</span></span></label>' +
    '<label class="field"><span>Dikirim sebelum mulai</span><select class="input" name="hariHMenit">' + opsiMenit.sort(function (a, b) { return a - b; }).map(function (n) { return '<option value="' + n + '"' + (n === w.hariHMenit ? ' selected' : '') + '>' + labelMenit(n) + '</option>'; }).join('') + '</select></label></div>' +
    '<label class="check"><input type="checkbox" name="kabarPerubahan"' + (w.kabarPerubahan ? ' checked' : '') + '><span><b>Tawarkan kabar perubahan jadwal</b><br><span class="muted small">Saat mengubah/membatalkan pertemuan dalam ' + 7 + ' hari ke depan, opsi "Kabari grup WhatsApp" tercentang otomatis.</span></span></label>' +
    '<div class="actions"><button class="btn" type="submit">Simpan</button><span class="muted small">Pemicu: ' + (d.pemicuAktif ? 'terpasang' : 'belum terpasang') + '</span></div>' +
    '</form></div></div>' +
    // --- Panduan + uji + pengumuman
    '<div class="stack">' +
    (!tersambung || !bergrup.length ? '<div class="card"><div class="card-head"><h2>Cara menyambungkan</h2></div><div class="card-body">' + langkah + '</div></div>' : '') +
    '<div class="card"><div class="card-head"><h2>Uji kirim</h2></div><div class="card-body"><form class="form" id="form-tes">' +
    '<label class="field"><span>Nomor WhatsApp atau ID grup tujuan</span><input class="input" name="tujuan" required placeholder="0812xxxx atau 120363…@g.us" list="wa-daftar-grup"></label>' +
    '<div class="actions"><button class="btn out" type="submit">Kirim pesan uji</button></div></form></div></div>' +
    '<div class="card"><div class="card-head"><h2>Kirim pengumuman</h2></div><div class="card-body"><form class="form" id="form-umum">' +
    (bergrup.length
      ? '<div class="field"><span>Ke grup kelas</span><div class="wa-kelas-pilih">' + bergrup.map(function (k) { return '<label class="check"><input type="checkbox" name="kelasIds" data-array value="' + esc(k.id) + '"><span>' + esc(k.nama) + '</span></label>'; }).join('') + '</div>' +
        '<button class="linkbtn small" type="button" id="wa-pilih-semua">Pilih semua</button></div>' +
        '<label class="field"><span>Pesan</span><textarea class="input" name="pesan" rows="5" required placeholder="Assalamu\'alaikum, siswa {kelas}…"></textarea><small>Penanda <code>{kelas}</code> dan <code>{lembaga}</code> diganti otomatis. *teks* = tebal.</small></label>' +
        '<div class="actions"><button class="btn" type="submit">Kirim sekarang</button></div>'
      : kosongHtml('Belum ada kelas dengan ID grup WhatsApp.')) +
    '</form></div></div></div></div>' +

    // --- Grup per kelas
    '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Grup WhatsApp per kelas</h2>' +
    (w.penyedia === 'FONNTE' ? '<button class="btn sm out" id="wa-ambil-grup">Ambil daftar grup</button>' : '') + '</div>' +
    '<datalist id="wa-daftar-grup"></datalist>' +
    '<div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Kelas</th><th>Siswa</th><th style="min-width:260px">ID grup WhatsApp</th><th>Jeda</th><th></th></tr></thead><tbody>' +
    (d.kelas.length ? d.kelas.map(function (k, i) {
      return '<tr data-baris="' + i + '"' + (k.aktif ? '' : ' class="muted"') + '><td><b>' + esc(k.nama) + '</b>' + (k.aktif ? '' : ' <span class="badge">Nonaktif</span>') + '</td><td>' + k.jumlahSiswa + '</td>' +
        '<td><input class="input" data-grup value="' + esc(k.waGrup) + '" placeholder="120363…@g.us" list="wa-daftar-grup"><div class="muted small" data-nama-grup></div></td>' +
        '<td><label class="check" title="Hentikan sementara pengingat otomatis untuk kelas ini"><input type="checkbox" data-jeda' + (k.waDijeda ? ' checked' : '') + '><span class="small">Jeda</span></label></td>' +
        '<td class="nowrap"><button class="btn sm" data-simpan-grup="' + i + '">Simpan</button> <button class="btn sm out" data-uji-grup="' + i + '">Uji</button></td></tr>';
    }).join('') : '<tr><td colspan="5">' + kosongHtml('Belum ada kelas.') + '</td></tr>') +
    '</tbody></table></div><div class="card-body muted small">ID grup Fonnte berakhiran <code>@g.us</code>. Nomor pengirim harus menjadi anggota grup. Centang <b>Jeda</b> untuk menghentikan pengingat otomatis sementara (mis. kelas libur).</div></div>' +

    // --- Templat
    '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Templat pesan</h2><button class="btn sm" id="wa-simpan-templat">Simpan templat</button></div><div class="card-body stack">' +
    '<div class="small muted">Penanda yang dapat dipakai: ' + Object.keys(d.penanda).map(function (p) { return '<code title="' + esc(d.penanda[p]) + '">{' + p + '}</code>'; }).join(' ') + '</div>' +
    '<div class="grid g3">' + WA_TEMPLAT.map(function (t) {
      return '<div class="field"><span>' + t.judul + '</span><textarea class="input mono" rows="11" data-templat="' + t.k + '">' + esc(w[t.k] || d.templatBawaan[t.jenis]) + '</textarea>' +
        '<small>' + t.ket + '</small><div class="actions" style="margin-top:6px"><button class="btn sm out" type="button" data-pratinjau="' + t.jenis + '">Pratinjau</button><button class="linkbtn small" type="button" data-bawaan="' + t.jenis + '">Kembalikan bawaan</button></div></div>';
    }).join('') + '</div></div></div>' +

    // --- Riwayat
    '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Riwayat pesan</h2><span class="muted small">150 terbaru · disimpan 90 hari</span></div>' +
    '<div class="table-wrap" style="max-height:520px;overflow-y:auto"><table class="t kartu-hp"><thead><tr><th>Waktu</th><th>Jenis</th><th>Kelas / tujuan</th><th>Pesan</th><th>Status</th><th></th></tr></thead><tbody>' +
    (d.pesan.length ? d.pesan.map(function (r, i) {
      var waktu = r.status === 'TERKIRIM' ? r.dikirim : r.jadwalKirim || r.dibuat;
      var dapatUlang = r.status === 'GAGAL' || r.status === 'BATAL';
      var dapatBatal = r.status === 'ANTRE' || r.status === 'GAGAL';
      return '<tr><td class="nowrap small">' + fmtWaktu(waktu) + '</td><td class="small">' + esc(WA_JENIS[r.jenis] || r.jenis) + '</td>' +
        '<td class="small">' + (r.kelasNama && r.kelasNama !== '-' ? '<b>' + esc(r.kelasNama) + '</b><br>' : '') + '<span class="muted">' + esc(r.tujuan) + '</span></td>' +
        '<td class="small" style="max-width:340px"><button class="linkbtn small" data-lihat="' + i + '" style="text-align:left">' + esc(String(r.pesan).replace(/\s+/g, ' ').slice(0, 90)) + (String(r.pesan).length > 90 ? '…' : '') + '</button></td>' +
        '<td>' + badgeStatus(r.status) + (r.status === 'GAGAL' ? '<div class="small muted" style="max-width:200px">' + esc(String(r.respons).slice(0, 80)) + '</div>' : '') + '</td>' +
        '<td class="nowrap">' + (dapatUlang ? '<button class="btn sm out" data-ulang="' + i + '">Kirim ulang</button> ' : '') + (dapatBatal ? '<button class="btn sm ghost" data-batal="' + i + '">Batalkan</button>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="6">' + kosongHtml('Belum ada pesan.') + '</td></tr>') +
    '</tbody></table></div></div>';

  // ---- perilaku
  var fw = $('#form-wa', el);
  var dataPengaturan = function () {
    var data = bacaForm(fw);
    WA_TEMPLAT.forEach(function (t) {
      var v = $('[data-templat="' + t.k + '"]', el).value.replace(/\r\n/g, '\n');
      data[t.k] = v.trim() === d.templatBawaan[t.jenis].trim() ? '' : v;
    });
    return data;
  };
  var simpan = function (btn) {
    return sibuk(btn, function () {
      return rpc('admin.wa.simpan', dataPengaturan()).then(function () { toast('Pengaturan WhatsApp disimpan.', 'ok'); renderView(); });
    });
  };
  fw.onsubmit = function (e) { e.preventDefault(); simpan($('button[type=submit]', fw)); };
  $('#wa-simpan-templat', el).onclick = function () { simpan(this); };
  $('#wa-penyedia', el).onchange = function () { $('#wa-kustom', el).hidden = this.value !== 'KUSTOM'; };

  $('#wa-jalankan', el).onclick = function () {
    var b = this;
    sibuk(b, function () {
      return rpc('admin.wa.jalankan').then(function (r) {
        if (r.pengingatDibuat || r.terkirim || r.gagal) waToastHasil(r, r.pengingatDibuat + ' pengingat dibuat, ' + r.terkirim + ' terkirim.');
        else toast('Tidak ada pengingat yang jatuh tempo saat ini.' + (w.aktif ? '' : ' (Pengingat otomatis nonaktif.)'), 'ok');
        renderView();
      });
    });
  };

  var ft = $('#form-tes', el);
  ft.onsubmit = function (e) {
    e.preventDefault();
    sibuk($('button[type=submit]', ft), function () {
      return rpc('admin.wa.tes', bacaForm(ft)).then(function (h) {
        if (h.ok) toast('Pesan uji terkirim. Periksa WhatsApp tujuan.', 'ok');
        else toast('Gagal: ' + h.alasan, 'err');
        renderView();
      });
    });
  };

  var fu = $('#form-umum', el);
  if ($('#wa-pilih-semua', el)) $('#wa-pilih-semua', el).onclick = function () { $all('[name=kelasIds]', fu).forEach(function (c) { c.checked = true; }); };
  if ($('button[type=submit]', fu)) {
    fu.onsubmit = function (e) {
      e.preventDefault();
      var data = bacaForm(fu);
      if (!data.kelasIds.length) return toast('Pilih minimal satu kelas.', 'err');
      sibuk($('button[type=submit]', fu), function () {
        return rpc('admin.wa.kirim', data).then(function (r) { waToastHasil(r, 'Pengumuman terkirim ke ' + r.terkirim + ' grup.'); renderView(); });
      });
    };
  }

  var namaGrup = {};
  var tampilNamaGrup = function () {
    $all('tr[data-baris]', el).forEach(function (tr) {
      var v = $('[data-grup]', tr).value.trim();
      $('[data-nama-grup]', tr).textContent = namaGrup[v] ? '✓ ' + namaGrup[v] : '';
    });
  };
  $all('[data-grup]', el).forEach(function (inp) { inp.oninput = tampilNamaGrup; });
  if ($('#wa-ambil-grup', el)) {
    $('#wa-ambil-grup', el).onclick = function () {
      var b = this;
      sibuk(b, function () {
        return rpc('admin.wa.grup').then(function (daftar) {
          namaGrup = {};
          $('#wa-daftar-grup', el).innerHTML = daftar.map(function (g) { namaGrup[g.id] = g.nama || g.name || g.id; return '<option value="' + esc(g.id) + '">' + esc(namaGrup[g.id]) + '</option>'; }).join('');
          tampilNamaGrup();
          toast(daftar.length ? daftar.length + ' grup ditemukan. Ketik/klik kolom ID grup untuk memilih.' : 'Tidak ada grup. Pastikan nomor pengirim sudah masuk grup kelas.', daftar.length ? 'ok' : 'err');
        });
      });
    };
  }
  $all('[data-simpan-grup]', el).forEach(function (b) {
    b.onclick = function () {
      var k = d.kelas[+b.dataset.simpanGrup];
      var tr = b.closest('tr');
      sibuk(b, function () {
        return rpc('admin.wa.kelas', { kelasId: k.id, waGrup: $('[data-grup]', tr).value, waDijeda: $('[data-jeda]', tr).checked }).then(function (r) {
          $('[data-grup]', tr).value = r.waGrup;
          k.waGrup = r.waGrup;
          toast('Grup ' + k.nama + ' disimpan.', 'ok');
        });
      });
    };
  });
  $all('[data-uji-grup]', el).forEach(function (b) {
    b.onclick = function () {
      var k = d.kelas[+b.dataset.ujiGrup];
      var tujuan = $('[data-grup]', b.closest('tr')).value.trim();
      if (!tujuan) return toast('Isi ID grup terlebih dahulu.', 'err');
      sibuk(b, function () {
        return rpc('admin.wa.tes', { tujuan: tujuan, kelasId: k.id, pesan: '✅ Uji coba pengingat jadwal untuk *' + k.nama + '* dari ' + S.info.nama + '. Grup ini akan menerima pengingat tatap muka.' }).then(function (h) {
          if (h.ok) toast('Pesan uji terkirim ke grup ' + k.nama + '.', 'ok');
          else toast('Gagal: ' + h.alasan, 'err');
        });
      });
    };
  });

  $all('[data-bawaan]', el).forEach(function (b) {
    b.onclick = function () {
      var t = WA_TEMPLAT.filter(function (x) { return x.jenis === b.dataset.bawaan; })[0];
      $('[data-templat="' + t.k + '"]', el).value = d.templatBawaan[t.jenis];
      toast('Templat bawaan dipulihkan. Klik Simpan templat untuk menyimpan.', 'ok');
    };
  });
  $all('[data-pratinjau]', el).forEach(function (b) {
    b.onclick = function () {
      var t = WA_TEMPLAT.filter(function (x) { return x.jenis === b.dataset.pratinjau; })[0];
      sibuk(b, function () {
        return rpc('admin.wa.pratinjau', { jenis: t.jenis, templat: $('[data-templat="' + t.k + '"]', el).value }).then(function (r) {
          modal({ judul: 'Pratinjau — ' + t.judul, isi: '<p class="muted small" style="margin-bottom:8px">Contoh dengan pertemuan terdekat' + (r.kelasNama ? ' (' + esc(r.kelasNama) + ')' : '') + '.</p>' + waBubble(r.pesan), tombol: [{ teks: 'Tutup' }] });
        });
      });
    };
  });

  $all('[data-lihat]', el).forEach(function (b) {
    b.onclick = function () {
      var r = d.pesan[+b.dataset.lihat];
      modal({
        judul: WA_JENIS[r.jenis] || r.jenis,
        isi: '<p class="small" style="margin-bottom:8px">' + badgeStatus(r.status) + ' · ' + (r.kelasNama && r.kelasNama !== '-' ? esc(r.kelasNama) + ' · ' : '') + '<code>' + esc(r.tujuan) + '</code></p>' + waBubble(r.pesan) +
          '<p class="muted small" style="margin-top:10px">Dibuat ' + fmtWaktu(r.dibuat) + ' oleh ' + esc(r.oleh || 'Otomasi') + (r.dikirim ? ' · dikirim ' + fmtWaktu(r.dikirim) : '') + (r.percobaan ? ' · percobaan ' + r.percobaan : '') + '</p>' +
          (r.respons ? '<p class="small" style="margin-top:6px">Respons layanan:</p><code class="copy">' + esc(r.respons) + '</code>' : ''),
        tombol: [{ teks: 'Salin teks', kelas: 'out', aksi: function () { salinTeks(r.pesan); toast('Teks disalin.', 'ok'); return false; } }, { teks: 'Tutup' }],
      });
    };
  });
  $all('[data-ulang]', el).forEach(function (b) {
    b.onclick = function () {
      var r = d.pesan[+b.dataset.ulang];
      sibuk(b, function () { return rpc('admin.wa.proses', { ids: [r.id] }).then(function (h) { waToastHasil(h, 'Pesan terkirim.'); renderView(); }); });
    };
  });
  $all('[data-batal]', el).forEach(function (b) {
    b.onclick = function () {
      var r = d.pesan[+b.dataset.batal];
      sibuk(b, function () { return rpc('admin.wa.batal', { id: r.id }).then(function () { toast('Pesan dibatalkan.', 'ok'); renderView(); }); });
    };
  });
}
/* ---------------------------------------------------------------- Request PTS (admin) */
var PTS_TAB = { MENUNGGU: 'menunggu', DIJADWALKAN: 'terjadwal', DITOLAK: 'riwayat', DIBATALKAN: 'riwayat', SELESAI: 'riwayat' };

VIEWS['ADMIN:pts'] = {
  baca: function () { return [['admin.pts']]; },
  render: function (el, params) {
    return rpc('admin.pts').then(function (d) {
      var fokus = params.id ? d.daftar.filter(function (x) { return x.id === params.id; })[0] : null;
      var tab = params.tab || (fokus ? PTS_TAB[fokus.status] : d.jumlahMenunggu ? 'menunggu' : 'terjadwal');
      var per = { menunggu: [], terjadwal: [], riwayat: [] };
      d.daftar.forEach(function (x) { per[PTS_TAB[x.status] || 'riwayat'].push(x); });
      if (tab === 'terjadwal') per.terjadwal.sort(function (a, b) { return (a.pertemuan ? a.pertemuan.tanggal + a.pertemuan.mulai : '').localeCompare(b.pertemuan ? b.pertemuan.tanggal + b.pertemuan.mulai : ''); });
      var list = per[tab] || [];
      el.innerHTML = pageHead('Request PTS', 'Permintaan Private Tutoring Session dari siswa. Tentukan trainer, waktu, dan ruang; sesi terjadwal masuk ke jadwal siswa & trainer serta ikut dicek bentrok ruangnya.',
        '<button class="btn out" data-go="pengaturan">' + ikon('gear') + 'Pengaturan PTS</button>') +
        (!d.pengaturan.aktif ? alertHtml('Pengajuan PTS sedang <b>ditutup</b> untuk siswa. Buka kembali di Pengaturan.', 'warn') + '<div style="height:12px"></div>' : '') +
        '<div class="tabs">' + [['menunggu', 'Menunggu'], ['terjadwal', 'Terjadwal'], ['riwayat', 'Riwayat']].map(function (t) {
          return '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'active' : '') + '">' + t[1] + ' (' + per[t[0]].length + ')</button>';
        }).join('') + '</div>' +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Siswa</th><th>Mapel & topik</th><th>' + (tab === 'menunggu' ? 'Usulan waktu' : 'Jadwal') + '</th><th>Status</th><th></th></tr></thead><tbody>' +
        (list.length ? list.map(function (x) {
          var i = d.daftar.indexOf(x);
          var m = x.pertemuan;
          var jadwal = m && x.status !== 'MENUNGGU'
            ? '<b>' + esc(m.hari) + ', ' + fmtTgl(m.tanggal, { tanpaHari: true }) + '</b><div class="small">' + esc(m.mulai) + '–' + esc(m.selesai) + ' · ' + esc(m.trainerNama || 'tanpa trainer') + ' · ' + esc(m.ruangNama || 'tanpa ruang') + '</div>'
            : '<b>' + fmtTgl(x.tanggal) + '</b><div class="small">' + esc(x.mulai) + ' · ' + x.durasi + ' menit</div>' + (x.alternatif ? '<div class="muted small">Alternatif: ' + esc(x.alternatif) + '</div>' : '');
          var aksi = '';
          if (x.status === 'MENUNGGU') aksi = '<button class="btn sm" data-jadwal="' + i + '">Jadwalkan</button> <button class="btn sm ghost" data-tolak="' + i + '" style="color:var(--danger)">Tolak</button>';
          if (x.status === 'DIJADWALKAN') aksi = '<button class="btn sm out" data-jadwal="' + i + '">Ubah jadwal</button> <button class="btn sm ghost" data-tolak="' + i + '" style="color:var(--danger)">Batalkan</button>';
          return '<tr class="' + (fokus === x ? 'hl' : '') + '" id="pts-' + esc(x.id) + '"><td><b>' + esc(x.siswaNama) + '</b><div class="muted small">' + esc(x.kelasNama.join(', ') || 'tanpa kelas') + (x.adaTelepon ? ' · 💬' : '') + '</div><div class="muted small">diajukan ' + fmtWaktu(x.dibuat) + '</div></td>' +
            '<td><b>' + esc(x.mapel) + '</b><div class="small pre" style="max-width:340px">' + esc(x.topik) + '</div>' + (x.status === 'MENUNGGU' && x.saranTrainerNama ? '<div class="muted small">Pengampu: ' + esc(x.saranTrainerNama) + '</div>' : '') + '</td>' +
            '<td class="nowrap">' + jadwal + '</td><td>' + badgeStatus(x.status) + (x.alasan ? '<div class="muted small" style="max-width:220px">' + esc(x.alasan) + '</div>' : '') + (x.diprosesOleh ? '<div class="muted small">oleh ' + esc(x.diprosesOleh) + '</div>' : '') + '</td>' +
            '<td class="right nowrap">' + aksi + '</td></tr>';
        }).join('') : '<tr><td colspan="5">' + kosongHtml(tab === 'menunggu' ? 'Tidak ada permintaan yang menunggu. 🎉' : tab === 'terjadwal' ? 'Belum ada sesi PTS terjadwal.' : 'Belum ada riwayat.') + '</td></tr>') +
        '</tbody></table></div></div>';
      $all('[data-go]', el).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      $all('[data-tab]', el).forEach(function (b) { b.onclick = function () { go('pts', { tab: b.dataset.tab }, true); }; });
      $all('[data-jadwal]', el).forEach(function (b) { b.onclick = function () { formJadwalkanPts(d.daftar[+b.dataset.jadwal], d); }; });
      $all('[data-tolak]', el).forEach(function (b) { b.onclick = function () { formTolakPts(d.daftar[+b.dataset.tolak], d); }; });
      if (fokus && $('#pts-' + fokus.id, el)) $('#pts-' + fokus.id, el).scrollIntoView({ block: 'center' });
    });
  },
};

function infoPtsHtml(x) {
  return '<div class="card" style="background:var(--bg);margin-bottom:12px"><div class="card-body small"><b>' + esc(x.siswaNama) + '</b> <span class="muted">· ' + esc(x.kelasNama.join(', ') || 'tanpa kelas') + '</span>' +
    '<div style="margin-top:4px"><b>' + esc(x.mapel) + '</b> — <span class="pre">' + esc(x.topik) + '</span></div>' +
    '<div class="muted" style="margin-top:4px">Usulan: ' + fmtTgl(x.tanggal) + ' · ' + esc(x.mulai) + ' · ' + x.durasi + ' menit' + (x.alternatif ? ' · alternatif: ' + esc(x.alternatif) : '') + '</div></div></div>';
}

function formJadwalkanPts(x, d) {
  var o = d.opsi;
  var m = x.pertemuan && x.status === 'DIJADWALKAN' ? x.pertemuan : null;
  var tanggal = m ? m.tanggal : x.tanggal < hariIniLokal() ? hariIniLokal() : x.tanggal;
  var mulai = m ? m.mulai : x.mulai;
  var selesai = m ? m.selesai : tambahMenit(x.mulai, x.durasi);
  var trainerOpsi = '<option value="AUTO"' + (!m && x.saranTrainerId ? ' selected' : '') + '>' + (x.saranTrainerNama ? 'Otomatis: ' + esc(x.saranTrainerNama) + ' (pengampu ' + esc(x.mapel) + ')' : 'Otomatis sesuai pengampu mapel') + '</option>' +
    o.trainer.map(function (t) { return '<option value="' + esc(t.id) + '"' + (m && t.id === m.trainerId ? ' selected' : '') + '>' + esc(t.nama) + '</option>'; }).join('');
  var kirim = function (md, paksa) {
    var f = $('#form-jp', md.el);
    if (!f.reportValidity()) return Promise.resolve(false);
    var data = bacaForm(f);
    data.id = x.id;
    data.paksa = !!paksa;
    data.kabariWa = !!($('#kabari-wa', md.el) && $('#kabari-wa', md.el).checked);
    return rpc('admin.pts.jadwalkan', data).then(function (r) {
      if (r.perluKonfirmasi) {
        return konfirmasi('Terdapat bentrok:<ul style="margin:8px 0 0 18px">' + r.konflik.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul><p style="margin-top:8px">Tetap jadwalkan?</p>', { ya: 'Tetap jadwalkan', bahaya: true }).then(function (ya) {
          return ya ? kirim(md, true) : false;
        });
      }
      toast(m ? 'Jadwal PTS diperbarui.' : 'PTS dijadwalkan dan masuk ke jadwal siswa & trainer.', 'ok');
      go('pts', { tab: 'terjadwal', id: x.id }, true);
      kirimKabarWa(r.waIds, 'Konfirmasi PTS terkirim ke WhatsApp siswa.');
    });
  };
  modal({
    judul: m ? 'Ubah jadwal PTS' : 'Jadwalkan PTS',
    lebar: true,
    isi: infoPtsHtml(x) + '<form class="form" id="form-jp">' +
      '<div class="row"><label class="field"><span>Tanggal</span><input class="input" type="date" name="tanggal" required min="' + hariIniLokal() + '" value="' + esc(tanggal) + '"></label>' +
      '<label class="field"><span>Mulai</span><input class="input" type="time" name="mulai" id="jp-mulai" required value="' + esc(mulai) + '"></label>' +
      '<label class="field"><span>Selesai</span><input class="input" type="time" name="selesai" id="jp-selesai" required value="' + esc(selesai) + '"></label></div>' +
      '<div class="row"><label class="field"><span>Trainer</span><select class="input" name="trainerId" required>' + trainerOpsi + '</select></label>' +
      '<label class="field"><span>Ruang</span><select class="input" name="ruangId"><option value="AUTO"' + (!m ? ' selected' : '') + '>Pilih otomatis (ruang kosong, utama dulu)</option>' + opsiHtml(o.ruang, m ? m.ruangId : '', '— tanpa ruang / daring —') + '</select></label></div>' +
      '<label class="field"><span>Catatan untuk trainer</span><input class="input" name="catatan" maxlength="1000" value="' + esc(m ? m.catatan || '' : '') + '" placeholder="Kosong = topik dari siswa"></label></form>' +
      (d.wa.aktif ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="kabari-wa"' + (x.adaTelepon ? ' checked' : ' disabled') + '><span>💬 Kabari siswa lewat WhatsApp pribadi<br><span class="muted small">' +
        (x.adaTelepon ? 'Dikirim ke nomor WhatsApp di profil siswa.' : 'Siswa belum mengisi nomor WhatsApp di profilnya.') + '</span></span></label>' : ''),
    tombol: [{ teks: 'Batal', kelas: 'out' }, { teks: m ? 'Simpan perubahan' : 'Jadwalkan', aksi: function (md) { return kirim(md, false); } }],
  });
  var inMulai = $('#jp-mulai');
  var inSelesai = $('#jp-selesai');
  var durasi = function () {
    var a = inMulai.value.split(':');
    var b = inSelesai.value.split(':');
    return (+b[0] * 60 + +b[1]) - (+a[0] * 60 + +a[1]);
  };
  var dur = durasi() > 0 ? durasi() : x.durasi;
  inMulai.onchange = function () { if (inMulai.value) inSelesai.value = tambahMenit(inMulai.value, dur); };
  inSelesai.onchange = function () { if (durasi() > 0) dur = durasi(); };
}

function formTolakPts(x, d) {
  var batal = x.status === 'DIJADWALKAN';
  modal({
    judul: batal ? 'Batalkan sesi PTS' : 'Tolak permintaan PTS',
    isi: infoPtsHtml(x) + '<form class="form" id="form-tp"><label class="field"><span>Alasan (dibaca siswa)</span><textarea class="input" name="alasan" rows="3" required maxlength="500" placeholder="mis. Trainer penuh pada waktu tersebut, silakan ajukan Sabtu pagi."></textarea></label></form>' +
      (d.wa.aktif && x.adaTelepon ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="kabari-wa" checked><span>💬 Kabari siswa lewat WhatsApp pribadi</span></label>' : ''),
    tombol: [
      { teks: 'Kembali', kelas: 'out' },
      {
        teks: batal ? 'Batalkan sesi' : 'Tolak permintaan',
        kelas: 'danger',
        aksi: function (md) {
          var f = $('#form-tp', md.el);
          if (!f.reportValidity()) return false;
          var data = bacaForm(f);
          data.id = x.id;
          data.kabariWa = !!($('#kabari-wa', md.el) && $('#kabari-wa', md.el).checked);
          return rpc('admin.pts.tolak', data).then(function (r) {
            toast(batal ? 'Sesi PTS dibatalkan.' : 'Permintaan PTS ditolak.', 'ok');
            renderView();
            kirimKabarWa(r.waIds, 'Kabar terkirim ke WhatsApp siswa.');
          });
        },
      },
    ],
  });
}
