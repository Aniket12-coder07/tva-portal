import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { WatermarkOverlay } from './WatermarkOverlay';

/**
 * NOTE: Client-side protections (disabling context menu, copy, print shortcuts,
 * DevTools shortcuts, focus blur, and watermarks) are deterrents only.
 * Operating-system screenshots or external cameras cannot be blocked from a web browser.
 */
interface ProtectedContentGuardProps {
  children: React.ReactNode;
  showWatermark?: boolean;
}

export const ProtectedContentGuard: React.FC<ProtectedContentGuardProps> = ({
  children,
  showWatermark = true,
}) => {
  const [obscured, setObscured] = useState(false);
  const lastAlertRef = useRef<Record<string, number>>({});

  const reportAlert = useCallback((alertType: string) => {
    const now = Date.now();
    const last = lastAlertRef.current[alertType] ?? 0;
    if (now - last < 15_000) return;
    lastAlertRef.current[alertType] = now;

    callEdgeFunction(
      'report-security-alert',
      {
        alertType,
        pagePath: window.location.pathname,
      },
      { requireAuth: true }
    ).catch(() => {});
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      setObscured(document.hidden);
    };
    const handleBlur = () => setObscured(true);
    const handleFocus = () => {
      if (!document.hidden) setObscured(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'p') {
        e.preventDefault();
        e.stopPropagation();
        reportAlert('print_attempt');
      } else if ((e.ctrlKey || e.metaKey) && key === 's') {
        e.preventDefault();
        e.stopPropagation();
        reportAlert('save_attempt');
      } else if ((e.ctrlKey || e.metaKey) && key === 'c') {
        e.preventDefault();
        e.stopPropagation();
        reportAlert('copy_attempt');
      } else if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        ((e.ctrlKey || e.metaKey) && key === 'u')
      ) {
        e.preventDefault();
        e.stopPropagation();
        reportAlert('devtools_attempt');
      } else if (e.key === 'PrintScreen') {
        setObscured(true);
        reportAlert('print_screen');
        setTimeout(() => setObscured(false), 1800);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        setObscured(true);
        reportAlert('print_screen');
        setTimeout(() => setObscured(false), 1800);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
    };
  }, [reportAlert]);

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
          Content is protected and watermarked with your details. Sharing or capturing it may lead
          to a ban.
        </span>
      </div>

      <div className="tva-print-block-msg hidden rounded-xl border border-tva-border p-6 text-center text-sm">
        Printing protected academy content is disabled.
      </div>

      <div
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
        <div className={obscured ? 'pointer-events-none blur-xl transition-all' : 'transition-all'}>
          {children}
        </div>

        {showWatermark && <WatermarkOverlay />}

        {obscured && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-tva-bg/85 p-4 text-center">
            <p className="text-sm font-semibold text-tva-text">
              Content hidden while tab is inactive. Click back into this window to continue.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
