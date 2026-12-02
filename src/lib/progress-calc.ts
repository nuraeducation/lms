export type CourseItems = {
  lessonIds: string[];
  quizIds: string[];
  assignmentIds: string[];
};

export type LearnerState = {
  completedLessonIds: Set<string>;
  passedQuizIds: Set<string>;
  submittedAssignmentIds: Set<string>;
};

export type ProgressSummary = {
  total: number;
  completed: number;
  percent: number;
  lessons: { total: number; completed: number };
  quizzes: { total: number; completed: number };
  assignments: { total: number; completed: number };
  isComplete: boolean;
};

/** Progres = (materi selesai + kuis lulus + tugas terkumpul) / total item. */
export function calculateProgress(items: CourseItems, state: LearnerState): ProgressSummary {
  const lessonsDone = items.lessonIds.filter((id) => state.completedLessonIds.has(id)).length;
  const quizzesDone = items.quizIds.filter((id) => state.passedQuizIds.has(id)).length;
  const assignmentsDone = items.assignmentIds.filter((id) => state.submittedAssignmentIds.has(id)).length;
  const total = items.lessonIds.length + items.quizIds.length + items.assignmentIds.length;
  const completed = lessonsDone + quizzesDone + assignmentsDone;
  return {
    total,
    completed,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    lessons: { total: items.lessonIds.length, completed: lessonsDone },
    quizzes: { total: items.quizIds.length, completed: quizzesDone },
    assignments: { total: items.assignmentIds.length, completed: assignmentsDone },
    isComplete: total > 0 && completed === total,
  };
}
