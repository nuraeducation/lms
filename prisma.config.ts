import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Tidak memakai env() agar `prisma generate` tetap bisa berjalan saat build tanpa database.
    url: process.env.DATABASE_URL ?? "",
  },
});
