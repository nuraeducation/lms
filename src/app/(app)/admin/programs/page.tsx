import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { createProgram, deleteProgram, updateProgram } from "@/actions/admin";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Program" };

export default async function ProgramsPage() {
  await requireRole("ADMIN");
  const programs = await prisma.program.findMany({
    orderBy: [{ position: "asc" }, { name: "asc" }],
    include: { _count: { select: { courses: true } } },
  });

  return (
    <>
      <PageHeader
        title="Program Bimbingan"
        description="Program tampil di beranda dan menjadi filter utama katalog, mis. Kelas Reguler, Persiapan UTBK, Persiapan Sekolah Kedinasan."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {programs.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Belum ada program.</p>}
          {programs.map((p) => (
            <Card key={p.id}>
              <CardBody>
                <ActionForm action={updateProgram.bind(null, p.id)} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_100px]">
                    <Field label="Nama program" htmlFor={`name-${p.id}`}>
                      <Input id={`name-${p.id}`} name="name" defaultValue={p.name} required />
                    </Field>
                    <Field label="Urutan" htmlFor={`pos-${p.id}`}>
                      <Input id={`pos-${p.id}`} name="position" type="number" min={0} max={999} defaultValue={p.position} />
                    </Field>
                  </div>
                  <Field label="Deskripsi singkat" htmlFor={`desc-${p.id}`}>
                    <Textarea id={`desc-${p.id}`} name="description" rows={2} defaultValue={p.description ?? ""} />
                  </Field>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">{p._count.courses} kursus · /courses?program={p.slug}</span>
                    <SubmitButton size="sm" variant="secondary">Simpan</SubmitButton>
                  </div>
                </ActionForm>
                <ConfirmForm
                  action={deleteProgram.bind(null, p.id)}
                  confirmMessage={`Hapus program "${p.name}"? Kursus di dalamnya menjadi tanpa program.`}
                  className="mt-2 border-t border-slate-100 pt-2 text-right"
                >
                  <button type="submit" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600"><Trash2 className="size-3.5" /> Hapus program</button>
                </ConfirmForm>
              </CardBody>
            </Card>
          ))}
        </div>
        <Card className="self-start">
          <CardHeader title="Tambah Program" />
          <CardBody>
            <ActionForm action={createProgram} resetOnSuccess className="space-y-3">
              <Field label="Nama program" htmlFor="name">
                <Input id="name" name="name" required placeholder="mis. Persiapan OSN" />
              </Field>
              <Field label="Deskripsi singkat" htmlFor="description">
                <Textarea id="description" name="description" rows={3} />
              </Field>
              <Field label="Urutan tampil" htmlFor="position">
                <Input id="position" name="position" type="number" min={0} max={999} defaultValue={programs.length + 1} />
              </Field>
              <SubmitButton className="w-full">Tambah</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
