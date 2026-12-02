"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { createSession, deleteSession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { checkRateLimit, resetRateLimit } from "@/lib/auth/rate-limit";
import { loginSchema, registerSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { safeRedirectPath } from "@/lib/utils";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

export async function login(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const { email, password } = parsed.data;

  const key = `login:${email}:${await clientIp()}`;
  const limit = checkRateLimit(key, 8, 15 * 60 * 1000);
  if (!limit.allowed) {
    const minutes = Math.ceil(limit.retryAfterMs / 60000);
    return { ok: false, error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${minutes} menit.` };
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) return { ok: false, error: "Email atau kata sandi salah." };
  if (!user.isActive) return { ok: false, error: "Akun Anda dinonaktifkan. Hubungi administrator." };

  resetRateLimit(key);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user.id, user.sessionVersion);
  redirect(safeRedirectPath(formData.get("next")));
}

export async function register(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!appConfig.allowRegistration) {
    return { ok: false, error: "Pendaftaran mandiri sedang ditutup. Hubungi administrator." };
  }
  const parsed = registerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const { name, email, password, gradeLevel, school } = parsed.data;

  const limit = checkRateLimit(`register:${await clientIp()}`, appConfig.registrationsPerHourPerIp, 60 * 60 * 1000);
  if (!limit.allowed) return { ok: false, error: "Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti." };

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return { ok: false, error: "Email sudah terdaftar. Silakan masuk.", fieldErrors: { email: "Email sudah terdaftar." } };

  const user = await prisma.user.create({
    data: { name, email, gradeLevel, school, passwordHash: await hashPassword(password), role: "STUDENT", lastLoginAt: new Date() },
  });
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: `Selamat datang di ${appConfig.name}!`,
      body: "Jelajahi program Kelas Reguler, Persiapan UTBK, dan Sekolah Kedinasan di katalog kursus.",
      link: "/courses",
    },
  });
  await createSession(user.id, user.sessionVersion);
  redirect(safeRedirectPath(formData.get("next")));
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
