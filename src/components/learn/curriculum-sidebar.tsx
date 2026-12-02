"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, ChevronDown, Circle, CircleHelp, ClipboardList, Home, Megaphone, MessagesSquare, PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Item = { kind: "lesson" | "quiz" | "assignment"; id: string; title: string; href: string; done: boolean };
type ModuleOutline = { id: string; title: string; items: Item[] };

const kindIcon = { lesson: PlayCircle, quiz: CircleHelp, assignment: ClipboardList };

export function CurriculumSidebar({ slug, outline }: { slug: string; outline: ModuleOutline[] }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const base = `/learn/${slug}`;

  const links = [
    { href: base, label: "Ikhtisar Kursus", icon: Home, exact: true },
    { href: `${base}/announcements`, label: "Pengumuman", icon: Megaphone },
    { href: `${base}/discussions`, label: "Forum Diskusi", icon: MessagesSquare },
  ];

  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center justify-between border-b border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 lg:hidden"
        onClick={() => setMobileOpen((v) => !v)}
        aria-expanded={mobileOpen}
      >
        Daftar Isi Kursus
        <ChevronDown className={cn("size-4 transition", mobileOpen && "rotate-180")} />
      </button>
      <nav className={cn("space-y-5 p-4", !mobileOpen && "hidden lg:block")}>
        <ul className="space-y-0.5">
          {links.map((l) => {
            const active = l.exact ? pathname === l.href : pathname.startsWith(l.href);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium",
                    active ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <l.icon className="size-4" /> {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
        {outline.map((m, i) => (
          <div key={m.id}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Modul {i + 1}</p>
            <p className="mb-2 px-3 text-sm font-semibold text-slate-800">{m.title}</p>
            <ul className="space-y-0.5">
              {m.items.length === 0 && <li className="px-3 text-xs text-slate-400">Belum ada isi.</li>}
              {m.items.map((it) => {
                const active = pathname === it.href || pathname.startsWith(it.href + "/");
                const Icon = kindIcon[it.kind];
                return (
                  <li key={it.kind + it.id}>
                    <Link
                      href={it.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg px-3 py-2 text-sm",
                        active ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-100",
                      )}
                    >
                      {it.done ? (
                        <CheckCircle2 className={cn("mt-0.5 size-4 shrink-0", active ? "text-accent-300" : "text-emerald-500")} />
                      ) : (
                        <Circle className={cn("mt-0.5 size-4 shrink-0", active ? "text-brand-200" : "text-slate-300")} />
                      )}
                      <span className="flex-1 leading-snug">{it.title}</span>
                      <Icon className={cn("mt-0.5 size-3.5 shrink-0", active ? "text-brand-200" : "text-slate-400")} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
