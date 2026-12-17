import type {
  MediaItem,
  PortfolioCatalogData,
  ShootItem,
  SiteSettingsView,
} from '../portfolio-types';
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
