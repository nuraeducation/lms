"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { canManageCourse } from "@/lib/permissions";
import { checkCourseCompletion } from "@/lib/progress";
import { notify } from "@/lib/notifications";
import { refreshAll } from "@/lib/revalidate";
import { answersFromForm, isAttemptExpired } from "@/lib/quiz-grading";
import { finalizeAttempt } from "@/lib/quiz-service";
import { submissionSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { deleteFileIfUnused, isFilePresent, saveUpload, UploadError } from "@/lib/files";

async function requireEnrollment(userId: string, courseId: string) {
  const enrollment = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } });
  return enrollment;
}

export async function markLessonComplete(lessonId: string) {
  const user = await requireUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, module: { select: { courseId: true, course: { select: { slug: true } } } } },
  });
  if (!lesson) return;
  const enrollment = await requireEnrollment(user.id, lesson.module.courseId);
  if (!enrollment) return;
  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId: user.id, lessonId } },
    update: {},
    create: { userId: user.id, lessonId },
  });
  await prisma.enrollment.update({ where: { id: enrollment.id }, data: { lastAccessedAt: new Date() } });
  await checkCourseCompletion(user.id, lesson.module.courseId);
  refreshAll();
}

export async function markLessonIncomplete(lessonId: string) {
  const user = await requireUser();
  await prisma.lessonProgress.deleteMany({ where: { userId: user.id, lessonId } });
  refreshAll();
}

export async function startQuizAttempt(quizId: string) {
  const user = await requireUser();
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: { module: { select: { course: { select: { id: true, slug: true, instructorId: true } } } }, _count: { select: { questions: true } } },
  });
  if (!quiz) redirect("/dashboard");
  const course = quiz.module.course;
  const enrollment = await requireEnrollment(user.id, course.id);
  const manager = canManageCourse(user, course);
  if (!enrollment && !manager) redirect(`/courses/${course.slug}`);
  if (!quiz.isPublished && !manager) redirect(`/learn/${course.slug}`);
  if (quiz._count.questions === 0) redirect(`/learn/${course.slug}/quizzes/${quizId}?error=empty`);

  // Lanjutkan percobaan yang belum selesai bila masih ada.
  const open = await prisma.quizAttempt.findFirst({ where: { quizId, userId: user.id, submittedAt: null }, orderBy: { startedAt: "desc" } });
  if (open) {
    if (!isAttemptExpired(open.startedAt, quiz.timeLimitMinutes)) {
      redirect(`/learn/${course.slug}/quizzes/${quizId}/attempts/${open.id}`);
    }
    await finalizeAttempt(open.id, {}, true);
  }

  if (quiz.maxAttempts) {
    const used = await prisma.quizAttempt.count({ where: { quizId, userId: user.id } });
    if (used >= quiz.maxAttempts) redirect(`/learn/${course.slug}/quizzes/${quizId}?error=limit`);
  }

  const attempt = await prisma.quizAttempt.create({ data: { quizId, userId: user.id } });
  if (enrollment) await prisma.enrollment.update({ where: { id: enrollment.id }, data: { lastAccessedAt: new Date() } });
  redirect(`/learn/${course.slug}/quizzes/${quizId}/attempts/${attempt.id}`);
}

export async function submitQuizAttempt(attemptId: string, formData: FormData) {
  const user = await requireUser();
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { quiz: { select: { id: true, timeLimitMinutes: true, module: { select: { course: { select: { slug: true } } } } } } },
  });
  if (!attempt || attempt.userId !== user.id) redirect("/dashboard");
  const target = `/learn/${attempt.quiz.module.course.slug}/quizzes/${attempt.quiz.id}/attempts/${attempt.id}`;
  if (attempt.submittedAt) redirect(target);

  const expired = isAttemptExpired(attempt.startedAt, attempt.quiz.timeLimitMinutes);
  await finalizeAttempt(attempt.id, answersFromForm(formData), expired);
  refreshAll();
  redirect(target);
}

export async function submitAssignment(assignmentId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: { module: { select: { course: { select: { id: true, title: true, instructorId: true, slug: true } } } } },
  });
  if (!assignment || !assignment.isPublished) return { ok: false, error: "Tugas tidak ditemukan." };
  const course = assignment.module.course;
  const enrollment = await requireEnrollment(user.id, course.id);
  if (!enrollment) return { ok: false, error: "Anda belum terdaftar di kursus ini." };

  const now = new Date();
  const isLate = !!assignment.dueDate && now > assignment.dueDate;
  if (isLate && !assignment.allowLate) return { ok: false, error: "Batas waktu pengumpulan telah lewat." };

  const existing = await prisma.submission.findUnique({ where: { assignmentId_studentId: { assignmentId, studentId: user.id } } });
  if (existing?.status === "GRADED") return { ok: false, error: "Tugas sudah dinilai dan tidak dapat diubah lagi." };

  const parsed = submissionSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);

  const file = formData.get("file");
  const removeFile = formData.get("removeFile") === "on";
  let fileId = removeFile ? null : (existing?.fileId ?? null);
  if (isFilePresent(file)) {
    try {
      const saved = await saveUpload(file, { ownerId: user.id });
      fileId = saved.id;
    } catch (err) {
      if (err instanceof UploadError) return { ok: false, error: err.message };
      throw err;
    }
  }
  if (!parsed.data.content.trim() && !parsed.data.linkUrl && !fileId) {
    return { ok: false, error: "Isi jawaban, tautan, atau unggah file terlebih dahulu." };
  }

  const data = { content: parsed.data.content, linkUrl: parsed.data.linkUrl, fileId, submittedAt: now, isLate };
  await prisma.submission.upsert({
    where: { assignmentId_studentId: { assignmentId, studentId: user.id } },
    update: data,
    create: { ...data, assignmentId, studentId: user.id },
  });
  if (existing?.fileId && existing.fileId !== fileId) await deleteFileIfUnused(existing.fileId);

  await prisma.enrollment.update({ where: { id: enrollment.id }, data: { lastAccessedAt: now } });
  if (!existing) {
    await notify([course.instructorId], {
      title: "Pengumpulan tugas baru",
      body: `${user.name} mengumpulkan "${assignment.title}" (${course.title}).`,
      link: `/teach/courses/${course.id}/assignments/${assignment.id}`,
    });
  }
  await checkCourseCompletion(user.id, course.id);
  refreshAll();
  return { ok: true, message: existing ? "Pengumpulan berhasil diperbarui." : "Tugas berhasil dikumpulkan." };
}
