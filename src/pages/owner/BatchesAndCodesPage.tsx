import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Film, KeyRound, Pencil, Plus, PowerOff, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface BatchVideoRow {
  id: string;
  batch_id: string;
  title: string;
  topic: string | null;
  date_label: string | null;
  video_url: string | null;
  storage_path: string | null;
}

interface BatchRow {
  id: string;
  name: string;
  youtube_playlist_url: string | null;
  require_approval: boolean;
  is_active: boolean;
  created_at: string;
}

export const BatchesAndCodesPage: React.FC = () => {
  const { user } = useAuth();
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [batchVideos, setBatchVideos] = useState<BatchVideoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newBatchName, setNewBatchName] = useState('');
  const [newPlaylistUrl, setNewPlaylistUrl] = useState('');
  const [newRequireApproval, setNewRequireApproval] = useState(false);
  const [creating, setCreating] = useState(false);

  const [revealedCode, setRevealedCode] = useState<{ batchName: string; code: string } | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);

  const fetchBatches = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [bRes, vRes] = await Promise.all([
      supabase
        .from('batches')
        .select('id, name, youtube_playlist_url, require_approval, is_active, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('batch_videos')
        .select('id, batch_id, title, topic, date_label, video_url, storage_path')
        .order('created_at', { ascending: true }),
    ]);

    if (bRes.error) {
      setErrorMsg(bRes.error.message);
    } else {
      setBatches((bRes.data ?? []) as BatchRow[]);
      setBatchVideos((vRes.data ?? []) as BatchVideoRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  const logAudit = async (action: string, targetId: string, details: Record<string, unknown>) => {
    if (!supabase || !user) return;
    await supabase.from('audit_log').insert({
      actor_id: user.id,
      actor_role: 'owner',
      action,
      target_type: 'batch',
      target_id: targetId,
      details,
    });
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !newBatchName.trim()) return;
    setErrorMsg(null);
    setCreating(true);

    const { data, error } = await supabase
      .from('batches')
      .insert({
        name: newBatchName.trim(),
        youtube_playlist_url: newPlaylistUrl.trim() || null,
        require_approval: newRequireApproval,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      setCreating(false);
      return;
    }

    await logAudit('batch_created', data.id, {
      name: data.name,
      require_approval: data.require_approval,
    });

    setNewBatchName('');
    setNewPlaylistUrl('');
    setNewRequireApproval(false);
    setCreating(false);
    await fetchBatches();
  };

  const handleUpdateBatch = async (
    batch: BatchRow,
    updates: Partial<Pick<BatchRow, 'name' | 'youtube_playlist_url' | 'require_approval'>>
  ) => {
    if (!supabase) return;
    setErrorMsg(null);
    setBusyBatchId(batch.id);

    const { error } = await supabase.from('batches').update(updates).eq('id', batch.id);
    if (error) {
      setErrorMsg(error.message);
      setBusyBatchId(null);
      return;
    }

    await logAudit('batch_updated', batch.id, updates);
    setBusyBatchId(null);
    await fetchBatches();
  };

  const handleManageCode = async (batch: BatchRow, action: 'set' | 'disable') => {
    if (!supabase) return;
    setErrorMsg(null);
    setBusyBatchId(batch.id);

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      setErrorMsg('Your session expired. Please sign out and sign in again.');
      setBusyBatchId(null);
      return;
    }

    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/manage-batch-code`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action, batchId: batch.id }),
      }
    );

    const data = await res.json().catch(() => ({}));

    if (!res.ok || data?.error) {
      setErrorMsg(data?.error ?? `Request failed (${res.status}).`);
      setBusyBatchId(null);
      return;
    }

    if (action === 'set' && data?.code) {
      setRevealedCode({ batchName: batch.name, code: data.code });
      setCopied(false);
    } else if (action === 'disable') {
      setRevealedCode(null);
    }

    setBusyBatchId(null);
  };

  const handleDeleteBatch = async (batch: BatchRow) => {
    if (!supabase) return;
    if (!window.confirm(`Delete batch "${batch.name}"? This cannot be undone.`)) {
      return;
    }
    setErrorMsg(null);
    setBusyBatchId(batch.id);

    const { error } = await supabase.from('batches').delete().eq('id', batch.id);
    if (error) {
      setErrorMsg(
        error.message.includes('foreign key')
          ? 'Cannot delete a batch that already has enrolled students.'
          : error.message
      );
      setBusyBatchId(null);
      return;
    }

    await logAudit('batch_deleted', batch.id, { name: batch.name });
    if (revealedCode?.batchName === batch.name) {
      setRevealedCode(null);
    }
    setBusyBatchId(null);
    await fetchBatches();
  };

  const handleAddBatchVideo = async (
    batchId: string,
    payload: {
      title: string;
      topic: string;
      dateLabel: string;
      videoUrl: string;
      videoFile: File | null;
    }
  ) => {
    if (!supabase) return;
    setErrorMsg(null);

    let storagePath: string | null = null;
    if (payload.videoFile) {
      const allowed = ['video/mp4', 'video/webm', 'video/quicktime'];
      if (!allowed.includes(payload.videoFile.type)) {
        setErrorMsg('Only MP4, WebM, or MOV video files are allowed.');
        return;
      }
      if (payload.videoFile.size > 50 * 1024 * 1024) {
        setErrorMsg('Uploaded video file must be 50 MB or smaller (use a Video URL for larger files).');
        return;
      }
      const ext = payload.videoFile.name.split('.').pop()?.toLowerCase() ?? 'mp4';
      storagePath = `${batchId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('videos')
        .upload(storagePath, payload.videoFile, { contentType: payload.videoFile.type });
      if (upErr) {
        setErrorMsg(upErr.message);
        return;
      }
    } else if (!payload.videoUrl.trim()) {
      setErrorMsg('Please upload a video file or enter a video URL.');
      return;
    }

    const { data, error } = await supabase
      .from('batch_videos')
      .insert({
        batch_id: batchId,
        title: payload.title.trim(),
        topic: payload.topic.trim() || null,
        date_label: payload.dateLabel.trim() || null,
        video_url: payload.videoUrl.trim() || null,
        storage_path: storagePath,
      })
      .select()
      .single();

    if (error) {
      if (storagePath) await supabase.storage.from('videos').remove([storagePath]);
      setErrorMsg(error.message);
      return;
    }
    await logAudit('batch_video_added', data.id, {
      batchId,
      title: data.title,
      uploadedFile: Boolean(storagePath),
    });
    await fetchBatches();
  };

  const handleDeleteBatchVideo = async (video: BatchVideoRow) => {
    if (!supabase) return;
    setErrorMsg(null);
    if (video.storage_path) {
      await supabase.storage.from('videos').remove([video.storage_path]);
    }
    const { error } = await supabase.from('batch_videos').delete().eq('id', video.id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    await logAudit('batch_video_deleted', video.id, {});
    await fetchBatches();
  };

  const handleCopyCode = async () => {
    if (!revealedCode) return;
    await navigator.clipboard.writeText(revealedCode.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Controls</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Batches &amp; Access Codes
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

      {revealedCode && (
        <div
          role="status"
          className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border-tva-accent p-4"
        >
          <div>
            <p className="tva-label text-tva-accent">
              New Access Code for {revealedCode.batchName} (Shown Once)
            </p>
            <p className="mt-1 font-mono text-lg font-bold tracking-widest text-tva-text">
              {revealedCode.code}
            </p>
            <p className="mt-0.5 text-xs text-tva-muted">
              Copy and share this with enrolled students now. Only its cryptographic hash is stored.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-3.5 py-2 text-xs font-semibold text-tva-accent-contrast"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={() => setRevealedCode(null)}
              className="rounded-xl border border-tva-border px-3 py-2 text-xs text-tva-muted hover:text-tva-text"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Create Batch Form */}
      <form onSubmit={handleCreateBatch} className="tva-glass rounded-2xl p-5">
        <h2 className="font-display text-lg font-bold">Create New Batch</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="batch-name" className="tva-label mb-1 block text-tva-muted">
              Batch Name
            </label>
            <input
              id="batch-name"
              type="text"
              required
              value={newBatchName}
              onChange={(e) => setNewBatchName(e.target.value)}
              placeholder="e.g. Lakshya 17"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="batch-playlist" className="tva-label mb-1 block text-tva-muted">
              Unlisted YouTube Playlist URL
            </label>
            <input
              id="batch-playlist"
              type="url"
              value={newPlaylistUrl}
              onChange={(e) => setNewPlaylistUrl(e.target.value)}
              placeholder="https://www.youtube.com/playlist?list=..."
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-sm text-tva-text focus:border-tva-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tva-text">
            <input
              type="checkbox"
              checked={newRequireApproval}
              onChange={(e) => setNewRequireApproval(e.target.checked)}
              className="h-4 w-4 accent-tva-accent"
            />
            <span>Require owner approval for new students</span>
          </label>

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{creating ? 'Creating…' : 'Create Batch'}</span>
          </button>
        </div>
      </form>

      {/* Batch List */}
      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-tva-muted">Loading batches…</p>
        ) : batches.length === 0 ? (
          <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
            No batches created yet.
          </div>
        ) : (
          batches.map((batch) => (
            <BatchItemCard
              key={batch.id}
              batch={batch}
              videos={batchVideos.filter((v) => v.batch_id === batch.id)}
              busy={busyBatchId === batch.id}
              onUpdate={handleUpdateBatch}
              onManageCode={handleManageCode}
              onDelete={handleDeleteBatch}
              onAddVideo={handleAddBatchVideo}
              onDeleteVideo={handleDeleteBatchVideo}
            />
          ))
        )}
      </div>
    </div>
  );
};

interface BatchItemCardProps {
  batch: BatchRow;
  videos: BatchVideoRow[];
  busy: boolean;
  onUpdate: (
    batch: BatchRow,
    updates: Partial<Pick<BatchRow, 'name' | 'youtube_playlist_url' | 'require_approval'>>
  ) => Promise<void>;
  onManageCode: (batch: BatchRow, action: 'set' | 'disable') => Promise<void>;
  onDelete: (batch: BatchRow) => Promise<void>;
  onAddVideo: (
    batchId: string,
    payload: {
      title: string;
      topic: string;
      dateLabel: string;
      videoUrl: string;
      videoFile: File | null;
    }
  ) => Promise<void>;
  onDeleteVideo: (video: BatchVideoRow) => Promise<void>;
}

const BatchItemCard: React.FC<BatchItemCardProps> = ({
  batch,
  videos,
  busy,
  onUpdate,
  onManageCode,
  onDelete,
  onAddVideo,
  onDeleteVideo,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(batch.name);
  const [playlistDraft, setPlaylistDraft] = useState(batch.youtube_playlist_url ?? '');
  const [vidTitle, setVidTitle] = useState('');
  const [vidTopic, setVidTopic] = useState('');
  const [vidDate, setVidDate] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidFile, setVidFile] = useState<File | null>(null);
  const [uploadingVid, setUploadingVid] = useState(false);

  return (
    <div className="tva-glass rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {editingName ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nameDraft.trim()) return;
                await onUpdate(batch, { name: nameDraft.trim() });
                setEditingName(false);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                required
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="rounded-lg border border-tva-accent bg-tva-panel px-2.5 py-1 text-sm font-semibold text-tva-text"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-tva-accent px-2.5 py-1 text-xs font-semibold text-tva-accent-contrast"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(batch.name);
                  setEditingName(false);
                }}
                className="rounded-lg border border-tva-border px-2.5 py-1 text-xs text-tva-muted"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg font-bold text-tva-text">{batch.name}</h3>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(batch.name);
                  setEditingName(true);
                }}
                className="rounded-md p-1 text-tva-muted hover:text-tva-accent"
                aria-label="Rename batch"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <p className="text-xs text-tva-muted">ID: {batch.id}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onManageCode(batch, 'set')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-3 py-1.5 text-xs font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Generate / Rotate Code</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onManageCode(batch, 'disable')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-tva-border px-3 py-1.5 text-xs font-medium text-tva-text hover:border-tva-accent disabled:opacity-50"
          >
            <PowerOff className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
            <span>Switch Off Code</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(batch)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label className="tva-label mb-1 block text-tva-muted">
            <KeyRound className="mr-1 inline h-3 w-3" aria-hidden="true" />
            YouTube Playlist URL
          </label>
          <input
            type="url"
            value={playlistDraft}
            onChange={(e) => setPlaylistDraft(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=..."
            className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text focus:border-tva-accent focus:outline-none"
          />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onUpdate(batch, { youtube_playlist_url: playlistDraft.trim() || null })
          }
          className="rounded-xl border border-tva-border px-3.5 py-2 text-xs font-semibold text-tva-text hover:border-tva-accent disabled:opacity-50"
        >
          Save Playlist
        </button>
      </div>

      <div className="mt-3 pt-3 border-t border-tva-border/60">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tva-text">
          <input
            type="checkbox"
            checked={batch.require_approval}
            disabled={busy}
            onChange={(e) => onUpdate(batch, { require_approval: e.target.checked })}
            className="h-4 w-4 accent-tva-accent"
          />
          <span>Require owner approval for new students</span>
        </label>
      </div>

      {/* Normal / Direct Video Uploads & URLs */}
      <div className="mt-4 space-y-3 border-t border-tva-border/60 pt-4">
        <p className="tva-label flex items-center gap-1.5 text-tva-accent">
          <Film className="h-3.5 w-3.5" aria-hidden="true" />
          Upload Video File (up to 50 MB) or Paste Video URL
        </p>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!vidTitle.trim() || (!vidUrl.trim() && !vidFile)) return;
            setUploadingVid(true);
            await onAddVideo(batch.id, {
              title: vidTitle,
              topic: vidTopic,
              dateLabel: vidDate,
              videoUrl: vidUrl,
              videoFile: vidFile,
            });
            setUploadingVid(false);
            setVidTitle('');
            setVidTopic('');
            setVidDate('');
            setVidUrl('');
            setVidFile(null);
          }}
          className="space-y-2"
        >
          <div className="grid gap-2 sm:grid-cols-4">
            <input
              type="text"
              required
              value={vidTitle}
              onChange={(e) => setVidTitle(e.target.value)}
              placeholder="Video title"
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-1.5 text-xs text-tva-text"
            />
            <input
              type="text"
              value={vidTopic}
              onChange={(e) => setVidTopic(e.target.value)}
              placeholder="Topic (optional)"
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-1.5 text-xs text-tva-text"
            />
            <input
              type="text"
              value={vidDate}
              onChange={(e) => setVidDate(e.target.value)}
              placeholder="Date (optional)"
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-1.5 text-xs text-tva-text"
            />
            <input
              type="url"
              value={vidUrl}
              onChange={(e) => setVidUrl(e.target.value)}
              placeholder="Or paste URL (https://...)"
              disabled={Boolean(vidFile)}
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-1.5 text-xs text-tva-text disabled:opacity-40"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(e) => setVidFile(e.target.files?.[0] ?? null)}
              className="text-xs text-tva-muted"
            />
            <button
              type="submit"
              disabled={busy || uploadingVid}
              className="rounded-xl bg-tva-accent px-4 py-1.5 text-xs font-semibold text-tva-accent-contrast disabled:opacity-50"
            >
              {uploadingVid ? 'Uploading…' : 'Add Video'}
            </button>
          </div>
        </form>

        {videos.length > 0 && (
          <div className="space-y-1.5">
            {videos.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-tva-border bg-tva-panel/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-tva-text">
                    {v.topic ? `[${v.topic}] ` : ''}
                    {v.title}
                    {v.date_label ? ` · ${v.date_label}` : ''}
                  </p>
                  <p className="truncate text-[11px] text-tva-muted">
                    {v.storage_path ? 'Private Uploaded Video' : v.video_url}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteVideo(v)}
                  className="rounded-lg border border-red-400/40 p-1 text-red-300 hover:bg-red-950/40"
                  aria-label="Delete video"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
