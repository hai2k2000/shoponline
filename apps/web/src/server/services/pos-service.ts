import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { exportAvailableStock } from "@/server/services/inventory-service";
import { resolveSurcharges, type SurchargeLine } from "@/server/services/surcharge-service";
import { resolveDishOptions } from "@/server/services/dish-option-service";
import { expandStockLines, stockPlans } from "@/server/services/recipe-service";
import { priceBookForSale } from "@/server/services/catalog-advanced-service";
import { earnOrderPoints, loyaltySettings, redeemPoints } from "@/server/services/loyalty-service";
import { orderCode } from "@/server/services/order-service";
import { enqueueEventMessage, orderMessageVariables } from "@/server/services/messaging-service";
import { currentShift } from "@/server/services/staff-service";
import { applyPromotions, PromotionError, type AppliedPromotion } from "@/server/services/promotion-engine";
import { loadSalePromotions, recordSalePromotions } from "@/server/services/promotion-service";
import { deliverySchema } from "@/lib/delivery-schema";
import type { z } from "zod";
import { createShipment } from "./shipment-service";

export const POS_PAYMENT_METHODS = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "TRANSFER", label: "Chuyển khoản" },
  { value: "CARD", label: "Thẻ" },
] as const;

/** Phương thức thanh toán nội bộ: trừ tiền cọc đặt bàn (tiền đã vào quỹ khi thu cọc). */
export const DEPOSIT_METHOD = "DEPOSIT";
/** Phương thức nội bộ không đi qua quỹ: trừ cọc đặt bàn, trừ tiền hàng trả khi đổi hàng. */
export const NON_CASH_METHODS = ["DEPOSIT", "EXCHANGE"];

export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number]["value"];

export type PosSaleInput = {
  delivery?: z.infer<typeof deliverySchema> | null;
  promotionIds?: string[] | null;
  voucherCode?: string | null;
  /** quantity is in the chosen unit (unitId), or the base unit when unitId is empty. */
  items: Array<{
    productId: string;
    quantity: number;
    unitId?: string | null;
    /** Ghi chú món (Tùy chọn) chọn tại quầy; giá thêm lấy từ DB. */
    optionIds?: string[] | null;
    /** Server-side only (phiếu gọi món): giá đã chốt lúc gọi món. */
    price?: number | null;
    /** Server-side only (phiếu gọi món): tùy chọn và ghi chú đã chốt. */
    note?: string | null;
  }>;
  /** Thu khác: undefined/null = các khoản tự động đưa vào hóa đơn; mảng = đúng các khoản đã chọn. */
  surchargeIds?: string[] | null;
  /** Bảng giá áp dụng; empty = giá bán chung. */
  priceBookId?: string | null;
  /** Chi nhánh đang làm việc (dùng khi chưa mở ca; có ca thì theo chi nhánh của ca). */
  branchId?: string | null;
  /** Server-side only: chi nhánh bắt buộc (bàn của phiếu gọi món), thắng chi nhánh của ca. */
  fixedBranchId?: string | null;
  /** Server-side only: tiền cọc đặt bàn đã thu trước, trừ vào số phải trả (ghi nhận thanh toán phương thức DEPOSIT). */
  prepaid?: number | null;
  /** Server-side only: phương thức ghi nhận phần trả trước (mặc định DEPOSIT; đổi hàng = EXCHANGE). */
  prepaidMethod?: string | null;
  prepaidNote?: string | null;
  customerId: string | null;
  discount: number;
  /** Loyalty points the customer spends on this order. */
  pointsUsed?: number;
  paymentMethod: PosPaymentMethod;
  /** Amount the customer pays now. Defaults to the order total. Less than total = the rest goes to customer debt. */
  amountPaid: number | null;
  /** Cash handed over by the customer, used to compute change. */
  cashReceived: number | null;
  /** Chia thanh toán nhiều hình thức (vd. tiền mặt + chuyển khoản): có thì thay cho paymentMethod/amountPaid/cashReceived, không tính tiền thối. */
  splits?: Array<{ method: PosPaymentMethod; amount: number }> | null;
  reference: string | null;
  note: string | null;
};

export type PosSaleResult = {
  promotions: AppliedPromotion[];
  orderId: string;
  orderCode: string;
  createdAt: string;
  customerName: string | null;
  items: Array<{ productId: string; baseQuantity: number; name: string; sku: string; quantity: number; unit: string; price: number; total: number; note?: string | null }>;
  priceBookName: string | null;
  subtotal: number;
  discount: number;
  otherFees: number;
  surcharges: SurchargeLine[];
  pointsUsed: number;
  pointsDiscount: number;
  pointsEarned: number;
  customerPoints: number | null;
  total: number;
  /** Tiền cọc đã trừ vào hóa đơn. */
  prepaid: number;
  paid: number;
  debt: number;
  change: number;
  paymentMethod: PosPaymentMethod;
  /** Các phần khi chia thanh toán; rỗng = một hình thức. */
  splits: Array<{ method: PosPaymentMethod; amount: number }>;
};

const MAX_LINES = 200;

/**
 * Bán tại quầy (POS): the customer takes the goods now, so the order is created COMPLETED,
 * stock is exported immediately and the payment is recorded in the same transaction.
 */
export async function preparePosCart(tx: Prisma.TransactionClient, input: Pick<PosSaleInput, "items" | "customerId" | "priceBookId">) {
  const quantities = new Map<string, { productId: string; unitId: string | null; quantity: number; fixedAmount: number | null; optionIds: string[]; note: string | null }>();
  for (const item of input.items) {
    if (!item.productId || !Number.isInteger(item.quantity) || item.quantity <= 0) throw new AdminFormError("VALIDATION_ERROR", "Số lượng hàng không hợp lệ.");
    if (item.price != null && !(item.price >= 0)) throw new AdminFormError("VALIDATION_ERROR", "Giá hàng không hợp lệ.");
    const optionIds = [...new Set(item.optionIds || [])].sort();
    const note = item.note?.trim() || null;
    const key = `${item.productId}:${item.unitId || ""}:${optionIds.join(",")}:${note || ""}`;
    const current = quantities.get(key);
    const fixed = item.price != null ? item.price * item.quantity : null;
    quantities.set(key, {
      productId: item.productId,
      unitId: item.unitId || null,
      quantity: (current?.quantity || 0) + item.quantity,
      fixedAmount: current && current.fixedAmount === null ? null : fixed === null ? null : (current?.fixedAmount || 0) + fixed,
      optionIds,
      note,
    });
  }
  if (!quantities.size) throw new AdminFormError("VALIDATION_ERROR", "Chưa có hàng trong đơn.");
  if (quantities.size > MAX_LINES) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_LINES} mặt hàng mỗi đơn.`);

  const productIds = [...new Set([...quantities.values()].map((entry) => entry.productId))];
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, include: { units: true, parent: { select: { categoryId: true, brandId: true } } } });
  if (products.length !== productIds.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không còn tồn tại.");
  const inactive = products.find((product) => product.status === "ARCHIVED" || product.status === "DRAFT");
  if (inactive) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hàng ${inactive.name} đang ngừng kinh doanh.`);
  // Món gọi từ phiếu (giá đã chốt) vẫn thanh toán được dù sau đó bếp báo hết món.
  const counterIds = new Set([...quantities.values()].filter((entry) => entry.fixedAmount === null).map((entry) => entry.productId));
  const soldOut = products.find((product) => product.soldOutAt && counterIds.has(product.id));
  if (soldOut) throw new AdminFormError("BUSINESS_RULE_ERROR", `${soldOut.name} đang hết món.`);
  const productById = new Map(products.map((product) => [product.id, product]));

  const customer = input.customerId ? await tx.customer.findUnique({ where: { id: input.customerId } }) : null;
  if (input.customerId && (!customer || customer.status === "ARCHIVED")) throw new AdminFormError("BUSINESS_RULE_ERROR", "Khách hàng không hợp lệ.");
  const plans = await stockPlans(tx, productIds);
  const priceBook = input.priceBookId ? await priceBookForSale(tx, input.priceBookId, customer?.groupId ?? null) : null;

  // Ghi chú món chọn tại quầy: giá thêm và nhãn lấy từ DB (dòng phiếu gọi món đã chốt giá và ghi chú).
  const picked = new Map<string, { extra: number; label: string | null }>();
  for (const [key, entry] of quantities) {
    if (entry.optionIds.length && entry.fixedAmount === null) picked.set(key, await resolveDishOptions(tx, productById.get(entry.productId)!, entry.optionIds));
  }

  const lines = [...quantities.entries()].map(([key, entry]) => {
    const product = productById.get(entry.productId)!;
    const options = picked.get(key);
    const unit = entry.unitId ? product.units.find((candidate) => candidate.id === entry.unitId) : null;
    if (entry.unitId && !unit) throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn vị tính của ${product.name} không còn tồn tại.`);
    const conversion = unit?.conversion ?? 1;
    const basePrice = priceBook?.prices.get(product.id) ?? Number(product.promotionPrice || product.salePrice);
    const unitPrice = entry.fixedAmount !== null ? entry.fixedAmount / entry.quantity : (unit ? Number(unit.salePrice) : basePrice) + (options?.extra || 0);
    const total = Math.round(unitPrice * entry.quantity);
    const baseQuantity = entry.quantity * conversion;
    return {
      key,
      fixedPrice: entry.fixedAmount !== null,
      product,
      unitName: unit?.name ?? product.unit,
      unitQuantity: entry.quantity,
      conversion,
      quantity: baseQuantity,
      unitPrice,
      salePrice: total / baseQuantity,
      costPrice: plans.get(product.id)?.unitCost ?? Number(product.costPrice),
      components: plans.get(product.id)?.components ?? null,
      note: [options?.label, entry.note].filter(Boolean).join(" · ") || null,
      total,
    };
  });
  return { lines, customer, priceBook, productById };
}

export async function createPosSale(tx: Prisma.TransactionClient, input: PosSaleInput, userId: string): Promise<PosSaleResult> {
  const { lines, customer, priceBook, productById } = await preparePosCart(tx, input);
  const shift = await currentShift(tx, userId);
  const saleBranchId = input.fixedBranchId ?? shift?.branchId ?? input.branchId ?? null;
  const loaded = await loadSalePromotions(tx, input.voucherCode);
  const cart = promotionCart(lines, { now: new Date(), branchId: saleBranchId, customerGroupId: customer?.groupId ?? null });
  let applied;
  try { applied = applyPromotions(cart, loaded.promotions, input.promotionIds ?? [], loaded.voucher); }
  catch (error) { if (error instanceof PromotionError) throw new AdminFormError("BUSINESS_RULE_ERROR", error.message); throw error; }
  for (const line of lines) {
    const reduction = applied.lineDiscounts[line.key] ?? 0;
    line.total -= reduction;
    line.salePrice = line.total / line.quantity;
    line.unitPrice = line.total / line.unitQuantity;
  }
  if (applied.gifts.length) {
    const giftIds = [...new Set(applied.gifts.map(g => g.productId))];
    const gifts = await tx.product.findMany({ where: { id: { in: giftIds } }, include: { units: true, parent: { select: { categoryId: true, brandId: true } } } });
    const plans = await stockPlans(tx, giftIds);
    for (const gift of applied.gifts) {
      const product = gifts.find(p => p.id === gift.productId);
      if (!product || product.status === "ARCHIVED" || product.status === "DRAFT" || product.soldOutAt) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hàng tặng ${product?.name ?? ""} không còn khả dụng.`);
      productById.set(product.id, product);
      lines.push({ key: `gift:${gift.promotionId}`, fixedPrice: true, product, unitName: product.unit, unitQuantity: gift.quantity, conversion: 1, quantity: gift.quantity, unitPrice: 0, salePrice: 0, costPrice: plans.get(product.id)?.unitCost ?? Number(product.costPrice), components: plans.get(product.id)?.components ?? null, note: gift.note, total: 0 });
    }
  }
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  const manualDiscount = Math.min(Math.max(0, Math.round(input.discount || 0)), subtotal - applied.invoiceDiscount);
  const pointsUsed = Math.max(0, Math.floor(input.pointsUsed || 0));
  const settings = await loyaltySettings(tx);
  if (pointsUsed > 0) {
    if (!customer) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn khách hàng để dùng điểm.");
    if (!settings.enabled) throw new AdminFormError("BUSINESS_RULE_ERROR", "Cửa hàng chưa bật tích điểm.");
    if (pointsUsed > customer.points) throw new AdminFormError("BUSINESS_RULE_ERROR", `Khách chỉ còn ${customer.points} điểm.`);
    const maxPoints = Math.floor((subtotal - applied.invoiceDiscount - manualDiscount) / settings.pointValue);
    if (pointsUsed > maxPoints) throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn này dùng tối đa ${maxPoints} điểm.`);
  }
  const pointsDiscount = pointsUsed * settings.pointValue;
  const discount = applied.invoiceDiscount + manualDiscount + pointsDiscount;
  const surcharges = await resolveSurcharges(tx, input.surchargeIds, subtotal - discount);
  const otherFees = surcharges.reduce((sum, line) => sum + line.amount, 0);
  const delivery = input.delivery ? deliverySchema.parse(input.delivery) : null;
  const shippingFee = delivery?.feePayer === "CUSTOMER" ? delivery.shippingFee : 0;
  const total = subtotal - discount + otherFees + shippingFee;

  const prepaid = Math.min(Math.max(0, Math.round(input.prepaid || 0)), total);
  const due = total - prepaid;
  const splits = input.splits?.map((split) => ({ ...split, amount: Math.round(split.amount) })).filter((split) => split.amount > 0) ?? null;
  if (splits && splits.length < 2) throw new AdminFormError("VALIDATION_ERROR", "Chia thanh toán cần ít nhất 2 hình thức có số tiền.");
  const paid = splits ? splits.reduce((sum, split) => sum + split.amount, 0) : Math.round(input.amountPaid ?? due);
  if (paid < 0 || paid > due) throw new AdminFormError("VALIDATION_ERROR", "Số tiền khách trả không hợp lệ.");
  const debt = delivery ? 0 : due - paid;
  if (debt > 0 && !customer) throw new AdminFormError("BUSINESS_RULE_ERROR", "Khách lẻ phải thanh toán đủ. Chọn khách hàng để ghi nợ.");
  const cashChange = !splits && input.paymentMethod === "CASH";
  const cashReceived = cashChange ? Math.round(input.cashReceived ?? paid) : paid;
  if (cashChange && cashReceived < paid) throw new AdminFormError("VALIDATION_ERROR", "Tiền khách đưa ít hơn số phải trả.");

  const code = orderCode();
  if (pointsUsed > 0 && customer) await redeemPoints(tx, customer.id, pointsUsed, code, userId, settings);
  // Món chế biến trừ nguyên liệu theo định lượng; dịch vụ không trừ kho.
  for (const row of expandStockLines(lines.map((line) => ({ productId: line.product.id, quantity: line.quantity, components: line.components })))) {
    try {
      await exportAvailableStock(tx, { productId: row.productId, quantity: row.quantity, type: "EXPORT", note: `Bán tại quầy ${code}`, branchId: saleBranchId });
    } catch (error) {
      if (!(error instanceof AdminFormError) || productById.has(row.productId)) throw error;
      // Name the missing ingredient instead of the generic stock error.
      const ingredient = await tx.product.findUnique({ where: { id: row.productId }, select: { name: true, unit: true } });
      throw new AdminFormError("BUSINESS_RULE_ERROR", `Không đủ nguyên liệu ${ingredient?.name || ""} (cần ${row.quantity} ${ingredient?.unit || ""}) để làm món trong đơn.`);
    }
  }

  const order = await tx.order.create({
    data: {
      orderCode: code,
      sellerId: userId,
      shiftId: shift?.id ?? null,
      branchId: saleBranchId,
      customerId: customer?.id ?? null,
      subtotal,
      shippingFee,
      discount,
      otherFees,
      surcharges: surcharges.length ? surcharges : undefined,
      total,
      paymentStatus: prepaid + paid >= total ? "PAID" : prepaid + paid > 0 ? "PARTIAL" : "UNPAID",
      orderStatus: "COMPLETED",
      channel: "POS",
      pointsUsed,
      priceBookId: priceBook?.id ?? null,
      note: input.note,
      items: {
        create: lines.map((line) => ({ productId: line.product.id, productName: line.product.name, sku: line.product.sku, quantity: line.quantity, costPrice: line.costPrice, salePrice: line.salePrice, total: line.total, unitName: line.unitName, unitQuantity: line.unitQuantity, unitConversion: line.conversion, stockComponents: line.components ?? undefined, note: line.note })),
      },
    },
  });

  await recordSalePromotions(tx, order.id, applied.orderPromotions, userId);
  if (prepaid > 0) {
    // Tiền cọc đã vào sổ quỹ lúc thu cọc: phương thức DEPOSIT không tính lại vào sổ quỹ.
    await tx.paymentTransaction.create({
      data: { orderId: order.id, amount: prepaid, method: input.prepaidMethod || DEPOSIT_METHOD, note: input.prepaidNote || "Trừ tiền cọc đặt bàn", receivedById: userId },
    });
  }
  if (splits) {
    for (const split of splits) await tx.paymentTransaction.create({ data: { orderId: order.id, amount: split.amount, method: split.method, reference: input.reference, note: "Thu tại quầy (chia thanh toán)", receivedById: userId } });
  } else if (paid > 0) {
    await tx.paymentTransaction.create({
      data: { orderId: order.id, amount: paid, method: input.paymentMethod, reference: input.reference, note: "Thu tại quầy", receivedById: userId },
    });
  }

  if (delivery) await createShipment(tx, { ...delivery, orderId: order.id, codAmount: due - paid, weightGram: delivery.weightGram ?? lines.reduce((sum, line) => sum + (line.product.weightGram || 0) * line.quantity, 0), receiverName: delivery.receiverName || customer?.name || null, receiverPhone: delivery.receiverPhone || customer?.phone || null, receiverAddress: delivery.receiverAddress || customer?.address || null, status: "PENDING", service: null, trackingCode: null, shippedAt: null, deliveredAt: null, note: input.note }, userId);

  let pointsEarned = 0;
  if (customer) {
    await tx.customer.update({ where: { id: customer.id }, data: { totalOrders: { increment: 1 }, totalSpent: { increment: total } } });
    pointsEarned = await earnOrderPoints(tx, { ...order, pointsEarned: 0 }, userId);
    await tx.customerTimeline.create({ data: { customerId: customer.id, type: "ORDER", title: `Mua tại quầy ${code}`, note: `Giá trị đơn ${total}`, createdById: userId } });
    if (debt > 0) {
      const created = await tx.debt.create({ data: { type: "CUSTOMER", amount: debt, paidAmount: 0, status: "OPEN", note: `Ghi nợ đơn ${code}`, customerId: customer.id } });
      await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Debt", entityId: created.id, description: `Ghi nợ ${debt} cho khách ${customer.name} (đơn ${code})` } });
    }
  }

  await tx.activityLog.create({ data: { userId, action: "CREATE_ORDER", entityType: "Order", entityId: order.id, description: `Bán tại quầy ${code}: ${lines.length} mặt hàng, tổng ${total}` } });

  const customerPoints = customer ? (await tx.customer.findUnique({ where: { id: customer.id }, select: { points: true } }))?.points ?? null : null;
  // Tin cảm ơn Zalo/SMS: chỉ xếp hàng đợi ở đây, gửi sau khi transaction xong.
  if (customer) await enqueueEventMessage(tx, "ORDER_COMPLETED", { customerId: customer.id, orderId: order.id, dedupeKey: `ORDER_COMPLETED:${order.id}`, variables: orderMessageVariables({ customerName: customer.name, orderCode: code, total, points: customerPoints }), userId });

  return {
    promotions: applied.orderPromotions,
    orderId: order.id,
    orderCode: code,
    createdAt: order.createdAt.toISOString(),
    customerName: customer?.name ?? null,
    items: lines.map((line) => ({ productId: line.product.id, baseQuantity: line.quantity, name: line.product.name, sku: line.product.sku, quantity: line.unitQuantity, unit: line.unitName, price: line.unitPrice, total: line.total, note: line.note })),
    priceBookName: priceBook?.name ?? null,
    subtotal,
    discount,
    otherFees,
    surcharges,
    pointsUsed,
    pointsDiscount,
    pointsEarned,
    customerPoints,
    total,
    prepaid,
    paid,
    debt,
    change: cashChange ? Math.max(0, cashReceived - paid) : 0,
    paymentMethod: input.paymentMethod,
    splits: splits ?? [],
  };
}

export function promotionCart(lines: Awaited<ReturnType<typeof preparePosCart>>["lines"], context: { now: Date; branchId: string | null; customerGroupId: string | null }) {
  return {
    context: { ...context, subtotal: lines.reduce((sum, line) => sum + line.total, 0) },
    lines: lines.map(line => ({ key: line.key, productId: line.product.id, parentId: line.product.parentId, categoryId: line.product.categoryId, brandId: line.product.brandId, parentCategoryId: line.product.parent?.categoryId, parentBrandId: line.product.parent?.brandId, quantity: line.quantity, unitPrice: line.salePrice, fixedPrice: line.fixedPrice })),
  };
}
