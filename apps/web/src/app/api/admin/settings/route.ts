import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { redirectTo, redirectWithAdminError, requireAdminFormUser } from "@/lib/admin-api";
import { updateStoreSetting } from "@/server/services/admin-system-service";

function text(formData: FormData, key: string) { return String(formData.get(key) || "").trim(); }
function money(formData: FormData, key: string) { return Math.max(0, Number(formData.get(key) || 0) || 0); }

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const { user, response } = await requireAdminFormUser(request, formData, "settings:write", "/admin/settings");
    if (!user) return response;
    await prisma.$transaction((tx) => updateStoreSetting(tx, settingData(formData), user.id));
    return redirectTo(request, "/admin/settings");
  } catch (error) {
    return redirectWithAdminError(request, "/admin/settings", error);
  }
}

function settingData(formData: FormData) {
  return {
    storeName: text(formData, "storeName") || "ShopOnline",
    logo: text(formData, "logo") || null,
    phone: text(formData, "phone") || null,
    email: text(formData, "email") || null,
    address: text(formData, "address") || null,
    shippingFee: money(formData, "shippingFee"),
    inventoryStrategy: text(formData, "inventoryStrategy") || "PREVENT_NEGATIVE",
  };
}
