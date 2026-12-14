import React, { useEffect, useState } from 'react';
import { Award, Star } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface ResultItem {
  id: string;
  name: string;
  entry: string | null;
  board: string | null;
  photo_path: string | null;
  signedUrl?: string;
}

interface FeedbackItem {
  id: string;
  name: string;
  batch_label: string | null;
  quote: string;
  rating: number;
}

export const ResultsAndFeedbackPage: React.FC = () => {
  const [results, setResults] = useState<ResultItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!supabase) return;
      setLoading(true);

      const [resWall, fbCards] = await Promise.all([
        supabase
          .from('results_wall')
          .select('id, name, entry, board, photo_path')
          .eq('is_published', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('feedback_cards')
          .select('id, name, batch_label, quote, rating')
          .eq('is_published', true)
          .order('sort_order', { ascending: true }),
      ]);

      const rawResults = (resWall.data ?? []) as ResultItem[];
      const withPhotos = await Promise.all(
        rawResults.map(async (r) => {
          if (!r.photo_path || !supabase) return r;
          const { data } = await supabase.storage
            .from('result-photos')
            .createSignedUrl(r.photo_path, 300);
          return { ...r, signedUrl: data?.signedUrl };
        })
      );

      setResults(withPhotos);
      setFeedback((fbCards.data ?? []) as FeedbackItem[]);
      setLoading(false);
    };

    load();
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <p className="tva-label text-tva-accent">Academy Honours</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Results Wall &amp; Feedback
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {loading ? (
        <p className="text-sm text-tva-muted">Loading…</p>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="tva-label text-tva-accent">Recommended Candidates</h2>
            {results.length === 0 ? (
              <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
                Recommended candidate entries will appear here once published by the Owner.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.map((r) => (
                  <article key={r.id} className="tva-glass flex items-center gap-3.5 rounded-2xl p-4">
                    {r.signedUrl ? (
                      <img
                        src={r.signedUrl}
                        alt={r.name}
                        className="h-14 w-14 rounded-full border-2 border-tva-accent object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-tva-accent bg-tva-panel font-bold text-tva-accent">
                        {r.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-tva-accent">
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        Recommended
                      </p>
                      <p className="truncate font-display text-base font-bold">{r.name}</p>
                      {(r.entry || r.board) && (
                        <p className="truncate text-xs text-tva-muted">
                          {[r.entry, r.board].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="tva-label text-tva-accent">Student Feedback</h2>
            {feedback.length === 0 ? (
              <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
                Feedback cards will appear here once published by the Owner.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {feedback.map((f) => (
                  <article key={f.id} className="tva-glass rounded-2xl p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-tva-text">{f.name}</p>
                        {f.batch_label && (
                          <p className="text-[11px] uppercase tracking-wider text-tva-muted">
                            {f.batch_label}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-0.5">
                        {Array.from({ length: f.rating }).map((_, idx) => (
                          <Star
                            key={idx}
                            className="h-3.5 w-3.5 fill-tva-accent text-tva-accent"
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-tva-muted">“{f.quote}”</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
