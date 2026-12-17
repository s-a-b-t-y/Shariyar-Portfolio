import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isValidSlug,
  naturalCompare,
  resolveInsideRoot,
  toSafePublicUrl,
} from './paths';
import { scanPortfolioCatalog, syncPortfolioMedia } from './sync';

function createTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cinema-media-test-'));
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');

  for (const rel of [
    'brand',
    'profile',
    'collaborators',
    'hero',
    'photography',
    'showreel',
    'shoot/example-shoot/photos',
    'shoot/example-shoot/videos',
    'shoot/example-shoot/posters',
  ]) {
    fs.mkdirSync(path.join(mediaRoot, rel), { recursive: true });
    fs.writeFileSync(path.join(mediaRoot, rel, '.gitkeep'), '');
  }
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  return { root, mediaRoot, contentRoot };
}

test('isValidSlug accepts valid slugs and rejects unsafe values', () => {
  assert.equal(isValidSlug('winter-solstice-2026'), true);
  assert.equal(isValidSlug('reel01'), true);
  assert.equal(isValidSlug('Winter-Solstice'), false);
  assert.equal(isValidSlug('../escape'), false);
  assert.equal(isValidSlug('has space'), false);
  assert.equal(isValidSlug(''), false);
});

test('naturalCompare orders numbered filenames numerically', () => {
  const input = ['frame-10.jpg', 'frame-2.jpg', 'frame-02.jpg', 'frame-1.jpg'];
  const sorted = [...input].sort(naturalCompare);
  assert.deepEqual(sorted, ['frame-1.jpg', 'frame-02.jpg', 'frame-2.jpg', 'frame-10.jpg']);
});

test('toSafePublicUrl encodes spaces and special characters safely', () => {
  assert.equal(
    toSafePublicUrl(['media', 'photography', 'BTS Frame #01.jpg']),
    '/media/photography/BTS%20Frame%20%2301.jpg',
  );
});

test('resolveInsideRoot prevents path traversal outside media root', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cinema-root-'));
  try {
    assert.throws(() => resolveInsideRoot(temp, '..', 'etc', 'passwd'));
    assert.throws(() => resolveInsideRoot(temp, '/etc/passwd'));
    const valid = resolveInsideRoot(temp, 'hero', 'clip.mp4');
    assert.equal(valid, path.join(temp, 'hero', 'clip.mp4'));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('scanPortfolioCatalog resolves site config, ordering, drafts, unsupported files, and broken JSON cleanly', () => {
  const ws = createTempWorkspace();

  try {
    fs.writeFileSync(
      path.join(ws.contentRoot, 'site.json'),
      JSON.stringify({
        siteName: 'Studio Noir',
        professionalTitle: 'Director of Photography',
        skills: ['Cinematography', 'Color Grading'],
        experience: [{ role: 'Lead DP', organization: 'Frame House', period: '2024–Present' }],
        collaborators: [{ name: 'A24 Studio', file: 'a24-logo.png', url: 'https://example.com' }],
        contact: {
          email: 'booking@studionoir.test',
          whatsapp: '+1 555 010 9988',
          socials: [],
        },
        media: {
          portrait: { file: 'director-portrait.jpg', alt: 'Director portrait' },
          hero: { file: 'hero-b.mp4', poster: 'hero-poster.jpg', alt: 'Hero reel' },
          showreel: { file: 'main-reel.mp4', poster: 'reel-poster.webp', alt: 'Reel' },
        },
        photography: [{ file: 'photo-10.jpg', alt: 'Tenth frame', caption: 'Featured first' }],
      }),
    );

    fs.writeFileSync(path.join(ws.mediaRoot, 'profile', 'director-portrait.jpg'), 'portrait');
    fs.writeFileSync(path.join(ws.mediaRoot, 'collaborators', 'a24-logo.png'), 'collab');

    fs.writeFileSync(path.join(ws.mediaRoot, 'hero', 'hero-a.mp4'), 'video-a');
    fs.writeFileSync(path.join(ws.mediaRoot, 'hero', 'hero-b.mp4'), 'video-b');
    fs.writeFileSync(path.join(ws.mediaRoot, 'hero', 'hero-poster.jpg'), 'poster');
    fs.writeFileSync(path.join(ws.mediaRoot, 'hero', '.DS_Store'), 'hidden');
    fs.writeFileSync(path.join(ws.mediaRoot, 'hero', 'notes.txt'), 'unsupported');

    fs.writeFileSync(path.join(ws.mediaRoot, 'photography', 'photo-2.jpg'), 'p2');
    fs.writeFileSync(path.join(ws.mediaRoot, 'photography', 'photo-10.jpg'), 'p10');
    fs.writeFileSync(path.join(ws.mediaRoot, 'photography', 'BTS Frame 03.png'), 'p3');

    fs.writeFileSync(path.join(ws.mediaRoot, 'showreel', 'main-reel.mp4'), 'reel');
    fs.writeFileSync(path.join(ws.mediaRoot, 'showreel', 'reel-poster.webp'), 'rposter');

    // Example shoot excluded
    fs.writeFileSync(
      path.join(ws.mediaRoot, 'shoot', 'example-shoot', 'photos', 'ignore.jpg'),
      'ignore',
    );
    fs.writeFileSync(
      path.join(ws.contentRoot, 'shoots', 'example.json'),
      JSON.stringify({ title: 'Example', published: true }),
    );

    // Awaiting metadata shoot
    fs.mkdirSync(path.join(ws.mediaRoot, 'shoot', 'unconfigured-shoot', 'photos'), {
      recursive: true,
    });

    // Published & draft shoots
    fs.mkdirSync(path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'photos'), {
      recursive: true,
    });
    fs.mkdirSync(path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'videos'), {
      recursive: true,
    });
    fs.mkdirSync(path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'posters'), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'photos', '02.jpg'),
      'still2',
    );
    fs.writeFileSync(
      path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'photos', '10.jpg'),
      'still10',
    );
    fs.writeFileSync(
      path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'videos', 'Main Cut.mp4'),
      'cut',
    );
    fs.writeFileSync(
      path.join(ws.mediaRoot, 'shoot', 'solstice-film', 'posters', 'Main Cut.jpg'),
      'cutposter',
    );
    fs.writeFileSync(
      path.join(ws.contentRoot, 'shoots', 'solstice-film.json'),
      JSON.stringify({
        title: 'Solstice',
        category: 'Narrative',
        year: '2026',
        role: 'Director of Photography',
        description: 'Feature short.',
        published: true,
      }),
    );

    fs.writeFileSync(
      path.join(ws.contentRoot, 'shoots', 'secret-draft.json'),
      JSON.stringify({
        title: 'Secret Draft',
        published: false,
      }),
    );

    const { catalog, report } = scanPortfolioCatalog({
      mediaRoot: ws.mediaRoot,
      contentRoot: ws.contentRoot,
    });

    assert.equal(report.totalAssetsFound, 14);
    assert.equal(report.publishedShootsCount, 1);
    assert.equal(report.draftShootsCount, 1);
    assert.deepEqual(report.awaitingMetadataShoots, ['unconfigured-shoot']);
    assert.equal(report.unsupportedFiles.length, 1);

    assert.equal(catalog.site.heroMedia?.publicPath, '/media/hero/hero-b.mp4');
    assert.equal(catalog.site.portraitMedia?.publicPath, '/media/profile/director-portrait.jpg');
    assert.deepEqual(catalog.site.skills, ['Cinematography', 'Color Grading']);
    assert.equal(catalog.site.collaborators[0].name, 'A24 Studio');
    assert.equal(catalog.site.whatsapp, '+1 555 010 9988');

    assert.equal(catalog.shoots.length, 1);
    assert.equal(
      catalog.shoots.some((s) => s.slug === 'example-shoot'),
      false,
    );

    assert.deepEqual(
      catalog.photography.map((r) => r.filename),
      ['photo-10.jpg', 'BTS Frame 03.png', 'photo-2.jpg'],
    );

    assert.deepEqual(
      catalog.shoots[0].photos.map((p) => p.filename),
      ['02.jpg', '10.jpg'],
    );
    assert.equal(
      catalog.shoots[0].videos[0].publicPath,
      '/media/shoot/solstice-film/videos/Main%20Cut.mp4',
    );
    assert.equal(
      catalog.shoots[0].videos[0].posterPath,
      '/media/shoot/solstice-film/posters/Main%20Cut.jpg',
    );

    fs.unlinkSync(path.join(ws.mediaRoot, 'photography', 'photo-2.jpg'));
    const updatedReport = syncPortfolioMedia({
      mediaRoot: ws.mediaRoot,
      contentRoot: ws.contentRoot,
    });
    assert.equal(updatedReport.photographyCount, 2);

    fs.writeFileSync(path.join(ws.contentRoot, 'shoots', 'broken.json'), '{ invalid json');
    assert.throws(() =>
      syncPortfolioMedia({
        mediaRoot: ws.mediaRoot,
        contentRoot: ws.contentRoot,
      }),
    );
  } finally {
    fs.rmSync(ws.root, { recursive: true, force: true });
  }
});

test('getSiteSettings reads content/site.json and tracked brand logo/favicon without any database', async () => {
  const { getSiteSettings, getAvailablePhotography } = await import('../db/queries');
  const settings = getSiteSettings();
  const photos = getAvailablePhotography();

  assert.equal(settings.siteName, 'KHONDOKAR THANVIR SHARIA');
  assert.equal(settings.contactEmail, '');
  assert.equal(settings.contactPhone, '+880 1850-832550');
  assert.equal(settings.whatsapp, '+880 1850-832550');
  assert.ok(settings.logoPath?.endsWith('kts-logo.png'));
  assert.ok(settings.faviconPath?.endsWith('kts-favicon.png'));
  assert.ok(settings.portraitMedia?.publicPath.endsWith('portrait.png'));
  assert.equal(photos.length, 12);
});
