import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { AUDIT_RANGES, auditDateBounds, type AuditRange } from "@/server/services/audit-service";
import { staffSalesReport } from "@/server/services/staff-service";
import { StaffReportClient } from "./StaffReportClient";

export const dynamic = "force-dynamic";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export default async function StaffReportPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; branch?: string }> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/staff");
  const params = await searchParams;
  const range = (AUDIT_RANGES.some((item) => item.value === params.range) ? params.range : "month") as AuditRange;
  const from = isoDate.test(params.from || "") ? params.from! : "";
  const to = isoDate.test(params.to || "") ? params.to! : "";
  const { branches } = await currentBranch(user);
  const branch = branches.find((item) => item.id === params.branch)?.id ?? null;
  const rows = await staffSalesReport(prisma, auditDateBounds({ range, from, to }), branch);
  return <StaffReportClient rows={rows} filters={{ range, from, to, branch: branch || "" }} branches={branches.map((item) => ({ id: item.id, name: item.name }))} ranges={AUDIT_RANGES.map((item) => ({ value: item.value, label: item.label }))} />;
}
