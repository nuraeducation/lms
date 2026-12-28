<p align="center"><img src="assets/logo-nura-education.webp" alt="Nura Education" width="180"></p>

# Nura LMS — versi Google Apps Script

LMS untuk **Nura Education** yang terdiri atas dua bagian terpisah:

| Bagian | Tempat | Isi |
|---|---|---|
| **Tampilan** (frontend) | **GitHub Pages**: `https://nuraeducation.github.io/lms/` | halaman yang dibuka siswa, trainer, dan admin (folder [`web/`](web)) |
| **Server** (backend) & database | akun Google Anda: **Apps Script** + **Google Sheets** & Drive | satu file, [`Kode.gs`](dist/Kode.gs) (folder [`src/`](src)) |

Keduanya gratis: tidak perlu sewa server, domain, atau hosting. Siswa cukup membuka satu tautan dari HP/laptop, kapan saja dan di mana saja.

> Folder ini berdiri sendiri dan terpisah dari aplikasi Next.js di root repositori.

> **Ingin mencoba dulu tanpa memasang?** Buka `sim/dist/index.html` — simulasi satu file yang menjalankan kode server asli di browser dengan data Nura Education (trainer, ruang, kelas reguler bergiliran, contoh PTS; nama siswa hanya contoh). Akun admin, trainer, dan siswa bisa dipilih dengan satu klik. Data simulasi kembali ke awal setiap halaman dimuat ulang.

> **Bagaimana keduanya terhubung?** Halaman di GitHub meminta dan menyimpan data ke alamat `/exec` Apps Script. Lihat [Tampilan di GitHub Pages](#tampilan-di-github-pages) dan [Agar cepat menanggapi](#agar-cepat-menanggapi).

> **Aplikasi Android.** Aplikasi **Nura LMS** (±0,2 MB, Android 6 ke atas) membuka tampilan GitHub Pages di dalam aplikasi sendiri dan diterbitkan otomatis di GitHub Releases. Lihat [Aplikasi Android](#aplikasi-android).

> **Notifikasi & pengingat les.** Trainer dan admin dapat mengirim pemberitahuan, mis. *jadwal malam ini*, langsung ke siswa di aplikasi. Perubahan jadwal dan kabar PTS juga dikirim otomatis. Sejak versi 1.10, **siswa dan trainer diingatkan otomatis 3 jam sebelum setiap kelas dimulai** (waktu dapat diubah admin). Notifikasi baru **berbunyi**. Di aplikasi Android, pemberitahuan juga muncul di HP walau aplikasi ditutup. Lihat [Notifikasi](#notifikasi) dan [Pengingat les otomatis](#pengingat-les-otomatis-3-jam-sebelum-kelas).

> **iPhone.** Siswa dapat memasang Nura LMS di layar utama iPhone langsung dari Safari, gratis dan tanpa App Store. Aplikasi iPhone asli juga sudah disiapkan dan lulus uji di simulator; untuk menerbitkannya di App Store/TestFlight dibutuhkan akun Apple Developer. Lihat [Aplikasi iPhone](#aplikasi-iphone).

## Fitur per peran

**Siswa**
- Login dengan username & kata sandi dari admin (tidak perlu akun Google)
- Beranda: jadwal 7 hari ke depan (termasuk ruang), evaluasi aktif, materi terbaru, rata-rata nilai
- Jadwal lengkap sebagai daftar atau **tabel** (hari × pekan & jam) seperti jadwal cetak
- Materi kapan saja: **file jenis apa pun** (PDF, Word, Excel, PowerPoint, gambar, audio, video, ZIP, GeoGebra, dll.), video YouTube/Google Drive langsung diputar, dan bacaan
- Kuis berwaktu dengan hitung mundur, jawaban tersimpan sementara di perangkat, terkumpul otomatis saat waktu habis. Lampiran soal (gambar, audio *listening*, PDF) tampil di dalam soal. Soal esai dapat dijawab dengan **mengunggah file** (mis. foto jawaban tulisan tangan)
- Tugas / latihan soal: buka file lampiran dari trainer, lalu jawab dengan teks, tautan, atau unggah file
- Nilai, umpan balik, kunci & pembahasan (bila diizinkan trainer), riwayat presensi
- **Ujian CBT** (lihat [Ujian CBT](#ujian-cbt)): masuk dengan token dari pengawas, satu soal per layar, panel nomor soal, tombol **Ragu-ragu**, ukuran huruf, sisa waktu, dan jawaban tersimpan otomatis. Hasil menampilkan jumlah benar/salah/kosong, skor per bagian (mis. TWK/TIU/TKP) beserta ambang batasnya, dan pembahasan
- **Request PTS (Private Tutoring Session)**: ajukan sesi privat (mapel, topik, tanggal, jam, durasi 60/90/120 menit, waktu alternatif), pantau statusnya, dan batalkan bila perlu. Sesi yang dijadwalkan admin muncul di jadwal siswa
- **Notifikasi** dari trainer & admin (mis. jadwal malam ini, kelas libur, pengingat tugas), dengan lencana jumlah pesan baru di menu dan lonceng
- **Pengingat les otomatis** 3 jam sebelum kelas dimulai: jam, mapel, ruang, trainer, dan catatan pertemuan

**Trainer**
- Unggah materi (file/tautan/teks) untuk kelas yang diampu, simpan sebagai draf atau terbitkan. **Ubah materi** kapan saja di halaman penyunting tersendiri, salin ke kelas lain, dan beri tahu siswa lewat notifikasi (lihat [Mengelola materi](#mengelola-materi-trainer--admin))
- Buat kuis dengan 5 tipe soal: **pilihan ganda** (boleh poin per pilihan, mis. TKP), **pilihan ganda kompleks**, **benar/salah**, **isian singkat**, dan **esai**. Bisa juga **tempel banyak soal sekaligus** dari Word/teks
- **Ujian CBT**: token ujian, bagian/subtes dengan **ambang batas** dan waktu per bagian (seperti UTBK), acak soal & pilihan, kunci satu perangkat, batas keluar halaman, nilai disembunyikan sampai diumumkan, serta halaman **Pantau ujian** untuk pengawas
- **CBT otomatis dari file soal**: unggah file soal **PDF** atau **Word** (`.docx`/`.doc`), juga Excel, foto, dan hasil scan. Soal, pilihan, kunci, gambar, rumus, pembahasan, bagian/subtes, judul, mapel, dan durasi terbaca otomatis. File soal yang sudah terlanjur menjadi lampiran tugas atau kuis diubah dengan satu tombol, **⚡ Jadikan CBT** (lihat [CBT otomatis dari file soal](#cbt-otomatis-dari-file-soal-pdf-word-excel-foto))
- **👁 Tampilan siswa**: melihat ujian persis seperti yang akan dilihat siswa sebelum diterbitkan; menulis rumus, pangkat/indeks, dan beberapa gambar per soal (juga di pilihan jawaban)
- **Lampirkan file apa pun** ke kuis maupun tugas/latihan soal (**tanpa batas jumlah & ukuran**) dan ke **setiap soal** (gambar grafik, audio listening, dll.). Lampiran kuis baru terlihat siswa setelah kuis dimulai
- Pengolahan hasil: statistik (rata-rata, tertinggi, terendah, % tuntas KKM), **analisis butir soal**, penilaian esai & tugas dengan umpan balik, reset jawaban agar siswa mengulang, **ekspor ke Google Sheets**
- Jadwal mengajar, **presensi** (Hadir/Izin/Sakit/Alpa) & jurnal pertemuan, rekap nilai & kehadiran per kelas. Sesi PTS yang diampu ikut tampil, dan presensinya hanya berisi siswa yang meminta sesi itu
- **Kirim notifikasi** ke kelas yang diampu: isi otomatis *Jadwal hari ini/besok* dari jadwal kelas, kirim sekarang atau dijadwalkan, lihat berapa siswa sudah membaca, dan tarik kembali bila keliru

**Admin**
- Kelola **siswa, trainer, admin**: tambah, ubah, reset sandi, nonaktifkan, hapus permanen, **impor massal** dari Excel/Sheets
- Kelola **kelas** (trainer pengampu, anggota, mapel bergiliran) dan **ruang** (kapasitas, urutan prioritas, ruang **utama/cadangan**)
- **Jadwal & rotasi ruang otomatis** (lihat di bawah) dengan deteksi bentrok, **mapel bergiliran** untuk kelas reguler, dan **pengampu mapel** (trainer dipilih otomatis per mapel & jenjang)
- **Unggah jadwal dari Excel**: satu file untuk jadwal semua kelas (hari, tanggal, waktu) dan semua siswanya. Ruang digilir otomatis, siswa baru dibuatkan akun, lalu setiap siswa menerima jadwal kelasnya. Ekspor **aSc TimeTables** juga dapat dibaca (lihat [Unggah jadwal dari Excel](#unggah-jadwal-dari-excel-asc-timetables))
- **Request PTS**: tinjau permintaan siswa, jadwalkan (trainer & ruang dapat dipilih otomatis, bentrok diperiksa) atau tolak dengan alasan, dan kabari siswa lewat WhatsApp pribadi
- Tombol **Isi data awal Nura** untuk mengisi trainer, ruang, dan pengampu Nura Education sekali klik
- **Pengingat jadwal tatap muka ke grup WhatsApp kelas** — otomatis & manual (lihat di bawah)
- **Notifikasi** ke semua pengguna, per peran (semua siswa/trainer/admin), per kelas, atau ke orang tertentu
- **Pengingat les otomatis** (**Notifikasi → ⏰ Pengingat les**): aktif/nonaktif, berapa jam sebelum kelas, trainer ikut atau tidak, serta daftar pengingat 2 hari ke depan beserta statusnya
- Pengaturan (termasuk batas ukuran file dan daftar ekstensi yang diblokir), pemicu otomatis (mingguan & harian), dan log aktivitas

## Jadwal & rotasi ruang: otomatis + manual

1. Admin membuat **pola mingguan** per kelas, misalnya *X IPA 1 — Senin 15:30–17:00 — Matematika — Bu Rina*.
2. Sistem membuat **pertemuan nyata** untuk beberapa minggu ke depan (bawaan 4 minggu) dan **memilih ruang secara bergiliran**:
   - ruang berganti setiap minggu (atau setiap pertemuan, sesuai pengaturan);
   - kelas yang belajar pada jam yang sama selalu mendapat ruang berbeda;
   - kapasitas ruang dihormati (kelas besar hanya ditempatkan di ruang yang muat);
   - kelas dapat diset **ruang tetap** bila tidak ingin dirotasi.
3. Bila ruang tidak cukup, pertemuan ditandai **"Perlu ruang"**. Bentrok trainer atau kelas juga ditampilkan di beranda admin untuk **ditangani manual**.
4. Penanganan manual:
   - **Ubah** pertemuan (jam, ruang, trainer). Pertemuan itu otomatis **dikunci 🔒** sehingga tidak tertimpa otomasi. Sistem memperingatkan bila perubahan menimbulkan bentrok.
   - **Batalkan** pertemuan (mis. libur nasional). Pertemuan tidak akan dibuat ulang.
   - **Buka kunci** untuk mengembalikan pertemuan ke pola & rotasi otomatis.
   - **Pertemuan tambahan** di luar pola, dengan opsi "pilih ruang otomatis".
   - **Rotasi ulang** ruang untuk pertemuan yang belum dikunci (mis. setelah menambah ruang).
5. Otomasi berjalan:
   - **langsung**, setiap kali pola, ruang, atau kelas diubah (dapat dimatikan);
   - **terjadwal**: mingguan (memperpanjang jadwal) dan harian (menandai pertemuan selesai, menutup kuis yang waktunya habis, membersihkan sesi & log);
   - **manual**: tombol di aplikasi atau menu **Nura LMS** di Google Sheets.

Data juga dapat diperiksa dan diubah langsung di Google Sheets bila diperlukan. Aplikasi membaca perubahan itu dalam waktu paling lama 2 menit.

### Ruang utama & cadangan

Setiap ruang dapat ditandai **cadangan**. Ruang utama dipakai bergiliran; ruang cadangan baru dipakai bila jumlah kelas yang belajar **bersamaan** melebihi jumlah ruang utama. Untuk Nura Education:

| Ruang | Peran |
|---|---|
| Ruang 1, Ruang 4, Teras Cafe | utama (urutan prioritas 1–3), dipakai bergiliran |
| Ruang 2 | cadangan, hanya dipakai bila ada 4 kelas pada jam yang sama |

Sesi PTS ikut dihitung karena juga memakai ruang. Bila semua kelas dalam sehari dimulai pada jam yang sama, aturan ini sama dengan "Ruang 2 hanya dipakai bila ada 4 kelas dalam sehari". Bila kelas-kelas dalam sehari berbeda jam, satu ruang utama dapat dipakai bergantian sehingga Ruang 2 tidak diperlukan.

### Kelas reguler: 3× sepekan, mapel bergiliran

Kelas reguler (X, XI, XII) belajar 3 kali sepekan dengan mata pelajaran bergantian:

1. **Kelas → Ubah → Mata pelajaran bergiliran** → klik **Isi 6 mapel reguler** (Matematika, Fisika, Kimia, Biologi, Bahasa Inggris, Bahasa Indonesia). Urutan dapat diubah atau diulang (mis. Matematika dua kali).
2. **Jadwal & Rotasi → Pola mingguan**: buat 3 slot untuk kelas itu (mis. Senin, Rabu, Jumat 15:30–17:00) dan **kosongkan mata pelajaran** serta pilih trainer **Otomatis**.
3. Setiap pertemuan mendapat mapel berikutnya dalam urutan. Dengan 6 mapel dan 3 pertemuan sepekan, setiap mapel muncul sekali setiap 2 pekan:

   | Pekan | Senin | Rabu | Jumat |
   |---|---|---|---|
   | 1 | Matematika | Fisika | Kimia |
   | 2 | Biologi | Bahasa Inggris | Bahasa Indonesia |
   | 3 | Matematika | Fisika | Kimia |

4. **Pekan pertama rotasi** menentukan pekan mana yang dimulai dari mapel pertama. Bila dua kelas belajar pada jam yang sama, beri pekan pertama yang berbeda (selisih 1 pekan) agar trainer yang sama tidak dijadwalkan dua kali.

Slot yang mapelnya diisi (mis. UTBK: *Penalaran Matematika*) tidak ikut bergiliran.

### Pengampu mapel (trainer otomatis)

**Jadwal & Rotasi → Pengampu mapel** berisi trainer untuk setiap mapel, dan dapat dibedakan per jenjang. Pengampu khusus jenjang didahulukan daripada pengampu "semua jenjang". Pengampu Nura Education:

| Mapel | Jenjang | Trainer |
|---|---|---|
| Fisika | semua | Mr. Miswar |
| Matematika | semua | Mr. Asmar |
| Kimia | semua | Ms. Wahyuni |
| Bahasa Inggris | Kelas X, Kelas XI | Mr. Yoga |
| Bahasa Inggris | Kelas XII | Riana |
| Biologi | semua | Ms. Novita |
| Bahasa Indonesia | semua | Ms. Meylissa |

Trainer pertemuan otomatis diambil dari tabel ini, sesuai mapel dan jenjang kelas. Bila pengampu diganti, pertemuan otomatis yang akan datang ikut diperbarui. Trainer yang dijadwalkan otomatis juga ditambahkan sebagai pengampu kelas agar dapat mengunggah materi & evaluasi. Pertemuan yang sudah lewat atau dikunci tidak diubah.

### Data awal Nura Education

**Pengaturan & Otomasi → Isi data awal Nura** (juga muncul di Beranda bila ruang/trainer masih kosong) membuat sekaligus:
- 4 ruang di atas (Ruang 2 sebagai cadangan);
- 7 akun trainer: `miswar`, `asmar`, `wahyuni`, `yoga`, `riana`, `novita`, `meylissa`. Kata sandi awal ditampilkan **sekali**, dan trainer wajib menggantinya saat login pertama;
- tabel pengampu di atas.

Tombol ini aman diklik ulang. Ruang, trainer (dicocokkan dari username atau nama tanpa sapaan Mr./Ms.), dan pengampu yang sudah ada tidak digandakan.

## Unggah jadwal dari Excel (aSc TimeTables)

Admin cukup mengunggah **satu file Excel** berisi jadwal semua kelas (hari, tanggal, waktu, trainer) dan nama siswanya. LMS menyimpan pertemuannya, **menggilir ruangnya**, membuatkan akun untuk siswa baru, lalu **setiap siswa otomatis menerima jadwal kelasnya sendiri**, di aplikasi dan sebagai notifikasi HP. [Pengingat 3 jam sebelum kelas](#pengingat-les-otomatis-3-jam-sebelum-kelas) ikut berjalan untuk pertemuan itu. Jadwal yang disusun di **aSc TimeTables** juga dapat langsung diunggah.

1. Buka menu **Unggah Jadwal**, lalu **Unduh Excel untuk diisi**. Kelas, trainer, dan siswa yang sudah terdaftar di LMS otomatis tertulis di dalamnya (di aplikasi Android filenya masih kosong; buka LMS di Chrome untuk yang sudah terisi).
   - Lembar **Jadwal**: ubah **Tanggal mulai** (hari dan tanggal di bawahnya ikut berubah), lalu pilih atau ketik nama trainer di bawah kelasnya, pada baris hari, tanggal, dan waktunya. Sel kosong berarti tidak ada kelas.
   - Lembar **Siswa**: tulis nama siswa di bawah nama kelasnya. Boleh dikosongkan bila siswanya tidak berubah.
2. Unggah lewat **Pilih file**, lalu periksa hasil bacanya. Sampai langkah ini belum ada yang disimpan atau dikirim.
   - **Pekan pertama**: bila tanggal di file sudah lewat, pilih *Pekan ini*, *Pekan depan*, atau tanggal lain. Seluruh jadwal ikut bergeser; hari dan urutan pekannya tetap.
   - **Pastikan nama berikut**: nama kelas, trainer, atau ruang yang ditulis berbeda dengan di LMS (mis. *Bu Wahyu* untuk *Ms. Wahyuni*). Pilihan ini diingat untuk file berikutnya. Kelas yang belum ada dapat langsung dibuat; trainer yang belum punya akun tetap tampil dengan namanya.
   - **Siswa**: berapa akun baru, siapa yang pindah kelas, dan nama yang mirip dengan siswa lain untuk dipastikan ([lihat di bawah](#siswa-di-file-yang-sama)).
   - **Ruang**: pembagian ruang setiap malam, dan berapa kali tiap kelas memakai tiap ruang ([lihat di bawah](#ruang-digilir-otomatis)).
   - Ketuk sebuah pertemuan untuk mengganti trainer, jam, mapel, atau ruangnya, atau untuk menghapusnya. **+ Tambah pertemuan** ada di bawah setiap tabel.
   - Bentrok trainer, bentrok kelas, dan kekurangan ruang ditampilkan sebelum jadwal disimpan.
3. Di kotak **Pemberitahuan otomatis**, lihat contoh pesannya dan kelas yang akan dikabari. Bila perlu: kirim juga jadwal mengajar ke trainer, teruskan ke grup [WhatsApp](#pengingat-jadwal-ke-grup-whatsapp) kelas, tambahkan pesan, atau jadwalkan waktu kirimnya.
4. Ketuk **Simpan & kirim**. Bila ada siswa baru, daftar username dan kata sandi awalnya langsung tampil: **unduh atau salin daftar itu**, karena kata sandinya hanya diperlihatkan sekali.

Contoh yang diterima siswa:

> 🗓️ **Jadwal belajar 4–17 Januari 2027 — X IPA 1**  
> 📅 Pekan 4–10 Januari 2027  
> • Selasa 5/1 · 19:00–20:30 · Matematika · Mr. Asmar · 📍 Ruang 1  
> • Kamis 7/1 · 19:00–20:30 · Fisika · Mr. Miswar · 📍 Ruang 4
>
> 📅 Pekan 11–17 Januari 2027  
> • Selasa 12/1 · 19:00–20:30 · Kimia · Ms. Wahyuni · 📍 Teras Cafe  
> …
>
> ⏰ Pengingat dikirim 3 jam sebelum setiap pertemuan dimulai.

Jadwal yang sama tampil di menu **Jadwal** siswa, dan sebagai tabel di **Jadwal → Tabel**.

### Ruang digilir otomatis

Ruang tidak perlu ditulis per pertemuan. LMS membaginya untuk seluruh masa jadwal sekaligus:

- **Ruang prioritas** (Nura: Ruang 1, Ruang 4, Teras Cafe) digilir **merata**: selama jadwalnya memungkinkan, selisih pemakaian antarruang untuk setiap kelas paling banyak satu kali, dan sebuah kelas tidak memakai ruang yang sama dua kali berturut-turut.
- **Ruang cadangan** (Nura: Ruang 2) hanya dipakai bila semua ruang prioritas terisi pada jam yang sama, misalnya kelas keempat dalam semalam. Gilirannya tidak jatuh ke kelas yang itu-itu saja.
- Tidak ada dua kelas di ruang yang sama pada jam yang sama, termasuk dengan jadwal yang tidak ada di file dan sesi PTS. Ruang yang kapasitasnya kurang dari jumlah siswa kelas itu dilewati selama ada ruang lain yang cukup.

Kedua daftar ruang tertulis di bagian atas lembar *Jadwal* dan boleh diubah: LMS mengikuti isi file, membuat ruang yang belum ada, dan menyesuaikan perannya. Bila tidak ditulis (mis. file aSc), yang digilir adalah semua ruang aktif di menu **Ruang**.

### Siswa di file yang sama

- **Sudah punya akun** di kelas itu: tidak ada yang berubah, dan akunnya tidak dibuat ganda walau penulisan namanya sedikit berbeda.
- **Ada di kelas lain**: dipindahkan ke kelas di file. Siswa yang ditulis di dua kelas mengikuti keduanya.
- **Belum punya akun**: dibuatkan akun berdasarkan namanya (mis. `andi.pratama`) dengan kata sandi acak yang wajib diganti saat pertama kali masuk. Bila perlu, buat daftar biasa berkolom *Nama*, *Kelas*, *Username*, *Kata sandi* untuk menentukannya sendiri.
- **Tidak tercantum lagi** di kelasnya: tetap di kelas itu, kecuali Anda mencentang **Keluarkan dari kelas itu**. Tidak ada akun yang dihapus.
- Nama yang hanya **mirip** dengan akun yang ada ditanyakan dulu, dan jawabannya diingat.

Lembar siswa boleh dikosongkan atau tidak ada sama sekali; jadwalnya dikirim ke siswa yang sudah terdaftar di kelasnya.

### File jadwal yang dapat dibaca

| File | Cara mendapatkannya |
|---|---|
| Excel dari LMS | **Unduh Excel untuk diisi**: satu tabel untuk semua kelas (hari, tanggal, waktu), dan lembar *Siswa* |
| Excel `.xls` dari aSc | di **Online timetables** aSc pilih jadwalnya, lalu **Export → XLS** ([petunjuk aSc](https://help.asctimetables.com/text.php?id=985)). Unggah apa adanya, tidak perlu disimpan ulang di Excel |
| PDF cetakan aSc | cetak jadwal kelas ke printer PDF. PDF hasil scan atau foto tidak dapat dibaca di menu ini |
| `.xlsx`, `.xls`, `.ods`, atau `.csv` lain | tabel berisi hari, pekan atau tanggal, jam, dan nama trainer; juga satu lembar per kelas, jadwal per trainer, atau daftar berkolom *Kelas, Tanggal, Jam, Trainer* |

Di dalam sel cukup nama trainer. Mata pelajaran dan ruang boleh ditulis di bawahnya. Mapel yang tidak ditulis diambil dari [pengampu mapel](#pengampu-mapel-trainer-otomatis), dan ruang yang tidak ditulis [digilir otomatis](#ruang-digilir-otomatis). File tanpa tanggal (hanya hari dan jam) juga bisa: LMS menanyakan mulai pekan mana dan berlaku berapa lama.

### Jadwal berubah: unggah lagi

- Jadwal dari file menggantikan [pola mingguan](#jadwal--rotasi-ruang-otomatis--manual) dan file sebelumnya **untuk kelas dan pekan yang ada di file itu**. Kelas lain dan pekan lain tidak berubah.
- Saat file yang diperbarui diunggah lagi, LMS membandingkannya dengan jadwal yang ada. **Hanya kelas yang jadwalnya berubah yang dikabari**, lengkap dengan perubahannya: *Baru*, *Berubah … (semula …)*, atau *Ditiadakan*. Siswa yang baru masuk ke kelas yang jadwalnya tidak berubah tetap menerima jadwal kelasnya.
- **Ruang yang sudah diterima siswa tidak berpindah** saat file diunggah lagi. Centang **Bagi ulang ruang yang sudah dikabarkan** bila semuanya memang ingin digilir dari awal; siswa yang ruangnya berubah menerima kabarnya.
- Pertemuan yang pernah Anda ubah di **Jadwal & Rotasi** (terkunci 🔒), tambahkan sendiri, atau batalkan, dan yang sudah berisi presensi, **dipertahankan**. Bila isi file yang benar, centang **Ikuti isi file untuk pertemuan ini**.
- **Jadwal yang sudah diunggah** mencatat setiap unggahan dan berapa siswa yang sudah melihat pemberitahuannya. **Kirim ulang** mengirim jadwal saat ini sekali lagi. **Hapus** membatalkan unggahan: pertemuannya yang belum berlangsung dihapus, pemberitahuannya ditarik, dan pola mingguan berlaku lagi.

## Request PTS (Private Tutoring Session)

1. **Siswa** membuka **Request PTS → Ajukan PTS** dan mengisi mapel, topik, tanggal & jam yang diinginkan, durasi (60/90/120 menit), serta waktu alternatif. Tanggal paling cepat besok dan paling lambat 60 hari ke depan. Satu siswa dapat memiliki paling banyak 3 permintaan yang menunggu.
2. **Admin** melihat jumlah permintaan di Beranda, lalu membuka **Request PTS**:
   - **Jadwalkan**: atur tanggal, jam, trainer (bawaan: *Otomatis* dari pengampu mapel sesuai jenjang kelas siswa), dan ruang (bawaan: *Pilih otomatis*, ruang utama didahulukan). Sistem memperingatkan bila trainer atau ruang sudah terpakai, atau bila siswa sedang ada kelas pada jam itu.
   - **Tolak** dengan alasan yang dibaca siswa. Pada sesi yang sudah dijadwalkan, tombol ini menjadi **Batalkan**.
   - Centang **Kabari siswa lewat WhatsApp pribadi** untuk mengirim konfirmasi ke nomor di profil siswa. Ini memerlukan menu WhatsApp yang sudah tersambung dan siswa yang sudah mengisi nomor di **Profil Saya**.
3. Sesi terjadwal menjadi pertemuan berlabel **🎓 PTS** di jadwal siswa, trainer, dan admin. Sesi ini selalu dikunci, sehingga tidak digeser oleh rotasi otomatis. Ubah sesi dari menu Request PTS. Menghapus sesi dari menu jadwal mengembalikan permintaannya ke status *menunggu*.
4. Trainer mengisi presensi & jurnal sesi PTS seperti pertemuan biasa.

Admin dapat menutup sementara pengajuan PTS dan menulis keterangan untuk siswa (mis. biaya atau ketentuan) di **Pengaturan & Otomasi**.

## Pengingat jadwal ke grup WhatsApp

Menu **WhatsApp** (admin) mengirim pesan ke **grup WhatsApp setiap kelas**:

| Pesan | Kapan | Isi |
|---|---|---|
| **Pengingat H-1** | sehari sebelum tatap muka, pada jam yang diatur (bawaan 19:00) | semua pertemuan kelas itu besok: jam, mapel, ruang, trainer |
| **Pengingat hari-H** | beberapa saat sebelum pertemuan dimulai (bawaan 2 jam) | jam mulai, ruang, mapel, trainer |
| **Kabar perubahan** | saat admin mengubah jam/tanggal/ruang/trainer, membatalkan, mengaktifkan kembali, atau menambah pertemuan dan mencentang *Kabari grup WhatsApp* | rincian sebelum → sesudah |
| **Manual** | kapan saja: tombol *Kirim pengingat* pada pertemuan (teks dapat disunting) atau *Kirim pengumuman* ke beberapa grup | bebas |
| **PTS (pribadi)** | saat admin menjadwalkan, mengubah, menolak, atau membatalkan PTS dan mencentang *Kabari siswa* | dikirim ke nomor WhatsApp siswa, bukan ke grup |

- Otomatis: pemicu Apps Script memeriksa setiap 10 menit. Hanya pertemuan berstatus *Terjadwal* yang diingatkan, dan setiap pengingat **hanya dikirim sekali** (tidak dobel walau pemicu berjalan berulang).
- Bila pengiriman gagal (mis. HP pengirim mati), pesan dicoba ulang otomatis hingga 3 kali. Admin juga dapat **Kirim ulang** atau **Batalkan** dari **Riwayat pesan**.
- Per kelas dapat diberi **Jeda** (mis. kelas sedang libur) tanpa menghapus ID grupnya.
- Teks pesan dapat diubah lewat **Templat pesan** dengan penanda seperti `{kelas}`, `{tanggal}`, `{mulai}`, `{ruang}`, `{trainer}`. Tombol *Pratinjau* menampilkan contoh hasilnya.

### Menyambungkan WhatsApp (Fonnte)

WhatsApp resmi (Cloud API Meta) **tidak dapat mengirim ke grup**, sehingga aplikasi memakai *gateway* WhatsApp. Bawaannya adalah **Fonnte** (layanan Indonesia yang memakai nomor WhatsApp biasa):

1. Siapkan **satu nomor WhatsApp khusus lembaga** (bukan nomor pribadi), lalu **masukkan nomor itu ke semua grup kelas**.
2. Daftar di [fonnte.com](https://fonnte.com), tambahkan perangkat, dan pindai kode QR dengan nomor tersebut.
3. Salin **token** perangkat dari dashboard Fonnte.
4. Di aplikasi: **WhatsApp → Koneksi & jadwal** → tempel token → **Simpan**.
5. **Grup WhatsApp per kelas → Ambil daftar grup**, lalu pilih ID grup (berakhiran `@g.us`) untuk setiap kelas → **Simpan** → **Uji**. Pastikan pesan uji masuk ke grup.
6. Centang **Kirim pengingat otomatis**, atur jam H-1 dan waktu hari-H, lalu **Simpan**. Pemicu 10 menit (`otomasiPengingat`, dipakai bersama pengingat les di aplikasi) terpasang otomatis.

> Integrasi Fonnte dibuat berdasarkan format API Fonnte (`POST https://api.fonnte.com/send` dengan header `Authorization: <token>`). Bila Fonnte mengubah API-nya, gunakan tombol **Uji kirim** untuk memeriksa. Pesan galat dari Fonnte ditampilkan apa adanya di riwayat.

**Gateway lain**: pilih *Webhook kustom* dan isi alamat https. Aplikasi mengirim `POST` JSON `{"target": "<nomor atau ID grup>", "message": "<teks>"}`. Token (bila diisi) dikirim di header `Authorization`. Layanan perantara apa pun (Wablas, WATZAP, server Baileys sendiri, Make/Zapier) dapat disesuaikan ke format ini.

**Risiko yang perlu diketahui**: gateway berbasis WhatsApp biasa bukan layanan resmi Meta. Nomor yang mengirim pesan massal ke banyak orang tak dikenal dapat diblokir WhatsApp. Pengingat ke grup kelas sendiri (beberapa pesan per hari) umumnya aman, tetapi tetap gunakan nomor khusus lembaga. Token disimpan di *Script Properties* (tidak di Spreadsheet) dan tidak pernah dikirim kembali ke browser.

## Mengelola materi (trainer & admin)

Menu **Materi** menampilkan semua materi kelas yang Anda ampu (admin: semua kelas), dapat dicari dan disaring per kelas atau status. Di HP, setiap materi tampil sebagai kartu dengan tombol **✏️ Ubah**, **Lihat**, dan **Lainnya ▾** yang selalu terlihat.

**Mengubah materi.** Ketuk **✏️ Ubah** (atau judul materi). Halaman **Ubah materi** berisi:
- kelas, mata pelajaran, judul, dan jenis materi (**File**, **Tautan / Video**, **Bacaan**);
- **File**: file saat ini dengan tombol **Buka**. Pilih file baru hanya bila ingin menggantinya;
- **Tautan**: tanda ✓ bila tautan berupa video YouTube atau file Google Drive (diputar/ditampilkan langsung untuk siswa);
- isi bacaan/deskripsi tanpa batas panjang, dengan penghitung karakter;
- **Status**: *Terbit* (terlihat siswa) atau *Draf* (hanya trainer & admin);
- **🔔 Beri tahu siswa**: siswa kelas itu menerima notifikasi *Materi baru* atau *Materi diperbarui* dengan tombol **Buka materi** yang langsung membuka isinya;
- **Pratinjau**: melihat materi seperti tampilan siswa sebelum disimpan;
- siapa yang membuat dan yang terakhir mengubah, serta tombol **Hapus materi ini**.

Bila Anda meninggalkan halaman (menu lain, tombol kembali di HP) sebelum menyimpan, aplikasi bertanya dulu agar perubahan tidak hilang. Bila dua trainer mengubah materi yang sama bersamaan, simpanan kedua ditolak dengan keterangan siapa yang lebih dulu mengubah, sehingga tidak ada perubahan yang tertimpa diam-diam. Pilih **Muat ulang** untuk melihat versi terbaru.

**Menu Lainnya ▾**:
- **Terbitkan / Jadikan draf** tanpa membuka formulir. Saat menerbitkan, siswa dapat langsung diberi tahu.
- **Salin ke kelas lain**: pilih satu atau beberapa kelas yang Anda ampu. File Google Drive dipakai bersama (tidak diunggah ulang); salinan dapat diubah terpisah. File dipindahkan ke sampah Drive hanya bila sudah tidak dipakai materi mana pun.
- **Hapus**: notifikasi yang menautkan materi itu ikut dihapus.

Trainer pendamping di kelas yang sama dapat mengubah materi rekannya. Siswa melihat tanda **Diperbarui** pada materi terbit yang isinya diubah.

## Ujian CBT

**Ujian CBT** (*Computer Based Test*) adalah jenis evaluasi untuk try out dan ujian berpengawas, seperti SKD CPNS/Kedinasan, UTBK SNBT, dan ujian sekolah. Siswa mengerjakannya di HP atau laptop masing-masing.

### Menyusun ujian (trainer & admin)

1. **Evaluasi → Ujian CBT** (atau **Buat evaluasi** lalu pilih jenis *Ujian CBT*). Pilih kelas, isi judul & petunjuk, lalu lampirkan file bila perlu. Cara tercepat: menu **Evaluasi**, kartu **⚡ CBT otomatis dari file soal → Pilih file soal**. Soal langsung tersusun (lihat [CBT otomatis dari file soal](#cbt-otomatis-dari-file-soal-pdf-word-excel-foto)).
2. **Bagian / subtes** (opsional): mis. *TWK, TIU, TKP* atau *PU, PPU, PBM, PK*. Isi **Ambang batas** untuk skor minimal tiap bagian (passing grade). Siswa yang skornya di bawah ambang pada salah satu bagian ditandai **Tidak lolos**.
3. **Soal**: **⚡ Unggah file soal**, **Tempel soal** (klik *Lihat contoh* untuk formatnya), atau tambahkan satu per satu. Ada 5 tipe soal:

   | Tipe | Cara menilai | Format tempel |
   |---|---|---|
   | Pilihan ganda | benar = bobot penuh | `B. 18 Agustus 1945 *` atau baris `Kunci: B` |
   | Pilihan ganda + poin per pilihan (TKP) | poin pilihan yang dipilih; bobot = poin tertinggi | `A. Membantu rekan [5]` |
   | Pilihan ganda kompleks | bobot penuh bila semua pilihan benar dipilih dan tidak ada yang salah | lebih dari satu `*`, atau `Kunci: A, C` |
   | Benar/Salah, juga Ya/Tidak, Sesuai/Tidak sesuai, dan pasangan lain | bobot penuh bila semua pernyataan tepat | `- 2 + 2 = 4 [B]` / `- 3 × 3 = 6 [S]`, atau `[Ya]` / `[Tidak]` |
   | Isian singkat | cocok dengan salah satu jawaban yang diterima. Cara mengetik tidak dipersoalkan: huruf besar/kecil, spasi, titik di akhir, `3,5` = `3.5`, `1.000` = `1000`, `Rp 5.000` = `Rp5000`, `H₂O` = `H2O`, `11, 13` = `11 dan 13` | `Jawaban: 300 \| tiga ratus` |
   | Esai | dinilai trainer (bisa dijawab dengan unggah file) | soal tanpa pilihan & tanpa `Jawaban:` |

   Baris `Bagian: TWK` mengelompokkan soal sesudahnya, `Bobot: 2` mengatur bobot, dan `Pembahasan: …` opsional.

   Alat di setiap soal:
   - **x²** dan **x₂** untuk pangkat & indeks, **√ Rumus** untuk pecahan, akar, limit, matriks, dan sebagainya (ditulis `$\frac{a}{b}$`, dengan templat dan pratinjau);
   - **🖼 Gambar / file**: boleh lebih dari satu gambar per soal. Tulis `[GAMBAR]` atau `[GAMBAR 2]` di pertanyaan, pilihan, atau pembahasan untuk menentukan letaknya, atau ketuk **Letakkan di kursor**. Tanpa tanda itu, gambar tampil di bawah pertanyaan;
   - **✂ Potong dari file**: mengambil gambar dari halaman PDF/foto aslinya dengan menarik kotak;
   - **🔍 Lihat asli**: membandingkan soal dengan aslinya, dan menampilkannya sebagai gambar bila isinya terlalu rumit untuk diketik.

   **🔑 Isi kunci sekaligus** mengisi kunci semua soal dari ketikan `BCADE CBADA`, daftar bernomor, atau file kunci. **👁 Tampilan siswa** membuka ujian seperti yang akan dilihat siswa, tanpa menyimpan jawaban.
4. **Pengaturan → Ujian CBT**:
   - **Token ujian**: klik **Acak**, atau kosongkan bila tanpa token. Token dapat diganti kapan saja di halaman Pantau.
   - **Kunci ujian setelah keluar halaman**: berapa kali siswa boleh meninggalkan halaman (pindah aplikasi/tab) sebelum ujiannya terkunci. `0` = hanya dicatat.
   - **Waktu minimal sebelum selesai**: tombol *Selesai* baru aktif setelah sekian menit.
   - **Kunci ke satu perangkat**: ujian hanya dapat dilanjutkan di HP/laptop tempat siswa memulai, kecuali pengawas mengizinkan pindah perangkat.
   - **Tiap bagian punya waktu sendiri** (seperti UTBK): bagian dikerjakan berurutan dengan waktunya masing-masing. Bagian yang ditutup atau habis waktunya tidak dapat dibuka lagi, dan durasi total dihitung otomatis.
   - **Acak urutan soal / pilihan jawaban**, **Tampilkan kunci & pembahasan**, dan **Sembunyikan nilai sampai diumumkan**.
     Pilihan jawaban tidak diacak bila isinya menunjuk huruf: *"A dan B benar"*, label gambar `A`, `B`, `C`, atau petunjuk *"pilihlah A jika …"*. *"Semua benar"* dan *"Tidak ada yang benar"* tetap di tempatnya. Bila pembahasan menyebut huruf (*"jawabannya C"*), hasil ujian tampil dalam urutan asli agar hurufnya cocok.
   - **Dibuka mulai** & **Tenggat**: setelah tenggat ujian tidak dapat dimulai, dan yang masih mengerjakan dikumpulkan otomatis.

### CBT otomatis dari file soal (PDF, Word, Excel, foto)

Unggah file soal di menu **Evaluasi**; sistem membaca isinya dan mengubahnya menjadi soal CBT. Anda tinggal memeriksa, menyimpan, dan menerbitkan.

1. Menu **Evaluasi**, kartu **⚡ CBT otomatis dari file soal → Pilih file soal**. Di dalam editor: **⚡ Unggah file soal**, atau **seret** filenya ke kartu *Soal*. Boleh memilih beberapa file sekaligus (mis. foto tiap halaman, atau naskah soal + file kunci).
2. Dalam beberapa detik muncul ringkasan, misalnya *"40 soal terbaca: 35 pilihan ganda · 5 esai; kunci dibaca dari daftar kunci jawaban; 3 gambar ikut dipasang di soalnya"*. Di bawahnya ada **Bentuk soal yang dikenali**, lengkap dengan nomor soalnya. Bila ada yang keliru, ganti **Bentuk** di soal itu; pilihan dan kuncinya ikut menyesuaikan.
3. Bila editor sudah berisi soal, pilih **Tambahkan di akhir** atau **Ganti semua soal**. Hasilnya dapat dibatalkan dengan **Batalkan impor**.
4. Soal yang perlu diperiksa (mis. kuncinya tidak ditemukan) ditandai **kuning**. Bandingkan dengan **🔍 Lihat asli**, lengkapi, lalu lihat hasilnya dengan **👁 Tampilan siswa**.
5. Pilih kelas, **Simpan evaluasi**, lalu terbitkan. Sebelum diterbitkan, CBT ini masih draf dan tidak terlihat siswa.

**File soal yang sudah telanjur diunggah sebagai lampiran** tidak perlu diunggah lagi. Di daftar Evaluasi, evaluasi yang lampirannya berupa file soal punya tombol **⚡ Jadikan CBT**; file diambil langsung dari Google Drive.
- *Tugas/latihan*, dan kuis yang sudah dikerjakan siswa, tetap seperti semula. CBT-nya dibuat sebagai evaluasi baru.
- *Kuis* yang belum berisi soal langsung menjadi Ujian CBT.
- File soal yang dilampirkan ke kuis tanpa soal juga langsung dibaca saat itu juga. Lampiran yang ternyata bukan soal (silabus, tata tertib) tetap menjadi lampiran.

**File soal asli disimpan khusus untuk staf.** File yang dibaca tersimpan di Google Drive sebagai *File sumber soal*. Isinya bisa memuat kunci, jadi tidak pernah tampil di halaman siswa dan tidak dibagikan lewat tautan.

**Format file yang dapat dibaca**

| File | Cara dibaca |
|---|---|
| PDF hasil ketikan (teksnya bisa disorot) | langsung di browser: satu atau dua kolom, pangkat/indeks, pecahan & akar, tabel, serta gambar dan diagram yang dipotong dari halamannya |
| Word `.docx` dan Word lama `.doc` | langsung di browser: nomor otomatis Word, tabel, gambar, pangkat/indeks (x², H₂O), rumus Equation, warna sorot & huruf tebal |
| Excel `.xlsx`, `.csv` | langsung di browser: baris judul kolom `No · Soal · A · B · C · D · E · Kunci · Pembahasan · Bobot · Bagian · Bentuk` (atau `Tipe`). Tiap lembar (sheet) berjudul kolom menjadi satu bagian. Tabel CBT Try Out lama (`Jenis`, `Teks Soal`, `URL Gambar Soal`, `Opsi A`–`Opsi E`, `Kunci Jawaban`, `Pembahasan Ringkas`) juga dikenali |
| PDF hasil scan, foto soal `.jpg` `.png` | tulisannya dibaca dengan OCR [Google Drive milik lembaga](#pembaca-google-drive-ocr), halaman demi halaman. Hasilnya bergantung pada ketajaman foto, jadi periksa kembali |
| `.odt`, `.rtf`, halaman web | dikonversi lewat Google Drive milik lembaga |
| Teks `.txt` | sama seperti **Tempel soal** |

**Browser untuk trainer**: Chrome atau Edge versi 94 ke atas membaca semuanya langsung, termasuk Chrome 109 (versi terakhir untuk Windows 7/8). iPhone/iPad perlu iOS 16.4 ke atas (perkiraan dari fungsi yang dipakai; belum diuji di perangkatnya). Di browser yang lebih lama, PDF otomatis dibaca lewat [Google Drive milik lembaga](#pembaca-google-drive-ocr), sedangkan Word dan Excel tetap dibaca langsung. Siswa dapat mengerjakan ujian di browser yang lebih lama lagi (diuji mulai Chrome 69).

**Yang dikenali otomatis**

- **Judul, mata pelajaran, waktu, dan petunjuk** dari kop soal (mis. `Mata Pelajaran : Matematika`, `Waktu : 90 menit`). Isian yang masih kosong di formulir terisi sendiri.
- **Nomor soal** `1.` `1)` `Soal 1:` atau penomoran otomatis Word. Daftar bernomor di dalam soal (pernyataan 1), 2), 3)) tetap menjadi bagian soal.
- **Pilihan jawaban** `A.` `a)` `(A)`, baik satu baris per pilihan maupun sebaris (`A. 4  B. 5  C. 6`).
- **Kunci jawaban**, dengan salah satu cara berikut:
  - tanda `*` atau ✓ di pilihan yang benar;
  - pilihan yang **disorot**, **diwarnai**, **ditebalkan**, atau **digarisbawahi**;
  - baris `Kunci: B` atau `Jawaban: B` di bawah soal;
  - daftar **KUNCI JAWABAN** di akhir dokumen (`1. B 2. A 3. C …` atau tabel nomor-kunci).
- **Bentuk soal**: lihat [tabel di bawah](#bentuk-soal-yang-dikenali). Poin `[1]`…`[5]` di akhir pilihan berarti TKP.
- **Bagian/subtes**: baris `Bagian: TWK`, judul bab (Heading), atau `I. PILIHAN GANDA` / `II. URAIAN`.
- **Wacana/bacaan** untuk beberapa soal (`Bacalah teks berikut untuk soal nomor 3–5`) ikut ditampilkan di setiap soal tersebut.
- **Gambar** dipasang di soalnya, termasuk gambar yang menjadi pilihan jawaban. **Rumus** ditulis ulang sebagai rumus; yang terlalu rumit dipasang sebagai potongan gambar.
- Skor `(skor 2)` atau baris `Bobot: 2` menjadi bobot soal.

Klik **Unduh templat Word** (di kartu *Soal* yang masih kosong) untuk contoh dokumen yang pasti terbaca sempurna.

#### Bentuk soal yang dikenali

| Bentuk | Dikenali dari | Contoh kunci |
|---|---|---|
| Pilihan ganda | pilihan A, B, C … dengan satu jawaban | `Kunci: B`, pilihan bertanda `*`, atau `1. B 2. C` di daftar kunci |
| Pilihan ganda kompleks | kunci lebih dari satu, kotak ☐, atau kalimat *"pilih semua jawaban yang benar"*, *"pilih dua jawaban"*, *"jawaban benar lebih dari satu"* | `Kunci: A, C`, `A dan C`, beberapa `*`, atau ☑ |
| Benar/Salah | *"Tentukan benar atau salah …"*, `(B/S)` atau `(....)` di dekat pernyataan, tabel *Pernyataan \| Benar \| Salah*. Berlaku juga untuk Ya/Tidak, Sesuai/Tidak sesuai, Setuju/Tidak setuju, Fakta/Opini, dan dua kategori lain di kepala tabel | `Kunci: B, S, B`, `(1) Benar (2) Salah`, `→ Benar`, atau ✓ di tabelnya |
| Isian singkat | kalimat rumpang (`....` atau `____`) atau pertanyaan tanpa pilihan yang kuncinya pendek | `Jawaban: 300 \| tiga ratus`, `Soekarno / Bung Karno`, `4 (empat)` |
| Esai | *"Jelaskan …"*, *"Mengapa …"*, *"Uraikan …"* tanpa pilihan. Kuncinya, termasuk yang beberapa baris, masuk ke pembahasan | `Kunci: …` atau `Pedoman penskoran: …` |

- **Keterangan bentuk di naskah selalu dipakai**: judul bagian (`B. PILIHAN GANDA KOMPLEKS`), label pada soal (`[Benar/Salah]`, `Soal 3 (Isian Singkat)`), atau petunjuk bernomor (*"Soal nomor 6–10 adalah isian singkat"*). Bila petunjuk umum berbeda dengan susunan soalnya, susunan soal yang diikuti. Perintah berbahasa Inggris juga dikenali (*"Circle the correct answer"*, *"Write T if … F if …"*, *"Fill in the blanks"*).
- **Nomor soal** boleh ditulis `1.`, `1)`, `Soal 1`, atau `Pertanyaan 1`. Naskah tanpa nomor yang setiap soalnya diawali `Soal: …` atau `Pernyataan: …` juga terbaca. Nomor yang mulai lagi dari 1 di tiap bagian dan kunci per bagian (`A. 1. b 2. c`, `B. 1. B 2. S`) dipasangkan dengan bagiannya.
- **Daftar kunci** boleh bernomor (`1. B 2. A, C 3. Paris`), per rentang (`1–5: BACAB`), atau tanpa nomor bila jumlahnya sama dengan jumlah soal (`B A C A B`).
- **Soal beranak** `a.`, `b.`, `c.` yang berisi pertanyaan tetap satu soal, bukan pilihan jawaban. Isian dengan beberapa tempat kosong dijawab berurutan, dipisah koma.
- **Kartu soal** (*Kompetensi Dasar*, *Indikator*, *Level Kognitif*, *Nomor Soal*, *Bentuk Soal*, *Butir Soal*, *Kunci*) dibaca sebagai soal; keterangan kompetensi dan indikatornya tidak ikut tampil. Tabel kisi-kisi dilewati.
- **Salinan dari ChatGPT, Gemini, atau Google Docs** boleh langsung ditempel di **Tempel soal**: tanda `**`, `###`, dan tabel `| … |` dirapikan sendiri. Tabel yang disalin dari Word dan Excel juga terbaca.
- **Pilihan yang huruf A–E-nya hilang** saat disalin tetap dikenali dari kuncinya, dari judul bagian pilihan ganda, atau bila sesudah kalimat rumpang hanya ada beberapa kata pendek.
- **Soal menjodohkan** belum ada bentuknya di CBT. Soalnya ditandai kuning agar diubah, misalnya menjadi Benar/Salah atau isian singkat.

Contoh penulisan tiap bentuk: klik **Lihat cara menulisnya** di kartu *Soal* yang masih kosong, atau **Cara menulis tiap bentuk** di ringkasan hasil baca.

#### Pembaca Google Drive (OCR)

Hasil scan dan foto soal dibaca oleh layanan **Drive API** di akun Google pemasang LMS. Admin melihat keadaannya di **Pengaturan & Otomasi → Pembaca Google Drive**.
- Bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur, layanan ini dinyalakan sendiri setelah server diperbarui ke versi 1.13.
- Bila keadaannya tetap *Belum aktif*, nyalakan sekali dengan akun pemasang: buka editor Apps Script, klik **+** di samping **Layanan**, pilih **Drive API**, klik **Tambahkan**, lalu tekan **Periksa lagi** di LMS. Bila *Drive* sudah ada di daftar Layanan, hapus dulu (**⋮ → Hapus**), lalu tambahkan lagi.

Tanpa layanan ini, PDF hasil ketikan, Word, dan Excel tetap terbaca. Layanan yang sama dipakai untuk unggahan di atas 10 MB.

Pembacaan soal memakai aturan di aplikasi dan OCR Google Drive, **bukan AI generatif**. [Ketentuan Gemini API](https://ai.google.dev/gemini-api/terms) melarang pemakaiannya di aplikasi yang ditujukan untuk, atau kemungkinan besar diakses, orang berusia di bawah 18 tahun, sedangkan LMS ini dipakai siswa.

**Batas dan saran**
- Ukuran file soal tidak dibatasi. File di atas 10 MB dikirim bertahap ke Google Drive.
- Gambar yang digambar langsung di Word (*Shapes*, *SmartArt*) dan rumus *MathType*/*Equation 3.0* lama tidak dapat ditampilkan browser. **Simpan dokumennya sebagai PDF, lalu unggah PDF-nya**: gambar dan rumus itu dipotong dari halamannya. Bila diunggah sebagai Word, soalnya ditandai kuning.
- Naskah `.pptx` dan `.xls` lama perlu disimpan sebagai PDF atau `.xlsx` lebih dulu.
- Hasil terbaik: satu nomor per soal, pilihan A–E yang jelas, dan daftar **KUNCI JAWABAN** di akhir atau file terpisah.

### Mengerjakan (siswa)

Siswa membuka **Evaluasi → nama ujian**, memeriksa data peserta & tata tertib, mengisi token, lalu menekan **Mulai ujian**. Selama ujian, menu aplikasi disembunyikan dan layar menampilkan:
- satu soal per layar dengan tombol **Sebelumnya / Berikutnya** dan **Ragu-ragu**. Tampilannya mengikuti CBT Try Out Nura: *Soal No.* dan *Bobot* di atas, gambar di tempatnya (ketuk untuk memperbesar), bulatan huruf A–E, tombol **Benar/Salah** per pernyataan, dan bilah *N dari M soal terjawab*;
- panel **Daftar soal** (di HP: tombol **☰ Soal**) dengan warna *dijawab / ragu-ragu / belum*;
- sisa waktu mengikuti jam server, dengan peringatan 5 menit dan 1 menit sebelum habis;
- ukuran huruf **A− / A+** dan lampiran ujian (gambar dapat diperbesar).

Jawaban langsung tersimpan di perangkat, lalu dikirim ke server setiap beberapa detik. Bila internet putus, siswa tetap dapat mengerjakan dan jawabannya terkirim saat koneksi kembali. Bila halaman tertutup, ujian dapat dilanjutkan dari menu Evaluasi selama waktunya belum habis. Saat waktu habis, jawaban yang tersimpan dikumpulkan otomatis.

Sebelum mengakhiri ujian, siswa melihat jumlah soal terjawab, ragu-ragu, dan belum dijawab. Sesudahnya tampil jumlah **Benar/Salah/Kosong** dan pembahasan yang dapat disaring, sesuai pengaturan ujian.

Setiap kali siswa meninggalkan halaman ujian, muncul peringatan dan pelanggaran tercatat. Bila batasnya tercapai, layar terkunci sampai pengawas membuka kuncinya. Waktu tetap berjalan dan jawaban tetap tersimpan.

### Pantau ujian (pengawas)

**Evaluasi → Pantau** (juga ada di halaman Ubah dan Hasil) diperbarui otomatis setiap 15 detik:
- **token** berukuran besar (tombol **Tampilkan besar** untuk proyektor), **Salin**, dan **Ganti token**;
- jumlah peserta *belum mulai, mengerjakan, terkunci, selesai*, dengan saringan dan pencarian nama;
- per siswa: progres (terjawab/ragu-ragu), sisa waktu, bagian yang sedang dikerjakan, catatan keluar halaman, dan kapan terakhir aktif (*mungkin offline* bila lebih dari 2 menit);
- tindakan: **Buka kunci**, **Pindah perangkat**, **+ Waktu** (1–180 menit untuk siswa tertentu), **Akhiri** (jawaban tersimpan langsung dikumpulkan), dan **Akhiri semua**.

### Hasil

Halaman **Hasil** menampilkan skor total dan skor tiap bagian (merah bila di bawah ambang), status **Lolos/Tidak lolos ambang**, jumlah pelanggaran, keterangan *Waktu habis* atau *Diakhiri pengawas*, dan analisis butir soal (untuk isian singkat: jawaban siswa terbanyak, berguna untuk menambah variasi jawaban benar). **Ekspor ke Google Sheets** ikut memuat kolom skor per bagian, kelulusan ambang batas, dan pelanggaran.

Bila **Sembunyikan nilai** aktif, siswa hanya melihat bahwa jawabannya sudah terkumpul. Setelah esai dinilai, klik **Umumkan nilai** di halaman Hasil. Siswa yang sudah mengumpulkan dapat dikabari lewat notifikasi berisi tombol **Lihat hasil**.

> Pengawasan CBT di browser bersifat **mencatat dan mencegah**, bukan mustahil diakali. Aplikasi mendeteksi saat siswa berpindah aplikasi/tab, tetapi tidak dapat mencegah foto layar, perangkat kedua, atau bantuan orang lain. Untuk ujian penting, tetap adakan pengawasan di ruang ujian.

## Notifikasi

Menu **Notifikasi** (semua peran) berisi pesan dari trainer & admin serta pemberitahuan otomatis. Jumlah pesan baru tampil sebagai lencana merah di menu, di lonceng kanan atas (HP), dan di judul tab browser. Pesan terbaru juga muncul sebagai pita di **Beranda**. Saat LMS terbuka, pesan baru muncul sebagai kotak kecil di pojok layar: seketika di perangkat yang notifikasi langsungnya aktif, dan sekitar 30 detik kemudian di perangkat lain. Saat LMS ditutup, pesan baru langsung muncul di [aplikasi Android](#notifikasi-di-hp), atau sebagai [notifikasi push](#notifikasi-push-iphone-komputer--browser) di iPhone/iPad (dari Layar Utama), Chrome, Edge, Firefox, dan Safari.

### Mengirim notifikasi (trainer & admin)

1. Buka **Notifikasi → Kirim**.
2. Pilih penerima:
   - **Trainer**: kelas yang diampunya (siswa kelas itu dan trainer lain yang mengajar di kelas itu).
   - **Admin**: *Semua pengguna*, *Per peran* (semua siswa / trainer / admin), *Per kelas*, atau *Orang tertentu* (cari nama).
3. Tulis judul & pesan, atau ketuk salah satu isian cepat:
   - **🗓️ Jadwal hari ini / Jadwal besok** (pilih satu kelas lebih dulu): judul & pesan diisi dari jadwal kelas itu, lengkap dengan jam, mapel, ruang, trainer, dan catatan. Judulnya otomatis menjadi *Jadwal malam ini* bila semua pertemuan mulai pukul 18.00 atau lebih.
   - Contoh **Kelas libur**, **Pengingat tugas**, dan **Pindah ruang**: ganti bagian dalam [kurung siku].
4. (Opsional) **Tombol di notifikasi** mengarahkan siswa ke menu Jadwal, Materi, Evaluasi, Nilai, atau PTS.
5. **Waktu kirim**: *Sekarang*, atau *Jadwalkan…* hingga 30 hari ke depan. Pesan terjadwal baru terlihat penerima pada waktunya.
6. (Opsional, kirim per kelas) **Teruskan juga ke grup WhatsApp kelas**. Pilihan ini tampil bila [WhatsApp](#pengingat-jadwal-ke-grup-whatsapp) sudah tersambung. Trainer boleh memakainya kecuali dimatikan admin di **Pengaturan & Otomasi → Notifikasi**.

Jalan pintas: tombol **🔔 Kabari** pada jadwal trainer, dan **🔔 Kirim notifikasi** di menu pertemuan (**Jadwal & Rotasi → Lainnya**). Keduanya membuka formulir dengan jadwal kelas pada tanggal itu sudah terisi.

Tab **Terkirim** menampilkan jumlah penerima yang sudah melihat (*Dilihat 12/30*) dan status WhatsApp. **Tarik** menghapus notifikasi dari aplikasi semua penerima dan membatalkan pesan WhatsApp yang belum terkirim. Pesan WhatsApp yang sudah terkirim tidak dapat ditarik. Trainer hanya dapat menarik pesannya sendiri; admin dapat menarik semua.

### Pemberitahuan otomatis

| Kejadian | Penerima |
|---|---|
| Admin mengubah jam/tanggal/ruang/trainer, membatalkan, mengaktifkan kembali, atau menambah pertemuan dengan centang **🔔 Beri tahu kelas lewat notifikasi aplikasi** (otomatis tercentang untuk pertemuan 14 hari ke depan) | siswa & trainer kelas itu |
| Trainer/admin menyimpan, menerbitkan, atau menyalin materi dengan centang **🔔 Beri tahu siswa** | siswa & trainer lain di kelas materi itu |
| Siswa mengajukan PTS | semua admin |
| Admin menjadwalkan, mengubah, menolak, atau membatalkan PTS | siswa yang meminta dan trainer PTS (termasuk trainer lama bila diganti) |
| Admin [mengunggah jadwal](#unggah-jadwal-dari-excel-asc-timetables) dengan centang **Kirim jadwal ke siswa** | siswa di setiap kelas yang jadwalnya baru atau berubah, dan siswa yang baru masuk ke kelas lainnya; trainer bila dicentang |
| Pertemuan kelas/PTS akan dimulai dalam 3 jam ([pengingat les](#pengingat-les-otomatis-3-jam-sebelum-kelas)) | siswa kelas itu (atau siswa PTS) & trainer pengajarnya |

Bagi pengguna baru, notifikasi yang dikirim sebelum akunnya dibuat tidak dihitung sebagai pesan baru. Notifikasi dihapus otomatis setelah 90 hari (dapat diubah menjadi 30–365 hari di **Pengaturan & Otomasi → Notifikasi**).

### Pengingat les otomatis (3 jam sebelum kelas)

Sejak versi 1.10, setiap pertemuan diingatkan otomatis lewat notifikasi aplikasi **3 jam sebelum dimulai**. Contoh yang diterima siswa:

> ⏰ **Pengingat les hari ini pukul 16:00 — X IPA 1**  
> Kelas X IPA 1 dimulai 3 jam lagi (hari ini, pukul 16:00).  
> • 16:00–17:30 · Matematika  
>    📍 Ruang 1 (Lantai 2) · 👤 Mr. Miswar  
>    📝 Bawa kalkulator
>
> Mohon hadir tepat waktu dan membawa perlengkapan belajar.

- **Penerima:** siswa aktif di kelas itu dan trainer pengajar pertemuan tersebut. Sesi PTS diingatkan ke siswa & trainer PTS saja. Admin tidak ikut menerima.
- **Cara kerja:** sejak versi 1.12, pengingat dikirim **tepat pada waktunya** dan langsung muncul di HP walau aplikasi ditutup. Pemicu Apps Script `otomasiPengingat` memeriksa jadwal setiap 10 menit, lalu memasang pemicu sekali jalan (`otomasiTepatWaktu`) untuk pengingat atau pesan terjadwal berikutnya. Bila Google terlambat menjalankan pemicu itu, pengingat dikirim pada putaran 10 menit berikutnya.
- **Tidak dobel & mengikuti perubahan:** setiap pertemuan hanya diingatkan sekali. Pertemuan yang **dibatalkan** tidak diingatkan. Pertemuan yang **dipindah** diingatkan lagi sesuai waktu barunya. Pertemuan kelas yang sama yang berurutan (jeda paling lama 30 menit) digabung dalam satu pengingat.
- **Pengaturan (admin):** buka **Notifikasi → ⏰ Pengingat les**. Di sana admin dapat menyalakan/mematikan pengingat, memilih waktunya (30 menit sampai 24 jam sebelum kelas; bawaan 3 jam), dan memilih apakah trainer ikut menerima. Halaman yang sama menampilkan **Jadwal pengingat** 2 hari ke depan (*Terjadwal*, *Terkirim* beserta jumlah yang sudah melihat, *Sudah dimulai*). Tombol **Periksa & kirim sekarang** mengirim pengingat yang sudah jatuh tempo saat itu juga.
- **Pemicu terpasang otomatis:** setelah kode versi 1.10 diterapkan, pemicu dipasang saat admin membuka **Beranda** atau **Notifikasi → ⏰ Pengingat les**, atau saat `setup` dijalankan. Bila kotak hijau *"Berjalan otomatis setiap 10 menit"* belum tampil, klik **Simpan** sekali di halaman itu dan berikan izin bila Google memintanya.
- Pengingat ke **grup WhatsApp** kelas tetap diatur terpisah di menu [WhatsApp](#pengingat-jadwal-ke-grup-whatsapp). Keduanya memakai pemicu yang sama.

### Notifikasi di HP

- **Aplikasi Android (1.6.0 ke atas):** pesan baru & pengingat les **langsung** muncul dan berbunyi di bilah notifikasi HP, juga saat aplikasi ditutup atau HP tidur. Server LMS mengirimnya lewat layanan Google Play di HP, tanpa akun atau proyek Firebase. Mengetuk notifikasi membuka menu Notifikasi. Notifikasi langsung aktif sendiri setelah login. Saat pertama dibuka, Android 13 ke atas meminta izin **Izinkan notifikasi**. Bila izin ditolak, menu Notifikasi menampilkan cara mengaktifkannya kembali. Notifikasi HP berhenti saat pengguna keluar (logout).
  - **⚡ Uji** di baris **Notifikasi langsung** (daftar periksa di menu Notifikasi): aplikasi tertutup sendiri, lalu server mengirim pesan uji sungguhan. Baris itu juga menampilkan kapan push terakhir tiba dan berapa detik setelah dikirim server.
  - **Cadangan:** pesan tetap diperiksa **sekitar setiap 10 menit** lewat alarm Android, untuk HP tanpa layanan Google Play (mis. Huawei baru) dan bila push terhalang. Pesan yang sama tidak muncul dua kali.
  - **Yang menghalangi notifikasi langsung:** tombol *Paksa berhenti* di Setelan HP dan baterai Nura LMS yang diatur *Dibatasi*. Buka aplikasinya sekali lagi, atau ubah baterainya menjadi *Tidak dibatasi*.
  - **Aplikasi 1.5.0 ke bawah** belum mengenal notifikasi langsung: pesan hanya diperiksa sekitar setiap 10 menit (1.3.0 ke bawah: 15 menit), jadi notifikasi dapat tiba beberapa menit setelah dikirim. Pasang APK terbaru sekali di setiap HP.
- **Agar tetap berbunyi saat aplikasi ditutup (aplikasi Android 1.2.0 ke atas):** penghemat baterai Android dan pengelola aplikasi bawaan beberapa merek HP dapat menghentikan Nura LMS begitu aplikasi ditutup. Akibatnya notifikasi baru muncul saat aplikasi dibuka lagi. Karena itu:
  - Sekali setelah login, aplikasi menawarkan **Notifikasi saat aplikasi ditutup**. Pilih **Izinkan**, lalu **Izinkan** lagi pada jendela Android *"Izinkan aplikasi selalu berjalan di latar belakang?"*. Di HP Xiaomi/Redmi/POCO, OPPO, realme, OnePlus, vivo/iQOO, Huawei/Honor, ASUS, Infinix/Tecno/itel, aplikasi juga mengajak membuka **Mulai otomatis (Autostart)**. Aktifkan Nura LMS di sana.
  - Menu **Notifikasi** menampilkan daftar periksa **Notifikasi HP**: izin notifikasi, bunyi notifikasi, notifikasi langsung, berjalan di latar belakang, dan Mulai otomatis (HP merek tertentu). Langkah yang belum beres bertanda ⚠️ dan punya tombol yang langsung membuka Setelan HP yang tepat. Daftar ini juga memberi tahu bila HP sedang mode getar/senyap atau *Jangan Ganggu*.
  - Tombol **🔔 Coba notifikasi HP** menampilkan notifikasi percobaan dengan bunyi dan tampilan yang sama seperti pesan yang datang saat aplikasi ditutup.
  - **Pemantau pesan** (aplikasi 1.4.0 ke atas, menyala sejak awal): notifikasi kecil tanpa bunyi *"Nura LMS memantau pesan baru"* yang menjaga Android dan pengelola baterai HP (Xiaomi, OPPO, vivo, Infinix, dll.) tidak menghentikan Nura LMS saat ditutup. Pemantau pesan dapat dimatikan di daftar periksa (tombol **Matikan**), tetapi di sebagian HP notifikasi lalu bisa terlambat atau tidak datang. Notifikasi kecil itu dapat disembunyikan tanpa mematikan pemantaunya: tekan lama notifikasinya, lalu matikan kategori *Pemantau pesan*.
  - Daftar periksa aplikasi 1.4.0 juga memeriksa izin **Alarm & pengingat** (Android 12) dan **Penghemat Data** (pemeriksaan lewat data seluler saat aplikasi ditutup), serta menampilkan versi aplikasi dan merek/tipe HP di bagian bawahnya: sertakan tangkapan layar daftar ini saat melaporkan notifikasi yang tidak datang.
  - **⏱ Uji saat aplikasi ditutup** (aplikasi 1.3.0 ke atas) menguji pemeriksaan cadangan: aplikasi tertutup sendiri, lalu sekitar 1 menit kemudian Android menjalankan pemeriksaan ke server dan menampilkan notifikasi uji yang berbunyi. Sejak aplikasi 1.5.0, notifikasi **"⏱ Uji berjalan"** langsung muncul begitu alarm uji berbunyi (bukti Nura LMS berjalan walau ditutup), lalu berganti menjadi hasilnya (**"Uji berhasil"** atau sebab gagalnya) tanpa berbunyi lagi. Bila tidak ada notifikasi dalam 3 menit, HP menghentikan Nura LMS saat ditutup; selesaikan langkah bertanda ⚠️/ℹ️. Daftar periksa juga mencatat **kapan pemeriksaan terakhir berjalan saat aplikasi ditutup** dan sebabnya bila gagal (mis. tidak ada internet, sesi login berakhir), dan—di Android 11 ke atas—**kapan dan mengapa HP menghentikan Nura LMS** (mis. *dihentikan paksa* karena digeser dari daftar aplikasi terbaru).
  - **📋 Laporan** (aplikasi 1.5.0 ke atas, di bawah daftar periksa): laporan notifikasi untuk dikirim ke pengelola LMS bila notifikasi tetap tidak datang. Isinya pengaturan HP yang memengaruhi notifikasi (izin, kanal & volume, baterai *Dibatasi*, kelompok standby Android, Penghemat Baterai/Data, alarm tepat waktu, Pemantau pesan), hasil uji, proses aplikasi yang dihentikan HP beserta alasannya, dan **riwayat** ±150 kejadian terakhir (aplikasi dibuka/ditutup, push yang tiba beserta jedanya, alarm & uji berbunyi, hasil setiap pemeriksaan ke server, notifikasi yang ditampilkan, aplikasi digeser dari daftar aplikasi terbaru). Ketuk **Salin** lalu tempel di chat, atau **Bagikan**. Laporan tidak memuat token login, alamat server, atau isi pesan.
  - **Pengirim tidak menerima notifikasinya sendiri.** Untuk mencoba pesan sungguhan, kirim dari akun lain (mis. admin di komputer) ke akun yang login di HP, dengan aplikasi di HP ditutup.
- **Memperbarui aplikasi Android:** aplikasi tidak memperbarui dirinya sendiri. Bila ada rilis baru, LMS di dalam aplikasi menampilkan **📲 Aplikasi Android versi … tersedia** beserta tombol **Unduh & pasang**. Pasang di atas aplikasi lama: login dan data tetap. Bila Android menolak dengan *"Aplikasi tidak terpasang"*, hapus aplikasi lama lalu pasang lagi.
- **Browser HP Android (Chrome, Edge, Firefox, Samsung Internet):** di menu Notifikasi, ketuk **Aktifkan notifikasi push** (versi 1.11 ke atas). Menu yang sama juga menawarkan tombol **Unduh aplikasi** Android.
- **Browser komputer/laptop & aplikasi yang dipasang dari GitHub Pages:** di menu Notifikasi, klik **Aktifkan notifikasi push**. Pesan baru dan pengingat les muncul sebagai notifikasi sistem walaupun tab LMS ditutup, selama browsernya berjalan. Browser yang belum mendukung push menawarkan **Aktifkan** untuk notifikasi selama tab LMS terbuka (diperiksa sekitar setiap 3 menit). Tampilan dari alamat `script.google.com` tidak dapat meminta izin ini; gunakan alamat GitHub Pages.
- **iPhone/iPad (iOS/iPadOS 16.4 ke atas):** pesan baru & pengingat les muncul di layar kunci walaupun LMS ditutup, asalkan LMS dibuka dari **ikon Layar Utama** dan notifikasi push diaktifkan. Langkahnya di [Notifikasi push](#notifikasi-push-iphone-komputer--browser). Di iOS yang lebih lama, notifikasi hanya tampil saat LMS dibuka (lencana, pita, kotak kecil).

### Notifikasi push (iPhone, komputer & browser)

Sejak versi 1.11, server LMS mengirim **notifikasi push** lewat layanan push bawaan Apple, Google, Mozilla, dan Microsoft. Pesan baru dan pengingat les muncul di layar kunci iPhone/iPad, bilah notifikasi HP Android, atau pojok layar komputer, **seketika dan walaupun Nura LMS sedang ditutup**. Gratis, tanpa akun Apple Developer dan tanpa aplikasi dari App Store.

**iPhone/iPad** (perlu iOS/iPadOS **16.4 atau lebih baru**, lihat *Pengaturan → Umum → Mengenai → Versi iOS*):

1. Buka `https://nuraeducation.github.io/lms/` di **Safari**, ketuk **Bagikan** (di iOS 26: **•••** lalu **Bagikan**), pilih **Tambahkan ke Layar Utama**, biarkan **Buka sebagai Apl Web** aktif, lalu **Tambah**.
2. Buka **Nura LMS dari ikon di Layar Utama** (bukan dari tab Safari), lalu masuk.
3. Buka menu **Notifikasi**, ketuk **Aktifkan notifikasi push**, lalu pilih **Izinkan**.
4. Ketuk **Kirim uji**, lalu kunci layar. Dalam beberapa detik muncul notifikasi *"🔔 Uji notifikasi push"*.

Di Safari biasa (bukan dari ikon Layar Utama), menu Notifikasi menampilkan tombol **Cara memasang**: Apple hanya mengizinkan notifikasi push untuk aplikasi web yang dibuka dari Layar Utama.

**Komputer & browser HP Android** (Chrome, Edge, Firefox, Safari di Mac, Samsung Internet): buka LMS dari alamat GitHub Pages, menu **Notifikasi → Aktifkan notifikasi push → Izinkan**.

Hal yang perlu diketahui:

- **Kapan tiba:** pesan yang dikirim *Sekarang*, pemberitahuan materi/jadwal/PTS, dan notifikasi uji dikirimi push seketika. Sejak versi 1.12, pesan terjadwal dan [pengingat les](#pengingat-les-otomatis-3-jam-sebelum-kelas) juga dikirimi push tepat pada waktunya (bila pemicu Google terlambat: pada putaran 10 menit berikutnya). Admin tidak perlu memasang apa pun: pemicu dipasang otomatis saat perangkat pertama mengaktifkan push.
- **Isi pesan ikut di dalam push dan hanya terbaca di perangkat penerima** (versi 1.12 ke atas), sehingga langsung tampil tanpa menunggu jawaban server. Server mengenkripsinya khusus untuk perangkat itu; Apple, Google, Mozilla, dan Microsoft hanya meneruskan data yang tidak dapat mereka baca. Perangkat yang mengaktifkan push sebelum versi 1.12 beralih sendiri saat LMS dibuka berikutnya; sampai saat itu perangkat menerima "ketukan" kosong dan mengambil isinya dari server. Pesan yang sama tidak dimunculkan dua kali.
- **Per perangkat & per akun:** aktifkan di setiap perangkat (paling banyak 10 perangkat per akun). Keluar dari akun atau **Matikan** menghentikan push di perangkat itu. Bila akun lain masuk di perangkat yang sama, push untuk akun sebelumnya dihentikan.
- **Bila sesi login berakhir sendiri** (14 hari setelah login), notifikasi tetap muncul lengkap; LMS meminta login lagi saat dibuka. Bila sandi diganti atau akun dinonaktifkan, perangkat yang sesinya diakhiri berhenti menerima notifikasi sampai login lagi.
- **Tidak muncul?** Ketuk **Kirim uji**: hasilnya (*diterima layanan push* atau *ditolak* beserta kodenya) tampil di kartu notifikasi push.
  - *Diterima*, tetapi tidak ada notifikasi di iPhone: periksa *Pengaturan → Notifikasi → Nura LMS* (Izinkan Notifikasi, Layar Kunci, Bunyi), mode **Fokus/Jangan Ganggu**, dan *Ringkasan Terjadwal*.
  - *Ditolak*: ketuk **Matikan**, lalu **Aktifkan notifikasi push** lagi.
  - Izin terblokir: iPhone *Pengaturan → Notifikasi → Nura LMS → Izinkan Notifikasi*; komputer: ikon 🔒 di samping alamat situs → **Notifikasi → Izinkan**, lalu muat ulang.
  - Kartu menulis *"memerlukan server LMS versi 1.11.0"*: admin perlu [memperbarui server](#pembaruan-otomatis-sekali-atur-bisa-dari-hp).
- **Tidak tersedia** di tampilan alamat `script.google.com`, aplikasi Android (di sana [notifikasi langsung](#notifikasi-di-hp) aktif sendiri), dan aplikasi iPhone dari App Store/TestFlight (WKWebView tidak mendukung push). Di iPhone, gunakan ikon Layar Utama.

### Bunyi notifikasi

Sejak versi 1.10.1, notifikasi baru **berbunyi**:

| Keadaan | Bunyi |
|---|---|
| LMS sedang terbuka (web, aplikasi Android/iPhone) | Nada singkat untuk pesan baru, nada lebih panjang (dua kali) untuk ⏰ pengingat les, dan HP bergetar bila dapat. Pesannya juga tampil di kotak kecil di bawah layar. |
| Aplikasi Android ditutup | Notifikasi HP memakai **nada notifikasi HP**, bergetar, dan muncul di bagian atas layar. Pengingat les memakai kanal sendiri, **Pengingat les**, jadi nadanya dapat dibedakan di *Setelan HP → Aplikasi → Nura LMS → Notifikasi*. |
| Browser komputer dengan notifikasi perangkat aktif, tab LMS tidak sedang dilihat | Bunyi notifikasi sistem (Windows/macOS). Pengingat les tetap tampil sampai ditutup. |
| [Notifikasi push](#notifikasi-push-iphone-komputer--browser) saat LMS ditutup (iPhone/iPad dari Layar Utama, browser) | Nada & getar notifikasi perangkat, mengikuti setelan notifikasi Nura LMS/browser di perangkat itu. |

- **Mengatur:** di menu **Notifikasi** ada pilihan **🔊 Bunyikan notifikasi baru** (aktif secara bawaan) dan tombol **▶ Coba bunyi**. Pilihan ini disimpan per perangkat/browser.
- Browser hanya mengizinkan suara setelah halaman **disentuh atau diklik sekali**. Setelah login, bunyi sudah aktif. Bila halaman dibuka ulang dan belum disentuh, notifikasi tetap tampil tanpa bunyi.
- **Android:** perlu aplikasi **versi terbaru** (pasang ulang APK dari tautan unduhan di bawah; data & login tetap). Bila HP dalam mode senyap/getar atau *Jangan Ganggu*, notifikasi mengikuti mode itu. Bila notifikasi tidak berbunyi saat aplikasi ditutup, ikuti daftar periksa di [Notifikasi di HP](#notifikasi-di-hp).
- **iPhone:** bunyi terdengar saat LMS terbuka, kecuali sakelar senyap iPhone sedang aktif. Saat LMS ditutup, notifikasi push memakai nada notifikasi iPhone (*Pengaturan → Notifikasi → Nura LMS → Bunyi*).

---

## Cara memasang (tanpa coding)

Waktu: sekitar 20 menit. Gunakan akun Google lembaga (bukan akun pribadi siswa). Langkah 1–4 memasang server di Google; langkah 5 menghubungkan tampilannya di GitHub.

### 1. Buat Spreadsheet & proyek Apps Script

1. Buka [sheets.new](https://sheets.new), beri nama mis. **Nura LMS - Database**.
2. Menu **Ekstensi → Apps Script**. Editor Apps Script terbuka.

### 2. Salin kode

Ambil 2 file dari folder [`google-apps-script/dist/`](dist) (selalu versi terbaru setelah `npm run build`). Buka tautannya, lalu klik tombol **Copy raw file** (ikon salin ⧉ di kanan atas isi file) untuk menyalin seluruh isinya sekaligus:

| File di repositori | Lakukan di editor Apps Script |
|---|---|
| [`google-apps-script/dist/Kode.gs`](dist/Kode.gs) | Buka file `Code.gs` bawaan, hapus isinya, tempel seluruh isi `Kode.gs`. |
| [`google-apps-script/dist/appsscript.json`](dist/appsscript.json) | **Setelan proyek ⚙️** → centang *Tampilkan file manifes "appsscript.json"* → buka file itu dan ganti isinya. |

> File ini ada di dalam folder `google-apps-script`, bukan di folder `dist` paling luar. Alamat lengkapnya di GitHub: `https://github.com/nuraeducation/lms/blob/claude/compassionate-newton-pobt32/google-apps-script/dist/Kode.gs`.

Klik **Simpan 💾**.

### 3. Siapkan database (sekali saja)

1. Di bilah atas editor, pilih fungsi **`setup`**, lalu klik **▶ Jalankan**.
2. Berikan izin yang diminta (Spreadsheet, Drive, pemicu, dsb.). Untuk akun baru, klik *Advanced → Go to … (unsafe)*. Ini wajar untuk skrip buatan sendiri.
3. Buka **Log eksekusi**, lalu catat baris: `AKUN ADMIN DIBUAT → username: admin | kata sandi: ……`
   Kata sandi ini hanya ditampilkan sekali. Bila terlewat atau lupa, pilih menu **Nura LMS → Atur ulang sandi admin** di Spreadsheet (lihat *Lupa kata sandi* di bawah).

Spreadsheet kini berisi tab: Pengguna, Kelas, Ruang, Pengampu, PolaJadwal, Pertemuan, PTS, Presensi, Materi, Evaluasi, Soal, Jawaban, PesanWA, Sesi, Pengaturan, Log. Folder **Nura LMS - File** (berisi Materi, Tugas Siswa, Lampiran Evaluasi, Jawaban Siswa, Ekspor) juga dibuat di Google Drive.

### 4. Terbitkan sebagai aplikasi web

1. **Terapkan (Deploy) → Penerapan baru (New deployment)** → jenis **Aplikasi web**.
2. *Jalankan sebagai*: **Saya (akun lembaga)**. *Siapa yang memiliki akses*: **Siapa saja (Anyone)**.
3. Klik **Terapkan**, lalu salin **URL aplikasi web** yang berakhiran `/exec`. Ini alamat **server**, bukan alamat yang dibagikan ke siswa.

### 5. Hubungkan tampilan di GitHub

Tulis alamat `/exec` tadi di file [`google-apps-script/pages/alamat-server.txt`](pages/alamat-server.txt) (klik ✏️ di GitHub, ganti alamatnya, **Commit changes**). GitHub menerbitkan tampilannya dalam beberapa menit. Bila GitHub Pages belum pernah dinyalakan di repositori ini, ikuti [Langkah penerbitan](#langkah-penerbitan).

### 6. Mulai gunakan

1. Buka `https://nuraeducation.github.io/lms/`, login sebagai `admin` dengan sandi dari langkah 3, lalu buat kata sandi baru. Alamat inilah yang dibagikan ke siswa & trainer.
2. **Beranda → Isi data awal Nura**: ruang (Ruang 1, Ruang 4, Teras Cafe, Ruang 2 cadangan), 7 akun trainer, dan pengampu mapel dibuat sekaligus. Catat kata sandi awal trainer yang ditampilkan. Ruang & trainer lain dapat ditambah dari menu **Ruang** dan **Pengguna**.
3. **Pengguna** → tambahkan siswa (satu per satu atau **Impor siswa**).
4. **Kelas** → buat kelas (mis. *X Reguler*, jenjang *Kelas X*), lalu atur **Anggota**. Untuk kelas reguler, klik **Isi 6 mapel reguler** pada *Mata pelajaran bergiliran*.
5. **Jadwal & Rotasi → Pola mingguan** → isi jadwal tiap kelas. Untuk kelas reguler, buat 3 slot sepekan dengan mapel kosong & trainer otomatis. Pertemuan, mapel, trainer, dan ruang langsung terisi.
6. **Pengaturan & Otomasi** → aktifkan *jadwal mingguan* dan *pemeliharaan harian*.
7. (Opsional) **WhatsApp** → sambungkan gateway dan isi ID grup tiap kelas (lihat bagian *Pengingat jadwal ke grup WhatsApp*).
8. Bagikan username & kata sandi awal (ditampilkan sekali) ke siswa/trainer. Mereka wajib menggantinya saat login pertama.

### Pembaruan otomatis (sekali atur, bisa dari HP)

Setelah diatur satu kali, setiap versi baru di GitHub **langsung dipasang ke server Apps Script** oleh alur kerja [**Perbarui server Apps Script**](https://github.com/nuraeducation/lms/actions/workflows/server.yml). Tidak ada lagi salin-tempel kode, dan alamat `/exec` tetap sama.

**Yang disiapkan:** akun Google yang dipakai memasang LMS (Google mewajibkan *verifikasi 2 langkah* aktif untuk memakai Cloud Shell) dan akun GitHub pemilik repositori. Kata sandi tidak pernah diminta oleh alat ini; Anda hanya memasukkannya di halaman masuk Google/GitHub yang resmi.

1. Di browser HP atau laptop, buka **[Google Cloud Shell](https://shell.cloud.google.com/?show=terminal)** dengan akun Google tersebut. Gratis dan tanpa kartu kredit. Setujui ketentuannya bila diminta, lalu tunggu sampai terminalnya siap.
2. Tempel perintah ini, lalu tekan Enter:

   ```bash
   rm -rf nura-lms-pasang; git clone -q --depth 1 https://github.com/nuraeducation/lms nura-lms-pasang && bash nura-lms-pasang/google-apps-script/pasang.sh
   ```
3. Ketuk tautan yang muncul (`https://8080-…cloudshell.dev/…`). Halaman bertombol akan memandu empat langkah:
   1. **Izin Google**: pilih akun, centang semua kotak, **Lanjutkan**. Browser lalu menampilkan halaman `localhost` yang gagal dibuka. Itu memang seharusnya; salin alamat halaman itu dan tempel di halaman panduan. Bila Google menulis *Akses diblokir: Permintaan aplikasi ini tidak valid*, alamat `localhost` di dalam tautannya berubah di perjalanan. Jalankan ulang perintah di atas supaya memakai alat terbaru, yang tautannya tidak dapat berubah.
   2. **Pilih proyek LMS**: buka daftar proyek, ketuk proyek LMS, lalu tempel alamat halamannya. Bila *Google Apps Script API* belum aktif, halaman panduan menampilkan tombol untuk menyalakannya.
   3. **Perbarui server**: berjalan sendiri. Server langsung memakai versi terbaru.
   4. **Sambungkan GitHub**: salin kode yang tampil, buka GitHub, tempel, lalu **Authorize**.

Bila halaman bertombol tidak terbuka, langkah yang sama dapat dijawab langsung di terminal. Bila gagal di tengah jalan, jalankan lagi perintah di langkah 2; mengulang tidak merusak apa pun.

**Yang terjadi pada setiap pembaruan:**
- Kode dites dulu. Bila tes gagal, server tidak disentuh.
- Proyek yang tidak memuat penerapan di [`pages/alamat-server.txt`](pages/alamat-server.txt) ditolak sebelum ada yang diubah.
- Isi proyek dibuat sama dengan GitHub: hanya `Kode`. File lain (mis. `Code.gs` lama atau `Index.html`, yang tidak dipakai lagi) dan perubahan yang diketik langsung di editor akan **diganti**. Isi editor yang belum tersimpan sebagai versi dicadangkan dulu; lihat ikon jam **Riwayat proyek** di editor Apps Script.
- Layanan yang sudah terpasang, zona waktu, database, pengaturan, dan *Properti skrip* tidak diubah.
- Setelah kode baru terbukti jalan, layanan **Drive API** ditambahkan bila [pembaca Google Drive](#pembaca-google-drive-ocr) belum aktif. Bila server menolaknya, proyek dikembalikan ke keadaan sebelumnya dan hasil alur kerja memuat cara manualnya. Langkah ini dicoba paling banyak dua kali.
- Bila server tidak menjawab dengan benar setelah diperbarui, penerapannya dikembalikan ke versi sebelumnya dan alur kerja ditandai gagal.

**Keamanan.** Izin Google disimpan sebagai secret GitHub `NURA_APPS_SCRIPT`, yang tidak dapat dibaca kembali oleh siapa pun lewat situs GitHub. Izinnya hanya untuk mengelola proyek & penerapan Apps Script dan membaca alamat email akun, bukan Gmail, Drive, atau kata sandi. Izin itu berlaku untuk semua proyek Apps Script di akun tersebut, dan siapa pun yang boleh mengubah kode di repositori ini berarti dapat mengubah server LMS. Jadi beri akses tulis GitHub hanya kepada orang yang dipercaya, dan jangan menempel isi secret di chat atau file.

**Mencabut izin:** Akun Google → **Keamanan** → *Koneksi ke aplikasi & layanan pihak ketiga* → **clasp** → hapus akses. Hapus juga secret-nya di GitHub: **Settings → Secrets and variables → Actions**. Pembaruan kembali memakai cara manual. **Izin berakhir** bila dicabut atau tidak dipakai selama 6 bulan; ulangi langkah di atas untuk membuatnya lagi.

### Memperbarui ke versi baru (manual)

Tidak perlu dilakukan bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah aktif.

**Dari HP:** buka [`nuraeducation.github.io/lms/kode.html`](https://nuraeducation.github.io/lms/kode.html). Halaman itu menyalin `Kode.gs` dengan satu ketukan dan memuat langkahnya.

**Muncul "Maaf, saat ini tidak dapat membuka file" di script.google.com?** Biasanya karena beberapa akun Google masuk di browser yang sama. Buka `script.google.com/home` di tab samaran dan masuk dengan akun pemasang LMS saja.

**Dari laptop:** tempel ulang [`google-apps-script/dist/Kode.gs`](dist/Kode.gs) (klik **Copy raw file** untuk menyalin semuanya), simpan, lalu **Terapkan → Kelola penerapan → ✏️ → Versi: Versi baru → Terapkan**. Hanya satu file ini yang perlu disalin; tampilannya diterbitkan GitHub sendiri. URL tetap sama. Data lama aman: tab dan kolom baru ditambahkan otomatis.

### Riwayat versi

> Catatan versi 1.14 ke bawah ditulis saat `Index.html` masih ditempel ke Apps Script. Sejak versi 1.15 cukup `Kode.gs`.

**Dari versi 1.0 ke 1.1** (lampiran & WhatsApp): setelah menempel kode, jalankan fungsi **`setup`** sekali dari editor dan **berikan izin baru** *"Terhubung ke layanan eksternal"*. Izin ini dibutuhkan untuk mengirim WhatsApp. Tanpa langkah ini, pengiriman WhatsApp akan gagal karena izin belum diberikan.

**Dari versi 1.1 ke 1.2** (ruang cadangan, mapel bergiliran, pengampu, PTS): cukup tempel ulang & terapkan versi baru. Tidak ada izin baru. Tab *Pengampu* dan *PTS* serta kolom baru dibuat otomatis. Lalu:
1. Klik **Isi data awal Nura**. Bila ruang/trainer Nura sudah dibuat manual, data itu dipakai, tidak digandakan, dan Ruang 2 ditandai cadangan.
2. Pada kelas reguler, isi **Mata pelajaran bergiliran**, lalu kosongkan mapel & pilih trainer *Otomatis* pada pola mingguannya.
3. Bila ingin ruang langsung disusun ulang, klik **Buat / perbarui jadwal → Rotasi ulang ruang**.

**Versi 1.17.0**: [satu file Excel untuk semua kelas dan semua siswa](#unggah-jadwal-dari-excel-asc-timetables).
- **Unduh Excel untuk diisi** kini berupa satu tabel untuk semua kelas (hari, tanggal, waktu) dan satu lembar siswa. Kelas, trainer, dan siswa yang sudah terdaftar otomatis tertulis di dalamnya.
- **Ruang digilir merata** untuk setiap kelas; ruang cadangan hanya dipakai saat semua ruang prioritas terisi. Pembagiannya diperlihatkan per malam sebelum disimpan.
- **Siswa di file ikut diproses**: yang baru dibuatkan akun, yang pindah kelas dipindahkan, dan daftar kata sandi awalnya dapat diunduh atau disalin.
- File model lama (satu lembar per kelas) dan ekspor aSc tetap dapat diunggah.

Tidak ada tab, kolom, atau izin baru, dan aplikasi tidak perlu dipasang ulang.

**Versi 1.16.0**: [jadwal dari aSc TimeTables cukup diunggah, siswa langsung dikabari](#unggah-jadwal-dari-excel-asc-timetables).
- **Menu admin Unggah Jadwal** membaca Excel, PDF cetakan, atau CSV; mencocokkan nama kelas, trainer, dan ruang; memilihkan ruang; dan memperlihatkan bentrok serta isi pemberitahuannya sebelum disimpan.
- **Setiap siswa menerima jadwal kelasnya sendiri.** Unggahan berikutnya hanya mengabari kelas yang jadwalnya berubah, beserta perubahannya.
- **Jadwal → Tabel** di akun siswa menampilkan jadwal seperti cetakannya.
- **Templat Word soal** dan contoh Excel jadwal kini juga dapat diunduh dari dalam aplikasi Android.

Tab *UnggahanJadwal* dan satu kolom baru di tab *Pertemuan* dibuat otomatis. Tidak ada izin baru, dan aplikasi tidak perlu dipasang ulang.

**Versi 1.15.0**: [tampilan dan server terpisah sepenuhnya](#tampilan-di-github-pages), dan aplikasi [jauh lebih cepat menanggapi](#agar-cepat-menanggapi).
- **Server hanya `Kode.gs`.** `Index.html` tidak lagi ada di Apps Script. Alamat `script.google.com/…/exec` yang dibuka di browser kini menampilkan tombol menuju LMS di GitHub; pengguna yang selama ini membuka LMS lewat alamat itu perlu login sekali lagi di sana.
- **Menu terbuka seketika.** Isi menu utama disiapkan lebih dulu di latar belakang dan disimpan sementara di perangkat, lalu dicocokkan dengan server setiap kali dibuka.
- **Masuk, membuka LMS, dan menyimpan cukup satu permintaan ke server.** Sebelumnya tiga permintaan atau lebih yang saling menunggu.
- **Unduhan pertama siswa ±120 KB**, sebelumnya ±340 KB. Bagian trainer, admin, dan pembaca file soal hanya diunduh oleh yang memakainya.
- **Tanpa koneksi**, halaman yang pernah dibuka tetap tampil dengan data terakhir beserta waktunya. Mengerjakan evaluasi dan menyimpan tetap membutuhkan koneksi.
- **Pembaruan tampilan dipasang di latar belakang** dan dipakai pada saat yang tidak mengganggu: tidak pernah di tengah ujian atau pengisian formulir.

Server dan tampilan diperbarui otomatis bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur. Bila belum, tempel ulang `Kode.gs`; sampai saat itu LMS tetap berjalan, hanya belum secepat seharusnya. Tidak ada izin baru dan tidak ada perubahan data. Aplikasi Android tidak perlu dipasang ulang.

**Versi 1.14.0**: pembaca soal membedakan [pilihan ganda, PG kompleks, Benar/Salah, isian singkat, dan esai](#bentuk-soal-yang-dikenali), lalu setiap soal mengikuti bentuknya di editor, layar siswa, kunci, dan penilaian.
- **Ringkasan bentuk soal** setelah file dibaca, dan **Bentuk** setiap soal dapat diganti tanpa mengetik ulang isinya: kunci dan baris pilihan yang masih menyatu dengan pertanyaan ikut dipindahkan.
- **Benar/Salah dengan sebutan lain** (Ya/Tidak, Sesuai/Tidak sesuai, Fakta/Opini, dan sebagainya) tampil sesuai naskah. Server perlu diperbarui untuk ini (berjalan sendiri bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur); sebelum itu soalnya disimpan sebagai Benar/Salah dengan keterangan artinya.
- **Isian singkat** dinilai lebih longgar terhadap cara mengetik: satuan, Rp, pangkat, indeks, dan daftar jawaban.
- **Kunci yang ditulis beberapa baris tidak lagi masuk ke pertanyaan.** Pada versi sebelumnya, baris kedua dan seterusnya dari `Kunci: …` di bawah soal dapat ikut tampil ke siswa. Periksa kembali soal yang diimpor dari naskah seperti itu; soal lama tidak diubah otomatis.
- **Tempel soal** menerima salinan dari ChatGPT, Gemini, Google Docs, serta tabel Word dan Excel. **Kartu soal** sekolah juga terbaca.

Tidak ada izin baru.

**Versi 1.13.2**: pengacakan pilihan jawaban tidak lagi merusak naskah soal. Pilihan seperti *"A dan B benar"* tampil sesuai urutan aslinya, *"Semua benar"* tetap di tempatnya, dan huruf di pembahasan cocok dengan huruf di layar. Ujian yang sedang berjalan tidak terganggu: jawaban tetap tersimpan, dan urutan soal biasa tidak berubah. Server perlu diperbarui (berjalan sendiri bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur). Tidak ada izin baru.

**Versi 1.13.1**: file soal juga terbaca di browser lama (laptop Windows 7/8, HP dan iPhone yang tidak lagi menerima pembaruan). Sebelumnya PDF dan `.docx` gagal dibuka di Chrome di bawah versi 119. Tampilan LMS di browser lama ikut dirapikan: pilihan yang aktif terlihat jelas dan jarak antartombol kembali normal.

**Versi 1.13.0**: [CBT otomatis dari file soal](#cbt-otomatis-dari-file-soal-pdf-word-excel-foto).
- **PDF dan Word lama (`.doc`) dibaca langsung**, tanpa menyalakan layanan apa pun: dua kolom, tabel, pangkat/indeks, pecahan & akar, gambar soal, gambar pilihan, dan kunci. Hasil scan dan foto memakai OCR [Google Drive](#pembaca-google-drive-ocr), yang kini dinyalakan otomatis dan terlihat keadaannya di Pengaturan & Otomasi.
- **⚡ Jadikan CBT** untuk file soal yang sudah menjadi lampiran tugas atau kuis.
- **Tampilan ujian mengikuti CBT Try Out**, dengan rumus, beberapa gambar per soal, `[GAMBAR]` di tempat yang ditentukan, dan rekap Benar/Salah/Kosong.
- **👁 Tampilan siswa**, **🔑 Isi kunci sekaligus**, **✂ Potong dari file**, dan **🔍 Lihat asli** di editor soal.
- File soal asli tersimpan khusus staf.

Server perlu diperbarui (berjalan sendiri bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur; bila belum, tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru). Tidak ada izin baru; kolom `berkasSumber` di tab *Evaluasi* dan `gambar` di tab *Soal* ditambahkan otomatis. Evaluasi dan ujian yang sedang berjalan tidak terganggu. Aplikasi Android tidak perlu dipasang ulang.

**Versi 1.12.1**: HP lebih cepat dan lebih pasti terdaftar untuk [notifikasi langsung](#notifikasi-di-hp). Google kadang belum mengenali alamat push yang baru saja dibuatnya; server kini mengulang push konfirmasi beberapa detik kemudian dan tidak langsung menghapus alamat itu, dan perangkat meminta konfirmasi lagi bila belum tiba. Aplikasi Android juga langsung mendaftar lagi begitu pengguna login ulang. Server perlu diperbarui (berjalan sendiri bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur). Tidak ada izin baru.

**Versi 1.12.0 & aplikasi Android 1.6.0**: [notifikasi langsung](#notifikasi-di-hp). Pesan yang dikirim segera muncul di HP, juga saat aplikasi ditutup:
- **Android:** aplikasi menerima push lewat layanan Google Play begitu pesan dikirim. Sebelumnya aplikasi bertanya ke server setiap ±10 menit; cara itu kini hanya cadangan. **Setiap pengguna perlu memasang APK terbaru sekali** (login & data tetap). Aplikasi juga tidak lagi sesekali mengira pengguna sudah keluar dari akun saat dibuka kembali; di versi lama hal itu mengulang pemeriksaan pesan dari awal, sehingga pesan yang belum sempat muncul terlewat.
- **iPhone, komputer & browser:** isi pesan ikut di dalam push, sehingga langsung tampil tanpa menunggu jawaban server. Perangkat yang notifikasi push-nya sudah aktif cukup membuka LMS sekali.
- **Pesan terjadwal & pengingat les** dikirim tepat pada waktunya, tidak lagi menunggu putaran 10 menit.
- Isi pesan di dalam push dienkripsi khusus untuk setiap perangkat; Google dan Apple tidak dapat membacanya.

Server perlu diperbarui (berjalan sendiri bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur; bila belum, tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru). Tidak ada izin baru.

**Versi 1.11.2**: peringatan kuning *Server LMS masih versi …* hanya muncul bila ada fitur yang benar-benar terganggu. Server 1.10.0 ke atas sudah cukup untuk pemakaian normal; yang belum tersedia di sana hanya notifikasi push untuk iPhone & browser, dan keterangannya ada di menu Notifikasi perangkat tersebut. Admin melihat versi server dan tombol pembaruannya di **Pengaturan & Otomasi → Versi**. Hanya tampilan yang berubah.

**Versi 1.11.1**: panduan **Cara memperbarui server** di LMS kini dimulai dari cara lewat HP: tombol **Salin perintah** dan **Buka Google Cloud Shell** untuk mengatur [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp). Hanya tampilan yang berubah.

**Versi 1.11** menambah [notifikasi push](#notifikasi-push-iphone-komputer--browser): pesan baru & pengingat les muncul di iPhone/iPad (iOS 16.4 ke atas, LMS dibuka dari ikon Layar Utama), serta di Chrome, Edge, Firefox, dan Safari, **walaupun Nura LMS sedang ditutup**. Gratis, tanpa akun Apple Developer. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru** (edit penerapan yang sudah ada, pilih *Versi baru*). Tidak ada izin baru: pengiriman push memakai izin *Terhubung ke layanan eksternal* yang sudah ada sejak versi 1.1. Tab *LanggananPush* dibuat otomatis saat perangkat pertama mengaktifkan push. Kunci push server (VAPID) dibuat otomatis dan disimpan di *Properti skrip* proyek Apps Script (`PUSH_VAPID`); jangan menghapus atau membagikannya. Setelah server diperbarui, pengguna mengaktifkan push di menu **Notifikasi** perangkat masing-masing.

**Versi 1.10.6 & aplikasi Android 1.5.0**: bila notifikasi saat aplikasi ditutup tetap tidak datang, penyebabnya kini terlihat dari HP pengguna. Menu Notifikasi punya tombol **[📋 Laporan](#notifikasi-di-hp)** (riwayat alarm, hasil pemeriksaan, dan alasan HP menghentikan aplikasi) untuk disalin ke pengelola LMS. Uji saat aplikasi ditutup langsung menampilkan notifikasi *"⏱ Uji berjalan"* begitu alarmnya berbunyi, lalu hasilnya. Daftar periksa menambah baris baterai *Dibatasi*, kelompok standby Android *dibatasi*, Penghemat Baterai, dan volume notifikasi 0, serta menampilkan sebab uji yang tidak berjalan (Android 11+: kapan & mengapa HP menghentikan Nura LMS). Uji yang tidak berjalan kini ditandai setelah 2,5 menit (5 menit tanpa izin *Alarm & pengingat*). Pasang APK terbaru. Server tidak perlu diperbarui.

**Versi 1.10.5 & aplikasi Android 1.4.0**: notifikasi saat aplikasi ditutup jauh lebih andal. Pesan diperiksa sekitar setiap 10 menit lewat alarm Android yang tetap berbunyi saat HP tidur, dan [Pemantau pesan](#notifikasi-di-hp) menjaga aplikasi tidak dihentikan HP. Uji saat aplikasi ditutup kini memakai alarm yang sama (tidak lagi menunggu jadwal Android) dan daftar periksa mencatat bila uji tidak berjalan. Daftar periksa juga memeriksa izin *Alarm & pengingat* dan *Penghemat Data*, serta menampilkan versi aplikasi & tipe HP. Pengguna aplikasi lama melihat ajakan **📲 Unduh & pasang**. Setiap rilis Android kini diuji dulu di emulator Android 8, 11, dan 15 dengan aplikasi benar-benar ditutup: HP tidur, aplikasi di belakang, dan proses dihentikan. Aplikasi 1.4.1: pemeriksaan yang lambat (internet lemah) tidak lagi menahan uji atau pemeriksaan berikutnya. Pasang APK terbaru. Server tidak perlu diperbarui.

**Versi 1.10.4 & aplikasi Android 1.3.0**: daftar periksa Notifikasi HP menampilkan kapan pemeriksaan latar belakang terakhir berjalan (dan sebabnya bila gagal), serta tombol **⏱ Uji saat aplikasi ditutup**. Pasang APK terbaru. Server tidak perlu diperbarui.

**Versi 1.10.3 & aplikasi Android 1.2.0**: notifikasi HP [tetap muncul dan berbunyi walau aplikasi ditutup](#notifikasi-di-hp). Aplikasi meminta izin berjalan di latar belakang (dan *Mulai otomatis* di HP merek tertentu), dan menu Notifikasi menampilkan daftar periksa beserta tombol **🔔 Coba notifikasi HP**. Pasang APK terbaru (data & login tetap). Hanya tampilan yang berubah: server 1.10.2 **tidak perlu** ditempel ulang atau diterapkan ulang.

**Versi 1.10.1**: [notifikasi berbunyi](#bunyi-notifikasi) saat LMS terbuka (nada khusus untuk pengingat les), dengan pilihan **🔊 Bunyikan notifikasi baru** dan **▶ Coba bunyi** di menu Notifikasi. Notifikasi aplikasi Android berbunyi, bergetar, dan muncul di atas layar (pasang ulang APK terbaru). Hanya tampilan yang berubah: server versi 1.10.0 tidak perlu diterapkan ulang. Bagi yang membuka LMS lewat alamat `script.google.com`, tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru agar bunyi juga aktif di sana.

**Versi 1.10** menambah [pengingat les otomatis](#pengingat-les-otomatis-3-jam-sebelum-kelas): siswa dan trainer pengajar menerima notifikasi **3 jam sebelum setiap kelas dimulai**, diatur admin di **Notifikasi → ⏰ Pengingat les**. Browser di komputer juga dapat menampilkan notifikasi perangkat. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru** (edit penerapan yang sudah ada, pilih *Versi baru*). Setelah itu buka LMS sebagai admin: pemicu 10 menit dipasang otomatis. Tidak ada izin baru; kolom `kunci` di tab *Notifikasi* dan pengaturan baru ditambahkan otomatis. Pemicu lama `otomasiWhatsApp` (bila ada) diganti otomatis menjadi `otomasiPengingat`.

**Versi 1.9.2**: bila tampilan (GitHub Pages/aplikasi HP) lebih baru daripada server Apps Script, admin & trainer melihat peringatan berisi versi server, fitur yang belum berfungsi, dan langkah memperbaruinya. Soal isian singkat, PG kompleks, benar/salah, dan Ujian CBT tidak lagi gagal dengan pesan *"tipe tidak valid"* tanpa penjelasan; soal tetap ada di halaman sampai server diperbarui. Server juga menerima nama tipe soal lain (mis. *pilihan ganda*, *isian singkat*, *essay*, *uraian*, *benar/salah*). **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru.**

**Versi 1.9.1** menghapus batasan unggahan dan panjang teks:
- **Ukuran file tidak dibatasi** untuk materi, lampiran evaluasi & soal, file tugas, jawaban esai bergambar, dan file soal yang diimpor. File di atas 10 MB dikirim bertahap (per 8 MB) langsung ke Google Drive dengan penunjuk persen, dan otomatis dicoba ulang bila koneksi terputus sesaat. Pengaturan *Ukuran file maksimal* dihapus.
- **Jumlah lampiran per evaluasi tidak dibatasi** (sebelumnya 10).
- **Jumlah karakter tidak dibatasi** untuk pertanyaan, pilihan/pernyataan, pembahasan, kunci isian (dan jumlah variasinya), petunjuk evaluasi, isi materi, jawaban esai/isian/tugas, serta umpan balik. Teks di atas batas 50.000 karakter per sel Google Sheets otomatis dipecah ke tab baru **TeksPanjang** dan disatukan lagi saat dibaca; jangan mengubah atau menghapus tab ini secara manual.

**Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru**. Tidak ada izin baru; tab *TeksPanjang* dibuat otomatis. Untuk unggahan **di atas 10 MB**, layanan **Drive API** harus aktif (lihat [Pembaca Google Drive](#pembaca-google-drive-ocr)). Tanpa layanan ini, file hingga 25 MB masih dapat diunggah. Batas jumlah pilihan per soal (PG 6, PG kompleks 8, benar/salah 10 pernyataan) dan panjang judul tetap seperti semula agar tampilan ujian rapi.

**Versi 1.9** menambah [soal CBT dari file](#cbt-otomatis-dari-file-soal-pdf-word-excel-foto): cukup unggah file Word, PDF, Excel, atau foto soal, lalu nomor, pilihan, kunci jawaban (tanda *, warna sorot/tebal, baris *Kunci:*, atau daftar kunci di akhir), gambar, bagian, judul, mapel, dan durasi langsung menjadi soal CBT. Tersedia juga templat Word yang dapat diunduh. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru**. Tidak ada izin baru dan tidak ada perubahan data.

**Versi 1.8** menambah [Ujian CBT](#ujian-cbt): token ujian, satu soal per layar dengan panel nomor & ragu-ragu, simpan otomatis (tetap aman saat offline), deteksi keluar halaman & kunci ujian, kunci satu perangkat, bagian/subtes dengan ambang batas dan waktu per bagian, tipe soal baru (PG kompleks, benar/salah, isian singkat, poin per pilihan untuk TKP), nilai disembunyikan sampai diumumkan, dan halaman **Pantau ujian** untuk pengawas. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru**. Tidak ada izin baru; kolom baru di tab *Evaluasi*, *Soal*, dan *Jawaban* ditambahkan otomatis. Kuis lama tetap berjalan seperti biasa. Aplikasi Android tidak perlu dipasang ulang.

**Versi 1.7** menyempurnakan [pengelolaan materi](#mengelola-materi-trainer--admin): halaman **Ubah materi** tersendiri (pratinjau, status terbit/draf, beri tahu siswa, info siapa yang mengubah, peringatan perubahan belum disimpan, pencegahan perubahan saling menimpa), menu **Lainnya** (terbitkan/draf, salin ke kelas lain, hapus), dan notifikasi materi yang langsung membuka materinya. Di HP, tabel yang punya tombol aksi (materi, evaluasi, pengguna, kelas, ruang, jadwal, PTS, WhatsApp) kini tampil sebagai kartu sehingga tombol **Ubah/Hapus/Kerjakan** tidak lagi terpotong di luar layar. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru**. Tidak ada izin baru; kolom baru di tab *Materi* dan *Notifikasi* ditambahkan otomatis. Aplikasi Android tidak perlu dipasang ulang.

**Versi 1.6** menambah [Notifikasi](#notifikasi): pesan dari trainer & admin ke siswa (per kelas, per peran, perorangan, atau semua), isian cepat *jadwal hari ini/besok*, pengiriman terjadwal, penerusan ke grup WhatsApp, pemberitahuan otomatis untuk perubahan jadwal & PTS, serta notifikasi HP di aplikasi Android. **Tempel ulang `Kode.gs` dan `Index.html`, lalu terapkan versi baru**. Tidak ada izin baru. Tab *Notifikasi* dan *NotifDibaca* dibuat otomatis. GitHub Pages terbit otomatis. Agar notifikasi muncul di HP, pengguna Android perlu memasang APK terbaru (lihat [Memasang di HP](#memasang-di-hp)).

**Versi 1.5** menambah [versi iPhone](#aplikasi-iphone): tombol **Pasang di iPhone** di halaman masuk GitHub Pages dengan panduan *Tambahkan ke Layar Utama*, halaman yang tetap terbuka dari ikon layar utama saat tidak ada koneksi (dengan tombol **Coba lagi**), dan proyek aplikasi iPhone asli. Server tidak berubah, jadi menempel ulang kode Apps Script tidak wajib. GitHub Pages terbit otomatis.

**Versi 1.4** menambah [aplikasi Android](#aplikasi-android) dan tombol **Unduh aplikasi Android** di halaman masuk GitHub Pages (hanya tampil di HP Android). Server tidak berubah, jadi menempel ulang kode Apps Script tidak wajib. GitHub Pages terbit otomatis.

**Versi 1.3.2–1.3.3** memasang logo Nura Education (halaman login, menu samping, ikon tab & ikon aplikasi di HP) dengan posisi yang seimbang: kepala halaman login rata tengah, lambang diseimbangkan secara optis di petak & ikon. Untuk URL Apps Script: tempel ulang `Index.html` & `Kode.gs`, lalu terapkan versi baru. Untuk GitHub Pages: terbit otomatis.

**Versi 1.3.1** menambah menu **Nura LMS → Atur ulang sandi admin** (cukup tempel ulang `Kode.gs`, simpan, lalu muat ulang Spreadsheet; untuk menu ini tidak perlu menerapkan versi baru).

**Dari versi 1.2 ke 1.3** (tampilan GitHub Pages): cukup tempel ulang & terapkan versi baru. Tidak ada izin baru dan tidak ada perubahan data. Server kini juga melayani halaman GitHub Pages (fungsi `doPost`) dengan pemeriksaan login & peran yang sama. Bila tidak memakai GitHub Pages, tidak ada yang berubah.

### Untuk pengembang (clasp)

```bash
npm install -g @google/clasp
clasp login
cp .clasp.json.example .clasp.json   # isi scriptId (Setelan proyek → ID skrip)
clasp push                           # mengunggah src/ (tiap file terpisah)
```

Bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) aktif, isi proyek diganti lagi dengan `dist/` pada pembaruan berikutnya.

---

## Tampilan di GitHub Pages

LMS dibuka dari **GitHub Pages**: `https://nuraeducation.github.io/lms/`. Halaman di GitHub hanya berisi tampilan (HTML/CSS/JavaScript). Login, data, file, jadwal, dan pengingat WhatsApp diproses oleh `Kode.gs` di Apps Script dan disimpan di Google Sheets/Drive.

```
Siswa / trainer / admin ──▶ nuraeducation.github.io/lms (tampilan)
                                   │  fetch (HTTPS)
                                   ▼
                     script.google.com/…/exec (server Apps Script) ──▶ Google Sheets & Drive
```

Keuntungannya: halaman terbuka cepat dari GitHub (atau dari simpanan perangkat), alamat lebih rapi tanpa bilah peringatan Google, dapat dipasang di layar utama HP sebagai aplikasi **Nura LMS**, dan dapat memakai domain sendiri. Alamat Apps Script (`…/exec`) hanya untuk pertukaran data; bila dibuka di browser, ia menampilkan tombol menuju alamat GitHub Pages yang tertulis di [`pages/alamat-tampilan.txt`](pages/alamat-tampilan.txt).

### Agar cepat menanggapi

Satu panggilan ke Apps Script memakan sekitar 1–1,5 detik, berapa pun isinya. Karena itu tampilan diatur agar sesedikit mungkin menunggu:

- **Digabung.** Data yang diminta pada saat yang sama dikirim sebagai satu permintaan. Saat menyimpan, data halaman yang tampil sesudahnya ikut dibawa pulang.
- **Disiapkan.** Setelah halaman pertama tampil, isi menu utama diambil sekaligus di latar belakang. Tidak dilakukan bila HP memakai mode hemat data atau sinyal 2G.
- **Tampil dulu, lalu dicocokkan.** Halaman yang pernah dibuka langsung terisi, kemudian ditanyakan lagi ke server. Bila isinya berubah, halaman berganti sendiri; bila sedang Anda pakai, muncul tombol **Ada data baru**.
- **Dibuka dari perangkat.** Aplikasinya sendiri tersimpan di HP, jadi terbuka tanpa menunggu jaringan. Rilis baru diunduh di latar belakang.

Yang disimpan di perangkat: nama & peran pengguna, info LMS, dan isi menu utama (siswa: beranda, materi, evaluasi, nilai, jadwal, PTS; trainer: beranda, materi, evaluasi, jadwal; admin: beranda), paling lama 7 hari; beranda, jadwal, dan PTS hanya pada hari yang sama. Isi soal, daftar pengguna, hasil evaluasi, dan pengaturan tidak ikut disimpan. Semuanya dihapus saat pengguna keluar atau sesinya berakhir, jadi **di perangkat yang dipakai bergantian, selalu keluar dari akun**.

Kecepatan sebenarnya dapat diukur kapan saja: **Actions → Ukur kecepatan LMS → Run workflow**. Admin juga melihat lama jawaban server terakhir di **Pengaturan & Otomasi → Versi**.

### Langkah penerbitan

1. **Server aktif di Google** ([langkah 1–4](#cara-memasang-tanpa-coding)). Pastikan *Siapa yang memiliki akses* = **Siapa saja (Anyone)**. Salin **URL aplikasi web** yang berakhiran `/exec` (bukan URL editor dan bukan `/dev`).
2. **Aktifkan Pages.** Di GitHub, buka repositori → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Isi alamat server.** **Settings → Secrets and variables → Actions → tab Variables → New repository variable**. *Name*: `NURA_API_URL`. *Value*: URL `/exec` dari langkah 1. Gunakan *Variable*, bukan *Secret*: URL ini memang tampil di halaman publik dan bukan rahasia, karena setiap aksi tetap membutuhkan login.
4. **Terbitkan.** **Actions → Terbitkan Nura LMS ke GitHub Pages → Run workflow** pada cabang utama. Setelah selesai (±1 menit), tautan halaman tampil di ringkasan alur kerja. Berikutnya, setiap perubahan di folder `google-apps-script/` pada cabang utama diterbitkan otomatis. Alur kerja menjalankan tes server lebih dulu; bila tes gagal, halaman lama tetap tayang.
5. **Buka** `https://nuraeducation.github.io/lms/` dan login dengan akun yang sama seperti biasa.

### Hal yang perlu diperhatikan

- **Repositori ini publik.** Siapa pun dapat melihat isinya. Jangan pernah meng-commit data siswa, kata sandi, token WhatsApp, atau file `.clasp.json`. Data tetap di Spreadsheet, dan token WhatsApp tetap di *Script Properties*. GitHub Pages gratis hanya untuk repositori publik (repositori privat membutuhkan GitHub Pro/Team).
- **URL server berubah bila membuat "Penerapan baru".** Untuk pembaruan, selalu pakai **Kelola penerapan → ✏️ → Versi baru** agar URL tetap. Bila URL terlanjur berubah, cara termudah: buka file [`google-apps-script/pages/alamat-server.txt`](pages/alamat-server.txt) di GitHub, klik ✏️, tempel URL `/exec` yang baru di baris tersendiri, lalu **Commit changes**. Alamat di file ini mengalahkan variabel `NURA_API_URL`, dan GitHub Pages terbit ulang otomatis. Cara lain: perbarui variabel `NURA_API_URL` lalu jalankan ulang alur kerja.
- **Akses harus "Siapa saja".** Opsi *Siapa saja yang memiliki akun Google* atau *Siapa saja di domain* (sering dibatasi pada Google Workspace for Education) tidak dapat dipakai untuk GitHub Pages, karena halaman memanggil server tanpa login Google.
- **Tampilan GitHub Pages selalu versi terbaru, server belum tentu.** Halaman di GitHub Pages diperbarui otomatis setiap ada kode baru. Server Apps Script ikut otomatis bila [pembaruan otomatis](#pembaruan-otomatis-sekali-atur-bisa-dari-hp) sudah diatur; bila belum, server baru berubah setelah admin menempel `Kode.gs` terbaru **dan** memilih **Kelola penerapan → ✏️ → Versi baru → Terapkan**. Menyimpan kode di editor saja belum cukup. Selama server tertinggal sampai ada fitur yang terganggu, admin dan trainer melihat peringatan kuning *Server LMS masih versi …* beserta daftar fitur yang belum berfungsi. Contoh gejala: **"Soal 1: tipe tidak valid"** saat menyimpan soal isian singkat, PG kompleks, atau benar/salah, artinya server masih versi 1.7 atau lebih lama.
- **Peringatan versi server tetap muncul setelah memperbarui?** Buka menu Spreadsheet **Nura LMS → Cek versi server** (atau di editor Apps Script pilih fungsi **`cekVersi`** lalu klik **Jalankan**). Sejak versi 1.10.2 menu ini menampilkan dua hal:
  1. **Kode tersimpan**: versi kode di editor. Bila masih ada **kode lama di file lain** (mis. `Code.gs`) yang menimpa kode baru, sisakan hanya `Kode.gs`.
  2. **Versi yang diterapkan** di alamat server yang dipakai GitHub Pages & aplikasi HP (`pages/alamat-server.txt`). Bila tanda ❌, kode sudah disimpan tetapi **belum diterapkan**: **Terapkan → Kelola penerapan** → pilih penerapan dengan ID berakhiran yang disebut → **✏️ → Versi baru → Terapkan**. Menyimpan kode saja tidak mengubah server.

  Versi sebelum 1.10.2 hanya memeriksa kode tersimpan, jadi tanda ✅ di sana belum berarti server sudah diperbarui.
- **Login terpisah per alamat & perangkat.** Sesi login disimpan di browser untuk satu alamat situs. Bila alamat tampilan berganti, mis. ke domain sendiri, pengguna login sekali lagi.
- **Bila muncul "Gagal terhubung ke server"**: periksa koneksi internet, dan pastikan akses penerapan *Siapa saja*. Bila muncul "Alamat server belum diatur", isi variabel `NURA_API_URL` (langkah 3).
- **Domain sendiri (opsional).** Domain harus **sudah dibeli** lebih dulu. Selama kolom *Custom domain* berisi domain yang DNS-nya belum benar, alamat `nuraeducation.github.io/lms/` dialihkan ke domain itu sehingga LMS tidak bisa dibuka. Bila belum punya domain, kosongkan kolom tersebut (**Remove**). Langkahnya:
  1. Di pengelola DNS domain, buat rekaman `CNAME` dengan nama `lms` dan nilai `nuraeducation.github.io` (untuk subdomain, mis. `lms.nuraeducation.id`, cara yang disarankan). Untuk domain utama tanpa subdomain, buat 4 rekaman `A` ke `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
  2. **Settings → Pages → Custom domain** → isi `lms.nuraeducation.id` → **Save**. Tunggu sampai muncul *DNS check successful* (beberapa menit hingga 24 jam), lalu centang **Enforce HTTPS**.
  3. LMS kini terbuka di `https://lms.nuraeducation.id/` (tanpa `/lms/`). Pengguna perlu login ulang sekali di alamat baru. Tulis alamat baru itu di [`pages/alamat-tampilan.txt`](pages/alamat-tampilan.txt) agar alamat Apps Script mengantar ke sana; `NURA_API_URL` tidak perlu diubah.
  4. Disarankan: verifikasi domain di **foto profil → Settings → Pages → Add a domain** (menambah satu rekaman `TXT`) agar domain tidak dapat dipakai akun GitHub lain.
- **Otomasi tidak terpengaruh.** Pemicu jadwal mingguan, pemeliharaan harian, dan pengingat WhatsApp tetap berjalan di Apps Script.
- **Pembaruan tampilan.** Perangkat membuka LMS dari salinan tersimpan, memeriksa rilis baru setiap kali dibuka, mengunduhnya di latar belakang, lalu memuat ulang sendiri (sekali per rilis) saat tidak ada isian atau ujian yang berjalan. Bila pengguna masih melihat tampilan lama, cukup tutup lalu buka lagi LMS.

Menyusun halaman secara lokal (hasilnya di `pages/dist/`, tidak di-commit):

```bash
NURA_API_URL=https://script.google.com/macros/s/AKfy…/exec npm run build:pages
```

---

## Aplikasi Android

Aplikasi **Nura LMS** untuk HP Android (6.0 ke atas, ±0,2 MB) membuka tampilan GitHub Pages (`https://nuraeducation.github.io/lms/`) di dalam aplikasi sendiri dengan ikon Nura di layar utama. Server dan data tetap di Apps Script & Google Sheets, jadi aplikasi selalu menampilkan data yang sama dengan versi web.

- **Pembaruan LMS tampil otomatis.** Fitur baru, materi, jadwal, dan nilai langsung terlihat tanpa memasang ulang aplikasi. APK baru hanya dibuat bila folder `android/` berubah.
- **Tetap masuk.** Sesi login tersimpan di aplikasi, terpisah dari browser, jadi pengguna cukup login sekali di aplikasi.
- **Unggah file & foto.** Tombol pilih file membuka penyimpanan HP. Di Android 10 ke atas tersedia juga pilihan **Kamera**, dan fotonya disimpan di *Galeri › Pictures › Nura LMS*.
- **Tautan luar.** Google Drive, YouTube, WhatsApp, telepon, dan situs lain dibuka di aplikasinya masing-masing. Hanya halaman LMS yang dibuka di dalam aplikasi.
- **Tombol kembali** kembali ke halaman sebelumnya dan keluar dari video layar penuh. Bila koneksi terputus, LMS tetap terbuka dengan data terakhir. Layar **Tidak dapat terhubung** dengan tombol **Coba lagi** hanya tampil bila LMS belum pernah dibuka di HP itu.
- **Notifikasi di HP:** pesan dari trainer & admin serta pengingat les langsung muncul di bilah notifikasi walau aplikasi ditutup (aplikasi 1.6.0 ke atas), berbunyi, bergetar, dan tampil di atas layar. Pengingat les punya kanal notifikasi sendiri. Pesan juga diperiksa sekitar setiap 10 menit sebagai cadangan. Menu Notifikasi menampilkan daftar periksa beserta tombol ujinya. Lihat [Notifikasi di HP](#notifikasi-di-hp) dan [Bunyi notifikasi](#bunyi-notifikasi).

### Memasang di HP

1. Di HP Android, buka `https://nuraeducation.github.io/lms/` di Chrome, lalu ketuk **Unduh aplikasi Android** di halaman masuk. Tautan langsung yang selalu mengarah ke versi terbaru: `https://github.com/nuraeducation/lms/releases/latest/download/nura-lms.apk`.
2. Buka file `nura-lms.apk` yang terunduh. Bila muncul *"HP Anda tidak diizinkan memasang aplikasi tak dikenal dari sumber ini"*, ketuk **Setelan → Izinkan dari sumber ini**, kembali, lalu ketuk **Instal**.
3. Bila **Google Play Protect** memperingatkan bahwa aplikasi tidak dikenal, ketuk **Detail selengkapnya → Tetap instal**. Peringatan ini wajar untuk aplikasi yang dipasang di luar Play Store.
4. Buka **Nura LMS** dari layar utama dan login dengan akun yang sama seperti di web. Bila muncul *"Izinkan Nura LMS mengirim notifikasi?"*, ketuk **Izinkan**.

Versi baru dipasang dengan cara yang sama, menimpa versi lama. Data login tetap tersimpan.

### Menyiapkan rilis otomatis (sekali saja)

APK harus ditandatangani dengan **kunci tanda tangan** yang sama setiap rilis. Bila kuncinya berbeda, HP menolak memasang pembaruan dan pengguna harus menghapus aplikasi lalu memasangnya ulang.

1. **Siapkan kunci.** Kunci terdiri dari file `nura-lms-release.p12` dan kata sandinya. **Simpan cadangannya** di tempat aman, mis. Google Drive pribadi admin atau pengelola sandi. **Jangan pernah** meng-commit file ini ke repositori, karena repositori publik. Untuk membuat kunci baru (butuh Java/`keytool`):

   ```bash
   keytool -genkeypair -keystore nura-lms-release.p12 -storetype PKCS12 -alias nura -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Nura Education, O=Nura Education, C=ID"
   ```

   ```bash
   base64 -w0 nura-lms-release.p12 > ANDROID_KEYSTORE_BASE64.txt
   ```
2. **Isi secret.** **Settings → Secrets and variables → Actions → tab Secrets → New repository secret**, dua kali:
   - *Name* `ANDROID_KEYSTORE_BASE64`, *Secret*: seluruh isi `ANDROID_KEYSTORE_BASE64.txt` (satu baris panjang).
   - *Name* `ANDROID_KEYSTORE_PASSWORD`, *Secret*: kata sandi kunci.

   Gunakan *Secret*, bukan *Variable*. Secret tidak dapat dilihat siapa pun setelah disimpan, termasuk di log alur kerja.
3. **Rilis.** **Actions → Rilis aplikasi Android → Run workflow** pada cabang utama. Dalam ±5 menit, halaman **Releases** berisi `nura-lms.apk` (untuk dipasang di HP) dan `nura-lms.aab` (untuk Google Play bila kelak diperlukan). Alur kerja lalu menerbitkan ulang GitHub Pages agar tombol **Unduh aplikasi Android** muncul di halaman masuk.
4. Berikutnya, setiap perubahan di folder `google-apps-script/android/` pada cabang utama dirilis otomatis. Alur kerja menjalankan tes unit dan *lint* lebih dulu; bila gagal, rilis lama tetap berlaku.

### Hal yang perlu diperhatikan

- **Domain sendiri.** Aplikasi membuka alamat GitHub Pages bawaan repositori. Bila Pages dipindah ke domain sendiri (mis. `lms.nuraeducation.id`), isi variabel repositori `NURA_WEB_URL` = `https://lms.nuraeducation.id/` di **Settings → Secrets and variables → Actions → Variables**, lalu jalankan ulang **Rilis aplikasi Android**. Pengguna perlu memasang versi baru. Sebelum diperbarui, aplikasi lama akan membuka LMS di browser karena alamatnya berpindah.
- **Aplikasi tertutup sendiri atau muncul "Tampilan LMS tidak dapat dibuka".** Aplikasi memakai komponen *Android System WebView*. Bila komponen itu dimatikan, belum diperbarui, atau sedang diperbarui, aplikasi (sejak versi 1.1.0) menampilkan petunjuk beserta tombol **Perbarui WebView** dan **Buka di browser**, tidak tertutup. Perbarui *Android System WebView* dan *Google Chrome* di Play Store, lalu buka aplikasi lagi. Bila aplikasi tetap tertutup sendiri, saat dibuka berikutnya muncul pesan **"Nura LMS sempat berhenti"** berisi penyebabnya. Kirim tangkapan layar pesan itu ke pengelola. Setiap rilis juga diuji otomatis di emulator Android 8, 11, dan 15 (alur kerja **Uji buka aplikasi Android**).
- **Uji notifikasi saat aplikasi ditutup (sebelum rilis).** Sejak aplikasi 1.4.0, alur kerja **Rilis aplikasi Android** lebih dulu menguji build khusus uji (kode dan pengoptimalannya sama dengan rilis) di emulator Android 8, 11, dan 15: HP tidur (*Doze*), aplikasi di belakang dengan Pemantau pesan, dan proses aplikasi dihentikan. Di setiap keadaan, notifikasi uji harus muncul sekitar 1 menit kemudian; bila tidak, rilis dibatalkan. Hasil per keadaan tampil sebagai anotasi di halaman alur kerja, dan logcat & tangkapan layar ada di bagian *Artifacts* (`uji-latar-api…`). Sejak aplikasi 1.5.0, setiap keadaan juga menyusun **📋 Laporan** notifikasi dari emulator (`laporan-api…-<keadaan>.txt`): rilis dibatalkan bila laporan tidak tersusun atau memuat alamat server/token, dan riwayatnya harus mencatat uji dijadwalkan, alarm uji berbunyi, serta notifikasi uji yang benar-benar ada di bilah notifikasi. Build uji memuat pintu uji `UjiDebug` yang memasang sesi tiruan; pintu itu tidak ada di APK rilis.
- **Uji notifikasi langsung (sebelum rilis).** Sejak aplikasi 1.6.0, emulator yang sama juga diuji dengan push sungguhan (`.github/scripts/uji-push-android.mjs`): kode server LMS dijalankan di komputer uji GitHub, mengirim pesan lewat Google ke aplikasi di emulator, dan jeda sampai pesannya muncul diukur. Keadaannya: aplikasi terbuka, ditutup, HP tidur, proses dihentikan, push tanpa isi, dibuka lagi berkali-kali setelah prosesnya dihentikan, sesi login habis, login lagi, keluar dari akun, dan login dari awal. Hasilnya tampil sebagai anotasi **Notifikasi langsung berfungsi** beserta detiknya; bila ada yang tidak muncul, rilis dibatalkan. Akun dan datanya hanya contoh; server LMS yang sungguhan tidak dihubungi.
- **iPhone/iPad** tidak memakai APK. Lihat [Aplikasi iPhone](#aplikasi-iphone).
- **Google Play (opsional).** Siapkan akun Google Play Console (biaya pendaftaran satu kali), unggah `nura-lms.aab`, dan lengkapi halaman toko serta kebijakan privasi. Akun pribadi baru biasanya wajib menjalani uji tertutup lebih dulu. Nama paket `id.nuraeducation.lms` bersifat permanen setelah diterbitkan di Play.
- **Untuk pengembang.** Proyek berbahasa Java murni tanpa pustaka tambahan, dengan `minSdk` 23 dan `targetSdk` 36. Butuh JDK 17+ dan Android SDK (`ANDROID_HOME`). Ikon dibuat ulang dengan `node tools/buat-logo.mjs`. Tanpa variabel `NURA_KEYSTORE`, hasil build belum ditandatangani:

  ```bash
  cd android && ./gradlew testReleaseUnitTest lintRelease assembleRelease
  ```

---

## Aplikasi iPhone

Ada dua cara memakai Nura LMS di iPhone. Keduanya membuka LMS yang sama dengan data yang sama.

| | **Cara 1 — Pasang dari Safari** | **Cara 2 — Aplikasi di App Store / TestFlight** |
|---|---|---|
| Biaya | Gratis | Apple Developer Program US$99/tahun |
| Siap dipakai | Sekarang | Setelah akun Apple aktif dan aplikasi lolos peninjauan Apple |
| Cara siswa memasang | Safari → Bagikan → Tambahkan ke Layar Utama | Unduh dari App Store atau TestFlight |
| Tampilan | Layar penuh dengan ikon Nura, seperti aplikasi | Aplikasi iPhone asli |
| Notifikasi saat LMS ditutup | Ya, [notifikasi push](#notifikasi-push-iphone-komputer--browser) (iOS 16.4 ke atas) | Belum (hanya saat aplikasi terbuka) |

### Cara 1 — Pasang dari Safari (gratis, bisa sekarang)

1. Di iPhone, buka `https://nuraeducation.github.io/lms/` di **Safari**. Di halaman masuk, ketuk **Pasang di iPhone** untuk melihat panduan singkat.
2. Ketuk tombol **Bagikan** (kotak dengan panah ke atas). Di iOS 26, ketuk **•••** lebih dulu, lalu **Bagikan**.
3. Pilih **Tambahkan ke Layar Utama**. Bila ada pilihan **Buka sebagai Apl Web**, biarkan aktif. Lalu ketuk **Tambah**.
4. Buka **Nura LMS** dari ikon di layar utama dan login sekali. Selanjutnya LMS tampil layar penuh tanpa bilah alamat. Bila tidak ada koneksi, LMS tetap terbuka dengan data terakhir.
5. Agar pesan baru & pengingat les muncul walaupun LMS ditutup (iOS 16.4 ke atas): buka **Notifikasi → Aktifkan notifikasi push → Izinkan**, lalu coba **Kirim uji**. Lihat [Notifikasi push](#notifikasi-push-iphone-komputer--browser).

Pembaruan LMS tampil otomatis. Sesi login di ikon layar utama terpisah dari Safari, jadi pengguna perlu login sekali di sana.

### Cara 2 — Aplikasi di App Store / TestFlight

Folder `ios/` berisi aplikasi iPhone asli (Swift, iOS 15 ke atas, nama paket `id.nuraeducation.lms`). Isinya sama dengan aplikasi Android: halaman LMS di dalam aplikasi, tautan Drive/YouTube/WhatsApp dibuka di aplikasinya, unggah file & foto dari kamera, geser dari tepi kiri untuk kembali, dan layar **Tidak dapat terhubung**. Setiap perubahan diuji otomatis oleh alur kerja **Aplikasi iPhone** di simulator iPhone pada runner macOS GitHub. Apple tidak mengizinkan aplikasi iPhone dipasang dari file seperti APK, jadi aplikasi harus diterbitkan lewat akun Apple:

1. **Daftar Apple Developer Program** di `developer.apple.com/programs` (US$99/tahun). Akun *organisasi* menampilkan "Nura Education" sebagai penjual di App Store, tetapi membutuhkan nomor D-U-N-S (gratis, prosesnya beberapa hari hingga beberapa minggu). Akun *perorangan* lebih cepat, tetapi nama pemilik akun yang tampil sebagai penjual.
2. **Buat aplikasi di App Store Connect** (`appstoreconnect.apple.com`) → **Apps → + → New App**: Platform *iOS*, Name *Nura LMS*, Primary Language *Indonesian*, Bundle ID `id.nuraeducation.lms`, SKU `nura-lms`. Bila Bundle ID belum ada di daftar, daftarkan dulu di `developer.apple.com` → **Certificates, IDs & Profiles → Identifiers → +** (App IDs, *Explicit*, `id.nuraeducation.lms`).
3. **Buat kunci API.** App Store Connect → **Users and Access → Integrations → App Store Connect API → Team Keys → +**, akses **Admin** (dibutuhkan agar GitHub dapat membuat sertifikat & profil tanda tangan secara otomatis). Unduh file `AuthKey_XXXXXXXXXX.p8` (hanya bisa diunduh sekali) dan catat **Key ID** serta **Issuer ID**. **Team ID** ada di `developer.apple.com` → **Account → Membership details**.
4. **Isi 4 secret** di GitHub (**Settings → Secrets and variables → Actions → Secrets**): `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, dan `APP_STORE_CONNECT_KEY_P8`. Untuk secret terakhir, isi dengan seluruh isi file `.p8`, termasuk baris `-----BEGIN PRIVATE KEY-----` dan `-----END PRIVATE KEY-----`. Simpan cadangan file `.p8` di tempat aman dan **jangan** meng-commit-nya.
5. **Jalankan** **Actions → Aplikasi iPhone → Run workflow**. Setelah uji simulator lulus, aplikasi ditandatangani dan diunggah ke App Store Connect. Dalam ±15–30 menit, build muncul di **TestFlight**. Langkah unggah ini baru dapat dicoba setelah akun Apple tersedia; bila gagal, log alur kerja menampilkan penyebabnya.
6. **Bagikan ke siswa**, pilih salah satu:
   - **TestFlight (cepat):** TestFlight → **External Testing** → buat grup → tambahkan build → aktifkan **Public Link**. Build pertama melewati peninjauan ringan (biasanya ±1 hari). Siswa memasang aplikasi **TestFlight** dari App Store, lalu membuka tautan tersebut. Setiap build berlaku 90 hari, jadi jalankan ulang alur kerja secara berkala.
   - **App Store:** lengkapi halaman aplikasi (deskripsi, tangkapan layar iPhone 6,9 inci, URL kebijakan privasi, isian *App Privacy*, kategori *Education*), pilih build, lalu **Submit for Review**. Untuk aplikasi khusus siswa sebuah lembaga, pertimbangkan **Unlisted App Distribution**: aplikasi hanya dapat dibuka lewat tautan dan tidak muncul di pencarian.
7. **Tautkan di halaman masuk.** Setelah aplikasi tersedia, isi variabel repositori `NURA_IOS_URL` dengan tautan App Store (`https://apps.apple.com/…`) atau TestFlight (`https://testflight.apple.com/join/…`), lalu jalankan ulang alur kerja GitHub Pages. Tombol di iPhone berubah dari **Pasang di iPhone** menjadi **Unduh aplikasi iPhone**.

Catatan peninjauan Apple: Apple kadang menolak aplikasi yang dinilai hanya membungkus situs web (pedoman 4.2). Saat mengirim, isi **App Review Information** dengan akun siswa contoh untuk login dan jelaskan bahwa aplikasi ini adalah LMS siswa Nura Education (materi, evaluasi, unggah tugas dengan kamera, jadwal). Persetujuan tidak dapat dijamin; bila ditolak, TestFlight dan Cara 1 tetap dapat dipakai.

**Untuk pengembang** (macOS dengan Xcode 26): proyek Xcode dibuat dari `ios/project.yml` dengan XcodeGen dan tidak di-commit. Alamat LMS dapat diganti dengan pengaturan build `NURA_WEB_URL`, atau variabel repositori `NURA_WEB_URL` di GitHub. Ikon dibuat ulang dengan `node tools/buat-logo.mjs`.

```bash
brew install xcodegen
```

```bash
cd ios && xcodegen generate && open NuraLMS.xcodeproj
```

---

## Struktur proyek

```
src/                SERVER (Apps Script), disusun menjadi satu file dist/Kode.gs
  00_Config.js      skema tabel, pengaturan bawaan
  01_Util.js        validasi, hash sandi, waktu
  02_Logic.js       logika murni: rotasi ruang, deteksi bentrok, penilaian, statistik
  03_Db.js          akses Google Sheets (cache, perlindungan teks & rumus)
  04_Auth.js        login, sesi, ganti sandi
  05_Api.js         pintu masuk tunggal api() + hak akses per peran; permintaan gabungan ("banyak", "lalu")
  06_ApiSiswa.js    07_ApiTrainer.js    08_ApiAdmin.js
  09_Otomasi.js     penjadwalan, pemeliharaan, pemicu waktu
  10_Main.js        doPost (permintaan dari tampilan), doGet (tombol menuju GitHub Pages), setup, menu Spreadsheet
  11_WhatsApp.js    antrean pesan, pengingat H-1/hari-H, kabar perubahan, gateway Fonnte/webhook
  12_DataAwal.js    data awal Nura Education (trainer, ruang utama/cadangan, pengampu)
  13_Pts.js         request Private Tutoring Session (siswa mengajukan, admin menjadwalkan/menolak)
  14_Notifikasi.js  notifikasi: kirim/jadwalkan/tarik, penerima & hak akses, isian jadwal, pemberitahuan otomatis, pengingat les
  15_Cbt.js         ujian CBT: token, simpan otomatis (cache + Sheets), perangkat, pelanggaran, bagian berwaktu, pantau pengawas
  16_ImporSoal.js   OCR & konversi file soal lewat Google Drive (file sementara langsung dihapus), keadaan Drive API, file soal tersimpan
  17_UnggahBertahap.js unggahan file tanpa batas ukuran: potongan 8 MB langsung ke Google Drive (resumable upload)
  18_Push.js        notifikasi push (Web Push): kunci VAPID & tanda tangan ES256 (P-256) di Apps Script, langganan per perangkat, pengiriman
  19_PushEnkripsi.js enkripsi isi push untuk setiap perangkat (RFC 8291: ECDH P-256, HKDF, AES-128-GCM)
  20_JadwalUnggah.js jadwal dari file: siswa & akun baru, pembagian ruang, pembandingan dengan jadwal yang ada, bentrok, pemberitahuan per kelas, riwayat
web/                TAMPILAN (GitHub Pages), ES5 agar tetap berjalan di HP lama
  index.html        rangka halaman & layar pembuka           Styles.css   seluruh gaya
  Data.js           jalur ke server: menggabung permintaan, simpanan di perangkat, persiapan menu
  App.js            login, menu, riwayat halaman, dialog, notifikasi, pemasangan rilis baru
  TeksKaya.js       tampilan isi soal: rumus (KaTeX), pangkat/indeks, tabel, [GAMBAR]
  ViewsSiswa.js     halaman siswa & layar ujian              Logo.js      logo (hasil tools/buat-logo.mjs)
  ViewsTrainer.js, JenisFile.js   halaman trainer            ViewsAdmin.js   halaman admin
  ImporSoal.js      pembaca file soal di browser (Word .docx, Excel, CSV, teks) & pengurai soal otomatis, templat Word
  BacaPdf.js        pembaca PDF di browser (pdf.js): baris, kolom, rumus, tabel, warna, potongan gambar
  BacaDoc.js        pembaca Word lama (.doc) di browser
  BacaJadwal.js     pengenal isi file jadwal (aSc TimeTables dan bentuk lain): pekan, tanggal, hari, jam, kelas, trainer
  BacaSiswa.js      daftar siswa & ruang prioritas/cadangan di file jadwal, dan pencocokan nama siswa dengan akun LMS
  FileJadwal.js     pembuka file jadwal (.xlsx, .xls, .ods, .csv, HTML/XML, PDF)
  ExcelJadwal.js    penyusun Excel untuk diisi (lembar Jadwal & Siswa) dan daftar akun siswa baru
  ViewsUnggah.js    halaman admin Unggah Jadwal
  EditorSoal.js     kartu soal di editor: alat rumus & gambar, potong dari file asli, isi kunci sekaligus, tampilan siswa
tools/build.mjs     menyusun dist/ (Kode.gs untuk Apps Script)
tools/halaman.mjs   susunan bagian tampilan: inti (semua orang), trainer, admin, soal, jadwal (diunduh saat dibutuhkan)
pasang.sh           pengaturan awal pembaruan otomatis (dijalankan sekali di Google Cloud Shell)
tools/siapkan-otomatis.mjs langkah-langkah pengaturan awal: izin Google (clasp), pilih proyek, perbarui server, secret GitHub
tools/pasang-server.mjs memperbarui server lewat Apps Script API: cadangan, versi baru di alamat yang sama, pemeriksaan, pengembalian
tools/build-sim.mjs menyusun sim/dist/index.html (simulasi di browser)
tools/build-pages.mjs menyusun pages/dist/ (situs GitHub Pages; alamat server dari pages/alamat-server.txt atau NURA_API_URL)
tools/cek-server.mjs memeriksa versi & akses server; tools/ukur-kecepatan.mjs mengukur waktu jawab server dan muat halaman
assets/             logo asli Nura Education (sumber semua turunan logo)
tools/buat-logo.mjs membuat web/Logo.js, ikon GitHub Pages, ikon aplikasi Android & iPhone dari logo asli (jalankan bila logo berganti)
pages/static/       favicon & ikon aplikasi untuk GitHub Pages (hasil tools/buat-logo.mjs)
pages/izin.html     membuka izin Google untuk pasang.sh dari tautan pendek di terminal, terbit sebagai izin.html
pages/kode.html     halaman menyalin Kode.gs dari HP (pembaruan manual), terbit sebagai kode.html
pages/alamat-server.txt, pages/alamat-tampilan.txt   alamat /exec Apps Script dan alamat GitHub Pages
pages/pustaka/      pdf.js & KaTeX (sumber & lisensi: pages/pustaka/BACA-SAYA.md), diunduh browser hanya saat dibutuhkan
pages/sw.js         service worker: aplikasi dibuka dari simpanan perangkat, rilis baru dipasang di latar belakang
pages/sw-push.js    penerima notifikasi push di service worker itu (disisipkan ke sw.js oleh tools/build-pages.mjs)
android/            aplikasi Android (Java, WebView) yang membuka tampilan GitHub Pages; tes unit di app/src/test
ios/                aplikasi iPhone (Swift, WKWebView; proyek XcodeGen project.yml); tes unit & uji tampilan
../.github/workflows/pages.yml    alur kerja penerbitan GitHub Pages (di root repositori)
../.github/workflows/server.yml   alur kerja pembaruan server Apps Script (butuh secret NURA_APPS_SCRIPT)
../.github/workflows/android.yml  alur kerja rilis aplikasi Android: APK & AAB di GitHub Releases
../.github/workflows/kecepatan.yml alur kerja pengukuran kecepatan server & halaman
../.github/workflows/ios.yml      alur kerja aplikasi iPhone: uji di simulator, unggah ke TestFlight bila akun Apple terhubung
sim/                tiruan Google untuk browser, worker server, data simulasi Nura, panel simulasi
tests/              harness Google tiruan, tes logika, API, bundel, dan E2E Playwright; contoh file soal & jadwal di tests/berkas/
```

### Menjalankan tes & pratinjau lokal (Node.js 20+)

```bash
npm test        # build + tes logika, API, bundel, dan E2E (butuh Playwright + Chromium)
npm run dev     # pratinjau di http://localhost:8080 dengan data contoh
npm run build:sim  # simulasi satu file: sim/dist/index.html (server berjalan di Web Worker)
npm run build:pages  # tampilan GitHub Pages di pages/dist/ (isi NURA_API_URL lebih dulu)
```

Pratinjau lokal menyajikan situs GitHub Pages yang sama dan menjalankan kode server di atas tiruan Google Sheets/Drive. Akun contoh: `admin/admin123`, `rina/trainer123`, `ahmad/siswa123`.

---

## Keamanan & batasan yang perlu diketahui

- **Akses fungsi**: semua fungsi internal bersifat privat (diakhiri `_`), sehingga dari luar hanya `doPost` yang dapat dipakai, dan ia meneruskan ke satu pintu masuk `api()`. Setiap aksi di `api()` memeriksa sesi dan peran, termasuk setiap bagian dari permintaan gabungan. Fungsi `setup` dan menu hanya dapat dijalankan pemilik/editor Spreadsheet.
- **Pembaruan otomatis** (opsional) memakai izin Google yang disimpan sebagai secret GitHub, terbatas pada proyek Apps Script. Siapa pun yang boleh mengubah kode di repositori dapat mengubah server; lihat [cara mencabutnya](#pembaruan-otomatis-sekali-atur-bisa-dari-hp).
- **Kata sandi** disimpan sebagai hash SHA-256 berulang dengan garam per pengguna. Percobaan login dibatasi 6 kali per 10 menit per username. Sesi berlaku 14 hari dan diakhiri saat kata sandi diganti atau akun dinonaktifkan.
- **Database Spreadsheet**: jangan bagikan Spreadsheet ke siswa. Bagikan hanya ke staf yang boleh mengubah data secara manual.
- **Jenis & ukuran file**: semua jenis file boleh diunggah, tanpa batas ukuran dan jumlah. Admin dapat memblokir ekstensi tertentu (mis. `exe, bat, apk`) di **Pengaturan & Otomasi**. File di atas 10 MB dikirim bertahap dan membutuhkan layanan **Drive API** (sekali tambah). Batas yang tersisa berasal dari Google: sisa **kuota penyimpanan Google Drive** akun pemasang (15 GB untuk akun gratis, dipakai bersama Gmail & Foto) dan batas 6 menit per eksekusi (tiap potongan 8 MB jauh di bawahnya). Mengunggah file ratusan MB lewat sinyal HP lambat memang lama; untuk video yang sangat besar, YouTube tetap pilihan paling hemat kuota.
- **Teks panjang**: tidak ada batas karakter untuk soal, pilihan, pembahasan, jawaban, materi, dan umpan balik. Teks di atas 45.000 karakter disimpan terpecah di tab *TeksPanjang* (batas Google Sheets 50.000 karakter per sel). Saat **diekspor ke Google Sheets**, teks yang melebihi batas sel dipotong dengan keterangan; isi lengkapnya tetap ada di aplikasi.
- **File materi & tugas** di Google Drive dibagikan "siapa saja yang memiliki tautan" agar siswa tanpa akun Google bisa membukanya. Tautan hanya ditampilkan ke siswa di kelas terkait, tetapi siapa pun yang memegang tautan tetap dapat membuka file. Jangan unggah dokumen rahasia. Pada akun Google Workspace yang melarang berbagi publik, file tetap tersimpan, tetapi siswa perlu login Google untuk membukanya.
- **Kuota Google (akun gratis)**: sekitar 30 eksekusi bersamaan per pemilik skrip, waktu pemicu total ±90 menit/hari (pemicu 10 menit dan pemicu tepat waktu untuk pengingat les, pesan terjadwal & WhatsApp memakai sebagian kecil kuota ini), dan ±20.000 panggilan layanan eksternal per hari. Cocok untuk lembaga hingga ratusan siswa. Bila pada jam sibuk muncul pesan "Server sedang sibuk", minta pengguna mencoba lagi beberapa detik kemudian. Untuk ribuan pengguna aktif bersamaan, gunakan versi Next.js di root repositori.
- **Ujian CBT**: jawaban yang sedang dikerjakan disimpan sementara di *CacheService* (cepat, tanpa antre kunci Spreadsheet) dan ditulis ke tab *Jawaban* setiap ±4 menit, saat pelanggaran, saat pindah bagian, dan saat selesai. Waktu dihitung oleh server, sehingga mengubah jam HP tidak menambah waktu. Kunci jawaban tidak dikirim ke HP siswa sebelum ujian selesai (dan hanya bila diizinkan). Untuk ujian serentak besar (di atas ±100 siswa sekaligus), bagi menjadi beberapa sesi dengan **Dibuka mulai** berbeda agar kuota eksekusi Google tidak penuh.
- **CBT otomatis dari file soal**: PDF hasil ketikan, Word, dan Excel dibaca seluruhnya di browser. Hanya halaman hasil scan, foto, dan ODT/RTF yang dikirim ke Google Drive akun pemasang untuk dibaca, lalu dokumen sementaranya langsung dihapus. File soal asli disimpan di Google Drive tanpa tautan berbagi dan hanya dapat dibuka staf lewat LMS. Gambar soal dibagikan seperti file materi. Pembacaan otomatis tetap perlu diperiksa sebelum diterbitkan, terutama soal bertanda kuning dan hasil OCR.
- **Unggah jadwal**: file dibaca di browser dan tidak disimpan; yang dikirim ke server hanya daftar pertemuan dan daftar siswanya. Sekali unggah paling banyak 1.500 pertemuan dalam rentang ±200 hari (satu semester) dan 1.000 siswa. Kata sandi awal akun baru tidak ditulis ke Spreadsheet (yang disimpan hanya hash-nya); selama satu jam server masih menyimpannya sementara (*CacheService*), agar daftarnya tetap sampai bila koneksi admin terputus saat menyimpan.
- **Notifikasi** disimpan di tab *Notifikasi* (satu baris per pesan) dan *NotifDibaca* (kapan terakhir tiap pengguna membuka menu Notifikasi). Penerima ditentukan saat pesan dibaca, jadi siswa yang pindah kelas langsung mengikuti notifikasi kelas barunya. Aplikasi Android menyimpan token sesi dan kunci pembuka push di penyimpanan pribadi aplikasi, dan menghapusnya saat pengguna keluar. Isi notifikasi tampil di layar kunci HP sesuai setelan HP masing-masing, jadi jangan kirim data rahasia lewat notifikasi.
- **Notifikasi push**: server mengirim push lewat layanan push Apple, Google, Mozilla, dan Microsoft ke alamat langganan yang tercatat di tab *LanggananPush*. Isi pesan dienkripsi dengan kunci perangkat penerima (RFC 8291), jadi layanan itu tidak dapat membacanya. Server hanya mau mengirim ke alamat layanan push resmi tersebut. Kunci privat VAPID disimpan di *Properti skrip* (`PUSH_VAPID`), tidak di Spreadsheet atau repositori; bila terhapus, server membuat kunci baru dan setiap perangkat perlu mengaktifkan ulang notifikasi push. Untuk push tanpa isi, browser & iPhone menyimpan token sesinya di penyimpanan browser (IndexedDB) situs GitHub Pages; token itu dihapus saat pengguna keluar atau mematikan notifikasi push.
- **Akun Google Workspace for Education** kadang membatasi opsi "Anyone" menjadi "Siapa saja di domain". Hubungi admin Workspace bila siswa tidak bisa membuka tautan.
- **Tampilan GitHub Pages**: token sesi dan [isi terakhir menu utama](#agar-cepat-menanggapi) disimpan di browser (bukan cookie) dan dihapus saat pengguna keluar. Token dikirim di badan permintaan, sehingga situs lain tidak dapat menumpang sesi pengguna. Halaman memakai *Content Security Policy* yang hanya mengizinkan koneksi ke situs itu sendiri, `script.google.com`, dan `script.googleusercontent.com`.
- **Lupa kata sandi**: admin mengatur ulang sandi trainer/siswa dari menu Pengguna (aplikasi tidak mengirim email). Bila **admin** sendiri lupa sandinya, buka Spreadsheet database dengan akun Google pemilik/editor, lalu pilih menu **Nura LMS → Atur ulang sandi admin**. Kata sandi sementara baru tampil di kotak dialog (wajib diganti saat login), sesi lama akun itu diakhiri, dan blokir percobaan login dibuka. Menu **Siapkan / perbaiki database** tidak mengubah sandi admin yang sudah ada.
