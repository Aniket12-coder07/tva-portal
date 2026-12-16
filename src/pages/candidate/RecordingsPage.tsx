import React, { useEffect, useMemo, useState } from 'react';
import { Film, Filter, PlaySquare } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { ProtectedContentGuard } from '../../components/protected/ProtectedContentGuard';
import { useCandidate } from '../../auth/CandidateContext';

interface PlaylistVideoItem {
  videoId: string;
  title: string;
  position: number;
  topic: string | null;
  subtopic: string | null;
  dateLabel: string | null;
}

interface BatchVideoRow {
  id: string;
  title: string;
  topic: string | null;
  date_label: string | null;
  video_url: string | null;
  storage_path: string | null;
}

function isDirectVideoFile(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return /\.(mp4|webm|ogg|mov|m4v)$/.test(pathname);
  } catch {
    return false;
  }
}

function normalizeEmbedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    // Google Drive /view -> /preview
    if (parsed.hostname.includes('drive.google.com') && parsed.pathname.includes('/view')) {
      return url.replace('/view', '/preview');
    }
    // Single YouTube watch or youtu.be link -> youtube-nocookie embed
    if (parsed.hostname.includes('youtube.com') && parsed.searchParams.get('v')) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        parsed.searchParams.get('v')!
      )}?rel=0&modestbranding=1`;
    }
    if (parsed.hostname === 'youtu.be' && parsed.pathname.length > 1) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        parsed.pathname.slice(1)
      )}?rel=0&modestbranding=1`;
    }
  } catch {
    // fallback to original URL
  }
  return url;
}

export const RecordingsPage: React.FC = () => {
  const { student } = useCandidate();
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [hasApiTitles, setHasApiTitles] = useState(false);
  const [items, setItems] = useState<PlaylistVideoItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);

  const [directVideos, setDirectVideos] = useState<BatchVideoRow[]>([]);
  const [selectedDirect, setSelectedDirect] = useState<BatchVideoRow | null>(null);
  const [signedDirectUrl, setSignedDirectUrl] = useState<string | null>(null);
  const [signingVideo, setSigningVideo] = useState(false);

  const [topicFilter, setTopicFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadRecordings = async () => {
      setLoading(true);
      setErrorMsg(null);

      const [ytRes, directRes] = await Promise.all([
        callEdgeFunction<{
          playlistId: string | null;
          hasApiTitles: boolean;
          items: PlaylistVideoItem[];
        }>('fetch-playlist-videos', {}, { requireAuth: true }),
        supabase
          ? supabase
              .from('batch_videos')
              .select('id, title, topic, date_label, video_url, storage_path')
              .order('sort_order', { ascending: true })
              .order('created_at', { ascending: true })
          : Promise.resolve({ data: [] }),
      ]);

      const loadedDirect = (directRes.data ?? []) as BatchVideoRow[];
      setDirectVideos(loadedDirect);
      if (loadedDirect.length > 0) {
        setSelectedDirect(loadedDirect[0]);
      }

      if (ytRes.ok && ytRes.data) {
        setPlaylistId(ytRes.data.playlistId);
        setHasApiTitles(ytRes.data.hasApiTitles);
        setItems(ytRes.data.items ?? []);
        if (ytRes.data.items && ytRes.data.items.length > 0) {
          setSelectedVideoId(ytRes.data.items[0].videoId);
        }
      } else if (loadedDirect.length === 0) {
        setErrorMsg(ytRes.error ?? 'Unable to load batch recordings.');
      }

      setLoading(false);
    };

    loadRecordings();
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedDirect) {
      setSignedDirectUrl(null);
      return;
    }
    if (!selectedDirect.storage_path) {
      setSignedDirectUrl(selectedDirect.video_url);
      return;
    }

    setSigningVideo(true);
    setSignedDirectUrl(null);
    callEdgeFunction<{ signedUrl?: string }>(
      'get-signed-video-url',
      { videoId: selectedDirect.id },
      { requireAuth: true }
    ).then((res) => {
      if (!active) return;
      setSignedDirectUrl(res.ok ? res.data?.signedUrl ?? null : null);
      setSigningVideo(false);
    });

    return () => {
      active = false;
    };
  }, [selectedDirect]);

  const topics = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.topic) set.add(i.topic);
    });
    directVideos.forEach((v) => {
      if (v.topic) set.add(v.topic);
    });
    return ['ALL', ...Array.from(set)];
  }, [items, directVideos]);

  const dates = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.dateLabel) set.add(i.dateLabel);
    });
    directVideos.forEach((v) => {
      if (v.date_label) set.add(v.date_label);
    });
    return ['ALL', ...Array.from(set)];
  }, [items, directVideos]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (topicFilter !== 'ALL' && item.topic !== topicFilter) return false;
      if (dateFilter !== 'ALL' && item.dateLabel !== dateFilter) return false;
      return true;
    });
  }, [items, topicFilter, dateFilter]);

  const filteredDirect = useMemo(() => {
    return directVideos.filter((v) => {
      if (topicFilter !== 'ALL' && v.topic !== topicFilter) return false;
      if (dateFilter !== 'ALL' && v.date_label !== dateFilter) return false;
      return true;
    });
  }, [directVideos, topicFilter, dateFilter]);

  const ytEmbedUrl = useMemo(() => {
    if (!playlistId) return null;
    if (selectedVideoId && hasApiTitles) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        selectedVideoId
      )}?list=${encodeURIComponent(playlistId)}&rel=0&modestbranding=1`;
    }
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
      playlistId
    )}&rel=0&modestbranding=1`;
  }, [playlistId, selectedVideoId, hasApiTitles]);

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">
          {student?.batches?.name ?? 'Batch'} · Class Recordings
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Class Recordings
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {loading && <p className="text-sm text-tva-muted">Loading recordings…</p>}

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 p-4 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {!loading && !playlistId && directVideos.length === 0 && !errorMsg && (
        <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
          No recordings or video links are attached to your batch yet.
        </div>
      )}

      {/* Normal / Direct Video Player */}
      {!loading && selectedDirect && (
        <section className="space-y-4">
          <ProtectedContentGuard>
            {signingVideo ? (
              <div className="flex aspect-video w-full items-center justify-center bg-black text-xs text-tva-muted">
                Loading protected video…
              </div>
            ) : !signedDirectUrl ? (
              <div className="flex aspect-video w-full items-center justify-center bg-black text-xs text-red-300">
                Unable to load video stream.
              </div>
            ) : selectedDirect.storage_path || isDirectVideoFile(signedDirectUrl) ? (
              <video
                key={selectedDirect.id}
                src={signedDirectUrl}
                controls
                controlsList="nodownload"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                className="aspect-video w-full bg-black"
              />
            ) : (
              <div className="aspect-video w-full bg-black">
                <iframe
                  key={selectedDirect.id}
                  src={normalizeEmbedUrl(signedDirectUrl)}
                  title={selectedDirect.title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            )}
          </ProtectedContentGuard>

          <section className="tva-glass space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Film className="h-4 w-4 text-tva-accent" aria-hidden="true" />
                <span>Batch Video Recordings</span>
              </h2>
              {(topics.length > 1 || dates.length > 1) && (
                <div className="flex flex-wrap items-center gap-2">
                  <Filter className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                  {topics.length > 1 && (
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
                  )}
                  {dates.length > 1 && (
                    <select
                      aria-label="Filter by date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
                    >
                      {dates.map((d) => (
                        <option key={d} value={d}>
                          {d === 'ALL' ? 'All Dates' : d}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              {filteredDirect.map((vid, idx) => {
                const active = vid.id === selectedDirect.id;
                return (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => setSelectedDirect(vid)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                      active
                        ? 'border-tva-accent bg-tva-panel font-semibold text-tva-accent'
                        : 'border-tva-border bg-tva-panel/50 text-tva-text hover:border-tva-accent/60'
                    }`}
                  >
                    <span>
                      {String(idx + 1).padStart(2, '0')}. {vid.topic ? `[${vid.topic}] ` : ''}
                      {vid.title}
                    </span>
                    {vid.date_label && (
                      <span className="text-[11px] text-tva-muted">{vid.date_label}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </section>
      )}

      {/* YouTube Playlist Player (when configured) */}
      {!loading && ytEmbedUrl && (
        <ProtectedContentGuard>
          <div className="aspect-video w-full bg-black">
            <iframe
              src={ytEmbedUrl}
              title="Batch Class Recordings Playlist"
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </ProtectedContentGuard>
      )}

      {!loading && items.length > 0 && (
        <section className="tva-glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <PlaySquare className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              <span>Playlist Sessions</span>
            </h2>

            {hasApiTitles && (
              <div className="flex flex-wrap items-center gap-2">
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
                <select
                  aria-label="Filter by date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {d === 'ALL' ? 'All Dates' : d}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {filteredItems.map((video, idx) => {
              const active = video.videoId === selectedVideoId;
              return (
                <button
                  key={video.videoId}
                  type="button"
                  onClick={() => setSelectedVideoId(video.videoId)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'border-tva-accent bg-tva-panel font-semibold text-tva-accent'
                      : 'border-tva-border bg-tva-panel/50 text-tva-text hover:border-tva-accent/60'
                  }`}
                >
                  <span>
                    {String(idx + 1).padStart(2, '0')}. {video.title}
                  </span>
                  {video.dateLabel && (
                    <span className="text-[11px] text-tva-muted">{video.dateLabel}</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
