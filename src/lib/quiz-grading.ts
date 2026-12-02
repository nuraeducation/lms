export type GradableQuestion = {
  id: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
  points: number;
  options: { id: string; isCorrect: boolean }[];
};

export type GradedAnswer = {
  questionId: string;
  selectedOptionIds: string[];
  isCorrect: boolean;
  pointsAwarded: number;
};

/**
 * Menilai satu soal. Pilihan ganda kompleks (MULTIPLE_CHOICE) dinilai "semua atau tidak sama sekali":
 * jawaban benar hanya jika himpunan pilihan sama persis dengan kunci jawaban.
 */
export function gradeQuestion(question: GradableQuestion, selected: string[]): GradedAnswer {
  const validIds = new Set(question.options.map((o) => o.id));
  let picked = [...new Set(selected.filter((id) => validIds.has(id)))];
  if (question.type !== "MULTIPLE_CHOICE") picked = picked.slice(0, 1);

  const correct = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id));
  const isCorrect = correct.size > 0 && picked.length === correct.size && picked.every((id) => correct.has(id));

  return {
    questionId: question.id,
    selectedOptionIds: picked,
    isCorrect,
    pointsAwarded: isCorrect ? question.points : 0,
  };
}

export function gradeQuiz(
  questions: GradableQuestion[],
  answers: Record<string, string[]>,
  passingScore: number,
) {
  const graded = questions.map((q) => gradeQuestion(q, answers[q.id] ?? []));
  const score = graded.reduce((sum, a) => sum + a.pointsAwarded, 0);
  const maxScore = questions.reduce((sum, q) => sum + q.points, 0);
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 10000) / 100 : 0;
  return { answers: graded, score, maxScore, percentage, passed: percentage >= passingScore };
}

/** Kumpulkan jawaban dari FormData: input bernama `q_<questionId>` (radio/checkbox). */
export function answersFromForm(formData: FormData): Record<string, string[]> {
  const answers: Record<string, string[]> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("q_") || typeof value !== "string") continue;
    const qid = key.slice(2);
    (answers[qid] ??= []).push(value);
  }
  return answers;
}

/** Batas waktu pengerjaan (dengan toleransi) untuk percobaan kuis berbatas waktu. */
export const QUIZ_GRACE_MS = 60_000;

export function attemptDeadline(startedAt: Date, timeLimitMinutes: number | null): Date | null {
  if (!timeLimitMinutes) return null;
  return new Date(startedAt.getTime() + timeLimitMinutes * 60_000);
}

export function isAttemptExpired(startedAt: Date, timeLimitMinutes: number | null, now = new Date()): boolean {
  const deadline = attemptDeadline(startedAt, timeLimitMinutes);
  if (!deadline) return false;
  return now.getTime() > deadline.getTime() + QUIZ_GRACE_MS;
}

/** Acak urutan secara deterministik berdasarkan seed (agar urutan stabil saat halaman dimuat ulang). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
