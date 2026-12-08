import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { AUDIT_RANGES, auditDateBounds, type AuditRange } from "@/server/services/audit-service";
import { shiftSummary, type ShiftSummary } from "@/server/services/staff-service";
import { ShiftsClient } from "./ShiftsClient";

export const dynamic = "force-dynamic";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; branch?: string }> }) {
  const user = await requireAdminPageUser("finance:read", "/admin/staff/shifts");
  const params = await searchParams;
  const range = (AUDIT_RANGES.some((item) => item.value === params.range) ? params.range : "7d") as AuditRange;
  const from = isoDate.test(params.from || "") ? params.from! : "";
  const to = isoDate.test(params.to || "") ? params.to! : "";
  const bounds = auditDateBounds({ range, from, to });
  const { branches } = await currentBranch(user);
  const branch = branches.find((item) => item.id === params.branch)?.id ?? null;
  // Open shifts always show, whatever the range, so none is forgotten.
  const shifts = await prisma.cashierShift.findMany({
    where: { OR: [{ status: "OPEN" }, { openedAt: bounds }], ...(branch ? { branchId: branch } : {}) },
    orderBy: { openedAt: "desc" },
    take: 500,
    include: { user: { select: { name: true } }, branch: { select: { name: true } } },
  });
  const now = new Date();
  const rows = await Promise.all(shifts.map(async (shift) => {
    const live = shift.status === "OPEN" ? await shiftSummary(prisma, shift, now) : null;
    const summary = (live?.summary ?? shift.summary ?? null) as ShiftSummary | null;
    const expected = live ? live.expectedCash : shift.expectedCash === null ? null : Number(shift.expectedCash);
    return {
      id: shift.id,
      userName: shift.user.name,
      branchName: shift.branch?.name ?? null,
      status: shift.status,
      openedAt: shift.openedAt.toISOString(),
      closedAt: shift.closedAt?.toISOString() || null,
      openingCash: Number(shift.openingCash),
      expectedCash: expected,
      countedCash: shift.countedCash === null ? null : Number(shift.countedCash),
      orders: summary?.orders ?? 0,
      revenue: summary?.revenue ?? 0,
      cashIn: summary?.cashIn ?? 0,
      cashOut: summary?.cashOut ?? 0,
      note: shift.note,
    };
  }));
  return <ShiftsClient rows={rows} canClose={hasPermission(user, "finance:write")} filters={{ range, from, to, branch: branch || "" }} branches={branches.map((item) => ({ id: item.id, name: item.name }))} ranges={AUDIT_RANGES.map((item) => ({ value: item.value, label: item.label }))} />;
}
