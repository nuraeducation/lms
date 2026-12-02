import { expect, request, test } from "@playwright/test";
import { accounts, acceptDialogs, login } from "./helpers";

test("peserta baru: daftar akun → belajar → kuis → tugas → sertifikat → dinilai pengajar", async ({ page, browser }) => {
  acceptDialogs(page);
  const stamp = Date.now();
  const email = `peserta.${stamp}@contoh.id`;
  const name = `Peserta Uji ${stamp}`;

  await test.step("beranda & katalog terbuka untuk publik", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Belajar terarah bersama/ })).toBeVisible();
    await page.goto("/courses?q=tajwid");
    await expect(page.getByRole("link", { name: /Dasar-Dasar Tajwid/ })).toBeVisible();
  });

  await test.step("registrasi akun baru", async () => {
    await page.goto("/register");
    await page.locator("#name").fill(name);
    await page.locator("#email").fill(email);
    await page.locator("#password").fill("rahasia123");
    await page.locator("#confirmPassword").fill("rahasia123");
    await page.getByRole("button", { name: "Daftar", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: /Halo, Peserta/ })).toBeVisible();
  });

  await test.step("mendaftar kursus", async () => {
    await page.goto("/courses/dasar-dasar-tajwid");
    await page.getByRole("button", { name: "Daftar Kursus" }).click();
    await expect(page).toHaveURL(/\/learn\/dasar-dasar-tajwid$/);
    await expect(page.getByText("0 dari 5 item selesai")).toBeVisible();
  });

  await test.step("menyelesaikan seluruh materi", async () => {
    for (const lesson of ["Apa itu Tajwid?", "Makharijul Huruf", "Izhar, Idgham, Iqlab, dan Ikhfa"]) {
      await page.getByRole("navigation").getByRole("link", { name: lesson }).click();
      await expect(page.getByRole("heading", { level: 1, name: lesson }).first()).toBeVisible();
      await page.getByRole("button", { name: "Tandai Selesai" }).click();
      await expect(page.getByText("Materi selesai")).toBeVisible();
    }
  });

  await test.step("mengerjakan kuis hingga lulus", async () => {
    await page.getByRole("navigation").getByRole("link", { name: "Kuis: Pengenalan Tajwid" }).click();
    await page.getByRole("button", { name: "Mulai Kuis" }).click();
    await expect(page).toHaveURL(/\/attempts\//);
    const q = (text: string) => page.locator("fieldset").filter({ hasText: text });
    await q("secara bahasa").getByLabel("Memperindah / membaguskan").check();
    await q("fardhu").getByLabel("Benar").check();
    const multi = q("pilih semua yang benar");
    await multi.getByLabel("Al-Halq (tenggorokan)").check();
    await multi.getByLabel("Asy-Syafatain (dua bibir)").check();
    await multi.getByLabel("Al-Lisan (lidah)").check();
    await q("keluar dari makhraj").getByLabel("Asy-Syafatain (dua bibir)").check();
    await page.getByRole("button", { name: "Kumpulkan Jawaban" }).click();
    await expect(page.getByText("Selamat, Anda lulus!")).toBeVisible();
    await expect(page.getByText("Skor 4 dari 4 poin")).toBeVisible();
  });

  await test.step("mengumpulkan tugas", async () => {
    await page.getByRole("navigation").getByRole("link", { name: "Tugas: Identifikasi Hukum Bacaan" }).click();
    await page.locator("#content").fill("1. مِنْ رَبِّهِمْ — Idgham bighunnah karena nun sukun bertemu ra.");
    await page.locator("#file").setInputFiles({ name: "jawaban.txt", mimeType: "text/plain", buffer: Buffer.from("Jawaban tugas tajwid") });
    await page.getByRole("button", { name: "Kumpulkan" }).click();
    await expect(page.getByText("Tugas berhasil dikumpulkan.")).toBeVisible();
    await expect(page.getByText("Menunggu penilaian")).toBeVisible();

    // File dapat diunduh pemiliknya, tetapi tidak oleh pengunjung anonim.
    const fileHref = await page.getByRole("link", { name: /jawaban\.txt/ }).getAttribute("href");
    expect(fileHref).toMatch(/^\/api\/files\//);
    const own = await page.request.get(fileHref!);
    expect(own.status()).toBe(200);
    expect(await own.text()).toBe("Jawaban tugas tajwid");
    const anon = await request.newContext({ baseURL: test.info().project.use.baseURL });
    expect((await anon.get(fileHref!)).status()).toBe(403);
    await anon.dispose();
  });

  await test.step("kursus selesai & sertifikat terbit", async () => {
    await page.goto("/learn/dasar-dasar-tajwid");
    await expect(page.getByText("Selamat! Anda telah menyelesaikan kursus ini.")).toBeVisible();
    const href = await page.getByRole("link", { name: "Lihat Sertifikat" }).getAttribute("href");
    expect(href).toMatch(/^\/certificate\/NURA-/);
    await page.goto(href!);
    await expect(page.getByText("Sertifikat Kelulusan")).toBeVisible();
    await expect(page.getByText(name)).toBeVisible();
    await page.goto("/my-certificates");
    await expect(page.getByText("Dasar-Dasar Tajwid")).toBeVisible();
  });

  await test.step("pengajar menilai tugas", async () => {
    const ctx = await browser.newContext();
    const teacher = await ctx.newPage();
    acceptDialogs(teacher);
    await login(teacher, accounts.instructor.email, accounts.instructor.password);
    await teacher.goto("/teach");
    await teacher.getByRole("link", { name: /Dasar-Dasar Tajwid/ }).click();
    await teacher.getByRole("link", { name: "Tugas: Identifikasi Hukum Bacaan" }).first().click();
    await teacher.getByRole("link", { name }).click();
    await expect(teacher.getByRole("link", { name: /jawaban\.txt/ })).toBeVisible();
    await teacher.locator("#grade").fill("90");
    await teacher.locator("#feedback").fill("Bagus sekali, pertahankan!");
    await teacher.getByRole("button", { name: "Simpan Nilai" }).click();
    await expect(teacher.getByText("Nilai berhasil disimpan")).toBeVisible();
    await ctx.close();
  });

  await test.step("peserta melihat nilai & notifikasi", async () => {
    await page.goto("/grades");
    await expect(page.getByRole("cell", { name: "90 / 100" })).toBeVisible();
    await page.goto("/notifications");
    await expect(page.getByText(/telah dinilai/)).toBeVisible();
    await expect(page.getByText("Selamat! Sertifikat Anda telah terbit")).toBeVisible();
  });
});
