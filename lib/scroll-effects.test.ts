import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeElementParallax,
  computeParallaxOffsetPx,
  computeScrollProgress,
  getOffscreenRevealState,
  resolveRevealStyles,
} from './scroll-effects';

test('computeScrollProgress clamps safely across document bounds', () => {
  assert.equal(computeScrollProgress(0, 2000, 1000), 0);
  assert.equal(computeScrollProgress(500, 2000, 1000), 0.5);
  assert.equal(computeScrollProgress(1200, 2000, 1000), 1);
  assert.equal(computeScrollProgress(-40, 2000, 1000), 0);
  assert.equal(computeScrollProgress(100, 800, 1000), 0);
});

test('computeElementParallax is 0 when centered and symmetric on up/down scroll', () => {
  const viewportHeight = 900;
  const rectHeight = 300;
  const centeredTop = (viewportHeight - rectHeight) / 2;
  assert.equal(computeElementParallax(centeredTop, rectHeight, viewportHeight), 0);

  const below = computeElementParallax(1100, rectHeight, viewportHeight);
  const above = computeElementParallax(-500, rectHeight, viewportHeight);
  assert.ok(below < 0);
  assert.ok(above > 0);
  assert.equal(computeParallaxOffsetPx(-1, 18), -18);
  assert.equal(computeParallaxOffsetPx(1, 18), 18);
});

test('getOffscreenRevealState tracks hidden-below vs hidden-above cleanly without hiding in-view content', () => {
  assert.equal(getOffscreenRevealState(100, 500, 900), 'visible');
  assert.equal(getOffscreenRevealState(1000, 1400, 900), 'hidden-below');
  assert.equal(getOffscreenRevealState(-500, -100, 900), 'hidden-above');
});

test('resolveRevealStyles applies bidirectional Y glide and respects reduced motion', () => {
  assert.deepEqual(resolveRevealStyles('visible', false), { opacity: 1, translateY: 0 });
  assert.deepEqual(resolveRevealStyles('hidden-below', false, 24), {
    opacity: 0,
    translateY: 24,
  });
  assert.deepEqual(resolveRevealStyles('hidden-above', false, 24), {
    opacity: 0,
    translateY: -19,
  });
  assert.deepEqual(resolveRevealStyles('hidden-below', true, 24), {
    opacity: 1,
    translateY: 0,
  });
});
