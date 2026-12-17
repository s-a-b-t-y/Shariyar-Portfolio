import type { MediaItem } from './portfolio-types';

export type PhotographyFilterKey = 'all' | 'portrait' | 'on-set' | 'location-still';

export interface ParsedPhotographyProject {
  item: MediaItem;
  title: string;
  seriesLabel: string;
  description: string;
  filterKey: Exclude<PhotographyFilterKey, 'all'>;
  objectPosition: string;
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

export function resolvePhotographyFocalPosition(
  item: Pick<MediaItem, 'filename' | 'altText' | 'caption'>,
  filterKey: Exclude<PhotographyFilterKey, 'all'>,
): string {
  const haystack = `${item.filename} ${item.altText} ${item.caption}`.toLowerCase();

  if (haystack.includes('cafe-table') || haystack.includes('ceramic')) {
    return '50% 62%';
  }
  if (haystack.includes('green-screen') || haystack.includes('chroma')) {
    return '50% 56%';
  }
  if (haystack.includes('lcd') || haystack.includes('frame within frame')) {
    return '50% 52%';
  }
  if (haystack.includes('crimson') || haystack.includes('bamboo') || haystack.includes('pine')) {
    return '50% 20%';
  }
  if (haystack.includes('bridge') || haystack.includes('scouting portrait')) {
    return '50% 22%';
  }
  if (haystack.includes('ronin') || haystack.includes('corridor')) {
    return '50% 38%';
  }
  if (filterKey === 'portrait') {
    return '50% 20%';
  }
  if (filterKey === 'location-still') {
    return '50% 45%';
  }
  return '50% 46%';
}

export const PHOTOGRAPHY_SERIES_OPTIONS = [
  'Portrait',
  'On Set',
  'Location',
  'Still Life',
  'Post-Production',
] as const;

export type PhotographySeriesLabel = (typeof PHOTOGRAPHY_SERIES_OPTIONS)[number];

const KNOWN_SERIES_LOOKUP = new Map<string, PhotographySeriesLabel>(
  PHOTOGRAPHY_SERIES_OPTIONS.map((label) => [label.toLowerCase(), label]),
);

export function formatPhotographyCaption(series: string, description: string): string {
  const cleanSeries = series.trim() || 'On Set';
  const cleanDescription = description.trim();
  return cleanDescription ? `${cleanSeries} · ${cleanDescription}` : cleanSeries;
}

export function splitPhotographyCaption(caption: string): {
  series: string;
  description: string;
} {
  const rawCaption = caption.trim();
  if (!rawCaption) {
    return { series: 'On Set', description: '' };
  }
  const separatorIdx = rawCaption.indexOf('·');
  if (separatorIdx !== -1) {
    return {
      series: rawCaption.slice(0, separatorIdx).trim() || 'On Set',
      description: rawCaption.slice(separatorIdx + 1).trim(),
    };
  }
  const matchedSeries = KNOWN_SERIES_LOOKUP.get(rawCaption.toLowerCase());
  if (matchedSeries) {
    return { series: matchedSeries, description: '' };
  }
  return { series: 'Selected Frame', description: rawCaption };
}

export function parsePhotographyProject(item: MediaItem): ParsedPhotographyProject {
  const title = item.altText.trim() || formatFilenameFallbackTitle(item.filename) || 'Untitled Frame';
  const rawCaption = item.caption.trim();
  const separatorIdx = rawCaption.indexOf('·');

  if (separatorIdx !== -1) {
    const seriesLabel = rawCaption.slice(0, separatorIdx).trim() || 'Selected Work';
    const description = rawCaption.slice(separatorIdx + 1).trim();
    const filterKey = classifySeriesKey(seriesLabel);
    return {
      item,
      title,
      seriesLabel,
      description,
      filterKey,
      objectPosition: resolvePhotographyFocalPosition(item, filterKey),
    };
  }

  const knownSeries = KNOWN_SERIES_LOOKUP.get(rawCaption.toLowerCase());
  if (knownSeries) {
    const filterKey = classifySeriesKey(knownSeries);
    return {
      item,
      title,
      seriesLabel: knownSeries,
      description: '',
      filterKey,
      objectPosition: resolvePhotographyFocalPosition(item, filterKey),
    };
  }

  return {
    item,
    title,
    seriesLabel: 'Selected Frame',
    description: rawCaption,
    filterKey: 'on-set',
    objectPosition: resolvePhotographyFocalPosition(item, 'on-set'),
  };
}

export function filterPhotographyProjects(
  projects: ParsedPhotographyProject[],
  filter: PhotographyFilterKey,
): ParsedPhotographyProject[] {
  if (filter === 'all') return projects;
  return projects.filter((entry) => entry.filterKey === filter);
}
