import type { RecordStatus, UserRole } from "@prisma/client";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { AdminFormError } from "@/lib/admin-form";
import { redirectTo, redirectWithAdminError, requireAdminFormUser } from "@/lib/admin-api";
import { upsertAdminUser } from "@/server/services/admin-system-service";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const { user: admin, response } = await requireAdminFormUser(request, formData, "users:write", "/admin/users");
    if (!admin) return response;

    const mode = String(formData.get("mode") || "").trim();
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const roleVal = String(formData.get("role") || "SALES").trim();
    const statusVal = String(formData.get("status") || "ACTIVE").trim();

    const validRoles = ["ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTANT", "MARKETING"];
    const validStatuses = ["ACTIVE", "DRAFT", "HIDDEN", "ARCHIVED"];
    const safeRole = validRoles.includes(roleVal) ? roleVal : "SALES";
    const safeStatus = validStatuses.includes(statusVal) ? statusVal : "ACTIVE";

    if (!name || !email) throw new AdminFormError("VALIDATION_ERROR", "Thiếu tên hoặc email.");
    if (!["create", "update"].includes(mode)) throw new AdminFormError("VALIDATION_ERROR", "Thao tác không hợp lệ.");

    const id = String(formData.get("id") || "").trim();
    const password = String(formData.get("password") || "").trim();
    await prisma.$transaction((tx) => upsertAdminUser(tx, mode as "create" | "update", {
      name,
      email,
      role: safeRole as UserRole,
      status: safeStatus as RecordStatus,
      password,
    }, admin.id, id));

    return redirectTo(request, "/admin/users");
  } catch (error) {
    return redirectWithAdminError(request, "/admin/users", error);
  }
}
