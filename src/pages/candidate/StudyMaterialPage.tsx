import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ProtectedPdfViewer } from '../../components/protected/ProtectedPdfViewer';

const TOPICS = [
  'ALL',
  'OIR',
  'PPDT',
  'TAT/WAT/SRT/SDT',
  'GTO',
  'Interview',
  'Current Affairs',
] as const;

interface MaterialRow {
  id: string;
  title: string;
  topic: string;
  description: string | null;
  created_at: string;
}

export const StudyMaterialPage: React.FC = () => {
  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [activeMaterial, setActiveMaterial] = useState<MaterialRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadMaterials = async () => {
      if (!supabase) return;
      setLoading(true);
      const { data } = await supabase
        .from('materials')
        .select('id, title, topic, description, created_at')
        .order('created_at', { ascending: false });

      setMaterials((data ?? []) as MaterialRow[]);
      setLoading(false);
    };

    loadMaterials();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (selectedTopic !== 'ALL' && m.topic !== selectedTopic) return false;
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !(m.description ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [materials, selectedTopic, search]);

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Shared Batch Library</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Study Material
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Filters & Search */}
      <div className="tva-glass space-y-3 rounded-2xl p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tva-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search study material…"
            className="w-full rounded-xl border border-tva-border bg-tva-panel py-2 pl-9 pr-3.5 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TOPICS.map((topic) => {
            const active = selectedTopic === topic;
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setSelectedTopic(topic)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-tva-accent text-tva-accent-contrast'
                    : 'border border-tva-border bg-tva-panel text-tva-text hover:border-tva-accent'
                }`}
              >
                {topic === 'ALL' ? 'All Topics' : topic}
              </button>
            );
          })}
        </div>
      </div>

      {activeMaterial && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setActiveMaterial(null)}
              className="rounded-xl border border-tva-border px-3 py-1 text-xs text-tva-muted hover:text-tva-text"
            >
              Close Document
            </button>
          </div>
          <ProtectedPdfViewer
            kind="material"
            id={activeMaterial.id}
            title={`${activeMaterial.topic} — ${activeMaterial.title}`}
          />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-tva-muted">Loading materials…</p>
      ) : filtered.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No study materials match your filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((mat) => (
            <button
              key={mat.id}
              type="button"
              onClick={() => setActiveMaterial(mat)}
              className="tva-glass flex flex-col items-start rounded-2xl p-4 text-left transition-colors hover:border-tva-accent"
            >
              <span className="tva-label rounded-full border border-tva-accent/40 px-2 py-0.5 text-tva-accent">
                {mat.topic}
              </span>
              <h2 className="mt-2 flex items-center gap-2 font-display text-base font-bold text-tva-text">
                <BookOpen className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
                <span>{mat.title}</span>
              </h2>
              {mat.description && (
                <p className="mt-1 line-clamp-2 text-xs text-tva-muted">{mat.description}</p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
