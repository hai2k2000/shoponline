import { StockDocsPage } from "@/components/admin/stock-docs/load";

export const dynamic = "force-dynamic";

export default async function WriteOffsPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const params = await searchParams;
  return <StockDocsPage type="WRITE_OFF" search={params.search} />;
}
