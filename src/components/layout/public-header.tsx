import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/current-user";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "./logo";

export async function PublicHeader() {
  const user = await getCurrentUser();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
          <Link href="/" className="hover:text-brand-700">Beranda</Link>
          <Link href="/#program" className="hover:text-brand-700">Program</Link>
          <Link href="/courses" className="hover:text-brand-700">Katalog Kursus</Link>
          <Link href="/#keunggulan" className="hover:text-brand-700">Keunggulan</Link>
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <ButtonLink href="/dashboard" size="sm">Buka Dasbor</ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm">Masuk</ButtonLink>
              <ButtonLink href="/register" size="sm">Daftar Gratis</ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
