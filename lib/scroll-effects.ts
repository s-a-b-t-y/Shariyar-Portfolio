export type ScrollDirection = 'down' | 'up';

export type RevealVisibilityState = 'visible' | 'hidden-below' | 'hidden-above';

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Computes normalized vertical scroll progress in [0, 1].
 */
export function computeScrollProgress(
  scrollY: number,
  documentHeight: number,
  viewportHeight: number,
): number {
  const maxScroll = documentHeight - viewportHeight;
  if (maxScroll <= 0) return 0;
  return clamp(scrollY / maxScroll, 0, 1);
}

/**
 * Computes centered viewport progress in [-1, 1] for an element's vertical bounds.
 * Returns -1 when element center sits well below viewport center,
 * 0 when aligned with viewport center, and +1 when above viewport center.
 */
export function computeElementParallax(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  if (viewportHeight <= 0) return 0;
  const elementCenter = rectTop + rectHeight * 0.5;
  const viewportCenter = viewportHeight * 0.5;
  const travelDistance = Math.max(viewportHeight * 0.65 + rectHeight * 0.5, 1);
  return clamp((viewportCenter - elementCenter) / travelDistance, -1, 1);
}

/**
 * Maps centered parallax progress [-1, 1] to pixel translation on Y axis.
 */
export function computeParallaxOffsetPx(
  progress: number,
  amplitudePx = 18,
): number {
  return Number((clamp(progress, -1, 1) * amplitudePx).toFixed(2));
}

/**
 * Computes initial or out-of-viewport directional reveal state without ever hiding visible elements.
 */
export function getOffscreenRevealState(
  rectTop: number,
  rectBottom: number,
  viewportHeight: number,
  marginPx = 48,
): RevealVisibilityState {
  if (viewportHeight <= 0) return 'visible';
  if (rectTop > viewportHeight + marginPx) {
    return 'hidden-below';
  }
  if (rectBottom < -marginPx) {
    return 'hidden-above';
  }
  return 'visible';
}

export function resolveRevealStyles(
  state: RevealVisibilityState,
  reducedMotion: boolean,
  distancePx = 24,
): { opacity: number; translateY: number } {
  if (reducedMotion || state === 'visible') {
    return { opacity: 1, translateY: 0 };
  }
  return {
    opacity: 0,
    translateY: state === 'hidden-below' ? distancePx : -Math.round(distancePx * 0.8),
  };
}
