import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Award, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface ResultRow {
  id: string;
  name: string;
  entry: string | null;
  board: string | null;
  photo_path: string | null;
  consent_confirmed: boolean;
  is_published: boolean;
  sort_order: number;
}

export const ResultsWallEditorPage: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<ResultRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [entry, setEntry] = useState('');
  const [board, setBoard] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const loadItems = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('results_wall')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    setItems((data ?? []) as ResultRow[]);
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
      target_type: 'results_wall',
      target_id: targetId,
      details,
    });
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);

    if (isPublished && !consentConfirmed) {
      setErrorMsg('You must tick "Consent confirmed" before publishing an entry.');
      return;
    }

    setSaving(true);
    let photoPath: string | null = null;

    if (photoFile) {
      const ext = photoFile.name.split('.').pop()?.toLowerCase() ?? 'jpg';
      photoPath = `results/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('result-photos')
        .upload(photoPath, photoFile, { contentType: photoFile.type });
      if (upErr) {
        setErrorMsg(upErr.message);
        setSaving(false);
        return;
      }
    }

    const nextOrder = items.length > 0 ? Math.max(...items.map((i) => i.sort_order)) + 1 : 0;
    const { data, error } = await supabase
      .from('results_wall')
      .insert({
        name: name.trim(),
        entry: entry.trim() || null,
        board: board.trim() || null,
        photo_path: photoPath,
        consent_confirmed: consentConfirmed,
        is_published: consentConfirmed ? isPublished : false,
        sort_order: nextOrder,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      setSaving(false);
      return;
    }

    await logAudit('result_added', data.id, { name: data.name, is_published: data.is_published });
    setName('');
    setEntry('');
    setBoard('');
    setConsentConfirmed(false);
    setIsPublished(false);
    setPhotoFile(null);
    setSaving(false);
    await loadItems();
  };

  const handleToggle = async (row: ResultRow, patch: Partial<ResultRow>) => {
    if (!supabase) return;
    setErrorMsg(null);
    const nextConsent = patch.consent_confirmed ?? row.consent_confirmed;
    const nextPublish = patch.is_published ?? row.is_published;

    if (nextPublish && !nextConsent) {
      setErrorMsg('Consent must be confirmed before publishing.');
      return;
    }

    const { error } = await supabase
      .from('results_wall')
      .update({
        ...patch,
        is_published: nextConsent ? nextPublish : false,
      })
      .eq('id', row.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    await logAudit('result_updated', row.id, patch as Record<string, unknown>);
    await loadItems();
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    if (!supabase) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const a = items[idx];
    const b = items[targetIdx];
    await Promise.all([
      supabase.from('results_wall').update({ sort_order: b.sort_order }).eq('id', a.id),
      supabase.from('results_wall').update({ sort_order: a.sort_order }).eq('id', b.id),
    ]);
    await loadItems();
  };

  const handleDelete = async (row: ResultRow) => {
    if (!supabase) return;
    if (row.photo_path) {
      await supabase.storage.from('result-photos').remove([row.photo_path]);
    }
    await supabase.from('results_wall').delete().eq('id', row.id);
    await logAudit('result_deleted', row.id, { name: row.name });
    await loadItems();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only · Start Screen &amp; Portal</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Results Wall Editor
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
        >
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleAdd} className="tva-glass space-y-4 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Award className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Add Recommended Candidate</span>
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Candidate name"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <input
            type="text"
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            placeholder="Entry (e.g. NDA-154 Recommended)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <input
            type="text"
            value={board}
            onChange={(e) => setBoard(e.target.value)}
            placeholder="Board (e.g. 18 SSB Allahabad)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              className="text-xs text-tva-muted"
            />
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => {
                  setConsentConfirmed(e.target.checked);
                  if (!e.target.checked) setIsPublished(false);
                }}
                className="h-4 w-4 accent-tva-accent"
              />
              <span>Consent confirmed</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                disabled={!consentConfirmed}
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="h-4 w-4 accent-tva-accent disabled:opacity-40"
              />
              <span>Publish</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving…' : 'Add Entry'}</span>
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        {items.map((row, idx) => (
          <div
            key={row.id}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div>
              <p className="font-semibold text-tva-text">{row.name}</p>
              <p className="text-[11px] text-tva-muted">
                {[row.entry, row.board].filter(Boolean).join(' · ') || 'No details'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={row.consent_confirmed}
                  onChange={(e) =>
                    handleToggle(row, { consent_confirmed: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-tva-accent"
                />
                <span>Consent</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!row.consent_confirmed}
                  checked={row.is_published}
                  onChange={(e) => handleToggle(row, { is_published: e.target.checked })}
                  className="h-3.5 w-3.5 accent-tva-accent disabled:opacity-40"
                />
                <span>Published</span>
              </label>

              <button
                type="button"
                onClick={() => handleMove(idx, -1)}
                disabled={idx === 0}
                aria-label="Move up"
                className="rounded-lg border border-tva-border p-1.5 disabled:opacity-30"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMove(idx, 1)}
                disabled={idx === items.length - 1}
                aria-label="Move down"
                className="rounded-lg border border-tva-border p-1.5 disabled:opacity-30"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(row)}
                className="rounded-lg border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
                aria-label="Delete"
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
