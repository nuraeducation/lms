import { cn } from "@/lib/utils";

const gradients = [
  "from-brand-600 to-brand-900",
  "from-sky-500 to-indigo-700",
  "from-amber-400 to-orange-600",
  "from-violet-500 to-fuchsia-700",
  "from-emerald-500 to-teal-700",
  "from-rose-500 to-red-700",
];

export function CourseThumbnail({
  title,
  url,
  className,
  compact = false,
}: {
  title: string;
  url?: string | null;
  className?: string;
  compact?: boolean;
}) {
  if (url) {
    return <img src={url} alt="" className={cn("aspect-video w-full object-cover", className)} loading="lazy" />;
  }
  let h = 0;
  for (const ch of title) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return (
    <div className={cn("relative flex aspect-video w-full items-end overflow-hidden bg-gradient-to-br p-4", gradients[h % gradients.length], className)}>
      <svg className="absolute -right-6 -top-6 size-32 text-white/10" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="40" fill="currentColor" />
      </svg>
      {!compact && <span className="relative line-clamp-2 text-lg font-bold leading-snug text-white drop-shadow-sm">{title}</span>}
    </div>
  );
}
