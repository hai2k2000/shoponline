import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { ChannelProductsClient } from "./ChannelProductsClient";
export const dynamic = "force-dynamic";
export default async function Page() { await requireAdminPageUser("settings:read", "/admin/settings/channels/products"); const [rows, channels, products] = await Promise.all([prisma.channelProductLink.findMany({ include: { channel: { select: { id: true, name: true, type: true } }, product: { select: { id: true, name: true, sku: true } } }, orderBy: { updatedAt: "desc" } }), prisma.salesChannel.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }), prisma.product.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, sku: true }, orderBy: { name: "asc" } })]); return <ChannelProductsClient rows={rows} channels={channels} products={products} />; }
