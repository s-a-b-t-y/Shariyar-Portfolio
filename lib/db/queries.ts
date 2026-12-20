import type {
  MediaItem,
  PortfolioCatalogData,
  ShootItem,
  SiteSettingsView,
} from '../portfolio-types';
import {
  isBlobStorageEnabled,
  loadBlobManifest,
  mergeBlobManifestIntoCatalog,
} from '../blob-storage';
import { scanPortfolioCatalog } from '../media/sync';

export function getSiteSettings(): SiteSettingsView {
  return scanPortfolioCatalog().catalog.site;
}

export function getPublishedShoots(): ShootItem[] {
  return scanPortfolioCatalog().catalog.shoots;
}

export function getAvailablePhotography(): MediaItem[] {
  return scanPortfolioCatalog().catalog.photography;
}

export function getPortfolioCatalog(): PortfolioCatalogData {
  return scanPortfolioCatalog().catalog;
}

export async function getPortfolioCatalogAsync(): Promise<PortfolioCatalogData> {
  const localCatalog = scanPortfolioCatalog().catalog;
  if (!isBlobStorageEnabled()) {
    return localCatalog;
  }
  const manifest = await loadBlobManifest();
  return mergeBlobManifestIntoCatalog(localCatalog, manifest);
}

export async function getPublishedShootsAsync(): Promise<ShootItem[]> {
  return (await getPortfolioCatalogAsync()).shoots;
}

export async function getAvailablePhotographyAsync(): Promise<MediaItem[]> {
  return (await getPortfolioCatalogAsync()).photography;
}
