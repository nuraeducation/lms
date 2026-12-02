import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole, requireUser, type CurrentUser } from "@/lib/auth/current-user";

export function isStaff(user: CurrentUser | null | undefined): boolean {
  return !!user && (user.role === "ADMIN" || user.role === "INSTRUCTOR");
}

export function canManageCourse(user: CurrentUser, course: { instructorId: string }): boolean {
  return user.role === "ADMIN" || course.instructorId === user.id;
}

/** Pastikan pengguna adalah pengajar kursus atau admin. Mengembalikan kursus. */
export async function requireCourseManager(courseId: string) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || !canManageCourse(user, course)) notFound();
  return { user, course };
}

export async function requireModuleManager(moduleId: string) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const mod = await prisma.module.findUnique({ where: { id: moduleId }, include: { course: true } });
  if (!mod || !canManageCourse(user, mod.course)) notFound();
  return { user, module: mod, course: mod.course };
}

export async function requireLessonManager(lessonId: string) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, include: { module: { include: { course: true } } } });
  if (!lesson || !canManageCourse(user, lesson.module.course)) notFound();
  return { user, lesson, course: lesson.module.course };
}

export async function requireQuizManager(quizId: string) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId }, include: { module: { include: { course: true } } } });
  if (!quiz || !canManageCourse(user, quiz.module.course)) notFound();
  return { user, quiz, course: quiz.module.course };
}

export async function requireAssignmentManager(assignmentId: string) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: { module: { include: { course: true } } },
  });
  if (!assignment || !canManageCourse(user, assignment.module.course)) notFound();
  return { user, assignment, course: assignment.module.course };
}

/**
 * Akses ruang belajar: peserta terdaftar, atau pengajar/admin kursus (mode pratinjau).
 */
export async function requireLearnerAccess(slug: string) {
  const user = await requireUser();
  const course = await prisma.course.findUnique({
    where: { slug },
    include: { instructor: { select: { id: true, name: true } } },
  });
  if (!course) notFound();
  const isManager = canManageCourse(user, course);
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId: user.id, courseId: course.id } },
  });
  if (!enrollment && !isManager) notFound();
  if (!isManager && course.status === "DRAFT") notFound();
  return { user, course, enrollment, isManager };
}
