import type { Metadata } from "next";
import { Search } from "lucide-react";
import { prisma } from "@/lib/db";
import { courseCardSelect, getTaxonomy, lessonCounts } from "@/lib/queries";
import { gradeLabel, isGradeKey } from "@/lib/labels";
import { CourseCard } from "@/components/course/course-card";
import { Input, Select } from "@/components/ui/form";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Katalog Kursus" };

export default async function CatalogPage({ searchParams }: PageProps<"/courses">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const program = typeof sp.program === "string" ? sp.program : "";
  const subject = typeof sp.mapel === "string" ? sp.mapel : "";
  const grade = isGradeKey(sp.kelas) ? sp.kelas : undefined;

  const conditions: Prisma.CourseWhereInput[] = [{ status: "PUBLISHED" }];
  if (q) {
    conditions.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } },
        { subject: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (program) conditions.push({ program: { slug: program } });
  if (subject) conditions.push({ subject: { slug: subject } });
  // Kursus tanpa jenjang berlaku untuk semua jenjang.
  if (grade) conditions.push({ OR: [{ gradeLevel: grade }, { gradeLevel: null }] });
  const where: Prisma.CourseWhereInput = { AND: conditions };

  const [courses, { programs, subjects }] = await Promise.all([
    prisma.course.findMany({ where, orderBy: { publishedAt: "desc" }, select: courseCardSelect, take: 60 }),
    getTaxonomy(),
  ]);
  const counts = await lessonCounts(courses.map((c) => c.id));
  const activeProgram = programs.find((p) => p.slug === program);
  const filtered = !!(q || program || subject || grade);
  const programHref = (slug: string) => {
    const params = new URLSearchParams({ ...(q && { q }), ...(subject && { mapel: subject }), ...(grade && { kelas: grade }) });
    if (slug) params.set("program", slug);
    const qs = params.toString();
    return `/courses${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">{activeProgram ? activeProgram.name : "Katalog Kursus"}</h1>
        <p className="mt-1 text-slate-500">
          {activeProgram?.description ?? "Temukan kelas sesuai program, jenjang, dan mata pelajaran Anda."}
        </p>
      </div>

      {programs.length > 0 && (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label="Program">
          {[{ slug: "", name: "Semua program" }, ...programs].map((p) => (
            <a
              key={p.slug || "all"}
              href={programHref(p.slug)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                program === p.slug ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white text-slate-600 hover:border-brand-400 hover:text-brand-700",
              )}
            >
              {p.name}
            </a>
          ))}
        </nav>
      )}

      <form className="mb-8 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_180px_220px_auto]" role="search">
        {program && <input type="hidden" name="program" value={program} />}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={q} placeholder="Cari materi, mis. logaritma, TIU, gerak lurus…" className="pl-9" aria-label="Cari kursus" />
        </div>
        <Select name="kelas" defaultValue={grade ?? ""} aria-label="Jenjang">
          <option value="">Semua jenjang</option>
          {Object.entries(gradeLabel).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
        <Select name="mapel" defaultValue={subject} aria-label="Mata pelajaran">
          <option value="">Semua mata pelajaran</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.slug}>{s.name}</option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button type="submit">Terapkan</Button>
          {filtered && <ButtonLink href="/courses" variant="ghost">Reset</ButtonLink>}
        </div>
      </form>

      {courses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-12 text-center text-slate-500">
          Belum ada kursus yang cocok dengan pilihan Anda.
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
