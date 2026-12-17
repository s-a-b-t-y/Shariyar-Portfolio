import type { MediaItem } from './portfolio-types';

export type PhotographyFilterKey = 'all' | 'portrait' | 'on-set' | 'location-still';

export interface ParsedPhotographyProject {
  item: MediaItem;
  title: string;
  seriesLabel: string;
  description: string;
  filterKey: Exclude<PhotographyFilterKey, 'all'>;
}

function classifySeriesKey(seriesLabel: string): Exclude<PhotographyFilterKey, 'all'> {
  const normalized = seriesLabel.trim().toLowerCase();
  if (normalized.includes('portrait')) return 'portrait';
  if (normalized.includes('location') || normalized.includes('still')) return 'location-still';
  return 'on-set';
}

function formatFilenameFallbackTitle(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/^\d+[-_]?/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function parsePhotographyProject(item: MediaItem): ParsedPhotographyProject {
  const title = item.altText.trim() || formatFilenameFallbackTitle(item.filename) || 'Untitled Frame';
  const rawCaption = item.caption.trim();
  const separatorIdx = rawCaption.indexOf('·');

  if (separatorIdx !== -1) {
    const seriesLabel = rawCaption.slice(0, separatorIdx).trim() || 'Selected Work';
    const description = rawCaption.slice(separatorIdx + 1).trim();
    return {
      item,
      title,
      seriesLabel,
      description,
      filterKey: classifySeriesKey(seriesLabel),
    };
  }

  return {
    item,
    title,
    seriesLabel: 'Selected Frame',
    description: rawCaption,
    filterKey: 'on-set',
  };
}

export function filterPhotographyProjects(
  projects: ParsedPhotographyProject[],
  filter: PhotographyFilterKey,
): ParsedPhotographyProject[] {
  if (filter === 'all') return projects;
  return projects.filter((entry) => entry.filterKey === filter);
}
