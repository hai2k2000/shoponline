import type { Prisma } from "@/generated/prisma/client";

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

export type CheckoutCartItem = {
  id: string;
  quantity: number;
};

export type PublicCheckoutInput = {
  items: CheckoutCartItem[];
  customerName: string;
  phone: string;
  email: string | null;
  address: string | null;
  note: string | null;
  couponCode: string | null;
};

function orderCode() {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SO${now.toISOString().slice(0, 10).replaceAll("-", "")}${rand}`;
}

function calcDiscount(promotion: { discountType: string; discountValue: unknown; minOrder: unknown; maxDiscount: unknown }, subtotal: number) {
  if (subtotal < Number(promotion.minOrder || 0)) return 0;
  const raw = promotion.discountType === "PERCENT" ? subtotal * Number(promotion.discountValue || 0) / 100 : Number(promotion.discountValue || 0);
  const maxDiscount = promotion.maxDiscount == null ? raw : Math.min(raw, Number(promotion.maxDiscount || 0));
  return Math.max(0, Math.min(subtotal, Math.floor(maxDiscount)));
}

function normalizeCartItems(items: CheckoutCartItem[]) {
  if (!Array.isArray(items)) throw new CheckoutError("Giỏ hàng không hợp lệ.");
  const byProduct = new Map<string, number>();
  for (const item of items) {
    const id = String(item.id || "").trim();
    const quantity = Number(item.quantity);
    if (!id || !Number.isInteger(quantity) || quantity <= 0 || quantity > 999) {
      throw new CheckoutError("Giỏ hàng không hợp lệ.");
    }
    byProduct.set(id, (byProduct.get(id) || 0) + quantity);
  }
  return Array.from(byProduct, ([id, quantity]) => ({ id, quantity }));
}

/**
 * Atomic reserve: chỉ tăng reservedQuantity nếu available >= quantity. Món chế biến giữ nguyên liệu theo
 * định lượng (snapshot lưu trên dòng đơn), dịch vụ không giữ hàng. Kept free of "@/" runtime imports:
 * smoke scripts load this module directly.
 */
async function reserveCheckoutLine(tx: Prisma.TransactionClient, product: { id: string; name: string; productType: string; costPrice: Prisma.Decimal }, quantity: number) {
  let rows: Array<{ productId: string; quantity: number }> = [{ productId: product.id, quantity: 1 }];
  let components: Array<{ productId: string; quantity: number }> | null = null;
  let unitCost = Number(product.costPrice);
  if (product.productType === "SERVICE") rows = components = [];
  if (product.productType === "PROCESSED") {
    const recipe = await tx.productComponent.findMany({ where: { productId: product.id }, orderBy: { componentId: "asc" }, select: { componentId: true, quantity: true, component: { select: { costPrice: true } } } });
    if (!recipe.length) throw new CheckoutError(`Món ${product.name} chưa sẵn sàng.`);
    rows = components = recipe.map((row) => ({ productId: row.componentId, quantity: row.quantity }));
    unitCost = recipe.reduce((sum, row) => sum + Number(row.component.costPrice) * row.quantity, 0);
  }
  for (const row of rows) {
    const need = row.quantity * quantity;
    const reserved = await tx.$executeRaw`
      UPDATE "Inventory"
      SET "reservedQuantity" = "reservedQuantity" + ${need}
      WHERE "productId" = ${row.productId}
        AND (quantity - "reservedQuantity") >= ${need}
    `;
    if (reserved === 0) throw new CheckoutError(`Sản phẩm ${product.name} không đủ tồn.`);
  }
  return { components, unitCost };
}

export async function createPublicCheckoutOrder(tx: Prisma.TransactionClient, input: PublicCheckoutInput) {
  const validItems = normalizeCartItems(input.items);
  if (!validItems.length) throw new CheckoutError("Giỏ hàng trống.");
  if (!input.customerName || !input.phone) throw new CheckoutError("Thiếu tên hoặc số điện thoại.");

  // Upsert customer theo phone để tránh duplicate
  const phone = input.phone.trim();
  const existing = await tx.customer.findFirst({ where: { phone } });
  const customer = existing
    ? await tx.customer.update({
        where: { id: existing.id },
        data: {
          name: input.customerName,
          email: input.email ?? existing.email,
          address: input.address ?? existing.address,
        },
      })
    : await tx.customer.create({
        data: {
          name: input.customerName,
          phone,
          email: input.email,
          address: input.address,
          source: "Website",
          notes: input.note,
        },
      });

  let subtotal = 0;
  const orderItems = [];
  for (const item of validItems) {
    const product = await tx.product.findUnique({ where: { id: item.id } });
    if (!product || product.status !== "ACTIVE") throw new CheckoutError("Sản phẩm không hợp lệ.");

    const reserved = await reserveCheckoutLine(tx, product, item.quantity);

    const price = Number(product.promotionPrice || product.salePrice);
    subtotal += price * item.quantity;
    orderItems.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity: item.quantity,
      costPrice: reserved.unitCost,
      salePrice: price,
      total: price * item.quantity,
      stockComponents: reserved.components ?? undefined,
    });
  }

  const setting = await tx.storeSetting.findUnique({ where: { id: "default" } });
  const shippingFee = Number(setting?.shippingFee || 0);
  const couponCode = input.couponCode?.toUpperCase() || "";
  let discount = 0;
  if (couponCode) {
    const now = new Date();
    const promotion = await tx.promotion.findUnique({ where: { code: couponCode } });
    if (!promotion || promotion.status !== "ACTIVE") throw new CheckoutError("Mã giảm giá không hợp lệ.");
    if (promotion.kind !== "INVOICE" || promotion.timeFrom !== null || promotion.timeTo !== null || promotion.weekdays.length || promotion.branchIds.length || promotion.customerGroupIds.length) throw new CheckoutError("Chương trình này áp dụng tại quầy.");
    if (promotion.startsAt && promotion.startsAt > now) throw new CheckoutError("Mã giảm giá chưa bắt đầu.");
    if (promotion.endsAt && promotion.endsAt < now) throw new CheckoutError("Mã giảm giá đã hết hạn.");
    if (promotion.usageLimit != null && promotion.usedCount >= promotion.usageLimit) throw new CheckoutError("Mã giảm giá đã hết lượt sử dụng.");
    discount = calcDiscount(promotion, subtotal);
    if (discount <= 0) throw new CheckoutError("Đơn hàng chưa đủ điều kiện áp dụng mã giảm giá.");
    const used = await tx.promotion.updateMany({ where: { id: promotion.id, status: "ACTIVE", OR: [{ usageLimit: null }, { usedCount: { lt: tx.promotion.fields.usageLimit } }] }, data: { usedCount: { increment: 1 } } });
    if (!used.count) throw new CheckoutError("Mã giảm giá đã hết lượt sử dụng.");
  }

  const order = await tx.order.create({
    data: {
      orderCode: orderCode(),
      customerId: customer.id,
      subtotal,
      shippingFee,
      discount,
      total: Math.max(0, subtotal + shippingFee - discount),
      orderStatus: "NEW",
      paymentStatus: "UNPAID",
      channel: "WEB",
      note: input.note,
      items: { create: orderItems },
    },
  });
  await tx.activityLog.create({ data: { action: "PUBLIC_CHECKOUT", entityType: "Order", entityId: order.id, description: `Khách đặt đơn ${order.orderCode}` } });
  return { orderCode: order.orderCode, orderId: order.id };
}
