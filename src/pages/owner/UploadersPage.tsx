import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface UploaderRow {
  user_id: string;
  email: string;
  can_review_submissions: boolean;
  created_at: string;
}

export const UploadersPage: React.FC = () => {
  const [uploaders, setUploaders] = useState<UploaderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [canReview, setCanReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchUploaders = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('staff')
      .select('user_id, email, can_review_submissions, created_at')
      .eq('role', 'uploader')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setUploaders((data ?? []) as UploaderRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchUploaders();
  }, [fetchUploaders]);

  const callManageUploaders = async (payload: Record<string, unknown>) => {
    if (!supabase) return { ok: false, error: 'Supabase not configured.' };
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return { ok: false, error: 'Session expired. Please sign in again.' };

    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/manage-uploaders`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) {
      return { ok: false, error: data?.error ?? `Request failed (${res.status}).` };
    }
    return { ok: true, data };
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setSubmitting(true);

    const result = await callManageUploaders({
      action: 'create',
      email: email.trim().toLowerCase(),
      password,
      canReviewSubmissions: canReview,
    });

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to create uploader.');
      setSubmitting(false);
      return;
    }

    setEmail('');
    setPassword('');
    setCanReview(false);
    setSubmitting(false);
    await fetchUploaders();
  };

  const handleToggleReview = async (row: UploaderRow) => {
    if (!supabase) return;
    setErrorMsg(null);
    const result = await callManageUploaders({
      action: 'toggle_review',
      userId: row.user_id,
      canReviewSubmissions: !row.can_review_submissions,
    });

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to update flag.');
      return;
    }
    await fetchUploaders();
  };

  const handleRemove = async (row: UploaderRow) => {
    if (!supabase) return;
    setErrorMsg(null);
    const result = await callManageUploaders({
      action: 'remove',
      userId: row.user_id,
    });

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Failed to remove uploader.');
      return;
    }
    await fetchUploaders();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Controls</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Uploader Accounts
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

      <form onSubmit={handleCreate} className="tva-glass rounded-2xl p-5">
        <h2 className="font-display text-lg font-bold">Add Uploader</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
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
              placeholder="uploader@academy.example"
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tva-text">
            <input
              type="checkbox"
              checked={canReview}
              onChange={(e) => setCanReview(e.target.checked)}
              className="h-4 w-4 accent-tva-accent"
            />
            <span>Allow reviewing assignment submissions</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Creating…' : 'Create Uploader'}</span>
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-tva-muted">Loading uploaders…</p>
        ) : uploaders.length === 0 ? (
          <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
            No uploader accounts yet.
          </div>
        ) : (
          uploaders.map((u) => (
            <div
              key={u.user_id}
              className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
            >
              <div>
                <p className="text-sm font-semibold text-tva-text">{u.email}</p>
                <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-xs text-tva-muted">
                  <input
                    type="checkbox"
                    checked={u.can_review_submissions}
                    onChange={() => handleToggleReview(u)}
                    className="h-3.5 w-3.5 accent-tva-accent"
                  />
                  <span>Can review submissions</span>
                </label>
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
          ))
        )}
      </div>
    </div>
  );
};
