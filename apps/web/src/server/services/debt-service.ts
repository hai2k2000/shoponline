import type { CashFund, DebtStatus, DebtType, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { assertPeriodOpen } from "@/server/services/period-lock";

export type DebtCreateInput = {
  type: DebtType;
  amount: number;
  paidAmount: number;
  dueDate: Date | null;
  note: string | null;
  customerId: string | null;
  supplierId: string | null;
};

export type DebtUpdateInput = {
  id: string;
  amount: number;
  paidAmount: number;
  status?: DebtStatus;
  dueDate: Date | null;
  note: string | null;
};

function resolveStatus(amount: number, paidAmount: number, requested?: DebtStatus): DebtStatus {
  if (requested === "CLOSED") return "CLOSED";
  if (paidAmount <= 0) return "OPEN";
  if (paidAmount >= amount) return "PAID";
  return "PARTIAL";
}

async function lockDebtForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Debt" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy công nợ.");
}

function validatePaidAmount(amount: number, paidAmount: number) {
  if (paidAmount > amount) throw new AdminFormError("BUSINESS_RULE_ERROR", "Số tiền đã thanh toán không được vượt quá tổng công nợ.");
}

export async function createDebt(tx: Prisma.TransactionClient, input: DebtCreateInput, userId: string) {
  if (input.type === "CUSTOMER" && !input.customerId) throw new AdminFormError("VALIDATION_ERROR", "Cần chọn khách hàng.");
  if (input.type === "SUPPLIER" && !input.supplierId) throw new AdminFormError("VALIDATION_ERROR", "Cần chọn nhà cung cấp.");
  validatePaidAmount(input.amount, input.paidAmount);
  const paidAmount = input.paidAmount;
  const debt = await tx.debt.create({
    data: {
      type: input.type,
      amount: input.amount,
      paidAmount,
      status: resolveStatus(input.amount, paidAmount),
      dueDate: input.dueDate,
      note: input.note,
      customerId: input.type === "CUSTOMER" ? input.customerId : null,
      supplierId: input.type === "SUPPLIER" ? input.supplierId : null,
    },
  });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Debt", entityId: debt.id, description: `Tạo công nợ ${input.type} ${input.amount}` } });
  return debt;
}

export async function updateDebt(tx: Prisma.TransactionClient, input: DebtUpdateInput, userId: string) {
  await lockDebtForUpdate(tx, input.id);
  const existing = await tx.debt.findUnique({ where: { id: input.id }, select: { createdAt: true } });
  if (!existing) throw new AdminFormError("NOT_FOUND", "Không tìm thấy công nợ.");
  await assertPeriodOpen(tx, existing.createdAt, "công nợ");
  validatePaidAmount(input.amount, input.paidAmount);
  const paidAmount = input.paidAmount;
  const debt = await tx.debt.update({
    where: { id: input.id },
    data: { amount: input.amount, paidAmount, status: resolveStatus(input.amount, paidAmount, input.status), dueDate: input.dueDate, note: input.note },
  });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Debt", entityId: debt.id, description: `Cập nhật công nợ ${debt.id}` } });
  return debt;
}

export async function recordDebtPayment(tx: Prisma.TransactionClient, id: string, payment: number, userId: string, fund: CashFund = "CASH") {
  await lockDebtForUpdate(tx, id);
  const current = await tx.debt.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy công nợ.");
  if (["PAID", "CLOSED"].includes(current.status)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Công nợ đã tất toán hoặc đã đóng.");
  const amount = Number(current.amount);
  const remaining = amount - Number(current.paidAmount);
  if (payment > remaining) throw new AdminFormError("BUSINESS_RULE_ERROR", "Số tiền thanh toán vượt quá số còn lại.");
  const paidAmount = Number(current.paidAmount) + payment;
  const debt = await tx.debt.update({ where: { id }, data: { paidAmount, status: resolveStatus(amount, paidAmount) } });
  // Every debt payment is real money: record it in the cash book (Sổ quỹ).
  const party = await tx.debt.findUnique({ where: { id }, select: { customer: { select: { name: true } }, supplier: { select: { name: true } } } });
  await createCashVoucher(
    tx,
    {
      type: current.type === "CUSTOMER" ? "RECEIPT" : "PAYMENT",
      fund,
      category: current.type === "CUSTOMER" ? "Khách trả nợ" : "Trả nợ nhà cung cấp",
      amount: payment,
      partnerName: party?.customer?.name || party?.supplier?.name || null,
      note: current.note,
      occurredAt: null,
    },
    userId,
    { customerId: current.customerId, supplierId: current.supplierId, debtId: id },
  );
  await tx.activityLog.create({ data: { userId, action: "PAY_DEBT", entityType: "Debt", entityId: id, description: `Ghi nhận thanh toán công nợ ${payment}` } });
  return debt;
}

export async function closeDebt(tx: Prisma.TransactionClient, id: string, userId: string) {
  await lockDebtForUpdate(tx, id);
  const current = await tx.debt.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy công nợ.");
  await assertPeriodOpen(tx, current.createdAt, "công nợ");
  const debt = await tx.debt.update({ where: { id }, data: { status: "CLOSED" } });
  await tx.activityLog.create({ data: { userId, action: "CLOSE", entityType: "Debt", entityId: debt.id, description: `Đóng công nợ ${debt.id}` } });
  return debt;
}
