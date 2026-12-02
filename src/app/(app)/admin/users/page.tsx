import type { Metadata } from "next";
import Link from "next/link";
import { Search, UserPlus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/dates";
import { gradeLabel, roleLabel, roleTone } from "@/lib/labels";
import { Card } from "@/components/ui/card";
import { Avatar, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Kelola Pengguna" };
const PAGE_SIZE = 25;

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const role = typeof sp.role === "string" && sp.role in roleLabel ? (sp.role as keyof typeof roleLabel) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const where: Prisma.UserWhereInput = {
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { school: { contains: q, mode: "insensitive" } },
      ],
    }),
    ...(role && { role }),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { _count: { select: { enrollments: true, coursesTaught: true } } },
    }),
    prisma.user.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: number) => `?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), page: String(p) })}`;

  return (
    <>
      <PageHeader
        title="Pengguna"
        description={`${total} pengguna terdaftar`}
        actions={<ButtonLink href="/admin/users/new"><UserPlus className="size-4" /> Tambah Pengguna</ButtonLink>}
      />
      {sp.deleted && <Alert tone="success" className="mb-4">Pengguna berhasil dihapus.</Alert>}
      <form className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={q} placeholder="Cari nama, email, atau sekolah…" className="pl-9" aria-label="Cari pengguna" />
        </div>
        <Select name="role" defaultValue={role ?? ""} className="w-44" aria-label="Filter peran">
          <option value="">Semua peran</option>
          {Object.entries(roleLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Button type="submit" variant="outline">Cari</Button>
      </form>
      <Card>
        <Table>
          <thead>
            <tr><Th>Nama</Th><Th>Peran</Th><Th>Status</Th><Th>Aktivitas</Th><Th>Bergabung</Th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3">
                    <Avatar name={u.name} className="size-8" />
                    <span>
                      <span className="block font-medium text-slate-900 hover:text-brand-700">{u.name}</span>
                      <span className="block text-xs text-slate-500">{u.email}</span>
                      {(u.gradeLevel || u.school) && (
                        <span className="block text-xs text-slate-400">{[u.gradeLevel && gradeLabel[u.gradeLevel], u.school].filter(Boolean).join(" · ")}</span>
                      )}
                    </span>
                  </Link>
                </Td>
                <Td><Badge tone={roleTone[u.role]}>{roleLabel[u.role]}</Badge></Td>
                <Td>{u.isActive ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}</Td>
                <Td className="text-xs text-slate-500">
                  {u._count.enrollments} kursus diikuti{u._count.coursesTaught > 0 && ` · ${u._count.coursesTaught} diajar`}
                </Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{formatDate(u.createdAt)}</Td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr><Td colSpan={5} className="py-8 text-center text-slate-500">Tidak ada pengguna yang cocok.</Td></tr>
            )}
          </tbody>
        </Table>
      </Card>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>Halaman {page} dari {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <ButtonLink href={qs(page - 1)} variant="outline" size="sm">Sebelumnya</ButtonLink>}
            {page < pages && <ButtonLink href={qs(page + 1)} variant="outline" size="sm">Berikutnya</ButtonLink>}
          </div>
        </div>
      )}
    </>
  );
}
