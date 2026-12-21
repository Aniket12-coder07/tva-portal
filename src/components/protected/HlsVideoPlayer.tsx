import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Pause,
  Play,
  Settings2,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface HlsVideoPlayerProps {
  src: string;
  isHls: boolean;
  title: string;
  initialPositionSeconds?: number;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onProgress?: (positionSeconds: number, durationSeconds: number, completed: boolean) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const HlsVideoPlayer: React.FC<HlsVideoPlayerProps> = ({
  src,
  isHls,
  title,
  initialPositionSeconds = 0,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onProgress,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const restoredRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [levels, setLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1); // -1 = Auto
  const [buffering, setBuffering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    restoredRef.current = false;
    setErrorMsg(null);
    setLevels([]);
    setSelectedLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        xhrSetup: (xhr, reqUrl) => {
          // Attach Supabase auth token when fetching AES-128 HLS decryption keys
          if (reqUrl.includes('/api/videos/') && reqUrl.endsWith('/key')) {
            const raw = Object.keys(localStorage).find(
              (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
            );
            if (raw) {
              try {
                const parsed = JSON.parse(localStorage.getItem(raw) || '{}') as {
                  access_token?: string;
                };
                if (parsed.access_token) {
                  xhr.setRequestHeader('Authorization', `Bearer ${parsed.access_token}`);
                }
              } catch {
                // ignore
              }
            }
          }
        },
      });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const mapped = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `Level ${idx + 1}`,
        }));
        setLevels(mapped);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setErrorMsg('Unable to stream adaptive video. Please check your connection and retry.');
        }
      });
    } else {
      // Safari native HLS or direct MP4/WebM
      video.src = src;
      video.load();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [src, isHls]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (!onProgress) return;
    const timer = setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused || !v.duration) return;
      onProgress(
        Math.floor(v.currentTime),
        Math.floor(v.duration),
        v.currentTime / v.duration >= 0.9
      );
    }, 10000);
    return () => clearInterval(timer);
  }, [onProgress]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen().catch(() => {});
    }
  };

  const handleQualityChange = (lvl: number) => {
    setSelectedLevel(lvl);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = lvl;
    }
  };

  return (
    <div ref={containerRef} className="relative flex flex-col bg-black">
      <video
        ref={videoRef}
        playsInline
        preload="metadata"
        disablePictureInPicture
        disableRemotePlayback
        controlsList="nodownload noplaybackrate noremoteplayback"
        onContextMenu={(e) => e.preventDefault()}
        onClick={togglePlay}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onPlaying={() => {
          setBuffering(false);
          setPlaying(true);
        }}
        onError={() => {
          setBuffering(false);
          const err = videoRef.current?.error;
          const codeMap: Record<number, string> = {
            1: 'Video loading was aborted.',
            2: 'Network error while streaming video. Please check your connection and retry.',
            3: 'Browser could not decode this video format. Convert to H.264 MP4 and re-upload.',
            4: 'Video stream format not supported or link expired. Refresh the page and retry.',
          };
          setErrorMsg(codeMap[err?.code ?? 0] ?? 'Unable to play this video. Please refresh and retry.');
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          const v = videoRef.current;
          if (v && v.duration && onProgress) {
            onProgress(
              Math.floor(v.currentTime),
              Math.floor(v.duration),
              v.currentTime / v.duration >= 0.9
            );
          }
        }}
        onEnded={() => {
          const v = videoRef.current;
          if (v && v.duration && onProgress) {
            onProgress(Math.floor(v.duration), Math.floor(v.duration), true);
          }
          if (hasNext && onNext) onNext();
        }}
        onLoadedMetadata={() => {
          const v = videoRef.current;
          if (!v) return;
          setDuration(v.duration || 0);
          if (!restoredRef.current && initialPositionSeconds > 5 && initialPositionSeconds < (v.duration || 0) - 5) {
            v.currentTime = initialPositionSeconds;
            restoredRef.current = true;
          }
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (v) setCurrentTime(v.currentTime);
        }}
        className="aspect-video w-full cursor-pointer bg-black"
        aria-label={title}
      />

      {buffering && !errorMsg && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center">
          <span className="rounded-full bg-black/70 px-3 py-1 text-[11px] text-white/90">
            Buffering…
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-950/90 px-4 py-2 text-center text-xs text-red-200">{errorMsg}</div>
      )}

      {/* Custom Player Control Bar */}
      <div className="relative z-40 space-y-2 bg-black/90 px-3 py-2.5 text-white">
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={1}
          value={currentTime}
          aria-label="Seek video"
          onChange={(e) => {
            const val = Number(e.target.value);
            if (videoRef.current) videoRef.current.currentTime = val;
            setCurrentTime(val);
          }}
          className="h-1.5 w-full cursor-pointer accent-[#c9a15b]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {onPrev && (
              <button
                type="button"
                disabled={!hasPrev}
                onClick={onPrev}
                aria-label="Previous lecture"
                className="rounded-lg p-1.5 hover:bg-white/10 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            {onNext && (
              <button
                type="button"
                disabled={!hasNext}
                onClick={onNext}
                aria-label="Next lecture"
                className="rounded-lg p-1.5 hover:bg-white/10 disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="rounded-lg p-1.5 hover:bg-white/10"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <span className="font-mono text-[11px] text-white/80">
              {fmtTime(currentTime)} / {fmtTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="rounded-lg border border-white/20 bg-black px-2 py-1 text-[11px] text-white"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>

            {levels.length > 0 && (
              <label className="inline-flex items-center gap-1">
                <Settings2 className="h-3.5 w-3.5 text-white/70" aria-hidden="true" />
                <select
                  aria-label="Video quality"
                  value={selectedLevel}
                  onChange={(e) => handleQualityChange(Number(e.target.value))}
                  className="rounded-lg border border-white/20 bg-black px-2 py-1 text-[11px] text-white"
                >
                  <option value={-1}>Auto</option>
                  {levels.map((l) => (
                    <option key={l.index} value={l.index}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Toggle fullscreen"
              className="rounded-lg p-1.5 hover:bg-white/10"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
