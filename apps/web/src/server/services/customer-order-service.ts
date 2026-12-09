import { Prisma, type CashFund } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { priceBookForSale } from "@/server/services/catalog-advanced-service";
import { releaseReservedStock, reserveStock } from "@/server/services/inventory-service";

/** Danh mục phiếu thu/chi tiền cọc đơn đặt hàng (báo cáo tài chính không tính là thu nhập/chi phí). */
export const ORDER_DEPOSIT_RECEIPT_CATEGORY = "Thu tiền cọc đặt hàng";
export const ORDER_DEPOSIT_REFUND_CATEGORY = "Hoàn cọc đặt hàng";
export const CUSTOMER_ORDER_STATUS_LABELS: Record<string, string> = { OPEN: "Đang giữ hàng", COMPLETED: "Đã lập hóa đơn", CANCELLED: "Đã hủy" };

const MAX_LINES = 200;
const STOCK_TYPES = new Set(["GOODS", "MANUFACTURED"]);
const money = (value: number) => value.toLocaleString("vi-VN");

export type CustomerOrderInput = {
  items: Array<{ productId: string; unitId?: string | null; quantity: number }>;
  customerId: string;
  priceBookId?: string | null;
  discount: number;
  deposit: number;
  depositFund: CashFund;
  expectedAt?: Date | null;
  note?: string | null;
  branchId?: string | null;
};

export function customerOrderCode() {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DH${now.toISOString().slice(0, 10).replaceAll("-", "")}${rand}`;
}

async function lockOrder(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "CustomerOrder" WHERE id = ${id} FOR UPDATE`;
  const order = await tx.customerOrder.findUnique({ where: { id }, include: { items: true, customer: { select: { name: true } } } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn đặt hàng.");
  return order;
}

async function lockOpenOrder(tx: Prisma.TransactionClient, id: string) {
  const order = await lockOrder(tx, id);
  if (order.status !== "OPEN") throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn ${order.code} đã ${order.status === "COMPLETED" ? "lập hóa đơn" : "hủy"}.`);
  return order;
}

/** Giữ hàng cho một dòng: đủ tồn thì giữ hết; thiếu tồn thì giữ phần còn lại nếu cửa hàng cho đặt khi hết hàng. */
async function reserveLine(tx: Prisma.TransactionClient, product: { id: string; name: string; unit: string; productType: string }, base: number, allowShort: boolean) {
  if (!STOCK_TYPES.has(product.productType)) return 0;
  const inventory = await tx.inventory.findUnique({ where: { productId: product.id }, select: { quantity: true, reservedQuantity: true } });
  const available = Math.max(0, (inventory?.quantity ?? 0) - (inventory?.reservedQuantity ?? 0));
  const hold = Math.min(base, available);
  if (hold < base && !allowShort) throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} chỉ còn ${available} ${product.unit} để giữ. Bật "Cho phép đặt hàng khi hết tồn" trong Thiết lập nếu muốn đặt trước.`);
  if (hold > 0) await reserveStock(tx, product.id, hold);
  return hold;
}

async function releaseLines(tx: Prisma.TransactionClient, items: Array<{ productId: string; reserved: number }>) {
  for (const item of items) if (item.reserved > 0) await releaseReservedStock(tx, item.productId, item.reserved);
}

/** Tạo đơn đặt hàng từ giỏ hàng ở quầy: chốt giá, giữ hàng, thu cọc (nếu có). */
export async function createCustomerOrder(tx: Prisma.TransactionClient, input: CustomerOrderInput, userId: string) {
  const merged = new Map<string, { productId: string; unitId: string | null; quantity: number }>();
  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) throw new AdminFormError("VALIDATION_ERROR", "Số lượng hàng không hợp lệ.");
    const key = `${item.productId}:${item.unitId || ""}`;
    merged.set(key, { productId: item.productId, unitId: item.unitId || null, quantity: (merged.get(key)?.quantity || 0) + item.quantity });
  }
  if (!merged.size) throw new AdminFormError("VALIDATION_ERROR", "Chưa có hàng trong đơn.");
  if (merged.size > MAX_LINES) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_LINES} mặt hàng mỗi đơn.`);

  const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
  if (!customer || customer.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn khách hàng để đặt hàng.");
  const productIds = [...new Set([...merged.values()].map((entry) => entry.productId))];
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, include: { units: true } });
  if (products.length !== productIds.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không còn tồn tại.");
  const inactive = products.find((product) => product.status === "ARCHIVED" || product.status === "DRAFT");
  if (inactive) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hàng ${inactive.name} đang ngừng kinh doanh.`);
  const productById = new Map(products.map((product) => [product.id, product]));
  const priceBook = input.priceBookId ? await priceBookForSale(tx, input.priceBookId, customer.groupId ?? null) : null;
  const setting = await tx.storeSetting.findUnique({ where: { id: "default" }, select: { allowOrderOutOfStock: true } });

  const lines = [...merged.values()].map((entry) => {
    const product = productById.get(entry.productId)!;
    const unit = entry.unitId ? product.units.find((candidate) => candidate.id === entry.unitId) : null;
    if (entry.unitId && !unit) throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn vị tính của ${product.name} không còn tồn tại.`);
    const price = unit ? Number(unit.salePrice) : priceBook?.prices.get(product.id) ?? Number(product.promotionPrice || product.salePrice);
    return { product, unit, conversion: unit?.conversion ?? 1, quantity: entry.quantity, price, total: price * entry.quantity };
  });
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  const discount = Math.min(Math.max(0, Math.round(input.discount || 0)), subtotal);
  const total = subtotal - discount;
  const deposit = Math.round(Math.max(0, input.deposit || 0));
  if (deposit > total) throw new AdminFormError("VALIDATION_ERROR", "Tiền cọc không được lớn hơn giá trị đơn.");

  const code = customerOrderCode();
  const items: Prisma.CustomerOrderItemCreateWithoutOrderInput[] = [];
  for (const line of lines) {
    const reserved = await reserveLine(tx, line.product, line.quantity * line.conversion, Boolean(setting?.allowOrderOutOfStock));
    items.push({ product: { connect: { id: line.product.id } }, productName: line.product.name, sku: line.product.sku, unitId: line.unit?.id ?? null, unitName: line.unit?.name ?? line.product.unit, conversion: line.conversion, quantity: line.quantity, price: line.price, total: line.total, reserved });
  }
  const order = await tx.customerOrder.create({
    data: {
      code,
      customerId: customer.id,
      branchId: input.branchId ?? null,
      priceBookId: priceBook?.id ?? null,
      subtotal,
      discount,
      total,
      expectedAt: input.expectedAt ?? null,
      note: input.note?.trim().slice(0, 500) || null,
      createdById: userId,
      items: { create: items },
    },
    include: { items: true },
  });
  if (deposit > 0) await addDeposit(tx, order.id, deposit, input.depositFund, userId);
  await tx.customerTimeline.create({ data: { customerId: customer.id, type: "ORDER", title: `Đặt hàng ${code}`, note: `Giá trị ${money(total)}đ${deposit ? `, cọc ${money(deposit)}đ` : ""}`, createdById: userId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "CustomerOrder", entityId: order.id, description: `Tạo đơn đặt hàng ${code} cho ${customer.name}: ${lines.length} mặt hàng, ${money(total)}đ` } });
  const short = order.items.filter((item) => item.reserved < item.quantity * item.conversion && STOCK_TYPES.has(productById.get(item.productId)!.productType));
  return { id: order.id, code, total, deposit, waiting: short.map((item) => ({ name: item.productName, missing: item.quantity * item.conversion - item.reserved })) };
}

/** Thu (thêm) tiền cọc: lập phiếu thu vào sổ quỹ. Các lần thu sau phải cùng quỹ với lần đầu. */
export async function addDeposit(tx: Prisma.TransactionClient, id: string, amount: number, fund: CashFund, userId: string) {
  const order = await lockOpenOrder(tx, id);
  const value = Math.round(amount);
  if (!(value > 0)) throw new AdminFormError("VALIDATION_ERROR", "Tiền cọc phải lớn hơn 0.");
  const current = Number(order.depositAmount);
  if (current + value > Number(order.total)) throw new AdminFormError("VALIDATION_ERROR", `Tổng cọc không được lớn hơn giá trị đơn (${money(Number(order.total))}đ).`);
  if (order.depositFund && order.depositFund !== fund) throw new AdminFormError("VALIDATION_ERROR", `Đơn đã cọc bằng ${order.depositFund === "CASH" ? "tiền mặt" : "chuyển khoản"}, thu thêm cùng hình thức.`);
  const voucher = await createCashVoucher(tx, { type: "RECEIPT", fund, category: ORDER_DEPOSIT_RECEIPT_CATEGORY, amount: value, partnerName: order.customer.name, note: `Cọc đơn đặt hàng ${order.code}`, occurredAt: null }, userId, { customerId: order.customerId, branchId: order.branchId });
  await tx.customerOrder.update({ where: { id }, data: { depositAmount: current + value, depositFund: fund, depositStatus: "HELD" } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "CustomerOrder", entityId: id, description: `Thu cọc ${money(value)}đ đơn đặt ${order.code}, phiếu ${voucher.code}` } });
  return { id, voucherCode: voucher.code, deposit: current + value };
}

/** Hủy đơn đặt: trả hàng đang giữ về kho; cọc phải chọn hoàn lại hoặc khách mất cọc. */
export async function cancelCustomerOrder(tx: Prisma.TransactionClient, id: string, reason: string | null, deposit: "REFUND" | "FORFEIT" | null, userId: string) {
  const order = await lockOpenOrder(tx, id);
  const held = order.depositStatus === "HELD" ? Number(order.depositAmount) : 0;
  if (held > 0 && !deposit) throw new AdminFormError("VALIDATION_ERROR", `Đơn đã cọc ${money(held)}đ: chọn hoàn cọc hoặc khách mất cọc.`);
  await releaseLines(tx, order.items);
  if (held > 0 && deposit === "REFUND") {
    await createCashVoucher(tx, { type: "PAYMENT", fund: order.depositFund || "CASH", category: ORDER_DEPOSIT_REFUND_CATEGORY, amount: held, partnerName: order.customer.name, note: `Hoàn cọc đơn đặt hàng ${order.code}`, occurredAt: null }, userId, { customerId: order.customerId, branchId: order.branchId });
  }
  await tx.customerOrder.update({
    where: { id },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason?.trim().slice(0, 200) || null, items: { updateMany: { where: {}, data: { reserved: 0 } } }, ...(held > 0 ? { depositStatus: deposit === "REFUND" ? "REFUNDED" : "FORFEITED", depositSettledAt: new Date() } : {}) },
  });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "CustomerOrder", entityId: id, description: `Hủy đơn đặt ${order.code}${held ? `, ${deposit === "REFUND" ? "hoàn cọc" : "khách mất cọc"} ${money(held)}đ` : ""}${reason ? `: ${reason}` : ""}`.slice(0, 1000) } });
  return { id };
}

/** Giữ thêm hàng cho các dòng còn chờ hàng (sau khi nhập hàng về). */
export async function topUpReservations(tx: Prisma.TransactionClient, id: string, userId: string) {
  const order = await lockOpenOrder(tx, id);
  const products = await tx.product.findMany({ where: { id: { in: order.items.map((item) => item.productId) } }, select: { id: true, name: true, unit: true, productType: true } });
  const byId = new Map(products.map((product) => [product.id, product]));
  let added = 0;
  for (const item of order.items) {
    const missing = item.quantity * item.conversion - item.reserved;
    if (missing <= 0) continue;
    const hold = await reserveLine(tx, byId.get(item.productId)!, missing, true);
    if (hold > 0) {
      await tx.customerOrderItem.update({ where: { id: item.id }, data: { reserved: item.reserved + hold } });
      added += hold;
    }
  }
  if (added) await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "CustomerOrder", entityId: id, description: `Giữ thêm ${added} sản phẩm cho đơn đặt ${order.code}` } });
  return { id, added };
}

/** Gộp các đơn đặt của cùng khách vào đơn đầu tiên: chuyển hàng đang giữ và tiền cọc, các đơn kia đánh dấu đã gộp. */
export async function mergeCustomerOrders(tx: Prisma.TransactionClient, ids: string[], userId: string) {
  const unique = [...new Set(ids)];
  if (unique.length < 2) throw new AdminFormError("VALIDATION_ERROR", "Chọn ít nhất 2 đơn đặt để gộp.");
  const orders: Awaited<ReturnType<typeof lockOpenOrder>>[] = [];
  for (const id of unique) orders.push(await lockOpenOrder(tx, id));
  orders.sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  const [target, ...others] = orders;
  if (others.some((order) => order.customerId !== target.customerId)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ gộp các đơn đặt của cùng một khách hàng.");
  const funds = new Set(orders.filter((order) => order.depositStatus === "HELD").map((order) => order.depositFund));
  if (funds.size > 1) throw new AdminFormError("BUSINESS_RULE_ERROR", "Các đơn đã cọc bằng hình thức khác nhau (tiền mặt và chuyển khoản), không gộp được.");

  const lines = new Map(target.items.map((item) => [`${item.productId}:${item.unitId || ""}`, { ...item }]));
  for (const order of others) {
    for (const item of order.items) {
      const key = `${item.productId}:${item.unitId || ""}`;
      const current = lines.get(key);
      if (current) {
        const quantity = current.quantity + item.quantity;
        const total = Number(current.total) + Number(item.total);
        await tx.customerOrderItem.update({ where: { id: current.id }, data: { quantity, total, price: total / quantity, reserved: current.reserved + item.reserved } });
        lines.set(key, { ...current, quantity, total: new Prisma.Decimal(total), reserved: current.reserved + item.reserved });
        await tx.customerOrderItem.delete({ where: { id: item.id } });
      } else {
        await tx.customerOrderItem.update({ where: { id: item.id }, data: { orderId: target.id } });
        lines.set(key, item);
      }
    }
  }
  const sum = (key: "subtotal" | "discount" | "total" | "depositAmount") => orders.reduce((total, order) => total + Number(order[key]), 0);
  const deposit = sum("depositAmount");
  await tx.customerOrder.update({
    where: { id: target.id },
    data: { subtotal: sum("subtotal"), discount: sum("discount"), total: sum("total"), depositAmount: deposit, depositFund: deposit > 0 ? [...funds][0] ?? null : null, depositStatus: deposit > 0 ? "HELD" : "NONE", note: [target.note, ...others.map((order) => `Gộp ${order.code}`)].filter(Boolean).join(" · ").slice(0, 500) },
  });
  for (const order of others) {
    await tx.customerOrder.update({ where: { id: order.id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: `Gộp vào ${target.code}`, mergedIntoId: target.id, subtotal: 0, discount: 0, total: 0, depositAmount: 0, depositStatus: "NONE" } });
  }
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "CustomerOrder", entityId: target.id, description: `Gộp ${others.map((order) => order.code).join(", ")} vào đơn đặt ${target.code}` } });
  return { id: target.id, code: target.code };
}

/**
 * Lập hóa đơn từ đơn đặt (gọi trong giao dịch bán tại quầy, trước createPosSale): trả hàng đang giữ để bán,
 * trả về giá đã chốt theo dòng và tiền cọc đang giữ.
 */
export async function beginInvoiceFromOrder(tx: Prisma.TransactionClient, id: string, customerId: string | null) {
  const order = await lockOpenOrder(tx, id);
  if (customerId && customerId !== order.customerId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Hóa đơn từ đơn đặt phải cùng khách hàng với đơn đặt.");
  await releaseLines(tx, order.items);
  await tx.customerOrderItem.updateMany({ where: { orderId: id }, data: { reserved: 0 } });
  const prices = new Map(order.items.map((item) => [`${item.productId}:${item.unitId || ""}`, Number(item.price)]));
  return { order, prices, deposit: order.depositStatus === "HELD" ? Number(order.depositAmount) : 0 };
}

/** Sau khi tạo hóa đơn: đóng đơn đặt, cọc lớn hơn hóa đơn thì hoàn phần dư. */
export async function finishInvoiceFromOrder(tx: Prisma.TransactionClient, order: { id: string; code: string; customerId: string; branchId: string | null; depositFund: CashFund | null; customer: { name: string } }, deposit: number, invoice: { orderId: string; orderCode: string; prepaid: number }, userId: string) {
  const excess = deposit - invoice.prepaid;
  if (excess > 0) {
    await createCashVoucher(tx, { type: "PAYMENT", fund: order.depositFund || "CASH", category: ORDER_DEPOSIT_REFUND_CATEGORY, amount: excess, partnerName: order.customer.name, note: `Hoàn phần cọc dư đơn đặt ${order.code} (hóa đơn ${invoice.orderCode})`, occurredAt: null }, userId, { customerId: order.customerId, branchId: order.branchId });
  }
  await tx.customerOrder.update({ where: { id: order.id }, data: { status: "COMPLETED", completedAt: new Date(), invoiceId: invoice.orderId, ...(deposit > 0 ? { depositStatus: "APPLIED", depositSettledAt: new Date() } : {}) } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "CustomerOrder", entityId: order.id, description: `Lập hóa đơn ${invoice.orderCode} từ đơn đặt ${order.code}${deposit ? `, trừ cọc ${money(invoice.prepaid)}đ` : ""}${excess > 0 ? `, hoàn cọc dư ${money(excess)}đ` : ""}` } });
  return { excess: Math.max(0, excess) };
}

/** Số lượng khách đặt (đơn vị cơ bản) theo hàng hóa, từ các đơn đặt đang mở. */
export async function orderedQuantities(db: Prisma.TransactionClient | { customerOrderItem: Prisma.TransactionClient["customerOrderItem"] }, productIds?: string[]) {
  const rows = await db.customerOrderItem.findMany({ where: { order: { status: "OPEN" }, ...(productIds ? { productId: { in: productIds } } : {}) }, select: { productId: true, quantity: true, conversion: true } });
  const map = new Map<string, number>();
  for (const row of rows) map.set(row.productId, (map.get(row.productId) || 0) + row.quantity * row.conversion);
  return map;
}
