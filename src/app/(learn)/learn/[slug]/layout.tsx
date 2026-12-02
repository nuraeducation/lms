import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import { loadLearnContext } from "@/lib/learn";
import { ProgressBar } from "@/components/ui/progress";
import { CurriculumSidebar } from "@/components/learn/curriculum-sidebar";
import { LogoMark } from "@/components/layout/logo";

export default async function LearnLayout({ children, params }: LayoutProps<"/learn/[slug]">) {
  const { slug } = await params;
  const { course, outline, progress, isManager, enrollment } = await loadLearnContext(slug);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white no-print">
        <div className="flex h-14 items-center gap-4 px-4">
          <Link href={isManager && !enrollment ? `/teach/courses/${course.id}` : "/my-courses"} className="flex items-center gap-2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Kembali">
            <ArrowLeft className="size-5" />
          </Link>
          <LogoMark className="hidden size-7 sm:block" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 sm:text-base">{course.title}</p>
          {isManager && !enrollment ? (
            <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
              <Eye className="size-3.5" /> Mode pratinjau pengajar
            </span>
          ) : (
            <div className="hidden w-56 sm:block">
              <ProgressBar value={progress.percent} showLabel />
            </div>
          )}
        </div>
      </header>
      <div className="lg:grid lg:grid-cols-[300px_1fr]">
        <aside className="border-r border-slate-200 bg-white lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto no-print">
          <CurriculumSidebar slug={course.slug} outline={outline} />
        </aside>
        <main className="min-w-0 px-4 py-6 sm:px-8 lg:py-8">
          <div className="mx-auto max-w-4xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
