export const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
]);

export const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv']);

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
