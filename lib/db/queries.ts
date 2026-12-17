import fs from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq } from 'drizzle-orm';
import type {
  CollaboratorItem,
  ExperienceItem,
  MediaItem,
  PortfolioCatalogData,
  ShootItem,
  SiteSettingsView,
  SocialLink,
} from '../portfolio-types';
import { loadSiteConfig } from '../media/config';
import { toSafePublicUrl } from '../media/paths';
import { getDb } from './client';
import { mediaAssets, shoots, siteSettings, type MediaAssetRow } from './schema';

function parseSocialLinks(raw: string): SocialLink[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SocialLink =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.label === 'string' &&
        typeof item.url === 'string' &&
        item.label.trim().length > 0 &&
        item.url.trim().length > 0,
    );
  } catch {
    return [];
  }
}

function parseSkills(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    );
  } catch {
    return [];
  }
}

function parseExperience(raw: string): ExperienceItem[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ExperienceItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.role === 'string' &&
        typeof item.organization === 'string' &&
        typeof item.period === 'string' &&
        (item.role.trim().length > 0 || item.organization.trim().length > 0),
    );
  } catch {
    return [];
  }
}

function parseCollaborators(raw: string): CollaboratorItem[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CollaboratorItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.logoPath === 'string' &&
        item.logoPath.trim().length > 0 &&
        typeof item.name === 'string' &&
        typeof item.url === 'string',
    );
  } catch {
    return [];
  }
}

function toMediaItem(row: MediaAssetRow): MediaItem {
  return {
    id: row.id,
    publicPath: row.publicPath,
    filename: row.filename,
    mediaKind: row.mediaKind,
    section: row.section,
    altText: row.altText,
    caption: row.caption,
    posterPath: row.posterPath,
    sortOrder: row.sortOrder,
  };
}

function resolveBrandPublicFile(filename: string): string | null {
  const cleaned = filename.trim();
  if (!cleaned) return null;
  const mediaCandidate = path.join(process.cwd(), 'public', 'media', 'brand', cleaned);
  if (fs.existsSync(mediaCandidate)) {
    return toSafePublicUrl(['media', 'brand', cleaned]);
  }
  const trackedCandidate = path.join(process.cwd(), 'public', 'brand', cleaned);
  if (fs.existsSync(trackedCandidate)) {
    return toSafePublicUrl(['brand', cleaned]);
  }
  return null;
}

function resolvePortraitPublicFile(filename: string): string | null {
  const cleaned = filename.trim();
  if (cleaned) {
    const mediaCandidate = path.join(process.cwd(), 'public', 'media', 'profile', cleaned);
    if (fs.existsSync(mediaCandidate)) {
      return toSafePublicUrl(['media', 'profile', cleaned]);
    }
  }
  const defaultMedia = path.join(process.cwd(), 'public', 'media', 'profile', 'portrait.png');
  if (fs.existsSync(defaultMedia)) {
    return toSafePublicUrl(['media', 'profile', 'portrait.png']);
  }
  const attachmentCandidate = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'image_d83310c8.png',
  );
  if (fs.existsSync(attachmentCandidate)) {
    return toSafePublicUrl(['assets', 'aistudio', 'image_d83310c8.png']);
  }
  return null;
}

function getFallbackSiteSettings(): SiteSettingsView {
  const config = loadSiteConfig(path.join(process.cwd(), 'content', 'site.json'));
  const logoPath =
    resolveBrandPublicFile(config.media.logo) ?? resolveBrandPublicFile('kts-logo.png');
  const faviconPath =
    resolveBrandPublicFile(config.media.favicon) ??
    resolveBrandPublicFile('kts-favicon.png') ??
    logoPath;
  const fallbackPortraitUrl = resolvePortraitPublicFile(config.media.portrait.file);
  const portraitMedia: MediaItem | null = fallbackPortraitUrl
    ? {
        id: 0,
        publicPath: fallbackPortraitUrl,
        filename: path.basename(fallbackPortraitUrl),
        mediaKind: 'image',
        section: 'profile',
        altText:
          config.media.portrait.alt ||
          (config.siteName ? `${config.siteName} portrait` : 'Profile portrait'),
        caption: '',
        posterPath: null,
        sortOrder: 0,
      }
    : null;

  const fallbackCollaborators: CollaboratorItem[] = config.collaborators
    .map((entry) => {
      const candidate = path.join(process.cwd(), 'public', 'media', 'collaborators', entry.file);
      if (!fs.existsSync(candidate)) return null;
      return {
        name: entry.name || path.basename(entry.file, path.extname(entry.file)),
        logoPath: toSafePublicUrl(['media', 'collaborators', entry.file]),
        url: entry.url,
      };
    })
    .filter((item): item is CollaboratorItem => item !== null);

  return {
    siteName: config.siteName,
    professionalTitle: config.professionalTitle || 'Cinematographer & Video Editor',
    location: config.location,
    bio: config.bio,
    availabilityNote: config.availabilityNote,
    skills: config.skills,
    experience: config.experience,
    collaborators: fallbackCollaborators,
    contactEmail: config.contact.email,
    contactPhone: config.contact.phone,
    whatsapp: config.contact.whatsapp,
    representation: config.contact.representation,
    socialLinks: config.contact.socials.filter((item) => item.url.trim().length > 0),
    logoPath,
    faviconPath,
    portraitMedia,
    heroMedia: null,
    heroPosterPath: null,
    showreelMedia: null,
    showreelPosterPath: null,
  };
}

export function getSiteSettings(): SiteSettingsView {
  const fallback = getFallbackSiteSettings();

  try {
    const db = getDb();
    const row = db.select().from(siteSettings).where(eq(siteSettings.id, 1)).get();
    if (!row) return fallback;

    const availableAssets = db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.available, true))
      .all();

    const byPath = new Map<string, MediaAssetRow>(
      availableAssets.map((asset) => [asset.publicPath, asset]),
    );

    const resolveAsset = (publicPath: string | null): MediaItem | null => {
      if (!publicPath) return null;
      const found = byPath.get(publicPath);
      return found ? toMediaItem(found) : null;
    };

    const logoAsset = resolveAsset(row.logoPath);
    const faviconAsset = resolveAsset(row.faviconPath);
    const portraitMedia = resolveAsset(row.portraitPath);
    const heroMedia = resolveAsset(row.heroMediaPath);
    const heroPosterAsset = resolveAsset(row.heroPosterPath);
    const showreelMedia = resolveAsset(row.showreelPath);
    const showreelPosterAsset = resolveAsset(row.showreelPosterPath);

    const dbSkills = parseSkills(row.skills);
    const dbExperience = parseExperience(row.experience);
    const dbCollaborators = parseCollaborators(row.collaborators).filter((item) =>
      byPath.has(item.logoPath),
    );

    return {
      siteName: row.siteName || fallback.siteName,
      professionalTitle:
        row.professionalTitle || fallback.professionalTitle || 'Cinematographer & Video Editor',
      location: row.location || fallback.location,
      bio: row.bio || fallback.bio,
      availabilityNote: row.availabilityNote || fallback.availabilityNote,
      skills: dbSkills.length > 0 ? dbSkills : fallback.skills,
      experience: dbExperience.length > 0 ? dbExperience : fallback.experience,
      collaborators:
        dbCollaborators.length > 0 ? dbCollaborators : fallback.collaborators,
      contactEmail: row.contactEmail || fallback.contactEmail,
      contactPhone: row.contactPhone || fallback.contactPhone,
      whatsapp: row.whatsapp || fallback.whatsapp,
      representation: row.representation || fallback.representation,
      socialLinks: parseSocialLinks(row.socialLinks),
      logoPath: logoAsset?.publicPath ?? fallback.logoPath,
      faviconPath: faviconAsset?.publicPath ?? fallback.faviconPath,
      portraitMedia,
      heroMedia,
      heroPosterPath: heroPosterAsset?.publicPath ?? heroMedia?.posterPath ?? null,
      showreelMedia,
      showreelPosterPath: showreelPosterAsset?.publicPath ?? showreelMedia?.posterPath ?? null,
    };
  } catch {
    return fallback;
  }
}

export function getPublishedShoots(): ShootItem[] {
  try {
    const db = getDb();
    const rows = db
      .select()
      .from(shoots)
      .where(eq(shoots.status, 'published'))
      .orderBy(asc(shoots.sortOrder), desc(shoots.year), asc(shoots.title))
      .all();

    if (rows.length === 0) return [];

    const allMedia = db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.available, true))
      .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.id))
      .all();

    const availablePaths = new Set(allMedia.map((m) => m.publicPath));

    return rows.map((shoot) => {
      const assets = allMedia.filter((m) => m.shootId === shoot.id);
      const photos = assets
        .filter((m) => m.section === 'shoot_photo')
        .map(toMediaItem);
      const videos = assets
        .filter((m) => m.section === 'shoot_video')
        .map((v) => ({
          ...toMediaItem(v),
          posterPath: v.posterPath && availablePaths.has(v.posterPath) ? v.posterPath : null,
        }));
      const posters = assets.filter((m) => m.section === 'shoot_poster');

      let resolvedCover: string | null = null;
      if (shoot.coverPath && availablePaths.has(shoot.coverPath)) {
        resolvedCover = shoot.coverPath;
      } else if (posters[0]) {
        resolvedCover = posters[0].publicPath;
      } else if (photos[0]) {
        resolvedCover = photos[0].publicPath;
      }

      return {
        id: shoot.id,
        slug: shoot.slug,
        title: shoot.title,
        category: shoot.category,
        year: shoot.year,
        role: shoot.role,
        description: shoot.description,
        coverPath: resolvedCover,
        sortOrder: shoot.sortOrder,
        photos,
        videos,
      };
    });
  } catch {
    return [];
  }
}

function getFallbackPhotography(): MediaItem[] {
  const config = loadSiteConfig(path.join(process.cwd(), 'content', 'site.json'));
  const photoDir = path.join(process.cwd(), 'public', 'media', 'photography');
  if (!fs.existsSync(photoDir)) return [];

  const entries = fs
    .readdirSync(photoDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(png|jpe?g|webp|avif)$/i.test(entry.name))
    .map((entry) => entry.name);

  if (entries.length === 0) return [];
  const entrySet = new Set(entries);
  const results: MediaItem[] = [];
  const used = new Set<string>();

  config.photography.forEach((item, index) => {
    const filename = item.file.trim();
    if (!filename || !entrySet.has(filename) || used.has(filename)) return;
    used.add(filename);
    results.push({
      id: index + 1,
      publicPath: toSafePublicUrl(['media', 'photography', filename]),
      filename,
      mediaKind: 'image',
      section: 'photography',
      altText: item.alt || filename,
      caption: item.caption || '',
      posterPath: null,
      sortOrder: index,
    });
  });

  entries
    .filter((name) => !used.has(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    .forEach((filename, extraIdx) => {
      results.push({
        id: results.length + extraIdx + 1,
        publicPath: toSafePublicUrl(['media', 'photography', filename]),
        filename,
        mediaKind: 'image',
        section: 'photography',
        altText: filename,
        caption: '',
        posterPath: null,
        sortOrder: results.length + extraIdx,
      });
    });

  return results;
}

export function getAvailablePhotography(): MediaItem[] {
  try {
    const db = getDb();
    const rows = db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.section, 'photography'), eq(mediaAssets.available, true)))
      .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.id))
      .all()
      .map(toMediaItem);
    return rows.length > 0 ? rows : getFallbackPhotography();
  } catch {
    return getFallbackPhotography();
  }
}

export function getPortfolioCatalog(): PortfolioCatalogData {
  return {
    site: getSiteSettings(),
    shoots: getPublishedShoots(),
    photography: getAvailablePhotography(),
  };
}
