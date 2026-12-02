import type { Metadata } from "next";
import Link from "next/link";
import { Plus, PresentationIcon, Users } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/dates";
import { statusLabel, statusTone } from "@/lib/labels";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { CourseThumbnail } from "@/components/course/course-thumbnail";

export const metadata: Metadata = { title: "Kelola Kursus" };

export default async function TeachPage({ searchParams }: PageProps<"/teach">) {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const sp = await searchParams;
  const courses = await prisma.course.findMany({
    where: user.role === "ADMIN" ? {} : { instructorId: user.id },
    include: {
      instructor: { select: { name: true } },
      _count: { select: { enrollments: true, modules: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <>
      <PageHeader
        title="Kelola Kursus"
        description={user.role === "ADMIN" ? "Semua kursus di platform (sebagai administrator)." : "Kursus yang Anda ajar."}
        actions={<ButtonLink href="/teach/courses/new"><Plus className="size-4" /> Buat Kursus</ButtonLink>}
      />
      {sp.deleted && <Alert tone="success" className="mb-6">Kursus berhasil dihapus.</Alert>}
      {courses.length === 0 ? (
        <EmptyState
          icon={<PresentationIcon className="size-6" />}
          title="Belum ada kursus"
          description="Mulai bagikan ilmu Anda dengan membuat kursus pertama."
          action={<ButtonLink href="/teach/courses/new">Buat Kursus</ButtonLink>}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((c) => (
            <Link key={c.id} href={`/teach/courses/${c.id}/curriculum`} className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
              <CourseThumbnail title={c.title} url={c.thumbnailUrl} />
              <div className="p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <Badge tone={statusTone[c.status]}>{statusLabel[c.status]}</Badge>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><Users className="size-3.5" /> {c._count.enrollments} peserta</span>
                </div>
                <h3 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-brand-700">{c.title}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {user.role === "ADMIN" && <>{c.instructor.name} · </>}
                  {c._count.modules} modul · diperbarui {formatDate(c.updatedAt)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
