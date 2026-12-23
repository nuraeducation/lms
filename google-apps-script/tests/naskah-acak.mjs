/**
 * Pembuat naskah soal acak (benih tetap) untuk menguji pembaca soal: isinya sama, cara menulisnya berganti-ganti — gaya nomor dan huruf,
 * susunan pilihan, letak kunci, pembahasan, judul bagian/petunjuk/label/tanpa keterangan, gaya Markdown — sehingga bentuk soal harus dikenali
 * dari petunjuk yang ada saja. Semua isinya tulisan sendiri.
 */
const PG = [
  ["Ibu kota Jepang adalah ....", ["Kyoto", "Tokyo", "Osaka", "Nagoya"], 1],
  ["Satuan gaya dalam SI adalah ....", ["joule", "watt", "newton", "pascal"], 2],
  ["Organ yang memompa darah ke seluruh tubuh adalah ....", ["jantung", "hati", "ginjal", "paru-paru"], 0],
  ["Manakah pernyataan yang benar tentang paus?", ["Paus bernapas dengan insang.", "Paus bertelur di darat.", "Paus menyusui anaknya.", "Paus termasuk ikan."], 2],
  ["Hasil dari 12 × 12 adalah ....", ["124", "134", "142", "144"], 3],
  // Pernyataan bernomor lalu pilihan berisi nomornya.
  [["Perhatikan pernyataan berikut!", "(1) Paus termasuk mamalia", "(2) Hiu bernapas dengan paru-paru", "(3) Kelelawar dapat terbang", "Pernyataan yang benar ditunjukkan oleh nomor ...."], ["(1) dan (2)", "(1) dan (3)", "(2) dan (3)", "(1), (2), dan (3)"], 1],
  [["Perhatikan daftar hewan berikut!", "1) Paus", "2) Hiu", "3) Kelelawar", "Hewan yang termasuk mamalia adalah nomor ...."], ["1 dan 2", "1 dan 3", "2 dan 3", "1, 2, dan 3"], 1],
];
const PGK = [
  ["Manakah hewan berikut yang termasuk mamalia?", ["Paus", "Hiu", "Kelelawar", "Ayam"], [0, 2]],
  ["Bilangan berikut yang habis dibagi 3 adalah ....", ["10", "12", "14", "15"], [1, 3]],
  ["Negara yang termasuk anggota ASEAN adalah ....", ["Laos", "Peru", "Vietnam", "Brunei Darussalam"], [0, 2, 3]],
];
const BS = [
  ["Perhatikan pernyataan tentang hewan berikut.", [["Paus termasuk mamalia.", true], ["Hiu bernapas dengan paru-paru.", false], ["Kelelawar dapat terbang.", true]]],
  ["Sebuah persegi memiliki sisi 5 cm.", [["Kelilingnya 20 cm.", true], ["Luasnya 10 cm².", false]]],
  ["", [["Matahari terbit dari timur.", true], ["Bumi mengelilingi bulan.", false], ["Air membeku pada 0 °C.", true], ["Satu jam sama dengan 100 menit.", false]]],
];
const ISIAN = [
  ["Ibu kota Prancis adalah ....", "Paris"],
  ["Hasil dari 15 × 4 adalah ....", "60"],
  ["Lambang unsur besi adalah ....", "Fe"],
  ["Benua yang paling luas adalah ....", "Asia"],
  [["Perhatikan data berikut: 4, 6, 7, 8, 5.", "Rata-rata data tersebut adalah ...."], "6"],
];
const ESAI = [
  ["Jelaskan proses terjadinya hujan!", "Air laut menguap, mengembun menjadi awan, lalu turun kembali ke bumi sebagai hujan"],
  ["Uraikan perbedaan sel hewan dan sel tumbuhan!", "Sel tumbuhan memiliki dinding sel dan kloroplas, sedangkan sel hewan tidak memilikinya"],
  ["Mengapa paus digolongkan sebagai mamalia?", "Karena paus bernapas dengan paru-paru, melahirkan, dan menyusui anaknya"],
];
const PASANGAN = [["Benar", "Salah"], ["Benar", "Salah"], ["Ya", "Tidak"], ["Sesuai", "Tidak sesuai"]];
const JUDUL = { PG: "PILIHAN GANDA", PGK: "PILIHAN GANDA KOMPLEKS", BS: "BENAR ATAU SALAH", ISIAN: "ISIAN SINGKAT", ESAI: "URAIAN" };
const PETUNJUK = {
  PG: "Pilihlah salah satu jawaban yang paling tepat!",
  PGK: "Pilihlah semua jawaban yang benar! Jawaban benar lebih dari satu.",
  BS: "Tentukan benar atau salah setiap pernyataan berikut!",
  ISIAN: "Isilah titik-titik di bawah ini dengan jawaban yang tepat!",
  ESAI: "Jawablah pertanyaan berikut dengan jelas!",
};
const LABEL = { PG: "[PG]", PGK: "[PG Kompleks]", BS: "[Benar/Salah]", ISIAN: "[Isian Singkat]", ESAI: "[Uraian]" };
const BAHAS = ["Lihat kembali catatan pertemuan ketiga.", "Konsep ini sudah dibahas di kelas."];
const HURUF = "ABCDEFGH";

/** Bilangan acak berbenih (xorshift): naskah yang sama untuk benih yang sama. */
function pengacak(benih) {
  let s = (benih * 2654435761) >>> 0 || 1;
  const acak = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return { pilih: (a) => a[Math.floor(acak() * a.length)], bila: (p) => acak() < p, antara: (a, b) => a + Math.floor(acak() * (b - a + 1)) };
}

/** → {teks, gaya, harap: [{tipe, kunci, opsi, label, tanya: [baris], bahas}]} */
export function naskahAcak(benih) {
  const { pilih, bila, antara } = pengacak(benih);
  const g = {
    nomor: pilih(["1.", "1)", "(1)", "Soal 1."]),
    opsi: pilih(["A.", "a.", "A)", "(A)"]),
    susun: pilih(["baris", "baris", "tab", "spasi", "dua"]),
    tata: pilih(["bagian", "petunjuk", "label", "campur"]), // keterangan bentuk soal: judul bagian, petunjuk, label tiap soal, atau tidak ada
    kunci: pilih(["bawah", "bawah", "daftar", "sebaris", "bintang", "tanpa"]),
    labelKunci: pilih(["Kunci: ", "Kunci Jawaban: ", "Jawaban: ", "Jawab: "]),
    bahas: bila(0.4),
    kunciEsai: bila(0.5),
    pernyataan: pilih(["-", "•", "a.", "(1)"]),
    petunjukSendiri: bila(0.4), // "Tentukan benar atau salah …" / "Pilihlah semua …" di barisnya sendiri
    markdown: bila(0.25), // seperti salinan ChatGPT/Gemini
    kosong: bila(0.5),
  };
  if (g.pernyataan === g.nomor) g.pernyataan = "-";
  if (g.markdown) Object.assign(g, { susun: "baris", nomor: pilih(["1.", "Soal 1."]), kosong: true, pernyataan: pilih(["-", "a."]) });
  const tebal = (t) => (g.markdown ? "**" + t + "**" : t);
  const baris = bila(0.5) ? [(g.markdown ? "# " : "") + "ULANGAN AKHIR SEMESTER", "Mata Pelajaran: IPA", ""] : [];
  const harap = [];
  const daftar = [];
  const huruf = (i) => g.opsi.replace(/[Aa]/, (x) => (x === "a" ? HURUF[i].toLowerCase() : HURUF[i]));
  const tulisOpsi = (opsi, benar) => {
    const o = opsi.map((x, i) => (g.kunci !== "bintang" || !benar.includes(i) ? (g.markdown ? "- " : "") + huruf(i) + " " + x : g.markdown ? "**" + huruf(i) + " " + x + "**" : "*" + huruf(i) + " " + x));
    if (g.susun === "baris") baris.push(...o);
    else if (g.susun === "dua") for (let i = 0; i < o.length; i += 2) baris.push(o.slice(i, i + 2).join("\t"));
    else baris.push(o.join(g.susun === "tab" ? "\t" : "   "));
  };
  const catat = (soal, teksKunci) => {
    const n = harap.push({ label: null, bahas: "", ...soal });
    const hasil = harap[n - 1];
    const bertanda = g.kunci === "bintang" && /^PG/.test(soal.tipe);
    if (soal.tipe === "ESAI" && (!g.kunciEsai || g.kunci === "tanpa")) teksKunci = null;
    else if (soal.tipe === "ESAI") hasil.bahas = "Kunci jawaban: " + teksKunci;
    if (g.kunci === "tanpa") hasil.kunci = { PG: null, ESAI: null, BS: soal.opsi.map(() => null) }[soal.tipe] ?? (/PGK|ISIAN/.test(soal.tipe) ? [] : null);
    else if (teksKunci !== null && !bertanda) {
      if (g.kunci === "daftar" || g.kunci === "sebaris") daftar.push([n, teksKunci]);
      else baris.push(tebal(g.labelKunci.trim()) + " " + teksKunci);
    }
    if (g.bahas && g.kunci === "bawah" && soal.tipe !== "ESAI") {
      hasil.bahas = pilih(BAHAS);
      baris.push(tebal("Pembahasan:") + " " + hasil.bahas);
    }
    if (g.kosong) baris.push("");
  };
  /** Kalimat soal: nomor (dan label) di depan baris pertamanya; petunjuk menyambung kalimat itu atau di baris sendiri. */
  const tulisTanya = (tipe, q, petunjuk) => {
    const isi = [].concat(q).filter(Boolean);
    if (petunjuk && (g.petunjukSendiri || isi.length > 1 || !isi.length)) isi.push(petunjuk);
    else if (petunjuk) isi[0] += " " + petunjuk;
    baris.push(tebal(g.nomor.replace("1", harap.length + 1)) + " " + (g.tata === "label" ? LABEL[tipe] + " " : "") + isi[0], ...isi.slice(1));
    return isi;
  };
  const tulis = (tipe, diterangkan) => {
    if (tipe === "PG") {
      const [q, opsi, benar] = pilih(PG);
      const tanya = tulisTanya(tipe, g.nomor === "(1)" && Array.isArray(q) ? q[q.length - 1] : g.nomor === "1)" && /^1\)/.test(q[1]) ? q[q.length - 1] : q);
      tulisOpsi(opsi, [benar]);
      catat({ tipe, kunci: benar, opsi, tanya }, HURUF[benar]);
    } else if (tipe === "PGK") {
      const [q, opsi, benar] = pilih(PGK);
      // Tanpa keterangan bagian/label, permintaan "lebih dari satu" ada di kalimat soalnya.
      const tanya = tulisTanya(tipe, q, diterangkan && bila(0.6) ? "" : pilih(["Pilihlah semua jawaban yang benar!", "(Jawaban benar lebih dari satu)"]));
      tulisOpsi(opsi, benar);
      catat({ tipe, kunci: benar, opsi, tanya }, benar.map((i) => HURUF[i]).join(pilih([", ", " dan ", "; "])));
    } else if (tipe === "BS") {
      const [q, isi] = pilih(BS);
      const label = pilih(PASANGAN);
      const tanya = tulisTanya(tipe, q, `Tentukan ${label[0]} atau ${label[1]} untuk setiap pernyataan berikut!`);
      const slot = bila(0.4) ? ` (${label.join("/")})` : "";
      isi.forEach(([x], i) => baris.push(g.pernyataan.replace("a", "abcd"[i]).replace("1", i + 1) + " " + x + slot));
      catat({ tipe, kunci: isi.map((x) => x[1]), opsi: isi.map((x) => x[0]), label: label[0] === "Benar" ? null : label, tanya }, isi.map((x) => label[x[1] ? 0 : 1]).join(", "));
    } else {
      const [q, a] = pilih(tipe === "ISIAN" ? ISIAN : ESAI);
      const tanya = tulisTanya(tipe, q);
      catat({ tipe, kunci: tipe === "ISIAN" ? [a] : null, opsi: [], tanya }, a);
    }
  };
  const jenis = ["PG", "PGK", "BS", "ISIAN", "ESAI"].map((x) => [x, antara(0, 999)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  if (g.tata === "bagian" || g.tata === "petunjuk") {
    jenis.slice(0, antara(2, 5)).forEach((tipe, i) => {
      baris.push((g.markdown ? "## " : "") + HURUF[i] + ". " + (g.tata === "bagian" ? JUDUL[tipe] : PETUNJUK[tipe]));
      for (let n = antara(1, 3); n > 0; n--) tulis(tipe, true);
    });
  } else for (let n = antara(4, 8); n > 0; n--) tulis(pilih(jenis), g.tata === "label");
  if (daftar.length) {
    baris.push("", tebal("KUNCI JAWABAN"));
    if (g.kunci === "daftar") daftar.forEach(([n, x]) => baris.push(n + ". " + x));
    else for (let i = 0; i < daftar.length; i += 4) baris.push(daftar.slice(i, i + 4).map(([n, x]) => n + ". " + x).join("   "));
  }
  return { teks: baris.join("\n"), gaya: g, harap };
}

/** Tiruan hasil OCR/salinan PDF: kalimat terlipat, tab dan spasi lebar menyusut, titik-titik menjadi elipsis. */
export function terlipat(teks, lebar) {
  const keluar = [];
  teks.split("\n").forEach((L) => {
    L = L.replace(/\s+/g, " ").replace(/\.{4}/g, "…").trim();
    while (L.length > lebar) {
      const p = L.lastIndexOf(" ", lebar);
      keluar.push(L.slice(0, p));
      L = L.slice(p + 1);
    }
    keluar.push(L);
  });
  return keluar.join("\n");
}

/** Satu soal hasil baca dalam bentuk yang dapat dibandingkan dengan `harap`. */
export function ringkasSoal(q) {
  const rapi = (t) => [].concat(t).join(" ").replace(/…/g, "....").replace(/\s+/g, " ").trim();
  return {
    tipe: q.tipe,
    tanya: rapi(q.tanya || q.pertanyaan),
    opsi: q.opsi.map(rapi),
    kunci: q.tipe === "ESAI" ? null : q.tipe === "PG" || q.tanya ? q.kunci : q.kunciJamak,
    label: q.label || q.labelBs || null,
    bahas: rapi(q.bahas ?? q.pembahasan),
  };
}
