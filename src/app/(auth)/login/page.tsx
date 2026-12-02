import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appConfig } from "@/lib/config";
import { safeRedirectPath } from "@/lib/utils";
import { login } from "@/actions/auth";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeRedirectPath(sp.next);
  if (await getCurrentUser()) redirect(next);

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Masuk ke akun Anda</h1>
      <p className="mt-1 text-sm text-slate-500">Selamat datang kembali! Silakan masuk untuk melanjutkan belajar.</p>
      <ActionForm action={login} className="mt-8 space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="nama@email.com" />
        </Field>
        <Field label="Kata sandi" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Memproses…">Masuk</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate-500">
        Lupa kata sandi? Hubungi administrator {appConfig.name} untuk mengatur ulang.
      </p>
      {appConfig.allowRegistration && (
        <p className="mt-3 text-center text-sm text-slate-600">
          Belum punya akun?{" "}
          <Link href={`/register${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-brand-700 hover:underline">
            Daftar sekarang
          </Link>
        </p>
      )}
    </>
  );
}
