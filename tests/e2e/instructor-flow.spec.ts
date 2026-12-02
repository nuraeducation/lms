import { expect, test } from "@playwright/test";
import { accounts, acceptDialogs, login } from "./helpers";

test("pengajar membuat kursus lengkap lalu menerbitkannya", async ({ page }) => {
  acceptDialogs(page);
  const title = `Kursus Uji ${Date.now()}`;
  await login(page, accounts.instructor.email, accounts.instructor.password);

  await test.step("membuat kursus", async () => {
    await page.goto("/teach/courses/new");
    await page.locator("#title").fill(title);
    await page.locator("#summary").fill("Kursus ini dibuat oleh pengujian otomatis end-to-end.");
    await page.getByRole("button", { name: "Buat Kursus" }).click();
    await expect(page).toHaveURL(/\/curriculum\?created=1/);
    await expect(page.getByText("Kursus berhasil dibuat!")).toBeVisible();
  });
  const courseUrl = page.url().replace(/\/curriculum.*$/, "");

  await test.step("menambah & mengisi materi", async () => {
    await page.getByLabel("Judul item baru").fill("Materi Pembuka");
    await page.getByRole("button", { name: "Tambah", exact: true }).click();
    await expect(page).toHaveURL(/\/lessons\//);
    await page.locator("#videoUrl").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await page.locator("textarea[name=content]").fill("# Selamat datang\n\nIni adalah **materi pembuka**.");
    await page.locator("#attachment").setInputFiles({ name: "modul-1.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% uji\n") });
    await page.getByRole("button", { name: "Simpan Materi" }).click();
    await expect(page.getByText("Materi berhasil disimpan.")).toBeVisible();
    await expect(page.getByRole("link", { name: /modul-1\.pdf/ })).toBeVisible();

    // Tipe file berbahaya ditolak.
    await page.locator("#attachment").setInputFiles({ name: "skrip.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") });
    await page.getByRole("button", { name: "Simpan Materi" }).click();
    await expect(page.getByText(/Tipe file \.html tidak diizinkan/)).toBeVisible();
  });

  await test.step("menambah kuis dengan soal lalu menerbitkannya", async () => {
    await page.goto(`${courseUrl}/curriculum`);
    await page.getByLabel("Jenis item").selectOption("quiz");
    await page.getByLabel("Judul item baru").fill("Kuis Pembuka");
    await page.getByRole("button", { name: "Tambah", exact: true }).click();
    await expect(page).toHaveURL(/\/quizzes\//);

    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Tambah Soal" }) });
    await form.locator("textarea[name=text]").fill("Berapakah 2 + 2?");
    const options = form.locator("input[name=optionText]");
    await options.nth(0).fill("3");
    await options.nth(1).fill("4");
    await options.nth(2).fill("5");
    await options.nth(3).fill("22");
    await form.getByLabel("Tandai pilihan 2 sebagai benar").check();
    await form.getByRole("button", { name: "Tambah Soal" }).click();
    await expect(page.getByText("Soal ditambahkan.")).toBeVisible();
    await expect(page.getByText("Berapakah 2 + 2?").first()).toBeVisible();

    await page.getByRole("button", { name: "Terbitkan Kuis" }).click();
    await expect(page.getByRole("button", { name: "Sembunyikan" })).toBeVisible();
  });

  await test.step("menerbitkan kursus dan tampil di katalog", async () => {
    await page.getByRole("button", { name: "Terbitkan", exact: true }).click();
    await expect(page.getByRole("button", { name: "Jadikan Draf" })).toBeVisible();
    await page.goto(`/courses?q=${encodeURIComponent(title)}`);
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  });

  await test.step("pratinjau ruang belajar sebagai pengajar", async () => {
    await page.goto(`${courseUrl}/curriculum`);
    await page.getByRole("link", { name: "Pratinjau" }).click();
    await expect(page.getByText("Mode pratinjau pengajar")).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Materi Pembuka" }).click();
    await expect(page.getByRole("heading", { name: "Selamat datang" })).toBeVisible();
    await expect(page.locator("iframe[src*='youtube-nocookie.com/embed/dQw4w9WgXcQ']")).toBeVisible();
    await expect(page.getByRole("link", { name: /modul-1\.pdf/ })).toBeVisible();
  });
});
