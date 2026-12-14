import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { resolveDishOptions } from "@/server/services/dish-option-service";
import { createPosSale, type PosPaymentMethod, type PosSaleResult } from "@/server/services/pos-service";
import { applyDepositToOrder, heldDepositForTab } from "@/server/services/reservation-service";

/* ------------------------------------------------------------------ */
/* Phòng bàn và phiếu gọi món tại bàn                                   */
/* ------------------------------------------------------------------ */

export const MAX_TAB_LINES = 150;

function tabCode() {
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString();
  return `PG${now.slice(2, 4)}${now.slice(5, 7)}${now.slice(8, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export async function saveArea(tx: Prisma.TransactionClient, input: { id: string | null; name: string; sortOrder: number; branchId: string | null }, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên khu vực.");
  const duplicate = await tx.diningArea.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId: input.branchId, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Đã có khu vực cùng tên.");
  if (input.id) {
    const area = await tx.diningArea.update({ where: { id: input.id }, data: { name, sortOrder: input.sortOrder } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "DiningArea", entityId: area.id, description: `Cập nhật khu vực ${area.name}` } });
    return area;
  }
  const area = await tx.diningArea.create({ data: { name, sortOrder: input.sortOrder, branchId: input.branchId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "DiningArea", entityId: area.id, description: `Tạo khu vực ${area.name}` } });
  return area;
}

export async function archiveArea(tx: Prisma.TransactionClient, id: string, userId: string) {
  const area = await tx.diningArea.findUnique({ where: { id } });
  if (!area || area.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy khu vực.");
  const tables = await tx.diningTable.count({ where: { areaId: id, status: "ACTIVE" } });
  if (tables) throw new AdminFormError("BUSINESS_RULE_ERROR", `Khu vực còn ${tables} bàn. Chuyển hoặc ngừng dùng các bàn trước.`);
  await tx.diningArea.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "DiningArea", entityId: id, description: `Ngừng dùng khu vực ${area.name}` } });
}

export async function saveTable(tx: Prisma.TransactionClient, input: { id: string | null; name: string; areaId: string | null; seats: number; sortOrder: number; note: string | null; branchId: string | null }, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên phòng/bàn.");
  if (input.areaId) {
    const area = await tx.diningArea.findUnique({ where: { id: input.areaId } });
    if (!area || area.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Khu vực không còn sử dụng.");
  }
  const branchId = input.id ? (await tx.diningTable.findUnique({ where: { id: input.id }, select: { branchId: true } }))?.branchId ?? null : input.branchId;
  const duplicate = await tx.diningTable.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Đã có phòng/bàn cùng tên.");
  const data = { name, areaId: input.areaId, seats: input.seats, sortOrder: input.sortOrder, note: input.note };
  if (input.id) {
    const before = await tx.diningTable.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng/bàn.");
    const table = await tx.diningTable.update({ where: { id: input.id }, data });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "DiningTable", entityId: table.id, description: `Cập nhật phòng/bàn ${table.name}` } });
    return table;
  }
  const table = await tx.diningTable.create({ data: { ...data, branchId, qrToken: newQrToken() } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "DiningTable", entityId: table.id, description: `Tạo phòng/bàn ${table.name}` } });
  return table;
}

export async function archiveTable(tx: Prisma.TransactionClient, id: string, userId: string) {
  const table = await tx.diningTable.findUnique({ where: { id } });
  if (!table || table.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng/bàn.");
  const open = await tx.tableOrder.count({ where: { tableId: id, status: "OPEN" } });
  if (open) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn đang có khách. Thanh toán hoặc chuyển bàn trước.");
  await tx.diningTable.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "DiningTable", entityId: id, description: `Ngừng dùng phòng/bàn ${table.name}` } });
}

async function lockTable(tx: Prisma.TransactionClient, tableId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`table:${tableId}`}))`;
  const table = await tx.diningTable.findUnique({ where: { id: tableId } });
  if (!table || table.status !== "ACTIVE") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng/bàn.");
  return table;
}

/** Khóa phiếu đang mở (theo bàn của phiếu) để mọi thao tác trên cùng bàn chạy lần lượt. */
async function lockOpenTab(tx: Prisma.TransactionClient, tabId: string) {
  const found = await tx.tableOrder.findUnique({ where: { id: tabId }, select: { tableId: true } });
  if (!found) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu gọi món.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`table:${found.tableId}`}))`;
  const tab = await tx.tableOrder.findUnique({ where: { id: tabId }, include: { items: true, table: { select: { name: true } } } });
  if (!tab || tab.status !== "OPEN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu gọi món đã đóng. Tải lại màn hình.");
  return tab;
}

/** Mở bàn: trả về phiếu đang mở của bàn, hoặc tạo phiếu mới. */
export async function openTab(tx: Prisma.TransactionClient, tableId: string, input: { guests: number; note: string | null }, userId: string | null) {
  const table = await lockTable(tx, tableId);
  const open = await tx.tableOrder.findFirst({ where: { tableId, status: "OPEN" } });
  if (open) return open;
  const tab = await tx.tableOrder.create({ data: { code: tabCode(), tableId, branchId: table.branchId, guests: Math.max(1, input.guests), note: input.note, createdById: userId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "TableOrder", entityId: tab.id, description: `Mở ${table.name} (${tab.code}), ${tab.guests} khách` } });
  return tab;
}

export type TabItemInput = { productId: string; unitId: string | null; quantity: number; note: string | null; /** Ghi chú món (Tùy chọn) đã chọn. */ optionIds?: string[] | null };

/** Thêm món vào phiếu. Món chưa báo bếp cùng hàng, đơn vị, ghi chú được cộng dồn. */
export async function addTabItems(tx: Prisma.TransactionClient, tabId: string, items: TabItemInput[], source: "STAFF" | "QR", userId: string | null) {
  const tab = await lockOpenTab(tx, tabId);
  if (!items.length) throw new AdminFormError("VALIDATION_ERROR", "Chưa chọn món.");
  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, include: { units: true } });
  const byId = new Map(products.map((product) => [product.id, product]));
  const added: string[] = [];
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product || product.status === "ARCHIVED" || product.status === "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", "Có món không còn kinh doanh.");
    if (product.soldOutAt) throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} đang hết món.`);
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 1000) throw new AdminFormError("VALIDATION_ERROR", "Số lượng món không hợp lệ.");
    const unit = item.unitId ? product.units.find((candidate) => candidate.id === item.unitId) : null;
    if (item.unitId && !unit) throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn vị tính của ${product.name} không còn tồn tại.`);
    const picked = await resolveDishOptions(tx, product, item.optionIds);
    const price = (unit ? Number(unit.salePrice) : Number(product.promotionPrice || product.salePrice)) + picked.extra;
    const note = item.note?.trim() || null;
    const same = tab.items.find((line) => line.kitchenStatus === "PENDING" && line.productId === product.id && (line.unitId || null) === (unit?.id || null) && (line.note || null) === note && (line.options || null) === picked.label && Number(line.price) === price && line.source === source);
    if (same) {
      same.quantity += item.quantity;
      await tx.tableOrderItem.update({ where: { id: same.id }, data: { quantity: same.quantity } });
    } else {
      const line = await tx.tableOrderItem.create({ data: { tableOrderId: tab.id, productId: product.id, productName: product.name, unitId: unit?.id || null, unitName: unit?.name || product.unit, quantity: item.quantity, price, options: picked.label, note, source } });
      tab.items.push(line);
    }
    added.push(`${item.quantity} ${product.name}${picked.label ? ` (${picked.label})` : ""}`);
  }
  if (tab.items.filter((line) => line.kitchenStatus !== "CANCELLED").length > MAX_TAB_LINES) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_TAB_LINES} dòng món mỗi bàn.`);
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: tab.id, description: `${source === "QR" ? "Khách gọi qua QR" : "Gọi món"} ${tab.table.name}: ${added.join(", ")}`.slice(0, 1000) } });
  return { tabId: tab.id };
}

/**
 * Đổi số lượng hoặc ghi chú một món. Món chưa báo bếp sửa tự do (0 = xóa dòng).
 * Món đã báo bếp chỉ được giảm; giảm về 0 là hủy món (giữ dòng, trạng thái Đã hủy).
 */
export async function updateTabItem(tx: Prisma.TransactionClient, itemId: string, input: { quantity: number; note: string | null; reason?: string | null }, userId: string) {
  const found = await tx.tableOrderItem.findUnique({ where: { id: itemId }, select: { tableOrderId: true } });
  if (!found) throw new AdminFormError("NOT_FOUND", "Không tìm thấy món.");
  const tab = await lockOpenTab(tx, found.tableOrderId);
  const item = tab.items.find((line) => line.id === itemId)!;
  if (item.kitchenStatus === "CANCELLED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Món đã hủy.");
  if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 1000) throw new AdminFormError("VALIDATION_ERROR", "Số lượng món không hợp lệ.");
  const note = input.note?.trim() || null;
  if (item.kitchenStatus === "PENDING") {
    if (input.quantity === 0) await tx.tableOrderItem.delete({ where: { id: itemId } });
    else await tx.tableOrderItem.update({ where: { id: itemId }, data: { quantity: input.quantity, note } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: tab.id, description: `${tab.table.name}: ${item.productName} ${item.quantity} → ${input.quantity}` } });
    return { tabId: tab.id };
  }
  if (input.quantity > item.quantity) throw new AdminFormError("BUSINESS_RULE_ERROR", "Món đã báo bếp không tăng được số lượng. Gọi thêm món mới.");
  if (input.quantity === item.quantity) {
    if (note !== item.note) await tx.tableOrderItem.update({ where: { id: itemId }, data: { note } });
    return { tabId: tab.id };
  }
  const reason = input.reason?.trim().slice(0, 200) || "";
  if (!reason) throw new AdminFormError("VALIDATION_ERROR", "Nhập lý do hủy món đã báo bếp.");
  const cancelled = item.quantity - input.quantity;
  await cancelLine(tx, item, cancelled, { reason, source: "CASHIER", userId });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "TableOrder", entityId: tab.id, description: `${tab.table.name}: hủy ${cancelled} ${item.productName} đã báo bếp. Lý do: ${reason}`.slice(0, 1000) } });
  return { tabId: tab.id };
}

/** Lý do hủy món gợi ý (giống KiotViet). */
export const CANCEL_REASONS = ["Khách đổi món", "Khách chờ lâu", "Nhập nhầm món", "Hết món", "Món bị lỗi"] as const;

type CancellableLine = { id: string; tableOrderId: string; productId: string; productName: string; unitId: string | null; unitName: string; quantity: number; price: Prisma.Decimal; options: string | null; note: string | null; source: string; sentAt: Date | null };

/** Hủy `quantity` phần của một dòng đã báo bếp: hủy cả dòng hoặc tách phần hủy ra dòng riêng. */
async function cancelLine(tx: Prisma.TransactionClient, item: CancellableLine, quantity: number, meta: { reason: string; source: "CASHIER" | "KITCHEN"; userId: string }) {
  const data = { kitchenStatus: "CANCELLED" as const, cancelReason: meta.reason, cancelSource: meta.source, cancelledAt: new Date(), cancelledById: meta.userId };
  if (quantity >= item.quantity) {
    await tx.tableOrderItem.update({ where: { id: item.id }, data });
    return;
  }
  await tx.tableOrderItem.update({ where: { id: item.id }, data: { quantity: item.quantity - quantity } });
  await tx.tableOrderItem.create({ data: { tableOrderId: item.tableOrderId, productId: item.productId, productName: item.productName, unitId: item.unitId, unitName: item.unitName, quantity, price: item.price, options: item.options, note: item.note, source: item.source, sentAt: item.sentAt, ...data } });
}

/**
 * Bếp trả món: bếp/bar không làm được món đã báo (hết nguyên liệu, lỗi...). Món bị hủy kèm lý do,
 * thu ngân thấy ngay trên phiếu; có thể đánh dấu món hết tạm thời để không gọi thêm được.
 */
export async function kitchenReturnItem(tx: Prisma.TransactionClient, itemId: string, input: { quantity: number; reason: string; markSoldOut: boolean }, userId: string) {
  const found = await tx.tableOrderItem.findUnique({ where: { id: itemId }, select: { tableOrderId: true } });
  if (!found) throw new AdminFormError("NOT_FOUND", "Không tìm thấy món.");
  const tab = await lockOpenTab(tx, found.tableOrderId);
  const item = tab.items.find((line) => line.id === itemId)!;
  if (!["SENT", "COOKING"].includes(item.kitchenStatus)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ trả được món đang chờ hoặc đang làm. Tải lại màn hình.");
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > item.quantity) throw new AdminFormError("VALIDATION_ERROR", `Số lượng trả từ 1 đến ${item.quantity}.`);
  const reason = input.reason.trim().slice(0, 200);
  if (!reason) throw new AdminFormError("VALIDATION_ERROR", "Nhập lý do trả món.");
  await cancelLine(tx, item, input.quantity, { reason, source: "KITCHEN", userId });
  if (input.markSoldOut) await setProductsSoldOut(tx, [item.productId], true, userId);
  await tx.notification.create({ data: { level: "WARNING", title: `Bếp trả món ${tab.table.name}`, message: `${input.quantity} ${item.productName}: ${reason}`.slice(0, 500), entityType: "TableOrder", entityId: tab.id } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "TableOrder", entityId: tab.id, description: `Bếp trả ${input.quantity} ${item.productName} (${tab.table.name}). Lý do: ${reason}`.slice(0, 1000) } });
  return { tabId: tab.id };
}

/** Danh sách món đang bán cho bảng "Hết món" (thực đơn: món chế biến, hàng bán được, dịch vụ). */
export async function menuForSoldOut(db: { product: Prisma.TransactionClient["product"] }) {
  const products = await db.product.findMany({ where: { status: "ACTIVE" }, orderBy: [{ soldOutAt: { sort: "desc", nulls: "last" } }, { name: "asc" }], take: 1000, select: { id: true, name: true, soldOutAt: true, category: { select: { name: true } } } });
  return products.map((product) => ({ id: product.id, name: product.name, category: product.category?.name || null, soldOut: Boolean(product.soldOutAt) }));
}

/** Bật/tắt hết món tạm thời. */
export async function setProductsSoldOut(tx: Prisma.TransactionClient, productIds: string[], soldOut: boolean, userId: string) {
  const ids = [...new Set(productIds)];
  if (!ids.length) throw new AdminFormError("VALIDATION_ERROR", "Chưa chọn món.");
  const products = await tx.product.findMany({ where: { id: { in: ids }, status: { not: "ARCHIVED" } }, select: { id: true, name: true, soldOutAt: true } });
  if (products.length !== ids.length) throw new AdminFormError("NOT_FOUND", "Có món không còn tồn tại.");
  const changed = products.filter((product) => Boolean(product.soldOutAt) !== soldOut);
  if (!changed.length) return { changed: 0 };
  await tx.product.updateMany({ where: { id: { in: changed.map((product) => product.id) } }, data: { soldOutAt: soldOut ? new Date() : null } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Product", entityId: changed[0].id, description: `${soldOut ? "Báo hết món" : "Có món trở lại"}: ${changed.map((product) => product.name).join(", ")}`.slice(0, 1000) } });
  return { changed: changed.length };
}

/** Báo bếp: gửi các món chưa báo sang bếp/bar. */
export async function sendTabToKitchen(tx: Prisma.TransactionClient, tabId: string, userId: string) {
  const tab = await lockOpenTab(tx, tabId);
  const pending = tab.items.filter((line) => line.kitchenStatus === "PENDING");
  if (!pending.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không có món mới để báo bếp.");
  await tx.tableOrderItem.updateMany({ where: { id: { in: pending.map((line) => line.id) } }, data: { kitchenStatus: "SENT", sentAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: tab.id, description: `Báo bếp ${tab.table.name}: ${pending.map((line) => `${line.quantity} ${line.productName}`).join(", ")}`.slice(0, 1000) } });
  return { sent: pending.length };
}

/** Chuyển bàn; nếu bàn đích đang có khách thì gộp món vào phiếu của bàn đích. */
export async function moveTab(tx: Prisma.TransactionClient, tabId: string, toTableId: string, userId: string) {
  const found = await tx.tableOrder.findUnique({ where: { id: tabId }, select: { tableId: true } });
  if (!found) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu gọi món.");
  if (found.tableId === toTableId) throw new AdminFormError("VALIDATION_ERROR", "Chọn bàn khác để chuyển.");
  // Lock both tables in a fixed order so two opposite moves cannot deadlock.
  for (const id of [found.tableId, toTableId].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`table:${id}`}))`;
  const tab = await tx.tableOrder.findUnique({ where: { id: tabId }, include: { table: { select: { name: true } } } });
  if (!tab || tab.status !== "OPEN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu gọi món đã đóng. Tải lại màn hình.");
  const target = await tx.diningTable.findUnique({ where: { id: toTableId } });
  if (!target || target.status !== "ACTIVE") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bàn chuyển đến.");
  const targetTab = await tx.tableOrder.findFirst({ where: { tableId: toTableId, status: "OPEN" } });
  if (!targetTab) {
    await tx.tableOrder.update({ where: { id: tabId }, data: { tableId: toTableId, branchId: target.branchId ?? tab.branchId } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: tabId, description: `Chuyển ${tab.code} từ ${tab.table.name} sang ${target.name}` } });
    return { tabId, merged: false };
  }
  await tx.tableOrderItem.updateMany({ where: { tableOrderId: tabId }, data: { tableOrderId: targetTab.id } });
  await tx.tableOrder.update({ where: { id: targetTab.id }, data: { guests: targetTab.guests + tab.guests } });
  await tx.tableOrder.update({ where: { id: tabId }, data: { status: "CANCELLED", closedAt: new Date(), note: [tab.note, `Gộp vào ${targetTab.code}`].filter(Boolean).join(" · ") } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: targetTab.id, description: `Gộp ${tab.table.name} (${tab.code}) vào ${target.name} (${targetTab.code})` } });
  return { tabId: targetTab.id, merged: true };
}

export async function cancelTab(tx: Prisma.TransactionClient, tabId: string, reason: string | null, userId: string) {
  const tab = await lockOpenTab(tx, tabId);
  await tx.tableOrderItem.deleteMany({ where: { tableOrderId: tabId, kitchenStatus: "PENDING" } });
  await tx.tableOrderItem.updateMany({ where: { tableOrderId: tabId, kitchenStatus: { not: "CANCELLED" } }, data: { kitchenStatus: "CANCELLED", cancelReason: reason ? `Hủy phiếu: ${reason}`.slice(0, 200) : "Hủy phiếu", cancelSource: "CASHIER", cancelledAt: new Date(), cancelledById: userId } });
  await tx.tableOrder.update({ where: { id: tabId }, data: { status: "CANCELLED", closedAt: new Date(), note: [tab.note, reason].filter(Boolean).join(" · ") || null } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "TableOrder", entityId: tabId, description: `Hủy phiếu ${tab.code} ${tab.table.name}${reason ? `: ${reason}` : ""}` } });
}

export type TabPaymentInput = {
  customerId: string | null;
  discount: number;
  paymentMethod: PosPaymentMethod;
  amountPaid: number | null;
  cashReceived: number | null;
  splits?: Array<{ method: PosPaymentMethod; amount: number }> | null;
  reference: string | null;
  branchId: string | null;
  /** Thu khác; null = các khoản tự động đưa vào hóa đơn. */
  surchargeIds?: string[] | null;
};

/** Thanh toán: tạo đơn bán tại quầy từ các món chưa hủy (giá lúc gọi), xuất kho, đóng phiếu và trả bàn. */
export async function payTab(tx: Prisma.TransactionClient, tabId: string, input: TabPaymentInput, userId: string): Promise<PosSaleResult & { depositRefund: number; tableName: string }> {
  const tab = await lockOpenTab(tx, tabId);
  const lines = tab.items.filter((line) => line.kitchenStatus !== "CANCELLED");
  if (!lines.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn chưa có món để thanh toán.");
  const reservation = await heldDepositForTab(tx, tabId);
  const sale = await createPosSale(tx, {
    prepaid: reservation ? Number(reservation.depositAmount) : 0,
    items: lines.map((line) => ({ productId: line.productId, unitId: line.unitId, quantity: line.quantity, price: Number(line.price), note: [line.options, line.note].filter(Boolean).join(" · ") || null })),
    customerId: input.customerId,
    surchargeIds: input.surchargeIds ?? null,
    discount: input.discount,
    paymentMethod: input.paymentMethod,
    amountPaid: input.amountPaid,
    cashReceived: input.cashReceived,
    splits: input.splits,
    reference: input.reference,
    note: `${tab.table.name} (${tab.code})${tab.note ? ` · ${tab.note}` : ""}`,
    branchId: input.branchId,
    fixedBranchId: tab.branchId,
  }, userId);
  const deposit = reservation ? await applyDepositToOrder(tx, reservation, sale, userId) : null;
  await tx.tableOrderItem.updateMany({ where: { tableOrderId: tabId, kitchenStatus: "PENDING" }, data: { kitchenStatus: "SERVED" } });
  await tx.tableOrder.update({ where: { id: tabId }, data: { status: "PAID", orderId: sale.orderId, closedAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "TableOrder", entityId: tabId, description: `Thanh toán ${tab.table.name} (${tab.code}) bằng đơn ${sale.orderCode}: ${sale.total.toLocaleString("vi-VN")}đ` } });
  return { ...sale, depositRefund: deposit?.excess ?? 0, tableName: tab.table.name };
}

/* ------------------------------------------------------------------ */
/* Gọi món qua QR tại bàn                                               */
/* ------------------------------------------------------------------ */

export const QR_MAX_LINES_PER_ORDER = 20;
export const QR_MAX_QUANTITY = 20;
/** Số dòng món QR chưa được nhân viên xác nhận (báo bếp) tối đa mỗi bàn. */
export const QR_MAX_PENDING_LINES = 40;
/** Hai lần gửi món QR của cùng một bàn phải cách nhau ít nhất chừng này (chống bấm lặp, spam). */
export const QR_MIN_INTERVAL_MS = 10_000;

export function newQrToken() {
  return randomBytes(18).toString("base64url");
}

export async function rotateTableQr(tx: Prisma.TransactionClient, id: string, userId: string) {
  const table = await tx.diningTable.findUnique({ where: { id } });
  if (!table || table.status !== "ACTIVE") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng/bàn.");
  const saved = await tx.diningTable.update({ where: { id }, data: { qrToken: newQrToken() } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "DiningTable", entityId: id, description: `Tạo mã QR mới cho ${table.name} (mã cũ hết hiệu lực)` } });
  return { qrToken: saved.qrToken };
}

export async function setQrOrdering(tx: Prisma.TransactionClient, enabled: boolean, userId: string) {
  await tx.storeSetting.upsert({ where: { id: "default" }, update: { qrOrderingEnabled: enabled }, create: { id: "default", qrOrderingEnabled: enabled } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "StoreSetting", entityId: "default", description: `${enabled ? "Bật" : "Tắt"} gọi món qua QR tại bàn` } });
  return { enabled };
}

/** Bàn của mã QR nếu cửa hàng đang cho gọi món qua QR; null nếu mã sai, bàn ngừng dùng hoặc tính năng tắt. */
export async function qrTable(db: Prisma.TransactionClient, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [setting, table] = await Promise.all([
    db.storeSetting.findUnique({ where: { id: "default" }, select: { qrOrderingEnabled: true } }),
    db.diningTable.findUnique({ where: { qrToken: token }, select: { id: true, name: true, branchId: true, status: true, area: { select: { name: true } } } }),
  ]);
  if (!setting?.qrOrderingEnabled || !table || table.status !== "ACTIVE") return null;
  return table;
}

/** Khách gửi món từ QR: mở bàn nếu chưa có khách, thêm món nguồn QR (chờ nhân viên xác nhận báo bếp). */
export async function submitQrOrder(tx: Prisma.TransactionClient, token: string, items: Array<{ productId: string; quantity: number; note: string | null; optionIds?: string[] | null }>) {
  const table = await qrTable(tx, token);
  if (!table) throw new AdminFormError("NOT_FOUND", "Mã QR không còn hiệu lực. Vui lòng gọi nhân viên.");
  if (!items.length) throw new AdminFormError("VALIDATION_ERROR", "Chưa chọn món.");
  if (items.length > QR_MAX_LINES_PER_ORDER) throw new AdminFormError("VALIDATION_ERROR", `Mỗi lần gọi tối đa ${QR_MAX_LINES_PER_ORDER} món.`);
  if (items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > QR_MAX_QUANTITY)) throw new AdminFormError("VALIDATION_ERROR", `Số lượng mỗi món từ 1 đến ${QR_MAX_QUANTITY}.`);
  const products = await tx.product.findMany({ where: { id: { in: [...new Set(items.map((item) => item.productId))] }, status: "ACTIVE", soldOutAt: null }, select: { id: true } });
  if (products.length !== new Set(items.map((item) => item.productId)).size) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có món vừa hết hoặc ngừng bán. Tải lại thực đơn.");
  const tab = await openTab(tx, table.id, { guests: 1, note: null }, null);
  const qrLines = await tx.tableOrderItem.findMany({ where: { tableOrderId: tab.id, source: "QR" }, orderBy: { updatedAt: "desc" }, select: { createdAt: true, updatedAt: true, kitchenStatus: true } });
  // updatedAt also moves when a new QR order is merged into an existing pending line.
  if (qrLines[0] && Date.now() - Math.max(qrLines[0].createdAt.getTime(), qrLines[0].updatedAt.getTime()) < QR_MIN_INTERVAL_MS) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn vừa gửi món. Vui lòng đợi vài giây rồi gửi tiếp.");
  if (qrLines.filter((line) => line.kitchenStatus === "PENDING").length + items.length > QR_MAX_PENDING_LINES) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn có nhiều món đang chờ nhân viên xác nhận. Vui lòng gọi nhân viên.");
  await addTabItems(tx, tab.id, items.map((item) => ({ productId: item.productId, unitId: null, quantity: item.quantity, note: item.note?.trim().slice(0, 120) || null, optionIds: item.optionIds || null })), "QR", null);
  await tx.notification.create({ data: { level: "INFO", title: `${table.name} gọi món qua QR`, message: `${items.reduce((sum, item) => sum + item.quantity, 0)} món đang chờ xác nhận ở Thu ngân phòng bàn.`, entityType: "TableOrder", entityId: tab.id } });
  return { tabId: tab.id, tableName: table.name };
}

/* ------------------------------------------------------------------ */
/* Màn hình bếp, bar                                                    */
/* ------------------------------------------------------------------ */

const KITCHEN_NEXT: Record<string, string[]> = {
  SENT: ["COOKING", "READY", "SERVED"],
  COOKING: ["READY", "SERVED"],
  READY: ["SERVED"],
};
const KITCHEN_LABEL: Record<string, string> = { COOKING: "bắt đầu làm", READY: "đã xong", SERVED: "đã phục vụ" };

/** Bếp cập nhật trạng thái món: Đã báo bếp → Đang làm → Chờ cung ứng → Đã phục vụ. */
export async function setKitchenStatus(tx: Prisma.TransactionClient, itemIds: string[], status: "COOKING" | "READY" | "SERVED", userId: string) {
  const ids = [...new Set(itemIds)];
  if (!ids.length) throw new AdminFormError("VALIDATION_ERROR", "Chưa chọn món.");
  await tx.$queryRaw`SELECT id FROM "TableOrderItem" WHERE id = ANY(${ids}) FOR UPDATE`;
  const items = await tx.tableOrderItem.findMany({ where: { id: { in: ids } }, include: { tableOrder: { select: { id: true, status: true, table: { select: { name: true } } } } } });
  if (items.length !== ids.length) throw new AdminFormError("NOT_FOUND", "Có món không còn tồn tại. Tải lại màn hình.");
  const movable = items.filter((item) => item.tableOrder.status !== "CANCELLED" && (KITCHEN_NEXT[item.kitchenStatus] || []).includes(status));
  if (!movable.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Món đã được cập nhật ở máy khác. Tải lại màn hình.");
  await tx.tableOrderItem.updateMany({ where: { id: { in: movable.map((item) => item.id) } }, data: { kitchenStatus: status, ...(status === "READY" ? { readyAt: new Date() } : {}) } });
  const tables = [...new Set(movable.map((item) => item.tableOrder.table.name))].join(", ");
  await tx.activityLog.create({
    data: {
      userId,
      action: "UPDATE",
      entityType: "TableOrder",
      entityId: movable[0].tableOrder.id,
      description: `Bếp ${KITCHEN_LABEL[status]} ${tables}: ${movable.map((item) => `${item.quantity} ${item.productName}`).join(", ")}`.slice(0, 1000),
    },
  });
  return { updated: movable.length, skipped: ids.length - movable.length };
}
