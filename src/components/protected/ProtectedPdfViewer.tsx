import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { ProtectedContentGuard } from './ProtectedContentGuard';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface ProtectedPdfViewerProps {
  kind: 'material' | 'worksheet' | 'feedback';
  id: string;
  title?: string;
}

export const ProtectedPdfViewer: React.FC<ProtectedPdfViewerProps> = ({ kind, id, title }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadPdf = async () => {
      setLoading(true);
      setErrorMsg(null);
      setPageCount(0);

      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }

      const res = await callEdgeFunction<{ signedUrl?: string }>(
        'get-signed-material-url',
        { kind, id },
        { requireAuth: true }
      );

      if (cancelled) return;

      if (!res.ok || !res.data?.signedUrl) {
        setErrorMsg(res.error ?? 'Unable to load document.');
        setLoading(false);
        return;
      }

      try {
        const loadingTask = pdfjsLib.getDocument({
          url: res.data.signedUrl,
          withCredentials: false,
        });
        const pdf = await loadingTask.promise;
        if (cancelled) return;

        setPageCount(pdf.numPages);

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          if (cancelled || !containerRef.current) return;

          const scale = window.innerWidth < 640 ? 1.1 : 1.45;
          const viewport = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = 'mx-auto mb-4 max-w-full rounded-lg bg-white shadow';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          }

          if (!cancelled && containerRef.current) {
            containerRef.current.appendChild(canvas);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to render PDF.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
    };
  }, [kind, id]);

  return (
    <ProtectedContentGuard>
      <div className="p-4">
        {title && (
          <div className="mb-3 flex items-center justify-between border-b border-tva-border pb-2">
            <h3 className="font-display text-base font-bold text-tva-text">{title}</h3>
            {pageCount > 0 && (
              <span className="tva-label text-tva-muted">{pageCount} Pages</span>
            )}
          </div>
        )}

        {loading && (
          <p className="py-8 text-center text-xs text-tva-muted">
            Loading protected document…
          </p>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-400/40 bg-red-950/30 p-4 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div ref={containerRef} className="max-h-[75vh] overflow-y-auto pr-1" />
      </div>
    </ProtectedContentGuard>
  );
};
