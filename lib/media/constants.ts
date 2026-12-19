export const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
]);

export const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mp5',
  '.m4v',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.wmv',
  '.flv',
  '.f4v',
  '.mpeg',
  '.mpg',
  '.3gp',
  '.3g2',
  '.ts',
  '.mts',
  '.m2ts',
  '.ogv',
  '.vob',
  '.asf',
  '.divx',
  '.rmvb',
  '.mxf',
]);

export const VIDEO_FORMAT_SUMMARY = '.mp4, .mp5, .mov, .m4v, .webm, .mkv, .avi, .wmv, .flv, .mpeg, .mpg, .3gp, .ts, .mts, .m2ts, .ogv, .vob, .mxf';
export const VIDEO_ACCEPT_ATTR = `${Array.from(VIDEO_EXTENSIONS).join(',')},video/*`;

export const EXAMPLE_SHOOT_SLUG = 'example-shoot';
export const EXAMPLE_SHOOT_JSON = 'example.json';

export type MediaKind = 'image' | 'video';

export type MediaSection =
  | 'brand'
  | 'profile'
  | 'collaborator'
  | 'hero'
  | 'photography'
  | 'showreel'
  | 'shoot_photo'
  | 'shoot_video'
  | 'shoot_poster';

export const ALLOWED_KINDS_BY_SECTION: Record<MediaSection, readonly MediaKind[]> = {
  brand: ['image'],
  profile: ['image'],
  collaborator: ['image'],
  hero: ['image', 'video'],
  photography: ['image'],
  showreel: ['video', 'image'],
  shoot_photo: ['image'],
  shoot_video: ['video'],
  shoot_poster: ['image'],
};
