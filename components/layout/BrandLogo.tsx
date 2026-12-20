'use client';

import { useState } from 'react';

const FALLBACK_BRAND_LOGO = '/brand/kts-logo.png';

interface BrandLogoProps {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  priority?: boolean;
  ariaHidden?: boolean;
  onAllFailed?: () => void;
}

export function BrandLogo({
  src,
  alt = '',
  className,
  priority = false,
  ariaHidden,
  onAllFailed,
}: BrandLogoProps) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);

  const candidates = [src, FALLBACK_BRAND_LOGO].filter(
    (candidate, index, list): candidate is string =>
      typeof candidate === 'string' &&
      candidate.trim().length > 0 &&
      list.indexOf(candidate) === index &&
      !failedUrls.includes(candidate),
  );

  const activeSrc = candidates[0] ?? null;
  if (!activeSrc) return null;

  return (
    <img
      src={activeSrc}
      alt={alt}
      width={402}
      height={192}
      aria-hidden={ariaHidden ?? (alt === '' ? true : undefined)}
      loading={priority ? 'eager' : undefined}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : undefined}
      referrerPolicy="no-referrer"
      onError={() => {
        setFailedUrls((prev) => {
          if (prev.includes(activeSrc)) return prev;
          const next = [...prev, activeSrc];
          if (candidates.length === 1 && onAllFailed) {
            onAllFailed();
          }
          return next;
        });
      }}
      className={className}
    />
  );
}
