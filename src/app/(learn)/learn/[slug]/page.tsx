import Link from "next/link";
import { Award, BookOpen, CircleHelp, ClipboardList, Megaphone, PlayCircle } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext } from "@/lib/learn";
import { formatRelative } from "@/lib/dates";
import { unenrollSelf } from "@/actions/enrollment";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { ButtonLink } from "@/components/ui/button";
import { Markdown } from "@/components/markdown";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Alert } from "@/components/ui/alert";

export default async function LearnOverviewPage({ params }: PageProps<"/learn/[slug]">) {
  const { slug } = await params;
  const { course, progress, flat, enrollment, user } = await loadLearnContext(slug);
  if (enrollment) {
    await prisma.enrollment.update({ where: { id: enrollment.id }, data: { lastAccessedAt: new Date() } });
  }
  const [announcement, certificate] = await Promise.all([
    prisma.announcement.findFirst({ where: { courseId: course.id }, orderBy: { createdAt: "desc" } }),
    prisma.certificate.findUnique({ where: { userId_courseId: { userId: user.id, courseId: course.id } } }),
  ]);
  const nextItem = flat.find((i) => !i.done) ?? flat[0];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-700">Ikhtisar Kursus</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{course.title}</h1>
        <p className="mt-2 text-slate-600">{course.summary}</p>
        <p className="mt-1 text-sm text-slate-500">Pengajar: {course.instructor.name}</p>
      </div>

      {course.status === "ARCHIVED" && <Alert tone="warning">Kursus ini telah diarsipkan. Anda masih dapat melihat materi.</Alert>}

      {certificate && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-3">
            <Award className="size-10 text-emerald-600" />
            <div>
              <p className="font-semibold text-emerald-900">Selamat! Anda telah menyelesaikan kursus ini.</p>
              <p className="text-sm text-emerald-700">Sertifikat Anda sudah terbit.</p>
            </div>
          </div>
          <ButtonLink href={`/certificate/${certificate.code}`} target="_blank">Lihat Sertifikat</ButtonLink>
        </div>
      )}

      <Card>
        <CardBody className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">Progres belajar</span>
              <span className="text-slate-500">{progress.completed} dari {progress.total} item selesai</span>
            </div>
            <ProgressBar value={progress.percent} showLabel />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: BookOpen, label: "Materi dipelajari", v: progress.lessons },
              { icon: CircleHelp, label: "Kuis lulus", v: progress.quizzes },
              { icon: ClipboardList, label: "Tugas dikumpulkan", v: progress.assignments },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
                <s.icon className="size-5 text-brand-600" />
                <div>
                  <p className="text-lg font-bold text-slate-900">{s.v.completed}/{s.v.total}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </div>
              </div>
            ))}
          </div>
          {nextItem && (
            <ButtonLink href={nextItem.href} size="lg">
              <PlayCircle className="size-5" /> {progress.completed === 0 ? "Mulai Belajar" : progress.isComplete ? "Tinjau Materi" : "Lanjutkan"}: {nextItem.title}
            </ButtonLink>
          )}
          {flat.length === 0 && <p className="text-sm text-slate-500">Materi kursus sedang disiapkan oleh pengajar.</p>}
        </CardBody>
      </Card>

      {announcement && (
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Megaphone className="size-4 text-accent-500" /> Pengumuman Terbaru</span>}
            action={<Link href={`/learn/${slug}/announcements`} className="text-sm font-medium text-brand-700 hover:underline">Semua pengumuman</Link>}
          />
          <CardBody>
            <p className="font-semibold text-slate-900">{announcement.title}</p>
            <p className="mb-3 text-xs text-slate-400">{formatRelative(announcement.createdAt)}</p>
            <Markdown className="prose-sm">{announcement.body}</Markdown>
          </CardBody>
        </Card>
      )}

      {course.description && (
        <Card>
          <CardHeader title="Tentang Kursus" />
          <CardBody>
            <Markdown>{course.description}</Markdown>
          </CardBody>
        </Card>
      )}

      {enrollment && !certificate && (
        <ConfirmForm
          action={unenrollSelf.bind(null, course.id)}
          confirmMessage="Keluar dari kursus ini? Progres Anda akan tetap tersimpan jika Anda mendaftar kembali."
          className="text-right"
        >
          <button type="submit" className="text-xs text-slate-400 hover:text-red-600 hover:underline">Keluar dari kursus</button>
        </ConfirmForm>
      )}
    </div>
  );
}
