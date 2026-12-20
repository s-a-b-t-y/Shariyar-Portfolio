import { getPortfolioCatalogAsync } from '@/lib/db/queries';
import { HomeClient } from '@/components/portfolio/HomeClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const catalog = await getPortfolioCatalogAsync();
  return <HomeClient initialCatalog={catalog} />;
}
