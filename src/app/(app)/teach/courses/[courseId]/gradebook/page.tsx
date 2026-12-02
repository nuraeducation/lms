import { Download } from "lucide-react";
import { requireCourseManager } from "@/lib/permissions";
import { buildGradebook } from "@/lib/gradebook";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Table, Td, Th } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function scoreClass(pct: number | null) {
  if (pct === null) return "text-slate-300";
  if (pct >= 80) return "text-emerald-700 font-semibold";
  if (pct >= 60) return "text-amber-700 font-semibold";
  return "text-red-600 font-semibold";
}

export default async function GradebookPage({ params }: PageProps<"/teach/courses/[courseId]/gradebook">) {
  const { courseId } = await params;
  const { course } = await requireCourseManager(courseId);
  const { quizzes, assignments, rows } = await buildGradebook(course.id);

  return (
    <Card>
      <CardHeader
        title="Buku Nilai"
        description="Kuis menampilkan nilai terbaik (0–100). Tugas menampilkan nilai yang diberikan."
        action={
          <a href={`/api/courses/${course.id}/gradebook`} className={buttonClass("outline", "sm")}>
            <Download className="size-4" /> Unduh CSV
          </a>
        }
      />
      {rows.length === 0 ? (
        <div className="p-5"><EmptyState title="Belum ada peserta" description="Buku nilai akan terisi setelah peserta mendaftar." /></div>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="sticky left-0 z-10">Peserta</Th>
              <Th>Progres</Th>
              {quizzes.map((q) => <Th key={q.id} className="max-w-40 truncate normal-case" title={q.title}>📝 {q.title}</Th>)}
              {assignments.map((a) => <Th key={a.id} className="max-w-40 truncate normal-case" title={a.title}>📎 {a.title}</Th>)}
              <Th>Rata-rata</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.userId}>
                <Td className="sticky left-0 z-10 whitespace-nowrap bg-white">
                  <p className="font-medium text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-400">{r.email}</p>
                </Td>
                <Td>{r.progress}%</Td>
                {r.quizScores.map((s, i) => <Td key={quizzes[i].id} className={scoreClass(s)}>{s ?? "–"}</Td>)}
                {r.assignmentScores.map((s, i) => (
                  <Td key={assignments[i].id} className={scoreClass(s === null ? null : (s / assignments[i].maxPoints) * 100)}>
                    {s === null ? "–" : `${s}/${assignments[i].maxPoints}`}
                  </Td>
                ))}
                <Td className={cn("text-base", scoreClass(r.average))}>{r.average ?? "–"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
