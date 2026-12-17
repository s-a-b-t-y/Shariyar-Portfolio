import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const siteSettings = sqliteTable('site_settings', {
  id: integer('id').primaryKey(),
  siteName: text('site_name').notNull().default(''),
  professionalTitle: text('professional_title').notNull().default(''),
  location: text('location').notNull().default(''),
  bio: text('bio').notNull().default(''),
  availabilityNote: text('availability_note').notNull().default(''),
  skills: text('skills').notNull().default('[]'),
  experience: text('experience').notNull().default('[]'),
  collaborators: text('collaborators').notNull().default('[]'),
  contactEmail: text('contact_email').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  representation: text('representation').notNull().default(''),
  socialLinks: text('social_links').notNull().default('[]'),
  logoPath: text('logo_path'),
  faviconPath: text('favicon_path'),
  portraitPath: text('portrait_path'),
  heroMediaPath: text('hero_media_path'),
  heroPosterPath: text('hero_poster_path'),
  showreelPath: text('showreel_path'),
  showreelPosterPath: text('showreel_poster_path'),
  updatedAt: text('updated_at').notNull(),
});

export const shoots = sqliteTable('shoots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull().default(''),
  year: text('year').notNull().default(''),
  role: text('role').notNull().default(''),
  description: text('description').notNull().default(''),
  coverPath: text('cover_path'),
  sortOrder: integer('sort_order').notNull().default(0),
  status: text('status', { enum: ['draft', 'published'] }).notNull().default('draft'),
  updatedAt: text('updated_at').notNull(),
});

export const mediaAssets = sqliteTable('media_assets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  publicPath: text('public_path').notNull().unique(),
  filename: text('filename').notNull(),
  mediaKind: text('media_kind', { enum: ['image', 'video'] }).notNull(),
  section: text('section', {
    enum: [
      'brand',
      'profile',
      'collaborator',
      'hero',
      'photography',
      'showreel',
      'shoot_photo',
      'shoot_video',
      'shoot_poster',
    ],
  }).notNull(),
  shootId: integer('shoot_id').references(() => shoots.id, {
    onDelete: 'cascade',
  }),
  altText: text('alt_text').notNull().default(''),
  caption: text('caption').notNull().default(''),
  posterPath: text('poster_path'),
  sortOrder: integer('sort_order').notNull().default(0),
  available: integer('available', { mode: 'boolean' }).notNull().default(true),
  isSelected: integer('is_selected', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const contactInquiries = sqliteTable('contact_inquiries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  recipientEmail: text('recipient_email').notNull(),
  senderName: text('sender_name').notNull(),
  senderEmail: text('sender_email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  deliveryChannel: text('delivery_channel', { enum: ['stored', 'resend'] })
    .notNull()
    .default('stored'),
  createdAt: text('created_at').notNull(),
});

export type SiteSettingsRow = typeof siteSettings.$inferSelect;
export type ShootRow = typeof shoots.$inferSelect;
export type MediaAssetRow = typeof mediaAssets.$inferSelect;
export type ContactInquiryRow = typeof contactInquiries.$inferSelect;

