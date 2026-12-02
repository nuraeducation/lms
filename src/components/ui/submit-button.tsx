"use client";

import { createContext, useContext } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { buttonClass } from "./button";

export const PendingContext = createContext(false);

type Props = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "accent";
  size?: "sm" | "md" | "lg";
  pendingText?: string;
};

export function SubmitButton({ children, pendingText, variant = "primary", size = "md", className, disabled, ...props }: Props) {
  const { pending } = useFormStatus();
  const ctxPending = useContext(PendingContext);
  const isPending = pending || ctxPending;
  return (
    <button type="submit" disabled={disabled || isPending} className={buttonClass(variant, size, className)} {...props}>
      {isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {isPending && pendingText ? pendingText : children}
    </button>
  );
}
