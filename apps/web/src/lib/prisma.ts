import { newPrismaClient, type PrismaClient } from "@/lib/prisma-client";
import { clientIpFromHeaders } from "@/lib/activity-log";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Reads the caller IP of the current request, if any. Outside a Next.js request
// (seed/smoke scripts) `headers()` throws, so we fall back to null.
async function currentRequestIp() {
  try {
    const { headers } = await import("next/headers");
    return clientIpFromHeaders(await headers());
  } catch {
    return null;
  }
}

function createPrismaClient() {
  const client = newPrismaClient().$extends({
    query: {
      activityLog: {
        async create({ args, query }) {
          if (args.data && !("ipAddress" in args.data && args.data.ipAddress)) {
            const ipAddress = await currentRequestIp();
            if (ipAddress) args.data = { ...args.data, ipAddress };
          }
          return query(args);
        },
      },
    },
  });
  // Keep the plain PrismaClient type so `Prisma.TransactionClient` signatures across services stay unchanged.
  return client as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
