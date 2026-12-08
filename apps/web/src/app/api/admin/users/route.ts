import type { RecordStatus, UserRole } from "@/generated/prisma/client";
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
    const phone = formData.has("phone") ? String(formData.get("phone") || "").trim().slice(0, 20) || null : undefined;
    const rawPercent = formData.has("commissionPercent") ? Number(String(formData.get("commissionPercent") || "0").replace(",", ".")) : undefined;
    if (rawPercent !== undefined && (!Number.isFinite(rawPercent) || rawPercent < 0 || rawPercent > 100)) throw new AdminFormError("VALIDATION_ERROR", "% hoa hồng phải từ 0 đến 100.");
    const salaryType = formData.has("salaryType") ? String(formData.get("salaryType") || "NONE") : undefined;
    if (salaryType !== undefined && !["NONE", "SHIFT", "HOUR", "MONTH"].includes(salaryType)) throw new AdminFormError("VALIDATION_ERROR", "Kiểu lương không hợp lệ.");
    const rawRate = formData.has("salaryRate") ? Number(String(formData.get("salaryRate") || "0").replace(/[.,\s]/g, "")) : undefined;
    if (rawRate !== undefined && (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 10_000_000_000)) throw new AdminFormError("VALIDATION_ERROR", "Mức lương không hợp lệ.");
    if (phone && !/^[0-9+ .()-]{6,20}$/.test(phone)) throw new AdminFormError("VALIDATION_ERROR", "Số điện thoại không hợp lệ.");
    await prisma.$transaction((tx) => upsertAdminUser(tx, mode as "create" | "update", {
      name,
      email,
      role: safeRole as UserRole,
      status: safeStatus as RecordStatus,
      password,
      phone,
      commissionPercent: rawPercent === undefined ? undefined : Math.round(rawPercent * 100) / 100,
      salaryType,
      salaryRate: rawRate === undefined ? undefined : Math.round(salaryType === "NONE" ? 0 : rawRate),
    }, admin.id, id));

    return redirectTo(request, "/admin/users");
  } catch (error) {
    return redirectWithAdminError(request, "/admin/users", error);
  }
}
