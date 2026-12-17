import test from 'node:test';
import assert from 'node:assert/strict';
import type { MediaItem } from './portfolio-types';
import { filterPhotographyProjects, parsePhotographyProject } from './photography-projects';

const makePhoto = (overrides: Partial<MediaItem>): MediaItem => ({
  id: 1,
  publicPath: '/media/photography/01-sample.png',
  filename: '01-sample.png',
  mediaKind: 'image',
  section: 'photography',
  altText: 'Crimson Light Study',
  caption: 'Portrait · Dramatic crimson key lighting study.',
  posterPath: null,
  sortOrder: 0,
  ...overrides,
});

test('parsePhotographyProject separates series prefix from editorial description cleanly', () => {
  const parsed = parsePhotographyProject(makePhoto({}));
  assert.equal(parsed.title, 'Crimson Light Study');
  assert.equal(parsed.seriesLabel, 'Portrait');
  assert.equal(parsed.description, 'Dramatic crimson key lighting study.');
  assert.equal(parsed.filterKey, 'portrait');
});

test('parsePhotographyProject falls back gracefully when caption omits series delimiter', () => {
  const parsed = parsePhotographyProject(
    makePhoto({ altText: '', filename: '04-coastal-study.png', caption: 'Golden hour frame' }),
  );
  assert.equal(parsed.title, 'Coastal Study');
  assert.equal(parsed.seriesLabel, 'Selected Frame');
  assert.equal(parsed.description, 'Golden hour frame');
  assert.equal(parsed.filterKey, 'on-set');
});

test('filterPhotographyProjects filters accurately by series tab', () => {
  const items = [
    parsePhotographyProject(makePhoto({ id: 1, caption: 'Portrait · Study A' })),
    parsePhotographyProject(makePhoto({ id: 2, caption: 'On Set · Study B' })),
    parsePhotographyProject(makePhoto({ id: 3, caption: 'Location · Study C' })),
  ];

  assert.equal(filterPhotographyProjects(items, 'all').length, 3);
  assert.equal(filterPhotographyProjects(items, 'portrait').length, 1);
  assert.equal(filterPhotographyProjects(items, 'on-set').length, 1);
  assert.equal(filterPhotographyProjects(items, 'location-still').length, 1);
});

test('parsePhotographyProject biases portrait focal crops upward to preserve heads and eyes', () => {
  const portrait = parsePhotographyProject(
    makePhoto({
      filename: '06-bamboo-shade-portrait.png',
      altText: 'Bamboo Canopy Study',
      caption: 'Portrait · Diffused daylight portrait.',
    }),
  );
  const bridge = parsePhotographyProject(
    makePhoto({
      filename: '10-river-bridge-frame.png',
      altText: 'Suspension Bridge Location',
      caption: 'Location · Daylight scouting portrait above the river crossing.',
    }),
  );
  const cafeStill = parsePhotographyProject(
    makePhoto({
      filename: '12-cafe-table-still.png',
      altText: 'Morning Table Still',
      caption: 'Still Life · Warm cafe ceramic study.',
    }),
  );

  assert.equal(portrait.objectPosition, '50% 20%');
  assert.equal(bridge.objectPosition, '50% 22%');
  assert.equal(cafeStill.objectPosition, '50% 62%');
});
