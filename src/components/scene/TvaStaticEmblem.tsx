import React from 'react';

interface TvaStaticEmblemProps {
  compact?: boolean;
}

export const TvaStaticEmblem: React.FC<TvaStaticEmblemProps> = ({ compact = false }) => {
  return (
    <div
      className={`relative flex items-center justify-center rounded-full border border-tva-border bg-tva-panel/70 p-2 shadow-2xl ${
        compact ? 'h-32 w-32' : 'h-44 w-44 sm:h-52 sm:w-52'
      }`}
    >
      <div
        className="pointer-events-none absolute inset-0 rounded-full opacity-50 blur-xl"
        style={{ background: 'radial-gradient(circle, var(--tva-glow), transparent 70%)' }}
        aria-hidden="true"
      />
      <img
        src="/tva-logo.png"
        alt="Trisha Victory Academy Crest"
        className="relative z-10 h-full w-full rounded-full object-contain"
      />
    </div>
  );
};
