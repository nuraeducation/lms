import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, CheckCircle2, EyeOff, Send, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireCourseManager } from "@/lib/permissions";
import { questionTypeLabel } from "@/lib/labels";
import { formatSectionMinimums, questionMaxPoints } from "@/lib/quiz-grading";
import { formatDateTime } from "@/lib/dates";
import { deleteQuestion, moveQuestion, saveQuestion, setQuizPublished, updateQuiz } from "@/actions/curriculum";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Table, Td, Th } from "@/components/ui/misc";
import { ItemHeader } from "@/components/teach/item-header";
import { QuestionEditor } from "@/components/teach/question-editor";
import { cn } from "@/lib/utils";
import { Markdown } from "@/components/markdown";

export default async function EditQuizPage({ params, searchParams }: PageProps<"/teach/courses/[courseId]/quizzes/[quizId]">) {
  const { courseId, quizId } = await params;
  const sp = await searchParams;
  const { course } = await requireCourseManager(courseId);
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, module: { courseId: course.id } },
    include: { questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } } },
  });
  if (!quiz) notFound();

  const attempts = await prisma.quizAttempt.findMany({
    where: { quizId, submittedAt: { not: null } },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { submittedAt: "desc" },
  });
  const byUser = new Map<string, { name: string; email: string; count: number; best: number; passed: boolean; last: Date | null }>();
  for (const a of attempts) {
    const cur = byUser.get(a.userId) ?? { name: a.user.name, email: a.user.email, count: 0, best: 0, passed: false, last: a.submittedAt };
    cur.count += 1;
    cur.best = Math.max(cur.best, a.percentage);
    cur.passed ||= a.passed;
    byUser.set(a.userId, cur);
  }
  const totalPoints = quiz.questions.reduce((s, q) => s + questionMaxPoints(q), 0);
  const sectionSummary = new Map<string, { count: number; points: number }>();
  for (const q of quiz.questions) {
    if (!q.section) continue;
    const cur = sectionSummary.get(q.section) ?? { count: 0, points: 0 };
    sectionSummary.set(q.section, { count: cur.count + 1, points: cur.points + questionMaxPoints(q) });
  }
  const sections = [...sectionSummary.keys()];

  return (
    <>
      <ItemHeader
        courseId={course.id}
        kind="quiz"
        id={quiz.id}
        label="Kuis"
        title={quiz.title}
        actions={
          quiz.isPublished ? (
            <form action={setQuizPublished.bind(null, quiz.id, false)}>
              <SubmitButton variant="outline" size="sm"><EyeOff className="size-4" /> Sembunyikan</SubmitButton>
            </form>
          ) : (
            <form action={setQuizPublished.bind(null, quiz.id, true)}>
              <SubmitButton size="sm"><Send className="size-4" /> Terbitkan Kuis</SubmitButton>
            </form>
          )
        }
      />
      {sp.error === "noquestions" && <Alert tone="error" className="mb-6">Tambahkan minimal satu soal sebelum menerbitkan kuis.</Alert>}
      {!quiz.isPublished && (
        <Alert tone="warning" className="mb-6">Kuis ini belum terbit sehingga belum terlihat oleh peserta.</Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title={`Soal (${quiz.questions.length})`}
              description={
                sections.length
                  ? `Total ${totalPoints} poin · ${[...sectionSummary].map(([name, v]) => `${name}: ${v.count} soal (${v.points} poin)`).join(" · ")}`
                  : `Total ${totalPoints} poin`
              }
            />
            <CardBody className="space-y-4">
              {quiz.questions.length === 0 && <p className="text-sm text-slate-500">Belum ada soal. Tambahkan soal pertama di bawah.</p>}
              {quiz.questions.map((q, i) => (
                <div key={q.id} className="rounded-lg border border-slate-200">
                  <div className="flex items-start gap-3 p-4">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <Markdown className="prose-sm font-medium">{q.text}</Markdown>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {q.section && <Badge tone="blue">{q.section}</Badge>}
                        <Badge>{questionTypeLabel[q.type]}</Badge>
                        <Badge tone="purple">{q.type === "WEIGHTED" ? `maks. ${questionMaxPoints(q)}` : q.points} poin</Badge>
                      </div>
                      <ul className="mt-3 space-y-1">
                        {q.options.map((o) => (
                          <li key={o.id} className={cn("flex items-center gap-2 text-sm", o.isCorrect ? "font-medium text-emerald-700" : "text-slate-600")}>
                            {q.type === "WEIGHTED" ? (
                              <span className="inline-flex w-8 shrink-0 justify-center rounded bg-slate-100 text-xs font-semibold text-slate-700">{o.score}</span>
                            ) : o.isCorrect ? (
                              <CheckCircle2 className="size-4" />
                            ) : (
                              <span className="size-4 rounded-full border border-slate-300" />
                            )}
                            {o.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <form action={moveQuestion.bind(null, q.id, "up")}>
                        <button type="submit" disabled={i === 0} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="Naikkan soal"><ArrowUp className="size-4" /></button>
                      </form>
                      <form action={moveQuestion.bind(null, q.id, "down")}>
                        <button type="submit" disabled={i === quiz.questions.length - 1} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="Turunkan soal"><ArrowDown className="size-4" /></button>
                      </form>
                      <ConfirmForm action={deleteQuestion.bind(null, q.id)} confirmMessage="Hapus soal ini?">
                        <button type="submit" className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Hapus soal"><Trash2 className="size-4" /></button>
                      </ConfirmForm>
                    </div>
                  </div>
                  <details className="border-t border-slate-100">
                    <summary className="cursor-pointer px-4 py-2 text-xs font-semibold text-brand-700">Ubah soal</summary>
                    <div className="p-4 pt-2">
                      <QuestionEditor
                        action={saveQuestion.bind(null, quiz.id, q.id)}
                        sections={sections}
                        initial={{ type: q.type, section: q.section, text: q.text, explanation: q.explanation, points: q.points, options: q.options }}
                      />
                    </div>
                  </details>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Tambah Soal Baru" />
            <CardBody>
              <QuestionEditor action={saveQuestion.bind(null, quiz.id, null)} sections={sections} submitLabel="Tambah Soal" resetOnSuccess />
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Pengaturan Kuis" />
            <CardBody>
              <ActionForm action={updateQuiz.bind(null, quiz.id)} className="space-y-4">
                <Field label="Judul" htmlFor="title">
                  <Input id="title" name="title" defaultValue={quiz.title} required />
                </Field>
                <Field label="Petunjuk / deskripsi" htmlFor="description">
                  <Textarea id="description" name="description" rows={3} defaultValue={quiz.description} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Nilai lulus (%)" htmlFor="passingScore">
                    <Input id="passingScore" name="passingScore" type="number" min={0} max={100} defaultValue={quiz.passingScore} required />
                  </Field>
                  <Field label="Batas waktu (menit)" htmlFor="timeLimitMinutes" hint="Kosong = tanpa batas">
                    <Input id="timeLimitMinutes" name="timeLimitMinutes" type="number" min={1} max={600} defaultValue={quiz.timeLimitMinutes ?? ""} />
                  </Field>
                </div>
                <Field label="Maksimal percobaan" htmlFor="maxAttempts" hint="Kosong = tidak terbatas">
                  <Input id="maxAttempts" name="maxAttempts" type="number" min={1} max={100} defaultValue={quiz.maxAttempts ?? ""} />
                </Field>
                <Checkbox name="shuffleQuestions" defaultChecked={quiz.shuffleQuestions} label="Acak urutan soal" />
                <Checkbox name="showAnswers" defaultChecked={quiz.showAnswers} label="Tampilkan kunci & pembahasan setelah dikumpulkan" />
                <Checkbox name="showRanking" defaultChecked={quiz.showRanking} label="Tampilkan peringkat peserta" description="Cocok untuk tryout: peserta melihat 10 besar dan peringkatnya sendiri." />
                <Field
                  label="Nilai minimum per subtes (opsional)"
                  htmlFor="sectionMinimums"
                  hint="Satu baris per subtes, mis. TWK = 65. Peserta lulus jika nilai keseluruhan DAN setiap subtes memenuhi batas."
                >
                  <Textarea
                    id="sectionMinimums"
                    name="sectionMinimums"
                    rows={3}
                    defaultValue={formatSectionMinimums(quiz.sectionMinimums)}
                    placeholder={"TWK = 65\nTIU = 80\nTKP = 166"}
                    className="font-mono"
                  />
                </Field>
                <SubmitButton className="w-full" pendingText="Menyimpan…">Simpan Pengaturan</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Hasil Peserta" description={`${byUser.size} peserta · ${attempts.length} percobaan`} />
            {byUser.size === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">Belum ada peserta yang mengerjakan.</p>
            ) : (
              <Table>
                <thead><tr><Th>Peserta</Th><Th>Terbaik</Th><Th>Status</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[...byUser.values()].map((u) => (
                    <tr key={u.email}>
                      <Td>
                        <p className="font-medium text-slate-900">{u.name}</p>
                        <p className="text-xs text-slate-400">{u.count}× · {formatDateTime(u.last)}</p>
                      </Td>
                      <Td className="font-semibold">{u.best}</Td>
                      <Td>{u.passed ? <Badge tone="green">Lulus</Badge> : <Badge tone="red">Belum</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
