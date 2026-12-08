import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { MESSAGE_EVENTS, MESSAGING_PROVIDERS, messagingConfigOf } from "@/server/integrations/messaging";
import { getIntegration } from "@/server/services/integration-service";
import { MessagingSettingsClient } from "./MessagingSettingsClient";

export const dynamic = "force-dynamic";

export default async function MessagingSettingsPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/messaging");
  const state = await getIntegration(prisma, "MESSAGING");
  const providerConfig = Object.fromEntries(Object.entries(state.config).filter(([key, value]) => key !== "events" && typeof value === "string")) as Record<string, string>;
  return (
    <MessagingSettingsClient
      canWrite={hasPermission(user, "settings:write")}
      providers={MESSAGING_PROVIDERS.map((provider) => ({ id: provider.id, name: provider.name, channel: provider.channel, description: provider.description, connected: provider.connected, secretFields: provider.secretFields, configFields: provider.configFields }))}
      events={MESSAGE_EVENTS.map((event) => ({ id: event.id, label: event.label, hint: event.hint, defaultText: event.defaultText }))}
      initial={{ provider: state.provider, enabled: state.enabled, sandbox: state.sandbox, providerConfig, events: messagingConfigOf(state.config).events, savedSecretKeys: state.savedSecretKeys, secretsUnreadable: state.secretsUnreadable }}
    />
  );
}
