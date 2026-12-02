import Link from "next/link";
import { ArrowDown, ArrowUp, CircleHelp, ClipboardList, Pencil, PlayCircle, Plus, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { mergeModuleItems } from "@/lib/curriculum";
import { createModule, deleteModule, moveModule, moveModuleItem, addModuleItem, updateModule } from "@/actions/curriculum";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/misc";

const kindMeta = {
  lesson: { label: "Materi", icon: PlayCircle, color: "text-brand-600", path: "lessons" },
  quiz: { label: "Kuis", icon: CircleHelp, color: "text-violet-600", path: "quizzes" },
  assignment: { label: "Tugas", icon: ClipboardList, color: "text-amber-600", path: "assignments" },
} as const;

function IconButton({ children, title, disabled }: { children: React.ReactNode; title: string; disabled?: boolean }) {
  return (
    <button
      type="submit"
      title={title}
      aria-label={title}
      disabled={disabled}
      className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

export default async function CurriculumPage({ params, searchParams }: PageProps<"/teach/courses/[courseId]/curriculum">) {
  const { courseId } = await params;
  const sp = await searchParams;
  const { course } = await requireCourseManager(courseId);
  const modules = await prisma.module.findMany({
    where: { courseId: course.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      lessons: { select: { id: true, title: true, position: true, videoUrl: true, isPreview: true } },
      quizzes: { select: { id: true, title: true, position: true, isPublished: true, _count: { select: { questions: true } } } },
      assignments: { select: { id: true, title: true, position: true, isPublished: true, _count: { select: { submissions: true } } } },
    },
  });

  return (
    <div className="space-y-6">
      {sp.created && (
        <Alert tone="success">
          Kursus berhasil dibuat! Susun kurikulum di bawah ini, lalu klik <strong>Terbitkan</strong> saat siap.
        </Alert>
      )}

      {modules.length === 0 && (
        <EmptyState title="Belum ada modul" description="Tambahkan modul pertama untuk mulai menyusun kurikulum." />
      )}

      {modules.map((m, mi) => {
        const items = mergeModuleItems(m);
        return (
          <section key={m.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Modul {mi + 1}</span>
              <ActionForm action={updateModule.bind(null, m.id)} className="flex min-w-60 flex-1 items-center gap-2">
                <Input name="title" defaultValue={m.title} aria-label="Judul modul" className="h-9 bg-white font-semibold" required />
                <SubmitButton variant="ghost" size="sm">Simpan</SubmitButton>
              </ActionForm>
              <div className="flex items-center">
                <form action={moveModule.bind(null, m.id, "up")}>
                  <IconButton title="Naikkan modul" disabled={mi === 0}><ArrowUp className="size-4" /></IconButton>
                </form>
                <form action={moveModule.bind(null, m.id, "down")}>
                  <IconButton title="Turunkan modul" disabled={mi === modules.length - 1}><ArrowDown className="size-4" /></IconButton>
                </form>
                <ConfirmForm action={deleteModule.bind(null, m.id)} confirmMessage={`Hapus modul "${m.title}" beserta seluruh isinya?`}>
                  <IconButton title="Hapus modul"><Trash2 className="size-4" /></IconButton>
                </ConfirmForm>
              </div>
            </div>

            <ul className="divide-y divide-slate-100">
              {items.length === 0 && <li className="px-4 py-4 text-sm text-slate-400">Modul ini masih kosong.</li>}
              {items.map((item, ii) => {
                const meta = kindMeta[item.kind];
                const Icon = meta.icon;
                return (
                  <li key={item.kind + item.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Icon className={`size-4 shrink-0 ${meta.color}`} />
                    <Link href={`/teach/courses/${course.id}/${meta.path}/${item.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 hover:text-brand-700">
                      {item.title}
                    </Link>
                    <span className="hidden gap-1.5 sm:flex">
                      <Badge>{meta.label}</Badge>
                      {item.kind === "lesson" && item.data.videoUrl && <Badge tone="blue">Video</Badge>}
                      {item.kind === "lesson" && item.data.isPreview && <Badge tone="green">Pratinjau</Badge>}
                      {item.kind === "quiz" && <Badge tone="purple">{item.data._count.questions} soal</Badge>}
                      {item.kind === "assignment" && <Badge tone="amber">{item.data._count.submissions} terkumpul</Badge>}
                      {item.kind !== "lesson" && !item.data.isPublished && <Badge tone="red">Belum terbit</Badge>}
                    </span>
                    <div className="flex items-center">
                      <form action={moveModuleItem.bind(null, item.kind, item.id, "up")}>
                        <IconButton title="Naikkan" disabled={ii === 0}><ArrowUp className="size-4" /></IconButton>
                      </form>
                      <form action={moveModuleItem.bind(null, item.kind, item.id, "down")}>
                        <IconButton title="Turunkan" disabled={ii === items.length - 1}><ArrowDown className="size-4" /></IconButton>
                      </form>
                      <Link
                        href={`/teach/courses/${course.id}/${meta.path}/${item.id}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Ubah"
                        aria-label="Ubah"
                      >
                        <Pencil className="size-4" />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>

            <ActionForm action={addModuleItem.bind(null, m.id)} className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3">
              <Select name="kind" aria-label="Jenis item" className="h-9 w-32">
                <option value="lesson">Materi</option>
                <option value="quiz">Kuis</option>
                <option value="assignment">Tugas</option>
              </Select>
              <Input name="title" placeholder="Judul item baru…" aria-label="Judul item baru" className="h-9 min-w-48 flex-1" required />
              <SubmitButton size="sm" variant="secondary"><Plus className="size-4" /> Tambah</SubmitButton>
            </ActionForm>
          </section>
        );
      })}

      <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-4">
        <ActionForm action={createModule.bind(null, course.id)} resetOnSuccess className="flex flex-wrap items-center gap-2">
          <Input name="title" placeholder={`Judul modul ${modules.length + 1}…`} aria-label="Judul modul baru" className="min-w-60 flex-1" required />
          <SubmitButton><Plus className="size-4" /> Tambah Modul</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
