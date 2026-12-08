import "dotenv/config";
import { createHmac } from "crypto";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { CheckoutError, createPublicCheckoutOrder } from "../apps/web/src/server/services/checkout-service";

const prisma = newPrismaClient();
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3002";
const secret = process.env.AUTH_SECRET || "change-this-before-production";

function tokenFor(user: { id: string; email: string; role: string }) {
  const body = Buffer.from(JSON.stringify({ userId: user.id, email: user.email, role: user.role, exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

async function post(path: string, values: Record<string, string | number | null>, errorIncludes?: string) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== null) body.set(key, String(value));
  const response = await fetch(`${baseUrl}${path}`, { method: "POST", body, redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" } });
  const location = response.headers.get("location") || "";
  if (![303, 307, 308].includes(response.status)) throw new Error(`${path} failed HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
  const decodedLocation = decodeURIComponent(location.replace(/\+/g, " "));
  if (errorIncludes) {
    if (!decodedLocation.includes("error=") || !decodedLocation.includes(errorIncludes)) {
      throw new Error(`${path}: expected redirect error including "${errorIncludes}", got "${decodedLocation}".`);
    }
    return;
  }
  if (decodedLocation.includes("error=")) throw new Error(`${path}: unexpected redirect error "${decodedLocation}".`);
}

function expectCheckoutError(error: unknown, messageIncludes: string, label: string) {
  if (!(error instanceof CheckoutError) || !error.message.includes(messageIncludes)) {
    throw new Error(`${label}: expected CheckoutError including "${messageIncludes}", got ${error instanceof Error ? error.message : String(error)}.`);
  }
}

async function inventoryFor(productId: string) {
  return prisma.inventory.findUniqueOrThrow({ where: { productId } });
}

async function main() {
  const admin = await prisma.user.findFirst({ where: { email: "admin@shoponline.local", status: "ACTIVE" } });
  if (!admin) throw new Error("Missing active admin user.");
  const sessionToken = tokenFor(admin);
  const stamp = Date.now().toString().slice(-8);

  const category = await prisma.category.create({
    data: { name: `Product Flow Smoke ${stamp}`, slug: `product-flow-smoke-${stamp}`, status: "ACTIVE" },
  });
  const product = await prisma.product.create({
    data: {
      categoryId: category.id,
      name: `Product Flow Smoke ${stamp}`,
      slug: `product-flow-smoke-product-${stamp}`,
      sku: `FLOW-SMOKE-${stamp}`,
      costPrice: 20000,
      salePrice: 50000,
      status: "ACTIVE",
      minStock: 1,
      inventory: { create: { quantity: 0, reservedQuantity: 0 } },
    },
  });

  const purchaseNote = `product flow smoke purchase ${stamp}`;
  await post("/api/admin/purchases", { sessionToken, productId: product.id, quantity: 5, costPrice: 18000, shippingFee: 0, expectedAt: null, note: purchaseNote });
  const purchase = await prisma.purchaseOrder.findFirstOrThrow({ where: { note: purchaseNote }, orderBy: { createdAt: "desc" } });
  await post("/api/admin/purchases/status", { sessionToken, id: purchase.id, status: "RECEIVED" });
  await post("/api/admin/purchases/status", { sessionToken, id: purchase.id, status: "RECEIVED" });
  const afterReceive = await inventoryFor(product.id);
  if (afterReceive.quantity !== 5 || afterReceive.reservedQuantity !== 0) throw new Error(`Expected received inventory 5/0, got ${afterReceive.quantity}/${afterReceive.reservedQuantity}.`);
  const importTransactions = await prisma.inventoryTransaction.count({ where: { productId: product.id, type: "IMPORT", note: `Nhập kho ${purchase.code}` } });
  if (importTransactions !== 1) throw new Error(`Expected one purchase import transaction, got ${importTransactions}.`);

  const orderNote = `product flow smoke paid order ${stamp}`;
  await post("/api/admin/orders", { sessionToken, productId: product.id, quantity: 2, customerId: null, shippingFee: 0, discount: 0, note: orderNote });
  const order = await prisma.order.findFirstOrThrow({ where: { note: orderNote }, orderBy: { createdAt: "desc" } });
  const afterOrder = await inventoryFor(product.id);
  if (afterOrder.quantity !== 5 || afterOrder.reservedQuantity !== 2) throw new Error(`Expected order reserve 5/2, got ${afterOrder.quantity}/${afterOrder.reservedQuantity}.`);

  await post("/api/admin/payments", { sessionToken, orderId: order.id, amount: Number(order.total), method: "CASH", reference: `FLOW-SMOKE-${stamp}`, note: "product flow smoke payment" });
  const paid = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  if (paid.paymentStatus !== "PAID") throw new Error(`Expected PAID order after full payment, got ${paid.paymentStatus}.`);

  await post("/api/admin/orders/status", { sessionToken, id: order.id, status: "COMPLETED" });
  const afterComplete = await inventoryFor(product.id);
  if (afterComplete.quantity !== 3 || afterComplete.reservedQuantity !== 0) throw new Error(`Expected completed inventory 3/0, got ${afterComplete.quantity}/${afterComplete.reservedQuantity}.`);

  await post("/api/admin/orders/status", { sessionToken, id: order.id, status: "CANCELLED" }, "chỉ có thể xử lý trả hàng");

  await post("/api/admin/payments", { sessionToken, orderId: order.id, amount: 1, method: "CASH", reference: `FLOW-OVER-${stamp}`, note: "product flow smoke overpay" }, "vượt quá");

  const shippingOrderNote = `product flow smoke returned before completion ${stamp}`;
  await post("/api/admin/orders", { sessionToken, productId: product.id, quantity: 1, customerId: null, shippingFee: 0, discount: 0, note: shippingOrderNote });
  const shippingOrder = await prisma.order.findFirstOrThrow({ where: { note: shippingOrderNote }, orderBy: { createdAt: "desc" } });
  await post("/api/admin/orders/status", { sessionToken, id: shippingOrder.id, status: "SHIPPING" });
  await post("/api/admin/orders/status", { sessionToken, id: shippingOrder.id, status: "RETURNED" });
  const afterPreCompleteReturn = await inventoryFor(product.id);
  if (afterPreCompleteReturn.quantity !== 3 || afterPreCompleteReturn.reservedQuantity !== 0) {
    throw new Error(`Expected pre-completion return to release reserve 3/0, got ${afterPreCompleteReturn.quantity}/${afterPreCompleteReturn.reservedQuantity}.`);
  }

  try {
    await prisma.$transaction((tx) => createPublicCheckoutOrder(tx, {
      items: [{ id: product.id, quantity: 1.5 }],
      customerName: `Product Flow Checkout ${stamp}`,
      phone: `06${stamp}`,
      email: null,
      address: null,
      note: `product flow smoke invalid checkout ${stamp}`,
      couponCode: null,
    }));
    throw new Error("Expected fractional checkout quantity to fail.");
  } catch (error) {
    expectCheckoutError(error, "Giỏ hàng không hợp lệ", "Fractional checkout quantity");
  }
  const afterInvalidCheckout = await inventoryFor(product.id);
  if (afterInvalidCheckout.quantity !== 3 || afterInvalidCheckout.reservedQuantity !== 0) {
    throw new Error(`Invalid checkout changed inventory to ${afterInvalidCheckout.quantity}/${afterInvalidCheckout.reservedQuantity}.`);
  }

  console.log("ShopOnline product flow smoke passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
