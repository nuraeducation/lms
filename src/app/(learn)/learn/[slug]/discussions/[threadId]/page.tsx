import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pin, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext } from "@/lib/learn";
import { formatDateTime } from "@/lib/dates";
import { deleteReply, deleteThread, replyThread, togglePinThread } from "@/actions/community";
import { ActionForm } from "@/components/ui/action-form";
import { Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Markdown } from "@/components/markdown";

export default async function ThreadPage({ params }: PageProps<"/learn/[slug]/discussions/[threadId]">) {
  const { slug, threadId } = await params;
  const { course, user, isManager } = await loadLearnContext(slug);
  const thread = await prisma.discussionThread.findFirst({
    where: { id: threadId, courseId: course.id },
    include: {
      author: { select: { id: true, name: true } },
      replies: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true } } } },
    },
  });
  if (!thread) notFound();
  const isInstructor = (id: string) => id === course.instructorId;

  return (
    <div className="space-y-6">
      <Link href={`/learn/${slug}/discussions`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> Kembali ke forum
      </Link>

      <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar name={thread.author.name} />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {thread.author.name} {isInstructor(thread.author.id) && <Badge tone="blue">Pengajar</Badge>}
              </p>
              <p className="text-xs text-slate-400">{formatDateTime(thread.createdAt)}</p>
            </div>
          </div>
          <div className="flex gap-1">
            {isManager && (
              <form action={togglePinThread.bind(null, thread.id)}>
                <SubmitButton variant="ghost" size="sm" title={thread.isPinned ? "Lepas sematan" : "Sematkan"}>
                  <Pin className="size-4" /> {thread.isPinned ? "Lepas" : "Sematkan"}
                </SubmitButton>
              </form>
            )}
            {(isManager || thread.author.id === user.id) && (
              <ConfirmForm action={deleteThread.bind(null, thread.id)} confirmMessage="Hapus diskusi ini beserta seluruh balasannya?">
                <SubmitButton variant="ghost" size="sm" className="text-red-600"><Trash2 className="size-4" /></SubmitButton>
              </ConfirmForm>
            )}
          </div>
        </div>
        <h1 className="mb-3 text-xl font-bold text-slate-900">{thread.title}</h1>
        <Markdown className="prose-sm">{thread.body}</Markdown>
      </article>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{thread.replies.length} Balasan</h2>
        {thread.replies.map((r) => (
          <div key={r.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <Avatar name={r.author.name} className="size-8" />
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {r.author.name} {isInstructor(r.author.id) && <Badge tone="blue">Pengajar</Badge>}
                  <span className="ml-2 text-xs font-normal text-slate-400">{formatDateTime(r.createdAt)}</span>
                </p>
                {(isManager || r.author.id === user.id) && (
                  <ConfirmForm action={deleteReply.bind(null, r.id)} confirmMessage="Hapus balasan ini?">
                    <button type="submit" className="text-xs text-slate-400 hover:text-red-600">Hapus</button>
                  </ConfirmForm>
                )}
              </div>
              <Markdown className="prose-sm">{r.body}</Markdown>
            </div>
          </div>
        ))}
      </section>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <ActionForm action={replyThread.bind(null, thread.id)} resetOnSuccess className="space-y-3">
          <label htmlFor="reply" className="text-sm font-semibold text-slate-700">Tulis balasan</label>
          <Textarea id="reply" name="body" rows={4} required placeholder="Bagikan pendapat atau jawaban Anda…" />
          <div className="flex justify-end">
            <SubmitButton pendingText="Mengirim…">Kirim Balasan</SubmitButton>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
