export type CurriculumItemKind = "lesson" | "quiz" | "assignment";

type Positioned = { id: string; title: string; position: number };

export type CurriculumItem<L extends Positioned, Q extends Positioned, A extends Positioned> =
  | { kind: "lesson"; id: string; title: string; position: number; data: L }
  | { kind: "quiz"; id: string; title: string; position: number; data: Q }
  | { kind: "assignment"; id: string; title: string; position: number; data: A };

/** Gabungkan materi, kuis, dan tugas dalam satu modul lalu urutkan berdasarkan posisi. */
export function mergeModuleItems<L extends Positioned, Q extends Positioned, A extends Positioned>(mod: {
  lessons?: L[];
  quizzes?: Q[];
  assignments?: A[];
}): CurriculumItem<L, Q, A>[] {
  const items: CurriculumItem<L, Q, A>[] = [
    ...(mod.lessons ?? []).map((l) => ({ kind: "lesson" as const, id: l.id, title: l.title, position: l.position, data: l })),
    ...(mod.quizzes ?? []).map((q) => ({ kind: "quiz" as const, id: q.id, title: q.title, position: q.position, data: q })),
    ...(mod.assignments ?? []).map((a) => ({
      kind: "assignment" as const,
      id: a.id,
      title: a.title,
      position: a.position,
      data: a,
    })),
  ];
  const order: Record<CurriculumItemKind, number> = { lesson: 0, quiz: 1, assignment: 2 };
  return items.sort((a, b) => a.position - b.position || order[a.kind] - order[b.kind]);
}

export function nextPosition(mod: { lessons?: Positioned[]; quizzes?: Positioned[]; assignments?: Positioned[] }): number {
  const all = [...(mod.lessons ?? []), ...(mod.quizzes ?? []), ...(mod.assignments ?? [])];
  return all.length === 0 ? 1 : Math.max(...all.map((i) => i.position)) + 1;
}

export function itemHref(slug: string, kind: CurriculumItemKind, id: string): string {
  if (kind === "lesson") return `/learn/${slug}/lessons/${id}`;
  if (kind === "quiz") return `/learn/${slug}/quizzes/${id}`;
  return `/learn/${slug}/assignments/${id}`;
}
