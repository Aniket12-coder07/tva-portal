import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';

interface StaffRow {
  user_id: string;
  email: string;
  role: 'uploader' | 'mentor';
  can_review_submissions: boolean;
  created_at: string;
}

interface BatchOption {
  id: string;
  name: string;
}

export const UploadersPage: React.FC = () => {
  const [members, setMembers] = useState<StaffRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [mentorBatches, setMentorBatches] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [role, setRole] = useState<'uploader' | 'mentor'>('mentor');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [canReview, setCanReview] = useState(true);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [staffRes, batchRes, mbRes] = await Promise.all([
      supabase
        .from('staff')
        .select('user_id, email, role, can_review_submissions, created_at')
        .in('role', ['uploader', 'mentor'])
        .order('created_at', { ascending: false }),
      supabase.from('batches').select('id, name').order('name'),
      supabase.from('mentor_batches').select('mentor_id, batch_id'),
    ]);

    if (staffRes.error) {
      setErrorMsg(staffRes.error.message);
    } else {
      setMembers((staffRes.data ?? []) as StaffRow[]);
    }
    setBatches((batchRes.data ?? []) as BatchOption[]);

    const map = new Map<string, string[]>();
    ((mbRes.data ?? []) as Array<{ mentor_id: string; batch_id: string }>).forEach((row) => {
      const list = map.get(row.mentor_id) ?? [];
      list.push(row.batch_id);
      map.set(row.mentor_id, list);
    });
    setMentorBatches(map);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleToggleCreateBatch = (batchId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setSubmitting(true);

    const result = await callEdgeFunction(
      'manage-uploaders',
      {
        action: 'create',
        role,
        email: email.trim().toLowerCase(),
        password,
        canReviewSubmissions: role === 'mentor' ? true : canReview,
        batchIds: role === 'mentor' ? selectedBatchIds : [],
      },
      { requireAuth: true }
    );

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to create staff account.');
      setSubmitting(false);
      return;
    }

    setEmail('');
    setPassword('');
    setCanReview(role === 'mentor');
    setSelectedBatchIds([]);
    setSubmitting(false);
    await fetchAll();
  };

  const handleToggleReview = async (row: StaffRow) => {
    setErrorMsg(null);
    const result = await callEdgeFunction(
      'manage-uploaders',
      {
        action: 'toggle_review',
        userId: row.user_id,
        canReviewSubmissions: !row.can_review_submissions,
      },
      { requireAuth: true }
    );

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to update flag.');
      return;
    }
    await fetchAll();
  };

  const handleToggleMentorBatch = async (row: StaffRow, batchId: string) => {
    setErrorMsg(null);
    const current = mentorBatches.get(row.user_id) ?? [];
    const next = current.includes(batchId)
      ? current.filter((id) => id !== batchId)
      : [...current, batchId];

    const result = await callEdgeFunction(
      'manage-uploaders',
      {
        action: 'assign_batches',
        userId: row.user_id,
        batchIds: next,
      },
      { requireAuth: true }
    );

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to update assigned batches.');
      return;
    }
    await fetchAll();
  };

  const handleRemove = async (row: StaffRow) => {
    setErrorMsg(null);
    const result = await callEdgeFunction(
      'manage-uploaders',
      {
        action: 'remove',
        userId: row.user_id,
      },
      { requireAuth: true }
    );

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to remove staff account.');
      return;
    }
    await fetchAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Controls</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Mentors &amp; Uploaders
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

      <form onSubmit={handleCreate} className="tva-glass space-y-4 rounded-2xl p-5">
        <h2 className="font-display text-lg font-bold">Add Mentor or Uploader</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="staff-role" className="tva-label mb-1 block text-tva-muted">
              Role
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as 'uploader' | 'mentor';
                setRole(nextRole);
                setCanReview(nextRole === 'mentor');
              }}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
            >
              <option value="mentor">Mentor (review + content + assigned batches)</option>
              <option value="uploader">Uploader (content + tests)</option>
            </select>
          </div>
          <div>
            <label htmlFor="uploader-email" className="tva-label mb-1 block text-tva-muted">
              Email ID
            </label>
            <input
              id="uploader-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mentor@academy.example"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="uploader-pass" className="tva-label mb-1 block text-tva-muted">
              Temporary Password (min 8 chars)
            </label>
            <input
              id="uploader-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
            />
          </div>
        </div>

        {role === 'mentor' && batches.length > 0 && (
          <div className="space-y-1.5">
            <p className="tva-label text-tva-muted">Assign Batches</p>
            <div className="flex flex-wrap gap-3">
              {batches.map((b) => (
                <label
                  key={b.id}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-tva-border bg-tva-panel/60 px-2.5 py-1 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={selectedBatchIds.includes(b.id)}
                    onChange={() => handleToggleCreateBatch(b.id)}
                    className="h-3.5 w-3.5 accent-tva-accent"
                  />
                  <span>{b.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {role === 'uploader' ? (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tva-text">
              <input
                type="checkbox"
                checked={canReview}
                onChange={(e) => setCanReview(e.target.checked)}
                className="h-4 w-4 accent-tva-accent"
              />
              <span>Allow reviewing assignment submissions</span>
            </label>
          ) : (
            <p className="text-xs text-tva-muted">Mentors can review assignments automatically.</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Creating…' : role === 'mentor' ? 'Create Mentor' : 'Create Uploader'}</span>
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-tva-muted">Loading staff accounts…</p>
        ) : members.length === 0 ? (
          <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
            No mentor or uploader accounts yet.
          </div>
        ) : (
          members.map((u) => {
            const assigned = mentorBatches.get(u.user_id) ?? [];
            return (
              <div
                key={u.user_id}
                className="tva-glass space-y-3 rounded-2xl p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-tva-text">{u.email}</p>
                      <span className="rounded-full border border-tva-accent/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-tva-accent">
                        {u.role}
                      </span>
                    </div>
                    {u.role === 'uploader' && (
                      <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-xs text-tva-muted">
                        <input
                          type="checkbox"
                          checked={u.can_review_submissions}
                          onChange={() => handleToggleReview(u)}
                          className="h-3.5 w-3.5 accent-tva-accent"
                        />
                        <span>Can review submissions</span>
                      </label>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(u)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>

                {u.role === 'mentor' && batches.length > 0 && (
                  <div className="border-t border-tva-border/60 pt-2.5">
                    <p className="tva-label mb-1.5 text-tva-muted">Assigned Batches</p>
                    <div className="flex flex-wrap gap-2">
                      {batches.map((b) => (
                        <label
                          key={b.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-tva-border bg-tva-panel/60 px-2.5 py-1 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={assigned.includes(b.id)}
                            onChange={() => handleToggleMentorBatch(u, b.id)}
                            className="h-3.5 w-3.5 accent-tva-accent"
                          />
                          <span>{b.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
