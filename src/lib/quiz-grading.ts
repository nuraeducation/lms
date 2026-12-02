export type GradableQuestion = {
  id: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "WEIGHTED";
  points: number;
  section?: string | null;
  options: { id: string; isCorrect: boolean; score?: number }[];
};

export type SectionScore = {
  section: string;
  score: number;
  maxScore: number;
  minimum: number | null;
  passed: boolean;
};

export type GradedAnswer = {
  questionId: string;
  selectedOptionIds: string[];
  isCorrect: boolean;
  pointsAwarded: number;
};

/** Skor maksimal sebuah soal. Soal berbobot (WEIGHTED) memakai skor pilihan tertinggi. */
export function questionMaxPoints(question: Pick<GradableQuestion, "type" | "points" | "options">): number {
  if (question.type === "WEIGHTED") return Math.max(0, ...question.options.map((o) => o.score ?? 0));
  return question.points;
}

/**
 * Menilai satu soal.
 * - MULTIPLE_CHOICE dinilai "semua atau tidak sama sekali": benar hanya jika pilihan sama persis dengan kunci.
 * - WEIGHTED (mis. TKP): poin = skor pilihan yang dipilih; dianggap benar bila memilih skor tertinggi.
 */
export function gradeQuestion(question: GradableQuestion, selected: string[]): GradedAnswer {
  const validIds = new Set(question.options.map((o) => o.id));
  let picked = [...new Set(selected.filter((id) => validIds.has(id)))];
  if (question.type !== "MULTIPLE_CHOICE") picked = picked.slice(0, 1);

  if (question.type === "WEIGHTED") {
    const max = questionMaxPoints(question);
    const points = Math.max(0, question.options.find((o) => o.id === picked[0])?.score ?? 0);
    return { questionId: question.id, selectedOptionIds: picked, isCorrect: max > 0 && points === max, pointsAwarded: points };
  }

  const correct = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id));
  const isCorrect = correct.size > 0 && picked.length === correct.size && picked.every((id) => correct.has(id));

  return {
    questionId: question.id,
    selectedOptionIds: picked,
    isCorrect,
    pointsAwarded: isCorrect ? question.points : 0,
  };
}

/**
 * Menilai seluruh kuis. Lulus jika persentase ≥ nilai lulus DAN setiap subtes memenuhi nilai minimumnya
 * (bila ditetapkan, mis. passing grade SKD).
 */
export function gradeQuiz(
  questions: GradableQuestion[],
  answers: Record<string, string[]>,
  passingScore: number,
  sectionMinimums: Record<string, number> | null = null,
) {
  const graded = questions.map((q) => gradeQuestion(q, answers[q.id] ?? []));
  const score = graded.reduce((sum, a) => sum + a.pointsAwarded, 0);
  const maxScore = questions.reduce((sum, q) => sum + questionMaxPoints(q), 0);
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 10000) / 100 : 0;

  const sectionMap = new Map<string, SectionScore>();
  questions.forEach((q, i) => {
    const name = q.section?.trim();
    if (!name) return;
    const entry = sectionMap.get(name) ?? { section: name, score: 0, maxScore: 0, minimum: sectionMinimums?.[name] ?? null, passed: true };
    entry.score += graded[i].pointsAwarded;
    entry.maxScore += questionMaxPoints(q);
    sectionMap.set(name, entry);
  });
  const sections = [...sectionMap.values()].map((s) => ({ ...s, passed: s.minimum === null || s.score >= s.minimum }));

  const passed = percentage >= passingScore && sections.every((s) => s.passed);
  return { answers: graded, score, maxScore, percentage, passed, sections };
}

export type SectionMinimum = { section: string; minimum: number };

/**
 * Ubah teks "TWK = 65" (satu per baris) menjadi daftar nilai minimum per subtes.
 * Disimpan sebagai array agar urutan subtes terjaga (JSONB tidak menjaga urutan key objek).
 */
export function parseSectionMinimums(text: string): { value: SectionMinimum[] | null; error?: string } {
  const result: SectionMinimum[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = /^(.+?)\s*[=:]\s*(\d{1,5})$/.exec(line);
    if (!m) return { value: null, error: `Format nilai minimum tidak valid: "${line}". Gunakan format "Subtes = angka".` };
    const section = m[1].trim();
    const existing = result.find((r) => r.section === section);
    if (existing) existing.minimum = Number(m[2]);
    else result.push({ section, minimum: Number(m[2]) });
  }
  return { value: result.length ? result : null };
}

/** Baca nilai minimum dari database (array baru atau objek lama) sebagai daftar berurutan. */
export function readSectionMinimumList(value: unknown): SectionMinimum[] {
  if (Array.isArray(value)) {
    return value.filter(
      (v): v is SectionMinimum => !!v && typeof v === "object" && typeof v.section === "string" && typeof v.minimum === "number",
    );
  }
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter((e): e is [string, number] => typeof e[1] === "number")
      .map(([section, minimum]) => ({ section, minimum }));
  }
  return [];
}

export function readSectionMinimums(value: unknown): Record<string, number> | null {
  const list = readSectionMinimumList(value);
  return list.length ? Object.fromEntries(list.map((m) => [m.section, m.minimum])) : null;
}

export function formatSectionMinimums(value: unknown): string {
  return readSectionMinimumList(value)
    .map((m) => `${m.section} = ${m.minimum}`)
    .join("\n");
}

export function readSectionScores(value: unknown): SectionScore[] {
  return Array.isArray(value) ? (value as SectionScore[]) : [];
}

/** Peringkat: nilai terbaik tiap peserta, diurutkan dari tertinggi (seri → yang lebih dulu selesai). */
export function rankAttempts<T extends { userId: string; score: number; percentage: number; submittedAt: Date | null }>(attempts: T[]): T[] {
  const best = new Map<string, T>();
  for (const a of attempts) {
    if (!a.submittedAt) continue;
    const cur = best.get(a.userId);
    if (!cur || a.score > cur.score || (a.score === cur.score && a.submittedAt < cur.submittedAt!)) best.set(a.userId, a);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.submittedAt!.getTime() - b.submittedAt!.getTime());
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
