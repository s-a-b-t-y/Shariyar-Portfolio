import type { SiteSettingsView } from './portfolio-types';

const BASIC_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export interface ContactFormDraft {
  email: string;
  subject: string;
  message: string;
}

export interface ContactFormValidationResult {
  ok: true;
  data: ContactFormDraft;
}

export interface ContactFormValidationError {
  ok: false;
  error: string;
  fieldErrors: Partial<Record<keyof ContactFormDraft, string>>;
}

export interface DirectMailDraft {
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}

export interface DirectMailValidationResult {
  ok: true;
  data: DirectMailDraft;
}

export interface DirectMailValidationError {
  ok: false;
  error: string;
  fieldErrors: Partial<Record<keyof DirectMailDraft, string>>;
}

function stripHeaderControlChars(value: string): string {
  return value.replace(/[\r\n\0\u0000-\u001F\u007F]+/g, ' ').trim();
}

export function isValidEmailAddress(value: string): boolean {
  const cleaned = stripHeaderControlChars(value);
  return cleaned.length >= 5 && cleaned.length <= 200 && BASIC_EMAIL_RE.test(cleaned);
}

export function isValidSenderAddress(value: string): boolean {
  const cleaned = stripHeaderControlChars(value);
  if (!cleaned || cleaned.length > 260) return false;
  if (isValidEmailAddress(cleaned)) return true;
  const bracketMatch = /^[^<>]+<\s*([^<>]+)\s*>$/.exec(cleaned);
  if (!bracketMatch) return false;
  return isValidEmailAddress(bracketMatch[1]);
}

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMailtoHref(
  email: string,
  options?: { subject?: string; body?: string },
): string | null {
  const trimmed = stripHeaderControlChars(email);
  if (!trimmed || !isValidEmailAddress(trimmed)) return null;

  const params: string[] = [];
  const subject = options?.subject ? stripHeaderControlChars(options.subject) : '';
  const body = options?.body ? options.body.trim().slice(0, 1800) : '';

  if (subject) {
    params.push(`subject=${encodeURIComponent(subject)}`);
  }
  if (body) {
    params.push(`body=${encodeURIComponent(body)}`);
  }

  return params.length > 0 ? `mailto:${trimmed}?${params.join('&')}` : `mailto:${trimmed}`;
}

export function buildGmailComposeUrl(options: {
  to: string;
  subject?: string;
  body?: string;
}): string | null {
  const to = stripHeaderControlChars(options.to);
  if (!to || !isValidEmailAddress(to)) return null;

  const url = new URL('https://mail.google.com/mail/');
  url.searchParams.set('view', 'cm');
  url.searchParams.set('fs', '1');
  url.searchParams.set('to', to);

  const subject = options.subject ? stripHeaderControlChars(options.subject).slice(0, 140) : '';
  const body = options.body ? options.body.trim().slice(0, 1800) : '';

  if (subject) {
    url.searchParams.set('su', subject);
  }
  if (body) {
    url.searchParams.set('body', body);
  }

  return url.toString();
}

export function validateContactFormPayload(
  raw: unknown,
): ContactFormValidationResult | ContactFormValidationError {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'Invalid request payload.',
      fieldErrors: {},
    };
  }

  const record = raw as Record<string, unknown>;
  const rawEmail =
    typeof record.email === 'string'
      ? record.email
      : typeof record.senderEmail === 'string'
        ? record.senderEmail
        : '';

  const email = stripHeaderControlChars(rawEmail);
  const subject =
    typeof record.subject === 'string' ? stripHeaderControlChars(record.subject) : '';
  const message =
    typeof record.message === 'string'
      ? record.message.replace(/\r\n/g, '\n').replace(/\0/g, '').trim()
      : '';

  const fieldErrors: Partial<Record<keyof ContactFormDraft, string>> = {};

  if (!isValidEmailAddress(email)) {
    fieldErrors.email = 'Please enter a valid email address.';
  }
  if (subject.length < 2 || subject.length > 140) {
    fieldErrors.subject = 'Please enter a subject (2–140 characters).';
  }
  if (message.length < 2 || message.length > 3000) {
    fieldErrors.message = 'Please enter a message (2–3,000 characters).';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: 'Please check the highlighted fields before sending.',
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      email,
      subject,
      message,
    },
  };
}

export function validateDirectMailPayload(
  raw: unknown,
): DirectMailValidationResult | DirectMailValidationError {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'Invalid request payload.',
      fieldErrors: {},
    };
  }

  const record = raw as Record<string, unknown>;
  const senderName =
    typeof record.senderName === 'string' ? stripHeaderControlChars(record.senderName) : '';
  const senderEmail =
    typeof record.senderEmail === 'string' ? stripHeaderControlChars(record.senderEmail) : '';
  const subject =
    typeof record.subject === 'string' ? stripHeaderControlChars(record.subject) : '';
  const message =
    typeof record.message === 'string'
      ? record.message.replace(/\r\n/g, '\n').replace(/\0/g, '').trim()
      : '';

  const fieldErrors: Partial<Record<keyof DirectMailDraft, string>> = {};

  if (senderName.length < 2 || senderName.length > 100) {
    fieldErrors.senderName = 'Please enter your name (2–100 characters).';
  }
  if (!isValidEmailAddress(senderEmail)) {
    fieldErrors.senderEmail = 'Please enter a valid email address.';
  }
  if (subject.length < 2 || subject.length > 140) {
    fieldErrors.subject = 'Please enter a short subject (2–140 characters).';
  }
  if (message.length < 2 || message.length > 3000) {
    fieldErrors.message = 'Please write a message (2–3,000 characters).';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: 'Please check the highlighted fields before sending.',
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      senderName,
      senderEmail,
      subject,
      message,
    },
  };
}

export function buildTelHref(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  return `tel:${cleaned}`;
}

export function buildWhatsappUrl(raw: string, message?: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let baseUrl: string | null = null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    baseUrl = trimmed;
  } else {
    const digits = trimmed.replace(/[^\d]/g, '');
    baseUrl = digits ? `https://wa.me/${digits}` : null;
  }

  if (!baseUrl) return null;

  const cleanedMessage = message ? message.replace(/\0/g, '').trim().slice(0, 1800) : '';
  if (!cleanedMessage) return baseUrl;

  try {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set('text', cleanedMessage);
    return parsed.toString();
  } catch {
    return baseUrl;
  }
}

export function formatSocialChannelDisplay(
  social: { label: string; url: string },
  ownerName = 'Khondokar Thanvir Sharia',
): string {
  const normalizedLabel = social.label.trim().toLowerCase();
  if (normalizedLabel === 'facebook') {
    return ownerName.trim() || 'Khondokar Thanvir Sharia';
  }
  try {
    const parsed = new URL(social.url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return social.label.trim() || social.url.trim();
  }
}

export function mergeSiteContact(
  initialSite: SiteSettingsView,
  remoteSite?: SiteSettingsView | null,
): SiteSettingsView {
  if (!remoteSite) return initialSite;

  const activeRemoteSocials = remoteSite.socialLinks.filter((s) => s.url.trim().length > 0);

  return {
    ...initialSite,
    ...remoteSite,
    siteName: remoteSite.siteName || initialSite.siteName,
    professionalTitle: remoteSite.professionalTitle || initialSite.professionalTitle,
    location: remoteSite.location || initialSite.location,
    bio: remoteSite.bio || initialSite.bio,
    availabilityNote: remoteSite.availabilityNote || initialSite.availabilityNote,
    skills: remoteSite.skills.length > 0 ? remoteSite.skills : initialSite.skills,
    experience:
      remoteSite.experience.length > 0 ? remoteSite.experience : initialSite.experience,
    collaborators:
      remoteSite.collaborators.length > 0 ? remoteSite.collaborators : initialSite.collaborators,
    contactEmail: initialSite.contactEmail ? remoteSite.contactEmail || initialSite.contactEmail : '',
    contactPhone: remoteSite.contactPhone || initialSite.contactPhone,
    whatsapp: remoteSite.whatsapp || initialSite.whatsapp,
    representation: remoteSite.representation || initialSite.representation,
    socialLinks:
      activeRemoteSocials.length > 0 ? activeRemoteSocials : initialSite.socialLinks,
    logoPath: remoteSite.logoPath ?? initialSite.logoPath,
    faviconPath: remoteSite.faviconPath ?? initialSite.faviconPath,
    portraitMedia: remoteSite.portraitMedia ?? initialSite.portraitMedia,
    heroMedia: remoteSite.heroMedia ?? initialSite.heroMedia,
    heroPosterPath: remoteSite.heroPosterPath ?? initialSite.heroPosterPath,
    showreelMedia: remoteSite.showreelMedia ?? initialSite.showreelMedia,
    showreelPosterPath: remoteSite.showreelPosterPath ?? initialSite.showreelPosterPath,
  };
}
