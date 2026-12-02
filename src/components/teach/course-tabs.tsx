"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function CourseTabs({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const base = `/teach/courses/${courseId}`;
  const tabs = [
    { href: `${base}/curriculum`, label: "Kurikulum", match: [`${base}/curriculum`, `${base}/lessons`, `${base}/quizzes`, `${base}/assignments`] },
    { href: `${base}/students`, label: "Peserta", match: [`${base}/students`] },
    { href: `${base}/gradebook`, label: "Buku Nilai", match: [`${base}/gradebook`] },
    { href: `${base}/announcements`, label: "Pengumuman", match: [`${base}/announcements`] },
    { href: base, label: "Pengaturan", match: [] as string[], exact: true },
  ];
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Menu kursus">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : t.match.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors",
              active ? "border-brand-600 text-brand-800" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
