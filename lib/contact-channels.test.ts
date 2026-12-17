import test from 'node:test';
import assert from 'node:assert/strict';
import type { SiteSettingsView } from './portfolio-types';
import {
  buildGmailComposeUrl,
  buildMailtoHref,
  buildTelHref,
  buildWhatsappUrl,
  escapeHtmlText,
  formatSocialChannelDisplay,
  isValidSenderAddress,
  mergeSiteContact,
  validateContactFormPayload,
  validateDirectMailPayload,
} from './contact-channels';

const baseSite: SiteSettingsView = {
  siteName: 'KHONDOKAR THANVIR SHARIA',
  professionalTitle: 'Cinematographer & Video Editor',
  location: '',
  bio: '',
  availabilityNote: '',
  skills: [],
  experience: [],
  collaborators: [],
  contactEmail: 'thanvirsharia494@gmail.com',
  contactPhone: '+880 1850-832550',
  whatsapp: '',
  representation: '',
  socialLinks: [{ label: 'Facebook', url: 'https://www.facebook.com/share/1KJFfV7ukE/' }],
  logoPath: '/media/brand/kts-logo.png',
  faviconPath: '/media/brand/kts-favicon.png',
  portraitMedia: null,
  heroMedia: null,
  heroPosterPath: null,
  showreelMedia: null,
  showreelPosterPath: null,
};

test('validateContactFormPayload validates required Your Email, Subject, and Message cleanly', () => {
  const valid = validateContactFormPayload({
    email: 'visitor@example.com\r\n',
    subject: 'Shoot Inquiry\nQ4',
    message: 'Interested in booking commercial cinematography next month.',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.email, 'visitor@example.com');
    assert.equal(valid.data.subject, 'Shoot Inquiry Q4');
  }

  const invalid = validateContactFormPayload({
    email: 'not-valid',
    subject: '',
    message: ' ',
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.ok(invalid.fieldErrors.email);
    assert.ok(invalid.fieldErrors.subject);
    assert.ok(invalid.fieldErrors.message);
  }
});

test('isValidSenderAddress supports plain emails and Display Name <email> headers', () => {
  assert.equal(isValidSenderAddress('onboarding@resend.dev'), true);
  assert.equal(isValidSenderAddress('Portfolio <hello@example.com>'), true);
  assert.equal(isValidSenderAddress('not-an-email'), false);
  assert.equal(isValidSenderAddress('Bad <invalid>'), false);
});

test('buildMailtoHref trims whitespace, rejects invalid email, and encodes optional subject/body', () => {
  assert.equal(
    buildMailtoHref('  thanvirsharia494@gmail.com  '),
    'mailto:thanvirsharia494@gmail.com',
  );
  assert.equal(
    buildMailtoHref('thanvirsharia494@gmail.com', {
      subject: 'Commercial Shoot',
      body: 'Hello Thanvir',
    }),
    'mailto:thanvirsharia494@gmail.com?subject=Commercial%20Shoot&body=Hello%20Thanvir',
  );
  assert.equal(buildMailtoHref('javascript:alert(1)'), null);
  assert.equal(buildMailtoHref('   '), null);
});

test('buildGmailComposeUrl constructs safe Gmail compose URL with pre-filled details', () => {
  const url = buildGmailComposeUrl({
    to: 'thanvirsharia494@gmail.com',
    subject: 'Music Video Inquiry',
    body: 'Looking to collaborate next month.',
  });
  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://mail.google.com');
  assert.equal(parsed.searchParams.get('to'), 'thanvirsharia494@gmail.com');
  assert.equal(parsed.searchParams.get('su'), 'Music Video Inquiry');
  assert.equal(parsed.searchParams.get('body'), 'Looking to collaborate next month.');
  assert.equal(buildGmailComposeUrl({ to: 'not-an-email' }), null);
});

test('validateDirectMailPayload accepts valid inquiries and strips header control characters', () => {
  const result = validateDirectMailPayload({
    senderName: 'Ayesha\r\nKarim',
    senderEmail: 'ayesha@studio.com',
    subject: 'Brand Film\nBooking',
    message: 'We would love to discuss cinematography availability for November.',
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.senderName, 'Ayesha Karim');
    assert.equal(result.data.subject, 'Brand Film Booking');
  }
});

test('validateDirectMailPayload returns clear field errors on invalid or empty input', () => {
  const result = validateDirectMailPayload({
    senderName: 'A',
    senderEmail: 'bad-email',
    subject: '',
    message: 'x',
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.fieldErrors.senderName);
    assert.ok(result.fieldErrors.senderEmail);
    assert.ok(result.fieldErrors.subject);
    assert.ok(result.fieldErrors.message);
  }
});

test('escapeHtmlText neutralizes HTML metacharacters cleanly', () => {
  assert.equal(
    escapeHtmlText('<script>alert("x")</script>'),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
  );
});

test('buildTelHref preserves international prefix and strips spaces and hyphens', () => {
  assert.equal(buildTelHref('+880 1850-832550'), 'tel:+8801850832550');
  assert.equal(buildTelHref('  '), null);
});

test('buildWhatsappUrl formats raw phone numbers, preserves URLs, and encodes optional messages', () => {
  assert.equal(buildWhatsappUrl('+880 1850-832550'), 'https://wa.me/8801850832550');
  assert.equal(
    buildWhatsappUrl('+880 1850-832550', 'Hi Thanvir, shoot inquiry'),
    'https://wa.me/8801850832550?text=Hi+Thanvir%2C+shoot+inquiry',
  );
  assert.equal(
    buildWhatsappUrl('https://wa.me/8801850832550'),
    'https://wa.me/8801850832550',
  );
  assert.equal(buildWhatsappUrl(''), null);
});

test('formatSocialChannelDisplay shows owner display name for Facebook and cleans other links', () => {
  assert.equal(
    formatSocialChannelDisplay({
      label: 'Facebook',
      url: 'https://www.facebook.com/share/1KJFfV7ukE/',
    }),
    'Khondokar Thanvir Sharia',
  );
  assert.equal(
    formatSocialChannelDisplay({ label: 'Vimeo', url: 'https://www.vimeo.com/thanvir' }),
    'vimeo.com',
  );
});

test('mergeSiteContact preserves configured contact phone, whatsapp, and active socials when remote snapshot has blanks', () => {
  const localSite: SiteSettingsView = {
    ...baseSite,
    contactEmail: '',
    whatsapp: '+880 1850-832550',
  };
  const remoteWithEmptyContact: SiteSettingsView = {
    ...baseSite,
    contactEmail: 'legacy@example.com',
    contactPhone: '',
    whatsapp: '',
    socialLinks: [{ label: 'Vimeo', url: '' }],
    bio: 'Updated bio from remote',
  };

  const merged = mergeSiteContact(localSite, remoteWithEmptyContact);
  assert.equal(merged.contactEmail, '');
  assert.equal(merged.contactPhone, '+880 1850-832550');
  assert.equal(merged.whatsapp, '+880 1850-832550');
  assert.equal(merged.socialLinks.length, 1);
  assert.equal(merged.socialLinks[0]?.label, 'Facebook');
  assert.equal(merged.bio, 'Updated bio from remote');
});
