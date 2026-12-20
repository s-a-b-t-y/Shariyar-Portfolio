'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import {
  computeIntroSchedule,
  hasSeenIntroSession,
  markIntroSessionSeen,
} from '@/lib/intro-loader';
import { BrandLogo } from './BrandLogo';

interface IntroOverlayProps {
  siteName: string;
  logoPath: string | null;
}

type IntroPhase = 'active' | 'exiting' | 'done';

export function IntroOverlay({ siteName, logoPath }: IntroOverlayProps) {
  const [phase, setPhase] = useState<IntroPhase>('active');
  const [logoError, setLogoError] = useState(false);
  const seenBeforeMountRef = useRef<boolean | null>(null);
  const { remotePortfolio } = useFirebasePortfolio();

  const effectiveName =
    remotePortfolio?.site?.siteName || siteName || 'Studio Archive';
  const effectiveLogo = remotePortfolio?.site?.logoPath ?? logoPath;

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    if (seenBeforeMountRef.current === null) {
      seenBeforeMountRef.current = hasSeenIntroSession(window.sessionStorage);
    }

    if (seenBeforeMountRef.current) {
      document.documentElement.dataset.introSeen = '1';
      const skipTimer = window.setTimeout(() => {
        setPhase('done');
      }, 0);
      return () => {
        window.clearTimeout(skipTimer);
      };
    }

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const elapsedSinceOriginMs =
      typeof window.performance?.now === 'function'
        ? window.performance.now()
        : 0;

    const schedule = computeIntroSchedule({
      reducedMotion,
      elapsedSinceOriginMs,
    });

    const completeIntro = () => {
      markIntroSessionSeen(window.sessionStorage);
      window.dispatchEvent(new CustomEvent('kts:intro-exit'));
      setPhase('done');
    };

    const exitTimer = window.setTimeout(() => {
      markIntroSessionSeen(window.sessionStorage);
      window.dispatchEvent(new CustomEvent('kts:intro-exit'));
      setPhase((current) => (current === 'done' ? 'done' : 'exiting'));
    }, schedule.exitDelayMs);

    const removeTimer = window.setTimeout(completeIntro, schedule.removeDelayMs);
    const fallbackTimer = window.setTimeout(completeIntro, schedule.fallbackDelayMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(removeTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  if (phase === 'done') {
    return null;
  }

  const isExiting = phase === 'exiting';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading portfolio"
      data-testid="intro-loader"
      data-intro-overlay=""
      data-phase={phase}
      className={`intro-overlay-fade fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-[#16171A] px-6 py-12 select-none ${
        isExiting
          ? 'pointer-events-none opacity-0'
          : 'pointer-events-auto opacity-100'
      }`}
    >
      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        <div className="intro-reveal-anim flex flex-col items-center">
          {effectiveLogo && !logoError ? (
            <div className="relative inline-flex items-center justify-center overflow-hidden px-3 py-2">
              <BrandLogo
                src={effectiveLogo}
                alt={effectiveName}
                priority
                onAllFailed={() => setLogoError(true)}
                className="relative z-10 h-20 w-auto object-contain sm:h-24"
              />
              <span
                aria-hidden="true"
                className="intro-sweep-anim pointer-events-none absolute inset-y-0 left-0 z-20 w-1/2 bg-gradient-to-r from-transparent via-[#D4B78A]/35 to-transparent"
              />
            </div>
          ) : null}

          <div className="relative mt-4 inline-flex items-center justify-center overflow-hidden px-3 py-1">
            <span className="relative z-10 font-[family-name:var(--font-display)] text-xl font-semibold tracking-[0.06em] text-[#F3F2EF] uppercase sm:text-3xl">
              {effectiveName}
            </span>
            {!effectiveLogo || logoError ? (
              <span
                aria-hidden="true"
                className="intro-sweep-anim pointer-events-none absolute inset-y-0 left-0 z-20 w-1/2 bg-gradient-to-r from-transparent via-[#D4B78A]/35 to-transparent"
              />
            ) : null}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="mt-5 h-px w-40 overflow-hidden bg-[#2B2D33] sm:w-56"
        >
          <div className="intro-line-anim h-full w-full origin-left bg-gradient-to-r from-[#D4B78A]/35 via-[#D4B78A] to-[#D4B78A]/35" />
        </div>

        <p className="mt-5 text-sm leading-relaxed tracking-wide text-[#B9BAC3]">
          Developed by{' '}
          <span className="font-semibold uppercase tracking-[0.16em] text-[#D4B78A]">
            KREVO
          </span>
        </p>
      </div>
    </div>
  );
}
