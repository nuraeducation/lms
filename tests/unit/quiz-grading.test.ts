import { describe, expect, it } from "vitest";
import { answersFromForm, attemptDeadline, gradeQuestion, gradeQuiz, isAttemptExpired, seededShuffle, type GradableQuestion } from "@/lib/quiz-grading";

const single: GradableQuestion = {
  id: "q1",
  type: "SINGLE_CHOICE",
  points: 2,
  options: [
    { id: "a", isCorrect: true },
    { id: "b", isCorrect: false },
  ],
};
const multi: GradableQuestion = {
  id: "q2",
  type: "MULTIPLE_CHOICE",
  points: 3,
  options: [
    { id: "x", isCorrect: true },
    { id: "y", isCorrect: true },
    { id: "z", isCorrect: false },
  ],
};

describe("gradeQuestion", () => {
  it("memberi poin penuh untuk jawaban tunggal yang benar", () => {
    expect(gradeQuestion(single, ["a"])).toMatchObject({ isCorrect: true, pointsAwarded: 2 });
  });
  it("memberi nol untuk jawaban salah atau kosong", () => {
    expect(gradeQuestion(single, ["b"]).pointsAwarded).toBe(0);
    expect(gradeQuestion(single, []).pointsAwarded).toBe(0);
  });
  it("hanya memakai pilihan pertama untuk soal satu jawaban", () => {
    expect(gradeQuestion(single, ["b", "a"])).toMatchObject({ isCorrect: false, selectedOptionIds: ["b"] });
  });
  it("menilai pilihan ganda kompleks secara semua-atau-tidak", () => {
    expect(gradeQuestion(multi, ["x", "y"]).isCorrect).toBe(true);
    expect(gradeQuestion(multi, ["y", "x"]).isCorrect).toBe(true);
    expect(gradeQuestion(multi, ["x"]).isCorrect).toBe(false);
    expect(gradeQuestion(multi, ["x", "y", "z"]).isCorrect).toBe(false);
  });
  it("mengabaikan ID pilihan yang tidak valid dan duplikat", () => {
    expect(gradeQuestion(multi, ["x", "x", "y", "evil"])).toMatchObject({ isCorrect: true, selectedOptionIds: ["x", "y"] });
  });
  it("tidak pernah benar jika soal tidak memiliki kunci", () => {
    const noKey: GradableQuestion = { ...single, options: [{ id: "a", isCorrect: false }] };
    expect(gradeQuestion(noKey, []).isCorrect).toBe(false);
  });
});

describe("gradeQuiz", () => {
  it("menghitung skor, persentase, dan kelulusan", () => {
    const r = gradeQuiz([single, multi], { q1: ["a"], q2: ["x"] }, 40);
    expect(r).toMatchObject({ score: 2, maxScore: 5, percentage: 40, passed: true });
    expect(gradeQuiz([single, multi], { q1: ["a"] }, 50).passed).toBe(false);
  });
  it("menangani kuis tanpa soal", () => {
    expect(gradeQuiz([], {}, 70)).toMatchObject({ score: 0, maxScore: 0, percentage: 0, passed: false });
  });
});

describe("answersFromForm", () => {
  it("mengelompokkan jawaban berdasarkan soal", () => {
    const fd = new FormData();
    fd.append("q_q1", "a");
    fd.append("q_q2", "x");
    fd.append("q_q2", "y");
    fd.append("other", "ignored");
    expect(answersFromForm(fd)).toEqual({ q1: ["a"], q2: ["x", "y"] });
  });
});

describe("batas waktu", () => {
  const start = new Date("2026-01-01T10:00:00Z");
  it("menghitung tenggat percobaan", () => {
    expect(attemptDeadline(start, 10)?.toISOString()).toBe("2026-01-01T10:10:00.000Z");
    expect(attemptDeadline(start, null)).toBeNull();
  });
  it("memberikan toleransi satu menit", () => {
    expect(isAttemptExpired(start, 10, new Date("2026-01-01T10:10:30Z"))).toBe(false);
    expect(isAttemptExpired(start, 10, new Date("2026-01-01T10:11:30Z"))).toBe(true);
    expect(isAttemptExpired(start, null, new Date("2030-01-01T00:00:00Z"))).toBe(false);
  });
});

describe("seededShuffle", () => {
  it("deterministik untuk seed yang sama dan mempertahankan elemen", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = seededShuffle(items, "seed-1");
    expect(seededShuffle(items, "seed-1")).toEqual(a);
    expect([...a].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
