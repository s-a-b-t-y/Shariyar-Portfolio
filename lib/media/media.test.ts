import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createDatabaseClient } from '../db/client';
import { mediaAssets, shoots, siteSettings } from '../db/schema';
import {
  isValidSlug,
  naturalCompare,
  resolveInsideRoot,
  toSafePublicUrl,
} from './paths';
import { syncPortfolioMedia } from './sync';

function createTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cinema-sync-test-'));
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  const dbPath = path.join(root, 'data', 'test.sqlite');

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

  const { db, sqlite } = createDatabaseClient(dbPath);
  migrate(db, { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
  sqlite.close();

  return { root, mediaRoot, contentRoot, dbPath };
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

test('syncPortfolioMedia handles idempotency, ordering, selections, drafts, unsupported files, and missing files', () => {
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

    const first = syncPortfolioMedia({
      mediaRoot: ws.mediaRoot,
      contentRoot: ws.contentRoot,
      databasePath: ws.dbPath,
    });

    assert.equal(first.assetsAdded, 14);
    assert.equal(first.assetsUpdated, 0);
    assert.deepEqual(first.awaitingMetadataShoots, ['unconfigured-shoot']);
    assert.equal(first.unsupportedFiles.length, 1);

    const second = syncPortfolioMedia({
      mediaRoot: ws.mediaRoot,
      contentRoot: ws.contentRoot,
      databasePath: ws.dbPath,
    });
    assert.equal(second.assetsAdded, 0);
    assert.equal(second.assetsUpdated, 0);
    assert.equal(second.assetsMarkedUnavailable, 0);
    assert.equal(second.assetsUnchanged, 14);

    const { db, sqlite } = createDatabaseClient(ws.dbPath);
    try {
      const site = db.select().from(siteSettings).all();
      assert.equal(site.length, 1);
      assert.equal(site[0].heroMediaPath, '/media/hero/hero-b.mp4');
      assert.equal(site[0].portraitPath, '/media/profile/director-portrait.jpg');
      assert.deepEqual(JSON.parse(site[0].skills), ['Cinematography', 'Color Grading']);
      assert.equal(JSON.parse(site[0].collaborators)[0].name, 'A24 Studio');
      assert.equal(site[0].whatsapp, '+1 555 010 9988');

      const allShoots = db.select().from(shoots).all();
      assert.equal(allShoots.length, 2);
      assert.equal(
        allShoots.some((s) => s.slug === 'example-shoot'),
        false,
      );

      const photoRows = db
        .select()
        .from(mediaAssets)
        .all()
        .filter((a) => a.section === 'photography')
        .sort((a, b) => a.sortOrder - b.sortOrder);
      assert.deepEqual(
        photoRows.map((r) => r.filename),
        ['photo-10.jpg', 'BTS Frame 03.png', 'photo-2.jpg'],
      );

      const shootPhotos = db
        .select()
        .from(mediaAssets)
        .all()
        .filter((a) => a.section === 'shoot_photo')
        .sort((a, b) => a.sortOrder - b.sortOrder);
      assert.deepEqual(
        shootPhotos.map((p) => p.filename),
        ['02.jpg', '10.jpg'],
      );

      const shootVideos = db
        .select()
        .from(mediaAssets)
        .all()
        .filter((a) => a.section === 'shoot_video');
      assert.equal(shootVideos[0].publicPath, '/media/shoot/solstice-film/videos/Main%20Cut.mp4');
      assert.equal(shootVideos[0].posterPath, '/media/shoot/solstice-film/posters/Main%20Cut.jpg');
    } finally {
      sqlite.close();
    }

    fs.unlinkSync(path.join(ws.mediaRoot, 'photography', 'photo-2.jpg'));
    const third = syncPortfolioMedia({
      mediaRoot: ws.mediaRoot,
      contentRoot: ws.contentRoot,
      databasePath: ws.dbPath,
    });
    assert.equal(third.assetsMarkedUnavailable, 1);

    fs.writeFileSync(path.join(ws.contentRoot, 'shoots', 'broken.json'), '{ invalid json');
    assert.throws(() =>
      syncPortfolioMedia({
        mediaRoot: ws.mediaRoot,
        contentRoot: ws.contentRoot,
        databasePath: ws.dbPath,
      }),
    );
  } finally {
    fs.rmSync(ws.root, { recursive: true, force: true });
  }
});

test('getSiteSettings falls back to content/site.json and tracked brand logo/favicon when database is missing', async () => {
  const { getSiteSettings } = await import('../db/queries');
  const prevDbPath = process.env.DATABASE_PATH;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinema-missing-db-'));
  process.env.DATABASE_PATH = path.join(tempDir, 'uninitialized.sqlite');

  try {
    const settings = getSiteSettings();
    assert.equal(settings.siteName, 'KHONDOKAR THANVIR SHARIA');
    assert.ok(settings.logoPath?.endsWith('kts-logo.png'));
    assert.ok(settings.faviconPath?.endsWith('kts-favicon.png'));
    assert.ok(settings.portraitMedia?.publicPath.endsWith('portrait.png'));
  } finally {
    if (prevDbPath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = prevDbPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
