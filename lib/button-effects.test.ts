import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRippleGeometry } from './button-effects';

test('computeRippleGeometry calculates corner-covering ripple from click coordinates', () => {
  const geo = computeRippleGeometry(
    { left: 100, top: 200, width: 200, height: 44 },
    110,
    222,
    false,
  );
  assert.equal(geo.x, 10);
  assert.equal(geo.y, 22);
  assert.ok(geo.size >= 380);
});

test('computeRippleGeometry centers ripple cleanly on keyboard activation', () => {
  const geo = computeRippleGeometry(
    { left: 50, top: 50, width: 120, height: 40 },
    0,
    0,
    true,
  );
  assert.equal(geo.x, 60);
  assert.equal(geo.y, 20);
  assert.ok(geo.size >= 126);
});
