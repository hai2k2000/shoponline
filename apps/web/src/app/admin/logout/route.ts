import { redirect } from "next/navigation";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (user) {
    await prisma.activityLog.create({
      data: { userId: user.id, action: "LOGOUT", entityType: "User", entityId: user.id, description: "Đăng xuất khỏi hệ thống" },
    });
  }
  await clearSessionCookie();
  redirect("/admin/login");
}
