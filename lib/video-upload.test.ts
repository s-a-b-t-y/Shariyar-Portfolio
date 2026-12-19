import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  abortVideoUpload,
  appendVideoUploadChunk,
  finalizeVideoUpload,
  getMimeTypeForExt,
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

test('hasValidVideoSignature and getMimeTypeForExt support .mp5 and common video formats while blocking executables/scripts', () => {
  const mp4Head = buildValidMp4Payload(32);
  const mkvHead = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
  const aviHead = Buffer.from('RIFF\x24\x00\x00\x00AVI LIST', 'latin1');
  const asfHead = Buffer.from([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11]);
  const flvHead = Buffer.from('FLV\x01\x05\x00\x00\x00\x09', 'latin1');
  const mpegPsHead = Buffer.from([0x00, 0x00, 0x01, 0xba, 0x44, 0x00, 0x04, 0x00]);
  const mpegTsHead = Buffer.from([0x47, 0x40, 0x00, 0x10, 0x00, 0x00, 0xb0, 0x0d]);
  const oggHead = Buffer.from('OggS\x00\x02\x00\x00', 'latin1');
  const mxfHead = Buffer.from([0x06, 0x0e, 0x2b, 0x34, 0x02, 0x05, 0x01, 0x01]);

  // .mp5 accepts any supported video container header
  assert.equal(hasValidVideoSignature('.mp5', mp4Head), true);
  assert.equal(hasValidVideoSignature('.mp5', mkvHead), true);
  assert.equal(hasValidVideoSignature('.mp5', aviHead), true);

  // Specific formats match their container headers
  assert.equal(hasValidVideoSignature('.avi', aviHead), true);
  assert.equal(hasValidVideoSignature('.wmv', asfHead), true);
  assert.equal(hasValidVideoSignature('.flv', flvHead), true);
  assert.equal(hasValidVideoSignature('.mpeg', mpegPsHead), true);
  assert.equal(hasValidVideoSignature('.ts', mpegTsHead), true);
  assert.equal(hasValidVideoSignature('.ogv', oggHead), true);
  assert.equal(hasValidVideoSignature('.mxf', mxfHead), true);

  // Blocked scripts and binaries disguised as .mp5 or .avi
  assert.equal(hasValidVideoSignature('.mp5', Buffer.from('<script>alert(1)</script>')), false);
  assert.equal(hasValidVideoSignature('.mp5', Buffer.from('<html><body>nope</body></html>')), false);
  assert.equal(hasValidVideoSignature('.mp5', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])), false); // PE MZ
  assert.equal(hasValidVideoSignature('.mp5', Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01])), false); // ELF
  assert.equal(hasValidVideoSignature('.avi', Buffer.from('<script>alert(1)</script>')), false);
  assert.equal(hasValidVideoSignature('.avi', Buffer.from([0x4d, 0x5a, 0x90, 0x00])), false);

  // MIME headers
  assert.equal(getMimeTypeForExt('.mp5'), 'video/mp4');
  assert.equal(getMimeTypeForExt('.avi'), 'video/x-msvideo');
  assert.equal(getMimeTypeForExt('.mkv'), 'video/x-matroska');
  assert.equal(getMimeTypeForExt('.wmv'), 'video/x-ms-wmv');
  assert.equal(getMimeTypeForExt('.ts'), 'video/mp2t');
  assert.equal(getMimeTypeForExt('.ogv'), 'video/ogg');
  assert.equal(getMimeTypeForExt('.mxf'), 'application/mxf');
});

test('chunked .mp5 upload creates shoot project and scans into catalog', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-mp5-upload-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'showreel'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  try {
    const payload = buildValidMp4Payload(72 * 1024);
    const initRes = initVideoUploadSession(
      {
        targetType: 'shoot',
        shootMode: 'create',
        title: 'Borka Shoot 1.0',
        category: 'Cinematography',
        year: '2026',
        role: 'Cinematographer & Editor',
        filename: 'Borka Reel.mp5',
        totalBytes: payload.length,
        chunkSize: 64 * 1024,
      },
      { dataDir, mediaRoot, contentRoot },
    );

    assert.equal(initRes.ok, true);
    if (!initRes.ok) return;
    assert.equal(initRes.meta.ext, '.mp5');
    assert.equal(initRes.meta.safeFilename, 'Borka-Reel.mp5');

    const { uploadId, totalChunks } = initRes.meta;
    assert.equal(totalChunks, 2);

    for (let i = 0; i < totalChunks; i++) {
      const slice = payload.subarray(i * 64 * 1024, (i + 1) * 64 * 1024);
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
    assert.equal(finalRes.filename, 'Borka-Reel.mp5');

    const { catalog } = scanPortfolioCatalog({ mediaRoot, contentRoot });
    assert.equal(catalog.shoots.length, 1);
    assert.equal(catalog.shoots[0].title, 'Borka Shoot 1.0');
    assert.equal(catalog.shoots[0].videos.length, 1);
    assert.equal(catalog.shoots[0].videos[0].filename, 'Borka-Reel.mp5');

    const diskFile = path.join(
      mediaRoot,
      'shoot',
      finalRes.slug!,
      'videos',
      finalRes.filename,
    );
    assert.deepEqual(fs.readFileSync(diskFile), payload);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('initVideoUploadSession fast-fails with 503 when target mediaRoot is not a writable directory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-ro-upload-'));
  const dataDir = path.join(root, '.data');
  const blockedMediaPath = path.join(root, 'media-blocker-file');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });
  // Regular file blocks directory creation even when running as root
  fs.writeFileSync(blockedMediaPath, 'not-a-directory', 'utf8');

  try {
    const res = initVideoUploadSession(
      {
        targetType: 'shoot',
        shootMode: 'create',
        title: 'Blocked Write Test',
        filename: 'clip.mp4',
        totalBytes: 1024,
        chunkSize: 64 * 1024,
      },
      { dataDir, mediaRoot: blockedMediaPath, contentRoot },
    );
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 503);
    assert.match(res.error, /read-only/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finalizeVideoUpload returns sanitized 500 error instead of throwing when destination breaks mid-upload', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-finalize-fail-'));
  const dataDir = path.join(root, '.data');
  const mediaRoot = path.join(root, 'public', 'media');
  const contentRoot = path.join(root, 'content');
  fs.mkdirSync(path.join(mediaRoot, 'showreel'), { recursive: true });
  fs.mkdirSync(path.join(contentRoot, 'shoots'), { recursive: true });

  try {
    const payload = buildValidMp4Payload(72 * 1024);
    const initRes = initVideoUploadSession(
      {
        targetType: 'showreel',
        filename: 'reel.mp4',
        totalBytes: payload.length,
        chunkSize: 128 * 1024,
      },
      { dataDir, mediaRoot, contentRoot },
    );
    assert.equal(initRes.ok, true);
    if (!initRes.ok) return;

    await appendVideoUploadChunk(initRes.meta.uploadId, 0, payload, {
      dataDir,
      mediaRoot,
      contentRoot,
    });

    // Replace showreel dir with a regular file after upload init to force finalize failure
    fs.rmSync(path.join(mediaRoot, 'showreel'), { recursive: true, force: true });
    fs.writeFileSync(path.join(mediaRoot, 'showreel'), 'blocked', 'utf8');

    const finRes = await finalizeVideoUpload(initRes.meta.uploadId, {
      dataDir,
      mediaRoot,
      contentRoot,
    });
    assert.equal(finRes.ok, false);
    if (finRes.ok) return;
    assert.equal(finRes.status, 500);
    assert.match(finRes.error, /unable to finalize uploaded showreel video/i);
    assert.doesNotMatch(finRes.error, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

