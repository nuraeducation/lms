"use client";

import { createContext, useContext } from "react";

export const FieldErrorsContext = createContext<Record<string, string> | undefined>(undefined);

export function FieldError({ name }: { name?: string }) {
  const errors = useContext(FieldErrorsContext);
  if (!name || !errors?.[name]) return null;
  return <p className="mt-1 text-xs text-red-600">{errors[name]}</p>;
}
