import { NextResponse, type NextRequest } from "next/server";
import { hasPermission } from "@/lib/admin-api";
import { getCurrentUser } from "@/lib/auth";
import { actionKindLabel, displayFeature, parseChanges, formatChangeValue } from "@/lib/activity-log";
import { csvExportResponse } from "@/lib/csv-export";
import { listAuditLogs, parseAuditFilters } from "@/server/services/audit-service";

const MAX_EXPORT_ROWS = 5000;

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "users:write")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Without an explicit range the export covers all time (keeps older deep links working).
  const filters = { ...parseAuditFilters(request.nextUrl.searchParams, "all"), page: 1 };
  const legacyEntityType = request.nextUrl.searchParams.get("entityType");
  if (!filters.feature && legacyEntityType) filters.feature = legacyEntityType;

  const { rows } = await listAuditLogs(filters, MAX_EXPORT_ROWS);

  const header = ["Thời gian", "Nhân viên", "Email", "Tính năng", "Thao tác", "Chi tiết", "Thay đổi", "Địa chỉ IP", "action", "entityType", "entityId", "logId"];
  const body = rows.map((row) => [
    row.createdAt.toISOString(),
    row.user?.name || "Hệ thống",
    row.user?.email || "",
    displayFeature(row.action, row.entityType),
    actionKindLabel(row.action),
    row.description || "",
    parseChanges(row.changes).map((change) => `${change.label}: ${formatChangeValue(change.from)} -> ${formatChangeValue(change.to)}`).join("; "),
    row.ipAddress || "",
    row.action,
    row.entityType,
    row.entityId || "",
    row.id,
  ]);
  return csvExportResponse("shoponline-audit", [header, ...body]);
}
