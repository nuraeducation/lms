"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";

export function MarkdownEditor({
  name,
  id,
  defaultValue = "",
  rows = 12,
  placeholder,
  required,
}: {
  name: string;
  id?: string;
  defaultValue?: string;
  rows?: number;
  placeholder?: string;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [tab, setTab] = useState<"write" | "preview">("write");

  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2">
        <div className="flex">
          {(["write", "preview"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "border-b-2 px-3 py-2 text-xs font-medium",
                tab === t ? "border-brand-600 text-brand-800" : "border-transparent text-slate-500 hover:text-slate-700",
              )}
            >
              {t === "write" ? "Tulis" : "Pratinjau"}
            </button>
          ))}
        </div>
        <span className="hidden text-[11px] text-slate-400 sm:block">Mendukung Markdown: **tebal**, _miring_, # judul, - daftar, [tautan](url)</span>
      </div>
      <textarea
        id={id}
        name={name}
        rows={rows}
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        className={cn("block w-full resize-y border-0 px-3 py-2 font-mono text-sm text-slate-900 focus:outline-none", tab === "preview" && "hidden")}
      />
      {tab === "preview" && (
        <div className="min-h-40 px-4 py-3">
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-slate-400">Belum ada konten.</p>}
        </div>
      )}
    </div>
  );
}
