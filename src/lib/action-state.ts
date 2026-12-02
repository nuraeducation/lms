import type { ZodError } from "zod";

export type ActionState =
  | {
      ok?: boolean;
      error?: string;
      message?: string;
      fieldErrors?: Record<string, string>;
    }
  | undefined;

export function zodToState(error: ZodError): ActionState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const first = error.issues[0]?.message ?? "Data tidak valid.";
  return { ok: false, error: first, fieldErrors };
}

/** Ubah FormData menjadi objek sederhana (nilai string). Checkbox yang dicentang bernilai "on". */
export function formToObject(formData: FormData): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value === "string") obj[key] = value;
  }
  return obj;
}
