"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { canManageCourse, requireCourseManager } from "@/lib/permissions";
import { notify } from "@/lib/notifications";
import { refreshAll } from "@/lib/revalidate";
import { announcementSchema, replySchema, threadSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";

/** Pastikan pengguna boleh berpartisipasi di kursus (peserta terdaftar atau pengelola). */
async function requireParticipant(courseId: string) {
  const user = await requireUser();
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) redirect("/dashboard");
  const manager = canManageCourse(user, course);
  if (!manager) {
    const enrolled = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId: user.id, courseId } } });
    if (!enrolled) redirect(`/courses/${course.slug}`);
  }
  return { user, course, manager };
}

// ---------- Pengumuman ----------

export async function createAnnouncement(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, course } = await requireCourseManager(courseId);
  const parsed = announcementSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  await prisma.announcement.create({ data: { ...parsed.data, courseId, authorId: user.id } });
  const students = await prisma.enrollment.findMany({ where: { courseId }, select: { userId: true } });
  await notify(
    students.map((s) => s.userId),
    { title: `Pengumuman: ${parsed.data.title}`, body: course.title, link: `/learn/${course.slug}/announcements` },
  );
  refreshAll();
  return { ok: true, message: `Pengumuman dipublikasikan ke ${students.length} peserta.` };
}

export async function deleteAnnouncement(id: string) {
  const announcement = await prisma.announcement.findUnique({ where: { id } });
  if (!announcement) return;
  await requireCourseManager(announcement.courseId);
  await prisma.announcement.delete({ where: { id } });
  refreshAll();
}

// ---------- Diskusi ----------

export async function createThread(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, course, manager } = await requireParticipant(courseId);
  const parsed = threadSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const thread = await prisma.discussionThread.create({ data: { ...parsed.data, courseId, authorId: user.id } });
  if (!manager) {
    await notify([course.instructorId], {
      title: "Diskusi baru di kursus Anda",
      body: `${user.name}: ${parsed.data.title}`,
      link: `/learn/${course.slug}/discussions/${thread.id}`,
    });
  }
  refreshAll();
  redirect(`/learn/${course.slug}/discussions/${thread.id}`);
}

export async function replyThread(threadId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const thread = await prisma.discussionThread.findUnique({ where: { id: threadId } });
  if (!thread) return { ok: false, error: "Diskusi tidak ditemukan." };
  const { user, course } = await requireParticipant(thread.courseId);
  const parsed = replySchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);

  await prisma.$transaction([
    prisma.discussionReply.create({ data: { threadId, authorId: user.id, body: parsed.data.body } }),
    prisma.discussionThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } }),
  ]);

  const participants = await prisma.discussionReply.findMany({ where: { threadId }, select: { authorId: true }, distinct: ["authorId"] });
  const recipients = [thread.authorId, course.instructorId, ...participants.map((p) => p.authorId)].filter((id) => id !== user.id);
  await notify(recipients, {
    title: "Balasan baru di diskusi",
    body: `${user.name} membalas "${thread.title}".`,
    link: `/learn/${course.slug}/discussions/${thread.id}`,
  });
  refreshAll();
  return { ok: true };
}

export async function deleteThread(threadId: string) {
  const user = await requireUser();
  const thread = await prisma.discussionThread.findUnique({ where: { id: threadId }, include: { course: true } });
  if (!thread) return;
  if (thread.authorId !== user.id && !canManageCourse(user, thread.course)) return;
  await prisma.discussionThread.delete({ where: { id: threadId } });
  refreshAll();
  redirect(`/learn/${thread.course.slug}/discussions`);
}

export async function deleteReply(replyId: string) {
  const user = await requireUser();
  const reply = await prisma.discussionReply.findUnique({ where: { id: replyId }, include: { thread: { include: { course: true } } } });
  if (!reply) return;
  if (reply.authorId !== user.id && !canManageCourse(user, reply.thread.course)) return;
  await prisma.discussionReply.delete({ where: { id: replyId } });
  refreshAll();
}

export async function togglePinThread(threadId: string) {
  const thread = await prisma.discussionThread.findUnique({ where: { id: threadId } });
  if (!thread) return;
  await requireCourseManager(thread.courseId);
  await prisma.discussionThread.update({ where: { id: threadId }, data: { isPinned: !thread.isPinned } });
  refreshAll();
}
