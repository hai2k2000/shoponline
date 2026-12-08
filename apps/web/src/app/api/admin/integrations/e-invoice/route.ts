import type { NextRequest } from "next/server";
import { z } from "zod";
import { AdminFormError } from "@/lib/admin-form";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { EINVOICE_PROVIDER_IDS, einvoiceConfigOf, einvoiceProvider, EInvoiceProviderError, einvoiceSecretFields } from "@/server/integrations/einvoice";
import { getIntegration, saveIntegration } from "@/server/services/integration-service";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    provider: z.string().max(20),
    enabled: z.boolean(),
    sandbox: z.boolean(),
    config: z.object({
      sellerTaxCode: z.string().trim().max(14).regex(/^(\d{10}(-\d{3})?)?$/, "MST"),
      templateCode: z.string().trim().max(10),
      series: z.string().trim().toUpperCase().max(10).regex(/^[A-Z0-9]*$/),
      invoiceType: z.enum(["VAT", "SALES"]),
      vatRate: z.union([z.literal(0), z.literal(5), z.literal(8), z.literal(10)]),
    }),
    secrets: z.record(z.string().max(40), z.string().max(500).nullable()).default({}),
  }),
  z.object({ action: z.literal("test") }),
]);

/** Thiết lập kết nối hóa đơn điện tử (JSON only). Thông tin đăng nhập chỉ ghi, không bao giờ trả về. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      if (input.action === "test") {
        const state = await getIntegration(prisma, "EINVOICE");
        const provider = einvoiceProvider(state.provider);
        if (!provider) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn nhà cung cấp và lưu trước khi kiểm tra.");
        try {
          return { message: await provider.test({ sandbox: state.sandbox, secrets: state.secrets, config: einvoiceConfigOf(state.config) }) };
        } catch (error) {
          if (error instanceof EInvoiceProviderError) throw new AdminFormError("BUSINESS_RULE_ERROR", error.message);
          throw error;
        }
      }
      const state = await prisma.$transaction((tx) => saveIntegration(tx, "EINVOICE", input, { providers: EINVOICE_PROVIDER_IDS, secretFields: einvoiceSecretFields, label: "hóa đơn điện tử" }, user.id));
      return { provider: state.provider, enabled: state.enabled, sandbox: state.sandbox, savedSecretKeys: state.savedSecretKeys };
    },
    { forbidden: "Bạn không có quyền thiết lập hóa đơn điện tử.", invalid: "Thông tin hóa đơn điện tử không hợp lệ (mã số thuế 10 hoặc 13 số, ký hiệu chỉ gồm chữ và số).", failed: "Không thể lưu thiết lập hóa đơn điện tử." });
}
