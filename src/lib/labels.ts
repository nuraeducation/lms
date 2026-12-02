export const gradeLabel = { X: "Kelas X", XI: "Kelas XI", XII: "Kelas XII", ALUMNI: "Alumni / Lulusan" } as const;
export type GradeKey = keyof typeof gradeLabel;
export const isGradeKey = (v: unknown): v is GradeKey => typeof v === "string" && v in gradeLabel;
export const statusLabel = { DRAFT: "Draf", PUBLISHED: "Terbit", ARCHIVED: "Diarsipkan" } as const;
export const statusTone = { DRAFT: "amber", PUBLISHED: "green", ARCHIVED: "slate" } as const;
export const roleLabel = { ADMIN: "Administrator", INSTRUCTOR: "Pengajar", STUDENT: "Peserta" } as const;
export const roleTone = { ADMIN: "purple", INSTRUCTOR: "blue", STUDENT: "brand" } as const;
export const questionTypeLabel = {
  SINGLE_CHOICE: "Pilihan ganda (satu jawaban)",
  MULTIPLE_CHOICE: "Pilihan ganda (banyak jawaban)",
  TRUE_FALSE: "Benar / Salah",
  WEIGHTED: "Skor per pilihan (mis. TKP)",
} as const;
