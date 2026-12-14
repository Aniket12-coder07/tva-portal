import React from 'react';
import { motion } from 'framer-motion';
import { Award, Star } from 'lucide-react';
import { MockFeedbackItem, MockResultItem } from '../data/mockStartScreen';

interface ResultCardProps {
  item: MockResultItem;
  delay?: number;
  prefersReducedMotion: boolean;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  item,
  delay = 0,
  prefersReducedMotion,
}) => {
  return (
    <motion.article
      animate={
        prefersReducedMotion
          ? undefined
          : {
              y: [0, -7, 0],
            }
      }
      transition={
        prefersReducedMotion
          ? undefined
          : {
              duration: 5.5,
              repeat: Infinity,
              ease: 'easeInOut',
              delay,
            }
      }
      className="tva-glass flex items-center gap-3 rounded-2xl p-3 text-left"
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-tva-accent bg-tva-panel text-xs font-bold tracking-wider text-tva-accent"
        aria-hidden="true"
      >
        {item.initials}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Award className="h-3.5 w-3.5 shrink-0 text-tva-accent" aria-hidden="true" />
          <span className="tva-label text-tva-accent">Recommended</span>
        </div>
        <p className="truncate text-sm font-semibold text-tva-text">{item.name}</p>
        <p className="truncate text-[11px] text-tva-muted">
          {item.entry} · {item.board}
        </p>
      </div>
    </motion.article>
  );
};

interface FeedbackCardProps {
  item: MockFeedbackItem;
  delay?: number;
  prefersReducedMotion: boolean;
}

export const FeedbackCard: React.FC<FeedbackCardProps> = ({
  item,
  delay = 0,
  prefersReducedMotion,
}) => {
  return (
    <motion.article
      animate={
        prefersReducedMotion
          ? undefined
          : {
              y: [0, 7, 0],
            }
      }
      transition={
        prefersReducedMotion
          ? undefined
          : {
              duration: 6.2,
              repeat: Infinity,
              ease: 'easeInOut',
              delay,
            }
      }
      className="tva-glass rounded-2xl p-3.5 text-left"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-tva-accent/60 bg-tva-panel text-[11px] font-bold text-tva-accent"
            aria-hidden="true"
          >
            {item.initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-tva-text">{item.name}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-tva-muted">
              {item.batch}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5" aria-label={`${item.rating} out of 5 stars`}>
          {Array.from({ length: item.rating }).map((_, idx) => (
            <Star
              key={idx}
              className="h-3 w-3 fill-tva-accent text-tva-accent"
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
      <p className="line-clamp-2 text-xs leading-relaxed text-tva-muted">“{item.quote}”</p>
    </motion.article>
  );
};
