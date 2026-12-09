import type { CashFund, CashVoucherType, Prisma, PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { assertPeriodOpen } from "@/server/services/period-lock";

/**
 * Sổ quỹ kiểu KiotViet. Phiếu thu/chi được ghép từ:
 * - Thu tiền đơn hàng (PaymentTransaction), hoàn tiền khách (RefundTransaction),
 * - Chi phí (Expense đang hoạt động), NCC hoàn tiền trả hàng nhập (StockDocument),
 * - Phiếu thu/chi lập tay và phiếu tự sinh khi thanh toán công nợ (CashVoucher).
 * Không lưu trùng dữ liệu: mỗi khoản tiền chỉ có một nguồn.
 */

export type CashSource = "ORDER_PAYMENT" | "REFUND" | "EXPENSE" | "SUPPLIER_RETURN" | "VOUCHER";

export type CashEntry = {
  id: string;
  code: string;
  source: CashSource;
  type: CashVoucherType;
  fund: CashFund;
  category: string;
  partner: string;
  amount: number;
  occurredAt: string;
  note: string | null;
  createdBy: string;
  cancelled: boolean;
  cancellable: boolean;
  link: string | null;
};

export type CashTotals = { opening: number; receipts: number; payments: number; closing: number };

export const RECEIPT_CATEGORIES = ["Thu khác", "Khách trả nợ", "Góp vốn", "Số dư đầu kỳ"];
export const PAYMENT_CATEGORIES = ["Chi khác", "Trả nợ nhà cung cấp", "Chi trả lương", "Chi phí vận hành", "Rút vốn"];

export const FUND_LABELS: Record<CashFund, string> = { CASH: "Tiền mặt", BANK: "Ngân hàng" };

/** CASH stays in the drawer; transfers, cards and COD land in the bank account. */
export function fundFromMethod(method: string | null | undefined): CashFund {
  return (method || "CASH").toUpperCase() === "CASH" ? "CASH" : "BANK";
}

type Bounds = { gte?: Date; lt?: Date };
/** Phương thức không đi qua quỹ (xem pos-service NON_CASH_METHODS). */
const NON_CASH = ["DEPOSIT", "EXCHANGE"];
type Db = PrismaClient | Prisma.TransactionClient;

export async function listCashEntries(db: Db, bounds: Bounds): Promise<CashEntry[]> {
  const range = bounds.gte || bounds.lt ? bounds : undefined;
  const [payments, refunds, expenses, returns, vouchers, users] = await Promise.all([
    db.paymentTransaction.findMany({
      // Trừ tiền cọc (DEPOSIT) đã vào quỹ bằng phiếu thu cọc; đổi hàng (EXCHANGE) chỉ là bù trừ giữa hai hóa đơn.
      where: { method: { notIn: NON_CASH }, ...(range ? { createdAt: range } : {}) },
      include: { order: { select: { orderCode: true, customer: { select: { name: true } } } } },
    }),
    db.refundTransaction.findMany({
      where: { method: { notIn: NON_CASH }, ...(range ? { createdAt: range } : {}) },
      include: { order: { select: { orderCode: true, customer: { select: { name: true } } } } },
    }),
    db.expense.findMany({ where: { status: { not: "ARCHIVED" }, ...(range ? { createdAt: range } : {}) } }),
    db.stockDocument.findMany({
      where: { type: "SUPPLIER_RETURN", status: "COMPLETED", refundAmount: { gt: 0 }, ...(range ? { completedAt: range } : {}) },
      include: { supplier: { select: { name: true } } },
    }),
    db.cashVoucher.findMany({ where: range ? { occurredAt: range } : {} }),
    db.user.findMany({ select: { id: true, name: true } }),
  ]);
  const userName = (id: string | null | undefined) => (id && users.find((row) => row.id === id)?.name) || "-";

  const entries: CashEntry[] = [
    ...payments.map((row) => ({
      id: row.id,
      code: `TT${row.order.orderCode}`,
      source: "ORDER_PAYMENT" as const,
      type: "RECEIPT" as const,
      fund: fundFromMethod(row.method),
      category: "Thu tiền đơn hàng",
      partner: row.order.customer?.name || "Khách lẻ",
      amount: Number(row.amount),
      occurredAt: row.createdAt.toISOString(),
      note: row.note || row.reference,
      createdBy: userName(row.receivedById),
      cancelled: false,
      cancellable: false,
      link: `/admin/orders?search=${encodeURIComponent(row.order.orderCode)}`,
    })),
    ...refunds.map((row) => ({
      id: row.id,
      code: `HT${row.order.orderCode}`,
      source: "REFUND" as const,
      type: "PAYMENT" as const,
      fund: fundFromMethod(row.method),
      category: "Hoàn tiền khách hàng",
      partner: row.order.customer?.name || "Khách lẻ",
      amount: Number(row.amount),
      occurredAt: row.createdAt.toISOString(),
      note: row.note || row.reference,
      createdBy: userName(row.refundedById),
      cancelled: false,
      cancellable: false,
      link: `/admin/returns?search=${encodeURIComponent(row.order.orderCode)}`,
    })),
    ...expenses.map((row) => ({
      id: row.id,
      code: `CP${row.id.slice(-6).toUpperCase()}`,
      source: "EXPENSE" as const,
      type: "PAYMENT" as const,
      fund: "CASH" as const,
      category: row.category || "Chi phí",
      partner: row.title,
      amount: Number(row.amount),
      occurredAt: row.createdAt.toISOString(),
      note: row.note,
      createdBy: "-",
      cancelled: false,
      cancellable: false,
      link: `/admin/finance/expenses?search=${encodeURIComponent(row.title)}`,
    })),
    ...returns.map((row) => ({
      id: row.id,
      code: row.code,
      source: "SUPPLIER_RETURN" as const,
      type: "RECEIPT" as const,
      fund: "CASH" as const,
      category: "NCC hoàn tiền trả hàng",
      partner: row.supplier?.name || "-",
      amount: Number(row.refundAmount),
      occurredAt: (row.completedAt || row.createdAt).toISOString(),
      note: row.note,
      createdBy: userName(row.createdById),
      cancelled: false,
      cancellable: false,
      link: `/admin/supplier-returns?search=${encodeURIComponent(row.code)}`,
    })),
    ...vouchers.map((row) => ({
      id: row.id,
      code: row.code,
      source: "VOUCHER" as const,
      type: row.type,
      fund: row.fund,
      category: row.category,
      partner: row.partnerName || "-",
      amount: Number(row.amount),
      occurredAt: row.occurredAt.toISOString(),
      note: row.note,
      createdBy: userName(row.createdById),
      cancelled: Boolean(row.cancelledAt),
      cancellable: !row.cancelledAt && !row.debtId && !row.purchaseOrderId,
      link: row.debtId ? "/admin/finance/debts" : row.purchaseOrderId ? `/admin/purchases?search=${encodeURIComponent(row.note?.split(" ").pop() || "")}` : null,
    })),
  ];
  return entries.sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
}

export function signedAmount(entry: Pick<CashEntry, "type" | "amount" | "cancelled">) {
  if (entry.cancelled) return 0;
  return entry.type === "RECEIPT" ? entry.amount : -entry.amount;
}

/** Balance of everything before `before`, per fund (null = all funds). */
export async function cashBalanceBefore(db: Db, before: Date | undefined, fund: CashFund | null) {
  if (!before) return 0;
  const lt = { lt: before };
  const [payments, refunds, expenses, returns, vouchers] = await Promise.all([
    db.paymentTransaction.groupBy({ by: ["method"], where: { createdAt: lt, method: { notIn: NON_CASH } }, _sum: { amount: true } }),
    db.refundTransaction.groupBy({ by: ["method"], where: { createdAt: lt, method: { notIn: NON_CASH } }, _sum: { amount: true } }),
    db.expense.aggregate({ where: { status: { not: "ARCHIVED" }, createdAt: lt }, _sum: { amount: true } }),
    db.stockDocument.aggregate({ where: { type: "SUPPLIER_RETURN", status: "COMPLETED", completedAt: lt }, _sum: { refundAmount: true } }),
    db.cashVoucher.groupBy({ by: ["type", "fund"], where: { cancelledAt: null, occurredAt: lt }, _sum: { amount: true } }),
  ]);
  const inFund = (value: CashFund) => !fund || fund === value;
  let total = 0;
  for (const row of payments) if (inFund(fundFromMethod(row.method))) total += Number(row._sum.amount || 0);
  for (const row of refunds) if (inFund(fundFromMethod(row.method))) total -= Number(row._sum.amount || 0);
  if (inFund("CASH")) total -= Number(expenses._sum.amount || 0);
  if (inFund("CASH")) total += Number(returns._sum.refundAmount || 0);
  for (const row of vouchers) if (inFund(row.fund)) total += (row.type === "RECEIPT" ? 1 : -1) * Number(row._sum.amount || 0);
  return total;
}

export function cashTotals(entries: CashEntry[], opening: number): CashTotals {
  const active = entries.filter((entry) => !entry.cancelled);
  const receipts = active.filter((entry) => entry.type === "RECEIPT").reduce((sum, entry) => sum + entry.amount, 0);
  const payments = active.filter((entry) => entry.type === "PAYMENT").reduce((sum, entry) => sum + entry.amount, 0);
  return { opening, receipts, payments, closing: opening + receipts - payments };
}

function voucherCode(type: CashVoucherType) {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${type === "RECEIPT" ? "PT" : "PC"}${now.toISOString().slice(2, 10).replaceAll("-", "")}${rand}`;
}

export type CashVoucherInput = {
  type: CashVoucherType;
  fund: CashFund;
  category: string;
  amount: number;
  partnerName: string | null;
  note: string | null;
  occurredAt: Date | null;
};

export async function createCashVoucher(tx: Prisma.TransactionClient, input: CashVoucherInput, userId: string, link: { customerId?: string | null; supplierId?: string | null; debtId?: string | null; branchId?: string | null } = {}) {
  if (!(input.amount > 0)) throw new AdminFormError("VALIDATION_ERROR", "Số tiền phải lớn hơn 0.");
  const occurredAt = input.occurredAt || new Date();
  if (occurredAt.getTime() > Date.now() + 60_000) throw new AdminFormError("VALIDATION_ERROR", "Thời gian phiếu không được ở tương lai.");
  await assertPeriodOpen(tx, occurredAt, "sổ quỹ");
  const voucher = await tx.cashVoucher.create({
    data: {
      code: voucherCode(input.type),
      type: input.type,
      fund: input.fund,
      category: input.category.trim() || (input.type === "RECEIPT" ? "Thu khác" : "Chi khác"),
      amount: input.amount,
      partnerName: input.partnerName,
      note: input.note,
      occurredAt,
      createdById: userId,
      customerId: link.customerId || null,
      supplierId: link.supplierId || null,
      debtId: link.debtId || null,
      branchId: link.branchId || null,
    },
  });
  await tx.activityLog.create({
    data: {
      userId,
      action: "CREATE_CASH_VOUCHER",
      entityType: "CashVoucher",
      entityId: voucher.id,
      description: `Lập ${input.type === "RECEIPT" ? "phiếu thu" : "phiếu chi"} ${voucher.code}: ${input.amount.toLocaleString("vi-VN")} (${FUND_LABELS[input.fund]})`,
    },
  });
  return voucher;
}

export async function cancelCashVoucher(tx: Prisma.TransactionClient, id: string, userId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "CashVoucher" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu.");
  const voucher = await tx.cashVoucher.findUnique({ where: { id } });
  if (!voucher) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu.");
  if (voucher.cancelledAt) return voucher;
  if (voucher.debtId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu sinh từ thanh toán công nợ, hãy điều chỉnh trong màn hình Công nợ.");
  if (voucher.purchaseOrderId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu chi trả tiền đơn nhập hàng không hủy được ở Sổ quỹ.");
  if (voucher.payrollId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu chi trả lương từ bảng lương không hủy được ở Sổ quỹ.");
  await assertPeriodOpen(tx, voucher.occurredAt, "sổ quỹ");
  const cancelled = await tx.cashVoucher.update({ where: { id }, data: { cancelledAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL_CASH_VOUCHER", entityType: "CashVoucher", entityId: id, description: `Hủy phiếu ${voucher.code}` } });
  return cancelled;
}
