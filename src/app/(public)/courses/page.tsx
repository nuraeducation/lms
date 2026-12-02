import type { Metadata } from "next";
import { Search } from "lucide-react";
import { prisma } from "@/lib/db";
import { courseCardSelect, lessonCounts } from "@/lib/queries";
import { levelLabel } from "@/lib/labels";
import { CourseCard } from "@/components/course/course-card";
import { Input, Select } from "@/components/ui/form";
import { Button, ButtonLink } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Katalog Kursus" };

export default async function CatalogPage({ searchParams }: PageProps<"/courses">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const category = typeof sp.kategori === "string" ? sp.kategori : "";
  const level = typeof sp.level === "string" && sp.level in levelLabel ? (sp.level as keyof typeof levelLabel) : undefined;

  const where: Prisma.CourseWhereInput = {
    status: "PUBLISHED",
    ...(q && {
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } },
      ],
    }),
    ...(category && { category: { slug: category } }),
    ...(level && { level }),
  };

  const [courses, categories] = await Promise.all([
    prisma.course.findMany({ where, orderBy: { publishedAt: "desc" }, select: courseCardSelect, take: 60 }),
    prisma.category.findMany({ orderBy: { name: "asc" } }),
  ]);
  const counts = await lessonCounts(courses.map((c) => c.id));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Katalog Kursus</h1>
        <p className="mt-1 text-slate-500">Temukan kursus yang sesuai dengan minat dan kebutuhan Anda.</p>
      </div>

      <form className="mb-8 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_200px_180px_auto]" role="search">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={q} placeholder="Cari judul atau topik kursus…" className="pl-9" aria-label="Cari kursus" />
        </div>
        <Select name="kategori" defaultValue={category} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </Select>
        <Select name="level" defaultValue={level ?? ""} aria-label="Level">
          <option value="">Semua level</option>
          {Object.entries(levelLabel).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button type="submit">Terapkan</Button>
          {(q || category || level) && <ButtonLink href="/courses" variant="ghost">Reset</ButtonLink>}
        </div>
      </form>

      {courses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-12 text-center text-slate-500">
          Tidak ada kursus yang cocok dengan pencarian Anda.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate-500">{courses.length} kursus ditemukan</p>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <CourseCard key={c.id} course={{ ...c, lessonCount: counts.get(c.id) ?? 0, studentCount: c._count.enrollments }} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
