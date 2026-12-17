'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import type { SiteSettingsView } from '@/lib/portfolio-types';
import {
  buildGmailComposeUrl,
  buildMailtoHref,
  buildTelHref,
  buildWhatsappUrl,
  mergeSiteContact,
} from '@/lib/contact-channels';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { DirectMailModal } from '@/components/portfolio/DirectMailModal';
import { CinematicReveal } from '@/components/ui/CinematicReveal';

interface ContactInfoClientProps {
  initialSite: SiteSettingsView;
}

type CopiedField = 'email' | 'phone' | null;

export function ContactInfoClient({ initialSite }: ContactInfoClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();
  const site = mergeSiteContact(initialSite, remotePortfolio?.site);

  const [copiedField, setCopiedField] = useState<CopiedField>(null);
  const [mailModalOpen, setMailModalOpen] = useState(false);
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
      }, 2000);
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
      <div className="mx-auto max-w-[1360px] px-6 py-14 md:px-10 lg:py-20">
        <header className="mb-14 border-b border-[var(--border-hairline)] pb-10">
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

        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <CinematicReveal className="lg:col-span-5">
            <p className="whitespace-pre-line text-base leading-relaxed text-[var(--text-secondary)]">
              {site.bio ||
                'Available for cinematography, directing, commercial campaigns, narrative projects, and editorial post-production collaborations.'}
            </p>
            {site.availabilityNote ? (
              <p className="mt-6 border-t border-[var(--border-hairline)] pt-4 text-sm text-[var(--text-primary)]">
                {site.availabilityNote}
              </p>
            ) : null}
          </CinematicReveal>

          <CinematicReveal delayMs={75} className="lg:col-span-7">
            {hasAnyChannel ? (
              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {emailHref ? (
                  <div className="flex flex-col sm:flex-row sm:items-stretch sm:justify-between">
                    <button
                      type="button"
                      onClick={() => setMailModalOpen(true)}
                      aria-label={`Write and send mail to ${site.contactEmail}`}
                      className="contact-channel-link btn-clicky group flex min-w-0 flex-1 cursor-pointer items-center gap-4 px-6 py-6 text-left sm:gap-5 sm:px-8"
                    >
                      <span
                        aria-hidden="true"
                        className="contact-channel-icon inline-flex h-11 w-11 shrink-0 items-center justify-center"
                      >
                        <Mail className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                          Email · Write &amp; Send
                        </span>
                        <span className="contact-channel-value mt-1 block break-all text-sm font-medium sm:break-normal sm:text-base">
                          {site.contactEmail}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="contact-channel-arrow h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                    <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] px-6 py-3 sm:flex sm:items-center sm:border-t-0 sm:border-l sm:px-5 sm:py-0">
                      {gmailUrl ? (
                        <a
                          href={gmailUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          aria-label={`Open Gmail to email ${site.contactEmail}`}
                          className="btn-water btn-water--muted inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 border px-3.5 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
                        >
                          <span>Gmail</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleCopy('email', site.contactEmail)}
                        aria-label="Copy email address"
                        className="btn-water btn-water--muted inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 border px-3.5 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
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
                      className="contact-channel-link btn-clicky group flex min-w-0 flex-1 items-center gap-4 px-6 py-6 sm:gap-5 sm:px-8"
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
                    <div className="flex items-center border-t border-[var(--border-hairline)] px-6 py-3 sm:border-t-0 sm:border-l sm:px-5 sm:py-0">
                      <button
                        type="button"
                        onClick={() => handleCopy('phone', site.contactPhone)}
                        aria-label="Copy phone number"
                        className="btn-water btn-water--muted inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 border px-3.5 py-2 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:w-auto"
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
                    className="contact-channel-link btn-clicky group flex items-center gap-4 px-6 py-6 sm:gap-5 sm:px-8"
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
                      <div className="flex items-center gap-4 px-6 py-6 sm:px-8">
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
                      <div className="flex items-center gap-4 px-6 py-6 sm:px-8">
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
                  <div className="px-6 py-6 sm:px-8">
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
              <div className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 md:p-10">
                <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  Bookings &amp; Inquiries
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Direct booking channels, representation details, and external social links will be published here once confirmed.
                </p>
              </div>
            )}
          </CinematicReveal>
        </div>
      </div>

      {site.contactEmail ? (
        <DirectMailModal
          open={mailModalOpen}
          recipientEmail={site.contactEmail}
          recipientName={site.siteName || 'KHONDOKAR THANVIR SHARIA'}
          onClose={() => setMailModalOpen(false)}
        />
      ) : null}
    </section>
  );
}
