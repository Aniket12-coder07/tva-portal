import React, { useCallback, useEffect, useState } from 'react';
import { Newspaper, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface CurrentAffairRow {
  id: string;
  title: string;
  category: string;
  summary: string | null;
  body: string;
  source_url: string | null;
  published_date: string;
  is_published: boolean;
}

export const CurrentAffairsEditorPage: React.FC = () => {
  const { user, staff } = useAuth();
  const [items, setItems] = useState<CurrentAffairRow[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'Daily Current Affairs' | 'Defence News' | 'Exam Update'>('Daily Current Affairs');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [publishedDate, setPublishedDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('current_affairs')
      .select('*')
      .order('published_date', { ascending: false })
      .order('created_at', { ascending: false });
    setItems((data ?? []) as CurrentAffairRow[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    const { data, error } = await supabase
      .from('current_affairs')
      .insert({
        title: title.trim(),
        category,
        summary: summary.trim() || null,
        body: body.trim(),
        source_url: sourceUrl.trim() || null,
        published_date: publishedDate,
        is_published: true,
        created_by: user.id,
      })
      .select()
      .single();

    if (error || !data) return;
    await supabase.from('notifications').insert({
      title: `${category}: ${data.title}`,
      body: summary.trim() || body.trim().slice(0, 140),
      category: 'current_affairs',
      link_path: '/candidate/current-affairs',
      created_by: user.id,
    });

    if (staff?.role === 'owner') {
      await supabase.from('audit_log').insert({
        actor_id: user.id,
        actor_role: 'owner',
        action: 'current_affairs_posted',
        target_type: 'current_affairs',
        target_id: data.id,
        details: { title: data.title, category },
      });
    }

    setTitle('');
    setSummary('');
    setBody('');
    setSourceUrl('');
    await load();
  };

  const handleDelete = async (id: string) => {
    if (!supabase) return;
    await supabase.from('current_affairs').delete().eq('id', id);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Staff Editor</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Current Affairs &amp; Defence News
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      <form onSubmit={handleCreate} className="tva-glass space-y-3 rounded-2xl p-5 text-xs">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Newspaper className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Publish Update</span>
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Headline"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as 'Daily Current Affairs' | 'Defence News' | 'Exam Update')
            }
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          >
            <option value="Daily Current Affairs">Daily Current Affairs</option>
            <option value="Defence News">Defence News</option>
            <option value="Exam Update">Exam Update</option>
          </select>
          <input
            type="date"
            value={publishedDate}
            onChange={(e) => setPublishedDate(e.target.value)}
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
        </div>

        <input
          type="text"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Short summary (optional)"
          className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
        />

        <textarea
          required
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Full briefing details…"
          className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="Source link (optional)"
            className="flex-1 rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 font-semibold text-tva-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Publish &amp; Notify Students</span>
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="tva-glass flex items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div>
              <p className="font-semibold text-tva-text">
                [{item.category}] {item.title}
              </p>
              <p className="text-[11px] text-tva-muted">{item.published_date}</p>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(item.id)}
              className="rounded-lg border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
              aria-label="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
