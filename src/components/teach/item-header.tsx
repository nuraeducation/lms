import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { deleteModuleItem } from "@/actions/curriculum";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";

export function ItemHeader({
  courseId,
  kind,
  id,
  label,
  title,
  actions,
}: {
  courseId: string;
  kind: "lesson" | "quiz" | "assignment";
  id: string;
  label: string;
  title: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <Link href={`/teach/courses/${courseId}/curriculum`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> Kembali ke kurikulum
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <ConfirmForm action={deleteModuleItem.bind(null, kind, id)} confirmMessage={`Hapus ${label.toLowerCase()} "${title}"? Tindakan ini tidak dapat dibatalkan.`}>
            <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50"><Trash2 className="size-4" /> Hapus</SubmitButton>
          </ConfirmForm>
        </div>
      </div>
    </div>
  );
}
