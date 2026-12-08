import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 6 loaded .env by itself; keep that for local and VPS runs (variables already set win).
config({ path: [".env", "../../.env"], quiet: true });

// The CLI (migrate, db seed) takes the URL from here; `prisma generate` does not need one.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
