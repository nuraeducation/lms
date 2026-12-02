import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/dates";
import { gradeLabel, roleLabel } from "@/lib/labels";
import { changePassword, updateProfile } from "@/actions/account";
import { ActionForm } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Profil Saya" };

export default async function ProfilePage() {
  const current = await requireUser();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } });

  return (
    <>
      <PageHeader title="Profil Saya" description="Kelola informasi akun dan keamanan Anda." />
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Card className="self-start">
          <CardBody className="flex flex-col items-center text-center">
            <Avatar name={user.name} className="size-20 text-xl" />
            <p className="mt-3 text-lg font-semibold text-slate-900">{user.name}</p>
            <p className="text-sm text-slate-500">{user.email}</p>
            <Badge tone="brand" className="mt-2">{roleLabel[user.role]}</Badge>
            {(user.gradeLevel || user.school) && (
              <p className="mt-2 text-sm text-slate-600">{[user.gradeLevel && gradeLabel[user.gradeLevel], user.school].filter(Boolean).join(" · ")}</p>
            )}
            <p className="mt-4 text-xs text-slate-400">Bergabung sejak {formatDate(user.createdAt)}</p>
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Informasi Profil" />
            <CardBody>
              <ActionForm action={updateProfile} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nama lengkap" htmlFor="name">
                    <Input id="name" name="name" defaultValue={user.name} required />
                  </Field>
                  <Field label="Nomor telepon" htmlFor="phone">
                    <Input id="phone" name="phone" defaultValue={user.phone ?? ""} placeholder="08xxxxxxxxxx" />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Jenjang" htmlFor="gradeLevel">
                    <Select id="gradeLevel" name="gradeLevel" defaultValue={user.gradeLevel ?? ""}>
                      <option value="">— Tidak diisi —</option>
                      {Object.entries(gradeLabel).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Asal sekolah" htmlFor="school">
                    <Input id="school" name="school" defaultValue={user.school ?? ""} maxLength={150} />
                  </Field>
                </div>
                <Field label="Email" htmlFor="email" hint="Email hanya dapat diubah oleh administrator.">
                  <Input id="email" value={user.email} disabled readOnly />
                </Field>
                <Field label="Bio singkat" htmlFor="bio">
                  <Textarea id="bio" name="bio" defaultValue={user.bio ?? ""} rows={4} placeholder="Ceritakan sedikit tentang diri Anda" />
                </Field>
                <div className="flex justify-end">
                  <SubmitButton pendingText="Menyimpan…">Simpan Profil</SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Ubah Kata Sandi" />
            <CardBody>
              <ActionForm action={changePassword} className="space-y-4" resetOnSuccess>
                <Field label="Kata sandi saat ini" htmlFor="currentPassword">
                  <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Kata sandi baru" htmlFor="newPassword" hint="Minimal 8 karakter.">
                    <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required minLength={8} />
                  </Field>
                  <Field label="Konfirmasi kata sandi baru" htmlFor="confirmPassword">
                    <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <SubmitButton pendingText="Menyimpan…">Ubah Kata Sandi</SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
