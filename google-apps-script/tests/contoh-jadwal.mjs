/**
 * Contoh jadwal bersusunan cetakan aSc TimeTables untuk tests/baca-jadwal.test.mjs: enam kelas, dua pekan, tiga pertemuan
 * sepekan. Nama kelas dan trainernya karangan, dan penulisannya sengaja tidak seragam seperti pada jadwal sungguhan
 * ("Ms.Sinta" tanpa spasi, "Ms.Nad" untuk Ms. Nadiyah).
 */
export const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
export const PEKAN = ["10-16 Agustus 2026", "17-23 Agustus 2026"];
export const JAM = ["16:00 - 17:30", "19:00 - 20:30"];
const ISI = {
  "Nura Melati": [["Selasa", "Ms.Sinta", "Rabu", "Mr. Arif", "Jumat", "Ms.Lestari"], ["Selasa", "Mr. Bagas", "Rabu", "Ms.Nad", "Jumat", "Ms. Dewi"]],
  "Nura Mawar": [["Rabu", "Ms.Sinta", "Jumat", "Ms. Dewi", "Sabtu", "Mr. Arif"], ["Rabu", "Mr. Bagas", "Jumat", "Ms.Nad", "Sabtu", "Ms.Lestari"]],
  "Nura Anggrek": [["Selasa", "Mr. Bagas", "Kamis", "Ms.Nad", "Jumat", "Mr. Yusuf"], ["Selasa", "Mr. Arif", "Kamis", "Ms. Dewi", "Jumat", "Ms.Lestari"]],
  "Nura Kenanga": [["Rabu", "Ms.Nad", "Kamis", "Mr. Bagas", "Sabtu", "Mr. Yusuf"], ["Rabu", "Ms. Dewi", "Kamis", "Ms.Lestari", "Sabtu", "Mr. Arif"]],
  "Nura Cempaka": [["Selasa", "Mr. Arif", "Kamis", "Ms. Dewi", "Sabtu", "Ms.Lestari"], ["Selasa", "Mr. Yusuf", "Kamis", "Ms.Nad", "Sabtu", "Mr. Bagas"]],
  "Nura Dahlia": [["Rabu", "Ms.Lestari", "Sabtu", "Mr. Bagas", "Minggu", "Ms. Dewi"], ["Rabu", "Mr. Arif", "Sabtu", "Mr. Yusuf", "Minggu", "Ms.Nad"]],
};
export const KELAS = Object.keys(ISI);
/** Data LMS yang dicocokkan dengan isi file. */
export const LMS = {
  kelas: KELAS.map((nama, i) => ({ id: "k" + (i + 1), nama })),
  trainer: ["Mr. Bagas", "Mr. Arif", "Ms. Dewi", "Mr. Yusuf", "Sinta", "Ms. Lestari", "Ms. Nadiyah"].map((nama, i) => ({ id: "t" + (i + 1), nama })),
  mapel: ["Matematika", "Fisika", "Kimia", "Biologi", "Bahasa Inggris", "Bahasa Indonesia"].map((nama) => ({ id: nama, nama })),
  ruang: ["Ruang 1", "Ruang 2", "Teras Cafe"].map((nama, i) => ({ id: "r" + (i + 1), nama })),
  lembaga: "Nura Education",
  hariIni: "2026-08-09",
};
export const ID_TRAINER = { "Mr. Bagas": "t1", "Mr. Arif": "t2", "Ms. Dewi": "t3", "Mr. Yusuf": "t4", "Ms.Sinta": "t5", "Ms.Lestari": "t6", "Ms.Nad": "t7" };
const tanggal = (w, hari) => new Date(Date.UTC(2026, 7, 10 + 7 * w + HARI.indexOf(hari))).toISOString().slice(0, 10);
/** Ke-36 pertemuannya; semuanya pukul 19.00, kolom 16.00 kosong. */
export const SESI = KELAS.flatMap((kelas) => ISI[kelas].flatMap((p, w) => [0, 2, 4].map((i) => ({ kelas, w, hari: p[i], tanggal: tanggal(w, p[i]), trainer: p[i + 1] }))));
/** Isi satu sel: trainer kelas k pada pekan w (0/1), hari, dan jam j (0 = 16.00, 1 = 19.00). */
export const isi = (k, w, hari, j = 1) => (j && SESI.find((s) => s.kelas === k && s.w === w && s.hari === hari)?.trainer) || "";
export const kunci = (kelas, tgl, mulai, selesai, trainerId) => [kelas, tgl, mulai, selesai, trainerId].join(" | ");
export const SEMUA = SESI.map((s) => kunci(s.kelas, s.tanggal, "19:00", "20:30", ID_TRAINER[s.trainer])).sort();

/** Kepala kolom: pekan dan jam di satu sel seperti cetakan aSc, atau di dua baris. */
export const satuSel = [["", ...PEKAN.flatMap((p) => JAM.map((j) => p + "\n" + j))]];
export const duaBaris = [["", PEKAN[0], PEKAN[0], PEKAN[1], PEKAN[1]], ["", ...JAM, ...JAM]];
export const kisi = (k, kepala) => [...kepala, ...HARI.map((h) => [h, isi(k, 0, h, 0), isi(k, 0, h), isi(k, 1, h, 0), isi(k, 1, h)])];
/** Satu tabel untuk semua kelas seperti contoh Excel dari LMS: baris = tanggal dan jam, kolom = kelas. */
export const tabel = (tulis = (t) => t.split("-").reverse().join("/")) => [
  ["Hari", "Tanggal", "Waktu", ...KELAS],
  ...[...new Set(SESI.map((s) => s.tanggal))].sort().map((t) => [SESI.find((s) => s.tanggal === t).hari, tulis(t), "19.00 - 20.30", ...KELAS.map((k) => SESI.find((s) => s.kelas === k && s.tanggal === t)?.trainer || "")]),
];
export const KAKI = ["Menghasilkan jadwal:8/9/2026", "", "", "", "aSc Timetables"];
/** Satu lembar per kelas, seperti halaman-halaman cetakannya. */
export const lembarPerKelas = () => KELAS.map((k) => ({ nama: k, baris: [[k], ["NURA EDUCATION"], ...kisi(k, satuSel), KAKI] }));

/** .xls yang isinya halaman HTML, seperti hasil ekspor jadwal daring: judul di luar tabel, sel gabungan, warna di sel tersendiri. */
export const xlsHtml = () =>
  '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><style>td{border:1px solid}</style></head><body>' +
  KELAS.map(
    (k) =>
      `<div style="font-size:30px">${k}</div><div>NURA EDUCATION</div><table border=1><tr><td rowspan=2>&nbsp;</td>${PEKAN.map((p) => `<td colspan=2>${p}</td>`).join("")}</tr><tr>${PEKAN.map(() => JAM.map((j) => `<td>${j}</td>`).join("")).join("")}</tr>` +
      HARI.map((h) => `<tr><td>${h}</td>${[0, 1].map((w) => `<td>&nbsp;</td><td>${isi(k, w, h) ? `<div style="background:#c8f">&nbsp;</div><div>${isi(k, w, h)}</div>` : "&nbsp;"}</td>`).join("")}</tr>`).join("") +
      "</table><div>Menghasilkan jadwal:8/9/2026</div><div>aSc Timetables</div>",
  ).join("") +
  "</body></html>";
/** .xls berformat XML Spreadsheet 2003. */
export const xlsXml = () => {
  const sel = (t, atribut = "") => `<Cell${atribut}><Data ss:Type="String">${t.replace("\n", "&#10;")}</Data></Cell>`;
  return (
    '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    KELAS.map(
      (k) =>
        `<Worksheet ss:Name="${k}"><Table><Row>${sel(k, ' ss:MergeAcross="4"')}</Row><Row>${sel(PEKAN[0], ' ss:Index="2" ss:MergeAcross="1"')}${sel(PEKAN[1], ' ss:MergeAcross="1"')}</Row><Row>${sel(JAM[0], ' ss:Index="2"')}${sel(JAM[1])}${sel(JAM[0])}${sel(JAM[1])}</Row>` +
        HARI.map((h) => `<Row>${sel(h)}${[0, 1].map((w) => (isi(k, w, h) ? sel(isi(k, w, h), ` ss:Index="${3 + 2 * w}"`) : "")).join("")}</Row>`).join("") +
        "</Table></Worksheet>",
    ).join("") +
    "</Workbook>"
  );
};
/** Daftar biasa bertitik koma, seperti CSV simpanan Excel berbahasa Indonesia. */
export const csv = () => "Kelas;Hari/Tanggal;Jam;Trainer\r\n" + SESI.map((s) => `${s.kelas};${s.hari}, ${s.tanggal.split("-").reverse().join("/")};19.00 - 20.30;${s.trainer}\r\n`).join("");
