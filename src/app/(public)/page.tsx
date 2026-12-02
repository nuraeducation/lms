import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  ChartLine,
  ClipboardCheck,
  GraduationCap,
  Landmark,
  MessagesSquare,
  Target,
  Trophy,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { courseCardSelect, getTaxonomy, lessonCounts } from "@/lib/queries";
import { ButtonLink } from "@/components/ui/button";
import { CourseCard } from "@/components/course/course-card";

const programIcons = [GraduationCap, Target, Landmark];
const programTones = [
  "from-brand-600 to-brand-800",
  "from-sky-600 to-indigo-700",
  "from-amber-500 to-orange-600",
];

const features = [
  { icon: BookOpenCheck, title: "Materi Terstruktur per Bab", text: "Ringkasan materi, video, dan modul unduhan yang disusun per bab sesuai kurikulum." },
  { icon: ClipboardCheck, title: "Latihan Soal & Kuis Otomatis", text: "Latihan setiap bab dengan penilaian otomatis, batas waktu, dan pembahasan." },
  { icon: Trophy, title: "Tryout UTBK & SKD", text: "Simulasi ujian dengan skor per subtes, batas nilai minimum (passing grade), dan peringkat peserta." },
  { icon: ChartLine, title: "Pantau Progres & Nilai", text: "Siswa dan tutor dapat memantau perkembangan belajar dan rekap nilai kapan saja." },
  { icon: MessagesSquare, title: "Tanya Tutor", text: "Forum diskusi per kelas untuk bertanya langsung kepada tutor dan teman belajar." },
  { icon: Award, title: "Sertifikat Digital", text: "Sertifikat penyelesaian yang dapat dicetak dan diverifikasi keasliannya." },
];

export default async function HomePage() {
  const [courses, { programs, subjects }, programCounts, stats] = await Promise.all([
    prisma.course.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 6,
      select: courseCardSelect,
    }),
    getTaxonomy(),
    prisma.course.groupBy({ by: ["programId"], where: { status: "PUBLISHED" }, _count: true }),
    Promise.all([
      prisma.course.count({ where: { status: "PUBLISHED" } }),
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({ where: { role: "INSTRUCTOR" } }),
      prisma.quizAttempt.count({ where: { submittedAt: { not: null } } }),
    ]),
  ]);
  const counts = await lessonCounts(courses.map((c) => c.id));
  const [courseCount, studentCount, instructorCount, attemptCount] = stats;
  const countFor = (programId: string) => programCounts.find((p) => p.programId === programId)?._count ?? 0;

  return (
    <>
      <section className="relative overflow-hidden bg-brand-950">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(251,180,36,0.25),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(35,168,141,0.35),transparent_45%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-28">
          <div>
            <span className="inline-flex items-center rounded-full border border-accent-300/40 bg-accent-400/10 px-3 py-1 text-xs font-medium text-accent-200">
              Bimbingan Belajar SMA · UTBK · Kedinasan
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
              Raih nilai terbaik &amp; kampus impian bersama <span className="text-accent-300">{appConfig.name}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-brand-100/85">
              Bimbingan Kelas X, XI, dan XII untuk Matematika, Fisika, Kimia, Biologi, Bahasa Inggris, dan Bahasa Indonesia, serta
              persiapan UTBK-SNBT dan Sekolah Kedinasan — lengkap dengan materi, latihan soal, dan tryout online.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/#program" variant="accent" size="lg">
                Lihat Program <ArrowRight className="size-4" />
              </ButtonLink>
              {appConfig.allowRegistration && (
                <ButtonLink href="/register" size="lg" className="bg-white/10 hover:bg-white/20">
                  Daftar Akun Siswa
                </ButtonLink>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: "Kelas aktif", value: courseCount },
              { label: "Siswa belajar", value: studentCount },
              { label: "Tutor", value: instructorCount },
              { label: "Latihan & tryout dikerjakan", value: attemptCount },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur">
                <p className="text-4xl font-bold text-white">{s.value.toLocaleString("id-ID")}</p>
                <p className="mt-1 text-sm text-brand-200">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {programs.length > 0 && (
        <section id="program" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Program Bimbingan</h2>
            <p className="mt-2 text-slate-500">Pilih program sesuai tujuan belajar Anda.</p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {programs.map((p, i) => {
              const Icon = programIcons[i % programIcons.length];
              return (
                <Link
                  key={p.id}
                  href={`/courses?program=${p.slug}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className={`bg-gradient-to-br ${programTones[i % programTones.length]} p-6 text-white`}>
                    <Icon className="size-9" />
                    <h3 className="mt-4 text-xl font-bold">{p.name}</h3>
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <p className="flex-1 text-sm leading-relaxed text-slate-600">{p.description}</p>
                    <p className="mt-5 flex items-center justify-between text-sm font-semibold text-brand-700">
                      {countFor(p.id)} kelas tersedia
                      <span className="flex items-center gap-1 group-hover:gap-2">Lihat kelas <ArrowRight className="size-4" /></span>
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
          {subjects.length > 0 && (
            <div className="mt-10 text-center">
              <p className="mb-3 text-sm font-medium text-slate-500">Cari berdasarkan mata pelajaran / subtes</p>
              <div className="flex flex-wrap justify-center gap-2">
                {subjects.map((s) => (
                  <Link
                    key={s.id}
                    href={`/courses?mapel=${s.slug}`}
                    className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm text-slate-600 hover:border-brand-400 hover:text-brand-700"
                  >
                    {s.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Kelas Terbaru</h2>
              <p className="mt-1 text-slate-500">Mulai belajar dari kelas pilihan berikut.</p>
            </div>
            <ButtonLink href="/courses" variant="outline">Lihat semua kelas</ButtonLink>
          </div>
          {courses.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
              Belum ada kelas yang diterbitkan.
            </p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((c) => (
                <CourseCard key={c.id} course={{ ...c, lessonCount: counts.get(c.id) ?? 0, studentCount: c._count.enrollments }} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section id="keunggulan" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Kenapa belajar di {appConfig.name}?</h2>
            <p className="mt-3 text-slate-500">
              Belajar di kelas dan lanjutkan di rumah — semua materi, latihan, dan tryout tersedia online kapan saja.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <span className="inline-flex rounded-lg bg-brand-50 p-2.5 text-brand-700">
                  <f.icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-1 text-sm text-slate-500">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-6 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-900 px-8 py-12 text-center md:flex-row md:text-left">
          <div>
            <h2 className="text-2xl font-bold text-white">Siap belajar bersama kami?</h2>
            <p className="mt-2 text-brand-100">Buat akun siswa, lalu masukkan kode kelas dari tutor untuk mulai belajar.</p>
          </div>
          <ButtonLink href={appConfig.allowRegistration ? "/register" : "/login"} variant="accent" size="lg">
            {appConfig.allowRegistration ? "Daftar Sekarang" : "Masuk"}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
