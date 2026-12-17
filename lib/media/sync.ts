import fs from 'node:fs';
import path from 'node:path';
import type {
  CollaboratorItem,
  MediaItem,
  PortfolioCatalogData,
  ShootItem,
  SiteSettingsView,
} from '../portfolio-types';
import {
  ALLOWED_KINDS_BY_SECTION,
  EXAMPLE_SHOOT_SLUG,
  type MediaKind,
  type MediaSection,
} from './constants';
import { loadShootConfigs, loadSiteConfig, type ShootConfig } from './config';
import {
  getMediaKindFromFilename,
  isValidSlug,
  matchConfiguredFilename,
  naturalCompare,
  resolveInsideRoot,
  toSafePublicUrl,
} from './paths';

export interface ScannedFile {
  filename: string;
  mediaKind: MediaKind;
  section: MediaSection;
  publicPath: string;
  absolutePath: string;
}

export interface UnsupportedFileReport {
  path: string;
  reason: string;
}

export interface SyncReport {
  mediaRoot: string;
  contentRoot: string;
  totalAssetsFound: number;
  photographyCount: number;
  publishedShootsCount: number;
  draftShootsCount: number;
  collaboratorsCount: number;
  heroSelected: string | null;
  showreelSelected: string | null;
  awaitingMetadataShoots: string[];
  invalidShootDirectories: string[];
  unsupportedFiles: UnsupportedFileReport[];
  warnings: string[];
}

export interface SyncOptions {
  mediaRoot?: string;
  contentRoot?: string;
}

export interface PortfolioScanResult {
  catalog: PortfolioCatalogData;
  report: SyncReport;
}

function scanFlatSection(
  mediaRoot: string,
  sectionFolder: string,
  section: MediaSection,
  publicSegmentsPrefix: string[],
  unsupportedFiles: UnsupportedFileReport[],
): ScannedFile[] {
  const folderPath = resolveInsideRoot(mediaRoot, sectionFolder);
  if (!fs.existsSync(folderPath)) {
    return [];
  }

  const entries = fs.readdirSync(folderPath, { withFileTypes: true });
  const results: ScannedFile[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '.gitkeep') continue;
    const candidatePath = path.join(folderPath, entry.name);

    if (entry.isSymbolicLink() || fs.lstatSync(candidatePath).isSymbolicLink()) {
      continue;
    }

    const safePath = resolveInsideRoot(mediaRoot, sectionFolder, entry.name);
    if (!entry.isFile()) {
      unsupportedFiles.push({
        path: safePath,
        reason: 'Unexpected directory inside flat media slot',
      });
      continue;
    }

    const kind = getMediaKindFromFilename(entry.name);
    if (!kind) {
      unsupportedFiles.push({
        path: safePath,
        reason: `Unsupported file extension "${path.extname(entry.name) || '(none)'}"`,
      });
      continue;
    }

    const allowed = ALLOWED_KINDS_BY_SECTION[section];
    if (!allowed.includes(kind)) {
      unsupportedFiles.push({
        path: safePath,
        reason: `Media kind "${kind}" is not supported in section "${section}"`,
      });
      continue;
    }

    results.push({
      filename: entry.name,
      mediaKind: kind,
      section,
      publicPath: toSafePublicUrl([...publicSegmentsPrefix, entry.name]),
      absolutePath: safePath,
    });
  }

  return results.sort((a, b) => naturalCompare(a.filename, b.filename));
}

function resolveSlotSelection(
  slotLabel: string,
  configuredRef: string,
  candidates: ScannedFile[],
  warnings: string[],
): ScannedFile | null {
  if (configuredRef) {
    const matched = matchConfiguredFilename(configuredRef, candidates);
    if (!matched) {
      warnings.push(
        `Configured ${slotLabel} file "${configuredRef}" was not found among eligible files.`,
      );
      return null;
    }
    return candidates.find((c) => c.publicPath === matched.publicPath) ?? null;
  }

  if (candidates.length === 1) {
    return candidates[0];
  }

  if (candidates.length > 1) {
    warnings.push(
      `Multiple eligible files found for ${slotLabel} (${candidates.length}); set an explicit file in content/site.json instead of picking automatically.`,
    );
  }

  return null;
}

function resolveTrackedBrandFallback(filename: string): string | null {
  const cleaned = filename.trim();
  if (!cleaned) return null;
  const trackedCandidate = path.join(process.cwd(), 'public', 'brand', cleaned);
  if (fs.existsSync(trackedCandidate)) {
    return toSafePublicUrl(['brand', cleaned]);
  }
  return null;
}

function resolveAttachmentPortraitFallback(): string | null {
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

export function scanPortfolioCatalog(options: SyncOptions = {}): PortfolioScanResult {
  const mediaRoot = path.resolve(options.mediaRoot ?? path.join(process.cwd(), 'public', 'media'));
  const contentRoot = path.resolve(options.contentRoot ?? path.join(process.cwd(), 'content'));
  const siteConfig = loadSiteConfig(path.join(contentRoot, 'site.json'));
  const shootConfigs = loadShootConfigs(path.join(contentRoot, 'shoots'));

  const unsupportedFiles: UnsupportedFileReport[] = [];
  const warnings: string[] = [];
  const awaitingMetadataShoots: string[] = [];
  const invalidShootDirectories: string[] = [];

  const brandFiles = scanFlatSection(mediaRoot, 'brand', 'brand', ['media', 'brand'], unsupportedFiles);
  const profileFiles = scanFlatSection(
    mediaRoot,
    'profile',
    'profile',
    ['media', 'profile'],
    unsupportedFiles,
  );
  const collaboratorFiles = scanFlatSection(
    mediaRoot,
    'collaborators',
    'collaborator',
    ['media', 'collaborators'],
    unsupportedFiles,
  );
  const heroFiles = scanFlatSection(mediaRoot, 'hero', 'hero', ['media', 'hero'], unsupportedFiles);
  const photographyFiles = scanFlatSection(
    mediaRoot,
    'photography',
    'photography',
    ['media', 'photography'],
    unsupportedFiles,
  );
  const showreelFiles = scanFlatSection(
    mediaRoot,
    'showreel',
    'showreel',
    ['media', 'showreel'],
    unsupportedFiles,
  );

  const selectedLogo = resolveSlotSelection('media.logo', siteConfig.media.logo, brandFiles, warnings);
  const selectedFavicon = siteConfig.media.favicon
    ? resolveSlotSelection('media.favicon', siteConfig.media.favicon, brandFiles, warnings)
    : null;
  const selectedPortrait = resolveSlotSelection(
    'media.portrait.file',
    siteConfig.media.portrait.file,
    profileFiles,
    warnings,
  );

  const logoPath =
    selectedLogo?.publicPath ??
    resolveTrackedBrandFallback(siteConfig.media.logo) ??
    resolveTrackedBrandFallback('kts-logo.png');
  const faviconPath =
    selectedFavicon?.publicPath ??
    resolveTrackedBrandFallback(siteConfig.media.favicon) ??
    resolveTrackedBrandFallback('kts-favicon.png') ??
    logoPath;

  const fallbackAttachmentPortrait = !selectedPortrait
    ? resolveAttachmentPortraitFallback()
    : null;

  const portraitMedia: MediaItem | null = selectedPortrait
    ? {
        id: 1,
        publicPath: selectedPortrait.publicPath,
        filename: selectedPortrait.filename,
        mediaKind: 'image',
        section: 'profile',
        altText:
          siteConfig.media.portrait.alt ||
          (siteConfig.siteName ? `${siteConfig.siteName} portrait` : 'Profile portrait'),
        caption: '',
        posterPath: null,
        sortOrder: 0,
      }
    : fallbackAttachmentPortrait
      ? {
          id: 1,
          publicPath: fallbackAttachmentPortrait,
          filename: path.basename(fallbackAttachmentPortrait),
          mediaKind: 'image',
          section: 'profile',
          altText:
            siteConfig.media.portrait.alt ||
            (siteConfig.siteName ? `${siteConfig.siteName} portrait` : 'Profile portrait'),
          caption: '',
          posterPath: null,
          sortOrder: 0,
        }
      : null;

  const collaboratorConfigByPath = new Map<string, { name: string; url: string; order: number }>();
  siteConfig.collaborators.forEach((item, idx) => {
    const matched = matchConfiguredFilename(item.file, collaboratorFiles);
    if (!matched) {
      warnings.push(
        `Configured collaborator logo "${item.file}" in site.json was not found in public/media/collaborators/.`,
      );
      return;
    }
    if (!collaboratorConfigByPath.has(matched.publicPath)) {
      collaboratorConfigByPath.set(matched.publicPath, {
        name: item.name,
        url: item.url,
        order: idx,
      });
    }
  });

  const resolvedCollaborators: Array<CollaboratorItem & { order: number }> = [];
  let naturalCollabIdx = 0;
  for (const file of collaboratorFiles) {
    const explicit = collaboratorConfigByPath.get(file.publicPath);
    const derivedName =
      explicit?.name ||
      path
        .basename(file.filename, path.extname(file.filename))
        .replace(/[-_]+/g, ' ')
        .trim();
    const order = explicit ? explicit.order : siteConfig.collaborators.length + naturalCollabIdx++;
    resolvedCollaborators.push({
      name: derivedName,
      logoPath: file.publicPath,
      url: explicit?.url ?? '',
      order,
    });
  }
  resolvedCollaborators.sort((a, b) => a.order - b.order);

  const selectedHero = resolveSlotSelection(
    'media.hero.file',
    siteConfig.media.hero.file,
    heroFiles,
    warnings,
  );
  const heroPosterCandidates = heroFiles.filter((f) => f.mediaKind === 'image');
  const selectedHeroPoster = siteConfig.media.hero.poster
    ? resolveSlotSelection(
        'media.hero.poster',
        siteConfig.media.hero.poster,
        heroPosterCandidates,
        warnings,
      )
    : null;

  const fallbackTrackedHero =
    !selectedHero && siteConfig.media.hero.file
      ? resolveTrackedBrandFallback(path.basename(siteConfig.media.hero.file))
      : null;

  const heroMedia: MediaItem | null = selectedHero
    ? {
        id: 2,
        publicPath: selectedHero.publicPath,
        filename: selectedHero.filename,
        mediaKind: selectedHero.mediaKind,
        section: 'hero',
        altText: siteConfig.media.hero.alt || siteConfig.siteName,
        caption: '',
        posterPath:
          selectedHero.mediaKind === 'video' ? (selectedHeroPoster?.publicPath ?? null) : null,
        sortOrder: 0,
      }
    : fallbackTrackedHero
      ? {
          id: 2,
          publicPath: fallbackTrackedHero,
          filename: path.basename(fallbackTrackedHero),
          mediaKind: 'image',
          section: 'hero',
          altText: siteConfig.media.hero.alt || siteConfig.siteName,
          caption: '',
          posterPath: null,
          sortOrder: 0,
        }
      : null;

  const showreelVideos = showreelFiles.filter((f) => f.mediaKind === 'video');
  const showreelPosters = showreelFiles.filter((f) => f.mediaKind === 'image');
  const selectedShowreel = resolveSlotSelection(
    'media.showreel.file',
    siteConfig.media.showreel.file,
    showreelVideos,
    warnings,
  );
  const selectedShowreelPoster = resolveSlotSelection(
    'media.showreel.poster',
    siteConfig.media.showreel.poster,
    showreelPosters,
    warnings,
  );

  const showreelMedia: MediaItem | null = selectedShowreel
    ? {
        id: 3,
        publicPath: selectedShowreel.publicPath,
        filename: selectedShowreel.filename,
        mediaKind: selectedShowreel.mediaKind,
        section: 'showreel',
        altText: siteConfig.media.showreel.alt || 'Showreel',
        caption: siteConfig.media.showreel.caption,
        posterPath: selectedShowreelPoster?.publicPath ?? null,
        sortOrder: 0,
      }
    : null;

  const photoConfigByPath = new Map<string, { order: number; alt: string; caption: string }>();
  siteConfig.photography.forEach((item, idx) => {
    const matched = matchConfiguredFilename(item.file, photographyFiles);
    if (!matched) {
      warnings.push(
        `Configured photography item "${item.file}" in site.json was not found in public/media/photography/.`,
      );
      return;
    }
    if (!photoConfigByPath.has(matched.publicPath)) {
      photoConfigByPath.set(matched.publicPath, {
        order: idx,
        alt: item.alt,
        caption: item.caption,
      });
    }
  });

  const configuredPhotoCount = siteConfig.photography.length;
  let naturalPhotoOffset = 0;
  const photography: MediaItem[] = photographyFiles
    .map((file, idx) => {
      const explicit = photoConfigByPath.get(file.publicPath);
      return {
        id: idx + 100,
        publicPath: file.publicPath,
        filename: file.filename,
        mediaKind: file.mediaKind,
        section: 'photography',
        altText: explicit?.alt || file.filename,
        caption: explicit?.caption ?? '',
        posterPath: null,
        sortOrder: explicit ? explicit.order : configuredPhotoCount + naturalPhotoOffset++,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  // Discover shoot folders on disk under public/media/shoot/
  const shootMediaRoot = resolveInsideRoot(mediaRoot, 'shoot');
  const shootConfigMap = new Map<string, ShootConfig>(
    shootConfigs.map((cfg) => [cfg.slug, cfg]),
  );

  if (fs.existsSync(shootMediaRoot)) {
    const dirEntries = fs.readdirSync(shootMediaRoot, { withFileTypes: true });
    for (const entry of dirEntries) {
      if (entry.name.startsWith('.') || entry.name === '.gitkeep') continue;
      const entryAbs = path.join(shootMediaRoot, entry.name);
      if (entry.isSymbolicLink() || fs.lstatSync(entryAbs).isSymbolicLink()) continue;
      if (!entry.isDirectory()) continue;
      if (entry.name === EXAMPLE_SHOOT_SLUG) continue;

      if (!isValidSlug(entry.name)) {
        invalidShootDirectories.push(entry.name);
        warnings.push(
          `Skipped shoot folder "${entry.name}": slug must match lowercase letters, numbers, and hyphens.`,
        );
        continue;
      }

      if (!shootConfigMap.has(entry.name)) {
        awaitingMetadataShoots.push(entry.name);
      }
    }
  }
  awaitingMetadataShoots.sort(naturalCompare);

  const publishedShoots: ShootItem[] = [];
  let draftShootsCount = 0;
  let shootAssetsCount = 0;
  let nextId = 1000;

  for (let shootIdx = 0; shootIdx < shootConfigs.length; shootIdx++) {
    const cfg = shootConfigs[shootIdx];
    const shootBaseRel = path.posix.join('shoot', cfg.slug);
    const photos = scanFlatSection(
      mediaRoot,
      path.join(shootBaseRel, 'photos'),
      'shoot_photo',
      ['media', 'shoot', cfg.slug, 'photos'],
      unsupportedFiles,
    );
    const videos = scanFlatSection(
      mediaRoot,
      path.join(shootBaseRel, 'videos'),
      'shoot_video',
      ['media', 'shoot', cfg.slug, 'videos'],
      unsupportedFiles,
    );
    const posters = scanFlatSection(
      mediaRoot,
      path.join(shootBaseRel, 'posters'),
      'shoot_poster',
      ['media', 'shoot', cfg.slug, 'posters'],
      unsupportedFiles,
    );

    shootAssetsCount += photos.length + videos.length + posters.length;

    let coverPublicPath: string | null = null;
    if (cfg.cover) {
      const matchedPoster = matchConfiguredFilename(cfg.cover, posters);
      const matchedPhoto = matchedPoster ?? matchConfiguredFilename(cfg.cover, photos);
      if (!matchedPhoto) {
        warnings.push(
          `Shoot "${cfg.slug}" cover "${cfg.cover}" was not found in posters/ or photos/.`,
        );
      } else {
        coverPublicPath = matchedPhoto.publicPath;
      }
    } else if (posters.length === 1) {
      coverPublicPath = posters[0].publicPath;
    } else if (photos.length > 0 && posters.length === 0) {
      coverPublicPath = photos[0].publicPath;
    }

    const explicitPhotoMap = new Map<string, { order: number; alt: string; caption: string }>();
    cfg.photos.forEach((item, idx) => {
      const matched = matchConfiguredFilename(item.file, photos);
      if (!matched) {
        warnings.push(
          `Shoot "${cfg.slug}" photo "${item.file}" was not found in public/media/shoot/${cfg.slug}/photos/.`,
        );
        return;
      }
      if (!explicitPhotoMap.has(matched.publicPath)) {
        explicitPhotoMap.set(matched.publicPath, {
          order: idx,
          alt: item.alt,
          caption: item.caption,
        });
      }
    });

    let photoExtraIdx = 0;
    const mappedPhotos: MediaItem[] = photos
      .map((photo) => {
        const explicit = explicitPhotoMap.get(photo.publicPath);
        return {
          id: nextId++,
          publicPath: photo.publicPath,
          filename: photo.filename,
          mediaKind: photo.mediaKind,
          section: 'shoot_photo',
          altText: explicit?.alt ?? '',
          caption: explicit?.caption ?? '',
          posterPath: null,
          sortOrder: explicit ? explicit.order : cfg.photos.length + photoExtraIdx++,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

    const explicitVideoMap = new Map<
      string,
      { order: number; poster: string; alt: string; caption: string }
    >();
    cfg.videos.forEach((item, idx) => {
      const matched = matchConfiguredFilename(item.file, videos);
      if (!matched) {
        warnings.push(
          `Shoot "${cfg.slug}" video "${item.file}" was not found in public/media/shoot/${cfg.slug}/videos/.`,
        );
        return;
      }
      if (!explicitVideoMap.has(matched.publicPath)) {
        explicitVideoMap.set(matched.publicPath, {
          order: idx,
          poster: item.poster,
          alt: item.alt,
          caption: item.caption,
        });
      }
    });

    const postersByStem = new Map<string, ScannedFile>();
    for (const poster of posters) {
      const stem = path.basename(poster.filename, path.extname(poster.filename)).toLowerCase();
      if (!postersByStem.has(stem)) {
        postersByStem.set(stem, poster);
      }
    }

    let videoExtraIdx = 0;
    const mappedVideos: MediaItem[] = videos
      .map((video) => {
        const explicit = explicitVideoMap.get(video.publicPath);
        let resolvedPoster: string | null = null;
        if (explicit?.poster) {
          const matchedPoster = matchConfiguredFilename(explicit.poster, posters);
          if (matchedPoster) {
            resolvedPoster = matchedPoster.publicPath;
          } else {
            warnings.push(
              `Shoot "${cfg.slug}" video "${video.filename}" poster "${explicit.poster}" was not found in posters/.`,
            );
          }
        } else {
          const stem = path.basename(video.filename, path.extname(video.filename)).toLowerCase();
          resolvedPoster = postersByStem.get(stem)?.publicPath ?? null;
        }

        return {
          id: nextId++,
          publicPath: video.publicPath,
          filename: video.filename,
          mediaKind: video.mediaKind,
          section: 'shoot_video',
          altText: explicit?.alt ?? '',
          caption: explicit?.caption ?? '',
          posterPath: resolvedPoster,
          sortOrder: explicit ? explicit.order : cfg.videos.length + videoExtraIdx++,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

    if (!cfg.published) {
      draftShootsCount++;
      continue;
    }

    publishedShoots.push({
      id: shootIdx + 1,
      slug: cfg.slug,
      title: cfg.title,
      category: cfg.category,
      year: cfg.year,
      role: cfg.role,
      description: cfg.description,
      coverPath: coverPublicPath,
      sortOrder: cfg.displayOrder,
      photos: mappedPhotos,
      videos: mappedVideos,
    });
  }

  publishedShoots.sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      b.year.localeCompare(a.year) ||
      a.title.localeCompare(b.title),
  );

  const site: SiteSettingsView = {
    siteName: siteConfig.siteName,
    professionalTitle: siteConfig.professionalTitle || 'Cinematographer & Video Editor',
    location: siteConfig.location,
    bio: siteConfig.bio,
    availabilityNote: siteConfig.availabilityNote,
    skills: siteConfig.skills,
    experience: siteConfig.experience,
    collaborators: resolvedCollaborators.map(({ name, logoPath: cLogo, url }) => ({
      name,
      logoPath: cLogo,
      url,
    })),
    contactEmail: siteConfig.contact.email,
    contactPhone: siteConfig.contact.phone,
    whatsapp: siteConfig.contact.whatsapp,
    representation: siteConfig.contact.representation,
    socialLinks: siteConfig.contact.socials.filter((item) => item.url.trim().length > 0),
    logoPath,
    faviconPath,
    portraitMedia,
    heroMedia,
    heroPosterPath: selectedHeroPoster?.publicPath ?? heroMedia?.posterPath ?? null,
    showreelMedia,
    showreelPosterPath: selectedShowreelPoster?.publicPath ?? showreelMedia?.posterPath ?? null,
  };

  const totalAssetsFound =
    brandFiles.length +
    profileFiles.length +
    collaboratorFiles.length +
    heroFiles.length +
    photographyFiles.length +
    showreelFiles.length +
    shootAssetsCount;

  return {
    catalog: {
      site,
      shoots: publishedShoots,
      photography,
    },
    report: {
      mediaRoot,
      contentRoot,
      totalAssetsFound,
      photographyCount: photography.length,
      publishedShootsCount: publishedShoots.length,
      draftShootsCount,
      collaboratorsCount: resolvedCollaborators.length,
      heroSelected: selectedHero?.publicPath ?? null,
      showreelSelected: selectedShowreel?.publicPath ?? null,
      awaitingMetadataShoots,
      invalidShootDirectories,
      unsupportedFiles,
      warnings,
    },
  };
}

export function syncPortfolioMedia(options: SyncOptions = {}): SyncReport {
  return scanPortfolioCatalog(options).report;
}
