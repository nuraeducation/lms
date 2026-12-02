import type { Metadata } from "next";
import Link from "next/link";
import { Award, BookOpen, GraduationCap, PresentationIcon, UserPlus, Users } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { daysAgo, formatDate, formatRelative } from "@/lib/dates";
import { roleLabel, roleTone, statusLabel, statusTone } from "@/lib/labels";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Panel Admin" };

export default async function AdminPage() {
  await requireRole("ADMIN");
  const since = daysAgo(30);
  const [usersByRole, coursesByStatus, enrollments, newEnrollments, certificates, recentUsers, popular] = await Promise.all([
    prisma.user.groupBy({ by: ["role"], _count: true }),
    prisma.course.groupBy({ by: ["status"], _count: true }),
    prisma.enrollment.count(),
    prisma.enrollment.count({ where: { enrolledAt: { gte: since } } }),
    prisma.certificate.count(),
    prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, email: true, role: true, createdAt: true } }),
    prisma.course.findMany({
      orderBy: { enrollments: { _count: "desc" } },
      take: 6,
      select: { id: true, title: true, status: true, instructor: { select: { name: true } }, _count: { select: { enrollments: true } } },
    }),
  ]);
  const roleCount = (r: string) => usersByRole.find((u) => u.role === r)?._count ?? 0;
  const statusCount = (s: string) => coursesByStatus.find((c) => c.status === s)?._count ?? 0;
  const totalUsers = usersByRole.reduce((s, u) => s + u._count, 0);

  return (
    <>
      <PageHeader
        title="Panel Administrasi"
        description="Ringkasan seluruh aktivitas platform."
        actions={<ButtonLink href="/admin/users/new"><UserPlus className="size-4" /> Tambah Pengguna</ButtonLink>}
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total pengguna" value={totalUsers} icon={<Users className="size-5" />} hint={`${roleCount("STUDENT")} peserta · ${roleCount("INSTRUCTOR")} pengajar · ${roleCount("ADMIN")} admin`} />
        <StatCard label="Kursus" value={statusCount("PUBLISHED") + statusCount("DRAFT") + statusCount("ARCHIVED")} icon={<PresentationIcon className="size-5" />} tone="sky" hint={`${statusCount("PUBLISHED")} terbit · ${statusCount("DRAFT")} draf · ${statusCount("ARCHIVED")} arsip`} />
        <StatCard label="Pendaftaran" value={enrollments} icon={<BookOpen className="size-5" />} tone="violet" hint={`${newEnrollments} dalam 30 hari terakhir`} />
        <StatCard label="Sertifikat terbit" value={certificates} icon={<Award className="size-5" />} tone="accent" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Pengguna Terbaru" action={<Link href="/admin/users" className="text-sm font-medium text-brand-700 hover:underline">Semua</Link>} />
          <Table>
            <tbody className="divide-y divide-slate-100">
              {recentUsers.map((u) => (
                <tr key={u.id}>
                  <Td>
                    <Link href={`/admin/users/${u.id}`} className="font-medium text-slate-900 hover:text-brand-700">{u.name}</Link>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </Td>
                  <Td><Badge tone={roleTone[u.role]}>{roleLabel[u.role]}</Badge></Td>
                  <Td className="text-right text-xs text-slate-400">{formatRelative(u.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Kursus Terpopuler" action={<Link href="/admin/courses" className="text-sm font-medium text-brand-700 hover:underline">Semua</Link>} />
          <Table>
            <thead><tr><Th>Kursus</Th><Th>Status</Th><Th className="text-right">Peserta</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {popular.map((c) => (
                <tr key={c.id}>
                  <Td>
                    <Link href={`/teach/courses/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.title}</Link>
                    <p className="text-xs text-slate-500">{c.instructor.name}</p>
                  </Td>
                  <Td><Badge tone={statusTone[c.status]}>{statusLabel[c.status]}</Badge></Td>
                  <Td className="text-right font-semibold">{c._count.enrollments}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
      <p className="mt-6 flex items-center gap-1.5 text-xs text-slate-400">
        <GraduationCap className="size-4" /> Data per {formatDate(new Date())}
      </p>
    </>
  );
}
