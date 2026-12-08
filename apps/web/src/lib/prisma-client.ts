import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

/**
 * Prisma 7 talks to Postgres through the `pg` driver adapter.
 * Shared by the app (src/lib/prisma.ts) and by seed/smoke scripts, which have no Next.js runtime.
 */
export function newPrismaClient(connectionString = process.env.DATABASE_URL) {
  // No check here: `next build` imports this without a database; like v6, it only fails on the first query.
  // v6 gave up on a new connection after 5s; pg waits forever by default.
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5_000 }) });
}

export { PrismaClient };
