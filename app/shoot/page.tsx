import type { Metadata } from 'next';
import { getPortfolioCatalog, getSiteSettings } from '@/lib/db/queries';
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

export default function ShootPage() {
  const catalog = getPortfolioCatalog();
  return <ShootGalleryClient initialCatalog={catalog} />;
}
