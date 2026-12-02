import { describe, expect, it } from "vitest";
import {
  answersFromForm,
  attemptDeadline,
  formatSectionMinimums,
  gradeQuestion,
  gradeQuiz,
  isAttemptExpired,
  parseSectionMinimums,
  questionMaxPoints,
  rankAttempts,
  readSectionMinimums,
  seededShuffle,
  type GradableQuestion,
} from "@/lib/quiz-grading";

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

describe("soal berbobot (TKP) & subtes", () => {
  const tkp: GradableQuestion = {
    id: "t1",
    type: "WEIGHTED",
    points: 5,
    section: "TKP",
    options: [
      { id: "o1", isCorrect: true, score: 5 },
      { id: "o2", isCorrect: false, score: 3 },
      { id: "o3", isCorrect: false, score: 1 },
    ],
  };
  const twk: GradableQuestion = { id: "w1", type: "SINGLE_CHOICE", points: 5, section: "TWK", options: [{ id: "a", isCorrect: true }, { id: "b", isCorrect: false }] };

  it("memberi skor sesuai pilihan", () => {
    expect(gradeQuestion(tkp, ["o2"])).toMatchObject({ pointsAwarded: 3, isCorrect: false });
    expect(gradeQuestion(tkp, ["o1"])).toMatchObject({ pointsAwarded: 5, isCorrect: true });
    expect(gradeQuestion(tkp, [])).toMatchObject({ pointsAwarded: 0 });
    expect(questionMaxPoints(tkp)).toBe(5);
  });

  it("menghitung skor per subtes dan nilai minimum", () => {
    const r = gradeQuiz([twk, tkp], { w1: ["a"], t1: ["o2"] }, 0, { TWK: 5, TKP: 4 });
    expect(r.maxScore).toBe(10);
    expect(r.score).toBe(8);
    expect(r.sections).toEqual([
      { section: "TWK", score: 5, maxScore: 5, minimum: 5, passed: true },
      { section: "TKP", score: 3, maxScore: 5, minimum: 4, passed: false },
    ]);
    expect(r.passed).toBe(false);
    expect(gradeQuiz([twk, tkp], { w1: ["a"], t1: ["o1"] }, 0, { TWK: 5, TKP: 4 }).passed).toBe(true);
  });

  it("parse & format nilai minimum dengan urutan terjaga", () => {
    const parsed = parseSectionMinimums("TWK = 65\nTIU: 80\n\n Penalaran Umum=10 \nTWK = 70");
    expect(parsed).toEqual({
      value: [
        { section: "TWK", minimum: 70 },
        { section: "TIU", minimum: 80 },
        { section: "Penalaran Umum", minimum: 10 },
      ],
    });
    expect(parseSectionMinimums("").value).toBeNull();
    expect(parseSectionMinimums("TWK enam lima").error).toBeTruthy();
    expect(formatSectionMinimums(parsed.value)).toBe("TWK = 70\nTIU = 80\nPenalaran Umum = 10");
    // Format lama berupa objek tetap terbaca.
    expect(formatSectionMinimums({ TWK: 65, TIU: 80 })).toBe("TWK = 65\nTIU = 80");
    expect(readSectionMinimums([{ section: "TKP", minimum: 166 }, { bad: 1 }])).toEqual({ TKP: 166 });
    expect(readSectionMinimums({ TWK: 65, x: "a" })).toEqual({ TWK: 65 });
    expect(readSectionMinimums(null)).toBeNull();
  });

  it("peringkat memakai nilai terbaik tiap peserta", () => {
    const t = (m: number) => new Date(2026, 0, 1, 10, m);
    const ranked = rankAttempts([
      { userId: "u1", score: 10, percentage: 50, submittedAt: t(1) },
      { userId: "u1", score: 18, percentage: 90, submittedAt: t(5) },
      { userId: "u2", score: 18, percentage: 90, submittedAt: t(3) },
      { userId: "u3", score: 12, percentage: 60, submittedAt: t(2) },
      { userId: "u4", score: 20, percentage: 100, submittedAt: null },
    ]);
    expect(ranked.map((r) => r.userId)).toEqual(["u2", "u1", "u3"]);
  });
});
