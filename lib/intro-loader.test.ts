import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIntroSchedule,
  hasSeenHeroRevealSession,
  hasSeenIntroSession,
  HERO_REVEAL_SESSION_KEY,
  INTRO_SESSION_KEY,
  markHeroRevealSessionSeen,
  markIntroSessionSeen,
  splitHeroDisplayName,
} from './intro-loader';

test('normal load schedule completes within 800-1000ms and caps fallback under 1.5s', () => {
  const schedule = computeIntroSchedule({
    reducedMotion: false,
    elapsedSinceOriginMs: 0,
  });
  assert.ok(
    schedule.removeDelayMs >= 800 && schedule.removeDelayMs <= 1000,
    `Expected removeDelayMs in [800, 1000], got ${schedule.removeDelayMs}`,
  );
  assert.ok(schedule.exitDelayMs < schedule.removeDelayMs);
  assert.ok(schedule.fallbackDelayMs <= 1500);
});

test('slow load elapsed time compresses schedule so overlay always dismisses within 1.5s', () => {
  const slowSchedule = computeIntroSchedule({
    reducedMotion: false,
    elapsedSinceOriginMs: 1100,
  });
  assert.ok(slowSchedule.exitDelayMs <= 160);
  assert.ok(slowSchedule.removeDelayMs <= 350);
  assert.ok(1100 + slowSchedule.removeDelayMs <= 1450);

  const extremeSlow = computeIntroSchedule({
    reducedMotion: false,
    elapsedSinceOriginMs: 1800,
  });
  assert.equal(extremeSlow.exitDelayMs, 0);
  assert.ok(extremeSlow.removeDelayMs <= 150);
});

test('reduced-motion schedule uses a shorter static hold followed by fade', () => {
  const reduced = computeIntroSchedule({
    reducedMotion: true,
    elapsedSinceOriginMs: 0,
  });
  assert.ok(reduced.exitDelayMs >= 300);
  assert.ok(reduced.removeDelayMs < 800);
  assert.ok(reduced.fallbackDelayMs <= 1000);
});

test('session storage helpers tolerate missing or throwing storage safely', () => {
  const map = new Map<string, string>();
  const memoryStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };

  assert.equal(hasSeenIntroSession(null), false);
  assert.equal(hasSeenIntroSession(memoryStorage), false);
  markIntroSessionSeen(memoryStorage);
  assert.equal(map.get(INTRO_SESSION_KEY), '1');
  assert.equal(hasSeenIntroSession(memoryStorage), true);

  assert.equal(hasSeenHeroRevealSession(null), false);
  assert.equal(hasSeenHeroRevealSession(memoryStorage), false);
  markHeroRevealSessionSeen(memoryStorage);
  assert.equal(map.get(HERO_REVEAL_SESSION_KEY), '1');
  assert.equal(hasSeenHeroRevealSession(memoryStorage), true);

  const brokenStorage = {
    getItem: () => {
      throw new Error('Blocked');
    },
    setItem: () => {
      throw new Error('Blocked');
    },
  };
  assert.doesNotThrow(() => markIntroSessionSeen(brokenStorage));
  assert.equal(hasSeenIntroSession(brokenStorage), false);
  assert.doesNotThrow(() => markHeroRevealSessionSeen(brokenStorage));
  assert.equal(hasSeenHeroRevealSession(brokenStorage), false);
});

test('splitHeroDisplayName breaks KHONDOKAR THANVIR SHARIA cleanly into two display lines', () => {
  assert.deepEqual(splitHeroDisplayName('KHONDOKAR THANVIR SHARIA'), [
    'KHONDOKAR',
    'THANVIR SHARIA',
  ]);
  assert.deepEqual(splitHeroDisplayName('SINGLE'), ['SINGLE', null]);
});
