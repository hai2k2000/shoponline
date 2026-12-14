import { StockDocsPage } from "@/components/admin/stock-docs/load";
import { requireAdminPageFeature } from "@/lib/admin-page";

export const dynamic = "force-dynamic";

export default async function InternalUsesPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  await requireAdminPageFeature("store");
  const params = await searchParams;
  return <StockDocsPage type="INTERNAL_USE" search={params.search} />;
}
