import type { Prisma } from "@/generated/prisma/client";
import { ACTION_KINDS, SYSTEM_FEATURE, actionKind, type ActionKind } from "@/lib/activity-log";
import { prisma } from "@/lib/prisma";

// Store operates in Vietnam (UTC+7, no DST); day boundaries follow local time.
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const AUDIT_RANGES = [
  { value: "today", label: "Hôm nay" },
  { value: "yesterday", label: "Hôm qua" },
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "month", label: "Tháng này" },
  { value: "lastMonth", label: "Tháng trước" },
  { value: "all", label: "Toàn thời gian" },
  { value: "custom", label: "Tùy chọn" },
] as const;

export type AuditRange = (typeof AUDIT_RANGES)[number]["value"];

export type AuditFilters = {
  search: string;
  userId: string;
  feature: string;
  kind: ActionKind | "";
  range: AuditRange;
  from: string;
  to: string;
  page: number;
};

type ParamSource = { get(name: string): string | null } | Record<string, string | string[] | undefined>;

function read(source: ParamSource, key: string) {
  if (typeof (source as { get?: unknown }).get === "function") return ((source as { get(name: string): string | null }).get(key) || "").trim();
  const value = (source as Record<string, string | string[] | undefined>)[key];
  return (Array.isArray(value) ? value[0] || "" : value || "").trim();
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export function parseAuditFilters(source: ParamSource, defaultRange: AuditRange): AuditFilters {
  const rangeValue = read(source, "range");
  const kindValue = read(source, "kind");
  const from = read(source, "from");
  const to = read(source, "to");
  return {
    search: read(source, "search").slice(0, 120),
    userId: read(source, "user"),
    feature: read(source, "feature"),
    kind: ACTION_KINDS.some((item) => item.value === kindValue) ? (kindValue as ActionKind) : "",
    range: AUDIT_RANGES.some((item) => item.value === rangeValue) ? (rangeValue as AuditRange) : defaultRange,
    from: isoDate.test(from) ? from : "",
    to: isoDate.test(to) ? to : "",
    page: Math.max(1, Number.parseInt(read(source, "page"), 10) || 1),
  };
}

function vnDayStart(date: Date) {
  const local = new Date(date.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - VN_OFFSET_MS);
}

function vnMonthStart(date: Date, monthDelta = 0) {
  const local = new Date(date.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + monthDelta, 1) - VN_OFFSET_MS);
}

function vnDateFromIso(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - VN_OFFSET_MS);
}

export function auditDateBounds(filters: Pick<AuditFilters, "range" | "from" | "to">, now = new Date()): { gte?: Date; lt?: Date } {
  const today = vnDayStart(now);
  switch (filters.range) {
    case "today":
      return { gte: today, lt: new Date(today.getTime() + DAY_MS) };
    case "yesterday":
      return { gte: new Date(today.getTime() - DAY_MS), lt: today };
    case "7d":
      return { gte: new Date(today.getTime() - 6 * DAY_MS), lt: new Date(today.getTime() + DAY_MS) };
    case "30d":
      return { gte: new Date(today.getTime() - 29 * DAY_MS), lt: new Date(today.getTime() + DAY_MS) };
    case "month":
      return { gte: vnMonthStart(now), lt: vnMonthStart(now, 1) };
    case "lastMonth":
      return { gte: vnMonthStart(now, -1), lt: vnMonthStart(now) };
    case "custom":
      return {
        gte: filters.from ? vnDateFromIso(filters.from) : undefined,
        lt: filters.to ? new Date(vnDateFromIso(filters.to).getTime() + DAY_MS) : undefined,
      };
    default:
      return {};
  }
}

async function actionsForKind(kind: ActionKind) {
  const groups = await prisma.activityLog.groupBy({ by: ["action"] });
  return groups.map((group) => group.action).filter((action) => actionKind(action) === kind);
}

export async function buildAuditWhere(filters: AuditFilters): Promise<Prisma.ActivityLogWhereInput> {
  const and: Prisma.ActivityLogWhereInput[] = [];
  const bounds = auditDateBounds(filters);
  if (bounds.gte || bounds.lt) and.push({ createdAt: bounds });
  if (filters.userId) and.push({ userId: filters.userId });
  if (filters.feature === SYSTEM_FEATURE) and.push({ action: { in: ["LOGIN", "LOGOUT"] } });
  else if (filters.feature) and.push({ entityType: filters.feature, action: { notIn: ["LOGIN", "LOGOUT"] } });
  if (filters.kind) and.push({ action: { in: await actionsForKind(filters.kind) } });
  if (filters.search) {
    const contains = { contains: filters.search, mode: "insensitive" as const };
    and.push({
      OR: [
        { description: contains },
        { action: contains },
        { entityType: contains },
        { entityId: contains },
        { ipAddress: contains },
        { user: { is: { OR: [{ name: contains }, { email: contains }] } } },
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

export const AUDIT_PAGE_SIZE = 20;

export async function listAuditLogs(filters: AuditFilters, take = AUDIT_PAGE_SIZE) {
  const where = await buildAuditWhere(filters);
  const [total, rows] = await Promise.all([
    prisma.activityLog.count({ where }),
    prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filters.page - 1) * take,
      take,
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  return { total, rows };
}

export async function auditFilterOptions() {
  const [users, entityGroups] = await Promise.all([
    prisma.user.findMany({ where: { activityLogs: { some: {} } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.activityLog.groupBy({ by: ["entityType"] }),
  ]);
  return { users, entityTypes: entityGroups.map((group) => group.entityType) };
}

export function auditQueryString(filters: AuditFilters, overrides: Partial<Record<keyof AuditFilters, string | number>> = {}) {
  const merged = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (merged.search) params.set("search", String(merged.search));
  if (merged.userId) params.set("user", String(merged.userId));
  if (merged.feature) params.set("feature", String(merged.feature));
  if (merged.kind) params.set("kind", String(merged.kind));
  params.set("range", String(merged.range));
  if (merged.range === "custom") {
    if (merged.from) params.set("from", String(merged.from));
    if (merged.to) params.set("to", String(merged.to));
  }
  if (Number(merged.page) > 1) params.set("page", String(merged.page));
  return params.toString();
}
