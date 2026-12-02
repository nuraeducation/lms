import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canManageCourse } from "@/lib/permissions";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";

export async function GET(_request: Request, ctx: RouteContext<"/api/courses/[courseId]/gradebook">) {
  const { courseId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response("Silakan masuk terlebih dahulu", { status: 401 });
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || !canManageCourse(user, course)) return new Response("Akses ditolak", { status: 403 });

  const csv = gradebookToCsv(await buildGradebook(course.id));
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nilai-${course.slug}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
