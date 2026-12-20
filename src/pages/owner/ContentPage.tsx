import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Download, FileText, Megaphone, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

const MATERIAL_TOPICS = [
  'OIR',
  'PPDT',
  'TAT/WAT/SRT/SDT',
  'GTO',
  'Interview',
  'Current Affairs',
] as const;

const ALLOWED_MATERIAL_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'image/webp',
];

const MATERIAL_ACCEPT =
  '.pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/jpeg,image/png,image/webp';

interface MaterialRow {
  id: string;
  title: string;
  topic: string;
  subject: string | null;
  batch_id: string | null;
  description: string | null;
  storage_path: string;
  mime_type: string;
  allow_download: boolean;
  is_published: boolean;
  publish_at: string | null;
  file_size_bytes: number;
  created_at: string;
}

interface AnnouncementRow {
  id: string;
  batch_id: string | null;
  title: string;
  body: string;
  created_at: string;
}

interface ScheduleRow {
  id: string;
  batch_id: string;
  title: string;
  starts_at: string;
  meet_url: string;
}

interface BatchOption {
  id: string;
  name: string;
}

function inferMimeType(file: File): string {
  if (file.type && ALLOWED_MATERIAL_MIMES.includes(file.type)) {
    return file.type;
  }
  const ext = file.name.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'doc':
      return 'application/msword';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'ppt':
      return 'application/vnd.ms-powerpoint';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default:
      return file.type || 'application/octet-stream';
  }
}

export const ContentPage: React.FC = () => {
  const { user, staff } = useAuth();
  const isOwner = staff?.role === 'owner';
  const isMentor = staff?.role === 'mentor';

  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Material form
  const [matTitle, setMatTitle] = useState('');
  const [matTopic, setMatTopic] = useState<string>('OIR');
  const [matSubject, setMatSubject] = useState('');
  const [matBatchId, setMatBatchId] = useState<string>('ALL');
  const [matDesc, setMatDesc] = useState('');
  const [matAllowDownload, setMatAllowDownload] = useState(false);
  const [matPublishAt, setMatPublishAt] = useState('');
  const [matFile, setMatFile] = useState<File | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);

  // Announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annBatchId, setAnnBatchId] = useState<string>('ALL');

  // Schedule form (Owner only)
  const [schedBatchId, setSchedBatchId] = useState<string>('');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedStartsAt, setSchedStartsAt] = useState('');
  const [schedMeetUrl, setSchedMeetUrl] = useState('');

  const loadAll = useCallback(async () => {
    if (!supabase) return;
    const [matRes, annRes] = await Promise.all([
      supabase.from('materials').select('*').order('created_at', { ascending: false }),
      supabase.from('announcements').select('*').order('created_at', { ascending: false }),
    ]);

    setMaterials((matRes.data ?? []) as MaterialRow[]);
    setAnnouncements((annRes.data ?? []) as AnnouncementRow[]);

    if (isOwner || isMentor) {
      const batchRes = await supabase.from('batches').select('id, name').order('name');
      const batchList = (batchRes.data ?? []) as BatchOption[];
      setBatches(batchList);
      if (isOwner && batchList.length > 0 && !schedBatchId) {
        setSchedBatchId(batchList[0].id);
      }
    }

    if (isOwner) {
      const schedRes = await supabase.from('schedule').select('*').order('starts_at', { ascending: true });
      setSchedules((schedRes.data ?? []) as ScheduleRow[]);
    }
  }, [isOwner, isMentor, schedBatchId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const batchNameById = new Map(batches.map((b) => [b.id, b.name]));

  const logAudit = async (action: string, targetType: string, targetId: string, details: Record<string, unknown>) => {
    if (!supabase || !user || !staff) return;
    await supabase.from('audit_log').insert({
      actor_id: user.id,
      actor_role: staff.role,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
    });
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !matFile) return;
    setErrorMsg(null);

    const mimeType = inferMimeType(matFile);
    if (!ALLOWED_MATERIAL_MIMES.includes(mimeType)) {
      setErrorMsg('Only PDF, Word (.doc/.docx), PPT (.ppt/.pptx), or Image (.jpg/.png/.webp) files are allowed.');
      return;
    }
    if (matFile.size > 50 * 1024 * 1024) {
      setErrorMsg('Study material file must be 50 MB or smaller.');
      return;
    }

    setUploadingMat(true);
    const ext = (matFile.name.split('.').pop() ?? 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    const storagePath = `library/${crypto.randomUUID()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('materials')
      .upload(storagePath, matFile, { contentType: mimeType });

    if (uploadErr) {
      setErrorMsg(uploadErr.message);
      setUploadingMat(false);
      return;
    }

    const targetBatch = isOwner && matBatchId !== 'ALL' ? matBatchId : null;
    const publishAtIso = matPublishAt ? new Date(matPublishAt).toISOString() : null;

    const { data: inserted, error: dbErr } = await supabase
      .from('materials')
      .insert({
        title: matTitle.trim(),
        topic: matTopic,
        subject: matSubject.trim() || null,
        batch_id: targetBatch,
        description: matDesc.trim() || null,
        storage_path: storagePath,
        mime_type: mimeType,
        allow_download: matAllowDownload,
        is_published: true,
        publish_at: publishAtIso,
        file_size_bytes: matFile.size,
        uploaded_by: user.id,
      })
      .select()
      .single();

    if (dbErr) {
      await supabase.storage.from('materials').remove([storagePath]);
      setErrorMsg(dbErr.message);
      setUploadingMat(false);
      return;
    }

    await supabase.from('notifications').insert({
      title: `New Study Material: ${inserted.title}`,
      body: matDesc.trim() || `Uploaded under ${matTopic}${matSubject.trim() ? ` · ${matSubject.trim()}` : ''}.`,
      category: 'material',
      batch_id: targetBatch,
      link_path: '/candidate/materials',
      created_by: user.id,
    });

    await logAudit('material_uploaded', 'material', inserted.id, {
      title: inserted.title,
      mime_type: mimeType,
      batch_id: targetBatch,
      allow_download: matAllowDownload,
    });
    setMatTitle('');
    setMatSubject('');
    setMatDesc('');
    setMatBatchId('ALL');
    setMatAllowDownload(false);
    setMatPublishAt('');
    setMatFile(null);
    setUploadingMat(false);
    await loadAll();
  };

  const handleToggleDownload = async (mat: MaterialRow) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('materials')
      .update({ allow_download: !mat.allow_download })
      .eq('id', mat.id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    await loadAll();
  };

  const handleDeleteMaterial = async (mat: MaterialRow) => {
    if (!supabase) return;
    await supabase.storage.from('materials').remove([mat.storage_path]);
    await supabase.from('materials').delete().eq('id', mat.id);
    await logAudit('material_deleted', 'material', mat.id, { title: mat.title });
    await loadAll();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setErrorMsg(null);

    const targetBatch = isOwner && annBatchId !== 'ALL' ? annBatchId : null;
    const { data, error } = await supabase
      .from('announcements')
      .insert({
        batch_id: targetBatch,
        title: annTitle.trim(),
        body: annBody.trim(),
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await supabase.from('notifications').insert({
      title: data.title,
      body: data.body,
      category: 'announcement',
      batch_id: targetBatch,
      link_path: '/candidate/dashboard',
      created_by: user.id,
    });

    await logAudit('announcement_posted', 'announcement', data.id, { title: data.title, batch_id: targetBatch });
    setAnnTitle('');
    setAnnBody('');
    await loadAll();
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!supabase) return;
    await supabase.from('announcements').delete().eq('id', id);
    await logAudit('announcement_deleted', 'announcement', id, {});
    await loadAll();
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !isOwner || !schedBatchId) return;
    setErrorMsg(null);

    const { data, error } = await supabase
      .from('schedule')
      .insert({
        batch_id: schedBatchId,
        title: schedTitle.trim(),
        starts_at: new Date(schedStartsAt).toISOString(),
        meet_url: schedMeetUrl.trim(),
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await logAudit('schedule_created', 'schedule', data.id, { title: data.title });
    setSchedTitle('');
    setSchedStartsAt('');
    setSchedMeetUrl('');
    await loadAll();
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!supabase || !isOwner) return;
    await supabase.from('schedule').delete().eq('id', id);
    await logAudit('schedule_deleted', 'schedule', id, {});
    await loadAll();
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="tva-label text-tva-accent">
          {isOwner ? 'Owner Content & Schedule' : isMentor ? 'Mentor Workspace' : 'Uploader Workspace'}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Study Material &amp; Announcements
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

      {/* Study Material Upload */}
      <section className="tva-glass space-y-4 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <FileText className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Upload Study Material (PDF, Word, PPT, Image)</span>
        </h2>

        <form onSubmit={handleUploadMaterial} className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            required
            value={matTitle}
            onChange={(e) => setMatTitle(e.target.value)}
            placeholder="Document title"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <select
            value={matTopic}
            onChange={(e) => setMatTopic(e.target.value)}
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          >
            {MATERIAL_TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={matSubject}
            onChange={(e) => setMatSubject(e.target.value)}
            placeholder="Subject / sub-topic (optional, e.g. Psychology)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          {isOwner ? (
            <select
              value={matBatchId}
              onChange={(e) => setMatBatchId(e.target.value)}
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            >
              <option value="ALL">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center rounded-xl border border-tva-border/60 bg-tva-panel/50 px-3 py-2 text-[11px] text-tva-muted">
              Visibility: All Batches
            </div>
          )}
          <input
            type="text"
            value={matDesc}
            onChange={(e) => setMatDesc(e.target.value)}
            placeholder="Short description (optional)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text sm:col-span-2"
          />
          <div>
            <label className="tva-label mb-1 block text-tva-muted">
              Schedule Visibility (optional)
            </label>
            <input
              type="datetime-local"
              value={matPublishAt}
              onChange={(e) => setMatPublishAt(e.target.value)}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tva-text">
              <input
                type="checkbox"
                checked={matAllowDownload}
                onChange={(e) => setMatAllowDownload(e.target.checked)}
                className="h-4 w-4 accent-tva-accent"
              />
              <span>Allow students to download this file</span>
            </label>
          </div>
          <input
            type="file"
            required
            accept={MATERIAL_ACCEPT}
            onChange={(e) => setMatFile(e.target.files?.[0] ?? null)}
            className="text-xs text-tva-muted"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploadingMat}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadingMat ? 'Uploading…' : 'Upload Material'}</span>
            </button>
          </div>
        </form>

        <div className="space-y-2 pt-2">
          {materials.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tva-border bg-tva-panel/60 px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-tva-text">
                  [{m.topic}] {m.title}
                </p>
                <p className="text-[11px] text-tva-muted">
                  {(m.file_size_bytes / 1024).toFixed(1)} KB
                  {m.subject ? ` · ${m.subject}` : ''}
                  {m.batch_id ? ` · ${batchNameById.get(m.batch_id) ?? 'Batch'}` : ' · All Batches'}
                  {m.publish_at && new Date(m.publish_at) > new Date()
                    ? ` · Scheduled: ${new Date(m.publish_at).toLocaleString()}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleDownload(m)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
                    m.allow_download
                      ? 'border-emerald-400/50 text-emerald-300'
                      : 'border-tva-border text-tva-muted'
                  }`}
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>{m.allow_download ? 'Download On' : 'View Only'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMaterial(m)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 px-2.5 py-1 text-red-300 hover:bg-red-950/40"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Announcements */}
      <section className="tva-glass space-y-4 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Megaphone className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Announcements</span>
        </h2>

        <form onSubmit={handleCreateAnnouncement} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />
            {isOwner && (
              <select
                value={annBatchId}
                onChange={(e) => setAnnBatchId(e.target.value)}
                className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              >
                <option value="ALL">All Batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <textarea
            required
            rows={2}
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            placeholder="Announcement message…"
            className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Post Announcement</span>
          </button>
        </form>

        <div className="space-y-2">
          {announcements.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between rounded-xl border border-tva-border bg-tva-panel/60 px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-semibold text-tva-text">{a.title}</p>
                <p className="text-[11px] text-tva-muted">{a.body}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteAnnouncement(a.id)}
                className="rounded-lg border border-red-400/40 px-2.5 py-1 text-red-300 hover:bg-red-950/40"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Class Schedule (Owner Only) */}
      {isOwner && (
        <section className="tva-glass space-y-4 rounded-2xl p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <CalendarClock className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <span>Class Schedule &amp; Google Meet (Owner Only)</span>
          </h2>

          <form onSubmit={handleCreateSchedule} className="grid gap-3 sm:grid-cols-2">
            <select
              required
              value={schedBatchId}
              onChange={(e) => setSchedBatchId(e.target.value)}
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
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
              value={schedTitle}
              onChange={(e) => setSchedTitle(e.target.value)}
              placeholder="Class title"
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />
            <input
              type="datetime-local"
              required
              value={schedStartsAt}
              onChange={(e) => setSchedStartsAt(e.target.value)}
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />
            <input
              type="url"
              required
              value={schedMeetUrl}
              onChange={(e) => setSchedMeetUrl(e.target.value)}
              placeholder="https://meet.google.com/..."
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Scheduled Class</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {schedules.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl border border-tva-border bg-tva-panel/60 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-tva-text">{s.title}</p>
                  <p className="text-[11px] text-tva-muted">
                    {new Date(s.starts_at).toLocaleString()} · {s.meet_url}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSchedule(s.id)}
                  className="rounded-lg border border-red-400/40 px-2.5 py-1 text-red-300 hover:bg-red-950/40"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
