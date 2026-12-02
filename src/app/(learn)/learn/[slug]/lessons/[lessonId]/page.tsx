import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Paperclip } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext, neighbours } from "@/lib/learn";
import { formatBytes } from "@/lib/utils";
import { markLessonComplete, markLessonIncomplete } from "@/actions/learning";
import { Markdown } from "@/components/markdown";
import { VideoPlayer } from "@/components/video-player";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";

export default async function LessonPage({ params }: PageProps<"/learn/[slug]/lessons/[lessonId]">) {
  const { slug, lessonId } = await params;
  const { course, flat, enrollment } = await loadLearnContext(slug);
  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, module: { courseId: course.id } },
    include: { attachment: true, module: { select: { title: true } } },
  });
  if (!lesson) notFound();
  const done = flat.find((i) => i.kind === "lesson" && i.id === lesson.id)?.done ?? false;
  const { prev, next } = neighbours(flat, "lesson", lesson.id);

  return (
    <article className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-700">{lesson.module.title}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{lesson.title}</h1>
        {lesson.durationMinutes && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500"><Clock className="size-4" /> {lesson.durationMinutes} menit</p>
        )}
      </div>

      {lesson.videoUrl && <VideoPlayer url={lesson.videoUrl} title={lesson.title} />}

      {lesson.content.trim() && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Markdown>{lesson.content}</Markdown>
        </div>
      )}

      {lesson.attachment && (
        <a
          href={`/api/files/${lesson.attachment.id}?download=1`}
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
        >
          <span className="rounded-lg bg-brand-50 p-2.5 text-brand-700"><Paperclip className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">{lesson.attachment.originalName}</span>
            <span className="text-xs text-slate-500">Lampiran · {formatBytes(lesson.attachment.size)}</span>
          </span>
          <span className="text-sm font-medium text-brand-700">Unduh</span>
        </a>
      )}

      <div className="flex flex-col items-stretch justify-between gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center">
        {enrollment ? (
          done ? (
            <form action={markLessonIncomplete.bind(null, lesson.id)} className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600"><CheckCircle2 className="size-5" /> Materi selesai</span>
              <SubmitButton variant="ghost" size="sm">Batalkan</SubmitButton>
            </form>
          ) : (
            <form action={markLessonComplete.bind(null, lesson.id)}>
              <SubmitButton pendingText="Menyimpan…"><CheckCircle2 className="size-4" /> Tandai Selesai</SubmitButton>
            </form>
          )
        ) : (
          <span className="text-sm text-slate-500">Mode pratinjau — progres tidak dicatat.</span>
        )}
        <div className="flex gap-2">
          {prev && (
            <Link href={prev.href} className={buttonClass("outline")}><ArrowLeft className="size-4" /> Sebelumnya</Link>
          )}
          {next && (
            <Link href={next.href} className={buttonClass("secondary")}>Berikutnya <ArrowRight className="size-4" /></Link>
          )}
        </div>
      </div>
    </article>
  );
}
