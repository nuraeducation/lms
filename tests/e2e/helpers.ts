import { expect, type Page } from "@playwright/test";

export const accounts = {
  admin: { email: "admin@nura.education", password: process.env.SEED_ADMIN_PASSWORD || "Admin123!" },
  instructor: { email: "pengajar@nura.education", password: "Pengajar123!" },
  student: { email: "siswa@nura.education", password: "Siswa123!" },
};

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/);
}

export function acceptDialogs(page: Page) {
  page.on("dialog", (dialog) => dialog.accept());
}
