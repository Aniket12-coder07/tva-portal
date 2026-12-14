import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Lock, LockOpen, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface AssignmentRow {
  id: string;
  batch_id: string | null;
  title: string;
  topic: string | null;
  description: string | null;
  due_at: string | null;
  is_closed: boolean;
  allow_late: boolean;
  worksheet_storage_path: string | null;
  batches?: { name: string } | null;
}

interface BatchOption {
  id: string;
  name: string;
}

export const OwnerAssignmentsPage: React.FC = () => {
  const { user, staff } = useAuth();
  const isOwner = staff?.role === 'owner';

  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [retentionDays, setRetentionDays] = useState<number>(90);
  const [savingRetention, setSavingRetention] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form (Owner only)
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('SRT');
  const [description, setDescription] = useState('');
  const [batchId, setBatchId] = useState<string>('ALL');
  const [dueAt, setDueAt] = useState('');
  const [allowLate, setAllowLate] = useState(true);
  const [worksheetFile, setWorksheetFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('assignments')
      .select('*, batches(name)')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setAssignments((data ?? []) as unknown as AssignmentRow[]);
    }

    if (isOwner) {
      const [bRes, setRes] = await Promise.all([
        supabase.from('batches').select('id, name').order('name'),
        supabase
          .from('academy_settings')
          .select('value_json')
          .eq('key', 'submission_retention_days')
          .maybeSingle(),
      ]);
      setBatches((bRes.data ?? []) as BatchOption[]);
      if (setRes.data?.value_json) {
        setRetentionDays(Number(setRes.data.value_json) || 90);
      }
    }
  }, [isOwner]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !isOwner) return;
    setSavingRetention(true);
    await supabase
      .from('academy_settings')
      .upsert({ key: 'submission_retention_days', value_json: retentionDays });
    await supabase.from('audit_log').insert({
      actor_id: user?.id,
      actor_role: 'owner',
      action: 'submission_retention_updated',
      target_type: 'academy_settings',
      target_id: 'submission_retention_days',
      details: { days: retentionDays },
    });
    setSavingRetention(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !isOwner) return;
    setErrorMsg(null);
    setCreating(true);

    let worksheetPath: string | null = null;
    if (worksheetFile) {
      if (worksheetFile.type !== 'application/pdf') {
        setErrorMsg('Worksheet must be a PDF file.');
        setCreating(false);
        return;
      }
      worksheetPath = `worksheets/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage
        .from('materials')
        .upload(worksheetPath, worksheetFile, { contentType: 'application/pdf' });
      if (upErr) {
        setErrorMsg(upErr.message);
        setCreating(false);
        return;
      }
    }

    const { data, error } = await supabase
      .from('assignments')
      .insert({
        batch_id: batchId === 'ALL' ? null : batchId,
        title: title.trim(),
        topic: topic.trim() || null,
        description: description.trim() || null,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        allow_late: allowLate,
        worksheet_storage_path: worksheetPath,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      setCreating(false);
      return;
    }

    await supabase.from('audit_log').insert({
      actor_id: user.id,
      actor_role: 'owner',
      action: 'assignment_created',
      target_type: 'assignment',
      target_id: data.id,
      details: { title: data.title, topic: data.topic },
    });

    setTitle('');
    setDescription('');
    setDueAt('');
    setWorksheetFile(null);
    setCreating(false);
    await loadAll();
  };

  const handleToggleClosed = async (row: AssignmentRow) => {
    if (!supabase || !isOwner) return;
    await supabase
      .from('assignments')
      .update({ is_closed: !row.is_closed })
      .eq('id', row.id);
    await loadAll();
  };

  const handleDelete = async (row: AssignmentRow) => {
    if (!supabase || !isOwner) return;
    if (!window.confirm(`Delete assignment "${row.title}"?`)) return;
    if (row.worksheet_storage_path) {
      await supabase.storage.from('materials').remove([row.worksheet_storage_path]);
    }
    await supabase.from('assignments').delete().eq('id', row.id);
    await supabase.from('audit_log').insert({
      actor_id: user?.id,
      actor_role: 'owner',
      action: 'assignment_deleted',
      target_type: 'assignment',
      target_id: row.id,
      details: { title: row.title },
    });
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">
          {isOwner ? 'Owner Management & Review' : 'Reviewer Workspace'}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Assignments &amp; Submissions
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {isOwner && (
        <>
          {/* Retention Setting */}
          <form
            onSubmit={handleSaveRetention}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div>
              <p className="font-semibold text-tva-text">Submission File Retention</p>
              <p className="text-tva-muted">
                Automatically delete student files this many days after review (keeps score &amp;
                feedback).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="w-20 rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
              />
              <span className="text-tva-muted">days</span>
              <button
                type="submit"
                disabled={savingRetention}
                className="rounded-xl border border-tva-border px-3 py-1.5 font-semibold hover:border-tva-accent"
              >
                {savingRetention ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>

          {/* Create Assignment */}
          <form onSubmit={handleCreate} className="tva-glass space-y-4 rounded-2xl p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <ClipboardCheck className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              <span>Create Assignment</span>
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Assignment title (e.g. SRT Practice Set 2)"
                className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              />
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Topic (OIR, PPDT, WAT, SRT, GTO...)"
                className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              />
              <select
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              >
                <option value="ALL">All Batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              />
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Instructions for candidates…"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setWorksheetFile(e.target.files?.[0] ?? null)}
                  className="text-tva-muted"
                />
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                    className="h-4 w-4 accent-tva-accent"
                  />
                  <span>Allow late submissions</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 font-semibold text-tva-accent-contrast"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{creating ? 'Posting…' : 'Post Assignment'}</span>
              </button>
            </div>
          </form>
        </>
      )}

      {/* Assignment List */}
      <div className="space-y-3">
        {assignments.map((a) => (
          <div
            key={a.id}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display text-base font-bold text-tva-text">{a.title}</p>
                {a.topic && (
                  <span className="rounded-full border border-tva-border px-2 py-0.5 text-[10px] uppercase text-tva-accent">
                    {a.topic}
                  </span>
                )}
                <span className="text-[11px] text-tva-muted">
                  · {a.batches?.name ?? 'All Batches'}
                </span>
                {a.is_closed && (
                  <span className="rounded-full bg-red-950/50 px-2 py-0.5 text-[10px] text-red-300">
                    Closed
                  </span>
                )}
              </div>
              {a.due_at && (
                <p className="text-[11px] text-tva-muted">
                  Due: {new Date(a.due_at).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/owner/assignments/${a.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-3.5 py-1.5 font-semibold text-tva-accent-contrast"
              >
                <span>Review Submissions</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => handleToggleClosed(a)}
                    className="inline-flex items-center gap-1 rounded-xl border border-tva-border px-3 py-1.5 hover:border-tva-accent"
                  >
                    {a.is_closed ? (
                      <>
                        <LockOpen className="h-3.5 w-3.5 text-tva-accent" />
                        <span>Reopen</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 text-tva-accent" />
                        <span>Close</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(a)}
                    className="rounded-xl border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
                    aria-label="Delete assignment"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
