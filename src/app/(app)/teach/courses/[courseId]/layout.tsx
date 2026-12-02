import Link from "next/link";
import { ArrowLeft, Archive, Eye, Globe, RotateCcw, Send } from "lucide-react";
import { requireCourseManager } from "@/lib/permissions";
import { statusLabel, statusTone } from "@/lib/labels";
import { setCourseStatus } from "@/actions/courses";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { CourseTabs } from "@/components/teach/course-tabs";

export default async function ManageCourseLayout({ children, params }: LayoutProps<"/teach/courses/[courseId]">) {
  const { courseId } = await params;
  const { course } = await requireCourseManager(courseId);

  return (
    <div>
      <Link href="/teach" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> Semua kursus
      </Link>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{course.title}</h1>
            <Badge tone={statusTone[course.status]}>{statusLabel[course.status]}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">/{course.slug}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={`/learn/${course.slug}`} variant="outline" size="sm"><Eye className="size-4" /> Pratinjau</ButtonLink>
          {course.status === "PUBLISHED" && (
            <ButtonLink href={`/courses/${course.slug}`} variant="outline" size="sm" target="_blank"><Globe className="size-4" /> Halaman publik</ButtonLink>
          )}
          {course.status === "PUBLISHED" ? (
            <>
              <ConfirmForm action={setCourseStatus.bind(null, course.id, "DRAFT")} confirmMessage="Jadikan draf? Kursus tidak akan tampil di katalog dan peserta tidak dapat mengaksesnya.">
                <SubmitButton variant="ghost" size="sm"><RotateCcw className="size-4" /> Jadikan Draf</SubmitButton>
              </ConfirmForm>
              <ConfirmForm action={setCourseStatus.bind(null, course.id, "ARCHIVED")} confirmMessage="Arsipkan kursus? Peserta lama tetap dapat membaca materi, tetapi pendaftaran baru ditutup.">
                <SubmitButton variant="ghost" size="sm"><Archive className="size-4" /> Arsipkan</SubmitButton>
              </ConfirmForm>
            </>
          ) : (
            <form action={setCourseStatus.bind(null, course.id, "PUBLISHED")}>
              <SubmitButton size="sm" pendingText="Menerbitkan…"><Send className="size-4" /> {course.status === "ARCHIVED" ? "Terbitkan Ulang" : "Terbitkan"}</SubmitButton>
            </form>
          )}
        </div>
      </div>
      <div className="mb-6 border-b border-slate-200">
        <CourseTabs courseId={course.id} />
      </div>
      {children}
    </div>
  );
}
