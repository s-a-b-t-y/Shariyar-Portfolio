import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { createDatabaseClient } from '../db/client';
import { mediaAssets, shoots, siteSettings } from '../db/schema';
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
  databasePath: string;
  mediaRoot: string;
  contentRoot: string;
  assetsAdded: number;
  assetsUpdated: number;
  assetsUnchanged: number;
  assetsMarkedUnavailable: number;
  shootsUpserted: number;
  awaitingMetadataShoots: string[];
  invalidShootDirectories: string[];
  unsupportedFiles: UnsupportedFileReport[];
  warnings: string[];
}

export interface SyncOptions {
  mediaRoot?: string;
  contentRoot?: string;
  databasePath?: string;
}

interface PreparedAssetRecord {
  publicPath: string;
  filename: string;
  mediaKind: MediaKind;
  section: MediaSection;
  shootSlug: string | null;
  altText: string;
  caption: string;
  posterPath: string | null;
  sortOrder: number;
  isSelected: boolean;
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

export function syncPortfolioMedia(options: SyncOptions = {}): SyncReport {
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

  const preparedAssets: PreparedAssetRecord[] = [];

  brandFiles.forEach((file, index) => {
    const isLogo = selectedLogo?.publicPath === file.publicPath;
    const isFavicon = selectedFavicon?.publicPath === file.publicPath;
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'brand',
      shootSlug: null,
      altText: isLogo && siteConfig.siteName ? `${siteConfig.siteName} logo` : '',
      caption: '',
      posterPath: null,
      sortOrder: index,
      isSelected: isLogo || isFavicon,
    });
  });

  profileFiles.forEach((file, index) => {
    const isSelected = selectedPortrait?.publicPath === file.publicPath;
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'profile',
      shootSlug: null,
      altText:
        isSelected && siteConfig.media.portrait.alt
          ? siteConfig.media.portrait.alt
          : isSelected && siteConfig.siteName
            ? `${siteConfig.siteName} portrait`
            : '',
      caption: '',
      posterPath: null,
      sortOrder: index,
      isSelected,
    });
  });

  const resolvedCollaborators: Array<{ name: string; logoPath: string; url: string; order: number }> = [];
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
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'collaborator',
      shootSlug: null,
      altText: derivedName,
      caption: '',
      posterPath: null,
      sortOrder: order,
      isSelected: true,
    });
    resolvedCollaborators.push({
      name: derivedName,
      logoPath: file.publicPath,
      url: explicit?.url ?? '',
      order,
    });
  }
  resolvedCollaborators.sort((a, b) => a.order - b.order);

  heroFiles.forEach((file, index) => {
    const isSelected = selectedHero?.publicPath === file.publicPath;
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'hero',
      shootSlug: null,
      altText: isSelected ? siteConfig.media.hero.alt : '',
      caption: '',
      posterPath:
        isSelected && file.mediaKind === 'video'
          ? (selectedHeroPoster?.publicPath ?? null)
          : null,
      sortOrder: index,
      isSelected,
    });
  });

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

  const configuredCount = siteConfig.photography.length;
  let naturalPhotoOffset = 0;
  for (const file of photographyFiles) {
    const explicit = photoConfigByPath.get(file.publicPath);
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'photography',
      shootSlug: null,
      altText: explicit?.alt ?? '',
      caption: explicit?.caption ?? '',
      posterPath: null,
      sortOrder: explicit ? explicit.order : configuredCount + naturalPhotoOffset++,
      isSelected: true,
    });
  }

  showreelFiles.forEach((file, index) => {
    const isSelected = selectedShowreel?.publicPath === file.publicPath;
    preparedAssets.push({
      publicPath: file.publicPath,
      filename: file.filename,
      mediaKind: file.mediaKind,
      section: 'showreel',
      shootSlug: null,
      altText: isSelected ? siteConfig.media.showreel.alt : '',
      caption: isSelected ? siteConfig.media.showreel.caption : '',
      posterPath:
        isSelected && file.mediaKind === 'video'
          ? (selectedShowreelPoster?.publicPath ?? null)
          : null,
      sortOrder: index,
      isSelected: isSelected || selectedShowreelPoster?.publicPath === file.publicPath,
    });
  });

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

  const preparedShoots: Array<{
    config: ShootConfig;
    coverPublicPath: string | null;
  }> = [];

  for (const cfg of shootConfigs) {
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

    posters.forEach((poster, idx) => {
      preparedAssets.push({
        publicPath: poster.publicPath,
        filename: poster.filename,
        mediaKind: poster.mediaKind,
        section: 'shoot_poster',
        shootSlug: cfg.slug,
        altText: '',
        caption: '',
        posterPath: null,
        sortOrder: idx,
        isSelected: coverPublicPath === poster.publicPath,
      });
    });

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
    for (const photo of photos) {
      const explicit = explicitPhotoMap.get(photo.publicPath);
      preparedAssets.push({
        publicPath: photo.publicPath,
        filename: photo.filename,
        mediaKind: photo.mediaKind,
        section: 'shoot_photo',
        shootSlug: cfg.slug,
        altText: explicit?.alt ?? '',
        caption: explicit?.caption ?? '',
        posterPath: null,
        sortOrder: explicit ? explicit.order : cfg.photos.length + photoExtraIdx++,
        isSelected: coverPublicPath === photo.publicPath,
      });
    }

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
    for (const video of videos) {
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

      preparedAssets.push({
        publicPath: video.publicPath,
        filename: video.filename,
        mediaKind: video.mediaKind,
        section: 'shoot_video',
        shootSlug: cfg.slug,
        altText: explicit?.alt ?? '',
        caption: explicit?.caption ?? '',
        posterPath: resolvedPoster,
        sortOrder: explicit ? explicit.order : cfg.videos.length + videoExtraIdx++,
        isSelected: true,
      });
    }

    preparedShoots.push({ config: cfg, coverPublicPath });
  }

  const { db, sqlite, dbPath } = createDatabaseClient(options.databasePath);
  const now = new Date().toISOString();

  let assetsAdded = 0;
  let assetsUpdated = 0;
  let assetsUnchanged = 0;
  let assetsMarkedUnavailable = 0;
  let shootsUpserted = 0;

  try {
    db.transaction((tx) => {
      const siteValues = {
        id: 1,
        siteName: siteConfig.siteName,
        professionalTitle: siteConfig.professionalTitle,
        location: siteConfig.location,
        bio: siteConfig.bio,
        availabilityNote: siteConfig.availabilityNote,
        skills: JSON.stringify(siteConfig.skills),
        experience: JSON.stringify(siteConfig.experience),
        collaborators: JSON.stringify(
          resolvedCollaborators.map(({ name, logoPath, url }) => ({
            name,
            logoPath,
            url,
          })),
        ),
        contactEmail: siteConfig.contact.email,
        contactPhone: siteConfig.contact.phone,
        whatsapp: siteConfig.contact.whatsapp,
        representation: siteConfig.contact.representation,
        socialLinks: JSON.stringify(siteConfig.contact.socials),
        logoPath: selectedLogo?.publicPath ?? null,
        faviconPath: selectedFavicon?.publicPath ?? null,
        portraitPath: selectedPortrait?.publicPath ?? null,
        heroMediaPath: selectedHero?.publicPath ?? null,
        heroPosterPath: selectedHeroPoster?.publicPath ?? null,
        showreelPath: selectedShowreel?.publicPath ?? null,
        showreelPosterPath: selectedShowreelPoster?.publicPath ?? null,
        updatedAt: now,
      };

      const existingSite = tx.select().from(siteSettings).where(eq(siteSettings.id, 1)).get();
      if (!existingSite) {
        tx.insert(siteSettings).values(siteValues).run();
      } else {
        tx.update(siteSettings).set(siteValues).where(eq(siteSettings.id, 1)).run();
      }

      const existingShoots = tx.select().from(shoots).all();
      const existingShootsBySlug = new Map(existingShoots.map((s) => [s.slug, s]));
      const shootIdBySlug = new Map<string, number>();

      for (const item of preparedShoots) {
        const { config: cfg, coverPublicPath } = item;
        const status = cfg.published ? 'published' : 'draft';
        const existing = existingShootsBySlug.get(cfg.slug);

        if (!existing) {
          const inserted = tx
            .insert(shoots)
            .values({
              slug: cfg.slug,
              title: cfg.title,
              category: cfg.category,
              year: cfg.year,
              role: cfg.role,
              description: cfg.description,
              coverPath: coverPublicPath,
              sortOrder: cfg.displayOrder,
              status,
              updatedAt: now,
            })
            .returning({ id: shoots.id })
            .get();
          shootIdBySlug.set(cfg.slug, inserted.id);
          shootsUpserted++;
        } else {
          shootIdBySlug.set(cfg.slug, existing.id);
          const changed =
            existing.title !== cfg.title ||
            existing.category !== cfg.category ||
            existing.year !== cfg.year ||
            existing.role !== cfg.role ||
            existing.description !== cfg.description ||
            existing.coverPath !== coverPublicPath ||
            existing.sortOrder !== cfg.displayOrder ||
            existing.status !== status;

          if (changed) {
            tx.update(shoots)
              .set({
                title: cfg.title,
                category: cfg.category,
                year: cfg.year,
                role: cfg.role,
                description: cfg.description,
                coverPath: coverPublicPath,
                sortOrder: cfg.displayOrder,
                status,
                updatedAt: now,
              })
              .where(eq(shoots.id, existing.id))
              .run();
            shootsUpserted++;
          }
        }
      }

      const activeSlugs = new Set(preparedShoots.map((s) => s.config.slug));
      for (const existing of existingShoots) {
        if (!activeSlugs.has(existing.slug) && existing.status === 'published') {
          tx.update(shoots)
            .set({ status: 'draft', updatedAt: now })
            .where(eq(shoots.id, existing.id))
            .run();
        }
      }

      const existingAssets = tx.select().from(mediaAssets).all();
      const existingByPath = new Map(existingAssets.map((a) => [a.publicPath, a]));
      const seenPublicPaths = new Set<string>();

      for (const asset of preparedAssets) {
        seenPublicPaths.add(asset.publicPath);
        const shootId = asset.shootSlug
          ? (shootIdBySlug.get(asset.shootSlug) ?? null)
          : null;
        const existing = existingByPath.get(asset.publicPath);

        if (!existing) {
          tx.insert(mediaAssets)
            .values({
              publicPath: asset.publicPath,
              filename: asset.filename,
              mediaKind: asset.mediaKind,
              section: asset.section,
              shootId,
              altText: asset.altText,
              caption: asset.caption,
              posterPath: asset.posterPath,
              sortOrder: asset.sortOrder,
              available: true,
              isSelected: asset.isSelected,
              createdAt: now,
              updatedAt: now,
            })
            .run();
          assetsAdded++;
        } else {
          const changed =
            existing.filename !== asset.filename ||
            existing.mediaKind !== asset.mediaKind ||
            existing.section !== asset.section ||
            existing.shootId !== shootId ||
            existing.altText !== asset.altText ||
            existing.caption !== asset.caption ||
            existing.posterPath !== asset.posterPath ||
            existing.sortOrder !== asset.sortOrder ||
            existing.available !== true ||
            existing.isSelected !== asset.isSelected;

          if (changed) {
            tx.update(mediaAssets)
              .set({
                filename: asset.filename,
                mediaKind: asset.mediaKind,
                section: asset.section,
                shootId,
                altText: asset.altText,
                caption: asset.caption,
                posterPath: asset.posterPath,
                sortOrder: asset.sortOrder,
                available: true,
                isSelected: asset.isSelected,
                updatedAt: now,
              })
              .where(eq(mediaAssets.id, existing.id))
              .run();
            assetsUpdated++;
          } else {
            assetsUnchanged++;
          }
        }
      }

      for (const existing of existingAssets) {
        if (!seenPublicPaths.has(existing.publicPath) && existing.available) {
          tx.update(mediaAssets)
            .set({
              available: false,
              isSelected: false,
              updatedAt: now,
            })
            .where(eq(mediaAssets.id, existing.id))
            .run();
          assetsMarkedUnavailable++;
        }
      }
    });
  } finally {
    sqlite.close();
  }

  return {
    databasePath: dbPath,
    mediaRoot,
    contentRoot,
    assetsAdded,
    assetsUpdated,
    assetsUnchanged,
    assetsMarkedUnavailable,
    shootsUpserted,
    awaitingMetadataShoots,
    invalidShootDirectories,
    unsupportedFiles,
    warnings,
  };
}
