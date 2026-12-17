'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Send,
  Tag,
} from 'lucide-react';
import type { SiteSettingsView } from '@/lib/portfolio-types';
import {
  buildMailtoHref,
  buildTelHref,
  buildWhatsappUrl,
  formatSocialChannelDisplay,
  mergeSiteContact,
  validateContactFormPayload,
  type ContactFormDraft,
} from '@/lib/contact-channels';
import { submitVisitorInquiryToFirestore } from '@/lib/firebase/inquiries';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { CinematicReveal } from '@/components/ui/CinematicReveal';

interface ContactInfoClientProps {
  initialSite: SiteSettingsView;
}

type CopiedField = 'email' | 'phone' | null;
type FormFieldErrors = Partial<Record<keyof ContactFormDraft, string>>;

const EMPTY_FORM: ContactFormDraft = {
  email: '',
  subject: '',
  message: '',
};

function FacebookBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

export function ContactInfoClient({ initialSite }: ContactInfoClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();
  const site = mergeSiteContact(initialSite, remotePortfolio?.site);

  const [copiedField, setCopiedField] = useState<CopiedField>(null);
  const [formState, setFormState] = useState<ContactFormDraft>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentConfirmation, setSentConfirmation] = useState(false);

  const copyTimerRef = useRef<number | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (field: Exclude<CopiedField, null>, value: string) => {
    const text = value.trim();
    if (!text) return;

    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        helper.style.pointerEvents = 'none';
        document.body.appendChild(helper);
        helper.select();
        copied = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedField(field);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2200);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);
    setSentConfirmation(false);

    const validation = validateContactFormPayload(formState);
    if (!validation.ok) {
      setFieldErrors(validation.fieldErrors);
      setFormError(validation.error);
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.data),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: FormFieldErrors;
      };

      if (!response.ok || !payload.ok) {
        setFieldErrors(payload.fieldErrors ?? {});
        setFormError(
          payload.error || 'Could not send your message right now. Please try again.',
        );
        return;
      }

      setSentConfirmation(true);
      setFormState(EMPTY_FORM);

      if (site.contactEmail) {
        const localPart = (validation.data.email.split('@')[0] || 'Visitor').slice(0, 100);
        const senderName = localPart.length >= 2 ? localPart : `${localPart}_visitor`;
        void submitVisitorInquiryToFirestore(
          {
            senderName,
            senderEmail: validation.data.email,
            subject: validation.data.subject,
            message: validation.data.message,
          },
          site.contactEmail,
        ).catch(() => {
          // Best-effort secondary Firestore inquiry log; email delivery already succeeded.
        });
      }
    } catch {
      setFormError('Network error while sending your message. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const emailHref = buildMailtoHref(site.contactEmail);
  const phoneHref = buildTelHref(site.contactPhone);
  const whatsappUrl = buildWhatsappUrl(site.whatsapp);
  const activeSocials = site.socialLinks.filter((s) => s.url.trim().length > 0);
  const hasAnyChannel =
    Boolean(emailHref) ||
    Boolean(phoneHref) ||
    Boolean(whatsappUrl) ||
    Boolean(site.location) ||
    Boolean(site.representation) ||
    activeSocials.length > 0;

  return (
    <section className="relative overflow-x-clip bg-[var(--bg-canvas)]">
      {/* Subtle studio ambient depth behind hero & panels */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_15%_10%,rgba(84,138,224,0.08),transparent_52%),radial-gradient(ellipse_at_85%_15%,rgba(214,72,72,0.07),transparent_50%)]"
      />

      <div className="relative mx-auto max-w-[1360px] px-4 py-10 sm:px-6 md:px-10 lg:py-14">
        <header className="mb-8 border-b border-[var(--border-hairline)] pb-7 sm:mb-10">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Direct Contact
          </p>
          <h1 className="mt-3 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:mt-4 sm:text-5xl lg:text-6xl">
            {site.siteName || 'KHONDOKAR THANVIR SHARIA'}
          </h1>
          <p className="mt-2.5 text-sm tracking-wide text-[var(--text-secondary)] sm:mt-3 sm:text-base">
            {site.professionalTitle || 'Cinematographer & Video Editor'}
          </p>
        </header>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
          {/* Grouped Contact Card Column (left on desktop, stacked above form on mobile) */}
          <CinematicReveal className="space-y-6 lg:col-span-5">
            {(site.bio || site.availabilityNote) ? (
              <div>
                {site.bio ? (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                    {site.bio}
                  </p>
                ) : null}
                {site.availabilityNote ? (
                  <p className="mt-4 border-t border-[var(--border-hairline)] pt-4 text-sm text-[var(--text-primary)]">
                    {site.availabilityNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {hasAnyChannel ? (
              <div className="glass-contact-card">
                <div className="border-b border-[var(--border-hairline)] px-5 py-4 sm:px-7">
                  <p className="text-[11px] font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                    Verified Channels
                  </p>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {emailHref ? (
                    <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                      <a
                        href={emailHref}
                        className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-4 px-5 py-5 sm:gap-4 sm:px-7 sm:py-6"
                      >
                        <span
                          aria-hidden="true"
                          className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        >
                          <Mail className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                            Email
                          </span>
                          <span className="contact-channel-value mt-1 block break-all text-sm font-medium sm:text-[15px]">
                            {site.contactEmail}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="contact-channel-arrow h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                      <div className="flex items-center border-t border-[var(--border-hairline)] px-5 py-3 sm:border-t-0 sm:border-l sm:px-4 sm:py-0">
                        <button
                          type="button"
                          onClick={() => handleCopy('email', site.contactEmail)}
                          aria-label={
                            copiedField === 'email'
                              ? 'Email address copied'
                              : 'Copy email address'
                          }
                          className={`btn-water inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:w-auto ${
                            copiedField === 'email'
                              ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                              : 'btn-water--muted'
                          }`}
                        >
                          {copiedField === 'email' ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedField === 'email' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {phoneHref ? (
                    <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                      <a
                        href={phoneHref}
                        className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-4 px-5 py-5 sm:gap-4 sm:px-7 sm:py-6"
                      >
                        <span
                          aria-hidden="true"
                          className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        >
                          <Phone className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                            Phone
                          </span>
                          <span className="contact-channel-value mt-1 block font-mono text-sm font-medium tabular-nums sm:text-[15px]">
                            {site.contactPhone}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="contact-channel-arrow h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                      <div className="flex items-center border-t border-[var(--border-hairline)] px-5 py-3 sm:border-t-0 sm:border-l sm:px-4 sm:py-0">
                        <button
                          type="button"
                          onClick={() => handleCopy('phone', site.contactPhone)}
                          aria-label={
                            copiedField === 'phone'
                              ? 'Phone number copied'
                              : 'Copy phone number'
                          }
                          className={`btn-water inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:w-auto ${
                            copiedField === 'phone'
                              ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                              : 'btn-water--muted'
                          }`}
                        >
                          {copiedField === 'phone' ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedField === 'phone' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {activeSocials.map((social) => {
                    const isFacebook = social.label.trim().toLowerCase() === 'facebook';
                    const displayValue = formatSocialChannelDisplay(
                      social,
                      'Khondokar Thanvir Sharia',
                    );
                    return (
                      <a
                        key={`${social.label}-${social.url}`}
                        href={social.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label={`${social.label}: ${displayValue} (opens in a new tab)`}
                        className="contact-channel-link btn-clicky group flex items-center gap-4 px-5 py-5 sm:gap-4 sm:px-7 sm:py-6"
                      >
                        <span
                          aria-hidden="true"
                          className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        >
                          {isFacebook ? (
                            <FacebookBrandIcon className="h-4 w-4" />
                          ) : (
                            <ExternalLink className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                            {social.label}
                          </span>
                          <span className="contact-channel-value mt-1 block truncate text-sm font-medium sm:text-[15px]">
                            {displayValue}
                          </span>
                        </span>
                        <ExternalLink
                          className="contact-channel-arrow h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                    );
                  })}

                  {whatsappUrl ? (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="contact-channel-link btn-clicky group flex items-center gap-4 px-5 py-5 sm:gap-4 sm:px-7 sm:py-6"
                    >
                      <span
                        aria-hidden="true"
                        className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                          WhatsApp
                        </span>
                        <span className="contact-channel-value mt-1 block font-mono text-sm font-medium tabular-nums sm:text-[15px]">
                          {site.whatsapp}
                        </span>
                      </span>
                      <ExternalLink
                        className="contact-channel-arrow h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : null}

                  {site.location || site.representation ? (
                    <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                      {site.location ? (
                        <div className="flex items-center gap-3.5 px-5 py-5 sm:px-7">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                          >
                            <MapPin className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                              Location
                            </p>
                            <p className="mt-1 text-sm text-[var(--text-primary)]">{site.location}</p>
                          </div>
                        </div>
                      ) : null}

                      {site.representation ? (
                        <div className="flex items-center gap-3.5 px-5 py-5 sm:px-7">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                          >
                            <Briefcase className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                              Representation
                            </p>
                            <p className="mt-1 text-sm text-[var(--text-primary)]">
                              {site.representation}
                            </p>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Screen reader announcement for copy confirmation */}
                <span role="status" aria-live="polite" className="sr-only">
                  {copiedField === 'email'
                    ? 'Email address copied to clipboard.'
                    : copiedField === 'phone'
                      ? 'Phone number copied to clipboard.'
                      : ''}
                </span>
              </div>
            ) : (
              <div className="glass-contact-card p-7">
                <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  Bookings &amp; Inquiries
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Direct booking channels and verified social links will appear here once configured.
                </p>
              </div>
            )}
          </CinematicReveal>

          {/* Direct Contact Form Column (right on desktop, below contact card on mobile) */}
          <CinematicReveal delayMs={75} className="lg:col-span-7">
            <div className="glass-contact-panel p-5 sm:p-7 lg:p-8">
              <div className="border-b border-[var(--border-hairline)] pb-5">
                <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                  Direct Inquiry
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-3xl">
                  Send a Message
                </h2>
              </div>

              {sentConfirmation ? (
                <div role="status" className="py-8">
                  <div className="flex items-start gap-4">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[var(--text-primary)] uppercase">
                        Message sent
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                        Thank you for reaching out. Your inquiry has been delivered and will receive a reply at the email address you provided.
                      </p>
                    </div>
                  </div>
                  <div className="mt-8 border-t border-[var(--border-hairline)] pt-6">
                    <button
                      type="button"
                      onClick={() => {
                        setSentConfirmation(false);
                        setFormError(null);
                        setFieldErrors({});
                      }}
                      className="btn-water btn-water--muted inline-flex min-h-[44px] items-center justify-center rounded-xl border px-5 py-2.5 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
                    >
                      <span>Send Another Message</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
                  {formError ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-400/40 bg-red-950/35 px-4 py-3 text-xs leading-relaxed text-red-100"
                    >
                      {formError}
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="contact-your-email"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-secondary)] uppercase"
                    >
                      Your Email
                    </label>
                    <div
                      className={`glass-contact-input-wrap mt-2 flex items-center gap-3 px-3.5 ${
                        fieldErrors.email ? 'glass-contact-input-wrap--error' : ''
                      }`}
                    >
                      <Mail
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                      />
                      <input
                        ref={emailInputRef}
                        id="contact-your-email"
                        name="email"
                        type="email"
                        required
                        maxLength={200}
                        autoComplete="email"
                        value={formState.email}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          setFormState((prev) => ({ ...prev, email: nextValue }));
                          if (fieldErrors.email) {
                            setFieldErrors((prev) => ({ ...prev, email: undefined }));
                          }
                        }}
                        placeholder="you@example.com"
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
                        className="min-w-0 flex-1 bg-transparent py-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    {fieldErrors.email ? (
                      <p id="contact-email-error" className="mt-1.5 text-xs text-red-300">
                        {fieldErrors.email}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-secondary)] uppercase"
                    >
                      Subject
                    </label>
                    <div
                      className={`glass-contact-input-wrap mt-2 flex items-center gap-3 px-3.5 ${
                        fieldErrors.subject ? 'glass-contact-input-wrap--error' : ''
                      }`}
                    >
                      <Tag
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                      />
                      <input
                        id="contact-subject"
                        name="subject"
                        type="text"
                        required
                        maxLength={140}
                        value={formState.subject}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          setFormState((prev) => ({ ...prev, subject: nextValue }));
                          if (fieldErrors.subject) {
                            setFieldErrors((prev) => ({ ...prev, subject: undefined }));
                          }
                        }}
                        placeholder="Project inquiry, shoot dates, or collaboration"
                        aria-invalid={Boolean(fieldErrors.subject)}
                        aria-describedby={
                          fieldErrors.subject ? 'contact-subject-error' : undefined
                        }
                        className="min-w-0 flex-1 bg-transparent py-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    {fieldErrors.subject ? (
                      <p id="contact-subject-error" className="mt-1.5 text-xs text-red-300">
                        {fieldErrors.subject}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-secondary)] uppercase"
                    >
                      Message
                    </label>
                    <div
                      className={`glass-contact-input-wrap mt-2 flex items-start gap-3 px-3.5 pt-3.5 pb-2 ${
                        fieldErrors.message ? 'glass-contact-input-wrap--error' : ''
                      }`}
                    >
                      <MessageSquare
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                      />
                      <textarea
                        id="contact-message"
                        name="message"
                        rows={6}
                        required
                        maxLength={3000}
                        value={formState.message}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          setFormState((prev) => ({ ...prev, message: nextValue }));
                          if (fieldErrors.message) {
                            setFieldErrors((prev) => ({ ...prev, message: undefined }));
                          }
                        }}
                        placeholder="Share your brief, schedule, location, or production notes..."
                        aria-invalid={Boolean(fieldErrors.message)}
                        aria-describedby={
                          fieldErrors.message ? 'contact-message-error' : undefined
                        }
                        className="min-h-[152px] min-w-0 flex-1 resize-y bg-transparent pb-1.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    {fieldErrors.message ? (
                      <p id="contact-message-error" className="mt-1.5 text-xs text-red-300">
                        {fieldErrors.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="border-t border-[var(--border-hairline)] pt-5">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-water btn-water--solid inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl px-7 py-3 text-xs font-semibold tracking-[0.16em] uppercase whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{submitting ? 'Sending...' : 'Send Message'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </CinematicReveal>
        </div>
      </div>
    </section>
  );
}
