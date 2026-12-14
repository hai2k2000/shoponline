import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { openSecrets } from "@/lib/secret-box";
import { OTA_CHANNELS, OTA_CODES } from "@/server/integrations/ota";
import { OtaClient } from "./OtaClient";

export const dynamic = "force-dynamic";

export default async function OtaPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/ota");
  await requireAdminPageFeature("rooms");
  const [channels, types, reservations, logs] = await Promise.all([
    prisma.otaChannel.findMany({ include: { roomMaps: true } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    prisma.otaReservation.findMany({ orderBy: { updatedAt: "desc" }, take: 50, include: { channel: { select: { name: true } } } }),
    prisma.otaSyncLog.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { channel: { select: { name: true } } } }),
  ]);
  const bookings = await prisma.roomBooking.findMany({ where: { id: { in: reservations.map((row) => row.bookingId).filter(Boolean) as string[] } }, select: { id: true, code: true, status: true } });
  const bookingById = new Map(bookings.map((row) => [row.id, row]));
  return (
    <OtaClient
      canWrite={hasPermission(user, "settings:write")}
      types={types}
      channels={OTA_CODES.map((code) => {
        const row = channels.find((item) => item.code === code);
        return {
          code, name: OTA_CHANNELS[code], saved: Boolean(row), enabled: Boolean(row?.enabled), provider: row?.provider || "MOCK", propertyId: row?.propertyId || "",
          savedSecrets: Object.entries(openSecrets(row?.secrets) || {}).filter(([, value]) => value).map(([key]) => key),
          maps: (row?.roomMaps || []).map((item) => ({ roomTypeId: item.roomTypeId, otaRoomCode: item.otaRoomCode })),
          autoSync: Boolean(row?.autoSync), syncMinutes: row?.syncMinutes ?? 15,
          lastPulledAt: row?.lastPulledAt?.toISOString() || null, lastPushedAt: row?.lastPushedAt?.toISOString() || null,
        };
      })}
      reservations={reservations.map((row) => {
        const raw = row.raw as { guestName?: string; checkIn?: string; checkOut?: string; otaRoomCode?: string; amount?: number };
        const booking = row.bookingId ? bookingById.get(row.bookingId) : null;
        return { id: row.id, channel: row.channel.name, otaCode: row.otaCode, status: row.status, error: row.error, guestName: raw.guestName || "", checkIn: raw.checkIn || "", checkOut: raw.checkOut || "", otaRoomCode: raw.otaRoomCode || "", amount: raw.amount || 0, bookingCode: booking?.code || null, bookingStatus: booking?.status || null, updatedAt: row.updatedAt.toISOString() };
      })}
      logs={logs.map((row) => ({ id: row.id, channel: row.channel.name, action: row.action, status: row.status, message: row.message, createdAt: row.createdAt.toISOString() }))}
    />
  );
}
