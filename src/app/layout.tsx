import type { Metadata, Viewport } from "next";
import { appConfig } from "@/lib/config";
import "./globals.css";

// Seluruh halaman bergantung pada data & sesi pengguna, jadi selalu dirender saat request
// (build tidak membutuhkan koneksi database).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: `${appConfig.name} — Learning Management System`,
    template: `%s · ${appConfig.name}`,
  },
  description: `Platform pembelajaran daring ${appConfig.name}. ${appConfig.tagline}`,
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#146d5e",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
