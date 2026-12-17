'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
} from 'lucide-react';
import type { SiteSettingsView } from '@/lib/portfolio-types';
import {
  buildGmailComposeUrl,
  buildMailtoHref,
  buildTelHref,
  buildWhatsappUrl,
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
      }, 2000);
    }
  };

  const focusContactForm = () => {
    setSentConfirmation(false);
    emailInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    emailInputRef.current?.focus();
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
  const gmailUrl = buildGmailComposeUrl({ to: site.contactEmail });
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
    <section className="bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-6 py-10 md:px-10 lg:py-12">
        <header className="mb-8 border-b border-[var(--border-hairline)] pb-7">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Direct Contact
          </p>
          <h1 className="mt-4 font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-6xl">
            {site.siteName || 'Contact Info'}
          </h1>
          {site.professionalTitle ? (
            <p className="mt-3 text-sm tracking-wide text-[var(--text-secondary)]">
              {site.professionalTitle}
            </p>
          ) : null}
        </header>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Contact Details Column (left on desktop, top on mobile) */}
          <CinematicReveal className="space-y-8 lg:col-span-6">
            <div>
              <p className="whitespace-pre-line text-base leading-relaxed text-[var(--text-secondary)]">
                {site.bio ||
                  'Available for cinematography, directing, commercial campaigns, narrative projects, and editorial post-production collaborations.'}
              </p>
              {site.availabilityNote ? (
                <p className="mt-5 border-t border-[var(--border-hairline)] pt-4 text-sm text-[var(--text-primary)]">
                  {site.availabilityNote}
                </p>
              ) : null}
            </div>

            {hasAnyChannel ? (
              <div className="surface-panel-matte divide-y divide-[var(--border-hairline)] overflow-hidden">
                {emailHref ? (
                  <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                    <button
                      type="button"
                      onClick={focusContactForm}
                      aria-label={`Compose a message to ${site.contactEmail}`}
                      className="contact-channel-link btn-clicky group flex min-w-0 flex-1 cursor-pointer items-center gap-4 px-6 py-6 text-left sm:gap-5 sm:px-7"
                    >
                      <span
                        aria-hidden="true"
                        className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center"
                      >
                        <Mail className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                          Email
                        </span>
                        <span className="contact-channel-value mt-1 block break-all text-sm font-medium sm:text-base">
                          {site.contactEmail}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="contact-channel-arrow h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                    <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] px-6 py-3 sm:flex sm:items-center sm:border-t-0 sm:border-l sm:px-4 sm:py-0">
                      {gmailUrl ? (
                        <a
                          href={gmailUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          aria-label={`Open Gmail to email ${site.contactEmail}`}
                          className="btn-water btn-water--muted inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
                        >
                          <span>Gmail</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleCopy('email', site.contactEmail)}
                        aria-label="Copy email address"
                        className="btn-water btn-water--muted inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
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
                      className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-4 px-6 py-6 sm:gap-5 sm:px-7"
                    >
                      <span
                        aria-hidden="true"
                        className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center"
                      >
                        <Phone className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                          Phone
                        </span>
                        <span className="contact-channel-value mt-1 block font-mono text-sm font-medium tabular-nums sm:text-base">
                          {site.contactPhone}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="contact-channel-arrow h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                    <div className="flex items-center border-t border-[var(--border-hairline)] px-6 py-3 sm:border-t-0 sm:border-l sm:px-4 sm:py-0">
                      <button
                        type="button"
                        onClick={() => handleCopy('phone', site.contactPhone)}
                        aria-label="Copy phone number"
                        className="btn-water btn-water--muted inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:w-auto"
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

                {whatsappUrl ? (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="contact-channel-link btn-clicky group flex items-center gap-4 px-6 py-6 sm:gap-5 sm:px-7"
                  >
                    <span
                      aria-hidden="true"
                      className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                        WhatsApp
                      </span>
                      <span className="contact-channel-value mt-1 block font-mono text-sm font-medium tabular-nums sm:text-base">
                        {site.whatsapp}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="contact-channel-arrow h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                ) : null}

                {site.location || site.representation ? (
                  <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                    {site.location ? (
                      <div className="flex items-center gap-4 px-6 py-6 sm:px-7">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                        >
                          <MapPin className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                            Location
                          </p>
                          <p className="mt-1 text-sm text-[var(--text-primary)]">{site.location}</p>
                        </div>
                      </div>
                    ) : null}

                    {site.representation ? (
                      <div className="flex items-center gap-4 px-6 py-6 sm:px-7">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                        >
                          <Briefcase className="h-4 w-4" />
                        </span>
                        <div>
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

                {activeSocials.length > 0 ? (
                  <div className="px-6 py-6 sm:px-7">
                    <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                      Social &amp; Reels
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {activeSocials.map((social) => (
                        <a
                          key={`${social.label}-${social.url}`}
                          href={social.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="btn-water btn-water--muted inline-flex min-h-[40px] items-center gap-2 border px-4 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
                        >
                          <span>{social.label}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
                <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  Bookings &amp; Inquiries
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Direct booking channels, representation details, and external social links will be published here once confirmed.
                </p>
              </div>
            )}
          </CinematicReveal>

          {/* Direct Contact Form Column (beside contact details on desktop, below on mobile) */}
          <CinematicReveal delayMs={75} className="lg:col-span-6">
            <div className="surface-panel-matte p-6 sm:p-7 lg:p-8">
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
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[var(--text-primary)] uppercase">
                        Message sent
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                        Thank you for reaching out. Your inquiry has been sent and will receive a reply at the email address you provided.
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
                      className="btn-water btn-water--muted inline-flex min-h-[44px] items-center justify-center border px-5 py-2.5 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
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
                      className="border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)]"
                    >
                      {formError}
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="contact-your-email"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
                    >
                      Your Email
                    </label>
                    <input
                      ref={emailInputRef}
                      id="contact-your-email"
                      name="email"
                      type="email"
                      required
                      maxLength={200}
                      autoComplete="email"
                      value={formState.email}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, email: e.target.value }))
                      }
                      placeholder="you@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      className="mt-2 block w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                    {fieldErrors.email ? (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        {fieldErrors.email}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
                    >
                      Subject
                    </label>
                    <input
                      id="contact-subject"
                      name="subject"
                      type="text"
                      required
                      maxLength={140}
                      value={formState.subject}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, subject: e.target.value }))
                      }
                      placeholder="Project inquiry, shoot dates, or collaboration"
                      aria-invalid={Boolean(fieldErrors.subject)}
                      className="mt-2 block w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                    {fieldErrors.subject ? (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        {fieldErrors.subject}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
                    >
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      name="message"
                      rows={4}
                      required
                      maxLength={3000}
                      value={formState.message}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, message: e.target.value }))
                      }
                      placeholder="Share your brief, schedule, location, or production notes..."
                      aria-invalid={Boolean(fieldErrors.message)}
                      className="mt-2 block w-full resize-y border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                    {fieldErrors.message ? (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        {fieldErrors.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="border-t border-[var(--border-hairline)] pt-5">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-water btn-water--solid inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 px-7 py-3 text-xs font-semibold tracking-[0.16em] uppercase whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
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
