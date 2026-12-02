import { requireUser } from "@/lib/auth/current-user";
import { unreadNotificationCount } from "@/lib/notifications";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = await unreadNotificationCount(user.id);
  return (
    <AppShell user={user} unread={unread}>
      {children}
    </AppShell>
  );
}
