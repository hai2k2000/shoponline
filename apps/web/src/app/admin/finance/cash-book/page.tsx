import type { CashFund, CashVoucherType } from "@/generated/prisma/client";
import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { vnTodayIso } from "@/lib/store-settings";
import { AUDIT_RANGES, auditDateBounds, type AuditRange } from "@/server/services/audit-service";
import { cashBalanceBefore, cashTotals, listCashEntries, PAYMENT_CATEGORIES, RECEIPT_CATEGORIES, signedAmount } from "@/server/services/cash-book-service";
import { CashBookClient } from "./CashBookClient";

export const dynamic = "force-dynamic";

type Params = { range?: string; from?: string; to?: string; fund?: string; type?: string; search?: string };
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export default async function CashBookPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireAdminPageUser("finance:read", "/admin/finance/cash-book");
  const params = await searchParams;
  const range = (AUDIT_RANGES.some((item) => item.value === params.range) ? params.range : "month") as AuditRange;
  const from = isoDate.test(params.from || "") ? params.from! : "";
  const to = isoDate.test(params.to || "") ? params.to! : "";
  const fund = params.fund === "CASH" || params.fund === "BANK" ? (params.fund as CashFund) : null;
  const type = params.type === "RECEIPT" || params.type === "PAYMENT" ? (params.type as CashVoucherType) : null;
  const search = (params.search || "").trim().slice(0, 100);

  const bounds = auditDateBounds({ range, from, to });
  const [allEntries, opening] = await Promise.all([listCashEntries(prisma, bounds), cashBalanceBefore(prisma, bounds.gte, fund)]);
  const fundEntries = allEntries.filter((entry) => !fund || entry.fund === fund);
  const totals = cashTotals(fundEntries, opening);
  const term = search.toLowerCase();
  const entries = fundEntries.filter(
    (entry) => (!type || entry.type === type) && (!term || [entry.code, entry.category, entry.partner, entry.note || ""].some((value) => value.toLowerCase().includes(term))),
  );

  return (
    <CashBookClient
      filters={{ range, from, to, fund: fund || "", type: type || "", search }}
      ranges={AUDIT_RANGES.map((item) => ({ value: item.value, label: item.label }))}
      entries={entries}
      totals={totals}
      netShown={entries.reduce((sum, entry) => sum + signedAmount(entry), 0)}
      canWrite={hasPermission(user, "finance:write")}
      today={vnTodayIso()}
      receiptCategories={RECEIPT_CATEGORIES}
      paymentCategories={PAYMENT_CATEGORIES}
    />
  );
}
