import { z } from "zod";

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} wajib diisi.` })
    .trim()
    .min(min, min <= 1 ? `${label} wajib diisi.` : `${label} minimal ${min} karakter.`)
    .max(max, `${label} maksimal ${max} karakter.`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter.`)
    .optional()
    .transform((v) => (v ? v : null));

const optionalInt = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? null : Number(v)),
    z
      .number({ error: `${label} harus berupa angka.` })
      .int(`${label} harus bilangan bulat.`)
      .min(min, `${label} minimal ${min}.`)
      .max(max, `${label} maksimal ${max}.`)
      .nullable(),
  );

const requiredInt = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? undefined : Number(v)),
    z
      .number({ error: `${label} wajib diisi dengan angka.` })
      .int(`${label} harus bilangan bulat.`)
      .min(min, `${label} minimal ${min}.`)
      .max(max, `${label} maksimal ${max}.`),
  );

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\/\S+$/i.test(v) || v.startsWith("/api/files/"), "URL tidak valid (harus diawali http:// atau https://).");

export const emailSchema = z
  .string({ error: "Email wajib diisi." })
  .trim()
  .toLowerCase()
  .pipe(z.email("Format email tidak valid."));

export const passwordSchema = z
  .string({ error: "Kata sandi wajib diisi." })
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(100, "Kata sandi terlalu panjang.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

const gradeLevel = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || ["X", "XI", "XII", "ALUMNI"].includes(v), "Jenjang tidak valid.")
  .transform((v) => v as "X" | "XI" | "XII" | "ALUMNI" | null);

export const registerSchema = z
  .object({
    name: trimmed(2, 100, "Nama"),
    email: emailSchema,
    gradeLevel,
    school: optionalText(150),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Konfirmasi kata sandi tidak cocok.",
    path: ["confirmPassword"],
  });

export const profileSchema = z.object({
  name: trimmed(2, 100, "Nama"),
  phone: optionalText(30),
  gradeLevel,
  school: optionalText(150),
  bio: optionalText(1000),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi."),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Konfirmasi kata sandi tidak cocok.",
    path: ["confirmPassword"],
  });

export const roleSchema = z.enum(["ADMIN", "INSTRUCTOR", "STUDENT"], { error: "Peran tidak valid." });

export const adminCreateUserSchema = z.object({
  name: trimmed(2, 100, "Nama"),
  email: emailSchema,
  password: passwordSchema,
  role: roleSchema,
});

export const adminUpdateUserSchema = z.object({
  name: trimmed(2, 100, "Nama"),
  email: emailSchema,
  role: roleSchema,
  phone: optionalText(30),
  gradeLevel,
  school: optionalText(150),
  isActive: checkbox,
});

export const programSchema = z.object({
  name: trimmed(2, 80, "Nama program"),
  description: optionalText(500),
  position: optionalInt(0, 999, "Urutan").transform((v) => v ?? 0),
});

export const subjectSchema = z.object({
  name: trimmed(2, 60, "Nama mata pelajaran"),
});

export const courseSchema = z.object({
  title: trimmed(3, 150, "Judul kursus"),
  summary: trimmed(10, 300, "Ringkasan"),
  description: z.string().max(20000, "Deskripsi terlalu panjang.").default(""),
  gradeLevel,
  programId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  subjectId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  thumbnailUrl: optionalUrl,
  enrollmentKey: optionalText(50),
});

export const moduleSchema = z.object({
  title: trimmed(2, 150, "Judul modul"),
  description: optionalText(1000),
});

export const lessonSchema = z.object({
  title: trimmed(2, 150, "Judul materi"),
  content: z.string().max(100000, "Konten terlalu panjang.").default(""),
  videoUrl: optionalUrl,
  durationMinutes: optionalInt(1, 1000, "Durasi"),
  isPreview: checkbox,
});

export const quizSchema = z.object({
  title: trimmed(2, 150, "Judul kuis"),
  description: z.string().max(5000).default(""),
  timeLimitMinutes: optionalInt(1, 600, "Batas waktu"),
  passingScore: requiredInt(0, 100, "Nilai kelulusan"),
  maxAttempts: optionalInt(1, 100, "Maksimal percobaan"),
  shuffleQuestions: checkbox,
  showAnswers: checkbox,
  showRanking: checkbox,
});

export const questionSchema = z.object({
  type: z.enum(["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "WEIGHTED"], { error: "Tipe soal tidak valid." }),
  section: optionalText(60),
  text: trimmed(2, 2000, "Pertanyaan"),
  explanation: optionalText(2000),
  points: requiredInt(1, 100, "Poin"),
});

export const assignmentSchema = z.object({
  title: trimmed(2, 150, "Judul tugas"),
  instructions: z.string().max(20000).default(""),
  dueDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  maxPoints: requiredInt(1, 1000, "Nilai maksimal"),
  allowLate: checkbox,
});

export const submissionSchema = z.object({
  content: z.string().max(20000, "Jawaban terlalu panjang.").default(""),
  linkUrl: optionalUrl,
});

export const gradeSchema = (maxPoints: number) =>
  z.object({
    grade: requiredInt(0, maxPoints, "Nilai"),
    feedback: optionalText(5000),
  });

export const announcementSchema = z.object({
  title: trimmed(3, 150, "Judul pengumuman"),
  body: trimmed(3, 10000, "Isi pengumuman"),
});

export const threadSchema = z.object({
  title: trimmed(3, 150, "Judul diskusi"),
  body: trimmed(3, 10000, "Isi diskusi"),
});

export const replySchema = z.object({
  body: trimmed(1, 10000, "Balasan"),
});
