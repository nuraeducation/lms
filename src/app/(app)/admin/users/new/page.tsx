import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/current-user";
import { roleLabel } from "@/lib/labels";
import { createUser } from "@/actions/admin";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Tambah Pengguna" };

export default async function NewUserPage() {
  await requireRole("ADMIN");
  return (
    <>
      <PageHeader title="Tambah Pengguna" description="Buat akun untuk peserta, pengajar, atau administrator." />
      <Card className="max-w-2xl">
        <CardBody>
          <ActionForm action={createUser} className="space-y-4">
            <Field label="Nama lengkap" htmlFor="name">
              <Input id="name" name="name" required />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" name="email" type="email" required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kata sandi awal" htmlFor="password" hint="Minimal 8 karakter. Minta pengguna menggantinya setelah masuk.">
                <Input id="password" name="password" type="text" required minLength={8} autoComplete="off" />
              </Field>
              <Field label="Peran" htmlFor="role">
                <Select id="role" name="role" defaultValue="STUDENT">
                  {Object.entries(roleLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <ButtonLink href="/admin/users" variant="ghost">Batal</ButtonLink>
              <SubmitButton pendingText="Menyimpan…">Buat Akun</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
