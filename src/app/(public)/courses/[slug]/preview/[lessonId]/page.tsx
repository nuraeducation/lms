import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Paperclip } from "lucide-react";
import { prisma } from "@/lib/db";
import { formatBytes } from "@/lib/utils";
import { Markdown } from "@/components/markdown";
import { VideoPlayer } from "@/components/video-player";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default async function PreviewLessonPage({ params }: PageProps<"/courses/[slug]/preview/[lessonId]">) {
  const { slug, lessonId } = await params;
  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, isPreview: true, module: { course: { slug, status: "PUBLISHED" } } },
    include: { attachment: true, module: { select: { course: { select: { title: true, slug: true } } } } },
  });
  if (!lesson) notFound();
  const course = lesson.module.course;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <Link href={`/courses/${course.slug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> {course.title}
      </Link>
      <div>
        <Badge tone="green">Pratinjau gratis</Badge>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{lesson.title}</h1>
      </div>
      {lesson.videoUrl && <VideoPlayer url={lesson.videoUrl} title={lesson.title} />}
      {lesson.content.trim() && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Markdown>{lesson.content}</Markdown>
        </div>
      )}
      {lesson.attachment && (
        <a href={`/api/files/${lesson.attachment.id}?download=1`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm hover:border-brand-300">
          <Paperclip className="size-4 text-brand-700" /> {lesson.attachment.originalName} ({formatBytes(lesson.attachment.size)})
        </a>
      )}
      <div className="rounded-xl bg-brand-50 p-6 text-center">
        <p className="font-semibold text-brand-900">Tertarik melanjutkan?</p>
        <p className="mt-1 text-sm text-brand-800">Daftar ke kursus untuk mengakses seluruh materi, kuis, dan tugas.</p>
        <ButtonLink href={`/courses/${course.slug}`} className="mt-4">Lihat Detail Kursus</ButtonLink>
      </div>
    </div>
  );
}
