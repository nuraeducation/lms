import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { LogoMark } from "@/components/layout/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <LogoMark className="size-14" />
      <p className="mt-6 text-sm font-semibold uppercase tracking-wider text-brand-700">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-md text-slate-500">Halaman yang Anda cari tidak ada, telah dipindahkan, atau Anda tidak memiliki akses.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className={buttonClass("outline")}>Beranda</Link>
        <Link href="/dashboard" className={buttonClass("primary")}>Ke Dasbor</Link>
      </div>
    </div>
  );
}
