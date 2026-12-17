import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  deleteAdminShootOrVideo,
  deleteAdminShowreelVideo,
  listAdminShootsInventory,
  updateAdminShootMetadata,
} from './shoot-admin';
import {
  appendVideoUploadChunk,
  finalizeVideoUpload,
  initVideoUploadSession,
} from './video-upload';

function buildValidMp4Payload(sizeBytes = 64): Buffer {
  const buf = Buffer.alloc(sizeBytes, 0x20);
  buf.writeUInt32BE(20, 0);
  buf.write('ftypisom', 4, 'ascii');
  return buf;
}

test('admin shoot inventory lists uploads, supports updates, single video deletion, and full shoot deletion', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-shoot-admin-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'showreel'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  try {
    const mp4 = buildValidMp4Payload(1024);
    const initShoot = initVideoUploadSession(
      {
        targetType: 'shoot',
        shootMode: 'create',
        title: 'Dhaka Noir',
        category: 'Narrative',
        year: '2026',
        filename: 'cut-a.mp4',
        totalBytes: mp4.length,
        chunkSize: 64 * 1024,
      },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(initShoot.ok, true);
    if (!initShoot.ok) return;
    await appendVideoUploadChunk(initShoot.meta.uploadId, 0, mp4, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    await finalizeVideoUpload(initShoot.meta.uploadId, { dataDir, mediaRoot, contentRoot });

    const initReel = initVideoUploadSession(
      {
        targetType: 'showreel',
        filename: 'reel-2026.mp4',
        caption: '2026 Cinematography Showreel',
        totalBytes: mp4.length,
        chunkSize: 64 * 1024,
      },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(initReel.ok, true);
    if (!initReel.ok) return;
    await appendVideoUploadChunk(initReel.meta.uploadId, 0, mp4, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    await finalizeVideoUpload(initReel.meta.uploadId, { dataDir, mediaRoot, contentRoot });

    const inv1 = listAdminShootsInventory({ dataDir, mediaRoot, contentRoot });
    assert.equal(inv1.showreel?.filename, 'reel-2026.mp4');
    assert.equal(inv1.shoots.length, 1);
    assert.equal(inv1.shoots[0].videos.length, 1);

    const upd = updateAdminShootMetadata(
      'dhaka-noir',
      { title: 'Dhaka Noir Director Cut', published: false },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(upd.ok, true);

    const inv2 = listAdminShootsInventory({ dataDir, mediaRoot, contentRoot });
    assert.equal(inv2.shoots[0].title, 'Dhaka Noir Director Cut');
    assert.equal(inv2.shoots[0].published, false);

    // Delete single video
    await deleteAdminShootOrVideo('dhaka-noir', 'cut-a.mp4', { dataDir, mediaRoot, contentRoot });
    const inv3 = listAdminShootsInventory({ dataDir, mediaRoot, contentRoot });
    assert.equal(inv3.shoots[0].videos.length, 0);

    // Delete full shoot & showreel
    await deleteAdminShootOrVideo('dhaka-noir', null, { dataDir, mediaRoot, contentRoot });
    await deleteAdminShowreelVideo({ dataDir, mediaRoot, contentRoot });
    const inv4 = listAdminShootsInventory({ dataDir, mediaRoot, contentRoot });
    assert.equal(inv4.shoots.length, 0);
    assert.equal(inv4.showreel, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
