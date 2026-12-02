import { prisma } from "@/lib/db";
import { getTaxonomy } from "@/lib/queries";
import { requireCourseManager } from "@/lib/permissions";
import { appConfig } from "@/lib/config";
import { deleteCourse, updateCourse } from "@/actions/courses";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { CourseFields } from "@/components/teach/course-fields";
import { CourseThumbnail } from "@/components/course/course-thumbnail";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Alert } from "@/components/ui/alert";

export default async function CourseSettingsPage({ params, searchParams }: PageProps<"/teach/courses/[courseId]">) {
  const { courseId } = await params;
  const sp = await searchParams;
  const { course, user } = await requireCourseManager(courseId);
  const [{ programs, subjects }, instructors, enrollmentCount] = await Promise.all([
    getTaxonomy(),
    user.role === "ADMIN"
      ? prisma.user.findMany({ where: { role: { in: ["ADMIN", "INSTRUCTOR"] }, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } })
      : Promise.resolve([]),
    prisma.enrollment.count({ where: { courseId } }),
  ]);
  const externalThumb = course.thumbnailUrl && !course.thumbnailUrl.startsWith("/api/files/") ? course.thumbnailUrl : "";

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader title="Informasi Kursus" />
        <CardBody>
          <ActionForm action={updateCourse.bind(null, course.id)} className="space-y-5">
            <CourseFields programs={programs} subjects={subjects} course={course} />
            <Field label="Slug URL" htmlFor="slug" hint="Alamat kursus: /courses/slug-anda. Gunakan huruf kecil dan tanda hubung.">
              <Input id="slug" name="slug" defaultValue={course.slug} maxLength={80} />
            </Field>
            {user.role === "ADMIN" && (
              <Field label="Pengajar" htmlFor="instructorId">
                <Select id="instructorId" name="instructorId" defaultValue={course.instructorId}>
                  {instructors.map((i) => (
                    <option key={i.id} value={i.id}>{i.name} ({i.email})</option>
                  ))}
                </Select>
              </Field>
            )}
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="mb-3 text-sm font-medium text-slate-700">Gambar sampul</p>
              <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
                <CourseThumbnail title={course.title} url={course.thumbnailUrl} className="rounded-lg" />
                <div className="space-y-3">
                  <Field label="Unggah gambar" htmlFor="thumbnailFile" hint={`PNG/JPG/WEBP, rasio 16:9 disarankan. Maks. ${appConfig.maxUploadMb} MB.`}>
                    <Input id="thumbnailFile" name="thumbnailFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="h-auto py-1.5" />
                  </Field>
                  <Field label="atau URL gambar" htmlFor="thumbnailUrl">
                    <Input id="thumbnailUrl" name="thumbnailUrl" type="url" defaultValue={externalThumb} placeholder="https://…" />
                  </Field>
                  {course.thumbnailUrl && <Checkbox name="removeThumbnail" label="Hapus gambar sampul" />}
                </div>
              </div>
            </div>
            <div className="flex justify-end border-t border-slate-100 pt-5">
              <SubmitButton pendingText="Menyimpan…">Simpan Perubahan</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Ringkasan" />
          <CardBody className="space-y-2 text-sm text-slate-600">
            <p>Peserta terdaftar: <strong className="text-slate-900">{enrollmentCount}</strong></p>
            <p>Kode pendaftaran: <strong className="text-slate-900">{course.enrollmentKey || "Tidak ada (terbuka)"}</strong></p>
          </CardBody>
        </Card>
        <Card className="border-red-200">
          <CardHeader title="Zona Berbahaya" className="border-red-100" />
          <CardBody>
            {sp.error === "confirm" && <Alert tone="error" className="mb-3">Judul konfirmasi tidak cocok.</Alert>}
            <p className="mb-3 text-sm text-slate-600">
              Menghapus kursus akan menghapus seluruh modul, materi, kuis, tugas, nilai, dan data peserta secara permanen.
            </p>
            <ConfirmForm action={deleteCourse.bind(null, course.id)} confirmMessage="Yakin menghapus kursus ini secara permanen?" className="space-y-3">
              <Field label={`Ketik "${course.title}" untuk konfirmasi`} htmlFor="confirmTitle">
                <Input id="confirmTitle" name="confirmTitle" required autoComplete="off" />
              </Field>
              <SubmitButton variant="danger" className="w-full">Hapus Kursus</SubmitButton>
            </ConfirmForm>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
