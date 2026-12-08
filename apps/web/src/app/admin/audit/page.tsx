import { requireAdminPageUser } from "@/lib/admin-page";
import { ACTION_KINDS, SYSTEM_FEATURE, actionKindLabel, displayFeature, featureLabel, parseChanges } from "@/lib/activity-log";
import { AUDIT_PAGE_SIZE, AUDIT_RANGES, auditFilterOptions, auditQueryString, listAuditLogs, parseAuditFilters } from "@/server/services/audit-service";
import { AuditClient } from "./AuditClient";

export const dynamic = "force-dynamic";

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPageUser("system:read", "/admin/audit");
  const params = await searchParams;
  // Like KiotViet, the screen opens on today's activity; a search with no range looks across all time.
  const filters = parseAuditFilters(params, params.search && !params.range ? "all" : "today");
  const legacyEntityType = typeof params.entityType === "string" ? params.entityType : "";
  if (!filters.feature && legacyEntityType) filters.feature = legacyEntityType;

  const [{ total, rows }, options] = await Promise.all([listAuditLogs(filters), auditFilterOptions()]);
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  const features = [
    { value: SYSTEM_FEATURE, label: "Hệ thống (đăng nhập, đăng xuất)" },
    ...options.entityTypes.map((entityType) => ({ value: entityType, label: featureLabel(entityType) })).sort((a, b) => a.label.localeCompare(b.label, "vi")),
  ];

  return (
    <AuditClient
      filters={filters}
      total={total}
      page={Math.min(filters.page, pageCount)}
      pageCount={pageCount}
      baseQuery={auditQueryString(filters, { page: 1 })}
      allTimeQuery={auditQueryString(filters, { page: 1, range: "all" })}
      users={options.users.map((user) => ({ value: user.id, label: user.name || user.email }))}
      features={features}
      kinds={ACTION_KINDS.map((kind) => ({ value: kind.value, label: kind.label }))}
      ranges={AUDIT_RANGES.filter((range) => range.value !== "custom").map((range) => ({ value: range.value, label: range.label }))}
      rows={rows.map((row) => ({
        id: row.id,
        user: row.user?.name || row.user?.email || "Hệ thống",
        feature: displayFeature(row.action, row.entityType),
        kind: actionKindLabel(row.action),
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        description: row.description,
        ipAddress: row.ipAddress,
        changes: parseChanges(row.changes),
        createdAt: row.createdAt.toISOString(),
      }))}
    />
  );
}
