import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { createCategory, deleteCategory, updateCategory } from "@/actions/admin";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Kategori" };

export default async function CategoriesPage() {
  await requireRole("ADMIN");
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { courses: true } } } });

  return (
    <>
      <PageHeader title="Kategori Kursus" description="Kelompokkan kursus agar mudah ditemukan di katalog." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={`${categories.length} kategori`} />
          <ul className="divide-y divide-slate-100">
            {categories.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">Belum ada kategori.</li>}
            {categories.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <ActionForm action={updateCategory.bind(null, c.id)} className="flex min-w-60 flex-1 items-center gap-2">
                  <Input name="name" defaultValue={c.name} aria-label="Nama kategori" className="h-9" required />
                  <SubmitButton variant="ghost" size="sm">Simpan</SubmitButton>
                </ActionForm>
                <span className="text-xs text-slate-500">{c._count.courses} kursus</span>
                <ConfirmForm action={deleteCategory.bind(null, c.id)} confirmMessage={`Hapus kategori "${c.name}"? Kursus di dalamnya menjadi tanpa kategori.`}>
                  <button type="submit" className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Hapus kategori"><Trash2 className="size-4" /></button>
                </ConfirmForm>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="self-start">
          <CardHeader title="Tambah Kategori" />
          <CardBody>
            <ActionForm action={createCategory} resetOnSuccess className="space-y-3">
              <Input name="name" placeholder="Nama kategori" required aria-label="Nama kategori baru" />
              <SubmitButton className="w-full">Tambah</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
