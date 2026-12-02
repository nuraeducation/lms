import type { Metadata } from "next";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/current-user";
import { formatRelative } from "@/lib/dates";
import { clearReadNotifications, markAllNotificationsRead, markNotificationRead } from "@/actions/account";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifikasi" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const unread = notifications.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader
        title="Notifikasi"
        description={unread > 0 ? `${unread} notifikasi belum dibaca` : "Semua notifikasi sudah dibaca"}
        actions={
          <>
            {unread > 0 && (
              <form action={markAllNotificationsRead}>
                <SubmitButton variant="outline" size="sm"><CheckCheck className="size-4" /> Tandai semua dibaca</SubmitButton>
              </form>
            )}
            {notifications.length > unread && (
              <form action={clearReadNotifications}>
                <SubmitButton variant="ghost" size="sm"><Trash2 className="size-4" /> Hapus yang sudah dibaca</SubmitButton>
              </form>
            )}
          </>
        }
      />
      {notifications.length === 0 ? (
        <EmptyState icon={<Bell className="size-6" />} title="Tidak ada notifikasi" description="Notifikasi tentang kursus, tugas, dan nilai Anda akan muncul di sini." />
      ) : (
        <Card className="divide-y divide-slate-100">
          {notifications.map((n) => (
            <form key={n.id} action={markNotificationRead} className={cn("flex items-start gap-3 px-5 py-4", !n.readAt && "bg-brand-50/50")}>
              <input type="hidden" name="id" value={n.id} />
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand-600")} />
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm", n.readAt ? "text-slate-700" : "font-semibold text-slate-900")}>{n.title}</p>
                {n.body && <p className="mt-0.5 text-sm text-slate-500">{n.body}</p>}
                <p className="mt-1 text-xs text-slate-400">{formatRelative(n.createdAt)}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                {n.link && (
                  <button type="submit" name="go" value="1" className="rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                    Buka
                  </button>
                )}
                {!n.readAt && (
                  <button type="submit" className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100">
                    Tandai dibaca
                  </button>
                )}
              </div>
            </form>
          ))}
        </Card>
      )}
    </>
  );
}
