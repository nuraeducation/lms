import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { requireLearnerAccess } from "@/lib/permissions";
import { getLearnerState } from "@/lib/progress";
import { calculateProgress } from "@/lib/progress-calc";
import { itemHref, mergeModuleItems, type CurriculumItemKind } from "@/lib/curriculum";

export type FlatItem = {
  kind: CurriculumItemKind;
  id: string;
  title: string;
  href: string;
  done: boolean;
  moduleId: string;
};

/** Memuat seluruh data ruang belajar (di-cache per request agar layout & halaman berbagi query). */
export const loadLearnContext = cache(async (slug: string) => {
  const access = await requireLearnerAccess(slug);
  const modules = await prisma.module.findMany({
    where: { courseId: access.course.id },
    orderBy: { position: "asc" },
    include: {
      lessons: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, durationMinutes: true } },
      quizzes: { where: { isPublished: true }, orderBy: { position: "asc" }, select: { id: true, title: true, position: true } },
      assignments: { where: { isPublished: true }, orderBy: { position: "asc" }, select: { id: true, title: true, position: true } },
    },
  });

  const items = {
    lessonIds: modules.flatMap((m) => m.lessons.map((l) => l.id)),
    quizIds: modules.flatMap((m) => m.quizzes.map((q) => q.id)),
    assignmentIds: modules.flatMap((m) => m.assignments.map((a) => a.id)),
  };
  const state = await getLearnerState(access.user.id, [items]);
  const progress = calculateProgress(items, state);

  const isDone = (kind: CurriculumItemKind, id: string) =>
    kind === "lesson"
      ? state.completedLessonIds.has(id)
      : kind === "quiz"
        ? state.passedQuizIds.has(id)
        : state.submittedAssignmentIds.has(id);

  const outline = modules.map((m) => ({
    id: m.id,
    title: m.title,
    items: mergeModuleItems(m).map<FlatItem>((it) => ({
      kind: it.kind,
      id: it.id,
      title: it.title,
      href: itemHref(slug, it.kind, it.id),
      done: isDone(it.kind, it.id),
      moduleId: m.id,
    })),
  }));
  const flat = outline.flatMap((m) => m.items);

  return { ...access, outline, flat, progress };
});

export function neighbours(flat: FlatItem[], kind: CurriculumItemKind, id: string) {
  const idx = flat.findIndex((i) => i.kind === kind && i.id === id);
  return { prev: idx > 0 ? flat[idx - 1] : null, next: idx >= 0 && idx < flat.length - 1 ? flat[idx + 1] : null };
}
