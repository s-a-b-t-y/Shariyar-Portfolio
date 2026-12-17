import test from 'node:test';
import assert from 'node:assert/strict';
import type { SiteSettingsView } from './portfolio-types';
import {
  buildGmailComposeUrl,
  buildMailtoHref,
  buildTelHref,
  buildWhatsappUrl,
  escapeHtmlText,
  mergeSiteContact,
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
  socialLinks: [],
  logoPath: '/media/brand/kts-logo.png',
  faviconPath: '/media/brand/kts-favicon.png',
  portraitMedia: null,
  heroMedia: null,
  heroPosterPath: null,
  showreelMedia: null,
  showreelPosterPath: null,
};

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
    message: 'short',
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
  assert.equal(escapeHtmlText('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
});

test('buildTelHref preserves international prefix and strips spaces and hyphens', () => {
  assert.equal(buildTelHref('+880 1850-832550'), 'tel:+8801850832550');
  assert.equal(buildTelHref('  '), null);
});

test('buildWhatsappUrl formats raw phone numbers and preserves explicit URLs', () => {
  assert.equal(buildWhatsappUrl('+880 1850-832550'), 'https://wa.me/8801850832550');
  assert.equal(
    buildWhatsappUrl('https://wa.me/8801850832550'),
    'https://wa.me/8801850832550',
  );
  assert.equal(buildWhatsappUrl(''), null);
});

test('mergeSiteContact preserves configured contact email and phone when remote snapshot has blanks', () => {
  const remoteWithEmptyContact: SiteSettingsView = {
    ...baseSite,
    contactEmail: '',
    contactPhone: '',
    bio: 'Updated bio from remote',
  };

  const merged = mergeSiteContact(baseSite, remoteWithEmptyContact);
  assert.equal(merged.contactEmail, 'thanvirsharia494@gmail.com');
  assert.equal(merged.contactPhone, '+880 1850-832550');
  assert.equal(merged.bio, 'Updated bio from remote');
});
