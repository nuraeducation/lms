import { LogOut } from "lucide-react";
import { logout } from "@/actions/auth";
import type { CurrentUser } from "@/lib/auth/current-user";
import { Avatar } from "@/components/ui/misc";
import { Sidebar } from "./sidebar-nav";

const roleLabel = { ADMIN: "Administrator", INSTRUCTOR: "Pengajar", STUDENT: "Peserta" } as const;

export function AppShell({ user, unread, children }: { user: CurrentUser; unread: number; children: React.ReactNode }) {
  const footer = (
    <div className="flex items-center gap-3 px-2">
      <Avatar name={user.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{user.name}</p>
        <p className="truncate text-xs text-brand-300">{roleLabel[user.role]}</p>
      </div>
      <form action={logout}>
        <button type="submit" className="rounded-lg p-2 text-brand-200 hover:bg-white/10 hover:text-white" title="Keluar" aria-label="Keluar">
          <LogOut className="size-4" />
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen">
      <Sidebar role={user.role} unread={unread} footer={footer} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}

export { roleLabel };
