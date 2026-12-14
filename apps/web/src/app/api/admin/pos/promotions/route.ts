import { assertAdminFeature } from "@/lib/admin-feature";
import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { AdminFormError } from "@/lib/admin-form";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { previewPromotionsSchema } from "@/lib/promotion-schema";
import { preparePosCart, promotionCart } from "@/server/services/pos-service";
import { loadSalePromotions } from "@/server/services/promotion-service";
import { applyPromotions, eligiblePromotions, PromotionError } from "@/server/services/promotion-engine";
import { currentShift } from "@/server/services/staff-service";

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", previewPromotionsSchema, async (input, user) => {
    if (input.customerOrderId) await assertAdminFeature("customerOrders");
    if (input.items.some((item) => item.optionIds?.length)) await assertAdminFeature("dishOptions");
    const branches = await currentBranch(user);
    if (input.branchId && !branches.branches.some(b => b.id === input.branchId)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chi nhánh không hợp lệ.");
    return prisma.$transaction(async tx => {
      let items = input.items;
      if (input.customerOrderId) {
        const order = await tx.customerOrder.findUnique({ where: { id: input.customerOrderId }, include: { items: true } });
        if (!order || order.customerId !== input.customerId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn đặt không hợp lệ.");
        items = input.items.map(item => {
          const locked = order.items.find(row => row.productId === item.productId && (row.unitId || null) === (item.unitId || null));
          return locked && !item.optionIds?.length ? { ...item, price: Number(locked.price) } : item;
        });
      }
      const prepared = await preparePosCart(tx, { ...input, items });
      const shift = await currentShift(tx, user.id);
      const cart = promotionCart(prepared.lines, { now: new Date(), branchId: shift?.branchId ?? input.branchId ?? branches.current?.id ?? null, customerGroupId: prepared.customer?.groupId ?? null });
      const loaded = await loadSalePromotions(tx, input.voucherCode);
      const available = eligiblePromotions(cart, loaded.promotions, loaded.voucher);
      try { return { available, applied: applyPromotions(cart, loaded.promotions, input.promotionIds, loaded.voucher) }; }
      catch (error) { if (error instanceof PromotionError) return { available, selectionError: error.message, applied: null }; throw error; }
    });
  }, { forbidden: "Bạn không có quyền bán hàng.", invalid: "Giỏ hàng không hợp lệ.", failed: "Không thể tính khuyến mại." });
}
