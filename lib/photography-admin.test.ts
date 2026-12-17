import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  appendVideoUploadChunk,
  finalizeVideoUpload,
  hasValidImageSignature,
  initVideoUploadSession,
} from './video-upload';
import {
  deleteAdminPhotographyItem,
  listAdminPhotographyInventory,
  updateAdminPhotographyItem,
} from './photography-admin';
import { scanPortfolioCatalog } from './media/sync';

function buildValidJpgPayload(sizeBytes = 64 * 1024 + 512): Buffer {
  const buf = Buffer.alloc(sizeBytes, 0x22);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  return buf;
}

function setupTempSite(): {
  root: string;
  dataDir: string;
  mediaRoot: string;
  contentRoot: string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-photo-admin-test-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'photography'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });
  fs.writeFileSync(
    path.join(contentRoot, 'site.json'),
    JSON.stringify({
      siteName: 'KTS',
      professionalTitle: 'Cinematographer & Video Editor',
      photography: [
        {
          file: '01-existing.png',
          alt: 'Existing Frame',
          caption: 'On Set · Existing frame note.',
        },
      ],
    }),
  );
  // Seed minimal PNG file
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  fs.writeFileSync(path.join(mediaRoot, 'photography', '01-existing.png'), pngHeader);
  return { root, dataDir, mediaRoot, contentRoot };
}

test('chunked photography upload stores image, updates site.json, and exposes edit/delete operations', async () => {
  const { root, dataDir, mediaRoot, contentRoot } = setupTempSite();

  try {
    const payload = buildValidJpgPayload(90_000);
    const chunkSize = 64 * 1024;
    const initRes = initVideoUploadSession(
      {
        targetType: 'photography',
        title: 'Twilight Courtyard Portrait',
        category: 'Portrait',
        description: 'Warm tungsten practical against dusk blue ambient.',
        filename: 'Twilight Frame (Raw).JPG',
        totalBytes: payload.length,
        chunkSize,
      },
      { dataDir, mediaRoot, contentRoot },
    );

    assert.equal(initRes.ok, true);
    if (!initRes.ok) return;

    assert.equal(initRes.meta.totalChunks, 2);
    for (let i = 0; i < initRes.meta.totalChunks; i++) {
      const slice = payload.subarray(i * chunkSize, (i + 1) * chunkSize);
      const chunkRes = await appendVideoUploadChunk(initRes.meta.uploadId, i, slice, {
        dataDir,
        mediaRoot,
        contentRoot,
      });
      assert.equal(chunkRes.ok, true);
    }

    const finRes = await finalizeVideoUpload(initRes.meta.uploadId, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    assert.equal(finRes.ok, true);
    if (!finRes.ok) return;
    assert.equal(finRes.targetType, 'photography');
    assert.equal(finRes.filename, 'Twilight-Frame-Raw.jpg');

    const { catalog } = scanPortfolioCatalog({ mediaRoot, contentRoot });
    assert.equal(catalog.photography.length, 2);
    assert.equal(catalog.photography[0].filename, 'Twilight-Frame-Raw.jpg');
    assert.equal(catalog.photography[0].altText, 'Twilight Courtyard Portrait');
    assert.equal(
      catalog.photography[0].caption,
      'Portrait · Warm tungsten practical against dusk blue ambient.',
    );

    const inventory = listAdminPhotographyInventory({ dataDir, mediaRoot, contentRoot });
    assert.equal(inventory.length, 2);
    assert.equal(inventory[0].filterKey, 'portrait');
    assert.equal(inventory[0].sizeBytes, payload.length);

    const patchRes = updateAdminPhotographyItem(
      'Twilight-Frame-Raw.jpg',
      {
        title: 'Twilight Alleyway Study',
        series: 'Location',
        description: 'Updated location frame note.',
      },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(patchRes.ok, true);
    if (patchRes.ok) {
      assert.equal(patchRes.photo.title, 'Twilight Alleyway Study');
      assert.equal(patchRes.photo.filterKey, 'location-still');
    }

    const delRes = await deleteAdminPhotographyItem('Twilight-Frame-Raw.jpg', {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    assert.equal(delRes.ok, true);
    assert.equal(
      fs.existsSync(path.join(mediaRoot, 'photography', 'Twilight-Frame-Raw.jpg')),
      false,
    );
    assert.equal(
      listAdminPhotographyInventory({ dataDir, mediaRoot, contentRoot }).length,
      1,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('fake non-image file uploaded to photography is rejected cleanly', async () => {
  const { root, dataDir, mediaRoot, contentRoot } = setupTempSite();

  try {
    assert.equal(hasValidImageSignature('.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0])), true);
    assert.equal(hasValidImageSignature('.jpg', Buffer.from('<svg></svg>')), false);

    const badBytes = Buffer.from('<script>bad</script>'.repeat(10));
    const initRes = initVideoUploadSession(
      {
        targetType: 'photography',
        title: 'Bad Upload',
        filename: 'fake-photo.jpg',
        totalBytes: badBytes.length,
        chunkSize: 64 * 1024,
      },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(initRes.ok, true);
    if (!initRes.ok) return;

    await appendVideoUploadChunk(initRes.meta.uploadId, 0, badBytes, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    const fin = await finalizeVideoUpload(initRes.meta.uploadId, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    assert.equal(fin.ok, false);
    assert.equal(fs.existsSync(path.join(mediaRoot, 'photography', 'fake-photo.jpg')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
