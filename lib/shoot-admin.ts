import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { EXAMPLE_SHOOT_SLUG, IMAGE_EXTENSIONS } from './media/constants';
import { loadShootConfigs, loadSiteConfig } from './media/config';
import { isValidSlug, resolveInsideRoot } from './media/paths';
import {
  hasValidImageSignature,
  sanitizeMediaFilename,
  type UploadRootsOptions,
} from './video-upload';

export interface AdminVideoRecord {
  filename: string;
  publicPath: string;
  caption: string;
  alt: string;
  sizeBytes: number;
}

export interface AdminShootRecord {
  slug: string;
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  published: boolean;
  coverPath: string | null;
  videos: AdminVideoRecord[];
}

export interface AdminShowreelRecord {
  filename: string;
  publicPath: string;
  caption: string;
  alt: string;
  sizeBytes: number;
}

export interface AdminShootsInventory {
  showreel: AdminShowreelRecord | null;
  shoots: AdminShootRecord[];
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

export function listAdminShootsInventory(options?: UploadRootsOptions): AdminShootsInventory {
  const { mediaRoot, contentRoot } = getDirs(options);
  const siteCfg = loadSiteConfig(path.join(contentRoot, 'site.json'));

  let showreel: AdminShowreelRecord | null = null;
  const showreelFile = siteCfg.media.showreel.file.trim();
  if (showreelFile) {
    try {
      const absShowreel = resolveInsideRoot(
        mediaRoot,
        'showreel',
        path.posix.basename(showreelFile),
      );
      if (fs.existsSync(absShowreel)) {
        const fname = path.basename(absShowreel);
        showreel = {
          filename: fname,
          publicPath: `/media/showreel/${encodeURIComponent(fname)}`,
          caption: siteCfg.media.showreel.caption,
          alt: siteCfg.media.showreel.alt || 'Showreel',
          sizeBytes: safeFileSize(absShowreel),
        };
      }
    } catch {
      showreel = null;
    }
  }

  const shootConfigs = loadShootConfigs(path.join(contentRoot, 'shoots'));
  const shoots: AdminShootRecord[] = shootConfigs.map((cfg) => {
    const videosDir = resolveInsideRoot(mediaRoot, 'shoot', cfg.slug, 'videos');
    const seen = new Set<string>();
    const videos: AdminVideoRecord[] = [];

    for (const v of cfg.videos) {
      const fname = path.posix.basename(v.file);
      if (!fname || seen.has(fname)) continue;
      const abs = resolveInsideRoot(videosDir, fname);
      if (!fs.existsSync(abs)) continue;
      seen.add(fname);
      videos.push({
        filename: fname,
        publicPath: `/media/shoot/${encodeURIComponent(cfg.slug)}/videos/${encodeURIComponent(fname)}`,
        caption: v.caption,
        alt: v.alt,
        sizeBytes: safeFileSize(abs),
      });
    }

    if (fs.existsSync(videosDir)) {
      for (const entry of fs.readdirSync(videosDir, { withFileTypes: true })) {
        if (!entry.isFile() || entry.name.startsWith('.') || seen.has(entry.name)) continue;
        const abs = resolveInsideRoot(videosDir, entry.name);
        videos.push({
          filename: entry.name,
          publicPath: `/media/shoot/${encodeURIComponent(cfg.slug)}/videos/${encodeURIComponent(entry.name)}`,
          caption: '',
          alt: cfg.title,
          sizeBytes: safeFileSize(abs),
        });
      }
    }

    let coverPath: string | null = null;
    if (cfg.cover) {
      const posterCandidate = resolveInsideRoot(
        mediaRoot,
        'shoot',
        cfg.slug,
        'posters',
        path.posix.basename(cfg.cover),
      );
      if (fs.existsSync(posterCandidate)) {
        coverPath = `/media/shoot/${encodeURIComponent(cfg.slug)}/posters/${encodeURIComponent(path.basename(posterCandidate))}`;
      }
    }

    return {
      slug: cfg.slug,
      title: cfg.title,
      category: cfg.category,
      year: cfg.year,
      role: cfg.role,
      description: cfg.description,
      published: cfg.published,
      coverPath,
      videos,
    };
  });

  return { showreel, shoots };
}

export interface ShootUpdatePatch {
  title?: unknown;
  category?: unknown;
  year?: unknown;
  role?: unknown;
  description?: unknown;
  published?: unknown;
}

export function updateAdminShootMetadata(
  slug: string,
  patch: ShootUpdatePatch,
  options?: UploadRootsOptions,
): { ok: true } | { ok: false; status: 400 | 404; error: string } {
  if (!isValidSlug(slug) || slug === EXAMPLE_SHOOT_SLUG || slug === 'example') {
    return { ok: false, status: 400, error: 'Invalid shoot slug.' };
  }

  const { contentRoot } = getDirs(options);
  const shootsDir = path.join(contentRoot, 'shoots');
  const configs = loadShootConfigs(shootsDir);
  const existing = configs.find((c) => c.slug === slug);
  if (!existing) {
    return { ok: false, status: 404, error: 'Shoot project not found.' };
  }

  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim().length > 0
      ? patch.title.replace(/\0/g, '').trim().slice(0, 140)
      : existing.title;
  const nextCategory =
    typeof patch.category === 'string'
      ? patch.category.replace(/\0/g, '').trim().slice(0, 80)
      : existing.category;
  const nextYear =
    typeof patch.year === 'string'
      ? patch.year.replace(/\0/g, '').trim().slice(0, 16)
      : existing.year;
  const nextRole =
    typeof patch.role === 'string'
      ? patch.role.replace(/\0/g, '').trim().slice(0, 120)
      : existing.role;
  const nextDescription =
    typeof patch.description === 'string'
      ? patch.description.replace(/\0/g, '').trim().slice(0, 2500)
      : existing.description;
  const nextPublished =
    typeof patch.published === 'boolean' ? patch.published : existing.published;

  const jsonPath = resolveInsideRoot(shootsDir, `${slug}.json`);
  writeJsonAtomic(jsonPath, {
    title: nextTitle,
    category: nextCategory,
    year: nextYear,
    role: nextRole,
    description: nextDescription,
    cover: existing.cover,
    displayOrder: existing.displayOrder,
    published: nextPublished,
    videos: existing.videos,
    photos: existing.photos,
  });

  return { ok: true };
}

export async function deleteAdminShootOrVideo(
  slug: string,
  videoFilename?: string | null,
  options?: UploadRootsOptions,
): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }> {
  if (!isValidSlug(slug) || slug === EXAMPLE_SHOOT_SLUG || slug === 'example') {
    return { ok: false, status: 400, error: 'Invalid shoot slug.' };
  }

  const { mediaRoot, contentRoot } = getDirs(options);
  const shootsDir = path.join(contentRoot, 'shoots');
  const configs = loadShootConfigs(shootsDir);
  const existing = configs.find((c) => c.slug === slug);
  if (!existing) {
    return { ok: false, status: 404, error: 'Shoot project not found.' };
  }

  const jsonPath = resolveInsideRoot(shootsDir, `${slug}.json`);

  if (videoFilename && videoFilename.trim().length > 0) {
    const safeBase = path.posix.basename(videoFilename.trim());
    if (!safeBase || safeBase !== videoFilename.trim() || safeBase.includes('..')) {
      return { ok: false, status: 400, error: 'Invalid video filename.' };
    }
    const videoAbs = resolveInsideRoot(mediaRoot, 'shoot', slug, 'videos', safeBase);
    await fsp.rm(videoAbs, { force: true });

    const remainingVideos = existing.videos.filter(
      (v) => path.posix.basename(v.file) !== safeBase,
    );
    writeJsonAtomic(jsonPath, {
      title: existing.title,
      category: existing.category,
      year: existing.year,
      role: existing.role,
      description: existing.description,
      cover: existing.cover,
      displayOrder: existing.displayOrder,
      published: existing.published,
      videos: remainingVideos,
      photos: existing.photos,
    });
    return { ok: true };
  }

  const shootMediaDir = resolveInsideRoot(mediaRoot, 'shoot', slug);
  await fsp.rm(shootMediaDir, { recursive: true, force: true });
  await fsp.rm(jsonPath, { force: true });
  return { ok: true };
}

export async function deleteAdminShowreelVideo(
  options?: UploadRootsOptions,
): Promise<{ ok: true }> {
  const { mediaRoot, contentRoot } = getDirs(options);
  const siteJsonPath = path.join(contentRoot, 'site.json');
  const existingSite = loadSiteConfig(siteJsonPath);

  const file = existingSite.media.showreel.file.trim();
  if (file) {
    const targetPath = resolveInsideRoot(mediaRoot, 'showreel', path.posix.basename(file));
    await fsp.rm(targetPath, { force: true });
  }

  if (fs.existsSync(siteJsonPath)) {
    const rawSite = JSON.parse(fs.readFileSync(siteJsonPath, 'utf8')) as Record<string, unknown>;
    const mediaSection =
      typeof rawSite.media === 'object' && rawSite.media !== null
        ? { ...(rawSite.media as Record<string, unknown>) }
        : {};
    mediaSection.showreel = {
      ...existingSite.media.showreel,
      file: '',
      caption: '',
    };
    rawSite.media = mediaSection;
    writeJsonAtomic(siteJsonPath, rawSite);
  }

  return { ok: true };
}

export async function saveAdminShootCoverImage(
  slug: string,
  rawFilename: string,
  imageBytes: Buffer,
  options?: UploadRootsOptions,
): Promise<{ ok: true; publicPath: string } | { ok: false; status: 400 | 404 | 413; error: string }> {
  if (!isValidSlug(slug) || slug === EXAMPLE_SHOOT_SLUG || slug === 'example') {
    return { ok: false, status: 400, error: 'Invalid shoot slug.' };
  }
  if (imageBytes.length === 0) {
    return { ok: false, status: 400, error: 'Cover image cannot be empty.' };
  }
  if (imageBytes.length > 15 * 1024 * 1024) {
    return { ok: false, status: 413, error: 'Cover image must be 15 MB or smaller.' };
  }

  const rawExt = path.extname(rawFilename).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(rawExt)) {
    return { ok: false, status: 400, error: 'Cover image must be JPG, PNG, WEBP, or AVIF.' };
  }
  if (!hasValidImageSignature(rawExt, imageBytes)) {
    return { ok: false, status: 400, error: 'Invalid cover image file signature.' };
  }

  const { mediaRoot, contentRoot } = getDirs(options);
  const shootsDir = path.join(contentRoot, 'shoots');
  const configs = loadShootConfigs(shootsDir);
  const existing = configs.find((c) => c.slug === slug);
  if (!existing) {
    return { ok: false, status: 404, error: 'Shoot project not found.' };
  }

  const postersDir = resolveInsideRoot(mediaRoot, 'shoot', slug, 'posters');
  fs.mkdirSync(postersDir, { recursive: true });
  const { filename: safeName } = sanitizeMediaFilename(rawFilename, rawExt);
  const destPath = resolveInsideRoot(postersDir, safeName);
  await fsp.writeFile(destPath, imageBytes);

  const jsonPath = resolveInsideRoot(shootsDir, `${slug}.json`);
  writeJsonAtomic(jsonPath, {
    title: existing.title,
    category: existing.category,
    year: existing.year,
    role: existing.role,
    description: existing.description,
    cover: safeName,
    displayOrder: existing.displayOrder,
    published: existing.published,
    videos: existing.videos,
    photos: existing.photos,
  });

  return {
    ok: true,
    publicPath: `/media/shoot/${encodeURIComponent(slug)}/posters/${encodeURIComponent(safeName)}`,
  };
}
