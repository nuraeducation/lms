import { Users } from "lucide-react";
import { requireCourseManager } from "@/lib/permissions";
import { buildGradebook } from "@/lib/gradebook";
import { formatDate } from "@/lib/dates";
import { gradeLabel } from "@/lib/labels";
import { enrollByEmail, removeEnrollment } from "@/actions/enrollment";
import { prisma } from "@/lib/db";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Avatar, EmptyState, Table, Td, Th } from "@/components/ui/misc";
import { ProgressBar } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";

export default async function StudentsPage({ params }: PageProps<"/teach/courses/[courseId]/students">) {
  const { courseId } = await params;
  const { course } = await requireCourseManager(courseId);
  const { rows } = await buildGradebook(course.id);
  const enrollments = await prisma.enrollment.findMany({ where: { courseId: course.id }, select: { id: true, userId: true } });
  const enrollmentId = new Map(enrollments.map((e) => [e.userId, e.id]));

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader title={`Peserta (${rows.length})`} description={`${rows.filter((r) => r.progress === 100).length} peserta telah menyelesaikan kursus`} />
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Users className="size-6" />} title="Belum ada peserta" description="Bagikan tautan kursus atau daftarkan peserta secara manual." />
          </div>
        ) : (
          <Table>
            <thead><tr><Th>Peserta</Th><Th>Terdaftar</Th><Th className="w-56">Progres</Th><Th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.userId}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={r.name} className="size-8" />
                      <div>
                        <p className="font-medium text-slate-900">{r.name}</p>
                        <p className="text-xs text-slate-500">{r.email}</p>
                        {(r.gradeLevel || r.school) && (
                          <p className="text-xs text-slate-400">{[r.gradeLevel && gradeLabel[r.gradeLevel], r.school].filter(Boolean).join(" · ")}</p>
                        )}
                      </div>
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDate(r.enrolledAt)}
                    {r.completedAt && <Badge tone="green" className="ml-2">Selesai</Badge>}
                  </Td>
                  <Td><ProgressBar value={r.progress} showLabel /></Td>
                  <Td className="text-right">
                    <ConfirmForm action={removeEnrollment.bind(null, enrollmentId.get(r.userId)!)} confirmMessage={`Keluarkan ${r.name} dari kursus?`}>
                      <button type="submit" className="text-xs text-slate-400 hover:text-red-600">Keluarkan</button>
                    </ConfirmForm>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card className="self-start">
        <CardHeader title="Daftarkan Peserta" description="Masukkan email akun yang sudah terdaftar." />
        <CardBody>
          <ActionForm action={enrollByEmail.bind(null, course.id)} resetOnSuccess className="space-y-4">
            <Field label="Email peserta" htmlFor="emails" hint="Pisahkan dengan koma, spasi, atau baris baru.">
              <Textarea id="emails" name="emails" rows={5} placeholder={"siswa1@email.com\nsiswa2@email.com"} required />
            </Field>
            <SubmitButton className="w-full" pendingText="Memproses…">Daftarkan</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
