"use client";

import { startTransition, useActionState, useId, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import type { ActionState } from "@/lib/action-state";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton, PendingContext } from "@/components/ui/submit-button";

type QType = "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "WEIGHTED";
type Opt = { key: number; id: string; text: string; isCorrect: boolean; score: number };

const TYPE_LABEL: Record<QType, string> = {
  SINGLE_CHOICE: "Pilihan ganda (satu jawaban)",
  MULTIPLE_CHOICE: "Pilihan ganda (banyak jawaban)",
  TRUE_FALSE: "Benar / Salah",
  WEIGHTED: "Skor per pilihan (mis. TKP)",
};

let keySeq = 1;
const blank = (n: number): Opt[] =>
  Array.from({ length: n }, () => ({ key: keySeq++, id: "", text: "", isCorrect: false, score: 0 }));

/** Pilihan kosong untuk soal baru: A–E (5 pilihan) seperti format soal ujian di Indonesia. */
function freshOptions(t: QType): Opt[] {
  if (t === "TRUE_FALSE") {
    return [
      { key: keySeq++, id: "", text: "Benar", isCorrect: true, score: 0 },
      { key: keySeq++, id: "", text: "Salah", isCorrect: false, score: 0 },
    ];
  }
  if (t === "WEIGHTED") return blank(5).map((o, i) => ({ ...o, score: 5 - i }));
  return blank(5);
}

export function QuestionEditor({
  action,
  initial,
  submitLabel = "Simpan Soal",
  resetOnSuccess = false,
  sections = [],
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  initial?: {
    type: QType;
    section: string | null;
    text: string;
    explanation: string | null;
    points: number;
    options: { id: string; text: string; isCorrect: boolean; score: number }[];
  };
  submitLabel?: string;
  resetOnSuccess?: boolean;
  /** Daftar subtes yang sudah dipakai di kuis ini (untuk saran isian). */
  sections?: string[];
}) {
  const listId = useId();
  const initialOptions = () => (initial ? initial.options.map((o) => ({ ...o, key: keySeq++ })) : freshOptions("SINGLE_CHOICE"));
  const [type, setType] = useState<QType>(initial?.type ?? "SINGLE_CHOICE");
  const [options, setOptions] = useState<Opt[]>(initialOptions);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.ok && resetOnSuccess) {
      // Kosongkan isian soal, tetapi pertahankan tipe, subtes, dan poin agar input soal berikutnya cepat.
      const keep = { section: String(formData.get("section") ?? ""), points: String(formData.get("points") ?? "1") };
      const form = formRef.current;
      form?.reset();
      const sectionInput = form?.elements.namedItem("section") as HTMLInputElement | null;
      if (sectionInput) sectionInput.value = keep.section;
      const pointsInput = form?.elements.namedItem("points") as HTMLInputElement | null;
      if (pointsInput && pointsInput.type !== "hidden") pointsInput.value = keep.points;
      setOptions(freshOptions(type));
    }
    return result;
  }, undefined);

  const changeType = (t: QType) => {
    setType(t);
    if (t === "TRUE_FALSE") {
      const firstCorrect = options.findIndex((o) => o.isCorrect);
      setOptions([
        { key: keySeq++, id: options[0]?.id ?? "", text: "Benar", isCorrect: firstCorrect !== 1, score: 0 },
        { key: keySeq++, id: options[1]?.id ?? "", text: "Salah", isCorrect: firstCorrect === 1, score: 0 },
      ]);
    } else if (type === "TRUE_FALSE") {
      // Keluar dari tipe Benar/Salah: mulai dengan pilihan kosong.
      setOptions(freshOptions(t));
    } else if (t === "WEIGHTED") {
      // Saran awal skor 5..1 seperti TKP bila belum diisi.
      setOptions((opts) => opts.map((o, i) => ({ ...o, score: o.score || Math.max(1, 5 - i) })));
    } else if (t === "SINGLE_CHOICE") {
      let seen = false;
      setOptions((opts) => opts.map((o) => { const keep = o.isCorrect && !seen; if (o.isCorrect) seen = true; return { ...o, isCorrect: keep }; }));
    }
  };

  const setCorrect = (idx: number, checked: boolean) => {
    setOptions((opts) => opts.map((o, i) => (type === "MULTIPLE_CHOICE" ? (i === idx ? { ...o, isCorrect: checked } : o) : { ...o, isCorrect: i === idx })));
  };

  return (
    <form
      ref={formRef}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => dispatch(fd));
      }}
    >
      <PendingContext.Provider value={pending}>
        {state?.error && <Alert tone="error">{state.error}</Alert>}
        {state?.ok && state.message && <Alert tone="success">{state.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_160px_110px]">
          <Field label="Tipe soal">
            <Select name="type" value={type} onChange={(e) => changeType(e.target.value as QType)}>
              {Object.entries(TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Subtes (opsional)">
            <Input name="section" list={listId} defaultValue={initial?.section ?? ""} placeholder="mis. TIU" maxLength={60} />
            <datalist id={listId}>
              {sections.map((s) => <option key={s} value={s} />)}
            </datalist>
          </Field>
          {type === "WEIGHTED" ? (
            <Field label="Poin">
              <input type="hidden" name="points" value={1} />
              <p className="flex h-10 items-center text-xs text-slate-500">Skor tertinggi pilihan</p>
            </Field>
          ) : (
            <Field label="Poin">
              <Input name="points" type="number" min={1} max={100} defaultValue={initial?.points ?? 1} required />
            </Field>
          )}
        </div>
        <Field label="Pertanyaan" hint="Mendukung Markdown.">
          <Textarea name="text" rows={3} defaultValue={initial?.text ?? ""} required />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">
            Pilihan jawaban{" "}
            <span className="font-normal text-slate-500">
              {type === "WEIGHTED" ? "— isi skor setiap pilihan (mis. 1–5)" : "— tandai jawaban yang benar"}
            </span>
          </p>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={o.key} className="flex items-center gap-2">
                <input type="hidden" name="optionId" value={o.id} />
                {type === "WEIGHTED" ? (
                  <Input
                    name="optionScore"
                    type="number"
                    min={0}
                    max={100}
                    value={o.score}
                    onChange={(e) => setOptions((opts) => opts.map((x, j) => (j === i ? { ...x, score: Number(e.target.value) } : x)))}
                    className="w-20 shrink-0 text-center"
                    aria-label={`Skor pilihan ${i + 1}`}
                  />
                ) : (
                  <input
                    type={type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                    name="correct"
                    value={i}
                    checked={o.isCorrect}
                    onChange={(e) => setCorrect(i, e.target.checked)}
                    className="size-4 shrink-0 accent-emerald-600"
                    aria-label={`Tandai pilihan ${i + 1} sebagai benar`}
                  />
                )}
                <Input
                  name="optionText"
                  value={o.text}
                  readOnly={type === "TRUE_FALSE"}
                  onChange={(e) => setOptions((opts) => opts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  placeholder={`Pilihan ${String.fromCharCode(65 + i)}`}
                  className={type !== "WEIGHTED" && o.isCorrect ? "border-emerald-400 bg-emerald-50/50" : ""}
                />
                {type !== "TRUE_FALSE" && options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((opts) => opts.filter((_, j) => j !== i))}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    aria-label="Hapus pilihan"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {type !== "TRUE_FALSE" && options.length < 8 && (
            <button
              type="button"
              onClick={() => setOptions((opts) => [...opts, ...blank(1)])}
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
            >
              <Plus className="size-4" /> Tambah pilihan
            </button>
          )}
        </div>
        <Field label="Penjelasan / pembahasan (opsional)">
          <Textarea name="explanation" rows={2} defaultValue={initial?.explanation ?? ""} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton pendingText="Menyimpan…">{submitLabel}</SubmitButton>
        </div>
      </PendingContext.Provider>
    </form>
  );
}
