# LMS Nura Education

Learning Management System (LMS) untuk **Nura Education** — platform pembelajaran daring lengkap untuk peserta, pengajar, dan administrator. Antarmuka sepenuhnya berbahasa Indonesia.

## Fitur

**Peserta**
- Registrasi & login, profil, ganti kata sandi
- Katalog kursus dengan pencarian, filter kategori & level, serta materi pratinjau gratis
- Pendaftaran kursus (terbuka atau dengan kode pendaftaran)
- Ruang belajar: daftar isi per modul, materi teks (Markdown), video (YouTube, Vimeo, Google Drive, MP4), lampiran file
- Kuis pilihan ganda / banyak jawaban / benar-salah, dinilai otomatis, batas waktu, batas percobaan, pembahasan
- Tugas dengan jawaban teks, tautan, atau unggah file; tenggat & penanda terlambat
- Progres belajar otomatis, rekap nilai, **sertifikat digital** yang dapat diverifikasi & dicetak
- Pengumuman, forum diskusi per kursus, dan notifikasi

**Pengajar**
- Membuat & mengelola kursus (draf → terbit → arsip), gambar sampul, kode pendaftaran
- Penyusun kurikulum: modul, materi, kuis, tugas — urutan dapat diatur
- Editor soal kuis, hasil kuis per peserta
- Penilaian tugas dengan umpan balik, izin revisi
- Daftar peserta & progres, pendaftaran peserta manual via email
- Buku nilai + ekspor CSV, pengumuman ke seluruh peserta

**Administrator**
- Dasbor statistik platform
- Kelola pengguna: tambah, ubah peran, nonaktifkan, atur ulang kata sandi, hapus
- Kelola semua kursus (termasuk memindahkan kursus ke pengajar lain) dan kategori

**Keamanan**: kata sandi bcrypt, sesi JWT di cookie `httpOnly`, pembatasan percobaan login, sesi otomatis berakhir saat kata sandi diubah/akun dinonaktifkan, validasi seluruh input di server, kontrol akses file unggahan, header keamanan HTTP.

## Teknologi

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 7 · PostgreSQL 16 · Zod · Vitest · Playwright

---

## Menjalankan dengan Docker (disarankan untuk produksi)

Prasyarat: server dengan Docker & Docker Compose.

```bash
git clone <url-repo> nura-lms && cd nura-lms
cp .env.example .env
```

Edit `.env`, minimal isi:

| Variabel | Keterangan |
|---|---|
| `POSTGRES_PASSWORD` | Kata sandi database |
| `AUTH_SECRET` | String acak ≥ 32 karakter (`openssl rand -base64 48`) |
| `SEED_ADMIN_PASSWORD` | Kata sandi akun admin pertama |
| `APP_URL` | Alamat publik, mis. `https://belajar.nura.education` |

Lalu jalankan:

```bash
docker compose up -d --build
```

Saat container aplikasi mulai, ia otomatis menjalankan migrasi database dan membuat akun admin (`SEED_ADMIN_EMAIL`, bawaan `admin@nura.education`). Buka `http://IP-SERVER:3000` dan masuk sebagai admin.

> Ingin data contoh (kursus demo, akun pengajar & peserta)? Set `SEED_DEMO=true` sebelum menjalankan pertama kali.

### HTTPS dengan reverse proxy

Jalankan aplikasi di belakang reverse proxy yang menangani HTTPS. Contoh **Caddy** (sertifikat SSL otomatis):

```
belajar.nura.education {
    reverse_proxy localhost:3000
}
```

Contoh **Nginx**:

```nginx
server {
    server_name belajar.nura.education;
    client_max_body_size 25m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Pastikan `APP_URL` diawali `https://` agar cookie sesi bertanda `secure`. Jika sengaja diakses lewat `http://` (mis. jaringan lokal), set `COOKIE_SECURE=false`.

### Pencadangan (backup)

Data tersimpan di dua volume Docker: database (`db-data`) dan file unggahan (`uploads`).

```bash
# Database
docker compose exec db pg_dump -U nura nura_lms > backup-$(date +%F).sql
# File unggahan
docker run --rm -v nura-lms_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Pemulihan database: `cat backup.sql | docker compose exec -T db psql -U nura nura_lms`.

### Memperbarui aplikasi

```bash
git pull
docker compose up -d --build
```

Migrasi database baru diterapkan otomatis saat container dimulai.

---

## Pengembangan lokal

Prasyarat: Node.js ≥ 20.9 dan PostgreSQL.

```bash
npm install
cp .env.example .env          # sesuaikan DATABASE_URL & AUTH_SECRET
npx prisma migrate dev        # membuat tabel
SEED_DEMO=true npm run db:seed # akun admin + data contoh
npm run dev                   # http://localhost:3000
```

Akun contoh (jika `SEED_DEMO=true`):

| Peran | Email | Kata sandi |
|---|---|---|
| Admin | `admin@nura.education` | nilai `SEED_ADMIN_PASSWORD` (bawaan `Admin123!`) |
| Pengajar | `pengajar@nura.education` | `Pengajar123!` |
| Peserta | `siswa@nura.education` | `Siswa123!` |

**Ganti atau hapus akun contoh sebelum dipakai untuk umum.**

### Perintah yang tersedia

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` / `npm start` | Build & jalankan versi produksi |
| `npm run lint` / `npm run typecheck` | Pemeriksaan kode |
| `npm test` | Unit test (Vitest) |
| `npm run test:e2e` | Uji end-to-end (Playwright, butuh database berisi data contoh) |
| `npm run db:migrate` | Buat migrasi baru setelah mengubah `prisma/schema.prisma` |
| `npm run db:deploy` | Terapkan migrasi (produksi) |
| `npm run db:seed` | Buat akun admin / data contoh |
| `npm run db:studio` | Penjelajah database Prisma Studio |

### Tanpa Docker (VPS + PM2)

```bash
npm ci && npm run build
npx prisma migrate deploy && npm run db:seed
cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/
cd .next/standalone && PORT=3000 node server.js   # atau jalankan dengan pm2
```

Pastikan `UPLOAD_DIR` menunjuk ke folder permanen (bukan di dalam `.next`).

---

## Konfigurasi (environment variable)

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `DATABASE_URL` | — | Koneksi PostgreSQL |
| `AUTH_SECRET` | — | Wajib di produksi, ≥ 32 karakter |
| `APP_URL` | `http://localhost:3000` | URL publik (dipakai di sertifikat & cookie) |
| `APP_NAME` | `Nura Education` | Nama lembaga |
| `APP_TIMEZONE` | `Asia/Jakarta` | Zona waktu tampilan & tenggat tugas (mis. `Asia/Makassar`) |
| `ALLOW_REGISTRATION` | `true` | Izinkan pendaftaran mandiri peserta |
| `MAX_UPLOAD_MB` | `20` | Batas ukuran file (maks. efektif 24 MB) |
| `UPLOAD_DIR` | `./storage/uploads` | Folder penyimpanan file unggahan |
| `COOKIE_SECURE` | otomatis | `true`/`false`; otomatis `true` bila `APP_URL` https |
| `SEED_ADMIN_EMAIL` | `admin@nura.education` | Email admin pertama |
| `SEED_ADMIN_PASSWORD` | `Admin123!` | Kata sandi admin pertama (ganti!) |
| `SEED_DEMO` | `false` (Docker) | Buat data contoh |
| `RUN_MIGRATIONS` / `RUN_SEED` | `true` | (Docker) jalankan migrasi / seed saat start |

---

## Panduan singkat

1. **Admin** masuk → *Administrasi › Pengguna* → buat akun pengajar (atau ubah peran pengguna yang sudah daftar menjadi *Pengajar*). Atur kategori di *Administrasi › Kategori*.
2. **Pengajar** → *Kelola Kursus › Buat Kursus* → susun modul & item di tab **Kurikulum** (materi, kuis, tugas). Kuis dan tugas perlu **diterbitkan** satu per satu; lalu klik **Terbitkan** pada kursus.
3. **Peserta** mendaftar di katalog, belajar di ruang belajar, mengerjakan kuis & tugas. Progres dihitung dari materi yang ditandai selesai, kuis yang lulus, dan tugas yang dikumpulkan. Saat mencapai 100%, sertifikat terbit otomatis.
4. Lupa kata sandi? Admin mengatur ulang di halaman detail pengguna (belum ada pengiriman email).

## Struktur proyek

```
prisma/              skema, migrasi, dan seed database
src/app/(public)     beranda, katalog, detail kursus
src/app/(auth)       login & registrasi
src/app/(app)        dasbor, kursus saya, nilai, profil, area pengajar (/teach), admin (/admin)
src/app/(learn)      ruang belajar peserta (/learn/[slug])
src/app/api          unduhan file, ekspor CSV buku nilai, health check
src/actions          Server Actions (mutasi data + otorisasi)
src/lib              autentikasi, izin akses, progres, penilaian kuis, utilitas
src/components       komponen UI
tests/unit           unit test (Vitest)
tests/e2e            uji end-to-end (Playwright)
```

Health check: `GET /api/health` → `{"status":"ok"}`.
