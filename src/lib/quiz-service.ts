import "server-only";
import { prisma } from "@/lib/db";
import { checkCourseCompletion } from "@/lib/progress";
import { gradeQuiz, readSectionMinimums } from "@/lib/quiz-grading";

/** Selesaikan percobaan kuis: nilai jawaban & simpan hasil (aman terhadap pengiriman ganda). */
export async function finalizeAttempt(attemptId: string, answers: Record<string, string[]>, timedOut: boolean) {
  const attempt = await prisma.quizAttempt.findUniqueOrThrow({
    where: { id: attemptId },
    include: { quiz: { include: { questions: { include: { options: true } }, module: { select: { courseId: true } } } } },
  });
  if (attempt.submittedAt) return;
  const result = gradeQuiz(
    attempt.quiz.questions,
    timedOut ? {} : answers,
    attempt.quiz.passingScore,
    readSectionMinimums(attempt.quiz.sectionMinimums),
  );

  const claimed = await prisma.$transaction(async (tx) => {
    const res = await tx.quizAttempt.updateMany({
      where: { id: attemptId, submittedAt: null },
      data: {
        submittedAt: new Date(),
        score: result.score,
        maxScore: result.maxScore,
        percentage: result.percentage,
        passed: result.passed,
        timedOut,
        sectionScores: result.sections.length ? result.sections : undefined,
      },
    });
    if (res.count === 0) return false;
    await tx.attemptAnswer.createMany({ data: result.answers.map((a) => ({ attemptId, ...a })), skipDuplicates: true });
    return true;
  });
  if (claimed) await checkCourseCompletion(attempt.userId, attempt.quiz.module.courseId);
}
