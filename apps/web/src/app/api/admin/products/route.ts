import { adminFeatureResponse, getBusinessType } from "@/lib/admin-feature";
import { hasFeature } from "@/lib/business-types";
import { perGram } from "@/lib/weight";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { moneyValue, nonNegativeIntValue, optionalText, parseAdminForm, requiredText } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { redirectTo, redirectWithAdminError, requireAdminFormUser } from "@/lib/admin-api";
import { upsertProduct } from "@/server/services/catalog-service";

// Trường số tùy chọn: bỏ trống = null (không giới hạn / chưa nhập).
const optionalInt = z.preprocess((v) => (String(v ?? "").trim() ? Number(v) : null), z.number().int().min(0).max(100_000_000).nullable());
const productSchema = z.object({ mode: z.enum(["create", "update"]), id: optionalText, name: requiredText, slug: optionalText, sku: optionalText, categoryId: optionalText, shortDescription: optionalText, description: optionalText, costPrice: moneyValue, salePrice: moneyValue, promotionPrice: z.preprocess((v) => String(v || "").trim() ? Number(v) : null, z.number().min(0).nullable()), thumbnail: optionalText, status: z.enum(["ACTIVE", "DRAFT", "HIDDEN", "ARCHIVED"]).default("DRAFT"), minStock: nonNegativeIntValue, stockQuantity: nonNegativeIntValue, metaTitle: optionalText, metaDescription: optionalText, tags: optionalText, unit: optionalText, brandId: optionalText, location: optionalText, maxStock: optionalInt, weightGram: optionalInt, barcode: optionalText });

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const { user, response } = await requireAdminFormUser(request, formData, "products:write", "/admin/products");
    if (!user) return response;
    const input = parseAdminForm(productSchema, formData);
    if (formData.has("brandId")) {
      const featureResponse = await adminFeatureResponse("variants");
      if (featureResponse) return featureResponse;
    }
    const { brandId, ...productInput } = input;
    const businessType = await getBusinessType();
    const trackExpiry = hasFeature(businessType, "batches") ? formData.get("trackExpiry") === "on" : undefined;
    const weighing = hasFeature(businessType, "weighing");
    const soldByWeight = weighing ? formData.get("soldByWeight") === "on" : undefined;
    // Hàng cân: form nhập giá theo kg, DB lưu theo gram.
    const prices = soldByWeight ? { costPrice: perGram(input.costPrice), salePrice: perGram(input.salePrice), promotionPrice: input.promotionPrice === null ? null : perGram(input.promotionPrice) } : {};
    const scaleCode = weighing ? (soldByWeight ? String(formData.get("scaleCode") || "") : null) : undefined;
    const data = { ...productInput, ...(formData.has("brandId") ? { brandId } : {}), trackExpiry, soldByWeight, scaleCode, ...prices };
    await prisma.$transaction((tx) => upsertProduct(tx, input.mode, data, user.id, input.id));
  
    return redirectTo(request, "/admin/products");
  } catch (error) {
    return redirectWithAdminError(request, "/admin/products", error);
  }
}
