import { AUDIT_RANGES, auditDateBounds, type AuditRange } from "@/server/services/audit-service";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export type ReportParams = { range?: string; from?: string; to?: string; branch?: string; view?: string };

/** Shared GET filters of the report pages: time range (VN days) and branch (must be one the user may use). */
export function reportFilters(params: ReportParams, branches: Array<{ id: string }>, defaultRange: AuditRange = "month") {
  const range = (AUDIT_RANGES.some((item) => item.value === params.range) ? params.range : defaultRange) as AuditRange;
  const from = isoDate.test(params.from || "") ? params.from! : "";
  const to = isoDate.test(params.to || "") ? params.to! : "";
  const branch = branches.find((item) => item.id === params.branch)?.id ?? null;
  return { range, from, to, branch, bounds: auditDateBounds({ range, from, to }), ranges: AUDIT_RANGES.map((item) => ({ value: item.value, label: item.label })) };
}
