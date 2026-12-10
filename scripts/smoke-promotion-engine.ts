import assert from "node:assert/strict";
import { applyPromotions, eligiblePromotions, type PromotionRule, type PromotionCart } from "../apps/web/src/server/services/promotion-engine";

const context = { now: new Date("2026-12-09T03:00:00Z"), branchId: "b", customerGroupId: "g", subtotal: 300_000 };
const cart: PromotionCart = { lines: [{ key: "a", productId: "p", parentId: "parent", categoryId: "c", brandId: "brand", quantity: 3, unitPrice: 100_000, fixedPrice: false }], context };
const rule = (id: string, extra: Partial<PromotionRule> = {}): PromotionRule => ({ id, name: id, kind: "INVOICE", status: "ACTIVE", discountType: "PERCENT", discountValue: 10, minOrder: 0, maxDiscount: null, usageLimit: null, usedCount: 0, startsAt: null, endsAt: null, productIds: [], categoryIds: [], brandIds: [], weekdays: [], branchIds: [], customerGroupIds: [], timeFrom: null, timeTo: null, buyQuantity: null, giftQuantity: null, giftProductId: null, tiers: null, ...extra });
let checks = 0;
function test(name: string, run: () => void) { run(); checks++; console.log(`PASS ${name}`); }
test("invoice", () => assert.equal(applyPromotions(cart, [rule("i")], ["i"]).invoiceDiscount, 30_000));
test("item per unit and parent scope", () => assert.equal(applyPromotions(cart, [rule("i", { kind: "ITEM_DISCOUNT", productIds: ["parent"], discountType: "FIXED", discountValue: 20_000 })], ["i"]).lineDiscounts.a, 60_000));
test("gift multiples", () => { const result = applyPromotions(cart, [rule("g", { kind: "BUY_X_GET_Y", buyQuantity: 1, giftQuantity: 2, giftProductId: "gift", giftPrice: 10_000 })], ["g"]); assert.equal(result.gifts[0].quantity, 6); assert.equal(result.orderPromotions[0].amount, 60_000); });
test("highest tier", () => assert.equal(applyPromotions(cart, [rule("t", { kind: "QUANTITY_TIER", tiers: [{ minQuantity: 2, percent: 10 }, { minQuantity: 3, percent: 20 }] })], ["t"]).lineDiscounts.a, 60_000));
test("voucher", () => assert.equal(applyPromotions(cart, [rule("v", { kind: "VOUCHER" })], [], { id: "v1", promotionId: "v", usedAt: null }).invoiceDiscount, 30_000));
test("used voucher", () => assert.throws(() => applyPromotions(cart, [rule("v", { kind: "VOUCHER" })], [], { id: "v1", promotionId: "v", usedAt: context.now }), /đã được sử dụng/));
test("stack takes maximum per line then invoice", () => { const result = applyPromotions(cart, [rule("i"), rule("a", { kind: "ITEM_DISCOUNT", discountValue: 20 }), rule("b", { kind: "ITEM_DISCOUNT", discountValue: 30 })], ["i", "a", "b"]); assert.equal(result.lineDiscounts.a, 90_000); assert.equal(result.invoiceDiscount, 21_000); assert.equal(result.total, 189_000); assert.equal(result.orderPromotions.reduce((s, p) => s + p.amount, 0), 111_000); });
test("nonnegative", () => assert.equal(applyPromotions(cart, [rule("i", { discountType: "FIXED", discountValue: 999999 }), rule("a", { kind: "ITEM_DISCOUNT", discountType: "FIXED", discountValue: 999999 })], ["i", "a"]).total, 0));
test("two invoices rejected", () => assert.throws(() => applyPromotions(cart, [rule("a"), rule("b")], ["a", "b"]), /một/));
for (const [name, extra] of Object.entries({ hours: { timeFrom: 660, timeTo: 720 }, weekday: { weekdays: [0] }, branch: { branchIds: ["other"] }, group: { customerGroupIds: ["other"] }, expired: { endsAt: new Date("2026-01-01") }, exhausted: { usageLimit: 1, usedCount: 1 } })) test(name, () => { const r = rule(name, extra); assert.equal(eligiblePromotions(cart, [r]).length, 0); assert.throws(() => applyPromotions(cart, [r], [name]), new RegExp(name)); });
test("overnight Vietnam time", () => assert.equal(eligiblePromotions({ ...cart, context: { ...context, now: new Date("2026-12-09T17:30:00Z") } }, [rule("night", { timeFrom: 1320, timeTo: 120, weekdays: [4] })]).length, 1));
test("fixed prices exclude item promotion", () => assert.equal(eligiblePromotions({ ...cart, lines: cart.lines.map(l => ({ ...l, fixedPrice: true })) }, [rule("fixed", { kind: "ITEM_DISCOUNT" })]).length, 0));
test("invoice minimum after item discount", () => assert.throws(() => applyPromotions(cart, [rule("invoice", { minOrder: 290000 }), rule("item", { kind: "ITEM_DISCOUNT" })], ["invoice", "item"]), /invoice/));
test("missing customer group", () => assert.equal(eligiblePromotions({ ...cart, context: { ...context, customerGroupId: null } }, [rule("group", { customerGroupIds: ["g"] })]).length, 0));
test("max invoice discount", () => assert.equal(applyPromotions(cart, [rule("cap", { maxDiscount: 5000 })], ["cap"]).invoiceDiscount, 5000));
test("gift cannot use locked lines", () => assert.equal(eligiblePromotions({ ...cart, lines: cart.lines.map(l => ({ ...l, fixedPrice: true })) }, [rule("gift", { kind: "BUY_X_GET_Y", buyQuantity: 1, giftQuantity: 1, giftProductId: "gift" })]).length, 0));
test("parent category scope", () => assert.equal(eligiblePromotions({ ...cart, lines: cart.lines.map(l => ({ ...l, parentCategoryId: "parent-category" })) }, [rule("category", { kind: "ITEM_DISCOUNT", categoryIds: ["parent-category"] })]).length, 1));
test("losing item rule does not consume a use", () => assert.deepEqual(applyPromotions(cart, [rule("loser", { kind: "ITEM_DISCOUNT" }), rule("winner", { kind: "ITEM_DISCOUNT", discountValue: 20 })], ["loser", "winner"]).orderPromotions.map(p => p.promotionId), ["winner"]));
console.log(`${checks} promotion engine checks passed`);
