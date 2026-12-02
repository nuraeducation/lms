import { Megaphone } from "lucide-react";
import { prisma } from "@/lib/db";
import { loadLearnContext } from "@/lib/learn";
import { formatDateTime } from "@/lib/dates";
import { Markdown } from "@/components/markdown";
import { EmptyState } from "@/components/ui/misc";
import { Avatar } from "@/components/ui/misc";

export default async function AnnouncementsPage({ params }: PageProps<"/learn/[slug]/announcements">) {
  const { slug } = await params;
  const { course } = await loadLearnContext(slug);
  const announcements = await prisma.announcement.findMany({
    where: { courseId: course.id },
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pengumuman</h1>
      {announcements.length === 0 ? (
        <EmptyState icon={<Megaphone className="size-6" />} title="Belum ada pengumuman" description="Pengumuman dari pengajar akan tampil di sini." />
      ) : (
        announcements.map((a) => (
          <article key={a.id} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={a.author.name} />
              <div>
                <p className="text-sm font-semibold text-slate-900">{a.author.name}</p>
                <p className="text-xs text-slate-400">{formatDateTime(a.createdAt)}</p>
              </div>
            </div>
            <h2 className="mb-2 text-lg font-semibold text-slate-900">{a.title}</h2>
            <Markdown className="prose-sm">{a.body}</Markdown>
          </article>
        ))
      )}
    </div>
  );
}
