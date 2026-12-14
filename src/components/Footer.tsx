import React from 'react';
import { Youtube, Instagram } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="relative z-20 flex w-full flex-wrap items-center justify-between gap-3 border-t border-tva-border/60 px-4 py-2.5 text-xs text-tva-muted sm:px-8">
      <p className="tracking-wide">
        © {new Date().getFullYear()} Trisha Victory Academy · Students-Only Portal
      </p>
      <div className="flex items-center gap-3">
        <a
          href="#youtube-placeholder"
          onClick={(e) => e.preventDefault()}
          aria-label="YouTube channel (link placeholder)"
          title="YouTube (coming soon)"
          className="inline-flex items-center gap-1.5 rounded-full border border-tva-border px-2.5 py-1 text-[11px] font-medium text-tva-text transition-colors hover:border-tva-accent hover:text-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent"
        >
          <Youtube className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
          <span>YouTube</span>
        </a>
        <a
          href="#instagram-placeholder"
          onClick={(e) => e.preventDefault()}
          aria-label="Instagram profile (link placeholder)"
          title="Instagram (coming soon)"
          className="inline-flex items-center gap-1.5 rounded-full border border-tva-border px-2.5 py-1 text-[11px] font-medium text-tva-text transition-colors hover:border-tva-accent hover:text-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent"
        >
          <Instagram className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
          <span>Instagram</span>
        </a>
      </div>
    </footer>
  );
};
