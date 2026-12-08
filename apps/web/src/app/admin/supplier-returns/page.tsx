import { StockDocsPage } from "@/components/admin/stock-docs/load";

export const dynamic = "force-dynamic";

export default async function SupplierReturnsPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const params = await searchParams;
  return <StockDocsPage type="SUPPLIER_RETURN" search={params.search} />;
}
