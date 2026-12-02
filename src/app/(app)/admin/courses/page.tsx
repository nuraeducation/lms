import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/dates";
import { gradeLabel, statusLabel, statusTone } from "@/lib/labels";
import { setCourseStatus } from "@/actions/courses";
import { Card } from "@/components/ui/card";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";

export const metadata: Metadata = { title: "Semua Kursus" };

export default async function AdminCoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && sp.status in statusLabel ? (sp.status as keyof typeof statusLabel) : undefined;
  const courses = await prisma.course.findMany({
    where: status ? { status } : {},
    include: {
      instructor: { select: { name: true } },
      program: { select: { name: true } },
      subject: { select: { name: true } },
      _count: { select: { enrollments: true, certificates: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <>
      <PageHeader title="Semua Kursus" description={`${courses.length} kursus`} />
      <form className="mb-4 flex gap-2">
        <Select name="status" defaultValue={status ?? ""} className="w-48" aria-label="Filter status">
          <option value="">Semua status</option>
          {Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Button type="submit" variant="outline">Terapkan</Button>
      </form>
      <Card>
        <Table>
          <thead>
            <tr><Th>Kursus</Th><Th>Pengajar</Th><Th>Status</Th><Th>Peserta</Th><Th>Sertifikat</Th><Th>Diperbarui</Th><Th /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {courses.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/teach/courses/${c.id}/curriculum`} className="font-medium text-slate-900 hover:text-brand-700">{c.title}</Link>
                  <p className="text-xs text-slate-500">
                    {[c.program?.name ?? "Tanpa program", c.gradeLevel && gradeLabel[c.gradeLevel], c.subject?.name].filter(Boolean).join(" · ")}
                  </p>
                </Td>
                <Td>{c.instructor.name}</Td>
                <Td><Badge tone={statusTone[c.status]}>{statusLabel[c.status]}</Badge></Td>
                <Td>{c._count.enrollments}</Td>
                <Td>{c._count.certificates}</Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{formatDate(c.updatedAt)}</Td>
                <Td className="text-right">
                  {c.status === "PUBLISHED" ? (
                    <form action={setCourseStatus.bind(null, c.id, "DRAFT")}>
                      <SubmitButton variant="ghost" size="sm">Jadikan draf</SubmitButton>
                    </form>
                  ) : (
                    <form action={setCourseStatus.bind(null, c.id, "PUBLISHED")}>
                      <SubmitButton variant="secondary" size="sm">Terbitkan</SubmitButton>
                    </form>
                  )}
                </Td>
              </tr>
            ))}
            {courses.length === 0 && <tr><Td colSpan={7} className="py-8 text-center text-slate-500">Tidak ada kursus.</Td></tr>}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
