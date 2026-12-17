import { computeScrollProgress, type ScrollDirection } from './scroll-effects';

export interface ScrollSnapshot {
  scrollY: number;
  progress: number;
  direction: ScrollDirection;
  viewportHeight: number;
}

type ScrollListener = (snapshot: ScrollSnapshot) => void;

const listeners = new Set<ScrollListener>();
let rafId: number | null = null;
let lastScrollY = 0;
let lastDirection: ScrollDirection = 'down';
let attached = false;

function readSnapshot(): ScrollSnapshot {
  if (typeof window === 'undefined') {
    return { scrollY: 0, progress: 0, direction: 'down', viewportHeight: 0 };
  }
  const scrollY = window.scrollY || window.pageYOffset || 0;
  const viewportHeight = window.innerHeight || 0;
  const docHeight = Math.max(
    document.documentElement?.scrollHeight ?? 0,
    document.body?.scrollHeight ?? 0,
  );
  if (scrollY > lastScrollY + 1) {
    lastDirection = 'down';
  } else if (scrollY < lastScrollY - 1) {
    lastDirection = 'up';
  }
  lastScrollY = scrollY;

  return {
    scrollY,
    progress: computeScrollProgress(scrollY, docHeight, viewportHeight),
    direction: lastDirection,
    viewportHeight,
  };
}

function flushScrollFrame() {
  rafId = null;
  const snapshot = readSnapshot();
  listeners.forEach((listener) => listener(snapshot));
}

function scheduleScrollFrame() {
  if (rafId !== null || typeof window === 'undefined') return;
  rafId = window.requestAnimationFrame(flushScrollFrame);
}

function attachWindowListeners() {
  if (attached || typeof window === 'undefined') return;
  lastScrollY = window.scrollY || window.pageYOffset || 0;
  window.addEventListener('scroll', scheduleScrollFrame, { passive: true });
  window.addEventListener('resize', scheduleScrollFrame, { passive: true });
  attached = true;
}

function detachWindowListeners() {
  if (!attached || typeof window === 'undefined') return;
  window.removeEventListener('scroll', scheduleScrollFrame);
  window.removeEventListener('resize', scheduleScrollFrame);
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  attached = false;
}

export function subscribeScrollEngine(listener: ScrollListener): () => void {
  listeners.add(listener);
  attachWindowListeners();
  scheduleScrollFrame();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachWindowListeners();
    }
  };
}
