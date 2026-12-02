import { describe, expect, it } from "vitest";
import { calculateProgress } from "@/lib/progress-calc";
import { itemHref, mergeModuleItems, nextPosition } from "@/lib/curriculum";

describe("calculateProgress", () => {
  const items = { lessonIds: ["l1", "l2"], quizIds: ["q1"], assignmentIds: ["a1"] };
  it("menghitung persentase dari semua jenis item", () => {
    const p = calculateProgress(items, {
      completedLessonIds: new Set(["l1", "lain"]),
      passedQuizIds: new Set(["q1"]),
      submittedAssignmentIds: new Set(),
    });
    expect(p).toMatchObject({ total: 4, completed: 2, percent: 50, isComplete: false });
    expect(p.lessons).toEqual({ total: 2, completed: 1 });
  });
  it("selesai ketika semua item tuntas", () => {
    const p = calculateProgress(items, {
      completedLessonIds: new Set(["l1", "l2"]),
      passedQuizIds: new Set(["q1"]),
      submittedAssignmentIds: new Set(["a1"]),
    });
    expect(p).toMatchObject({ percent: 100, isComplete: true });
  });
  it("kursus kosong tidak dianggap selesai", () => {
    const p = calculateProgress({ lessonIds: [], quizIds: [], assignmentIds: [] }, {
      completedLessonIds: new Set(),
      passedQuizIds: new Set(),
      submittedAssignmentIds: new Set(),
    });
    expect(p).toMatchObject({ total: 0, percent: 0, isComplete: false });
  });
});

describe("kurikulum", () => {
  const mod = {
    lessons: [{ id: "l2", title: "L2", position: 3 }, { id: "l1", title: "L1", position: 1 }],
    quizzes: [{ id: "q1", title: "Q1", position: 2 }],
    assignments: [{ id: "a1", title: "A1", position: 3 }],
  };
  it("menggabungkan dan mengurutkan item modul", () => {
    expect(mergeModuleItems(mod).map((i) => i.id)).toEqual(["l1", "q1", "l2", "a1"]);
  });
  it("menentukan posisi berikutnya", () => {
    expect(nextPosition(mod)).toBe(4);
    expect(nextPosition({})).toBe(1);
  });
  it("membuat tautan item", () => {
    expect(itemHref("kursus", "lesson", "x")).toBe("/learn/kursus/lessons/x");
    expect(itemHref("kursus", "quiz", "x")).toBe("/learn/kursus/quizzes/x");
    expect(itemHref("kursus", "assignment", "x")).toBe("/learn/kursus/assignments/x");
  });
});
