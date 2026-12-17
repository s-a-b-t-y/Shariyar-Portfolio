'use client';

import { useEffect, useRef } from 'react';
import { computeElementParallax, computeParallaxOffsetPx } from '@/lib/scroll-effects';
import { subscribeScrollEngine } from '@/lib/scroll-engine';

interface ParallaxFrameProps {
  children: React.ReactNode;
  className?: string;
  amplitudePx?: number;
}

export function ParallaxFrame({
  children,
  className = '',
  amplitudePx = 16,
}: ParallaxFrameProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || typeof window === 'undefined') return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      inner.style.setProperty('--parallax-y', '0px');
      return;
    }

    return subscribeScrollEngine(({ viewportHeight }) => {
      if (!outer || !inner || viewportHeight <= 0) return;
      const rect = outer.getBoundingClientRect();
      if (rect.bottom < -120 || rect.top > viewportHeight + 120) return;
      const progress = computeElementParallax(rect.top, rect.height, viewportHeight);
      const offsetPx = computeParallaxOffsetPx(progress, amplitudePx);
      inner.style.setProperty('--parallax-y', `${offsetPx}px`);
    });
  }, [amplitudePx]);

  return (
    <div ref={outerRef} className={`overflow-hidden ${className}`}>
      <div ref={innerRef} className="cinematic-parallax-layer h-full w-full">
        {children}
      </div>
    </div>
  );
}
