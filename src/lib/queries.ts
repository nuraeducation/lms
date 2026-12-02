import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export const courseCardSelect = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  thumbnailUrl: true,
  gradeLevel: true,
  status: true,
  instructor: { select: { name: true } },
  program: { select: { name: true } },
  subject: { select: { name: true } },
  _count: { select: { enrollments: true } },
} satisfies Prisma.CourseSelect;

export async function lessonCounts(courseIds: string[]): Promise<Map<string, number>> {
  const modules = await prisma.module.findMany({
    where: { courseId: { in: courseIds } },
    select: { courseId: true, _count: { select: { lessons: true } } },
  });
  const map = new Map<string, number>();
  for (const m of modules) map.set(m.courseId, (map.get(m.courseId) ?? 0) + m._count.lessons);
  return map;
}

export async function getTaxonomy() {
  const [programs, subjects] = await Promise.all([
    prisma.program.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] }),
    prisma.subject.findMany({ orderBy: { name: "asc" } }),
  ]);
  return { programs, subjects };
}
