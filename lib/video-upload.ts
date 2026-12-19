import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  EXAMPLE_SHOOT_SLUG,
  IMAGE_EXTENSIONS,
  VIDEO_EXTENSIONS,
  VIDEO_FORMAT_SUMMARY,
} from './media/constants';
import { isValidSlug, resolveInsideRoot } from './media/paths';
import { loadShootConfigs, loadSiteConfig } from './media/config';
import { formatPhotographyCaption } from './photography-projects';

export const DEFAULT_UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MiB per HTTP request
export const MAX_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB max per chunk

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type UploadTargetType = 'shoot' | 'showreel' | 'photography';

export interface ShootMetadataPayload {
  mode: 'create' | 'append';
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  published: boolean;
}

export interface PhotoMetadataPayload {
  title: string;
  series: string;
  description: string;
}

export interface VideoUploadMeta {
  uploadId: string;
  targetType: UploadTargetType;
  slug: string;
  originalFilename: string;
  safeFilename: string;
  ext: string;
  totalBytes: number;
  chunkSize: number;
  totalChunks: number;
  nextChunkIndex: number;
  bytesWritten: number;
  caption: string;
  altText: string;
  shootMetadata: ShootMetadataPayload | null;
  photoMetadata?: PhotoMetadataPayload | null;
  createdAt: string;
}

export interface UploadRootsOptions {
  dataDir?: string;
  mediaRoot?: string;
  contentRoot?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mp5': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.divx': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.asf': 'video/x-ms-asf',
  '.flv': 'video/x-flv',
  '.f4v': 'video/mp4',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.vob': 'video/mpeg',
  '.3gp': 'video/3gpp',
  '.3g2': 'video/3gpp2',
  '.ts': 'video/mp2t',
  '.mts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  '.ogv': 'video/ogg',
  '.rmvb': 'application/vnd.rn-realmedia-vbr',
  '.mxf': 'application/mxf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

export function getMimeTypeForExt(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? 'application/octet-stream';
}

function isDirectoryWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o755 });
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveWritableDataDir(explicitDataDir?: string): string {
  if (explicitDataDir) {
    return path.resolve(explicitDataDir);
  }
  const primary = path.resolve(path.join(process.cwd(), '.data'));
  if (isDirectoryWritable(primary)) {
    return primary;
  }
  return path.resolve(path.join(os.tmpdir(), 'kts-portfolio-data'));
}

function isTargetWritable(dirPath: string): boolean {
  try {
    let probe = path.resolve(dirPath);
    while (!fs.existsSync(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) return false;
      probe = parent;
    }
    if (!fs.statSync(probe).isDirectory()) {
      return false;
    }
    fs.accessSync(probe, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function getRoots(options?: UploadRootsOptions) {
  const dataDir = resolveWritableDataDir(options?.dataDir);
  const uploadsDir = path.resolve(dataDir, 'uploads');
  if (!uploadsDir.startsWith(dataDir + path.sep)) {
    throw new Error('Unsafe uploads root.');
  }
  const mediaRoot = path.resolve(options?.mediaRoot ?? path.join(process.cwd(), 'public', 'media'));
  const contentRoot = path.resolve(options?.contentRoot ?? path.join(process.cwd(), 'content'));
  return { dataDir, uploadsDir, mediaRoot, contentRoot };
}

function mapFilesystemErrorMessage(error: unknown, phase: string): string {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'EACCES' || code === 'EROFS' || code === 'EPERM') {
    return `Unable to ${phase}: server media storage is read-only (${code}). This host does not allow saving files directly to disk.`;
  }
  if (code === 'ENOSPC') {
    return `Unable to ${phase}: not enough server disk space left to save this file.`;
  }
  if (code === 'ENOENT') {
    return `Unable to ${phase}: upload staging file went missing before completion. Please try uploading again.`;
  }
  if (code === 'EMFILE' || code === 'ENFILE') {
    return `Unable to ${phase}: server is busy (too many open files). Please retry in a moment.`;
  }
  return `Unable to ${phase} (${code || 'storage error'}). Please try uploading again.`;
}

export function isValidUploadId(uploadId: string): boolean {
  return UUID_V4_PATTERN.test(uploadId);
}

export function slugifyShootTitle(input: string): string {
  const normalized = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return normalized || 'shoot-video';
}

export function sanitizeMediaFilename(rawFilename: string, fallbackExt = '.mp4'): {
  filename: string;
  ext: string;
} {
  const baseName = path.basename(rawFilename.replace(/\\/g, '/'));
  const rawExt = path.extname(baseName).toLowerCase();
  const ext = VIDEO_EXTENSIONS.has(rawExt) || IMAGE_EXTENSIONS.has(rawExt) ? rawExt : fallbackExt;
  const stem = path
    .basename(baseName, path.extname(baseName))
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  const safeStem = stem || `video-${Date.now()}`;
  return { filename: `${safeStem}${ext}`, ext };
}

function hasIsoBmffHeader(head: Buffer): boolean {
  if (head.length < 8) return false;
  const atom = head.subarray(4, 8).toString('ascii');
  return (
    atom === 'ftyp' ||
    atom === 'moov' ||
    atom === 'mdat' ||
    atom === 'wide' ||
    atom === 'free' ||
    atom === 'pnot' ||
    atom === 'uuid' ||
    atom === 'skip'
  );
}

function hasMatroskaHeader(head: Buffer): boolean {
  return (
    head.length >= 4 &&
    head[0] === 0x1a &&
    head[1] === 0x45 &&
    head[2] === 0xdf &&
    head[3] === 0xa3
  );
}

function hasAviHeader(head: Buffer): boolean {
  return (
    head.length >= 12 &&
    head.subarray(0, 4).toString('ascii') === 'RIFF' &&
    head.subarray(8, 12).toString('ascii') === 'AVI '
  );
}

function hasAsfHeader(head: Buffer): boolean {
  return (
    head.length >= 8 &&
    head[0] === 0x30 &&
    head[1] === 0x26 &&
    head[2] === 0xb2 &&
    head[3] === 0x75 &&
    head[4] === 0x8e &&
    head[5] === 0x66 &&
    head[6] === 0xcf &&
    head[7] === 0x11
  );
}

function hasMpegPsHeader(head: Buffer): boolean {
  return (
    head.length >= 4 &&
    head[0] === 0x00 &&
    head[1] === 0x00 &&
    head[2] === 0x01 &&
    (head[3] === 0xba || head[3] === 0xb3 || head[3] === 0xe0 || head[3] === 0xbb)
  );
}

function hasMpegTsHeader(head: Buffer): boolean {
  return head.length >= 5 && (head[0] === 0x47 || head[4] === 0x47);
}

function hasFlvHeader(head: Buffer): boolean {
  return head.length >= 4 && head.subarray(0, 3).toString('ascii') === 'FLV';
}

function hasOggHeader(head: Buffer): boolean {
  return head.length >= 4 && head.subarray(0, 4).toString('ascii') === 'OggS';
}

function hasRealMediaHeader(head: Buffer): boolean {
  return head.length >= 4 && head.subarray(0, 4).toString('ascii') === '.RMF';
}

function hasMxfHeader(head: Buffer): boolean {
  return (
    head.length >= 4 &&
    head[0] === 0x06 &&
    head[1] === 0x0e &&
    head[2] === 0x2b &&
    head[3] === 0x34
  );
}

function isKnownBlockedExecutableOrText(head: Buffer): boolean {
  if (head.length < 2) return false;
  const asciiPrefix = head.subarray(0, Math.min(16, head.length)).toString('ascii').trimStart().toLowerCase();
  if (
    asciiPrefix.startsWith('<html') ||
    asciiPrefix.startsWith('<!doctype') ||
    asciiPrefix.startsWith('<script') ||
    asciiPrefix.startsWith('<?php') ||
    asciiPrefix.startsWith('<svg') ||
    asciiPrefix.startsWith('<?xml') ||
    asciiPrefix.startsWith('#!')
  ) {
    return true;
  }
  // Windows PE ("MZ") or Linux ELF
  if (head[0] === 0x4d && head[1] === 0x5a) return true;
  if (head.length >= 4 && head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
    return true;
  }
  return false;
}

export function hasValidVideoSignature(ext: string, head: Buffer): boolean {
  if (head.length < 4 || isKnownBlockedExecutableOrText(head)) return false;
  const lower = ext.toLowerCase();

  if (
    lower === '.mp4' ||
    lower === '.mov' ||
    lower === '.m4v' ||
    lower === '.3gp' ||
    lower === '.3g2' ||
    lower === '.f4v'
  ) {
    return hasIsoBmffHeader(head);
  }

  if (lower === '.webm' || lower === '.mkv') {
    return hasMatroskaHeader(head);
  }

  if (lower === '.avi' || lower === '.divx') {
    return hasAviHeader(head);
  }

  if (lower === '.wmv' || lower === '.asf') {
    return hasAsfHeader(head);
  }

  if (lower === '.mpeg' || lower === '.mpg' || lower === '.vob') {
    return hasMpegPsHeader(head) || hasMpegTsHeader(head);
  }

  if (lower === '.ts' || lower === '.mts' || lower === '.m2ts') {
    return hasMpegTsHeader(head);
  }

  if (lower === '.flv') {
    return hasFlvHeader(head);
  }

  if (lower === '.ogv') {
    return hasOggHeader(head);
  }

  if (lower === '.rmvb') {
    return hasRealMediaHeader(head);
  }

  if (lower === '.mxf') {
    return hasMxfHeader(head);
  }

  // .mp5 is commonly a renamed MP4/MKV/AVI/MPEG container from mobile or CCTV exports
  if (lower === '.mp5') {
    return (
      hasIsoBmffHeader(head) ||
      hasMatroskaHeader(head) ||
      hasAviHeader(head) ||
      hasAsfHeader(head) ||
      hasMpegPsHeader(head) ||
      hasMpegTsHeader(head) ||
      hasFlvHeader(head) ||
      hasOggHeader(head) ||
      hasRealMediaHeader(head) ||
      hasMxfHeader(head)
    );
  }

  return false;
}

export function hasValidImageSignature(ext: string, head: Buffer): boolean {
  const lower = ext.toLowerCase();
  if (lower === '.jpg' || lower === '.jpeg') {
    return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  if (lower === '.png') {
    return (
      head.length >= 4 &&
      head[0] === 0x89 &&
      head[1] === 0x50 &&
      head[2] === 0x4e &&
      head[3] === 0x47
    );
  }
  if (lower === '.webp') {
    return (
      head.length >= 12 &&
      head.subarray(0, 4).toString('ascii') === 'RIFF' &&
      head.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (lower === '.avif') {
    return head.length >= 12 && head.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

function getUploadSessionDir(uploadsDir: string, uploadId: string): string {
  if (!isValidUploadId(uploadId)) {
    throw new Error('Invalid upload session ID.');
  }
  return resolveInsideRoot(uploadsDir, uploadId);
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function makeUniqueDestinationFilename(targetDir: string, preferredFilename: string): string {
  const ext = path.extname(preferredFilename);
  const stem = path.basename(preferredFilename, ext);
  let candidate = preferredFilename;
  let counter = 1;
  while (fs.existsSync(path.join(targetDir, candidate))) {
    candidate = `${stem}-${counter}${ext}`;
    counter++;
  }
  return candidate;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

export interface InitUploadRequestPayload {
  targetType?: unknown;
  shootMode?: unknown;
  shootSlug?: unknown;
  title?: unknown;
  category?: unknown;
  year?: unknown;
  role?: unknown;
  description?: unknown;
  published?: unknown;
  caption?: unknown;
  altText?: unknown;
  filename?: unknown;
  totalBytes?: unknown;
  chunkSize?: unknown;
}

export function initVideoUploadSession(
  input: InitUploadRequestPayload,
  options?: UploadRootsOptions,
): { ok: true; meta: VideoUploadMeta } | { ok: false; status: 400 | 409 | 503; error: string } {
  const { uploadsDir, mediaRoot, contentRoot } = getRoots(options);

  const targetType: UploadTargetType | null =
    input.targetType === 'shoot'
      ? 'shoot'
      : input.targetType === 'showreel'
        ? 'showreel'
        : input.targetType === 'photography'
          ? 'photography'
          : null;

  if (!targetType) {
    return {
      ok: false,
      status: 400,
      error: 'Upload target must be "shoot", "showreel", or "photography".',
    };
  }

  // Fast-fail before sending chunks if the destination folder is read-only
  const requiredMediaDir =
    targetType === 'photography'
      ? path.join(mediaRoot, 'photography')
      : targetType === 'showreel'
        ? path.join(mediaRoot, 'showreel')
        : path.join(mediaRoot, 'shoot');
  const requiredContentDir =
    targetType === 'shoot' ? path.join(contentRoot, 'shoots') : contentRoot;

  if (!isTargetWritable(requiredMediaDir) || !isTargetWritable(requiredContentDir)) {
    return {
      ok: false,
      status: 503,
      error:
        'Server media storage is read-only on this hosting environment, so new files cannot be saved here right now.',
    };
  }

  const rawFilename = cleanText(input.filename, 240);
  if (!rawFilename) {
    return {
      ok: false,
      status: 400,
      error: targetType === 'photography' ? 'Image filename is required.' : 'Video filename is required.',
    };
  }

  const rawExt = path.extname(rawFilename).toLowerCase();
  if (targetType === 'photography') {
    if (!IMAGE_EXTENSIONS.has(rawExt)) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported image format "${rawExt || '(none)'}". Allowed: .jpg, .jpeg, .png, .webp, .avif.`,
      };
    }
  } else if (!VIDEO_EXTENSIONS.has(rawExt)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported video format "${rawExt || '(none)'}". Allowed: ${VIDEO_FORMAT_SUMMARY}.`,
    };
  }

  const totalBytes = Number(input.totalBytes);
  if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0) {
    return {
      ok: false,
      status: 400,
      error: targetType === 'photography' ? 'Image file cannot be empty.' : 'Video file cannot be empty.',
    };
  }

  const requestedChunkSize =
    input.chunkSize !== undefined ? Number(input.chunkSize) : DEFAULT_UPLOAD_CHUNK_BYTES;
  if (
    !Number.isSafeInteger(requestedChunkSize) ||
    requestedChunkSize < 64 * 1024 ||
    requestedChunkSize > MAX_UPLOAD_CHUNK_BYTES
  ) {
    return {
      ok: false,
      status: 400,
      error: `Invalid chunk size. Must be between 64 KB and ${MAX_UPLOAD_CHUNK_BYTES / (1024 * 1024)} MB.`,
    };
  }

  const { filename: safeFilename, ext } = sanitizeMediaFilename(
    rawFilename,
    targetType === 'photography' ? '.jpg' : rawExt,
  );
  const caption = cleanText(input.caption, 400);
  const altText = cleanText(input.altText, 240);

  let resolvedSlug = '';
  let shootMetadata: ShootMetadataPayload | null = null;
  let photoMetadata: PhotoMetadataPayload | null = null;

  if (targetType === 'photography') {
    const derivedTitle =
      cleanText(input.title, 140) ||
      altText ||
      path
        .basename(safeFilename, path.extname(safeFilename))
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
        .trim() ||
      'Untitled Frame';
    const series = cleanText(input.category, 60) || 'On Set';
    const description = cleanText(input.description, 320) || caption;
    photoMetadata = {
      title: derivedTitle,
      series,
      description,
    };
  }

  if (targetType === 'shoot') {
    const shootMode = input.shootMode === 'append' ? 'append' : 'create';
    const existingShoots = loadShootConfigs(path.join(contentRoot, 'shoots'));

    if (shootMode === 'append') {
      const requestedSlug = cleanText(input.shootSlug, 100);
      if (
        !isValidSlug(requestedSlug) ||
        requestedSlug === EXAMPLE_SHOOT_SLUG ||
        requestedSlug === 'example'
      ) {
        return { ok: false, status: 400, error: 'Valid shoot project slug is required.' };
      }
      const existing = existingShoots.find((s) => s.slug === requestedSlug);
      if (!existing) {
        return { ok: false, status: 400, error: 'Selected shoot project was not found.' };
      }
      resolvedSlug = existing.slug;
      shootMetadata = {
        mode: 'append',
        title: existing.title,
        category: existing.category,
        year: existing.year,
        role: existing.role,
        description: existing.description,
        published: existing.published,
      };
    } else {
      const title = cleanText(input.title, 140);
      if (!title) {
        return { ok: false, status: 400, error: 'Shoot title is required.' };
      }
      const requestedSlug = cleanText(input.shootSlug, 100);
      let baseSlug = requestedSlug ? slugifyShootTitle(requestedSlug) : slugifyShootTitle(title);
      if (baseSlug === EXAMPLE_SHOOT_SLUG || baseSlug === 'example') {
        baseSlug = `${baseSlug}-project`;
      }
      let uniqueSlug = baseSlug;
      let suffix = 2;
      const usedSlugs = new Set(existingShoots.map((s) => s.slug));
      while (usedSlugs.has(uniqueSlug)) {
        uniqueSlug = `${baseSlug.slice(0, 88)}-${suffix}`;
        suffix++;
      }
      if (!isValidSlug(uniqueSlug)) {
        return { ok: false, status: 400, error: 'Unable to derive a valid project slug.' };
      }

      resolvedSlug = uniqueSlug;
      shootMetadata = {
        mode: 'create',
        title,
        category: cleanText(input.category, 80) || 'Cinematography',
        year: cleanText(input.year, 16) || String(new Date().getFullYear()),
        role: cleanText(input.role, 120) || 'Cinematographer & Editor',
        description: cleanText(input.description, 2500),
        published: input.published !== false,
      };
    }
  }

  const totalChunks = Math.ceil(totalBytes / requestedChunkSize);
  const uploadId = crypto.randomUUID();
  const sessionDir = getUploadSessionDir(uploadsDir, uploadId);
  fs.mkdirSync(sessionDir, { recursive: true });

  const meta: VideoUploadMeta = {
    uploadId,
    targetType,
    slug: resolvedSlug,
    originalFilename: rawFilename,
    safeFilename,
    ext,
    totalBytes,
    chunkSize: requestedChunkSize,
    totalChunks,
    nextChunkIndex: 0,
    bytesWritten: 0,
    caption,
    altText,
    shootMetadata,
    photoMetadata,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(sessionDir, 'payload.part'), Buffer.alloc(0));
  writeJsonAtomic(path.join(sessionDir, 'meta.json'), meta);

  return { ok: true, meta };
}

export async function appendVideoUploadChunk(
  uploadId: string,
  chunkIndex: number,
  chunkBytes: Buffer,
  options?: UploadRootsOptions,
): Promise<
  | { ok: true; meta: VideoUploadMeta }
  | { ok: false; status: 400 | 404 | 409 | 413; error: string }
> {
  if (!isValidUploadId(uploadId)) {
    return { ok: false, status: 400, error: 'Invalid upload session ID.' };
  }
  const { uploadsDir } = getRoots(options);
  const sessionDir = getUploadSessionDir(uploadsDir, uploadId);
  const metaPath = path.join(sessionDir, 'meta.json');
  const partPath = path.join(sessionDir, 'payload.part');

  if (!fs.existsSync(metaPath) || !fs.existsSync(partPath)) {
    return { ok: false, status: 404, error: 'Upload session not found or expired.' };
  }

  if (chunkBytes.length === 0) {
    return { ok: false, status: 400, error: 'Upload chunk cannot be empty.' };
  }
  if (chunkBytes.length > MAX_UPLOAD_CHUNK_BYTES) {
    return { ok: false, status: 413, error: 'Upload chunk exceeds maximum chunk size.' };
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as VideoUploadMeta;
  if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= meta.totalChunks) {
    return { ok: false, status: 400, error: 'Invalid chunk index.' };
  }

  if (chunkIndex !== meta.nextChunkIndex) {
    return {
      ok: false,
      status: 409,
      error: `Expected chunk ${meta.nextChunkIndex} but received ${chunkIndex}.`,
    };
  }

  const expectedRemaining = meta.totalBytes - meta.bytesWritten;
  const expectedChunkBytes = Math.min(meta.chunkSize, expectedRemaining);
  if (chunkBytes.length !== expectedChunkBytes) {
    return {
      ok: false,
      status: 400,
      error: `Unexpected chunk byte length (${chunkBytes.length}, expected ${expectedChunkBytes}).`,
    };
  }

  const offset = chunkIndex * meta.chunkSize;
  const handle = await fsp.open(partPath, 'r+');
  try {
    await handle.write(chunkBytes, 0, chunkBytes.length, offset);
  } finally {
    await handle.close();
  }

  const updatedMeta: VideoUploadMeta = {
    ...meta,
    nextChunkIndex: meta.nextChunkIndex + 1,
    bytesWritten: meta.bytesWritten + chunkBytes.length,
  };
  writeJsonAtomic(metaPath, updatedMeta);

  return { ok: true, meta: updatedMeta };
}

async function moveFileAcrossDevices(srcPath: string, destPath: string): Promise<void> {
  try {
    await fsp.rename(srcPath, destPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code !== 'EXDEV' && code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
      throw error;
    }
    await fsp.copyFile(srcPath, destPath);
    const [srcStat, destStat] = await Promise.all([fsp.stat(srcPath), fsp.stat(destPath)]);
    if (srcStat.size !== destStat.size) {
      await fsp.rm(destPath, { force: true }).catch(() => undefined);
      throw new Error('Copied video size mismatch.');
    }
    await fsp.unlink(srcPath);
  }
}

export async function finalizeVideoUpload(
  uploadId: string,
  options?: UploadRootsOptions,
): Promise<
  | {
      ok: true;
      targetType: UploadTargetType;
      slug: string | null;
      filename: string;
      publicPath: string;
      sizeBytes: number;
    }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string }
> {
  if (!isValidUploadId(uploadId)) {
    return { ok: false, status: 400, error: 'Invalid upload session ID.' };
  }

  const { uploadsDir, mediaRoot, contentRoot } = getRoots(options);
  const sessionDir = getUploadSessionDir(uploadsDir, uploadId);
  const metaPath = path.join(sessionDir, 'meta.json');
  const partPath = path.join(sessionDir, 'payload.part');

  if (!fs.existsSync(metaPath) || !fs.existsSync(partPath)) {
    return { ok: false, status: 404, error: 'Upload session not found.' };
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as VideoUploadMeta;

  if (meta.nextChunkIndex !== meta.totalChunks || meta.bytesWritten !== meta.totalBytes) {
    return {
      ok: false,
      status: 409,
      error: `Upload is incomplete (${meta.bytesWritten}/${meta.totalBytes} bytes received).`,
    };
  }

  const stat = await fsp.stat(partPath);
  if (stat.size !== meta.totalBytes) {
    return {
      ok: false,
      status: 409,
      error: `Staged file size mismatch (${stat.size} vs ${meta.totalBytes}).`,
    };
  }

  // Validate container header bytes
  const headerBuf = Buffer.alloc(Math.min(64, stat.size));
  const fh = await fsp.open(partPath, 'r');
  try {
    await fh.read(headerBuf, 0, headerBuf.length, 0);
  } finally {
    await fh.close();
  }

  const isValidSignature =
    meta.targetType === 'photography'
      ? hasValidImageSignature(meta.ext, headerBuf)
      : hasValidVideoSignature(meta.ext, headerBuf);

  if (!isValidSignature) {
    await fsp.rm(sessionDir, { recursive: true, force: true });
    return {
      ok: false,
      status: 400,
      error:
        meta.targetType === 'photography'
          ? 'Uploaded file does not match a valid image signature (.jpg, .png, .webp, .avif).'
          : `Uploaded file does not match a valid video container signature (${VIDEO_FORMAT_SUMMARY}).`,
    };
  }

  if (meta.targetType === 'photography') {
    try {
      const photographyDir = resolveInsideRoot(mediaRoot, 'photography');
      fs.mkdirSync(photographyDir, { recursive: true });
      const finalFilename = makeUniqueDestinationFilename(photographyDir, meta.safeFilename);
      const destPath = resolveInsideRoot(mediaRoot, 'photography', finalFilename);
      await moveFileAcrossDevices(partPath, destPath);

      const siteJsonPath = path.join(contentRoot, 'site.json');
      const existingSite = loadSiteConfig(siteJsonPath);
      const rawSite = fs.existsSync(siteJsonPath)
        ? (JSON.parse(fs.readFileSync(siteJsonPath, 'utf8')) as Record<string, unknown>)
        : ({} as Record<string, unknown>);

      const photoMeta = meta.photoMetadata ?? {
        title: meta.altText || finalFilename,
        series: 'On Set',
        description: meta.caption,
      };
      const formattedCaption = formatPhotographyCaption(photoMeta.series, photoMeta.description);
      const nextPhotography = [
        {
          file: finalFilename,
          alt: photoMeta.title,
          caption: formattedCaption,
        },
        ...existingSite.photography.filter(
          (entry) => path.posix.basename(entry.file) !== finalFilename,
        ),
      ];
      rawSite.photography = nextPhotography;
      writeJsonAtomic(siteJsonPath, rawSite);

      await fsp.rm(sessionDir, { recursive: true, force: true });

      return {
        ok: true,
        targetType: 'photography',
        slug: null,
        filename: finalFilename,
        publicPath: `/media/photography/${encodeURIComponent(finalFilename)}`,
        sizeBytes: stat.size,
      };
    } catch (error) {
      return {
        ok: false,
        status: 500,
        error: mapFilesystemErrorMessage(error, 'finalize uploaded photo'),
      };
    }
  }

  if (meta.targetType === 'showreel') {
    try {
      const showreelDir = resolveInsideRoot(mediaRoot, 'showreel');
      fs.mkdirSync(showreelDir, { recursive: true });
      const finalFilename = makeUniqueDestinationFilename(showreelDir, meta.safeFilename);
      const destPath = resolveInsideRoot(mediaRoot, 'showreel', finalFilename);
      await moveFileAcrossDevices(partPath, destPath);

      const siteJsonPath = path.join(contentRoot, 'site.json');
      const existingSite = loadSiteConfig(siteJsonPath);
      const rawSite = fs.existsSync(siteJsonPath)
        ? (JSON.parse(fs.readFileSync(siteJsonPath, 'utf8')) as Record<string, unknown>)
        : ({} as Record<string, unknown>);
      const mediaSection =
        typeof rawSite.media === 'object' && rawSite.media !== null
          ? { ...(rawSite.media as Record<string, unknown>) }
          : {};
      mediaSection.showreel = {
        ...existingSite.media.showreel,
        file: finalFilename,
        caption: meta.caption || existingSite.media.showreel.caption,
        alt: meta.altText || existingSite.media.showreel.alt || 'Showreel',
      };
      rawSite.media = mediaSection;
      writeJsonAtomic(siteJsonPath, rawSite);

      await fsp.rm(sessionDir, { recursive: true, force: true });

      return {
        ok: true,
        targetType: 'showreel',
        slug: null,
        filename: finalFilename,
        publicPath: `/media/showreel/${encodeURIComponent(finalFilename)}`,
        sizeBytes: stat.size,
      };
    } catch (error) {
      return {
        ok: false,
        status: 500,
        error: mapFilesystemErrorMessage(error, 'finalize uploaded showreel video'),
      };
    }
  }

  // Target: Shoot video
  const slug = meta.slug;
  if (!isValidSlug(slug)) {
    return { ok: false, status: 400, error: 'Invalid target shoot slug.' };
  }

  try {
    const videosDir = resolveInsideRoot(mediaRoot, 'shoot', slug, 'videos');
    const photosDir = resolveInsideRoot(mediaRoot, 'shoot', slug, 'photos');
    const postersDir = resolveInsideRoot(mediaRoot, 'shoot', slug, 'posters');
    fs.mkdirSync(videosDir, { recursive: true });
    fs.mkdirSync(photosDir, { recursive: true });
    fs.mkdirSync(postersDir, { recursive: true });

    const finalFilename = makeUniqueDestinationFilename(videosDir, meta.safeFilename);
    const destPath = resolveInsideRoot(mediaRoot, 'shoot', slug, 'videos', finalFilename);
    await moveFileAcrossDevices(partPath, destPath);

    const shootsDir = path.join(contentRoot, 'shoots');
    fs.mkdirSync(shootsDir, { recursive: true });
    const shootJsonPath = resolveInsideRoot(shootsDir, `${slug}.json`);

    const existingConfigs = loadShootConfigs(shootsDir);
    const existingCfg = existingConfigs.find((s) => s.slug === slug);

    if (existingCfg) {
      const nextVideos = [
        ...existingCfg.videos,
        {
          file: finalFilename,
          poster: '',
          caption: meta.caption,
          alt: meta.altText || existingCfg.title,
        },
      ];
      writeJsonAtomic(shootJsonPath, {
        title: existingCfg.title,
        category: existingCfg.category,
        year: existingCfg.year,
        role: existingCfg.role,
        description: existingCfg.description,
        cover: existingCfg.cover,
        displayOrder: existingCfg.displayOrder,
        published: existingCfg.published,
        videos: nextVideos,
        photos: existingCfg.photos,
      });
    } else {
      const nextOrder =
        existingConfigs.length > 0
          ? Math.min(...existingConfigs.map((c) => c.displayOrder)) - 1
          : 1;
      const shootMeta = meta.shootMetadata;
      writeJsonAtomic(shootJsonPath, {
        title: shootMeta?.title || slug,
        category: shootMeta?.category || 'Cinematography',
        year: shootMeta?.year || String(new Date().getFullYear()),
        role: shootMeta?.role || 'Cinematographer & Editor',
        description: shootMeta?.description || '',
        cover: '',
        displayOrder: nextOrder < 0 ? nextOrder : 0,
        published: shootMeta?.published !== false,
        videos: [
          {
            file: finalFilename,
            poster: '',
            caption: meta.caption,
            alt: meta.altText || shootMeta?.title || slug,
          },
        ],
        photos: [],
      });
    }

    await fsp.rm(sessionDir, { recursive: true, force: true });

    return {
      ok: true,
      targetType: 'shoot',
      slug,
      filename: finalFilename,
      publicPath: `/media/shoot/${encodeURIComponent(slug)}/videos/${encodeURIComponent(finalFilename)}`,
      sizeBytes: stat.size,
    };
  } catch (error) {
    return {
      ok: false,
      status: 500,
      error: mapFilesystemErrorMessage(error, 'finalize uploaded video'),
    };
  }
}

export async function abortVideoUpload(
  uploadId: string,
  options?: UploadRootsOptions,
): Promise<boolean> {
  if (!isValidUploadId(uploadId)) return false;
  const { uploadsDir } = getRoots(options);
  const sessionDir = getUploadSessionDir(uploadsDir, uploadId);
  if (!fs.existsSync(sessionDir)) return false;
  await fsp.rm(sessionDir, { recursive: true, force: true });
  return true;
}

export function parseHttpByteRange(
  rangeHeader: string | null,
  totalSize: number,
):
  | { type: 'none' }
  | { type: 'satisfiable'; start: number; end: number }
  | { type: 'unsatisfiable' } {
  if (!rangeHeader) return { type: 'none' };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return { type: 'unsatisfiable' };

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return { type: 'unsatisfiable' };
  if (totalSize <= 0) return { type: 'unsatisfiable' };

  if (!startStr && endStr) {
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return { type: 'unsatisfiable' };
    }
    const start = Math.max(0, totalSize - suffixLength);
    return { type: 'satisfiable', start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  const rawEnd = endStr ? Number(endStr) : totalSize - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(rawEnd) ||
    start < 0 ||
    start >= totalSize ||
    rawEnd < start
  ) {
    return { type: 'unsatisfiable' };
  }

  const end = Math.min(rawEnd, totalSize - 1);
  return { type: 'satisfiable', start, end };
}
