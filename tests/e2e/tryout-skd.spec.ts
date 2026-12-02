import { expect, test } from "@playwright/test";
import { accounts, acceptDialogs, login } from "./helpers";

test("tryout SKD: skor per subtes, passing grade, dan peringkat", async ({ page }) => {
  acceptDialogs(page);
  const stamp = Date.now();
  await page.goto("/register");
  await page.locator("#name").fill(`Calon Taruna ${stamp}`);
  await page.locator("#email").fill(`taruna.${stamp}@contoh.id`);
  await page.locator("#gradeLevel").selectOption("ALUMNI");
  await page.locator("#password").fill("rahasia123");
  await page.locator("#confirmPassword").fill("rahasia123");
  await page.getByRole("button", { name: "Daftar", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/courses?program=persiapan-sekolah-kedinasan");
  await page.getByRole("link", { name: /Persiapan SKD Sekolah Kedinasan/ }).click();
  await page.getByRole("button", { name: "Daftar Kursus" }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Tryout Mini SKD" }).click();
  await expect(page.getByText("Batas nilai minimum per subtes")).toBeVisible();
  await page.getByRole("button", { name: "Mulai Kuis" }).click();

  const q = (text: string) => page.locator("fieldset").filter({ hasText: text });
  await q("disahkan oleh PPKI").getByLabel("18 Agustus 1945").check();
  await q("Bhinneka Tunggal Ika").getByLabel("Sutasoma").check();
  await q("2, 6, 18, 54").getByLabel("162", { exact: true }).check();
  await q("Rina adalah peserta").getByLabel("Rina membawa kartu ujian").check();
  await q("tugas kelompok").getByLabel("Mengajaknya berdiskusi untuk membagi tugas sesuai kemampuannya").check();
  // Pilihan dengan skor 1 → total TKP 6, di bawah batas minimum 8.
  await q("pekerjaan mendesak").getByLabel("Menolak karena sudah memiliki rencana pribadi").check();
  await page.getByRole("button", { name: "Kumpulkan Jawaban" }).click();

  await expect(page.getByText("Belum lulus: nilai subtes TKP di bawah batas minimum.")).toBeVisible();
  const table = page.locator("table").filter({ hasText: "Batas minimum" });
  await expect(table.getByRole("row", { name: /TWK\s+10\s+10\s+5\s+Memenuhi/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /TKP\s+6\s+10\s+8\s+Di bawah batas/ })).toBeVisible();
  await expect(page.getByText("skor 1").first()).toBeVisible();

  await page.getByRole("link", { name: "Kembali ke Kuis" }).click();
  await expect(page.getByText(/Peringkat Anda: \d+ dari \d+ peserta/)).toBeVisible();
  await expect(page.getByRole("cell", { name: /\(Anda\)/ })).toBeVisible();
});

test("pengajar membuat soal TKP berbobot dan batas nilai per subtes", async ({ page }) => {
  acceptDialogs(page);
  await login(page, accounts.instructor.email, accounts.instructor.password);
  await page.goto("/teach/courses/new");
  await page.locator("#title").fill(`Tryout SKD Uji ${Date.now()}`);
  await page.locator("#summary").fill("Kelas tryout SKD yang dibuat oleh pengujian otomatis.");
  await page.locator("#programId").selectOption({ label: "Persiapan Sekolah Kedinasan" });
  await page.locator("#subjectId").selectOption({ label: "SKD (TWK, TIU, TKP)" });
  await page.getByRole("button", { name: "Buat Kursus" }).click();
  await expect(page).toHaveURL(/\/curriculum/);

  await page.getByLabel("Jenis item").selectOption("quiz");
  await page.getByLabel("Judul item baru").fill("Tryout SKD 1");
  await page.getByRole("button", { name: "Tambah", exact: true }).click();
  await expect(page).toHaveURL(/\/quizzes\//);

  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Tambah Soal" }) });
  await form.locator("select[name=type]").selectOption("WEIGHTED");
  await form.locator("input[name=section]").fill("TKP");
  await form.locator("textarea[name=text]").fill("Rekan kerja Anda membuat kesalahan. Sikap Anda …");
  const texts = form.locator("input[name=optionText]");
  const answers = ["Membantunya memperbaiki", "Mengingatkannya", "Melapor ke atasan", "Membiarkan", "Menyalahkannya"];
  for (const [i, t] of answers.entries()) await texts.nth(i).fill(t);
  await expect(form.getByLabel("Skor pilihan 1")).toHaveValue("5");
  await expect(form.getByLabel("Skor pilihan 5")).toHaveValue("1");
  await form.getByRole("button", { name: "Tambah Soal" }).click();
  await expect(page.getByText("Soal ditambahkan.")).toBeVisible();
  await expect(page.getByText("TKP: 1 soal (5 poin)")).toBeVisible();
  // Tipe & subtes dipertahankan untuk soal berikutnya.
  await expect(form.locator("input[name=section]")).toHaveValue("TKP");

  await page.locator("#sectionMinimums").fill("TKP = 3");
  await page.getByLabel("Tampilkan peringkat peserta").check();
  await page.getByRole("button", { name: "Simpan Pengaturan" }).click();
  await expect(page.getByText("Pengaturan kuis disimpan.")).toBeVisible();

  await page.locator("#sectionMinimums").fill("TKP tiga");
  await page.getByRole("button", { name: "Simpan Pengaturan" }).click();
  await expect(page.getByText(/Format nilai minimum tidak valid/).first()).toBeVisible();
});
