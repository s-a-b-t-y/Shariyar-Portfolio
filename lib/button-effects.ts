export interface ElementBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RippleGeometry {
  x: number;
  y: number;
  size: number;
}

/**
 * Computes diameter and local (x, y) origin for a click water-splash ripple
 * so the expanding ring reaches the farthest corner cleanly.
 */
export function computeRippleGeometry(
  bounds: ElementBounds,
  clientX: number,
  clientY: number,
  fallbackCenter: boolean,
): RippleGeometry {
  const width = Math.max(bounds.width, 1);
  const height = Math.max(bounds.height, 1);

  const rawX = fallbackCenter ? width / 2 : clientX - bounds.left;
  const rawY = fallbackCenter ? height / 2 : clientY - bounds.top;

  const x = Math.min(width, Math.max(0, rawX));
  const y = Math.min(height, Math.max(0, rawY));

  const maxDistX = Math.max(x, width - x);
  const maxDistY = Math.max(y, height - y);
  const radius = Math.hypot(maxDistX, maxDistY);

  return {
    x: Number(x.toFixed(1)),
    y: Number(y.toFixed(1)),
    size: Math.ceil(radius * 2),
  };
}
