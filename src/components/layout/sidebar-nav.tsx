"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  ChartColumn,
  FolderTree,
  GraduationCap,
  LayoutDashboard,
  Library,
  Menu,
  PresentationIcon,
  Shield,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

type Role = "ADMIN" | "INSTRUCTOR" | "STUDENT";
type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number; exact?: boolean };
type NavGroup = { title?: string; items: NavItem[] };

function buildNav(role: Role, unread: number): NavGroup[] {
  const groups: NavGroup[] = [
    {
      items: [
        { href: "/dashboard", label: "Dasbor", icon: LayoutDashboard },
        { href: "/my-courses", label: "Kursus Saya", icon: BookOpen },
        { href: "/courses", label: "Katalog Kursus", icon: Library },
        { href: "/grades", label: "Nilai", icon: ChartColumn },
        { href: "/my-certificates", label: "Sertifikat", icon: Award },
        { href: "/notifications", label: "Notifikasi", icon: Bell, badge: unread },
      ],
    },
  ];
  if (role === "ADMIN" || role === "INSTRUCTOR") {
    groups.push({ title: "Mengajar", items: [{ href: "/teach", label: "Kelola Kursus", icon: PresentationIcon }] });
  }
  if (role === "ADMIN") {
    groups.push({
      title: "Administrasi",
      items: [
        { href: "/admin", label: "Ringkasan", icon: Shield, exact: true },
        { href: "/admin/users", label: "Pengguna", icon: Users },
        { href: "/admin/courses", label: "Semua Kursus", icon: GraduationCap },
        { href: "/admin/programs", label: "Program", icon: FolderTree },
        { href: "/admin/subjects", label: "Mata Pelajaran", icon: BookMarked },
      ],
    });
  }
  groups.push({ title: "Akun", items: [{ href: "/profile", label: "Profil Saya", icon: UserRound }] });
  return groups;
}

function NavLinks({ role, unread, onNavigate }: { role: Role; unread: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-6">
      {buildNav(role, unread).map((group, i) => (
        <div key={i}>
          {group.title && <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-300/80">{group.title}</p>}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-white/12 text-white" : "text-brand-100/80 hover:bg-white/6 hover:text-white",
                    )}
                  >
                    <Icon className="size-4.5 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {!!item.badge && (
                      <span className="rounded-full bg-accent-400 px-1.5 py-0.5 text-[10px] font-bold text-brand-950">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ role, unread, footer }: { role: Role; unread: number; footer: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Bilah atas versi seluler */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden no-print">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Buka menu"
        >
          <Menu className="size-5" />
        </button>
      </div>

      {open && <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}

      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-brand-950 px-3 py-5 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-6 flex items-center justify-between px-2">
          <Logo href="/dashboard" light />
          <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-brand-200 lg:hidden" aria-label="Tutup menu">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          <NavLinks role={role} unread={unread} onNavigate={() => setOpen(false)} />
        </div>
        <div className="mt-4 border-t border-white/10 pt-4">{footer}</div>
      </aside>
    </>
  );
}
