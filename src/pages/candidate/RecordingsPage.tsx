import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Film, Filter, PlaySquare, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { ProtectedContentGuard } from '../../components/protected/ProtectedContentGuard';
import { HlsVideoPlayer } from '../../components/protected/HlsVideoPlayer';
import { useCandidate } from '../../auth/CandidateContext';

interface BatchVideoRow {
  id: string;
  title: string;
  description: string | null;
  subject: string | null;
  topic: string | null;
  date_label: string | null;
  video_url: string | null;
  storage_path: string | null;
  b2_object_key: string | null;
  hls_manifest_key: string | null;
  storage_provider: string;
  duration_seconds: number;
  available_qualities: string[];
}

interface ProgressMapValue {
  last_position_seconds: number;
  completed: boolean;
}

export const RecordingsPage: React.FC = () => {
  const { student } = useCandidate();
  const [searchParams] = useSearchParams();
  const requestedVideoId = searchParams.get('video');

  const [videos, setVideos] = useState<BatchVideoRow[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ProgressMapValue>>({});
  const [selected, setSelected] = useState<BatchVideoRow | null>(null);
  const [streamInfo, setStreamInfo] = useState<{ url: string; isHls: boolean } | null>(null);
  const [signing, setSigning] = useState(false);

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!supabase || !student) return;
      setLoading(true);
      setErrorMsg(null);

      const [vRes, pRes] = await Promise.all([
        supabase
          .from('batch_videos')
          .select(
            'id, title, description, subject, topic, date_label, video_url, storage_path, b2_object_key, hls_manifest_key, storage_provider, duration_seconds, available_qualities'
          )
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('video_progress')
          .select('video_id, last_position_seconds, completed')
          .eq('student_id', student.user_id),
      ]);

      if (vRes.error) {
        setErrorMsg(vRes.error.message);
        setLoading(false);
        return;
      }

      const list = (vRes.data ?? []) as BatchVideoRow[];
      setVideos(list);

      const map: Record<string, ProgressMapValue> = {};
      ((pRes.data ?? []) as Array<{ video_id: string; last_position_seconds: number; completed: boolean }>).forEach(
        (p) => {
          map[p.video_id] = {
            last_position_seconds: p.last_position_seconds,
            completed: p.completed,
          };
        }
      );
      setProgressMap(map);

      if (list.length > 0) {
        const found = requestedVideoId ? list.find((x) => x.id === requestedVideoId) : undefined;
        setSelected(found ?? list[0]);
      }

      setLoading(false);
    };
    load();
  }, [student, requestedVideoId]);

  useEffect(() => {
    let active = true;
    if (!selected) {
      setStreamInfo(null);
      return;
    }

    setSigning(true);
    setErrorMsg(null);
    setStreamInfo(null);
    callEdgeFunction<{ signedUrl?: string; isHls?: boolean }>(
      'get-signed-video-url',
      { videoId: selected.id },
      { requireAuth: true }
    ).then((res) => {
      if (!active) return;
      if (res.ok && res.data?.signedUrl) {
        setStreamInfo({ url: res.data.signedUrl, isHls: Boolean(res.data.isHls) });
      } else {
        setErrorMsg(res.error ?? 'Unable to load video stream.');
      }
      setSigning(false);
    });

    return () => {
      active = false;
    };
  }, [selected]);

  const subjects = useMemo(() => {
    const s = new Set<string>();
    videos.forEach((v) => v.subject && s.add(v.subject));
    return ['ALL', ...Array.from(s)];
  }, [videos]);

  const topics = useMemo(() => {
    const s = new Set<string>();
    videos.forEach((v) => v.topic && s.add(v.topic));
    return ['ALL', ...Array.from(s)];
  }, [videos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => {
      if (subjectFilter !== 'ALL' && v.subject !== subjectFilter) return false;
      if (topicFilter !== 'ALL' && v.topic !== topicFilter) return false;
      if (
        q &&
        !v.title.toLowerCase().includes(q) &&
        !(v.description ?? '').toLowerCase().includes(q) &&
        !(v.topic ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [videos, search, subjectFilter, topicFilter]);

  const selectedIndex = selected ? filtered.findIndex((v) => v.id === selected.id) : -1;

  const handleSaveProgress = useCallback(
    async (pos: number, dur: number, completed: boolean) => {
      if (!supabase || !student || !selected) return;
      setProgressMap((prev) => ({
        ...prev,
        [selected.id]: {
          last_position_seconds: pos,
          completed: completed || Boolean(prev[selected.id]?.completed),
        },
      }));
      await supabase.from('video_progress').upsert({
        student_id: student.user_id,
        video_id: selected.id,
        last_position_seconds: pos,
        duration_seconds: dur,
        completed: completed || Boolean(progressMap[selected.id]?.completed),
        updated_at: new Date().toISOString(),
      });
    },
    [student, selected, progressMap]
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">
          {student?.batches?.name ?? 'Batch'} · Protected HLS Streaming
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Class Recordings
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {loading && <p className="text-sm text-tva-muted">Loading lectures…</p>}

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 p-4 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {!loading && videos.length === 0 && !errorMsg && (
        <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
          No lectures have been published for your batch yet.
        </div>
      )}

      {!loading && selected && (
        <section className="space-y-4">
          <ProtectedContentGuard>
            {signing ? (
              <div className="flex aspect-video w-full items-center justify-center bg-black text-xs text-tva-muted">
                Preparing secure stream…
              </div>
            ) : !streamInfo ? (
              <div className="flex aspect-video w-full items-center justify-center bg-black text-xs text-red-300">
                Video stream unavailable.
              </div>
            ) : (
              <HlsVideoPlayer
                src={streamInfo.url}
                isHls={streamInfo.isHls}
                title={selected.title}
                initialPositionSeconds={progressMap[selected.id]?.last_position_seconds ?? 0}
                hasPrev={selectedIndex > 0}
                hasNext={selectedIndex >= 0 && selectedIndex < filtered.length - 1}
                onPrev={() => selectedIndex > 0 && setSelected(filtered[selectedIndex - 1])}
                onNext={() =>
                  selectedIndex >= 0 &&
                  selectedIndex < filtered.length - 1 &&
                  setSelected(filtered[selectedIndex + 1])
                }
                onProgress={handleSaveProgress}
              />
            )}
          </ProtectedContentGuard>

          <div className="tva-glass rounded-2xl p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-tva-text">{selected.title}</h2>
              {selected.available_qualities?.length > 0 && (
                <span className="tva-label rounded-full border border-tva-accent/40 px-2.5 py-0.5 text-tva-accent">
                  {selected.available_qualities.join(' / ')}
                </span>
              )}
            </div>
            {(selected.subject || selected.topic || selected.date_label) && (
              <p className="mt-1 text-tva-muted">
                {[selected.subject, selected.topic, selected.date_label].filter(Boolean).join(' · ')}
              </p>
            )}
            {selected.description && (
              <p className="mt-2 leading-relaxed text-tva-text/90">{selected.description}</p>
            )}
          </div>
        </section>
      )}

      {!loading && videos.length > 0 && (
        <section className="tva-glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <Film className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              <span>Lectures ({filtered.length})</span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tva-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search lectures…"
                  className="rounded-xl border border-tva-border bg-tva-panel py-1.5 pl-8 pr-3 text-xs text-tva-text"
                />
              </div>
              {subjects.length > 1 && (
                <select
                  aria-label="Filter by subject"
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s === 'ALL' ? 'All Subjects' : s}
                    </option>
                  ))}
                </select>
              )}
              {topics.length > 1 && (
                <label className="inline-flex items-center gap-1">
                  <Filter className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                  <select
                    aria-label="Filter by topic"
                    value={topicFilter}
                    onChange={(e) => setTopicFilter(e.target.value)}
                    className="rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
                  >
                    {topics.map((t) => (
                      <option key={t} value={t}>
                        {t === 'ALL' ? 'All Topics' : t}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {filtered.map((vid, idx) => {
              const active = selected?.id === vid.id;
              const done = Boolean(progressMap[vid.id]?.completed);
              return (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => setSelected(vid)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'border-tva-accent bg-tva-panel font-semibold text-tva-accent'
                      : 'border-tva-border bg-tva-panel/50 text-tva-text hover:border-tva-accent/60'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="Completed" />
                    ) : (
                      <PlaySquare className="h-3.5 w-3.5 shrink-0 text-tva-accent" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {String(idx + 1).padStart(2, '0')}. {vid.subject ? `[${vid.subject}] ` : ''}
                      {vid.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-tva-muted">
                    {vid.date_label ?? (vid.topic || '')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
