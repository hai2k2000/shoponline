import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { vnTodayIso } from "@/lib/store-settings";
import { messagingConfigOf, messagingProvider, MessagingProviderError, normalizePhone, renderMessage, type MessageEventId, type MessageVariables } from "@/server/integrations/messaging";
import { getIntegration } from "@/server/services/integration-service";

/* ------------------------------------------------------------------ */
/* Tin nhắn Zalo ZNS / SMS: hàng đợi và gửi                              */
/* ------------------------------------------------------------------ */
// Messages are queued inside business transactions (DB only) and sent afterwards by dispatchQueuedMessages,
// which calls the provider outside any transaction. A row stuck in SENDING (crash) goes back to the queue.

const MAX_ATTEMPTS = 3;
const STUCK_SENDING_MS = 5 * 60_000;
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));

async function activeMessaging(db: Prisma.TransactionClient) {
  const state = await getIntegration(db, "MESSAGING");
  const provider = messagingProvider(state.provider);
  if (!state.enabled || !provider) return null;
  return { state, provider, config: messagingConfigOf(state.config) };
}

/**
 * Xếp tin theo sự kiện vào hàng đợi (chỉ ghi DB, an toàn trong transaction nghiệp vụ).
 * Bỏ qua khi chưa bật, sự kiện tắt, khách không có số di động hợp lệ hoặc đã có tin cùng dedupeKey.
 */
export async function enqueueEventMessage(tx: Prisma.TransactionClient, event: Exclude<MessageEventId, "MANUAL">, input: { customerId: string; orderId?: string | null; dedupeKey: string; variables: Omit<MessageVariables, "Ten_Cua_Hang">; userId: string | null }) {
  const active = await activeMessaging(tx);
  const rule = active?.config.events[event];
  if (!active || !rule?.enabled) return null;
  const customer = await tx.customer.findUnique({ where: { id: input.customerId }, select: { phone: true } });
  const phone = normalizePhone(customer?.phone);
  if (!phone) return null;
  const existing = await tx.messageLog.findUnique({ where: { dedupeKey: input.dedupeKey }, select: { id: true } });
  if (existing) return null;
  const store = await tx.storeSetting.findUnique({ where: { id: "default" }, select: { storeName: true } });
  const variables: MessageVariables = { ...input.variables, Ten_Cua_Hang: store?.storeName || "ShopOnline" };
  return tx.messageLog.create({
    data: {
      channel: active.provider.channel,
      provider: active.provider.id,
      event,
      customerId: input.customerId,
      orderId: input.orderId || null,
      phone,
      content: renderMessage(rule.text, variables),
      templateId: active.provider.channel === "ZNS" ? rule.znsTemplateId || null : null,
      params: variables,
      dedupeKey: input.dedupeKey,
      createdById: input.userId,
    },
  });
}

/** Gửi các tin đang chờ (tối đa `limit` tin). Trả về số tin gửi được và số tin lỗi. */
export async function dispatchQueuedMessages(db: PrismaClient, limit = 20, onlyIds: string[] | null = null) {
  const active = await activeMessaging(db);
  if (!active) return { sent: 0, failed: 0, skipped: 0 };
  await db.messageLog.updateMany({ where: { status: "SENDING", updatedAt: { lt: new Date(Date.now() - STUCK_SENDING_MS) } }, data: { status: "QUEUED" } });
  // Claim rows atomically so two dispatchers never send the same message.
  const claimed = await db.$transaction(async (tx) => {
    const rows = onlyIds
      ? await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "MessageLog" WHERE status = 'QUEUED' AND id = ANY(${onlyIds}) ORDER BY "createdAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED`
      : await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "MessageLog" WHERE status = 'QUEUED' ORDER BY "createdAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
    if (!rows.length) return [];
    await tx.messageLog.updateMany({ where: { id: { in: rows.map((row) => row.id) } }, data: { status: "SENDING", attempts: { increment: 1 } } });
    return tx.messageLog.findMany({ where: { id: { in: rows.map((row) => row.id) } } });
  });
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const message of claimed) {
    if (message.provider !== active.provider.id) {
      await db.messageLog.update({ where: { id: message.id }, data: { status: "SKIPPED", error: "Đã đổi nhà cung cấp tin nhắn sau khi xếp hàng." } });
      skipped += 1;
      continue;
    }
    try {
      const result = await active.provider.send({
        phone: message.phone,
        text: message.content || "",
        templateId: message.templateId,
        params: (message.params || {}) as Record<string, string>,
        sandbox: active.state.sandbox,
        secrets: active.state.secrets,
        config: active.config,
        providerConfig: active.state.config,
      });
      await db.messageLog.update({ where: { id: message.id }, data: { status: "SENT", sentAt: new Date(), providerRef: result.providerRef, error: null } });
      sent += 1;
    } catch (error) {
      const text = error instanceof MessagingProviderError ? error.message : "Nhà cung cấp tin nhắn không phản hồi.";
      if (!(error instanceof MessagingProviderError)) console.error("Message send failed", error);
      // Configuration errors will not fix themselves: fail at once. Network errors retry up to MAX_ATTEMPTS.
      const final = error instanceof MessagingProviderError || message.attempts >= MAX_ATTEMPTS;
      await db.messageLog.update({ where: { id: message.id }, data: { status: final ? "FAILED" : "QUEUED", error: text.slice(0, 500) } });
      failed += 1;
    }
  }
  return { sent, failed, skipped };
}

/** Gửi tin tay tới một số điện thoại (thử nội dung, chăm sóc khách). */
export async function sendManualMessage(db: PrismaClient, input: { phone: string; text: string; customerId: string | null }, userId: string) {
  const active = await activeMessaging(db);
  if (!active) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa bật tin nhắn. Thiết lập ở Thiết lập › Tin nhắn Zalo, SMS.");
  if (active.provider.channel === "ZNS") throw new AdminFormError("BUSINESS_RULE_ERROR", "Zalo ZNS chỉ gửi theo mẫu đã duyệt, không gửi nội dung tự do.");
  const phone = normalizePhone(input.phone);
  if (!phone) throw new AdminFormError("VALIDATION_ERROR", "Số điện thoại di động không hợp lệ.");
  const text = input.text.trim();
  if (!text || text.length > 459) throw new AdminFormError("VALIDATION_ERROR", "Nội dung từ 1 đến 459 ký tự.");
  const message = await db.$transaction(async (tx) => {
    const created = await tx.messageLog.create({ data: { channel: active.provider.channel, provider: active.provider.id, event: "MANUAL", customerId: input.customerId, phone, content: text, createdById: userId } });
    await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "MessageLog", entityId: created.id, description: `Gửi tin ${active.provider.name} tới ${phone.slice(0, 4)}***${phone.slice(-3)}` } });
    return created;
  });
  await dispatchQueuedMessages(db, 1, [message.id]);
  return db.messageLog.findUniqueOrThrow({ where: { id: message.id } });
}

/** Xếp tin chúc mừng sinh nhật cho khách có sinh nhật hôm nay (mỗi khách một lần mỗi năm) rồi gửi. */
export async function queueBirthdayMessages(db: PrismaClient, userId: string) {
  const active = await activeMessaging(db);
  if (!active) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa bật tin nhắn. Thiết lập ở Thiết lập › Tin nhắn Zalo, SMS.");
  if (!active.config.events.BIRTHDAY?.enabled) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa bật tin chúc mừng sinh nhật trong thiết lập tin nhắn.");
  const today = vnTodayIso();
  const customers = await db.$queryRaw<Array<{ id: string; name: string; points: number }>>`
    SELECT id, name, points FROM "Customer"
    WHERE status <> 'ARCHIVED' AND birthday IS NOT NULL AND phone IS NOT NULL
      AND to_char(birthday + interval '7 hours', 'MM-DD') = ${today.slice(5)}`;
  let queued = 0;
  for (const customer of customers) {
    const created = await db.$transaction((tx) => enqueueEventMessage(tx, "BIRTHDAY", { customerId: customer.id, dedupeKey: `BIRTHDAY:${customer.id}:${today.slice(0, 4)}`, variables: { Ten_Khach: customer.name, Diem: String(customer.points) }, userId }));
    if (created) queued += 1;
  }
  await db.activityLog.create({ data: { userId, action: "CREATE", entityType: "MessageLog", entityId: `BIRTHDAY:${today}`, description: `Xếp ${queued} tin chúc mừng sinh nhật ngày ${today} (${customers.length} khách có sinh nhật)` } });
  const result = await dispatchQueuedMessages(db, 200);
  return { birthdays: customers.length, queued, ...result };
}

export async function retryMessage(db: PrismaClient, id: string, userId: string) {
  const message = await db.messageLog.findUnique({ where: { id } });
  if (!message) throw new AdminFormError("NOT_FOUND", "Không tìm thấy tin nhắn.");
  if (message.status !== "FAILED" && message.status !== "SKIPPED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ gửi lại tin bị lỗi.");
  const active = await activeMessaging(db);
  if (!active) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa bật tin nhắn.");
  await db.messageLog.update({ where: { id }, data: { status: "QUEUED", attempts: 0, error: null, provider: active.provider.id, channel: active.provider.channel } });
  await db.activityLog.create({ data: { userId, action: "UPDATE", entityType: "MessageLog", entityId: id, description: `Gửi lại tin ${message.event} tới ${message.phone.slice(0, 4)}***${message.phone.slice(-3)}` } });
  await dispatchQueuedMessages(db, 1, [id]);
  return db.messageLog.findUniqueOrThrow({ where: { id } });
}

/** Biến dùng cho tin cảm ơn sau mua hàng. */
export function orderMessageVariables(input: { customerName: string; orderCode: string; total: number; points: number | null }) {
  return { Ten_Khach: input.customerName, Ma_Don: input.orderCode, Tong_Tien: money(input.total), Diem: String(input.points ?? 0) };
}
