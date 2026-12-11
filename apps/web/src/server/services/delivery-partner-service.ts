import type { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import { deliveryPartnerSchema } from "@/lib/delivery-schema";
import { AdminFormError } from "@/lib/admin-form";
import { sealSecrets } from "@/lib/secret-box";

export async function saveDeliveryPartner(tx: Prisma.TransactionClient, input: z.infer<typeof deliveryPartnerSchema>, userId: string) {
  // Serialize name checks so simultaneous requests cannot create case variants.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(612090014)`;
  const duplicate = await tx.deliveryPartner.findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) } });
  if (duplicate) throw new AdminFormError("BUSINESS_RULE_ERROR", "Tên đối tác đã tồn tại.");
  if (input.id && !await tx.deliveryPartner.findUnique({ where: { id: input.id } })) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đối tác.");
  const { id, config, ...fields } = input;
  const data = { ...fields, ...(config === undefined ? {} : { config: config === null ? null : sealSecrets(config) }) };
  const row = id ? await tx.deliveryPartner.update({ where: { id }, data }) : await tx.deliveryPartner.create({ data });
  await tx.activityLog.create({ data: { userId, action: "SAVE_DELIVERY_PARTNER", entityType: "DeliveryPartner", entityId: row.id, description: `Lưu đối tác ${row.name}` } });
  return { id: row.id };
}
