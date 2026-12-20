import type { Metadata } from 'next';
import { getPortfolioCatalogAsync, getSiteSettings } from '@/lib/db/queries';
import { ShootGalleryClient } from '@/components/portfolio/ShootGalleryClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const site = getSiteSettings();
  const prefix = site.siteName || 'Portfolio';
  return {
    title: `Shoot — ${prefix}`,
    description: 'Showreel, cinematography, and video editing projects.',
  };
}

export default async function ShootPage() {
  const catalog = await getPortfolioCatalogAsync();
  return <ShootGalleryClient initialCatalog={catalog} />;
}
