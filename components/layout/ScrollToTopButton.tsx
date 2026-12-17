'use client';

import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { subscribeScrollEngine } from '@/lib/scroll-engine';

export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    return subscribeScrollEngine(({ scrollY }) => {
      setVisible(scrollY > 360);
    });
  }, []);

  const handleScrollTop = () => {
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={handleScrollTop}
      aria-label="Scroll back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`btn-water btn-water--surface group fixed right-5 bottom-5 z-30 inline-flex h-11 w-11 items-center justify-center border border-[var(--border-strong)] backdrop-blur-sm sm:right-8 sm:bottom-8 ${
        visible
          ? 'pointer-events-auto translate-y-0 opacity-100'
          : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      <ArrowUp className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5" />
    </button>
  );
}
