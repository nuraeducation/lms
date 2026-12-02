import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#146d5e" />
      <circle cx="32" cy="34" r="10" fill="#fbb424" />
      <g stroke="#fbb424" strokeWidth="4" strokeLinecap="round">
        <path d="M32 12v6" />
        <path d="M14.5 19.5l4.2 4.2" />
        <path d="M49.5 19.5l-4.2 4.2" />
        <path d="M10 36h6" />
        <path d="M48 36h6" />
      </g>
      <path d="M12 50h40" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", light = false, className }: { href?: string; light?: boolean; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className={cn("block text-base font-bold tracking-tight", light ? "text-white" : "text-brand-900")}>Nura</span>
        <span className={cn("block text-[11px] font-medium uppercase tracking-[0.18em]", light ? "text-brand-200" : "text-brand-600")}>
          Education
        </span>
      </span>
    </Link>
  );
}
