import { Readable } from "node:stream";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canManageCourse } from "@/lib/permissions";
import { INLINE_MIME, openStoredFile } from "@/lib/files";

async function canAccess(fileId: string) {
  const file = await prisma.fileUpload.findUnique({ where: { id: fileId } });
  if (!file) return { file: null, allowed: false };
  if (file.isPublic) return { file, allowed: true };

  const user = await getCurrentUser();
  // Lampiran pratinjau gratis boleh diakses publik.
  const previewLesson = await prisma.lesson.findFirst({
    where: { attachmentId: file.id, isPreview: true, module: { course: { status: "PUBLISHED" } } },
    select: { id: true },
  });
  if (previewLesson) return { file, allowed: true };
  if (!user) return { file, allowed: false };
  if (user.role === "ADMIN" || file.ownerId === user.id) return { file, allowed: true };

  // Lampiran materi: peserta terdaftar atau pengelola kursus.
  const lesson = await prisma.lesson.findFirst({
    where: { attachmentId: file.id },
    select: { module: { select: { course: { select: { id: true, instructorId: true } } } } },
  });
  if (lesson) {
    const course = lesson.module.course;
    if (canManageCourse(user, course)) return { file, allowed: true };
    const enrolled = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId: user.id, courseId: course.id } } });
    if (enrolled) return { file, allowed: true };
  }

  // File tugas: pemilik (sudah dicek di atas) atau pengelola kursus.
  const submission = await prisma.submission.findFirst({
    where: { fileId: file.id },
    select: { assignment: { select: { module: { select: { course: { select: { instructorId: true } } } } } } },
  });
  if (submission && canManageCourse(user, submission.assignment.module.course)) return { file, allowed: true };

  return { file, allowed: false };
}

export async function GET(request: Request, ctx: RouteContext<"/api/files/[fileId]">) {
  const { fileId } = await ctx.params;
  const { file, allowed } = await canAccess(fileId);
  if (!file) return new Response("File tidak ditemukan", { status: 404 });
  if (!allowed) return new Response("Akses ditolak", { status: 403 });

  let stored;
  try {
    stored = await openStoredFile(file.storageKey);
  } catch {
    return new Response("File tidak tersedia di penyimpanan", { status: 404 });
  }

  const download = new URL(request.url).searchParams.has("download") || !INLINE_MIME.has(file.mimeType);
  const encoded = encodeURIComponent(file.originalName);
  return new Response(Readable.toWeb(stored.stream) as ReadableStream, {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(stored.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encoded}`,
      "Cache-Control": file.isPublic ? "public, max-age=86400" : "private, max-age=0, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
