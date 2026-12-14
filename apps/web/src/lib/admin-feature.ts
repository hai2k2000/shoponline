import { prisma } from "@/lib/prisma";
import { hasFeature, type FeatureKey } from "@/lib/business-types";
import { AdminFormError } from "@/lib/admin-form";
import { NextResponse } from "next/server";

export async function getBusinessType() {
  const setting = await prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } });
  return setting?.businessType ?? null;
}

export async function assertAdminFeature(feature: FeatureKey) {
  if (!hasFeature(await getBusinessType(), feature)) throw new AdminFormError("FEATURE_DISABLED", "Tính năng không bật cho ngành này");
}

export async function adminFeatureResponse(feature: FeatureKey) {
  try {
    await assertAdminFeature(feature);
    return null;
  } catch (error) {
    if (error instanceof AdminFormError && error.code === "FEATURE_DISABLED") return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
}
