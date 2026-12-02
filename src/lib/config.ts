/** Konfigurasi aplikasi yang dibaca dari environment variable. */
export const appConfig = {
  name: process.env.APP_NAME || "Nura Education",
  tagline: "Belajar lebih terarah, tumbuh lebih bermakna.",
  url: process.env.APP_URL || "http://localhost:3000",
  timeZone: process.env.APP_TIMEZONE || "Asia/Jakarta",
  allowRegistration: (process.env.ALLOW_REGISTRATION ?? "true").toLowerCase() !== "false",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 20),
  uploadDir: process.env.UPLOAD_DIR || "./storage/uploads",
};

export function cookieSecure(): boolean {
  const flag = process.env.COOKIE_SECURE;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return appConfig.url.startsWith("https://");
}
