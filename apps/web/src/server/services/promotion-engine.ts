export type PromotionKind = "INVOICE" | "ITEM_DISCOUNT" | "BUY_X_GET_Y" | "QUANTITY_TIER" | "VOUCHER";
export type PromotionLine = { key: string; productId: string; parentId?: string | null; categoryId?: string | null; brandId?: string | null; parentCategoryId?: string | null; parentBrandId?: string | null; quantity: number; unitPrice: number; fixedPrice: boolean };
export type PromotionContext = { now: Date; branchId: string | null; customerGroupId: string | null; subtotal: number };
export type PromotionCart = { lines: PromotionLine[]; context: PromotionContext };
export type PromotionRule = {
  id: string; name: string; kind: PromotionKind; status: string;
  discountType: string; discountValue: number; minOrder: number; maxDiscount: number | null;
  usageLimit: number | null; usedCount: number; startsAt: Date | null; endsAt: Date | null;
  productIds: string[]; categoryIds: string[]; brandIds: string[];
  buyQuantity: number | null; giftProductId: string | null; giftQuantity: number | null; giftPrice?: number;
  tiers: unknown; timeFrom: number | null; timeTo: number | null;
  weekdays: number[]; branchIds: string[]; customerGroupIds: string[];
};
export type PromotionVoucher = { id: string; promotionId: string; usedAt: Date | null };
export type AppliedPromotion = { promotionId: string; voucherId: string | null; kind: PromotionKind; name: string; amount: number };
export class PromotionError extends Error {}

function fail(p: PromotionRule): never { throw new PromotionError(`Chương trình ${p.name} không đủ điều kiện áp dụng.`); }
function matches(line: PromotionLine, p: PromotionRule) {
  if (line.fixedPrice) return false;
  return !p.productIds.length && !p.categoryIds.length && !p.brandIds.length ||
    [line.productId, line.parentId].some(id => !!id && p.productIds.includes(id)) ||
    [line.categoryId, line.parentCategoryId].some(id => !!id && p.categoryIds.includes(id)) ||
    [line.brandId, line.parentBrandId].some(id => !!id && p.brandIds.includes(id));
}
function allowed(p: PromotionRule, c: PromotionContext) {
  const vietnam = new Date(c.now.getTime() + 7 * 60 * 60 * 1000);
  const minute = vietnam.getUTCHours() * 60 + vietnam.getUTCMinutes();
  const from = p.timeFrom ?? 0, to = p.timeTo ?? 1439;
  return p.status === "ACTIVE" && (!p.startsAt || p.startsAt <= c.now) && (!p.endsAt || p.endsAt >= c.now) &&
    (p.usageLimit === null || p.usedCount < p.usageLimit) &&
    (from <= to ? minute >= from && minute <= to : minute >= from || minute <= to) &&
    (!p.weekdays.length || p.weekdays.includes(vietnam.getUTCDay())) &&
    (!p.branchIds.length || !!c.branchId && p.branchIds.includes(c.branchId)) &&
    (!p.customerGroupIds.length || !!c.customerGroupId && p.customerGroupIds.includes(c.customerGroupId));
}
const capped = (amount: number, ceiling: number) => Math.max(0, Math.min(Math.round(amount), Math.round(ceiling)));
function discount(p: PromotionRule, subtotal: number) {
  const raw = p.discountType === "PERCENT" ? subtotal * p.discountValue / 100 : p.discountValue;
  return capped(Math.min(raw, p.maxDiscount ?? raw), subtotal);
}
function itemAmounts(cart: PromotionCart, p: PromotionRule) {
  const lines = cart.lines.filter(line => matches(line, p));
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0);
  let percent = p.discountValue;
  if (p.kind === "QUANTITY_TIER") {
    const tiers = Array.isArray(p.tiers) ? p.tiers as { minQuantity: number; percent: number }[] : [];
    percent = tiers.filter(t => t.minQuantity <= quantity).sort((a, b) => b.minQuantity - a.minQuantity)[0]?.percent ?? 0;
  }
  const amounts = lines.map(line => ({ key: line.key, amount: capped(p.kind === "QUANTITY_TIER" || p.discountType === "PERCENT" ? line.unitPrice * line.quantity * percent / 100 : p.discountValue * line.quantity, line.unitPrice * line.quantity) }));
  return { lines, quantity, amounts };
}

export function applyPromotions(cart: PromotionCart, promotions: PromotionRule[], selectedIds: string[], voucher?: PromotionVoucher | null) {
  if (voucher?.usedAt) throw new PromotionError("Voucher đã được sử dụng");
  const ids = [...new Set([...selectedIds, ...(voucher ? [voucher.promotionId] : [])])];
  const selected = ids.map(id => { const p = promotions.find(p => p.id === id); if (!p) throw new PromotionError("Chương trình được chọn không còn tồn tại."); return p; });
  const invoices = selected.filter(p => p.kind === "INVOICE" || p.kind === "VOUCHER");
  if (invoices.length > 1) throw new PromotionError("Chỉ được chọn một khuyến mại hóa đơn hoặc voucher.");
  const lineDiscounts: Record<string, number> = {};
  const winners = new Map<string, string>();
  const gifts: { productId: string; quantity: number; price: number; note: string; promotionId: string }[] = [];
  const orderPromotions: AppliedPromotion[] = selected.map(p => ({ promotionId: p.id, voucherId: p.kind === "VOUCHER" ? voucher?.id ?? null : null, kind: p.kind, name: p.name, amount: 0 }));
  for (const p of selected) {
    if (!allowed(p, cart.context)) fail(p);
    if (p.kind === "VOUCHER" && voucher?.promotionId !== p.id) fail(p);
    if (p.kind === "INVOICE" || p.kind === "VOUCHER") continue;
    const { lines, quantity, amounts } = itemAmounts(cart, p);
    if (!lines.length || cart.context.subtotal < p.minOrder) fail(p);
    if (p.kind === "BUY_X_GET_Y") {
      const giftQuantity = p.buyQuantity && p.giftQuantity ? Math.floor(quantity / p.buyQuantity) * p.giftQuantity : 0;
      if (!p.giftProductId || giftQuantity <= 0) fail(p);
      gifts.push({ productId: p.giftProductId, quantity: giftQuantity, price: 0, note: `Tặng: ${p.name}`, promotionId: p.id });
      orderPromotions.find(row => row.promotionId === p.id)!.amount = Math.round((p.giftPrice ?? 0) * giftQuantity);
    } else {
      if (!amounts.some(row => row.amount > 0)) fail(p);
      for (const row of amounts) if (row.amount > (lineDiscounts[row.key] ?? 0)) { lineDiscounts[row.key] = row.amount; winners.set(row.key, p.id); }
    }
  }
  for (const [key, id] of winners) orderPromotions.find(row => row.promotionId === id)!.amount += lineDiscounts[key];
  const itemDiscount = Object.values(lineDiscounts).reduce((sum, amount) => sum + amount, 0);
  const subtotal = Math.max(0, Math.round(cart.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)) - itemDiscount);
  let invoiceDiscount = 0;
  if (invoices.length) {
    const p = invoices[0];
    if (subtotal < p.minOrder) fail(p);
    invoiceDiscount = discount(p, subtotal);
    orderPromotions.find(row => row.promotionId === p.id)!.amount = invoiceDiscount;
  }
  return { lineDiscounts, gifts, invoiceDiscount, itemDiscount, subtotal, total: subtotal - invoiceDiscount, orderPromotions: orderPromotions.filter(p => !["ITEM_DISCOUNT", "QUANTITY_TIER"].includes(p.kind) || p.amount > 0) };
}

export function eligiblePromotions(cart: PromotionCart, promotions: PromotionRule[], voucher?: PromotionVoucher | null) {
  return promotions.flatMap(p => {
    if (p.kind === "VOUCHER" && voucher?.promotionId !== p.id) return [];
    try {
      const result = applyPromotions(cart, [p], [p.id], p.kind === "VOUCHER" ? voucher : null);
      return [{ id: p.id, name: p.name, kind: p.kind, amount: result.orderPromotions[0].amount, gifts: result.gifts }];
    } catch (error) { if (error instanceof PromotionError) return []; throw error; }
  });
}
