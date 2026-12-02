import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Paperclip } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { formatDateTime } from "@/lib/dates";
import { formatBytes } from "@/lib/utils";
import { gradeSubmission, reopenSubmission } from "@/actions/curriculum";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";

export default async function GradeSubmissionPage({ params }: PageProps<"/teach/courses/[courseId]/assignments/[assignmentId]/submissions/[submissionId]">) {
  const { courseId, assignmentId, submissionId } = await params;
  const { course } = await requireCourseManager(courseId);
  const submission = await prisma.submission.findFirst({
    where: { id: submissionId, assignmentId, assignment: { module: { courseId: course.id } } },
    include: { student: { select: { name: true, email: true } }, assignment: true, file: true, gradedBy: { select: { name: true } } },
  });
  if (!submission) notFound();
  const { assignment } = submission;

  const others = await prisma.submission.findMany({
    where: { assignmentId, status: "SUBMITTED", id: { not: submission.id } },
    orderBy: { submittedAt: "asc" },
    select: { id: true },
    take: 1,
  });

  return (
    <>
      <Link href={`/teach/courses/${course.id}/assignments/${assignment.id}`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> {assignment.title}
      </Link>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-3">
                <Avatar name={submission.student.name} />
                <span>
                  <span className="block">{submission.student.name}</span>
                  <span className="block text-xs font-normal text-slate-500">{submission.student.email}</span>
                </span>
              </span>
            }
            action={
              <div className="flex gap-1.5">
                {submission.isLate && <Badge tone="amber">Terlambat</Badge>}
                {submission.status === "GRADED" ? <Badge tone="green">Dinilai</Badge> : <Badge tone="blue">Menunggu penilaian</Badge>}
              </div>
            }
          />
          <CardBody className="space-y-4 text-sm">
            <p className="text-xs text-slate-400">Dikumpulkan {formatDateTime(submission.submittedAt)}</p>
            {submission.content ? (
              <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-slate-800">{submission.content}</div>
            ) : (
              <p className="text-slate-400">(Tidak ada jawaban teks)</p>
            )}
            {submission.linkUrl && (
              <p>
                Tautan:{" "}
                <a href={submission.linkUrl} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-brand-700 underline">
                  {submission.linkUrl}
                </a>
              </p>
            )}
            {submission.file && (
              <a href={`/api/files/${submission.file.id}`} target="_blank" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <Paperclip className="size-4" /> {submission.file.originalName} <span className="text-xs text-slate-400">({formatBytes(submission.file.size)})</span>
              </a>
            )}
          </CardBody>
        </Card>

        <Card className="self-start">
          <CardHeader title="Penilaian" description={`Nilai maksimal ${assignment.maxPoints}`} />
          <CardBody>
            <ActionForm action={gradeSubmission.bind(null, submission.id)} className="space-y-4">
              <Field label="Nilai" htmlFor="grade">
                <Input id="grade" name="grade" type="number" min={0} max={assignment.maxPoints} defaultValue={submission.grade ?? ""} required />
              </Field>
              <Field label="Umpan balik" htmlFor="feedback" hint="Mendukung Markdown. Akan terlihat oleh peserta.">
                <Textarea id="feedback" name="feedback" rows={6} defaultValue={submission.feedback ?? ""} />
              </Field>
              <SubmitButton className="w-full" pendingText="Menyimpan…">{submission.status === "GRADED" ? "Perbarui Nilai" : "Simpan Nilai"}</SubmitButton>
            </ActionForm>
            {submission.status === "GRADED" && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                <p>Dinilai {submission.gradedBy ? `oleh ${submission.gradedBy.name}` : ""} pada {formatDateTime(submission.gradedAt)}</p>
                <form action={reopenSubmission.bind(null, submission.id)}>
                  <SubmitButton variant="ghost" size="sm">Izinkan peserta merevisi</SubmitButton>
                </form>
              </div>
            )}
            {others[0] && (
              <Link
                href={`/teach/courses/${course.id}/assignments/${assignment.id}/submissions/${others[0].id}`}
                className={buttonClass("outline", "md", "mt-4 w-full")}
              >
                Pengumpulan berikutnya →
              </Link>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
