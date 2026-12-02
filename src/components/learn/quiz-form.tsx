"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { SubmitButton } from "@/components/ui/submit-button";
import { Markdown } from "@/components/markdown";

type Question = {
  id: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "WEIGHTED";
  section: string | null;
  text: string;
  points: number;
  options: { id: string; text: string }[];
};

function formatRemaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function QuizForm({
  action,
  questions,
  deadline,
}: {
  action: (formData: FormData) => void | Promise<void>;
  questions: Question[];
  deadline: string | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const autoSubmitted = useRef(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [answered, setAnswered] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!deadline) return;
    const end = new Date(deadline).getTime();
    const tick = () => {
      const left = end - Date.now();
      setRemaining(left);
      if (left <= 0 && !autoSubmitted.current) {
        autoSubmitted.current = true;
        formRef.current?.requestSubmit();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline]);

  const updateAnswered = () => {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    const set = new Set<string>();
    for (const key of fd.keys()) if (key.startsWith("q_")) set.add(key.slice(2));
    setAnswered(set);
  };

  return (
    <form
      ref={formRef}
      action={action}
      onChange={updateAnswered}
      onSubmit={(e) => {
        if (autoSubmitted.current) return;
        const unanswered = questions.length - answered.size;
        const msg =
          unanswered > 0
            ? `Masih ada ${unanswered} soal yang belum dijawab. Kumpulkan sekarang?`
            : "Kumpulkan jawaban sekarang? Jawaban tidak dapat diubah setelah dikumpulkan.";
        if (!window.confirm(msg)) e.preventDefault();
      }}
      className="space-y-5"
    >
      <div className="sticky top-14 z-20 -mx-4 flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:bg-white sm:shadow-sm">
        <p className="text-sm text-slate-600">
          Terjawab <span className="font-semibold text-slate-900">{answered.size}</span> dari {questions.length} soal
        </p>
        {remaining !== null && (
          <p
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-sm font-semibold",
              remaining < 60_000 ? "bg-red-100 text-red-700" : "bg-brand-50 text-brand-800",
            )}
            aria-live="polite"
          >
            <Clock className="size-4" /> {formatRemaining(remaining)}
          </p>
        )}
      </div>

      {questions.map((q, idx) => (
        <fieldset key={q.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <legend className="sr-only">Soal {idx + 1}</legend>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">{idx + 1}</span>
              <div className="pt-0.5">
                <Markdown className="prose-sm">{q.text}</Markdown>
                {q.type === "MULTIPLE_CHOICE" && <p className="mt-1 text-xs font-medium text-violet-600">Pilih semua jawaban yang benar</p>}
              </div>
            </div>
            <span className="shrink-0 text-right text-xs text-slate-400">
              {q.section && <span className="mb-1 block rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">{q.section}</span>}
              {q.type === "WEIGHTED" ? `maks. ${q.points}` : q.points} poin
            </span>
          </div>
          <div className="space-y-2 pl-10">
            {q.options.map((o) => (
              <label
                key={o.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-700 hover:border-brand-300 hover:bg-brand-50/40 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50"
              >
                <input
                  type={q.type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                  name={`q_${q.id}`}
                  value={o.id}
                  className="size-4 accent-brand-700"
                />
                <span>{o.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <div className="flex justify-end">
        <SubmitButton size="lg" pendingText="Mengumpulkan…">Kumpulkan Jawaban</SubmitButton>
      </div>
    </form>
  );
}
