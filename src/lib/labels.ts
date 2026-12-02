export const levelLabel = { BEGINNER: "Pemula", INTERMEDIATE: "Menengah", ADVANCED: "Lanjutan" } as const;
export const statusLabel = { DRAFT: "Draf", PUBLISHED: "Terbit", ARCHIVED: "Diarsipkan" } as const;
export const statusTone = { DRAFT: "amber", PUBLISHED: "green", ARCHIVED: "slate" } as const;
export const roleLabel = { ADMIN: "Administrator", INSTRUCTOR: "Pengajar", STUDENT: "Peserta" } as const;
export const roleTone = { ADMIN: "purple", INSTRUCTOR: "blue", STUDENT: "brand" } as const;
export const questionTypeLabel = {
  SINGLE_CHOICE: "Pilihan ganda (satu jawaban)",
  MULTIPLE_CHOICE: "Pilihan ganda (banyak jawaban)",
  TRUE_FALSE: "Benar / Salah",
} as const;
