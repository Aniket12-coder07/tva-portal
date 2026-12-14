import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { ThemeSwitcher } from '../components/ThemeSwitcher';

export const CandidatePlaceholder: React.FC = () => {
  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col justify-between bg-tva-bg p-4 text-tva-text sm:p-8">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
        <Link
          to="/"
          className="tva-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-tva-text transition-colors hover:border-tva-accent hover:text-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Start Screen</span>
        </Link>
        <ThemeSwitcher />
      </header>

      <main className="mx-auto my-auto w-full max-w-lg py-8">
        <div className="tva-glass rounded-3xl p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-tva-accent text-tva-accent-contrast">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="tva-label text-tva-accent">Phase 1 Placeholder</p>
          <h1 className="mt-2 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
            Candidate Door
          </h1>
          <div className="mx-auto my-3 h-0.5 w-14 bg-tva-accent" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-tva-muted">
            Batch access code verification, Google Sign-In, location consent, and the protected
            recordings &amp; study material portal will be built in Phase 3.
          </p>
        </div>
      </main>

      <footer className="text-center text-xs text-tva-muted">
        Trisha Victory Academy · Prepare With Purpose
      </footer>
    </div>
  );
};
