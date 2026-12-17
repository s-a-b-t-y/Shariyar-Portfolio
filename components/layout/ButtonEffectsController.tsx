'use client';

import { useEffect } from 'react';
import { computeRippleGeometry } from '@/lib/button-effects';

const INTERACTIVE_SELECTOR = 'button, .btn-water, .btn-clicky';

function triggerClickEffects(
  target: HTMLElement,
  clientX: number,
  clientY: number,
  fallbackCenter: boolean,
) {
  if (target.hasAttribute('disabled') || target.getAttribute('aria-disabled') === 'true') {
    return;
  }

  target.classList.remove('is-click-pressed');
  // Force style flush so rapid consecutive clicks always re-trigger the mechanical press
  void target.offsetWidth;
  target.classList.add('is-click-pressed');

  window.setTimeout(() => {
    target.classList.remove('is-click-pressed');
  }, 190);

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;

  // Large media gallery cards shouldn't spawn ripples over photography unless explicitly marked
  if (target.hasAttribute('data-no-ripple')) return;

  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const { x, y, size } = computeRippleGeometry(rect, clientX, clientY, fallbackCenter);
  const ripple = document.createElement('span');
  ripple.className = 'btn-click-ripple';
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${x - size / 2}px`;
  ripple.style.top = `${y - size / 2}px`;

  // Limit simultaneous ripples inside rapid spam clicks
  const existing = target.querySelectorAll('.btn-click-ripple');
  if (existing.length > 2) {
    existing[0]?.remove();
  }

  target.appendChild(ripple);
  window.setTimeout(() => {
    ripple.remove();
  }, 580);
}

export function ButtonEffectsController() {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      const el = (event.target as Element | null)?.closest?.(INTERACTIVE_SELECTOR);
      if (!(el instanceof HTMLElement)) return;
      triggerClickEffects(el, event.clientX, event.clientY, false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const el = (event.target as Element | null)?.closest?.(INTERACTIVE_SELECTOR);
      if (!(el instanceof HTMLElement)) return;
      if (event.key === ' ' && el.tagName === 'A') return;
      triggerClickEffects(el, 0, 0, true);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return null;
}
