import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { deliverySchema } from "@/lib/delivery-schema";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dispatchQueuedMessages } from "@/server/services/messaging-service";
import { createPosSale } from "@/server/services/pos-service";
import { currentBranch } from "@/lib/current-branch";
import { counterReturnSchema } from "@/lib/counter-return-schema";
import { beginInvoiceFromOrder, finishInvoiceFromOrder } from "@/server/services/customer-order-service";
import { DEPOSIT_METHOD } from "@/server/services/pos-service";
import { adminFeatureResponse } from "@/lib/admin-feature";
import { EXCHANGE_METHOD, quoteCounterReturn, recordCounterReturn, settleCounterRefund } from "@/server/services/return-service";

const money = z.number().finite().min(0).max(1_000_000_000_000);

const saleSchema = z.object({
  delivery: deliverySchema.nullable().optional(),
  promotionIds: z.array(z.string().min(1).max(64)).max(100).nullable().optional(),
  voucherCode: z.string().trim().max(80).nullable().optional(),
  items: z.array(z.object({ productId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(100_000), unitId: z.string().min(1).max(64).nullable().default(null), optionIds: z.array(z.string().min(1).max(64)).max(10).default([]) })).min(1).max(200),
  priceBookId: z.string().min(1).max(64).nullable().default(null),
  surchargeIds: z.array(z.string().min(1).max(64)).max(10).nullable().default(null),
  customerId: z.string().min(1).max(64).nullable().default(null),
  discount: money.default(0),
  pointsUsed: z.number().int().min(0).max(100_000_000).default(0),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD"]).default("CASH"),
  amountPaid: money.nullable().default(null),
  cashReceived: money.nullable().default(null),
  splits: z.array(z.object({ method: z.enum(["CASH", "TRANSFER", "CARD"]), amount: money })).max(3).nullable().default(null),
  reference: z.string().trim().max(80).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
  /** Đổi hàng: trả các dòng của hóa đơn cũ, tiền hàng trả trừ vào hóa đơn này. */
  exchange: counterReturnSchema.nullable().default(null),
  /** Lập hóa đơn từ đơn đặt hàng: trả hàng đang giữ để bán, dùng giá đã chốt, trừ tiền cọc. */
  customerOrderId: z.string().min(1).max(64).nullable().default(null),
});

/** Bán tại quầy. JSON only (the content type also keeps cross-site form posts out). */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "orders:write")) return NextResponse.json({ error: "Bạn không có quyền bán hàng." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const parsed = saleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu đơn hàng không hợp lệ." }, { status: 400 });

  try {
    if (parsed.data.customerOrderId) {
      const response = await adminFeatureResponse("customerOrders");
      if (response) return response;
    }
    if (parsed.data.items.some((item) => item.optionIds.length)) {
      const response = await adminFeatureResponse("dishOptions");
      if (response) return response;
    }
    const branch = await currentBranch(user);
    const branchId = branch.current?.id ?? null;
    const { exchange, customerOrderId, ...saleInput } = parsed.data;
    if (exchange && customerOrderId) return NextResponse.json({ error: "Không đổi hàng cùng lúc với lập hóa đơn từ đơn đặt." }, { status: 422 });
    const canOverride = user.role === "ADMIN" || user.role === "MANAGER";
    const { sale, exchanged } = await prisma.$transaction(async (tx) => {
      if (customerOrderId) {
        const { order, prices, deposit } = await beginInvoiceFromOrder(tx, customerOrderId, saleInput.customerId);
        const items = saleInput.items.map((item) => {
          const price = prices.get(`${item.productId}:${item.unitId || ""}`);
          return price === undefined || item.optionIds.length ? item : { ...item, price };
        });
        const created = await createPosSale(tx, { ...saleInput, items, customerId: order.customerId, branchId, prepaid: deposit, prepaidMethod: DEPOSIT_METHOD, prepaidNote: `Trừ tiền cọc đơn đặt ${order.code}` }, user.id);
        const settled = await finishInvoiceFromOrder(tx, order, deposit, created, user.id);
        return { sale: { ...created, fromOrder: { code: order.code, deposit, excess: settled.excess } }, exchanged: null };
      }
      if (!exchange) return { sale: await createPosSale(tx, { ...saleInput, branchId }, user.id), exchanged: null };
      // Đổi hàng: nhập lại hàng trả trước (đổi đúng mẫu khác size vẫn đủ tồn), rồi bán hóa đơn mới được trừ tiền hàng trả.
      const quote = await quoteCounterReturn(tx, { ...exchange, branchId }, canOverride);
      const ret = await recordCounterReturn(tx, quote, { ...exchange, branchId }, user.id, true);
      const created = await createPosSale(tx, { ...saleInput, customerId: saleInput.customerId ?? quote.order.customerId, branchId, prepaid: ret.refund, prepaidMethod: EXCHANGE_METHOD, prepaidNote: `Trừ tiền hàng trả ${ret.code}` }, user.id);
      const paid = await settleCounterRefund(tx, ret, exchange.refundMethod, user.id, { orderId: created.orderId, orderCode: created.orderCode, credit: created.prepaid });
      return { sale: created, exchanged: { code: ret.code, fromOrderCode: ret.orderCode, refund: ret.refund, fee: ret.fee, ...paid } };
    });
    if (sale.customerName) after(() => dispatchQueuedMessages(prisma).catch((error) => console.error("Message dispatch failed", error)));
    return NextResponse.json({ sale, exchanged });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    console.error("POS sale failed", error);
    return NextResponse.json({ error: "Không thể tạo đơn, vui lòng thử lại." }, { status: 500 });
  }
}
