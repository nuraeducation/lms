import { Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { formatDateTime } from "@/lib/dates";
import { createAnnouncement, deleteAnnouncement } from "@/actions/community";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Markdown } from "@/components/markdown";

export default async function TeachAnnouncementsPage({ params }: PageProps<"/teach/courses/[courseId]/announcements">) {
  const { courseId } = await params;
  const { course } = await requireCourseManager(courseId);
  const announcements = await prisma.announcement.findMany({
    where: { courseId: course.id },
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
      <div className="space-y-4">
        {announcements.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Belum ada pengumuman.</p>}
        {announcements.map((a) => (
          <Card key={a.id}>
            <CardHeader
              title={a.title}
              description={`${a.author.name} · ${formatDateTime(a.createdAt)}`}
              action={
                <ConfirmForm action={deleteAnnouncement.bind(null, a.id)} confirmMessage="Hapus pengumuman ini?">
                  <button type="submit" className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Hapus"><Trash2 className="size-4" /></button>
                </ConfirmForm>
              }
            />
            <CardBody><Markdown className="prose-sm">{a.body}</Markdown></CardBody>
          </Card>
        ))}
      </div>
      <Card className="self-start">
        <CardHeader title="Buat Pengumuman" description="Seluruh peserta akan menerima notifikasi." />
        <CardBody>
          <ActionForm action={createAnnouncement.bind(null, course.id)} resetOnSuccess className="space-y-4">
            <Field label="Judul" htmlFor="title">
              <Input id="title" name="title" required />
            </Field>
            <Field label="Isi" htmlFor="body" hint="Mendukung Markdown.">
              <Textarea id="body" name="body" rows={6} required />
            </Field>
            <SubmitButton className="w-full" pendingText="Mengirim…">Publikasikan</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
