'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import type { MediaItem, ShootItem, SiteSettingsView } from '@/lib/portfolio-types';
import { db } from './client';
import { handleFirestoreError, OperationType } from './errors';

export interface FirestorePortfolioSnapshot {
  site: SiteSettingsView | null;
  shoots: ShootItem[];
  photography: MediaItem[];
  hasRemoteData: boolean;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseSocialLinks(value: unknown): Array<{ label: string; url: string }> {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is { label: string; url: string } =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { label?: unknown }).label === 'string' &&
      typeof (item as { url?: unknown }).url === 'string' &&
      (item as { label: string }).label.trim().length > 0 &&
      (item as { url: string }).url.trim().length > 0,
  );
}

function parseSkillsList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );
}

function parseExperienceList(
  value: unknown,
): Array<{ role: string; organization: string; period: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') {
        return item.trim() ? { role: item.trim(), organization: '', period: '' } : null;
      }
      if (typeof item === 'object' && item !== null) {
        const obj = item as Record<string, unknown>;
        const role = asString(obj.role);
        const organization = asString(obj.organization);
        const period = asString(obj.period);
        if (!role && !organization) return null;
        return { role, organization, period };
      }
      return null;
    })
    .filter(
      (entry): entry is { role: string; organization: string; period: string } =>
        entry !== null,
    );
}

function parseCollaboratorList(
  value: unknown,
): Array<{ name: string; logoPath: string; url: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is { name: string; logoPath: string; url: string } =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { logoPath?: unknown }).logoPath === 'string' &&
        (item as { logoPath: string }).logoPath.trim().length > 0,
    )
    .map((item) => ({
      name: asString(item.name),
      logoPath: asString(item.logoPath),
      url: asString(item.url),
    }));
}

export async function fetchFirestorePortfolio(): Promise<FirestorePortfolioSnapshot> {
  // 1. Fetch published site settings singleton
  const settingsPath = 'portfolioSettings/default';
  let settingsData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'portfolioSettings', 'default'));
    if (snap.exists()) {
      const raw = snap.data();
      if (raw.published === true) {
        settingsData = raw;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  // 2. Fetch available media assets
  const assetsPath = 'mediaAssets';
  let rawAssets: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const assetsQuery = query(
      collection(db, assetsPath),
      where('available', '==', true),
      limit(200),
    );
    const snap = await getDocs(assetsQuery);
    rawAssets = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, assetsPath);
  }

  // 3. Fetch published shoots
  const shootsPath = 'shoots';
  let rawShoots: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const shootsQuery = query(
      collection(db, shootsPath),
      where('published', '==', true),
      limit(50),
    );
    const snap = await getDocs(shootsQuery);
    rawShoots = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, shootsPath);
  }

  const assets: Array<MediaItem & { shootSlug: string | null }> = rawAssets
    .map(({ id, data }, index) => ({
      id: index + 1,
      docId: id,
      publicPath: asString(data.publicPath),
      filename: asString(data.filename),
      mediaKind: data.mediaKind === 'video' ? ('video' as const) : ('image' as const),
      section: asString(data.section),
      shootSlug: asOptionalString(data.shootSlug),
      altText: asString(data.altText),
      caption: asString(data.caption),
      posterPath: asOptionalString(data.posterPath),
      sortOrder: asNumber(data.sortOrder, index),
    }))
    .filter((item) => item.publicPath.length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const assetByPath = new Map(assets.map((a) => [a.publicPath, a]));

  const photography = assets.filter((a) => a.section === 'photography');

  const shoots: ShootItem[] = rawShoots
    .map(({ data }, index) => {
      const slug = asString(data.slug);
      const shootAssets = assets.filter((a) => a.shootSlug === slug);
      const photos = shootAssets.filter((a) => a.section === 'shoot_photo');
      const videos = shootAssets.filter((a) => a.section === 'shoot_video');
      const posters = shootAssets.filter((a) => a.section === 'shoot_poster');
      const configuredCover = asOptionalString(data.coverPath);
      const coverPath =
        (configuredCover && assetByPath.has(configuredCover) ? configuredCover : null) ??
        posters[0]?.publicPath ??
        photos[0]?.publicPath ??
        null;

      return {
        id: index + 1,
        slug,
        title: asString(data.title, slug),
        category: asString(data.category),
        year: asString(data.year),
        role: asString(data.role),
        description: asString(data.description),
        coverPath,
        sortOrder: asNumber(data.sortOrder, index),
        photos,
        videos,
      };
    })
    .filter((s) => s.slug.length > 0)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.year.localeCompare(a.year) ||
        a.title.localeCompare(b.title),
    );

  let site: SiteSettingsView | null = null;
  if (settingsData) {
    const portraitPath = asOptionalString(settingsData.portraitPath);
    const heroPath = asOptionalString(settingsData.heroMediaPath);
    const heroPosterPath = asOptionalString(settingsData.heroPosterPath);
    const showreelPath = asOptionalString(settingsData.showreelPath);
    const showreelPosterPath = asOptionalString(settingsData.showreelPosterPath);
    const logoPath = asOptionalString(settingsData.logoPath);
    const faviconPath = asOptionalString(settingsData.faviconPath);

    site = {
      siteName: asString(settingsData.siteName),
      professionalTitle:
        asString(settingsData.professionalTitle) || 'Cinematographer & Video Editor',
      location: asString(settingsData.location),
      bio: asString(settingsData.bio),
      availabilityNote: asString(settingsData.availabilityNote),
      skills: parseSkillsList(settingsData.skills),
      experience: parseExperienceList(settingsData.experience),
      collaborators: parseCollaboratorList(settingsData.collaborators),
      contactEmail: asString(settingsData.contactEmail),
      contactPhone: asString(settingsData.contactPhone),
      whatsapp: asString(settingsData.whatsapp),
      representation: asString(settingsData.representation),
      socialLinks: parseSocialLinks(settingsData.socialLinks),
      logoPath: logoPath && assetByPath.has(logoPath) ? logoPath : logoPath,
      faviconPath: faviconPath && assetByPath.has(faviconPath) ? faviconPath : faviconPath,
      portraitMedia: portraitPath ? assetByPath.get(portraitPath) ?? null : null,
      heroMedia: heroPath ? assetByPath.get(heroPath) ?? null : null,
      heroPosterPath,
      showreelMedia: showreelPath ? assetByPath.get(showreelPath) ?? null : null,
      showreelPosterPath,
    };
  }

  return {
    site,
    shoots,
    photography,
    hasRemoteData: Boolean(settingsData || shoots.length > 0 || photography.length > 0),
  };
}
