'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Play, X } from 'lucide-react';
import type { PortfolioCatalogData, ShootItem } from '@/lib/portfolio-types';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { PlaceholderFrame } from '@/components/ui/PlaceholderFrame';
import { CinematicReveal } from '@/components/ui/CinematicReveal';
import { mergeShootLists, toStreamableMediaSrc } from '@/lib/media/media-url';

interface ShootGalleryClientProps {
  initialCatalog: PortfolioCatalogData;
}

export function ShootGalleryClient({ initialCatalog }: ShootGalleryClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();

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
      <div className="mx-auto max-w-[1220px] px-6 py-12 md:px-10 lg:py-16">
        <header className="mb-10 border-b border-[var(--border-hairline)] pb-7">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Cinematography &amp; Editing
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-5xl">
              Shoot
            </h1>
            {shoots.length > 0 ? (
              <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {shoots.length} {shoots.length === 1 ? 'project' : 'projects'}
              </p>
            ) : null}
          </div>
        </header>

        <section aria-label="Shoot projects">
          {shoots.length > 0 ? (
            <div className="grid grid-cols-1 auto-rows-fr gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
              {shoots.map((shoot, index) => {
                const leadCover =
                  shoot.coverPath ??
                  shoot.videos[0]?.posterPath ??
                  shoot.photos[0]?.publicPath ??
                  null;
                const leadVideo = shoot.videos[0] ?? null;
                const delay = ((index % 3) * 75) as 0 | 75 | 150;
                const metaLabel = [shoot.category, shoot.year]
                  .filter((part) => part && part.trim().length > 0)
                  .join(' · ');
                const clipCount = shoot.videos.length;
                const footerActionLabel =
                  clipCount > 1 ? `Watch (${clipCount} clips)` : 'Watch Film';

                return (
                  <CinematicReveal
                    as="article"
                    key={shoot.id}
                    delayMs={delay}
                    className="flex h-full"
                  >
                    <button
                      ref={(el) => {
                        triggerRefs.current[shoot.slug] = el;
                      }}
                      type="button"
                      data-no-ripple="true"
                      onClick={() => openShootDialog(shoot)}
                      aria-label={`Watch shoot: ${shoot.title}`}
                      className="glass-photo-card btn-clicky-card group flex h-full w-full cursor-pointer flex-col text-left"
                    >
                      <span className="glass-photo-card-shell flex h-full w-full flex-col">
                        {/* Compact Portrait-Friendly Poster Frame */}
                        <span className="relative block aspect-[4/5] w-full shrink-0 overflow-hidden border-b border-[var(--border-hairline)] bg-[#0f1013]">
                          {leadCover ? (
                            <img
                              src={toStreamableMediaSrc(leadCover)}
                              alt={`${shoot.title} poster`}
                              loading={index < 3 ? 'eager' : 'lazy'}
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="block h-full w-full object-cover object-[50%_20%] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.035]"
                            />
                          ) : leadVideo ? (
                            <video
                              src={(() => {
                                const streamUrl = toStreamableMediaSrc(leadVideo.publicPath);
                                return streamUrl.includes('#') ? streamUrl : `${streamUrl}#t=0.5`;
                              })()}
                              muted
                              playsInline
                              preload="metadata"
                              aria-label={leadVideo.altText || `${shoot.title} preview frame`}
                              className="block h-full w-full bg-[#0f1013] object-cover object-[50%_20%] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.035]"
                            />
                          ) : (
                            <PlaceholderFrame
                              label={shoot.title}
                              kind="video"
                              aspectClassName="aspect-[4/5]"
                            />
                          )}

                          {/* Measured Soft Vignette for Contrast */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-black/10 transition-opacity duration-300 group-hover:from-black/50"
                          />

                          {/* Glass Play Control */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute right-4 bottom-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-[#16171a]/75 text-[var(--text-primary)] shadow-[0_8px_24px_rgba(0,0,0,0.42)] backdrop-blur-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 group-hover:border-white/60 group-hover:bg-[var(--ui-solid-bg)] group-hover:text-[var(--ui-solid-ink)]"
                          >
                            <Play className="ml-0.5 h-4 w-4 fill-current" />
                          </span>
                        </span>

                        {/* Refined Unboxed Card Caption */}
                        <span className="glass-photo-caption flex w-full flex-1 flex-col justify-between p-5">
                          <span className="block w-full">
                            <span className="flex items-baseline justify-between gap-3 text-[11px] font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase">
                              <span className="truncate">{metaLabel || 'Film Project'}</span>
                              <span className="shrink-0 font-mono text-[var(--text-muted)] tabular-nums">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                            </span>

                            <span className="mt-2 block font-[family-name:var(--font-display)] text-lg leading-snug font-semibold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-[1.18rem]">
                              {shoot.title}
                            </span>

                            {shoot.role ? (
                              <span className="mt-1.5 block truncate text-xs text-[var(--text-muted)]">
                                {shoot.role}
                              </span>
                            ) : null}

                            {shoot.description ? (
                              <span className="mt-2.5 line-clamp-2 block text-sm leading-relaxed text-[var(--text-secondary)]">
                                {shoot.description}
                              </span>
                            ) : null}
                          </span>

                          <span className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3.5 text-[11px] font-medium tracking-[0.16em] text-[var(--text-muted)] uppercase transition-colors duration-200 group-hover:text-[var(--text-primary)]">
                            <span>{footerActionLabel}</span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                              aria-hidden="true"
                            />
                          </span>
                        </span>
                      </span>
                    </button>
                  </CinematicReveal>
                );
              })}
            </div>
          ) : (
            <PlaceholderFrame
              label="Shoot Projects"
              hint="Film projects and video clips will appear here once published."
              kind="video"
              aspectClassName="aspect-[21/9]"
            />
          )}
        </section>
      </div>

      {/* Accessible Shoot Screening Dialog */}
      {activeShoot ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeShoot.title}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeShootDialog();
            }
          }}
          className="fixed inset-0 z-50 overflow-y-auto bg-[#16171A]/95 p-4 backdrop-blur-sm md:p-8"
        >
          <div className="surface-panel-matte mx-auto max-w-4xl overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6 sm:py-5">
              <div className="min-w-0">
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
                <h2 className="mt-1.5 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-3xl">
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

            <div className="space-y-6 p-5 sm:p-6">
              {activeShoot.description ? (
                <p className="max-w-3xl whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                  {activeShoot.description}
                </p>
              ) : null}

              {activeShoot.videos.length > 0 ? (
                <div className="space-y-5">
                  {activeShoot.videos.map((video, idx) => (
                    <figure
                      key={video.id}
                      className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-black"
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
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {activeShoot.photos.map((photo) => (
                      <figure
                        key={photo.id}
                        className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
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
