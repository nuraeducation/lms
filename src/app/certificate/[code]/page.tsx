import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { LogoMark } from "@/components/layout/logo";
import { PrintButton } from "@/components/print-button";

async function getCertificate(code: string) {
  return prisma.certificate.findUnique({
    where: { code: code.toUpperCase() },
    include: {
      user: { select: { name: true } },
      course: { select: { title: true, slug: true, instructor: { select: { name: true } } } },
    },
  });
}

export async function generateMetadata({ params }: PageProps<"/certificate/[code]">): Promise<Metadata> {
  const { code } = await params;
  const cert = await getCertificate(code);
  return { title: cert ? `Sertifikat ${cert.user.name} — ${cert.course.title}` : "Sertifikat tidak ditemukan" };
}

export default async function CertificatePage({ params }: PageProps<"/certificate/[code]">) {
  const { code } = await params;
  const cert = await getCertificate(code);
  if (!cert) notFound();
  const verifyUrl = `${appConfig.url.replace(/\/$/, "")}/certificate/${cert.code}`;

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 print:bg-white print:p-0">
      <style>{`@page { size: A4 landscape; margin: 0; }`}</style>
      <div className="no-print mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          <BadgeCheck className="size-5" /> Sertifikat ini sah dan diterbitkan oleh {appConfig.name}.
        </div>
        <div className="flex gap-2">
          <Link href="/" className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-white">Beranda</Link>
          <PrintButton />
        </div>
      </div>

      <div className="mx-auto aspect-[297/210] w-full max-w-5xl bg-white shadow-xl print:max-w-none print:shadow-none">
        <div className="relative flex h-full flex-col items-center justify-between border-[14px] border-brand-800 p-[4%] text-center">
          <div className="pointer-events-none absolute inset-3 border-2 border-accent-400" />
          <div className="flex items-center gap-3">
            <LogoMark className="size-12" />
            <div className="text-left">
              <p className="text-xl font-bold text-brand-900">Nura</p>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brand-600">Education</p>
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-accent-600">Sertifikat Penyelesaian</p>
            <p className="mt-4 text-sm text-slate-500">Dengan bangga diberikan kepada</p>
            <p className="mt-2 font-serif text-4xl font-bold text-brand-900 sm:text-5xl">{cert.user.name}</p>
            <div className="mx-auto mt-3 h-0.5 w-64 bg-accent-400" />
            <p className="mt-5 text-sm text-slate-600">atas keberhasilannya menyelesaikan seluruh rangkaian bimbingan pada kursus</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{cert.course.title}</p>
          </div>
          <div className="grid w-full grid-cols-3 items-end gap-4 text-sm">
            <div className="text-left">
              <p className="text-slate-500">Tanggal terbit</p>
              <p className="font-semibold text-slate-900">{formatDate(cert.issuedAt)}</p>
            </div>
            <div>
              <p className="font-mono text-xs text-slate-500">No. {cert.code}</p>
              <p className="mt-1 break-all text-[10px] text-slate-400">Verifikasi: {verifyUrl}</p>
            </div>
            <div className="text-right">
              <div className="ml-auto mb-1 h-px w-48 bg-slate-300" />
              <p className="font-semibold text-slate-900">{cert.course.instructor.name}</p>
              <p className="text-slate-500">Pengajar</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
