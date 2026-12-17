'use client';

import { useEffect, useRef, useState } from 'react';
import { getOffscreenRevealState, type RevealVisibilityState } from '@/lib/scroll-effects';

interface CinematicRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: 0 | 75 | 150 | 225;
  as?: 'div' | 'article' | 'section' | 'header' | 'figure';
}

export function CinematicReveal({
  children,
  className = '',
  delayMs = 0,
  as = 'div',
}: CinematicRevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [revealState, setRevealState] = useState<RevealVisibilityState>('visible');

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof window === 'undefined') return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const initRaf = window.requestAnimationFrame(() => {
      const rect = node.getBoundingClientRect();
      const initial = getOffscreenRevealState(rect.top, rect.bottom, window.innerHeight, 48);
      if (initial !== 'visible') {
        setRevealState(initial);
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealState('visible');
          } else {
            const nextState = getOffscreenRevealState(
              entry.boundingClientRect.top,
              entry.boundingClientRect.bottom,
              window.innerHeight,
              48,
            );
            if (nextState !== 'visible') {
              setRevealState(nextState);
            }
          }
        }
      },
      {
        threshold: 0.06,
        rootMargin: '0px 0px -16px 0px',
      },
    );

    observer.observe(node);

    return () => {
      window.cancelAnimationFrame(initRaf);
      observer.disconnect();
    };
  }, []);

  const Tag = as;

  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        ref.current = el;
      }}
      data-reveal-state={revealState}
      data-reveal-delay={delayMs > 0 ? String(delayMs) : undefined}
      className={`cinematic-reveal ${className}`}
    >
      {children}
    </Tag>
  );
}
