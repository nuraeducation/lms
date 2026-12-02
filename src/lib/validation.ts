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

export const registerSchema = z
  .object({
    name: trimmed(2, 100, "Nama"),
    email: emailSchema,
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
  isActive: checkbox,
});

export const categorySchema = z.object({
  name: trimmed(2, 60, "Nama kategori"),
});

export const courseSchema = z.object({
  title: trimmed(3, 150, "Judul kursus"),
  summary: trimmed(10, 300, "Ringkasan"),
  description: z.string().max(20000, "Deskripsi terlalu panjang.").default(""),
  level: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"], { error: "Level tidak valid." }),
  categoryId: z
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
});

export const questionSchema = z.object({
  type: z.enum(["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"], { error: "Tipe soal tidak valid." }),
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
