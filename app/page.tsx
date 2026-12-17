import { getPortfolioCatalog } from '@/lib/db/queries';
import { HomeClient } from '@/components/portfolio/HomeClient';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const catalog = getPortfolioCatalog();
  return <HomeClient initialCatalog={catalog} />;
}
