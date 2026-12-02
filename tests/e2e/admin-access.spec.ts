import { expect, test } from "@playwright/test";
import { accounts, acceptDialogs, login, logout } from "./helpers";

test("halaman terlindungi mengarahkan ke login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/login/);
  const res = await page.request.get("/api/courses/abc/gradebook");
  expect(res.status()).toBe(401);
});

test("peserta tidak dapat membuka panel admin maupun area pengajar", async ({ page }) => {
  await login(page, accounts.student.email, accounts.student.password);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/dashboard\?denied=1/);
  await expect(page.getByText("Anda tidak memiliki akses")).toBeVisible();
  await page.goto("/teach");
  await expect(page).toHaveURL(/\/dashboard\?denied=1/);
});

test("login gagal menampilkan pesan galat", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#email").fill(accounts.student.email);
  await page.locator("#password").fill("salah-sandi");
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByText("Email atau kata sandi salah.")).toBeVisible();
  await expect(page.locator("#email")).toHaveValue(accounts.student.email);
});

test("admin membuat pengguna, mengubah peran, dan mengatur ulang kata sandi", async ({ page }) => {
  acceptDialogs(page);
  const email = `pengajar.${Date.now()}@contoh.id`;
  await login(page, accounts.admin.email, accounts.admin.password);

  await page.goto("/admin/users/new");
  await page.locator("#name").fill("Pengajar Baru Uji");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("awalan123");
  await page.getByRole("button", { name: "Buat Akun" }).click();
  await expect(page.getByText("Akun berhasil dibuat.")).toBeVisible();

  await page.locator("#role").selectOption("INSTRUCTOR");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByText("Data pengguna berhasil disimpan.")).toBeVisible();

  await page.locator("#password").fill("sandiBaru123");
  await page.getByRole("button", { name: "Atur Ulang" }).click();
  await expect(page.getByText("Kata sandi berhasil diatur ulang.")).toBeVisible();

  await page.goto(`/admin/users?q=${encodeURIComponent(email)}`);
  await expect(page.getByText(email)).toBeVisible();

  await logout(page);
  await login(page, email, "sandiBaru123");
  await expect(page.getByRole("link", { name: "Kelola Kursus" })).toBeVisible();
});
