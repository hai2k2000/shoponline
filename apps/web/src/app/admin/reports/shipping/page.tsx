import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { shippingReport } from "@/server/services/shipping-report-service";
import { ShippingReportClient } from "./ShippingReportClient";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdminPageUser("shipments:read", "/admin/reports/shipping");
  await requireAdminPageFeature("store");
  const { from, to } = await searchParams;
  return <ShippingReportClient data={await shippingReport(prisma, from, to)} from={from || ""} to={to || ""} />;
}
