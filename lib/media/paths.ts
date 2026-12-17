import fs from 'node:fs';
import path from 'node:path';
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, type MediaKind } from './constants';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const naturalCollator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= 100 && SLUG_PATTERN.test(slug);
}

export function naturalCompare(a: string, b: string): number {
  const result = naturalCollator.compare(a, b);
  if (result !== 0) return result;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function getMediaKindFromFilename(filename: string): MediaKind | null {
  const ext = path.extname(filename).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

export function toSafePublicUrl(segments: string[]): string {
  const cleanSegments = segments.filter((segment) => segment.length > 0);
  return '/' + cleanSegments.map((segment) => encodeURIComponent(segment)).join('/');
}

export function isPathInsideRoot(rootDir: string, candidatePath: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(candidatePath);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function resolveInsideRoot(rootDir: string, ...segments: string[]): string {
  for (const segment of segments) {
    if (segment.includes('\0') || path.isAbsolute(segment)) {
      throw new Error(`Unsafe path segment "${segment}" outside allowed media root.`);
    }
  }

  const candidate = path.resolve(rootDir, ...segments);
  if (!isPathInsideRoot(rootDir, candidate)) {
    throw new Error(`Resolved path "${candidate}" escapes allowed media root "${rootDir}".`);
  }

  if (fs.existsSync(rootDir) && fs.existsSync(candidate)) {
    const realRoot = fs.realpathSync(rootDir);
    const realTarget = fs.realpathSync(candidate);
    if (!isPathInsideRoot(realRoot, realTarget)) {
      throw new Error(`Real path "${realTarget}" escapes allowed media root "${realRoot}".`);
    }
    return realTarget;
  }

  return candidate;
}

export function matchConfiguredFilename(
  configuredValue: string,
  candidates: Array<{ filename: string; publicPath: string }>,
): { filename: string; publicPath: string } | null {
  const trimmed = configuredValue.trim();
  if (!trimmed) return null;

  if (trimmed.includes('..') || trimmed.includes('\\')) {
    throw new Error(`Invalid media reference "${configuredValue}": path traversal is not allowed.`);
  }

  const base = path.posix.basename(trimmed);
  const exactPublic = candidates.find((c) => c.publicPath === trimmed);
  if (exactPublic) return exactPublic;

  const exactName = candidates.find((c) => c.filename === base);
  if (exactName) return exactName;

  return null;
}
