import { notFound } from "next/navigation";
import { Paperclip } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { appConfig } from "@/lib/config";
import { formatBytes } from "@/lib/utils";
import { updateLesson } from "@/actions/curriculum";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { MarkdownEditor } from "@/components/markdown-editor";
import { ItemHeader } from "@/components/teach/item-header";
import { VideoPlayer } from "@/components/video-player";

export default async function EditLessonPage({ params }: PageProps<"/teach/courses/[courseId]/lessons/[lessonId]">) {
  const { courseId, lessonId } = await params;
  const { course } = await requireCourseManager(courseId);
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, module: { courseId: course.id } }, include: { attachment: true } });
  if (!lesson) notFound();
  const modules = await prisma.module.findMany({ where: { courseId: course.id }, orderBy: { position: "asc" }, select: { id: true, title: true } });

  return (
    <>
      <ItemHeader courseId={course.id} kind="lesson" id={lesson.id} label="Materi" title={lesson.title} />
      <Card>
        <CardBody>
          <ActionForm action={updateLesson.bind(null, lesson.id)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_240px]">
              <Field label="Judul materi" htmlFor="title">
                <Input id="title" name="title" defaultValue={lesson.title} required maxLength={150} />
              </Field>
              <Field label="Modul" htmlFor="moduleId">
                <Select id="moduleId" name="moduleId" defaultValue={lesson.moduleId}>
                  {modules.map((m, i) => (
                    <option key={m.id} value={m.id}>Modul {i + 1}: {m.title}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field label="URL video (opsional)" htmlFor="videoUrl" hint="Mendukung YouTube, Vimeo, Google Drive, atau tautan langsung file MP4.">
                <Input id="videoUrl" name="videoUrl" type="url" defaultValue={lesson.videoUrl ?? ""} placeholder="https://www.youtube.com/watch?v=…" />
              </Field>
              <Field label="Durasi (menit)" htmlFor="durationMinutes">
                <Input id="durationMinutes" name="durationMinutes" type="number" min={1} max={1000} defaultValue={lesson.durationMinutes ?? ""} />
              </Field>
            </div>
            {lesson.videoUrl && (
              <div className="max-w-xl">
                <VideoPlayer url={lesson.videoUrl} title={lesson.title} />
              </div>
            )}
            <Field label="Isi materi" name="content">
              <MarkdownEditor name="content" defaultValue={lesson.content} rows={18} placeholder="Tulis materi di sini menggunakan Markdown…" />
            </Field>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="mb-3 text-sm font-medium text-slate-700">Lampiran</p>
              {lesson.attachment && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <a href={`/api/files/${lesson.attachment.id}?download=1`} className="flex items-center gap-2 font-medium text-brand-700 hover:underline">
                    <Paperclip className="size-4" /> {lesson.attachment.originalName} ({formatBytes(lesson.attachment.size)})
                  </a>
                  <Checkbox name="removeAttachment" label="Hapus lampiran" />
                </div>
              )}
              <Field label={lesson.attachment ? "Ganti lampiran" : "Unggah lampiran"} htmlFor="attachment" hint={`PDF, dokumen Office, gambar, audio, ZIP. Maks. ${appConfig.maxUploadMb} MB.`}>
                <Input id="attachment" name="attachment" type="file" className="h-auto py-1.5" />
              </Field>
            </div>
            <Checkbox name="isPreview" defaultChecked={lesson.isPreview} label="Jadikan materi pratinjau gratis" description="Dapat dilihat di halaman kursus oleh pengunjung yang belum mendaftar." />
            <div className="flex justify-end border-t border-slate-100 pt-5">
              <SubmitButton pendingText="Menyimpan…">Simpan Materi</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
