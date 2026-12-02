import Link from "next/link";
import { BookOpen, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress";
import { gradeLabel, type GradeKey } from "@/lib/labels";
import { CourseThumbnail } from "./course-thumbnail";

export type CourseCardData = {
  slug: string;
  title: string;
  summary: string;
  thumbnailUrl: string | null;
  gradeLevel: GradeKey | null;
  instructor: { name: string };
  program: { name: string } | null;
  subject: { name: string } | null;
  lessonCount?: number;
  studentCount?: number;
};

export function CourseCard({ course, href, progress }: { course: CourseCardData; href?: string; progress?: number }) {
  return (
    <Link
      href={href ?? `/courses/${course.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <CourseThumbnail title={course.title} url={course.thumbnailUrl} />
      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {course.program && <Badge tone="brand">{course.program.name}</Badge>}
          {course.gradeLevel && <Badge tone="accent">{gradeLabel[course.gradeLevel]}</Badge>}
          {course.subject && <Badge>{course.subject.name}</Badge>}
        </div>
        <h3 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-brand-700">{course.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-slate-500">{course.summary}</p>
        <div className="mt-auto pt-4">
          {typeof progress === "number" ? (
            <ProgressBar value={progress} showLabel />
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="truncate">{course.instructor.name}</span>
              <span className="flex items-center gap-3">
                {course.lessonCount !== undefined && (
                  <span className="flex items-center gap-1"><BookOpen className="size-3.5" />{course.lessonCount}</span>
                )}
                {course.studentCount !== undefined && (
                  <span className="flex items-center gap-1"><Users className="size-3.5" />{course.studentCount}</span>
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
