import type { Metadata } from 'next';
import { Archivo, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { getSiteSettings } from '@/lib/db/queries';
import { FirebaseProvider } from '@/components/firebase/FirebaseProvider';
import { IntroOverlay } from '@/components/layout/IntroOverlay';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { ScrollToTopButton } from '@/components/layout/ScrollToTopButton';
import { ButtonEffectsController } from '@/components/layout/ButtonEffectsController';
import './globals.css';

export const dynamic = 'force-dynamic';

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const site = getSiteSettings();
  const title = site.siteName
    ? `${site.siteName} — ${site.professionalTitle}`
    : 'Cinematographer & Video Editor — Portfolio';
  const description =
    site.bio || 'Standalone portfolio for a cinematographer and video editor.';

  return {
    title,
    description,
    icons: site.faviconPath ? { icon: site.faviconPath } : undefined,
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const site = getSiteSettings();

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${archivo.variable} ${jakarta.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[var(--ui-solid-bg)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--ui-solid-ink)]"
        >
          Skip to main content
        </a>
        <FirebaseProvider>
          <ButtonEffectsController />
          <IntroOverlay siteName={site.siteName} logoPath={site.logoPath} />
          <SiteHeader siteName={site.siteName} logoPath={site.logoPath} />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <SiteFooter site={site} />
          <ScrollToTopButton />
        </FirebaseProvider>
      </body>
    </html>
  );
}
