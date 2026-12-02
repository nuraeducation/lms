import { levelLabel } from "@/lib/labels";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { MarkdownEditor } from "@/components/markdown-editor";

type CourseDefaults = {
  title?: string;
  summary?: string;
  description?: string;
  level?: string;
  categoryId?: string | null;
  enrollmentKey?: string | null;
};

export function CourseFields({ categories, course = {} }: { categories: { id: string; name: string }[]; course?: CourseDefaults }) {
  return (
    <>
      <Field label="Judul kursus" htmlFor="title">
        <Input id="title" name="title" defaultValue={course.title} required maxLength={150} placeholder="Contoh: Dasar-Dasar Tajwid" />
      </Field>
      <Field label="Ringkasan singkat" htmlFor="summary" hint="Ditampilkan pada kartu kursus di katalog (10–300 karakter).">
        <Textarea id="summary" name="summary" defaultValue={course.summary} rows={2} required maxLength={300} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Kategori" htmlFor="categoryId">
          <Select id="categoryId" name="categoryId" defaultValue={course.categoryId ?? ""}>
            <option value="">— Tanpa kategori —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Level" htmlFor="level">
          <Select id="level" name="level" defaultValue={course.level ?? "BEGINNER"}>
            {Object.entries(levelLabel).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </Field>
        <Field label="Kode pendaftaran (opsional)" htmlFor="enrollmentKey" hint="Kosongkan agar siapa pun dapat mendaftar.">
          <Input id="enrollmentKey" name="enrollmentKey" defaultValue={course.enrollmentKey ?? ""} maxLength={50} />
        </Field>
      </div>
      <Field label="Deskripsi lengkap" name="description">
        <MarkdownEditor name="description" defaultValue={course.description ?? ""} rows={10} placeholder="Jelaskan tujuan, target peserta, dan apa yang akan dipelajari…" />
      </Field>
    </>
  );
}
