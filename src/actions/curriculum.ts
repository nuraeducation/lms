"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  requireAssignmentManager,
  requireCourseManager,
  requireLessonManager,
  requireModuleManager,
  requireQuizManager,
} from "@/lib/permissions";
import { assignmentSchema, gradeSchema, lessonSchema, moduleSchema, questionSchema, quizSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { refreshAll } from "@/lib/revalidate";
import { mergeModuleItems, nextPosition, type CurriculumItemKind } from "@/lib/curriculum";
import { zonedInputToDate } from "@/lib/dates";
import { notify } from "@/lib/notifications";
import { parseSectionMinimums } from "@/lib/quiz-grading";
import { Prisma } from "@/generated/prisma/client";
import { deleteFileIfUnused, isFilePresent, saveUpload, UploadError } from "@/lib/files";

type Direction = "up" | "down";

// ---------- Modul ----------

export async function createModule(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireCourseManager(courseId);
  const parsed = moduleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const last = await prisma.module.findFirst({ where: { courseId }, orderBy: { position: "desc" } });
  await prisma.module.create({ data: { ...parsed.data, courseId, position: (last?.position ?? 0) + 1 } });
  refreshAll();
  return { ok: true, message: "Modul ditambahkan." };
}

export async function updateModule(moduleId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireModuleManager(moduleId);
  const parsed = moduleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  await prisma.module.update({ where: { id: moduleId }, data: parsed.data });
  refreshAll();
  return { ok: true };
}

export async function deleteModule(moduleId: string) {
  await requireModuleManager(moduleId);
  const lessons = await prisma.lesson.findMany({ where: { moduleId, attachmentId: { not: null } }, select: { attachmentId: true } });
  await prisma.module.delete({ where: { id: moduleId } });
  for (const l of lessons) await deleteFileIfUnused(l.attachmentId);
  refreshAll();
}

export async function moveModule(moduleId: string, direction: Direction) {
  const { course } = await requireModuleManager(moduleId);
  const modules = await prisma.module.findMany({ where: { courseId: course.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const idx = modules.findIndex((m) => m.id === moduleId);
  const swapWith = direction === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapWith < 0 || swapWith >= modules.length) return;
  [modules[idx], modules[swapWith]] = [modules[swapWith], modules[idx]];
  await prisma.$transaction(modules.map((m, i) => prisma.module.update({ where: { id: m.id }, data: { position: i + 1 } })));
  refreshAll();
}

// ---------- Item kurikulum (materi / kuis / tugas) ----------

async function loadModuleItems(moduleId: string) {
  return prisma.module.findUniqueOrThrow({
    where: { id: moduleId },
    include: {
      lessons: { select: { id: true, title: true, position: true } },
      quizzes: { select: { id: true, title: true, position: true } },
      assignments: { select: { id: true, title: true, position: true } },
    },
  });
}

export async function addModuleItem(moduleId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { course } = await requireModuleManager(moduleId);
  const kind = String(formData.get("kind") ?? "lesson") as CurriculumItemKind;
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2) return { ok: false, error: "Judul minimal 2 karakter." };
  if (title.length > 150) return { ok: false, error: "Judul maksimal 150 karakter." };
  const position = nextPosition(await loadModuleItems(moduleId));

  if (kind === "quiz") {
    const quiz = await prisma.quiz.create({ data: { moduleId, title, position } });
    redirect(`/teach/courses/${course.id}/quizzes/${quiz.id}`);
  } else if (kind === "assignment") {
    const assignment = await prisma.assignment.create({ data: { moduleId, title, position } });
    redirect(`/teach/courses/${course.id}/assignments/${assignment.id}`);
  }
  const lesson = await prisma.lesson.create({ data: { moduleId, title, position } });
  redirect(`/teach/courses/${course.id}/lessons/${lesson.id}`);
}

async function moduleIdOf(kind: CurriculumItemKind, id: string) {
  if (kind === "lesson") return (await requireLessonManager(id)).lesson.moduleId;
  if (kind === "quiz") return (await requireQuizManager(id)).quiz.moduleId;
  return (await requireAssignmentManager(id)).assignment.moduleId;
}

export async function moveModuleItem(kind: CurriculumItemKind, id: string, direction: Direction) {
  const moduleId = await moduleIdOf(kind, id);
  const items = mergeModuleItems(await loadModuleItems(moduleId));
  const idx = items.findIndex((i) => i.kind === kind && i.id === id);
  const swapWith = direction === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapWith < 0 || swapWith >= items.length) return;
  [items[idx], items[swapWith]] = [items[swapWith], items[idx]];
  await prisma.$transaction(
    items.map((item, i) => {
      const data = { position: i + 1 };
      if (item.kind === "lesson") return prisma.lesson.update({ where: { id: item.id }, data });
      if (item.kind === "quiz") return prisma.quiz.update({ where: { id: item.id }, data });
      return prisma.assignment.update({ where: { id: item.id }, data });
    }),
  );
  refreshAll();
}

export async function deleteModuleItem(kind: CurriculumItemKind, id: string) {
  if (kind === "lesson") {
    const { lesson, course } = await requireLessonManager(id);
    await prisma.lesson.delete({ where: { id } });
    await deleteFileIfUnused(lesson.attachmentId);
    refreshAll();
    redirect(`/teach/courses/${course.id}/curriculum`);
  }
  if (kind === "quiz") {
    const { course } = await requireQuizManager(id);
    await prisma.quiz.delete({ where: { id } });
    refreshAll();
    redirect(`/teach/courses/${course.id}/curriculum`);
  }
  const { course } = await requireAssignmentManager(id);
  const files = await prisma.submission.findMany({ where: { assignmentId: id, fileId: { not: null } }, select: { fileId: true } });
  await prisma.assignment.delete({ where: { id } });
  for (const f of files) await deleteFileIfUnused(f.fileId);
  refreshAll();
  redirect(`/teach/courses/${course.id}/curriculum`);
}

// ---------- Materi ----------

export async function updateLesson(lessonId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, lesson } = await requireLessonManager(lessonId);
  const parsed = lessonSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);

  let attachmentId = lesson.attachmentId;
  const file = formData.get("attachment");
  if (isFilePresent(file)) {
    try {
      attachmentId = (await saveUpload(file, { ownerId: user.id })).id;
    } catch (err) {
      if (err instanceof UploadError) return { ok: false, error: err.message };
      throw err;
    }
  } else if (formData.get("removeAttachment") === "on") {
    attachmentId = null;
  }

  const moduleId = String(formData.get("moduleId") ?? lesson.moduleId);
  let position = lesson.position;
  if (moduleId !== lesson.moduleId) {
    const target = await prisma.module.findFirst({ where: { id: moduleId, courseId: lesson.module.courseId } });
    if (!target) return { ok: false, error: "Modul tujuan tidak valid." };
    position = nextPosition(await loadModuleItems(moduleId));
  }

  await prisma.lesson.update({ where: { id: lessonId }, data: { ...parsed.data, attachmentId, moduleId, position } });
  if (lesson.attachmentId && lesson.attachmentId !== attachmentId) await deleteFileIfUnused(lesson.attachmentId);
  refreshAll();
  return { ok: true, message: "Materi berhasil disimpan." };
}

// ---------- Kuis ----------

export async function updateQuiz(quizId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireQuizManager(quizId);
  const parsed = quizSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const minimums = parseSectionMinimums(String(formData.get("sectionMinimums") ?? ""));
  if (minimums.error) return { ok: false, error: minimums.error, fieldErrors: { sectionMinimums: minimums.error } };
  await prisma.quiz.update({
    where: { id: quizId },
    data: { ...parsed.data, sectionMinimums: minimums.value ?? Prisma.DbNull },
  });
  refreshAll();
  return { ok: true, message: "Pengaturan kuis disimpan." };
}

export async function setQuizPublished(quizId: string, published: boolean) {
  const { quiz } = await requireQuizManager(quizId);
  if (published) {
    const count = await prisma.question.count({ where: { quizId } });
    if (count === 0) redirect(`/teach/courses/${quiz.module.courseId}/quizzes/${quizId}?error=noquestions`);
  }
  await prisma.quiz.update({ where: { id: quizId }, data: { isPublished: published } });
  refreshAll();
}

export async function saveQuestion(
  quizId: string,
  questionId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireQuizManager(quizId);
  const parsed = questionSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const { type } = parsed.data;

  const texts = formData.getAll("optionText").map((v) => String(v).trim());
  const ids = formData.getAll("optionId").map((v) => String(v));
  const scores = formData.getAll("optionScore").map((v) => Number(v));
  const correct = new Set(formData.getAll("correct").map((v) => Number(v)));
  let options = texts
    .map((text, i) => ({ id: ids[i] || null, text, isCorrect: correct.has(i), score: 0 }))
    .filter((o) => o.text.length > 0);

  if (options.length < 2) return { ok: false, error: "Minimal harus ada 2 pilihan jawaban." };
  if (options.some((o) => o.text.length > 500)) return { ok: false, error: "Teks pilihan maksimal 500 karakter." };

  if (type === "WEIGHTED") {
    // Skor dibaca sesuai urutan baris pilihan (termasuk baris kosong yang sudah disaring).
    const withScores = texts
      .map((text, i) => ({ id: ids[i] || null, text, score: scores[i] }))
      .filter((o) => o.text.length > 0);
    if (withScores.some((o) => !Number.isInteger(o.score) || o.score < 0 || o.score > 100)) {
      return { ok: false, error: "Skor setiap pilihan harus bilangan bulat 0–100." };
    }
    const max = Math.max(...withScores.map((o) => o.score));
    if (max <= 0) return { ok: false, error: "Minimal satu pilihan harus memiliki skor lebih dari 0." };
    options = withScores.map((o) => ({ ...o, isCorrect: o.score === max }));
    parsed.data.points = max;
  } else {
    const correctCount = options.filter((o) => o.isCorrect).length;
    if (correctCount === 0) return { ok: false, error: "Tandai minimal satu jawaban yang benar." };
    if (type !== "MULTIPLE_CHOICE" && correctCount > 1) return { ok: false, error: "Soal ini hanya boleh memiliki satu jawaban benar." };
  }

  if (questionId) {
    const existing = await prisma.question.findFirst({ where: { id: questionId, quizId }, include: { options: true } });
    if (!existing) return { ok: false, error: "Soal tidak ditemukan." };
    const keepIds = new Set(options.map((o) => o.id).filter((id): id is string => !!id && existing.options.some((e) => e.id === id)));
    await prisma.$transaction([
      prisma.question.update({ where: { id: questionId }, data: parsed.data }),
      prisma.questionOption.deleteMany({ where: { questionId, id: { notIn: [...keepIds] } } }),
      ...options.map((o, i) =>
        o.id && keepIds.has(o.id)
          ? prisma.questionOption.update({ where: { id: o.id }, data: { text: o.text, isCorrect: o.isCorrect, score: o.score, position: i + 1 } })
          : prisma.questionOption.create({ data: { questionId, text: o.text, isCorrect: o.isCorrect, score: o.score, position: i + 1 } }),
      ),
    ]);
    refreshAll();
    return { ok: true, message: "Soal diperbarui." };
  }

  const last = await prisma.question.findFirst({ where: { quizId }, orderBy: { position: "desc" } });
  await prisma.question.create({
    data: {
      ...parsed.data,
      quizId,
      position: (last?.position ?? 0) + 1,
      options: { create: options.map((o, i) => ({ text: o.text, isCorrect: o.isCorrect, score: o.score, position: i + 1 })) },
    },
  });
  refreshAll();
  return { ok: true, message: "Soal ditambahkan." };
}

export async function deleteQuestion(questionId: string) {
  const question = await prisma.question.findUnique({ where: { id: questionId } });
  if (!question) return;
  await requireQuizManager(question.quizId);
  await prisma.question.delete({ where: { id: questionId } });
  refreshAll();
}

export async function moveQuestion(questionId: string, direction: Direction) {
  const question = await prisma.question.findUnique({ where: { id: questionId } });
  if (!question) return;
  await requireQuizManager(question.quizId);
  const all = await prisma.question.findMany({ where: { quizId: question.quizId }, orderBy: { position: "asc" } });
  const idx = all.findIndex((q) => q.id === questionId);
  const swapWith = direction === "up" ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= all.length) return;
  [all[idx], all[swapWith]] = [all[swapWith], all[idx]];
  await prisma.$transaction(all.map((q, i) => prisma.question.update({ where: { id: q.id }, data: { position: i + 1 } })));
  refreshAll();
}

// ---------- Tugas ----------

export async function updateAssignment(assignmentId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAssignmentManager(assignmentId);
  const parsed = assignmentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const dueDate = parsed.data.dueDate ? zonedInputToDate(parsed.data.dueDate) : null;
  if (parsed.data.dueDate && !dueDate) return { ok: false, error: "Format tenggat tidak valid." };
  await prisma.assignment.update({ where: { id: assignmentId }, data: { ...parsed.data, dueDate } });
  refreshAll();
  return { ok: true, message: "Tugas berhasil disimpan." };
}

export async function setAssignmentPublished(assignmentId: string, published: boolean) {
  const { assignment, course } = await requireAssignmentManager(assignmentId);
  await prisma.assignment.update({ where: { id: assignmentId }, data: { isPublished: published } });
  if (published && !assignment.isPublished) {
    const students = await prisma.enrollment.findMany({ where: { courseId: course.id }, select: { userId: true } });
    await notify(
      students.map((s) => s.userId),
      { title: `Tugas baru: ${assignment.title}`, body: course.title, link: `/learn/${course.slug}/assignments/${assignment.id}` },
    );
  }
  refreshAll();
}

export async function gradeSubmission(submissionId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const submission = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!submission) return { ok: false, error: "Pengumpulan tidak ditemukan." };
  const { user, assignment, course } = await requireAssignmentManager(submission.assignmentId);
  const parsed = gradeSchema(assignment.maxPoints).safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  await prisma.submission.update({
    where: { id: submissionId },
    data: { ...parsed.data, status: "GRADED", gradedAt: new Date(), gradedById: user.id },
  });
  await notify([submission.studentId], {
    title: `Tugas "${assignment.title}" telah dinilai`,
    body: `Nilai Anda: ${parsed.data.grade}/${assignment.maxPoints}`,
    link: `/learn/${course.slug}/assignments/${assignment.id}`,
  });
  refreshAll();
  return { ok: true, message: "Nilai berhasil disimpan dan peserta telah diberi tahu." };
}

export async function reopenSubmission(submissionId: string) {
  const submission = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!submission) return;
  await requireAssignmentManager(submission.assignmentId);
  await prisma.submission.update({ where: { id: submissionId }, data: { status: "SUBMITTED" } });
  refreshAll();
}
