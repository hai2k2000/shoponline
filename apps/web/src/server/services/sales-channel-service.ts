import { Prisma, type SalesChannelType, type ChannelOrderStatus, type SalesChannel } from "@/generated/prisma/client";
import { openSecrets, sealSecrets } from "@/lib/secret-box";
import { AdminFormError } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { salesChannelAdapter, type PulledOrder } from "@/server/integrations/sales-channels";
import { orderCode, transitionOrderStatus } from "@/server/services/order-service";
import { reserveForOrderLine, expandStockLines } from "@/server/services/recipe-service";
import { branchQuantityOf, lockBranchStock } from "@/server/services/inventory-service";

export const channelNames: Record<SalesChannelType, string> = {
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  LAZADA: "Lazada",
  FACEBOOK: "Facebook",
};

export function publicChannel(row: SalesChannel) {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    enabled: row.enabled,
    provider: row.provider,
    shopId: row.shopId,
    branchId: row.branchId,
    autoSyncStock: row.autoSyncStock,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    savedSecrets: Object.keys(openSecrets(row.secrets) ?? {}),
  };
}

function isDuplicate(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function messageOf(error: unknown) {
  return error instanceof AdminFormError ? error.message : "Không thể đồng bộ đơn hàng.";
}

async function recordSync(channelId: string, action: "STOCK_PUSH" | "ORDER_PULL" | "STATUS_UPDATE" | "TEST", status: "SUCCESS" | "FAILED" | "PARTIAL", message: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.channelSyncLog.create({
      data: { channelId, action, status, message, createdById: userId },
    });
    await tx.activityLog.create({
      data: { userId, action: "UPDATE", entityType: "SalesChannel", entityId: channelId, description: `${action}: ${message}` },
    });
  });
}

async function requireChannel(type: SalesChannelType) {
  const channel = await prisma.salesChannel.findUnique({ where: { type } });
  if (!channel || !channel.enabled) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Kênh chưa được bật.");
  }
  return channel;
}

export async function saveChannel(input: {
  type: SalesChannelType;
  enabled?: boolean;
  provider?: "MOCK" | "LIVE";
  shopId?: string | null;
  branchId?: string | null;
  autoSyncStock?: boolean;
  secrets?: Record<string, string | null>;
}, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"channel:" + input.type}))`;
    const current = await tx.salesChannel.findUnique({ where: { type: input.type } });
    if (input.branchId) {
      const branch = await tx.branch.findFirst({ where: { id: input.branchId, status: "ACTIVE" } });
      if (!branch) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chi nhánh không hoạt động.");
    }
    const merged = { ...(openSecrets(current?.secrets) ?? {}) };
    for (const [key, value] of Object.entries(input.secrets ?? {})) {
      if (value?.trim()) merged[key] = value;
    }
    const values = {
      name: channelNames[input.type],
      enabled: input.enabled ?? current?.enabled ?? false,
      provider: input.provider ?? current?.provider ?? "MOCK",
      shopId: input.shopId === undefined ? current?.shopId : input.shopId,
      branchId: input.branchId === undefined ? current?.branchId : input.branchId,
      autoSyncStock: input.autoSyncStock ?? current?.autoSyncStock ?? false,
      secrets: Object.keys(merged).length ? sealSecrets(merged) : current?.secrets,
    };
    const row = await tx.salesChannel.upsert({
      where: { type: input.type },
      create: { type: input.type, ...values },
      update: values,
    });
    await tx.activityLog.create({
      data: { userId, action: "UPDATE", entityType: "SalesChannel", entityId: row.id, description: `Cập nhật kênh ${row.name}` },
    });
    return publicChannel(row);
  });
}

export async function syncStock(type: SalesChannelType, userId: string) {
  const channel = await requireChannel(type);
  try {
    const links = await prisma.channelProductLink.findMany({
      where: { channelId: channel.id, status: "ACTIVE", product: { status: "ACTIVE" } },
      include: { product: { include: { inventory: true, branchStocks: true } } },
    });
    const defaultBranch = await prisma.branch.findFirst({
      where: { status: "ACTIVE" },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    const stock = links.map((link) => {
      const total = link.product.inventory?.quantity ?? 0;
      const reserved = link.product.inventory?.reservedQuantity ?? 0;
      // Reservations are shop-wide, so deduct all holds conservatively from a branch.
      const quantity = channel.branchId
        ? branchQuantityOf(link.product.branchStocks, channel.branchId, defaultBranch?.id ?? "", total)
        : total;
      return {
        id: link.id,
        productId: link.productId,
        channelSku: link.channelSku,
        productName: link.product.name,
        quantity: Math.max(0, quantity - reserved),
      };
    });
    const result = await salesChannelAdapter(type, channel.provider).pushStock(stock);
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      for (const row of stock) {
        await tx.channelProductLink.update({
          where: { id: row.id },
          data: { lastPushedQuantity: row.quantity, lastPushedAt: now },
        });
      }
      await tx.salesChannel.update({ where: { id: channel.id }, data: { lastSyncedAt: now } });
      await tx.activityLog.create({
        data: { userId, action: "UPDATE", entityType: "SalesChannel", entityId: channel.id, description: `Lưu tồn đẩy ${stock.length} liên kết` },
      });
    });
    await recordSync(channel.id, "STOCK_PUSH", "SUCCESS", `Đã đẩy tồn ${result.pushed} liên kết. Tồn chi nhánh trừ toàn bộ số giữ của cửa hàng.`, userId);
    return result;
  } catch (error) {
    await recordSync(channel.id, "STOCK_PUSH", "FAILED", messageOf(error), userId);
    throw error;
  }
}

async function importOrder(channel: SalesChannel, item: PulledOrder, userId: string, retryId?: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      let row;
      if (retryId) {
        await tx.$queryRaw`SELECT id FROM "ChannelOrder" WHERE id = ${retryId} FOR UPDATE`;
        row = await tx.channelOrder.findUniqueOrThrow({ where: { id: retryId } });
        if (row.orderId || row.status !== "FAILED") return "skipped" as const;
      } else {
        // Claim the unique channel/code before reserving or creating an internal order.
        row = await tx.channelOrder.create({
          data: { channelId: channel.id, channelOrderCode: item.channelOrderCode, raw: item },
        });
      }
      const lines = [];
      for (const line of [...item.lines].sort((a, b) => a.channelSku.localeCompare(b.channelSku))) {
        const link = await tx.channelProductLink.findFirst({
          where: { channelId: channel.id, channelSku: line.channelSku, status: "ACTIVE", product: { status: "ACTIVE" } },
          include: { product: true },
        });
        if (!link) throw new AdminFormError("BUSINESS_RULE_ERROR", `Chưa liên kết SKU sàn: ${line.channelSku}`);
        if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
          throw new AdminFormError("BUSINESS_RULE_ERROR", "Số lượng đơn sàn không hợp lệ.");
        }
        const reserved = await reserveForOrderLine(tx, link.productId, line.quantity);
        if (channel.branchId) {
          for (const stock of expandStockLines([{ productId: link.productId, quantity: line.quantity, components: reserved.components }])) {
            const quantity = await lockBranchStock(tx, channel.branchId, stock.productId);
            const inventory = await tx.inventory.findUniqueOrThrow({ where: { productId: stock.productId } });
            if (quantity < inventory.reservedQuantity) {
              throw new AdminFormError("BUSINESS_RULE_ERROR", "Chi nhánh không đủ tồn khả dụng để giữ hàng.");
            }
          }
        }
        lines.push({
          productId: link.productId,
          productName: link.product.name,
          sku: link.product.sku,
          quantity: line.quantity,
          costPrice: reserved.unitCost,
          salePrice: link.product.salePrice,
          total: Number(link.product.salePrice) * line.quantity,
          stockComponents: reserved.components ?? undefined,
        });
      }
      if (!lines.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn sàn không có hàng hóa.");
      const customer = await tx.customer.findFirst({ where: { phone: item.receiverPhone, status: { not: "ARCHIVED" } } });
      const total = lines.reduce((sum, line) => sum + line.total, 0);
      const order = await tx.order.create({
        data: {
          orderCode: orderCode(),
          channel: channel.type,
          branchId: channel.branchId,
          customerId: customer?.id,
          subtotal: total,
          total,
          orderStatus: "NEW",
          paymentStatus: "UNPAID",
          note: `${item.note} Người nhận: ${item.receiverName}`,
          items: { create: lines },
        },
      });
      await tx.channelOrder.update({ where: { id: row.id }, data: { orderId: order.id, status: "NEW", error: null } });
      await tx.activityLog.create({
        data: { userId, action: "CREATE_ORDER", entityType: "Order", entityId: order.id, description: `Nhập đơn sàn ${item.channelOrderCode}` },
      });
      return "created" as const;
    });
  } catch (error) {
    if (isDuplicate(error)) {
      const existing = await prisma.channelOrder.findUnique({
        where: { channelId_channelOrderCode: { channelId: channel.id, channelOrderCode: item.channelOrderCode } },
      });
      if (existing) return "skipped" as const;
    }
    const message = messageOf(error);
    await prisma.$transaction(async (tx) => {
      if (retryId) {
        await tx.channelOrder.updateMany({ where: { id: retryId, status: "FAILED", orderId: null }, data: { error: message } });
      } else {
        // A competing successful import must never be overwritten by a failed attempt.
        await tx.channelOrder.createMany({
          data: [{ channelId: channel.id, channelOrderCode: item.channelOrderCode, status: "FAILED", raw: item, error: message }],
          skipDuplicates: true,
        });
      }
      await tx.activityLog.create({
        data: { userId, action: "UPDATE", entityType: "SalesChannel", entityId: channel.id, description: `Đơn ${item.channelOrderCode}: ${message}` },
      });
    });
    return "failed" as const;
  }
}

export async function pullOrders(type: SalesChannelType, userId: string) {
  const channel = await requireChannel(type);
  try {
    const links = await prisma.channelProductLink.findMany({
      where: { channelId: channel.id, status: "ACTIVE" },
      include: { product: true },
      orderBy: { createdAt: "asc" },
    });
    const incoming = await salesChannelAdapter(type, channel.provider, channel.shopId ?? undefined).pullOrders(null, links.map((link) => ({
      productId: link.productId,
      channelSku: link.channelSku,
      productName: link.product.name,
      quantity: 0,
    })));
    const result = { created: 0, failed: 0, skipped: 0 };
    for (const item of incoming) {
      result[await importOrder(channel, item, userId)] += 1;
    }
    await recordSync(channel.id, "ORDER_PULL", result.failed ? "PARTIAL" : "SUCCESS", `Tạo ${result.created} đơn, ${result.failed} lỗi, bỏ qua ${result.skipped} đơn trùng.`, userId);
    return result;
  } catch (error) {
    await recordSync(channel.id, "ORDER_PULL", "FAILED", messageOf(error), userId);
    throw error;
  }
}

export async function retryChannelOrder(id: string, userId: string) {
  const row = await prisma.channelOrder.findUnique({ where: { id }, include: { channel: true } });
  if (!row) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn sàn.");
  if (!row.channel.enabled) throw new AdminFormError("BUSINESS_RULE_ERROR", "Kênh chưa được bật.");
  if (row.channel.provider !== "MOCK") {
    try {
      await salesChannelAdapter(row.channel.type, row.channel.provider).testConnection();
    } catch (error) {
      await recordSync(row.channelId, "ORDER_PULL", "FAILED", messageOf(error), userId);
      throw error;
    }
  }
  if (row.status !== "FAILED" || !row.raw) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ thử lại đơn FAILED.");
  const result = await importOrder(row.channel, row.raw as unknown as PulledOrder, userId, id);
  await recordSync(row.channelId, "ORDER_PULL", result === "failed" ? "PARTIAL" : "SUCCESS", `Thử lại ${row.channelOrderCode}: ${result}`, userId);
  if (result === "failed") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa nhập được đơn. Kiểm tra lỗi trong danh sách đơn sàn.");
  return { result };
}

export async function testChannel(type: SalesChannelType, userId: string) {
  const channel = await requireChannel(type);
  try {
    const message = await salesChannelAdapter(type, channel.provider).testConnection();
    await recordSync(channel.id, "TEST", "SUCCESS", message, userId);
    return { message };
  } catch (error) {
    await recordSync(channel.id, "TEST", "FAILED", messageOf(error), userId);
    throw error;
  }
}

// Called after the order transaction commits; adapter failure never rolls back a local order.
export async function notifyChannelOrderStatus(orderId: string, userId: string) {
  const rows = await prisma.channelOrder.findMany({ where: { orderId }, include: { channel: true } });
  for (const row of rows) {
    try {
      await salesChannelAdapter(row.channel.type, row.channel.provider).updateStatus(row.channelOrderCode, row.status);
      await recordSync(row.channelId, "STATUS_UPDATE", "SUCCESS", `${row.channelOrderCode}: ${row.status}`, userId);
    } catch (error) {
      await recordSync(row.channelId, "STATUS_UPDATE", "FAILED", messageOf(error), userId);
    }
  }
}

export async function updateChannelOrderStatus(id: string, status: ChannelOrderStatus, userId: string) {
  const row = await prisma.channelOrder.findUnique({ where: { id }, include: { channel: true } });
  if (!row?.orderId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn sàn chưa có đơn nội bộ.");
  if (status !== "CANCELLED" && status !== "COMPLETED") {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Trạng thái không hợp lệ.");
  }
  if (row.channel.provider !== "MOCK") {
    try {
      await salesChannelAdapter(row.channel.type, row.channel.provider).updateStatus(row.channelOrderCode, status);
    } catch (error) {
      await recordSync(row.channelId, "STATUS_UPDATE", "FAILED", messageOf(error), userId);
      throw error;
    }
  }
  await prisma.$transaction((tx) => transitionOrderStatus(tx, row.orderId!, status, userId));
  await notifyChannelOrderStatus(row.orderId, userId);
  return { id, status };
}
