import type { ShootItem } from '@/lib/portfolio-types';

/**
 * Client- and server-safe helpers for converting catalog media URLs into
 * Range-capable streaming URLs (/api/media/stream/...) so large runtime-uploaded
 * videos scrub cleanly across both `next dev` and `next start`.
 */
export function toStreamableMediaSrc(publicPath: string): string {
  const trimmed = publicPath.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/media/')) {
    return `/api/media/stream/${trimmed.slice('/media/'.length)}`;
  }
  return trimmed;
}

export function mergeShootLists(
  localShoots: ShootItem[],
  remoteShoots?: ShootItem[] | null,
): ShootItem[] {
  if (!remoteShoots || remoteShoots.length === 0) return localShoots;
  const seenSlugs = new Set(localShoots.map((s) => s.slug));
  const combined = [...localShoots];
  for (const remote of remoteShoots) {
    if (!seenSlugs.has(remote.slug)) {
      combined.push(remote);
      seenSlugs.add(remote.slug);
    }
  }
  return combined;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  const decimals = unitIdx <= 1 ? 0 : value >= 100 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unitIdx]}`;
}
