import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext } from "@/lib/learn";
import { attemptDeadline, isAttemptExpired, questionMaxPoints, readSectionScores, seededShuffle } from "@/lib/quiz-grading";
import { finalizeAttempt } from "@/lib/quiz-service";
import { submitQuizAttempt } from "@/actions/learning";
import { QuizForm } from "@/components/learn/quiz-form";
import { Markdown } from "@/components/markdown";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";

export default async function AttemptPage({ params }: PageProps<"/learn/[slug]/quizzes/[quizId]/attempts/[attemptId]">) {
  const { slug, quizId, attemptId } = await params;
  const { course, user } = await loadLearnContext(slug);
  let attempt = await prisma.quizAttempt.findFirst({
    where: { id: attemptId, quizId, userId: user.id, quiz: { module: { courseId: course.id } } },
    include: { quiz: true },
  });
  if (!attempt) notFound();

  if (!attempt.submittedAt && isAttemptExpired(attempt.startedAt, attempt.quiz.timeLimitMinutes)) {
    await finalizeAttempt(attempt.id, {}, true);
    attempt = await prisma.quizAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { quiz: true } });
  }
  const quiz = attempt.quiz;

  const questions = await prisma.question.findMany({
    where: { quizId },
    orderBy: { position: "asc" },
    include: { options: { orderBy: { position: "asc" } } },
  });

  if (!attempt.submittedAt) {
    const ordered = quiz.shuffleQuestions ? seededShuffle(questions, attempt.id) : questions;
    const deadline = attemptDeadline(attempt.startedAt, quiz.timeLimitMinutes);
    return (
      <div className="space-y-6">
        <div>
          <p className="text-sm font-medium text-violet-700">Sedang mengerjakan kuis</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{quiz.title}</h1>
        </div>
        <QuizForm
          action={submitQuizAttempt.bind(null, attempt.id)}
          deadline={deadline ? deadline.toISOString() : null}
          questions={ordered.map((q) => ({
            id: q.id,
            type: q.type,
            section: q.section,
            text: q.text,
            points: questionMaxPoints(q),
            options: q.options.map((o) => ({ id: o.id, text: o.text })),
          }))}
        />
      </div>
    );
  }

  const answers = await prisma.attemptAnswer.findMany({ where: { attemptId: attempt.id } });
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));
  const sectionScores = readSectionScores(attempt.sectionScores);
  const failedSections = sectionScores.filter((s) => !s.passed);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-violet-700">Hasil Kuis</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{quiz.title}</h1>
      </div>

      <div className={cn("rounded-2xl p-6 text-center sm:p-8", attempt.passed ? "bg-emerald-50" : "bg-red-50")}>
        {attempt.passed ? <CheckCircle2 className="mx-auto size-12 text-emerald-600" /> : <XCircle className="mx-auto size-12 text-red-500" />}
        <p className="mt-3 text-5xl font-bold text-slate-900">{attempt.percentage}</p>
        <p className="mt-1 text-sm text-slate-600">
          Skor {attempt.score} dari {attempt.maxScore} poin
          {quiz.passingScore > 0 && ` · nilai lulus ${quiz.passingScore}%`}
          {sectionScores.some((s) => s.minimum !== null) && " · kelulusan juga ditentukan batas nilai per subtes"}
        </p>
        <p className={cn("mt-3 font-semibold", attempt.passed ? "text-emerald-700" : "text-red-700")}>
          {attempt.passed
            ? "Selamat, Anda lulus!"
            : failedSections.length
              ? `Belum lulus: nilai subtes ${failedSections.map((s) => s.section).join(", ")} di bawah batas minimum.`
              : "Belum lulus. Pelajari kembali materinya dan coba lagi."}
        </p>
        {attempt.timedOut && <p className="mt-2 text-sm text-amber-700">Waktu pengerjaan habis sebelum jawaban dikumpulkan.</p>}
        <div className="mt-5 flex justify-center gap-3">
          <Link href={`/learn/${slug}/quizzes/${quiz.id}`} className={buttonClass("outline")}>Kembali ke Kuis</Link>
          <Link href={`/learn/${slug}`} className={buttonClass("primary")}>Ikhtisar Kursus</Link>
        </div>
      </div>

      {sectionScores.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <h2 className="border-b border-slate-100 px-5 py-3 font-semibold text-slate-900">Skor per Subtes</h2>
          <Table>
            <thead>
              <tr><Th>Subtes</Th><Th>Skor</Th><Th>Maks.</Th><Th>Batas minimum</Th><Th>Status</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sectionScores.map((s) => (
                <tr key={s.section}>
                  <Td className="font-medium text-slate-900">{s.section}</Td>
                  <Td className="font-semibold">{s.score}</Td>
                  <Td>{s.maxScore}</Td>
                  <Td>{s.minimum ?? "–"}</Td>
                  <Td>{s.minimum === null ? <Badge>–</Badge> : s.passed ? <Badge tone="green">Memenuhi</Badge> : <Badge tone="red">Di bawah batas</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {quiz.showAnswers ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Pembahasan</h2>
          {questions.map((q, idx) => {
            const ans = answerMap.get(q.id);
            const selected = new Set(ans?.selectedOptionIds ?? []);
            return (
              <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-start gap-3">
                  {ans?.isCorrect ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-red-500" />}
                  <div className="flex-1">
                    <p className="text-xs text-slate-400">
                      Soal {idx + 1}
                      {q.section && ` · ${q.section}`} · {ans?.pointsAwarded ?? 0}/{questionMaxPoints(q)} poin
                    </p>
                    <Markdown className="prose-sm">{q.text}</Markdown>
                  </div>
                </div>
                <ul className="space-y-1.5 pl-8">
                  {q.options.map((o) => (
                    <li
                      key={o.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm",
                        o.isCorrect
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : selected.has(o.id)
                            ? q.type === "WEIGHTED"
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : "border-red-300 bg-red-50 text-red-900"
                            : "border-slate-200 text-slate-600",
                      )}
                    >
                      <span>{o.text}</span>
                      <span className="text-xs font-medium">
                        {selected.has(o.id) && "Jawaban Anda"}
                        {selected.has(o.id) && (o.isCorrect || q.type === "WEIGHTED") && " · "}
                        {q.type === "WEIGHTED" ? `skor ${o.score}` : o.isCorrect && "Kunci"}
                      </span>
                    </li>
                  ))}
                </ul>
                {q.explanation && (
                  <div className="mt-3 ml-8 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                    <span className="font-semibold text-slate-700">Penjelasan: </span>{q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-center text-sm text-slate-500">Pembahasan soal tidak ditampilkan untuk kuis ini.</p>
      )}
    </div>
  );
}
