import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth/current-user";
import { formatDate, formatDateTime } from "@/lib/dates";
import { gradeLabel, roleLabel, statusLabel, statusTone } from "@/lib/labels";
import { deleteUser, resetUserPassword, updateUser } from "@/actions/admin";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

export default async function EditUserPage({ params, searchParams }: PageProps<"/admin/users/[userId]">) {
  const admin = await requireRole("ADMIN");
  const { userId } = await params;
  const sp = await searchParams;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      enrollments: { include: { course: { select: { title: true, slug: true } } }, orderBy: { enrolledAt: "desc" } },
      coursesTaught: { select: { id: true, title: true, status: true } },
      _count: { select: { certificates: true } },
    },
  });
  if (!user) notFound();
  const isSelf = user.id === admin.id;

  return (
    <>
      <Link href="/admin/users" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> Semua pengguna
      </Link>
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={user.name} className="size-14 text-lg" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{user.name}</h1>
          <p className="text-sm text-slate-500">
            {user.email} · bergabung {formatDate(user.createdAt)} · login terakhir {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "belum pernah"}
          </p>
        </div>
      </div>
      {sp.created && <Alert tone="success" className="mb-6">Akun berhasil dibuat.</Alert>}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Data Akun" />
            <CardBody>
              <ActionForm action={updateUser.bind(null, user.id)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nama" htmlFor="name"><Input id="name" name="name" defaultValue={user.name} required /></Field>
                  <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" defaultValue={user.email} required /></Field>
                  <Field label="Telepon / WhatsApp" htmlFor="phone"><Input id="phone" name="phone" defaultValue={user.phone ?? ""} /></Field>
                  <Field label="Jenjang" htmlFor="gradeLevel">
                    <Select id="gradeLevel" name="gradeLevel" defaultValue={user.gradeLevel ?? ""}>
                      <option value="">— Tidak diisi —</option>
                      {Object.entries(gradeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                  <Field label="Asal sekolah" htmlFor="school"><Input id="school" name="school" defaultValue={user.school ?? ""} /></Field>
                  <Field label="Peran" htmlFor="role">
                    <Select id="role" name="role" defaultValue={user.role}>
                      {Object.entries(roleLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                </div>
                <Checkbox name="isActive" defaultChecked={user.isActive} label="Akun aktif" description="Akun nonaktif tidak dapat masuk ke sistem." />
                <div className="flex justify-end"><SubmitButton pendingText="Menyimpan…">Simpan</SubmitButton></div>
              </ActionForm>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`Kursus yang Diikuti (${user.enrollments.length})`} description={`${user._count.certificates} sertifikat diperoleh`} />
            <CardBody className="p-0">
              {user.enrollments.length === 0 ? (
                <p className="px-5 py-4 text-sm text-slate-500">Belum mengikuti kursus apa pun.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {user.enrollments.map((e) => (
                    <li key={e.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <Link href={`/courses/${e.course.slug}`} className="font-medium text-slate-800 hover:text-brand-700">{e.course.title}</Link>
                      <span className="text-xs text-slate-500">{e.completedAt ? <Badge tone="green">Selesai</Badge> : formatDate(e.enrolledAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          {user.coursesTaught.length > 0 && (
            <Card>
              <CardHeader title={`Kursus yang Diajar (${user.coursesTaught.length})`} />
              <ul className="divide-y divide-slate-100">
                {user.coursesTaught.map((c) => (
                  <li key={c.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <Link href={`/teach/courses/${c.id}`} className="font-medium text-slate-800 hover:text-brand-700">{c.title}</Link>
                    <Badge tone={statusTone[c.status]}>{statusLabel[c.status]}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Atur Ulang Kata Sandi" description="Pengguna akan keluar dari semua perangkat." />
            <CardBody>
              <ActionForm action={resetUserPassword.bind(null, user.id)} resetOnSuccess className="space-y-3">
                <Field label="Kata sandi baru" htmlFor="password">
                  <Input id="password" name="password" type="text" required minLength={8} autoComplete="off" />
                </Field>
                <SubmitButton variant="outline" className="w-full" pendingText="Menyimpan…">Atur Ulang</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          {!isSelf && (
            <Card className="border-red-200">
              <CardHeader title="Hapus Pengguna" className="border-red-100" />
              <CardBody>
                <p className="mb-3 text-sm text-slate-600">Seluruh data pengguna (pendaftaran, nilai, sertifikat) akan dihapus permanen.</p>
                <ActionForm action={deleteUser.bind(null, user.id)} confirmMessage={`Hapus akun ${user.name} secara permanen?`}>
                  <SubmitButton variant="danger" className="w-full">Hapus Pengguna</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
