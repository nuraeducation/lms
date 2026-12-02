"use client";

import { useActionState, useEffect, useRef, startTransition } from "react";
import type { ActionState } from "@/lib/action-state";
import { Alert } from "./alert";
import { FieldErrorsContext } from "./form-context";
import { PendingContext } from "./submit-button";

type Props = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  /** Kosongkan form setelah berhasil (untuk form tambah data). */
  resetOnSuccess?: boolean;
  /** Konfirmasi sebelum mengirim. */
  confirmMessage?: string;
  id?: string;
};

/**
 * Form yang terhubung ke Server Action dengan pesan galat/sukses.
 * Menggunakan onSubmit + transition agar isian tidak hilang saat validasi gagal.
 */
export function ActionForm({ action, children, className, resetOnSuccess, confirmMessage, id }: Props) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      id={id}
      ref={formRef}
      className={className}
      noValidate={false}
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const formData = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(formData));
      }}
    >
      <PendingContext.Provider value={pending}>
        <FieldErrorsContext.Provider value={state?.fieldErrors}>
          {state?.error && (
            <Alert tone="error" className="mb-4">
              {state.error}
            </Alert>
          )}
          {state?.ok && state.message && (
            <Alert tone="success" className="mb-4">
              {state.message}
            </Alert>
          )}
          {children}
        </FieldErrorsContext.Provider>
      </PendingContext.Provider>
    </form>
  );
}
