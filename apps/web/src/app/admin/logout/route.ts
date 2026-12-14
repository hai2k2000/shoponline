import { NextResponse, type NextRequest } from "next/server";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (user) {
    await prisma.activityLog.create({
      data: { userId: user.id, action: "LOGOUT", entityType: "User", entityId: user.id, description: "Đăng xuất khỏi hệ thống" },
    });
  }
  await clearSessionCookie();
  const response = NextResponse.redirect(new URL("/admin/login", request.url), 303);
  // Xoá các trang bản mobile /m đã lưu để xem offline (Cache Storage, service worker) trên máy này.
  response.headers.set("Clear-Site-Data", '"cache", "storage"');
  return response;
}
