import type { Metadata } from 'next';
import { getAvailablePhotography, getSiteSettings } from '@/lib/db/queries';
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

export default function PhotographyPage() {
  const photos = getAvailablePhotography();
  return <PhotographyGalleryClient initialPhotos={photos} />;
}
