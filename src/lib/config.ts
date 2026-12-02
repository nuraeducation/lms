/** Konfigurasi aplikasi yang dibaca dari environment variable. */
export const appConfig = {
  name: process.env.APP_NAME || "Nura Education",
  tagline: "Bimbingan belajar Kelas X–XII, persiapan UTBK-SNBT, dan Sekolah Kedinasan.",
  url: process.env.APP_URL || "http://localhost:3000",
  timeZone: process.env.APP_TIMEZONE || "Asia/Jakarta",
  allowRegistration: (process.env.ALLOW_REGISTRATION ?? "true").toLowerCase() !== "false",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 20),
  /** Batas pendaftaran akun per jam dari satu alamat IP (siswa sering mendaftar bersamaan dari Wi-Fi yang sama). */
  registrationsPerHourPerIp: Number(process.env.REGISTRATION_LIMIT_PER_HOUR || 60),
  uploadDir: process.env.UPLOAD_DIR || "./storage/uploads",
};

export function cookieSecure(): boolean {
  const flag = process.env.COOKIE_SECURE;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return appConfig.url.startsWith("https://");
}
