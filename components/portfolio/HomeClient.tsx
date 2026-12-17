'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Mail, Play } from 'lucide-react';
import type { MediaItem, PortfolioCatalogData, ShootItem } from '@/lib/portfolio-types';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { mergeSiteContact } from '@/lib/contact-channels';
import { DirectMailModal } from '@/components/portfolio/DirectMailModal';
import { CinematicReveal } from '@/components/ui/CinematicReveal';
import { ParallaxFrame } from '@/components/ui/ParallaxFrame';

interface HomeClientProps {
  initialCatalog: PortfolioCatalogData;
}

interface SpreadEntry {
  key: string;
  href: string;
  title: string;
  role: string;
  meta: string[];
  caption: string;
  media: {
    src: string;
    alt: string;
    kind: 'image' | 'video';
    poster?: string | null;
  };
  companion?: {
    src: string;
    alt: string;
  } | null;
}

function buildSelectedSpreads(shoots: ShootItem[], photography: MediaItem[]): SpreadEntry[] {
  const entries: SpreadEntry[] = [];

  shoots.forEach((shoot, idx) => {
    const primaryVideo = shoot.videos[0] ?? null;
    const primaryPhoto = shoot.photos[0] ?? null;
    const secondaryPhoto = shoot.photos[1] ?? shoot.photos[0] ?? null;
    const leadSrc = shoot.coverPath ?? primaryPhoto?.publicPath ?? primaryVideo?.posterPath ?? null;

    if (primaryVideo && !leadSrc) {
      entries.push({
        key: `shoot-${shoot.slug}-${idx}`,
        href: `/shoot?project=${encodeURIComponent(shoot.slug)}`,
        title: shoot.title,
        role: shoot.role,
        meta: [shoot.category, shoot.year].filter(Boolean),
        caption: shoot.description || primaryVideo.caption || '',
        media: {
          src: primaryVideo.publicPath,
          alt: primaryVideo.altText || shoot.title,
          kind: 'video',
          poster: primaryVideo.posterPath ?? shoot.coverPath,
        },
        companion: secondaryPhoto
          ? {
              src: secondaryPhoto.publicPath,
              alt: secondaryPhoto.altText || `${shoot.title} frame`,
            }
          : null,
      });
      return;
    }

    if (leadSrc) {
      const companionCandidate =
        shoot.photos.find((p) => p.publicPath !== leadSrc) ?? shoot.photos[0] ?? null;
      entries.push({
        key: `shoot-${shoot.slug}-${idx}`,
        href: `/shoot?project=${encodeURIComponent(shoot.slug)}`,
        title: shoot.title,
        role: shoot.role,
        meta: [shoot.category, shoot.year].filter(Boolean),
        caption: shoot.description,
        media: {
          src: leadSrc,
          alt: `${shoot.title} frame`,
          kind: primaryVideo ? 'video' : 'image',
          poster: leadSrc,
        },
        companion: companionCandidate
          ? {
              src: companionCandidate.publicPath,
              alt: companionCandidate.altText || `${shoot.title} still`,
            }
          : null,
      });
    }
  });

  // Append selected stills so Home presents a curated rhythm of moving image and photography
  const photoLimit = entries.length === 0 ? 4 : 2;
  photography.slice(0, photoLimit).forEach((photo, idx) => {
    entries.push({
      key: `photo-${photo.id}-${idx}`,
      href: '/photography',
      title: photo.altText || `Selected Still ${String(idx + 1).padStart(2, '0')}`,
      role: 'Still Photography',
      meta: ['Photography'],
      caption: photo.caption,
      media: {
        src: photo.publicPath,
        alt: photo.altText || photo.filename,
        kind: 'image',
      },
      companion: null,
    });
  });

  return entries;
}

export function HomeClient({ initialCatalog }: HomeClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();
  const [mailModalOpen, setMailModalOpen] = useState(false);

  const site = mergeSiteContact(initialCatalog.site, remotePortfolio?.site);
  const shoots =
    remotePortfolio && remotePortfolio.shoots.length > 0
      ? remotePortfolio.shoots
      : initialCatalog.shoots;
  const photography =
    remotePortfolio && remotePortfolio.photography.length > 0
      ? remotePortfolio.photography
      : initialCatalog.photography;

  const brandName = site.siteName || 'Studio Archive';
  const roleLine = site.professionalTitle || 'Cinematographer & Video Editor';
  const spreads = buildSelectedSpreads(shoots, photography);

  const hasCustomCapabilities = site.skills.length > 0 || site.experience.length > 0;
  const coreDisciplines =
    site.skills.length > 0
      ? site.skills
      : ['Cinematography', 'Narrative & Commercial Editing', 'Editorial Stills'];

  return (
    <>
      {/* 1. COVER — Single Wide Centered Editorial Composition */}
      <section
        aria-labelledby="cover-heading"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
      >
        <div
          className={`mx-auto flex max-w-[1360px] flex-col items-center px-6 text-center md:px-10 ${
            site.heroMedia
              ? 'pt-14 pb-16 md:pt-20 md:pb-24'
              : 'justify-center py-20 md:py-28 lg:py-36'
          }`}
        >
          {/* Quiet single-line editorial header descriptor */}
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            <span>{roleLine}</span>
            {site.location ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{site.location}</span>
              </>
            ) : null}
          </p>

          {/* Emblem + Oversized Sans-Serif Title unified as one cover block */}
          <div className="mt-8 flex w-full max-w-[1180px] flex-col items-center">
            {site.logoPath ? (
              <img
                src={site.logoPath}
                alt={site.siteName ? `${site.siteName} emblem` : 'Brand emblem'}
                referrerPolicy="no-referrer"
                className="mb-6 h-14 w-auto object-contain sm:h-18"
              />
            ) : null}

            <h1
              id="cover-heading"
              className="font-[family-name:var(--font-display)] text-[clamp(2.4rem,6.6vw,6rem)] leading-[0.94] font-bold tracking-[-0.03em] text-balance text-[var(--text-primary)] uppercase"
            >
              {brandName}
            </h1>
          </div>

          {/* Integrated client cover visual when supplied; intentionally typographic when not yet supplied */}
          {site.heroMedia ? (
            <ParallaxFrame
              amplitudePx={18}
              className="mt-10 w-full max-w-[1160px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            >
              {site.heroMedia.mediaKind === 'video' ? (
                <video
                  src={site.heroMedia.publicPath}
                  poster={site.heroPosterPath ?? undefined}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={site.heroMedia.altText || `${brandName} cover reel`}
                  className="block h-auto max-h-[70vh] w-full bg-black"
                />
              ) : (
                <img
                  src={site.heroMedia.publicPath}
                  alt={site.heroMedia.altText || `${brandName} cover frame`}
                  referrerPolicy="no-referrer"
                  className="block aspect-[16/9] max-h-[70vh] w-full object-cover"
                />
              )}
            </ParallaxFrame>
          ) : (
            <div className="mt-12 w-full max-w-3xl border-t border-[var(--border-hairline)] pt-8">
              <div className="flex flex-col items-center justify-center gap-2 text-xs font-medium tracking-[0.18em] text-[var(--text-secondary)] uppercase sm:flex-row sm:gap-x-8">
                <span>Selected Motion</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <span>Still Photography</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <span>Editorial Cuts</span>
              </div>
            </div>
          )}

          {/* Neutral Off-White / Outline Navigation Actions */}
          <div className="mt-10 flex w-full flex-col items-center justify-center gap-3.5 sm:w-auto sm:flex-row sm:gap-4">
            <Link
              href="/shoot"
              className="btn-water btn-water--solid inline-flex min-h-[44px] w-full max-w-[260px] items-center justify-center gap-2.5 px-7 py-3 text-xs font-semibold tracking-[0.16em] uppercase sm:w-auto"
            >
              <span>View Shoot</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/photography"
              className="btn-water inline-flex min-h-[44px] w-full max-w-[260px] items-center justify-center gap-2.5 border border-[var(--border-strong)] bg-transparent px-7 py-3 text-xs font-medium tracking-[0.16em] uppercase sm:w-auto"
            >
              <span>View Photography</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. PROFILE — Three-Part Editorial Rhythm (Portrait · Introduction · Skills & Experience) */}
      <section
        aria-labelledby="profile-heading"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-[1360px] px-6 py-16 md:px-10 lg:py-24">
          <CinematicReveal className="mb-10 flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-4">
            <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
              01. Profile
            </p>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {roleLine}
            </span>
          </CinematicReveal>

          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Part 1: Portrait */}
            <CinematicReveal className="lg:col-span-4">
              {site.portraitMedia ? (
                <figure className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <ParallaxFrame amplitudePx={20}>
                    <img
                      src={site.portraitMedia.publicPath}
                      alt={site.portraitMedia.altText || `${brandName} portrait`}
                      referrerPolicy="no-referrer"
                      className="block aspect-[4/5] w-full object-cover object-top"
                    />
                  </ParallaxFrame>
                </figure>
              ) : (
                <div className="flex aspect-[4/5] w-full flex-col justify-between border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-8">
                  <p className="font-mono text-xs tracking-[0.18em] text-[var(--text-muted)] uppercase">
                    Portrait
                  </p>
                  <div className="flex flex-1 items-center justify-center py-8">
                    {site.logoPath ? (
                      <img
                        src={site.logoPath}
                        alt={site.siteName ? `${site.siteName} monogram` : 'Monogram'}
                        referrerPolicy="no-referrer"
                        className="h-20 w-auto object-contain opacity-90 sm:h-24"
                      />
                    ) : (
                      <span className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-[var(--text-primary)]">
                        KTS
                      </span>
                    )}
                  </div>
                  <div className="border-t border-[var(--border-hairline)] pt-4">
                    <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.04em] text-[var(--text-primary)] uppercase">
                      {brandName}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {roleLine}
                    </p>
                  </div>
                </div>
              )}
            </CinematicReveal>

            {/* Part 2: Short Introduction */}
            <CinematicReveal delayMs={75} className="flex flex-col justify-between lg:col-span-4">
              <div>
                <h2
                  id="profile-heading"
                  className="font-[family-name:var(--font-display)] text-3xl leading-[1.08] font-semibold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-4xl"
                >
                  {brandName}
                </h2>
                <p className="mt-6 whitespace-pre-line text-base leading-relaxed text-[var(--text-secondary)]">
                  {site.bio ||
                    'Cinematographer and video editor working across narrative film, commercial campaigns, music visuals, and editorial photography.'}
                </p>
              </div>

              {(site.location || site.availabilityNote || site.representation) ? (
                <dl className="mt-8 space-y-4 border-t border-[var(--border-hairline)] pt-6 text-sm">
                  {site.location ? (
                    <div className="flex justify-between gap-4">
                      <dt className="text-xs tracking-wider text-[var(--text-muted)] uppercase">
                        Base
                      </dt>
                      <dd className="text-right text-[var(--text-primary)]">
                        {site.location}
                      </dd>
                    </div>
                  ) : null}
                  {site.availabilityNote ? (
                    <div className="flex justify-between gap-4">
                      <dt className="text-xs tracking-wider text-[var(--text-muted)] uppercase">
                        Availability
                      </dt>
                      <dd className="text-right text-[var(--text-primary)]">
                        {site.availabilityNote}
                      </dd>
                    </div>
                  ) : null}
                  {site.representation ? (
                    <div className="flex justify-between gap-4">
                      <dt className="text-xs tracking-wider text-[var(--text-muted)] uppercase">
                        Representation
                      </dt>
                      <dd className="text-right text-[var(--text-primary)]">
                        {site.representation}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </CinematicReveal>

            {/* Part 3: Compact Group of Relevant Skills or Experience */}
            <CinematicReveal delayMs={150} className="lg:col-span-4">
              <div className="border-t border-[var(--border-hairline)] pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
                <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  {site.experience.length > 0 ? 'Skills & Experience' : 'Core Practice'}
                </p>

                <ul className="mt-5 divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
                  {coreDisciplines.map((skill) => (
                    <li
                      key={skill}
                      className="flex items-center justify-between py-3.5 text-sm text-[var(--text-primary)]"
                    >
                      <span>{skill}</span>
                    </li>
                  ))}
                </ul>

                {hasCustomCapabilities && site.experience.length > 0 ? (
                  <div className="mt-8">
                    <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                      Credits &amp; Experience
                    </p>
                    <ul className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
                      {site.experience.map((item, idx) => (
                        <li
                          key={`${item.role}-${item.organization}-${idx}`}
                          className="py-3.5"
                        >
                          <div className="flex items-baseline justify-between gap-4">
                            <span className="text-sm font-medium text-[var(--text-primary)]">
                              {item.role}
                            </span>
                            {item.period ? (
                              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                                {item.period}
                              </span>
                            ) : null}
                          </div>
                          {item.organization ? (
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                              {item.organization}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-8">
                  <Link
                    href="/contact-info"
                    className="inline-flex min-h-[44px] items-center gap-2 text-xs font-medium tracking-[0.18em] text-[var(--text-primary)] uppercase underline decoration-[var(--border-strong)] underline-offset-8 transition-colors hover:decoration-[var(--text-primary)]"
                  >
                    <span>Direct Contact &amp; Booking</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </CinematicReveal>
          </div>
        </div>
      </section>

      {/* 3. COLLABORATORS — Clean Row of Approved Client or Collaborator Logos When Supplied */}
      {site.collaborators.length > 0 ? (
        <section
          aria-labelledby="collaborators-heading"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
        >
          <CinematicReveal className="mx-auto max-w-[1360px] px-6 py-12 md:px-10 md:py-16">
            <div className="mb-8 flex items-baseline justify-between">
              <h2
                id="collaborators-heading"
                className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase"
              >
                02. Collaborators &amp; Clients
              </h2>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {String(site.collaborators.length).padStart(2, '0')}
              </span>
            </div>

            <ul className="grid grid-cols-2 items-center gap-8 border-t border-[var(--border-hairline)] pt-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {site.collaborators.map((item, idx) => {
                const logoEl = (
                  <img
                    src={item.logoPath}
                    alt={item.name || 'Collaborator logo'}
                    referrerPolicy="no-referrer"
                    className="mx-auto h-9 w-auto max-w-[140px] object-contain opacity-80 grayscale transition-all duration-200 hover:opacity-100 hover:grayscale-0"
                  />
                );
                return (
                  <li key={`${item.logoPath}-${idx}`} className="flex items-center justify-center">
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={item.name || 'Collaborator website'}
                        className="inline-flex min-h-[44px] items-center justify-center px-2"
                      >
                        {logoEl}
                      </a>
                    ) : (
                      <div className="inline-flex min-h-[44px] items-center justify-center px-2">
                        {logoEl}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </CinematicReveal>
        </section>
      ) : null}

      {/* 4. SELECTED PROJECTS — Alternating Editorial Sequence of Spreads */}
      <section
        aria-labelledby="selected-projects-heading"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
      >
        <div className="mx-auto max-w-[1360px] px-6 py-16 md:px-10 lg:py-24">
          <CinematicReveal className="mb-12 flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                {site.collaborators.length > 0 ? '03. Selected Projects' : '02. Selected Projects'}
              </p>
              <h2
                id="selected-projects-heading"
                className="mt-3 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-5xl"
              >
                Motion &amp; Stills
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <Link
                href="/shoot"
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium tracking-[0.16em] text-[var(--text-primary)] uppercase underline decoration-[var(--border-strong)] underline-offset-8 transition-colors hover:decoration-[var(--text-primary)]"
              >
                <span>All Shoots</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/photography"
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase underline decoration-transparent underline-offset-8 transition-colors hover:text-[var(--text-primary)] hover:decoration-[var(--border-strong)]"
              >
                <span>All Photography</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </CinematicReveal>

          {spreads.length > 0 ? (
            <div className="space-y-16 lg:space-y-24">
              {spreads.map((spread, index) => {
                const layoutPattern = index % 3;
                const metaLine = [spread.role, ...spread.meta].filter(Boolean);

                // Pattern 0: Wide Full-Bleed Plate Spread
                if (layoutPattern === 0) {
                  return (
                    <CinematicReveal
                      as="article"
                      key={spread.key}
                      className="border-b border-[var(--border-hairline)] pb-14 last:border-b-0 last:pb-0"
                    >
                      <Link href={spread.href} className="group block">
                        <div className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                          {spread.media.kind === 'video' ? (
                            <video
                              src={spread.media.src}
                              poster={spread.media.poster ?? undefined}
                              muted
                              loop
                              playsInline
                              preload="metadata"
                              className="block aspect-[16/9] max-h-[75vh] w-full bg-black object-cover"
                            />
                          ) : (
                            <ParallaxFrame amplitudePx={14}>
                              <img
                                src={spread.media.src}
                                alt={spread.media.alt}
                                loading={index === 0 ? 'eager' : 'lazy'}
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="block aspect-[16/9] max-h-[75vh] w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.015]"
                              />
                            </ParallaxFrame>
                          )}
                          {spread.media.kind === 'video' ? (
                            <span
                              aria-hidden="true"
                              className="absolute right-5 bottom-5 inline-flex h-11 w-11 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-canvas)]/90 text-[var(--text-primary)] transition-colors group-hover:bg-[var(--ui-solid-bg)] group-hover:text-[var(--ui-solid-ink)]"
                            >
                              <Play className="h-4 w-4" />
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-baseline">
                          <div className="md:col-span-5">
                            <h3 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase transition-opacity group-hover:opacity-80 sm:text-3xl">
                              {spread.title}
                            </h3>
                            {metaLine.length > 0 ? (
                              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs tracking-wider text-[var(--text-secondary)] uppercase">
                                {metaLine.map((part, idx) => (
                                  <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                                    {idx > 0 ? <span aria-hidden="true">·</span> : null}
                                    <span className={/^\d{4}$/.test(part) ? 'font-mono tabular-nums' : ''}>
                                      {part}
                                    </span>
                                  </span>
                                ))}
                              </p>
                            ) : null}
                          </div>

                          <div className="md:col-span-7 md:text-right">
                            {spread.caption ? (
                              <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] md:ml-auto">
                                {spread.caption}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </Link>
                    </CinematicReveal>
                  );
                }

                // Pattern 1: Paired Horizontal + Occasional Vertical Still Spread
                if (layoutPattern === 1) {
                  return (
                    <CinematicReveal
                      as="article"
                      key={spread.key}
                      className="border-b border-[var(--border-hairline)] pb-14 last:border-b-0 last:pb-0"
                    >
                      <Link href={spread.href} className="group block">
                        <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12 lg:gap-8">
                          <div
                            className={`overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
                              spread.companion ? 'lg:col-span-8' : 'lg:col-span-8'
                            }`}
                          >
                            {spread.media.kind === 'video' ? (
                              <video
                                src={spread.media.src}
                                poster={spread.media.poster ?? undefined}
                                muted
                                loop
                                playsInline
                                preload="metadata"
                                className="block aspect-[16/10] w-full bg-black object-cover"
                              />
                            ) : (
                              <ParallaxFrame amplitudePx={14}>
                                <img
                                  src={spread.media.src}
                                  alt={spread.media.alt}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="block aspect-[16/10] w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                                />
                              </ParallaxFrame>
                            )}
                          </div>

                          <div className="flex flex-col justify-between gap-6 lg:col-span-4">
                            {spread.companion ? (
                              <ParallaxFrame
                                amplitudePx={12}
                                className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                              >
                                <img
                                  src={spread.companion.src}
                                  alt={spread.companion.alt}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="block aspect-[4/5] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                                />
                              </ParallaxFrame>
                            ) : null}

                            <div>
                              {metaLine.length > 0 ? (
                                <p className="flex flex-wrap items-center gap-2 text-xs tracking-wider text-[var(--text-secondary)] uppercase">
                                  {metaLine.map((part, idx) => (
                                    <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                                      {idx > 0 ? <span aria-hidden="true">·</span> : null}
                                      <span className={/^\d{4}$/.test(part) ? 'font-mono tabular-nums' : ''}>
                                        {part}
                                      </span>
                                    </span>
                                  ))}
                                </p>
                              ) : null}
                              <h3 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase transition-opacity group-hover:opacity-80">
                                {spread.title}
                              </h3>
                              {spread.caption ? (
                                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                                  {spread.caption}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </Link>
                    </CinematicReveal>
                  );
                }

                // Pattern 2: Vertical Portrait Anchor + Editorial Copy Spread
                return (
                  <CinematicReveal
                    as="article"
                    key={spread.key}
                    className="border-b border-[var(--border-hairline)] pb-14 last:border-b-0 last:pb-0"
                  >
                    <Link href={spread.href} className="group block">
                      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
                        <ParallaxFrame
                          amplitudePx={16}
                          className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-5"
                        >
                          <img
                            src={spread.media.src}
                            alt={spread.media.alt}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="block aspect-[4/5] w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                          />
                        </ParallaxFrame>

                        <div className="flex flex-col justify-between gap-6 lg:col-span-7">
                          {spread.companion ? (
                            <ParallaxFrame
                              amplitudePx={12}
                              className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                            >
                              <img
                                src={spread.companion.src}
                                alt={spread.companion.alt}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="block aspect-[16/9] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                              />
                            </ParallaxFrame>
                          ) : null}

                          <div className="border-t border-[var(--border-hairline)] pt-6">
                            {metaLine.length > 0 ? (
                              <p className="flex flex-wrap items-center gap-2 text-xs tracking-wider text-[var(--text-secondary)] uppercase">
                                {metaLine.map((part, idx) => (
                                  <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                                    {idx > 0 ? <span aria-hidden="true">·</span> : null}
                                    <span className={/^\d{4}$/.test(part) ? 'font-mono tabular-nums' : ''}>
                                      {part}
                                    </span>
                                  </span>
                                ))}
                              </p>
                            ) : null}
                            <h3 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase transition-opacity group-hover:opacity-80 sm:text-3xl">
                              {spread.title}
                            </h3>
                            {spread.caption ? (
                              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
                                {spread.caption}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </Link>
                  </CinematicReveal>
                );
              })}
            </div>
          ) : (
            /* Editorial archive index when projects/photos have not yet been published */
            <CinematicReveal className="grid grid-cols-1 gap-8 md:grid-cols-12">
              <Link
                href="/shoot"
                className="group flex flex-col justify-between border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 transition-colors hover:border-[var(--border-strong)] md:col-span-7 md:min-h-[340px] md:p-10"
              >
                <div className="flex items-center justify-between text-xs tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  <span>Showreel &amp; Motion</span>
                  <ArrowUpRight
                    className="h-4 w-4 text-[var(--text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--text-primary)]"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-12">
                  <h3 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-4xl">
                    Shoot
                  </h3>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
                    Cinematography, showreel cuts, and motion project spreads prepared in the portfolio catalog.
                  </p>
                </div>
              </Link>

              <Link
                href="/photography"
                className="group flex flex-col justify-between border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 transition-colors hover:border-[var(--border-strong)] md:col-span-5 md:min-h-[340px] md:p-10"
              >
                <div className="flex items-center justify-between text-xs tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  <span>Stills Spreads</span>
                  <ArrowUpRight
                    className="h-4 w-4 text-[var(--text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--text-primary)]"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-12">
                  <h3 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-4xl">
                    Photography
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Portrait and landscape stills presented in mixed editorial spreads.
                  </p>
                </div>
              </Link>
            </CinematicReveal>
          )}
        </div>
      </section>

      {/* 5. CLOSING CONTACT PANEL — Dark Visual Panel with Client Contact Link */}
      <section
        aria-labelledby="home-contact-cta"
        className="bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-[1360px] px-6 py-16 md:px-10 lg:py-24">
          <CinematicReveal className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-14 text-center sm:px-12 md:py-20">
            {site.logoPath ? (
              <img
                src={site.logoPath}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="mx-auto mb-6 h-10 w-auto object-contain opacity-85"
              />
            ) : null}
            <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
              Direct Contact &amp; Bookings
            </p>
            <h2
              id="home-contact-cta"
              className="mx-auto mt-4 max-w-3xl font-[family-name:var(--font-display)] text-3xl leading-[1.06] font-semibold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-5xl"
            >
              Available for cinematography, directing, and editorial work
            </h2>
            {site.availabilityNote ? (
              <p className="mx-auto mt-4 max-w-xl text-sm text-[var(--text-secondary)]">
                {site.availabilityNote}
              </p>
            ) : null}

            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/contact-info"
                className="btn-water btn-water--solid inline-flex min-h-[44px] items-center gap-2.5 px-7 py-3 text-xs font-semibold tracking-[0.16em] uppercase"
              >
                <span>Contact Info</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              {site.contactEmail ? (
                <button
                  type="button"
                  onClick={() => setMailModalOpen(true)}
                  aria-label={`Write and send mail to ${site.contactEmail}`}
                  className="btn-water inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-strong)] bg-transparent px-7 py-3 text-xs font-medium tracking-[0.16em] uppercase"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{site.contactEmail}</span>
                </button>
              ) : null}
            </div>
          </CinematicReveal>
        </div>
      </section>

      {site.contactEmail ? (
        <DirectMailModal
          open={mailModalOpen}
          recipientEmail={site.contactEmail}
          recipientName={brandName}
          onClose={() => setMailModalOpen(false)}
        />
      ) : null}
    </>
  );
}
