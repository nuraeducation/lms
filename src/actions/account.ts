"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { createSession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePasswordSchema, profileSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { refreshAll } from "@/lib/revalidate";
import { safeRedirectPath } from "@/lib/utils";

export async function updateProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  await prisma.user.update({ where: { id: user.id }, data: parsed.data });
  refreshAll();
  return { ok: true, message: "Profil berhasil diperbarui." };
}

export async function changePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = changePasswordSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(parsed.data.currentPassword, record.passwordHash))) {
    return { ok: false, error: "Kata sandi saat ini salah.", fieldErrors: { currentPassword: "Kata sandi saat ini salah." } };
  }
  // Naikkan versi sesi agar sesi lain (perangkat lain) otomatis keluar.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.newPassword), sessionVersion: { increment: 1 } },
  });
  await createSession(updated.id, updated.sessionVersion);
  return { ok: true, message: "Kata sandi berhasil diubah. Sesi di perangkat lain telah diakhiri." };
}

export async function markNotificationRead(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const notification = await prisma.notification.findFirst({ where: { id, userId: user.id } });
  if (!notification) return;
  if (!notification.readAt) await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  refreshAll();
  if (formData.get("go") && notification.link) redirect(safeRedirectPath(notification.link));
}

export async function markAllNotificationsRead() {
  const user = await requireUser();
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  refreshAll();
}

export async function clearReadNotifications() {
  const user = await requireUser();
  await prisma.notification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
  refreshAll();
}
