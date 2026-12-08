import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { EINVOICE_PROVIDERS, einvoiceConfigOf } from "@/server/integrations/einvoice";
import { getIntegration } from "@/server/services/integration-service";
import { EInvoiceSettingsClient } from "./EInvoiceSettingsClient";

export const dynamic = "force-dynamic";

export default async function EInvoiceSettingsPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/e-invoice");
  const state = await getIntegration(prisma, "EINVOICE");
  return (
    <EInvoiceSettingsClient
      canWrite={hasPermission(user, "settings:write")}
      providers={EINVOICE_PROVIDERS.map((provider) => ({ id: provider.id, name: provider.name, description: provider.description, connected: provider.connected, secretFields: provider.secretFields }))}
      initial={{ provider: state.provider, enabled: state.enabled, sandbox: state.sandbox, config: einvoiceConfigOf(state.config), savedSecretKeys: state.savedSecretKeys, secretsUnreadable: state.secretsUnreadable }}
    />
  );
}
