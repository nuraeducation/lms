import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { getProgressForCourses } from "@/lib/progress";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress";

export const metadata: Metadata = { title: "Nilai Saya" };

export default async function GradesPage() {
  const user = await requireUser();
  const enrollments = await prisma.enrollment.findMany({
    where: { userId: user.id, course: { status: { not: "DRAFT" } } },
    include: {
      course: {
        select: {
          id: true,
          slug: true,
          title: true,
          modules: {
            orderBy: { position: "asc" },
            select: {
              quizzes: {
                where: { isPublished: true },
                orderBy: { position: "asc" },
                select: {
                  id: true, title: true, passingScore: true,
                  attempts: { where: { userId: user.id, submittedAt: { not: null } }, select: { percentage: true, passed: true } },
                },
              },
              assignments: {
                where: { isPublished: true },
                orderBy: { position: "asc" },
                select: {
                  id: true, title: true, maxPoints: true,
                  submissions: { where: { studentId: user.id }, select: { status: true, grade: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { enrolledAt: "desc" },
  });
  const progress = await getProgressForCourses(user.id, enrollments.map((e) => e.courseId));

  return (
    <>
      <PageHeader title="Nilai Saya" description="Rekap nilai kuis dan tugas pada setiap kursus." />
      {enrollments.length === 0 ? (
        <EmptyState icon={<ChartColumn className="size-6" />} title="Belum ada nilai" description="Nilai akan muncul setelah Anda mengerjakan kuis atau tugas." />
      ) : (
        <div className="space-y-6">
          {enrollments.map((e) => {
            const quizzes = e.course.modules.flatMap((m) => m.quizzes);
            const assignments = e.course.modules.flatMap((m) => m.assignments);
            const p = progress.get(e.courseId);
            return (
              <Card key={e.id}>
                <CardHeader
                  title={<Link href={`/learn/${e.course.slug}`} className="hover:text-brand-700">{e.course.title}</Link>}
                  action={<div className="w-48"><ProgressBar value={p?.percent ?? 0} showLabel /></div>}
                />
                {quizzes.length + assignments.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-slate-500">Kursus ini tidak memiliki kuis atau tugas.</p>
                ) : (
                  <Table>
                    <thead>
                      <tr><Th>Penilaian</Th><Th>Jenis</Th><Th>Nilai</Th><Th>Status</Th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {quizzes.map((q) => {
                        const best = q.attempts.reduce<number | null>((m, a) => (m === null || a.percentage > m ? a.percentage : m), null);
                        const passed = q.attempts.some((a) => a.passed);
                        return (
                          <tr key={q.id}>
                            <Td className="font-medium text-slate-900">
                              <Link href={`/learn/${e.course.slug}/quizzes/${q.id}`} className="hover:text-brand-700">{q.title}</Link>
                            </Td>
                            <Td>Kuis</Td>
                            <Td>{best === null ? "-" : `${best}`}</Td>
                            <Td>
                              {best === null ? <Badge>Belum dikerjakan</Badge> : passed ? <Badge tone="green">Lulus</Badge> : <Badge tone="red">Belum lulus (min. {q.passingScore})</Badge>}
                            </Td>
                          </tr>
                        );
                      })}
                      {assignments.map((a) => {
                        const sub = a.submissions[0];
                        return (
                          <tr key={a.id}>
                            <Td className="font-medium text-slate-900">
                              <Link href={`/learn/${e.course.slug}/assignments/${a.id}`} className="hover:text-brand-700">{a.title}</Link>
                            </Td>
                            <Td>Tugas</Td>
                            <Td>{sub?.grade != null ? `${sub.grade} / ${a.maxPoints}` : "-"}</Td>
                            <Td>
                              {!sub ? <Badge>Belum dikumpulkan</Badge> : sub.status === "GRADED" ? <Badge tone="green">Dinilai</Badge> : <Badge tone="blue">Menunggu penilaian</Badge>}
                            </Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
