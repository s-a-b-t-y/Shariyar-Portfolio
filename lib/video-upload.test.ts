import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  abortVideoUpload,
  appendVideoUploadChunk,
  finalizeVideoUpload,
  hasValidVideoSignature,
  initVideoUploadSession,
  parseHttpByteRange,
  sanitizeMediaFilename,
  slugifyShootTitle,
} from './video-upload';
import { scanPortfolioCatalog } from './media/sync';

function buildValidMp4Payload(sizeBytes = 64 * 1024 + 137): Buffer {
  const buf = Buffer.alloc(sizeBytes, 0x41);
  // Write ISO BMFF ftyp header box
  buf.writeUInt32BE(20, 0);
  buf.write('ftypisom', 4, 'ascii');
  buf.writeUInt32BE(0x200, 12);
  buf.write('isom', 16, 'ascii');
  return buf;
}

test('sanitizeMediaFilename and slugifyShootTitle prevent traversal and invalid names', () => {
  assert.equal(slugifyShootTitle('Night Market — Dhaka 2026!'), 'night-market-dhaka-2026');
  assert.equal(
    sanitizeMediaFilename('../../../../etc/Director Cut (4K).MOV').filename,
    'Director-Cut-4K.mov',
  );
  assert.equal(hasValidVideoSignature('.mp4', buildValidMp4Payload(32)), true);
  assert.equal(hasValidVideoSignature('.mp4', Buffer.from('<html>not video</html>')), false);
});

test('parseHttpByteRange handles full, partial, suffix, and invalid ranges', () => {
  assert.deepEqual(parseHttpByteRange(null, 1000), { type: 'none' });
  assert.deepEqual(parseHttpByteRange('bytes=0-499', 1000), {
    type: 'satisfiable',
    start: 0,
    end: 499,
  });
  assert.deepEqual(parseHttpByteRange('bytes=900-', 1000), {
    type: 'satisfiable',
    start: 900,
    end: 999,
  });
  assert.deepEqual(parseHttpByteRange('bytes=-100', 1000), {
    type: 'satisfiable',
    start: 900,
    end: 999,
  });
  assert.deepEqual(parseHttpByteRange('bytes=1500-2000', 1000), {
    type: 'unsatisfiable',
  });
});

test('chunked video upload creates shoot project, reassembles exact bytes, and scans into catalog', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-upload-test-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'showreel'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  try {
    const payload = buildValidMp4Payload(150_000);
    const chunkSize = 64 * 1024;
    const initRes = initVideoUploadSession(
      {
        targetType: 'shoot',
        shootMode: 'create',
        title: 'Monsoon Overdrive',
        category: 'Commercial',
        year: '2026',
        role: 'Director of Photography',
        description: 'Rain-soaked night streets.',
        caption: 'Master 4K cut',
        filename: 'Monsoon Cut.mp4',
        totalBytes: payload.length,
        chunkSize,
      },
      { dataDir, mediaRoot, contentRoot },
    );

    assert.equal(initRes.ok, true);
    if (!initRes.ok) return;

    const { uploadId, totalChunks } = initRes.meta;
    assert.equal(totalChunks, 3);

    for (let i = 0; i < totalChunks; i++) {
      const slice = payload.subarray(i * chunkSize, (i + 1) * chunkSize);
      const chunkRes = await appendVideoUploadChunk(uploadId, i, slice, {
        dataDir,
        mediaRoot,
        contentRoot,
      });
      assert.equal(chunkRes.ok, true);
    }

    const finalRes = await finalizeVideoUpload(uploadId, { dataDir, mediaRoot, contentRoot });
    assert.equal(finalRes.ok, true);
    if (!finalRes.ok) return;
    assert.equal(finalRes.slug, 'monsoon-overdrive');

    const { catalog } = scanPortfolioCatalog({ mediaRoot, contentRoot });
    assert.equal(catalog.shoots.length, 1);
    assert.equal(catalog.shoots[0].title, 'Monsoon Overdrive');
    assert.equal(catalog.shoots[0].videos.length, 1);
    assert.equal(catalog.shoots[0].videos[0].caption, 'Master 4K cut');

    const diskFile = path.join(
      mediaRoot,
      'shoot',
      'monsoon-overdrive',
      'videos',
      finalRes.filename,
    );
    assert.deepEqual(fs.readFileSync(diskFile), payload);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('fake non-video file is rejected on finalize and cleaned up', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-bad-upload-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'showreel'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  try {
    const badBytes = Buffer.from('<script>alert(1)</script>'.repeat(100));
    const initRes = initVideoUploadSession(
      {
        targetType: 'showreel',
        filename: 'fake-reel.mp4',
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
    assert.equal(fs.existsSync(path.join(mediaRoot, 'showreel', 'fake-reel.mp4')), false);

    // Abort works cleanly on missing upload
    assert.equal(await abortVideoUpload(initRes.meta.uploadId, { dataDir, mediaRoot, contentRoot }), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
