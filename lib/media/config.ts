import fs from 'node:fs';
import path from 'node:path';
import { EXAMPLE_SHOOT_JSON, EXAMPLE_SHOOT_SLUG } from './constants';
import { isValidSlug } from './paths';

export interface SocialLinkConfig {
  label: string;
  url: string;
}

export interface ConfiguredMediaItem {
  file: string;
  alt: string;
  caption: string;
}

export interface ConfiguredVideoItem {
  file: string;
  poster: string;
  alt: string;
  caption: string;
}

export interface ExperienceConfigItem {
  role: string;
  organization: string;
  period: string;
}

export interface CollaboratorConfigItem {
  name: string;
  file: string;
  url: string;
}

export interface SiteConfig {
  siteName: string;
  professionalTitle: string;
  location: string;
  bio: string;
  availabilityNote: string;
  skills: string[];
  experience: ExperienceConfigItem[];
  collaborators: CollaboratorConfigItem[];
  contact: {
    email: string;
    phone: string;
    whatsapp: string;
    representation: string;
    socials: SocialLinkConfig[];
  };
  media: {
    logo: string;
    favicon: string;
    portrait: {
      file: string;
      alt: string;
    };
    hero: {
      file: string;
      poster: string;
      alt: string;
    };
    showreel: {
      file: string;
      poster: string;
      title: string;
      alt: string;
      caption: string;
    };
  };
  photography: ConfiguredMediaItem[];
}

export interface ShootConfig {
  slug: string;
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  cover: string;
  displayOrder: number;
  published: boolean;
  videos: ConfiguredVideoItem[];
  photos: ConfiguredMediaItem[];
}

function asString(value: unknown, fieldName: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new Error(`Expected string for "${fieldName}".`);
  }
  return value.trim();
}

function asRecord(value: unknown, fieldName: string): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected object for "${fieldName}".`);
  }
  return value as Record<string, unknown>;
}

function validateSafeRelativeRef(ref: string, fieldName: string): string {
  if (!ref) return '';
  if (ref.includes('..') || ref.includes('\\') || ref.includes('\0')) {
    throw new Error(`Unsafe media reference in "${fieldName}": "${ref}".`);
  }
  return ref;
}

function parseMediaItems(raw: unknown, fieldName: string): ConfiguredMediaItem[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Expected array for "${fieldName}".`);
  }
  return raw.map((entry, idx) => {
    if (typeof entry === 'string') {
      const file = validateSafeRelativeRef(entry.trim(), `${fieldName}[${idx}]`);
      if (!file) throw new Error(`Empty media entry at "${fieldName}[${idx}]".`);
      return { file, alt: '', caption: '' };
    }
    const obj = asRecord(entry, `${fieldName}[${idx}]`);
    const file = validateSafeRelativeRef(
      asString(obj.file, `${fieldName}[${idx}].file`),
      `${fieldName}[${idx}].file`,
    );
    if (!file) {
      throw new Error(`Missing "file" in "${fieldName}[${idx}]".`);
    }
    return {
      file,
      alt: asString(obj.alt, `${fieldName}[${idx}].alt`),
      caption: asString(obj.caption, `${fieldName}[${idx}].caption`),
    };
  });
}

function parseVideoItems(raw: unknown, fieldName: string): ConfiguredVideoItem[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Expected array for "${fieldName}".`);
  }
  return raw.map((entry, idx) => {
    if (typeof entry === 'string') {
      const file = validateSafeRelativeRef(entry.trim(), `${fieldName}[${idx}]`);
      if (!file) throw new Error(`Empty video entry at "${fieldName}[${idx}]".`);
      return { file, poster: '', alt: '', caption: '' };
    }
    const obj = asRecord(entry, `${fieldName}[${idx}]`);
    const file = validateSafeRelativeRef(
      asString(obj.file, `${fieldName}[${idx}].file`),
      `${fieldName}[${idx}].file`,
    );
    if (!file) {
      throw new Error(`Missing "file" in "${fieldName}[${idx}]".`);
    }
    return {
      file,
      poster: validateSafeRelativeRef(
        asString(obj.poster, `${fieldName}[${idx}].poster`),
        `${fieldName}[${idx}].poster`,
      ),
      alt: asString(obj.alt, `${fieldName}[${idx}].alt`),
      caption: asString(obj.caption, `${fieldName}[${idx}].caption`),
    };
  });
}

function parseSkills(raw: unknown, fieldName: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Expected array for "${fieldName}".`);
  }
  return raw
    .map((entry, idx) => asString(entry, `${fieldName}[${idx}]`))
    .filter((entry) => entry.length > 0);
}

function parseExperience(raw: unknown, fieldName: string): ExperienceConfigItem[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Expected array for "${fieldName}".`);
  }
  return raw
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const role = entry.trim();
        return role ? { role, organization: '', period: '' } : null;
      }
      const obj = asRecord(entry, `${fieldName}[${idx}]`);
      const role = asString(obj.role, `${fieldName}[${idx}].role`);
      const organization = asString(obj.organization, `${fieldName}[${idx}].organization`);
      const period = asString(obj.period, `${fieldName}[${idx}].period`);
      if (!role && !organization) return null;
      return { role, organization, period };
    })
    .filter((entry): entry is ExperienceConfigItem => entry !== null);
}

function parseCollaborators(raw: unknown, fieldName: string): CollaboratorConfigItem[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Expected array for "${fieldName}".`);
  }
  return raw
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const file = validateSafeRelativeRef(entry.trim(), `${fieldName}[${idx}]`);
        return file ? { name: '', file, url: '' } : null;
      }
      const obj = asRecord(entry, `${fieldName}[${idx}]`);
      const file = validateSafeRelativeRef(
        asString(obj.file, `${fieldName}[${idx}].file`),
        `${fieldName}[${idx}].file`,
      );
      if (!file) return null;
      return {
        name: asString(obj.name, `${fieldName}[${idx}].name`),
        file,
        url: asString(obj.url, `${fieldName}[${idx}].url`),
      };
    })
    .filter((entry): entry is CollaboratorConfigItem => entry !== null);
}

export function loadSiteConfig(siteJsonPath: string): SiteConfig {
  if (!fs.existsSync(siteJsonPath)) {
    return {
      siteName: '',
      professionalTitle: 'Cinematographer & Video Editor',
      location: '',
      bio: '',
      availabilityNote: '',
      skills: [],
      experience: [],
      collaborators: [],
      contact: {
        email: '',
        phone: '',
        whatsapp: '',
        representation: '',
        socials: [],
      },
      media: {
        logo: '',
        favicon: '',
        portrait: { file: '', alt: '' },
        hero: { file: '', poster: '', alt: '' },
        showreel: { file: '', poster: '', title: '', alt: '', caption: '' },
      },
      photography: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(siteJsonPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${siteJsonPath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const root = asRecord(parsed, 'site.json');
  const contact = asRecord(root.contact, 'site.json.contact');
  const media = asRecord(root.media, 'site.json.media');
  const portrait = asRecord(media.portrait, 'site.json.media.portrait');
  const hero = asRecord(media.hero, 'site.json.media.hero');
  const showreel = asRecord(media.showreel, 'site.json.media.showreel');

  const rawSocials = Array.isArray(contact.socials) ? contact.socials : [];
  const socials: SocialLinkConfig[] = rawSocials.map((item, idx) => {
    const socialObj = asRecord(item, `site.json.contact.socials[${idx}]`);
    return {
      label: asString(socialObj.label, `site.json.contact.socials[${idx}].label`),
      url: asString(socialObj.url, `site.json.contact.socials[${idx}].url`),
    };
  });

  return {
    siteName: asString(root.siteName, 'site.json.siteName'),
    professionalTitle:
      asString(root.professionalTitle, 'site.json.professionalTitle') ||
      'Cinematographer & Video Editor',
    location: asString(root.location, 'site.json.location'),
    bio: asString(root.bio, 'site.json.bio'),
    availabilityNote: asString(root.availabilityNote, 'site.json.availabilityNote'),
    skills: parseSkills(root.skills, 'site.json.skills'),
    experience: parseExperience(root.experience, 'site.json.experience'),
    collaborators: parseCollaborators(root.collaborators, 'site.json.collaborators'),
    contact: {
      email: asString(contact.email, 'site.json.contact.email'),
      phone: asString(contact.phone, 'site.json.contact.phone'),
      whatsapp: asString(contact.whatsapp, 'site.json.contact.whatsapp'),
      representation: asString(contact.representation, 'site.json.contact.representation'),
      socials,
    },
    media: {
      logo: validateSafeRelativeRef(asString(media.logo, 'site.json.media.logo'), 'site.json.media.logo'),
      favicon: validateSafeRelativeRef(
        asString(media.favicon, 'site.json.media.favicon'),
        'site.json.media.favicon',
      ),
      portrait: {
        file: validateSafeRelativeRef(
          asString(portrait.file, 'site.json.media.portrait.file'),
          'site.json.media.portrait.file',
        ),
        alt: asString(portrait.alt, 'site.json.media.portrait.alt'),
      },
      hero: {
        file: validateSafeRelativeRef(
          asString(hero.file, 'site.json.media.hero.file'),
          'site.json.media.hero.file',
        ),
        poster: validateSafeRelativeRef(
          asString(hero.poster, 'site.json.media.hero.poster'),
          'site.json.media.hero.poster',
        ),
        alt: asString(hero.alt, 'site.json.media.hero.alt'),
      },
      showreel: {
        file: validateSafeRelativeRef(
          asString(showreel.file, 'site.json.media.showreel.file'),
          'site.json.media.showreel.file',
        ),
        poster: validateSafeRelativeRef(
          asString(showreel.poster, 'site.json.media.showreel.poster'),
          'site.json.media.showreel.poster',
        ),
        title: asString(showreel.title, 'site.json.media.showreel.title'),
        alt: asString(showreel.alt, 'site.json.media.showreel.alt'),
        caption: asString(showreel.caption, 'site.json.media.showreel.caption'),
      },
    },
    photography: parseMediaItems(root.photography, 'site.json.photography'),
  };
}

export function loadShootConfigs(shootsDir: string): ShootConfig[] {
  if (!fs.existsSync(shootsDir)) return [];

  const entries = fs.readdirSync(shootsDir, { withFileTypes: true });
  const configs: ShootConfig[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
    if (entry.name === EXAMPLE_SHOOT_JSON) continue;
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;

    const slug = entry.name.slice(0, -'.json'.length);
    if (slug === EXAMPLE_SHOOT_SLUG || slug === 'example') continue;
    if (!isValidSlug(slug)) {
      throw new Error(
        `Invalid shoot metadata filename "${entry.name}". Use lowercase letters, numbers, and hyphens only.`,
      );
    }

    const fullPath = path.join(shootsDir, entry.name);
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (error) {
      throw new Error(
        `Invalid JSON in ${fullPath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const obj = asRecord(parsed, entry.name);
    if (obj.published !== undefined && typeof obj.published !== 'boolean') {
      throw new Error(`Field "published" in ${entry.name} must be a boolean.`);
    }
    const published = obj.published === true;
    const title = asString(obj.title, `${entry.name}.title`) || slug;
    if (published && !asString(obj.title, `${entry.name}.title`)) {
      throw new Error(`Published shoot "${entry.name}" must specify a non-empty "title".`);
    }

    let displayOrder = 0;
    if (obj.displayOrder !== undefined && obj.displayOrder !== null) {
      if (typeof obj.displayOrder !== 'number' || !Number.isFinite(obj.displayOrder)) {
        throw new Error(`Field "displayOrder" in ${entry.name} must be a finite number.`);
      }
      displayOrder = Math.trunc(obj.displayOrder);
    }

    configs.push({
      slug,
      title,
      category: asString(obj.category, `${entry.name}.category`),
      year: asString(obj.year, `${entry.name}.year`),
      role: asString(obj.role, `${entry.name}.role`),
      description: asString(obj.description, `${entry.name}.description`),
      cover: validateSafeRelativeRef(asString(obj.cover, `${entry.name}.cover`), `${entry.name}.cover`),
      displayOrder,
      published,
      videos: parseVideoItems(obj.videos, `${entry.name}.videos`),
      photos: parseMediaItems(obj.photos, `${entry.name}.photos`),
    });
  }

  return configs.sort((a, b) => a.displayOrder - b.displayOrder || a.slug.localeCompare(b.slug));
}
