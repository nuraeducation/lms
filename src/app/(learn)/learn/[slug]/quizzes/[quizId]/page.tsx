import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleHelp, Clock, RotateCcw, Target } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext, neighbours } from "@/lib/learn";
import { formatDateTime } from "@/lib/dates";
import { isAttemptExpired } from "@/lib/quiz-grading";
import { startQuizAttempt } from "@/actions/learning";
import { Markdown } from "@/components/markdown";
import { Card, CardHeader } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";

export default async function QuizIntroPage({ params, searchParams }: PageProps<"/learn/[slug]/quizzes/[quizId]">) {
  const { slug, quizId } = await params;
  const sp = await searchParams;
  const { course, user, flat } = await loadLearnContext(slug);
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, module: { courseId: course.id }, isPublished: true },
    include: { _count: { select: { questions: true } }, module: { select: { title: true } } },
  });
  if (!quiz) notFound();

  const attempts = await prisma.quizAttempt.findMany({ where: { quizId, userId: user.id }, orderBy: { startedAt: "desc" } });
  const open = attempts.find((a) => !a.submittedAt && !isAttemptExpired(a.startedAt, quiz.timeLimitMinutes));
  const submitted = attempts.filter((a) => a.submittedAt);
  const best = submitted.reduce<number | null>((m, a) => (m === null || a.percentage > m ? a.percentage : m), null);
  const passed = submitted.some((a) => a.passed);
  const remaining = quiz.maxAttempts ? Math.max(0, quiz.maxAttempts - attempts.length) : null;
  const canStart = !!open || remaining === null || remaining > 0;
  const { next } = neighbours(flat, "quiz", quiz.id);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-violet-700">{quiz.module.title} · Kuis</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{quiz.title}</h1>
      </div>

      {sp.error === "limit" && <Alert tone="error">Anda telah mencapai batas maksimal percobaan untuk kuis ini.</Alert>}
      {sp.error === "empty" && <Alert tone="warning">Kuis ini belum memiliki soal.</Alert>}

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { icon: CircleHelp, label: "Jumlah soal", value: quiz._count.questions },
          { icon: Clock, label: "Batas waktu", value: quiz.timeLimitMinutes ? `${quiz.timeLimitMinutes} menit` : "Tidak ada" },
          { icon: Target, label: "Nilai lulus", value: `${quiz.passingScore}` },
          { icon: RotateCcw, label: "Sisa percobaan", value: remaining === null ? "Tak terbatas" : remaining },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <s.icon className="size-5 text-violet-600" />
            <p className="mt-2 text-lg font-bold text-slate-900">{s.value}</p>
            <p className="text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {quiz.description && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <Markdown>{quiz.description}</Markdown>
        </div>
      )}

      {best !== null && (
        <Alert tone={passed ? "success" : "warning"}>
          Nilai terbaik Anda: <strong>{best}</strong> — {passed ? "Anda telah lulus kuis ini." : `belum mencapai nilai lulus ${quiz.passingScore}.`}
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        {canStart ? (
          <form action={startQuizAttempt.bind(null, quiz.id)}>
            <SubmitButton size="lg" pendingText="Menyiapkan…">
              {open ? "Lanjutkan Pengerjaan" : submitted.length > 0 ? "Coba Lagi" : "Mulai Kuis"}
            </SubmitButton>
          </form>
        ) : (
          <p className="text-sm text-slate-500">Tidak ada sisa percobaan.</p>
        )}
        {next && <Link href={next.href} className={buttonClass("outline", "lg")}>Lanjut ke {next.title}</Link>}
      </div>

      {submitted.length > 0 && (
        <Card>
          <CardHeader title="Riwayat Percobaan" />
          <Table>
            <thead>
              <tr><Th>#</Th><Th>Waktu</Th><Th>Skor</Th><Th>Nilai</Th><Th>Status</Th><Th /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {submitted.map((a, i) => (
                <tr key={a.id}>
                  <Td>{submitted.length - i}</Td>
                  <Td>{formatDateTime(a.submittedAt)}</Td>
                  <Td>{a.score}/{a.maxScore}</Td>
                  <Td className="font-semibold">{a.percentage}</Td>
                  <Td>
                    {a.passed ? <Badge tone="green">Lulus</Badge> : <Badge tone="red">Tidak lulus</Badge>}
                    {a.timedOut && <Badge tone="amber" className="ml-1">Waktu habis</Badge>}
                  </Td>
                  <Td className="text-right">
                    <Link href={`/learn/${slug}/quizzes/${quiz.id}/attempts/${a.id}`} className="text-sm font-medium text-brand-700 hover:underline">Lihat hasil</Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
