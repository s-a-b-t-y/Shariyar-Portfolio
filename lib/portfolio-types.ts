export interface SocialLink {
  label: string;
  url: string;
}

export interface ExperienceItem {
  role: string;
  organization: string;
  period: string;
}

export interface CollaboratorItem {
  name: string;
  logoPath: string;
  url: string;
}

export interface MediaItem {
  id: number;
  publicPath: string;
  filename: string;
  mediaKind: 'image' | 'video';
  section: string;
  altText: string;
  caption: string;
  posterPath: string | null;
  sortOrder: number;
}

export interface ShootItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  coverPath: string | null;
  sortOrder: number;
  photos: MediaItem[];
  videos: MediaItem[];
}

export interface SiteSettingsView {
  siteName: string;
  professionalTitle: string;
  location: string;
  bio: string;
  availabilityNote: string;
  skills: string[];
  experience: ExperienceItem[];
  collaborators: CollaboratorItem[];
  contactEmail: string;
  contactPhone: string;
  whatsapp: string;
  representation: string;
  socialLinks: SocialLink[];
  logoPath: string | null;
  faviconPath: string | null;
  portraitMedia: MediaItem | null;
  heroMedia: MediaItem | null;
  heroPosterPath: string | null;
  showreelMedia: MediaItem | null;
  showreelPosterPath: string | null;
}

export interface PortfolioCatalogData {
  site: SiteSettingsView;
  shoots: ShootItem[];
  photography: MediaItem[];
}
