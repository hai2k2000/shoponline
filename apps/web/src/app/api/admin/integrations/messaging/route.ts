import type { NextRequest } from "next/server";
import { z } from "zod";
import { AdminFormError } from "@/lib/admin-form";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { MESSAGE_EVENTS, MESSAGING_PROVIDER_IDS, messagingProvider, MessagingProviderError, messagingSecretFields } from "@/server/integrations/messaging";
import { getIntegration, saveIntegration } from "@/server/services/integration-service";

const eventRule = z.object({ enabled: z.boolean(), text: z.string().trim().min(1).max(459), znsTemplateId: z.string().trim().max(30).regex(/^[A-Za-z0-9_-]*$/).default("") });
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    provider: z.string().max(20),
    enabled: z.boolean(),
    sandbox: z.boolean(),
    providerConfig: z.record(z.string().max(30), z.string().trim().max(60)).default({}),
    events: z.object(Object.fromEntries(MESSAGE_EVENTS.map((event) => [event.id, eventRule])) as Record<(typeof MESSAGE_EVENTS)[number]["id"], typeof eventRule>),
    secrets: z.record(z.string().max(40), z.string().max(500).nullable()).default({}),
  }),
  z.object({ action: z.literal("test") }),
]);

/** Thiết lập tin nhắn Zalo ZNS / SMS (JSON only). Khóa API chỉ ghi, không bao giờ trả về. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      if (input.action === "test") {
        const state = await getIntegration(prisma, "MESSAGING");
        const provider = messagingProvider(state.provider);
        if (!provider) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn nhà cung cấp và lưu trước khi kiểm tra.");
        try {
          return { message: await provider.test({ sandbox: state.sandbox, secrets: state.secrets, providerConfig: state.config }) };
        } catch (error) {
          if (error instanceof MessagingProviderError) throw new AdminFormError("BUSINESS_RULE_ERROR", error.message);
          throw error;
        }
      }
      const provider = messagingProvider(input.provider);
      if (input.enabled && provider?.channel === "ZNS") {
        const missing = MESSAGE_EVENTS.filter((event) => input.events[event.id].enabled && !input.events[event.id].znsTemplateId);
        if (missing.length) throw new AdminFormError("VALIDATION_ERROR", `Zalo ZNS cần mã mẫu (template ID) cho: ${missing.map((event) => event.label).join(", ")}.`);
      }
      // Keep only the config fields this provider declares; never store unknown keys.
      const providerConfig = Object.fromEntries((provider?.configFields || []).map((field) => [field.key, input.providerConfig[field.key] || ""]));
      const state = await prisma.$transaction((tx) => saveIntegration(tx, "MESSAGING", { ...input, config: { ...providerConfig, events: input.events } }, { providers: MESSAGING_PROVIDER_IDS, secretFields: messagingSecretFields, label: "tin nhắn Zalo, SMS" }, user.id));
      return { provider: state.provider, enabled: state.enabled, savedSecretKeys: state.savedSecretKeys };
    },
    { forbidden: "Bạn không có quyền thiết lập tin nhắn.", invalid: "Thiết lập tin nhắn không hợp lệ (nội dung tối đa 459 ký tự).", failed: "Không thể lưu thiết lập tin nhắn." });
}
