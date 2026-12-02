import type { Metadata } from "next";
import Link from "next/link";
import { Award, BookOpen, CalendarClock, CheckCircle2, ClipboardCheck, GraduationCap, Megaphone, PresentationIcon, Users } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser, type CurrentUser } from "@/lib/auth/current-user";
import { getProgressForCourses } from "@/lib/progress";
import { formatDateTime, formatRelative } from "@/lib/dates";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { ProgressBar } from "@/components/ui/progress";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { CourseThumbnail } from "@/components/course/course-thumbnail";

export const metadata: Metadata = { title: "Dasbor" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const sp = await searchParams;
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <PageHeader title={`Halo, ${firstName}! 👋`} description="Berikut ringkasan aktivitas Anda hari ini." />
      {sp.denied && (
        <Alert tone="warning" className="mb-6">
          Anda tidak memiliki akses ke halaman tersebut.
        </Alert>
      )}
      {user.role === "STUDENT" ? <StudentDashboard user={user} /> : <StaffDashboard user={user} />}
    </>
  );
}

async function StudentDashboard({ user }: { user: CurrentUser }) {
  const enrollments = await prisma.enrollment.findMany({
    where: { userId: user.id, course: { status: { not: "DRAFT" } } },
    include: { course: { select: { id: true, slug: true, title: true, thumbnailUrl: true, instructor: { select: { name: true } } } } },
    orderBy: [{ lastAccessedAt: { sort: "desc", nulls: "last" } }, { enrolledAt: "desc" }],
  });
  const courseIds = enrollments.map((e) => e.courseId);
  const now = new Date();
  const [progress, certificates, assignments, announcements] = await Promise.all([
    getProgressForCourses(user.id, courseIds),
    prisma.certificate.count({ where: { userId: user.id } }),
    prisma.assignment.findMany({
      where: {
        isPublished: true,
        module: { courseId: { in: courseIds } },
        submissions: { none: { studentId: user.id } },
        OR: [{ dueDate: { gte: now } }, { dueDate: null }, { allowLate: true }],
      },
      include: { module: { select: { course: { select: { slug: true, title: true } } } } },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
      take: 6,
    }),
    prisma.announcement.findMany({
      where: { courseId: { in: courseIds } },
      include: { course: { select: { slug: true, title: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);
  const completed = enrollments.filter((e) => progress.get(e.courseId)?.isComplete).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Kursus diikuti" value={enrollments.length} icon={<BookOpen className="size-5" />} />
        <StatCard label="Kursus selesai" value={completed} icon={<CheckCircle2 className="size-5" />} tone="sky" />
        <StatCard label="Tugas belum dikumpulkan" value={assignments.length} icon={<ClipboardCheck className="size-5" />} tone="accent" />
        <StatCard label="Sertifikat" value={certificates} icon={<Award className="size-5" />} tone="violet" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Lanjutkan Belajar" action={<ButtonLink href="/my-courses" variant="ghost" size="sm">Lihat semua</ButtonLink>} />
          <CardBody className="p-0">
            {enrollments.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<GraduationCap className="size-6" />}
                  title="Belum ada kursus"
                  description="Jelajahi katalog dan daftar ke kursus pertama Anda."
                  action={<ButtonLink href="/courses">Lihat Katalog</ButtonLink>}
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {enrollments.slice(0, 5).map((e) => {
                  const p = progress.get(e.courseId);
                  return (
                    <li key={e.id}>
                      <Link href={`/learn/${e.course.slug}`} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50">
                        <div className="w-28 shrink-0 overflow-hidden rounded-lg">
                          <CourseThumbnail title={e.course.title} url={e.course.thumbnailUrl} compact />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-slate-900">{e.course.title}</p>
                          <p className="mb-2 text-xs text-slate-500">{e.course.instructor.name}</p>
                          <ProgressBar value={p?.percent ?? 0} showLabel />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Tugas Mendatang" />
            <CardBody className="p-0">
              {assignments.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">Tidak ada tugas yang menunggu. 🎉</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {assignments.map((a) => (
                    <li key={a.id}>
                      <Link href={`/learn/${a.module.course.slug}/assignments/${a.id}`} className="block px-5 py-3 hover:bg-slate-50">
                        <p className="text-sm font-medium text-slate-900">{a.title}</p>
                        <p className="text-xs text-slate-500">{a.module.course.title}</p>
                        {a.dueDate && (
                          <p className={`mt-1 flex items-center gap-1 text-xs ${a.dueDate < now ? "text-red-600" : "text-amber-700"}`}>
                            <CalendarClock className="size-3.5" /> {formatDateTime(a.dueDate)}
                          </p>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pengumuman Terbaru" />
            <CardBody className="p-0">
              {announcements.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">Belum ada pengumuman.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {announcements.map((a) => (
                    <li key={a.id}>
                      <Link href={`/learn/${a.course.slug}/announcements`} className="flex gap-3 px-5 py-3 hover:bg-slate-50">
                        <Megaphone className="mt-0.5 size-4 shrink-0 text-accent-500" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{a.title}</p>
                          <p className="text-xs text-slate-500">{a.course.title} · {formatRelative(a.createdAt)}</p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

async function StaffDashboard({ user }: { user: CurrentUser }) {
  const courseWhere = user.role === "ADMIN" ? {} : { instructorId: user.id };
  const [courses, pending, totalStudents] = await Promise.all([
    prisma.course.findMany({
      where: courseWhere,
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, status: true, _count: { select: { enrollments: true } } },
    }),
    prisma.submission.findMany({
      where: { status: "SUBMITTED", assignment: { module: { course: courseWhere } } },
      include: {
        student: { select: { name: true } },
        assignment: { select: { id: true, title: true, module: { select: { course: { select: { id: true, title: true } } } } } },
      },
      orderBy: { submittedAt: "asc" },
      take: 8,
    }),
    prisma.enrollment.count({ where: { course: courseWhere } }),
  ]);
  const pendingCount = await prisma.submission.count({ where: { status: "SUBMITTED", assignment: { module: { course: courseWhere } } } });
  const adminStats =
    user.role === "ADMIN"
      ? await Promise.all([prisma.user.count(), prisma.user.count({ where: { role: "STUDENT" } }), prisma.certificate.count()])
      : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label={user.role === "ADMIN" ? "Total kursus" : "Kursus saya"} value={courses.length} icon={<PresentationIcon className="size-5" />} />
        <StatCard label="Kursus terbit" value={courses.filter((c) => c.status === "PUBLISHED").length} icon={<CheckCircle2 className="size-5" />} tone="sky" />
        <StatCard label="Total pendaftaran" value={totalStudents} icon={<Users className="size-5" />} tone="violet" />
        <StatCard label="Tugas perlu dinilai" value={pendingCount} icon={<ClipboardCheck className="size-5" />} tone="accent" />
      </div>

      {adminStats && (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-8 text-sm">
              <div><p className="text-slate-500">Total pengguna</p><p className="text-xl font-bold text-slate-900">{adminStats[0]}</p></div>
              <div><p className="text-slate-500">Peserta</p><p className="text-xl font-bold text-slate-900">{adminStats[1]}</p></div>
              <div><p className="text-slate-500">Sertifikat terbit</p><p className="text-xl font-bold text-slate-900">{adminStats[2]}</p></div>
            </div>
            <div className="flex gap-2">
              <ButtonLink href="/admin/users" variant="outline" size="sm">Kelola Pengguna</ButtonLink>
              <ButtonLink href="/admin" variant="secondary" size="sm">Panel Admin</ButtonLink>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Perlu Dinilai" description="Pengumpulan tugas yang menunggu penilaian Anda." />
          <CardBody className="p-0">
            {pending.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">Semua tugas sudah dinilai. 👍</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pending.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/teach/courses/${s.assignment.module.course.id}/assignments/${s.assignment.id}/submissions/${s.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{s.student.name} — {s.assignment.title}</p>
                        <p className="truncate text-xs text-slate-500">{s.assignment.module.course.title}</p>
                      </div>
                      <span className="shrink-0 text-xs text-slate-400">{formatRelative(s.submittedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Kursus" action={<ButtonLink href="/teach" variant="ghost" size="sm">Kelola</ButtonLink>} />
          <CardBody className="p-0">
            {courses.length === 0 ? (
              <div className="p-5">
                <EmptyState title="Belum ada kursus" description="Buat kursus pertama Anda." action={<ButtonLink href="/teach/courses/new">Buat Kursus</ButtonLink>} />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {courses.slice(0, 8).map((c) => (
                  <li key={c.id}>
                    <Link href={`/teach/courses/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                      <span className="truncate text-sm font-medium text-slate-900">{c.title}</span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="flex items-center gap-1 text-xs text-slate-500"><Users className="size-3.5" />{c._count.enrollments}</span>
                        <Badge tone={c.status === "PUBLISHED" ? "green" : c.status === "DRAFT" ? "amber" : "slate"}>
                          {c.status === "PUBLISHED" ? "Terbit" : c.status === "DRAFT" ? "Draf" : "Arsip"}
                        </Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
