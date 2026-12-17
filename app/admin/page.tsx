import type { Metadata } from 'next';
import { getSiteSettings } from '@/lib/db/queries';
import { AdminPortalClient } from '@/components/admin/AdminPortalClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const site = getSiteSettings();
  const prefix = site.siteName || 'Portfolio';
  return {
    title: `Admin — ${prefix}`,
    description: 'Protected studio admin panel for uploading and managing Shoot videos and Photography.',
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default function AdminPage() {
  return <AdminPortalClient />;
}
