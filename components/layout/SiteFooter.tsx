'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { SiteSettingsView } from '@/lib/portfolio-types';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { NAV_ITEMS } from './SiteHeader';

interface SiteFooterProps {
  site: SiteSettingsView;
}

export function SiteFooter({ site }: SiteFooterProps) {
  const pathname = usePathname();
  const { remotePortfolio } = useFirebasePortfolio();
  const effectiveSite = remotePortfolio?.site ?? site;
  const effectiveName = effectiveSite.siteName || 'Studio Archive';
  const effectiveLogo = effectiveSite.logoPath;
  const year = new Date().getFullYear();

  const isActiveRoute = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-6 py-12 md:px-10 md:py-14">
        <div className="flex flex-col items-center justify-between gap-8 text-center md:flex-row md:items-end md:text-left">
          <div className="flex flex-col items-center md:items-start">
            <Link
              href="/"
              className="inline-flex flex-col items-center gap-2.5 font-[family-name:var(--font-display)] text-base font-semibold tracking-[0.04em] text-[var(--text-primary)] uppercase transition-opacity hover:opacity-80 sm:flex-row sm:gap-3 sm:text-lg"
            >
              {effectiveLogo ? (
                <img
                  src={effectiveLogo}
                  alt={effectiveName ? `${effectiveName} logo` : 'Brand logo'}
                  referrerPolicy="no-referrer"
                  className="h-6 w-auto shrink-0 object-contain"
                />
              ) : null}
              <span>{effectiveName}</span>
            </Link>
            <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">
              <span className="tabular-nums">{year}</span>
              {effectiveSite.location ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{effectiveSite.location}</span>
                </>
              ) : null}
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center justify-center gap-x-7 gap-y-3 md:justify-end"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`whitespace-nowrap text-sm transition-colors ${
                    active
                      ? 'text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-8'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-10 border-t border-[var(--border-hairline)] pt-7 text-center">
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Developed by{' '}
            <a
              href="https://krevo-web-app.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold uppercase tracking-[0.14em] text-[#D4B78A] underline decoration-[#D4B78A]/70 underline-offset-4 transition-colors hover:text-[#E2CAA3] hover:decoration-[#E2CAA3] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4B78A]"
            >
              KREVO
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
