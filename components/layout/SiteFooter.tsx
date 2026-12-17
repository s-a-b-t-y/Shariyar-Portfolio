'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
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
  const effectiveName = effectiveSite.siteName || 'KHONDOKAR THANVIR SHARIA';
  const effectiveLogo = effectiveSite.logoPath;
  const year = new Date().getFullYear();

  const isActiveRoute = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 md:px-10 md:py-14">
        <div className="flex flex-col items-center justify-between gap-8 text-center md:flex-row md:items-end md:text-left">
          <div className="flex flex-col items-center md:items-start">
            <Link
              href="/"
              className="inline-flex flex-col items-center gap-2.5 font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.04em] text-[var(--text-primary)] uppercase transition-opacity hover:opacity-80 sm:flex-row sm:gap-3 sm:text-lg"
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
              {effectiveSite.professionalTitle ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{effectiveSite.professionalTitle}</span>
                </>
              ) : null}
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
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 sm:gap-x-7 md:justify-end"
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
            <Link
              href="/admin"
              aria-current={isActiveRoute('/admin') ? 'page' : undefined}
              className={`whitespace-nowrap text-sm transition-colors ${
                isActiveRoute('/admin')
                  ? 'text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-8'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Admin
            </Link>
          </nav>
        </div>

        {/* Bottom Copyright & KREVO Developer Rights Bar */}
        <div className="mt-9 flex flex-col items-center justify-between gap-5 border-t border-[var(--border-hairline)] pt-7 text-center md:mt-10 md:flex-row md:text-left">
          <div className="space-y-1 text-xs leading-relaxed text-[var(--text-muted)]">
            <p className="text-[var(--text-secondary)]">
              &copy; {year} {effectiveName}. All rights reserved.
            </p>
            <p>All portfolio visuals, photography, and film edits remain property of the creator.</p>
          </div>

          <div className="flex flex-col items-center gap-2 md:items-end">
            <a
              href="https://krevo-web-app.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Developed by KREVO — opens developer website in a new tab"
              className="group inline-flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 transition-colors hover:border-[#D4B78A]/55 hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4B78A]"
            >
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#f8f8f8] p-1 shadow-sm ring-1 ring-white/25">
                <img
                  src="/brand/krevo-logo.png"
                  alt="KREVO logo"
                  width={28}
                  height={28}
                  className="h-full w-full object-contain"
                />
              </span>
              <span className="flex flex-col text-left leading-tight">
                <span className="text-[10px] font-medium tracking-[0.16em] text-[var(--text-muted)] uppercase">
                  Designed &amp; Developed by
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 font-[family-name:var(--font-display)] text-sm font-bold tracking-[0.14em] text-[#D4B78A] uppercase transition-colors group-hover:text-[#E2CAA3]">
                  <span>KREVO</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </span>
              </span>
            </a>
            <p className="text-[11px] text-[var(--text-muted)]">
              &copy; {year} KREVO. All web development rights reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
