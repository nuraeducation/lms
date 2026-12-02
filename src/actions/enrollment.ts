"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { requireCourseManager } from "@/lib/permissions";
import { emailSchema } from "@/lib/validation";
import { notify } from "@/lib/notifications";
import { refreshAll } from "@/lib/revalidate";
import type { ActionState } from "@/lib/action-state";

export async function enrollCourse(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || course.status !== "PUBLISHED") return { ok: false, error: "Kursus tidak tersedia untuk pendaftaran." };
  if (!user) redirect(`/login?next=/courses/${course.slug}`);

  const existing = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId: user.id, courseId } } });
  if (existing) redirect(`/learn/${course.slug}`);

  if (course.enrollmentKey) {
    const key = String(formData.get("enrollmentKey") ?? "").trim();
    if (key !== course.enrollmentKey) {
      return { ok: false, error: "Kode pendaftaran salah.", fieldErrors: { enrollmentKey: "Kode pendaftaran salah." } };
    }
  }

  await prisma.enrollment.create({ data: { userId: user.id, courseId, lastAccessedAt: new Date() } });
  await notify([course.instructorId], {
    title: "Peserta baru terdaftar",
    body: `${user.name} mendaftar di kursus "${course.title}".`,
    link: `/teach/courses/${course.id}/students`,
  });
  refreshAll();
  redirect(`/learn/${course.slug}`);
}

export async function unenrollSelf(courseId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await prisma.enrollment.deleteMany({ where: { userId: user.id, courseId } });
  refreshAll();
  redirect("/my-courses");
}

/** Pengajar/admin mendaftarkan peserta secara manual berdasarkan email. */
export async function enrollByEmail(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { course } = await requireCourseManager(courseId);
  const emails = String(formData.get("emails") ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (emails.length === 0) return { ok: false, error: "Masukkan minimal satu email." };

  const invalid = emails.filter((e) => !emailSchema.safeParse(e).success);
  if (invalid.length) return { ok: false, error: `Email tidak valid: ${invalid.join(", ")}` };

  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, email: true } });
  const found = new Set(users.map((u) => u.email));
  const missing = emails.filter((e) => !found.has(e));

  const result = await prisma.enrollment.createMany({
    data: users.map((u) => ({ userId: u.id, courseId })),
    skipDuplicates: true,
  });
  if (result.count > 0) {
    await notify(
      users.map((u) => u.id),
      { title: "Anda didaftarkan ke kursus", body: `Anda kini terdaftar di "${course.title}".`, link: `/learn/${course.slug}` },
    );
  }
  refreshAll();
  const parts = [`${result.count} peserta berhasil didaftarkan.`];
  if (missing.length) parts.push(`Tidak ditemukan akun untuk: ${missing.join(", ")}.`);
  return { ok: true, message: parts.join(" ") };
}

export async function removeEnrollment(enrollmentId: string) {
  const enrollment = await prisma.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) return;
  await requireCourseManager(enrollment.courseId);
  await prisma.enrollment.delete({ where: { id: enrollmentId } });
  refreshAll();
}
