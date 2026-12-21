import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Edit3,
  Film,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { useAuth } from '../../auth/AuthContext';

interface BatchOption {
  id: string;
  name: string;
}

interface VideoRow {
  id: string;
  batch_id: string;
  title: string;
  description: string | null;
  subject: string | null;
  topic: string | null;
  date_label: string | null;
  storage_provider: string;
  file_size_bytes: number;
  upload_status: 'uploading' | 'processing' | 'ready' | 'failed';
  processing_error: string | null;
  available_qualities: string[];
  is_published: boolean;
  publish_at: string | null;
  storage_path: string | null;
  b2_object_key: string | null;
  created_at: string;
  batches?: { name: string } | null;
}

interface SavedMultipartState {
  videoId: string;
  uploadId: string;
  objectKey: string;
  partSizeBytes: number;
  fileName: string;
  fileSize: number;
  batchId: string;
  title: string;
  description: string;
  completedParts: Array<{ partNumber: number; etag: string }>;
}

const MULTIPART_STATE_KEY = 'tva_pending_b2_upload';
const PARALLEL_UPLOADS = 4;
const SIGN_BATCH_SIZE = 50;

function uploadChunkWithProgress(
  url: string,
  chunk: Blob,
  onProgress: (loaded: number) => void,
  signal: AbortSignal
): Promise<{ status: number; etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload paused', 'AbortError'));
    };
    if (signal.aborted) {
      reject(new DOMException('Upload paused', 'AbortError'));
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) onProgress(evt.loaded);
    };
    xhr.onload = () => {
      signal.removeEventListener('abort', onAbort);
      const etag = xhr.getResponseHeader('ETag') ?? xhr.getResponseHeader('etag');
      resolve({ status: xhr.status, etag });
    };
    xhr.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error('Network error'));
    };
    xhr.onabort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new DOMException('Upload paused', 'AbortError'));
    };
    xhr.send(chunk);
  });
}

function fmtSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || !Number.isFinite(bytesPerSec)) return '0 MB/s';
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

function fmtEta(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return 'calculating…';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s left`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s left`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m left`;
}

function fmtBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const VideosManagerPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedBatchId = searchParams.get('batch') ?? '';
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Upload Form
  const [batchId, setBatchId] = useState(requestedBatchId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('SSB Complete');
  const [topic, setTopic] = useState('');
  const [dateLabel, setDateLabel] = useState('');
  const [publishAt, setPublishAt] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const storageMode = 'b2' as 'b2' | 'supabase';

  // Multipart progress, speed & pause/resume
  const [uploading, setUploading] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [speedBytesPerSec, setSpeedBytesPerSec] = useState(0);
  const pauseFlagRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeStateRef = useRef<SavedMultipartState | null>(null);

  // Edit metadata modal
  const [editing, setEditing] = useState<VideoRow | null>(null);

  // Owner preview modal (unrestricted)
  const [previewVideo, setPreviewVideo] = useState<{ title: string; url: string } | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  const handlePreview = async (v: VideoRow) => {
    setErrorMsg(null);
    setPreviewLoadingId(v.id);
    const res = await callEdgeFunction<{ signedUrl?: string }>(
      'get-signed-video-url',
      { videoId: v.id },
      { requireAuth: true }
    );
    setPreviewLoadingId(null);
    if (!res.ok || !res.data?.signedUrl) {
      setErrorMsg(res.error ?? 'Could not load video preview.');
      return;
    }
    setPreviewVideo({ title: v.title, url: res.data.signedUrl });
  };

  const loadAll = useCallback(async () => {
    if (!supabase) return;
    const [bRes, vRes] = await Promise.all([
      supabase.from('batches').select('id, name').order('name'),
      supabase
        .from('batch_videos')
        .select('*, batches(name)')
        .order('created_at', { ascending: false }),
    ]);
    const bList = (bRes.data ?? []) as BatchOption[];
    setBatches(bList);
    if (requestedBatchId && bList.some((b) => b.id === requestedBatchId)) {
      setBatchId((prev) => prev || requestedBatchId);
    } else if (bList.length > 0 && !batchId) {
      setBatchId(bList[0].id);
    }
    setVideos((vRes.data ?? []) as unknown as VideoRow[]);
  }, [batchId, requestedBatchId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runB2Parts = async (targetFile: File, state: SavedMultipartState) => {
    const partSize = state.partSizeBytes;
    const totalParts = Math.ceil(targetFile.size / partSize);
    const doneMap = new Map(state.completedParts.map((p) => [p.partNumber, p.etag]));

    setTotalBytes(targetFile.size);
    setUploading(true);
    setPaused(false);
    setSpeedBytesPerSec(0);
    pauseFlagRef.current = false;
    activeStateRef.current = state;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const pendingNumbers: number[] = [];
    let alreadyDoneBytes = 0;
    for (let p = 1; p <= totalParts; p++) {
      const start = (p - 1) * partSize;
      const size = Math.min(start + partSize, targetFile.size) - start;
      if (doneMap.has(p)) {
        alreadyDoneBytes += size;
      } else {
        pendingNumbers.push(p);
      }
    }

    const inFlightBytes = new Map<number, number>();
    let completedBytes = alreadyDoneBytes;
    const sessionStartMs = Date.now();
    let lastUiUpdateMs = 0;

    const refreshProgress = (force = false) => {
      const now = Date.now();
      if (!force && now - lastUiUpdateMs < 200) return;
      lastUiUpdateMs = now;
      let activeSum = 0;
      inFlightBytes.forEach((v) => {
        activeSum += v;
      });
      const totalUploaded = Math.min(completedBytes + activeSum, targetFile.size);
      setUploadedBytes(totalUploaded);
      setProgressPct(Math.round((totalUploaded / targetFile.size) * 100));
      const elapsedSec = (now - sessionStartMs) / 1000;
      if (elapsedSec > 0.5) {
        const sessionUploaded = Math.max(0, totalUploaded - alreadyDoneBytes);
        setSpeedBytesPerSec(sessionUploaded / elapsedSec);
      }
    };

    refreshProgress(true);

    // Pre-sign URLs in batches (1 Edge Function call per 50 chunks instead of 1 per chunk!)
    const urlCache = new Map<number, string>();
    const ensureUrls = async (fromIdx: number): Promise<boolean> => {
      const need: number[] = [];
      for (let i = fromIdx; i < pendingNumbers.length && need.length < SIGN_BATCH_SIZE; i++) {
        const num = pendingNumbers[i];
        if (!urlCache.has(num)) need.push(num);
      }
      if (need.length === 0) return true;

      const signRes = await callEdgeFunction<{ urls?: Record<string, string> }>(
        'b2-multipart-upload',
        {
          action: 'sign_parts',
          objectKey: state.objectKey,
          uploadId: state.uploadId,
          partNumbers: need,
        },
        { requireAuth: true }
      );

      if (signRes.ok && signRes.data?.urls) {
        Object.entries(signRes.data.urls).forEach(([k, v]) => urlCache.set(Number(k), v));
        return true;
      }

      // Fallback to single sign_part for older Edge Function deployments
      if (need.length > 0) {
        const single = await callEdgeFunction<{ url?: string }>(
          'b2-multipart-upload',
          {
            action: 'sign_part',
            objectKey: state.objectKey,
            uploadId: state.uploadId,
            partNumber: need[0],
          },
          { requireAuth: true }
        );
        if (single.ok && single.data?.url) {
          urlCache.set(need[0], single.data.url);
          return true;
        }
        setErrorMsg(single.error ?? signRes.error ?? `Failed to sign part ${need[0]}`);
      }
      return false;
    };

    let nextIdx = 0;
    let fatalError: string | null = null;
    let signLock: Promise<boolean> = Promise.resolve(true);

    const getSignedUrl = async (partNumber: number, hintIdx: number): Promise<string | null> => {
      if (urlCache.has(partNumber)) return urlCache.get(partNumber)!;
      signLock = signLock.then(() => ensureUrls(hintIdx));
      const ok = await signLock;
      if (!ok) return null;
      return urlCache.get(partNumber) ?? null;
    };

    const worker = async () => {
      while (!pauseFlagRef.current && !fatalError) {
        const myIdx = nextIdx++;
        if (myIdx >= pendingNumbers.length) return;
        const partNumber = pendingNumbers[myIdx];
        const start = (partNumber - 1) * partSize;
        const end = Math.min(start + partSize, targetFile.size);
        const chunk = targetFile.slice(start, end);
        const chunkSize = end - start;

        const signedUrl = await getSignedUrl(partNumber, myIdx);
        if (!signedUrl) {
          fatalError = fatalError ?? `Failed to sign chunk ${partNumber}.`;
          controller.abort();
          return;
        }

        let etag: string | null = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (pauseFlagRef.current || fatalError) return;
          try {
            const putRes = await uploadChunkWithProgress(
              signedUrl,
              chunk,
              (loaded) => {
                inFlightBytes.set(partNumber, loaded);
                refreshProgress(false);
              },
              controller.signal
            );
            if (putRes.status >= 200 && putRes.status < 300) {
              etag = putRes.etag;
              break;
            }
            if (attempt === 3) {
              fatalError = `Upload rejected (HTTP ${putRes.status}) on chunk ${partNumber}/${totalParts}.`;
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              inFlightBytes.delete(partNumber);
              return;
            }
            if (attempt === 3) {
              fatalError = `Network interrupted at chunk ${partNumber}/${totalParts}. Click Resume to retry.`;
            } else {
              inFlightBytes.set(partNumber, 0);
              await new Promise((r) => setTimeout(r, 1200 * attempt));
            }
          }
        }

        inFlightBytes.delete(partNumber);
        if (fatalError || pauseFlagRef.current) return;

        if (!etag) {
          fatalError = `Missing ETag for chunk ${partNumber}. Check storage CORS ExposeHeaders includes "ETag".`;
          controller.abort();
          return;
        }

        state.completedParts.push({ partNumber, etag });
        doneMap.set(partNumber, etag);
        completedBytes += chunkSize;
        localStorage.setItem(MULTIPART_STATE_KEY, JSON.stringify(state));
        refreshProgress(true);
      }
    };

    const workerCount = Math.min(PARALLEL_UPLOADS, Math.max(1, pendingNumbers.length));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    abortControllerRef.current = null;

    if (pauseFlagRef.current) {
      setPaused(true);
      setUploading(false);
      setSpeedBytesPerSec(0);
      setStatusMsg('Upload paused. Keep this file selected and click Resume to continue.');
      return;
    }

    if (fatalError) {
      setErrorMsg(fatalError);
      setPaused(true);
      setUploading(false);
      setSpeedBytesPerSec(0);
      return;
    }

    // Complete multipart upload (sorted by partNumber)
    const sortedParts = [...state.completedParts].sort((a, b) => a.partNumber - b.partNumber);
    const compRes = await callEdgeFunction<{ status?: string }>(
      'b2-multipart-upload',
      {
        action: 'complete',
        videoId: state.videoId,
        batchId: state.batchId,
        title: state.title,
        description: state.description,
        objectKey: state.objectKey,
        uploadId: state.uploadId,
        parts: sortedParts,
      },
      { requireAuth: true }
    );

    if (!compRes.ok) {
      setErrorMsg(compRes.error ?? 'Failed to finalize cloud video upload.');
      setUploading(false);
      setSpeedBytesPerSec(0);
      return;
    }

    localStorage.removeItem(MULTIPART_STATE_KEY);
    activeStateRef.current = null;
    setUploading(false);
    setPaused(false);
    setSpeedBytesPerSec(0);
    setStatusMsg(
      compRes.data?.status === 'processing'
        ? 'Upload complete! FFmpeg HLS processing (480p/720p/1080p + thumbnail) queued.'
        : 'Upload complete! Video is ready for streaming inside the portal.'
    );
    setTitle('');
    setDescription('');
    setTopic('');
    setDateLabel('');
    setPublishAt('');
    setFile(null);
    setProgressPct(0);
    await loadAll();
  };

  const handleStartUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !file || !batchId || !title.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (storageMode === 'supabase') {
      if (file.size > 50 * 1024 * 1024) {
        setErrorMsg('Supabase Storage free tier caps files at 50 MB. Switch to Private Cloud Storage (IDrive e2) for 5–7 GB+ uploads.');
        return;
      }
      setUploading(true);
      setProgressPct(25);
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'mp4';
      const storagePath = `${batchId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('videos')
        .upload(storagePath, file, { contentType: file.type || 'video/mp4' });
      if (upErr) {
        setErrorMsg(upErr.message);
        setUploading(false);
        return;
      }
      setProgressPct(85);
      const { data, error: dbErr } = await supabase
        .from('batch_videos')
        .insert({
          batch_id: batchId,
          title: title.trim(),
          description: description.trim() || null,
          subject: subject.trim() || null,
          topic: topic.trim() || null,
          date_label: dateLabel.trim() || null,
          storage_path: storagePath,
          storage_provider: 'supabase',
          file_size_bytes: file.size,
          upload_status: 'ready',
          is_published: isPublished,
          publish_at: publishAt ? new Date(publishAt).toISOString() : null,
          uploaded_by: user?.id ?? null,
        })
        .select()
        .single();
      if (dbErr) {
        await supabase.storage.from('videos').remove([storagePath]);
        setErrorMsg(dbErr.message);
        setUploading(false);
        return;
      }
      await supabase.from('notifications').insert({
        title: `New Lecture: ${data.title}`,
        body: description.trim() || 'A new class recording is ready.',
        category: 'video',
        batch_id: batchId,
        link_path: '/candidate/recordings',
        created_by: user?.id ?? null,
      });
      setProgressPct(100);
      setUploading(false);
      setStatusMsg('Uploaded to private Supabase Storage and ready to stream!');
      setTitle('');
      setDescription('');
      setTopic('');
      setFile(null);
      await loadAll();
      return;
    }

    // Private Cloud Storage (IDrive e2 / S3) Multipart Resumable Upload (supports 5-7 GB+ / TB-scale)
    setUploading(true);
    setPaused(false);
    setTotalBytes(file.size);
    setUploadedBytes(0);
    setProgressPct(0);
    setSpeedBytesPerSec(0);
    setStatusMsg('Connecting to IDrive e2 (Singapore)…');

    const initRes = await callEdgeFunction<{
      videoId?: string;
      uploadId?: string;
      objectKey?: string;
      partSizeBytes?: number;
      notConfigured?: boolean;
    }>(
      'b2-multipart-upload',
      {
        action: 'init',
        batchId,
        title: title.trim(),
        description: description.trim(),
        subject: subject.trim(),
        topic: topic.trim(),
        dateLabel: dateLabel.trim(),
        fileName: file.name,
        contentType: file.type || 'video/mp4',
        fileSizeBytes: file.size,
        isPublished,
        publishAt: publishAt ? new Date(publishAt).toISOString() : null,
      },
      { requireAuth: true }
    );

    if (!initRes.ok || !initRes.data?.videoId || !initRes.data.uploadId || !initRes.data.objectKey) {
      setErrorMsg(initRes.error ?? 'Could not initialize IDrive e2 upload.');
      setStatusMsg(null);
      setUploading(false);
      return;
    }

    const state: SavedMultipartState = {
      videoId: initRes.data.videoId,
      uploadId: initRes.data.uploadId,
      objectKey: initRes.data.objectKey,
      partSizeBytes: initRes.data.partSizeBytes ?? 32 * 1024 * 1024,
      fileName: file.name,
      fileSize: file.size,
      batchId,
      title: title.trim(),
      description: description.trim(),
      completedParts: [],
    };
    localStorage.setItem(MULTIPART_STATE_KEY, JSON.stringify(state));
    await runB2Parts(file, state);
  };

  const handleResume = async () => {
    setErrorMsg(null);
    const saved = activeStateRef.current ?? (() => {
      try {
        const raw = localStorage.getItem(MULTIPART_STATE_KEY);
        return raw ? (JSON.parse(raw) as SavedMultipartState) : null;
      } catch {
        return null;
      }
    })();

    if (!saved || !file || file.size !== saved.fileSize) {
      setErrorMsg('Please re-select the exact same video file to resume.');
      return;
    }
    await runB2Parts(file, saved);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !editing) return;
    await supabase
      .from('batch_videos')
      .update({
        title: editing.title.trim(),
        description: editing.description?.trim() || null,
        subject: editing.subject?.trim() || null,
        topic: editing.topic?.trim() || null,
        is_published: editing.is_published,
        publish_at: editing.publish_at || null,
      })
      .eq('id', editing.id);
    setEditing(null);
    await loadAll();
  };

  const handleDelete = async (v: VideoRow) => {
    if (!supabase || !window.confirm(`Delete lecture "${v.title}"?`)) return;
    if (v.storage_path) {
      await supabase.storage.from('videos').remove([v.storage_path]);
    }
    await supabase.from('batch_videos').delete().eq('id', v.id);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">IDrive e2 / S3 + Cloudflare CDN · Multipart Uploader</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Video Lecture Manager
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-950/30 p-3.5 text-xs text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div role="status" className="rounded-xl border border-tva-accent/40 bg-tva-panel p-3.5 text-xs text-tva-accent">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleStartUpload} className="tva-glass space-y-4 rounded-2xl p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Upload className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <span>Upload Lecture Video</span>
          </h2>

          <span className="rounded-full border border-tva-accent/40 bg-tva-panel px-3 py-1 text-[11px] font-semibold text-tva-accent">
            IDrive e2 Private Cloud (Singapore) · Up to 320 GB/file · 4× Parallel Upload
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <select
            required
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Lecture title"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject (e.g. Psychology, GTO)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic (e.g. PPDT, WAT, SRT)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <input
            type="text"
            value={dateLabel}
            onChange={(e) => setDateLabel(e.target.value)}
            placeholder="Date label (optional)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <input
            type="datetime-local"
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            title="Optional scheduled publish time"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
        </div>

        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Lecture description (optional)"
          className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-tva-muted"
            />
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="h-4 w-4 accent-tva-accent"
              />
              <span>Publish immediately</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            {uploading && storageMode === 'b2' && (
              <button
                type="button"
                onClick={() => {
                  pauseFlagRef.current = true;
                  abortControllerRef.current?.abort();
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-tva-border px-3 py-2 font-semibold"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            )}
            {paused && (
              <button
                type="button"
                onClick={handleResume}
                className="inline-flex items-center gap-1 rounded-xl border border-tva-accent px-3 py-2 font-semibold text-tva-accent"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume / Retry</span>
              </button>
            )}
            <button
              type="submit"
              disabled={uploading || !file}
              className="rounded-xl bg-tva-accent px-5 py-2 font-semibold text-tva-accent-contrast disabled:opacity-50"
            >
              {uploading ? `Uploading ${progressPct}%` : 'Start Upload'}
            </button>
          </div>
        </div>

        {(uploading || paused || progressPct > 0) && (
          <div className="space-y-1">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-tva-panel">
              <div
                className="h-full bg-tva-accent transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-tva-muted">
              {progressPct}% · {fmtBytes(uploadedBytes)} / {fmtBytes(totalBytes)}
              {uploading && speedBytesPerSec > 0
                ? ` · ${fmtSpeed(speedBytesPerSec)} · ${fmtEta((totalBytes - uploadedBytes) / speedBytesPerSec)}`
                : uploading
                ? ' · starting 4× parallel upload…'
                : ''}
            </p>
          </div>
        )}
      </form>

      {/* Video List */}
      <div className="flex items-center justify-between">
        <h2 className="tva-label flex items-center gap-1.5 text-tva-accent">
          <Film className="h-3.5 w-3.5" />
          All Lectures ({videos.length})
        </h2>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1 text-xs text-tva-accent hover:underline"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Status
        </button>
      </div>

      <div className="space-y-2.5">
        {videos.map((v) => (
          <div
            key={v.id}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-tva-text">{v.title}</p>
                <span className="rounded-full border border-tva-border px-2 py-0.5 text-[10px] uppercase text-tva-accent">
                  {v.batches?.name ?? 'Batch'}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    v.upload_status === 'ready'
                      ? 'bg-emerald-950/60 text-emerald-300'
                      : v.upload_status === 'failed'
                      ? 'bg-red-950/60 text-red-300'
                      : 'bg-amber-950/60 text-amber-300'
                  }`}
                >
                  {v.upload_status}
                </span>
              </div>
              <p className="text-[11px] text-tva-muted">
                {v.storage_provider === 'backblaze_bunny'
                  ? 'Private Cloud (IDrive e2 / S3)'
                  : v.storage_provider}{' '}
                · {fmtBytes(v.file_size_bytes)}
                {v.available_qualities?.length ? ` · ${v.available_qualities.join('/')}` : ''}
                {!v.is_published ? ' · Hidden' : ''}
              </p>
              {v.processing_error && (
                <p className="text-[11px] text-red-300">Error: {v.processing_error}</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {v.upload_status === 'ready' && (
                <button
                  type="button"
                  disabled={previewLoadingId === v.id}
                  onClick={() => handlePreview(v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-tva-accent/50 px-2.5 py-1.5 text-tva-accent hover:bg-tva-panel disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{previewLoadingId === v.id ? 'Loading…' : 'Preview'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing(v)}
                className="rounded-lg border border-tva-border p-1.5 hover:border-tva-accent"
                aria-label="Edit video"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(v)}
                className="rounded-lg border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
                aria-label="Delete video"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Owner Preview Modal (Unrestricted) */}
      {previewVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="tva-glass w-full max-w-3xl space-y-3 rounded-2xl p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-tva-text">
                Preview: {previewVideo.title}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="rounded-lg border border-tva-border px-3 py-1 hover:border-tva-accent"
              >
                Close
              </button>
            </div>
            <video
              src={previewVideo.url}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="aspect-video w-full rounded-xl bg-black"
            />
            <p className="text-[11px] text-tva-muted">
              Owner preview has no watermark or download restrictions.
            </p>
          </div>
        </div>
      )}

      {/* Edit Video Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSaveEdit} className="tva-glass w-full max-w-md space-y-3 rounded-2xl p-6 text-xs">
            <h2 className="font-display text-lg font-bold">Edit Lecture</h2>
            <input
              type="text"
              required
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
            <input
              type="text"
              value={editing.subject ?? ''}
              onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
              placeholder="Subject"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
            <input
              type="text"
              value={editing.topic ?? ''}
              onChange={(e) => setEditing({ ...editing, topic: e.target.value })}
              placeholder="Topic"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
            <textarea
              rows={3}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Description"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={editing.is_published}
                onChange={(e) => setEditing({ ...editing, is_published: e.target.checked })}
                className="h-4 w-4 accent-tva-accent"
              />
              <span>Published</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-tva-border px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-tva-accent px-4 py-2 font-semibold text-tva-accent-contrast"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
