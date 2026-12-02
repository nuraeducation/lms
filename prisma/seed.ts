/**
 * Seed database Nura Education.
 * - Selalu membuat/menjamin akun administrator (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD).
 * - Jika SEED_DEMO != "false", membuat data contoh: pengajar, peserta, kategori, dan kursus.
 * Aman dijalankan berulang kali (idempoten).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const hash = (pw: string) => bcrypt.hash(pw, 11);

async function upsertUser(data: { email: string; name: string; password: string; role: "ADMIN" | "INSTRUCTOR" | "STUDENT"; bio?: string }) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) return existing;
  return prisma.user.create({
    data: { email: data.email, name: data.name, role: data.role, bio: data.bio, passwordHash: await hash(data.password) },
  });
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@nura.education").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin123!";
  const admin = await upsertUser({ email: adminEmail, name: "Administrator Nura", password: adminPassword, role: "ADMIN" });
  console.log(`✔ Admin: ${admin.email}`);

  if ((process.env.SEED_DEMO ?? "true").toLowerCase() === "false") {
    console.log("SEED_DEMO=false → data contoh dilewati.");
    return;
  }

  const instructor = await upsertUser({
    email: "pengajar@nura.education",
    name: "Ustadzah Aisyah Rahma",
    password: "Pengajar123!",
    role: "INSTRUCTOR",
    bio: "Pengajar tajwid dan bahasa Arab dengan pengalaman lebih dari 10 tahun membimbing santri dan mahasiswa.",
  });
  const instructor2 = await upsertUser({
    email: "pengajar2@nura.education",
    name: "Budi Santoso, S.Kom.",
    password: "Pengajar123!",
    role: "INSTRUCTOR",
    bio: "Pengembang web dan pengajar teknologi informasi.",
  });
  const students = await Promise.all([
    upsertUser({ email: "siswa@nura.education", name: "Ahmad Fauzi", password: "Siswa123!", role: "STUDENT" }),
    upsertUser({ email: "siswa2@nura.education", name: "Siti Nurhaliza", password: "Siswa123!", role: "STUDENT" }),
    upsertUser({ email: "siswa3@nura.education", name: "Rizky Pratama", password: "Siswa123!", role: "STUDENT" }),
  ]);
  console.log("✔ Pengguna contoh dibuat");

  const categoryNames = ["Al-Qur'an & Tajwid", "Bahasa Arab", "Teknologi", "Bahasa Inggris", "Pengembangan Diri"];
  const categories: Record<string, string> = {};
  for (const name of categoryNames) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const cat = await prisma.category.upsert({ where: { slug }, update: {}, create: { name, slug } });
    categories[name] = cat.id;
  }
  console.log("✔ Kategori dibuat");

  // ---------- Kursus 1: Tajwid ----------
  if (!(await prisma.course.findUnique({ where: { slug: "dasar-dasar-tajwid" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Dasar-Dasar Tajwid",
        slug: "dasar-dasar-tajwid",
        summary: "Pelajari kaidah dasar membaca Al-Qur'an dengan benar: makharijul huruf, hukum nun sukun, dan mad.",
        description: `## Apa yang akan Anda pelajari?

- Pengertian dan hukum mempelajari ilmu tajwid
- Makharijul huruf (tempat keluarnya huruf)
- Hukum nun sukun dan tanwin
- Hukum mad (bacaan panjang)

## Untuk siapa kursus ini?

Kursus ini cocok untuk **pemula** yang sudah mengenal huruf hijaiyah dan ingin memperbaiki bacaan Al-Qur'an.`,
        level: "BEGINNER",
        status: "PUBLISHED",
        publishedAt: new Date(),
        instructorId: instructor.id,
        categoryId: categories["Al-Qur'an & Tajwid"],
      },
    });

    const m1 = await prisma.module.create({ data: { courseId: course.id, title: "Pengenalan Ilmu Tajwid", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 1,
        title: "Apa itu Tajwid?",
        durationMinutes: 10,
        isPreview: true,
        content: `# Pengertian Tajwid

Secara bahasa, **tajwid** berarti *memperindah* atau *membaguskan*. Secara istilah, tajwid adalah ilmu yang mempelajari cara membaca huruf-huruf Al-Qur'an dengan benar, sesuai makhraj dan sifatnya.

## Hukum mempelajarinya

- Mempelajari teori ilmu tajwid hukumnya **fardhu kifayah**.
- Membaca Al-Qur'an dengan tajwid hukumnya **fardhu 'ain** bagi setiap muslim.

> Tujuan utama tajwid adalah menjaga lisan dari kesalahan saat membaca Al-Qur'an.`,
      },
    });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 2,
        title: "Makharijul Huruf",
        durationMinutes: 20,
        content: `# Makharijul Huruf

Makharijul huruf adalah **tempat keluarnya huruf**. Secara garis besar terdapat 5 tempat utama:

| No | Tempat | Contoh huruf |
|----|--------|--------------|
| 1 | Al-Jauf (rongga mulut) | Huruf mad |
| 2 | Al-Halq (tenggorokan) | ء هـ ع ح غ خ |
| 3 | Al-Lisan (lidah) | ق ك ج ش ي ... |
| 4 | Asy-Syafatain (dua bibir) | ف ب م و |
| 5 | Al-Khaisyum (pangkal hidung) | Dengung (ghunnah) |

Latihlah pengucapan setiap huruf secara perlahan sambil memperhatikan tempat keluarnya.`,
      },
    });
    const quiz1 = await prisma.quiz.create({
      data: {
        moduleId: m1.id,
        position: 3,
        title: "Kuis: Pengenalan Tajwid",
        description: "Uji pemahaman Anda tentang pengertian tajwid dan makharijul huruf.",
        passingScore: 70,
        timeLimitMinutes: 10,
        isPublished: true,
      },
    });
    const q1Data = [
      {
        text: "Apa arti kata *tajwid* secara bahasa?",
        type: "SINGLE_CHOICE" as const,
        options: [["Memperindah / membaguskan", true], ["Membaca cepat", false], ["Menghafal", false], ["Menulis", false]] as const,
        explanation: "Tajwid secara bahasa berarti memperindah atau membaguskan.",
      },
      {
        text: "Hukum membaca Al-Qur'an dengan tajwid bagi setiap muslim adalah fardhu 'ain.",
        type: "TRUE_FALSE" as const,
        options: [["Benar", true], ["Salah", false]] as const,
      },
      {
        text: "Manakah yang termasuk tempat keluarnya huruf (makhraj)? (pilih semua yang benar)",
        type: "MULTIPLE_CHOICE" as const,
        options: [["Al-Halq (tenggorokan)", true], ["Asy-Syafatain (dua bibir)", true], ["Al-Qalb (hati)", false], ["Al-Lisan (lidah)", true]] as const,
      },
      {
        text: "Huruf ب dan م keluar dari makhraj…",
        type: "SINGLE_CHOICE" as const,
        options: [["Asy-Syafatain (dua bibir)", true], ["Al-Halq", false], ["Al-Jauf", false]] as const,
      },
    ];
    for (const [i, q] of q1Data.entries()) {
      await prisma.question.create({
        data: {
          quizId: quiz1.id,
          position: i + 1,
          text: q.text,
          type: q.type,
          explanation: "explanation" in q ? q.explanation : null,
          points: 1,
          options: { create: q.options.map(([text, isCorrect], j) => ({ text, isCorrect, position: j + 1 })) },
        },
      });
    }

    const m2 = await prisma.module.create({ data: { courseId: course.id, title: "Hukum Nun Sukun dan Tanwin", position: 2 } });
    await prisma.lesson.create({
      data: {
        moduleId: m2.id,
        position: 1,
        title: "Izhar, Idgham, Iqlab, dan Ikhfa",
        durationMinutes: 25,
        content: `# Hukum Nun Sukun dan Tanwin

Apabila nun sukun (نْ) atau tanwin bertemu dengan huruf hijaiyah, maka ada **empat hukum** bacaan:

1. **Izhar** — dibaca jelas, bertemu huruf halqi (ء هـ ع ح غ خ).
2. **Idgham** — dimasukkan/dilebur ke huruf berikutnya (ي ر م ل و ن).
3. **Iqlab** — nun sukun/tanwin berubah menjadi mim, bertemu huruf ب.
4. **Ikhfa** — dibaca samar-samar, bertemu 15 huruf sisanya.

Perhatikan contoh pada mushaf dan latih bacaan Anda bersama pengajar.`,
      },
    });
    await prisma.assignment.create({
      data: {
        moduleId: m2.id,
        position: 2,
        title: "Tugas: Identifikasi Hukum Bacaan",
        instructions: `Bacalah **QS. Al-Baqarah ayat 1–5**, lalu identifikasi minimal **5 contoh** hukum nun sukun/tanwin beserta alasannya.

Tuliskan jawaban Anda pada kolom jawaban atau unggah dalam bentuk file PDF/Word.`,
        maxPoints: 100,
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        isPublished: true,
      },
    });

    await prisma.announcement.create({
      data: {
        courseId: course.id,
        authorId: instructor.id,
        title: "Selamat datang di kelas Dasar-Dasar Tajwid!",
        body: "Assalamu'alaikum. Silakan mulai dari Modul 1 dan kerjakan kuis setelah mempelajari materi. Jangan ragu bertanya di forum diskusi.",
      },
    });

    for (const s of students.slice(0, 2)) {
      await prisma.enrollment.create({ data: { userId: s.id, courseId: course.id } });
    }
    const firstLesson = await prisma.lesson.findFirst({ where: { moduleId: m1.id, position: 1 } });
    if (firstLesson) await prisma.lessonProgress.create({ data: { userId: students[0].id, lessonId: firstLesson.id } });

    await prisma.discussionThread.create({
      data: {
        courseId: course.id,
        authorId: students[1].id,
        title: "Bagaimana cara melatih makhraj huruf ع?",
        body: "Saya masih sering tertukar antara ع dan ء. Ada tips latihannya?",
        replies: {
          create: [{ authorId: instructor.id, body: "Coba latih dengan menahan napas sejenak di tengah tenggorokan, lalu ucapkan perlahan. Rekam suara Anda dan bandingkan." }],
        },
      },
    });
    console.log("✔ Kursus contoh: Dasar-Dasar Tajwid");
  }

  // ---------- Kursus 2: Web ----------
  if (!(await prisma.course.findUnique({ where: { slug: "pengantar-pemrograman-web" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Pengantar Pemrograman Web",
        slug: "pengantar-pemrograman-web",
        summary: "Bangun halaman web pertama Anda dengan HTML dan CSS, dari nol hingga dapat dipublikasikan.",
        description: `Kursus ini membimbing Anda memahami cara kerja web dan membuat halaman web sederhana menggunakan **HTML** dan **CSS**.

### Prasyarat
- Komputer/laptop dengan browser modern
- Editor teks (misalnya Visual Studio Code)`,
        level: "BEGINNER",
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 60_000),
        instructorId: instructor2.id,
        categoryId: categories["Teknologi"],
      },
    });
    const m1 = await prisma.module.create({ data: { courseId: course.id, title: "Mengenal Web", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 1,
        title: "Bagaimana Web Bekerja",
        durationMinutes: 15,
        isPreview: true,
        content: `# Bagaimana Web Bekerja

Saat Anda mengetik alamat situs di browser, terjadi beberapa langkah:

1. Browser mencari alamat IP server melalui **DNS**.
2. Browser mengirim **HTTP request** ke server.
3. Server mengirim **HTTP response** berisi HTML, CSS, dan JavaScript.
4. Browser **merender** halaman tersebut.`,
      },
    });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 2,
        title: "Struktur Dasar HTML",
        durationMinutes: 20,
        content: `# Struktur Dasar HTML

\`\`\`html
<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <title>Halaman Pertamaku</title>
  </head>
  <body>
    <h1>Halo, Dunia!</h1>
    <p>Ini halaman web pertamaku.</p>
  </body>
</html>
\`\`\`

Simpan sebagai \`index.html\` lalu buka di browser.`,
      },
    });
    const quiz = await prisma.quiz.create({
      data: { moduleId: m1.id, position: 3, title: "Kuis: Dasar HTML", passingScore: 60, isPublished: true, maxAttempts: 3 },
    });
    const qData = [
      { text: "Kepanjangan dari HTML adalah…", options: [["HyperText Markup Language", true], ["High Tech Modern Language", false], ["Home Tool Markup Language", false]] as const },
      { text: "Tag untuk judul paling besar adalah…", options: [["<h1>", true], ["<h6>", false], ["<title>", false], ["<head>", false]] as const },
      { text: "DNS berfungsi menerjemahkan nama domain menjadi alamat IP.", type: "TRUE_FALSE" as const, options: [["Benar", true], ["Salah", false]] as const },
    ];
    for (const [i, q] of qData.entries()) {
      await prisma.question.create({
        data: {
          quizId: quiz.id,
          position: i + 1,
          text: q.text,
          type: "type" in q ? q.type : "SINGLE_CHOICE",
          options: { create: q.options.map(([text, isCorrect], j) => ({ text, isCorrect, position: j + 1 })) },
        },
      });
    }
    const m2 = await prisma.module.create({ data: { courseId: course.id, title: "Menata Tampilan dengan CSS", position: 2 } });
    await prisma.lesson.create({
      data: {
        moduleId: m2.id,
        position: 1,
        title: "Selector dan Properti CSS",
        durationMinutes: 25,
        content: `# Selector dan Properti CSS

\`\`\`css
h1 {
  color: #146d5e;
  font-size: 32px;
}
.kartu {
  padding: 16px;
  border-radius: 8px;
}
\`\`\`

- **Selector** menentukan elemen yang diberi gaya.
- **Properti** dan **nilai** menentukan gaya yang diterapkan.`,
      },
    });
    await prisma.assignment.create({
      data: {
        moduleId: m2.id,
        position: 2,
        title: "Proyek: Halaman Profil Pribadi",
        instructions: "Buat halaman profil pribadi menggunakan HTML dan CSS. Kumpulkan tautan (GitHub Pages/CodePen) atau unggah file ZIP proyek Anda.",
        maxPoints: 100,
        dueDate: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
        isPublished: true,
      },
    });
    await prisma.enrollment.create({ data: { userId: students[0].id, courseId: course.id } });
    await prisma.enrollment.create({ data: { userId: students[2].id, courseId: course.id } });
    console.log("✔ Kursus contoh: Pengantar Pemrograman Web");
  }

  // ---------- Kursus 3: Draf ----------
  if (!(await prisma.course.findUnique({ where: { slug: "percakapan-bahasa-inggris-sehari-hari" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Percakapan Bahasa Inggris Sehari-hari",
        slug: "percakapan-bahasa-inggris-sehari-hari",
        summary: "Latih kemampuan berbicara bahasa Inggris untuk situasi sehari-hari dengan percaya diri.",
        level: "INTERMEDIATE",
        status: "DRAFT",
        instructorId: instructor.id,
        categoryId: categories["Bahasa Inggris"],
      },
    });
    const m = await prisma.module.create({ data: { courseId: course.id, title: "Greetings & Introductions", position: 1 } });
    await prisma.lesson.create({
      data: { moduleId: m.id, position: 1, title: "Introducing Yourself", content: "Materi sedang disusun." },
    });
    console.log("✔ Kursus contoh (draf): Percakapan Bahasa Inggris Sehari-hari");
  }

  console.log("\nAkun contoh:");
  console.log(`  Admin    : ${adminEmail} / ${process.env.SEED_ADMIN_PASSWORD ? "(sesuai SEED_ADMIN_PASSWORD)" : adminPassword}`);
  console.log("  Pengajar : pengajar@nura.education / Pengajar123!");
  console.log("  Peserta  : siswa@nura.education / Siswa123!");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
