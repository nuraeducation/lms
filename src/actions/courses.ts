"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { requireCourseManager } from "@/lib/permissions";
import { courseSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { refreshAll } from "@/lib/revalidate";
import { slugify, randomCode } from "@/lib/utils";
import { deleteFileIfUnused, IMAGE_EXTENSIONS, isFilePresent, saveUpload, UploadError } from "@/lib/files";

async function uniqueSlug(title: string, excludeId?: string): Promise<string> {
  const base = slugify(title) || "kursus";
  let slug = base;
  for (let i = 0; i < 20; i++) {
    const existing = await prisma.course.findUnique({ where: { slug }, select: { id: true } });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${base}-${randomCode(4).toLowerCase()}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createCourse(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireRole("ADMIN", "INSTRUCTOR");
  const parsed = courseSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const course = await prisma.course.create({
    data: {
      ...parsed.data,
      slug: await uniqueSlug(parsed.data.title),
      instructorId: user.id,
      modules: { create: { title: "Modul 1: Pendahuluan", position: 1 } },
    },
  });
  refreshAll();
  redirect(`/teach/courses/${course.id}/curriculum?created=1`);
}

export async function updateCourse(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, course } = await requireCourseManager(courseId);
  const parsed = courseSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);

  // Jika kolom URL kosong dan sampul saat ini hasil unggahan, pertahankan sampul tersebut.
  let thumbnailUrl =
    parsed.data.thumbnailUrl ?? (course.thumbnailUrl?.startsWith("/api/files/") ? course.thumbnailUrl : null);
  const thumb = formData.get("thumbnailFile");
  if (isFilePresent(thumb)) {
    try {
      const saved = await saveUpload(thumb, { ownerId: user.id, isPublic: true, allowed: IMAGE_EXTENSIONS });
      thumbnailUrl = `/api/files/${saved.id}`;
    } catch (err) {
      if (err instanceof UploadError) return { ok: false, error: err.message };
      throw err;
    }
  }
  if (formData.get("removeThumbnail") === "on") thumbnailUrl = null;

  const slugInput = String(formData.get("slug") ?? "").trim();
  const slug = slugInput && slugify(slugInput) !== course.slug ? await uniqueSlug(slugInput, course.id) : course.slug;

  // Admin dapat memindahkan kursus ke pengajar lain.
  let instructorId = course.instructorId;
  const newInstructor = String(formData.get("instructorId") ?? "");
  if (user.role === "ADMIN" && newInstructor && newInstructor !== course.instructorId) {
    const target = await prisma.user.findFirst({ where: { id: newInstructor, role: { in: ["ADMIN", "INSTRUCTOR"] } } });
    if (!target) return { ok: false, error: "Pengajar tidak valid." };
    instructorId = target.id;
  }

  await prisma.course.update({
    where: { id: courseId },
    data: { ...parsed.data, thumbnailUrl, slug, instructorId },
  });
  const oldThumbId = course.thumbnailUrl?.startsWith("/api/files/") ? course.thumbnailUrl.slice(11) : null;
  if (oldThumbId && course.thumbnailUrl !== thumbnailUrl) await deleteFileIfUnused(oldThumbId);
  refreshAll();
  return { ok: true, message: "Perubahan kursus berhasil disimpan." };
}

export async function setCourseStatus(courseId: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  const { course } = await requireCourseManager(courseId);
  await prisma.course.update({
    where: { id: courseId },
    data: { status, publishedAt: status === "PUBLISHED" ? (course.publishedAt ?? new Date()) : course.publishedAt },
  });
  refreshAll();
}

export async function deleteCourse(courseId: string, formData: FormData) {
  const { course } = await requireCourseManager(courseId);
  const confirmTitle = String(formData.get("confirmTitle") ?? "").trim();
  if (confirmTitle !== course.title) redirect(`/teach/courses/${courseId}?error=confirm`);
  const [lessonFiles, submissionFiles] = await Promise.all([
    prisma.lesson.findMany({ where: { module: { courseId }, attachmentId: { not: null } }, select: { attachmentId: true } }),
    prisma.submission.findMany({ where: { assignment: { module: { courseId } }, fileId: { not: null } }, select: { fileId: true } }),
  ]);
  await prisma.course.delete({ where: { id: courseId } });
  for (const f of lessonFiles) await deleteFileIfUnused(f.attachmentId);
  for (const f of submissionFiles) await deleteFileIfUnused(f.fileId);
  if (course.thumbnailUrl?.startsWith("/api/files/")) await deleteFileIfUnused(course.thumbnailUrl.slice(11));
  refreshAll();
  redirect("/teach?deleted=1");
}
