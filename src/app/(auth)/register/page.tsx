import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appConfig } from "@/lib/config";
import { safeRedirectPath } from "@/lib/utils";
import { register } from "@/actions/auth";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { gradeLabel } from "@/lib/labels";
import { SubmitButton } from "@/components/ui/submit-button";
import { Alert } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Daftar Akun" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const next = safeRedirectPath(sp.next);
  if (await getCurrentUser()) redirect(next);

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Buat akun baru</h1>
      <p className="mt-1 text-sm text-slate-500">Daftar gratis dan mulai belajar di {appConfig.name}.</p>
      {!appConfig.allowRegistration ? (
        <Alert tone="warning" className="mt-8">
          Pendaftaran mandiri sedang ditutup. Silakan hubungi administrator untuk dibuatkan akun.
        </Alert>
      ) : (
        <ActionForm action={register} className="mt-8 space-y-5">
          <input type="hidden" name="next" value={next} />
          <Field label="Nama lengkap" htmlFor="name">
            <Input id="name" name="name" autoComplete="name" required minLength={2} />
          </Field>
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required placeholder="nama@email.com" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Jenjang" htmlFor="gradeLevel">
              <Select id="gradeLevel" name="gradeLevel" defaultValue="">
                <option value="">— Pilih —</option>
                {Object.entries(gradeLabel).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="Asal sekolah" htmlFor="school">
              <Input id="school" name="school" maxLength={150} placeholder="mis. SMAN 1 Bandung" />
            </Field>
          </div>
          <Field label="Kata sandi" htmlFor="password" hint="Minimal 8 karakter.">
            <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
          </Field>
          <Field label="Konfirmasi kata sandi" htmlFor="confirmPassword">
            <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} />
          </Field>
          <SubmitButton className="w-full" size="lg" pendingText="Mendaftarkan…">Daftar</SubmitButton>
        </ActionForm>
      )}
      <p className="mt-6 text-center text-sm text-slate-600">
        Sudah punya akun?{" "}
        <Link href="/login" className="font-semibold text-brand-700 hover:underline">Masuk</Link>
      </p>
    </>
  );
}
