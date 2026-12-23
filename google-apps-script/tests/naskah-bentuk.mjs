/**
 * Naskah uji pembaca soal: cara menulis pilihan ganda (PG), pilihan ganda kompleks (PGK), Benar/Salah (BS), isian singkat (ISIAN), dan esai
 * yang lazim di sekolah, bimbel, TKA, AKM, UTBK-SNBT, dan seleksi kedinasan. Semua isinya tulisan sendiri.
 *   NASKAH: {nama, teks, harap: [bentuk tiap soal], kunci?: [kunci/kunciJamak tiap soal; undefined = tidak diperiksa],
 *            tanya?, jumlahOpsi?, bahas?, label?: per soal, bagian?: nama bagian}
 *   TABEL:  {nama, isi: ["paragraf" | {tabel: [[sel, …], …]}], harap: [[bentuk, jumlah pilihan/pernyataan, kunci, label?], …]}
 */
export const NASKAH = [];
export const TABEL = [];
const k = (nama, teks, harap, kunci, lain) => NASKAH.push({ nama, teks: teks.replace(/^\n/, ""), harap: harap.split(/\s+/), kunci, ...lain });
const t = (nama, isi, harap) => TABEL.push({ nama, isi, harap });
const T = (...rows) => ({ tabel: rows });

k("bagian berhuruf + petunjuk, kunci di akhir per bagian", `
ASESMEN SUMATIF AKHIR SEMESTER
Mata Pelajaran: IPA
A. PILIHAN GANDA
Pilihlah salah satu jawaban yang paling tepat!
1. Planet terdekat dari Matahari adalah ....
A. Venus
B. Merkurius
C. Bumi
D. Mars
2. Satuan gaya adalah ....
A. joule
B. watt
C. newton
D. pascal
B. PILIHAN GANDA KOMPLEKS
Pilihlah lebih dari satu jawaban yang benar!
3. Yang termasuk hewan mamalia adalah ....
A. paus
B. hiu
C. kelelawar
D. pinguin
E. lumba-lumba
4. Contoh energi terbarukan adalah ....
A. batu bara
B. angin
C. matahari
D. minyak bumi
C. BENAR SALAH
Berilah tanda (B) jika pernyataan benar dan (S) jika salah!
5. Air mendidih pada suhu 100 °C pada tekanan 1 atm.
6. Bulan menghasilkan cahayanya sendiri.
D. ISIAN SINGKAT
Isilah titik-titik berikut dengan jawaban yang tepat!
7. Alat untuk mengukur suhu disebut ....
8. Ibu kota Provinsi Jawa Barat adalah ....
E. URAIAN
Jawablah pertanyaan berikut dengan jelas!
9. Jelaskan proses terjadinya hujan!
KUNCI JAWABAN
A. Pilihan Ganda
1. B
2. C
B. Pilihan Ganda Kompleks
3. A, C, E
4. B, C
C. Benar Salah
5. B
6. S
D. Isian Singkat
7. termometer
8. Bandung
E. Uraian
9. Air laut menguap, membentuk awan, lalu turun sebagai hujan karena kondensasi.`,
  "PG PG PGK PGK BS BS ISIAN ISIAN ESAI", [1, 2, [0, 2, 4], [1, 2], [true], [false], ["termometer"], ["Bandung"], undefined]);

k("bagian romawi, tanpa kunci sama sekali", `
I. Pilihan Ganda
1. Ibu kota Jepang adalah ....
a. Tokyo
b. Kyoto
c. Osaka
d. Nagoya
II. Pilihan Ganda Kompleks
2. Bilangan prima di bawah ini adalah ....
a. 2
b. 4
c. 5
d. 9
III. Benar - Salah
3. Matahari terbit dari timur.
4. Paus adalah ikan.
IV. Isian Singkat
5. Hasil dari 25 × 4 adalah ....
6. Presiden pertama Indonesia adalah ....
V. Uraian
7. Jelaskan yang dimaksud dengan fotosintesis!`,
  "PG PGK BS BS ISIAN ISIAN ESAI");

k("judul bagian tanpa huruf, kapital", `
PILIHAN GANDA
1. 2 + 2 = ....
A. 3
B. 4
C. 5
D. 6
PILIHAN GANDA KOMPLEKS
2. Yang termasuk bilangan genap adalah ....
A. 3
B. 4
C. 6
D. 7
BENAR/SALAH
3. 7 adalah bilangan prima.
ISIAN SINGKAT
4. 12 × 12 = ....
URAIAN
5. Tentukan himpunan penyelesaian dari x² − 5x + 6 = 0!`,
  "PG PGK BS ISIAN ESAI");

k("judul bagian dengan jumlah & nomor soal", `
A. Pilihan Ganda (Nomor 1 – 2)
1. Lambang unsur besi adalah ....
A. Be
B. Fe
C. B
D. F
2. Lambang unsur emas adalah ....
A. Ag
B. Au
C. Al
D. Ar
B. Soal Pilihan Ganda Kompleks (Nomor 3 – 3)
3. Yang termasuk gas mulia adalah ....
A. He
B. H
C. Ne
D. N
C. Soal Benar – Salah (Nomor 4)
4. NaCl adalah garam dapur.
D. Soal Isian Singkat (Nomor 5)
5. Rumus kimia air adalah ....`,
  "PG PG PGK BS ISIAN");

k("bentuk TKA: MCMA & kategori dalam teks soal, tanpa judul bagian", `
1. Perhatikan pernyataan berikut!
Manakah pernyataan yang sesuai dengan teks?
Pilihlah semua jawaban yang benar! Jawaban benar lebih dari satu.
A. Harga beras naik pada bulan Mei.
B. Produksi gabah menurun.
C. Impor beras dihentikan.
D. Petani beralih menanam jagung.
2. Sebuah toko memberi diskon 20%.
Berapa harga setelah diskon jika harga awal Rp50.000,00?
A. Rp30.000,00
B. Rp35.000,00
C. Rp40.000,00
D. Rp45.000,00
3. Pilih jawaban yang benar! Jawaban benar lebih dari satu.
Faktor dari 12 adalah ....
A. 3
B. 5
C. 6
D. 8
E. 12`,
  "PGK PG PGK");

k("PGK dari kalimat 'pilihlah dua/tiga'", `
1. Pilihlah dua jawaban yang tepat!
Ciri-ciri makhluk hidup adalah ....
A. bernapas
B. berkarat
C. tumbuh
D. mencair
2. Manakah tiga negara yang termasuk ASEAN?
A. Malaysia
B. India
C. Thailand
D. Vietnam
E. Jepang
3. Which TWO of the following are fruits?
A. apple
B. carrot
C. mango
D. potato
4. (Jawaban lebih dari satu) Warna bendera Indonesia adalah ....
A. merah
B. biru
C. putih
D. hijau
5. Pilih satu jawaban yang benar! 3 + 4 = ....
A. 6
B. 7
C. 8
D. 9`,
  "PGK PGK PGK PGK PG");

k("PGK dengan kotak centang", `
1. Manakah pernyataan yang benar tentang sel hewan? Berilah tanda centang (√) pada jawaban yang benar!
☐ Memiliki dinding sel
☐ Memiliki membran sel
☐ Memiliki sentriol
☐ Memiliki kloroplas
2. Yang termasuk planet dalam adalah ....
□ Merkurius
□ Venus
□ Jupiter
□ Saturnus
3. Centanglah semua bilangan kelipatan 3.
[ ] 6
[ ] 8
[ ] 9
[ ] 10
4. Ibu kota Prancis adalah ....
○ Paris
○ London
○ Roma
○ Berlin`,
  "PGK PGK PGK PG");

k("PGK kotak centang dengan kunci tercentang", `
1. Manakah hewan bertulang belakang?
☑ Ikan
☐ Cacing
☑ Katak
☐ Ubur-ubur
2. Bilangan genap:
[x] 2
[ ] 3
[v] 4
[ ] 5
3. Pilih yang termasuk buah.
[√] Mangga
[ ] Bayam
[√] Pisang`,
  "PGK PGK PGK", [[0, 2], [0, 2], [0, 2]]);

k("PGK dikenali dari kunci banyak dalam bermacam tulisan", `
1. Soal pertama ....
A. a1
B. b1
C. c1
D. d1
2. Soal kedua ....
A. a2
B. b2
C. c2
D. d2
3. Soal ketiga ....
A. a3
B. b3
C. c3
D. d3
4. Soal keempat ....
A. a4
B. b4
C. c4
D. d4
5. Soal kelima ....
A. a5
B. b5
C. c5
D. d5
6. Soal keenam ....
A. a6
B. b6
C. c6
D. d6
KUNCI JAWABAN
1. A, C
2. B dan D
3. ACD
4. A-B-D
5. (A), (C)
6. B`,
  "PGK PGK PGK PGK PGK PG", [[0, 2], [1, 3], [0, 2, 3], [0, 1, 3], [0, 2], 1]);

k("kunci banyak ditulis menyamping", `
1. Soal pertama ....
A. a1
B. b1
C. c1
D. d1
2. Soal kedua ....
A. a2
B. b2
C. c2
D. d2
3. Soal ketiga ....
A. a3
B. b3
C. c3
D. d3
4. Soal keempat ....
A. a4
B. b4
C. c4
D. d4
Kunci: 1. ACD  2. B  3. BD  4. A`,
  "PGK PG PGK PG", [[0, 2, 3], 1, [1, 3], 0]);

k("label bentuk soal pada tiap soal", `
1. [Pilihan Ganda] 5 + 5 = ....
A. 10
B. 11
C. 12
2. [Pilihan Ganda Kompleks] Bilangan ganjil adalah ....
A. 1
B. 2
C. 3
3. [Benar/Salah] Jakarta terletak di Pulau Jawa.
4. [Isian Singkat] Lawan kata "tinggi" adalah ....
5. [Uraian] Jelaskan pengertian demokrasi!`,
  "PG PGK BS ISIAN ESAI");

k("label bentuk soal di baris sendiri", `
1. Bentuk soal: Pilihan ganda kompleks
Yang termasuk alat musik petik adalah ....
A. gitar
B. suling
C. kecapi
2. Bentuk Soal: Isian singkat
Ibu kota Bali adalah ....
3. Jenis Soal: Benar-Salah
Gunung tertinggi di Jawa adalah Semeru.
4. Tipe Soal: PG
Lambang sila pertama adalah ....
A. bintang
B. rantai
C. pohon beringin`,
  "PGK ISIAN BS PG");

k("judul 'Soal 1 (Pilihan Ganda Kompleks)'", `
Soal 1 (Pilihan Ganda)
Hasil 6 × 7 adalah ....
A. 42
B. 44
C. 46
D. 48
Soal 2 (Pilihan Ganda Kompleks)
Kelipatan 4 adalah ....
A. 8
B. 10
C. 12
D. 14
Soal 3 (Benar/Salah)
Air membeku pada 0 °C.
Soal 4 (Isian Singkat)
Akar kuadrat dari 81 adalah ....
Soal 5 – Uraian
Jelaskan hukum Newton pertama!`,
  "PG PGK BS ISIAN ESAI");

k("BS: pernyataan berhuruf dalam satu soal, kunci bermacam gaya", `
1. Tentukan benar atau salah setiap pernyataan berikut!
a. Air mengalir dari tempat tinggi ke rendah.
b. Besi mengapung di air.
c. Kayu dapat terbakar.
2. Berilah tanda B jika benar atau S jika salah pada pernyataan berikut!
A. Segitiga memiliki tiga sisi.
B. Persegi memiliki lima sudut.
C. Lingkaran tidak memiliki sudut.
3. Tentukan Benar atau Salah untuk setiap pernyataan berikut!
(1) 2 adalah bilangan prima.
(2) 9 adalah bilangan prima.
(3) 1 adalah bilangan prima.
4. Tentukan apakah pernyataan berikut benar atau salah.
- Jakarta ada di Pulau Jawa.
- Bali ada di Pulau Sumatra.
KUNCI JAWABAN
1. B, S, B
2. A. Benar, B. Salah, C. Benar
3. B-S-S
4. Benar, Salah`,
  "BS BS BS BS", [[true, false, true], [true, false, true], [true, false, false], [true, false]]);

k("BS: (B/S) di akhir, di depan, dan garis isian", `
1. Ir. Soekarno adalah presiden pertama RI. (B/S)
2. (B/S) Indonesia merdeka tahun 1945.
3. B – S  Candi Borobudur terletak di Bali.
4. (Benar/Salah) Danau Toba ada di Sumatra Utara.
5. Laut lebih asin daripada danau. (Benar / Salah)
6. Ikan bernapas dengan insang. B / S`,
  "BS BS BS BS BS BS");

k("BS: pilihan A. Benar B. Salah", `
1. Fotosintesis menghasilkan oksigen.
A. Benar
B. Salah
2. Jamur termasuk tumbuhan.
A. Benar
B. Salah
3. The sun rises in the west.
A. True
B. False
KUNCI JAWABAN
1. A
2. B
3. B`,
  "BS BS BS", [[true], [false], [false]]);

k("BS: bagian dengan garis isian di depan pernyataan", `
C. Tulislah B jika pernyataan benar dan S jika pernyataan salah!
1. (.....) Bumi berbentuk bulat.
2. (.....) Matahari mengelilingi Bumi.
3. ........ Bulan adalah satelit Bumi.
4. ( ) Mars disebut planet merah.`,
  "BS BS BS BS");

k("ISIAN: titik-titik/garis tanpa kunci, tanpa judul bagian", `
1. Ibu kota Indonesia adalah ....
2. Hasil dari 15 + 27 = ____
3. Gunung tertinggi di Indonesia adalah …
4. Proklamasi kemerdekaan dibacakan pada tanggal ............ di Jakarta.
5. Jelaskan alasan terjadinya siang dan malam!
6. Mengapa besi dapat berkarat?`,
  "ISIAN ISIAN ISIAN ISIAN ESAI ESAI");

k("ISIAN: baris Jawaban kosong", `
1. Berapakah hasil dari 125 : 5?
Jawaban: ..............
2. Siapakah penemu lampu pijar?
Jawab : ____________
3. Tentukan nilai x dari 2x + 4 = 10.
Jawaban: [          ]
4. Tuliskan jawabanmu dalam bentuk angka! Luas persegi dengan sisi 9 cm adalah … cm².`,
  "ISIAN ISIAN ISIAN ISIAN", [[], [], [], []]);

k("ISIAN: bagian isian dengan kunci panjang & tentukan", `
B. ISIAN SINGKAT
1. Tentukan hasil dari 3² + 4²!
2. Sebutkan nama ibu kota Australia!
3. Kepanjangan dari PBB adalah ....
4. Hitunglah 15% dari 200!
KUNCI JAWABAN
1. 25
2. Canberra
3. Perserikatan Bangsa-Bangsa
4. 30`,
  "ISIAN ISIAN ISIAN ISIAN", [["25"], ["Canberra"], ["Perserikatan Bangsa-Bangsa"], ["30"]]);

k("ISIAN: kunci banyak kata tetap isian di bagian isian", `
D. Isian Singkat
1. Organisasi yang didirikan pada 20 Mei 1908 adalah ....
Jawaban: Budi Utomo
2. Isi sila kelima Pancasila adalah ....
Jawaban: Keadilan sosial bagi seluruh rakyat Indonesia`,
  "ISIAN ISIAN", [["Budi Utomo"], ["Keadilan sosial bagi seluruh rakyat Indonesia"]]);

k("rentang nomor dalam petunjuk", `
Untuk soal nomor 1 – 2, pilihlah satu jawaban yang benar!
1. 3 × 3 = ....
A. 6
B. 9
C. 12
2. 4 × 4 = ....
A. 8
B. 12
C. 16
Untuk soal nomor 3 – 4, pilihlah lebih dari satu jawaban yang benar!
3. Bilangan genap adalah ....
A. 2
B. 3
C. 4
4. Bilangan ganjil adalah ....
A. 1
B. 2
C. 5
Soal nomor 5 – 6 isilah dengan jawaban singkat!
5. 10 : 2 = ....
6. 9 − 5 = ....`,
  "PG PG PGK PGK ISIAN ISIAN");

k("campuran tanpa judul: struktur menentukan", `
1. Warna daun umumnya ....
A. hijau
B. merah
C. biru
D. hitam
2. Lengkapi kalimat berikut. Hewan pemakan tumbuhan disebut ....
Kunci: herbivora
3. Pilih semua yang benar.
A. 1 + 1 = 2 *
B. 2 + 2 = 5
C. 3 + 3 = 6 *
4. Tentukan benar atau salah.
- 2 + 2 = 4 [B]
- 3 × 3 = 6 [S]
5. Uraikan proses pencernaan makanan pada manusia!`,
  "PG ISIAN PGK BS ESAI", [undefined, ["herbivora"], [0, 2], [true, false], undefined]);

k("PG biasa yang menyebut 'benar'/'salah' jangan menjadi BS/PGK", `
1. Pernyataan yang benar tentang sel adalah ....
A. sel tidak bernapas
B. sel adalah unit terkecil kehidupan
C. sel selalu berwarna
D. sel hanya ada pada hewan
2. Pernyataan berikut yang salah adalah ....
A. air adalah zat cair
B. es adalah zat padat
C. uap adalah gas
D. besi adalah gas
3. Perhatikan pernyataan berikut!
(1) Bernapas dengan insang
(2) Berkembang biak dengan bertelur
(3) Berdarah dingin
Pernyataan yang benar tentang ikan adalah ....
A. (1) dan (2)
B. (1) dan (3)
C. (2) dan (3)
D. (1), (2), dan (3)
4. Manakah dari pernyataan berikut yang benar?
A. Semua mamalia bertelur.
B. Paus adalah mamalia.
C. Ular berdarah panas.
D. Ayam melahirkan.
KUNCI JAWABAN
1. B 2. D 3. D 4. B`,
  "PG PG PG PG", [1, 3, 3, 1]);

k("ESAI jangan menjadi isian", `
URAIAN
1. Jelaskan perbedaan antara mitosis dan meiosis!
2. Perhatikan kalimat berikut: "Budi pergi ke ...." Lengkapi kalimat tersebut dan jelaskan alasanmu!
3. Hitung luas permukaan kubus dengan rusuk 5 cm! Tuliskan langkah-langkahnya.
KUNCI JAWABAN
1. Mitosis menghasilkan 2 sel anak yang identik, sedangkan meiosis menghasilkan 4 sel anak.
2. sekolah
3. 150 cm²`,
  "ESAI ESAI ESAI");

k("kunci BS serangkai di bagian BS satu pernyataan per nomor", `
B. BENAR – SALAH
1. Pernyataan satu tentang air laut.
2. Pernyataan dua tentang air tawar.
3. Pernyataan tiga tentang air payau.
KUNCI JAWABAN
1. Benar
2. Salah
3. Benar`,
  "BS BS BS", [[true], [false], [true]]);

k("nomor berulang tiap bagian, kunci per bagian", `
I. PILIHAN GANDA
1. 1 + 1 = ....
A. 1
B. 2
C. 3
2. 2 + 1 = ....
A. 3
B. 4
C. 5
II. PILIHAN GANDA KOMPLEKS
1. Bilangan genap adalah ....
A. 2
B. 3
C. 4
2. Bilangan ganjil adalah ....
A. 3
B. 4
C. 5
III. BENAR ATAU SALAH
1. 5 > 3
2. 2 > 7
IV. ISIAN
1. 5 + 5 = ....
2. 6 + 6 = ....
KUNCI JAWABAN
I. PILIHAN GANDA
1. B
2. A
II. PILIHAN GANDA KOMPLEKS
1. A, C
2. A, C
III. BENAR ATAU SALAH
1. B
2. S
IV. ISIAN
1. 10
2. 12`,
  "PG PG PGK PGK BS BS ISIAN ISIAN", [1, 0, [0, 2], [0, 2], [true], [false], ["10"], ["12"]]);

k("Benar/Salah dengan ekor 'Pernyataan tersebut ....'", `
1. Fotosintesis menghasilkan oksigen. Pernyataan tersebut ....
A. Benar
B. Salah
2. Jamur termasuk tumbuhan.
Pernyataan di atas adalah ....
A. benar
B. salah
3. Apakah pernyataan berikut benar? "Semua bilangan prima ganjil."
A. Salah
B. Benar
Kunci: 1. A 2. B 3. A`, "BS BS BS", [[true], [false], [false]]);

k("tiap pernyataan diikuti baris kotak Benar/Salah", `
1. Tentukan benar atau salah!
a. Air mengalir ke tempat rendah.
[ ] Benar [ ] Salah
b. Besi mengapung di air.
[ ] Benar [ ] Salah
c. Kayu dapat terbakar.
[ ] Benar [ ] Salah
2. Perhatikan pernyataan berikut!
Air mendidih pada 100 °C.
☐ Benar
☐ Salah
Es lebih berat daripada air.
☐ Benar
☐ Salah
3. Paus adalah mamalia.
( ) Benar   ( ) Salah
4. Ayam adalah mamalia.  ☐ Benar  ☑ Salah`, "BS BS BS BS", [[null, null, null], [null, null], [null], [false]]);

k("cetakan Google Formulir", `
1. Ibu kota Jepang adalah *  10 poin
Tandai satu oval saja.
Tokyo
Kyoto
Osaka
2. Pilih bilangan genap *  10 poin
Centang semua yang sesuai.
2
3
4
3. Kapan Indonesia merdeka?
4. The color of blood is
Mark only one oval.
Red
Green
5. Which are fruits?
Check all that apply.
Apple
Carrot
Mango`, "PG PGK ESAI PG PGK");

k("PG kombinasi pernyataan di bagian PG kompleks", `
B. PILIHAN GANDA KOMPLEKS
1. Perhatikan pernyataan berikut!
(1) Besi
(2) Kayu
(3) Tembaga
(4) Plastik
Benda yang termasuk konduktor adalah ....
A. (1) dan (2)
B. (1) dan (3)
C. (2) dan (4)
D. (3) dan (4)
E. (1), (2), dan (3)
2. Yang termasuk konduktor adalah ....
A. besi
B. kayu
C. tembaga
D. plastik
KUNCI
1. B
2. A, C`, "PG PGK", [1, [0, 2]]);

k("esai dengan garis jawaban, isian dengan garis jawaban", `
1. Sebutkan ciri-ciri makhluk hidup!
................................................................
................................................................
................................................................
2. Hasil dari 5 × 5 adalah
................
3. Ibu kota Peru adalah ....
Jawab: ...................
4. Jelaskan proses daur air!
Jawab:
................................................................
................................................................`, "ESAI ISIAN ISIAN ESAI");

k("bagian esai dengan 'Jawablah … dengan singkat dan jelas'", `
I. Berilah tanda silang (X) pada huruf a, b, c, atau d di depan jawaban yang benar!
1. Hewan berkaki empat adalah ....
a. ayam
b. kucing
c. ular
d. ikan
2. Hewan bersayap adalah ....
a. kucing
b. sapi
c. ayam
d. kambing
II. Isilah titik-titik di bawah ini dengan jawaban yang tepat!
1. Kupu-kupu mengalami ....
2. Hewan pemakan daging disebut ....
III. Jawablah pertanyaan berikut dengan singkat dan jelas!
1. Apa yang dimaksud dengan herbivora?
2. Sebutkan tiga hewan melata!`, "PG PG ISIAN ISIAN ESAI ESAI");

k("petunjuk BS berupa kalimat, nomor berlanjut", `
A. Pilihlah jawaban yang benar!
1. 1 + 1 = ....
a. 1
b. 2
c. 3
B. Tulislah huruf B pada kolom yang tersedia jika pernyataan benar dan huruf S jika pernyataan salah!
2. Matahari adalah bintang. (......)
3. Bulan lebih besar daripada Bumi. (......)
C. Isilah titik-titik berikut ini!
4. Planet terbesar adalah ....
D. Jawablah pertanyaan-pertanyaan berikut!
5. Mengapa terjadi gerhana?`, "PG BS BS ISIAN ESAI");

k("TKA campuran dalam satu wacana", `
Teks berikut untuk soal nomor 1 – 3.
Terumbu karang adalah ekosistem laut yang kaya. Suhu laut yang meningkat menyebabkan pemutihan karang.
1. Gagasan utama teks tersebut adalah ....
A. suhu laut
B. ekosistem terumbu karang
C. nelayan
D. wisata bahari
2. Berdasarkan teks, tentukan Benar atau Salah untuk setiap pernyataan berikut!
A. Terumbu karang ada di laut.
B. Pemutihan karang karena suhu turun.
C. Ekosistem karang kaya.
3. Pernyataan mana saja yang sesuai dengan teks? Pilihlah semua jawaban yang benar!
A. Karang memutih karena suhu naik.
B. Karang hidup di gunung.
C. Karang adalah ekosistem.
Kunci Jawaban
1. B
2. Benar, Salah, Benar
3. A dan C`, "PG BS PGK", [1, [true, false, true], [0, 2]]);

k("SNBT isian & PG", `
1. Diketahui f(x) = 2x + 3. Nilai f(5) adalah ….
(A) 10
(B) 11
(C) 12
(D) 13
(E) 14
2. Jika 3x = 27, maka nilai x adalah … (Isikan jawaban dalam bentuk bilangan bulat)
3. Banyak bilangan prima kurang dari 20 adalah _____.
Kunci: 1. D 2. 9 3. 8`, "PG ISIAN ISIAN", [3, ["9"], ["8"]]);

k("isian dengan kata tanya + kunci pendek tanpa judul", `
1. Siapakah presiden pertama Indonesia?
Kunci: Soekarno
2. Berapa hasil dari 7 × 8?
Kunci: 56
3. Apa ibu kota Jawa Timur?
Jawaban: Surabaya
4. Bagaimana proses terjadinya hujan?
Kunci: Air menguap lalu mengembun dan turun menjadi hujan.`, "ISIAN ISIAN ISIAN ESAI", [["Soekarno"], ["56"], ["Surabaya"], undefined]);

k("PGK majemuk Ya/Tidak dan Sesuai/Tidak sesuai", `
1. Tentukan apakah pernyataan berikut sesuai atau tidak sesuai dengan teks!
a. Budi pergi ke pasar.
b. Ani tinggal di rumah.
2. Pilih Ya atau Tidak untuk setiap pernyataan berikut!
(1) 12 habis dibagi 3.
(2) 15 habis dibagi 4.
Kunci: 
1. Sesuai, Tidak Sesuai
2. Ya, Tidak`, "BS BS", [[true, false], [true, false]]);

k("format Try Out lama (A:B, B:S)", `
1. Pernyataan tentang sel:
A. Sel hewan memiliki dinding sel.
B. Sel tumbuhan memiliki kloroplas.
C. Mitokondria menghasilkan energi.
Kunci: A:S, B:B, C:B
2. Organel sel hewan:
A. lisosom
B. kloroplas
C. sentriol
Kunci: A,C`, "BS PGK", [[false, true, true], [0, 2]]);

k("soal PG yang opsinya kalimat perintah tetap PG", `
1. Kalimat perintah yang tepat adalah ....
A. Tentukan pilihanmu!
B. Budi membaca.
C. Siapa namamu?
D. Wah, indahnya!
2. Kata baku yang benar adalah ....
A. apotik
B. apotek
C. aputik
D. epotek
3. "Tolong ambilkan buku itu!" Kalimat tersebut termasuk kalimat ....
A. berita
B. tanya
C. perintah
D. seru
Kunci: 1. A 2. B 3. C`, "PG PG PG", [0, 1, 2]);

k("tanda bintang/tebal tidak berubah: PG & PGK", `
1. Gas yang dihirup manusia adalah ....
A. oksigen *
B. nitrogen
C. helium
2. Yang termasuk gas adalah ....
A. oksigen *
B. besi
C. helium *`, "PG PGK", [0, [0, 2]]);

k("kunci BS rapat & kolom", `
BENAR SALAH
1. Air adalah zat cair.
2. Es adalah gas.
3. Uap adalah gas.
4. Besi adalah zat padat.
Kunci: 1. B 2. S 3. B 4. B`, "BS BS BS BS", [[true], [false], [true], [true]]);

k("tanpa judul, kunci B dan S saja", `
1. Air adalah zat cair.
2. Es adalah gas.
3. Uap adalah gas.
Kunci Jawaban
1. B
2. S
3. B`, "BS BS BS", [[true], [false], [true]]);

k("PG pernyataan benar–salah berderet", `
1. Perhatikan pernyataan berikut!
(1) 2 adalah bilangan genap.
(2) 3 adalah bilangan genap.
Urutan nilai kebenaran yang tepat adalah ....
A. Benar, Benar
B. Benar, Salah
C. Salah, Benar
D. Salah, Salah
2. Tentukan nilai B (benar) atau S (salah) yang tepat untuk pernyataan di atas!
A. B – B
B. B – S
C. S – B
D. S – S
Kunci: 1. B 2. B`, "PG PG", [1, 1]);

k("bentuk soal di kurung setelah nomor", `
1. (PG) 1 + 2 = ....
A. 2
B. 3
C. 4
2. (PGK) Bilangan genap ....
A. 2
B. 3
C. 4
3. (B/S) 10 habis dibagi 5.
4. (Isian) 7 + 7 = ....
5. (Esai) Jelaskan arti gotong royong!`, "PG PGK BS ISIAN ESAI");

k("petunjuk campuran di awal dokumen", `
Petunjuk:
Soal nomor 1–2 pilihan ganda.
Soal nomor 3–4 pilihan ganda kompleks, jawaban benar lebih dari satu.
Soal nomor 5–6 isian singkat.
1. a = ....
A. 1
B. 2
C. 3
2. b = ....
A. 1
B. 2
C. 3
3. c = ....
A. 1
B. 2
C. 3
4. d = ....
A. 1
B. 2
C. 3
5. e = ....
6. f = ....`, "PG PG PGK PGK ISIAN ISIAN");

k("uraian berbutir", `
URAIAN
1. Diketahui segitiga siku-siku dengan sisi 3 cm dan 4 cm.
a. Tentukan panjang sisi miringnya!
b. Tentukan luasnya!
2. Perhatikan gambar!
a. Sebutkan nama organ A!
b. Jelaskan fungsinya!`, "ESAI ESAI");

k("PGK 'minimal dua' & 'satu atau lebih'", `
1. Pilihlah minimal dua jawaban yang benar. Hewan herbivora adalah ....
A. sapi
B. singa
C. kambing
D. harimau
2. Jawaban yang benar bisa satu atau lebih. Hewan karnivora adalah ....
A. sapi
B. singa
C. kambing
D. harimau
3. Sumber energi terbarukan ditunjukkan oleh .... (pilihan lebih dari satu)
A. matahari
B. angin
C. batu bara
D. minyak`, "PGK PGK PGK");

k("kunci berhuruf untuk PG tanpa pilihan (pilihan berupa gambar)", `
PILIHAN GANDA
1. Lambang sila pertama adalah ....
A. bintang
B. rantai
C. beringin
D. padi
2. Gambar segitiga ditunjukkan oleh ....
3. Lambang sila kedua adalah ....
A. bintang
B. rantai
C. beringin
D. padi
Kunci: 1. A 2. C 3. B`, "PG PG PG", [0, 2, 1]);

k("English true/false + multiple answers", `
1. London is the capital of England. (True/False)
2. Choose all correct answers. Animals that can fly are ....
A. eagle
B. dog
C. bat
3. True or False: Water boils at 100 °C.
4. She ____ to school every day.
Answer: goes`, "BS PGK BS ISIAN", [[null], [], [null], ["goes"]]);

k("kunci isian beberapa jawaban", `
ISIAN SINGKAT
1. Warna primer selain merah dan kuning adalah ....
Kunci: biru | blue
2. 1/2 + 1/4 = ....
Kunci: 3/4 atau 0,75`, "ISIAN ISIAN", [["biru", "blue"], ["3/4", "0,75"]]);

k("PG dengan jawaban di baris Jawaban: B", `
1. Hasil 3² adalah ....
A. 6
B. 9
C. 12
Jawaban: B
2. Pilih yang prima.
A. 2
B. 4
C. 5
Jawaban: A dan C
3. 9 adalah bilangan prima.
Jawaban: Salah
4. 11 adalah bilangan prima.
Jawaban: Benar
5. Akar 49 adalah ....
Jawaban: 7`, "PG PGK BS BS ISIAN", [1, [0, 2], [false], [true], ["7"]]);

k("pernyataan bernomor 1. 2. 3. dalam soal BS", `
1. Tentukan Benar atau Salah setiap pernyataan berikut!
1) Segitiga sama sisi punya 3 sumbu simetri.
2) Persegi panjang punya 4 sumbu simetri.
3) Lingkaran punya tak hingga sumbu simetri.
2. Tentukan Benar atau Salah setiap pernyataan berikut!
1) 0 adalah bilangan asli.
2) 5 adalah bilangan ganjil.
Kunci
1. 1) Benar 2) Salah 3) Benar
2. 1) Salah 2) Benar`, "BS BS", [[true, false, true], [false, true]]);

k("soal kedinasan TWK/TIU/TKP tetap PG", `
TES WAWASAN KEBANGSAAN
1. Pancasila sebagai dasar negara ditetapkan pada tanggal ....
A. 1 Juni 1945
B. 18 Agustus 1945
C. 17 Agustus 1945
D. 22 Juni 1945
E. 29 Mei 1945
TES KARAKTERISTIK PRIBADI
2. Atasan memberi tugas mendadak, sikap Anda ....
A. menolak [1]
B. mengerjakan dengan terpaksa [2]
C. mengerjakan sambil mengeluh [3]
D. mengerjakan bila sempat [4]
E. mengerjakan dengan sungguh-sungguh [5]
Kunci: 1. B`, "PG PG", [1, 4]);

k("ISIAN menyebut 'benar' di petunjuk tetap ISIAN", `
B. Isilah titik-titik di bawah ini dengan jawaban yang benar!
1. Ibu kota Sumatra Barat adalah ....
2. Lagu Indonesia Raya diciptakan oleh ....
Kunci: 1. Padang 2. W.R. Supratman`, "ISIAN ISIAN", [["Padang"], ["W.R. Supratman"]]);

k("'Berilah tanda silang pada jawaban yang benar' tetap PG", `
A. Berilah tanda silang pada jawaban yang benar!
1. Ibu kota Bali adalah ....
a. Denpasar
b. Mataram
c. Kupang
2. Ibu kota NTB adalah ....
a. Denpasar
b. Mataram
c. Kupang`, "PG PG");

k("UTBK lama: petunjuk C dengan pilihan bersama (1), (2), (3)", `
PETUNJUK A
Pilih satu jawaban yang paling tepat.
1. Satuan gaya adalah ….
A. joule
B. watt
C. newton
D. pascal
E. volt
Petunjuk C dipergunakan dalam menjawab soal nomor 2 sampai nomor 3.
(A) jika (1), (2), dan (3) SAJA yang benar
(B) jika (1) dan (3) SAJA yang benar
(C) jika (2) dan (4) SAJA yang benar
(D) jika HANYA (4) yang benar
(E) jika SEMUA pilihan benar
2. Vitamin yang larut dalam lemak adalah ….
(1) vitamin A
(2) vitamin D
(3) vitamin E
(4) vitamin C
3. Yang termasuk zat gizi makro adalah ….
(1) karbohidrat
(2) vitamin
(3) protein
(4) mineral
KUNCI JAWABAN
1. C
2. A
3. B`, "PG PG PG", [2, 0, 1], { jumlahOpsi: [5, 5, 5] });

k("UTBK lama: sebab-akibat dengan pilihan bersama, kunci menurun", `
Gunakan petunjuk berikut untuk menjawab soal nomor 1 dan 2!
A. Jika pernyataan benar, alasan benar, dan keduanya menunjukkan hubungan sebab akibat
B. Jika pernyataan benar, alasan benar, tetapi keduanya tidak menunjukkan hubungan sebab akibat
C. Jika pernyataan benar dan alasan salah
D. Jika pernyataan salah dan alasan benar
E. Jika pernyataan dan alasan salah
1. Besi dapat berkarat.
SEBAB
Besi bereaksi dengan oksigen dan air.
2. Emas mudah berkarat.
SEBAB
Emas adalah logam mulia.
Jawaban:
1. A
2. D`, "PG PG", [0, 3], { jumlahOpsi: [5, 5] });

k("nama subtes di antara soal menjadi bagian, tidak menempel pada pilihan terakhir", `
TES WAWASAN KEBANGSAAN
1. Dasar negara Indonesia adalah ....
A. UUD 1945
B. Pancasila
C. Proklamasi
TES INTELEGENSIA UMUM
2. 2, 4, 8, ....
A. 10
B. 12
C. 16
Penalaran Matematika
3. Luas persegi dengan sisi 5 adalah ....
BAHASA INGGRIS
4. She ... to school.
A. go
B. goes
C. going`, "PG PG ISIAN PG", undefined, { jumlahOpsi: [3, 3, 0, 3], bagian: ["Tes Wawasan Kebangsaan", "Tes Intelegensia Umum", "Penalaran Matematika", "Bahasa Inggris"] });

k("naskah serba kapital: baris kapital biasa bukan judul bagian", `
1. IBU KOTA PROVINSI JAWA TIMUR ADALAH ....
A. SURABAYA
B. BANDUNG
C. DAERAH KHUSUS
JAKARTA
2. LAMBANG UNSUR BESI ADALAH ....
A. FE
B. BE
C. B
KUNCI A`, "PG PG", [undefined, 0], { jumlahOpsi: [3, 3], bagian: [] });

k("dua tempat kosong dalam satu isian", `
1. Ibu kota Jepang adalah .... dan ibu kota Korea Selatan adalah ....
Jawaban: Tokyo; Seoul
2. Bilangan prima antara 10 dan 15 adalah ...
Jawaban: 11 dan 13`, "ISIAN ISIAN", [["Tokyo, Seoul"], ["11 dan 13"]]);

k("kunci tanpa titik dua dan kata Pembahasan pada barisnya sendiri", `
1. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
C. Osaka
KUNCI A
2. Yang termasuk ibu kota negara adalah ....
A. Beijing
B. Shanghai
C. Jakarta
Kunci Jawaban A dan C
3. Ibu kota Korea Selatan adalah ....
A. Busan
B. Seoul
C. Incheon
Jawaban B
PEMBAHASAN
Seoul adalah kota terbesar di Korea Selatan.
4. Kunci Inggris digunakan untuk ....
A. memutar baut
B. memotong kayu
C. mengukur suhu
KJ A`, "PG PGK PG PG", [0, [0, 2], 1, 0], { jumlahOpsi: [3, 3, 3, 3], bahas: ["", "", "Seoul adalah kota terbesar di Korea Selatan.", ""] });

k("bagian KUNCI DAN PEMBAHASAN: '1. Jawaban: …' untuk semua bentuk", `
1. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
C. Osaka
2. Yang termasuk mamalia adalah ....
A. paus
B. hiu
C. kelelawar
3. Perhatikan pernyataan berikut, lalu tentukan benar atau salah!
(1) Jakarta terletak di Pulau Jawa.
(2) Medan terletak di Pulau Bali.
4. 5 × 5 = ....
5. Jelaskan proses terjadinya hujan!
KUNCI DAN PEMBAHASAN
1. Ibu kota Jepang adalah ....
Jawaban: A. Tokyo
Pembahasan: Tokyo menjadi ibu kota sejak 1868.
2. Jawaban: A dan C
Hiu termasuk ikan.
3. Jawaban: Benar, Salah
4. Jawaban: 25
5. Jawaban: Air laut menguap, membentuk awan, lalu turun sebagai hujan.`, "PG PGK BS ISIAN ESAI", [0, [0, 2], [true, false], ["25"], undefined], { bahas: ["Tokyo menjadi ibu kota sejak 1868.", "Hiu termasuk ikan.", "", "", "Kunci jawaban: Air laut menguap, membentuk awan, lalu turun sebagai hujan."] });

k("daftar kunci lalu bagian PEMBAHASAN bernomor", `
1. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
C. Osaka
2. Tentukan nilai x bila 2x = 4!
A. 1
B. 2
C. 3
KUNCI JAWABAN PAKET A
1. A
2. B
PEMBAHASAN
1. Tokyo menjadi ibu kota sejak 1868.
2. B. Kedua ruas dibagi 2.`, "PG PG", [0, 1], { bahas: ["Tokyo menjadi ibu kota sejak 1868.", "Kedua ruas dibagi 2."] });

k("bagian pembahasan menulis ulang soal beserta pilihannya: digabung, tidak menjadi soal baru", `
1. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
C. Osaka
2. Yang termasuk mamalia adalah ....
A. paus
B. hiu
C. kelelawar
KUNCI DAN PEMBAHASAN
1. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
C. Osaka
Jawaban: A
Pembahasan: Tokyo menjadi ibu kota sejak 1868.
2. Yang termasuk mamalia adalah ....
A. paus
B. hiu
C. kelelawar
Jawaban: A, C
Pembahasan: Hiu termasuk ikan.`, "PG PGK", [0, [0, 2]], { bahas: ["Tokyo menjadi ibu kota sejak 1868.", "Hiu termasuk ikan."] });

k("kunci hanya disebut di pembahasan", `
1. Ibu kota Jepang adalah ....
A. Kyoto
B. Tokyo
C. Osaka
Pembahasan: Kyoto adalah ibu kota lama. Jadi, jawaban yang tepat adalah B.
2. Yang termasuk mamalia adalah ....
A. paus
B. hiu
C. kelelawar
Pembahasan: Jawaban yang benar adalah A dan C karena hiu termasuk ikan.
3. Ibu kota Mesir adalah ....
A. Kairo
B. Giza
C. Luksor
Pembahasan: Pilihan B salah karena Giza bukan ibu kota.`, "PG PGK PG", [1, [0, 2], null]);

k("Sesuai/Tidak sesuai dengan kunci singkatan S dan TS", `
1. Tentukan sesuai atau tidak sesuai setiap pernyataan dengan isi teks!
(1) Suhu naik setiap jam.
(2) Suhu tertinggi terjadi pukul 14.00.
Kunci: S, TS
2. Apakah benda berikut dapat menghantarkan listrik? Jawablah Ya atau Tidak!
(1) Tembaga
(2) Karet
(3) Air garam
Kunci: Ya, Tidak, Ya`, "BS BS", [[true, false], [true, false, true]], { label: [["Sesuai", "Tidak sesuai"], ["Ya", "Tidak"]] });

/* ---------- Bacaan bersama, bagian a/b/c, dan kunci yang ditulis panjang ---------- */
k("bacaan untuk soal berikutnya tidak menempel pada soal sebelumnya", `
7. Ibu kota Prancis adalah ....
Perhatikan teks berikut untuk menjawab soal nomor 8-9!
Paus adalah hewan laut yang bernapas dengan paru-paru.
Paus melahirkan dan menyusui anaknya.
8. Apa yang dimaksud mamalia?
9. Paus termasuk mamalia. (B/S)`, "ISIAN ESAI BS", [[], undefined, [null]], {
  tanya: ["Ibu kota Prancis adalah ....",
    "Perhatikan teks berikut untuk menjawab soal nomor 8-9!\nPaus adalah hewan laut yang bernapas dengan paru-paru.\nPaus melahirkan dan menyusui anaknya.\n\nApa yang dimaksud mamalia?",
    "Perhatikan teks berikut untuk menjawab soal nomor 8-9!\nPaus adalah hewan laut yang bernapas dengan paru-paru.\nPaus melahirkan dan menyusui anaknya."],
});

k("bagian a, b, c: pertanyaan beranak bukan pilihan jawaban", `
1. Seorang petani memanen 120 kg padi.
a. Berapa kg beras yang dihasilkan jika penyusutannya 40%?
b. Jelaskan cara menghitungnya!
2. Lengkapilah kalimat berikut!
a. Ibu kota Jepang adalah ....
b. Ibu kota Korea Selatan adalah ....
Kunci: a. Tokyo b. Seoul
3. Jelaskan pengertian istilah berikut!
a. respirasi
b. fotosintesis
4. Kalimat tanya yang tepat untuk jawaban "Andi pergi ke pasar" adalah ....
a. Siapa Andi?
b. Ke mana Andi pergi?
c. Kapan Andi pergi?
d. Mengapa Andi pergi?
5. Langkah pertama metode ilmiah adalah ....
A. Tentukan masalah
B. Rumuskan hipotesis
C. Simpulkan hasil
D. Buatlah laporan
6. Tentukan nilai x dari persamaan 2x = 4!
a. 1 b. 2 c. 3 d. 4
7. Sebuah balok berukuran 3 × 4 × 5.
a. volume balok
b. luas permukaan balok
Kunci: a. 60 b. 94`, "ESAI ISIAN ESAI PG PG PG ISIAN", [undefined, ["Tokyo, Seoul"], undefined, null, null, null, ["60, 94"]], { jumlahOpsi: [0, 0, 0, 4, 4, 4, 0] });

k("kunci uraian dan pembahasan beberapa baris tidak bocor ke pertanyaan", `
1. Jelaskan proses terjadinya hujan!
Kunci: Air laut menguap karena panas matahari.
Uap air mengembun menjadi awan.
Awan menjadi jenuh, lalu turun hujan.
2. Hasil dari 12 × 12 adalah ....
a. 124
b. 134
c. 144
Kunci: c
12 × 12 = 144
3. Ibu kota Prancis adalah ....
Kunci: Paris
Paris terletak di tepi Sungai Seine.
4. Tentukan benar atau salah!
a. Paus mamalia
b. Hiu mamalia
Kunci: B, S
Hiu adalah ikan.`, "ESAI PG ISIAN BS", [undefined, 2, ["Paris"], [true, false]], {
  tanya: ["Jelaskan proses terjadinya hujan!", "Hasil dari 12 × 12 adalah ....", "Ibu kota Prancis adalah ....", "Tentukan benar atau salah!"],
  bahas: ["Kunci jawaban: Air laut menguap karena panas matahari.\nUap air mengembun menjadi awan.\nAwan menjadi jenuh, lalu turun hujan.", "12 × 12 = 144", "Paris terletak di tepi Sungai Seine.", "Hiu adalah ikan."],
  jumlahOpsi: [0, 3, 0, 2],
});

k("petunjuk baru di tengah naskah memulai bentuk soal lain, nomor kembali ke 1", `
Isilah titik-titik di bawah ini dengan jawaban yang tepat!
(1) Alat untuk mengukur suhu disebut ....

Pilihlah salah satu jawaban yang paling tepat!
(1) Perhatikan pernyataan berikut!
1) Paus termasuk mamalia
2) Hiu bernapas dengan paru-paru
Pernyataan yang tepat adalah ....
A. (1) dan (2)
B. (1) saja
C. (2) saja

(2) Perubahan wujud dari cair menjadi gas disebut ....
A. membeku
B. mencair
C. menguap`, "ISIAN PG PG", [[], null, null], { jumlahOpsi: [0, 3, 3] });

k("pilihan beberapa per baris yang terlipat di tengah kalimat", `
2. (PG) Perhatikan pernyataan berikut!
(1) Paus termasuk mamalia
(2) Hiu bernapas dengan paru-paru
(3) Kelelawar dapat terbang
(4) Ayam melahirkan
Pernyataan yang benar ditunjukkan oleh nomor ....
a. (1) dan (2) b. (1) dan (3) c. (2) dan (4) d. (3) dan (4) e. (1), (2), dan
(3)
3. [Uraian] Mengapa paus digolongkan sebagai mamalia?
4. [PG] Ibu kota Jepang adalah ....
a. Kyoto b. Tokyo c. Osaka d. Nagoya e. Kobe`, "PG ESAI PG", [null, undefined, null], { jumlahOpsi: [5, 0, 5] });

/* ---------- Daftar kunci per bagian ---------- */
const DUA_BAGIAN = `
A. PILIHAN GANDA
1. Satuan gaya adalah ....
a. newton
b. joule
2. Satuan daya adalah ....
a. joule
b. watt
B. BENAR ATAU SALAH
1. Paus adalah mamalia.
2. Hiu adalah mamalia.
C. ISIAN SINGKAT
1. Lambang unsur besi adalah ....
2. Lambang unsur emas adalah ....
D. URAIAN
1. Jelaskan fotosintesis!
KUNCI JAWABAN
`;
const HARAP_BAGIAN = ["PG PG BS BS ISIAN ISIAN ESAI", [0, 1, [true], [false], ["Fe"], ["Au"], undefined], { bahas: ["", "", "", "", "", "", "Kunci jawaban: Proses pembuatan makanan"] }];
k("kunci per bagian: huruf bagian di depan daftar sebaris", DUA_BAGIAN + `A. 1. a 2. b
B. 1. B 2. S
C. 1. Fe 2. Au
D. 1. Proses pembuatan makanan`, ...HARAP_BAGIAN);
k("kunci per bagian: nama bentuk di depan daftar sebaris", DUA_BAGIAN + `A. Pilihan ganda: 1. a, 2. b
B. Benar/Salah: 1. B, 2. S
C. Isian singkat: 1. Fe, 2. Au
D. Uraian: 1. Proses pembuatan makanan`, ...HARAP_BAGIAN);
k("kunci per bagian: judul bagian di barisnya sendiri", DUA_BAGIAN + `A. PILIHAN GANDA
1. a
2. b
B. BENAR ATAU SALAH
1. Benar
2. Salah
C. ISIAN SINGKAT
1. Fe
2. Au
D. URAIAN
1. Proses pembuatan makanan`, ...HARAP_BAGIAN);
k("kunci isian dan uraian berbutir a, b dalam daftar kunci", `
A. PILIHAN GANDA
1. Ibu kota Jepang adalah ....
a. Tokyo
b. Kyoto
B. ISIAN SINGKAT
1. Isilah titik-titik berikut!
a. 12 + 5 = ....
b. 20 - 8 = ....
2. Lambang unsur besi adalah ....
C. URAIAN
1. Sebutkan ciri mamalia!
2. Jelaskan proses hujan!
KUNCI JAWABAN
A. PILIHAN GANDA
1. a
B. ISIAN SINGKAT
1. a. 17 b. 12
2. Fe
C. URAIAN
1. Ciri mamalia:
a. menyusui
b. bernapas dengan paru-paru
c. berdaun telinga
2. Air laut menguap.`, "PG ISIAN ISIAN ESAI ESAI", [0, ["17, 12"], ["Fe"]], { bahas: ["", "", "", "Kunci jawaban: Ciri mamalia:\na. menyusui\nb. bernapas dengan paru-paru\nc. berdaun telinga", "Kunci jawaban: Air laut menguap."] });
k("dua paket soal, masing-masing dengan kuncinya", `
PAKET A
1. Ibu kota Jepang adalah ....
a. Tokyo
b. Kyoto
2. Ibu kota Korea adalah ....
a. Busan
b. Seoul
KUNCI JAWABAN
1. a
2. b
PAKET B
1. Ibu kota Prancis
a. Lyon
b. Paris
2. Ibu kota Inggris adalah ....
a. London
b. York
KUNCI JAWABAN
1. b
2. a`, "PG PG PG PG", [0, 1, 1, 0]);
k("daftar kunci sebaris yang terpotong di tengah kunci jamak", `
1. Satuan gaya adalah ....
a. newton
b. joule
2. Pilih semua bilangan genap!
a. 2
b. 3
c. 4
Kunci: 1. a, 2. a dan
c`, "PG PGK", [0, [0, 2]]);
k("daftar kunci yang terpotong di tengah kunci jamak, lalu nomornya melompati uraian", `
1. Mamalia laut adalah …
A. paus
B. hiu
C. duyung
D. lumba-lumba
2. Jelaskan proses terjadinya hujan!
3. Ibu kota Prancis adalah …
4. Tentukan benar atau salah!
(1) Paus adalah mamalia.
(2) Hiu adalah mamalia.
(3) Kelelawar adalah mamalia.
5. Uraikan perbedaan gaya dan energi!
6. Organ yang memompa darah adalah …
A. hati
B. jantung
KUNCI JAWABAN
1. A; C;
D 3. Paris 4. Benar, Salah,
Benar 6. B`, "PGK ESAI ISIAN BS ESAI PG", [[0, 2, 3], undefined, ["Paris"], [true, false, true], undefined, 1]);
k("daftar kunci bernomor milik satu soal Benar/Salah", `
1. Tentukan benar atau salah!
(1) Paus adalah mamalia.
(2) Hiu adalah mamalia.
Kunci: 1. B 2. S
2. Tentukan benar atau salah!
- Paus adalah mamalia.
- Hiu adalah mamalia.
- Pari adalah ikan.
Kunci:
1. B
2. S
3. B
3. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
Kunci: A`, "BS BS PG", [[true, false], [true, false, true], 0]);

k("daftar kunci sebaris yang melompati soal uraian", `
1. Lambang unsur besi adalah ....
2. Jelaskan proses terjadinya hujan!
3. Pilih semua bilangan genap!
A. 1
B. 2
C. 4
4. Uraikan perbedaan gaya dan energi!
5. Tentukan benar atau salah!
- Paus adalah mamalia.
- Hiu adalah mamalia.
6. Lambang unsur emas adalah ....
Kunci Jawaban
1. Fe   3. B; C   5. Benar, Salah   6. Au`, "ISIAN ESAI PGK ESAI BS ISIAN", [["Fe"], undefined, [1, 2], undefined, [true, false], ["Au"]]);
k("daftar kunci sebaris berspasi tunggal, uraian dilompati, butir 1) 2) di tengah", `
1. Lambang unsur besi adalah ....
2. Jelaskan proses terjadinya hujan!
3. Tentukan benar atau salah!
- Paus adalah mamalia.
- Hiu adalah mamalia.
4. Lambang unsur emas adalah ....
Kunci Jawaban
1. Fe 3. 1) Benar 2) Salah 4. Au`, "ISIAN ESAI BS ISIAN", [["Fe"], undefined, [true, false], ["Au"]]);
k("kalimat petunjuk di baris sendiri, isinya hanya dua butir", `
1. Sebuah persegi memiliki sisi 5 cm.
Tentukan Benar atau Salah untuk setiap pernyataan berikut!
- Kelilingnya 20 cm.
- Luasnya 10 cm².
2. [Benar/Salah] Sebuah kubus memiliki rusuk 2 cm.
Tentukan benar atau salah setiap pernyataan berikut!
a. Volumenya 8 cm³.
b. Luas permukaannya 12 cm².
3. Sebuah persegi memiliki sisi 5 cm.
Isilah titik-titik berikut dengan jawaban yang tepat!
Kelilingnya adalah .... cm.
4. Jelaskan proses terjadinya hujan!`, "BS BS ISIAN ESAI", [[null, null], [null, null], []], {
  jumlahOpsi: [2, 2, 0, 0],
  tanya: ["Sebuah persegi memiliki sisi 5 cm.\nTentukan Benar atau Salah untuk setiap pernyataan berikut!", "Sebuah kubus memiliki rusuk 2 cm.\nTentukan benar atau salah setiap pernyataan berikut!",
    "Sebuah persegi memiliki sisi 5 cm.\nIsilah titik-titik berikut dengan jawaban yang tepat!\nKelilingnya adalah .... cm.", "Jelaskan proses terjadinya hujan!"],
});

/* ---------- Kunci di dalam soal dan pasangan selain Benar/Salah ---------- */
k("Ya/Tidak, Sesuai/Tidak sesuai, Fakta/Opini, Setuju/Tidak setuju", `
1. Apakah benda berikut menghantarkan listrik?
- Tembaga [Ya]
- Karet [Tidak]
2. Tentukan kesesuaian simpulan dengan teks!
- Suhu naik setiap jam. [Sesuai]
- Suhu turun pada malam hari. [Tidak sesuai]
3. Tentukan fakta atau opini!
- Air mendidih pada 100 °C.
- Teh lebih enak daripada kopi.
Kunci: Fakta, Opini
4. Kalimat berikut termasuk fakta atau opini?
- Air mendidih pada 100 °C.
- Teh lebih enak daripada kopi.
Kunci: F, O
5. Apakah kamu setuju dengan pernyataan berikut?
(1) Merokok merugikan kesehatan.
(2) Olahraga hanya untuk atlet.
Kunci: 1. Setuju 2. Tidak setuju
6. Apakah hiu bernapas dengan paru-paru?
Kunci: Tidak`, "BS BS BS BS BS ISIAN", [[true, false], [true, false], [true, false], [true, false], [true, false], ["Tidak"]], {
  label: [["Ya", "Tidak"], ["Sesuai", "Tidak sesuai"], ["Fakta", "Opini"], ["Fakta", "Opini"], ["Setuju", "Tidak setuju"], null],
});
k("(benar), (kunci), <- jawaban di belakang pilihan", `
1. Ibu kota Jepang adalah ....
A. Tokyo (benar)
B. Kyoto
C. Osaka
2. Ibu kota Jepang adalah ....
A. Kyoto
B. Tokyo (kunci)
3. Manakah yang termasuk mamalia?
A. Paus (benar)
B. Hiu (salah)
C. Kelelawar (benar)
4. Ibu kota Jepang adalah ....
A. Kyoto
B. Tokyo <- jawaban
C. Osaka
5. Kelajuan dilambangkan dengan ....
A. massa (m)
B. kecepatan (v)`, "PG PG PGK PG PG", [0, 1, [0, 2], 1], { jumlahOpsi: [3, 2, 3, 3, 2] });
k("kunci di ujung kalimat soal: [B], (B), [A, C]", `
1. Ibu kota Jepang adalah …. [B]
A. Kyoto
B. Tokyo
2. Hewan berikut yang termasuk mamalia adalah …. [A, C]
A. Paus
B. Hiu
C. Kelelawar
3. Paus adalah mamalia. [B]
4. Hiu adalah mamalia. [S]
5. Ibu kota Peru adalah .... (b)
a. Kusko
b. Lima
6. Kucing adalah hewan …. [B]
A. herbivora
B. karnivora`, "PG PGK BS BS PG PG", [1, [0, 2], [true], [false], 1, 1]);
k("tanda setelah pernyataan: → Benar, = Ya, : B, (TS)", `
1. Tentukan benar atau salah pernyataan berikut!
a. Paus adalah mamalia → Benar
b. Hiu adalah mamalia → Salah
2. Apakah benda berikut termasuk logam?
a. Besi = Ya
b. Kayu = Tidak
3. Tentukan benar atau salah pernyataan berikut!
a. Paus adalah mamalia : B
b. Hiu adalah mamalia : S
4. Berdasarkan teks, tentukan sesuai atau tidak sesuai!
- Suhu naik setiap jam. (S)
- Suhu turun pada malam hari. (TS)`, "BS BS BS BS", [[true, false], [true, false], [true, false], [true, false]], { label: [null, ["Ya", "Tidak"], null, ["Sesuai", "Tidak sesuai"]] });
k("B - S di depan nomor, dan bagian romawi dengan kunci I/II", `
I. Lingkarilah B jika benar dan S jika salah!
B - S 1. Paus adalah mamalia.
B - S 2. Hiu adalah mamalia.
II. Pilihlah jawaban yang benar!
1. Ibu kota Jepang adalah ....
a. Tokyo
b. Kyoto
KUNCI
I. 1. B 2. S
II. 1. A`, "BS BS PG", [[true], [false], 0]);
k("(....) di depan nomor atau di belakang pernyataan", `
Berilah tanda B jika benar dan S jika salah!
(....) 1. Paus adalah mamalia.
(....) 2. Hiu adalah mamalia.
Kunci jawaban: 1. B 2. S`, "BS BS", [[true], [false]], { jumlahOpsi: [1, 1] });
k("(....) di belakang pernyataan = Benar/Salah, di belakang pertanyaan = isian", `
1. Ibu kota Indonesia adalah Jakarta. (....)
2. Hiu adalah mamalia. (....)
3. Siapakah penemu lampu? (....)
4. Berapa hasil 6 + 6?
__________
5. Jelaskan proses fotosintesis!
....................................................................
....................................................................`, "BS BS ISIAN ISIAN ESAI");
k("Benar / Salah atau Ya / Tidak di bawah pernyataannya", `
1. Paus adalah mamalia.
Benar / Salah
2. Apakah tembaga menghantarkan listrik?
Ya / Tidak`, "BS BS", [[null], [null]], { label: [null, ["Ya", "Tidak"]], jumlahOpsi: [1, 1] });
k("petunjuk 'Tulislah Ya jika …' untuk soal bernomor", `
Tulislah Ya jika pernyataan sesuai teks dan Tidak jika tidak sesuai teks!
1. Paus adalah mamalia.
2. Hiu adalah mamalia.`, "BS BS", [[null], [null]], { label: [["Ya", "Tidak"], ["Ya", "Tidak"]] });
k("kunci PG kompleks berupa isi pilihannya", `
1. Pilihan jawaban yang benar lebih dari satu. Manakah yang termasuk mamalia?
[ ] Paus
[ ] Hiu
[ ] Kelelawar
Jawaban: Paus, Kelelawar
2. Manakah yang termasuk mamalia? (Jawaban bisa lebih dari satu)
A. Paus
B. Hiu
C. Kelelawar
Jawaban: A. Paus, C. Kelelawar
3. Ibu kota Jepang adalah ....
A. Tokyo
B. Kyoto
Jawaban: Tokyo`, "PGK PGK PG", [[0, 2], [0, 2], 0]);
k("satu kalimat pembuka mengatur bentuk tiap rentang nomor", `
Soal nomor 1 s.d. 2 adalah soal pilihan ganda, nomor 3 pilihan ganda kompleks, nomor 4 isian singkat, dan nomor 5 benar/salah.
1. Satuan gaya adalah ....
A. newton
B. joule
2. Satuan daya adalah ....
A. watt
B. joule
3. Manakah yang termasuk mamalia?
A. Paus
B. Hiu
C. Kelelawar
4. Lambang unsur besi adalah ....
5. Paus adalah mamalia.
Kunci: 1. A 2. A 3. A, C 4. Fe 5. B`, "PG PG PGK ISIAN BS", [0, 0, [0, 2], ["Fe"], [true]]);

/* ---------- Teks yang disalin dari ChatGPT, Gemini, Google Docs (Markdown), dan tabel tempelan ---------- */
k("Markdown: judul ##, soal tebal, pilihan berbutir, kotak centang, tabel", `
# Soal Latihan IPA Kelas VII

## A. Pilihan Ganda

**1. Organ yang berfungsi memompa darah adalah ....**
A. Paru-paru
B. Jantung
C. Hati

**Jawaban: B**

**2. Perubahan wujud dari cair menjadi gas disebut ....**
- A. Membeku
- B. Mencair
- C. Menguap

**Kunci Jawaban:** C

---

## B. Pilihan Ganda Kompleks

**3.** Manakah hewan berikut yang termasuk mamalia? *(Pilih lebih dari satu jawaban)*
- [ ] Paus
- [ ] Hiu
- [ ] Kelelawar

**Jawaban:** Paus dan Kelelawar

## C. Benar/Salah

**4.** Tentukan pernyataan berikut Benar atau Salah!

| No | Pernyataan | Benar | Salah |
|----|------------|-------|-------|
| 1 | Paus termasuk mamalia | ✓ | |
| 2 | Hiu bernapas dengan paru-paru | | ✓ |

## D. Isian Singkat

**5.** Ibu kota Prancis adalah \\_\\_\\_\\_\\_\\_.
**Jawaban:** Paris`, "PG PG PGK BS ISIAN", [1, 2, [0, 2], [true, false], ["Paris"]], {
  tanya: ["Organ yang berfungsi memompa darah adalah ....", "Perubahan wujud dari cair menjadi gas disebut ....", "Manakah hewan berikut yang termasuk mamalia? (Pilih lebih dari satu jawaban)", "Tentukan pernyataan berikut Benar atau Salah!", "Ibu kota Prancis adalah ______."],
  bagian: ["Pilihan Ganda", "Pilihan Ganda Kompleks", "Benar/Salah", "Isian Singkat"],
});
k("Markdown: ### Soal n, kunci tebal atau ✅, 💡 Pembahasan, * [x]", `
### **Soal 1**

**Organ yang berfungsi memompa darah adalah …**

A. Paru-paru
**B. Jantung**
C. Hati

✅ **Jawaban: B. Jantung**
💡 **Pembahasan:** Jantung memompa darah ke seluruh tubuh.

### **Soal 2**

Ibu kota Prancis adalah ______.

✅ **Jawaban:** Paris

### **Soal 3**

Manakah yang termasuk bilangan prima? *(Pilih dua jawaban)*

* [ ] A. 2
* [x] B. 3
* [x] C. 7
* [ ] D. 9

### **Soal 4 (Pilihan Ganda)**

Ibu kota Jepang adalah ...
A. Kyoto
B. Tokyo ✅
C. Osaka`, "PG ISIAN PGK PG", [1, ["Paris"], [1, 2], 1], { bahas: ["Jantung memompa darah ke seluruh tubuh.", "", "", ""], jumlahOpsi: [3, 0, 4, 3] });
k("Markdown: 1\\. dan rumus $…$ yang berbintang/bergaris bawah tetap utuh", `
1\\. Nilai dari $\\sqrt{16} + 2^3$ adalah ...
   * A. 8
   * B. 12
2\\. Jika $a_1 = 2$ dan $a_2 = 5$, maka $a_1 * a_2 * 2$ = ...
   * A. 10
   * B. 20

**Kunci:** 1. B, 2. B`, "PG PG", [1, 1], { jumlahOpsi: [2, 2], tanya: ["Nilai dari $\\sqrt{16} + 2^3$ adalah ...", "Jika $a_1 = 2$ dan $a_2 = 5$, maka $a_1 * a_2 * 2$ = ..."] });
k("bintang hanya pada sebagian pilihan tetap berarti kunci", `
1. Ibu kota Jepang adalah ....
A. Kyoto
* B. Tokyo
C. Osaka
2. Manakah bilangan prima?
* A. 2
* B. 3
C. 4`, "PG PGK", [1, [0, 1]]);
k("tabel Markdown berisi data tetap tabel, bukan pilihan jawaban", `
1. Perhatikan tabel berikut!

| Benda | Massa (kg) |
|---|---|
| A | 2 |
| B | 4 |

Benda yang paling berat adalah ....
A. benda A
B. benda B
Kunci: B`, "PG", [1], { jumlahOpsi: [2], tanya: ["Perhatikan tabel berikut!\n| Benda | Massa (kg) |\n| A | 2 |\n| B | 4 |\nBenda yang paling berat adalah ...."] });
k("tabel tempelan (tab): Pernyataan | Benar | Salah dengan tanda centang", `
1. Tentukan benar atau salah!
No\tPernyataan\tBenar\tSalah
1\tPaus termasuk mamalia.\t✓\t
2\tHiu bernapas dengan paru-paru.\t\t✓
2. Ibu kota Jepang adalah ....
A. Kyoto
B. Tokyo`, "BS PG", [[true, false], null], { jumlahOpsi: [2, 2] });
k("tabel tempelan (tab): bank soal dari Excel dengan kolom Bentuk", `
No\tBentuk\tSoal\tA\tB\tC\tKunci
1\tPG\tIbu kota Jepang adalah ....\tKyoto\tTokyo\tOsaka\tB
2\tPG Kompleks\tManakah bilangan prima?\t2\t3\t4\tA, B
3\tIsian\tLambang unsur besi adalah ....\t\t\t\tFe
4\tBenar/Salah\tPaus adalah mamalia.\t\t\t\tB`, "PG PGK ISIAN BS", [1, [0, 1], ["Fe"], [true]], { jumlahOpsi: [3, 3, 0, 1] });
k("tabel tempelan (tab): tabel kunci di akhir", `
1. Ibu kota Jepang adalah ....
A. Kyoto
B. Tokyo
2. Manakah bilangan prima?
A. 2
B. 3
C. 4
3. Lambang unsur besi adalah ....
KUNCI JAWABAN
No\tKunci
1\tB
2\tA, B
3\tFe`, "PG PGK ISIAN", [1, [0, 1], ["Fe"]]);
k("pilihan dua kolom dengan tab tetap pilihan, bukan tabel", `
1. Hasil dari 3 × 3 adalah ....
*A. 9\tB. 10
C. 12\tD. 14
2. Hasil dari 2 × 5 adalah ....
A. 9\t*B. 10
C. 12\tD. 14`, "PG PG", [0, 1], { jumlahOpsi: [4, 4] });
k("kisi tanpa garis: kepala Benar ⇥ Salah di atas bulatan", `
1. Tentukan benar atau salah pernyataan berikut!
Benar\tSalah
Paus adalah mamalia. ○ ○
Hiu adalah mamalia. ○ ○`, "BS", [[null, null]], { jumlahOpsi: [2] });

/* ---------- Kartu soal (Kompetensi/Indikator/Level/Nomor/Bentuk/Butir Soal/Kunci) ---------- */
k("kartu soal: keterangan kartu tidak ikut menjadi pertanyaan", `
KARTU SOAL
TAHUN PELAJARAN 2026/2027

Satuan Pendidikan\t: SMP Contoh
Mata Pelajaran\t: IPA

Kompetensi Dasar\t: 3.5 Menganalisis sistem pencernaan
Indikator Soal\t: Disajikan pernyataan, peserta didik dapat menentukan fungsi organ.
Level Kognitif\t: L2 (Aplikasi)
Nomor Soal\t: 1
Bentuk Soal\t: Pilihan Ganda
Butir Soal\t:
Organ yang menghasilkan enzim pepsin adalah ....
A. mulut
B. lambung
C. usus halus
Kunci Jawaban\t: B
Pembahasan\t: Pepsin dihasilkan dinding lambung.

Kompetensi Dasar\t: 3.6 Menganalisis sistem pernapasan
Indikator Soal\t: Peserta didik dapat menjelaskan proses pertukaran gas.
Level Kognitif\t: L3
Nomor Soal\t: 2
Bentuk Soal\t: Uraian
Butir Soal\t:
Jelaskan proses pertukaran gas di alveolus!
Pedoman Penskoran:
Oksigen berdifusi dari alveolus ke kapiler darah (skor 2)`, "PG ESAI", [1], {
  tanya: ["Organ yang menghasilkan enzim pepsin adalah ....", "Jelaskan proses pertukaran gas di alveolus!"],
  bahas: ["Pepsin dihasilkan dinding lambung.", "Oksigen berdifusi dari alveolus ke kapiler darah (skor 2)"],
});
k("kartu soal: PG kompleks berstimulus, Benar/Salah, isian", `
KARTU SOAL
Nomor Soal: 1
Kompetensi: Menganalisis teks
Bentuk Soal: Pilihan Ganda Kompleks
Stimulus:
Paus adalah hewan laut yang bernapas dengan paru-paru.
Pertanyaan:
Pernyataan yang sesuai dengan teks adalah ....
A. Paus hidup di laut
B. Paus bernapas dengan insang
C. Paus bernapas dengan paru-paru
Kunci Jawaban: A dan C

KARTU SOAL
No. Soal: 2
Indikator: Siswa dapat mengurutkan bilangan.
Bentuk soal: Benar - Salah
Soal: Tentukan benar atau salah pernyataan-pernyataan berikut!
1) 5 lebih besar dari 3.
2) 7 lebih kecil dari 6.
Kunci: 1) Benar 2) Salah

KARTU SOAL
No. Soal: 3
Bentuk soal: Isian
Soal: Keliling persegi bersisi 5 cm adalah .... cm.
Kunci: 20`, "PGK BS ISIAN", [[0, 2], [true, false], ["20"]], {
  tanya: ["Paus adalah hewan laut yang bernapas dengan paru-paru.\nPernyataan yang sesuai dengan teks adalah ....", "Tentukan benar atau salah pernyataan-pernyataan berikut!", "Keliling persegi bersisi 5 cm adalah .... cm."],
});

/* ---------- Naskah utuh dengan gaya yang beragam ---------- */
k("naskah sekolah: petunjuk bernomor, empat bagian, kunci per bagian", `
PEMERINTAH KABUPATEN CONTOH
DINAS PENDIDIKAN
SMA NEGERI 1 CONTOH
Jl. Merdeka No. 10 Telp. (0411) 123456
PENILAIAN AKHIR SEMESTER GANJIL
TAHUN PELAJARAN 2026/2027
Mata Pelajaran : Biologi
Kelas/Program : XI/IPA
Hari/Tanggal : Senin, 7 Desember 2026
Waktu : 07.30 – 09.30 (120 menit)
PETUNJUK UMUM
1. Berdoalah sebelum mengerjakan soal.
2. Tulis nama dan nomor peserta pada lembar jawaban yang tersedia.
3. Soal terdiri atas pilihan ganda, pilihan ganda kompleks, benar-salah, dan isian singkat.
4. Periksa kembali jawaban Anda sebelum diserahkan kepada pengawas.
I. Berilah tanda silang (X) pada huruf A, B, C, D, atau E di depan jawaban yang paling tepat!
1. Bagian sel yang berfungsi mengatur seluruh aktivitas sel adalah ….
A. mitokondria
B. ribosom
C. nukleus
D. lisosom
E. vakuola
2. Perhatikan ciri-ciri jaringan berikut!
1) Tersusun atas sel-sel hidup
2) Dinding selnya tipis
3) Banyak ruang antarsel
Jaringan yang dimaksud adalah ….
A. parenkim
B. sklerenkim
C. xilem
D. floem
E. epidermis
II. Pilihlah lebih dari satu jawaban yang benar dengan memberi tanda centang (√)!
3. Organel yang memiliki membran ganda adalah ….
□ Nukleus
□ Mitokondria
□ Ribosom
□ Kloroplas
4. Enzim yang bekerja di usus halus antara lain ….
□ Tripsin
□ Ptialin
□ Lipase
□ Pepsin
III. Tentukan apakah pernyataan berikut Benar (B) atau Salah (S)!
5. Darah dari paru-paru menuju jantung melalui vena pulmonalis. (B – S)
6. Trombosit berperan dalam pengangkutan oksigen. (B – S)
7. Pernyataan berikut berkaitan dengan sistem pernapasan.
a. Alveolus merupakan tempat pertukaran gas. (B – S)
b. Saat inspirasi, diafragma mengendur. (B – S)
IV. Isilah titik-titik berikut dengan jawaban yang singkat dan tepat!
8. Proses pemecahan glukosa menjadi asam piruvat disebut ….
9. Jumlah kromosom pada sel somatik manusia adalah …. buah.
~ Selamat Mengerjakan ~
Halaman 3 dari 3
KUNCI JAWABAN
I. 1. C  2. A
II. 3. Nukleus, Mitokondria, Kloroplas  4. Tripsin, Lipase
III. 5. B  6. S  7. a. B  b. S
IV. 8. glikolisis  9. 46`, "PG PG PGK PGK BS BS BS ISIAN ISIAN", [2, 0, [0,1,3], [0,2], [true], [false], [true,false], ["glikolisis"], ["46"]]);
k("label (PG), (PGK MCMA), (PGK Kategori), (Isian) dan kunci tanpa titik", `
NURA EDUCATION
TRY OUT TKA MATEMATIKA PAKET 1
Nama : ............................
Asal Sekolah : ............................
Jawablah soal berikut sesuai dengan bentuk soalnya!
1. (PG) Hasil dari 3² + 4² adalah ….
A. 14   B. 25   C. 49   D. 7
2. (PGK MCMA) Diketahui f(x) = x² – 4x + 3. Pernyataan yang benar adalah ….
Pilihan jawaban benar lebih dari satu.
A. Grafik f memotong sumbu X di x = 1 dan x = 3
B. Titik puncaknya (2, –1)
C. Grafik f terbuka ke bawah
D. f(0) = 3
3. (PGK Kategori) Sebuah toko memberi diskon 20% untuk semua barang.
Berilah tanda centang (✓) pada kolom Benar atau Salah untuk setiap pernyataan!
Pernyataan	Benar	Salah
Barang seharga Rp50.000 dibayar Rp40.000.	✓	
Barang seharga Rp80.000 dibayar Rp60.000.		✓
Diskon untuk barang Rp120.000 adalah Rp24.000.	✓	
4. (Isian Singkat) Jika 2x + 6 = 20, nilai x adalah ….
Jawaban: 7
5. (Isian) Banyak bilangan prima antara 10 dan 20 adalah ….
KUNCI
1 B
2 A, B, D
5 4`, "PG PGK BS ISIAN ISIAN", [1, [0,1,3], [true,false,true], ["7"], ["4"]]);
k("SNBT: wacana, pernyataan (1)–(3), “jawaban dapat lebih dari satu” di bawah soal", `
LATIHAN SOAL SNBT – PENALARAN MATEMATIKA
Durasi: 45 menit
Teks berikut digunakan untuk menjawab soal nomor 1 s.d. 3.
Pak Budi menjual dua jenis kue. Kue A dijual Rp5.000 dan kue B dijual Rp7.500 per buah. Pada hari Senin terjual 40 kue A dan 30 kue B.
1. Pendapatan Pak Budi pada hari Senin adalah ….
(A) Rp400.000
(B) Rp425.000
(C) Rp450.000
(D) Rp475.000
(E) Rp500.000
2. Tentukan apakah pernyataan-pernyataan berikut bernilai Benar atau Salah berdasarkan informasi di atas!
(1) Jumlah kue yang terjual 70 buah.
(2) Pendapatan dari kue A lebih besar daripada kue B.
(3) Selisih pendapatan keduanya Rp25.000.
3. Jika keuntungan setiap kue Rp1.500, keuntungan total hari itu adalah … ribu rupiah.
4. Bilangan berikut yang habis dibagi 3 adalah ….
(Jawaban dapat lebih dari satu)
(A) 111
(B) 124
(C) 237
(D) 405
(E) 502
Kunci Jawaban:
1. (B)
2. (1) Benar, (2) Salah, (3) Benar
3. 105
4. (A), (C), (D)`, "PG BS ISIAN PGK", [1, [true,false,true], ["105"], [0,2,3]]);
k("judul bagian berupa perintah pendek, kunci sebaris", `
ULANGAN HARIAN IPS KELAS VIII
A. Pilihlah jawaban yang benar!
1) Negara ASEAN yang tidak memiliki laut adalah …
a) Laos          c) Vietnam
b) Thailand      d) Myanmar
2) Mata uang Jepang adalah …
a) Won           c) Yen
b) Yuan          d) Ringgit
B. Jawablah B jika benar dan S jika salah!
3) ASEAN didirikan di Bangkok.
4) Indonesia terletak di antara dua samudra dan tiga benua.
C. Pilih dua jawaban yang benar!
5) Yang termasuk pendiri ASEAN adalah …
a) Indonesia     c) Laos
b) Filipina      d) Kamboja
D. Lengkapilah kalimat berikut!
6) Ibu kota Filipina adalah …
7) Sekretariat ASEAN berada di kota …
E. Jawablah pertanyaan berikut dengan benar!
8) Jelaskan tiga tujuan pembentukan ASEAN!
9) Apa yang dimaksud dengan bonus demografi?
Jawaban:
1) a   2) c   3) B   4) S   5) a dan b   6) Manila   7) Jakarta
8) Mempercepat pertumbuhan ekonomi, memajukan perdamaian, dan meningkatkan kerja sama.
9) Keadaan ketika penduduk usia produktif lebih banyak daripada usia nonproduktif.`, "PG PG BS BS PGK ISIAN ISIAN ESAI ESAI", [0, 2, [true], [false], [0,1], ["Manila"], ["Jakarta"], undefined, undefined]);
k("judul bagian berupa perintah pendek tanpa kunci", `
A. ISIAN
1) Ibu kota Peru adalah …
2) Ibu kota Kuba adalah …
B. Pilih jawaban yang benar!
5) Yang termasuk pendiri ASEAN adalah …
a) Indonesia
b) Filipina
c) Laos
C. Isi titik-titik di bawah ini!
6) Ibu kota Peru adalah …
7) Ibu kota Kuba adalah …
D. Beri tanda B bila benar, S bila salah!
8) Paus adalah mamalia.
9) Hiu adalah mamalia.
E. Jawab dengan singkat!
10) Apa ibu kota Kuba?
11) Siapa penemu telepon?
F. Uraikan jawabanmu!
12) Bagaimana proses hujan?`, "ISIAN ISIAN PG ISIAN ISIAN BS BS ISIAN ISIAN ESAI", [[], [], null, [], [], [null], [null], [], [], undefined]);
k("daftar kunci tanpa titik: “1 B”, “2 A, B”, “3 Tokyo”, “5 4”", `
1. Hasil dari 3² + 4² adalah ….
A. 14
B. 25
2. Pernyataan yang benar adalah ….
A. satu
B. dua
C. tiga
3. Ibu kota Jepang adalah ….
4. Jelaskan proses hujan!
5. Banyak bilangan prima antara 10 dan 20 adalah ….
6. Tentukan benar atau salah!
(1) Paus mamalia.
(2) Hiu mamalia.
KUNCI
1 B
2 A, B
3 Tokyo
4 Air menguap karena panas,
lalu mengembun menjadi 2 jenis awan.
5 4
6 Benar, Salah`, "PG PGK ISIAN ESAI ISIAN BS", [1, [0,1], ["Tokyo"], undefined, ["4"], [true,false]]);
k("naskah SD: perintah tiap bagian", `
SOAL PENILAIAN TENGAH SEMESTER KELAS 5 SD
Nama : ....................  Nilai : ........
I. Beri tanda silang (x) pada jawaban yang benar!
1. Alat pernapasan ikan adalah ....
a. insang     b. paru-paru     c. kulit
2. Hewan pemakan tumbuhan disebut ....
a. karnivora     b. herbivora     c. omnivora
II. Isi titik-titik di bawah ini dengan benar!
3. Tumbuhan membuat makanan melalui proses ....
4. Gas yang dihirup saat bernapas adalah ....
III. Jawab pertanyaan berikut dengan jelas!
5. Sebutkan 3 contoh hewan herbivora!
6. Mengapa tumbuhan membutuhkan cahaya matahari?
Kunci jawaban
I. 1. a, 2. b
II. 3. fotosintesis, 4. oksigen
III. 5. Sapi, kambing, kuda
6. Untuk fotosintesis`, "PG PG ISIAN ISIAN ESAI ESAI", [0, 1, ["fotosintesis"], ["oksigen"], undefined, undefined]);
k("“Pertanyaan 1”, “Pertanyaan 2 (Pilihan Ganda Kompleks)”", `
Pertanyaan 1
Manakah planet terdekat dengan matahari?
A. Venus
B. Merkurius
C. Mars
Jawaban: B
Pertanyaan 2 (Pilihan Ganda Kompleks)
Manakah yang termasuk planet dalam?
A. Merkurius
B. Venus
C. Jupiter
Jawaban: A dan B
Pertanyaan 3 (Benar/Salah)
Matahari adalah bintang.
Jawaban: Benar
Pertanyaan 4 (Isian Singkat)
Satelit alami bumi disebut ....
Jawaban: bulan`, "PG PGK BS ISIAN", [1, [0,1], [true], ["bulan"]]);
k("tanpa nomor: “Tipe Soal: …” dan “Soal: …”", `
Tipe Soal: Pilihan Ganda
Soal: Ibu kota Australia adalah ….
A. Sydney
B. Canberra
C. Melbourne
Kunci: B
Pembahasan: Canberra adalah ibu kota Australia sejak 1913.

Tipe Soal: Pilihan Ganda Kompleks
Soal: Manakah yang termasuk benua?
A. Asia
B. Pasifik
C. Afrika
Kunci: A, C
Pembahasan: Pasifik adalah samudra.

Tipe Soal: Benar-Salah
Soal: Tentukan benar atau salah pernyataan berikut!
1. Benua terbesar adalah Asia.
2. Samudra terkecil adalah Atlantik.
Kunci: 1. Benar 2. Salah
Pembahasan: Samudra terkecil adalah Arktik.

Tipe Soal: Isian Singkat
Soal: Negara dengan penduduk terbanyak di Asia Tenggara adalah ….
Kunci: Indonesia`, "PG PGK BS ISIAN", [1, [0,2], [true,false], ["Indonesia"]]);
k("judul bagian dan pernyataan (1), (2), … dalam satu baris", `
ASESMEN SUMATIF
Untuk soal nomor 1 dan 2, beri tanda centang pada kolom B jika pernyataan benar dan S jika salah.
1. Perhatikan struktur sel tumbuhan!
No	Pernyataan	B	S
1	Dinding sel tersusun atas selulosa.		
2	Kloroplas terdapat pada sel hewan.		
2. Perhatikan proses fotosintesis!
No	Pernyataan	B	S
1	Reaksi terang terjadi di tilakoid.		
2	Reaksi gelap menghasilkan oksigen.		
3	Klorofil menyerap cahaya merah dan biru.		
Untuk soal nomor 3 dan 4, tulis jawaban singkat pada kotak yang tersedia.
3. Hasil dari 125 : 5 + 20 = [      ]
4. Bilangan prima terkecil adalah [      ]
KUNCI JAWABAN
1. B, S
2. B, S, B
3. 45
4. 2`, "BS BS ISIAN ISIAN", [[true,false], [true,false,true], ["45"], ["2"]]);
k("PG kompleks yang pilihannya bernomor (1), (2), (3)", `
Soal No. 1
Pernyataan berikut yang benar mengenai virus adalah … (jawaban benar lebih dari satu)
(1) berukuran sangat kecil
(2) dapat hidup bebas
(3) memiliki DNA atau RNA
(4) berkembang biak di sel hidup
Kunci: 1, 3, dan 4
Soal No. 2
Bakteri berikut yang menguntungkan adalah …
(1) Lactobacillus
(2) Salmonella
(3) Rhizobium
Pilihlah dua jawaban yang tepat!
Kunci: (1) dan (3)
Soal No. 3
Virus adalah makhluk hidup seluler. (Benar/Salah)
Kunci: Salah
Soal No. 4
Penyakit cacar air disebabkan oleh virus … .
Kunci: Varicella zoster`, "PGK PGK BS ISIAN", [[0,2,3], [0,2], [false], ["Varicella zoster"]]);
k("kunci rapat “1b 2c 3a,c 4S 5B”", `
Bagian 1 – Pilihan Ganda (Skor 40)
1. Bilangan genap di bawah ini adalah …
A. 3
B. 4
C. 5
2. Ibu kota Sulawesi Selatan adalah …
A. Manado
B. Palu
C. Makassar
Bagian 2 – Pilihan Ganda Kompleks (Skor 20)
3. Yang termasuk provinsi di Pulau Sulawesi adalah …
A. Gorontalo
B. Bali
C. Sulawesi Barat
Bagian 3 – Benar/Salah (Skor 20)
4. Danau Toba terletak di Sulawesi.
5. Makassar berada di pesisir barat Sulawesi Selatan.
Bagian 4 – Isian Singkat (Skor 20)
6. Benteng peninggalan Kerajaan Gowa di Makassar bernama Fort …
Kunci: 1b 2c 3a,c 4S 5B 6. Rotterdam`, "PG PG PGK BS BS ISIAN", [1, 2, [0,2], [false], [true], ["Rotterdam"]]);
k("tanpa nomor: “Pernyataan: …” dan “Jawaban: Benar”", `
Pernyataan: Air membeku pada suhu 0°C.
Jawaban: Benar
Pernyataan: Es lebih berat daripada air.
Jawaban: Salah
Pernyataan: Uap air adalah gas.
Jawaban: Benar`, "BS BS BS", [[true], [false], [true]]);
k("literasi: “Pertanyaan: …” di bawah bacaan, kunci “pernyataan 1 dan 3”, tempat jawaban bersatuan", `
SOAL LITERASI AKM KELAS 8
1. Bacalah teks berikut!
Penyu hijau bertelur di pantai pada malam hari. Setelah bertelur, induk penyu kembali ke laut.
Pertanyaan: Kapan penyu hijau bertelur?
A. pagi hari
B. siang hari
C. malam hari
2. Cermati infografik berikut!
Sampah plastik terurai dalam 450 tahun, sedangkan kertas dalam 6 minggu.
Pertanyaan: Berilah tanda centang pada pernyataan yang sesuai dengan infografik!
☐ Kertas lebih cepat terurai daripada plastik.
☐ Plastik terurai dalam 6 minggu.
☐ Plastik terurai lebih dari 400 tahun.
3. Pasangkan negara dengan ibu kotanya!
Jepang – Tokyo
Prancis – Paris
4. Pertanyaan: Berapa lama kertas terurai? Tuliskan jawabanmu dalam angka!
Jawab: ______ minggu
Kunci:
1. C
2. pernyataan 1 dan 3
3. Jepang–Tokyo, Prancis–Paris
4. 6`, "PG PGK ISIAN ISIAN", [2, [0,2], ["Jepang–Tokyo, Prancis–Paris"], ["6"]]);
k("bahasa Inggris: bacaan bersama, True/False, “Choose two answers”", `
READING COMPREHENSION
Questions 1–3 refer to the following passage.
Bees are important insects. They pollinate many crops. Honey bees live in colonies.
1. What is the passage mainly about?
A. Bees
B. Birds
C. Fish
2. Decide whether the statements are True or False.
a. Bees pollinate crops.
b. Honey bees live alone.
3. Complete the sentence: Honey bees live in ______.
4. Which TWO animals can fly? Choose two answers.
A. Bat
B. Dog
C. Eagle
D. Snake
Answer key
1. A
2. a. True, b. False
3. colonies
4. A, C`, "PG BS ISIAN PGK", [0, [true,false], ["colonies"], [0,2]]);
k("judul “SOAL B: ISIAN SINGKAT” dan kunci berawalan huruf bagian", `
SOAL A: PILIHAN GANDA
1. Rumus luas lingkaran adalah …
a. πr²   b. 2πr   c. πd   d. r²
SOAL B: ISIAN SINGKAT
2. Keliling persegi dengan sisi 9 cm adalah … cm.
SOAL C: BENAR ATAU SALAH
3. Jumlah sudut segitiga 180°.
4. Segi empat memiliki lima sisi.
SOAL D: PILIHAN GANDA KOMPLEKS
5. Bangun datar yang memiliki empat sisi adalah …
a. persegi   b. trapesium   c. segitiga   d. jajar genjang
SOAL E: URAIAN
6. Tuliskan langkah-langkah menghitung luas trapesium!
Jawaban
A. 1. a
B. 2. 36
C. 3. B 4. S
D. 5. a, b, d
E. 6. L = ½ × (a + b) × t`, "PG ISIAN BS BS PGK ESAI", [0, ["36"], [true], [false], [0,1,3], undefined]);
k("ChatGPT: “### Soal 2 (Pilihan Ganda Kompleks)” dengan **Pertanyaan:** dan **Jawaban:**", `
### Soal 1 (Pilihan Ganda)
**Pertanyaan:** Organ yang memompa darah adalah ...
- A) Paru-paru
- B) Jantung
- C) Hati
**Jawaban:** B) Jantung
**Pembahasan:** Jantung memompa darah ke seluruh tubuh.
### Soal 2 (Pilihan Ganda Kompleks)
**Pertanyaan:** Manakah yang termasuk pembuluh darah? (Pilih lebih dari satu)
- A) Arteri
- B) Vena
- C) Trakea
- D) Kapiler
**Jawaban:** A, B, dan D
### Soal 3 (Benar/Salah)
**Pernyataan:** Sel darah merah mengandung hemoglobin.
**Jawaban:** Benar
### Soal 4 (Isian Singkat)
**Pertanyaan:** Jantung manusia memiliki ... ruang.
**Jawaban:** 4 (empat)`, "PG PGK BS ISIAN", [1, [0,1,3], [true], ["4","empat"]]);
k("label singkatan (PG), (PGK), (B/S), (Isian), (Esai)", `
1. (PG) Lambang unsur natrium adalah …
a. N   b. Na   c. Ni
2. (PGK) Unsur berikut yang termasuk logam adalah …
a. besi   b. oksigen   c. emas   d. perak
3. (B/S) Air adalah senyawa.
4. (Isian) Rumus kimia garam dapur adalah …
5. (Esai) Jelaskan perbedaan unsur dan senyawa!
Kunci Jawaban:
1. b
2. a, c, d
3. B
4. NaCl
5. Unsur tidak dapat diuraikan lagi, senyawa dapat.`, "PG PGK BS ISIAN ESAI", [1, [0,2,3], [true], ["NaCl"], undefined]);
k("Benar, Salah, atau Tidak dapat disimpulkan tetap pilihan ganda", `
Untuk soal nomor 1 sampai 3, tentukan apakah pernyataan BENAR, SALAH, atau TIDAK DAPAT DISIMPULKAN!
Semua siswa kelas X mengikuti upacara. Sebagian siswa kelas X adalah anggota OSIS.
1. Semua anggota OSIS mengikuti upacara.
A. Benar
B. Salah
C. Tidak dapat disimpulkan
2. Sebagian anggota OSIS mengikuti upacara.
A. Benar
B. Salah
C. Tidak dapat disimpulkan
3. Tidak ada siswa kelas X yang mengikuti upacara.
A. Benar
B. Salah
C. Tidak dapat disimpulkan
Kunci: 1. C, 2. A, 3. B`, "PG PG PG", [2, 0, 1]);
k("PAS IPS: dua kolom pilihan, kotak centang, “B – S” di depan pernyataan, kunci kata", `
PENILAIAN AKHIR SEMESTER
Mata Pelajaran : IPS
Kelas : VII
I. Berilah tanda silang (X) pada huruf a, b, c atau d di depan jawaban yang benar!
1. Letak Indonesia di antara dua benua disebut letak ....
a. astronomis       c. geologis
b. geografis        d. ekonomis
2. Mata uang negara Thailand adalah ....
a. peso             c. baht
b. ringgit          d. dong
II. Berilah tanda (√) pada lebih dari satu jawaban yang benar!
3. Negara yang termasuk ASEAN adalah ....
□ Laos
□ India
□ Vietnam
□ Kamboja
III. Lingkari B jika benar atau S jika salah!
4. B – S   Indonesia dilalui garis khatulistiwa.
5. B – S   Gunung Rinjani terletak di Pulau Jawa.
IV. Isilah titik-titik di bawah ini!
6. Garis khayal yang membagi bumi menjadi belahan utara dan selatan disebut ....
7. Ibu kota Provinsi Papua adalah ....
V. Jawablah dengan jelas dan benar!
8. Sebutkan tiga bentuk interaksi sosial!
KUNCI
I. 1. b  2. c
II. 3. Laos, Vietnam, Kamboja
III. 4. B  5. S
IV. 6. khatulistiwa  7. Jayapura
V. 8. Kerja sama, akomodasi, asimilasi`, "PG PG PGK BS BS ISIAN ISIAN ESAI", [1, 2, [0,2,3], [true], [false], ["khatulistiwa"], ["Jayapura"], undefined]);
k("kolom Benar Salah tanpa garis; “Jawaban yang benar adalah (C)”", `
Soal Matematika
1. Diketahui f(x) = 2x + 3. Tentukan kebenaran setiap pernyataan berikut!
Pernyataan Benar Salah
f(2) = 7
f(0) = 0
f(-1) = 1
Jawaban: B, S, B
2. Nilai x yang memenuhi 3x – 5 = 10 adalah …
Jawaban: 5
3. Diketahui himpunan A = {1, 2, 3, 4}. Pernyataan yang benar adalah …
☑ 2 ∈ A
☐ 5 ∈ A
☑ n(A) = 4
☐ A himpunan kosong
4. Hasil dari 2³ + 3² adalah …
(A) 13
(B) 15
(C) 17
(D) 19
(E) 21
Jawaban yang benar adalah (C)`, "BS ISIAN PGK PG", [[true,false,true], ["5"], [0,2], 2]);
k("bentuk soal hanya disebut di petunjuk umum; kunci “a b d”", `
ULANGAN HARIAN BAB 3
Nama :
Kelas :
Petunjuk: Nomor 1–2 pilihan ganda, nomor 3–4 pilihan ganda kompleks (jawaban lebih dari satu), nomor 5–6 benar/salah, nomor 7–8 isian singkat.
1. Tokoh proklamator Indonesia adalah …
a. Soekarno
b. Sudirman
c. Kartini
2. Teks proklamasi diketik oleh …
a. Sayuti Melik
b. Ahmad Subarjo
c. Fatmawati
3. Tokoh perumus teks proklamasi adalah …
a. Soekarno
b. Mohammad Hatta
c. Sutan Syahrir
d. Ahmad Subarjo
4. Peristiwa sebelum proklamasi adalah …
a. Rengasdengklok
b. Pemboman Hiroshima
c. Konferensi Meja Bundar
5. Proklamasi dibacakan pada pukul 10.00 pagi.
6. Bendera merah putih dijahit oleh Kartini.
7. Proklamasi kemerdekaan dibacakan pada tanggal …
8. Rumah tempat perumusan teks proklamasi adalah rumah Laksamana …
Kunci: 1. a, 2. a, 3. a b d, 4. a dan b, 5. benar, 6. salah, 7. 17 Agustus 1945, 8. Maeda`, "PG PG PGK PGK BS BS ISIAN ISIAN", [0, 0, [0,1,3], [0,1], [true], [false], ["17 Agustus 1945"], ["Maeda"]]);
k("“Jawaban : A – B – D”, “BENAR”, dan dua sebutan yang sama-sama diterima", `
Tes Wawasan Kebangsaan
1. Sila ke-3 Pancasila berbunyi …
A. Ketuhanan Yang Maha Esa
B. Persatuan Indonesia
C. Keadilan sosial bagi seluruh rakyat Indonesia
Jawaban : B
2. Lambang sila ke-1 adalah …
A. Bintang
B. Rantai
Jawaban : A
3. Yang merupakan nilai sila ke-4 adalah …
A. musyawarah
B. menghargai pendapat
C. gotong royong membersihkan selokan
D. mufakat
Jawaban : A – B – D
4. Pancasila disahkan pada tanggal 18 Agustus 1945.
Jawaban : BENAR
5. Lembaga yang merumuskan dasar negara disingkat …
Jawaban : BPUPKI / Badan Penyelidik Usaha Persiapan Kemerdekaan Indonesia
6. Sebutkan bunyi sila ke-2!
Jawaban : Kemanusiaan yang adil dan beradab`, "PG PG PGK BS ISIAN ESAI", [1, 0, [0,1,3], [true], ["BPUPKI","Badan Penyelidik Usaha Persiapan Kemerdekaan Indonesia","BPUPKI / Badan Penyelidik Usaha Persiapan Kemerdekaan Indonesia"], undefined]);
k("petunjuk tiap rentang nomor; kunci “a dan c”", `
Soal nomor 1-2: Pilih satu jawaban yang benar.
1) Hewan yang bernapas dengan insang adalah…
a) ikan
b) kucing
c) burung
2) Hewan pemakan tumbuhan disebut…
a) karnivora
b) herbivora
c) omnivora
Soal nomor 3-4: Pilih semua jawaban yang benar.
3) Hewan yang berkembang biak dengan bertelur adalah…
a) ayam
b) kambing
c) penyu
4) Hewan yang mengalami metamorfosis sempurna adalah…
a) kupu-kupu
b) belalang
c) lalat
Soal nomor 5-6: Tulis B jika benar dan S jika salah.
5) Paus bernapas dengan paru-paru. ( ... )
6) Ular adalah amfibi. ( ... )
Soal nomor 7-8: Isi titik-titik.
7) Hewan yang aktif pada malam hari disebut hewan ...
8) Alat gerak ikan adalah ...
Jawaban
1) a
2) b
3) a dan c
4) a dan c
5) B
6) S
7) nokturnal
8) sirip`, "PG PG PGK PGK BS BS ISIAN ISIAN", [0, 1, [0,2], [0,2], [true], [false], ["nokturnal"], ["sirip"]]);
k("tabel pernyataan tersalin dengan tab; pilihan sebaris", `
1. Tentukan nilai kebenaran pernyataan-pernyataan berikut dengan memberi tanda centang pada kolom yang sesuai.
Pernyataan	Benar	Salah
9 adalah bilangan kuadrat	✓	
15 adalah bilangan prima		✓
0 adalah bilangan bulat	✓	
2. Manakah dari bilangan berikut yang habis dibagi 3? Jawaban lebih dari satu.
A. 12	B. 14	C. 21	D. 25
Kunci: A dan C
3. FPB dari 12 dan 18 adalah
Kunci: 6
4. KPK dari 4 dan 6 adalah
A. 12	B. 18	C. 24	D. 6
Kunci: A`, "BS PGK ISIAN PG", [[true,false,true], [0,2], ["6"], 0]);
k("bank soal: “Soal PG”, “Soal PGK”, “Soal B/S”, “Soal IS” dengan ANS", `
BANK SOAL INFORMATIKA
Soal PG
1. Perangkat berikut yang termasuk perangkat masukan adalah
A. keyboard
B. monitor
C. printer
D. speaker
ANS: A
Soal PGK
2. Yang termasuk sistem operasi adalah
A. Windows
B. Microsoft Word
C. Linux
D. Android
ANS: A,C,D
Soal B/S
3. CPU adalah otak komputer.
ANS: B
4. RAM bersifat non-volatile.
ANS: S
Soal IS
5. 1 byte = ... bit
ANS: 8
Soal Uraian
6. Jelaskan fungsi sistem operasi!
ANS: Mengatur perangkat keras dan menjalankan aplikasi.`, "PG PGK BS BS ISIAN ESAI", [0, [0,2,3], [true], [false], ["8"], undefined]);
k("SKD: TWK, TIU, TKP berpoin", `
SELEKSI KOMPETENSI DASAR
TWK
1. Salah satu fungsi Pancasila adalah sebagai ....
a. dasar negara
b. alat politik
c. hukum adat
d. tradisi
e. slogan
TIU
2. 3, 6, 12, 24, ...
a. 36
b. 40
c. 48
d. 50
e. 60
3. Semua dokter pandai. Budi seorang dokter. Kesimpulan ....
a. Budi pandai
b. Budi tidak pandai
c. Budi mungkin pandai
d. Budi bukan dokter
e. Tidak ada kesimpulan
TKP
4. Atasan Anda memberi tugas mendadak. Sikap Anda ....
a. menolak (1)
b. mengerjakan segera (5)
c. menunda (2)
d. bertanya pada rekan (3)
e. mengeluh (4)
KUNCI TWK 1. A TIU 2. C 3. A`, "PG PG PG PG", [0, 2, 0, 1]);
k("“(Isian)” di ujung soal; kunci “pernyataan pertama dan ketiga”", `
Penalaran Matematika
Perhatikan grafik berikut untuk menjawab soal nomor 1 s.d. 3.
Sebuah toko menjual 120 buku pada Januari, 150 buku pada Februari, dan 90 buku pada Maret.
1. Rata-rata penjualan buku per bulan adalah … buku.
(A) 100
(B) 110
(C) 120
(D) 130
(E) 140
2. Tentukan apakah pernyataan berikut Benar atau Salah.
(1) Penjualan tertinggi terjadi pada bulan Februari.
(2) Penjualan Maret lebih banyak daripada Januari.
(3) Jumlah penjualan selama tiga bulan adalah 360 buku.
3. Selisih penjualan tertinggi dan terendah adalah … buku. (Isian)
4. Bilangan x dan y memenuhi x + y = 10. Manakah pernyataan yang benar? Pilih semua yang sesuai.
[ ] Jika x = 3, maka y = 7.
[ ] Jika x = 5, maka y = 6.
[ ] Jika x = 0, maka y = 10.
Kunci dan pembahasan
1. C. Rata-rata = 360 : 3 = 120.
2. (1) Benar, (2) Salah, (3) Benar
3. 60
4. pernyataan pertama dan ketiga`, "PG BS ISIAN PGK", [2, [true,false,true], ["60"], [0,2]]);
k("“Jawaban: 1) B; 2) 1 dan 2; …” sebaris di bawah soal terakhir", `
Kompetisi Sains
1. Zat yang bersifat asam adalah ....
A. air sabun B. cuka C. air kapur D. garam E. gula
2. Beri tanda ✓ pada pernyataan yang benar tentang asam!
☐ Rasanya masam
☐ Memerahkan lakmus biru
☐ Memiliki pH lebih dari 7
3. Air kapur bersifat basa. [Benar/Salah]
4. Indikator alami yang berwarna ungu dari tumbuhan kubis disebut kubis _____ .
5. Sesuai atau Tidak Sesuai?
a. HCl termasuk asam kuat.
b. NaOH termasuk asam lemah.
Jawaban: 1) B; 2) 1 dan 2; 3) Benar; 4) ungu / merah; 5) Sesuai, Tidak Sesuai`, "PG PGK BS ISIAN BS", [1, [0,1], [true], ["ungu","merah","ungu / merah"], [true,false]]);
k("kunci ditandai * atau (✓); isian berkunci “… (bintang)”, “[bulan]”", `
Latihan IPA Kelas 6
Pilihan Ganda
1. Planet terbesar adalah ...
A. Mars
B. Jupiter *
C. Venus
2. Bumi berputar pada porosnya disebut ...
A. revolusi
B. rotasi (✓)
C. gravitasi
Pilihan Ganda Kompleks
3. Planet yang memiliki cincin adalah ...
A. Saturnus *
B. Merkurius
C. Uranus *
Benar Salah
4. Bulan adalah satelit bumi. (Benar)
5. Matahari mengelilingi bumi. (Salah)
Isian
6. Benda langit yang memancarkan cahaya sendiri disebut ... (bintang)
7. Satelit alami bumi adalah [bulan]`, "PG PG PGK BS BS ISIAN ISIAN", [1, 1, [0,2], [true], [false], ["bintang"], ["bulan"]]);
k("“Jawaban A dan B”, “Jawaban Toba” tanpa titik dua", `
1. Ibu kota Jawa Barat adalah ...
A. Bandung
B. Semarang
C. Surabaya
Jawaban A
2. Kota berikut yang berada di Jawa Timur adalah ...
A. Malang
B. Kediri
C. Solo
Jawaban A dan B
3. Kota Medan terletak di Sumatera Utara (B/S)
Jawaban B
4. Danau terbesar di Indonesia adalah Danau ...
Jawaban Toba
5. Provinsi termuda di Pulau Sumatera adalah Kepulauan Riau. Benar atau salah?
Jawaban salah`, "PG PGK BS ISIAN BS", [0, [0,1], [true], ["Toba"], [false]]);

k("bahasa Inggris: “Circle …”, “Write T if …”, “Fill in …”, “Tick (✓) all …”, “Answer …”", `
ENGLISH TEST – GRADE 9
A. Circle the correct answer.
1. She … to school every day.
a. go
b. goes
c. going
d. gone
2. They … playing football now.
a. is
b. am
c. are
d. be
B. Write T if the statement is true and F if it is false.
3. The sun rises in the west. ( )
4. Water boils at 100 degrees Celsius. ( )
C. Fill in the blanks with the correct words.
5. The opposite of "hot" is ______.
6. My mother's mother is my ______.
D. Tick (✓) all the correct answers.
7. Which of these are vegetables?
☐ carrot
☐ apple
☐ spinach
E. Answer the questions.
8. What do you usually do on Sunday? Explain!
ANSWER KEY
1. b 2. c 3. F 4. T 5. cold 6. grandmother 7. carrot, spinach 8. answers may vary`, "PG PG BS BS ISIAN ISIAN PGK ESAI", [1, 2, [false], [true], ["cold"], ["grandmother"], [0,2], undefined]);
k("kimia: “o Benar / o Salah”, kunci rapat campuran “1C, 2ACE, 3Benar, 4. 2”", `
SOAL KIMIA KELAS XI
(Ar H = 1, C = 12, N = 14, O = 16)
1. Massa molekul relatif CO₂ adalah …
A. 28
B. 32
C. 44
D. 46
E. 48
2. Di antara senyawa berikut, yang termasuk senyawa ionik adalah …
(jawaban dapat lebih dari satu)
A. NaCl
B. CO₂
C. MgO
D. CH₄
E. KBr
3. Pada suhu kamar, reaksi N₂ + 3H₂ ⇌ 2NH₃ bersifat eksoterm.
o Benar
o Salah
4. pH larutan HCl 0,01 M adalah …
5. Perhatikan pernyataan tentang laju reaksi berikut!
(1) Kenaikan suhu mempercepat reaksi.
(2) Katalis menaikkan energi aktivasi.
(3) Luas permukaan memengaruhi laju reaksi.
(4) Konsentrasi tidak berpengaruh.
Pernyataan yang tepat adalah …
A. (1) dan (2)
B. (1) dan (3)
C. (2) dan (3)
D. (2) dan (4)
E. (3) dan (4)
Kunci: 1C, 2ACE, 3Benar, 4. 2, 5B`, "PG PGK BS ISIAN PG", [2, [0,2,4], [true], ["2"], 1]);
k("sebab-akibat: pilihan bersama di petunjuk", `
SOAL SEBAB-AKIBAT
Petunjuk:
A. Jika pernyataan benar, alasan benar, dan berhubungan sebab akibat
B. Jika pernyataan benar, alasan benar, tetapi tidak berhubungan
C. Jika pernyataan benar, alasan salah
D. Jika pernyataan salah, alasan benar
E. Jika pernyataan dan alasan salah
1. Tumbuhan hijau melakukan fotosintesis pada siang hari
SEBAB
fotosintesis memerlukan cahaya.
2. Jamur tergolong tumbuhan
SEBAB
jamur memiliki klorofil.
Kunci: 1. A 2. E`, "PG PG", [0, 4]);
k("sinonim, antonim, deret, analogi; kunci tanpa nomor “B, A, 26, B”", `
TES POTENSI SKOLASTIK
Sinonim
1. ABSTRAK = …
A. nyata
B. niskala
C. konkret
D. ringkas
Antonim
2. PASIF >< …
A. aktif
B. diam
C. lemah
D. lambat
Deret
3. 2, 5, 10, 17, … (tulis angkanya)
Analogi
4. DOKTER : PASIEN = GURU : …
A. sekolah
B. murid
C. buku
D. kelas
Kunci: B, A, 26, B`, "PG PG ISIAN PG", [1, 0, ["26"], 1]);
k("kuis PAI: [ ] kotak kosong, (B / S), kunci berisi pilihannya", `
Kuis Fiqih
1. Rukun Islam yang pertama adalah …
a. salat
b. syahadat
c. puasa
2. Salat yang boleh dijamak adalah … (pilih yang benar)
[ ] Zuhur
[ ] Subuh
[ ] Asar
[ ] Magrib
3. Puasa Ramadan hukumnya wajib. ( B / S )
4. Zakat fitrah dibayarkan pada bulan ……………
5. Air suci lagi menyucikan disebut air ……………
Kunci jawaban: 1. b. syahadat; 2. Zuhur, Asar, Magrib; 3. B; 4. Ramadan; 5. mutlak`, "PG PGK BS ISIAN ISIAN", [1, [0,2,3], [true], ["Ramadan"], ["mutlak"]]);
k("soal cerita: bagian a–c esai, bagian a–b Benar/Salah, isian, PG kompleks dari kuncinya", `
SOAL CERITA
1. Ibu membeli 3 kg jeruk seharga Rp75.000.
a. Berapa harga 1 kg jeruk?
b. Berapa harga 5 kg jeruk?
c. Jika Ibu membayar dengan Rp100.000, berapa kembaliannya?
2. Sebuah kolam berbentuk balok berukuran 5 m × 3 m × 2 m. Volume kolam tersebut adalah … m³.
3. Kolam pada soal nomor 2 diisi air setengahnya. Pernyataan berikut benar atau salah?
a. Volume air 15 m³.
b. Tinggi air 1,5 m.
4. Uang Ani lebih banyak daripada uang Budi. Uang Budi Rp20.000. Uang Ani mungkin sebesar …
A. Rp15.000
B. Rp20.000
C. Rp25.000
D. Rp30.000
Kunci:
1. a. Rp25.000 b. Rp125.000 c. Rp25.000
2. 30
3. a. benar b. salah
4. C dan D`, "ESAI ISIAN BS PGK", [undefined, ["30"], [true,false], [2,3]]);
k("bahasa Inggris: bacaan bersama, “True or false: …”, “Choose TWO words”, “Key: 1. b; 2. a”", `
READING
Text for questions 1–3
Coral reefs are home to many sea animals. They protect the coast from big waves. Pollution can damage them.
1. Why are coral reefs important?
a. They are colorful.
b. They protect the coast.
c. They produce salt.
d. They make waves.
2. How do coral reefs help sea animals?
a. by giving them a home
b. by making noise
c. by cleaning boats
d. by moving
3. True or false: Pollution can damage coral reefs.
STRUCTURE
4. She has lived here … 2010.
a. for
b. since
c. in
d. at
5. Rewrite the sentence in passive voice: "Ani writes a letter."
6. Choose TWO words that have the same meaning as "big".
a. large
b. tiny
c. huge
d. thin
Key: 1. b; 2. a; 3. True; 4. b; 5. A letter is written by Ani; 6. a and c`, "PG PG BS PG ESAI PGK", [1, 0, [true], 1, undefined, [0,2]]);
k("satuan dalam kurung di belakang titik-titik bukan kunci", `
LATIHAN FISIKA
1. Sebuah mobil menempuh 120 km dalam 2 jam. Kecepatannya adalah … (km/jam)
2. Luas persegi dengan sisi 4 cm adalah … (cm²)
3. Satuan gaya dalam SI adalah …
4. Benda jatuh bebas dipengaruhi oleh gaya …
Kunci: 1) 60 2) 16 3) newton 4) gravitasi`, "ISIAN ISIAN ISIAN ISIAN", [["60"], ["16"], ["newton"], ["gravitasi"]]);
k("isian berkunci dalam kurung: “… (20)”, “… cm² (12)”", `
1. Hasil 4 × 5 adalah … (20)
2. Hasil 6 × 7 adalah … (42)
3. Ibu kota Banten adalah … (Serang)
4. Luas persegi panjang 3 cm × 4 cm adalah … cm² (12)`, "ISIAN ISIAN ISIAN ISIAN", [["20"], ["42"], ["Serang"], ["12"]]);
k("daftar kunci tanpa nomor: “C A B”", `
UJIAN TENGAH SEMESTER
Pilihan ganda
1. Contoh energi terbarukan adalah …
a. batu bara
b. minyak bumi
c. angin
2. Contoh hewan ovipar adalah …
a. ayam
b. kucing
c. sapi
3. Hewan yang hidup di dua alam disebut …
a. mamalia
b. amfibi
c. reptil
KUNCI JAWABAN
C A B`, "PG PG PG", [2, 0, 1]);
k("“Soal 1” dengan kunci di bawah tiap soal", `
Soal 1
Sebuah kotak berisi 3 bola merah dan 2 bola biru.
Peluang terambil bola merah adalah …
A. 1/5
B. 2/5
C. 3/5
Kunci : C
Soal 2
Nilai dari √144 adalah …
Kunci : 12
Soal 3
Pernyataan di bawah ini yang benar tentang bilangan 24 adalah …
A. habis dibagi 2
B. habis dibagi 3
C. bilangan prima
D. kelipatan 8
Kunci : A, B, D
Soal 4
Segitiga sama sisi memiliki tiga sumbu simetri.
Kunci : Benar
Soal 5
Tuliskan rumus Pythagoras!
Kunci : a² + b² = c²`, "PG ISIAN PGK BS ESAI", [2, ["12"], [0,1,3], [true], undefined]);
k("bahasa Inggris: menjodohkan, crossing a, b, or c, true (T) or false (F), briefly", `
A. Match the words with their meanings!
1. doctor
2. teacher
B. Choose the best answer by crossing a, b, or c.
3. The students … studying now.
a. is
b. are
c. was
C. Complete the sentences below using the words in the box.
4. I … breakfast at 6 a.m. every day.
5. There … many books on the table.
D. State whether each statement is true (T) or false (F).
6. A week has eight days.
7. January is the first month.
E. Answer the following questions briefly.
8. What is the capital of England?`, "ISIAN ISIAN PG ISIAN ISIAN BS BS ISIAN", [[], [], null, [], [], [null], [null], []]);
k("“bisa satu atau lebih”, “Mengapa …” berpilihan, Ya/Tidak, Setuju/Tidak Setuju", `
1. Pilihlah pernyataan yang sesuai dengan teks! (Jawaban benar bisa satu atau lebih)
A. Hutan menyerap karbon dioksida.
B. Hutan menghasilkan batu bara.
C. Hutan mencegah banjir.
2. Mengapa daun berwarna hijau?
A. karena klorofil
B. karena air
C. karena tanah
3. Apakah fungsi akar?
4. Benarkah Matahari terbit dari timur?
A. Ya
B. Tidak
5. Beri tanda silang pada kotak Setuju atau Tidak Setuju!
Belajar berkelompok meningkatkan pemahaman.
☐ Setuju ☐ Tidak Setuju
Kunci Jawaban 1. A, C 2. A 3. menyerap air 4. A 5. Setuju`, "PGK PG ISIAN PG BS", [[0,2], 0, ["menyerap air"], 0, [true]]);

/* Cara menulis daftar kunci untuk soal yang sama: Tokyo (B), Lima (A), Havana (C), Kairo (A), Roma (B). */
const LIMA_SOAL = `
1. Ibu kota Jepang adalah ….
A. Kyoto
B. Tokyo
C. Osaka
2. Ibu kota Peru adalah ….
A. Lima
B. Quito
C. Bogota
3. Ibu kota Kuba adalah ….
A. Madrid
B. Lisbon
C. Havana
4. Ibu kota Mesir adalah ….
A. Kairo
B. Tunis
C. Rabat
5. Ibu kota Italia adalah ….
A. Milan
B. Roma
C. Turin
`;
for (const kunci of [
  "KUNCI JAWABAN\nB\nA\nC\nA\nB",
  "KUNCI JAWABAN: B A C A B",
  "KUNCI JAWABAN\nBACAB",
  "Kunci: B, A, C, A, B",
  "KUNCI JAWABAN\n1-5: BACAB",
  "KUNCI JAWABAN\n1 – 5   B A C A B",
  "KUNCI JAWABAN\n1–3 BAC\n4–5 AB",
  "KUNCI JAWABAN\n1. B A C A B",
  "Kunci Jawaban\nNo 1 2 3 4 5\nJwb B A C A B",
  "Kunci:\n1=B 2=A 3=C 4=A 5=B",
  "KUNCI: 1B2A3C4A5B",
  "KUNCI\n1. B (Tokyo)\n2. A (Lima)\n3. C (Havana)\n4. A (Kairo)\n5. B (Roma)",
  "KUNCI JAWABAN\n1.\nB\n2.\nA\n3.\nC\n4.\nA\n5.\nB",
  "KUNCI JAWABAN\n1\nB\n2\nA\n3\nC\n4\nA\n5\nB",
  "KUNCI JAWABAN\n1. B 2. A 3.\nC 4. A 5.\nB",
  "KUNCI JAWABAN\nNo\nJawaban\n1\nB\n2\nA\n3\nC\n4\nA\n5\nB",
  "KUNCI JAWABAN\n1. B 2. A 3. C 4.\nA\n5. B",
]) k("daftar kunci: " + kunci.replace(/\n/g, " ⏎ ").slice(0, 60), LIMA_SOAL + kunci, "PG PG PG PG PG", [1, 0, 2, 0, 1]);

/* Pilihan yang huruf A–E-nya hilang saat disalin, dan nama topik tes yang menjadi jawaban. */
k("pilihan tanpa huruf dikenali dari kunci yang sama dengan salah satu barisnya", `
1. Which of these is an English skill?
Reading
Driving
Cooking
Kunci: Reading
2. Penarikan kesimpulan dari dua premis disebut …
silogisme
analogi
deret
Kunci: silogisme
3. Tentukan bilangan genap dari bilangan berikut!
5
4
9
2
Kunci: 4, 2
4. Urutkan bilangan berikut dari yang terkecil!
5
3
9
Kunci: 3, 5, 9
5. Siapakah penulis puisi berikut?
Aku ini binatang jalang
Dari kumpulannya terbuang
Kunci: Chairil Anwar`, "PG PG PGK ISIAN ISIAN", [0, 0, [1, 3], ["3, 5, 9"], ["Chairil Anwar"]]);
k("pilihan tanpa huruf di bagian PILIHAN GANDA", `
PILIHAN GANDA
1. Ibu kota Jepang adalah …
Kyoto
Tokyo
Osaka
Nagoya
2. Lambang unsur emas adalah …
Ag
Au
Fe
Cu
3. Hasil 3 × 4 adalah …
7
12
14
34
Kunci Jawaban
1. B
2. B
3. B`, "PG PG PG", [1, 1, 1]);
k("pilihan tanpa huruf dengan kunci berhuruf atau berisi pilihannya", `
1. Ibu kota Jepang adalah …
Kyoto
Tokyo
Osaka
Kunci: B
2. Pilih semua bilangan prima!
2
4
5
9
Kunci: A, C
3. Buatlah kalimat dengan kata berikut!
rajin
pandai
hemat
4. Mengapa daun berwarna hijau?
karena klorofil
karena air
karena tanah
Kunci: karena klorofil`, "PG PGK ESAI PG", [1, [0, 2], undefined, 0]);
k("daftar kata di bagian isian tetap bagian soalnya", `
ISIAN SINGKAT
1. Lengkapi dengan kata yang tepat: Ibu pergi ke … untuk membeli sayur.
pasar
sekolah
kantor
Kunci: pasar
2. Perhatikan daftar hewan berikut:
ayam
kucing
ikan
Hewan yang bernapas dengan insang adalah …
Kunci: ikan`, "ISIAN ISIAN", [["pasar"], ["ikan"]]);
k("nama topik tes sebagai pilihan bukan judul bagian; pilihan bertanda * atau ✓", `
1. Which skill do you use when you listen to a song?
Reading
Listening
Grammar
Vocabulary
2. Perbandingan antara dua hal disebut …
Silogisme
Analogi *
Deret
3. Ibu kota Jepang adalah …
Kyoto
Tokyo ✓
Osaka
4. Lambang unsur karbon adalah …
Kunci: C
Antonim
5. Tinggi >< …
a. rendah
b. besar
c. panjang
Kunci: a`, "PG PG PG ISIAN PG", [undefined, 1, 1, ["C"], 0]);
k("beberapa kata pendek sesudah kalimat rumpang adalah pilihan; baris puisi dan contoh bukan", `
1. Puisi berikut bertema …
Aku ingin mencintaimu
dengan sederhana
dengan kata
yang tak sempat
2. Sebutkan tiga contoh hewan mamalia!
sapi
paus
kucing
3. Lambang unsur emas adalah …
Ag
Au
Fe
Cu
4. Manakah yang termasuk planet dalam?
Merkurius
Venus
Jupiter
Saturnus
5. Nama saya adalah …
Kelas: …
6. Jelaskan pengertian fotosintesis!`, "ESAI ESAI PG PG ISIAN ESAI");
k("nama topik tes sebagai pilihan, isi pilihan, dan kunci", `
1. Which skill do you use when you listen to a song?
○ Reading
○ Listening
○ Grammar
○ Vocabulary
Kunci: Listening
2. Cabang matematika yang mempelajari operasi bilangan disebut …
A. Geometri
B. Aritmetika
C. Aljabar
Kunci: B
3. Kata yang maknanya berlawanan disebut …
Kunci: Antonim
4. Kata yang maknanya sama disebut …
Jawaban:
Sinonim
5. Pasangan kata yang maknanya sama dinamakan
a. antonim
b. sinonim
c. analogi
Kunci: b`, "PG PG ISIAN ISIAN PG", [1, 1, ["Antonim"], ["Sinonim"], 1]);
k("nama topik tes sebagai judul bagian", `
Sinonim
1. Pandai = …
a. bodoh
b. pintar
c. malas
Antonim
2. Tinggi >< …
a. rendah
b. besar
c. panjang
Kunci: 1. b 2. a`, "PG PG", [1, 0]);
k("nama topik tes di pilihan dan di daftar kunci", `
1. Berikut ini adalah unsur kebahasaan, kecuali …
a. vocabulary
b. grammar
c. structure
d. berhitung
2. Isilah! Lawan dari sinonim adalah …
Antonim
3. Isilah! Lambang unsur oksigen adalah …
Kunci: 1. d 2. antonim 3. O`, "PG ISIAN ISIAN", [3, ["antonim"], ["O"]]);

k("bagian pertama hanya satu soal, lalu nomor mulai lagi sesudah petunjuk dan bacaannya", `
Isilah titik-titik berikut ini!
1) Lambang unsur besi adalah ….
Tulislah B jika benar atau S jika salah!
Bacalah teks berikut untuk menjawab soal nomor 1 dan 2!
Paus adalah hewan laut yang bernapas dengan paru-paru. Paus melahirkan dan menyusui anaknya.
Karena itu paus digolongkan sebagai mamalia, bukan ikan.
1) Matahari terbit dari arah timur. (B/S)
2) Tentukan sesuai atau tidak sesuai setiap pernyataan berikut!
- Paus termasuk mamalia (Sesuai/Tidak sesuai)
- Hiu bernapas dengan paru-paru. (Sesuai/Tidak sesuai)
- Kelelawar dapat terbang (Sesuai/Tidak sesuai)
3) Candi Borobudur terletak di Jawa Tengah. (B/S)
4) Emas mudah berkarat. (B/S)
Berilah tanda silang (X) pada huruf a, b, c, atau d di depan jawaban yang benar!
1) Siapakah penemu bola lampu pijar?
a) Thomas Alva Edison
b) Isaac Newton
c) Albert Einstein
2) Organ tubuh yang berfungsi memompa darah adalah ….
a) paru-paru
b) jantung
c) hati`, "ISIAN BS BS BS BS PG PG");
k("bagian pertama hanya satu soal, lalu nomor mulai lagi sesudah petunjuk", `
Isilah titik-titik berikut ini!
1) Lambang unsur besi adalah ….
Tulislah B jika benar atau S jika salah!
1) Matahari terbit dari arah timur. (B/S)
2) Hiu bernapas dengan paru-paru. (B/S)
3) Candi Borobudur terletak di Jawa Tengah. (B/S)
4) Emas mudah berkarat. (B/S)
Berilah tanda silang (X) pada huruf a, b, c, atau d di depan jawaban yang benar!
1) Siapakah penemu bola lampu pijar?
a) Thomas Alva Edison
b) Isaac Newton
c) Albert Einstein`, "ISIAN BS BS BS BS PG");
k("bagian A satu soal, bagian B dengan bacaan, bagian C Benar Salah", `
A. Uraian
1. Jelaskan proses terjadinya hujan!
B. Isian
Bacalah teks berikut untuk soal nomor 1-2!
Paus adalah hewan laut yang bernapas dengan paru-paru. Paus melahirkan dan menyusui anaknya.
1. Paus bernapas dengan ….
2. Paus tergolong ….
C. Benar Salah
1. Paus adalah ikan.
2. Paus menyusui.`, "ESAI ISIAN ISIAN BS BS");
k("daftar bernomor di dalam soal esai bukan soal baru", `
Jawablah pertanyaan berikut dengan jelas!
1. Perhatikan pernyataan-pernyataan berikut!
1) Paus adalah ikan.
2) Paus menyusui.
3) Hiu adalah ikan.
Jelaskan pernyataan mana yang benar!
2. Tuliskan langkah-langkah berikut secara urut!
1. memanaskan air
2. menuang air
3. mengaduk
3. Jelaskan fungsi akar!`, "ESAI ESAI ESAI");

/* ---------- Tabel (Word/Excel) ---------- */
t("tabel Pernyataan | Benar | Salah kosong", ["1. Tentukan Benar atau Salah untuk setiap pernyataan berikut!", T(["Pernyataan", "Benar", "Salah"], ["Air mendidih pada 100 °C.", "", ""], ["Es lebih berat dari air.", "", ""]), "2. Ibu kota Jepang adalah ….", "A. Tokyo", "B. Kyoto"],
  [["BS", 2, [null, null]], ["PG", 2, null]]);
t("tabel No | Pernyataan | B | S bertanda", ["1. Berilah tanda centang pada kolom yang sesuai!", T(["No", "Pernyataan", "B", "S"], ["1", "2 bilangan prima", "✓", ""], ["2", "9 bilangan prima", "", "√"], ["3", "5 bilangan ganjil", "v", ""])],
  [["BS", 3, [true, false, true]]]);
t("tabel Ya | Tidak", ["1. Apakah pernyataan berikut sesuai dengan teks?", T(["Pernyataan", "Ya", "Tidak"], ["Budi pergi ke pasar.", "", ""], ["Ani tinggal di rumah.", "", ""]), "Kunci: Ya, Tidak"],
  [["BS", 2, [true, false], ["Ya", "Tidak"]]]);
t("tabel Sesuai | Tidak Sesuai, kunci tabel", ["1. Tentukan kesesuaian pernyataan berikut dengan isi teks!", T(["Pernyataan", "Sesuai", "Tidak Sesuai"], ["Satu.", "", "✓"], ["Dua.", "✓", ""])],
  [["BS", 2, [false, true], ["Sesuai", "Tidak sesuai"]]]);
t("kepala dua baris (Jawaban digabung)", ["1. Tentukan benar atau salah!", T(["Pernyataan", "Jawaban"], ["", "Benar", "Salah"], ["Satu itu ganjil.", "", ""], ["Dua itu ganjil.", "", ""])],
  [["BS", 2, [null, null]]]);
t("kepala dua baris tanpa sel kosong", ["1. Tentukan benar atau salah!", T(["Pernyataan", "Jawaban"], ["Benar", "Salah"], ["Satu itu ganjil.", "✓", ""], ["Dua itu ganjil.", "", "✓"])],
  [["BS", 2, [true, false]]]);
t("satu kolom B/S", ["1. Tulislah B atau S!", T(["No", "Pernyataan", "B/S"], ["1.", "Satu itu ganjil.", "B"], ["2.", "Dua itu ganjil.", "S"], ["3.", "Tiga itu ganjil.", ""])],
  [["BS", 3, [true, false, null]]]);
t("satu kolom Benar/Salah titik-titik", ["1. Isilah dengan Benar atau Salah!", T(["Pernyataan", "Benar/Salah"], ["Satu itu ganjil.", "......"], ["Dua itu ganjil.", "......"])],
  [["BS", 2, [null, null]]]);
t("dua kategori bebas", ["1. Tentukan apakah pernyataan berikut memperkuat atau memperlemah simpulan!", T(["Pernyataan", "Memperkuat", "Memperlemah"], ["Harga naik.", "", ""], ["Stok berlimpah.", "", ""])],
  [["BS", 2, [null, null], ["Memperkuat", "Memperlemah"]]]);
t("dua kategori bebas dengan lingkaran", ["1. Klik pada kolom yang sesuai.", T(["Zat", "Asam", "Basa"], ["Cuka", "○", "○"], ["Sabun", "○", "○"], ["Jeruk", "○", "○"])],
  [["BS", 3, [null, null, null], ["Asam", "Basa"]]]);
t("lengkapi tabel tetap tabel (esai/isian)", ["1. Lengkapilah tabel berikut!", T(["Negara", "Ibu kota", "Mata uang"], ["Jepang", "", ""], ["Peru", "", ""])],
  [["ESAI", 0, null]]);
t("tabel data biasa", ["1. Perhatikan tabel berikut!", T(["Percobaan", "Suhu", "Waktu"], ["1", "20", "5"], ["2", "30", "3"]), "Kesimpulan yang benar adalah ….", "A. suhu naik, waktu turun", "B. suhu naik, waktu naik", "C. tetap"],
  [["PG", 3, null]]);
t("tabel BS berisi data lalu pilihan → kembali menjadi tabel", ["1. Perhatikan tabel berikut!", T(["Hewan", "Ya", "Tidak"], ["Ayam", "✓", ""], ["Paus", "", "✓"]), "Hewan yang bertelur menurut tabel adalah ….", "A. ayam", "B. paus", "C. keduanya"],
  [["PG", 3, null]]);
t("tabel BS setelah bagian: tiap baris satu soal", ["A. PILIHAN GANDA", "1. 1 + 1 = ….", "A. 1", "B. 2", "B. BENAR SALAH", "Berilah tanda centang pada kolom B atau S!", T(["No", "Pernyataan", "B", "S"], ["2", "Satu ganjil.", "", ""], ["3", "Dua ganjil.", "", ""]), "C. ISIAN", "4. 2 + 2 = …."],
  [["PG", 2, null], ["BS", 1, [null]], ["BS", 1, [null]], ["ISIAN", 0, []]]);
t("tabel BS bagian bernomor 1–3, kunci di akhir", ["B. BENAR SALAH", T(["No.", "Pernyataan", "Benar", "Salah"], ["1.", "Satu ganjil.", "", ""], ["2.", "Dua ganjil.", "", ""], ["3.", "Tiga ganjil.", "", ""]), "KUNCI JAWABAN", "1. B", "2. S", "3. B"],
  [["BS", 1, [true]], ["BS", 1, [false]], ["BS", 1, [true]]]);
t("tanpa kepala: Benar | Salah tiap baris", ["1. Tentukan pilihanmu!", T(["Satu ganjil.", "Benar", "Salah"], ["Dua ganjil.", "Benar", "Salah"])],
  [["BS", 2, [null, null]]]);
t("tanpa kepala: B / S di kolom akhir", ["1. Lingkari B atau S!", T(["1", "Satu ganjil.", "B / S"], ["2", "Dua ganjil.", "B / S"])],
  [["BS", 2, [null, null]]]);
t("kotak centang dalam tabel", ["1. Berilah tanda centang pada pernyataan yang benar!", T(["☐", "Memiliki membran sel"], ["☐", "Memiliki dinding sel"], ["☐", "Memiliki inti sel"])],
  [["PGK", 3, []]]);
t("tabel berkepala Centang", ["1. Berilah tanda centang (√) pada setiap pernyataan yang benar!", T(["Pernyataan", "Centang (√)"], ["Memiliki membran sel", "√"], ["Memiliki dinding sel", ""], ["Memiliki inti sel", "√"])],
  [["PGK", 3, [0, 2]]]);
t("tabel Excel: No | Pernyataan | Kunci", [T(["No", "Pernyataan", "Kunci", "Pembahasan"], ["1", "Satu ganjil.", "B", "Tidak habis dibagi 2."], ["2", "Dua ganjil.", "S", ""])],
  [["BS", 1, [true]], ["BS", 1, [false]]]);
t("tabel Excel dengan kolom Bentuk", [T(["No", "Bentuk", "Soal", "A", "B", "C", "D", "Kunci"], ["1", "PG", "1+1", "1", "2", "3", "4", "B"], ["2", "PG Kompleks", "genap", "1", "2", "3", "4", "B, D"], ["3", "Benar/Salah", "Tentukan!", "Satu ganjil.", "Dua ganjil.", "", "", "B, S"], ["4", "Isian Singkat", "2+2", "", "", "", "", "4"], ["5", "Uraian", "Jelaskan gaya!", "", "", "", "", "Tarikan atau dorongan."], ["6", "BS", "Tiga ganjil.", "", "", "", "", "Benar"])],
  [["PG", 4, 1], ["PGK", 4, [1, 3]], ["BS", 2, [true, false]], ["ISIAN", 0, ["4"]], ["ESAI", 0, null], ["BS", 1, [true]]]);
t("kunci tabel bersisian berisi kata", ["1. a = ….", "2. b = ….", "3. c = ….", "4. d = ….", "KUNCI JAWABAN", T(["No", "Kunci", "No", "Kunci"], ["1", "satu", "3", "tiga"], ["2", "dua", "4", "empat"])],
  [["ISIAN", 0, ["satu"]], ["ISIAN", 0, ["dua"]], ["ISIAN", 0, ["tiga"]], ["ISIAN", 0, ["empat"]]]);
t("kunci tabel bersisian huruf jamak", ["1. a ….", "A. 1", "B. 2", "C. 3", "2. b ….", "A. 1", "B. 2", "C. 3", T(["1", "A, C"], ["2", "B"])],
  [["PGK", 3, [0, 2]], ["PG", 3, 1]]);
t("tiga kategori: tidak dipaksa menjadi BS", ["1. Tentukan!", T(["Pernyataan", "Benar", "Salah", "Tidak dapat ditentukan"], ["Satu.", "", "", ""], ["Dua.", "", "", ""])],
  [["ESAI", 0, null]]);
t("tabel BS dengan kolom alasan", ["1. Tentukan benar atau salah beserta alasannya!", T(["No", "Pernyataan", "Benar", "Salah", "Alasan"], ["1", "Satu ganjil.", "", "", ""], ["2", "Dua ganjil.", "", "", ""])],
  [["BS", 2, [null, null]]]);

t("tabel berkepala lain: Bilangan | Ya | Tidak, isinya angka", ["1. Apakah bilangan berikut habis dibagi 3?", T(["Bilangan", "Ya", "Tidak"], ["27", "✓", ""], ["35", "", "✓"], ["111", "✓", ""])],
  [["BS", 3, [true, false, true], ["Ya", "Tidak"]]]);
t("angka berurutan yang dinilai, bukan nomor", ["1. Tentukan bilangan berikut ganjil atau genap dengan memberi tanda centang!", T(["Bilangan", "Ganjil", "Genap"], ["1", "", ""], ["2", "", ""], ["3", "", ""])],
  [["BS", 3, [null, null, null], ["Ganjil", "Genap"]]]);

t("kartu soal berbentuk tabel dua kolom", [
  "KARTU SOAL", T(["Kompetensi Dasar", "3.5 Menganalisis sistem pencernaan"], ["Indikator Soal", "Peserta didik dapat menentukan organ penghasil enzim."], ["Nomor Soal", "1"], ["Bentuk Soal", "Pilihan Ganda"], ["Rumusan Butir Soal", "Organ yang menghasilkan enzim pepsin adalah ....\nA. mulut\nB. lambung\nC. usus halus"], ["Kunci Jawaban", "B"], ["Skor", "1"]),
  "KARTU SOAL", T(["Indikator Soal", "Peserta didik dapat menyebutkan alat pernapasan."], ["Nomor Soal", "2"], ["Bentuk Soal", "Isian Singkat"], ["Rumusan Butir Soal", "Alat pernapasan ikan adalah ...."], ["Kunci Jawaban", "insang"], ["Skor", "2"]),
  "KARTU SOAL", T(["Indikator Soal", ":", "Peserta didik dapat menilai pernyataan."], ["Nomor Soal", ":", "3"], ["Bentuk Soal", ":", "Benar/Salah"], ["Rumusan Butir Soal", ":", "Tentukan benar atau salah pernyataan berikut!\n(1) Paus termasuk mamalia.\n(2) Hiu bernapas dengan paru-paru."], ["Kunci Jawaban", ":", "(1) Benar (2) Salah"])],
  [["PG", 3, 1], ["ISIAN", 0, ["insang"]], ["BS", 2, [true, false]]]);
t("tabel kisi-kisi sebelum soal bukan soal", [
  "KISI-KISI", T(["No", "Kompetensi Dasar", "Materi", "Indikator Soal", "Level Kognitif", "Bentuk Soal", "Nomor Soal"], ["1", "3.5", "Pencernaan", "Menentukan organ", "L1", "PG", "1"], ["2", "3.6", "Pernapasan", "Menyebutkan alat", "L1", "Isian", "2"]),
  "SOAL", "1. Organ yang menghasilkan enzim pepsin adalah ....", "A. mulut", "B. lambung", "2. Alat pernapasan ikan adalah ....", "Kunci", "1. B", "2. insang"],
  [["PG", 2, 1], ["ISIAN", 0, ["insang"]]]);
t("bank soal tanpa kolom Bentuk: isian", [T(["No", "Materi", "Soal", "Kunci", "Pembahasan"], ["1", "Hewan", "Alat pernapasan ikan adalah ....", "insang", "Ikan bernapas dengan insang."], ["2", "Hewan", "Mamalia laut contohnya ....", "paus", "Paus menyusui."])],
  [["ISIAN", 0, ["insang"]], ["ISIAN", 0, ["paus"]]]);
t("tabel data berhuruf A, B di bawah kepala bukan pilihan jawaban", ["1. Perhatikan tabel berikut!", T(["Benda", "Massa (kg)"], ["A", "2"], ["B", "4"]), "Benda yang paling berat adalah ….", "A. benda A", "B. benda B", "Kunci: B"],
  [["PG", 2, 1]]);

/* ---------- Word: daftar berpoin, kotak centang, dan bidang formulir ---------- */
/** Penomoran: 1 = "1." / "A.", 2 = ☐ Wingdings, 3 = • , 4 = ❑ Wingdings, 5 = ○ Wingdings, 6 = ☐ MS Gothic. */
export const PENOMORAN = {
  abstrak: [
    { id: 0, levels: [{ fmt: "decimal", teks: "%1." }, { fmt: "upperLetter", teks: "%2." }] },
    { id: 1, levels: [{ fmt: "bullet", teks: "\uf0a8", font: "Wingdings" }] },
    { id: 2, levels: [{ fmt: "bullet", teks: "\uf0b7", font: "Symbol" }] },
    { id: 3, levels: [{ fmt: "bullet", teks: "\uf071", font: "Wingdings" }] },
    { id: 4, levels: [{ fmt: "bullet", teks: "\uf0a1", font: "Wingdings" }] },
    { id: 5, levels: [{ fmt: "bullet", teks: "\u2610", font: "MS Gothic" }] },
  ],
  num: [{ id: 1, abs: 0 }, { id: 2, abs: 1 }, { id: 3, abs: 2 }, { id: 4, abs: 3 }, { id: 5, abs: 4 }, { id: 6, abs: 5 }],
};
const no = (teks) => ({ runs: [teks], num: [1, 0] });
const op = (teks) => ({ runs: [teks], num: [1, 1] });
const bt = (n, teks) => ({ runs: [teks], num: [n, 0] });
/** Kotak centang Word 2010+ (kontrol isi), kotak formulir lama (FORMCHECKBOX), dan simbol Wingdings yang disisipkan. */
const kontrol = (isi, teks) => ({ runs: [{ xml: `<w:sdt><w:sdtPr><w14:checkbox xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w14:checked w14:val="${isi ? 1 : 0}"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:hAnsi="MS Gothic"/></w:rPr><w:t>${isi ? "\u2612" : "\u2610"}</w:t></w:r></w:sdtContent></w:sdt>` }, " " + teks] });
const formulir = (isi, teks) => ({ runs: [{ xml: `<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="Check1"/><w:enabled/><w:calcOnExit w:val="0"/><w:checkBox><w:sizeAuto/><w:default w:val="${isi ? 1 : 0}"/></w:checkBox></w:ffData></w:fldChar></w:r><w:r><w:instrText xml:space="preserve"> FORMCHECKBOX </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>` }, " " + teks] });
const simbol = (kode, teks) => ({ runs: [{ xml: `<w:r><w:sym w:font="Wingdings" w:char="${kode}"/></w:r>` }, " " + teks] });
export const WORD = [
  { nama: "kotak daftar Wingdings", isi: [no("Manakah pernyataan yang benar tentang sel hewan?"), bt(2, "Memiliki membran sel"), bt(2, "Memiliki dinding sel"), bt(2, "Memiliki sentriol"), bt(2, "Memiliki kloroplas"), no("Hasil 2 + 3 adalah …."), op("4"), op("5"), op("6")], harap: [["PGK", 4, []], ["PG", 3, null]] },
  { nama: "butir kotak sebagai bahan soal, bukan pilihannya", isi: [no("Perhatikan ciri-ciri berikut!"), bt(4, "Berdarah panas"), bt(4, "Menyusui"), bt(4, "Berambut"), "Hewan dengan ciri tersebut adalah ….", op("kucing"), op("ayam"), op("ikan"), no("Jelaskan istilah berikut!"), bt(4, "Ekosistem"), bt(4, "Populasi"), bt(4, "Habitat")], harap: [["PG", 3, null], ["ESAI", 0, null]] },
  { nama: "kontrol isi kotak centang yang sudah dicentang", isi: [no("Pilih semua bilangan genap!"), kontrol(true, "2"), kontrol(false, "3"), kontrol(true, "4"), kontrol(false, "5"), no("Ibu kota Peru adalah ….")], harap: [["PGK", 4, [0, 2]], ["ISIAN", 0, []]] },
  { nama: "FORMCHECKBOX kosong", isi: [no("Hewan mamalia adalah …."), formulir(false, "Paus"), formulir(false, "Hiu"), formulir(false, "Kelelawar"), no("Ibu kota Peru adalah ….")], harap: [["PGK", 3, []], ["ISIAN", 0, []]] },
  { nama: "FORMCHECKBOX tercentang", isi: [no("Hewan mamalia adalah …."), formulir(true, "Paus"), formulir(false, "Hiu"), formulir(true, "Kelelawar"), no("Ibu kota Peru adalah ….")], harap: [["PGK", 3, [0, 2]], ["ISIAN", 0, []]] },
  { nama: "simbol Wingdings: kotak = PG kompleks, bulatan = PG", isi: [no("Hewan mamalia adalah …."), simbol("F0A8", "Paus"), simbol("F0A8", "Hiu"), simbol("F06F", "Kelelawar"), no("Ibu kota Prancis adalah …."), simbol("F0A1", "Paris"), simbol("F0A1", "Roma"), simbol("F0A1", "Berlin")], harap: [["PGK", 3, []], ["PG", 3, null]] },
  { nama: "pernyataan Benar/Salah berupa butir •", isi: [no("Tentukan benar atau salah pernyataan berikut!"), bt(3, "Paus adalah mamalia."), bt(3, "Hiu adalah mamalia."), no("Jelaskan istilah berikut!"), bt(3, "Ekosistem"), bt(3, "Populasi")], harap: [["BS", 2, [null, null]], ["ESAI", 0, null]] },
  { nama: "pilihan jawaban berupa butir •", isi: [no("Ibu kota Prancis adalah …."), bt(3, "Paris"), bt(3, "Roma"), bt(3, "Berlin"), no("Pilih semua bilangan genap!"), bt(3, "2"), bt(3, "3"), bt(3, "4")], harap: [["PG", 3, null], ["PGK", 3, []]] },
  { nama: "bulatan Wingdings dan kotak MS Gothic", isi: [no("Ibu kota Prancis adalah …."), bt(5, "Paris"), bt(5, "Roma"), bt(5, "Berlin"), no("Bilangan genap adalah …."), bt(6, "2"), bt(6, "3"), bt(6, "4")], harap: [["PG", 3, null], ["PGK", 3, []]] },
];
