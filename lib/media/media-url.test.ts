import test from 'node:test';
import assert from 'node:assert/strict';
import { formatByteSize, mergeShootLists, toStreamableMediaSrc } from './media-url';

test('toStreamableMediaSrc maps /media/ paths to Range streaming endpoint', () => {
  assert.equal(
    toStreamableMediaSrc('/media/shoot/monsoon/videos/Main%20Cut.mp4'),
    '/api/media/stream/shoot/monsoon/videos/Main%20Cut.mp4',
  );
  assert.equal(toStreamableMediaSrc('https://cdn.example.com/v.mp4'), 'https://cdn.example.com/v.mp4');
});

test('mergeShootLists preserves local shoots and appends non-duplicate remote shoots', () => {
  const local = [
    {
      id: 1,
      slug: 'a',
      title: 'Local A',
      category: '',
      year: '2026',
      role: '',
      description: '',
      coverPath: null,
      sortOrder: 0,
      photos: [],
      videos: [],
    },
  ];
  const remote = [
    { ...local[0], title: 'Remote A' },
    { ...local[0], id: 2, slug: 'b', title: 'Remote B' },
  ];
  const merged = mergeShootLists(local, remote);
  assert.deepEqual(
    merged.map((s) => `${s.slug}:${s.title}`),
    ['a:Local A', 'b:Remote B'],
  );
});

test('formatByteSize formats GB and MB cleanly', () => {
  assert.equal(formatByteSize(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatByteSize(2.5 * 1024 * 1024 * 1024), '2.50 GB');
});
