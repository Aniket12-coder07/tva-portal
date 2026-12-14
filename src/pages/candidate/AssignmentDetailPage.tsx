import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, Trash2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { compressAssignmentFile } from '../../lib/imageCompression';
import { ProtectedPdfViewer } from '../../components/protected/ProtectedPdfViewer';

interface AssignmentRow {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  worksheet_storage_path: string | null;
}

interface SubmissionRow {
  id: string;
  status: 'submitted' | 'reviewed';
  score: string | null;
  feedback: string | null;
  reviewed_at: string | null;
  feedback_file_path: string | null;
  files_purged_at: string | null;
}

interface SubmissionFileRow {
  id: string;
  original_name: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
}

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 26_214_400; // 25 MB

export const AssignmentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { student } = useCandidate();

  const [assignment, setAssignment] = useState<AssignmentRow | null>(null);
  const [submission, setSubmission] = useState<SubmissionRow | null>(null);
  const [files, setFiles] = useState<SubmissionFileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!supabase || !student || !id) return;
    setLoading(true);

    const { data: assignData } = await supabase
      .from('assignments')
      .select('id, title, description, due_at, worksheet_storage_path')
      .eq('id', id)
      .maybeSingle();

    setAssignment((assignData as AssignmentRow | null) ?? null);

    const { data: subData } = await supabase
      .from('submissions')
      .select('id, status, score, feedback, reviewed_at, feedback_file_path, files_purged_at')
      .eq('assignment_id', id)
      .eq('student_id', student.user_id)
      .maybeSingle();

    const sub = (subData as SubmissionRow | null) ?? null;
    setSubmission(sub);

    if (sub) {
      const { data: fileRows } = await supabase
        .from('submission_files')
        .select('id, original_name, mime_type, file_size_bytes, created_at')
        .eq('submission_id', sub.id)
        .order('created_at', { ascending: true });
      setFiles((fileRows ?? []) as SubmissionFileRow[]);
    } else {
      setFiles([]);
    }

    setLoading(false);
  }, [id, student]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const totalBytesUsed = files.reduce((sum, f) => sum + Number(f.file_size_bytes), 0);
  const isReviewed = submission?.status === 'reviewed';

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!selected.length || !supabase || !student || !assignment) return;

    setErrorMsg(null);

    if (files.length + selected.length > MAX_FILES) {
      setErrorMsg(`You can upload at most ${MAX_FILES} files per submission.`);
      return;
    }

    setUploading(true);

    try {
      // Ensure submission row exists
      let subId = submission?.id;
      if (!subId) {
        const { data: createdSub, error: subErr } = await supabase
          .from('submissions')
          .insert({
            assignment_id: assignment.id,
            student_id: student.user_id,
            status: 'submitted',
          })
          .select('id')
          .single();

        if (subErr || !createdSub) {
          throw new Error(subErr?.message ?? 'Could not initialize submission.');
        }
        subId = createdSub.id;
      }

      let runningBytes = totalBytesUsed;

      for (let i = 0; i < selected.length; i++) {
        const raw = selected[i];
        if (!['application/pdf', 'image/jpeg', 'image/png'].includes(raw.type)) {
          throw new Error(`Unsupported type for "${raw.name}". Only PDF, JPG, and PNG are allowed.`);
        }

        setProgressText(`Preparing ${i + 1}/${selected.length}: ${raw.name}…`);
        const processed = await compressAssignmentFile(raw);

        if (runningBytes + processed.size > MAX_TOTAL_BYTES) {
          throw new Error('Adding this file would exceed the 25 MB total submission limit.');
        }

        setProgressText(`Uploading ${i + 1}/${selected.length}: ${processed.name}…`);
        const formData = new FormData();
        formData.append('submissionId', subId!);
        formData.append('file', processed);

        const res = await callEdgeFunction('upload-submission-file', formData, {
          requireAuth: true,
          isFormData: true,
        });

        if (!res.ok) {
          throw new Error(res.error ?? `Failed to upload ${processed.name}`);
        }

        runningBytes += processed.size;
      }

      setProgressText(null);
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
      setProgressText(null);
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setErrorMsg(null);
    const res = await callEdgeFunction(
      'delete-submission-file',
      { fileId },
      { requireAuth: true }
    );
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Unable to remove file.');
      return;
    }
    await loadDetail();
  };

  if (loading) {
    return <p className="text-sm text-tva-muted">Loading assignment…</p>;
  }

  if (!assignment) {
    return (
      <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
        Assignment not found.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/candidate/assignments"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-tva-accent hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to Assignments</span>
      </Link>

      <div>
        <p className="tva-label text-tva-accent">
          {assignment.due_at
            ? `Due ${new Date(assignment.due_at).toLocaleString()}`
            : 'Practice Assignment'}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          {assignment.title}
        </h1>
        {assignment.description && (
          <p className="mt-2 text-sm text-tva-muted">{assignment.description}</p>
        )}
      </div>

      {/* Worksheet in Protected Viewer */}
      {assignment.worksheet_storage_path && (
        <section className="space-y-2">
          <h2 className="tva-label text-tva-accent">Assignment Worksheet</h2>
          <ProtectedPdfViewer
            kind="worksheet"
            id={assignment.id}
            title={`${assignment.title} — Worksheet`}
          />
        </section>
      )}

      {/* Reviewed Feedback Section */}
      {isReviewed && submission && (
        <section className="tva-glass space-y-3 rounded-2xl border-tva-accent p-5">
          <p className="tva-label text-tva-accent">Evaluation &amp; Feedback</p>
          {submission.score && (
            <p className="font-display text-xl font-bold text-tva-text">
              Score: {submission.score}
            </p>
          )}
          {submission.feedback && (
            <p className="text-sm leading-relaxed text-tva-muted">{submission.feedback}</p>
          )}
          {submission.feedback_file_path && (
            <ProtectedPdfViewer
              kind="feedback"
              id={submission.id}
              title="Reviewed Feedback Sheet"
            />
          )}
        </section>
      )}

      {/* Upload / Files Section */}
      <section className="tva-glass space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold">Your Submission</h2>
            <p className="text-xs text-tva-muted">
              {files.length}/{MAX_FILES} files · {(totalBytesUsed / (1024 * 1024)).toFixed(2)} /
              25.00 MB used (photos auto-compressed to ~1600px JPEG)
            </p>
          </div>

          {!isReviewed && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast hover:opacity-90">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? 'Uploading…' : 'Upload PDF / Photo'}</span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png"
                disabled={uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          )}
        </div>

        {progressText && (
          <p className="rounded-xl border border-tva-accent/40 bg-tva-panel px-3.5 py-2 text-xs text-tva-accent">
            {progressText}
          </p>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
          >
            {errorMsg}
          </div>
        )}

        {submission?.files_purged_at ? (
          <p className="text-xs text-tva-muted">
            Submitted files were automatically purged after the retention period. Score and
            feedback remain preserved above.
          </p>
        ) : files.length === 0 ? (
          <p className="text-xs text-tva-muted">No files uploaded yet.</p>
        ) : (
          <ul className="space-y-2">
            {files.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between rounded-xl border border-tva-border bg-tva-panel/70 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-tva-text">{f.original_name}</p>
                    <p className="text-[11px] text-tva-muted">
                      {(f.file_size_bytes / 1024).toFixed(1)} KB · {f.mime_type}
                    </p>
                  </div>
                </div>

                {!isReviewed && (
                  <button
                    type="button"
                    onClick={() => handleDeleteFile(f.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
