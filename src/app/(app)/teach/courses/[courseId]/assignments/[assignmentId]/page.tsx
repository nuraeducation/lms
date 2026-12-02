import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, Send } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { dateToZonedInput, formatDateTime } from "@/lib/dates";
import { appConfig } from "@/lib/config";
import { setAssignmentPublished, updateAssignment } from "@/actions/curriculum";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Table, Td, Th } from "@/components/ui/misc";
import { MarkdownEditor } from "@/components/markdown-editor";
import { ItemHeader } from "@/components/teach/item-header";

export default async function EditAssignmentPage({ params }: PageProps<"/teach/courses/[courseId]/assignments/[assignmentId]">) {
  const { courseId, assignmentId } = await params;
  const { course } = await requireCourseManager(courseId);
  const assignment = await prisma.assignment.findFirst({ where: { id: assignmentId, module: { courseId: course.id } } });
  if (!assignment) notFound();
  const [submissions, enrolledCount] = await Promise.all([
    prisma.submission.findMany({
      where: { assignmentId },
      include: { student: { select: { name: true, email: true } } },
      orderBy: [{ status: "asc" }, { submittedAt: "asc" }],
    }),
    prisma.enrollment.count({ where: { courseId: course.id } }),
  ]);
  const pending = submissions.filter((s) => s.status === "SUBMITTED").length;

  return (
    <>
      <ItemHeader
        courseId={course.id}
        kind="assignment"
        id={assignment.id}
        label="Tugas"
        title={assignment.title}
        actions={
          assignment.isPublished ? (
            <form action={setAssignmentPublished.bind(null, assignment.id, false)}>
              <SubmitButton variant="outline" size="sm"><EyeOff className="size-4" /> Sembunyikan</SubmitButton>
            </form>
          ) : (
            <form action={setAssignmentPublished.bind(null, assignment.id, true)}>
              <SubmitButton size="sm"><Send className="size-4" /> Terbitkan Tugas</SubmitButton>
            </form>
          )
        }
      />
      {!assignment.isPublished && <Alert tone="warning" className="mb-6">Tugas ini belum terbit sehingga belum terlihat oleh peserta.</Alert>}

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Card>
          <CardHeader title="Detail Tugas" />
          <CardBody>
            <ActionForm action={updateAssignment.bind(null, assignment.id)} className="space-y-5">
              <Field label="Judul tugas" htmlFor="title">
                <Input id="title" name="title" defaultValue={assignment.title} required />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={`Tenggat (${appConfig.timeZone})`} htmlFor="dueDate" hint="Kosongkan jika tidak ada tenggat.">
                  <Input id="dueDate" name="dueDate" type="datetime-local" defaultValue={dateToZonedInput(assignment.dueDate)} />
                </Field>
                <Field label="Nilai maksimal" htmlFor="maxPoints">
                  <Input id="maxPoints" name="maxPoints" type="number" min={1} max={1000} defaultValue={assignment.maxPoints} required />
                </Field>
              </div>
              <Checkbox name="allowLate" defaultChecked={assignment.allowLate} label="Izinkan pengumpulan terlambat" description="Pengumpulan setelah tenggat tetap diterima dan ditandai terlambat." />
              <Field label="Instruksi" name="instructions">
                <MarkdownEditor name="instructions" defaultValue={assignment.instructions} rows={12} placeholder="Jelaskan apa yang harus dikerjakan dan kriteria penilaian…" />
              </Field>
              <div className="flex justify-end border-t border-slate-100 pt-5">
                <SubmitButton pendingText="Menyimpan…">Simpan Tugas</SubmitButton>
              </div>
            </ActionForm>
          </CardBody>
        </Card>

        <Card className="self-start">
          <CardHeader title="Pengumpulan" description={`${submissions.length} dari ${enrolledCount} peserta · ${pending} perlu dinilai`} />
          {submissions.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">Belum ada pengumpulan.</p>
          ) : (
            <Table>
              <thead><tr><Th>Peserta</Th><Th>Status</Th><Th>Nilai</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <Td>
                      <Link href={`/teach/courses/${course.id}/assignments/${assignment.id}/submissions/${s.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                        {s.student.name}
                      </Link>
                      <p className="text-xs text-slate-400">{formatDateTime(s.submittedAt)}</p>
                    </Td>
                    <Td>
                      {s.status === "GRADED" ? <Badge tone="green">Dinilai</Badge> : <Badge tone="blue">Baru</Badge>}
                      {s.isLate && <Badge tone="amber" className="ml-1">Terlambat</Badge>}
                    </Td>
                    <Td>{s.grade != null ? `${s.grade}/${assignment.maxPoints}` : "-"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
