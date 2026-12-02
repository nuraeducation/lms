import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { createCourse } from "@/actions/courses";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { CourseFields } from "@/components/teach/course-fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Buat Kursus" };

export default async function NewCoursePage() {
  await requireRole("ADMIN", "INSTRUCTOR");
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader title="Buat Kursus Baru" description="Isi informasi dasar kursus. Anda dapat mengubahnya kapan saja." />
      <Card className="max-w-3xl">
        <CardBody>
          <ActionForm action={createCourse} className="space-y-5">
            <CourseFields categories={categories} />
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
              <ButtonLink href="/teach" variant="ghost">Batal</ButtonLink>
              <SubmitButton pendingText="Membuat…">Buat Kursus</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
