import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { BatchesClient } from "./BatchesClient";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const VN_OFFSET = 7 * 3_600_000;

/** Số ngày còn lại tính theo ngày Việt Nam (hạn lưu ở 00:00 giờ VN). */
function daysLeft(expiry: Date) {
  const todayStart = Math.floor((Date.now() + VN_OFFSET) / DAY) * DAY - VN_OFFSET;
  return Math.floor((expiry.getTime() - todayStart) / DAY);
}

function vnDate(date: Date) {
  return new Date(date.getTime() + VN_OFFSET).toISOString().slice(0, 10);
}

export default async function BatchesPage() {
  await requireAdminPageUser("inventory:read", "/admin/inventory/batches");
  await requireAdminPageFeature("batches");
  const [batches, branches] = await Promise.all([
    prisma.productBatch.findMany({
      where: { quantity: { gt: 0 }, product: { trackExpiry: true } },
      orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: { product: { select: { name: true, sku: true, costPrice: true } }, branch: { select: { name: true } } },
    }),
    prisma.branch.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const rows = batches.map((batch) => ({
    id: batch.id,
    productName: batch.product.name,
    sku: batch.product.sku,
    branchId: batch.branchId,
    branchName: batch.branch.name,
    code: batch.code,
    expiryDate: batch.expiryDate ? vnDate(batch.expiryDate) : null,
    daysLeft: batch.expiryDate ? daysLeft(batch.expiryDate) : null,
    quantity: batch.quantity,
    value: batch.quantity * Number(batch.product.costPrice),
  }));
  return <BatchesClient rows={rows} branches={branches} />;
}
