import type { PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { einvoiceConfigOf, einvoiceProvider, EInvoiceProviderError, splitVat, type EInvoiceIssueRequest } from "@/server/integrations/einvoice";
import { getIntegration } from "@/server/services/integration-service";

/* ------------------------------------------------------------------ */
/* Hóa đơn điện tử: phát hành, thử lại, hủy                             */
/* ------------------------------------------------------------------ */
// Calls to the provider happen outside database transactions: the invoice is saved as PENDING first,
// then the provider is called, then the result is stored (ISSUED or FAILED with the error).

export type BuyerInput = { name: string | null; taxCode: string | null; address: string | null; email: string | null; phone: string | null };

/** A PENDING invoice older than this is treated as interrupted and may be retried. */
const STALE_PENDING_MS = 5 * 60_000;

async function settings(db: PrismaClient) {
  const state = await getIntegration(db, "EINVOICE");
  const provider = einvoiceProvider(state.provider);
  if (!state.enabled || !provider) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa bật hóa đơn điện tử. Thiết lập ở Thiết lập › Hóa đơn điện tử.");
  const config = einvoiceConfigOf(state.config);
  if (!config.series) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa nhập ký hiệu hóa đơn ở Thiết lập › Hóa đơn điện tử.");
  if (provider.id !== "MOCK" && !/^\d{10}(-\d{3})?$/.test(config.sellerTaxCode)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Mã số thuế người bán chưa đúng (10 hoặc 13 số).");
  return { state, provider, config };
}

function cleanBuyer(buyer: BuyerInput): BuyerInput {
  const value = (text: string | null, max: number) => text?.trim().slice(0, max) || null;
  const taxCode = value(buyer.taxCode, 14);
  if (taxCode && !/^\d{10}(-\d{3})?$/.test(taxCode)) throw new AdminFormError("VALIDATION_ERROR", "Mã số thuế người mua phải có 10 số hoặc dạng 10 số-3 số.");
  const email = value(buyer.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminFormError("VALIDATION_ERROR", "Email người mua không hợp lệ.");
  const result = { name: value(buyer.name, 200), taxCode, address: value(buyer.address, 300), email, phone: value(buyer.phone, 20) };
  if (taxCode && (!result.name || !result.address)) throw new AdminFormError("VALIDATION_ERROR", "Hóa đơn cho doanh nghiệp cần tên đơn vị và địa chỉ.");
  return result;
}

async function buildRequest(db: PrismaClient, invoiceId: string, nextSequence: number) {
  const { state, config } = await settings(db);
  const invoice = await db.eInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const order = await db.order.findUniqueOrThrow({ where: { id: invoice.orderId }, include: { items: true, payments: { select: { method: true } } } });
  const lines = order.items.map((item) => {
    const quantity = item.unitQuantity || item.quantity;
    return { name: item.productName, unit: item.unitName || "", quantity, unitPrice: Math.round(Number(item.total) / quantity), amount: Number(item.total) };
  });
  if (Number(order.shippingFee) > 0) lines.push({ name: "Phí giao hàng", unit: "", quantity: 1, unitPrice: Number(order.shippingFee), amount: Number(order.shippingFee) });
  for (const fee of (Array.isArray(order.surcharges) ? order.surcharges : []) as Array<{ name?: string; amount?: number }>) {
    const amount = Number(fee.amount) || 0;
    if (amount > 0) lines.push({ name: String(fee.name || "Thu khác"), unit: "", quantity: 1, unitPrice: amount, amount });
  }
  if (Number(order.discount) > 0) lines.push({ name: "Chiết khấu thương mại", unit: "", quantity: 1, unitPrice: -Number(order.discount), amount: -Number(order.discount) });
  const request: EInvoiceIssueRequest = {
    invoiceId,
    orderCode: order.orderCode,
    issuedAt: new Date(),
    buyer: { name: invoice.buyerName, taxCode: invoice.buyerTaxCode, address: invoice.buyerAddress, email: invoice.buyerEmail, phone: invoice.buyerPhone },
    lines,
    amount: Number(invoice.amount),
    vatRate: invoice.vatRate,
    vatAmount: Number(invoice.vatAmount),
    totalAmount: Number(invoice.totalAmount),
    paymentMethod: order.payments[0]?.method === "CASH" ? "TM" : order.payments.length ? "CK" : "TM/CK",
    config,
    sandbox: state.sandbox,
    secrets: state.secrets,
    nextSequence,
  };
  return request;
}

async function callProvider(db: PrismaClient, invoiceId: string, nextSequence: number, userId: string) {
  const { provider } = await settings(db);
  let outcome: { ok: true; invoiceNo: string; lookupCode: string | null; providerRef: string | null } | { ok: false; error: string };
  try {
    const result = await provider.issue(await buildRequest(db, invoiceId, nextSequence));
    outcome = { ok: true, ...result };
  } catch (error) {
    outcome = { ok: false, error: error instanceof EInvoiceProviderError || error instanceof AdminFormError ? error.message : "Nhà cung cấp hóa đơn không phản hồi. Thử lại sau." };
    if (!(error instanceof EInvoiceProviderError) && !(error instanceof AdminFormError)) console.error("E-invoice issue failed", error);
  }
  return db.$transaction(async (tx) => {
    const invoice = await tx.eInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const saved = outcome.ok
      ? await tx.eInvoice.update({ where: { id: invoiceId }, data: { status: "ISSUED", invoiceNo: outcome.invoiceNo, lookupCode: outcome.lookupCode, providerRef: outcome.providerRef, issuedAt: new Date(), error: null } })
      : await tx.eInvoice.update({ where: { id: invoiceId }, data: { status: "FAILED", error: outcome.error.slice(0, 500) } });
    const order = await tx.order.findUnique({ where: { id: invoice.orderId }, select: { orderCode: true } });
    await tx.activityLog.create({
      data: {
        userId,
        action: outcome.ok ? "CREATE" : "UPDATE",
        entityType: "EInvoice",
        entityId: invoiceId,
        description: outcome.ok ? `Phát hành hóa đơn điện tử ${invoice.series || ""}-${outcome.invoiceNo} cho đơn ${order?.orderCode}` : `Phát hành hóa đơn điện tử cho đơn ${order?.orderCode} lỗi: ${outcome.error}`.slice(0, 1000),
      },
    });
    return saved;
  });
}

/** Lập và phát hành hóa đơn điện tử cho một đơn đã hoàn thành. */
export async function issueEInvoice(db: PrismaClient, orderId: string, buyerInput: BuyerInput, userId: string) {
  const { state, provider, config } = await settings(db);
  const buyer = cleanBuyer(buyerInput);
  const { invoiceId, nextSequence } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`einvoice:${config.series}`}))`;
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderStatus: true, total: true, orderCode: true } });
    if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (order.orderStatus !== "COMPLETED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ xuất hóa đơn cho đơn đã hoàn thành.");
    const active = await tx.eInvoice.findFirst({ where: { orderId, status: { in: ["PENDING", "ISSUED"] } }, select: { status: true, invoiceNo: true } });
    if (active) throw new AdminFormError("BUSINESS_RULE_ERROR", active.status === "ISSUED" ? `Đơn ${order.orderCode} đã có hóa đơn số ${active.invoiceNo}.` : "Hóa đơn của đơn này đang được phát hành.");
    const failed = await tx.eInvoice.findFirst({ where: { orderId, status: "FAILED" }, select: { id: true } });
    if (failed) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn này có hóa đơn phát hành lỗi. Dùng nút Thử lại ở danh sách hóa đơn.");
    const used = await tx.eInvoice.count({ where: { provider: provider.id, series: config.series, status: { in: ["PENDING", "ISSUED", "CANCELLED"] } } });
    const money = splitVat(Number(order.total), config);
    const invoice = await tx.eInvoice.create({
      data: {
        orderId,
        provider: provider.id,
        sandbox: state.sandbox,
        buyerName: buyer.name,
        buyerTaxCode: buyer.taxCode,
        buyerAddress: buyer.address,
        buyerEmail: buyer.email,
        buyerPhone: buyer.phone,
        templateCode: config.templateCode,
        series: config.series,
        ...money,
        createdById: userId,
      },
    });
    return { invoiceId: invoice.id, nextSequence: used + 1 };
  });
  return callProvider(db, invoiceId, nextSequence, userId);
}

/** Phát hành lại hóa đơn bị lỗi (hoặc bị gián đoạn khi đang phát hành). */
export async function retryEInvoice(db: PrismaClient, id: string, buyerInput: BuyerInput | null, userId: string) {
  const { provider, config, state } = await settings(db);
  const buyer = buyerInput ? cleanBuyer(buyerInput) : null;
  const nextSequence = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`einvoice:${config.series}`}))`;
    const invoice = await tx.eInvoice.findUnique({ where: { id } });
    if (!invoice) throw new AdminFormError("NOT_FOUND", "Không tìm thấy hóa đơn.");
    const stale = invoice.status === "PENDING" && Date.now() - invoice.updatedAt.getTime() > STALE_PENDING_MS;
    if (invoice.status !== "FAILED" && !stale) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ thử lại hóa đơn phát hành lỗi.");
    const used = await tx.eInvoice.count({ where: { provider: provider.id, series: config.series, status: { in: ["PENDING", "ISSUED", "CANCELLED"] }, id: { not: id } } });
    await tx.eInvoice.update({
      where: { id },
      data: { status: "PENDING", error: null, provider: provider.id, sandbox: state.sandbox, series: config.series, templateCode: config.templateCode, ...(buyer ? { buyerName: buyer.name, buyerTaxCode: buyer.taxCode, buyerAddress: buyer.address, buyerEmail: buyer.email, buyerPhone: buyer.phone } : {}) },
    });
    return used + 1;
  });
  return callProvider(db, id, nextSequence, userId);
}

/** Hủy hóa đơn đã phát hành (gửi yêu cầu hủy tới nhà cung cấp trước). */
export async function cancelEInvoice(db: PrismaClient, id: string, reason: string, userId: string) {
  const text = reason.trim();
  if (text.length < 3) throw new AdminFormError("VALIDATION_ERROR", "Nhập lý do hủy hóa đơn.");
  const invoice = await db.eInvoice.findUnique({ where: { id } });
  if (!invoice) throw new AdminFormError("NOT_FOUND", "Không tìm thấy hóa đơn.");
  if (invoice.status === "FAILED") {
    await db.$transaction(async (tx) => {
      await tx.eInvoice.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: text } });
      await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "EInvoice", entityId: id, description: `Bỏ hóa đơn phát hành lỗi: ${text}` } });
    });
    return;
  }
  if (invoice.status !== "ISSUED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ hủy được hóa đơn đã phát hành.");
  const { provider, config, state } = await settings(db);
  if (provider.id !== invoice.provider) throw new AdminFormError("BUSINESS_RULE_ERROR", "Hóa đơn được phát hành qua nhà cung cấp khác. Hủy trực tiếp trên hệ thống của nhà cung cấp đó.");
  try {
    await provider.cancel({ providerRef: invoice.providerRef, invoiceNo: invoice.invoiceNo, reason: text, sandbox: state.sandbox, secrets: state.secrets, config });
  } catch (error) {
    if (error instanceof EInvoiceProviderError) throw new AdminFormError("BUSINESS_RULE_ERROR", error.message);
    console.error("E-invoice cancel failed", error);
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Nhà cung cấp hóa đơn không phản hồi. Thử lại sau.");
  }
  await db.$transaction(async (tx) => {
    await tx.eInvoice.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: text } });
    await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "EInvoice", entityId: id, description: `Hủy hóa đơn điện tử ${invoice.series || ""}-${invoice.invoiceNo}: ${text}` } });
  });
}
