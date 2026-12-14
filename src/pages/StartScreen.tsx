import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Award, KeyRound, ArrowRight, ShieldCheck, Star } from 'lucide-react';
import { ABOUT_TVA } from '../content/about';
import { useDeviceCapabilities } from '../hooks/useDeviceCapabilities';
import { useTheme } from '../theme/ThemeContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { Footer } from '../components/Footer';
import { TvaStaticEmblem } from '../components/scene/TvaStaticEmblem';
import { callEdgeFunction } from '../lib/edgeFunctions';

const LazyTvaScene = lazy(() => import('../components/scene/TvaScene'));

interface PublicResultItem {
  id: string;
  name: string;
  entry: string | null;
  board: string | null;
  photoUrl: string | null;
}

interface PublicFeedbackItem {
  id: string;
  name: string;
  batch_label: string | null;
  quote: string;
  rating: number;
}

export const StartScreen: React.FC = () => {
  const { palette } = useTheme();
  const { isMobileViewport, prefersReducedMotion, hasWebGL } = useDeviceCapabilities();

  const [results, setResults] = useState<PublicResultItem[]>([]);
  const [feedback, setFeedback] = useState<PublicFeedbackItem[]>([]);

  useEffect(() => {
    let active = true;
    callEdgeFunction<{ results?: PublicResultItem[]; feedback?: PublicFeedbackItem[] }>(
      'get-start-screen-data',
      {}
    ).then((res) => {
      if (!active || !res.ok || !res.data) return;
      setResults((res.data.results ?? []).slice(0, 3));
      setFeedback((res.data.feedback ?? []).slice(0, 3));
    });
    return () => {
      active = false;
    };
  }, []);

  const hasPublishedSideCards = results.length > 0 || feedback.length > 0;

  return (
    <div className="tva-grid-backdrop relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden bg-tva-bg text-tva-text">
      {/* Top Bar */}
      <header className="relative z-20 flex w-full items-center justify-between gap-3 px-4 pt-3 sm:px-8 sm:pt-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/tva-logo.png"
            alt="TVA Crest"
            className="h-8 w-8 rounded-full border border-tva-border object-contain"
          />
          <div className="hidden sm:block">
            <p className="tva-label text-tva-accent">Est. 8 Jan 2025</p>
            <p className="text-xs font-medium text-tva-muted">Private Portal</p>
          </div>
        </div>
        <ThemeSwitcher />
      </header>

      {/* Main Stage */}
      <main
        className={`relative z-10 mx-auto w-full max-w-[1400px] flex-1 px-4 py-3 sm:px-8 ${
          hasPublishedSideCards
            ? 'grid grid-cols-1 items-center gap-4 lg:grid-cols-[260px_1fr_260px] lg:gap-6'
            : 'flex max-w-2xl flex-col items-center justify-center'
        }`}
      >
        {/* Left Floating Rail (Desktop): Published & Consented Results */}
        {hasPublishedSideCards && (
          <aside className="hidden flex-col gap-3 lg:flex" aria-label="Published results">
            {results.length > 0 && <p className="tva-label px-1 text-tva-accent">Results Wall</p>}
            {results.map((item, idx) => (
              <motion.article
                key={item.id}
                animate={prefersReducedMotion ? undefined : { y: [0, -7, 0] }}
                transition={
                  prefersReducedMotion
                    ? undefined
                    : { duration: 5.5, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.8 }
                }
                className="tva-glass flex items-center gap-3 rounded-2xl p-3 text-left"
              >
                {item.photoUrl ? (
                  <img
                    src={item.photoUrl}
                    alt={item.name}
                    className="h-11 w-11 shrink-0 rounded-full border-2 border-tva-accent object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-tva-accent bg-tva-panel text-xs font-bold text-tva-accent">
                    {item.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 shrink-0 text-tva-accent" aria-hidden="true" />
                    <span className="tva-label text-tva-accent">Recommended</span>
                  </div>
                  <p className="truncate text-sm font-semibold text-tva-text">{item.name}</p>
                  {(item.entry || item.board) && (
                    <p className="truncate text-[11px] text-tva-muted">
                      {[item.entry, item.board].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </motion.article>
            ))}
          </aside>
        )}

        {/* Center Hero */}
        <section
          className="mx-auto flex w-full max-w-xl flex-col items-center text-center"
          aria-label="Academy entrance"
        >
          <div className="relative flex h-[180px] w-full max-w-[270px] items-center justify-center sm:h-[250px] sm:max-w-[330px]">
            {hasWebGL ? (
              <Suspense fallback={<TvaStaticEmblem compact={isMobileViewport} />}>
                <LazyTvaScene
                  palette={palette}
                  isMobileViewport={isMobileViewport}
                  prefersReducedMotion={prefersReducedMotion}
                />
              </Suspense>
            ) : (
              <TvaStaticEmblem compact={isMobileViewport} />
            )}
          </div>

          <div className="mt-2 space-y-1.5 sm:mt-3">
            <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-tva-text sm:text-4xl lg:text-[2.75rem]">
              {ABOUT_TVA.brand.name}
            </h1>
            <div className="mx-auto h-0.5 w-20 bg-tva-accent" aria-hidden="true" />
            <p className="tva-label pt-1 text-tva-accent sm:text-xs">
              {ABOUT_TVA.brand.tagline}
            </p>
          </div>

          <nav
            className="mt-5 grid w-full max-w-md grid-cols-2 gap-3 sm:mt-7 sm:gap-4"
            aria-label="Portal entrance doors"
          >
            <Link
              to="/candidate"
              className="tva-glass group flex flex-col items-start justify-between rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:border-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent sm:p-5"
            >
              <div className="flex w-full items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-tva-accent text-tva-accent-contrast">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <ArrowRight
                  className="h-4 w-4 text-tva-muted transition-transform group-hover:translate-x-0.5 group-hover:text-tva-accent"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-3.5">
                <p className="font-display text-base font-bold tracking-wide text-tva-text sm:text-lg">
                  Candidate
                </p>
                <p className="text-[11px] text-tva-muted sm:text-xs">Batch Student Door</p>
              </div>
            </Link>

            <Link
              to="/owner"
              className="tva-glass group flex flex-col items-start justify-between rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:border-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent sm:p-5"
            >
              <div className="flex w-full items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-tva-accent/50 bg-tva-panel text-tva-accent">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                </span>
                <ArrowRight
                  className="h-4 w-4 text-tva-muted transition-transform group-hover:translate-x-0.5 group-hover:text-tva-accent"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-3.5">
                <p className="font-display text-base font-bold tracking-wide text-tva-text sm:text-lg">
                  Owner
                </p>
                <p className="text-[11px] text-tva-muted sm:text-xs">Academy Command</p>
              </div>
            </Link>
          </nav>
        </section>

        {/* Right Floating Rail (Desktop): Published Feedback */}
        {hasPublishedSideCards && (
          <aside className="hidden flex-col gap-3 lg:flex" aria-label="Published feedback">
            {feedback.length > 0 && (
              <p className="tva-label px-1 text-tva-accent">Cadet Feedback</p>
            )}
            {feedback.map((item, idx) => (
              <motion.article
                key={item.id}
                animate={prefersReducedMotion ? undefined : { y: [0, 7, 0] }}
                transition={
                  prefersReducedMotion
                    ? undefined
                    : { duration: 6.2, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.9 }
                }
                className="tva-glass rounded-2xl p-3.5 text-left"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-tva-text">{item.name}</p>
                    {item.batch_label && (
                      <p className="truncate text-[10px] uppercase tracking-wider text-tva-muted">
                        {item.batch_label}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    {Array.from({ length: item.rating }).map((_, sIdx) => (
                      <Star
                        key={sIdx}
                        className="h-3 w-3 fill-tva-accent text-tva-accent"
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>
                <p className="line-clamp-2 text-xs leading-relaxed text-tva-muted">
                  “{item.quote}”
                </p>
              </motion.article>
            ))}
          </aside>
        )}
      </main>

      <Footer />
    </div>
  );
};
