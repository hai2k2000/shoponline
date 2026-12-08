import { StockDocsPage } from "@/components/admin/stock-docs/load";

export const dynamic = "force-dynamic";

export default async function StocktakesPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const params = await searchParams;
  return <StockDocsPage type="STOCKTAKE" search={params.search} />;
}
