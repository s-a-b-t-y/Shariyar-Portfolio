import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlobUploadPathname,
  extractBlobStoreId,
  getBlobManifestDirectUrl,
  isValidBlobMediaPathname,
  isValidBlobUrl,
  mergeBlobManifestIntoCatalog,
  mergeBlobPhotographyInventory,
  mergeBlobShootsInventory,
  type BlobCatalogManifest,
} from './blob-storage';
import type { PortfolioCatalogData } from './portfolio-types';

const SAMPLE_BLOB_HOST = 'https://abc123def.public.blob.vercel-storage.com';

function createBaseCatalog(): PortfolioCatalogData {
  return {
    site: {
      siteName: 'KTS',
      professionalTitle: 'Cinematographer',
      location: 'Dhaka',
      bio: '',
      availabilityNote: '',
      skills: [],
      experience: [],
      collaborators: [],
      contactEmail: '',
      contactPhone: '',
      whatsapp: '+8801850832550',
      representation: '',
      socialLinks: [],
      logoPath: null,
      faviconPath: null,
      portraitMedia: null,
      heroMedia: null,
      heroPosterPath: null,
      showreelMedia: null,
      showreelPosterPath: null,
    },
    shoots: [
      {
        id: 1,
        slug: 'existing-local',
        title: 'Existing Local',
        category: 'Commercial',
        year: '2025',
        role: 'DP',
        description: 'Local shoot',
        coverPath: null,
        sortOrder: 1,
        photos: [],
        videos: [
          {
            id: 10,
            publicPath: '/media/shoot/existing-local/videos/cut.mp4',
            filename: 'cut.mp4',
            mediaKind: 'video',
            section: 'shoot_video',
            altText: 'Existing Local',
            caption: '',
            posterPath: null,
            sortOrder: 0,
          },
        ],
      },
    ],
    photography: [
      {
        id: 20,
        publicPath: '/media/photography/local-still.jpg',
        filename: 'local-still.jpg',
        mediaKind: 'image',
        section: 'photography',
        altText: 'Local Still',
        caption: 'On Set | Camera test',
        posterPath: null,
        sortOrder: 0,
      },
    ],
  };
}

test('isValidBlobUrl and buildBlobUploadPathname allow valid media and block unsafe URLs or formats', () => {
  assert.equal(isValidBlobUrl(`${SAMPLE_BLOB_HOST}/kts-media/showreel/reel.mp4`), true);
  assert.equal(isValidBlobUrl('https://evil.example.com/reel.mp4'), false);
  assert.equal(isValidBlobUrl('http://abc123def.public.blob.vercel-storage.com/reel.mp4'), false);
  assert.equal(isValidBlobUrl('javascript:alert(1)'), false);

  assert.equal(isValidBlobMediaPathname('kts-media/shoot/demo/videos/3.mp4'), true);
  assert.equal(isValidBlobMediaPathname('kts-media/../secret.json'), false);
  assert.equal(isValidBlobMediaPathname('other/file.mp4'), false);

  const mp5 = buildBlobUploadPathname({
    targetType: 'shoot',
    slug: 'borka-shoot-1-0',
    filename: '../../3.mp5',
  });
  assert.equal(mp5.ok, true);
  if (mp5.ok) {
    assert.equal(mp5.pathname, 'kts-media/shoot/borka-shoot-1-0/videos/3.mp5');
  }

  const badExt = buildBlobUploadPathname({
    targetType: 'shoot',
    slug: 'borka-shoot-1-0',
    filename: 'malware.exe',
  });
  assert.equal(badExt.ok, false);

  const photo = buildBlobUploadPathname({
    targetType: 'photography',
    filename: 'Twilight Frame.webp',
  });
  assert.equal(photo.ok, true);
  if (photo.ok) {
    assert.equal(photo.pathname, 'kts-media/photography/Twilight-Frame.webp');
  }
});

test('extractBlobStoreId derives deterministic manifest URL from BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN', () => {
  assert.equal(extractBlobStoreId({ BLOB_STORE_ID: 'store_AbC123' }), 'abc123');
  assert.equal(
    extractBlobStoreId({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_XyZ789_secretValueHere' }),
    'xyz789',
  );
  assert.equal(
    getBlobManifestDirectUrl({ BLOB_STORE_ID: 'store_AbC123' }),
    'https://abc123.public.blob.vercel-storage.com/kts-catalog/manifest.json',
  );
});

test('mergeBlobManifestIntoCatalog preserves local assets and overlays Blob showreel, shoots, and photography', () => {
  const manifest: BlobCatalogManifest = {
    version: 1,
    updatedAt: '2026-12-19T12:00:00.000Z',
    showreel: {
      filename: 'reel-2026.mp4',
      url: `${SAMPLE_BLOB_HOST}/kts-media/showreel/reel-2026.mp4`,
      pathname: 'kts-media/showreel/reel-2026.mp4',
      caption: '2026 Director Reel',
      alt: 'Showreel',
      sizeBytes: 40_000_000,
      uploadedAt: '2026-12-19T12:00:00.000Z',
    },
    shoots: [
      {
        slug: 'borka-shoot-1-0',
        title: 'Borka Shoot 1.0',
        category: 'Cinematography',
        year: '2026',
        role: 'Cinematographer & Editor',
        description: 'Cloud uploaded shoot',
        coverUrl: `${SAMPLE_BLOB_HOST}/kts-media/shoot/borka-shoot-1-0/posters/cover.jpg`,
        coverPathname: 'kts-media/shoot/borka-shoot-1-0/posters/cover.jpg',
        displayOrder: -1,
        published: true,
        createdAt: '2026-12-19T12:00:00.000Z',
        videos: [
          {
            id: 'v1',
            filename: '3.mp4',
            url: `${SAMPLE_BLOB_HOST}/kts-media/shoot/borka-shoot-1-0/videos/3.mp4`,
            pathname: 'kts-media/shoot/borka-shoot-1-0/videos/3.mp4',
            caption: '4K Master',
            alt: 'Borka Shoot 1.0',
            sizeBytes: 40_632_320,
            uploadedAt: '2026-12-19T12:00:00.000Z',
          },
        ],
      },
      {
        slug: 'existing-local',
        title: 'Existing Local',
        category: 'Commercial',
        year: '2025',
        role: 'DP',
        description: 'Local shoot',
        coverUrl: null,
        coverPathname: null,
        displayOrder: 1,
        published: true,
        createdAt: '2026-12-19T12:00:00.000Z',
        videos: [
          {
            id: 'v2',
            filename: 'bonus.mp4',
            url: `${SAMPLE_BLOB_HOST}/kts-media/shoot/existing-local/videos/bonus.mp4`,
            pathname: 'kts-media/shoot/existing-local/videos/bonus.mp4',
            caption: 'Director Cut',
            alt: 'Existing Local',
            sizeBytes: 12_000_000,
            uploadedAt: '2026-12-19T12:00:00.000Z',
          },
        ],
      },
    ],
    photography: [
      {
        id: 'p1',
        filename: 'cloud-frame.jpg',
        url: `${SAMPLE_BLOB_HOST}/kts-media/photography/cloud-frame.jpg`,
        pathname: 'kts-media/photography/cloud-frame.jpg',
        title: 'Cloud Frame',
        series: 'Portrait',
        description: 'Warm tungsten key',
        caption: 'Portrait · Warm tungsten key',
        sizeBytes: 2_500_000,
        uploadedAt: '2026-12-19T12:00:00.000Z',
      },
    ],
  };

  const merged = mergeBlobManifestIntoCatalog(createBaseCatalog(), manifest);
  assert.equal(merged.site.showreelMedia?.publicPath, manifest.showreel?.url);
  assert.equal(merged.shoots.length, 2);
  assert.equal(merged.shoots[0].slug, 'borka-shoot-1-0');
  assert.equal(merged.shoots[0].videos[0].posterPath, manifest.shoots[0].coverUrl);
  assert.equal(merged.shoots[1].videos.length, 2); // local + bonus Blob video
  assert.equal(merged.photography.length, 2);
  assert.equal(merged.photography[0].filename, 'cloud-frame.jpg');

  const inv = mergeBlobShootsInventory({ showreel: null, shoots: [] }, manifest);
  assert.equal(inv.shoots.length, 2);
  assert.equal(inv.showreel?.filename, 'reel-2026.mp4');

  const photoInv = mergeBlobPhotographyInventory([], manifest);
  assert.equal(photoInv.length, 1);
  assert.equal(photoInv[0].filterKey, 'portrait');
});
