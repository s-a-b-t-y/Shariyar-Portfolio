import type { Metadata } from 'next';
import { getAvailablePhotographyAsync, getSiteSettings } from '@/lib/db/queries';
import { PhotographyGalleryClient } from '@/components/portfolio/PhotographyGalleryClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const site = getSiteSettings();
  const prefix = site.siteName || 'Portfolio';
  return {
    title: `Photography — ${prefix}`,
    description: 'Editorial photography gallery and stills archive.',
  };
}

export default async function PhotographyPage() {
  const photos = await getAvailablePhotographyAsync();
  return <PhotographyGalleryClient initialPhotos={photos} />;
}
