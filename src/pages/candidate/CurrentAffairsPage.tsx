import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Newspaper, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';

const CATEGORIES = ['ALL', 'Daily Current Affairs', 'Defence News', 'Exam Update'] as const;

interface CurrentAffairRow {
  id: string;
  title: string;
  category: string;
  summary: string | null;
  body: string;
  source_url: string | null;
  published_date: string;
}

export const CurrentAffairsPage: React.FC = () => {
  const [items, setItems] = useState<CurrentAffairRow[]>([]);
  const [category, setCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!supabase) return;
      setLoading(true);
      const { data } = await supabase
        .from('current_affairs')
        .select('id, title, category, summary, body, source_url, published_date')
        .eq('is_published', true)
        .order('published_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(100);
      setItems((data ?? []) as CurrentAffairRow[]);
      setLoading(false);
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.body.toLowerCase().includes(q) &&
        !(item.summary ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, category, search]);

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Daily Briefings &amp; Defence News</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Current Affairs
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      <div className="tva-glass space-y-3 rounded-2xl p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tva-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search news, exercises, defence updates…"
            className="w-full rounded-xl border border-tva-border bg-tva-panel py-2 pl-9 pr-3 text-sm text-tva-text"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                category === c
                  ? 'bg-tva-accent text-tva-accent-contrast'
                  : 'border border-tva-border bg-tva-panel text-tva-text hover:border-tva-accent'
              }`}
            >
              {c === 'ALL' ? 'All Updates' : c}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-tva-muted">Loading briefings…</p>
      ) : filtered.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No current affairs updates posted yet.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <article key={item.id} className="tva-glass space-y-2 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="tva-label rounded-full border border-tva-accent/40 px-2.5 py-0.5 text-tva-accent">
                  {item.category}
                </span>
                <span className="text-[11px] text-tva-muted">{item.published_date}</span>
              </div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-tva-text">
                <Newspaper className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
                <span>{item.title}</span>
              </h2>
              {item.summary && <p className="text-xs font-medium text-tva-text/90">{item.summary}</p>}
              <p className="whitespace-pre-line text-xs leading-relaxed text-tva-muted">
                {item.body}
              </p>
              {item.source_url && (
                <a
                  href={item.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-tva-accent hover:underline"
                >
                  <span>Read Source</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
