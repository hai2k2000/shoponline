import type { NextRequest } from "next/server";
import { z } from "zod";
import { optionalText, parseAdminForm, requiredText } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso } from "@/lib/store-settings";
import { redirectTo, redirectWithAdminError, requireAdminFormUser } from "@/lib/admin-api";
import { createCustomer, updateCustomer } from "@/server/services/customer-service";

const customerFormSchema = z.object({
  mode: z.enum(["create", "update"]),
  id: optionalText,
  name: requiredText,
  phone: optionalText,
  email: optionalText,
  address: optionalText,
  source: optionalText,
  group: optionalText,
  groupId: optionalText,
  birthday: z.preprocess((value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? vnDateFromIso(value) : null), z.date().nullable()),
  gender: z.preprocess((value) => (value === "MALE" || value === "FEMALE" ? value : null), z.enum(["MALE", "FEMALE"]).nullable()),
  notes: optionalText,
  status: z.enum(["ACTIVE", "DRAFT", "HIDDEN", "ARCHIVED"]).default("ACTIVE"),
});

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const { user, response } = await requireAdminFormUser(request, formData, "customers:write", "/admin/customers");
    if (!user) return response;
    const input = parseAdminForm(customerFormSchema, formData);
    const data = { name: input.name, phone: input.phone, email: input.email, address: input.address, source: input.source, group: input.group, groupId: input.groupId, birthday: input.birthday, gender: input.gender, notes: input.notes, status: input.status };
    await prisma.$transaction(async (tx) => {
      if (input.mode === "create") await createCustomer(tx, data, user.id);
      if (input.mode === "update" && input.id) await updateCustomer(tx, input.id, data, user.id);
    });
  
    return redirectTo(request, "/admin/customers");
  } catch (error) {
    return redirectWithAdminError(request, "/admin/customers", error);
  }
}
