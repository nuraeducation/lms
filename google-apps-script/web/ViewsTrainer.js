/* =========================================================================
 * Tampilan TRAINER (dan ADMIN untuk materi, evaluasi, rekap)
 * ========================================================================= */

function nilaiSel(v) { return v === null || v === undefined ? '<span class="muted">–</span>' : '<b>' + nilaiTeks(v) + '</b>'; }

VIEWS['TRAINER:beranda'] = {
  baca: function () { return [['trainer.beranda']]; },
  render: function (el) {
    return rpc('trainer.beranda').then(function (d) {
      var hari = hariIniLokal();
      el.innerHTML = pageHead('Halo, ' + S.user.nama.split(' ')[0] + '!', 'Ringkasan kegiatan mengajar Anda.',
        '<button class="btn sec" data-go="materi-edit">' + ikon('plus') + 'Materi</button><button class="btn" data-go="evaluasi-edit">' + ikon('plus') + 'Evaluasi</button>') +
        '<div class="grid g4" style="margin-bottom:16px">' +
        '<div class="card stat"><div class="label">Kelas diampu</div><div class="value">' + d.kelas.length + '</div></div>' +
        '<div class="card stat"><div class="label">Pertemuan 7 hari</div><div class="value">' + d.jadwal.filter(function (m) { return m.status !== 'BATAL'; }).length + '</div></div>' +
        '<div class="card stat"><div class="label">Perlu dinilai</div><div class="value">' + d.perluDinilai.length + '</div></div>' +
        '<div class="card stat"><div class="label">Materi</div><div class="value">' + d.jumlahMateri + '</div></div></div>' +
        '<div class="grid g-main"><div class="card"><div class="card-head"><h2>Jadwal mengajar 7 hari ke depan</h2><button class="linkbtn" data-go="jadwal">Jadwal & presensi</button></div>' +
        (d.jadwal.length ? '<ul class="list">' + d.jadwal.map(function (m) {
          return itemPertemuanHtml(m, { ekstra: function (x) { return x.tanggal <= hari && x.status !== 'BATAL' ? '<button class="btn sm sec" data-presensi="' + esc(x.id) + '">Presensi</button>' : ''; } });
        }).join('') + '</ul>' : kosongHtml('Tidak ada jadwal mengajar dalam 7 hari ke depan.')) + '</div>' +
        '<div class="stack"><div class="card"><div class="card-head"><h2>Perlu dinilai</h2></div>' +
        (d.perluDinilai.length ? '<ul class="list">' + d.perluDinilai.map(function (j) {
          return '<li><div class="grow"><b>' + esc(j.siswaNama) + '</b><div class="muted small">' + esc(j.evaluasiJudul) + ' · ' + esc(j.kelasNama) + '</div></div><button class="btn sm" data-nilai="' + esc(j.id) + '" data-ev="' + esc(j.evaluasiId) + '">Nilai</button></li>';
        }).join('') + '</ul>' : kosongHtml('Semua jawaban sudah dinilai.')) + '</div>' +
        '<div class="card"><div class="card-head"><h2>Kelas saya</h2></div>' +
        (d.kelas.length ? '<ul class="list">' + d.kelas.map(function (k) {
          return '<li><div class="grow"><b>' + esc(k.nama) + '</b></div><span class="muted small">' + k.jumlahSiswa + ' siswa</span><button class="btn sm out" data-rekap="' + esc(k.id) + '">Rekap</button></li>';
        }).join('') + '</ul>' : kosongHtml('Anda belum ditugaskan ke kelas mana pun.')) + '</div></div></div>';
      $all('[data-go]', el).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      $all('[data-presensi]', el).forEach(function (b) { b.onclick = function () { bukaPresensi(b.dataset.presensi, renderView); }; });
      $all('[data-nilai]', el).forEach(function (b) { b.onclick = function () { bukaPenilaian(b.dataset.nilai, renderView); }; });
      $all('[data-rekap]', el).forEach(function (b) { b.onclick = function () { go('rekap', { kelas: b.dataset.rekap }); }; });
    });
  },
};

/* ---------------------------------------------------------------- Materi */
/** Keterangan "diubah oleh" untuk daftar & penyunting materi. */
function infoUbahMateri(m) {
  var waktu = m.diubah || m.dibuat;
  return fmtWaktu(waktu) + (m.diubahNama ? ' · ' + esc(m.diubahNama) : m.trainerNama ? ' · ' + esc(m.trainerNama) : '');
}

VIEWS.materi = {
  baca: function () { return [['trainer.materi'], ['kelas.daftar']]; },
  render: function (el, params) {
    return Promise.all([rpc('trainer.materi'), rpc('kelas.daftar')]).then(function (r) {
      var list = r[0];
      var kelas = r[1];
      el.innerHTML = pageHead('Materi', 'Unggah file, bagikan tautan/video, atau tulis bacaan untuk kelas Anda. Ketuk <b>✏️ Ubah</b> untuk menyunting materi.',
        '<button class="btn" id="tambah">' + ikon('plus') + 'Tambah materi</button>') +
        '<div class="toolbar"><input class="input grow" id="cari" placeholder="Cari judul atau mapel…"><select class="input" id="f-kelas">' + opsiHtml(kelas, params.kelas || '', 'Semua kelas') + '</select>' +
        '<select class="input" id="f-status"><option value="">Semua status</option><option value="1">Terbit</option><option value="0">Draf</option></select></div>' +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Judul</th><th>Kelas</th><th>Jenis</th><th>Status</th><th>Diperbarui</th><th></th></tr></thead><tbody id="baris"></tbody></table></div></div>';
      var tampil = function () {
        var q = $('#cari', el).value.toLowerCase();
        var k = $('#f-kelas', el).value;
        var st = $('#f-status', el).value;
        var hasil = list.filter(function (m) {
          return (!q || (m.judul + ' ' + (m.mapel || '')).toLowerCase().indexOf(q) >= 0) && (!k || m.kelasId === k) && (!st || String(+!!m.terbit) === st);
        });
        $('#baris', el).innerHTML = hasil.length ? hasil.map(function (m) {
          var i = list.indexOf(m);
          var t = TIPE_MATERI[m.tipe] || ['', ''];
          return '<tr><td><button type="button" class="linkbtn judul-materi" data-ubah="' + i + '" title="Ubah materi">' + esc(m.judul) + '</button>' + (m.mapel ? '<div class="muted small">' + esc(m.mapel) + '</div>' : '') + '</td><td>' + esc(m.kelasNama) + '</td><td><span class="badge ' + t[1] + '">' + t[0] + '</span>' +
            (m.namaFile ? '<div class="muted small">' + esc(m.namaFile) + ' ' + ukuranTeks(m.ukuran) + '</div>' : '') + '</td><td>' + (m.terbit ? '<span class="badge b-ok">Terbit</span>' : '<span class="badge">Draf</span>') + '</td>' +
            '<td class="small">' + infoUbahMateri(m) + '</td><td class="right nowrap aksi"><button class="btn sm out" data-ubah="' + i + '">✏️ Ubah</button> <button class="btn sm ghost" data-lihat="' + i + '">Lihat</button> <button class="btn sm ghost" data-lain="' + i + '">Lainnya ▾</button></td></tr>';
        }).join('') : '<tr><td colspan="6">' + kosongHtml(list.length ? 'Tidak ada materi yang cocok.' : 'Belum ada materi. Ketuk "Tambah materi" untuk mulai.') + '</td></tr>';
        $all('[data-lihat]', el).forEach(function (b) { b.onclick = function () { lihatMateriStaf(list[+b.dataset.lihat]); }; });
        $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { go('materi-edit', { id: list[+b.dataset.ubah].id }); }; });
        $all('[data-lain]', el).forEach(function (b) { b.onclick = function () { menuMateri(list[+b.dataset.lain], kelas); }; });
      };
      ['#cari', '#f-kelas', '#f-status'].forEach(function (x) { $(x, el).oninput = tampil; });
      $('#tambah', el).onclick = function () { go('materi-edit', { kelas: $('#f-kelas', el).value }); };
      tampil();
      if (params.id && !S.route.dibuka) {
        var m = list.filter(function (x) { return x.id === params.id; })[0];
        if (m) { S.route.dibuka = true; lihatMateriStaf(m); }
      }
    });
  },
};

/** Pratinjau seperti yang dilihat siswa, dengan tombol Ubah. */
function lihatMateriStaf(m) {
  bukaMateri(m, { ubah: function () { go('materi-edit', { id: m.id }); } });
}

/** Menu "Lainnya": terbitkan/draf, salin ke kelas lain, hapus. */
function menuMateri(m, kelas) {
  var md = modal({
    judul: m.judul,
    isi: '<p class="muted small" style="margin-bottom:12px">' + esc(m.kelasNama) + (m.mapel ? ' · ' + esc(m.mapel) : '') + ' · ' + (m.terbit ? 'Terbit' : 'Draf') + '</p>' +
      '<div class="menu-aksi">' +
      '<button type="button" class="btn out" data-m="ubah">✏️ Ubah materi</button>' +
      (m.terbit ? '<button type="button" class="btn out" data-m="draf">🙈 Jadikan draf <span class="muted small">(sembunyikan dari siswa)</span></button>'
        : '<button type="button" class="btn out" data-m="terbit">✅ Terbitkan <span class="muted small">(tampilkan ke siswa)</span></button>') +
      '<button type="button" class="btn out" data-m="salin">📋 Salin ke kelas lain…</button>' +
      '<button type="button" class="btn out" data-m="hapus" style="color:var(--danger)">🗑️ Hapus materi</button></div>',
    tombol: [{ teks: 'Tutup', kelas: 'out' }],
  });
  $('[data-m=ubah]', md.el).onclick = function () { md.tutup(); go('materi-edit', { id: m.id }); };
  var t = $('[data-m=terbit]', md.el) || $('[data-m=draf]', md.el);
  t.onclick = function () {
    md.tutup();
    if (m.terbit) return ubahStatusMateri(m, false, false);
    modal({
      judul: 'Terbitkan materi',
      isi: '<p>Terbitkan <b>' + esc(m.judul) + '</b> untuk siswa ' + esc(m.kelasNama) + '?</p>' +
        '<label class="check" style="margin-top:12px"><input type="checkbox" id="kabari-terbit" checked><span>🔔 Beri tahu siswa lewat notifikasi</span></label>',
      tombol: [
        { teks: 'Batal', kelas: 'out' },
        { teks: 'Terbitkan', aksi: function (mm) { return ubahStatusMateri(m, true, $('#kabari-terbit', mm.el).checked); } },
      ],
    });
  };
  $('[data-m=salin]', md.el).onclick = function () { md.tutup(); salinMateri(m, kelas); };
  $('[data-m=hapus]', md.el).onclick = function () { md.tutup(); hapusMateri(m, renderView); };
}

function ubahStatusMateri(m, terbit, kabari) {
  return rpc('trainer.materi.terbit', { id: m.id, terbit: terbit, kabari: kabari }).then(function (r) {
    toast(terbit ? 'Materi diterbitkan.' + (r.notifId ? ' Siswa diberi tahu.' : '') : 'Materi dijadikan draf. Siswa tidak lagi melihatnya.', 'ok');
    renderView();
  }).catch(function (e) { toast(e.message, 'err'); });
}

function hapusMateri(m, selesai) {
  konfirmasi('Hapus materi <b>' + esc(m.judul) + '</b> dari ' + esc(m.kelasNama) + '?' + (m.fileId ? ' File di Google Drive dipindahkan ke sampah bila tidak dipakai materi lain.' : ''), { bahaya: true, ya: 'Hapus' }).then(function (ya) {
    if (!ya) return;
    rpc('trainer.materi.hapus', { id: m.id }).then(function () {
      S.jaga = null;
      toast('Materi dihapus.', 'ok');
      selesai();
    }).catch(function (e) { toast(e.message, 'err'); });
  });
}

function salinMateri(m, kelas) {
  var tujuan = kelas.filter(function (k) { return k.id !== m.kelasId; });
  if (!tujuan.length) return toast('Tidak ada kelas lain yang Anda ampu.', 'err');
  modal({
    judul: 'Salin materi ke kelas lain',
    isi: '<p class="small" style="margin-bottom:10px"><b>' + esc(m.judul) + '</b> <span class="muted">dari ' + esc(m.kelasNama) + '</span></p>' +
      '<div class="checklist" style="max-height:260px">' + tujuan.map(function (k) {
        return '<label class="check"><input type="checkbox" name="kelasIds" data-array value="' + esc(k.id) + '"><span>' + esc(k.nama) + (k.aktif === false ? ' <span class="muted small">(nonaktif)</span>' : '') + '</span></label>';
      }).join('') + '</div>' +
      '<label class="check" style="margin-top:12px"><input type="checkbox" id="salin-terbit"' + (m.terbit ? ' checked' : '') + '><span>Langsung terbitkan di kelas tujuan</span></label>' +
      '<label class="check"><input type="checkbox" id="salin-kabari"' + (m.terbit ? ' checked' : '') + '><span>🔔 Beri tahu siswa kelas tujuan</span></label>' +
      '<p class="muted small" style="margin-top:8px">Salinan dapat diubah terpisah. ' + (m.fileId ? 'File Google Drive dipakai bersama, tidak diunggah ulang.' : '') + '</p>',
    tombol: [
      { teks: 'Batal', kelas: 'out' },
      {
        teks: 'Salin',
        aksi: function (md) {
          var ids = $all('input[name=kelasIds]:checked', md.el).map(function (c) { return c.value; });
          if (!ids.length) { toast('Pilih minimal satu kelas tujuan.', 'err'); return false; }
          var terbit = $('#salin-terbit', md.el).checked;
          return rpc('trainer.materi.salin', { id: m.id, kelasIds: ids, terbit: terbit, kabari: terbit && $('#salin-kabari', md.el).checked }).then(function (r) {
            toast('Materi disalin ke ' + r.ids.length + ' kelas.' + (r.notifIds.length ? ' Siswa diberi tahu.' : ''), 'ok');
            renderView();
          });
        },
      },
    ],
  });
}

/** Halaman penyunting materi: tambah baru atau ubah materi yang ada. */
VIEWS['materi-edit'] = {
  induk: 'materi',
  penyunting: true,
  baca: function () { return [['trainer.materi'], ['kelas.daftar']]; }, // sama dengan daftar materi, yang tampil sesudah menyimpan
  render: function (el, params) {
    return Promise.all([rpc('trainer.materi'), rpc('kelas.daftar')]).then(function (r) {
      var list = r[0];
      var kelas = r[1];
      var m = params.id ? list.filter(function (x) { return x.id === params.id; })[0] : null;
      if (params.id && !m) {
        el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar materi</button>' + alertHtml('Materi tidak ditemukan. Mungkin sudah dihapus, atau kelasnya tidak lagi Anda ampu.', 'warn');
        $('#kembali', el).onclick = function () { go('materi'); };
        return;
      }
      if (!kelas.length) {
        el.innerHTML = alertHtml('Anda belum memiliki kelas. Minta admin menambahkan Anda sebagai trainer kelas.', 'warn');
        return;
      }
      var baru = !m;
      m = m || { tipe: 'FILE', terbit: true, kelasId: params.kelas || (kelas.length === 1 ? kelas[0].id : '') };
      var mapel = [];
      list.forEach(function (x) { if (x.mapel && mapel.indexOf(x.mapel) < 0) mapel.push(x.mapel); });
      el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar materi</button><div style="height:10px"></div>' +
        pageHead(baru ? 'Tambah materi' : 'Ubah materi', baru ? 'Isi materi, lalu simpan sebagai draf atau langsung terbitkan.' : esc(m.kelasNama) + ' · terakhir diubah ' + infoUbahMateri(m)) +
        '<form class="grid g-main" id="form-materi" novalidate><div class="card"><div class="card-body form">' +
        '<div class="row"><label class="field"><span>Kelas</span><select class="input" name="kelasId" required>' + (m.kelasId ? '' : '<option value="">— Pilih kelas —</option>') + opsiHtml(kelas, m.kelasId) + '</select></label>' +
        '<label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" list="dl-mapel-materi" maxlength="80" value="' + esc(m.mapel || '') + '" placeholder="mis. Matematika"></label></div>' +
        '<datalist id="dl-mapel-materi">' + mapel.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' +
        '<label class="field"><span>Judul</span><input class="input" name="judul" required maxlength="200" value="' + esc(m.judul || '') + '" placeholder="mis. Ringkasan Bab Eksponen"></label>' +
        '<div class="field"><span>Jenis materi</span><div class="seg">' + ['FILE', 'LINK', 'TEKS'].map(function (t) {
          return '<label><input type="radio" name="tipe" value="' + t + '"' + (m.tipe === t ? ' checked' : '') + '><span>' + TIPE_MATERI[t][0] + '</span></label>';
        }).join('') + '</div></div>' +
        '<div class="field" data-tipe="FILE"><span>File</span>' +
        (m.fileId ? '<div class="file-kini"><span>📄 <b>' + esc(m.namaFile || 'File') + '</b> <span class="muted small">' + ukuranTeks(m.ukuran) + '</span></span><a class="btn sm ghost" href="' + esc(m.url) + '" target="_blank" rel="noopener">' + ikon('ext') + 'Buka</a></div>' : '') +
        '<input class="input" type="file" id="file-materi" style="padding:6px"><small>' + (m.fileId ? 'Pilih file baru hanya bila ingin <b>mengganti</b> file di atas. ' : '') + teksBantuFile() + '</small></div>' +
        '<label class="field" data-tipe="LINK"><span>Tautan</span><input class="input" name="url" type="url" maxlength="1000" placeholder="https://www.youtube.com/watch?v=… atau tautan Google Drive" value="' + esc(m.tipe === 'LINK' ? m.url || '' : '') + '"><small id="info-tautan">Video YouTube dan file Google Drive tampil langsung di halaman siswa.</small></label>' +
        '<label class="field"><span id="label-deskripsi"></span><textarea class="input" name="deskripsi">' + esc(m.deskripsi || '') + '</textarea><small class="right" id="hitung"></small></label>' +
        '</div></div>' +
        '<div class="stack" style="align-self:start"><div class="card"><div class="card-head"><h2>Status</h2></div><div class="card-body form">' +
        '<label class="check"><input type="radio" name="status" value="1"' + (m.terbit ? ' checked' : '') + '><span><b>Terbit</b><br><span class="muted small">Terlihat oleh siswa kelas ini.</span></span></label>' +
        '<label class="check"><input type="radio" name="status" value="0"' + (m.terbit ? '' : ' checked') + '><span><b>Draf</b><br><span class="muted small">Hanya terlihat oleh trainer & admin.</span></span></label>' +
        '<label class="check" id="kotak-kabari"><input type="checkbox" id="kabari"' + (baru || !m.terbit ? ' checked' : '') + '><span>🔔 <span id="teks-kabari"></span><br><span class="muted small">Muncul di menu Notifikasi siswa kelas ini.</span></span></label>' +
        '<div class="actions" style="margin-top:6px"><button type="submit" class="btn" id="simpan">Simpan</button><button type="button" class="btn out" id="pratinjau">Pratinjau</button><button type="button" class="btn ghost" id="batal">Batal</button></div>' +
        '</div></div>' +
        (baru ? '' : '<div class="card"><div class="card-body small"><div class="muted">Dibuat oleh</div><div>' + esc(m.trainerNama || '-') + ' · ' + fmtWaktu(m.dibuat) + '</div>' +
          '<div class="muted" style="margin-top:8px">Terakhir diubah oleh</div><div>' + esc(m.diubahNama || m.trainerNama || '-') + ' · ' + fmtWaktu(m.diubah || m.dibuat) + '</div>' +
          '<button type="button" class="linkbtn" id="hapus" style="color:var(--danger);margin-top:12px">🗑️ Hapus materi ini</button></div></div>') +
        '</div></form>';

      var form = $('#form-materi', el);
      var awal = JSON.stringify(bacaForm(form));
      var berkas = $('#file-materi', form);
      var berubah = function () { return JSON.stringify(bacaForm(form)) !== awal || !!(berkas.files && berkas.files.length); };
      S.jaga = berubah;

      var tipeKini = function () { return bacaForm(form).tipe || 'FILE'; };
      var sesuaikan = function () {
        var d = bacaForm(form);
        var tipe = d.tipe || 'FILE';
        $all('[data-tipe]', form).forEach(function (x) { x.hidden = x.dataset.tipe !== tipe; });
        $('#label-deskripsi', form).textContent = tipe === 'TEKS' ? 'Isi materi (bacaan)' : 'Deskripsi (opsional)';
        form.deskripsi.rows = tipe === 'TEKS' ? 14 : 5;
        form.deskripsi.placeholder = tipe === 'TEKS' ? 'Tulis atau tempel isi bacaan di sini. Tautan (https://…) otomatis dapat diklik siswa.' : 'mis. Baca halaman 1–5 sebelum pertemuan berikutnya.';
        var terbit = d.status === '1';
        $('#kotak-kabari', form).hidden = !terbit;
        $('#teks-kabari', form).textContent = baru || !m.terbit ? 'Beri tahu siswa ada materi baru' : 'Beri tahu siswa bahwa materi diperbarui';
        $('#simpan', form).textContent = terbit ? (baru ? 'Simpan & terbitkan' : 'Simpan perubahan') : 'Simpan sebagai draf';
        var n = form.deskripsi.value.length;
        $('#hitung', form).textContent = n ? n.toLocaleString('id-ID') + ' karakter' : '';
        var url = form.url.value.trim();
        $('#info-tautan', form).textContent = !url ? 'Video YouTube dan file Google Drive tampil langsung di halaman siswa.'
          : youtubeId(url) ? '✓ Video YouTube: diputar langsung di halaman siswa.'
          : driveId(url) ? '✓ File Google Drive: ditampilkan langsung di halaman siswa.'
          : /^https?:\/\//i.test(url) ? 'Siswa membuka tautan ini di tab baru.' : 'Tautan harus diawali http:// atau https://';
      };
      form.oninput = sesuaikan;
      form.onchange = sesuaikan;
      sesuaikan();

      var dataForm = function () {
        var d = bacaForm(form);
        return { kelasId: d.kelasId, mapel: d.mapel.trim(), judul: d.judul.trim(), tipe: d.tipe || 'FILE', url: d.url.trim(), deskripsi: d.deskripsi, terbit: d.status === '1' };
      };
      var periksa = function () {
        var d = dataForm();
        var salah = !d.kelasId ? [form.kelasId, 'Pilih kelas.'] : !d.judul ? [form.judul, 'Judul wajib diisi.']
          : d.tipe === 'LINK' && !/^https?:\/\//i.test(d.url) ? [form.url, 'Isi tautan yang diawali http:// atau https://']
          : d.tipe === 'TEKS' && !d.deskripsi.trim() ? [form.deskripsi, 'Isi materi bacaan wajib diisi.']
          : d.tipe === 'FILE' && !m.fileId && !(berkas.files && berkas.files.length) ? [berkas, 'Pilih file yang akan diunggah.'] : null;
        if (salah) {
          toast(salah[1], 'err');
          salah[0].focus();
          return false;
        }
        return true;
      };
      var kembali = function () { go('materi'); };
      $('#kembali', el).onclick = kembali;
      $('#batal', form).onclick = kembali;
      $('#pratinjau', form).onclick = function () {
        var d = dataForm();
        var k = kelas.filter(function (x) { return x.id === d.kelasId; })[0];
        var fileBaru = d.tipe === 'FILE' && berkas.files && berkas.files[0];
        bukaMateri({
          judul: d.judul || '(tanpa judul)', kelasNama: k ? k.nama : '', mapel: d.mapel, trainerNama: m.trainerNama || S.user.nama, tipe: d.tipe, deskripsi: d.deskripsi,
          url: d.tipe === 'LINK' ? d.url : d.tipe === 'FILE' && !fileBaru ? m.url : '',
          fileId: d.tipe === 'FILE' && !fileBaru ? m.fileId : '', namaFile: fileBaru ? fileBaru.name : d.tipe === 'FILE' ? m.namaFile : '', ukuran: fileBaru ? fileBaru.size : m.ukuran,
        }, { catatan: 'Pratinjau seperti yang dilihat siswa' + (d.terbit ? '' : ' (materi ini masih draf, belum terlihat siswa)') + '.' + (fileBaru ? ' File baru "' + fileBaru.name + '" diunggah saat disimpan.' : '') });
      };
      if ($('#hapus', form)) $('#hapus', form).onclick = function () { hapusMateri(m, function () { go('materi'); }); };

      form.onsubmit = function (e) {
        e.preventDefault();
        if (!periksa()) return;
        var tombol = $('#simpan', form);
        sibukSimpan(tombol, function () {
          var kabar = function (persen) { tombol.textContent = 'Mengunggah file ' + persen + '%…'; };
          return berkasUntukForm(dataForm().tipe === 'FILE' && berkas.files ? berkas.files[0] : null, 'MATERI', '', kabar).then(function (file) {
            tombol.textContent = 'Menyimpan…';
            var d = dataForm();
            d.id = m.id;
            d.diubahSebelum = baru ? undefined : m.diubah || '';
            d.file = d.tipe === 'FILE' ? file : null;
            d.kabari = d.terbit && $('#kabari', form).checked;
            return rpc('trainer.materi.simpan', d);
          }).then(function (r) {
            S.jaga = null;
            var d = dataForm();
            toast((baru ? 'Materi ditambahkan' : 'Perubahan disimpan') + (d.terbit ? '' : ' sebagai draf') + '.' + (r.notifId ? ' Siswa diberi tahu.' : ''), 'ok');
            go('materi', {}, true);
          }).catch(function (err) {
            if (err && err.kode === 'BENTROK') return materiBentrok(err.message);
            throw err;
          });
        });
      };
    });
  },
};

/** Tombol simpan dengan status memproses (galat ditampilkan sebagai toast). */
function sibukSimpan(tombol, fn) {
  var teks = tombol.textContent;
  tombol.disabled = true;
  tombol.textContent = 'Menyimpan…';
  return Promise.resolve().then(fn).catch(function (e) {
    if (e && e.kode !== 'AUTH' && e.kode !== 'GANTI_SANDI') toast(e.message, 'err');
  }).then(function () {
    if (!tombol.isConnected) return;
    tombol.disabled = false;
    tombol.textContent = teks;
  });
}

function materiBentrok(pesan) {
  modal({
    judul: 'Materi sudah diubah orang lain',
    isi: '<p>' + esc(pesan) + '</p><p class="muted small" style="margin-top:10px">Tips: salin dulu teks yang Anda ketik bila ingin memakainya lagi, lalu pilih <b>Muat ulang</b>.</p>',
    tombol: [
      { teks: 'Tetap di sini', kelas: 'out' },
      { teks: 'Muat ulang', aksi: function () { S.jaga = null; renderView(); } },
    ],
  });
}

/* ---------------------------------------------------------------- Evaluasi */
/** Lampiran evaluasi yang dapat dibaca menjadi soal: dokumen (PDF, Word, Excel), dan foto bila foto = true. */
function lampiranSoal(daftar, foto) {
  return (daftar || []).filter(function (l) { var j = jenisFileSoal(l.namaFile, l.mime); return j === 'dokumen' || (foto && j === 'foto'); });
}
/** Seret & lepas file ke sebuah kartu. terima(files, e) → false bila kejadiannya bukan untuk kartu ini. */
function pasangSeretFile(kartu, terima) {
  var adaFile = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; };
  kartu.addEventListener('dragover', function (e) { if (adaFile(e)) { e.preventDefault(); kartu.classList.add('seret'); } });
  kartu.addEventListener('dragleave', function (e) { if (!kartu.contains(e.relatedTarget)) kartu.classList.remove('seret'); });
  kartu.addEventListener('drop', function (e) {
    kartu.classList.remove('seret');
    if (!adaFile(e) || !e.dataTransfer.files.length) return;
    e.preventDefault();
    terima(Array.prototype.slice.call(e.dataTransfer.files), e);
  });
}

VIEWS.evaluasi = {
  baca: function () { return [['trainer.evaluasi']]; },
  render: function (el) {
    siapkanBagian('soal'); // penyunting & pembaca file soal biasanya dibuka dari sini
    return rpc('trainer.evaluasi').then(function (list) {
      // Evaluasi yang file soalnya sudah terunggah tetapi belum berupa soal: satu ketukan menjadi CBT.
      var bisaCbt = function (e) { return !serverSebelum('1.13.0') && (e.tipe === 'TUGAS' || !e.jumlahSoal) && lampiranSoal(e.lampiran).length > 0; };
      el.innerHTML = pageHead('Evaluasi', 'Buat kuis (dinilai otomatis), ujian CBT, atau tugas/latihan soal, lampirkan file apa saja, lalu olah hasilnya.',
        '<button class="btn sec" id="baru-cbt">' + ikon('plus') + 'Ujian CBT</button><button class="btn" id="baru">' + ikon('plus') + 'Buat evaluasi</button>') +
        '<div class="card kartu-otomatis" id="kartu-otomatis"><div class="card-body"><div class="zona-ikon" aria-hidden="true">⚡</div><div class="grow"><h2>CBT otomatis dari file soal</h2>' +
        '<p class="muted small">Unggah file soal <b>PDF</b> atau <b>Word</b> (.docx/.doc). Soal, pilihan jawaban, kunci, gambar, dan rumusnya dibaca sistem lalu menjadi Ujian CBT; Anda tinggal memeriksa dan menerbitkannya. Excel, foto, dan hasil scan juga bisa.</p></div>' +
        '<label class="btn file-btn" id="label-cbt-file">Pilih file soal<input type="file" multiple id="file-cbt" accept="' + TERIMA_IMPOR + '"></label></div></div>' +
        '<div class="card"><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Judul</th><th>Kelas</th><th>Jenis</th><th>Tenggat</th><th>Terkumpul</th><th>Perlu dinilai</th><th>Rata-rata</th><th>Status</th><th></th></tr></thead><tbody>' +
        (list.length ? list.map(function (e) {
          return '<tr><td><b>' + esc(e.judul) + '</b>' + (e.mapel ? '<div class="muted small">' + esc(e.mapel) + '</div>' : '') + '</td><td>' + esc(e.kelasNama) + '</td><td>' + (e.tipe === 'KUIS' ? labelEv(e) + ' · ' + e.jumlahSoal + ' soal' : labelTipeEv(e.tipe)) + ((e.lampiran || []).length ? ' <span class="muted small" title="Lampiran">📎' + e.lampiran.length + '</span>' : '') +
            '</td><td class="nowrap small">' + (e.tenggat ? fmtWaktu(e.tenggat) : '–') + '</td><td>' + e.dikumpulkan + ' / ' + e.jumlahSiswa + '</td><td>' + (e.perluDinilai ? '<span class="badge b-warn">' + e.perluDinilai + '</span>' : '0') +
            '</td><td>' + nilaiSel(e.rataRata) + '</td><td>' + (e.terbit ? '<span class="badge b-ok">Terbit</span>' : '<span class="badge">Draf</span>') + '</td>' +
            '<td class="right nowrap">' + (bisaCbt(e) ? '<button class="btn sm sec" data-jadikan="' + esc(e.id) + '" title="Baca file soal di lampirannya menjadi Ujian CBT">⚡ Jadikan CBT</button> ' : '') +
            (e.cbt ? '<button class="btn sm sec" data-pantau="' + esc(e.id) + '">Pantau</button> ' : '') + '<button class="btn sm" data-hasil="' + esc(e.id) + '">Hasil</button> <button class="btn sm out" data-ubah="' + esc(e.id) + '">Ubah</button></td></tr>';
        }).join('') : '<tr><td colspan="9">' + kosongHtml('Belum ada evaluasi.') + '</td></tr>') + '</tbody></table></div></div>';
      var dariFile = function (files) {
        if (!files.length) return;
        S.fileImpor = files;
        go('evaluasi-edit', { cbt: 1, impor: 1 });
      };
      $('#baru', el).onclick = function () { go('evaluasi-edit'); };
      $('#baru-cbt', el).onclick = function () { go('evaluasi-edit', { cbt: 1 }); };
      $('#file-cbt', el).onchange = function () {
        var files = Array.prototype.slice.call(this.files || []);
        this.value = '';
        dariFile(files);
      };
      pasangSeretFile($('#kartu-otomatis', el), dariFile);
      $all('[data-jadikan]', el).forEach(function (b) {
        b.onclick = function () {
          var e = list.filter(function (x) { return x.id === b.dataset.jadikan; })[0];
          // Tugas (dan kuis yang sudah dikerjakan) dibiarkan utuh: CBT-nya menjadi evaluasi baru.
          go('evaluasi-edit', e.tipe === 'TUGAS' || e.dikumpulkan ? { cbt: 1, dari: e.id } : { id: e.id, jadikan: 1 });
        };
      });
      $all('[data-pantau]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-pantau', { id: b.dataset.pantau }); }; });
      $all('[data-hasil]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-hasil', { id: b.dataset.hasil }); }; });
      $all('[data-ubah]', el).forEach(function (b) { b.onclick = function () { go('evaluasi-edit', { id: b.dataset.ubah }); }; });
    });
  },
};

var CONTOH_TEMPEL_SOAL = 'Bagian: TWK\n1. Pancasila disahkan pada tanggal …\nA. 17 Agustus 1945\nB. 18 Agustus 1945 *\nC. 1 Juni 1945\nPembahasan: Disahkan PPKI pada 18 Agustus 1945.\n\n' +
  '2. Pilih semua bilangan prima.\nA. 2 *\nB. 4\nC. 5 *\n\nBagian: TIU\n3. Tentukan benar atau salah.\n- 2 + 2 = 4 [B]\n- 3 × 3 = 6 [S]\n\n' +
  '4. 25% dari 1.200 adalah …\nJawaban: 300 | tiga ratus\n\nBagian: TKP\n5. Rekan kerja kesulitan menyelesaikan tugas. Sikap saya …\nA. Membiarkan saja [1]\nB. Membantu bila diminta [3]\nC. Menawarkan bantuan [5]\n\n' +
  '6. Jelaskan pengertian logaritma!\nBobot: 5';

function tokenAcak() {
  var huruf = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var t = '';
  for (var i = 0; i < 6; i++) t += huruf.charAt(Math.floor(Math.random() * huruf.length));
  return t;
}

/**
 * Buat/ubah evaluasi. params: {id} = ubah; {cbt: 1} = ujian CBT baru; {cbt: 1, impor: 1} = CBT dari file di S.fileImpor;
 * {cbt: 1, dari: id} = CBT baru dari file soal di lampiran evaluasi lain; {id, jadikan: 1} = kuis ini menjadi CBT dari lampirannya.
 */
VIEWS['evaluasi-edit'] = {
  induk: 'evaluasi',
  penyunting: true,
  baca: function (params) {
    var id = params.id || params.dari;
    return (id ? [['trainer.evaluasi.detail', { id: id }]] : []).concat([['kelas.daftar']]);
  },
  sesudah: function (params, aksi) {
    return aksi === 'trainer.evaluasi.hapus' ? [['trainer.evaluasi']] : [['trainer.evaluasi.detail', { id: '$id' }], ['kelas.daftar']]; // $id = evaluasi yang baru disimpan
  },
  render: function (el, params) {
    var idMuat = params.id || params.dari;
    return Promise.all([idMuat ? rpc('trainer.evaluasi.detail', { id: idMuat }) : Promise.resolve(null), rpc('kelas.daftar')]).then(function (r) {
      var d = params.id ? r[0] : null;
      var asal = !params.id && r[0] ? r[0].evaluasi : null;
      var kelas = r[1];
      if (d && params.jadikan && d.jumlahJawaban) {
        toast('Kuis ini sudah dikerjakan siswa, jadi CBT-nya dibuat sebagai evaluasi baru.', 'info');
        return go('evaluasi-edit', { cbt: 1, dari: d.evaluasi.id }, true);
      }
      var cbtBaru = !d && !!(params.cbt || asal);
      var ev = d ? d.evaluasi : {
        tipe: 'KUIS', cbt: cbtBaru, kkm: asal && asal.kkm !== null && asal.kkm !== undefined ? asal.kkm : 70, tampilkanKunci: !cbtBaru, kelasId: asal ? asal.kelasId : kelas.length ? kelas[0].id : '',
        maksPelanggaran: cbtBaru ? 3 : 0, kunciPerangkat: cbtBaru, acakOpsi: cbtBaru, judul: asal ? (asal.judul + ' (CBT)').slice(0, 200) : '', mapel: asal ? asal.mapel : '', deskripsi: asal ? asal.deskripsi : '',
      };
      var soal = d ? d.soal.map(soalUntukEditor) : [];
      var bagian = (ev.bagian || []).map(function (b) { return { nama: b.nama, durasiMenit: b.durasiMenit || '', ambang: b.ambang === null || b.ambang === undefined ? '' : b.ambang }; });
      var lampiran = (ev.lampiran || []).slice();
      // File asli soal (bisa memuat kunci): disimpan untuk staf, tidak pernah dikirim ke siswa.
      var sumber = (ev.berkasSumber || []).slice();
      if (!kelas.length) {
        el.innerHTML = alertHtml('Anda belum memiliki kelas. Minta admin menambahkan Anda sebagai trainer kelas.', 'warn');
        return;
      }
      var jenisAwal = ev.tipe === 'TUGAS' ? 'TUGAS' : ev.cbt || params.jadikan ? 'CBT' : 'KUIS';
      var radioJenis = function (v, teks) { return '<label><input type="radio" name="tipe" value="' + v + '"' + (jenisAwal === v ? ' checked' : '') + '><span>' + teks + '</span></label>'; };
      var cek = function (nama, teks, nyala, attr) { return '<label class="check"' + (attr || '') + '><input type="checkbox" name="' + nama + '"' + (nyala ? ' checked' : '') + '><span>' + teks + '</span></label>'; };
      el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar evaluasi</button><div style="height:10px"></div>' +
        pageHead(d ? 'Ubah evaluasi' : 'Buat evaluasi', d && d.jumlahJawaban ? '<span class="badge b-warn">' + d.jumlahJawaban + ' siswa sudah mengerjakan</span> Perubahan kunci jawaban akan menghitung ulang nilai otomatis.' :
          asal ? 'Ujian CBT baru dari file soal "' + esc(asal.judul) + '". Evaluasi aslinya tidak berubah.' : '',
          d && ev.cbt ? '<button class="btn sec" id="ke-pantau">📡 Pantau ujian</button>' : '') +
        '<div class="grid g-main"><div class="stack"><div class="card"><div class="card-body"><form class="form" id="form-ev">' +
        '<div class="row"><label class="field"><span>Kelas</span><select class="input" name="kelasId">' + opsiHtml(kelas, ev.kelasId) + '</select></label>' +
        '<label class="field"><span>Mata pelajaran</span><input class="input" name="mapel" value="' + esc(ev.mapel || '') + '"></label></div>' +
        '<label class="field"><span>Judul</span><input class="input" name="judul" required maxlength="200" value="' + esc(ev.judul || '') + '"></label>' +
        '<div class="field"><span>Jenis</span><div class="seg seg-jenis">' + radioJenis('KUIS', 'Kuis (dinilai otomatis)') + radioJenis('CBT', 'Ujian CBT (token & pengawasan)') +
        radioJenis('TUGAS', 'Tugas / latihan soal (dinilai trainer)') + '</div><small id="info-jenis"></small></div>' +
        '<label class="field"><span>Petunjuk</span><textarea class="input" name="deskripsi" rows="4">' + esc(ev.deskripsi || '') + '</textarea></label></form>' +
        '<div class="field" style="margin-top:14px"><span>Lampiran <span class="muted small">— file soal, lembar kerja, gambar, audio listening, video, dll.</span></span>' +
        '<div class="lamp-list" id="lampiran-ev"></div>' +
        '<div><label class="btn sm sec file-btn" id="label-lamp-ev">' + ikon('plus') + 'Tambah file<input type="file" multiple id="file-lamp-ev"></label></div>' +
        '<small id="info-lamp-ev"></small></div></div></div>' +
        '<div class="card" id="kartu-bagian"><div class="card-head"><h2>Bagian / subtes <span class="muted small">(opsional)</span></h2><button class="btn sm sec" id="add-bagian">' + ikon('plus') + 'Bagian</button></div>' +
        '<div class="card-body"><p class="muted small" style="margin-bottom:10px">Kelompokkan soal per subtes, mis. <b>TWK, TIU, TKP</b> (SKD) atau <b>PU, PPU, PBM, PK</b> (UTBK). <b>Ambang batas</b> = skor minimal tiap bagian (passing grade); siswa melihat skor per bagian di hasilnya.</p><div id="daftar-bagian"></div></div></div>' +
        '<div class="card" id="kartu-soal"><div class="card-head"><h2>Soal (<span id="jml">0</span>)</h2><div class="actions">' +
        '<label class="btn sm file-btn" id="label-impor" title="PDF, Word, Excel, atau foto soal — soal dibaca otomatis">⚡ Unggah file soal<input type="file" multiple id="file-impor" accept="' + TERIMA_IMPOR + '"></label>' +
        '<button class="btn sm out" id="tempel">Tempel soal</button><button class="btn sm out" id="kunci-cepat">🔑 Isi kunci sekaligus</button><button class="btn sm out" id="tampilan-siswa">👁 Tampilan siswa</button></div></div>' +
        '<div class="card-body"><div class="tambah-soal"><span class="muted small">Tambah soal:</span>' +
        '<button class="btn sm sec" id="add-pg">' + ikon('plus') + 'Pilihan ganda</button><button class="btn sm sec" id="add-pgk">' + ikon('plus') + 'PG kompleks</button>' +
        '<button class="btn sm sec" id="add-bs">' + ikon('plus') + 'Benar/Salah</button><button class="btn sm sec" id="add-isian">' + ikon('plus') + 'Isian</button>' +
        '<button class="btn sm sec" id="add-esai">' + ikon('plus') + 'Esai</button></div><div id="hasil-impor"></div><div id="berkas-sumber"></div><div id="daftar-soal"></div></div></div></div>' +
        '<div class="card" style="align-self:start"><div class="card-head"><h2>Pengaturan</h2></div><div class="card-body"><form class="form" id="form-atur">' +
        '<label class="field"><span>Dibuka mulai</span><input class="input" type="datetime-local" name="mulai" value="' + esc(ev.mulaiLokal || '') + '"><small>Kosongkan agar langsung terbuka.</small></label>' +
        '<label class="field"><span>Tenggat</span><input class="input" type="datetime-local" name="tenggat" value="' + esc(ev.tenggatLokal || '') + '"><small data-cbt>Ujian tidak dapat dimulai setelah tenggat; yang sedang mengerjakan dikumpulkan otomatis.</small></label>' +
        '<label class="field" data-kuis><span>Durasi pengerjaan (menit)</span><input class="input" type="number" name="durasiMenit" min="1" max="600" value="' + esc(ev.durasiMenit || '') + '"><small id="info-durasi">Kosongkan bila tanpa batas waktu.</small></label>' +
        '<label class="field"><span>KKM (nilai ketuntasan)</span><input class="input" type="number" name="kkm" min="0" max="100" value="' + esc(ev.kkm === null || ev.kkm === undefined ? 70 : ev.kkm) + '"></label>' +
        cek('acakSoal', 'Acak urutan soal', ev.acakSoal, ' data-kuis') +
        cek('acakOpsi', 'Acak urutan pilihan jawaban' + (serverSebelum('1.13.2') ? '' : '<small class="muted" style="display:block">Soal dengan pilihan seperti “A dan B benar” tetap berurutan.</small>'), ev.acakOpsi, ' data-kuis') +
        cek('tampilkanKunci', 'Tampilkan kunci & pembahasan setelah dikumpulkan', ev.tampilkanKunci, ' data-kuis') +
        cek('sembunyikanNilai', 'Sembunyikan nilai sampai diumumkan', ev.sembunyikanNilai, ' data-kuis') +
        '<fieldset class="atur-cbt" data-cbt><legend>Ujian CBT</legend>' +
        '<label class="field"><span>Token ujian</span><span class="actions baris-token"><input class="input token-input" name="token" maxlength="12" autocomplete="off" spellcheck="false" value="' + esc(ev.token || '') + '" placeholder="Tanpa token">' +
        '<button type="button" class="btn sm out" id="acak-token">Acak</button></span><small>Diberikan pengawas saat ujian dimulai. Dapat diganti kapan saja di halaman Pantau.</small></label>' +
        '<label class="field"><span>Kunci ujian setelah keluar halaman (kali)</span><input class="input" type="number" name="maksPelanggaran" min="0" max="50" value="' + esc(ev.maksPelanggaran || 0) + '"><small>0 = hanya dicatat, ujian tidak dikunci.</small></label>' +
        '<label class="field"><span>Waktu minimal sebelum selesai (menit)</span><input class="input" type="number" name="minMenit" min="0" max="600" value="' + esc(ev.minMenit || 0) + '"><small>0 = siswa boleh selesai kapan saja.</small></label>' +
        cek('kunciPerangkat', 'Kunci ke satu perangkat (pindah perangkat harus diizinkan pengawas)', ev.kunciPerangkat) +
        cek('waktuPerBagian', 'Tiap bagian punya waktu sendiri (dikerjakan berurutan, seperti UTBK)', ev.waktuPerBagian) + '</fieldset>' +
        cek('terbit', '<b>Terbitkan</b> (terlihat oleh siswa)', ev.terbit) +
        '<button class="btn" type="submit" style="height:42px">Simpan evaluasi</button>' +
        (d ? '<button class="btn ghost" type="button" id="hapus" style="color:var(--danger)">Hapus evaluasi</button>' : '') + '</form></div></div></div>';

      var formEv = $('#form-ev', el);
      var formAtur = $('#form-atur', el);
      var tombolSimpan = $('button[type=submit]', formAtur);
      var daftarSoal = $('#daftar-soal', el);
      var panelImpor = $('#hasil-impor', el);
      var jenis = function () { return bacaForm(formEv).tipe; };
      var perBagian = function () { return jenis() === 'CBT' && $('[name=waktuPerBagian]', formAtur).checked; };
      var namaBagian = function () { return bagian.map(function (b) { return b.nama; }); };

      var gambarBagian = function () {
        var waktu = perBagian();
        $('#daftar-bagian', el).innerHTML = bagian.length ? '<div class="table-wrap"><table class="t tabel-bagian"><thead><tr><th>Nama bagian</th>' + (waktu ? '<th>Waktu (menit)</th>' : '') +
          '<th>Ambang batas</th><th>Soal</th><th></th></tr></thead><tbody>' +
          bagian.map(function (b, i) {
            var n = soal.filter(function (q) { return q.bagian === b.nama; }).length;
            return '<tr data-b="' + i + '"><td><input class="input" data-bf="nama" maxlength="60" value="' + esc(b.nama) + '" placeholder="mis. TWK" aria-label="Nama bagian"></td>' +
              (waktu ? '<td><input class="input angka" type="number" min="1" max="600" data-bf="durasiMenit" value="' + esc(b.durasiMenit) + '" aria-label="Waktu bagian (menit)"></td>' : '') +
              '<td><input class="input angka" type="number" min="0" step="any" data-bf="ambang" value="' + esc(b.ambang) + '" placeholder="–" aria-label="Ambang batas"></td>' +
              '<td>' + n + '</td><td class="right nowrap"><button type="button" class="btn icon sm ghost" data-bup title="Naik">↑</button><button type="button" class="btn icon sm ghost" data-bdown title="Turun">↓</button>' +
              '<button type="button" class="btn icon sm ghost" data-bdel title="Hapus bagian" style="color:var(--danger)">✕</button></td></tr>';
          }).join('') + '</tbody></table></div>' : '<p class="muted small">Belum ada bagian — semua soal menjadi satu kelompok.</p>';
        $all('tr[data-b]', el).forEach(function (tr) {
          var i = +tr.dataset.b;
          var b = bagian[i];
          $all('[data-bf]', tr).forEach(function (inp) {
            inp.oninput = function () {
              if (inp.dataset.bf === 'nama') {
                var lama = b.nama;
                b.nama = inp.value;
                soal.forEach(function (q) { if (q.bagian === lama) q.bagian = b.nama; });
              } else {
                b[inp.dataset.bf] = inp.value;
                if (inp.dataset.bf === 'durasiMenit') aturDurasi();
              }
            };
            if (inp.dataset.bf === 'nama') inp.onchange = function () { gambarSoal(); };
          });
          $('[data-bup]', tr).onclick = function () { if (i > 0) { bagian.splice(i - 1, 0, bagian.splice(i, 1)[0]); gambarBagian(); } };
          $('[data-bdown]', tr).onclick = function () { if (i < bagian.length - 1) { bagian.splice(i + 1, 0, bagian.splice(i, 1)[0]); gambarBagian(); } };
          $('[data-bdel]', tr).onclick = function () {
            soal.forEach(function (q) { if (q.bagian === b.nama) q.bagian = ''; });
            bagian.splice(i, 1);
            gambarBagian();
            gambarSoal();
          };
        });
        aturDurasi();
      };
      var aturDurasi = function () {
        var inp = $('[name=durasiMenit]', formAtur);
        var info = $('#info-durasi', el);
        if (perBagian()) {
          inp.disabled = true;
          inp.value = bagian.reduce(function (n, b) { return n + (Number(b.durasiMenit) || 0); }, 0) || '';
          info.textContent = 'Otomatis: jumlah waktu semua bagian.';
        } else {
          inp.disabled = false;
          info.textContent = 'Kosongkan bila tanpa batas waktu.';
        }
      };

      /* ---------- Kartu soal ---------- */
      var kolomAktif = null; // kolom teks soal yang terakhir diketik: tujuan alat pangkat, rumus, dan letak gambar
      var dokAsli = null; // file soal yang halamannya terbuka: {nama, halaman, kanvas(no), potong(asal, nama)}
      var sumberHalaman = function () { return sumber.filter(function (s) { var j = jenisFile(s); return j === 'pdf' || j === 'gambar'; }); };
      var pilihanKartu = function (q) {
        return { bagian: namaBagian(), potong: !!(dokAsli && dokAsli.potong) || sumberHalaman().length > 0, asli: !!(q.asal && q.asal.length && dokAsli && dokAsli.potong) };
      };
      var kotakSoal = function (q) { return $('#daftar-soal > .q[data-i="' + soal.indexOf(q) + '"]', el); };
      var gambarSoal = function () {
        $('#jml', el).textContent = soal.length;
        daftarSoal.innerHTML = soal.length ? soal.map(function (q, i) { return kartuSoalHtml(q, i, pilihanKartu(q)); }).join('') : zonaImporHtml();
        $all('[data-impor]', daftarSoal).forEach(function (inp) { inp.onchange = function () { ambilFile(inp); }; });
        $all('[data-bantuan-bentuk]', daftarSoal).forEach(function (b) { b.onclick = dialogBentukSoal; });
        $all('[data-templat]', daftarSoal).forEach(function (b) { b.onclick = function () { unduhTemplatSoal(); toast('Templat Word diunduh. Isi soal Anda dengan pola yang sama, lalu unggah kembali.', 'ok'); }; });
        $all('.q', daftarSoal).forEach(function (box) { pasangKartu(box, soal[+box.dataset.i]); });
      };
      /** Gambar ulang satu kartu saja (tipe berubah, pilihan ditambah, lampiran dilepas). */
      var segarkanKartu = function (q) {
        var box = kotakSoal(q);
        if (!box) return;
        var t = document.createElement('div');
        t.innerHTML = kartuSoalHtml(q, soal.indexOf(q), pilihanKartu(q));
        var baru = t.firstChild;
        box.parentNode.replaceChild(baru, box);
        pasangKartu(baru, q);
      };
      /** Perbarui pratinjau (dan daftar gambar) satu soal tanpa mengganggu kolom yang sedang diketik. */
      var segarkanIsi = function (q, gambar) {
        var box = kotakSoal(q);
        if (!box) return;
        if (gambar) $('[data-strip]', box).innerHTML = stripGambarHtml(q);
        var perlu = butuhPratinjau(q);
        $('.pratinjau-soal', box).classList.toggle('hidden', !perlu);
        $('[data-pratinjau]', box).innerHTML = perlu ? pratinjauSoalHtml(q) : '';
      };
      var tungguSegar = [];
      var timerSegar = 0;
      var segarkanNanti = function (q) {
        if (tungguSegar.indexOf(q) < 0) tungguSegar.push(q);
        clearTimeout(timerSegar);
        timerSegar = setTimeout(function () { tungguSegar.splice(0).forEach(function (x) { segarkanIsi(x); }); }, 250);
      };
      /** Tulis ulang isi kolom teks dari datanya setelah penanda gambar berubah. */
      var tulisKolom = function (q) {
        var box = kotakSoal(q);
        if (!box) return;
        $all('[data-teks]', box).forEach(function (inp) { inp.value = q[inp.dataset.f] || ''; });
        $all('[data-opsi]', box).forEach(function (inp) { inp.value = q.opsi[+inp.dataset.opsi] || ''; });
      };
      var CEK_KUNCI = /^(?:kunci|isi jawaban|tentukan |isi poin)/i;
      var CEK_BENTUK = /^(?:kunci|isi jawaban|tentukan |isi poin|pilihan jawaban|ada pilihan jawaban|soal menjodohkan|pernyataannya lebih)/i;
      var CEK_PILIHAN = /^(?:pilihan jawabannya tidak terbaca|ada pilihan jawaban yang masih kosong)/i;
      /** Hapus catatan "perlu dicek" yang sudah dibereskan (pola); null = semua. */
      var kurangiCek = function (q, pola) {
        if (!q.perluCek) return;
        q.perluCek = pola ? q.perluCek.filter(function (x) { return !pola.test(x); }) : [];
        var box = kotakSoal(q);
        var c = box && $('.cek-impor', box);
        if (q.perluCek.length) { if (c) $('span', c).textContent = '⚠ ' + q.perluCek.join('; '); } else {
          q.perluCek = null;
          if (box) box.classList.remove('perlu-cek');
          if (c) c.remove();
        }
        gambarDaftarCek();
      };
      var pasangKartu = function (box, q) {
        $all('[data-f]', box).forEach(function (inp) {
          var f = inp.dataset.f;
          var set = function () { q[f] = f === 'bobot' ? Number(inp.value) : inp.value; };
          inp.oninput = inp.dataset.teks !== undefined ? function () { set(); segarkanNanti(q); } : set;
          if (f === 'bagian') inp.onchange = function () { set(); gambarBagian(); };
        });
        $('[data-tipe]', box).onchange = function () {
          ubahTipeSoal(q, this.value);
          kurangiCek(q, CEK_BENTUK);
          // Soal dari file yang kuncinya belum pasti di bentuk barunya tetap bertanda kuning.
          if (q.nomorAsli !== undefined && catatanKunci(q)) q.perluCek = (q.perluCek || []).concat(catatanKunci(q));
          segarkanKartu(q);
          gambarDaftarCek();
        };
        var pilihLabel = $('[data-label-bs]', box);
        if (pilihLabel) pilihLabel.onchange = function () {
          q.labelBs = pilihLabel.value === 'lain' ? ['', ''] : +pilihLabel.value ? PASANGAN_BS[+pilihLabel.value].slice() : null;
          segarkanKartu(q);
          var isi = $('[data-label-isi]', kotakSoal(q));
          if (isi) isi.focus();
        };
        $all('[data-label-isi]', box).forEach(function (inp) {
          inp.oninput = function () {
            q.labelBs[+inp.dataset.labelIsi] = inp.value.trim();
            labelBsSoal(q).forEach(function (t, n) { $all('[data-label-' + n + ']', box).forEach(function (x) { x.textContent = t; }); });
          };
        });
        var cekOk = $('[data-cek-ok]', box);
        if (cekOk) cekOk.onclick = function () { kurangiCek(q, null); };
        $all('[data-opsi]', box).forEach(function (inp) {
          inp.oninput = function () {
            q.opsi[+inp.dataset.opsi] = inp.value;
            if (q.opsi.every(function (o) { return String(o).trim(); })) kurangiCek(q, CEK_PILIHAN);
            segarkanNanti(q);
          };
        });
        $all('[data-kunci]', box).forEach(function (inp) { inp.onchange = function () { q.kunci = +inp.dataset.kunci; kurangiCek(q, CEK_KUNCI); }; });
        $all('[data-kunci-jamak]', box).forEach(function (inp) {
          inp.onchange = function () {
            var j = +inp.dataset.kunciJamak;
            var set = (q.kunciJamak || []).filter(function (k) { return k !== j; });
            if (inp.checked) set.push(j);
            q.kunciJamak = set.sort(function (a, b) { return a - b; });
            kurangiCek(q, CEK_KUNCI);
          };
        });
        $all('[data-bs]', box).forEach(function (inp) {
          inp.onchange = function () {
            if (!Array.isArray(q.kunciJamak)) q.kunciJamak = q.opsi.map(function () { return null; });
            q.kunciJamak[+inp.dataset.bs] = inp.value === '1';
            if (q.kunciJamak.length >= q.opsi.length && q.kunciJamak.every(function (v) { return v === true || v === false; })) kurangiCek(q, CEK_KUNCI);
          };
        });
        $all('[data-poin]', box).forEach(function (inp) { inp.oninput = function () { q.poinOpsi[+inp.dataset.poin] = inp.value === '' ? '' : Number(inp.value); if (Number(inp.value) > 0) kurangiCek(q, CEK_KUNCI); }; });
        var pakaiPoin = $('[data-pakai-poin]', box);
        if (pakaiPoin) {
          pakaiPoin.onchange = function () {
            q.poinOpsi = pakaiPoin.checked ? q.opsi.map(function () { return ''; }) : null;
            if (pakaiPoin.checked) q.kunci = null;
            segarkanKartu(q);
          };
        }
        var isian = $('[data-isian]', box);
        if (isian) isian.oninput = function () { q.kunciJamak = isian.value.split('|').map(function (x) { return x.trim(); }).filter(Boolean); if (q.kunciJamak.length) kurangiCek(q, CEK_KUNCI); };
        $all('[data-delopsi]', box).forEach(function (b) {
          b.onclick = function () {
            var j = +b.dataset.delopsi;
            q.opsi.splice(j, 1);
            if (Array.isArray(q.poinOpsi)) q.poinOpsi.splice(j, 1);
            if (q.tipe === 'PG') {
              if (q.kunci === j) q.kunci = null;
              else if (q.kunci > j) q.kunci--;
            } else if (q.tipe === 'PGK') {
              q.kunciJamak = (q.kunciJamak || []).filter(function (k) { return k !== j; }).map(function (k) { return k > j ? k - 1 : k; });
            } else if (q.tipe === 'BS' && Array.isArray(q.kunciJamak)) {
              q.kunciJamak.splice(j, 1);
            }
            kurangiCek(q, /^(?:pilihan jawaban lebih|ada pilihan jawaban yang masih kosong|pernyataannya lebih)/);
            segarkanKartu(q);
          };
        });
        var add = $('[data-addopsi]', box);
        if (add) {
          add.onclick = function () {
            q.opsi.push('');
            if (Array.isArray(q.poinOpsi)) q.poinOpsi.push('');
            if (q.tipe === 'BS') { if (!Array.isArray(q.kunciJamak)) q.kunciJamak = []; q.kunciJamak.push(null); }
            segarkanKartu(q);
            var inp = $all('[data-opsi]', kotakSoal(q)).pop();
            if (inp) inp.focus();
          };
        }
        $('[data-del]', box).onclick = function () { soal.splice(soal.indexOf(q), 1); gambarSoal(); gambarBagian(); gambarDaftarCek(); };
        $('[data-lamp-soal]', box).onchange = function () {
          var files = Array.prototype.slice.call(this.files || []);
          this.value = '';
          tambahFileSoal(q, files, $('[data-label-lamp]', box));
        };
        var lepas = $('[data-hapus-lamp]', box);
        if (lepas) lepas.onclick = function () { q.lampiran = null; segarkanKartu(q); };
        var geser = function (n) {
          var i = soal.indexOf(q);
          if (i + n < 0 || i + n >= soal.length) return;
          soal.splice(i + n, 0, soal.splice(i, 1)[0]);
          gambarSoal();
          gambarDaftarCek();
        };
        $('[data-up]', box).onclick = function () { geser(-1); };
        $('[data-down]', box).onclick = function () { geser(1); };
      };

      /* ---------- Gambar di dalam soal ---------- */
      var antrean = antreanGambar(function (g) {
        soal.forEach(function (q) { if (q.gambar.indexOf(g) >= 0) segarkanIsi(q, true); });
        if (menungguSimpan) menungguSimpan();
      });
      var CEK_GBR = /gambar/i;
      var tambahGambar = function (q, f, kolom) {
        q.gambar.push(antrean.tambah({ nama: f.name, namaFile: f.name, ukuran: f.size, berkas: f }));
        if (kolom) sisipTeks(kolom, (kolom.value && !/\s$/.test(kolom.value.slice(0, kolom.selectionStart)) ? ' ' : '') + '[GAMBAR ' + q.gambar.length + ']');
        kurangiCek(q, CEK_GBR);
        segarkanIsi(q, true);
      };
      /** Gambar masuk ke daftar gambar soal (langsung di pilihan/pembahasan bila kursor sedang di sana); file lain menjadi lampiran soal. */
      var tambahFileSoal = function (q, files, label) {
        var box = kotakSoal(q);
        var kolom = kolomAktif && box.contains(kolomAktif) && kolomAktif.dataset.f !== 'pertanyaan' ? kolomAktif : null;
        var lain = files.filter(function (f) {
          if (jenisFile({ namaFile: f.name, mime: f.type }) !== 'gambar') return true;
          tambahGambar(q, f, kolom);
          return false;
        });
        if (!lain.length) return;
        var tulis = function (t) { if (label.firstChild) label.firstChild.textContent = t; };
        tulis('Mengunggah…');
        unggahLampiran(lain[0], 'EVALUASI', '', function (persen) { tulis('Mengunggah ' + persen + '%…'); }).then(function (meta) {
          q.lampiran = meta;
          segarkanKartu(q);
        }, function (e) { tulis('🖼 Gambar / file'); toast(e.message, 'err'); });
      };
      /** Pindahkan (atau tulis) penanda [GAMBAR n] ke posisi kursor. */
      var letakkanGambar = function (q, n, kolom) {
        sisipTeks(kolom, '\u0002');
        var tanda = '[GAMBAR ' + (n + 1) + ']';
        var lama = new RegExp('[ \\t]*\\[\\s*(?:GAMBAR|GBR)\\s*' + (n + 1) + '\\s*\\]', 'gi');
        var ubah = function (t) { return String(t || '').replace(lama, '').replace(/([^\s\u0002])\u0002/, '$1 \u0002').replace('\u0002', tanda); };
        q.pertanyaan = ubah(q.pertanyaan);
        q.opsi = q.opsi.map(ubah);
        q.pembahasan = ubah(q.pembahasan);
        tulisKolom(q);
        segarkanIsi(q);
      };
      /** File asli untuk dipotong: yang baru dibaca, atau file sumber yang tersimpan di Google Drive. */
      var bukaAsli = function () {
        if (dokAsli && dokAsli.potong) return Promise.resolve(dokAsli);
        return pilihFile(sumberHalaman(), 'Ambil gambar dari file mana?', false).then(function (pilih) {
          if (!pilih) return null;
          toast('Membuka file asli…', 'info');
          return ambilBerkas(pilih[0]).then(bukaHalamanFile).then(function (h) { dokAsli = h; return h; });
        });
      };
      var potongGambar = function (q, hal) {
        var box = kotakSoal(q);
        var kolom = kolomAktif && box.contains(kolomAktif) && kolomAktif.dataset.f !== 'pertanyaan' ? kolomAktif : null;
        return bukaAsli().then(function (h) { if (h) dialogHalaman(h, { hal: hal, pakai: function (f) { tambahGambar(q, f, kolom); } }); });
      };
      var lihatAsli = function (q) {
        var a = q.asal[0];
        // Hasil OCR hanya diketahui halamannya: buka halaman itu agar bagian yang diperlukan dapat dipotong.
        if (dokAsli.ocr && dokAsli.ocr.indexOf(a.hal) >= 0) return potongGambar(q, a.hal);
        return dokAsli.potong(q.asal, 'soal-' + (soal.indexOf(q) + 1) + '.png').then(function (f) {
          var url = URL.createObjectURL(f);
          modal({
            judul: 'Soal ' + (soal.indexOf(q) + 1) + ' di file asli',
            lebar: true,
            isi: '<div class="zoom-wadah"><img class="zoom-besar" alt="Soal di file asli" src="' + url + '"></div><p class="muted small" style="margin-top:8px">Bila teksnya terbaca keliru, perbaiki di editor atau tampilkan soalnya sebagai gambar.</p>',
            tombol: [
              { teks: 'Tutup', kelas: 'out' },
              { teks: 'Tambahkan gambarnya', kelas: 'sec', aksi: function () { tambahGambar(q, f); } },
              {
                teks: 'Tampilkan sebagai gambar',
                aksi: function () {
                  q.pertanyaan = 'Perhatikan soal pada gambar berikut.';
                  if (q.tipe !== 'ISIAN' && q.tipe !== 'ESAI') q.opsi = q.opsi.map(function (o, j) { return (q.tipe === 'BS' ? 'Pernyataan ' + (j + 1) : 'Pilihan ' + huruf(j)); });
                  q.gambar = [];
                  tambahGambar(q, f);
                  segarkanKartu(q);
                  if (serverSebelum('1.13.2') && $('[name=acakOpsi]', formAtur).checked && (q.tipe === 'PG' || q.tipe === 'PGK')) toast('Huruf pilihan mengikuti gambar, jadi "Acak urutan pilihan jawaban" sebaiknya dimatikan.', 'info');
                },
              },
            ],
          });
        });
      };

      daftarSoal.addEventListener('mousedown', function (e) { if (e.target.closest('button[data-alat], [data-g-sisip]')) e.preventDefault(); });
      daftarSoal.addEventListener('focusin', function (e) { if (e.target.matches('[data-teks], [data-opsi]')) kolomAktif = e.target; });
      daftarSoal.addEventListener('paste', function (e) {
        var box = e.target.closest('.q');
        var data = e.clipboardData;
        // Salinan dari Word membawa teks sekaligus gambarnya; yang ditempel sebagai gambar hanya bila memang tanpa teks.
        if (!box || !data || !data.files || !data.files.length || data.getData('text/plain')) return;
        e.preventDefault();
        tambahFileSoal(soal[+box.dataset.i], Array.prototype.slice.call(data.files), $('[data-label-lamp]', box));
      });
      daftarSoal.addEventListener('click', function (e) {
        var t = e.target.closest('button[data-alat], [data-g-sisip], [data-g-hapus], [data-g-ulang]');
        if (!t) return;
        var box = t.closest('.q');
        var q = soal[+box.dataset.i];
        var kolom = kolomAktif && box.contains(kolomAktif) ? kolomAktif : null;
        if (!kolom) { kolom = $('[data-f=pertanyaan]', box); kolom.setSelectionRange(kolom.value.length, kolom.value.length); }
        var item = t.closest('[data-g]');
        var n = item ? +item.dataset.g : -1;
        var galat = function (er) { toast(er.message, 'err'); };
        if (t.dataset.gSisip !== undefined) letakkanGambar(q, n, kolom);
        else if (t.dataset.gUlang !== undefined) { antrean.tambah(q.gambar[n]); segarkanIsi(q, true); } else if (t.dataset.gHapus !== undefined) {
          lepasGambarSoal(q, n);
          tulisKolom(q);
          segarkanIsi(q, true);
        } else if (t.dataset.alat === 'sup' || t.dataset.alat === 'sub') sisipTeks(kolom, '<' + t.dataset.alat + '>', '</' + t.dataset.alat + '>');
        else if (t.dataset.alat === 'rumus') dialogRumus(kolom);
        else if (t.dataset.alat === 'potong') potongGambar(q, q.asal && q.asal.length && dokAsli ? q.asal[0].hal : 1).catch(galat);
        else if (t.dataset.alat === 'asli') lihatAsli(q).catch(galat);
        else if (t.dataset.alat === 'siswa') tampilanSiswa(q);
      });

      /* ---------- Lampiran & file sumber soal ---------- */
      var berkasLokal = {}; // fileId → File yang baru dipilih dari perangkat ini (tidak perlu diambil lagi dari Google Drive)
      var tersimpan = function (l) { return !!d && (ev.lampiran || []).concat(ev.berkasSumber || []).some(function (x) { return x.fileId === l.fileId; }); };
      var ambilBerkas = function (l, kabar) {
        if (l.berkas) return Promise.resolve(l.berkas);
        if (berkasLokal[l.fileId]) return Promise.resolve(berkasLokal[l.fileId]);
        return ambilBerkasEvaluasi(l, l.dari || (tersimpan(l) ? ev.id : ''), kabar).then(function (f) { berkasLokal[l.fileId] = f; return f; });
      };
      /** Beberapa file: pilih yang mana (jamak = boleh lebih dari satu). Satu file langsung dipakai. → [metadata] atau null. */
      var pilihFile = function (daftar, tanya, jamak) {
        if (daftar.length < 2) return Promise.resolve(daftar.length ? daftar : null);
        return new Promise(function (ok) {
          var m = modal({
            judul: tanya,
            wajib: true,
            isi: '<div class="stack">' + daftar.map(function (l, i) {
              return '<label class="check"><input type="' + (jamak ? 'checkbox' : 'radio') + '" name="pilih-file" value="' + i + '"' + (jamak || !i ? ' checked' : '') + '><span>' + esc(l.namaFile) + '</span></label>';
            }).join('') + '</div>' + (jamak ? '<p class="muted small" style="margin-top:10px">File kunci jawaban boleh ikut dipilih; kuncinya dipasangkan ke soal menurut nomornya.</p>' : ''),
            tombol: [
              { teks: 'Batal', kelas: 'out', aksi: function () { ok(null); } },
              {
                teks: 'Lanjutkan',
                aksi: function (x) {
                  var pilih = $all('input[name=pilih-file]:checked', x.el).map(function (c) { return daftar[+c.value]; });
                  if (!pilih.length) { toast('Pilih minimal satu file.', 'err'); return false; }
                  ok(pilih);
                },
              },
            ],
          });
          $('[data-tutup]', m.el).onclick = function () { m.tutup(); ok(null); };
        });
      };
      var gambarLampiran = function () {
        var tugas = jenis() === 'TUGAS';
        $('#lampiran-ev', el).innerHTML = lampiran.map(function (l, i) {
          var bisa = jenisFileSoal(l.namaFile, l.mime) && (berkasLokal[l.fileId] || !serverSebelum('1.13.0'));
          return lampiranHtml(l, { hapus: i, aksi: bisa ? '<button type="button" class="btn sm" data-baca-lamp="' + i + '" title="Soal di file ini dibaca otomatis">⚡ ' + (tugas ? 'Jadikan CBT' : 'Baca jadi soal') + '</button>' : '' });
        }).join('');
        $('#info-lamp-ev', el).textContent = teksBantuFile() + (tugas ? ' File soal PDF/Word dapat dijadikan Ujian CBT dengan tombol ⚡.' :
          ' File soal PDF/Word langsung dibaca menjadi soal. Lampiran lain baru terlihat siswa setelah mulai mengerjakan.');
        $all('[data-hapus-lamp]', $('#lampiran-ev', el)).forEach(function (b) {
          b.onclick = function () { lampiran.splice(+b.dataset.hapusLamp, 1); gambarLampiran(); };
        });
        $all('[data-baca-lamp]', el).forEach(function (b) { b.onclick = function () { jadikanSoal(lampiran[+b.dataset.bacaLamp]); }; });
        gambarSumber();
      };
      var gambarSumber = function () {
        var app = !!window.NuraHP;
        $('#berkas-sumber', el).innerHTML = sumber.length ? '<div class="berkas-sumber"><div class="small"><b>File sumber soal</b> <span class="muted">— hanya untuk trainer & admin, tidak terlihat siswa</span></div>' + sumber.map(function (s, i) {
          return '<div class="lamp" data-s="' + i + '"><span class="lamp-ikon">' + IKON_FILE[jenisFile(s)] + '</span><span class="grow"><b>' + esc(s.namaFile) + '</b> <span class="muted small">' +
            (s.status ? 'menyimpan ke Google Drive' + (s.persen ? ' ' + s.persen + '%' : '') + '…' : ukuranTeks(s.ukuran)) + '</span></span>' +
            '<button type="button" class="btn sm sec" data-s-lihat>Lihat</button>' + (app ? '' : '<button type="button" class="btn sm out" data-s-unduh>Unduh</button>') +
            '<button type="button" class="btn sm out" data-s-baca>Baca ulang</button><button type="button" class="btn icon sm ghost" data-s-hapus title="Hapus file sumber" aria-label="Hapus file sumber" style="color:var(--danger)">✕</button></div>';
        }).join('') + '</div>' : '';
        $all('[data-s]', $('#berkas-sumber', el)).forEach(function (x) {
          var s = sumber[+x.dataset.s];
          var pakai = function (tombol, fn) { $(tombol, x).onclick = function () { sibuk(this, function () { return ambilBerkas(s).then(fn); }); }; };
          pakai('[data-s-lihat]', dialogBerkas);
          if (!app) pakai('[data-s-unduh]', unduhBerkas);
          $('[data-s-baca]', x).onclick = function () { imporSoal([{ meta: s }]); };
          $('[data-s-hapus]', x).onclick = function () { sumber.splice(sumber.indexOf(s), 1); gambarSumber(); };
        });
      };
      /** Simpan file asli di Google Drive (di latar belakang) agar dapat dibuka lagi oleh staf. */
      var tambahSumber = function (f) {
        var s = { namaFile: f.name, ukuran: f.size, mime: f.type, berkas: f, status: 'unggah' };
        sumber.push(s);
        unggahSumber(s);
      };
      var unggahSumber = function (s) {
        s.status = 'unggah';
        s.janji = unggahLampiran(s.berkas, 'SUMBER', '', function (persen) { s.persen = persen; gambarSumber(); }).then(function (meta) {
          ['fileId', 'namaFile', 'ukuran', 'mime'].forEach(function (k) { s[k] = meta[k]; });
        }, function (e) {
          console.warn('File sumber soal tidak tersimpan: ' + e.message);
          if (sumber.indexOf(s) < 0) return;
          sumber.splice(sumber.indexOf(s), 1);
          toast('File asli "' + s.namaFile + '" tidak ikut tersimpan di Google Drive. Soalnya tetap aman.', 'info');
        }).then(function () { s.status = ''; gambarSumber(); });
      };
      pasangUnggahBanyak($('#file-lamp-ev', el), 'EVALUASI', '', function (meta, f) { berkasLokal[meta.fileId] = f; lampiran.push(meta); gambarLampiran(); }, {
        label: $('#label-lamp-ev', el),
        akhir: function (baru) {
          // File soal yang dilampirkan ke kuis/ujian yang masih kosong langsung dibaca menjadi soal. Setumpuk file
          // (mis. lembar kerja) dibiarkan menjadi lampiran; masing-masing dapat dibaca lewat tombol ⚡.
          var dokumen = lampiranSoal(baru);
          if (dokumen.length && dokumen.length <= 5 && jenis() !== 'TUGAS' && !soal.length) bacaLampiran(dokumen, { diam: true });
        },
      });
      var bacaLampiran = function (daftar, o) {
        return pilihFile(daftar, 'File mana yang berisi soal?', true).then(function (pilih) {
          if (pilih) return imporSoal(pilih.map(function (l) { return { meta: l }; }), o);
        });
      };
      /** Tombol ⚡ pada lampiran. Tugas yang sudah tersimpan tetap utuh: CBT-nya dibuat sebagai evaluasi baru. */
      var jadikanSoal = function (l) {
        if (jenis() === 'TUGAS' && d) {
          if (tersimpan(l)) return go('evaluasi-edit', { cbt: 1, dari: ev.id });
          S.fileImpor = [berkasLokal[l.fileId]];
          return go('evaluasi-edit', { cbt: 1, impor: 1 });
        }
        if (jenis() === 'TUGAS') {
          $('input[name=tipe][value=CBT]', formEv).checked = true;
          formAtur.maksPelanggaran.value = 3;
          formAtur.kunciPerangkat.checked = formAtur.acakOpsi.checked = true;
          formAtur.tampilkanKunci.checked = false;
          sesuaikanTipe();
        }
        return imporSoal([{ meta: l }]);
      };

      var INFO_JENIS = {
        KUIS: 'Dikerjakan siswa dari menu Evaluasi dan dinilai otomatis (esai dinilai trainer).',
        CBT: 'Mode ujian: token dari pengawas, satu soal per layar, panel nomor & ragu-ragu, simpan otomatis, deteksi keluar halaman, dan halaman Pantau untuk pengawas.',
        TUGAS: 'Siswa mengumpulkan teks, tautan, atau file; trainer memberi nilai.',
      };
      var sesuaikanTipe = function () {
        var j = jenis();
        var kuis = j !== 'TUGAS';
        $('#kartu-soal', el).classList.toggle('hidden', !kuis);
        $('#kartu-bagian', el).classList.toggle('hidden', !kuis);
        $all('[data-kuis]', el).forEach(function (x) { x.classList.toggle('hidden', !kuis); });
        $all('[data-cbt]', el).forEach(function (x) { x.classList.toggle('hidden', j !== 'CBT'); });
        $('#info-jenis', el).textContent = INFO_JENIS[j] || '';
        gambarBagian();
        gambarLampiran();
      };
      $all('input[name=tipe]', el).forEach(function (r) { r.onchange = sesuaikanTipe; });
      $('[name=waktuPerBagian]', formAtur).onchange = function () {
        if (this.checked && !bagian.length) toast('Tambahkan bagian beserta waktunya di kartu "Bagian / subtes".', 'info');
        gambarBagian();
      };
      $('#acak-token', el).onclick = function () { $('[name=token]', formAtur).value = tokenAcak(); };
      var bagianBaru = function () {
        var n = bagian.length + 1;
        var nb = namaBagian();
        while (nb.indexOf('Bagian ' + n) >= 0) n++;
        return 'Bagian ' + n;
      };
      $('#add-bagian', el).onclick = function () {
        bagian.push({ nama: bagianBaru(), durasiMenit: '', ambang: '' });
        // Bila ini bagian pertama, soal yang sudah ada otomatis masuk ke bagian ini.
        if (bagian.length === 1) soal.forEach(function (q) { if (!q.bagian) q.bagian = bagian[0].nama; });
        gambarBagian();
        gambarSoal();
        var inp = $all('[data-bf=nama]', el).pop();
        if (inp) { inp.focus(); inp.select(); }
      };
      var bagianSoalBaru = function () {
        var nb = namaBagian();
        if (!nb.length) return '';
        var akhir = soal.length ? soal[soal.length - 1].bagian : '';
        return nb.indexOf(akhir) >= 0 ? akhir : nb[nb.length - 1];
      };
      var tambahSoal = function (tipe) {
        var q = { tipe: 'PG', pertanyaan: '', opsi: ['', '', '', ''], kunci: 0, kunciJamak: null, poinOpsi: null, bobot: tipe === 'ESAI' ? 5 : 1, pembahasan: '', bagian: bagianSoalBaru(), gambar: [], lampiran: null };
        if (tipe === 'ESAI') { q.opsi = []; q.kunci = null; }
        ubahTipeSoal(q, tipe);
        if (tipe === 'PGK') q.kunciJamak = [];
        soal.push(q);
        gambarSoal();
        gambarBagian();
        var box = kotakSoal(q);
        if (box) { box.scrollIntoView({ block: 'center' }); $('[data-f=pertanyaan]', box).focus(); }
      };
      [['#add-pg', 'PG'], ['#add-pgk', 'PGK'], ['#add-bs', 'BS'], ['#add-isian', 'ISIAN'], ['#add-esai', 'ESAI']].forEach(function (x) {
        $(x[0], el).onclick = function () { tambahSoal(x[1]); };
      });
      $('#kunci-cepat', el).onclick = function () {
        if (!soal.length) return toast('Belum ada soal. Unggah file soal atau tambahkan soal dahulu.', 'info');
        dialogKunciCepat(soal, function (daftar) {
          daftar.forEach(function (q) { kurangiCek(q, CEK_KUNCI); });
          gambarSoal();
          toast(daftar.length + ' kunci jawaban dipasang.', 'ok');
        });
      };
      $('#tampilan-siswa', el).onclick = function () { tampilanSiswa(soal[0]); };
      $('#tempel', el).onclick = function () {
        modal({
          judul: 'Tempel banyak soal sekaligus',
          lebar: true,
          isi: '<div class="small" style="margin-bottom:8px"><p>Boleh disalin langsung dari Word, Excel, ChatGPT, atau Gemini, termasuk tabelnya. Pisahkan setiap soal dengan baris kosong.</p><ul class="daftar-bantu">' +
            '<li><b>Pilihan ganda</b>: tandai jawaban benar dengan <b>*</b> di akhir pilihan atau baris <b>Kunci: B</b>.</li>' +
            '<li><b>PG kompleks</b>: tandai lebih dari satu pilihan dengan <b>*</b> atau <b>Kunci: A, C</b>.</li>' +
            '<li><b>Poin per pilihan</b> (TKP): tulis poin di akhir pilihan, mis. <b>A. … [5]</b>.</li>' +
            '<li><b>Benar/Salah</b>: tiap pernyataan diawali <b>-</b> dan diakhiri <b>[B]</b> atau <b>[S]</b> (juga <b>[Ya]</b>/<b>[Tidak]</b>, <b>[Sesuai]</b>/<b>[Tidak sesuai]</b>), atau baris <b>Kunci: B, S, B</b>.</li>' +
            '<li><b>Isian singkat</b>: baris <b>Jawaban: 300 | tiga ratus</b>. Soal tanpa pilihan & jawaban dianggap <b>esai</b>.</li>' +
            '<li>Bentuknya juga boleh disebut di awal soal, mis. <b>[PG Kompleks]</b>, <b>[Benar/Salah]</b>, atau <b>[Isian]</b>.</li>' +
            '<li><b>Bagian: TWK</b> mengelompokkan soal sesudahnya; <b>Bobot: 2</b> mengatur bobot; <b>Pembahasan: …</b> opsional.</li>' +
            '<li>Rumus ditulis di antara tanda dolar, mis. <b>$\\frac{1}{2}$</b>; pangkat dan indeks dengan <b>x&lt;sup&gt;2&lt;/sup&gt;</b> dan <b>H&lt;sub&gt;2&lt;/sub&gt;O</b>.</li>' +
            '<li>Kunci juga boleh ditulis di akhir: baris <b>KUNCI JAWABAN</b> lalu <b>1. B 2. C 3. A</b>. Punya file Word/PDF? Pakai tombol <b>Unggah file soal</b>.</li></ul></div>' +
            '<details><summary class="small linkbtn">Lihat contoh</summary><code class="copy">' + esc(CONTOH_TEMPEL_SOAL) + '</code></details>' +
            '<textarea class="input" id="teks-tempel" rows="12" style="margin-top:10px" placeholder="Tempel soal di sini…"></textarea>',
          tombol: [
            { teks: 'Batal', kelas: 'out' },
            {
              teks: 'Tambahkan',
              aksi: function (m) {
                var hasil = parseTempelSoal($('#teks-tempel', m.el).value);
                if (!hasil.soal.length) { toast('Tidak ada soal yang terbaca.', 'err'); return false; }
                var nb = namaBagian();
                var baru = hasil.bagian.filter(function (n) { return nb.indexOf(n) < 0; }).length;
                terapkanImpor(hasil, 'tambah', 'teks tempelan', {});
                toast(hasil.soal.length + ' soal ditambahkan' + (baru ? ' dan ' + baru + ' bagian baru' : '') + '. Periksa kembali sebelum menyimpan.', 'ok');
              },
            },
          ],
        });
      };

      /* ---------- Impor soal dari file ---------- */
      var zonaImporHtml = function () {
        return '<div class="zona-impor"><div class="zona-ikon" aria-hidden="true">⚡</div><b>Unggah file soal — soal dibaca otomatis</b>' +
          '<p class="muted small">PDF, Word (.docx/.doc), Excel, atau foto soal. Nomor soal, pilihan jawaban, kunci (tanda *, warna sorot/tebal, baris "Kunci: B", atau daftar kunci di akhir), gambar, rumus, pembahasan, dan bagian/subtes langsung menjadi soal.</p>' +
          '<p class="muted small">Bentuknya dikenali sendiri: <b>pilihan ganda</b>, <b>pilihan ganda kompleks</b>, <b>Benar/Salah</b> (juga Ya/Tidak, Sesuai/Tidak sesuai), <b>isian singkat</b>, dan <b>esai</b>. <button type="button" class="linkbtn small" data-bantuan-bentuk>Lihat cara menulisnya</button></p>' +
          '<div class="actions"><label class="btn file-btn">Pilih file soal<input type="file" multiple data-impor accept="' + TERIMA_IMPOR + '"></label>' +
          '<button type="button" class="btn out" data-templat>Unduh templat Word</button></div>' +
          '<p class="muted small">Bisa juga seret file ke kartu ini, tempel teks soal, atau tambahkan soal satu per satu dengan tombol di atas.</p></div>';
      };
      var sedangImpor = false;
      var pilihCaraImpor = function (hasil) {
        if (!soal.length) return Promise.resolve('tambah');
        return new Promise(function (resolve) {
          var m = modal({
            judul: 'Soal dari file',
            wajib: true,
            isi: '<p><b>' + hasil.soal.length + ' soal</b> terbaca dari file. Editor ini sudah berisi <b>' + soal.length + ' soal</b>.</p>' +
              (d && d.jumlahJawaban ? alertHtml('<b>' + d.jumlahJawaban + ' siswa sudah mengerjakan.</b> Mengganti semua soal membuat jawaban mereka tidak terhitung lagi.', 'warn') : ''),
            tombol: [
              { teks: 'Batal', kelas: 'out', aksi: function () { resolve(null); } },
              { teks: 'Tambahkan di akhir', kelas: 'sec', aksi: function () { resolve('tambah'); } },
              { teks: 'Ganti semua soal', aksi: function () { resolve('ganti'); } },
            ],
          });
          $('[data-tutup]', m.el).onclick = function () { m.tutup(); resolve(null); };
        });
      };
      /** Nomor gambar hasil baca → gambar soal di editor. Gambar yang dipakai beberapa soal hanya diunggah sekali. */
      var pasangGambarImpor = function (hasil, dok) {
        var jadi = {};
        var takTampil = 0;
        hasil.soal.forEach(function (q) {
          var ids = q.gambar;
          var hilang = false;
          q.gambar = ids.map(function (id) {
            var g = dok.gambar[id];
            if (!g || !g.didukung) { hilang = true; return null; }
            if (!jadi[id]) jadi[id] = { nama: g.nama, namaFile: g.nama, lebar: g.lebar || 0, url: g.url || '', pratinjau: g.url || '', ambil: function () { return g.ambil(); } };
            return jadi[id];
          });
          for (var n = q.gambar.length - 1; n >= 0; n--) if (!q.gambar[n]) lepasGambarSoal(q, n);
          if (!hilang) return;
          takTampil++;
          q.perluCek.push('ada gambar/rumus yang formatnya tidak dapat ditampilkan — tambahkan gambarnya, atau simpan dokumen sebagai PDF lalu unggah PDF-nya');
        });
        hasil.takTampil = takTampil;
        hasil.gambarBaru = Object.keys(jadi).map(function (id) { return jadi[id]; });
      };
      var LABEL_SUMBER_KUNCI = { tanda: 'tanda * atau [B]/[S]', kunci: 'baris "Kunci:"/"Jawaban:"', daftar: 'daftar kunci jawaban', format: 'warna sorot/tebal/garis bawah', poin: 'poin per pilihan' };
      var soalImpor = []; // soal dari impor terakhir: bentuknya dirinci di ringkasan
      var pasangKeSoal = function (wadah) {
        $all('[data-ke-soal]', wadah).forEach(function (b) {
          b.onclick = function () {
            var box = $('#daftar-soal > .q[data-i="' + b.dataset.keSoal + '"]', el);
            if (!box) return;
            box.scrollIntoView({ block: 'center', behavior: 'smooth' });
            var t = $('.tanda-kunci, [data-isian], [data-f=pertanyaan]', box);
            if (t) setTimeout(function () { t.focus({ preventScroll: true }); }, 300);
          };
        });
      };
      /** "Pilihan ganda (20): 1–20 · Benar/Salah (3): 21–23 …" agar bentuk yang dikenali mudah dicocokkan dengan naskahnya. */
      var gambarDaftarBentuk = function () {
        var wadah = $('[data-daftar-bentuk]', panelImpor);
        if (!wadah) return;
        wadah.innerHTML = URUT_TIPE_SOAL.map(function (t) {
          var no = soalImpor.filter(function (q) { return q.tipe === t; }).map(function (q) { return soal.indexOf(q) + 1; }).filter(Boolean).sort(function (a, b) { return a - b; });
          var r = kelompokNomor(no);
          return no.length ? '<li><b>' + LABEL_TIPE_SOAL[t] + '</b> <span class="muted">(' + no.length + ')</span> ' + r.slice(0, 12).map(function (x) {
            return '<button type="button" class="linkbtn" data-ke-soal="' + (x[0] - 1) + '">' + teksRentang(x) + '</button>';
          }).join(', ') + (r.length > 12 ? ', …' : '') + '</li>' : '';
        }).join('');
        pasangKeSoal(wadah);
      };
      /** Daftar soal bertanda kuning di ringkasan impor; ikut menyusut saat soalnya dibereskan. */
      var gambarDaftarCek = function () {
        gambarDaftarBentuk();
        var wadah = $('[data-daftar-cek]', panelImpor);
        if (!wadah) return;
        var cek = soal.map(function (q, i) { return { no: i + 1, q: q }; }).filter(function (x) { return x.q.perluCek && x.q.perluCek.length; });
        var tanpaKunci = cek.filter(function (x) { return x.q.perluCek.some(function (t) { return CEK_KUNCI.test(t); }); }).length;
        $('.impor-hasil', panelImpor).classList.toggle('ada-cek', cek.length > 0);
        wadah.innerHTML = cek.length ? '<div class="impor-cek"><b>⚠ Perlu dicek (' + cek.length + ' soal, bertanda kuning)</b><ul>' +
          cek.slice(0, 25).map(function (x) { return '<li><button type="button" class="linkbtn" data-ke-soal="' + (x.no - 1) + '">Soal ' + x.no + '</button>: ' + esc(x.q.perluCek.join('; ')) + '</li>'; }).join('') +
          (cek.length > 25 ? '<li>…dan ' + (cek.length - 25) + ' soal lainnya.</li>' : '') + '</ul></div>' +
          (tanpaKunci > 1 ? '<div><button type="button" class="btn sm" data-kunci-cepat>🔑 Isi kunci ' + tanpaKunci + ' soal sekaligus</button></div>' : '') :
          '<p class="small teks-ok">Semua soal sudah lengkap dengan kunci jawaban. Periksa sekilas, atur kelas & pengaturan, lalu simpan.</p>';
        if ($('[data-kunci-cepat]', wadah)) $('[data-kunci-cepat]', wadah).onclick = function () { $('#kunci-cepat', el).click(); };
        pasangKeSoal(wadah);
      };
      var tampilkanRingkasanImpor = function (hasil, namaFile, cadangan, bagianTambah, terisi, o) {
        var asalKunci = {};
        var dok = o.dok || {};
        hasil.soal.forEach(function (q) { if (q.sumberKunci) asalKunci[q.sumberKunci] = (asalKunci[q.sumberKunci] || 0) + 1; });
        soalImpor = hasil.soal;
        var butir = function (t, kelas) { return '<li' + (kelas ? ' class="' + kelas + '"' : '') + '>' + t + '</li>'; };
        var ocr = dok.ocr || [];
        var gagalOcr = dok.gagalOcr || [];
        panelImpor.innerHTML = '<div class="impor-hasil"><div class="impor-kepala"><div><b>✅ ' + hasil.soal.length + ' soal terbaca</b> dari <span class="nama-file">' + esc(namaFile) + '</span></div>' +
          '<button type="button" class="btn icon sm ghost" data-tutup-impor title="Tutup ringkasan" aria-label="Tutup ringkasan">✕</button></div>' +
          '<div class="impor-bentuk small"><p><b>Bentuk soal yang dikenali</b> — ketuk nomornya untuk memeriksa. Bila ada yang keliru, ganti bentuknya di kiri atas kartu soal; isinya ikut menyesuaikan. <button type="button" class="linkbtn small" data-bantuan-bentuk>Cara menulis tiap bentuk</button></p><ul data-daftar-bentuk></ul></div>' +
          '<ul class="daftar-bantu small">' +
          (bagianTambah.length ? butir('Bagian baru: <b>' + bagianTambah.map(esc).join(', ') + '</b> — atur waktu & ambang batas di kartu Bagian.') : '') +
          (Object.keys(asalKunci).length ? butir('Kunci jawaban dibaca dari ' + Object.keys(asalKunci).map(function (k) { return LABEL_SUMBER_KUNCI[k] + ' (' + asalKunci[k] + ')'; }).join(', ') + '.') : '') +
          ((hasil.gambarBaru || []).length ? butir(hasil.gambarBaru.length + ' gambar ikut dipasang di soalnya.') : '') +
          (terisi.length ? butir('Diisi otomatis dari file: ' + terisi.join(', ') + '.') : '') +
          (ocr.length ? butir((dok.halaman > 1 ? 'Halaman ' + rentangNomor(ocr) + ' dibaca' : 'Tulisan pada gambar dibaca') + ' dengan OCR Google Drive (hasil scan/foto). Periksa ejaan, angka, dan rumusnya; gambar soal diambil dengan tombol "✂ Potong dari file".', 'teks-peringatan') : '') +
          (gagalOcr.length ? butir('Halaman ' + rentangNomor(gagalOcr.map(function (x) { return x.hal; })) + ' berupa foto dan belum terbaca: ' + esc(gagalOcr[0].pesan), 'teks-peringatan') : '') +
          (dok.bentuk ? butir(dok.bentuk + ' gambar bentuk (garis, bangun, diagram) di Word tidak dapat diambil. Agar ikut terbaca, simpan dokumennya sebagai PDF lalu unggah PDF-nya.', 'teks-peringatan') : '') +
          (hasil.soal.length > 200 ? butir('Satu evaluasi memuat paling banyak 200 soal. Hapus sebagian soal sebelum menyimpan.', 'teks-peringatan') : '') +
          hasil.peringatan.map(function (p) { return butir(esc(p), 'teks-peringatan'); }).join('') + '</ul><div data-daftar-cek></div>' +
          '<div class="actions"><button type="button" class="btn sm sec" data-lihat-siswa>👁 Tampilan siswa</button><button type="button" class="btn sm out" data-batal-impor>Batalkan impor</button>' +
          (dok.ulangOcr && !ocr.length ? '<button type="button" class="linkbtn small" data-ulang-ocr title="Untuk PDF yang hurufnya terbaca kacau">Hasilnya kacau? Baca ulang dengan OCR Google Drive</button>' : '') + '</div></div>';
        $('[data-tutup-impor]', panelImpor).onclick = function () { panelImpor.innerHTML = ''; };
        $('[data-bantuan-bentuk]', panelImpor).onclick = dialogBentukSoal;
        $('[data-lihat-siswa]', panelImpor).onclick = function () { tampilanSiswa(hasil.soal[0]); };
        $('[data-batal-impor]', panelImpor).onclick = function () { cadangan.pulihkan(); toast('Impor dibatalkan.', 'info'); };
        var ulang = $('[data-ulang-ocr]', panelImpor);
        if (ulang) ulang.onclick = function () {
          konfirmasi('Halaman PDF dibaca ulang sebagai gambar dengan OCR Google Drive. Soal dari impor ini diganti dengan hasilnya, termasuk yang sudah Anda ubah.', { judul: 'Baca ulang dengan OCR', ya: 'Baca ulang' }).then(function (ya) {
            if (!ya || sedangImpor) return;
            jalankanImpor(namaFile, function (kabar) {
              return dok.ulangOcr(kabar).then(function (baru) {
                baru.ulangOcr = null;
                var hasilBaru = uraiDok(baru);
                cadangan.pulihkan();
                return pasangImpor(hasilBaru, baru, o.cara, namaFile, o.butir);
              });
            });
          });
        };
        gambarDaftarCek();
      };
      var kelompokNomor = function (daftar) {
        var out = [];
        daftar.forEach(function (n) { var x = out[out.length - 1]; if (x && n === x[1] + 1) x[1] = n; else out.push([n, n]); });
        return out;
      };
      var teksRentang = function (x) { return x[0] === x[1] ? String(x[0]) : x[0] + '–' + x[1]; };
      var rentangNomor = function (daftar) { return kelompokNomor(daftar).map(teksRentang).join(', '); };
      /** Masukkan hasil baca ke editor. o: {dok, butir, cara} untuk file; kosong untuk teks tempelan. */
      var terapkanImpor = function (hasil, cara, namaFile, o) {
        var cadangan = {
          soal: soal.slice(), bagian: bagian.map(function (b) { return Object.assign({}, b); }), lampiran: lampiran.slice(), sumber: sumber.slice(), dok: dokAsli,
          form: { judul: formEv.judul.value, mapel: formEv.mapel.value, deskripsi: formEv.deskripsi.value, durasiMenit: formAtur.durasiMenit.value },
          pulihkan: function () {
            antrean.batalkan(hasil.gambarBaru || []);
            soal = cadangan.soal;
            bagian = cadangan.bagian;
            lampiran = cadangan.lampiran;
            sumber = cadangan.sumber;
            dokAsli = cadangan.dok;
            Object.keys(cadangan.form).forEach(function (n) { var inp = $('[name=' + n + ']', el); if (inp) inp.value = cadangan.form[n]; });
            panelImpor.innerHTML = '';
            gambarBagian();
            gambarLampiran();
            gambarSoal();
          },
        };
        if (cara === 'ganti') {
          soal = [];
          if (hasil.bagian.length) bagian = [];
        }
        var nb = namaBagian();
        var bagianTambah = hasil.bagian.filter(function (n) { return nb.indexOf(n) < 0; });
        bagianTambah.forEach(function (n) { bagian.push({ nama: n, durasiMenit: '', ambang: '' }); });
        var cadBagian = bagianSoalBaru();
        var semua = namaBagian();
        hasil.soal.forEach(function (q) {
          if (!q.bagian || semua.indexOf(q.bagian) < 0) q.bagian = cadBagian;
          // Kunci isian harus dapat diketik siswa: "H<sub>2</sub>O" → "H₂O", rumus pecahan → "1/2".
          if (q.tipe === 'ISIAN') q.kunciJamak = q.kunciJamak.map(teksPolos).filter(Boolean);
          if (q.labelBs && serverSebelum('1.14.0')) {
            q.pertanyaan += '\n(Benar = ' + q.labelBs[0] + ', Salah = ' + q.labelBs[1] + ')';
            q.labelBs = null;
          }
        });
        soal = soal.concat(hasil.soal);
        if (o.dok) dokAsli = o.dok.potong ? o.dok : null;
        (hasil.gambarBaru || []).forEach(function (g) { antrean.tambah(g); });
        // File soalnya pindah dari lampiran (dilihat siswa) ke file sumber (khusus staf) karena bisa memuat kunci.
        if (!serverSebelum('1.13.0')) (o.butir || []).forEach(function (b) {
          if (!b.meta) return tambahSumber(b.file);
          lampiran = lampiran.filter(function (l) { return l.fileId !== b.meta.fileId; });
          if (sumber.indexOf(b.meta) < 0) sumber.push(b.meta);
        });
        var terisi = [];
        var isiBila = function (inp, nilai, label) {
          if (inp && !inp.disabled && !String(inp.value).trim() && nilai) { inp.value = nilai; terisi.push(label); }
        };
        isiBila(formEv.judul, (hasil.judul || (o.dok ? namaFile.split(', ')[0].replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ') : '')).slice(0, 200), 'judul');
        isiBila(formEv.mapel, hasil.mapel, 'mata pelajaran');
        isiBila(formEv.deskripsi, hasil.petunjuk, 'petunjuk');
        isiBila(formAtur.durasiMenit, hasil.durasiMenit, 'durasi');
        gambarBagian();
        gambarLampiran();
        gambarSoal();
        tampilkanRingkasanImpor(hasil, namaFile, cadangan, bagianTambah, terisi, o);
      };
      /** diam: file dilampirkan (bukan diunggah sebagai soal), jadi hanya diterima bila isinya memang soal. */
      var uraiDok = function (dok, diam) {
        var hasil = uraiSoal(dok.baris, { sumber: dok.sumber, abaikanGambar: dok.abaikanGambar, tataLetak: dok.tataLetak });
        if (!hasil.soal.length || (diam && !tampakSoal(hasil))) {
          var e = galatImpor('Tidak ada soal yang terbaca dari "' + dok.nama + '". Pastikan setiap soal bernomor (1., 2., …) dan pilihan jawaban diawali huruf (A., B., …). Unduh templat Word untuk melihat contoh format.', 'KOSONG');
          e.dok = dok;
          throw e;
        }
        return hasil;
      };
      var pasangImpor = function (hasil, dok, cara, nama, butir) {
        pasangGambarImpor(hasil, dok);
        terapkanImpor(hasil, cara, nama, { dok: dok, butir: butir, cara: cara });
        toast(hasil.soal.length + ' soal dari file ditambahkan. Periksa ringkasan di atas daftar soal.', 'ok');
      };
      /** Jalankan pembacaan file dengan kabar kemajuan di atas daftar soal. kerja(kabar) → Promise. */
      var jalankanImpor = function (nama, kerja, diam) {
        sedangImpor = true;
        var kabar = function (teks) {
          panelImpor.innerHTML = '<div class="impor-proses"><div class="spinner"></div><div><b>' + esc(nama) + '</b><div class="muted small">' + esc(teks) + '</div></div></div>';
        };
        kabar('Membaca isi file…');
        if (!diam) panelImpor.scrollIntoView({ block: 'nearest' });
        return kerja(kabar).catch(function (er) {
          var ocr = er.kode === 'KOSONG' && er.dok && er.dok.ulangOcr && !(er.dok.ocr || []).length;
          panelImpor.innerHTML = diam ? alertHtml('<b>' + esc(nama) + '</b> tetap menjadi lampiran. ' + (er.kode === 'KOSONG' ? 'Isinya tampaknya bukan soal; bila ini memang file soal, ketuk "⚡ Baca jadi soal" pada lampirannya.' : 'Isinya belum dapat dibaca menjadi soal: ' + esc(er.message)), 'info') :
            alertHtml('<b>File soal tidak dapat dibaca.</b> ' + esc(er.message) + (ocr ? ' <button type="button" class="linkbtn" data-coba-ocr>Coba baca dengan OCR Google Drive</button>' : ''), 'err');
          panelImpor.firstChild.style.marginBottom = '12px';
          return er;
        }).then(function (er) { sedangImpor = false; return er; });
      };
      /** Baca file soal lalu masukkan ke editor. butir: [{file: File dari perangkat} | {meta: file di Google Drive}]; o.diam: lampiran yang ternyata bukan soal bukan galat. */
      var imporSoal = function (butir, o) {
        if (!butir.length || sedangImpor) return Promise.resolve();
        var nama = butir.map(function (b) { return b.file ? b.file.name : b.meta.namaFile; }).join(', ');
        var masukkan = function (dok) {
          var hasil = uraiDok(dok, o && o.diam);
          return pilihCaraImpor(hasil).then(function (cara) {
            if (!cara) panelImpor.innerHTML = '';
            else pasangImpor(hasil, dok, cara, nama, butir);
          });
        };
        return jalankanImpor(nama, function (kabar) {
          return butir.reduce(function (p, b) {
            return p.then(function () { return b.file || ambilBerkas(b.meta, kabar).then(function (f) { b.berkas = f; }); });
          }, Promise.resolve()).then(function () {
            return bacaBanyakFileSoal(butir.map(function (b) { return b.file || b.berkas; }), kabar);
          }).then(function (dok) { kabar('Menyusun soal…'); return masukkan(dok); });
        }, o && o.diam).then(function (er) {
          var ulang = $('[data-coba-ocr]', panelImpor);
          if (ulang) ulang.onclick = function () { if (!sedangImpor) jalankanImpor(nama, function (kabar) { return er.dok.ulangOcr(kabar).then(function (dok) { dok.ulangOcr = null; return masukkan(dok); }); }); };
        });
      };
      var imporFile = function (files) { return imporSoal(files.map(function (f) { return { file: f }; })); };
      var ambilFile = function (inp) {
        var files = Array.prototype.slice.call(inp.files || []);
        inp.value = '';
        imporFile(files);
      };
      $('#file-impor', el).onchange = function () { ambilFile(this); };
      pasangSeretFile($('#kartu-soal', el), function (files, e) {
        var box = e.target.closest && e.target.closest('#daftar-soal > .q');
        if (box) tambahFileSoal(soal[+box.dataset.i], files, $('[data-label-lamp]', box));
        else imporFile(files);
      });

      /* ---------- Tampilan siswa ---------- */
      /** Soal sesuai urutan yang dilihat siswa: dikelompokkan per bagian (stabil). */
      var soalPerBagian = function () {
        var posisi = {};
        bagian.forEach(function (b, i) { posisi[b.nama] = i; });
        var ke = function (q) { return posisi[q.bagian] === undefined ? 999 : posisi[q.bagian]; };
        return soal.map(function (q, i) { return { q: q, i: i }; }).sort(function (a, b) { return (bagian.length ? ke(a.q) - ke(b.q) : 0) || a.i - b.i; }).map(function (x) { return x.q; });
      };
      var tutupTampilan = null;
      var tampilanSiswa = function (q) {
        if (!soal.length) return toast('Belum ada soal untuk ditampilkan.', 'info');
        var f = Object.assign(bacaForm(formEv), bacaForm(formAtur));
        var urut = soalPerBagian();
        tutupTampilan = bukaTampilanSiswa({
          evaluasi: { id: '', tipe: 'KUIS', cbt: f.tipe === 'CBT', judul: f.judul || 'Ujian tanpa judul', mapel: f.mapel, durasiMenit: Number($('[name=durasiMenit]', formAtur).value) || null, lampiran: lampiran },
          jawaban: { id: 'pratinjau' },
          bagian: [],
          soal: urut.map(function (x, n) {
            var berpilihan = x.tipe === 'PG' || x.tipe === 'PGK' || x.tipe === 'BS';
            return {
              id: 's' + n, nomor: n + 1, tipe: x.tipe, pertanyaan: x.pertanyaan, opsi: berpilihan ? x.opsi.filter(function (o) { return String(o).trim(); }) : [], bagian: x.bagian, lampiran: x.lampiran, gambar: x.gambar, labelBs: x.tipe === 'BS' ? x.labelBs : null,
              bobot: Array.isArray(x.poinOpsi) ? Math.max.apply(null, x.poinOpsi.map(Number)) : x.bobot || 1,
            };
          }),
        }, Math.max(0, urut.indexOf(q)));
      };

      /* ---------- Simpan ---------- */
      var periksaSoal = function () {
        for (var i = 0; i < soal.length; i++) {
          var q = soal[i];
          if (q.tipe === 'PG' && Array.isArray(q.poinOpsi) && !q.poinOpsi.some(function (p) { return p !== '' && Number(p) > 0; })) return 'Soal ' + (i + 1) + ': isi poin tiap pilihan (minimal satu lebih dari 0).';
          if (q.tipe === 'PG' && !Array.isArray(q.poinOpsi) && !(typeof q.kunci === 'number' && q.kunci >= 0 && q.kunci < q.opsi.length)) return 'Soal ' + (i + 1) + ': pilih jawaban yang benar.';
          if (!String(q.pertanyaan || '').trim()) return 'Soal ' + (i + 1) + ': pertanyaan masih kosong.';
          if (q.tipe === 'PGK' && !(q.kunciJamak || []).length) return 'Soal ' + (i + 1) + ': centang minimal satu jawaban benar.';
          if (q.tipe === 'BS' && q.labelBs && (!q.labelBs[0] !== !q.labelBs[1])) return 'Soal ' + (i + 1) + ': isi kedua tulisan pilihan pernyataannya, mis. Ya dan Tidak.';
          if (q.tipe === 'BS' && q.opsi.some(function (o, j) { return String(o || '').trim() && typeof (q.kunciJamak || [])[j] !== 'boolean'; })) return 'Soal ' + (i + 1) + ': tentukan ' + labelBsSoal(q).join('/') + ' untuk setiap pernyataan.';
          if (q.tipe === 'ISIAN' && !(q.kunciJamak || []).length) return 'Soal ' + (i + 1) + ': isi jawaban benar untuk isian singkat.';
          if (bagian.length && namaBagian().indexOf(q.bagian) < 0) return 'Soal ' + (i + 1) + ': pilih bagian soal ini.';
        }
        return '';
      };
      var gambarGagalUnggah = function () {
        var out = [];
        soal.forEach(function (q) { q.gambar.forEach(function (g) { if (!g.fileId && out.indexOf(g) < 0) out.push(g); }); });
        return out;
      };
      var menungguSimpan = null; // selama menyimpan: perbarui tulisan tombol setiap satu gambar selesai
      /** Tunggu gambar soal & file sumber selesai diunggah. → false bila pengguna membatalkan. */
      var tungguUnggahan = function () {
        menungguSimpan = function () { var n = antrean.sisa(); if (n) tombolSimpan.textContent = 'Menyimpan ' + n + ' gambar lagi…'; };
        menungguSimpan();
        return antrean.tunggu().then(function () {
          if (sumber.some(function (s) { return s.status; })) tombolSimpan.textContent = 'Menyimpan file asli…';
          return Promise.all(sumber.map(function (s) { return s.janji; }));
        }).then(function () {
          menungguSimpan = null;
          tombolSimpan.textContent = 'Memproses…';
          var gagal = gambarGagalUnggah();
          if (!gagal.length) return true;
          return new Promise(function (ok) {
            var m = modal({
              judul: gagal.length + ' gambar belum tersimpan',
              wajib: true,
              isi: '<p>Gambar berikut gagal disimpan ke Google Drive:</p><ul class="daftar-bantu small">' + gagal.slice(0, 8).map(function (g) { return '<li>' + esc(g.namaFile || g.nama) + (g.galat ? ' — ' + esc(g.galat) : '') + '</li>'; }).join('') + '</ul>',
              tombol: [
                { teks: 'Batal', kelas: 'out', aksi: function () { ok(false); } },
                { teks: 'Simpan tanpa gambar itu', kelas: 'sec', aksi: function () { ok('tanpa'); } },
                { teks: 'Coba lagi', aksi: function () { ok('ulang'); } },
              ],
            });
            $('[data-tutup]', m.el).onclick = function () { m.tutup(); ok(false); };
          }).then(function (pilih) {
            if (pilih === 'ulang') { gagal.forEach(function (g) { antrean.tambah(g); }); return tungguUnggahan(); }
            if (pilih === 'tanpa') {
              soal.forEach(function (q) { for (var n = q.gambar.length - 1; n >= 0; n--) if (!q.gambar[n].fileId) lepasGambarSoal(q, n); });
              gambarSoal();
              return true;
            }
            return false;
          });
        });
      };
      /** Unggahan yang belum dipakai hanya diingat server beberapa jam. Bila sudah lewat, unggah ulang dari perangkat ini. */
      var unggahUlangSemua = function () {
        var semua = [];
        soal.forEach(function (q) { q.gambar.forEach(function (g) { if (g.berkas && semua.indexOf(g) < 0) semua.push(g); }); });
        semua.forEach(function (g) { g.fileId = ''; antrean.tambah(g); });
        sumber.forEach(function (s) { if (s.berkas) unggahSumber(s); });
        return semua.length > 0 || sumber.some(function (s) { return s.berkas; });
      };
      var kirimEvaluasi = function (data, ulang) {
        return tungguUnggahan().then(function (lanjut) {
          if (!lanjut) return null;
          data.lampiran = lampiran;
          data.berkasSumber = sumber.map(function (s) { return { fileId: s.fileId, namaFile: s.namaFile, ukuran: s.ukuran, mime: s.mime, dari: s.dari || '' }; });
          data.soal = data.tipe === 'KUIS' ? soalPerBagian().map(soalUntukServer) : [];
          if (serverSebelum('1.13.0') && data.soal.some(function (q) { return q.gambar.length; })) {
            infoServerLama('Ada soal yang bergambar lebih dari satu. Server LMS versi ' + S.info.versi + ' hanya menyimpan satu gambar per soal. Soal Anda belum disimpan dan tetap ada di halaman ini; simpan lagi setelah server diperbarui.');
            return null;
          }
          return rpc('trainer.evaluasi.simpan', data).catch(function (e) {
            if (ulang || !/kedaluwarsa/.test(e.message) || !unggahUlangSemua()) throw e;
            return kirimEvaluasi(data, true);
          });
        });
      };
      formAtur.onsubmit = function (e) {
        e.preventDefault();
        if (!formEv.reportValidity()) return;
        if (sedangImpor) return toast('Tunggu sampai file soal selesai dibaca.', 'info');
        var data = Object.assign(bacaForm(formEv), bacaForm(formAtur));
        var j = data.tipe;
        data.cbt = j === 'CBT';
        data.tipe = j === 'TUGAS' ? 'TUGAS' : 'KUIS';
        if (!data.cbt) data.waktuPerBagian = false;
        data.id = params.id || '';
        data.bagian = [];
        if (data.tipe === 'KUIS') {
          var salah = periksaSoal();
          if (salah) return toast(salah, 'err');
          data.bagian = bagian.map(function (b) { return { nama: String(b.nama).trim(), durasiMenit: b.durasiMenit, ambang: b.ambang }; });
        }
        // Server < 1.8 hanya mengenal pilihan ganda biasa & esai: jangan sampai soal tersimpan tidak lengkap.
        if (serverSebelum('1.8.0') && data.tipe === 'KUIS' && (data.cbt || data.bagian.length || soal.some(function (q) { return (q.tipe !== 'PG' && q.tipe !== 'ESAI') || q.poinOpsi; }))) {
          return infoServerLama('Evaluasi ini memakai fitur yang belum dikenal server LMS versi ' + S.info.versi + ' (Ujian CBT, bagian/subtes, poin per pilihan, atau tipe soal Isian singkat, PG kompleks, Benar/Salah). Soal Anda belum disimpan dan tetap ada di halaman ini; simpan lagi setelah server diperbarui ke versi ' + VERSI_TAMPILAN + '.');
        }
        var perlu = data.tipe === 'KUIS' && data.terbit ? soal.filter(function (q) { return q.perluCek && q.perluCek.length; }).length : 0;
        (perlu ? konfirmasi('Masih ada <b>' + perlu + ' soal</b> bertanda kuning yang belum dicek. Terbitkan ke siswa sekarang?', { ya: 'Terbitkan' }) : Promise.resolve(true)).then(function (ya) {
          if (!ya) return;
          sibuk(tombolSimpan, function () {
            return kirimEvaluasi(data, false).then(function (r) {
              if (!r) return;
              toast('Evaluasi disimpan.', 'ok');
              S.jaga = null;
              go('evaluasi-edit', { id: r.id }, true);
            });
          });
        });
      };
      if ($('#hapus', el)) $('#hapus', el).onclick = function () {
        konfirmasi('Hapus evaluasi <b>' + esc(ev.judul) + '</b> beserta seluruh soal dan jawaban siswa?', { bahaya: true, ya: 'Hapus' }).then(function (ya) {
          if (ya) rpc('trainer.evaluasi.hapus', { id: ev.id }).then(function () { toast('Evaluasi dihapus.', 'ok'); S.jaga = null; go('evaluasi'); }).catch(function (er) { toast(er.message, 'err'); });
        });
      };
      if ($('#ke-pantau', el)) $('#ke-pantau', el).onclick = function () { go('evaluasi-pantau', { id: ev.id }); };
      $('#kembali', el).onclick = function () { go('evaluasi'); };
      sesuaikanTipe();
      gambarSoal();

      // Penjaga perubahan yang belum disimpan (hasil baca file mudah hilang bila halaman tertutup).
      var potret = function () {
        var id = function (l) { return l.fileId || l.namaFile; };
        return JSON.stringify([bacaForm(formEv), bacaForm(formAtur), bagian, lampiran.map(id), sumber.map(id), soal.map(function (q) { return [soalUntukServer(q), q.gambar.length]; })]);
      };
      var awalPotret = potret();
      S.jaga = function () { return sedangImpor || potret() !== awalPotret; };
      S.bersihkan = function () {
        clearTimeout(timerSegar);
        antrean.tutup();
        if (tutupTampilan) tutupTampilan();
        if (dokAsli && dokAsli.tutup) dokAsli.tutup();
      };

      if (params.impor && S.fileImpor) {
        var filesAwal = S.fileImpor;
        S.fileImpor = null;
        imporFile(filesAwal);
      } else if (asal || params.jadikan) {
        var bisa = lampiranSoal((asal || ev).lampiran);
        if (!bisa.length) bisa = lampiranSoal((asal || ev).lampiran, true);
        if (asal) bisa = bisa.map(function (l) { return Object.assign({ dari: asal.id }, l); });
        if (bisa.length) bacaLampiran(bisa);
      }
    });
  },
};

/** Ringkasan sebaran jawaban satu butir soal pada analisis butir. */
function sebaranButirHtml(a) {
  if (a.tipe === 'ISIAN') {
    return (a.isianTeratas || []).length ? a.isianTeratas.map(function (x) {
      return '<span class="' + (x.benar ? 'teks-ok' : '') + '">' + esc(x.teks.length > 24 ? x.teks.slice(0, 24) + '…' : x.teks) + ' (' + x.jumlah + ')' + (x.benar ? ' ✓' : '') + '</span>';
    }).join(' · ') : '<span class="muted">–</span>';
  }
  if (a.tipe === 'BS') return '<span class="muted">' + (a.dijawab || 0) + ' menjawab</span>';
  return (a.sebaran || []).map(function (n, j) { return huruf(j) + ': ' + n; }).join(' · ');
}

VIEWS['evaluasi-hasil'] = {
  induk: 'evaluasi',
  baca: function (params) { return [['trainer.evaluasi.hasil', { id: params.id }]]; },
  render: function (el, params) {
    return rpc('trainer.evaluasi.hasil', { id: params.id }).then(function (d) {
      var ev = d.evaluasi;
      var st = d.statistik;
      var bagian = (d.bagian || []).filter(function (b) { return b.nama; });
      var kuis = ev.tipe === 'KUIS';
      var adaSkor = kuis && d.baris.some(function (b) { return b.skor; });
      var adaAmbang = bagian.some(function (b) { return b.ambang !== null && b.ambang !== undefined; });
      var lulusAmbang = d.baris.filter(function (b) { return b.skor && b.skor.lulusAmbang === true; }).length;
      var tombol = (ev.cbt ? '<button class="btn sec" id="ke-pantau">📡 Pantau</button>' : '') + '<button class="btn out" id="ubah">Ubah evaluasi</button><button class="btn sec" id="ekspor">' + ikon('sheet') + 'Ekspor ke Google Sheets</button>';
      var kolomSkor = adaSkor ? '<th>Skor</th>' + bagian.map(function (b) { return '<th>' + esc(b.nama) + (b.ambang !== null && b.ambang !== undefined ? '<div class="muted small">ambang ' + nilaiTeks(b.ambang) + '</div>' : '') + '</th>'; }).join('') : '';
      var selSkor = function (b) {
        if (!adaSkor) return '';
        if (!b.skor) return '<td>–</td>' + bagian.map(function () { return '<td>–</td>'; }).join('');
        var per = {};
        (b.skor.bagian || []).forEach(function (x) { per[x.nama] = x; });
        return '<td><b>' + nilaiTeks(b.skor.poin) + '</b><span class="muted small"> / ' + nilaiTeks(b.skor.total) + '</span>' +
          (b.skor.lulusAmbang === true ? '<div><span class="badge b-ok">Lolos ambang</span></div>' : b.skor.lulusAmbang === false ? '<div><span class="badge b-danger">Tidak lolos</span></div>' : '') + '</td>' +
          bagian.map(function (bg) {
            var x = per[bg.nama];
            return '<td' + (x && x.lulus === false ? ' class="teks-bahaya"' : '') + '>' + (x ? nilaiTeks(x.poin) : '–') + '</td>';
          }).join('');
      };
      var oleh = function (b) { return b.diakhiriOleh === 'WAKTU' ? ' <span class="badge b-warn">Waktu habis</span>' : b.diakhiriOleh === 'PENGAWAS' ? ' <span class="badge b-warn">Diakhiri pengawas</span>' : ''; };
      el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar evaluasi</button><div style="height:10px"></div>' +
        pageHead('Hasil: ' + ev.judul, esc(ev.kelasNama) + ' · ' + labelEv(ev) + ' · KKM ' + nilaiTeks(ev.kkm), tombol) +
        (kuis && ev.sembunyikanNilai ? '<div class="alert warn actions" style="margin-bottom:16px;justify-content:space-between"><span>🙈 Nilai <b>disembunyikan</b> dari siswa. Siswa hanya melihat bahwa jawabannya terkumpul.</span><button class="btn sm" id="umumkan">Umumkan nilai</button></div>' :
          kuis ? '<div class="muted small actions" style="margin:-6px 0 12px;justify-content:flex-end"><button class="linkbtn small" id="sembunyikan">Sembunyikan nilai dari siswa</button></div>' : '') +
        '<div class="grid g4" style="margin-bottom:16px">' +
        '<div class="card stat"><div class="label">Terkumpul</div><div class="value">' + d.jumlahKumpul + ' / ' + d.jumlahSiswa + '</div></div>' +
        '<div class="card stat"><div class="label">Rata-rata</div><div class="value">' + nilaiTeks(st.rataRata) + '</div><div class="muted small">Tertinggi ' + nilaiTeks(st.tertinggi) + ' · terendah ' + nilaiTeks(st.terendah) + '</div></div>' +
        (adaAmbang ? '<div class="card stat"><div class="label">Lolos ambang batas</div><div class="value">' + lulusAmbang + '</div><div class="muted small">dari ' + d.baris.filter(function (b) { return b.skor; }).length + ' peserta</div></div>' :
          '<div class="card stat"><div class="label">Tuntas (≥ KKM)</div><div class="value">' + st.tuntas + '</div><div class="muted small">' + st.persenTuntas + '% dari yang dinilai</div></div>') +
        '<div class="card stat"><div class="label">Perlu dinilai</div><div class="value">' + d.baris.filter(function (b) { return b.status === 'DIKUMPULKAN'; }).length + '</div></div></div>' +
        '<div class="card"><div class="card-head"><h2>Siswa</h2></div><div class="table-wrap"><table class="t kartu-hp"><thead><tr><th>Nama</th><th>Status</th><th>Dikumpulkan</th>' + kolomSkor + '<th>Nilai</th><th>Ketuntasan</th>' + (ev.cbt ? '<th>Pelanggaran</th>' : '') + '<th></th></tr></thead><tbody>' +
        d.baris.map(function (b) {
          return '<tr><td><b>' + esc(b.nama) + '</b><div class="muted small">' + esc(b.username) + '</div></td><td>' + badgeStatus(b.status) + (b.terlambat ? ' <span class="badge b-warn">Terlambat</span>' : '') + oleh(b) +
            '</td><td class="nowrap small">' + (b.dikumpulkan ? fmtWaktu(b.dikumpulkan) : '–') + '</td>' + selSkor(b) + '<td>' + nilaiSel(b.nilaiAkhir) + (b.nilaiAkhir === null && b.nilaiOtomatis !== null && b.status === 'DIKUMPULKAN' ? '<div class="muted small">Otomatis: ' + nilaiTeks(b.nilaiOtomatis) + '</div>' : '') +
            '</td><td>' + (b.tuntas === null ? '–' : b.tuntas ? '<span class="badge b-ok">Tuntas</span>' : '<span class="badge b-danger">Belum</span>') + '</td>' +
            (ev.cbt ? '<td>' + (b.pelanggaran ? '<span class="badge b-warn">' + b.pelanggaran + '×</span>' : '0') + '</td>' : '') + '<td class="right nowrap">' +
            (b.jawabanId && b.status !== 'DIKERJAKAN' ? '<button class="btn sm' + (b.status === 'DIKUMPULKAN' ? '' : ' out') + '" data-nilai="' + esc(b.jawabanId) + '">' + (b.status === 'DIKUMPULKAN' ? 'Nilai' : 'Detail') + '</button> ' : '') +
            (b.jawabanId ? '<button class="btn sm ghost" data-reset="' + esc(b.jawabanId) + '" data-nama="' + esc(b.nama) + '" title="Izinkan mengerjakan ulang">Reset</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>' +
        (d.analisisButir.length ? '<div class="card"><div class="card-head"><h2>Analisis butir soal</h2><span class="muted small">Persentase siswa yang menjawab benar</span></div><div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>Pertanyaan</th><th style="width:28%">Benar</th><th>Sebaran jawaban</th></tr></thead><tbody>' +
          d.analisisButir.map(function (a, i) {
            var warna = a.persenBenar >= 70 ? 'var(--ok)' : a.persenBenar >= 40 ? 'var(--accent)' : 'var(--danger)';
            var label = (a.tipe && a.tipe !== 'PG' ? '<span class="badge">' + LABEL_TIPE_SOAL[a.tipe] + '</span> ' : '') + (a.bagian ? '<span class="badge">' + esc(a.bagian) + '</span> ' : '');
            var tanya = teksPolos(a.pertanyaan).replace(/\s+/g, ' ');
            return '<tr><td>' + (a.nomor || i + 1) + '</td><td>' + label + esc(tanya.length > 90 ? tanya.slice(0, 90) + '…' : tanya) + '</td><td><div class="actions" style="flex-wrap:nowrap"><div class="bar" style="flex:1"><i style="width:' + a.persenBenar + '%;background:' + warna + '"></i></div><b>' + a.persenBenar + '%</b></div></td>' +
              '<td class="small">' + sebaranButirHtml(a) + '</td></tr>';
          }).join('') + '</tbody></table></div></div>' : '');
      $('#kembali', el).onclick = function () { go('evaluasi'); };
      $('#ubah', el).onclick = function () { go('evaluasi-edit', { id: ev.id }); };
      if ($('#ke-pantau', el)) $('#ke-pantau', el).onclick = function () { go('evaluasi-pantau', { id: ev.id }); };
      if ($('#umumkan', el)) {
        $('#umumkan', el).onclick = function () {
          modal({
            judul: 'Umumkan nilai',
            isi: '<p>Nilai <b>' + esc(ev.judul) + '</b> akan terlihat oleh siswa' + (ev.tampilkanKunci ? ' beserta kunci & pembahasan' : '') + '.</p>' +
              '<label class="check" style="margin-top:12px"><input type="checkbox" id="kabari" checked><span>Kirim notifikasi ke siswa yang sudah mengumpulkan</span></label>',
            tombol: [
              { teks: 'Batal', kelas: 'out' },
              {
                teks: 'Umumkan',
                aksi: function (m) {
                  return rpc('trainer.evaluasi.umumkan', { id: ev.id, umumkan: true, kabari: $('#kabari', m.el).checked }).then(function (r) {
                    toast('Nilai diumumkan' + (r.notifId ? ' dan siswa dikabari.' : '.'), 'ok');
                    renderView();
                  });
                },
              },
            ],
          });
        };
      }
      if ($('#sembunyikan', el)) {
        $('#sembunyikan', el).onclick = function () {
          konfirmasi('Sembunyikan nilai <b>' + esc(ev.judul) + '</b> dari siswa sampai Anda mengumumkannya?', { ya: 'Sembunyikan' }).then(function (ya) {
            if (ya) rpc('trainer.evaluasi.umumkan', { id: ev.id, umumkan: false }).then(function () { toast('Nilai disembunyikan dari siswa.', 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
          });
        };
      }
      $('#ekspor', el).onclick = function () {
        sibuk($('#ekspor', el), function () {
          return rpc('trainer.evaluasi.ekspor', { id: ev.id }).then(function (r) {
            modal({ judul: 'Ekspor selesai', isi: '<p>File <b>' + esc(r.nama) + '</b> telah dibuat di Google Drive.</p><p style="margin-top:12px"><a class="btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + ikon('ext') + 'Buka di Google Sheets</a></p>' });
          });
        });
      };
      $all('[data-nilai]', el).forEach(function (b) { b.onclick = function () { bukaPenilaian(b.dataset.nilai, renderView); }; });
      $all('[data-reset]', el).forEach(function (b) {
        b.onclick = function () {
          konfirmasi('Hapus jawaban <b>' + esc(b.dataset.nama) + '</b> agar siswa dapat mengerjakan ulang?', { bahaya: true, ya: 'Reset' }).then(function (ya) {
            if (ya) rpc('trainer.jawaban.reset', { id: b.dataset.reset }).then(function () { toast('Jawaban direset.', 'ok'); renderView(); }).catch(function (e) { toast(e.message, 'err'); });
          });
        };
      });
    });
  },
};

/* ---------------------------------------------------------------- Pantau ujian CBT (pengawas) */
function relatifDetik(detik) {
  if (detik < 0) detik = 0;
  if (detik < 60) return detik + ' dtk lalu';
  if (detik < 3600) return Math.floor(detik / 60) + ' mnt lalu';
  return Math.floor(detik / 3600) + ' jam lalu';
}

VIEWS['evaluasi-pantau'] = {
  induk: 'evaluasi',
  baca: function (params) { return [['trainer.cbt.pantau', { id: params.id }]]; },
  render: function (el, params) {
    var P = { d: null, filter: 'SEMUA', cari: '', auto: true, selisih: 0, dimuat: 0, sibuk: false, timer: 0 };
    var sekarang = function () { return Date.now() + P.selisih; };
    var muat = function (diam) {
      if (P.sibuk) return Promise.resolve();
      P.sibuk = true;
      return rpc('trainer.cbt.pantau', { id: params.id }, { diam: diam }).then(function (d) {
        P.sibuk = false;
        P.d = d;
        P.selisih = new Date(d.sekarang).getTime() - Date.now();
        P.dimuat = Date.now();
        if ($('#pantau-tabel', el)) gambar();
      }, function (e) {
        P.sibuk = false;
        if (!diam) throw e;
        var info = $('#pantau-info', el);
        if (info) info.textContent = '⚠ Gagal memperbarui: ' + e.message;
      });
    };
    var aksi = function (nama, b, ekstra) {
      return rpc('trainer.cbt.aksi', Object.assign({ aksi: nama, jawabanId: b.jawabanId }, ekstra || {})).then(function (r) {
        var pesan = {
          BUKA_KUNCI: 'Kunci ujian ' + b.nama + ' dibuka.',
          IZINKAN_PERANGKAT: b.nama + ' dapat melanjutkan di perangkat lain.',
          TAMBAH_WAKTU: 'Waktu ' + b.nama + ' ditambah ' + (r.menit || '') + ' menit.',
          AKHIRI: 'Ujian ' + b.nama + ' diakhiri dan dikumpulkan.',
        };
        toast(pesan[nama], 'ok');
        return muat(true);
      });
    };
    var ringkasHtml = function (d) {
      var r = d.ringkasan;
      var kartu = function (label, nilai, kls) { return '<div class="card stat' + (kls ? ' ' + kls : '') + '"><div class="label">' + label + '</div><div class="value">' + nilai + '</div></div>'; };
      return kartu('Peserta', r.peserta) + kartu('Belum mulai', r.belum) + kartu('Mengerjakan', r.mengerjakan) +
        kartu('Terkunci', r.terkunci, r.terkunci ? 'stat-bahaya' : '') + kartu('Selesai', r.selesai);
    };
    var statusHtml = function (b) {
      if (b.status === 'BELUM') return '<span class="badge">Belum mulai</span>';
      if (b.status === 'DIKERJAKAN') {
        return '<span class="badge b-accent">Mengerjakan</span>' + (b.terkunci ? ' <span class="badge b-danger">🔒 Terkunci</span>' : '') +
          (b.bagianNama ? '<div class="muted small">Bagian: ' + esc(b.bagianNama) + '</div>' : '');
      }
      var oleh = b.diakhiriOleh === 'WAKTU' ? ' <span class="badge b-warn">Waktu habis</span>' : b.diakhiriOleh === 'PENGAWAS' ? ' <span class="badge b-warn">Diakhiri pengawas</span>' : '';
      return '<span class="badge b-ok">Selesai</span>' + oleh + (b.dikumpulkan ? '<div class="muted small">' + pukul(b.dikumpulkan) + '</div>' : '');
    };
    var urutan = { DIKERJAKAN: 1, BELUM: 2, DIKUMPULKAN: 3, DINILAI: 3 };
    var gambar = function () {
      var d = P.d;
      var ev = d.evaluasi;
      $('#pantau-token', el).innerHTML = ev.token ? '<span class="token-besar" title="Token ujian">' + esc(ev.token) + '</span>' : '<span class="muted">Tanpa token</span>';
      $('#pantau-ringkas', el).innerHTML = ringkasHtml(d);
      var r = d.ringkasan;
      var hitung = { SEMUA: d.baris.length, MENGERJAKAN: r.mengerjakan, TERKUNCI: r.terkunci, BELUM: r.belum, SELESAI: r.selesai };
      $all('[data-hitung]', el).forEach(function (s) { s.textContent = hitung[s.dataset.hitung]; });
      var cari = P.cari.toLowerCase();
      var baris = d.baris.filter(function (b) {
        if (cari && (b.nama + ' ' + b.username).toLowerCase().indexOf(cari) < 0) return false;
        if (P.filter === 'MENGERJAKAN') return b.status === 'DIKERJAKAN';
        if (P.filter === 'TERKUNCI') return b.status === 'DIKERJAKAN' && b.terkunci;
        if (P.filter === 'BELUM') return b.status === 'BELUM';
        if (P.filter === 'SELESAI') return b.status === 'DIKUMPULKAN' || b.status === 'DINILAI';
        return true;
      }).sort(function (a, b) {
        var ka = a.status === 'DIKERJAKAN' && a.terkunci ? 0 : urutan[a.status] || 9;
        var kb = b.status === 'DIKERJAKAN' && b.terkunci ? 0 : urutan[b.status] || 9;
        return ka - kb || String(a.nama).localeCompare(String(b.nama));
      });
      var now = sekarang();
      $('#pantau-tabel', el).innerHTML = '<table class="t kartu-hp"><thead><tr><th>Peserta</th><th>Status</th><th>Progres</th><th>Sisa waktu</th><th>Pelanggaran</th><th>Aktif</th><th></th></tr></thead><tbody>' +
        (baris.length ? baris.map(function (b) {
          var i = d.baris.indexOf(b);
          var jalan = b.status === 'DIKERJAKAN';
          var persen = b.jumlahSoal ? Math.round((b.terjawab || 0) / b.jumlahSoal * 100) : 0;
          var progres = b.status === 'BELUM' ? '–' : '<div class="actions" style="flex-wrap:nowrap"><div class="bar" style="flex:1;min-width:60px"><i style="width:' + persen + '%"></i></div><span class="small nowrap">' + (b.terjawab || 0) + '/' + b.jumlahSoal + '</span></div>' +
            (b.ragu ? '<div class="muted small">' + b.ragu + ' ragu-ragu</div>' : '') +
            (!jalan && b.skor !== undefined && b.skor !== null ? '<div class="small">Skor <b>' + nilaiTeks(b.skor) + '</b>' + (b.nilaiAkhir !== null && b.nilaiAkhir !== undefined ? ' · nilai <b>' + nilaiTeks(b.nilaiAkhir) + '</b>' : '') + '</div>' : '');
          var sisa = jalan && b.batasWaktu ? '<span class="clock kecil" data-sisa="' + new Date(b.batasWaktu).getTime() + '">' + fmtSisa((new Date(b.batasWaktu).getTime() - now) / 1000) + '</span>' +
            (b.tambahanMenit ? '<div class="muted small">+' + b.tambahanMenit + ' mnt</div>' : '') : '–';
          var log = (b.logPelanggaran || []).slice().reverse();
          var langgar = b.pelanggaran ? '<details class="log-langgar"><summary><span class="badge ' + (b.terkunci ? 'b-danger' : 'b-warn') + '">' + b.pelanggaran + '×</span></summary><ul class="small">' +
            log.map(function (x) { return '<li>' + pukul(x.waktu) + ' · keluar halaman' + (x.detik ? ' ±' + x.detik + ' dtk' : '') + '</li>'; }).join('') + '</ul></details>' : '<span class="muted">0</span>';
          var aktifDetik = b.aktif ? Math.round((now - new Date(b.aktif).getTime()) / 1000) : null;
          var aktif = !b.aktif || b.status === 'BELUM' ? '–' : jalan ? '<span class="small' + (aktifDetik > 120 ? ' teks-peringatan' : '') + '" title="' + esc(fmtWaktu(b.aktif)) + '">' + relatifDetik(aktifDetik) + '</span>' +
            (aktifDetik > 120 ? '<div class="muted small">mungkin offline</div>' : '') : '<span class="small muted">' + pukul(b.aktif) + '</span>';
          var tombol = jalan ? (b.terkunci ? '<button class="btn sm" data-aksi="BUKA_KUNCI" data-i="' + i + '">Buka kunci</button> ' : '') +
            (ev.kunciPerangkat && b.perangkat ? '<button class="btn sm out" data-aksi="IZINKAN_PERANGKAT" data-i="' + i + '" title="Izinkan melanjutkan di perangkat lain">Pindah perangkat</button> ' : '') +
            (b.batasWaktu ? '<button class="btn sm out" data-aksi="TAMBAH_WAKTU" data-i="' + i + '">+ Waktu</button> ' : '') +
            '<button class="btn sm ghost" data-aksi="AKHIRI" data-i="' + i + '" style="color:var(--danger)">Akhiri</button>' :
            b.jawabanId && b.status !== 'BELUM' ? '<button class="btn sm out" data-detail="' + esc(b.jawabanId) + '">Detail</button>' : '';
          return '<tr class="pantau-baris' + (jalan && b.terkunci ? ' kunci' : '') + '"><td><b>' + esc(b.nama) + '</b><div class="muted small">' + esc(b.username) + (b.bukanAnggota ? ' · bukan anggota kelas' : '') + '</div></td>' +
            '<td>' + statusHtml(b) + '</td><td>' + progres + '</td><td>' + sisa + '</td><td>' + langgar + '</td><td>' + aktif + '</td><td class="right nowrap">' + tombol + '</td></tr>';
        }).join('') : '<tr><td colspan="7">' + kosongHtml('Tidak ada peserta pada filter ini.') + '</td></tr>') + '</tbody></table>';
      $('#pantau-info', el).textContent = 'Diperbarui ' + pukul(new Date(P.dimuat + P.selisih).toISOString()) + (P.auto ? ' · otomatis tiap 15 detik' : '');
      $all('[data-aksi]', el).forEach(function (btn) {
        btn.onclick = function () {
          var b = P.d.baris[+btn.dataset.i];
          var jenis = btn.dataset.aksi;
          if (jenis === 'BUKA_KUNCI') return sibuk(btn, function () { return aksi(jenis, b); });
          if (jenis === 'IZINKAN_PERANGKAT') {
            return konfirmasi('Izinkan <b>' + esc(b.nama) + '</b> melanjutkan ujian di perangkat lain? Perangkat yang dipakai sekarang tidak dapat lagi mengirim jawaban setelah siswa masuk dari perangkat baru.', { ya: 'Izinkan' })
              .then(function (ya) { if (ya) return aksi(jenis, b).catch(function (e) { toast(e.message, 'err'); }); });
          }
          if (jenis === 'AKHIRI') {
            return konfirmasi('Akhiri ujian <b>' + esc(b.nama) + '</b> sekarang? Jawaban yang sudah tersimpan langsung dikumpulkan dan siswa tidak dapat melanjutkan.', { bahaya: true, ya: 'Akhiri' })
              .then(function (ya) { if (ya) return aksi(jenis, b).catch(function (e) { toast(e.message, 'err'); }); });
          }
          modal({
            judul: 'Tambah waktu — ' + b.nama,
            isi: '<label class="field"><span>Tambahan waktu (menit)</span><input class="input" type="number" id="menit" min="1" max="180" value="5"></label>' +
              '<p class="muted small" style="margin-top:8px">Berlaku untuk siswa ini saja' + (ev.waktuPerBagian ? ', pada bagian yang sedang dikerjakan' : '') + '. Waktu tetap tidak melewati tenggat ujian.</p>',
            tombol: [
              { teks: 'Batal', kelas: 'out' },
              { teks: 'Tambah', aksi: function (m) { return aksi('TAMBAH_WAKTU', b, { menit: $('#menit', m.el).value }); } },
            ],
          });
        };
      });
      $all('[data-detail]', el).forEach(function (btn) { btn.onclick = function () { bukaPenilaian(btn.dataset.detail, function () { muat(true); }); }; });
    };
    var detik = 0;
    var tick = function () {
      if (!$('#pantau-tabel', el)) { clearInterval(P.timer); return; }
      var now = sekarang();
      $all('[data-sisa]', el).forEach(function (s) {
        var sisa = (Number(s.dataset.sisa) - now) / 1000;
        s.textContent = fmtSisa(sisa);
        s.classList.toggle('low', sisa < 300);
      });
      detik++;
      if (P.auto && !document.hidden && detik % 15 === 0) muat(true);
    };
    var gantiToken = function () {
      var ev = P.d.evaluasi;
      var m = modal({
        judul: 'Token ujian',
        isi: '<label class="field"><span>Token baru</span><span class="actions baris-token"><input class="input token-input" id="token-baru" maxlength="12" autocomplete="off" spellcheck="false" value="' + esc(tokenAcak()) + '">' +
          '<button type="button" class="btn sm out" id="acak">Acak</button></span><small>4–12 huruf/angka. Peserta yang sudah mulai tidak terpengaruh.</small></label>',
        tombol: [
          { teks: 'Batal', kelas: 'out' },
        ].concat(ev.token ? [{ teks: 'Tanpa token', kelas: 'ghost', aksi: function () { return rpc('trainer.cbt.token', { id: ev.id, hapus: true }).then(function () { toast('Ujian kini dapat dimulai tanpa token.', 'ok'); return muat(true); }); } }] : [])
          .concat([{ teks: 'Simpan token', aksi: function (mm) { return rpc('trainer.cbt.token', { id: ev.id, token: $('#token-baru', mm.el).value }).then(function (r) { toast('Token baru: ' + r.token, 'ok'); return muat(true); }); } }]),
      });
      $('#acak', m.el).onclick = function () { $('#token-baru', m.el).value = tokenAcak(); };
    };
    return muat().then(function () {
      var ev = P.d.evaluasi;
      var info = [esc(ev.kelasNama), ev.mapel ? esc(ev.mapel) : '', ev.jumlahSoal + ' soal', ev.durasiMenit ? ev.durasiMenit + ' menit' + (ev.waktuPerBagian ? ' (' + ev.bagian.length + ' bagian berwaktu)' : '') : '',
        ev.tenggat ? 'tenggat ' + fmtWaktu(ev.tenggat) : '', ev.terbit ? '' : '<span class="badge b-warn">Belum terbit</span>'].filter(Boolean).join(' · ');
      el.innerHTML = '<button class="linkbtn" id="kembali">← Kembali ke daftar evaluasi</button><div style="height:10px"></div>' +
        pageHead('Pantau ujian: ' + ev.judul, info, '<button class="btn out" id="ke-hasil">Hasil</button><button class="btn ghost" id="akhiri-semua" style="color:var(--danger)">Akhiri semua</button>') +
        '<div class="grid g-main pantau-atas"><div class="card"><div class="card-body pantau-token"><div><div class="muted small">Token ujian</div><div id="pantau-token"></div></div>' +
        '<div class="actions"><button class="btn sm out" id="salin-token">Salin</button><button class="btn sm out" id="layar-token">Tampilkan besar</button><button class="btn sm sec" id="ganti-token">Ganti token</button></div></div></div>' +
        '<div class="card"><div class="card-body small">' + (ev.maksPelanggaran ? 'Ujian terkunci setelah <b>' + ev.maksPelanggaran + '×</b> keluar halaman.' : 'Keluar halaman hanya dicatat (tidak dikunci).') +
        (ev.kunciPerangkat ? '<br>Terkunci ke satu perangkat.' : '') + '<div class="muted" style="margin-top:6px">Waktu, kunci, dan status diambil dari server; sisa waktu berjalan langsung di layar ini.</div></div></div></div>' +
        '<div class="grid g5" id="pantau-ringkas" style="margin:16px 0"></div>' +
        '<div class="card"><div class="card-head pantau-alat"><div class="seg" id="pantau-filter">' +
        [['SEMUA', 'Semua'], ['MENGERJAKAN', 'Mengerjakan'], ['TERKUNCI', 'Terkunci'], ['BELUM', 'Belum mulai'], ['SELESAI', 'Selesai']].map(function (f) {
          return '<label><input type="radio" name="filter" value="' + f[0] + '"' + (f[0] === P.filter ? ' checked' : '') + '><span>' + f[1] + ' (<span data-hitung="' + f[0] + '"></span>)</span></label>';
        }).join('') + '</div><input class="input" id="pantau-cari" placeholder="Cari nama…" style="max-width:220px">' +
        '<label class="check small"><input type="checkbox" id="pantau-auto" checked><span>Perbarui otomatis</span></label><button class="btn sm out" id="pantau-muat">↻ Perbarui</button></div>' +
        '<div class="card-body muted small" id="pantau-info" style="padding-top:0"></div><div class="table-wrap" id="pantau-tabel"></div></div>';
      $('#kembali', el).onclick = function () { go('evaluasi'); };
      $('#ke-hasil', el).onclick = function () { go('evaluasi-hasil', { id: params.id }); };
      $all('input[name=filter]', el).forEach(function (r) { r.onchange = function () { P.filter = r.value; gambar(); }; });
      $('#pantau-cari', el).oninput = function () { P.cari = this.value.trim(); gambar(); };
      $('#pantau-auto', el).onchange = function () { P.auto = this.checked; gambar(); };
      $('#pantau-muat', el).onclick = function () { sibuk($('#pantau-muat', el), function () { return muat(); }); };
      $('#ganti-token', el).onclick = gantiToken;
      $('#salin-token', el).onclick = function () {
        var t = P.d.evaluasi.token;
        if (!t) return toast('Ujian ini tanpa token.', 'info');
        salinTeks(t);
      };
      $('#layar-token', el).onclick = function () {
        var t = P.d.evaluasi.token;
        modal({ judul: P.d.evaluasi.judul, lebar: true, isi: '<p class="muted" style="text-align:center">Token ujian</p><div class="token-raksasa">' + (t ? esc(t) : 'Tanpa token') + '</div>' });
      };
      $('#akhiri-semua', el).onclick = function () {
        var n = P.d.ringkasan.mengerjakan;
        if (!n) return toast('Tidak ada peserta yang sedang mengerjakan.', 'info');
        konfirmasi('Akhiri ujian <b>' + n + ' peserta</b> yang masih mengerjakan? Jawaban tersimpan mereka langsung dikumpulkan.', { bahaya: true, ya: 'Akhiri semua' }).then(function (ya) {
          if (!ya) return;
          rpc('trainer.cbt.akhiriSemua', { id: params.id }).then(function (r) { toast(r.jumlah + ' peserta diakhiri.', 'ok'); muat(true); }).catch(function (e) { toast(e.message, 'err'); });
        });
      };
      gambar();
      P.timer = setInterval(tick, 1000);
      S.bersihkan = function () { clearInterval(P.timer); };
    });
  },
};

/** Modal penilaian satu jawaban (kuis: skor esai + koreksi; tugas: nilai). */
function bukaPenilaian(jawabanId, selesai) {
  modalMenunggu('Penilaian', rpc('trainer.jawaban.detail', { id: jawabanId }), function (d) {
    var j = d.jawaban;
    var ev = d.evaluasi;
    var oleh = j.diakhiriOleh === 'WAKTU' ? ' <span class="badge b-warn">Waktu habis</span>' : j.diakhiriOleh === 'PENGAWAS' ? ' <span class="badge b-warn">Diakhiri pengawas</span>' : '';
    var isi = '<p class="muted small" style="margin-bottom:12px">' + esc(ev.judul) + ' · dikumpulkan ' + fmtWaktu(j.dikumpulkan) + (j.terlambat ? ' <span class="badge b-warn">Terlambat</span>' : '') + oleh +
      (j.pelanggaran ? ' <span class="badge b-warn">' + j.pelanggaran + '× keluar halaman</span>' : '') + '</p>';
    if (ev.tipe === 'KUIS') {
      if (d.skor && ((d.skor.bagian || []).some(function (b) { return b.nama; }) || ev.cbt)) isi += skorBagianHtml(d.skor, { staf: true });
      var bagianKini = null;
      isi += d.soal.map(function (q, i) {
        var a = (j.jawaban || {})[q.id];
        var judulBagian = q.bagian && q.bagian !== bagianKini ? '<h3 class="judul-bagian">' + esc(q.bagian) + '</h3>' : '';
        bagianKini = q.bagian || bagianKini;
        var kaya = isiSoal(q, { malas: true });
        var h = judulBagian + '<div class="q"><div class="q-head"><div class="q-num">' + (i + 1) + '</div><div class="grow"><div class="small muted">' + esc(namaBentukTampil(q)) + ' · ' + nilaiTeks(q.bobot) + ' poin</div>' + kaya.tanya;
        if (q.tipe === 'ESAI') {
          var berkas = (j.lampiranEsai || {})[q.id];
          h += '<div class="alert info" style="margin:8px 0"><div class="pre">' + esc(a || (berkas ? '(dijawab dengan file)' : '(tidak dijawab)')) + '</div></div>' +
            (berkas ? '<div style="margin-bottom:8px">' + lampiranHtml(berkas, { pratinjau: true }) + '</div>' : '') + '<label class="small">Skor <input class="input" style="width:80px;height:30px" type="number" min="0" max="' + q.bobot + '" step="0.5" data-esai="' + esc(q.id) + '" value="' + esc((j.skorEsai || {})[q.id] !== undefined ? j.skorEsai[q.id] : '') + '"> / ' + q.bobot + '</label>';
        } else {
          h += '<div style="margin-top:6px">' + jawabanDanKunciHtml(q, a, kaya) + '</div>';
        }
        return h + '</div></div></div>';
      }).join('');
      isi += '<div class="row" style="margin-top:14px"><label class="field"><span>Nilai otomatis</span><input class="input" value="' + nilaiTeks(j.nilaiOtomatis) + '" disabled></label>' +
        '<label class="field"><span>Nilai akhir manual (opsional)</span><input class="input" type="number" min="0" max="100" step="0.01" id="nilai-manual" value="' + esc(j.nilaiManual === null ? '' : j.nilaiManual) + '"><small>Isi hanya untuk mengganti nilai otomatis.</small></label></div>';
    } else {
      isi += (j.teks ? '<div class="alert info pre">' + linkify(j.teks) + '</div>' : '') +
        (j.url ? '<p style="margin-top:8px">Tautan: <a href="' + esc(j.url) + '" target="_blank" rel="noopener">' + esc(j.url) + '</a></p>' : '') +
        (j.namaFile ? '<p style="margin-top:8px">File: <a href="' + esc(j.fileUrl) + '" target="_blank" rel="noopener">' + esc(j.namaFile) + '</a></p>' : '') +
        '<label class="field" style="margin-top:14px"><span>Nilai (0–100)</span><input class="input" type="number" min="0" max="100" step="0.01" id="nilai-manual" value="' + esc(j.nilaiManual === null ? '' : j.nilaiManual) + '" required></label>';
    }
    isi += '<label class="field" style="margin-top:12px"><span>Umpan balik untuk siswa</span><textarea class="input" id="umpan" rows="3">' + esc(j.umpanBalik || '') + '</textarea></label>';
    modal({
      judul: 'Penilaian — ' + d.siswa.nama,
      lebar: true,
      isi: isi,
      tombol: [
        { teks: 'Tutup', kelas: 'out' },
        {
          teks: 'Simpan nilai',
          aksi: function (m) {
            var skor = {};
            $all('[data-esai]', m.el).forEach(function (inp) { if (inp.value !== '') skor[inp.dataset.esai] = Number(inp.value); });
            return rpc('trainer.jawaban.nilai', { id: j.id, skorEsai: skor, nilaiManual: $('#nilai-manual', m.el).value, umpanBalik: $('#umpan', m.el).value }).then(function (r) {
              toast(r.status === 'DINILAI' ? 'Nilai disimpan: ' + nilaiTeks(r.nilaiAkhir) : 'Disimpan. Masih ada soal esai yang belum diberi skor.', 'ok');
              if (selesai) selesai();
            });
          },
        },
      ],
    });
  });
}

/* ---------------------------------------------------------------- Jadwal & presensi (trainer) */
VIEWS['TRAINER:jadwal'] = {
  baca: function (params) {
    var senin = params.minggu || seninDari(hariIniLokal());
    return [['trainer.jadwal', { dari: senin, sampai: tambahHari(senin, 13) }]];
  },
  render: function (el, params) {
    var senin = params.minggu || seninDari(hariIniLokal());
    var sampai = tambahHari(senin, 13);
    return rpc('trainer.jadwal', { dari: senin, sampai: sampai }).then(function (list) {
      var hari = hariIniLokal();
      el.innerHTML = pageHead('Jadwal Mengajar & Presensi', 'Isi presensi dan jurnal setelah pertemuan berlangsung.') +
        '<div class="toolbar"><button class="btn out sm" id="prev">← 2 minggu sebelumnya</button><b>' + fmtTgl(senin, { tanpaHari: true }) + ' – ' + fmtTgl(sampai, { tanpaHari: true }) + '</b><button class="btn out sm" id="next">2 minggu berikutnya →</button><button class="btn ghost sm" id="ini">Minggu ini</button></div>' +
        (list.length ? kelompokkanPerTanggal(list).map(function (g) {
          return '<div class="day-group"><h3>' + fmtTgl(g.tanggal) + (g.tanggal === hari ? ' · Hari ini' : '') + '</h3><div class="card"><ul class="list">' + g.items.map(function (m) {
            return itemPertemuanHtml(m, {
              ekstra: function (x) {
                var kabar = x.status !== 'BATAL' && x.tanggal >= hari && x.kelasId && x.jenis !== 'PTS'
                  ? '<button class="btn sm out" data-kabari="' + esc(x.kelasId) + '" data-tanggal="' + esc(x.tanggal) + '" title="Kirim notifikasi jadwal ke siswa kelas ini">' + ikon('bell') + 'Kabari</button>'
                  : '';
                if (x.status === 'BATAL' || x.tanggal > hari) return kabar;
                return kabar + (x.jumlahPresensi ? '<span class="badge b-ok">' + x.jumlahPresensi + ' tercatat</span>' : '<span class="badge b-warn">Belum presensi</span>') + '<button class="btn sm sec" data-presensi="' + esc(x.id) + '">Presensi</button>';
              },
            });
          }).join('') + '</ul></div></div>';
        }).join('') : '<div class="card">' + kosongHtml('Tidak ada jadwal pada rentang ini.') + '</div>');
      $('#prev', el).onclick = function () { go('jadwal', { minggu: tambahHari(senin, -14) }); };
      $('#next', el).onclick = function () { go('jadwal', { minggu: tambahHari(senin, 14) }); };
      $('#ini', el).onclick = function () { go('jadwal', {}); };
      $all('[data-presensi]', el).forEach(function (b) { b.onclick = function () { bukaPresensi(b.dataset.presensi, renderView); }; });
      $all('[data-kabari]', el).forEach(function (b) { b.onclick = function () { go('notifikasi', { tab: 'kirim', kelas: b.dataset.kabari, tanggal: b.dataset.tanggal }); }; });
    });
  },
};

function bukaPresensi(pertemuanId, selesai) {
  modalMenunggu('Presensi', rpc('trainer.presensi', { pertemuanId: pertemuanId }), function (d) {
    var m = d.pertemuan;
    var isi = '<p class="muted small" style="margin-bottom:12px">' + fmtTgl(m.tanggal) + ' · ' + esc(m.mulai) + '–' + esc(m.selesai) + ' · ' + esc(m.mapel) + ' · 📍 ' + esc(m.ruangNama || 'ruang belum ditentukan') + '</p>' +
      (d.siswa.length ? '<div class="actions" style="margin-bottom:8px"><button class="btn sm out" id="semua-hadir">Tandai semua hadir</button></div><div class="table-wrap"><table class="t"><thead><tr><th>Siswa</th><th>Kehadiran</th></tr></thead><tbody>' +
        d.siswa.map(function (s) {
          return '<tr><td><b>' + esc(s.nama) + '</b></td><td><div class="seg">' + ['H', 'I', 'S', 'A'].map(function (k) {
            return '<label title="' + PRESENSI_LABEL[k][0] + '"><input type="radio" name="p-' + esc(s.id) + '" value="' + k + '"' + (s.status === k ? ' checked' : '') + '><span>' + k + '</span></label>';
          }).join('') + '</div></td></tr>';
        }).join('') + '</tbody></table></div><p class="muted small" style="margin-top:6px">H = Hadir · I = Izin · S = Sakit · A = Alpa</p>' : kosongHtml('Belum ada siswa di kelas ini.')) +
      '<label class="field" style="margin-top:12px"><span>Jurnal pertemuan (materi yang dibahas, catatan)</span><textarea class="input" id="jurnal" rows="3">' + esc(m.jurnal || '') + '</textarea></label>';
    var md = modal({
      judul: 'Presensi — ' + m.kelasNama,
      lebar: true,
      isi: isi,
      tombol: [
        { teks: 'Batal', kelas: 'out' },
        {
          teks: 'Simpan presensi',
          aksi: function (mm) {
            var data = d.siswa.map(function (s) {
              var c = $('input[name="p-' + s.id + '"]:checked', mm.el);
              return { siswaId: s.id, status: c ? c.value : '' };
            });
            return rpc('trainer.presensi.simpan', { pertemuanId: m.id, data: data, jurnal: $('#jurnal', mm.el).value }).then(function () {
              toast('Presensi disimpan.', 'ok');
              if (selesai) selesai();
            });
          },
        },
      ],
    });
    var sh = $('#semua-hadir', md.el);
    if (sh) sh.onclick = function () { $all('input[value=H]', md.el).forEach(function (r) { r.checked = true; }); };
  });
}

/* ---------------------------------------------------------------- Rekap */
/** Kelas yang tampil bila belum ada yang dipilih, sejauh sudah diketahui perangkat ini. */
function kelasRekap(params) {
  var kelas = params.kelas ? null : dataTersimpan('kelas.daftar');
  return params.kelas || (kelas && kelas[0] && kelas[0].id) || '';
}
VIEWS.rekap = {
  tanpaSiap: true,
  baca: function (params) {
    var kelas = kelasRekap(params);
    return [['kelas.daftar']].concat(kelas ? [['trainer.rekap', { kelasId: kelas }]] : []);
  },
  render: function (el, params) {
    // Kelas yang sudah diketahui: rekapnya diminta bersama daftar kelas, bukan sesudahnya.
    var duga = kelasRekap(params);
    var rekap = duga ? rpc('trainer.rekap', { kelasId: duga }) : null;
    if (rekap) rekap.catch(function () { /* ditangani di bawah */ });
    return rpc('kelas.daftar').then(function (kelas) {
      var pilih = params.kelas || (kelas[0] && kelas[0].id) || '';
      el.innerHTML = pageHead('Rekap Nilai & Kehadiran', 'Nilai akhir setiap evaluasi dan ringkasan presensi per kelas.') +
        '<div class="toolbar"><select class="input" id="pilih-kelas">' + opsiHtml(kelas, pilih) + '</select><button class="btn sec" id="ekspor">' + ikon('sheet') + 'Ekspor ke Google Sheets</button></div><div id="isi"></div>';
      $('#pilih-kelas', el).onchange = function () { go('rekap', { kelas: this.value }, true); };
      if (!pilih) {
        $('#isi', el).innerHTML = '<div class="card">' + kosongHtml('Belum ada kelas.') + '</div>';
        $('#ekspor', el).disabled = true;
        return;
      }
      $('#isi', el).innerHTML = loadingHtml();
      $('#ekspor', el).onclick = function () {
        sibuk($('#ekspor', el), function () {
          return rpc('trainer.rekap.ekspor', { kelasId: pilih }).then(function (r) {
            modal({ judul: 'Ekspor selesai', isi: '<p>File <b>' + esc(r.nama) + '</b> telah dibuat.</p><p style="margin-top:12px"><a class="btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + ikon('ext') + 'Buka di Google Sheets</a></p>' });
          });
        });
      };
      return (pilih === duga ? rekap : rpc('trainer.rekap', { kelasId: pilih })).then(function (d) {
        $('#isi', el).innerHTML = '<div class="card"><div class="card-head"><h2>' + esc(d.kelas.nama) + '</h2><span class="muted small">' + d.baris.length + ' siswa · ' + d.evaluasi.length + ' evaluasi · ' + d.pertemuanTercatat + ' pertemuan berpresensi</span></div>' +
          '<div class="table-wrap"><table class="t"><thead><tr><th>Nama</th>' + d.evaluasi.map(function (e) { return '<th title="' + esc(e.judul) + '">' + esc(e.judul.length > 18 ? e.judul.slice(0, 18) + '…' : e.judul) + '</th>'; }).join('') +
          '<th>Rata-rata</th><th>H</th><th>I</th><th>S</th><th>A</th><th>% Hadir</th></tr></thead><tbody>' +
          (d.baris.length ? d.baris.map(function (b) {
            return '<tr><td class="nowrap"><b>' + esc(b.nama) + '</b></td>' + b.nilai.map(function (v, i) {
              var kurang = v !== null && v < (d.evaluasi[i].kkm || 0);
              return '<td' + (kurang ? ' style="color:var(--danger)"' : '') + '>' + nilaiTeks(v) + '</td>';
            }).join('') + '<td><b>' + nilaiTeks(b.rataRata) + '</b></td><td>' + b.hadir + '</td><td>' + b.izin + '</td><td>' + b.sakit + '</td><td>' + b.alpa + '</td><td>' + (b.persenHadir === null ? '–' : b.persenHadir + '%') + '</td></tr>';
          }).join('') : '<tr><td colspan="' + (d.evaluasi.length + 7) + '">' + kosongHtml('Belum ada siswa.') + '</td></tr>') + '</tbody></table></div></div>' +
          '<p class="muted small" style="margin-top:8px">Nilai merah berada di bawah KKM evaluasi tersebut.</p>';
      });
    });
  },
};
