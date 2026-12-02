import Link from "next/link";
import { MessageSquare, MessagesSquare, Pin } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext } from "@/lib/learn";
import { formatRelative } from "@/lib/dates";
import { createThread } from "@/actions/community";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";

export default async function DiscussionsPage({ params }: PageProps<"/learn/[slug]/discussions">) {
  const { slug } = await params;
  const { course } = await loadLearnContext(slug);
  const threads = await prisma.discussionThread.findMany({
    where: { courseId: course.id },
    include: { author: { select: { name: true } }, _count: { select: { replies: true } } },
    orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Forum Diskusi</h1>

      <details className="group rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-brand-700">
          + Mulai diskusi baru
        </summary>
        <div className="border-t border-slate-100 p-5">
          <ActionForm action={createThread.bind(null, course.id)} className="space-y-4">
            <Field label="Judul" htmlFor="title">
              <Input id="title" name="title" required placeholder="Apa yang ingin Anda diskusikan?" />
            </Field>
            <Field label="Isi" htmlFor="body" hint="Mendukung Markdown.">
              <Textarea id="body" name="body" rows={5} required />
            </Field>
            <div className="flex justify-end">
              <SubmitButton pendingText="Mengirim…">Kirim Diskusi</SubmitButton>
            </div>
          </ActionForm>
        </div>
      </details>

      {threads.length === 0 ? (
        <EmptyState icon={<MessagesSquare className="size-6" />} title="Belum ada diskusi" description="Jadilah yang pertama memulai diskusi di kursus ini." />
      ) : (
        <Card className="divide-y divide-slate-100">
          {threads.map((t) => (
            <Link key={t.id} href={`/learn/${slug}/discussions/${t.id}`} className="flex items-start gap-4 px-5 py-4 hover:bg-slate-50">
              <Avatar name={t.author.name} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium text-slate-900">
                  {t.isPinned && <Pin className="size-3.5 text-accent-500" />}
                  <span className="truncate">{t.title}</span>
                </p>
                <p className="text-xs text-slate-500">{t.author.name} · diperbarui {formatRelative(t.updatedAt)}</p>
              </div>
              <span className="flex items-center gap-1 text-sm text-slate-500"><MessageSquare className="size-4" /> {t._count.replies}</span>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
