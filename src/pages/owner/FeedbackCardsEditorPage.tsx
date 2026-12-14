import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, MessageSquareQuote, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface FeedbackRow {
  id: string;
  name: string;
  batch_label: string | null;
  quote: string;
  rating: number;
  is_published: boolean;
  sort_order: number;
}

export const FeedbackCardsEditorPage: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [name, setName] = useState('');
  const [batchLabel, setBatchLabel] = useState('');
  const [quote, setQuote] = useState('');
  const [rating, setRating] = useState(5);
  const [isPublished, setIsPublished] = useState(true);

  const loadItems = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('feedback_cards')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    setItems((data ?? []) as FeedbackRow[]);
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const logAudit = async (action: string, targetId: string, details: Record<string, unknown>) => {
    if (!supabase || !user) return;
    await supabase.from('audit_log').insert({
      actor_id: user.id,
      actor_role: 'owner',
      action,
      target_type: 'feedback_cards',
      target_id: targetId,
      details,
    });
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const nextOrder = items.length > 0 ? Math.max(...items.map((i) => i.sort_order)) + 1 : 0;

    const { data, error } = await supabase
      .from('feedback_cards')
      .insert({
        name: name.trim(),
        batch_label: batchLabel.trim() || null,
        quote: quote.trim(),
        rating,
        is_published: isPublished,
        sort_order: nextOrder,
      })
      .select()
      .single();

    if (error || !data) return;
    await logAudit('feedback_added', data.id, { name: data.name });
    setName('');
    setBatchLabel('');
    setQuote('');
    setRating(5);
    await loadItems();
  };

  const handleTogglePublish = async (row: FeedbackRow) => {
    if (!supabase) return;
    await supabase
      .from('feedback_cards')
      .update({ is_published: !row.is_published })
      .eq('id', row.id);
    await logAudit('feedback_updated', row.id, { is_published: !row.is_published });
    await loadItems();
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    if (!supabase) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const a = items[idx];
    const b = items[targetIdx];
    await Promise.all([
      supabase.from('feedback_cards').update({ sort_order: b.sort_order }).eq('id', a.id),
      supabase.from('feedback_cards').update({ sort_order: a.sort_order }).eq('id', b.id),
    ]);
    await loadItems();
  };

  const handleDelete = async (row: FeedbackRow) => {
    if (!supabase) return;
    await supabase.from('feedback_cards').delete().eq('id', row.id);
    await logAudit('feedback_deleted', row.id, { name: row.name });
    await loadItems();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only · Start Screen &amp; Portal</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Feedback Cards Editor
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      <form onSubmit={handleAdd} className="tva-glass space-y-4 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <MessageSquareQuote className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Add Feedback Card</span>
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Student name"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <input
            type="text"
            value={batchLabel}
            onChange={(e) => setBatchLabel(e.target.value)}
            placeholder="Batch (e.g. Lakshya 15)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <select
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} Stars
              </option>
            ))}
          </select>
        </div>

        <textarea
          required
          rows={2}
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          placeholder="Student feedback quote…"
          className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
        />

        <div className="flex items-center justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="h-4 w-4 accent-tva-accent"
            />
            <span>Publish immediately</span>
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Feedback</span>
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        {items.map((row, idx) => (
          <div
            key={row.id}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-tva-text">
                {row.name} {row.batch_label ? `(${row.batch_label})` : ''} · {row.rating}★
              </p>
              <p className="truncate text-[11px] text-tva-muted">“{row.quote}”</p>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={row.is_published}
                  onChange={() => handleTogglePublish(row)}
                  className="h-3.5 w-3.5 accent-tva-accent"
                />
                <span>Published</span>
              </label>
              <button
                type="button"
                onClick={() => handleMove(idx, -1)}
                disabled={idx === 0}
                className="rounded-lg border border-tva-border p-1.5 disabled:opacity-30"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMove(idx, 1)}
                disabled={idx === items.length - 1}
                className="rounded-lg border border-tva-border p-1.5 disabled:opacity-30"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(row)}
                className="rounded-lg border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
