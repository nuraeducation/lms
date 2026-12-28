/* ==========================================================================
 * EXCEL JADWAL
 * Membuat file Excel untuk menu Unggah Jadwal: satu file berisi jadwal semua kelas (lembar "Jadwal") dan semua siswanya
 * (lembar "Siswa"). Dibaca kembali oleh FileJadwal.js → BacaSiswa.js → BacaJadwal.js.
 *
 * Tanggal tiap baris dihitung dari satu sel "Tanggal mulai", jadi file yang sama dapat dipakai lagi untuk pekan berikutnya.
 * Ruang sengaja tidak ditulis per pertemuan: LMS yang membaginya bergantian saat file diunggah.
 * ========================================================================== */
var MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Diawali "Petunjuk", sehingga dilewati saat file dibaca (RE_BISING_JD). */
var PETUNJUK_JADWAL = 'Petunjuk: isi sel kuning. Ubah tanggal mulai (hari dan tanggal di bawahnya ikut berubah), lalu pilih atau ketik nama trainer di bawah kelasnya. Sel kosong berarti tidak ada kelas. Nama siswa ditulis di lembar "Siswa". Ruang tidak perlu ditulis: LMS membaginya bergantian saat file ini diunggah.';
var PETUNJUK_SISWA = 'Petunjuk: tulis nama lengkap siswa di bawah nama kelasnya, satu baris satu nama. Siswa yang belum punya akun dibuatkan akun oleh LMS, yang sudah terdaftar tidak dibuat ganda. Nama kelas mengikuti lembar "Jadwal". Lembar ini boleh dikosongkan bila siswanya tidak berubah.';
/** Warna latar nama trainer, muda agar tulisannya tetap jelas saat dicetak. */
var WARNA_TRAINER_JD = ['BFDBFE', 'BBF7D0', 'FECACA', 'FDE68A', 'DDD6FE', 'FBCFE8', 'A5F3FC', 'FED7AA', 'D9F99D', 'E2E8F0', 'C7D2FE', '99F6E4'];

/** Tanggal → angka tanggal Excel. */
function serialJd(t) { return Math.round(jdMs(t) / 86400000) + 25569; }

/**
 * Penyusun buku kerja .xlsx: gaya sel didaftarkan saat dipakai.
 * gaya({b, i, ukuran, warna, isi (latar), garis: 'tipis'|'pekan', h, v, menjorok, bungkus, format}) → nomor gaya;
 * lembar({nama, sembunyi, isi (XML worksheet), ulang: baris kepala yang dicetak di tiap halaman}); dxf(xml) → nomor; jadi() → Blob.
 */
function bukuExcel() {
  var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var TIPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  var lembar = [];
  var dxf = [];
  var format = [];
  var daftar = { font: [], fill: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], border: ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xf: [] };
  var nomor = function (jenis, x) { var i = daftar[jenis].indexOf(x); return i < 0 ? daftar[jenis].push(x) - 1 : i; };
  var sisi = function (n, tebal, warna) { return '<' + n + ' style="' + tebal + '"><color rgb="FF' + warna + '"/></' + n + '>'; };
  var buku = {
    gaya: function (g) {
      var font = nomor('font', '<font>' + (g.b ? '<b/>' : '') + (g.i ? '<i/>' : '') + '<sz val="' + (g.ukuran || 10) + '"/><color rgb="FF' + (g.warna || '1E293B') + '"/><name val="Arial"/><family val="2"/></font>');
      var fill = g.isi ? nomor('fill', '<fill><patternFill patternType="solid"><fgColor rgb="FF' + g.isi + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
      var border = g.garis ? nomor('border', '<border>' + sisi('left', 'thin', 'CBD5E1') + sisi('right', 'thin', 'CBD5E1') + (g.garis === 'pekan' ? sisi('top', 'medium', '146D5E') : sisi('top', 'thin', 'CBD5E1')) + sisi('bottom', 'thin', 'CBD5E1') + '<diagonal/></border>') : 0;
      var f = 0;
      if (g.format === '@') f = 49;
      else if (g.format) { if (format.indexOf(g.format) < 0) format.push(g.format); f = 164 + format.indexOf(g.format); }
      return nomor('xf', '<xf numFmtId="' + f + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + border + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="' + (g.h || 'left') + '" vertical="' + (g.v || 'center') + '"' + (g.bungkus ? ' wrapText="1"' : '') + (g.menjorok || (g.garis && g.h !== 'center') ? ' indent="1"' : '') + '/></xf>');
    },
    dxf: function (x) { return dxf.push('<dxf>' + x + '</dxf>') - 1; },
    lembar: function (l) { lembar.push(l); },
    jadi: function () {
      var x = xmlAman;
      var berkas = [
        { nama: '[Content_Types].xml', isi: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + TIPE + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + TIPE + 'styles+xml"/>' +
          lembar.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + TIPE + 'worksheet+xml"/>'; }).join('') + '</Types>' },
        { nama: '_rels/.rels', isi: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
        { nama: 'xl/workbook.xml', isi: '<workbook ' + NS + ' xmlns:r="' + REL + '"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000" activeTab="0"/></bookViews><sheets>' +
          lembar.map(function (l, i) { return '<sheet name="' + x(l.nama) + '" sheetId="' + (i + 1) + '"' + (l.sembunyi ? ' state="hidden"' : '') + ' r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' +
          (lembar.some(function (l) { return l.ulang; }) ? '<definedNames>' + lembar.map(function (l, i) { return l.ulang ? '<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + x(l.nama.replace(/'/g, "''")) + '\'!$' + l.ulang + ':$' + l.ulang + '</definedName>' : ''; }).join('') + '</definedNames>' : '') + '</workbook>' },
        { nama: 'xl/_rels/workbook.xml.rels', isi: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + lembar.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
          '<Relationship Id="rId' + (lembar.length + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>' },
        { nama: 'xl/styles.xml', isi: '<styleSheet ' + NS + '>' + (format.length ? '<numFmts count="' + format.length + '">' + format.map(function (f, i) { return '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + x(f) + '"/>'; }).join('') + '</numFmts>' : '') +
          '<fonts count="' + daftar.font.length + '">' + daftar.font.join('') + '</fonts><fills count="' + daftar.fill.length + '">' + daftar.fill.join('') + '</fills><borders count="' + daftar.border.length + '">' + daftar.border.join('') + '</borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + daftar.xf.length + '">' + daftar.xf.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="' + dxf.length + '">' + dxf.join('') + '</dxfs></styleSheet>' },
      ].concat(lembar.map(function (l, i) { return { nama: 'xl/worksheets/sheet' + (i + 1) + '.xml', isi: '<worksheet ' + NS + '>' + l.isi + '</worksheet>' }; }));
      berkas.forEach(function (b) { b.isi = XML_AWAL + b.isi; });
      return zipSimpanImpor(berkas, MIME_XLSX);
    },
  };
  buku.gaya({}); // gaya nomor 0 = sel biasa
  return buku;
}
/** Satu sel. isi: teks, angka, atau {rumus, nilai} (nilai = hasilnya, agar terbaca sebelum file dibuka di Excel). */
function selExcel(r, k, gaya, isi) {
  var awal = '<c r="' + hurufKolomJd(k) + r + '" s="' + gaya + '"';
  if (isi === undefined || isi === null || isi === '') return awal + '/>';
  if (isi.rumus) return awal + (typeof isi.nilai === 'number' ? '' : ' t="str"') + '><f>' + xmlAman(isi.rumus) + '</f><v>' + xmlAman(isi.nilai) + '</v></c>';
  if (typeof isi === 'number') return awal + '><v>' + isi + '</v></c>';
  return awal + ' t="inlineStr"><is><t xml:space="preserve">' + xmlAman(isi) + '</t></is></c>';
}
function barisExcel(r, tinggi, sel) { return '<row r="' + r + '" ht="' + tinggi + '" customHeight="1">' + sel.join('') + '</row>'; }
function kolomExcelLebar(lebar) { return '<cols>' + lebar.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>'; }
/** Bekukan baris di atas dan kolom di kiri sel ini, mis. (6, 3) → D6. */
function bekukanExcel(r, k) {
  var sel = hurufKolomJd(k) + r;
  return '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ' + (k ? 'xSplit="' + k + '" ' : '') + 'ySplit="' + (r - 1) + '" topLeftCell="' + sel + '" activePane="' + (k ? 'bottomRight' : 'bottomLeft') + '" state="frozen"/><selection pane="' + (k ? 'bottomRight' : 'bottomLeft') + '" activeCell="' + sel + '" sqref="' + sel + '"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>';
}
/** Tinggi baris untuk teks panjang di sel gabungan selebar `lebar` huruf. */
function tinggiTeksExcel(teks, lebar) { return 6 + 13 * Math.ceil(teks.length * 1.08 / Math.max(20, lebar)); }
function jumlahExcel(a) { return a.reduce(function (n, x) { return n + x; }, 0); }

/**
 * File jadwal satu file. d = {
 *   lembaga, kelas: [{nama, siswa: [nama]}], trainer: [{nama, warna}] (warna boleh kosong), ruang: {utama: [nama], cadangan: [nama]},
 *   mulai: tanggal baris pertama, hari: jumlah hari, jam: ['19:00 - 20:30', …] = satu baris untuk tiap jam setiap hari,
 *   isi: {'hari ke-|nomor jam|nomor kelas': nama trainer} (mulai dari 0), kosong: jumlah baris cadangan}
 * → Blob
 */
function xlsxJadwal(d) {
  var buku = bukuExcel();
  var isi = d.isi || {};
  var nK = d.kelas.length;
  var kJumlah = 3 + nK;
  var kPakai = kJumlah + 1;
  var h = hurufKolomJd;
  var K1 = h(3);
  var K2 = h(2 + nK);
  var AWAL = 6; // baris pertama jadwal
  var baris = [];
  var hari;
  var j;
  for (hari = 0; hari < d.hari; hari++) for (j = 0; j < d.jam.length; j++) baris.push({ hari: hari, jam: d.jam[j], pekan: hari % 7 === 0 && j === 0, isi: d.kelas.map(function (_, i) { return isi[hari + '|' + j + '|' + i] || ''; }) });
  for (j = 0; j < (d.kosong === undefined ? 7 : d.kosong); j++) baris.push({ hari: -1, jam: '', pekan: j === 0, isi: d.kelas.map(function () { return ''; }) });
  var AKHIR = AWAL + baris.length - 1;
  var KUNING = 'FFFBEB';
  var ABU = 'F8FAFC';
  var g = {
    judul: buku.gaya({ b: true, ukuran: 16, warna: '0B3D35' }), petunjuk: buku.gaya({ i: true, ukuran: 9, warna: '64748B', bungkus: true, v: 'top' }),
    label: buku.gaya({ b: true }), labelKanan: buku.gaya({ b: true, h: 'right', menjorok: true }), hitung: buku.gaya({ ukuran: 9, warna: '64748B' }), hitungTengah: buku.gaya({ ukuran: 9, warna: '64748B', h: 'center' }),
    kepala: buku.gaya({ b: true, warna: 'FFFFFF', isi: '146D5E', garis: 'tipis', h: 'center', bungkus: true }),
    mulai: buku.gaya({ b: true, isi: 'FFF1B8', garis: 'tipis', h: 'left', format: '[$-421]d mmmm yyyy' }), teksIsian: buku.gaya({ isi: 'FFF1B8', garis: 'tipis', format: '@' }),
  };
  var gBaris = {};
  [true, false].forEach(function (p) {
    var garis = p ? 'pekan' : 'tipis';
    gBaris[p] = {
      hari: buku.gaya({ isi: ABU, garis: garis }), tanggal: buku.gaya({ isi: ABU, garis: garis, format: '[$-421]d mmmm yyyy' }), tanggalKosong: buku.gaya({ isi: KUNING, garis: garis, format: '[$-421]d mmmm yyyy' }),
      jam: buku.gaya({ isi: KUNING, garis: garis, h: 'center', format: '@' }), isi: buku.gaya({ isi: KUNING, garis: garis, h: 'center', bungkus: true, format: '@' }), jumlah: buku.gaya({ isi: ABU, garis: garis, h: 'center' }), pakai: buku.gaya({ isi: ABU, garis: garis }),
    };
  });
  var utama = d.ruang.utama.join(', ');
  var cadangan = d.ruang.cadangan.join(', ');
  var serial = serialJd(d.mulai);
  var lebar = [15, 20, 15].concat(d.kelas.map(function (k) { return Math.max(17, Math.min(24, k.nama.length + 4)); }), [9, 21]);
  var sel = selExcel;
  var xml = barisExcel(1, 28, [sel(1, 0, g.judul, 'Jadwal Kelas' + (d.lembaga ? ' ' + d.lembaga : ''))]) +
    barisExcel(2, tinggiTeksExcel(PETUNJUK_JADWAL, jumlahExcel(lebar)), [sel(2, 0, g.petunjuk, PETUNJUK_JADWAL)]) +
    barisExcel(3, 20, [sel(3, 0, g.label, 'Tanggal mulai'), sel(3, 1, g.mulai, serial), sel(3, 3, g.labelKanan, 'Ruang prioritas'), sel(3, 4, g.teksIsian, utama), sel(3, 5, g.teksIsian, ''), sel(3, 6, g.labelKanan, 'Ruang cadangan'), sel(3, 7, g.teksIsian, cadangan)]) +
    barisExcel(4, 16, [sel(4, 0, g.hitung, 'Jumlah pertemuan')].concat(d.kelas.map(function (_, i) {
      var kol = h(3 + i);
      return sel(4, 3 + i, g.hitungTengah, { rumus: 'COUNTA(' + kol + AWAL + ':' + kol + AKHIR + ')', nilai: baris.filter(function (b) { return b.isi[i]; }).length });
    }), [sel(4, kJumlah, g.hitungTengah, { rumus: 'SUM(' + K1 + '4:' + K2 + '4)', nilai: jumlahExcel(baris.map(function (b) { return b.isi.filter(Boolean).length; })) })])) +
    barisExcel(5, 32, ['Hari', 'Tanggal', 'Waktu'].concat(d.kelas.map(function (k) { return k.nama; }), ['Jumlah kelas', 'Pemakaian ruang']).map(function (t, i) { return sel(5, i, g.kepala, t); })) +
    baris.map(function (b, i) {
      var r = AWAL + i;
      var s = gBaris[b.pekan];
      var n = b.isi.filter(Boolean).length;
      var semua = d.ruang.utama.length + d.ruang.cadangan.length;
      return barisExcel(r, 20, [
        sel(r, 0, s.hari, { rumus: 'IF(ISNUMBER(B' + r + '),CHOOSE(WEEKDAY(B' + r + ',2),"' + NAMA_HARI_JD.slice(1).join('","') + '"),"")', nilai: b.hari < 0 ? '' : NAMA_HARI_JD[jdHari(jdTambah(d.mulai, b.hari))] }),
        b.hari < 0 ? sel(r, 1, s.tanggalKosong, '') : sel(r, 1, s.tanggal, { rumus: 'IF($B$3="","",$B$3+' + b.hari + ')', nilai: serial + b.hari }),
        sel(r, 2, s.jam, b.jam),
      ].concat(b.isi.map(function (t, k) { return sel(r, 3 + k, s.isi, t); }), [
        sel(r, kJumlah, s.jumlah, { rumus: 'IF(COUNTA(' + K1 + r + ':' + K2 + r + ')=0,"",COUNTA(' + K1 + r + ':' + K2 + r + '))', nilai: n || '' }),
        sel(r, kPakai, s.pakai, { rumus: 'IF(OR(' + h(kJumlah) + r + '="",Daftar!$C$1+Daftar!$C$2=0),"",IF(' + h(kJumlah) + r + '<=Daftar!$C$1,"Ruang prioritas",IF(' + h(kJumlah) + r + '<=Daftar!$C$1+Daftar!$C$2,"+ Ruang cadangan","Ruang kurang")))',
          nilai: !n || !semua ? '' : n <= d.ruang.utama.length ? 'Ruang prioritas' : n <= semua ? '+ Ruang cadangan' : 'Ruang kurang' }),
      ]));
    }).join('');
  var isian = K1 + AWAL + ':' + K2 + AKHIR;
  var latar = function (warna, tulisan) { return (tulisan ? '<font><b/><color rgb="FF' + tulisan + '"/></font>' : '') + '<fill><patternFill patternType="solid"><fgColor rgb="FF' + warna + '"/><bgColor rgb="FF' + warna + '"/></patternFill></fill>'; };
  // Trainer yang mengajar di dua kelas pada jam yang sama lebih dulu, lalu warna tiap trainer.
  var aturan = ['<cfRule type="expression" dxfId="' + buku.dxf(latar('FEE2E2', 'B91C1C')) + '" priority="1" stopIfTrue="1"><formula>AND(LEN(' + K1 + AWAL + ')&gt;0,COUNTIF($' + K1 + AWAL + ':$' + K2 + AWAL + ',' + K1 + AWAL + ')&gt;1)</formula></cfRule>']
    .concat(d.trainer.slice(0, 40).map(function (t, i) { return '<cfRule type="cellIs" dxfId="' + buku.dxf(latar(t.warna || WARNA_TRAINER_JD[i % WARNA_TRAINER_JD.length])) + '" priority="' + (i + 2) + '" operator="equal"><formula>' + xmlAman('"' + t.nama.replace(/"/g, '""') + '"') + '</formula></cfRule>'; }));
  var pakai = h(kPakai) + AWAL + ':' + h(kPakai) + AKHIR;
  var kurang = '<conditionalFormatting sqref="' + pakai + '"><cfRule type="cellIs" dxfId="' + buku.dxf(latar('FEE2E2', 'B91C1C')) + '" priority="60" operator="equal"><formula>"Ruang kurang"</formula></cfRule><cfRule type="cellIs" dxfId="' + buku.dxf(latar('FEF3C7', '92400E')) + '" priority="61" operator="equal"><formula>"+ Ruang cadangan"</formula></cfRule></conditionalFormatting>';
  var pilihan = [
    '<dataValidation type="date" operator="greaterThan" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Tanggal mulai" error="Isi dengan tanggal, misalnya 4/1/2027 atau 4-Jan-2027." promptTitle="Tanggal mulai" prompt="Tanggal baris pertama. Hari dan tanggal di bawahnya ikut berubah." sqref="B3"><formula1>43831</formula1></dataValidation>',
  ].concat(d.trainer.length ? ['<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="' + isian + '"><formula1>Daftar!$A$1:$A$' + d.trainer.length + '</formula1></dataValidation>'] : []);
  buku.lembar({
    nama: 'Jadwal', ulang: 5,
    isi: '<sheetPr><tabColor rgb="FF146D5E"/><pageSetUpPr fitToPage="1"/></sheetPr>' + bekukanExcel(AWAL, 3) + kolomExcelLebar(lebar) + '<sheetData>' + xml + '</sheetData>' +
      '<mergeCells count="3"><mergeCell ref="A1:' + h(kPakai) + '1"/><mergeCell ref="A2:' + h(kPakai) + '2"/><mergeCell ref="E3:F3"/></mergeCells>' +
      '<conditionalFormatting sqref="' + isian + '">' + aturan.join('') + '</conditionalFormatting>' + kurang +
      '<dataValidations count="' + pilihan.length + '">' + pilihan.join('') + '</dataValidations>' +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
  });

  // Lembar Siswa: satu kolom untuk satu kelas, nama kelasnya mengikuti lembar Jadwal.
  var terbanyak = d.kelas.reduce(function (n, k) { return Math.max(n, (k.siswa || []).length); }, 0);
  var nBaris = Math.max(40, terbanyak + 10);
  var lebarS = [6].concat(d.kelas.map(function () { return 26; }));
  var gs = { no: buku.gaya({ isi: ABU, garis: 'tipis', h: 'center', warna: '64748B', ukuran: 9 }), nama: buku.gaya({ isi: KUNING, garis: 'tipis', format: '@' }) };
  var xmlS = barisExcel(1, 28, [sel(1, 0, g.judul, 'Daftar Siswa' + (d.lembaga ? ' ' + d.lembaga : ''))]) +
    barisExcel(2, tinggiTeksExcel(PETUNJUK_SISWA, Math.max(80, jumlahExcel(lebarS))), [sel(2, 0, g.petunjuk, PETUNJUK_SISWA)]) +
    barisExcel(3, 16, [sel(3, 0, g.hitung, 'Jumlah')].concat(d.kelas.map(function (k, i) {
      var kol = h(1 + i);
      var rentang = kol + '5:' + kol + (4 + nBaris);
      return sel(3, 1 + i, g.hitungTengah, { rumus: 'COUNTA(' + rentang + ')-COUNTIF(' + rentang + ',"Contoh*")', nilai: (k.siswa || []).length });
    }))) +
    barisExcel(4, 26, [sel(4, 0, g.kepala, 'No')].concat(d.kelas.map(function (k, i) { var asal = 'Jadwal!' + h(3 + i) + '5'; return sel(4, 1 + i, g.kepala, { rumus: 'IF(' + asal + '="","",' + asal + ')', nilai: k.nama }); })));
  for (var n = 1; n <= nBaris; n++) {
    xmlS += barisExcel(4 + n, 18, [sel(4 + n, 0, gs.no, n)].concat(d.kelas.map(function (k, i) { return sel(4 + n, 1 + i, gs.nama, (k.siswa || [])[n - 1] || (!terbanyak && !i && n === 1 ? 'Contoh: Andi Pratama' : '')); })));
  }
  var lebarJudul = h(Math.max(nK, 4));
  buku.lembar({
    nama: 'Siswa', ulang: 4,
    isi: '<sheetPr><tabColor rgb="FFFBB424"/><pageSetUpPr fitToPage="1"/></sheetPr>' + bekukanExcel(5, 1) + kolomExcelLebar(lebarS) + '<sheetData>' + xmlS + '</sheetData>' +
      '<mergeCells count="2"><mergeCell ref="A1:' + lebarJudul + '1"/><mergeCell ref="A2:' + lebarJudul + '2"/></mergeCells>' +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
  });

  // Lembar bantu tersembunyi: pilihan nama trainer (kolom A) dan jumlah ruang (C1 prioritas, C2 cadangan).
  var hitungRuang = function (asal, n) { return { rumus: 'IF(TRIM(' + asal + ')="",0,LEN(' + asal + ')-LEN(SUBSTITUTE(' + asal + ',",",""))+1)', nilai: n }; };
  var xmlD = '';
  for (n = 1; n <= Math.max(2, d.trainer.length); n++) {
    var t = d.trainer[n - 1];
    xmlD += '<row r="' + n + '">' + (t ? sel(n, 0, 0, t.nama) : '') + (n === 1 ? sel(1, 2, 0, hitungRuang('Jadwal!$E$3', d.ruang.utama.length)) : n === 2 ? sel(2, 2, 0, hitungRuang('Jadwal!$H$3', d.ruang.cadangan.length)) : '') + '</row>';
  }
  buku.lembar({ nama: 'Daftar', sembunyi: true, isi: '<sheetFormatPr defaultRowHeight="15"/><sheetData>' + xmlD + '</sheetData>' });
  return buku.jadi();
}

/** Tabel sederhana, mis. daftar akun baru: kepala = [{judul, lebar}], baris = [[teks]]. → Blob */
function xlsxTabel(nama, judul, kepala, baris) {
  var buku = bukuExcel();
  var gKepala = buku.gaya({ b: true, warna: 'FFFFFF', isi: '146D5E', garis: 'tipis' });
  var gIsi = buku.gaya({ garis: 'tipis', bungkus: true, format: '@' });
  var gJudul = buku.gaya({ b: true, ukuran: 14, warna: '0B3D35' });
  buku.lembar({
    nama: nama, ulang: 2,
    isi: '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + bekukanExcel(3, 0) + kolomExcelLebar(kepala.map(function (k) { return k.lebar; })) + '<sheetData>' + barisExcel(1, 26, [selExcel(1, 0, gJudul, judul)]) +
      barisExcel(2, 22, kepala.map(function (k, i) { return selExcel(2, i, gKepala, k.judul); })) + baris.map(function (b, r) { return '<row r="' + (r + 3) + '">' + b.map(function (t, i) { return selExcel(r + 3, i, gIsi, t); }).join('') + '</row>'; }).join('') + '</sheetData>' +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>',
  });
  return buku.jadi();
}
