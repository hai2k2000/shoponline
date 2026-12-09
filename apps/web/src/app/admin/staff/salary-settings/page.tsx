import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { isoFromVnDate } from "@/lib/store-settings";
import { payrollSettings, SALARY_TYPE_LABELS } from "@/server/services/payroll-service";
import { SalarySettingsClient } from "./SalarySettingsClient";

export const dynamic = "force-dynamic";

export default async function SalarySettingsPage() {
  const user = await requireAdminPageUser("finance:read", "/admin/staff/salary-settings");
  const [settings, holidays, components, users] = await Promise.all([
    payrollSettings(prisma),
    prisma.holiday.findMany({ orderBy: { date: "asc" } }),
    prisma.salaryComponent.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    prisma.user.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, salaryType: true, salaryRate: true } }),
  ]);
  return (
    <SalarySettingsClient
      canWrite={hasPermission(user, "finance:write")}
      settings={settings}
      holidays={holidays.map((row) => ({ id: row.id, date: isoFromVnDate(row.date), name: row.name, multiplier: Number(row.multiplier) }))}
      components={components.map((row) => ({ id: row.id, userId: row.userId, kind: row.kind, name: row.name, amount: Number(row.amount), per: row.per as "MONTH" | "WORKDAY" }))}
      users={users.map((row) => ({ id: row.id, name: row.name, salary: row.salaryType === "NONE" ? SALARY_TYPE_LABELS.NONE : `${SALARY_TYPE_LABELS[row.salaryType] || row.salaryType} ${Number(row.salaryRate).toLocaleString("vi-VN")}đ` }))}
    />
  );
}
