import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { MESSAGE_EVENTS, messagingProvider } from "@/server/integrations/messaging";
import { getIntegration } from "@/server/services/integration-service";
import { MessagesClient } from "./MessagesClient";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const user = await requireAdminPageUser("customers:read", "/admin/messages");
  const [state, messages, queued] = await Promise.all([
    getIntegration(prisma, "MESSAGING"),
    prisma.messageLog.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.messageLog.count({ where: { status: "QUEUED" } }),
  ]);
  const customerIds = [...new Set(messages.map((message) => message.customerId).filter((id): id is string => Boolean(id)))];
  const orderIds = [...new Set(messages.map((message) => message.orderId).filter((id): id is string => Boolean(id)))];
  const [customers, orders] = await Promise.all([
    prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true } }),
    prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, orderCode: true } }),
  ]);
  const customerName = new Map(customers.map((customer) => [customer.id, customer.name]));
  const orderCode = new Map(orders.map((order) => [order.id, order.orderCode]));
  const eventLabel = new Map<string, string>([...MESSAGE_EVENTS.map((event) => [event.id, event.label] as [string, string]), ["MANUAL", "Gửi tay"]]);
  const provider = messagingProvider(state.provider);
  return (
    <MessagesClient
      canWrite={hasPermission(user, "customers:write")}
      setup={{ enabled: state.enabled, providerName: provider?.name || null, channel: provider?.channel || null, birthdayEnabled: Boolean((state.config.events as Record<string, { enabled?: boolean }> | undefined)?.BIRTHDAY?.enabled), queued }}
      rows={messages.map((message) => ({
        id: message.id,
        channel: message.channel,
        provider: messagingProvider(message.provider)?.name || message.provider,
        event: eventLabel.get(message.event) || message.event,
        customerName: message.customerId ? customerName.get(message.customerId) || null : null,
        orderCode: message.orderId ? orderCode.get(message.orderId) || null : null,
        phone: message.phone,
        content: message.content,
        templateId: message.templateId,
        status: message.status,
        attempts: message.attempts,
        error: message.error,
        createdAt: message.createdAt.toISOString(),
        sentAt: message.sentAt?.toISOString() || null,
      }))}
    />
  );
}
