import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../auth/CandidateContext';
import { WatermarkOverlay } from './WatermarkOverlay';

/**
 * NOTE: Client-side protections (disabling context menu, copy, print/screenshot
 * shortcuts, DevTools shortcuts, getDisplayMedia blocking, auto-pause on blur,
 * moving watermarks, and automatic account timeout on capture attempts) are
 * the strongest deterrents possible inside a standard web browser.
 * OS-level screen recording or external cameras cannot be fully blocked without
 * hardware DRM (Widevine/FairPlay) or a native mobile app (FLAG_SECURE).
 */
interface ProtectedContentGuardProps {
  children: React.ReactNode;
  showWatermark?: boolean;
}

export const ProtectedContentGuard: React.FC<ProtectedContentGuardProps> = ({
  children,
  showWatermark = true,
}) => {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { clearCandidateState } = useCandidate();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [obscured, setObscured] = useState(false);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const lastAlertRef = useRef<Record<string, number>>({});

  const pauseEmbeddedMedia = useCallback(() => {
    const videos = surfaceRef.current?.querySelectorAll('video');
    videos?.forEach((v) => {
      try {
        if (!v.paused) v.pause();
      } catch {
        // ignore
      }
    });
  }, []);

  const reportAlert = useCallback(
    (alertType: string) => {
      const now = Date.now();
      const last = lastAlertRef.current[alertType] ?? 0;
      if (now - last < 4_000) return;
      lastAlertRef.current[alertType] = now;

      callEdgeFunction<{ timedOut?: boolean; reason?: string }>(
        'report-security-alert',
        {
          alertType,
          pagePath: window.location.pathname,
        },
        { requireAuth: true }
      )
        .then(async (res) => {
          if (res.data?.timedOut) {
            pauseEmbeddedMedia();
            setObscured(true);
            setWarningMsg(
              res.data.reason ??
                'Your account has been timed out due to a suspected capture attempt. Waiting for Owner approval.'
            );
            await signOut();
            clearCandidateState();
            navigate('/candidate', { replace: true });
          } else if (alertType === 'context_menu' || alertType === 'copy_attempt') {
            setWarningMsg(
              'Warning: right-click and copy are disabled and logged. Repeating this will time out your account.'
            );
            setTimeout(() => setWarningMsg(null), 5000);
          }
        })
        .catch(() => {});
    },
    [pauseEmbeddedMedia, signOut, clearCandidateState, navigate]
  );

  // Intercept browser screen-capture API (getDisplayMedia) used by web recorders/extensions
  useEffect(() => {
    const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
    if (!mediaDevices || typeof mediaDevices.getDisplayMedia !== 'function') return;
    const original = mediaDevices.getDisplayMedia.bind(mediaDevices);
    mediaDevices.getDisplayMedia = async () => {
      pauseEmbeddedMedia();
      setObscured(true);
      reportAlert('screen_capture_api');
      throw new DOMException('Screen recording is blocked on Trisha Victory Academy.', 'NotAllowedError');
    };
    return () => {
      mediaDevices.getDisplayMedia = original;
    };
  }, [pauseEmbeddedMedia, reportAlert]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        pauseEmbeddedMedia();
        setObscured(true);
      } else {
        setObscured(false);
      }
    };
    const handleBlur = () => {
      pauseEmbeddedMedia();
      setObscured(true);
    };
    const handleFocus = () => {
      if (!document.hidden) setObscured(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'p') {
        e.preventDefault();
        e.stopPropagation();
        pauseEmbeddedMedia();
        setObscured(true);
        reportAlert('print_attempt');
      } else if ((e.ctrlKey || e.metaKey) && key === 's') {
        e.preventDefault();
        e.stopPropagation();
        pauseEmbeddedMedia();
        reportAlert('save_attempt');
      } else if ((e.ctrlKey || e.metaKey) && key === 'c') {
        e.preventDefault();
        e.stopPropagation();
        reportAlert('copy_attempt');
      } else if (
        // Windows Snipping Tool (Win+Shift+S) or macOS screenshot/record (Cmd+Shift+3/4/5)
        (e.metaKey && e.shiftKey && ['s', '3', '4', '5'].includes(key))
      ) {
        e.preventDefault();
        e.stopPropagation();
        pauseEmbeddedMedia();
        setObscured(true);
        reportAlert('screen_recording_shortcut');
      } else if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        ((e.ctrlKey || e.metaKey) && key === 'u')
      ) {
        e.preventDefault();
        e.stopPropagation();
        pauseEmbeddedMedia();
        reportAlert('devtools_attempt');
      } else if (e.key === 'PrintScreen') {
        pauseEmbeddedMedia();
        setObscured(true);
        reportAlert('print_screen');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        pauseEmbeddedMedia();
        setObscured(true);
        reportAlert('print_screen');
      }
    };

    // Fast focus poll catches OS overlays (e.g. Windows Snipping Tool / Game Bar)
    // that grab focus without always firing a keypress event inside the browser.
    const focusPoll = setInterval(() => {
      if (document.hidden || !document.hasFocus()) {
        pauseEmbeddedMedia();
        setObscured(true);
      } else {
        setObscured(false);
      }
    }, 250);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);

    return () => {
      clearInterval(focusPoll);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
    };
  }, [pauseEmbeddedMedia, reportAlert]);

  return (
    <div className="space-y-2.5">
      <style>{`
        @media print {
          .tva-protected-surface {
            display: none !important;
          }
          .tva-print-block-msg {
            display: block !important;
          }
        }
      `}</style>

      <div className="flex items-center gap-2 rounded-xl border border-tva-accent/40 bg-tva-panel px-3.5 py-2 text-xs text-tva-muted">
        <ShieldAlert className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
        <span>
          Protected &amp; watermarked with your details. Screenshot / capture attempts alert the
          Owner and automatically time out your account until approved back.
        </span>
      </div>

      {warningMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/50 bg-red-950/40 px-3.5 py-2 text-xs font-semibold text-red-200"
        >
          {warningMsg}
        </div>
      )}

      <div className="tva-print-block-msg hidden rounded-xl border border-tva-border p-6 text-center text-sm">
        Printing protected academy content is disabled.
      </div>

      <div
        ref={surfaceRef}
        onContextMenu={(e) => {
          e.preventDefault();
          reportAlert('context_menu');
        }}
        onCopy={(e) => {
          e.preventDefault();
          reportAlert('copy_attempt');
        }}
        onDragStart={(e) => e.preventDefault()}
        className="tva-protected-surface relative select-none overflow-hidden rounded-2xl border border-tva-border bg-tva-panel"
        style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
      >
        <div className={obscured ? 'pointer-events-none opacity-0 transition-none' : 'transition-opacity duration-150'}>
          {children}
        </div>

        {showWatermark && <WatermarkOverlay />}

        {obscured && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black p-4 text-center">
            <p className="text-sm font-semibold text-white">
              Protected content hidden while window is inactive. Click back into this window to resume.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
