import { cn } from "@/lib/utils";

export function ProgressBar({ value, className, showLabel = false }: { value: number; className?: string; showLabel?: boolean }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuenow={v}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn("h-full rounded-full transition-all", v === 100 ? "bg-emerald-500" : "bg-brand-600")}
          style={{ width: `${v}%` }}
        />
      </div>
      {showLabel && <span className="w-10 text-right text-xs font-semibold text-slate-600">{v}%</span>}
    </div>
  );
}
