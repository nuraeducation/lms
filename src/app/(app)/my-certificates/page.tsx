import type { Metadata } from "next";
import Link from "next/link";
import { Award } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/dates";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sertifikat Saya" };

export default async function MyCertificatesPage() {
  const user = await requireUser();
  const certificates = await prisma.certificate.findMany({
    where: { userId: user.id },
    include: { course: { select: { title: true, instructor: { select: { name: true } } } } },
    orderBy: { issuedAt: "desc" },
  });

  return (
    <>
      <PageHeader title="Sertifikat Saya" description="Sertifikat diterbitkan otomatis setelah Anda menyelesaikan seluruh materi, kuis, dan tugas kursus." />
      {certificates.length === 0 ? (
        <EmptyState icon={<Award className="size-6" />} title="Belum ada sertifikat" description="Selesaikan kursus untuk mendapatkan sertifikat pertama Anda." action={<ButtonLink href="/my-courses">Lanjutkan Belajar</ButtonLink>} />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {certificates.map((c) => (
            <div key={c.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-3 bg-gradient-to-r from-brand-700 to-brand-900 px-5 py-6 text-white">
                <Award className="size-10 text-accent-300" />
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wider text-brand-200">Sertifikat Penyelesaian</p>
                  <p className="truncate font-semibold">{c.course.title}</p>
                </div>
              </div>
              <div className="space-y-1 p-5 text-sm">
                <p className="text-slate-500">Diterbitkan: <span className="font-medium text-slate-800">{formatDate(c.issuedAt)}</span></p>
                <p className="text-slate-500">Kode: <span className="font-mono font-medium text-slate-800">{c.code}</span></p>
                <Link href={`/certificate/${c.code}`} className="mt-3 inline-block font-semibold text-brand-700 hover:underline" target="_blank">
                  Lihat & cetak sertifikat →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
