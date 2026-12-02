import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, FileText, Paperclip, Trophy } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext, neighbours } from "@/lib/learn";
import { formatDateTime } from "@/lib/dates";
import { appConfig } from "@/lib/config";
import { formatBytes } from "@/lib/utils";
import { submitAssignment } from "@/actions/learning";
import { Markdown } from "@/components/markdown";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";

export default async function AssignmentPage({ params }: PageProps<"/learn/[slug]/assignments/[assignmentId]">) {
  const { slug, assignmentId } = await params;
  const { course, user, flat, enrollment } = await loadLearnContext(slug);
  const assignment = await prisma.assignment.findFirst({
    where: { id: assignmentId, module: { courseId: course.id }, isPublished: true },
    include: { module: { select: { title: true } } },
  });
  if (!assignment) notFound();
  const submission = await prisma.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId, studentId: user.id } },
    include: { file: true, gradedBy: { select: { name: true } } },
  });
  const now = new Date();
  const overdue = !!assignment.dueDate && now > assignment.dueDate;
  const closed = overdue && !assignment.allowLate;
  const canSubmit = !!enrollment && !closed && submission?.status !== "GRADED";
  const { next } = neighbours(flat, "assignment", assignment.id);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-amber-700">{assignment.module.title} · Tugas</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{assignment.title}</h1>
        <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600">
          <span className="flex items-center gap-1.5">
            <CalendarClock className="size-4" /> Tenggat: {assignment.dueDate ? formatDateTime(assignment.dueDate) : "Tidak ada"}
            {overdue && <Badge tone="red">Lewat tenggat</Badge>}
          </span>
          <span className="flex items-center gap-1.5"><Trophy className="size-4" /> Nilai maksimal: {assignment.maxPoints}</span>
        </div>
      </div>

      <Card>
        <CardHeader title="Instruksi" />
        <CardBody>
          {assignment.instructions.trim() ? <Markdown>{assignment.instructions}</Markdown> : <p className="text-sm text-slate-500">Tidak ada instruksi tambahan.</p>}
        </CardBody>
      </Card>

      {submission?.status === "GRADED" && (
        <Card className="border-emerald-200">
          <CardHeader title="Hasil Penilaian" className="bg-emerald-50" />
          <CardBody className="space-y-3">
            <p className="text-3xl font-bold text-slate-900">
              {submission.grade} <span className="text-base font-medium text-slate-500">/ {assignment.maxPoints}</span>
            </p>
            {submission.feedback && (
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Umpan balik pengajar</p>
                <Markdown className="prose-sm">{submission.feedback}</Markdown>
              </div>
            )}
            <p className="text-xs text-slate-400">
              Dinilai {submission.gradedBy ? `oleh ${submission.gradedBy.name} ` : ""}pada {formatDateTime(submission.gradedAt)}
            </p>
          </CardBody>
        </Card>
      )}

      {submission && (
        <Card>
          <CardHeader
            title="Pengumpulan Anda"
            action={
              <div className="flex gap-1.5">
                {submission.isLate && <Badge tone="amber">Terlambat</Badge>}
                {submission.status === "GRADED" ? <Badge tone="green">Dinilai</Badge> : <Badge tone="blue">Menunggu penilaian</Badge>}
              </div>
            }
          />
          <CardBody className="space-y-3 text-sm">
            <p className="text-xs text-slate-400">Dikumpulkan {formatDateTime(submission.submittedAt)}</p>
            {submission.content && <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-slate-700">{submission.content}</div>}
            {submission.linkUrl && (
              <p>Tautan: <a href={submission.linkUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline break-all">{submission.linkUrl}</a></p>
            )}
            {submission.file && (
              <a href={`/api/files/${submission.file.id}?download=1`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <Paperclip className="size-4" /> {submission.file.originalName} <span className="text-xs text-slate-400">({formatBytes(submission.file.size)})</span>
              </a>
            )}
          </CardBody>
        </Card>
      )}

      {!enrollment ? (
        <Alert>Mode pratinjau — pengajar tidak dapat mengumpulkan tugas.</Alert>
      ) : closed && !submission ? (
        <Alert tone="error">Batas waktu pengumpulan telah lewat dan pengumpulan terlambat tidak diizinkan.</Alert>
      ) : canSubmit ? (
        <Card>
          <CardHeader
            title={submission ? "Perbarui Pengumpulan" : "Kumpulkan Tugas"}
            description={submission ? "Anda dapat memperbarui jawaban selama tugas belum dinilai." : undefined}
          />
          <CardBody>
            {overdue && <Alert tone="warning" className="mb-4">Tenggat sudah lewat. Pengumpulan akan ditandai terlambat.</Alert>}
            <ActionForm action={submitAssignment.bind(null, assignment.id)} className="space-y-4">
              <Field label="Jawaban (teks)" htmlFor="content">
                <Textarea id="content" name="content" rows={8} defaultValue={submission?.content ?? ""} placeholder="Tuliskan jawaban Anda di sini…" />
              </Field>
              <Field label="Tautan (opsional)" htmlFor="linkUrl" hint="Contoh: tautan Google Drive, GitHub, atau dokumen daring.">
                <Input id="linkUrl" name="linkUrl" type="url" defaultValue={submission?.linkUrl ?? ""} placeholder="https://…" />
              </Field>
              <Field label="Unggah file (opsional)" htmlFor="file" hint={`PDF, Word, Excel, PowerPoint, gambar, atau ZIP. Maks. ${appConfig.maxUploadMb} MB.`}>
                <Input id="file" name="file" type="file" className="h-auto py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-800" />
              </Field>
              {submission?.file && (
                <Checkbox name="removeFile" label={`Hapus file terlampir (${submission.file.originalName})`} />
              )}
              <div className="flex justify-end">
                <SubmitButton pendingText="Mengirim…"><FileText className="size-4" /> {submission ? "Perbarui" : "Kumpulkan"}</SubmitButton>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
      ) : null}

      {next && (
        <div className="flex justify-end">
          <Link href={next.href} className={buttonClass("outline")}>Lanjut ke {next.title}</Link>
        </div>
      )}
    </div>
  );
}
