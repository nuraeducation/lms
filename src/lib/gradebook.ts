import "server-only";
import { prisma } from "@/lib/db";
import { calculateProgress } from "@/lib/progress-calc";
import { gradeLabel, type GradeKey } from "@/lib/labels";

export type GradebookRow = {
  userId: string;
  name: string;
  email: string;
  gradeLevel: GradeKey | null;
  school: string | null;
  enrolledAt: Date;
  completedAt: Date | null;
  progress: number;
  quizScores: (number | null)[];
  assignmentScores: (number | null)[];
  average: number | null;
};

/** Susun buku nilai: satu baris per peserta, kolom kuis (nilai terbaik %) & tugas (nilai). */
export async function buildGradebook(courseId: string) {
  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { position: "asc" },
    include: {
      lessons: { select: { id: true } },
      quizzes: { where: { isPublished: true }, orderBy: { position: "asc" }, select: { id: true, title: true } },
      assignments: { where: { isPublished: true }, orderBy: { position: "asc" }, select: { id: true, title: true, maxPoints: true } },
    },
  });
  const lessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));
  const quizzes = modules.flatMap((m) => m.quizzes);
  const assignments = modules.flatMap((m) => m.assignments);

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId },
    include: { user: { select: { id: true, name: true, email: true, gradeLevel: true, school: true } } },
    orderBy: { user: { name: "asc" } },
  });
  const userIds = enrollments.map((e) => e.userId);

  const [lessonProgress, attempts, submissions] = await Promise.all([
    prisma.lessonProgress.findMany({ where: { userId: { in: userIds }, lessonId: { in: lessonIds } }, select: { userId: true, lessonId: true } }),
    prisma.quizAttempt.findMany({
      where: { userId: { in: userIds }, quizId: { in: quizzes.map((q) => q.id) }, submittedAt: { not: null } },
      select: { userId: true, quizId: true, percentage: true, passed: true },
    }),
    prisma.submission.findMany({
      where: { studentId: { in: userIds }, assignmentId: { in: assignments.map((a) => a.id) } },
      select: { studentId: true, assignmentId: true, grade: true },
    }),
  ]);

  const items = { lessonIds, quizIds: quizzes.map((q) => q.id), assignmentIds: assignments.map((a) => a.id) };

  const rows: GradebookRow[] = enrollments.map((e) => {
    const uid = e.userId;
    const myAttempts = attempts.filter((a) => a.userId === uid);
    const mySubs = submissions.filter((s) => s.studentId === uid);
    const quizScores = quizzes.map((q) => {
      const list = myAttempts.filter((a) => a.quizId === q.id);
      return list.length ? Math.max(...list.map((a) => a.percentage)) : null;
    });
    const assignmentScores = assignments.map((a) => mySubs.find((s) => s.assignmentId === a.id)?.grade ?? null);
    const progress = calculateProgress(items, {
      completedLessonIds: new Set(lessonProgress.filter((l) => l.userId === uid).map((l) => l.lessonId)),
      passedQuizIds: new Set(myAttempts.filter((a) => a.passed).map((a) => a.quizId)),
      submittedAssignmentIds: new Set(mySubs.map((s) => s.assignmentId)),
    });
    // Rata-rata dalam skala 0–100 dari seluruh penilaian yang sudah bernilai.
    const normalized = [
      ...quizScores.filter((s): s is number => s !== null),
      ...assignmentScores.map((s, i) => (s === null ? null : (s / assignments[i].maxPoints) * 100)).filter((s): s is number => s !== null),
    ];
    const average = normalized.length ? Math.round((normalized.reduce((a, b) => a + b, 0) / normalized.length) * 10) / 10 : null;
    return {
      userId: uid,
      name: e.user.name,
      email: e.user.email,
      gradeLevel: e.user.gradeLevel,
      school: e.user.school,
      enrolledAt: e.enrolledAt,
      completedAt: e.completedAt,
      progress: progress.percent,
      quizScores,
      assignmentScores,
      average,
    };
  });

  return { quizzes, assignments, rows };
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Cegah formula injection saat dibuka di spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function gradebookToCsv(data: Awaited<ReturnType<typeof buildGradebook>>): string {
  const header = [
    "Nama",
    "Email",
    "Jenjang",
    "Asal Sekolah",
    "Progres (%)",
    ...data.quizzes.map((q) => `Kuis: ${q.title} (%)`),
    ...data.assignments.map((a) => `Tugas: ${a.title} (/${a.maxPoints})`),
    "Rata-rata (0-100)",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const r of data.rows) {
    lines.push(
      [r.name, r.email, r.gradeLevel ? gradeLabel[r.gradeLevel] : "", r.school ?? "", r.progress, ...r.quizScores, ...r.assignmentScores, r.average]
        .map(csvCell)
        .join(","),
    );
  }
  return "﻿" + lines.join("\r\n");
}
