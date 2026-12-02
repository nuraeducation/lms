/**
 * Seed database Nura Education.
 * - Selalu: akun administrator, Program bimbingan, dan Mata Pelajaran (tidak menimpa perubahan admin).
 * - Jika SEED_DEMO != "false": pengajar, siswa, dan kelas contoh (Reguler, UTBK, Kedinasan).
 * Aman dijalankan berulang kali (idempoten).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { gradeQuiz, readSectionMinimums } from "../src/lib/quiz-grading";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

type Grade = "X" | "XI" | "XII" | "ALUMNI";
type Role = "ADMIN" | "INSTRUCTOR" | "STUDENT";
type QType = "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "WEIGHTED";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

async function upsertUser(data: { email: string; name: string; password: string; role: Role; bio?: string; gradeLevel?: Grade; school?: string }) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) return existing;
  const { password, ...rest } = data;
  return prisma.user.create({ data: { ...rest, passwordHash: await bcrypt.hash(password, 11) } });
}

// ---------------------------------------------------------------------------
// Struktur program Nura Education
// ---------------------------------------------------------------------------
const PROGRAMS = [
  {
    name: "Kelas Reguler",
    description:
      "Bimbingan rutin Kelas X, XI, dan XII untuk 6 mata pelajaran: Matematika, Fisika, Kimia, Biologi, Bahasa Inggris, dan Bahasa Indonesia. Fokus pada pemahaman konsep, nilai rapor, dan ujian sekolah.",
  },
  {
    name: "Persiapan UTBK-SNBT",
    description:
      "Persiapan masuk PTN melalui UTBK-SNBT: Tes Potensi Skolastik, Literasi Bahasa Indonesia dan Bahasa Inggris, serta Penalaran Matematika — dengan tryout berkala, pembahasan, dan peringkat.",
  },
  {
    name: "Persiapan Sekolah Kedinasan",
    description:
      "Persiapan seleksi sekolah kedinasan (mis. PKN STAN, IPDN, Polstat STIS, STMKG): Seleksi Kompetensi Dasar (TWK, TIU, TKP) dengan tryout bersistem penilaian SKD dan batas nilai per subtes.",
  },
];

const SUBJECTS = [
  "Matematika",
  "Fisika",
  "Kimia",
  "Biologi",
  "Bahasa Inggris",
  "Bahasa Indonesia",
  "Tes Potensi Skolastik",
  "Literasi Bahasa Indonesia",
  "Literasi Bahasa Inggris",
  "Penalaran Matematika",
  "SKD (TWK, TIU, TKP)",
];

type QuestionSeed = {
  text: string;
  type?: QType;
  section?: string;
  points?: number;
  explanation?: string;
  /** [teks, benar?] atau [teks, skor] untuk WEIGHTED */
  options: [string, boolean | number][];
};

async function createQuestions(quizId: string, questions: QuestionSeed[]) {
  for (const [i, q] of questions.entries()) {
    const type = q.type ?? "SINGLE_CHOICE";
    const weighted = type === "WEIGHTED";
    const maxScore = weighted ? Math.max(...q.options.map(([, v]) => Number(v))) : 0;
    await prisma.question.create({
      data: {
        quizId,
        position: i + 1,
        type,
        section: q.section ?? null,
        text: q.text,
        explanation: q.explanation ?? null,
        points: weighted ? maxScore : (q.points ?? 1),
        options: {
          create: q.options.map(([text, v], j) => ({
            text,
            position: j + 1,
            isCorrect: weighted ? Number(v) === maxScore : v === true,
            score: weighted ? Number(v) : 0,
          })),
        },
      },
    });
  }
}

/** Buat satu percobaan kuis yang sudah dinilai (untuk contoh peringkat). */
async function seedAttempt(quizId: string, userId: string, pick: (q: { options: { id: string; isCorrect: boolean; score: number }[] }, i: number) => string) {
  const quiz = await prisma.quiz.findUniqueOrThrow({
    where: { id: quizId },
    include: { questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } } },
  });
  const answers: Record<string, string[]> = {};
  quiz.questions.forEach((q, i) => (answers[q.id] = [pick(q, i)]));
  const r = gradeQuiz(quiz.questions, answers, quiz.passingScore, readSectionMinimums(quiz.sectionMinimums));
  const started = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  await prisma.quizAttempt.create({
    data: {
      quizId,
      userId,
      startedAt: started,
      submittedAt: new Date(started.getTime() + 12 * 60 * 1000),
      score: r.score,
      maxScore: r.maxScore,
      percentage: r.percentage,
      passed: r.passed,
      sectionScores: r.sections.length ? r.sections : undefined,
      answers: { create: r.answers },
    },
  });
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@nura.education").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin123!";
  const admin = await upsertUser({ email: adminEmail, name: "Administrator Nura", password: adminPassword, role: "ADMIN" });
  console.log(`✔ Admin: ${admin.email}`);

  const programs: Record<string, string> = {};
  for (const [i, p] of PROGRAMS.entries()) {
    const row = await prisma.program.upsert({
      where: { slug: slug(p.name) },
      update: {},
      create: { name: p.name, slug: slug(p.name), description: p.description, position: i + 1 },
    });
    programs[p.name] = row.id;
  }
  const subjects: Record<string, string> = {};
  for (const name of SUBJECTS) {
    const row = await prisma.subject.upsert({ where: { slug: slug(name) }, update: {}, create: { name, slug: slug(name) } });
    subjects[name] = row.id;
  }
  console.log("✔ Program & mata pelajaran");

  if ((process.env.SEED_DEMO ?? "true").toLowerCase() === "false") {
    console.log("SEED_DEMO=false → data contoh dilewati.");
    return;
  }

  const rina = await upsertUser({
    email: "pengajar@nura.education",
    name: "Rina Kartika, S.Pd.",
    password: "Pengajar123!",
    role: "INSTRUCTOR",
    bio: "Tutor Matematika dan Penalaran Matematika UTBK. Berpengalaman membimbing siswa SMA lebih dari 8 tahun.",
  });
  const dimas = await upsertUser({
    email: "pengajar2@nura.education",
    name: "Dimas Prasetyo, S.Si.",
    password: "Pengajar123!",
    role: "INSTRUCTOR",
    bio: "Tutor Fisika dan pembimbing persiapan SKD Sekolah Kedinasan.",
  });
  const [ahmad, siti, rizky] = await Promise.all([
    upsertUser({ email: "siswa@nura.education", name: "Ahmad Fauzi", password: "Siswa123!", role: "STUDENT", gradeLevel: "XII", school: "SMA Harapan Bangsa" }),
    upsertUser({ email: "siswa2@nura.education", name: "Siti Nurhaliza", password: "Siswa123!", role: "STUDENT", gradeLevel: "X", school: "SMA Harapan Bangsa" }),
    upsertUser({ email: "siswa3@nura.education", name: "Rizky Pratama", password: "Siswa123!", role: "STUDENT", gradeLevel: "ALUMNI", school: "SMA Tunas Mandiri" }),
  ]);
  console.log("✔ Pengajar & siswa contoh");

  // ---------- Kelas Reguler: Matematika X ----------
  if (!(await prisma.course.findUnique({ where: { slug: "matematika-x-eksponen-logaritma" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Matematika Kelas X: Eksponen dan Logaritma",
        slug: "matematika-x-eksponen-logaritma",
        summary: "Kuasai sifat-sifat eksponen dan logaritma, persamaan eksponen sederhana, serta latihan soal bertahap.",
        description: `## Yang akan dipelajari

- Konsep dan sifat-sifat bilangan berpangkat (eksponen)
- Persamaan eksponen sederhana
- Konsep dan sifat-sifat logaritma

## Cara belajar

Pelajari materi setiap bab, tandai selesai, lalu kerjakan **latihan soal**. Kumpulkan tugas sebelum tenggat agar dapat dibahas di pertemuan kelas.`,
        gradeLevel: "X",
        status: "PUBLISHED",
        publishedAt: new Date(),
        instructorId: rina.id,
        programId: programs["Kelas Reguler"],
        subjectId: subjects["Matematika"],
      },
    });
    const m1 = await prisma.module.create({ data: { courseId: course.id, title: "Bab 1: Eksponen", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 1,
        title: "Konsep dan Sifat Eksponen",
        durationMinutes: 20,
        isPreview: true,
        content: `# Konsep Eksponen

Bentuk **aⁿ** (dibaca "a pangkat n") berarti perkalian **a** sebanyak **n** kali:

> aⁿ = a × a × … × a (sebanyak n faktor)

## Sifat-sifat eksponen

Untuk a, b ≠ 0 dan m, n bilangan bulat:

| No | Sifat | Contoh |
|----|-------|--------|
| 1 | aᵐ × aⁿ = aᵐ⁺ⁿ | 2³ × 2² = 2⁵ = 32 |
| 2 | aᵐ : aⁿ = aᵐ⁻ⁿ | 5⁴ : 5² = 5² = 25 |
| 3 | (aᵐ)ⁿ = aᵐ·ⁿ | (3²)² = 3⁴ = 81 |
| 4 | (a × b)ⁿ = aⁿ × bⁿ | (2 × 3)² = 4 × 9 = 36 |
| 5 | a⁰ = 1 | 7⁰ = 1 |
| 6 | a⁻ⁿ = 1/aⁿ | 2⁻³ = 1/8 |

**Tips:** ubah semua bilangan ke basis yang sama sebelum menyederhanakan, misalnya 8 = 2³ dan 27 = 3³.`,
      },
    });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 2,
        title: "Persamaan Eksponen Sederhana",
        durationMinutes: 20,
        content: `# Persamaan Eksponen

Jika **aᶠ⁽ˣ⁾ = aᵍ⁽ˣ⁾** dengan a > 0 dan a ≠ 1, maka **f(x) = g(x)**.

### Contoh

Tentukan x yang memenuhi 3²ˣ⁻¹ = 27.

1. Samakan basis: 27 = 3³, sehingga 3²ˣ⁻¹ = 3³
2. Samakan pangkat: 2x − 1 = 3
3. Jadi **x = 2**

### Latihan mandiri

- 2ˣ = 64
- 5ˣ⁺¹ = 125
- 4ˣ = 8 (petunjuk: ubah ke basis 2)`,
      },
    });
    const quiz = await prisma.quiz.create({
      data: {
        moduleId: m1.id,
        position: 3,
        title: "Latihan Soal: Eksponen",
        description: "Kerjakan 5 soal berikut. Nilai minimal lulus 60. Pembahasan tersedia setelah dikumpulkan.",
        passingScore: 60,
        timeLimitMinutes: 15,
        isPublished: true,
      },
    });
    await createQuestions(quiz.id, [
      { text: "Hasil dari 2³ × 2⁴ adalah …", options: [["128", true], ["64", false], ["2¹²", false], ["4⁷", false]], explanation: "2³ × 2⁴ = 2³⁺⁴ = 2⁷ = 128." },
      { text: "Bentuk sederhana dari (3²)³ adalah …", options: [["3⁶", true], ["3⁵", false], ["9⁵", false], ["3⁸", false]], explanation: "(aᵐ)ⁿ = aᵐ·ⁿ, sehingga (3²)³ = 3⁶." },
      { text: "Untuk setiap bilangan a ≠ 0 berlaku a⁰ = 1.", type: "TRUE_FALSE", options: [["Benar", true], ["Salah", false]] },
      {
        text: "Manakah yang bernilai sama dengan 1/8? (pilih semua yang benar)",
        type: "MULTIPLE_CHOICE",
        options: [["2⁻³", true], ["8⁻¹", true], ["(1/2)³", true], ["−2³", false]],
        explanation: "2⁻³ = 1/2³ = 1/8, 8⁻¹ = 1/8, (1/2)³ = 1/8, sedangkan −2³ = −8.",
      },
      { text: "Nilai x yang memenuhi 2ˣ⁺¹ = 32 adalah …", options: [["4", true], ["5", false], ["3", false], ["16", false]], explanation: "32 = 2⁵, maka x + 1 = 5 sehingga x = 4." },
    ]);

    const m2 = await prisma.module.create({ data: { courseId: course.id, title: "Bab 2: Logaritma", position: 2 } });
    await prisma.lesson.create({
      data: {
        moduleId: m2.id,
        position: 1,
        title: "Konsep dan Sifat Logaritma",
        durationMinutes: 25,
        content: `# Logaritma

Logaritma adalah kebalikan dari eksponen:

> **ᵃlog b = c ⇔ aᶜ = b**, dengan a > 0, a ≠ 1, dan b > 0

Contoh: ²log 8 = 3 karena 2³ = 8.

## Sifat-sifat logaritma

1. ᵃlog a = 1 dan ᵃlog 1 = 0
2. ᵃlog (b × c) = ᵃlog b + ᵃlog c
3. ᵃlog (b / c) = ᵃlog b − ᵃlog c
4. ᵃlog bⁿ = n × ᵃlog b
5. ᵃlog b = ᶜlog b / ᶜlog a (ganti basis)

### Contoh

²log 4 + ²log 8 = ²log (4 × 8) = ²log 32 = **5**`,
      },
    });
    await prisma.assignment.create({
      data: {
        moduleId: m2.id,
        position: 2,
        title: "Tugas: Latihan Soal Logaritma",
        instructions: `Kerjakan soal berikut **beserta langkah penyelesaiannya**:

1. ²log 64
2. ³log (1/27)
3. ⁵log 25 + ⁵log 5
4. Jika log 2 = 0,301, tentukan log 8

Tulis jawaban di kolom jawaban, atau unggah foto/scan lembar jawaban (PDF/JPG).`,
        maxPoints: 100,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        isPublished: true,
      },
    });
    await prisma.announcement.create({
      data: {
        courseId: course.id,
        authorId: rina.id,
        title: "Selamat datang di kelas Matematika X!",
        body: "Pelajari Bab 1 terlebih dahulu dan kerjakan latihan soalnya sebelum pertemuan berikutnya. Silakan bertanya di forum diskusi bila ada materi yang belum dipahami.",
      },
    });
    for (const s of [ahmad, siti]) await prisma.enrollment.create({ data: { userId: s.id, courseId: course.id } });
    const first = await prisma.lesson.findFirst({ where: { moduleId: m1.id, position: 1 } });
    if (first) await prisma.lessonProgress.create({ data: { userId: siti.id, lessonId: first.id } });
    await prisma.discussionThread.create({
      data: {
        courseId: course.id,
        authorId: siti.id,
        title: "Bagaimana menyelesaikan 4ˣ = 8?",
        body: "Saya bingung karena basisnya berbeda. Mohon penjelasannya.",
        replies: {
          create: [{ authorId: rina.id, body: "Ubah ke basis 2: 4ˣ = (2²)ˣ = 2²ˣ dan 8 = 2³. Jadi 2x = 3, sehingga x = 3/2." }],
        },
      },
    });
    console.log("✔ Kelas contoh: Matematika Kelas X");
  }

  // ---------- Kelas Reguler: Fisika X ----------
  if (!(await prisma.course.findUnique({ where: { slug: "fisika-x-gerak-lurus" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Fisika Kelas X: Gerak Lurus",
        slug: "fisika-x-gerak-lurus",
        summary: "Pahami gerak lurus beraturan (GLB) dan gerak lurus berubah beraturan (GLBB) lengkap dengan contoh soal.",
        gradeLevel: "X",
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 60_000),
        instructorId: dimas.id,
        programId: programs["Kelas Reguler"],
        subjectId: subjects["Fisika"],
      },
    });
    const m = await prisma.module.create({ data: { courseId: course.id, title: "Bab 1: GLB dan GLBB", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m.id,
        position: 1,
        title: "Gerak Lurus Beraturan (GLB)",
        durationMinutes: 15,
        isPreview: true,
        content: `# Gerak Lurus Beraturan

GLB adalah gerak pada lintasan lurus dengan **kecepatan tetap** (percepatan nol).

> **s = v × t**

Keterangan: s = jarak (m), v = kecepatan (m/s), t = waktu (s).

**Konversi penting:** 1 km/jam = 1000 m / 3600 s, sehingga 72 km/jam = 20 m/s.`,
      },
    });
    await prisma.lesson.create({
      data: {
        moduleId: m.id,
        position: 2,
        title: "Gerak Lurus Berubah Beraturan (GLBB)",
        durationMinutes: 25,
        content: `# Gerak Lurus Berubah Beraturan

GLBB adalah gerak lurus dengan **percepatan tetap**.

| Rumus | Keterangan |
|-------|-----------|
| vₜ = v₀ + a·t | kecepatan akhir |
| s = v₀·t + ½·a·t² | jarak tempuh |
| vₜ² = v₀² + 2·a·s | tanpa variabel waktu |

### Contoh

Benda mula-mula diam (v₀ = 0) dipercepat 2 m/s² selama 5 s:
- vₜ = 0 + 2 × 5 = **10 m/s**
- s = 0 + ½ × 2 × 5² = **25 m**`,
      },
    });
    const quiz = await prisma.quiz.create({
      data: { moduleId: m.id, position: 3, title: "Latihan Soal: Gerak Lurus", passingScore: 60, isPublished: true, maxAttempts: 3 },
    });
    await createQuestions(quiz.id, [
      { text: "Sebuah mobil bergerak dengan kecepatan tetap 72 km/jam. Kecepatan tersebut dalam m/s adalah …", options: [["20 m/s", true], ["7,2 m/s", false], ["36 m/s", false], ["25 m/s", false]] },
      { text: "Benda mula-mula diam dipercepat 2 m/s² selama 5 s. Kecepatan akhirnya adalah …", options: [["10 m/s", true], ["5 m/s", false], ["2,5 m/s", false], ["25 m/s", false]] },
      { text: "Benda mula-mula diam dipercepat 2 m/s² selama 5 s. Jarak yang ditempuh adalah …", options: [["25 m", true], ["50 m", false], ["10 m", false], ["12,5 m", false]] },
    ]);
    await prisma.enrollment.create({ data: { userId: siti.id, courseId: course.id } });
    console.log("✔ Kelas contoh: Fisika Kelas X");
  }

  // ---------- UTBK-SNBT ----------
  if (!(await prisma.course.findUnique({ where: { slug: "tryout-utbk-penalaran-matematika" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Tryout UTBK-SNBT: Kuantitatif & Penalaran Matematika",
        slug: "tryout-utbk-penalaran-matematika",
        summary: "Latihan dan tryout mini Pengetahuan Kuantitatif serta Penalaran Matematika dengan skor per subtes dan peringkat.",
        description: "Tryout dikerjakan dengan batas waktu. Setelah selesai, lihat skor per subtes, pembahasan, dan posisi Anda di peringkat peserta.",
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 120_000),
        instructorId: rina.id,
        programId: programs["Persiapan UTBK-SNBT"],
        subjectId: subjects["Penalaran Matematika"],
      },
    });
    const m = await prisma.module.create({ data: { courseId: course.id, title: "Tryout 1", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m.id,
        position: 1,
        title: "Petunjuk Tryout & Strategi Pengerjaan",
        durationMinutes: 5,
        isPreview: true,
        content: `# Petunjuk Tryout

- Kerjakan dalam **satu kali duduk**; waktu berjalan sejak tombol *Mulai* ditekan.
- Jawaban terkumpul otomatis ketika waktu habis.
- Kerjakan soal yang mudah terlebih dahulu, lalu kembali ke soal yang sulit.
- Setelah selesai, pelajari **pembahasan** dan catat tipe soal yang masih sering salah.`,
      },
    });
    const quiz = await prisma.quiz.create({
      data: {
        moduleId: m.id,
        position: 2,
        title: "Tryout Mini 1: PK & PM",
        description: "5 soal · 20 menit · subtes Pengetahuan Kuantitatif dan Penalaran Matematika.",
        passingScore: 60,
        timeLimitMinutes: 20,
        showRanking: true,
        isPublished: true,
      },
    });
    await createQuestions(quiz.id, [
      { section: "Pengetahuan Kuantitatif", text: "Jika 3x − 7 = 11, nilai 2x + 1 adalah …", options: [["13", true], ["12", false], ["11", false], ["19", false], ["7", false]], explanation: "3x = 18 → x = 6, sehingga 2x + 1 = 13." },
      { section: "Pengetahuan Kuantitatif", text: "Rata-rata lima bilangan adalah 12. Setelah ditambah satu bilangan, rata-ratanya menjadi 13. Bilangan yang ditambahkan adalah …", options: [["18", true], ["13", false], ["15", false], ["17", false], ["20", false]], explanation: "Jumlah baru 6 × 13 = 78, jumlah lama 5 × 12 = 60, selisihnya 18." },
      { section: "Pengetahuan Kuantitatif", text: "P = 0,25 × 48 dan Q = ¾ × 16. Hubungan P dan Q yang tepat adalah …", options: [["P = Q", true], ["P > Q", false], ["P < Q", false], ["Tidak dapat ditentukan", false]], explanation: "P = 12 dan Q = 12." },
      { section: "Penalaran Matematika", text: "Harga sebuah tas Rp200.000. Toko memberi diskon 25%, lalu diskon tambahan 10% dari harga setelah diskon pertama. Harga yang dibayar adalah …", options: [["Rp135.000", true], ["Rp130.000", false], ["Rp140.000", false], ["Rp150.000", false], ["Rp125.000", false]], explanation: "200.000 × 75% = 150.000, lalu 150.000 × 90% = 135.000." },
      { section: "Penalaran Matematika", text: "Perbandingan uang Andi dan Budi 3 : 5. Jika jumlah uang mereka Rp640.000, selisih uang mereka adalah …", options: [["Rp160.000", true], ["Rp240.000", false], ["Rp400.000", false], ["Rp80.000", false], ["Rp200.000", false]], explanation: "Satu bagian = 640.000 / 8 = 80.000; selisih 2 bagian = 160.000." },
    ]);
    for (const s of [ahmad, rizky]) await prisma.enrollment.create({ data: { userId: s.id, courseId: course.id } });
    // Contoh hasil tryout untuk peringkat: Rizky menjawab benar 4 dari 5.
    await seedAttempt(quiz.id, rizky.id, (q, i) => (i === 2 ? q.options.find((o) => !o.isCorrect)!.id : q.options.find((o) => o.isCorrect)!.id));
    console.log("✔ Kelas contoh: Tryout UTBK-SNBT");
  }

  // ---------- Sekolah Kedinasan ----------
  if (!(await prisma.course.findUnique({ where: { slug: "persiapan-skd-sekolah-kedinasan" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Persiapan SKD Sekolah Kedinasan",
        slug: "persiapan-skd-sekolah-kedinasan",
        summary: "Kenali struktur SKD (TWK, TIU, TKP), sistem penilaian, dan latih kemampuan lewat tryout bersistem skor SKD.",
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 180_000),
        instructorId: dimas.id,
        programId: programs["Persiapan Sekolah Kedinasan"],
        subjectId: subjects["SKD (TWK, TIU, TKP)"],
      },
    });
    const m1 = await prisma.module.create({ data: { courseId: course.id, title: "Mengenal SKD", position: 1 } });
    await prisma.lesson.create({
      data: {
        moduleId: m1.id,
        position: 1,
        title: "Struktur dan Sistem Penilaian SKD",
        durationMinutes: 15,
        isPreview: true,
        content: `# Seleksi Kompetensi Dasar (SKD)

SKD dikerjakan dengan sistem CAT dan terdiri atas tiga subtes:

| Subtes | Jumlah soal | Penilaian |
|--------|-------------|-----------|
| TWK — Tes Wawasan Kebangsaan | 30 | benar 5, salah/kosong 0 |
| TIU — Tes Intelegensi Umum | 35 | benar 5, salah/kosong 0 |
| TKP — Tes Karakteristik Pribadi | 45 | setiap pilihan bernilai 1–5 |

Peserta harus mencapai **nilai ambang batas (passing grade) pada setiap subtes**. Pada beberapa periode seleksi terakhir, nilai ambang batasnya TWK 65, TIU 80, dan TKP 166.

> Ketentuan dapat berubah setiap tahun — selalu cek pengumuman resmi sekolah kedinasan yang dituju.`,
      },
    });
    const quiz = await prisma.quiz.create({
      data: {
        moduleId: m1.id,
        position: 2,
        title: "Tryout Mini SKD",
        description:
          "6 soal (2 TWK, 2 TIU, 2 TKP) dengan penilaian seperti SKD. Batas minimum pada tryout mini ini disesuaikan dengan jumlah soal: TWK 5, TIU 5, TKP 8.",
        passingScore: 0,
        timeLimitMinutes: 15,
        showRanking: true,
        sectionMinimums: [
          { section: "TWK", minimum: 5 },
          { section: "TIU", minimum: 5 },
          { section: "TKP", minimum: 8 },
        ],
        isPublished: true,
      },
    });
    await createQuestions(quiz.id, [
      { section: "TWK", points: 5, text: "Pancasila sebagai dasar negara disahkan oleh PPKI pada tanggal …", options: [["18 Agustus 1945", true], ["1 Juni 1945", false], ["17 Agustus 1945", false], ["22 Juni 1945", false], ["29 Mei 1945", false]] },
      { section: "TWK", points: 5, text: "Semboyan Bhinneka Tunggal Ika berasal dari kitab …", options: [["Sutasoma", true], ["Negarakertagama", false], ["Arjunawiwaha", false], ["Pararaton", false], ["Bharatayudha", false]], explanation: "Kitab Sutasoma karya Mpu Tantular." },
      { section: "TIU", points: 5, text: "2, 6, 18, 54, … Bilangan berikutnya adalah …", options: [["162", true], ["108", false], ["72", false], ["148", false], ["216", false]], explanation: "Setiap suku dikali 3." },
      {
        section: "TIU",
        points: 5,
        text: "Semua peserta tryout membawa kartu ujian. Rina adalah peserta tryout. Kesimpulan yang tepat adalah …",
        options: [["Rina membawa kartu ujian", true], ["Rina tidak membawa kartu ujian", false], ["Sebagian peserta tidak membawa kartu ujian", false], ["Rina mungkin membawa kartu ujian", false], ["Tidak dapat disimpulkan", false]],
      },
      {
        section: "TKP",
        type: "WEIGHTED",
        text: "Dalam tugas kelompok, salah satu anggota tidak ikut bekerja. Sikap Anda …",
        options: [
          ["Mengajaknya berdiskusi untuk membagi tugas sesuai kemampuannya", 5],
          ["Mengingatkannya secara langsung agar ikut berkontribusi", 4],
          ["Melaporkannya kepada guru pembimbing", 3],
          ["Mengerjakan bagiannya agar tugas cepat selesai", 2],
          ["Membiarkannya karena bukan urusan saya", 1],
        ],
      },
      {
        section: "TKP",
        type: "WEIGHTED",
        text: "Atasan memberi pekerjaan mendesak ketika Anda sudah memiliki rencana pribadi. Sikap Anda …",
        options: [
          ["Menyelesaikan pekerjaan terlebih dahulu dan menjadwalkan ulang rencana pribadi", 5],
          ["Menyelesaikan pekerjaan secepatnya, lalu melanjutkan rencana bila masih sempat", 4],
          ["Meminta tambahan waktu kepada atasan", 3],
          ["Meminta rekan kerja menggantikan", 2],
          ["Menolak karena sudah memiliki rencana pribadi", 1],
        ],
      },
    ]);
    await prisma.enrollment.create({ data: { userId: rizky.id, courseId: course.id } });
    // Contoh hasil: Rizky memilih jawaban terbaik kecuali satu soal TKP (skor 4).
    await seedAttempt(quiz.id, rizky.id, (q, i) => (i === 5 ? q.options[1].id : q.options.find((o) => o.isCorrect)!.id));

    const m2 = await prisma.module.create({ data: { courseId: course.id, title: "Latihan per Subtes", position: 2 } });
    await prisma.lesson.create({
      data: {
        moduleId: m2.id,
        position: 1,
        title: "Tips TIU: Deret Angka",
        durationMinutes: 10,
        content: `# Deret Angka

Langkah cepat mengenali pola:

1. Cek **selisih** antarsuku (pola tambah/kurang).
2. Cek **rasio** antarsuku (pola kali/bagi).
3. Jika belum terlihat, cek **selisih tingkat dua** atau pola **lompat** (suku ganjil dan genap terpisah).

Contoh: 3, 5, 9, 17, 33, … → selisih 2, 4, 8, 16 (dikali 2) → suku berikutnya 33 + 32 = **65**.`,
      },
    });
    console.log("✔ Kelas contoh: Persiapan SKD Sekolah Kedinasan");
  }

  // ---------- Draf ----------
  if (!(await prisma.course.findUnique({ where: { slug: "bahasa-inggris-xii-persiapan-ujian" } }))) {
    const course = await prisma.course.create({
      data: {
        title: "Bahasa Inggris Kelas XII: Persiapan Ujian Sekolah",
        slug: "bahasa-inggris-xii-persiapan-ujian",
        summary: "Strategi reading comprehension dan latihan soal ujian sekolah Bahasa Inggris Kelas XII.",
        gradeLevel: "XII",
        status: "DRAFT",
        instructorId: rina.id,
        programId: programs["Kelas Reguler"],
        subjectId: subjects["Bahasa Inggris"],
      },
    });
    const m = await prisma.module.create({ data: { courseId: course.id, title: "Reading Comprehension", position: 1 } });
    await prisma.lesson.create({ data: { moduleId: m.id, position: 1, title: "Skimming dan Scanning", content: "Materi sedang disusun." } });
    console.log("✔ Kelas contoh (draf): Bahasa Inggris Kelas XII");
  }

  console.log("\nAkun contoh:");
  console.log(`  Admin    : ${adminEmail} / ${process.env.SEED_ADMIN_PASSWORD ? "(sesuai SEED_ADMIN_PASSWORD)" : adminPassword}`);
  console.log("  Pengajar : pengajar@nura.education / Pengajar123!  (juga pengajar2@…)");
  console.log("  Siswa    : siswa@nura.education / Siswa123!  (juga siswa2@…, siswa3@…)");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
