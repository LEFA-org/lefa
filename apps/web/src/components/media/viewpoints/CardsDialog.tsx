// 카드뉴스 미리보기 · ZIP 받기 (모두 이 기기 안에서)
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, SegmentedControl } from '@/ui';
import type { Shell } from '@/components/media/editor-shell/useShell';
import { sendCardExport } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { buildZip, zipFileName } from '@/lib/media/carousel';
import { canvasPng, drawCard, loadImage } from '@/lib/media/card-news';
import { setAspect } from '@api/lib/media-quick';
import { CARD_RATIOS, cardFileName, cardPages, type CardPage, type MediaAspect } from '@api/lib/media-scene';

function Card({ page, url, ratio, n, onReady }: { page: CardPage; url: string | null; ratio: MediaAspect; n: number; onReady: (i: number, c: HTMLCanvasElement | null) => void }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null); const [overflow, setOverflow] = useState(false); const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true; onReady(n - 1, null);
    if (!url) return;
    loadImage(url).then((img) => { if (!live || !ref.current) return; setFailed(false); setOverflow(drawCard(ref.current, page, img, ratio).overflow); onReady(n - 1, ref.current); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [url, ratio, n, page.title, page.description, page.point?.source.cx, page.point?.source.cy, page.point?.source.zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <li className="lf-vp-card" data-testid={`card-page-${n}`}>
      <canvas ref={ref} role="img" aria-label={page.point?.alt || t('Page {n}', { n })} />
      <span className="lf-caption">{t('Page {n}', { n })}</span>
      {overflow && <span className="lf-caption lf-vp-warn" role="status">{t('The text doesn’t fit on this page. Make the title or description shorter.')}</span>}
      {failed && <span className="lf-caption lf-vp-warn" role="status">{t('This photo couldn’t be loaded.')}</span>}
    </li>
  );
}

export function CardsDialog({ sh, onClose }: { sh: Shell; onClose: () => void }) {
  const { t, s, files, ed, title } = sh;
  const pages = useMemo(() => cardPages(s), [s]);
  const ratio: MediaAspect = s.aspect === '1:1' ? '1:1' : '4:5';
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]); const [ready, setReady] = useState(0);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  const onReady = (i: number, c: HTMLCanvasElement | null) => { canvases.current[i] = c; setReady(canvases.current.filter(Boolean).length); };
  useEffect(() => { canvases.current.length = pages.length; setReady(canvases.current.filter(Boolean).length); }, [pages.length]);
  const download = async () => {
    setBusy(true); setError(false);
    const from = performance.now();
    try {
      const blobs = await Promise.all(canvases.current.slice(0, pages.length).map((c) => canvasPng(c!)));
      const zip = await buildZip(blobs, blobs.map((_, i) => cardFileName(i)));
      const url = URL.createObjectURL(zip); const a = document.createElement('a'); a.href = url; a.download = zipFileName(title, ratio); a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      sendCardExport(sh.p.id, true, performance.now() - from);
    } catch { setError(true); sendCardExport(sh.p.id, false, performance.now() - from); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Card news pages · {n}', { n: pages.length })} closeLabel={t('Close')} className="lf-vp-dialog lf-vp-dialog--cards"
      footer={<Button variant="primary" size="lg" leadingIcon={<Download size={16} />} disabled={busy || !pages.length || ready < pages.length} onClick={() => void download()} data-testid="card-download">{t('Download the pages (.zip)')}</Button>}>
      <div className="lf-vp-sec" data-testid="card-news">
        <SegmentedControl<string> aria-label={t('Page shape')} size="md" value={ratio} options={CARD_RATIOS.map((r) => ({ value: r, label: r }))} onValueChange={(r) => { ed.apply((x) => setAspect(x, r as MediaAspect)); }} />
        {!pages.length && <p className="lf-caption">{t('Add a viewing point to make pages.')}</p>}
        <ol className="lf-vp-cards">{pages.map((p, i) => <Card key={p.key} page={p} n={i + 1} ratio={ratio} url={files[p.fileId]?.url ?? null} onReady={onReady} />)}</ol>
        {error && <p className="lf-caption lf-vp-warn" role="alert">{t('This browser couldn’t make the .zip file.')}</p>}
      </div>
    </Dialog>
  );
}
