'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Play, X } from 'lucide-react';
import type { PortfolioCatalogData, ShootItem } from '@/lib/portfolio-types';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { PlaceholderFrame } from '@/components/ui/PlaceholderFrame';
import { CinematicReveal } from '@/components/ui/CinematicReveal';
import { ParallaxFrame } from '@/components/ui/ParallaxFrame';
import { mergeShootLists, toStreamableMediaSrc } from '@/lib/media/media-url';

interface ShootGalleryClientProps {
  initialCatalog: PortfolioCatalogData;
}

export function ShootGalleryClient({ initialCatalog }: ShootGalleryClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();

  const showreelMedia =
    initialCatalog.site.showreelMedia ?? remotePortfolio?.site?.showreelMedia ?? null;
  const showreelPosterPath =
    initialCatalog.site.showreelPosterPath ?? remotePortfolio?.site?.showreelPosterPath ?? null;
  const shoots = mergeShootLists(initialCatalog.shoots, remotePortfolio?.shoots);

  const [activeShoot, setActiveShoot] = useState<ShootItem | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const lastTriggerSlugRef = useRef<string | null>(null);
  const deepLinkHandledRef = useRef(false);

  const stopAllDialogVideos = useCallback(() => {
    for (const video of videoRefs.current) {
      if (video && !video.paused) {
        video.pause();
      }
    }
    videoRefs.current = [];
  }, []);

  const openShootDialog = useCallback((shoot: ShootItem) => {
    lastTriggerSlugRef.current = shoot.slug;
    setActiveShoot(shoot);
  }, []);

  const closeShootDialog = useCallback(() => {
    stopAllDialogVideos();
    setActiveShoot(null);
    const slug = lastTriggerSlugRef.current;
    if (slug) {
      requestAnimationFrame(() => {
        triggerRefs.current[slug]?.focus();
      });
    }
  }, [stopAllDialogVideos]);

  useEffect(() => {
    if (deepLinkHandledRef.current || shoots.length === 0) return;
    const requestedSlug = new URLSearchParams(window.location.search).get('project');
    if (requestedSlug) {
      const matched = shoots.find((item) => item.slug === requestedSlug);
      if (matched) {
        deepLinkHandledRef.current = true;
        const timer = window.setTimeout(() => {
          openShootDialog(matched);
        }, 0);
        return () => window.clearTimeout(timer);
      }
    }
    deepLinkHandledRef.current = true;
  }, [openShootDialog, shoots]);

  useEffect(() => {
    if (!activeShoot) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeShootDialog();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopAllDialogVideos();
    };
  }, [activeShoot, closeShootDialog, stopAllDialogVideos]);

  return (
    <section className="bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-6 py-14 md:px-10 lg:py-20">
        <header className="mb-14 border-b border-[var(--border-hairline)] pb-10">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Cinematography &amp; Editing
          </p>
          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-6xl">
              Shoot
            </h1>
            {shoots.length > 0 ? (
              <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {shoots.length} {shoots.length === 1 ? 'project' : 'projects'}
              </p>
            ) : null}
          </div>
        </header>

        {/* Larger Main Showreel Showcase */}
        <section aria-labelledby="showreel-heading" className="mb-20 border-b border-[var(--border-hairline)] pb-16">
          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                01. Featured Reel
              </p>
              <h2
                id="showreel-heading"
                className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-4xl"
              >
                Showreel
              </h2>
            </div>
            {showreelMedia?.caption ? (
              <p className="max-w-md text-sm text-[var(--text-secondary)] md:text-right">
                {showreelMedia.caption}
              </p>
            ) : null}
          </div>

          {showreelMedia && showreelMedia.mediaKind === 'video' ? (
            <div className="surface-panel-matte overflow-hidden bg-black">
              <video
                src={toStreamableMediaSrc(showreelMedia.publicPath)}
                poster={showreelPosterPath ? toStreamableMediaSrc(showreelPosterPath) : undefined}
                controls
                playsInline
                preload="metadata"
                aria-label={showreelMedia.altText || 'Main showreel'}
                className="block h-auto max-h-[82vh] w-full bg-black"
              />
            </div>
          ) : (
            <PlaceholderFrame
              label="Main Showreel"
              hint="Featured cinematography and editing showreel will screen here once published."
              kind="video"
              aspectClassName="aspect-[21/9]"
            />
          )}
        </section>

        {/* Project Groups: Video, Supporting Stills & Brief Credits */}
        <section aria-labelledby="shoot-projects-heading">
          <div className="mb-12 flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-5">
            <div>
              <p className="text-xs font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
                02. Project Groups
              </p>
              <h2
                id="shoot-projects-heading"
                className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-4xl"
              >
                Selected Shoots
              </h2>
            </div>
          </div>

          {shoots.length > 0 ? (
            <div className="space-y-16 lg:space-y-24">
              {shoots.map((shoot, index) => {
                const metaParts = [shoot.role, shoot.category, shoot.year].filter(
                  (part) => part.trim().length > 0,
                );
                const leadCover =
                  shoot.coverPath ??
                  shoot.videos[0]?.posterPath ??
                  shoot.photos[0]?.publicPath ??
                  null;
                const supportingStills = shoot.photos
                  .filter((p) => p.publicPath !== leadCover)
                  .slice(0, 2);

                return (
                  <CinematicReveal
                    as="article"
                    key={shoot.id}
                    className="border-b border-[var(--border-hairline)] pb-14 last:border-b-0 last:pb-0"
                  >
                    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                      <div>
                        {metaParts.length > 0 ? (
                          <p className="flex flex-wrap items-center gap-2 text-xs tracking-wider text-[var(--text-secondary)] uppercase">
                            {metaParts.map((part, idx) => (
                              <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                                {idx > 0 ? <span aria-hidden="true">·</span> : null}
                                <span className={part === shoot.year ? 'font-mono tabular-nums' : ''}>
                                  {part}
                                </span>
                              </span>
                            ))}
                          </p>
                        ) : null}

                        <h3 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-4xl">
                          {shoot.title}
                        </h3>
                      </div>

                      <button
                        ref={(el) => {
                          triggerRefs.current[shoot.slug] = el;
                        }}
                        type="button"
                        onClick={() => openShootDialog(shoot)}
                        aria-label={`Open shoot: ${shoot.title}`}
                        className="btn-water btn-water--glass inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-medium tracking-[0.16em] uppercase backdrop-blur-xl backdrop-saturate-150"
                      >
                        <span>Watch &amp; Credits</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                      {/* Lead Film / Frame */}
                      <div className={supportingStills.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}>
                        <button
                          type="button"
                          data-no-ripple="true"
                          onClick={() => openShootDialog(shoot)}
                          aria-label={`Play shoot: ${shoot.title}`}
                          className="btn-clicky-card group relative block w-full overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-left focus-visible:outline-none"
                        >
                          <div className="relative aspect-[16/9] overflow-hidden bg-black">
                            {leadCover ? (
                              <ParallaxFrame amplitudePx={14} className="h-full w-full">
                                <img
                                  src={toStreamableMediaSrc(leadCover)}
                                  alt={`${shoot.title} poster`}
                                  loading={index < 2 ? 'eager' : 'lazy'}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.015]"
                                />
                              </ParallaxFrame>
                            ) : shoot.videos[0] ? (
                              <video
                                src={toStreamableMediaSrc(shoot.videos[0].publicPath)}
                                muted
                                playsInline
                                preload="metadata"
                                aria-label={shoot.videos[0].altText || `${shoot.title} preview frame`}
                                className="h-full w-full bg-black object-cover transition-transform duration-500 group-hover:scale-[1.015]"
                              />
                            ) : (
                              <PlaceholderFrame
                                label={shoot.title}
                                kind="video"
                                aspectClassName="aspect-[16/9]"
                              />
                            )}
                            <span
                              aria-hidden="true"
                              className="absolute right-5 bottom-5 inline-flex h-12 w-12 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-canvas)]/90 text-[var(--text-primary)] transition-colors group-hover:bg-[var(--ui-solid-bg)] group-hover:text-[var(--ui-solid-ink)]"
                            >
                              <Play className="h-4 w-4" />
                            </span>
                          </div>
                        </button>
                      </div>

                      {/* Supporting Stills & Brief Credits Column */}
                      {supportingStills.length > 0 ? (
                        <div className="flex flex-col gap-6 lg:col-span-4">
                          {supportingStills.map((still) => (
                            <button
                              key={still.id}
                              type="button"
                              data-no-ripple="true"
                              onClick={() => openShootDialog(shoot)}
                              aria-label={`View still from ${shoot.title}`}
                              className="btn-clicky-card group block overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-left focus-visible:outline-none"
                            >
                              <img
                                src={still.publicPath}
                                alt={still.altText || `${shoot.title} supporting still`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                              />
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {shoot.description ? (
                      <p className="mt-5 max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
                        {shoot.description}
                      </p>
                    ) : null}
                  </CinematicReveal>
                );
              })}
            </div>
          ) : (
            <PlaceholderFrame
              label="Selected Shoots"
              hint="Individual film spreads, supporting stills, and credits will appear here once published."
              kind="video"
              aspectClassName="aspect-[21/9]"
            />
          )}
        </section>
      </div>

      {/* Accessible Shoot Dialog */}
      {activeShoot ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeShoot.title}
          className="fixed inset-0 z-50 overflow-y-auto bg-[#16171A]/95 p-4 backdrop-blur-sm md:p-8"
        >
          <div className="surface-panel-matte mx-auto max-w-5xl overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] p-6">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-xs tracking-wider text-[var(--text-secondary)] uppercase">
                  {[activeShoot.role, activeShoot.category, activeShoot.year]
                    .filter(Boolean)
                    .map((item, idx) => (
                      <span key={`${item}-${idx}`} className="inline-flex items-center gap-2">
                        {idx > 0 ? <span aria-hidden="true">·</span> : null}
                        <span className={item === activeShoot.year ? 'font-mono tabular-nums' : ''}>
                          {item}
                        </span>
                      </span>
                    ))}
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--text-primary)] uppercase">
                  {activeShoot.title}
                </h2>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeShootDialog}
                aria-label={`Close ${activeShoot.title}`}
                className="btn-water btn-water--glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl backdrop-blur-xl backdrop-saturate-150"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-8 p-6">
              {activeShoot.description ? (
                <p className="max-w-3xl whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                  {activeShoot.description}
                </p>
              ) : null}

              {activeShoot.videos.length > 0 ? (
                <div className="space-y-6">
                  {activeShoot.videos.map((video, idx) => (
                    <figure
                      key={video.id}
                      className="border border-[var(--border-hairline)] bg-black"
                    >
                      <video
                        ref={(el) => {
                          videoRefs.current[idx] = el;
                        }}
                        src={toStreamableMediaSrc(video.publicPath)}
                        poster={
                          video.posterPath ?? activeShoot.coverPath
                            ? toStreamableMediaSrc(video.posterPath ?? activeShoot.coverPath ?? '')
                            : undefined
                        }
                        controls
                        playsInline
                        preload="metadata"
                        aria-label={video.altText || `${activeShoot.title} video`}
                        className="mx-auto block h-auto max-h-[72vh] w-auto max-w-full bg-black"
                      />
                      {video.caption ? (
                        <figcaption className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {video.caption}
                        </figcaption>
                      ) : null}
                    </figure>
                  ))}
                </div>
              ) : null}

              {activeShoot.photos.length > 0 ? (
                <div className="space-y-4">
                  <h3 className="text-xs font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                    Supporting Stills
                  </h3>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {activeShoot.photos.map((photo) => (
                      <figure
                        key={photo.id}
                        className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                      >
                        <img
                          src={photo.publicPath}
                          alt={photo.altText || `${activeShoot.title} — ${photo.filename}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="block h-auto w-full"
                        />
                        {photo.caption ? (
                          <figcaption className="border-t border-[var(--border-hairline)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {photo.caption}
                          </figcaption>
                        ) : null}
                      </figure>
                    ))}
                  </div>
                </div>
              ) : null}

              {activeShoot.videos.length === 0 && activeShoot.photos.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No media files are currently available for this shoot.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
