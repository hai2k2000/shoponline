import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { BRANCH_COOKIE, resolveBranch } from "@/server/services/branch-service";

/** Current working branch of the signed-in user (cookie choice if still allowed, else their first branch). */
export async function currentBranch(user: { id: string; role: string }) {
  const chosen = (await cookies()).get(BRANCH_COOKIE)?.value;
  return resolveBranch(prisma, user, chosen);
}
