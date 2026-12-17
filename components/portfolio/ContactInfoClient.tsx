'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Phone,
} from 'lucide-react';
import type { SiteSettingsView } from '@/lib/portfolio-types';
import {
  buildTelHref,
  buildWhatsappUrl,
  formatSocialChannelDisplay,
  mergeSiteContact,
} from '@/lib/contact-channels';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { CinematicReveal } from '@/components/ui/CinematicReveal';

interface ContactInfoClientProps {
  initialSite: SiteSettingsView;
}

type CopiedField = 'whatsapp' | 'phone' | null;

const FALLBACK_WHATSAPP_NUMBER = '+880 1850-832550';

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

function WhatsAppBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

export function ContactInfoClient({ initialSite }: ContactInfoClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();
  const site = mergeSiteContact(initialSite, remotePortfolio?.site);

  const [copiedField, setCopiedField] = useState<CopiedField>(null);

  const copyTimerRef = useRef<number | null>(null);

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

  const whatsappDisplay = site.whatsapp || site.contactPhone || FALLBACK_WHATSAPP_NUMBER;
  const whatsappHref = buildWhatsappUrl(whatsappDisplay);
  const phoneHref = buildTelHref(site.contactPhone);
  const activeSocials = site.socialLinks.filter((s) => s.url.trim().length > 0);
  const hasAnyChannel =
    Boolean(whatsappHref) ||
    Boolean(phoneHref) ||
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
          {/* Grouped Contact Card Column (left on desktop, stacked above WhatsApp panel on mobile) */}
          <CinematicReveal className="space-y-6 lg:col-span-6 xl:col-span-5">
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
                  {whatsappHref ? (
                    <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label={`Open WhatsApp chat with ${whatsappDisplay} (opens in a new tab)`}
                        className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-3.5 px-4 py-5 sm:px-5 sm:py-6 xl:gap-4 xl:px-7"
                      >
                        <span
                          aria-hidden="true"
                          className="contact-channel-icon contact-channel-icon--whatsapp inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        >
                          <WhatsAppBrandIcon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                            WhatsApp
                          </span>
                          <span className="contact-channel-value mt-1 block font-mono text-sm font-medium whitespace-nowrap tabular-nums xl:text-[15px]">
                            {whatsappDisplay}
                          </span>
                        </span>
                        <ExternalLink
                          className="contact-channel-arrow h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                      <div className="flex items-center border-t border-[var(--border-hairline)] px-4 py-3 sm:border-t-0 sm:border-l sm:px-3 sm:py-0 xl:px-4">
                        <button
                          type="button"
                          onClick={() => handleCopy('whatsapp', whatsappDisplay)}
                          aria-label={
                            copiedField === 'whatsapp'
                              ? 'WhatsApp number copied'
                              : 'Copy WhatsApp number'
                          }
                          className={`btn-water inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap backdrop-blur-md sm:w-auto sm:min-w-[90px] xl:min-w-[98px] xl:px-3.5 ${
                            copiedField === 'whatsapp'
                              ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                              : 'btn-water--muted'
                          }`}
                        >
                          {copiedField === 'whatsapp' ? (
                            <Check className="copied-check-pop h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedField === 'whatsapp' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {phoneHref ? (
                    <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                      <a
                        href={phoneHref}
                        className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-3.5 px-4 py-5 sm:px-5 sm:py-6 xl:gap-4 xl:px-7"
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
                          <span className="contact-channel-value mt-1 block font-mono text-sm font-medium whitespace-nowrap tabular-nums xl:text-[15px]">
                            {site.contactPhone}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="contact-channel-arrow h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                      <div className="flex items-center border-t border-[var(--border-hairline)] px-4 py-3 sm:border-t-0 sm:border-l sm:px-3 sm:py-0 xl:px-4">
                        <button
                          type="button"
                          onClick={() => handleCopy('phone', site.contactPhone)}
                          aria-label={
                            copiedField === 'phone'
                              ? 'Phone number copied'
                              : 'Copy phone number'
                          }
                          className={`btn-water inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap backdrop-blur-md sm:w-auto sm:min-w-[90px] xl:min-w-[98px] xl:px-3.5 ${
                            copiedField === 'phone'
                              ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                              : 'btn-water--muted'
                          }`}
                        >
                          {copiedField === 'phone' ? (
                            <Check className="copied-check-pop h-3.5 w-3.5" aria-hidden="true" />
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
                        className="contact-channel-link btn-clicky group flex items-center gap-3.5 px-4 py-5 sm:px-5 sm:py-6 xl:gap-4 xl:px-7"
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
                  {copiedField === 'whatsapp'
                    ? 'WhatsApp number copied to clipboard.'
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

          {/* Direct WhatsApp Panel (right on desktop, below contact card on mobile) */}
          <CinematicReveal delayMs={75} className="lg:col-span-6 xl:col-span-7">
            <div className="glass-contact-panel p-5 sm:p-7 lg:p-8">
              <div className="border-b border-[var(--border-hairline)] pb-5">
                <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                  Instant Booking &amp; Chat
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-3xl">
                  Message on WhatsApp
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  Click below to open {site.siteName || 'Khondokar Thanvir Sharia'}&rsquo;s WhatsApp account directly on{' '}
                  <span className="font-mono text-[var(--text-primary)] tabular-nums">
                    {whatsappDisplay}
                  </span>{' '}
                  and start chatting right away.
                </p>
              </div>

              {whatsappHref ? (
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={`Open WhatsApp chat with ${whatsappDisplay} (opens in a new tab)`}
                    className="btn-water btn-whatsapp btn-clicky group inline-flex min-h-[50px] w-full items-center justify-center gap-3 rounded-xl px-7 py-3 text-xs font-semibold tracking-[0.16em] uppercase whitespace-nowrap backdrop-blur-xl backdrop-saturate-150 sm:w-auto"
                  >
                    <WhatsAppBrandIcon className="h-4 w-4 shrink-0" />
                    <span>Open WhatsApp</span>
                    <ExternalLink
                      className="h-3.5 w-3.5 opacity-80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </a>
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    Direct: {whatsappDisplay}
                  </span>
                </div>
              ) : null}
            </div>
          </CinematicReveal>
        </div>
      </div>
    </section>
  );
}
