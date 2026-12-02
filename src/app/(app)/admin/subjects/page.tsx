import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { createSubject, deleteSubject, updateSubject } from "@/actions/admin";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Mata Pelajaran" };

export default async function SubjectsPage() {
  await requireRole("ADMIN");
  const subjects = await prisma.subject.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { courses: true } } } });

  return (
    <>
      <PageHeader
        title="Mata Pelajaran & Subtes"
        description="Daftar mata pelajaran (Matematika, Fisika, …) dan subtes ujian (Penalaran Umum, TIU, …) untuk mengelompokkan kursus."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={`${subjects.length} mata pelajaran`} />
          <ul className="divide-y divide-slate-100">
            {subjects.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">Belum ada mata pelajaran.</li>}
            {subjects.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <ActionForm action={updateSubject.bind(null, s.id)} className="flex min-w-60 flex-1 items-center gap-2">
                  <Input name="name" defaultValue={s.name} aria-label="Nama mata pelajaran" className="h-9" required />
                  <SubmitButton variant="ghost" size="sm">Simpan</SubmitButton>
                </ActionForm>
                <span className="text-xs text-slate-500">{s._count.courses} kursus</span>
                <ConfirmForm action={deleteSubject.bind(null, s.id)} confirmMessage={`Hapus "${s.name}"? Kursus terkait menjadi tanpa mata pelajaran.`}>
                  <button type="submit" className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Hapus mata pelajaran"><Trash2 className="size-4" /></button>
                </ConfirmForm>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="self-start">
          <CardHeader title="Tambah Mata Pelajaran" />
          <CardBody>
            <ActionForm action={createSubject} resetOnSuccess className="space-y-3">
              <Input name="name" placeholder="mis. Sejarah" required aria-label="Nama mata pelajaran baru" />
              <SubmitButton className="w-full">Tambah</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
