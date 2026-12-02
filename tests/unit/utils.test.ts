import { describe, expect, it } from "vitest";
import { getVideoEmbed } from "@/lib/video";
import { initials, percent, randomCode, safeRedirectPath, slugify, formatBytes } from "@/lib/utils";
import { dateToZonedInput, zonedInputToDate } from "@/lib/dates";
import { courseSchema, registerSchema, lessonSchema } from "@/lib/validation";

describe("getVideoEmbed", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
    ["https://youtu.be/dQw4w9WgXcQ?t=10", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
    ["https://vimeo.com/123456", "https://player.vimeo.com/video/123456"],
    ["https://drive.google.com/file/d/abc_DEF-123/view?usp=sharing", "https://drive.google.com/file/d/abc_DEF-123/preview"],
  ])("mengubah %s", (input, src) => {
    expect(getVideoEmbed(input)).toMatchObject({ kind: "iframe", src });
  });
  it("mendukung file video langsung", () => {
    expect(getVideoEmbed("https://cdn.example.com/video.mp4")).toEqual({ kind: "video", src: "https://cdn.example.com/video.mp4" });
  });
  it("mengembalikan null untuk URL yang tidak dikenali", () => {
    expect(getVideoEmbed("https://example.com/page")).toBeNull();
    expect(getVideoEmbed("")).toBeNull();
    expect(getVideoEmbed("javascript:alert(1)")).toBeNull();
  });
});

describe("utils", () => {
  it("slugify", () => {
    expect(slugify("Dasar-Dasar Tajwid: Level 1!")).toBe("dasar-dasar-tajwid-level-1");
    expect(slugify("  Bahasa Arab  ")).toBe("bahasa-arab");
    expect(slugify("Ça va très bien")).toBe("ca-va-tres-bien");
  });
  it("initials", () => {
    expect(initials("Ahmad Fauzi")).toBe("AF");
    expect(initials("Siti")).toBe("SI");
    expect(initials("Budi Santoso Putra")).toBe("BP");
  });
  it("safeRedirectPath mencegah open redirect", () => {
    expect(safeRedirectPath("/learn/x")).toBe("/learn/x");
    expect(safeRedirectPath("https://evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("//evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("/\\evil.com")).toBe("/dashboard");
    expect(safeRedirectPath(undefined)).toBe("/dashboard");
  });
  it("percent dan formatBytes", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(1, 0)).toBe(0);
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
  it("randomCode", () => {
    const code = randomCode(10);
    expect(code).toMatch(/^[A-Z2-9]{10}$/);
  });
});

describe("zona waktu", () => {
  it("mengonversi input datetime-local WIB ke UTC dan sebaliknya", () => {
    const d = zonedInputToDate("2026-12-10T23:59", "Asia/Jakarta");
    expect(d?.toISOString()).toBe("2026-12-10T16:59:00.000Z");
    expect(dateToZonedInput(d!, "Asia/Jakarta")).toBe("2026-12-10T23:59");
  });
  it("mendukung zona lain (WITA)", () => {
    expect(zonedInputToDate("2026-01-01T08:00", "Asia/Makassar")?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
  it("menolak format tidak valid", () => {
    expect(zonedInputToDate("bukan tanggal")).toBeNull();
  });
});

describe("validasi", () => {
  it("registrasi memeriksa konfirmasi kata sandi", () => {
    const r = registerSchema.safeParse({ name: "Ani", email: "ANI@Mail.com", password: "rahasia123", confirmPassword: "beda12345" });
    expect(r.success).toBe(false);
    const ok = registerSchema.safeParse({ name: "Ani", email: " ANI@Mail.com ", password: "rahasia123", confirmPassword: "rahasia123" });
    expect(ok.success && ok.data.email).toBe("ani@mail.com");
  });
  it("kursus menolak URL thumbnail berbahaya", () => {
    const base = { title: "Kursus Uji", summary: "Ringkasan kursus uji coba", level: "BEGINNER" };
    expect(courseSchema.safeParse({ ...base, thumbnailUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(courseSchema.safeParse({ ...base, thumbnailUrl: "https://img.example.com/a.png" }).success).toBe(true);
  });
  it("materi: angka opsional & checkbox", () => {
    const r = lessonSchema.parse({ title: "Materi", durationMinutes: "", isPreview: "on" });
    expect(r).toMatchObject({ durationMinutes: null, isPreview: true, videoUrl: null });
  });
});
