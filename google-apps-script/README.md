# Nura LMS — versi Google Apps Script

LMS untuk **Nura Education** yang berjalan sepenuhnya di akun Google Anda: **Google Apps Script** sebagai server dan **Google Sheets** sebagai database. Tidak perlu sewa server, domain, atau hosting. Siswa cukup membuka satu tautan dari HP/laptop, kapan saja dan di mana saja.

> Folder ini berdiri sendiri dan terpisah dari aplikasi Next.js di root repositori.

> **Ingin mencoba dulu tanpa memasang?** Buka `sim/dist/index.html` — simulasi satu file yang menjalankan kode server asli di browser dengan data contoh (akun admin, trainer, dan siswa bisa dipilih dengan satu klik). Data simulasi kembali ke awal setiap halaman dimuat ulang.

## Fitur per peran

**Siswa**
- Login dengan username & kata sandi dari admin (tidak perlu akun Google)
- Beranda: jadwal 7 hari ke depan (termasuk ruang), evaluasi aktif, materi terbaru, rata-rata nilai
- Materi kapan saja: **file jenis apa pun** (PDF, Word, Excel, PowerPoint, gambar, audio, video, ZIP, GeoGebra, dll.), video YouTube/Google Drive langsung diputar, dan bacaan
- Kuis berwaktu dengan hitung mundur, jawaban tersimpan sementara di perangkat, terkumpul otomatis saat waktu habis. Lampiran soal (gambar, audio *listening*, PDF) tampil di dalam soal. Soal esai dapat dijawab dengan **mengunggah file** (mis. foto jawaban tulisan tangan)
- Tugas / latihan soal: buka file lampiran dari trainer, lalu jawab dengan teks, tautan, atau unggah file
- Nilai, umpan balik, kunci & pembahasan (bila diizinkan trainer), riwayat presensi

**Trainer**
- Unggah materi (file/tautan/teks) untuk kelas yang diampu, simpan sebagai draf atau terbitkan
- Buat kuis pilihan ganda & esai, atau **tempel banyak soal sekaligus** dari Word/teks
- **Lampirkan file apa pun** ke kuis maupun tugas/latihan soal (hingga 10 file per evaluasi) dan ke **setiap soal** (gambar grafik, audio listening, dll.). Lampiran kuis baru terlihat siswa setelah kuis dimulai
- Pengolahan hasil: statistik (rata-rata, tertinggi, terendah, % tuntas KKM), **analisis butir soal**, penilaian esai & tugas dengan umpan balik, reset jawaban agar siswa mengulang, **ekspor ke Google Sheets**
- Jadwal mengajar, **presensi** (Hadir/Izin/Sakit/Alpa) & jurnal pertemuan, rekap nilai & kehadiran per kelas

**Admin**
- Kelola **siswa, trainer, admin**: tambah, ubah, reset sandi, nonaktifkan, hapus permanen, **impor massal** dari Excel/Sheets
- Kelola **kelas** (trainer pengampu, anggota) dan **ruang** (kapasitas, urutan rotasi)
- **Jadwal & rotasi ruang otomatis** (lihat di bawah) dengan deteksi bentrok
- **Pengingat jadwal tatap muka ke grup WhatsApp kelas** — otomatis & manual (lihat di bawah)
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

## Pengingat jadwal ke grup WhatsApp

Menu **WhatsApp** (admin) mengirim pesan ke **grup WhatsApp setiap kelas**:

| Pesan | Kapan | Isi |
|---|---|---|
| **Pengingat H-1** | sehari sebelum tatap muka, pada jam yang diatur (bawaan 19:00) | semua pertemuan kelas itu besok: jam, mapel, ruang, trainer |
| **Pengingat hari-H** | beberapa saat sebelum pertemuan dimulai (bawaan 2 jam) | jam mulai, ruang, mapel, trainer |
| **Kabar perubahan** | saat admin mengubah jam/tanggal/ruang/trainer, membatalkan, mengaktifkan kembali, atau menambah pertemuan dan mencentang *Kabari grup WhatsApp* | rincian sebelum → sesudah |
| **Manual** | kapan saja: tombol *Kirim pengingat* pada pertemuan (teks dapat disunting) atau *Kirim pengumuman* ke beberapa grup | bebas |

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
6. Centang **Kirim pengingat otomatis**, atur jam H-1 dan waktu hari-H, lalu **Simpan**. Pemicu 10 menit terpasang otomatis.

> Integrasi Fonnte dibuat berdasarkan format API Fonnte (`POST https://api.fonnte.com/send` dengan header `Authorization: <token>`). Bila Fonnte mengubah API-nya, gunakan tombol **Uji kirim** untuk memeriksa. Pesan galat dari Fonnte ditampilkan apa adanya di riwayat.

**Gateway lain**: pilih *Webhook kustom* dan isi alamat https. Aplikasi mengirim `POST` JSON `{"target": "<nomor atau ID grup>", "message": "<teks>"}`. Token (bila diisi) dikirim di header `Authorization`. Layanan perantara apa pun (Wablas, WATZAP, server Baileys sendiri, Make/Zapier) dapat disesuaikan ke format ini.

**Risiko yang perlu diketahui**: gateway berbasis WhatsApp biasa bukan layanan resmi Meta. Nomor yang mengirim pesan massal ke banyak orang tak dikenal dapat diblokir WhatsApp. Pengingat ke grup kelas sendiri (beberapa pesan per hari) umumnya aman, tetapi tetap gunakan nomor khusus lembaga. Token disimpan di *Script Properties* (tidak di Spreadsheet) dan tidak pernah dikirim kembali ke browser.

---

## Cara memasang (tanpa coding)

Waktu: sekitar 15 menit. Gunakan akun Google lembaga (bukan akun pribadi siswa).

### 1. Buat Spreadsheet & proyek Apps Script

1. Buka [sheets.new](https://sheets.new), beri nama mis. **Nura LMS - Database**.
2. Menu **Ekstensi → Apps Script**. Editor Apps Script terbuka.

### 2. Salin kode

Ambil 3 file dari folder [`dist/`](dist) (selalu versi terbaru setelah `npm run build`):

| File di repositori | Lakukan di editor Apps Script |
|---|---|
| `dist/Kode.gs` | Buka file `Code.gs` bawaan, hapus isinya, tempel seluruh isi `Kode.gs`. |
| `dist/Index.html` | Klik **＋ → HTML**, beri nama `Index` (tanpa .html), tempel isinya. |
| `dist/appsscript.json` | **Setelan proyek ⚙️** → centang *Tampilkan file manifes "appsscript.json"* → buka file itu dan ganti isinya. |

Klik **Simpan 💾**.

### 3. Siapkan database (sekali saja)

1. Di bilah atas editor, pilih fungsi **`setup`**, lalu klik **▶ Jalankan**.
2. Berikan izin yang diminta (Spreadsheet, Drive, pemicu, dsb.). Untuk akun baru, klik *Advanced → Go to … (unsafe)*. Ini wajar untuk skrip buatan sendiri.
3. Buka **Log eksekusi**, lalu catat baris: `AKUN ADMIN DIBUAT → username: admin | kata sandi: ……`

Spreadsheet kini berisi tab: Pengguna, Kelas, Ruang, PolaJadwal, Pertemuan, Presensi, Materi, Evaluasi, Soal, Jawaban, PesanWA, Sesi, Pengaturan, Log. Folder **Nura LMS - File** (berisi Materi, Tugas Siswa, Lampiran Evaluasi, Jawaban Siswa, Ekspor) juga dibuat di Google Drive.

### 4. Terbitkan sebagai aplikasi web

1. **Terapkan (Deploy) → Penerapan baru (New deployment)** → jenis **Aplikasi web**.
2. *Jalankan sebagai*: **Saya (akun lembaga)**. *Siapa yang memiliki akses*: **Siapa saja (Anyone)**.
3. Klik **Terapkan**, lalu salin **URL aplikasi web**. Tautan inilah yang dibagikan ke siswa & trainer (bisa dipendekkan dengan s.id/bit.ly).

### 5. Mulai gunakan

1. Buka URL, login sebagai `admin` dengan sandi dari langkah 3, lalu buat kata sandi baru.
2. **Ruang** → tambahkan ruang kelas.
3. **Pengguna** → tambahkan trainer, lalu siswa (satu per satu atau **Impor siswa**).
4. **Kelas** → buat kelas, pilih trainer pengampu, atur **Anggota**.
5. **Jadwal & Rotasi → Pola mingguan** → isi jadwal tiap kelas. Pertemuan & ruang langsung terisi.
6. **Pengaturan & Otomasi** → aktifkan *jadwal mingguan* dan *pemeliharaan harian*.
7. (Opsional) **WhatsApp** → sambungkan gateway dan isi ID grup tiap kelas (lihat bagian *Pengingat jadwal ke grup WhatsApp*).
8. Bagikan username & kata sandi awal (ditampilkan sekali) ke siswa/trainer. Mereka wajib menggantinya saat login pertama.

### Memperbarui ke versi baru

Tempel ulang `Kode.gs` dan `Index.html`, simpan, lalu **Terapkan → Kelola penerapan → ✏️ → Versi: Versi baru → Terapkan**. URL tetap sama. Data lama aman: tab dan kolom baru ditambahkan otomatis.

**Dari versi 1.0 ke 1.1** (lampiran & WhatsApp): setelah menempel kode, jalankan fungsi **`setup`** sekali dari editor dan **berikan izin baru** *"Terhubung ke layanan eksternal"*. Izin ini dibutuhkan untuk mengirim WhatsApp. Tanpa langkah ini, pengiriman WhatsApp akan gagal karena izin belum diberikan.

### Untuk pengembang (clasp)

```bash
npm install -g @google/clasp
clasp login
cp .clasp.json.example .clasp.json   # isi scriptId (Setelan proyek → ID skrip)
clasp push                           # mengunggah src/ (tiap file terpisah)
```

---

## Struktur proyek

```
src/
  00_Config.js      skema tabel, pengaturan bawaan
  01_Util.js        validasi, hash sandi, waktu
  02_Logic.js       logika murni: rotasi ruang, deteksi bentrok, penilaian, statistik
  03_Db.js          akses Google Sheets (cache, perlindungan teks & rumus)
  04_Auth.js        login, sesi, ganti sandi
  05_Api.js         pintu masuk tunggal api() + hak akses per peran
  06_ApiSiswa.js    07_ApiTrainer.js    08_ApiAdmin.js
  09_Otomasi.js     penjadwalan, pemeliharaan, pemicu waktu
  10_Main.js        doGet, setup, menu Spreadsheet
  11_WhatsApp.js    antrean pesan, pengingat H-1/hari-H, kabar perubahan, gateway Fonnte/webhook
  Index.html, Styles.html, App.html, ViewsSiswa.html, ViewsTrainer.html, ViewsAdmin.html
tools/build.mjs     menyusun dist/ (versi salin-tempel)
tools/build-sim.mjs menyusun sim/dist/index.html (simulasi di browser)
sim/                tiruan Google untuk browser, worker server, panel simulasi
tests/              harness Google tiruan, tes logika, API, bundel, dan E2E Playwright
```

### Menjalankan tes & pratinjau lokal (Node.js 20+)

```bash
npm test        # build + tes logika, API, bundel, dan E2E (butuh Playwright + Chromium)
npm run dev     # pratinjau di http://localhost:8080 dengan data contoh
npm run build:sim  # simulasi satu file: sim/dist/index.html (server berjalan di Web Worker)
```

Pratinjau lokal menjalankan kode server yang sama di atas tiruan Google Sheets/Drive. Akun contoh: `admin/admin123`, `rina/trainer123`, `ahmad/siswa123`.

---

## Keamanan & batasan yang perlu diketahui

- **Akses fungsi**: semua fungsi internal bersifat privat (diakhiri `_`), sehingga browser hanya dapat memanggil `api()`. Setiap aksi di `api()` memeriksa sesi dan peran. Fungsi `setup` dan menu hanya dapat dijalankan pemilik/editor Spreadsheet.
- **Kata sandi** disimpan sebagai hash SHA-256 berulang dengan garam per pengguna. Percobaan login dibatasi 6 kali per 10 menit per username. Sesi berlaku 14 hari dan diakhiri saat kata sandi diganti atau akun dinonaktifkan.
- **Database Spreadsheet**: jangan bagikan Spreadsheet ke siswa. Bagikan hanya ke staf yang boleh mengubah data secara manual.
- **Jenis file**: semua jenis file boleh diunggah. Admin dapat memblokir ekstensi tertentu (mis. `exe, bat, apk`) dan mengatur ukuran maksimal (bawaan 10 MB, paling besar 25 MB) di **Pengaturan & Otomasi**. Video besar sebaiknya diunggah ke YouTube/Drive lalu dibagikan sebagai tautan.
- **File materi & tugas** di Google Drive dibagikan "siapa saja yang memiliki tautan" agar siswa tanpa akun Google bisa membukanya. Tautan hanya ditampilkan ke siswa di kelas terkait, tetapi siapa pun yang memegang tautan tetap dapat membuka file. Jangan unggah dokumen rahasia. Pada akun Google Workspace yang melarang berbagi publik, file tetap tersimpan, tetapi siswa perlu login Google untuk membukanya.
- **Kuota Google (akun gratis)**: sekitar 30 eksekusi bersamaan per pemilik skrip, waktu pemicu total ±90 menit/hari (pemicu WhatsApp 10 menit memakai sebagian kecil kuota ini), dan ±20.000 panggilan layanan eksternal per hari. Cocok untuk lembaga hingga ratusan siswa. Bila pada jam sibuk muncul pesan "Server sedang sibuk", minta pengguna mencoba lagi beberapa detik kemudian. Untuk ribuan pengguna aktif bersamaan, gunakan versi Next.js di root repositori.
- **Akun Google Workspace for Education** kadang membatasi opsi "Anyone" menjadi "Siapa saja di domain". Hubungi admin Workspace bila siswa tidak bisa membuka tautan.
- **Lupa kata sandi**: admin mengatur ulang dari menu Pengguna (aplikasi tidak mengirim email).
