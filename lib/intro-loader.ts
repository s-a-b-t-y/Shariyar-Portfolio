export const INTRO_SESSION_KEY = 'portfolio_intro_seen';
export const HERO_REVEAL_SESSION_KEY = 'portfolio_hero_reveal_seen';

export interface IntroTimings {
  exitStartMs: number;
  removeMs: number;
  maxFallbackMs: number;
}

export const INTRO_NORMAL_TIMINGS: IntroTimings = {
  exitStartMs: 650,
  removeMs: 930,
  maxFallbackMs: 1450,
};

export const INTRO_REDUCED_TIMINGS: IntroTimings = {
  exitStartMs: 420,
  removeMs: 650,
  maxFallbackMs: 950,
};

export interface IntroSchedule {
  exitDelayMs: number;
  removeDelayMs: number;
  fallbackDelayMs: number;
}

/**
 * Computes deterministic, bounded intro transition delays so normal visits finish
 * in ~800-1000ms and slow page loads still dismiss the overlay within 1.5s.
 */
export function computeIntroSchedule(options: {
  reducedMotion: boolean;
  elapsedSinceOriginMs?: number;
}): IntroSchedule {
  const base = options.reducedMotion
    ? INTRO_REDUCED_TIMINGS
    : INTRO_NORMAL_TIMINGS;
  const elapsed = Math.max(0, options.elapsedSinceOriginMs ?? 0);

  const fadeDurationMs = base.removeMs - base.exitStartMs;
  const remainingBudgetMs = Math.max(0, base.maxFallbackMs - elapsed);

  if (remainingBudgetMs <= fadeDurationMs) {
    return {
      exitDelayMs: 0,
      removeDelayMs: Math.max(120, remainingBudgetMs),
      fallbackDelayMs: Math.max(150, remainingBudgetMs + 30),
    };
  }

  const exitDelayMs = Math.min(
    base.exitStartMs,
    Math.max(0, remainingBudgetMs - fadeDurationMs),
  );
  const removeDelayMs = Math.min(
    base.maxFallbackMs,
    exitDelayMs + fadeDurationMs,
  );

  return {
    exitDelayMs,
    removeDelayMs,
    fallbackDelayMs: Math.min(1500, Math.max(removeDelayMs + 40, remainingBudgetMs)),
  };
}

export function hasSeenIntroSession(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSessionSeen(
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function hasSeenHeroRevealSession(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(HERO_REVEAL_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHeroRevealSessionSeen(
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(HERO_REVEAL_SESSION_KEY, '1');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function splitHeroDisplayName(brandName: string): [string, string | null] {
  const words = brandName.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return [words[0] || 'Studio Archive', null];
  }
  return [words[0], words.slice(1).join(' ')];
}
