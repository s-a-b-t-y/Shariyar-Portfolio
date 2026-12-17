import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { IMAGE_EXTENSIONS } from './media/constants';
import { loadSiteConfig } from './media/config';
import { resolveInsideRoot } from './media/paths';
import { scanPortfolioCatalog } from './media/sync';
import {
  formatPhotographyCaption,
  parsePhotographyProject,
  splitPhotographyCaption,
  type PhotographyFilterKey,
} from './photography-projects';
import type { UploadRootsOptions } from './video-upload';

export interface AdminPhotographyRecord {
  filename: string;
  publicPath: string;
  title: string;
  series: string;
  description: string;
  filterKey: Exclude<PhotographyFilterKey, 'all'>;
  caption: string;
  sizeBytes: number;
}

export interface PhotographyUpdatePatch {
  title?: unknown;
  series?: unknown;
  description?: unknown;
}

function getDirs(options?: UploadRootsOptions) {
  const mediaRoot = path.resolve(options?.mediaRoot ?? path.join(process.cwd(), 'public', 'media'));
  const contentRoot = path.resolve(options?.contentRoot ?? path.join(process.cwd(), 'content'));
  return { mediaRoot, contentRoot };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function safeFileSize(absPath: string): number {
  try {
    const stat = fs.statSync(absPath);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

function validateSafePhotoFilename(rawFilename: string): string | null {
  const trimmed = rawFilename.trim();
  const base = path.posix.basename(trimmed);
  if (
    !trimmed ||
    !base ||
    base !== trimmed ||
    base.startsWith('.') ||
    base.includes('..') ||
    base.includes('/') ||
    base.includes('\\') ||
    base.includes('\0')
  ) {
    return null;
  }
  const ext = path.extname(base).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) {
    return null;
  }
  return base;
}

export function listAdminPhotographyInventory(
  options?: UploadRootsOptions,
): AdminPhotographyRecord[] {
  const { mediaRoot, contentRoot } = getDirs(options);
  const { catalog } = scanPortfolioCatalog({ mediaRoot, contentRoot });

  return catalog.photography.map((item) => {
    const parsed = parsePhotographyProject(item);
    const { series, description } = splitPhotographyCaption(item.caption);
    const absPath = resolveInsideRoot(mediaRoot, 'photography', item.filename);
    return {
      filename: item.filename,
      publicPath: item.publicPath,
      title: parsed.title,
      series: series || parsed.seriesLabel,
      description,
      filterKey: parsed.filterKey,
      caption: item.caption,
      sizeBytes: safeFileSize(absPath),
    };
  });
}

export function updateAdminPhotographyItem(
  rawFilename: string,
  patch: PhotographyUpdatePatch,
  options?: UploadRootsOptions,
): { ok: true; photo: AdminPhotographyRecord } | { ok: false; status: 400 | 404; error: string } {
  const filename = validateSafePhotoFilename(rawFilename);
  if (!filename) {
    return { ok: false, status: 400, error: 'Invalid photography filename.' };
  }

  const { mediaRoot, contentRoot } = getDirs(options);
  const absPhoto = resolveInsideRoot(mediaRoot, 'photography', filename);
  if (!fs.existsSync(absPhoto)) {
    return { ok: false, status: 404, error: 'Photo file not found.' };
  }

  const siteJsonPath = path.join(contentRoot, 'site.json');
  const existingSite = loadSiteConfig(siteJsonPath);
  const rawSite = fs.existsSync(siteJsonPath)
    ? (JSON.parse(fs.readFileSync(siteJsonPath, 'utf8')) as Record<string, unknown>)
    : ({} as Record<string, unknown>);

  const existingEntry = existingSite.photography.find(
    (item) => path.posix.basename(item.file) === filename,
  );
  const existingCaptionParts = splitPhotographyCaption(existingEntry?.caption ?? '');

  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim().length > 0
      ? patch.title.replace(/\0/g, '').trim().slice(0, 140)
      : existingEntry?.alt || filename;
  const nextSeries =
    typeof patch.series === 'string' && patch.series.trim().length > 0
      ? patch.series.replace(/\0/g, '').trim().slice(0, 60)
      : existingCaptionParts.series || 'On Set';
  const nextDescription =
    typeof patch.description === 'string'
      ? patch.description.replace(/\0/g, '').trim().slice(0, 320)
      : existingCaptionParts.description;

  const formattedCaption = formatPhotographyCaption(nextSeries, nextDescription);

  const nextList = existingEntry
    ? existingSite.photography.map((item) =>
        path.posix.basename(item.file) === filename
          ? { file: filename, alt: nextTitle, caption: formattedCaption }
          : item,
      )
    : [{ file: filename, alt: nextTitle, caption: formattedCaption }, ...existingSite.photography];

  rawSite.photography = nextList;
  writeJsonAtomic(siteJsonPath, rawSite);

  const updated = listAdminPhotographyInventory(options).find(
    (item) => item.filename === filename,
  );
  if (!updated) {
    return { ok: false, status: 404, error: 'Updated photo not found.' };
  }
  return { ok: true, photo: updated };
}

export async function deleteAdminPhotographyItem(
  rawFilename: string,
  options?: UploadRootsOptions,
): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }> {
  const filename = validateSafePhotoFilename(rawFilename);
  if (!filename) {
    return { ok: false, status: 400, error: 'Invalid photography filename.' };
  }

  const { mediaRoot, contentRoot } = getDirs(options);
  const absPhoto = resolveInsideRoot(mediaRoot, 'photography', filename);
  if (!fs.existsSync(absPhoto)) {
    return { ok: false, status: 404, error: 'Photo file not found.' };
  }

  await fsp.rm(absPhoto, { force: true });

  const siteJsonPath = path.join(contentRoot, 'site.json');
  if (fs.existsSync(siteJsonPath)) {
    const existingSite = loadSiteConfig(siteJsonPath);
    const rawSite = JSON.parse(fs.readFileSync(siteJsonPath, 'utf8')) as Record<string, unknown>;
    rawSite.photography = existingSite.photography.filter(
      (item) => path.posix.basename(item.file) !== filename,
    );
    writeJsonAtomic(siteJsonPath, rawSite);
  }

  return { ok: true };
}
