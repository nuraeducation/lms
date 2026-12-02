"use client";

import { useEffect } from "react";
import { buttonClass } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-red-600">Terjadi kesalahan</p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Maaf, ada yang tidak beres.</h1>
      <p className="mt-2 max-w-md text-slate-500">Silakan coba lagi. Jika masalah berlanjut, hubungi administrator.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-slate-400">Kode: {error.digest}</p>}
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={reset} className={buttonClass("primary")}>Coba lagi</button>
        <a href="/dashboard" className={buttonClass("outline")}>Ke Dasbor</a>
      </div>
    </div>
  );
}
