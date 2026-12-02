import Link from "next/link";
import { appConfig } from "@/lib/config";
import { Logo } from "./logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-brand-900 bg-brand-950 text-brand-100">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm text-brand-200/80">{appConfig.tagline}</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Jelajahi</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/courses" className="hover:text-white">Katalog Kursus</Link></li>
            <li><Link href="/register" className="hover:text-white">Daftar Akun</Link></li>
            <li><Link href="/login" className="hover:text-white">Masuk</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Verifikasi Sertifikat</p>
          <p className="mt-3 text-sm text-brand-200/80">
            Setiap sertifikat memiliki kode unik yang dapat diverifikasi melalui tautan pada sertifikat.
          </p>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-brand-300">
        © {new Date().getFullYear()} {appConfig.name}. Seluruh hak cipta dilindungi.
      </div>
    </footer>
  );
}
