'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { subscribeScrollEngine } from '@/lib/scroll-engine';

interface SiteHeaderProps {
  siteName: string;
  logoPath: string | null;
}

export const NAV_ITEMS = [
  { href: '/', label: 'Home' },
  { href: '/photography', label: 'Photography' },
  { href: '/shoot', label: 'Shoot' },
  { href: '/contact-info', label: 'Contact Info' },
] as const;

export function SiteHeader({ siteName, logoPath }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const progressRailRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const { remotePortfolio } = useFirebasePortfolio();

  const effectiveName = remotePortfolio?.site?.siteName || siteName || 'Studio Archive';
  const effectiveLogo = remotePortfolio?.site?.logoPath ?? logoPath;

  useEffect(() => {
    return subscribeScrollEngine(({ scrollY, progress }) => {
      setScrolled((prev) => {
        const next = scrollY > 24;
        return prev === next ? prev : next;
      });
      if (progressRailRef.current) {
        progressRailRef.current.style.setProperty('--scroll-progress', progress.toFixed(4));
      }
    });
  }, [pathname]);

  const isActiveRoute = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-xl backdrop-saturate-150 transition-all duration-300 ${
        scrolled
          ? 'border-[#B9BAC3]/18 bg-[#16171A]/78 shadow-[0_12px_36px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(243,242,239,0.12)]'
          : 'border-[#B9BAC3]/14 bg-[#16171A]/42 shadow-[inset_0_1px_0_rgba(243,242,239,0.08)]'
      }`}
    >
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-2 px-4 py-3.5 sm:gap-4 sm:px-8 sm:py-4 md:gap-8 md:px-10">
        <Link
          href="/"
          className="inline-flex min-w-0 items-center gap-2 font-[family-name:var(--font-display)] text-[11px] font-semibold tracking-[0.02em] text-[var(--text-primary)] uppercase transition-opacity hover:opacity-80 sm:gap-3 sm:text-base sm:tracking-[0.04em]"
        >
          {effectiveLogo ? (
            <img
              src={effectiveLogo}
              alt={effectiveName ? `${effectiveName} logo` : 'Brand logo'}
              referrerPolicy="no-referrer"
              className="h-5 w-auto shrink-0 object-contain sm:h-7"
            />
          ) : null}
          <span className="truncate whitespace-nowrap">{effectiveName}</span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="group/nav hidden items-center gap-8 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const active = isActiveRoute(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`group/link relative inline-flex shrink-0 flex-col py-1.5 text-sm font-medium tracking-[0.03em] whitespace-nowrap transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/nav:opacity-45 hover:!opacity-100 focus-visible:!opacity-100 ${
                  active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <span className="relative inline-flex h-[1.45em] items-center overflow-hidden">
                  <span className="inline-flex items-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/link:-translate-y-full group-hover/link:opacity-0 group-focus-visible/link:-translate-y-full group-focus-visible/link:opacity-0 motion-reduce:transition-none motion-reduce:group-hover/link:translate-y-0 motion-reduce:group-hover/link:opacity-100 motion-reduce:group-focus-visible/link:translate-y-0 motion-reduce:group-focus-visible/link:opacity-100">
                    {item.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 inline-flex translate-y-full items-center text-[var(--text-primary)] opacity-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/link:translate-y-0 group-hover/link:opacity-100 group-focus-visible/link:translate-y-0 group-focus-visible/link:opacity-100 motion-reduce:hidden"
                  >
                    {item.label}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute right-0 bottom-0 left-0 h-px origin-left bg-[var(--text-primary)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    active
                      ? 'scale-x-100'
                      : 'scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100'
                  }`}
                />
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="btn-water btn-water--glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl backdrop-blur-xl backdrop-saturate-150 md:hidden"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen ? (
        <nav
          id="mobile-navigation"
          aria-label="Mobile navigation"
          className="border-t border-[#B9BAC3]/15 bg-[#16171A]/92 px-6 py-4 backdrop-blur-2xl md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={`group/mob relative flex min-h-[44px] items-center justify-between border-b border-[var(--border-hairline)]/60 py-2 text-sm font-medium transition-colors duration-200 last:border-b-0 ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/mob:translate-x-1.5 motion-reduce:transform-none">
                    {item.label}
                  </span>
                  {active ? (
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      Current
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 left-0 h-[1.5px] overflow-hidden"
      >
        <div
          ref={progressRailRef}
          className="cinematic-scroll-rail h-full w-full bg-[var(--text-primary)]/75"
        />
      </div>
    </header>
  );
}
