import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, CircleHelp, ClipboardList, Clock, KeyRound, PlayCircle, Users } from "lucide-react";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canManageCourse } from "@/lib/permissions";
import { mergeModuleItems } from "@/lib/curriculum";
import { gradeLabel } from "@/lib/labels";
import { enrollCourse } from "@/actions/enrollment";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Markdown } from "@/components/markdown";
import { Avatar } from "@/components/ui/misc";
import { CourseThumbnail } from "@/components/course/course-thumbnail";
import { FieldError } from "@/components/ui/form-context";

async function getCourse(slug: string) {
  return prisma.course.findUnique({
    where: { slug },
    include: {
      instructor: { select: { id: true, name: true, bio: true } },
      program: true,
      subject: true,
      _count: { select: { enrollments: true } },
      modules: {
        orderBy: { position: "asc" },
        include: {
          lessons: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, durationMinutes: true, isPreview: true, videoUrl: true } },
          quizzes: { where: { isPublished: true }, select: { id: true, title: true, position: true } },
          assignments: { where: { isPublished: true }, select: { id: true, title: true, position: true } },
        },
      },
    },
  });
}

export async function generateMetadata({ params }: PageProps<"/courses/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const course = await prisma.course.findUnique({ where: { slug }, select: { title: true, summary: true } });
  return course ? { title: course.title, description: course.summary } : { title: "Kursus tidak ditemukan" };
}

export default async function CourseDetailPage({ params }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const [course, user] = await Promise.all([getCourse(slug), getCurrentUser()]);
  if (!course) notFound();
  const isManager = !!user && canManageCourse(user, course);
  if (course.status !== "PUBLISHED" && !isManager) notFound();

  const enrollment = user
    ? await prisma.enrollment.findUnique({ where: { userId_courseId: { userId: user.id, courseId: course.id } } })
    : null;

  const lessonCount = course.modules.reduce((s, m) => s + m.lessons.length, 0);
  const quizCount = course.modules.reduce((s, m) => s + m.quizzes.length, 0);
  const assignmentCount = course.modules.reduce((s, m) => s + m.assignments.length, 0);
  const totalMinutes = course.modules.reduce((s, m) => s + m.lessons.reduce((a, l) => a + (l.durationMinutes ?? 0), 0), 0);

  return (
    <div>
      <section className="bg-brand-950">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_380px] lg:px-8">
          <div>
            <div className="flex flex-wrap gap-2">
              {course.program && <Badge tone="accent">{course.program.name}</Badge>}
              {course.gradeLevel && <Badge tone="brand">{gradeLabel[course.gradeLevel]}</Badge>}
              {course.subject && <Badge tone="brand">{course.subject.name}</Badge>}
              {course.status !== "PUBLISHED" && <Badge tone="red">Belum terbit (pratinjau pengajar)</Badge>}
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">{course.title}</h1>
            <p className="mt-4 text-lg text-brand-100/85">{course.summary}</p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-200">
              <span className="flex items-center gap-1.5"><BookOpen className="size-4" /> {lessonCount} materi</span>
              {quizCount > 0 && <span className="flex items-center gap-1.5"><CircleHelp className="size-4" /> {quizCount} kuis</span>}
              {assignmentCount > 0 && <span className="flex items-center gap-1.5"><ClipboardList className="size-4" /> {assignmentCount} tugas</span>}
              {totalMinutes > 0 && <span className="flex items-center gap-1.5"><Clock className="size-4" /> ± {Math.ceil(totalMinutes / 60)} jam</span>}
              <span className="flex items-center gap-1.5"><Users className="size-4" /> {course._count.enrollments} peserta</span>
            </div>
            <div className="mt-6 flex items-center gap-3">
              <Avatar name={course.instructor.name} />
              <div>
                <p className="text-xs text-brand-300">Pengajar</p>
                <p className="text-sm font-semibold text-white">{course.instructor.name}</p>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl bg-white shadow-xl lg:row-span-2 lg:self-start">
            <CourseThumbnail title={course.title} url={course.thumbnailUrl} />
            <div className="p-6">
              {enrollment || isManager ? (
                <>
                  <p className="mb-4 text-sm text-slate-600">
                    {enrollment ? "Anda sudah terdaftar di kursus ini." : "Anda adalah pengelola kursus ini."}
                  </p>
                  <ButtonLink href={`/learn/${course.slug}`} className="w-full" size="lg">
                    {enrollment ? "Lanjutkan Belajar" : "Buka Ruang Belajar"}
                  </ButtonLink>
                </>
              ) : course.status !== "PUBLISHED" ? (
                <p className="text-sm text-slate-600">Kursus ini belum dibuka untuk pendaftaran.</p>
              ) : user ? (
                <ActionForm action={enrollCourse.bind(null, course.id)} className="space-y-3">
                  {course.enrollmentKey && (
                    <div>
                      <label htmlFor="enrollmentKey" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
                        <KeyRound className="size-4" /> Kode pendaftaran
                      </label>
                      <Input id="enrollmentKey" name="enrollmentKey" required placeholder="Masukkan kode dari pengajar" />
                      <FieldError name="enrollmentKey" />
                    </div>
                  )}
                  <SubmitButton size="lg" className="w-full" pendingText="Mendaftarkan…">
                    Daftar Kursus
                  </SubmitButton>
                  <p className="text-center text-xs text-slate-500">Gratis · Akses kapan saja</p>
                </ActionForm>
              ) : (
                <>
                  <ButtonLink href={`/login?next=/courses/${course.slug}`} size="lg" className="w-full">
                    Masuk untuk Mendaftar
                  </ButtonLink>
                  <p className="mt-3 text-center text-xs text-slate-500">Belum punya akun? <a href="/register" className="font-medium text-brand-700">Daftar gratis</a></p>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_380px] lg:px-8">
        <div className="space-y-10">
          {course.description && (
            <section>
              <h2 className="mb-4 text-xl font-bold text-slate-900">Tentang Kursus</h2>
              <Markdown>{course.description}</Markdown>
            </section>
          )}

          <section>
            <h2 className="mb-4 text-xl font-bold text-slate-900">Kurikulum</h2>
            {course.modules.length === 0 ? (
              <p className="text-sm text-slate-500">Kurikulum sedang disusun.</p>
            ) : (
              <div className="space-y-3">
                {course.modules.map((m, i) => {
                  const items = mergeModuleItems(m);
                  return (
                    <details key={m.id} open={i === 0} className="group overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <summary className="flex cursor-pointer items-center justify-between gap-3 bg-slate-50 px-5 py-4 font-medium text-slate-900">
                        <span>
                          <span className="mr-2 text-sm text-slate-400">Modul {i + 1}</span>
                          {m.title}
                        </span>
                        <span className="text-xs text-slate-500">{items.length} item</span>
                      </summary>
                      <ul className="divide-y divide-slate-100">
                        {items.map((item) => (
                          <li key={item.id} className="flex items-center gap-3 px-5 py-3 text-sm text-slate-700">
                            {item.kind === "lesson" ? (
                              <PlayCircle className="size-4 text-brand-600" />
                            ) : item.kind === "quiz" ? (
                              <CircleHelp className="size-4 text-violet-600" />
                            ) : (
                              <ClipboardList className="size-4 text-amber-600" />
                            )}
                            <span className="flex-1">{item.title}</span>
                            {item.kind === "lesson" && item.data.isPreview && (
                              <Link href={`/courses/${course.slug}/preview/${item.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">
                                Pratinjau gratis
                              </Link>
                            )}
                            {item.kind === "lesson" && item.data.durationMinutes && (
                              <span className="text-xs text-slate-400">{item.data.durationMinutes} mnt</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Tentang Pengajar</h2>
            <div className="mt-4 flex items-center gap-3">
              <Avatar name={course.instructor.name} className="size-12 text-sm" />
              <p className="font-semibold text-slate-900">{course.instructor.name}</p>
            </div>
            {course.instructor.bio && <p className="mt-4 whitespace-pre-line text-sm text-slate-600">{course.instructor.bio}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
