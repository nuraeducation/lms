"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { hashPassword } from "@/lib/auth/password";
import { adminCreateUserSchema, adminUpdateUserSchema, categorySchema, passwordSchema } from "@/lib/validation";
import { formToObject, zodToState, type ActionState } from "@/lib/action-state";
import { refreshAll } from "@/lib/revalidate";
import { slugify } from "@/lib/utils";

const requireAdmin = () => requireRole("ADMIN");

export async function createUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = adminCreateUserSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const { password, ...data } = parsed.data;
  if (await prisma.user.findUnique({ where: { email: data.email } })) {
    return { ok: false, error: "Email sudah digunakan.", fieldErrors: { email: "Email sudah digunakan." } };
  }
  const user = await prisma.user.create({ data: { ...data, passwordHash: await hashPassword(password) } });
  refreshAll();
  redirect(`/admin/users/${user.id}?created=1`);
}

export async function updateUser(userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = adminUpdateUserSchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return { ok: false, error: "Pengguna tidak ditemukan." };

  if (userId === admin.id && (parsed.data.role !== "ADMIN" || !parsed.data.isActive)) {
    return { ok: false, error: "Anda tidak dapat menurunkan peran atau menonaktifkan akun Anda sendiri." };
  }
  if (target.role === "ADMIN" && (parsed.data.role !== "ADMIN" || !parsed.data.isActive)) {
    const admins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    if (admins <= 1) return { ok: false, error: "Harus ada minimal satu administrator aktif." };
  }
  if (parsed.data.email !== target.email && (await prisma.user.findUnique({ where: { email: parsed.data.email } }))) {
    return { ok: false, error: "Email sudah digunakan pengguna lain.", fieldErrors: { email: "Email sudah digunakan." } };
  }
  if (parsed.data.role === "STUDENT" && target.role !== "STUDENT") {
    const teaching = await prisma.course.count({ where: { instructorId: userId } });
    if (teaching > 0) {
      return { ok: false, error: `Pengguna ini masih mengajar ${teaching} kursus. Pindahkan kursus ke pengajar lain terlebih dahulu.` };
    }
  }

  await prisma.user.update({
    where: { id: userId },
    data: { ...parsed.data, ...(target.isActive && !parsed.data.isActive ? { sessionVersion: { increment: 1 } } : {}) },
  });
  refreshAll();
  return { ok: true, message: "Data pengguna berhasil disimpan." };
}

export async function resetUserPassword(userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(parsed.data), sessionVersion: { increment: 1 } },
  });
  return { ok: true, message: "Kata sandi berhasil diatur ulang. Sampaikan kata sandi baru kepada pengguna." };
}

export async function deleteUser(userId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  if (userId === admin.id) return { ok: false, error: "Anda tidak dapat menghapus akun Anda sendiri." };
  const target = await prisma.user.findUnique({ where: { id: userId }, include: { _count: { select: { coursesTaught: true } } } });
  if (!target) return { ok: false, error: "Pengguna tidak ditemukan." };
  if (target._count.coursesTaught > 0) {
    return { ok: false, error: "Pengguna ini masih memiliki kursus. Pindahkan atau hapus kursusnya terlebih dahulu." };
  }
  if (target.role === "ADMIN") {
    const admins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    if (admins <= 1) return { ok: false, error: "Harus ada minimal satu administrator aktif." };
  }
  await prisma.user.delete({ where: { id: userId } });
  refreshAll();
  redirect("/admin/users?deleted=1");
}

// ---------- Kategori ----------

export async function createCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = categorySchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const slug = slugify(parsed.data.name);
  if (!slug) return { ok: false, error: "Nama kategori tidak valid." };
  const exists = await prisma.category.findFirst({ where: { OR: [{ name: parsed.data.name }, { slug }] } });
  if (exists) return { ok: false, error: "Kategori sudah ada." };
  await prisma.category.create({ data: { name: parsed.data.name, slug } });
  refreshAll();
  return { ok: true, message: "Kategori ditambahkan." };
}

export async function updateCategory(categoryId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = categorySchema.safeParse(formToObject(formData));
  if (!parsed.success) return zodToState(parsed.error);
  const slug = slugify(parsed.data.name);
  const clash = await prisma.category.findFirst({ where: { OR: [{ name: parsed.data.name }, { slug }], NOT: { id: categoryId } } });
  if (clash) return { ok: false, error: "Nama kategori sudah digunakan." };
  await prisma.category.update({ where: { id: categoryId }, data: { name: parsed.data.name, slug } });
  refreshAll();
  return { ok: true };
}

export async function deleteCategory(categoryId: string) {
  await requireAdmin();
  await prisma.category.delete({ where: { id: categoryId } });
  refreshAll();
}
