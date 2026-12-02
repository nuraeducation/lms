import { gradeLabel } from "@/lib/labels";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { MarkdownEditor } from "@/components/markdown-editor";

type CourseDefaults = {
  title?: string;
  summary?: string;
  description?: string;
  gradeLevel?: string | null;
  programId?: string | null;
  subjectId?: string | null;
  enrollmentKey?: string | null;
};

type Option = { id: string; name: string };

export function CourseFields({
  programs,
  subjects,
  course = {},
}: {
  programs: Option[];
  subjects: Option[];
  course?: CourseDefaults;
}) {
  return (
    <>
      <Field label="Judul kursus" htmlFor="title">
        <Input id="title" name="title" defaultValue={course.title} required maxLength={150} placeholder="Contoh: Matematika Kelas X — Eksponen dan Logaritma" />
      </Field>
      <Field label="Ringkasan singkat" htmlFor="summary" hint="Ditampilkan pada kartu kursus di katalog (10–300 karakter).">
        <Textarea id="summary" name="summary" defaultValue={course.summary} rows={2} required maxLength={300} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Program" htmlFor="programId">
          <Select id="programId" name="programId" defaultValue={course.programId ?? ""}>
            <option value="">— Pilih program —</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Jenjang" htmlFor="gradeLevel">
          <Select id="gradeLevel" name="gradeLevel" defaultValue={course.gradeLevel ?? ""}>
            <option value="">Semua jenjang</option>
            {Object.entries(gradeLabel).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </Field>
        <Field label="Mata pelajaran / subtes" htmlFor="subjectId">
          <Select id="subjectId" name="subjectId" defaultValue={course.subjectId ?? ""}>
            <option value="">— Pilih mata pelajaran —</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Kode pendaftaran (opsional)" htmlFor="enrollmentKey" hint="Bagikan kode ini hanya kepada siswa terdaftar di bimbel. Kosongkan agar siapa pun dapat mendaftar.">
        <Input id="enrollmentKey" name="enrollmentKey" defaultValue={course.enrollmentKey ?? ""} maxLength={50} className="sm:max-w-xs" />
      </Field>
      <Field label="Deskripsi lengkap" name="description">
        <MarkdownEditor name="description" defaultValue={course.description ?? ""} rows={10} placeholder="Jelaskan tujuan, sasaran siswa, materi yang dibahas, dan jadwal (bila ada)…" />
      </Field>
    </>
  );
}
