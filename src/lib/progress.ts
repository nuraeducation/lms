import "server-only";
import { prisma } from "@/lib/db";
import { calculateProgress, type CourseItems, type ProgressSummary } from "@/lib/progress-calc";
import { randomCode } from "@/lib/utils";
import { notify } from "@/lib/notifications";

export async function getCourseItems(courseIds: string[]): Promise<Map<string, CourseItems>> {
  const modules = await prisma.module.findMany({
    where: { courseId: { in: courseIds } },
    select: {
      courseId: true,
      lessons: { select: { id: true } },
      quizzes: { where: { isPublished: true }, select: { id: true } },
      assignments: { where: { isPublished: true }, select: { id: true } },
    },
  });
  const map = new Map<string, CourseItems>();
  for (const id of courseIds) map.set(id, { lessonIds: [], quizIds: [], assignmentIds: [] });
  for (const m of modules) {
    const items = map.get(m.courseId)!;
    items.lessonIds.push(...m.lessons.map((l) => l.id));
    items.quizIds.push(...m.quizzes.map((q) => q.id));
    items.assignmentIds.push(...m.assignments.map((a) => a.id));
  }
  return map;
}

export async function getLearnerState(userId: string, items: CourseItems[]) {
  const lessonIds = items.flatMap((i) => i.lessonIds);
  const quizIds = items.flatMap((i) => i.quizIds);
  const assignmentIds = items.flatMap((i) => i.assignmentIds);
  const [lessons, quizzes, submissions] = await Promise.all([
    prisma.lessonProgress.findMany({ where: { userId, lessonId: { in: lessonIds } }, select: { lessonId: true } }),
    prisma.quizAttempt.findMany({
      where: { userId, quizId: { in: quizIds }, passed: true, submittedAt: { not: null } },
      select: { quizId: true },
      distinct: ["quizId"],
    }),
    prisma.submission.findMany({
      where: { studentId: userId, assignmentId: { in: assignmentIds } },
      select: { assignmentId: true },
    }),
  ]);
  return {
    completedLessonIds: new Set(lessons.map((l) => l.lessonId)),
    passedQuizIds: new Set(quizzes.map((q) => q.quizId)),
    submittedAssignmentIds: new Set(submissions.map((s) => s.assignmentId)),
  };
}

export async function getProgressForCourses(userId: string, courseIds: string[]): Promise<Map<string, ProgressSummary>> {
  const itemsMap = await getCourseItems(courseIds);
  const state = await getLearnerState(userId, [...itemsMap.values()]);
  const result = new Map<string, ProgressSummary>();
  for (const [courseId, items] of itemsMap) result.set(courseId, calculateProgress(items, state));
  return result;
}

export async function getCourseProgress(userId: string, courseId: string): Promise<ProgressSummary> {
  const map = await getProgressForCourses(userId, [courseId]);
  return map.get(courseId)!;
}

/**
 * Periksa apakah peserta telah menyelesaikan kursus. Jika ya, tandai selesai dan terbitkan sertifikat.
 * Mengembalikan true jika sertifikat baru saja diterbitkan.
 */
export async function checkCourseCompletion(userId: string, courseId: string): Promise<boolean> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
    include: { course: { select: { title: true, slug: true } } },
  });
  if (!enrollment) return false;
  const progress = await getCourseProgress(userId, courseId);
  if (!progress.isComplete) return false;

  if (!enrollment.completedAt) {
    await prisma.enrollment.update({ where: { id: enrollment.id }, data: { completedAt: new Date() } });
  }
  const existing = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (existing) return false;

  for (let i = 0; i < 5; i++) {
    try {
      const cert = await prisma.certificate.create({
        data: { userId, courseId, code: `NURA-${randomCode(10)}` },
      });
      await notify([userId], {
        title: "Selamat! Sertifikat Anda telah terbit",
        body: `Anda telah menyelesaikan kursus "${enrollment.course.title}".`,
        link: `/certificate/${cert.code}`,
      });
      return true;
    } catch (err) {
      // Bentrok kode unik atau sertifikat sudah dibuat oleh request lain.
      const again = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
      if (again) return false;
      if (i === 4) throw err;
    }
  }
  return false;
}
