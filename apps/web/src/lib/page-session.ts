import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export async function requireActivePageSession(nextPath: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/admin/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}
