import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleHelp, Clock, RotateCcw, Target } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext, neighbours } from "@/lib/learn";
import { formatDateTime } from "@/lib/dates";
import { isAttemptExpired, rankAttempts, readSectionMinimumList } from "@/lib/quiz-grading";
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
  const minimums = readSectionMinimumList(quiz.sectionMinimums);
  const bestAttempt = submitted.reduce<(typeof submitted)[number] | null>((b, a) => (!b || a.percentage > b.percentage ? a : b), null);

  const ranking = quiz.showRanking
    ? rankAttempts(
        await prisma.quizAttempt.findMany({
          where: { quizId, submittedAt: { not: null } },
          select: { userId: true, score: true, percentage: true, submittedAt: true, maxScore: true, user: { select: { name: true } } },
        }),
      )
    : [];
  const myRank = ranking.findIndex((r) => r.userId === user.id);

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
          {
            icon: Target,
            label: "Nilai lulus",
            value: quiz.passingScore === 0 && minimums.length ? "Per subtes" : `${quiz.passingScore}%`,
          },
          { icon: RotateCcw, label: "Sisa percobaan", value: remaining === null ? "Tak terbatas" : remaining },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <s.icon className="size-5 text-violet-600" />
            <p className="mt-2 text-lg font-bold text-slate-900">{s.value}</p>
            <p className="text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {minimums.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <p className="mb-2 font-semibold text-slate-800">Batas nilai minimum per subtes</p>
          <div className="flex flex-wrap gap-2">
            {minimums.map((m) => (
              <span key={m.section} className="rounded-lg bg-sky-50 px-3 py-1.5 text-sky-800">
                {m.section}: <strong>{m.minimum}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {quiz.description && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <Markdown>{quiz.description}</Markdown>
        </div>
      )}

      {best !== null && (
        <Alert tone={passed ? "success" : "warning"}>
          Nilai terbaik Anda: <strong>{best}</strong>
          {bestAttempt && ` (skor ${bestAttempt.score}/${bestAttempt.maxScore})`} —{" "}
          {passed ? "Anda telah lulus kuis ini." : minimums.length ? "belum memenuhi batas nilai yang ditentukan." : `belum mencapai nilai lulus ${quiz.passingScore}%.`}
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

      {quiz.showRanking && ranking.length > 0 && (
        <Card>
          <CardHeader
            title="Peringkat Peserta"
            description={myRank >= 0 ? `Peringkat Anda: ${myRank + 1} dari ${ranking.length} peserta` : `${ranking.length} peserta telah mengerjakan`}
          />
          <Table>
            <thead>
              <tr><Th className="w-16">#</Th><Th>Nama</Th><Th>Skor</Th><Th>Nilai</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranking.slice(0, 10).map((r, i) => (
                <tr key={r.userId} className={r.userId === user.id ? "bg-brand-50" : undefined}>
                  <Td className="font-semibold">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</Td>
                  <Td className="font-medium text-slate-900">{r.user.name}{r.userId === user.id && " (Anda)"}</Td>
                  <Td>{r.score}/{r.maxScore}</Td>
                  <Td className="font-semibold">{r.percentage}</Td>
                </tr>
              ))}
              {myRank >= 10 && (
                <tr className="bg-brand-50">
                  <Td className="font-semibold">{myRank + 1}</Td>
                  <Td className="font-medium text-slate-900">{ranking[myRank].user.name} (Anda)</Td>
                  <Td>{ranking[myRank].score}/{ranking[myRank].maxScore}</Td>
                  <Td className="font-semibold">{ranking[myRank].percentage}</Td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      )}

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
