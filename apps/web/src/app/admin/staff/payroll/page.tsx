import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { vnTodayIso } from "@/lib/store-settings";
import { PayrollClient } from "./PayrollClient";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const user = await requireAdminPageUser("finance:read", "/admin/staff/payroll");
  const { current } = await currentBranch(user);
  const payrolls = await prisma.payroll.findMany({ orderBy: [{ month: "desc" }, { createdAt: "desc" }], take: 120, include: { items: { orderBy: { userName: "asc" } } } });
  const creatorIds = [...new Set(payrolls.map((payroll) => payroll.createdById).filter((id): id is string => Boolean(id)))];
  const creators = new Map((await prisma.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true } })).map((row) => [row.id, row.name]));
  return (
    <PayrollClient
      canWrite={hasPermission(user, "finance:write")}
      branchId={current?.id || null}
      thisMonth={vnTodayIso().slice(0, 7)}
      rows={payrolls.map((payroll) => ({
        id: payroll.id,
        code: payroll.code,
        month: payroll.month,
        status: payroll.status,
        totalAmount: Number(payroll.totalAmount),
        paidAmount: Number(payroll.paidAmount),
        note: payroll.note,
        createdBy: (payroll.createdById && creators.get(payroll.createdById)) || "",
        createdAt: payroll.createdAt.toISOString(),
        finalizedAt: payroll.finalizedAt?.toISOString() || null,
        items: payroll.items.map((item) => ({
          id: item.id,
          userName: item.userName,
          salaryType: item.salaryType,
          salaryRate: Number(item.salaryRate),
          scheduledShifts: item.scheduledShifts,
          workedShifts: item.workedShifts,
          workedMinutes: item.workedMinutes,
          baseSalary: Number(item.baseSalary),
          overtimeMinutes: item.overtimeMinutes,
          overtimePay: Number(item.overtimePay),
          holidayShifts: item.holidayShifts,
          holidayPay: Number(item.holidayPay),
          allowance: Number(item.allowance),
          lateCount: item.lateCount,
          earlyCount: item.earlyCount,
          penalty: Number(item.penalty),
          fixedDeduction: Number(item.fixedDeduction),
          breakdown: (Array.isArray(item.breakdown) ? item.breakdown : []) as Array<{ kind: string; name: string; amount: number }>,
          commission: Number(item.commission),
          bonus: Number(item.bonus),
          deduction: Number(item.deduction),
          total: Number(item.total),
          paidAmount: Number(item.paidAmount),
          note: item.note,
        })),
      }))}
    />
  );
}
