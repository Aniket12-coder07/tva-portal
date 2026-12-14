import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';
import { callEdgeFunction } from '../../lib/edgeFunctions';

interface SubmissionFileItem {
  id: string;
  original_name: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
}

interface SubmissionItem {
  id: string;
  student_id: string;
  status: 'submitted' | 'reviewed';
  score: string | null;
  feedback: string | null;
  reviewed_at: string | null;
  feedback_file_path: string | null;
  students?: { name: string; email: string } | null;
  submission_files?: SubmissionFileItem[];
}

export const OwnerAssignmentReviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, staff } = useAuth();

  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'submitted' | 'reviewed'>('ALL');
  const [selected, setSelected] = useState<SubmissionItem | null>(null);

  const [scoreDraft, setScoreDraft] = useState('');
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [feedbackFile, setFeedbackFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !id) return;
    const [aRes, sRes] = await Promise.all([
      supabase.from('assignments').select('title').eq('id', id).maybeSingle(),
      supabase
        .from('submissions')
        .select(
          'id, student_id, status, score, feedback, reviewed_at, feedback_file_path, students(name, email), submission_files(id, original_name, storage_path, mime_type, file_size_bytes)'
        )
        .eq('assignment_id', id)
        .order('created_at', { ascending: false }),
    ]);

    setAssignmentTitle(aRes.data?.title ?? 'Assignment');
    setSubmissions((sRes.data ?? []) as unknown as SubmissionItem[]);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenFile = async (storagePath: string) => {
    setErrorMsg(null);
    const res = await callEdgeFunction<{ signedUrl?: string }>(
      'get-staff-submission-url',
      { storagePath },
      { requireAuth: true }
    );
    if (!res.ok || !res.data?.signedUrl) {
      setErrorMsg(res.error ?? 'Unable to open file.');
      return;
    }
    window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const handleMarkReviewed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !selected) return;
    setErrorMsg(null);
    setSaving(true);

    let feedbackFilePath = selected.feedback_file_path;
    if (feedbackFile) {
      if (feedbackFile.type !== 'application/pdf') {
        setErrorMsg('Optional feedback file must be a PDF.');
        setSaving(false);
        return;
      }
      feedbackFilePath = `feedback/${selected.id}/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage
        .from('submissions')
        .upload(feedbackFilePath, feedbackFile, { contentType: 'application/pdf' });
      if (upErr) {
        setErrorMsg(upErr.message);
        setSaving(false);
        return;
      }
    }

    const { error } = await supabase
      .from('submissions')
      .update({
        status: 'reviewed',
        score: scoreDraft.trim() || null,
        feedback: feedbackDraft.trim() || null,
        feedback_file_path: feedbackFilePath,
        reviewed_at: new Date().toISOString(),
        reviewed_by: user.id,
      })
      .eq('id', selected.id);

    if (error) {
      setErrorMsg(error.message);
      setSaving(false);
      return;
    }

    if (staff?.role === 'owner') {
      await supabase.from('audit_log').insert({
        actor_id: user.id,
        actor_role: 'owner',
        action: 'submission_reviewed',
        target_type: 'submission',
        target_id: selected.id,
        details: { score: scoreDraft.trim() || null },
      });
    }

    setSaving(false);
    setFeedbackFile(null);
    await load();
  };

  const filtered = submissions.filter(
    (s) => statusFilter === 'ALL' || s.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <Link
        to="/owner/assignments"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-tva-accent hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to Assignments</span>
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="tva-label text-tva-accent">Unrestricted Staff Review</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase">{assignmentTitle}</h1>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'submitted' | 'reviewed')}
          className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
        >
          <option value="ALL">All Submissions</option>
          <option value="submitted">Pending Review</option>
          <option value="reviewed">Reviewed</option>
        </select>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* Submissions Table */}
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="tva-glass rounded-2xl p-6 text-center text-xs text-tva-muted">
              No submissions yet.
            </div>
          ) : (
            filtered.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setSelected(sub);
                  setScoreDraft(sub.score ?? '');
                  setFeedbackDraft(sub.feedback ?? '');
                }}
                className={`tva-glass flex w-full items-center justify-between rounded-2xl p-4 text-left text-xs transition-colors ${
                  selected?.id === sub.id ? 'border-tva-accent' : ''
                }`}
              >
                <div>
                  <p className="font-semibold text-tva-text">
                    {sub.students?.name ?? 'Candidate'}
                  </p>
                  <p className="text-[11px] text-tva-muted">
                    {sub.students?.email} · {sub.submission_files?.length ?? 0} file(s)
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                    sub.status === 'reviewed'
                      ? 'bg-tva-accent text-tva-accent-contrast'
                      : 'border border-tva-border text-tva-muted'
                  }`}
                >
                  {sub.status}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Review Drawer */}
        <div className="tva-glass rounded-2xl p-5 text-xs">
          {!selected ? (
            <p className="text-tva-muted">Select a student submission to inspect files and grade.</p>
          ) : (
            <form onSubmit={handleMarkReviewed} className="space-y-4">
              <div>
                <p className="tva-label text-tva-accent">Reviewing</p>
                <h2 className="mt-1 font-display text-lg font-bold">
                  {selected.students?.name}
                </h2>
              </div>

              <div className="space-y-1.5">
                <p className="tva-label text-tva-muted">Submitted Files (Unrestricted)</p>
                {(selected.submission_files ?? []).length === 0 ? (
                  <p className="text-tva-muted">No files attached.</p>
                ) : (
                  (selected.submission_files ?? []).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleOpenFile(f.storage_path)}
                      className="flex w-full items-center justify-between rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-left hover:border-tva-accent"
                    >
                      <span className="truncate">{f.original_name}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-tva-accent" />
                    </button>
                  ))
                )}
              </div>

              <div>
                <label className="tva-label mb-1 block text-tva-muted">
                  Score (Optional)
                </label>
                <input
                  type="text"
                  value={scoreDraft}
                  onChange={(e) => setScoreDraft(e.target.value)}
                  placeholder="e.g. 8.5 / 10"
                  className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                />
              </div>

              <div>
                <label className="tva-label mb-1 block text-tva-muted">
                  Feedback Text
                </label>
                <textarea
                  rows={4}
                  required
                  value={feedbackDraft}
                  onChange={(e) => setFeedbackDraft(e.target.value)}
                  placeholder="Constructive evaluation…"
                  className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                />
              </div>

              <div>
                <label className="tva-label mb-1 block text-tva-muted">
                  Feedback PDF (Optional)
                </label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setFeedbackFile(e.target.files?.[0] ?? null)}
                  className="text-tva-muted"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2.5 font-semibold text-tva-accent-contrast"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? 'Saving…' : 'Mark as Reviewed'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
