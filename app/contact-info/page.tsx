import type { Metadata } from 'next';
import { getSiteSettings } from '@/lib/db/queries';
import { ContactInfoClient } from '@/components/portfolio/ContactInfoClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const site = getSiteSettings();
  const prefix = site.siteName || 'Portfolio';
  return {
    title: `Contact Info — ${prefix}`,
    description: 'Direct inquiries and verified contact channels.',
  };
}

export default function ContactInfoPage() {
  const site = getSiteSettings();
  return <ContactInfoClient initialSite={site} />;
}
