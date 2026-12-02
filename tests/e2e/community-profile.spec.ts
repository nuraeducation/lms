import { expect, test } from "@playwright/test";
import { accounts, acceptDialogs, login, logout } from "./helpers";

test("pengumuman pengajar & forum diskusi", async ({ page, browser }) => {
  acceptDialogs(page);
  const stamp = Date.now();
  const announcement = `Jadwal kelas daring ${stamp}`;
  const thread = `Pertanyaan tentang ikhfa ${stamp}`;

  await login(page, accounts.instructor.email, accounts.instructor.password);
  await page.goto("/teach");
  await page.getByRole("link", { name: /Dasar-Dasar Tajwid/ }).click();
  await page.getByRole("link", { name: "Pengumuman", exact: true }).click();
  await page.locator("#title").fill(announcement);
  await page.locator("#body").fill("Kelas daring diadakan **Sabtu pukul 08.00 WIB**.");
  await page.getByRole("button", { name: "Publikasikan" }).click();
  await expect(page.getByText(/Pengumuman dipublikasikan ke \d+ peserta/)).toBeVisible();

  const ctx = await browser.newContext();
  const student = await ctx.newPage();
  acceptDialogs(student);
  await login(student, accounts.student.email, accounts.student.password);
  await student.goto("/notifications");
  await expect(student.getByText(`Pengumuman: ${announcement}`)).toBeVisible();
  await student.goto("/learn/dasar-dasar-tajwid/announcements");
  await expect(student.getByRole("heading", { name: announcement })).toBeVisible();

  await student.goto("/learn/dasar-dasar-tajwid/discussions");
  await student.getByText("+ Mulai diskusi baru").click();
  await student.locator("#title").fill(thread);
  await student.locator("#body").fill("Apa perbedaan ikhfa dan idgham?");
  await student.getByRole("button", { name: "Kirim Diskusi" }).click();
  await expect(student.getByRole("heading", { name: thread })).toBeVisible();
  const threadUrl = student.url();

  await page.goto(threadUrl);
  await page.locator("#reply").fill("Ikhfa dibaca samar, sedangkan idgham dileburkan.");
  await page.getByRole("button", { name: "Kirim Balasan" }).click();
  await expect(page.getByText("Ikhfa dibaca samar, sedangkan idgham dileburkan.")).toBeVisible();
  await expect(page.locator("#reply")).toHaveValue("");

  await student.goto("/notifications");
  await expect(student.getByText(/membalas "Pertanyaan tentang ikhfa/)).toBeVisible();
  await ctx.close();
});

test("pengguna memperbarui profil dan mengganti kata sandi", async ({ page }) => {
  const stamp = Date.now();
  const email = `profil.${stamp}@contoh.id`;
  await page.goto("/register");
  await page.locator("#name").fill("Pengguna Profil");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("lama12345");
  await page.locator("#confirmPassword").fill("lama12345");
  await page.getByRole("button", { name: "Daftar", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/profile");
  await page.locator("#name").fill("Pengguna Profil Baru");
  await page.locator("#bio").fill("Senang belajar hal baru.");
  await page.getByRole("button", { name: "Simpan Profil" }).click();
  await expect(page.getByText("Profil berhasil diperbarui.")).toBeVisible();

  await page.locator("#currentPassword").fill("salah-sandi");
  await page.locator("#newPassword").fill("baru12345");
  await page.locator("#confirmPassword").fill("baru12345");
  await page.getByRole("button", { name: "Ubah Kata Sandi" }).click();
  await expect(page.getByText("Kata sandi saat ini salah.").first()).toBeVisible();

  await page.locator("#currentPassword").fill("lama12345");
  await page.getByRole("button", { name: "Ubah Kata Sandi" }).click();
  await expect(page.getByText(/Kata sandi berhasil diubah/)).toBeVisible();

  await logout(page);
  await login(page, email, "baru12345");
  await expect(page.getByRole("heading", { name: /Halo, Pengguna/ })).toBeVisible();
});
