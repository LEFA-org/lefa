// 승인본의 3D (P02): 방문자가 "3D로 돌려 보기"를 눌러야 불러온다. 돌리기 · 확대 · 처음 시점 · 사진으로만. 댓글 · 핀 · 부품 정보는 없다
import { Image as ImageIcon, Info, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, IconButton, Progress } from 'ultima-ds';
import type { Manifest, PartsFile } from '@lefa/model-package';
import type { CameraState, ModelViewer } from '@lefa/viewer';
import { isHeavyModel, isEdgeMode, shownEdges } from '@lefa/viewer/edge-look';
import { useT } from '@/lib/i18n';

type Showcase = { autoRotate?: boolean; speed?: 'slow' | 'medium' | 'fast'; background?: string; edges?: string };
const STAGE_BG: Record<string, string | undefined> = { studio_dark: '#1c1b19', transparent: 'transparent' };

export function PublicViewer({ base, camera, showcase, poster, onExit }: { base: string; camera: unknown; showcase: unknown; poster: string | null; onExit?: () => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const look = (showcase ?? {}) as Showcase;

  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null;
    setReady(false); setFailed(false); setProgress(0);
    (async () => {
      try {
        const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
        const [manifest, parts] = await Promise.all([get('manifest.json') as Promise<Manifest>, get('parts.json') as Promise<PartsFile>]);
        const { ModelViewer } = await import('@lefa/viewer');
        if (cancelled || !host.current) return;
        v = new ModelViewer(host.current);
        viewer.current = v;
        await v.load(`${base}/model.glb`, manifest, parts, null, (f) => !cancelled && setProgress(f));
        if (cancelled) return;
        const home = camera as CameraState | null;
        if (home?.position) v.setHome(home);
        v.resetCamera(0);
        v.setEdges(shownEdges(look.edges && isEdgeMode(look.edges) ? look.edges : 'thin', isHeavyModel(manifest.counts.triangles), false).mode);
        v.rotateSpeed = look.speed ?? 'medium';
        v.autoRotate = !!look.autoRotate && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        setReady(true);
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; v?.dispose(); viewer.current = null; };
  }, [base, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="lf-pubviewer" data-testid="public-viewer" data-ready={ready || undefined} style={{ background: STAGE_BG[look.background ?? ''] }}>
      <div ref={host} className="lf-pubviewer__canvas" role="img" aria-label={t('3D model of this work')} />
      {!ready && poster && <img className="lf-pubviewer__poster" src={poster} alt="" data-failed={failed || undefined} />}
      {!ready && !failed && <div className="lf-pubviewer__loading" role="status"><span>{t('Loading the 3D model')}</span><Progress value={Math.round(progress * 100)} aria-label={t('Loading the 3D model')} /></div>}
      {failed && (
        <div className="lf-pubviewer__failed">
          <Alert tone="warning" icon={<Info size={18} />} title={t('The 3D model didn’t load, so here is the cover image')}
            actions={<Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t('Try again')}</Button>} />
        </div>
      )}
      {ready && (
        <>
          <p className="lf-pubviewer__hint lf-pubviewer__hint--desk">{t('Drag to rotate and scroll to zoom')}</p>
          <p className="lf-pubviewer__hint lf-pubviewer__hint--phone">{t('Turn with one finger and zoom with two')}</p>
          <div className="lf-pubviewer__bar">
            <IconButton variant="ghost" aria-label={t('Reset view')} icon={<RotateCcw size={18} />} onClick={() => viewer.current?.resetCamera(300)} />
            <IconButton variant="ghost" aria-label={t('Zoom in')} icon={<ZoomIn size={18} />} onClick={() => viewer.current?.zoomBy(0.8)} />
            <IconButton variant="ghost" aria-label={t('Zoom out')} icon={<ZoomOut size={18} />} onClick={() => viewer.current?.zoomBy(1.25)} />
            {onExit && <IconButton variant="ghost" aria-label={t('Back to the photos')} icon={<ImageIcon size={18} />} onClick={onExit} />}
          </div>
        </>
      )}
      {failed && onExit && <Button className="lf-pubviewer__exit" variant="secondary" size="sm" leadingIcon={<ImageIcon size={16} />} onClick={onExit}>{t('Back to the photos')}</Button>}
    </div>
  );
}
