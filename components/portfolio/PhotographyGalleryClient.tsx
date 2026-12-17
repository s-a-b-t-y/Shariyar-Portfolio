'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import type { MediaItem } from '@/lib/portfolio-types';
import { useFirebasePortfolio } from '@/components/firebase/FirebaseProvider';
import { PlaceholderFrame } from '@/components/ui/PlaceholderFrame';
import { CinematicReveal } from '@/components/ui/CinematicReveal';
import {
  filterPhotographyProjects,
  parsePhotographyProject,
  type PhotographyFilterKey,
} from '@/lib/photography-projects';
import { toStreamableMediaSrc } from '@/lib/media/media-url';

interface PhotographyGalleryClientProps {
  initialPhotos: MediaItem[];
}

const FILTER_TABS: Array<{ key: PhotographyFilterKey; label: string }> = [
  { key: 'all', label: 'All Projects' },
  { key: 'portrait', label: 'Portraits' },
  { key: 'on-set', label: 'On Set & Craft' },
  { key: 'location-still', label: 'Location & Still' },
];

export function PhotographyGalleryClient({
  initialPhotos,
}: PhotographyGalleryClientProps) {
  const { remotePortfolio } = useFirebasePortfolio();
  const photos = useMemo(
    () =>
      remotePortfolio && remotePortfolio.photography.length > 0
        ? remotePortfolio.photography
        : initialPhotos,
    [initialPhotos, remotePortfolio],
  );

  const parsedProjects = useMemo(
    () => photos.map((photo) => parsePhotographyProject(photo)),
    [photos],
  );

  const [activeFilter, setActiveFilter] = useState<PhotographyFilterKey>('all');
  const filteredProjects = useMemo(
    () => filterPhotographyProjects(parsedProjects, activeFilter),
    [activeFilter, parsedProjects],
  );

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerIndexRef = useRef<number | null>(null);

  const openViewer = (index: number) => {
    lastTriggerIndexRef.current = index;
    setActiveIndex(index);
  };

  const closeViewer = useCallback(() => {
    setActiveIndex(null);
    const triggerIdx = lastTriggerIndexRef.current;
    if (triggerIdx !== null) {
      requestAnimationFrame(() => {
        triggerRefs.current[triggerIdx]?.focus();
      });
    }
  }, []);

  const showPrev = useCallback(() => {
    setActiveIndex((curr) => {
      if (curr === null || filteredProjects.length === 0) return curr;
      return (curr - 1 + filteredProjects.length) % filteredProjects.length;
    });
  }, [filteredProjects.length]);

  const showNext = useCallback(() => {
    setActiveIndex((curr) => {
      if (curr === null || filteredProjects.length === 0) return curr;
      return (curr + 1) % filteredProjects.length;
    });
  }, [filteredProjects.length]);

  useEffect(() => {
    if (activeIndex === null) return;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeViewer();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        showPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        showNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, closeViewer, showNext, showPrev]);

  const activeEntry = activeIndex !== null ? filteredProjects[activeIndex] ?? null : null;

  return (
    <section className="bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-6 py-14 md:px-10 lg:py-20">
        <header className="mb-12 border-b border-[var(--border-hairline)] pb-8">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Photography Projects
          </p>
          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-balance text-[var(--text-primary)] uppercase sm:text-6xl">
              Photography
            </h1>
            {photos.length > 0 ? (
              <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {filteredProjects.length}{' '}
                {filteredProjects.length === 1 ? 'project' : 'projects'}
              </p>
            ) : null}
          </div>

          {photos.length > 0 ? (
            <div className="mt-8">
              <div
                role="group"
                aria-label="Filter photography projects"
                className="filter-dock inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl p-1.5 backdrop-blur-xl backdrop-saturate-150"
              >
                {FILTER_TABS.map((tab) => {
                  const count =
                    tab.key === 'all'
                      ? parsedProjects.length
                      : filterPhotographyProjects(parsedProjects, tab.key).length;
                  if (tab.key !== 'all' && count === 0) return null;
                  const isActive = activeFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setActiveFilter(tab.key);
                        setActiveIndex(null);
                      }}
                      className={`btn-water filter-tab inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium tracking-[0.12em] whitespace-nowrap uppercase ${
                        isActive ? 'filter-tab--active' : 'filter-tab--idle'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums transition-opacity ${
                          isActive ? 'opacity-70' : 'opacity-55'
                        }`}
                      >
                        {String(count).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </header>

        {filteredProjects.length > 0 ? (
          <div className="grid grid-cols-1 auto-rows-fr gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {filteredProjects.map((entry, index) => {
              const delay = ((index % 3) * 75) as 0 | 75 | 150;
              return (
                <CinematicReveal
                  key={entry.item.id}
                  as="article"
                  delayMs={delay}
                  className="flex h-full"
                >
                  <button
                    ref={(el) => {
                      triggerRefs.current[index] = el;
                    }}
                    type="button"
                    data-no-ripple="true"
                    onClick={() => openViewer(index)}
                    aria-label={`Open photography project: ${entry.title}`}
                    className="glass-photo-card btn-clicky-card group flex h-full w-full cursor-pointer flex-col text-left"
                  >
                    <span className="glass-photo-card-shell flex h-full w-full flex-col">
                      <span className="relative block aspect-[4/3] w-full shrink-0 overflow-hidden border-b border-[var(--border-hairline)] bg-[#101114]">
                        <img
                          src={toStreamableMediaSrc(entry.item.publicPath)}
                          alt={entry.title}
                          loading={index < 3 ? 'eager' : 'lazy'}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          style={{ objectPosition: entry.objectPosition }}
                          className="block h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 bottom-3 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[#16171A]/85 text-[var(--text-primary)] opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </span>
                      </span>

                      <span className="glass-photo-caption flex w-full flex-1 flex-col justify-between p-5 sm:p-6">
                        <span className="block w-full">
                          <span className="flex items-baseline justify-between gap-4 text-[11px] font-medium tracking-[0.18em] text-[var(--text-secondary)] uppercase">
                            <span>{entry.seriesLabel}</span>
                            <span className="font-mono text-[var(--text-muted)] tabular-nums">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                          </span>

                          <span className="mt-2.5 block font-[family-name:var(--font-display)] text-lg leading-snug font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-xl">
                            {entry.title}
                          </span>

                          {entry.description ? (
                            <span className="mt-2 line-clamp-2 block text-sm leading-relaxed text-[var(--text-secondary)]">
                              {entry.description}
                            </span>
                          ) : null}
                        </span>

                        <span className="mt-5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-4 text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase transition-colors group-hover:text-[var(--text-primary)]">
                          <span>View Full Frame</span>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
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
            label="Photography"
            hint="Stills spreads will appear here as soon as photography assets are published."
            aspectClassName="aspect-[21/9]"
          />
        )}
      </div>

      {activeEntry && activeIndex !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeEntry.title}
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#16171A]/96 p-4 backdrop-blur-sm md:p-8"
        >
          <div className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div className="min-w-0">
              <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {String(activeIndex + 1).padStart(2, '0')} /{' '}
                {String(filteredProjects.length).padStart(2, '0')} · {activeEntry.seriesLabel}
              </p>
              <p className="mt-1 truncate font-[family-name:var(--font-display)] text-base font-semibold tracking-tight text-[var(--text-primary)] uppercase">
                {activeEntry.title}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={closeViewer}
              aria-label="Close photo viewer"
              className="btn-water btn-water--glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl backdrop-blur-xl backdrop-saturate-150"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-1 items-center justify-center gap-4 overflow-hidden py-5">
            {filteredProjects.length > 1 ? (
              <button
                type="button"
                onClick={showPrev}
                aria-label="Previous photo"
                className="btn-water btn-water--glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl backdrop-blur-xl backdrop-saturate-150"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : null}

            <div className="flex max-h-full max-w-full flex-col items-center justify-center overflow-hidden">
              <img
                src={toStreamableMediaSrc(activeEntry.item.publicPath)}
                alt={activeEntry.title}
                decoding="async"
                referrerPolicy="no-referrer"
                className="max-h-[76vh] w-auto max-w-full object-contain"
              />
            </div>

            {filteredProjects.length > 1 ? (
              <button
                type="button"
                onClick={showNext}
                aria-label="Next photo"
                className="btn-water btn-water--glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl backdrop-blur-xl backdrop-saturate-150"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            ) : null}
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-3 text-center text-xs text-[var(--text-secondary)]">
            {activeEntry.description || activeEntry.title}
          </div>
        </div>
      ) : null}
    </section>
  );
}
