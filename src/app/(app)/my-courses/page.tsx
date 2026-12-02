import type { Metadata } from "next";
import { GraduationCap } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { getProgressForCourses } from "@/lib/progress";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { CourseCard } from "@/components/course/course-card";

export const metadata: Metadata = { title: "Kursus Saya" };

export default async function MyCoursesPage() {
  const user = await requireUser();
  const enrollments = await prisma.enrollment.findMany({
    where: { userId: user.id, course: { status: { not: "DRAFT" } } },
    include: {
      course: {
        select: {
          id: true, slug: true, title: true, summary: true, thumbnailUrl: true, gradeLevel: true,
          instructor: { select: { name: true } }, program: { select: { name: true } }, subject: { select: { name: true } },
        },
      },
    },
    orderBy: [{ lastAccessedAt: { sort: "desc", nulls: "last" } }, { enrolledAt: "desc" }],
  });
  const progress = await getProgressForCourses(user.id, enrollments.map((e) => e.courseId));
  const active = enrollments.filter((e) => !progress.get(e.courseId)?.isComplete);
  const done = enrollments.filter((e) => progress.get(e.courseId)?.isComplete);

  return (
    <>
      <PageHeader title="Kursus Saya" description="Semua kursus yang sedang dan telah Anda ikuti." actions={<ButtonLink href="/courses" variant="outline">Cari kursus lain</ButtonLink>} />
      {enrollments.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="size-6" />}
          title="Anda belum mengikuti kursus apa pun"
          description="Temukan kursus yang menarik di katalog dan mulai belajar."
          action={<ButtonLink href="/courses">Jelajahi Katalog</ButtonLink>}
        />
      ) : (
        <div className="space-y-10">
          {active.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-semibold text-slate-900">Sedang dipelajari ({active.length})</h2>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {active.map((e) => (
                  <CourseCard key={e.id} course={e.course} href={`/learn/${e.course.slug}`} progress={progress.get(e.courseId)?.percent ?? 0} />
                ))}
              </div>
            </section>
          )}
          {done.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-semibold text-slate-900">Selesai ({done.length})</h2>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {done.map((e) => (
                  <CourseCard key={e.id} course={e.course} href={`/learn/${e.course.slug}`} progress={100} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
