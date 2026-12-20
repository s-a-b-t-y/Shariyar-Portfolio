import crypto from 'node:crypto';
import path from 'node:path';
import { del, list, put } from '@vercel/blob';
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, VIDEO_FORMAT_SUMMARY } from './media/constants';
import { isValidSlug } from './media/paths';
import {
  formatPhotographyCaption,
  parsePhotographyProject,
  splitPhotographyCaption,
} from './photography-projects';
import type { MediaItem, PortfolioCatalogData, ShootItem } from './portfolio-types';
import type { AdminPhotographyRecord } from './photography-admin';
import type {
  AdminShootRecord,
  AdminShootsInventory,
  AdminShowreelRecord,
  AdminVideoRecord,
} from './shoot-admin';
import { sanitizeMediaFilename, slugifyShootTitle } from './video-upload';

export const BLOB_MANIFEST_PATHNAME = 'kts-catalog/manifest.json';
const BLOB_MANIFEST_PREFIX = 'kts-catalog/manifest';
const BLOB_MANIFEST_VERSIONED_PREFIX = 'kts-catalog/manifest-';
const BLOB_MANIFEST_VERSIONED_RE = /^kts-catalog\/manifest-(\d+)-([a-f0-9]+)\.json$/;
export const BLOB_MEDIA_PREFIX = 'kts-media/';
export const BLOB_MAX_VIDEO_BYTES = 1024 * 1024 * 1024; // 1 GiB
export const BLOB_MAX_IMAGE_BYTES = 50 * 1024 * 1024; // 50 MiB

const BLOB_CACHE_TTL_MS = 3_000;

export interface BlobVideoEntry {
  id: string;
  filename: string;
  url: string;
  pathname: string;
  caption: string;
  alt: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface BlobShowreelEntry {
  filename: string;
  url: string;
  pathname: string;
  caption: string;
  alt: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface BlobShootEntry {
  slug: string;
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  coverUrl: string | null;
  coverPathname: string | null;
  displayOrder: number;
  published: boolean;
  videos: BlobVideoEntry[];
  createdAt: string;
}

export interface BlobPhotographyEntry {
  id: string;
  filename: string;
  url: string;
  pathname: string;
  title: string;
  series: string;
  description: string;
  caption: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface BlobCatalogManifest {
  version: 1;
  updatedAt: string;
  showreel: BlobShowreelEntry | null;
  shoots: BlobShootEntry[];
  photography: BlobPhotographyEntry[];
}

export const EMPTY_BLOB_MANIFEST: BlobCatalogManifest = {
  version: 1,
  updatedAt: '',
  showreel: null,
  shoots: [],
  photography: [],
};

const globalForBlobCache = globalThis as typeof globalThis & {
  __ktsBlobManifestCache?: {
    manifest: BlobCatalogManifest;
    fetchedAt: number;
    tokenFingerprint: string;
  };
};

export function isBlobStorageEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const token = (env.BLOB_READ_WRITE_TOKEN ?? '').trim();
  return token.length > 0;
}

export function getBlobStorageMode(
  env: Record<string, string | undefined> = process.env,
): 'blob' | 'local' {
  return isBlobStorageEnabled(env) ? 'blob' : 'local';
}

export function extractBlobStoreId(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const rawStoreId = (env.BLOB_STORE_ID ?? '').trim();
  const fromStoreId = /^store_([a-zA-Z0-9]+)$/.exec(rawStoreId);
  if (fromStoreId) {
    return fromStoreId[1].toLowerCase();
  }
  const rawToken = (env.BLOB_READ_WRITE_TOKEN ?? '').trim();
  const fromToken = /^vercel_blob_rw_([a-zA-Z0-9]+)_/.exec(rawToken);
  if (fromToken) {
    return fromToken[1].toLowerCase();
  }
  return null;
}

export function getBlobManifestDirectUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const storeId = extractBlobStoreId(env);
  if (!storeId) return null;
  return `https://${storeId}.public.blob.vercel-storage.com/${BLOB_MANIFEST_PATHNAME}`;
}

export function isValidBlobUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.public.blob.vercel-storage.com') ||
      host.endsWith('.blob.vercel-storage.com')
    );
  } catch {
    return false;
  }
}

export function isValidBlobMediaPathname(rawPathname: unknown): rawPathname is string {
  if (typeof rawPathname !== 'string') return false;
  const trimmed = rawPathname.trim();
  if (
    !trimmed.startsWith(BLOB_MEDIA_PREFIX) ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    return false;
  }
  return true;
}

export function getAllowedBlobContentTypes(kind: 'video' | 'image'): string[] {
  if (kind === 'image') {
    return ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
  }
  return [
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-matroska',
    'video/x-msvideo',
    'video/x-ms-wmv',
    'video/x-ms-asf',
    'video/x-flv',
    'video/mpeg',
    'video/3gpp',
    'video/3gpp2',
    'video/mp2t',
    'video/ogg',
    'video/mp4v-es',
    'application/mxf',
    'application/vnd.rn-realmedia-vbr',
    'application/octet-stream',
  ];
}

export function buildBlobUploadPathname(params: {
  targetType: 'shoot' | 'showreel' | 'photography' | 'cover';
  slug?: string;
  filename: string;
}): { ok: true; pathname: string; safeFilename: string; ext: string } | { ok: false; error: string } {
  const rawFilename = params.filename.replace(/\0/g, '').trim();
  const rawExt = path.extname(rawFilename).toLowerCase();

  if (params.targetType === 'photography' || params.targetType === 'cover') {
    if (!IMAGE_EXTENSIONS.has(rawExt)) {
      return {
        ok: false,
        error: `Unsupported image format "${rawExt || '(none)'}". Allowed: .jpg, .jpeg, .png, .webp, .avif.`,
      };
    }
  } else if (!VIDEO_EXTENSIONS.has(rawExt)) {
    return {
      ok: false,
      error: `Unsupported video format "${rawExt || '(none)'}". Allowed: ${VIDEO_FORMAT_SUMMARY}.`,
    };
  }

  const { filename: safeFilename, ext } = sanitizeMediaFilename(
    rawFilename,
    params.targetType === 'photography' || params.targetType === 'cover' ? '.jpg' : rawExt,
  );

  if (params.targetType === 'photography') {
    return {
      ok: true,
      pathname: `${BLOB_MEDIA_PREFIX}photography/${safeFilename}`,
      safeFilename,
      ext,
    };
  }

  if (params.targetType === 'showreel') {
    return {
      ok: true,
      pathname: `${BLOB_MEDIA_PREFIX}showreel/${safeFilename}`,
      safeFilename,
      ext,
    };
  }

  const slug = (params.slug ?? '').trim();
  if (!isValidSlug(slug)) {
    return { ok: false, error: 'Valid shoot project slug is required.' };
  }

  const folder = params.targetType === 'cover' ? 'posters' : 'videos';
  return {
    ok: true,
    pathname: `${BLOB_MEDIA_PREFIX}shoot/${slug}/${folder}/${safeFilename}`,
    safeFilename,
    ext,
  };
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

function normalizeManifest(raw: unknown): BlobCatalogManifest {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_BLOB_MANIFEST };
  const obj = raw as Partial<BlobCatalogManifest>;

  const showreel =
    obj.showreel &&
    typeof obj.showreel === 'object' &&
    isValidBlobUrl(obj.showreel.url) &&
    typeof obj.showreel.filename === 'string'
      ? {
          filename: cleanText(obj.showreel.filename, 200),
          url: obj.showreel.url.trim(),
          pathname:
            typeof obj.showreel.pathname === 'string' ? obj.showreel.pathname.trim() : '',
          caption: cleanText(obj.showreel.caption, 400),
          alt: cleanText(obj.showreel.alt, 200) || 'Showreel',
          sizeBytes: Number.isFinite(obj.showreel.sizeBytes) ? Number(obj.showreel.sizeBytes) : 0,
          uploadedAt:
            typeof obj.showreel.uploadedAt === 'string' ? obj.showreel.uploadedAt : '',
        }
      : null;

  const shoots: BlobShootEntry[] = Array.isArray(obj.shoots)
    ? obj.shoots
        .filter((s): s is BlobShootEntry => Boolean(s && typeof s === 'object' && isValidSlug(s.slug)))
        .map((s) => ({
          slug: s.slug,
          title: cleanText(s.title, 140) || s.slug,
          category: cleanText(s.category, 80) || 'Cinematography',
          year: cleanText(s.year, 16) || String(new Date().getFullYear()),
          role: cleanText(s.role, 140) || 'Cinematographer & Editor',
          description: cleanText(s.description, 1200),
          coverUrl: isValidBlobUrl(s.coverUrl) ? s.coverUrl.trim() : null,
          coverPathname:
            typeof s.coverPathname === 'string' && s.coverPathname.trim()
              ? s.coverPathname.trim()
              : null,
          displayOrder: Number.isFinite(s.displayOrder) ? Number(s.displayOrder) : 0,
          published: s.published !== false,
          createdAt: typeof s.createdAt === 'string' ? s.createdAt : '',
          videos: Array.isArray(s.videos)
            ? s.videos
                .filter((v): v is BlobVideoEntry => Boolean(v && typeof v === 'object' && isValidBlobUrl(v.url)))
                .map((v) => ({
                  id: cleanText(v.id, 80) || crypto.randomUUID(),
                  filename: cleanText(v.filename, 200) || 'video.mp4',
                  url: v.url.trim(),
                  pathname: typeof v.pathname === 'string' ? v.pathname.trim() : '',
                  caption: cleanText(v.caption, 400),
                  alt: cleanText(v.alt, 200) || cleanText(s.title, 140) || s.slug,
                  sizeBytes: Number.isFinite(v.sizeBytes) ? Number(v.sizeBytes) : 0,
                  uploadedAt: typeof v.uploadedAt === 'string' ? v.uploadedAt : '',
                }))
            : [],
        }))
    : [];

  const photography: BlobPhotographyEntry[] = Array.isArray(obj.photography)
    ? obj.photography
        .filter((p): p is BlobPhotographyEntry => Boolean(p && typeof p === 'object' && isValidBlobUrl(p.url)))
        .map((p) => ({
          id: cleanText(p.id, 80) || crypto.randomUUID(),
          filename: cleanText(p.filename, 200) || 'photo.jpg',
          url: p.url.trim(),
          pathname: typeof p.pathname === 'string' ? p.pathname.trim() : '',
          title: cleanText(p.title, 140) || 'Untitled Frame',
          series: cleanText(p.series, 60) || 'On Set',
          description: cleanText(p.description, 320),
          caption: cleanText(p.caption, 400),
          sizeBytes: Number.isFinite(p.sizeBytes) ? Number(p.sizeBytes) : 0,
          uploadedAt: typeof p.uploadedAt === 'string' ? p.uploadedAt : '',
        }))
    : [];

  return {
    version: 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    showreel,
    shoots,
    photography,
  };
}

function getTokenFingerprint(): string {
  const token = (process.env.BLOB_READ_WRITE_TOKEN ?? '').trim();
  if (!token) return '';
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
}

export function invalidateBlobManifestCache(): void {
  globalForBlobCache.__ktsBlobManifestCache = undefined;
}

function isManifestPathname(pathname: string): boolean {
  return pathname === BLOB_MANIFEST_PATHNAME || BLOB_MANIFEST_VERSIONED_RE.test(pathname);
}

function getManifestSortTimestamp(blob: { pathname: string; uploadedAt: Date | string }): number {
  const match = BLOB_MANIFEST_VERSIONED_RE.exec(blob.pathname);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  const uploaded = blob.uploadedAt instanceof Date
    ? blob.uploadedAt.getTime()
    : Date.parse(String(blob.uploadedAt));
  return Number.isFinite(uploaded) ? uploaded : 0;
}

export async function loadBlobManifest(options?: { bypassCache?: boolean }): Promise<BlobCatalogManifest> {
  if (!isBlobStorageEnabled()) {
    return { ...EMPTY_BLOB_MANIFEST };
  }

  const fingerprint = getTokenFingerprint();
  const cached = globalForBlobCache.__ktsBlobManifestCache;
  if (
    !options?.bypassCache &&
    cached &&
    cached.tokenFingerprint === fingerprint &&
    Date.now() - cached.fetchedAt < BLOB_CACHE_TTL_MS
  ) {
    return cached.manifest;
  }

  try {
    let manifestUrl: string | null = null;

    const listed = await list({ prefix: BLOB_MANIFEST_PREFIX, limit: 100 });
    const candidates = listed.blobs.filter((b) => isManifestPathname(b.pathname));
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const aVer = BLOB_MANIFEST_VERSIONED_RE.test(a.pathname) ? 1 : 0;
        const bVer = BLOB_MANIFEST_VERSIONED_RE.test(b.pathname) ? 1 : 0;
        if (aVer !== bVer) return bVer - aVer;
        const diff = getManifestSortTimestamp(b) - getManifestSortTimestamp(a);
        if (diff !== 0) return diff;
        return b.pathname.localeCompare(a.pathname);
      });
      manifestUrl = candidates[0]?.url ?? null;
    }

    if (!manifestUrl) {
      manifestUrl = getBlobManifestDirectUrl();
    }

    if (!manifestUrl) {
      const empty = { ...EMPTY_BLOB_MANIFEST };
      globalForBlobCache.__ktsBlobManifestCache = {
        manifest: empty,
        fetchedAt: Date.now(),
        tokenFingerprint: fingerprint,
      };
      return empty;
    }

    const res = await fetch(`${manifestUrl}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      },
    });

    if (res.status === 404) {
      const empty = { ...EMPTY_BLOB_MANIFEST };
      globalForBlobCache.__ktsBlobManifestCache = {
        manifest: empty,
        fetchedAt: Date.now(),
        tokenFingerprint: fingerprint,
      };
      return empty;
    }

    if (!res.ok) {
      return cached?.manifest ?? { ...EMPTY_BLOB_MANIFEST };
    }

    const json = await res.json();
    const manifest = normalizeManifest(json);
    globalForBlobCache.__ktsBlobManifestCache = {
      manifest,
      fetchedAt: Date.now(),
      tokenFingerprint: fingerprint,
    };
    return manifest;
  } catch {
    return cached?.manifest ?? { ...EMPTY_BLOB_MANIFEST };
  }
}

export async function saveBlobManifest(manifest: BlobCatalogManifest): Promise<BlobCatalogManifest> {
  const next: BlobCatalogManifest = {
    ...manifest,
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  const versionedPathname = `${BLOB_MANIFEST_VERSIONED_PREFIX}${Date.now()}-${crypto
    .randomBytes(4)
    .toString('hex')}.json`;

  await put(versionedPathname, JSON.stringify(next, null, 2) + '\n', {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });

  globalForBlobCache.__ktsBlobManifestCache = {
    manifest: next,
    fetchedAt: Date.now(),
    tokenFingerprint: getTokenFingerprint(),
  };

  // Best-effort cleanup of superseded manifest blobs so only the latest remains
  try {
    const listed = await list({ prefix: BLOB_MANIFEST_PREFIX, limit: 100 });
    const staleUrls = listed.blobs
      .filter((b) => isManifestPathname(b.pathname) && b.pathname !== versionedPathname)
      .map((b) => b.url);
    if (staleUrls.length > 0) {
      await del(staleUrls);
    }
  } catch {
    // Non-fatal cleanup error; newest versioned manifest is already active
  }

  return next;
}

export function mergeBlobManifestIntoCatalog(
  localCatalog: PortfolioCatalogData,
  manifest: BlobCatalogManifest,
): PortfolioCatalogData {
  // 1. Showreel
  const showreelMedia: MediaItem | null = manifest.showreel
    ? {
        id: 900_000,
        publicPath: manifest.showreel.url,
        filename: manifest.showreel.filename,
        mediaKind: 'video',
        section: 'showreel',
        altText: manifest.showreel.alt || 'Showreel',
        caption: manifest.showreel.caption,
        posterPath: localCatalog.site.showreelPosterPath,
        sortOrder: 0,
      }
    : localCatalog.site.showreelMedia;

  // 2. Shoots (merge Blob videos into matching slugs, prepend new Blob shoots)
  const localBySlug = new Map(localCatalog.shoots.map((s) => [s.slug, s]));
  const blobOnlyShoots: ShootItem[] = [];
  const mergedLocalShoots: ShootItem[] = localCatalog.shoots.map((s) => ({ ...s, videos: [...s.videos] }));
  const mergedBySlug = new Map(mergedLocalShoots.map((s) => [s.slug, s]));

  const sortedBlobShoots = [...manifest.shoots].sort((a, b) => a.displayOrder - b.displayOrder);
  let nextShootId = 910_000;
  let nextMediaId = 920_000;

  for (const bShoot of sortedBlobShoots) {
    const existingLocal = mergedBySlug.get(bShoot.slug);
    const blobVideos: MediaItem[] = bShoot.videos.map((v, idx) => ({
      id: nextMediaId++,
      publicPath: v.url,
      filename: v.filename,
      mediaKind: 'video',
      section: 'shoot_video',
      altText: v.alt || bShoot.title,
      caption: v.caption,
      posterPath: bShoot.coverUrl,
      sortOrder: idx,
    }));

    if (existingLocal && localBySlug.has(bShoot.slug)) {
      if (!bShoot.published) {
        existingLocal.videos = [];
        continue;
      }
      existingLocal.title = bShoot.title || existingLocal.title;
      existingLocal.category = bShoot.category || existingLocal.category;
      existingLocal.year = bShoot.year || existingLocal.year;
      existingLocal.role = bShoot.role || existingLocal.role;
      existingLocal.description = bShoot.description || existingLocal.description;
      if (bShoot.coverUrl) {
        existingLocal.coverPath = bShoot.coverUrl;
      }
      const seenUrls = new Set(existingLocal.videos.map((v) => v.publicPath));
      for (const bv of blobVideos) {
        if (!seenUrls.has(bv.publicPath)) {
          existingLocal.videos.push(bv);
          seenUrls.add(bv.publicPath);
        }
      }
    } else if (bShoot.published && blobVideos.length > 0) {
      blobOnlyShoots.push({
        id: nextShootId++,
        slug: bShoot.slug,
        title: bShoot.title,
        category: bShoot.category,
        year: bShoot.year,
        role: bShoot.role,
        description: bShoot.description,
        coverPath: bShoot.coverUrl,
        sortOrder: bShoot.displayOrder,
        photos: [],
        videos: blobVideos,
      });
    }
  }

  const shoots = [...blobOnlyShoots, ...mergedLocalShoots].filter(
    (s) => s.videos.length > 0 || s.photos.length > 0,
  );

  // 3. Photography (prepend Blob photos so newest appear first)
  let nextPhotoId = 950_000;
  const blobPhotos: MediaItem[] = manifest.photography.map((p, idx) => ({
    id: nextPhotoId++,
    publicPath: p.url,
    filename: p.filename,
    mediaKind: 'image',
    section: 'photography',
    altText: p.title,
    caption: p.caption || formatPhotographyCaption(p.series, p.description),
    posterPath: null,
    sortOrder: -1000 + idx,
  }));

  const existingPhotoUrls = new Set(blobPhotos.map((p) => p.publicPath));
  const photography = [
    ...blobPhotos,
    ...localCatalog.photography.filter((p) => !existingPhotoUrls.has(p.publicPath)),
  ];

  return {
    site: {
      ...localCatalog.site,
      showreelMedia,
    },
    shoots,
    photography,
  };
}

export function mergeBlobShootsInventory(
  localInventory: AdminShootsInventory,
  manifest: BlobCatalogManifest,
): AdminShootsInventory {
  const showreel: AdminShowreelRecord | null = manifest.showreel
    ? {
        filename: manifest.showreel.filename,
        publicPath: manifest.showreel.url,
        caption: manifest.showreel.caption,
        alt: manifest.showreel.alt,
        sizeBytes: manifest.showreel.sizeBytes,
      }
    : localInventory.showreel;

  const localMap = new Map(localInventory.shoots.map((s) => [s.slug, s]));
  const blobOnly: AdminShootRecord[] = [];
  const mergedLocal: AdminShootRecord[] = localInventory.shoots.map((s) => ({
    ...s,
    videos: [...s.videos],
  }));
  const mergedMap = new Map(mergedLocal.map((s) => [s.slug, s]));

  const sortedBlobShoots = [...manifest.shoots].sort((a, b) => a.displayOrder - b.displayOrder);
  for (const bShoot of sortedBlobShoots) {
    const blobVideos: AdminVideoRecord[] = bShoot.videos.map((v) => ({
      filename: v.filename,
      publicPath: v.url,
      caption: v.caption,
      alt: v.alt,
      sizeBytes: v.sizeBytes,
    }));
    const existing = mergedMap.get(bShoot.slug);
    if (existing && localMap.has(bShoot.slug)) {
      existing.title = bShoot.title || existing.title;
      existing.category = bShoot.category || existing.category;
      existing.year = bShoot.year || existing.year;
      existing.role = bShoot.role || existing.role;
      existing.description = bShoot.description || existing.description;
      existing.published = bShoot.published;
      if (bShoot.coverUrl) {
        existing.coverPath = bShoot.coverUrl;
      }
      const seenUrls = new Set(existing.videos.map((v) => v.publicPath));
      for (const bv of blobVideos) {
        if (!seenUrls.has(bv.publicPath)) {
          existing.videos.push(bv);
          seenUrls.add(bv.publicPath);
        }
      }
    } else {
      blobOnly.push({
        slug: bShoot.slug,
        title: bShoot.title,
        category: bShoot.category,
        year: bShoot.year,
        role: bShoot.role,
        description: bShoot.description,
        published: bShoot.published,
        coverPath: bShoot.coverUrl,
        videos: blobVideos,
      });
    }
  }

  return {
    showreel,
    shoots: [...blobOnly, ...mergedLocal],
  };
}

export function mergeBlobPhotographyInventory(
  localPhotos: AdminPhotographyRecord[],
  manifest: BlobCatalogManifest,
): AdminPhotographyRecord[] {
  const blobRecords: AdminPhotographyRecord[] = manifest.photography.map((p) => {
    const caption = p.caption || formatPhotographyCaption(p.series, p.description);
    const parsed = parsePhotographyProject({
      id: 0,
      publicPath: p.url,
      filename: p.filename,
      mediaKind: 'image',
      section: 'photography',
      altText: p.title,
      caption,
      posterPath: null,
      sortOrder: 0,
    });
    const split = splitPhotographyCaption(caption);
    return {
      filename: p.filename,
      publicPath: p.url,
      title: p.title,
      series: p.series || split.series,
      description: p.description || split.description,
      filterKey: parsed.filterKey,
      caption,
      sizeBytes: p.sizeBytes,
    };
  });

  const seenUrls = new Set(blobRecords.map((p) => p.publicPath));
  return [...blobRecords, ...localPhotos.filter((p) => !seenUrls.has(p.publicPath))];
}

export interface CommitBlobUploadInput {
  targetType: 'shoot' | 'showreel' | 'photography' | 'cover';
  url: string;
  pathname: string;
  filename: string;
  sizeBytes?: number;
  shootMode?: 'create' | 'append';
  shootSlug?: string;
  title?: string;
  category?: string;
  year?: string;
  role?: string;
  description?: string;
  caption?: string;
  altText?: string;
  existingSlugs?: string[];
}

export async function commitBlobUpload(
  input: CommitBlobUploadInput,
): Promise<
  | { ok: true; targetType: CommitBlobUploadInput['targetType']; slug: string | null; filename: string; url: string }
  | { ok: false; status: 400 | 409 | 500; error: string }
> {
  if (!isBlobStorageEnabled()) {
    return { ok: false, status: 409, error: 'Vercel Blob storage is not configured on this server.' };
  }
  if (!isValidBlobUrl(input.url)) {
    return { ok: false, status: 400, error: 'Invalid Blob storage URL.' };
  }
  if (!isValidBlobMediaPathname(input.pathname)) {
    return { ok: false, status: 400, error: 'Invalid Blob media pathname.' };
  }

  const manifest = await loadBlobManifest({ bypassCache: true });
  const now = new Date().toISOString();
  const safeFilename = cleanText(path.posix.basename(input.filename || input.pathname), 200) || 'media';
  const sizeBytes = Number.isFinite(input.sizeBytes) && (input.sizeBytes ?? 0) > 0
    ? Number(input.sizeBytes)
    : 0;
  const caption = cleanText(input.caption, 400);
  const altText = cleanText(input.altText, 200);

  if (input.targetType === 'photography') {
    const title = cleanText(input.title, 140) || altText || safeFilename;
    const series = cleanText(input.category, 60) || 'On Set';
    const description = cleanText(input.description, 320) || caption;
    const formattedCaption = formatPhotographyCaption(series, description);

    if (!manifest.photography.some((p) => p.url === input.url)) {
      manifest.photography = [
        {
          id: crypto.randomUUID(),
          filename: safeFilename,
          url: input.url,
          pathname: input.pathname,
          title,
          series,
          description,
          caption: formattedCaption,
          sizeBytes,
          uploadedAt: now,
        },
        ...manifest.photography,
      ];
      await saveBlobManifest(manifest);
    }

    return {
      ok: true,
      targetType: 'photography',
      slug: null,
      filename: safeFilename,
      url: input.url,
    };
  }

  if (input.targetType === 'showreel') {
    const previousUrl = manifest.showreel?.url;
    manifest.showreel = {
      filename: safeFilename,
      url: input.url,
      pathname: input.pathname,
      caption,
      alt: altText || 'Showreel',
      sizeBytes,
      uploadedAt: now,
    };
    await saveBlobManifest(manifest);
    if (previousUrl && previousUrl !== input.url) {
      await del(previousUrl).catch(() => undefined);
    }
    return {
      ok: true,
      targetType: 'showreel',
      slug: null,
      filename: safeFilename,
      url: input.url,
    };
  }

  if (input.targetType === 'cover') {
    const slug = (input.shootSlug ?? '').trim();
    if (!isValidSlug(slug)) {
      return { ok: false, status: 400, error: 'Valid shoot slug is required for cover poster.' };
    }
    let target = manifest.shoots.find((s) => s.slug === slug);
    if (!target) {
      target = {
        slug,
        title: cleanText(input.title, 140) || slug,
        category: cleanText(input.category, 80) || 'Cinematography',
        year: cleanText(input.year, 16) || String(new Date().getFullYear()),
        role: cleanText(input.role, 140) || 'Cinematographer & Editor',
        description: cleanText(input.description, 1200),
        coverUrl: input.url,
        coverPathname: input.pathname,
        displayOrder: 0,
        published: true,
        videos: [],
        createdAt: now,
      };
      manifest.shoots.push(target);
    } else {
      const prevCover = target.coverUrl;
      target.coverUrl = input.url;
      target.coverPathname = input.pathname;
      if (prevCover && prevCover !== input.url) {
        await del(prevCover).catch(() => undefined);
      }
    }
    await saveBlobManifest(manifest);
    return {
      ok: true,
      targetType: 'cover',
      slug,
      filename: safeFilename,
      url: input.url,
    };
  }

  // Shoot video
  const shootMode = input.shootMode === 'append' ? 'append' : 'create';
  let resolvedSlug = '';

  if (shootMode === 'append') {
    const requestedSlug = (input.shootSlug ?? '').trim();
    if (!isValidSlug(requestedSlug)) {
      return { ok: false, status: 400, error: 'Valid shoot project slug is required.' };
    }
    resolvedSlug = requestedSlug;
    let existing = manifest.shoots.find((s) => s.slug === resolvedSlug);
    if (!existing) {
      existing = {
        slug: resolvedSlug,
        title: cleanText(input.title, 140) || resolvedSlug,
        category: cleanText(input.category, 80) || 'Cinematography',
        year: cleanText(input.year, 16) || String(new Date().getFullYear()),
        role: cleanText(input.role, 140) || 'Cinematographer & Editor',
        description: cleanText(input.description, 1200),
        coverUrl: null,
        coverPathname: null,
        displayOrder: 0,
        published: true,
        videos: [],
        createdAt: now,
      };
      manifest.shoots.push(existing);
    }
    if (!existing.videos.some((v) => v.url === input.url)) {
      existing.videos.push({
        id: crypto.randomUUID(),
        filename: safeFilename,
        url: input.url,
        pathname: input.pathname,
        caption,
        alt: altText || existing.title,
        sizeBytes,
        uploadedAt: now,
      });
    }
  } else {
    const title = cleanText(input.title, 140);
    if (!title) {
      return { ok: false, status: 400, error: 'Shoot title is required.' };
    }
    const requestedSlug = cleanText(input.shootSlug, 100);
    let baseSlug = requestedSlug ? slugifyShootTitle(requestedSlug) : slugifyShootTitle(title);
    if (baseSlug === 'example-shoot' || baseSlug === 'example') {
      baseSlug = `${baseSlug}-project`;
    }
    const usedSlugs = new Set([
      ...manifest.shoots.map((s) => s.slug),
      ...(input.existingSlugs ?? []),
    ]);
    resolvedSlug = baseSlug;
    let suffix = 2;
    if (requestedSlug && isValidSlug(requestedSlug) && manifest.shoots.some((s) => s.slug === requestedSlug)) {
      resolvedSlug = requestedSlug;
    } else {
      while (usedSlugs.has(resolvedSlug)) {
        resolvedSlug = `${baseSlug.slice(0, 88)}-${suffix}`;
        suffix++;
      }
    }

    const nextOrder =
      manifest.shoots.length > 0
        ? Math.min(...manifest.shoots.map((s) => s.displayOrder)) - 1
        : -1;

    const existing = manifest.shoots.find((s) => s.slug === resolvedSlug);
    if (existing) {
      if (!existing.videos.some((v) => v.url === input.url)) {
        existing.videos.push({
          id: crypto.randomUUID(),
          filename: safeFilename,
          url: input.url,
          pathname: input.pathname,
          caption,
          alt: altText || existing.title,
          sizeBytes,
          uploadedAt: now,
        });
      }
    } else {
      manifest.shoots.unshift({
        slug: resolvedSlug,
        title,
        category: cleanText(input.category, 80) || 'Cinematography',
        year: cleanText(input.year, 16) || String(new Date().getFullYear()),
        role: cleanText(input.role, 140) || 'Cinematographer & Editor',
        description: cleanText(input.description, 1200),
        coverUrl: null,
        coverPathname: null,
        displayOrder: nextOrder,
        published: true,
        videos: [
          {
            id: crypto.randomUUID(),
            filename: safeFilename,
            url: input.url,
            pathname: input.pathname,
            caption,
            alt: altText || title,
            sizeBytes,
            uploadedAt: now,
          },
        ],
        createdAt: now,
      });
    }
  }

  await saveBlobManifest(manifest);
  return {
    ok: true,
    targetType: 'shoot',
    slug: resolvedSlug,
    filename: safeFilename,
    url: input.url,
  };
}

export async function updateBlobShoot(
  slug: string,
  patch: {
    title?: unknown;
    category?: unknown;
    year?: unknown;
    role?: unknown;
    description?: unknown;
    published?: unknown;
  },
): Promise<{
  ok: true;
  updated: boolean;
  shoot?: Pick<
    BlobShootEntry,
    'slug' | 'title' | 'category' | 'year' | 'role' | 'description' | 'published'
  >;
}> {
  if (!isBlobStorageEnabled()) return { ok: true, updated: false };
  const manifest = await loadBlobManifest({ bypassCache: true });
  const target = manifest.shoots.find((s) => s.slug === slug);
  if (!target) return { ok: true, updated: false };

  if (typeof patch.title === 'string' && patch.title.trim()) {
    target.title = cleanText(patch.title, 140);
  }
  if (typeof patch.category === 'string') {
    target.category = cleanText(patch.category, 80) || target.category;
  }
  if (typeof patch.year === 'string') {
    target.year = cleanText(patch.year, 16) || target.year;
  }
  if (typeof patch.role === 'string') {
    target.role = cleanText(patch.role, 140) || target.role;
  }
  if (typeof patch.description === 'string') {
    target.description = cleanText(patch.description, 1200);
  }
  if (typeof patch.published === 'boolean') {
    target.published = patch.published;
  }

  await saveBlobManifest(manifest);
  return {
    ok: true,
    updated: true,
    shoot: {
      slug: target.slug,
      title: target.title,
      category: target.category,
      year: target.year,
      role: target.role,
      description: target.description,
      published: target.published,
    },
  };
}

export async function deleteBlobShootOrVideo(
  slug: string,
  videoFilename?: string | null,
): Promise<{ ok: true; handled: boolean }> {
  if (!isBlobStorageEnabled()) return { ok: true, handled: false };
  const manifest = await loadBlobManifest({ bypassCache: true });
  const idx = manifest.shoots.findIndex((s) => s.slug === slug);
  if (idx === -1) return { ok: true, handled: false };

  const shoot = manifest.shoots[idx];
  const urlsToDelete: string[] = [];

  if (videoFilename) {
    const vIdx = shoot.videos.findIndex(
      (v) => v.filename === videoFilename || v.url === videoFilename,
    );
    if (vIdx === -1) return { ok: true, handled: false };
    const [removed] = shoot.videos.splice(vIdx, 1);
    urlsToDelete.push(removed.url);
    if (shoot.videos.length === 0) {
      if (shoot.coverUrl) urlsToDelete.push(shoot.coverUrl);
      manifest.shoots.splice(idx, 1);
    }
  } else {
    for (const v of shoot.videos) urlsToDelete.push(v.url);
    if (shoot.coverUrl) urlsToDelete.push(shoot.coverUrl);
    manifest.shoots.splice(idx, 1);
  }

  await saveBlobManifest(manifest);
  if (urlsToDelete.length > 0) {
    await del(urlsToDelete).catch(() => undefined);
  }
  return { ok: true, handled: true };
}

export async function deleteBlobShowreel(): Promise<{ ok: true; handled: boolean }> {
  if (!isBlobStorageEnabled()) return { ok: true, handled: false };
  const manifest = await loadBlobManifest({ bypassCache: true });
  if (!manifest.showreel) return { ok: true, handled: false };
  const url = manifest.showreel.url;
  manifest.showreel = null;
  await saveBlobManifest(manifest);
  await del(url).catch(() => undefined);
  return { ok: true, handled: true };
}

export async function updateBlobPhotography(
  filenameOrUrl: string,
  patch: { title?: unknown; series?: unknown; description?: unknown },
): Promise<{ ok: true; handled: boolean; photo?: AdminPhotographyRecord }> {
  if (!isBlobStorageEnabled()) return { ok: true, handled: false };
  const manifest = await loadBlobManifest({ bypassCache: true });
  const target = manifest.photography.find(
    (p) => p.filename === filenameOrUrl || p.url === filenameOrUrl,
  );
  if (!target) return { ok: true, handled: false };

  if (typeof patch.title === 'string' && patch.title.trim()) {
    target.title = cleanText(patch.title, 140);
  }
  if (typeof patch.series === 'string' && patch.series.trim()) {
    target.series = cleanText(patch.series, 60);
  }
  if (typeof patch.description === 'string') {
    target.description = cleanText(patch.description, 320);
  }
  target.caption = formatPhotographyCaption(target.series, target.description);

  await saveBlobManifest(manifest);

  const parsed = parsePhotographyProject({
    id: 0,
    publicPath: target.url,
    filename: target.filename,
    mediaKind: 'image',
    section: 'photography',
    altText: target.title,
    caption: target.caption,
    posterPath: null,
    sortOrder: 0,
  });

  return {
    ok: true,
    handled: true,
    photo: {
      filename: target.filename,
      publicPath: target.url,
      title: target.title,
      series: target.series,
      description: target.description,
      filterKey: parsed.filterKey,
      caption: target.caption,
      sizeBytes: target.sizeBytes,
    },
  };
}

export async function deleteBlobPhotography(
  filenameOrUrl: string,
): Promise<{ ok: true; handled: boolean }> {
  if (!isBlobStorageEnabled()) return { ok: true, handled: false };
  const manifest = await loadBlobManifest({ bypassCache: true });
  const idx = manifest.photography.findIndex(
    (p) => p.filename === filenameOrUrl || p.url === filenameOrUrl,
  );
  if (idx === -1) return { ok: true, handled: false };
  const [removed] = manifest.photography.splice(idx, 1);
  await saveBlobManifest(manifest);
  await del(removed.url).catch(() => undefined);
  return { ok: true, handled: true };
}
