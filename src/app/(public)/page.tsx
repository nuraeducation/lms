import { ArrowRight, Award, BookOpenCheck, ChartLine, ClipboardCheck, MessagesSquare, MonitorPlay } from "lucide-react";
import { prisma } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { courseCardSelect, lessonCounts } from "@/lib/queries";
import { ButtonLink } from "@/components/ui/button";
import { CourseCard } from "@/components/course/course-card";

const features = [
  { icon: MonitorPlay, title: "Materi Multimedia", text: "Video, bacaan, dan lampiran dokumen tersusun rapi per modul." },
  { icon: ClipboardCheck, title: "Kuis Otomatis", text: "Evaluasi pemahaman dengan kuis yang dinilai otomatis dan batas waktu." },
  { icon: BookOpenCheck, title: "Tugas & Penilaian", text: "Kumpulkan tugas secara daring dan terima nilai serta umpan balik pengajar." },
  { icon: ChartLine, title: "Pantau Progres", text: "Lihat kemajuan belajar dan rekap nilai Anda kapan saja." },
  { icon: MessagesSquare, title: "Forum Diskusi", text: "Tanya jawab dan berdiskusi bersama pengajar dan sesama peserta." },
  { icon: Award, title: "Sertifikat Digital", text: "Dapatkan sertifikat yang dapat diverifikasi setelah menyelesaikan kursus." },
];

export default async function HomePage() {
  const [courses, stats] = await Promise.all([
    prisma.course.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 6,
      select: courseCardSelect,
    }),
    Promise.all([
      prisma.course.count({ where: { status: "PUBLISHED" } }),
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({ where: { role: "INSTRUCTOR" } }),
      prisma.certificate.count(),
    ]),
  ]);
  const counts = await lessonCounts(courses.map((c) => c.id));
  const [courseCount, studentCount, instructorCount, certCount] = stats;

  return (
    <>
      <section className="relative overflow-hidden bg-brand-950">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(251,180,36,0.25),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(35,168,141,0.35),transparent_45%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-28">
          <div>
            <span className="inline-flex items-center rounded-full border border-accent-300/40 bg-accent-400/10 px-3 py-1 text-xs font-medium text-accent-200">
              Platform Pembelajaran Daring
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
              Belajar terarah bersama <span className="text-accent-300">{appConfig.name}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-brand-100/85">
              Akses materi berkualitas, kerjakan kuis dan tugas, pantau perkembangan, dan raih sertifikat — semua dalam satu tempat.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/courses" variant="accent" size="lg">
                Jelajahi Kursus <ArrowRight className="size-4" />
              </ButtonLink>
              {appConfig.allowRegistration && (
                <ButtonLink href="/register" size="lg" className="bg-white/10 hover:bg-white/20">
                  Daftar Gratis
                </ButtonLink>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: "Kursus aktif", value: courseCount },
              { label: "Peserta belajar", value: studentCount },
              { label: "Pengajar", value: instructorCount },
              { label: "Sertifikat terbit", value: certCount },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur">
                <p className="text-4xl font-bold text-white">{s.value.toLocaleString("id-ID")}</p>
                <p className="mt-1 text-sm text-brand-200">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Kursus Terbaru</h2>
            <p className="mt-1 text-slate-500">Mulai perjalanan belajar Anda dari kursus pilihan berikut.</p>
          </div>
          <ButtonLink href="/courses" variant="outline">Lihat semua kursus</ButtonLink>
        </div>
        {courses.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
            Belum ada kursus yang diterbitkan.
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <CourseCard key={c.id} course={{ ...c, lessonCount: counts.get(c.id) ?? 0, studentCount: c._count.enrollments }} />
            ))}
          </div>
        )}
      </section>

      <section id="tentang" className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Semua yang Anda butuhkan untuk belajar</h2>
            <p className="mt-3 text-slate-500">
              {appConfig.name} menghadirkan pengalaman belajar yang lengkap bagi peserta, pengajar, dan pengelola lembaga.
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

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-6 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-900 px-8 py-12 text-center md:flex-row md:text-left">
          <div>
            <h2 className="text-2xl font-bold text-white">Siap mulai belajar?</h2>
            <p className="mt-2 text-brand-100">Buat akun gratis dan daftar ke kursus pertama Anda hari ini.</p>
          </div>
          <ButtonLink href={appConfig.allowRegistration ? "/register" : "/login"} variant="accent" size="lg">
            {appConfig.allowRegistration ? "Buat Akun Sekarang" : "Masuk"}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
