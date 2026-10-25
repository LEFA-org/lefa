import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import './build.css';

/**
 * In-page PDF instructions viewer (BLD-05). The file is fetched as bytes and rendered by pdf.js
 * into a canvas — the origin never renders the PDF itself (it is served as an attachment).
 * Pages fit the container width; a page that fails to render reports an error with a download link.
 */
export function PdfViewer({ url, title, downloadable = true, page: controlledPage, onPageChange }: {
  url: string; title: string; downloadable?: boolean;
  /** Controlled mode (Build Mode): the parent owns the page and its own navigation; the bar is hidden. */
  page?: number; onPageChange?: (page: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ownPage, setOwnPage] = useState(1);
  const controlled = controlledPage !== undefined;
  const page = controlled ? controlledPage : ownPage;
  const setPage = (fn: (n: number) => number) => (controlled ? onPageChange?.(fn(page)) : setOwnPage(fn));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'page-error'>('loading');
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) throw new Error(String(res.status));
        const data = new Uint8Array(await res.arrayBuffer());
        const loading = pdfjs.getDocument({ data });
        task = loading;
        const loaded = await loading.promise;
        if (cancelled) return;
        setDoc(loaded);
        setOwnPage(1);
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => { cancelled = true; void task?.destroy(); };
  }, [url]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const render = useCallback(async () => {
    if (!doc || !canvas.current || width <= 0) return;
    try {
      const p = await doc.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const cssScale = Math.min(width / base.width, 2.5);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = p.getViewport({ scale: cssScale * dpr });
      const c = canvas.current;
      c.width = Math.floor(viewport.width);
      c.height = Math.floor(viewport.height);
      c.style.width = `${Math.floor(viewport.width / dpr)}px`;
      await p.render({ canvas: c, viewport }).promise;
      setStatus('ready');
    } catch {
      setStatus('page-error');
    }
  }, [doc, page, width]);

  useEffect(() => { void render(); }, [render]);

  const total = doc?.numPages ?? 0;
  return (
    <div className="bld-pdf">
      {!controlled && <div className="bld-pdf__bar">
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
          <button type="button" className="lefa-btn lefa-btn--secondary lefa-btn--sm" onClick={() => setPage((n) => Math.max(1, n - 1))} disabled={!doc || page <= 1} aria-label="이전 페이지">이전</button>
          <span aria-live="polite" style={{ fontSize: 'var(--lefa-text-sm)', fontVariantNumeric: 'tabular-nums' }}>{total ? `${page} / ${total}` : '-'}</span>
          <button type="button" className="lefa-btn lefa-btn--secondary lefa-btn--sm" onClick={() => setPage((n) => Math.min(total, n + 1))} disabled={!doc || page >= total} aria-label="다음 페이지">다음</button>
        </div>
        {downloadable && <a className="lefa-btn lefa-btn--ghost lefa-btn--sm" href={url} download>PDF 내려받기</a>}
      </div>}
      <div className="bld-pdf__page" ref={wrap}>
        {status === 'loading' && <p className="bld-pdf__status">설명서를 불러오는 중…</p>}
        {(status === 'error' || status === 'page-error') && (
          <p className="bld-pdf__status" role="alert">
            페이지를 불러오지 못했어요.{downloadable && <> <a href={url} download>파일로 내려받아</a> 확인해 주세요.</>}
          </p>
        )}
        <canvas ref={canvas} aria-label={`${title} ${page}페이지`} role="img" hidden={status !== 'ready'} />
      </div>
    </div>
  );
}
