import { AlertTriangle, Expand, Loader2, Minus, Pause, Play, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import type { CameraState, ModelViewer } from '@lefa/viewer';
import { Button } from 'ultima-ds';
import { isHeavyModel, type EdgeMode } from '@lefa/viewer/edge-look';
import { EdgesControl, useEdgeChoice } from '@/components/EdgesControl';
import { useT } from '@/lib/i18n';
import { useViewerQuality } from '@/lib/viewer-quality';

export type Background = 'studio_light' | 'studio_dark' | 'transparent';
const BG: Record<Background, string | null> = { studio_light: '#e9e7e3', studio_dark: '#1c1b19', transparent: null };

export type PreviewHandle = { camera: () => CameraState | null; snapshot: () => string | null; reset: () => void };

/**
 * 스튜디오에서 쓰는 가벼운 3D 미리보기: 돌려 보고, 지금 시점 · 그림을 꺼낼 수 있다 (핀 · 포즈 없음).
 * controls (D1 WE02): 아래 가운데 도구 — 돌기 미리 보기 · 시점 되돌리기 · 확대 · 축소 · 전체 화면. poster (WE06): 못 불러오면 방문자가 보는 표지와 다시 시도.
 * 테두리 (Edges): edges를 주면 그 단계로 (Showcase의 방문자용 테두리를 바로 보여 준다, VE05), edgesControl이면 오른쪽 아래 단추로 이 기기에서 고른다 (VE06).
 * 둘 다 없으면 이 기기에서 고른 단계 → 얇게
 */
export function ModelPreview({ revisionId, background = 'studio_light', camera, handle, children, height = 320, controls, speed = 'medium', poster, edges, edgesControl }: {
  revisionId: string; background?: Background; camera?: CameraState | null; handle?: Ref<PreviewHandle>; children?: ReactNode; height?: number;
  controls?: boolean; speed?: 'slow' | 'medium' | 'fast'; poster?: string | null; edges?: EdgeMode; edgesControl?: boolean;
}) {
  const t = useT();
  const own = useEdgeChoice();
  const edgeMode = edges ?? own.mode;
  const quality = useViewerQuality();
  const wrap = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const viewer = useRef<ModelViewer | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [pct, setPct] = useState(0);
  const [attempt, setAttempt] = useState(0); const [spin, setSpin] = useState(false);
  const reset = () => { const v = viewer.current; if (!v) return; v.setHome(camera ?? null); v.resetCamera(); };
  useImperativeHandle(handle, () => ({
    camera: () => viewer.current?.getCamera() ?? null,
    // 저장한 시점(없으면 모델 크기로 정한 시점)으로 돌아간다
    reset,
    snapshot: () => {
      const v = viewer.current; if (!v) return null;
      const shot = v.snapshot(); const bg = BG[background];
      if (!bg) return shot;
      // 투명한 렌더 위에 배경색을 깐다 (포스터)
      const src = v.host.querySelector('canvas')!; const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(src, 0, 0);
      return c.toDataURL('image/png');
    },
  }), [background, camera]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null; setState('loading'); setPct(0); setSpin(false);
    const base = `/api/revisions/${revisionId}`;
    (async () => {
      try {
        const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(f); return r.json(); };
        const manifest = (await get('manifest.json')) as Manifest;
        const parts = (await get('parts.json')) as PartsFile;
        const rig = manifest.files.some((f) => f.path === 'rig.json') ? ((await get('rig.json').catch(() => null)) as RigFile | null) : null;
        if (cancelled || !host.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(host.current); viewer.current = v;
        quality.setHeavy(isHeavyModel(manifest.counts.triangles));
        await v.load(`${base}/model.glb`, manifest, parts, rig, (f) => !cancelled && setPct(f));
        if (cancelled) return;
        if (camera) v.setCamera(camera, 0);
        setState('ready');
      } catch { if (!cancelled) setState('error'); }
    })();
    return () => { cancelled = true; v?.dispose(); viewer.current = null; };
    // 시점은 처음 불러올 때만 맞춘다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisionId, attempt]);
  useEffect(() => { const v = viewer.current; if (v) { v.rotateSpeed = speed; v.autoRotate = spin; } }, [spin, speed, state]);
  // 모델을 먼저 보여 준 뒤 선을 그린다
  useEffect(() => { if (state === 'ready') viewer.current?.setEdges(edgeMode); }, [edgeMode, state]);
  useEffect(() => { if (state === 'ready') viewer.current?.setQuality(quality.effective); }, [quality.effective, state]);
  const tool = (label: string, icon: ReactNode, onClick: () => void, pressed?: boolean) =>
    <button type="button" className="lf-mp__tool" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>{icon}</button>;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div ref={wrap} className="lf-mp" data-controls={controls || undefined} style={{ height, background: BG[background] ?? 'var(--lf-checker, var(--color-bg-surface-2))' }} data-bg={background}
        onPointerDown={(e) => { if (spin && !(e.target as Element).closest('.lf-mp__bar')) setSpin(false); }}>
        <div ref={host} className="lf-mp__canvas" />
        {state === 'loading' && <div className="lf-mp__state" role="status"><Loader2 size={18} className="lf-spin" />{t('Loading the 3D view… {pct}%', { pct: Math.round(pct * 100) })}</div>}
        {state === 'error' && (poster ? <img src={poster} alt="" className="lf-mp__poster" /> : <div className="lf-mp__state">{t('Couldn’t load the 3D model.')}</div>)}
        {state === 'ready' && children && <div className="lf-mp__tools">{children}</div>}
        {state === 'ready' && edgesControl && edges === undefined && (
          <div className="lf-mp__edges"><EdgesControl look="float" value={own.mode} onChange={own.choose} note="Remembered on this device." within={wrap}
            quality={{ choice: quality.choice, effective: quality.effective, onChange: quality.choose }} /></div>
        )}
        {state === 'ready' && controls && (
          <div className="lf-mp__bar" role="toolbar" aria-label={t('View')}>
            {tool(t('Auto-rotate'), spin ? <Pause size={16} /> : <Play size={16} />, () => setSpin(!spin), spin)}
            {tool(t('Reset view'), <RotateCcw size={16} />, reset)}
            {tool(t('Zoom out'), <Minus size={16} />, () => viewer.current?.zoomBy(1.25))}
            {tool(t('Zoom in'), <Plus size={16} />, () => viewer.current?.zoomBy(0.8))}
            {tool(t('Full screen'), <Expand size={16} />, () => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen()))}
          </div>
        )}
      </div>
      {state === 'error' && (
        <div className="lf-stack" style={{ gap: 10 }}>
          <div className="lf-mp__warn" role="alert"><AlertTriangle size={18} aria-hidden /><div><b>{t('The 3D view couldn’t load')}</b><div className="lf-caption">{poster ? t('Visitors see your cover photo instead. You can try loading it again.') : t('You can try loading it again.')}</div></div></div>
          <div><Button size="sm" variant="secondary" leadingIcon={<RefreshCw size={14} />} onClick={() => setAttempt((a) => a + 1)}>{t('Try again')}</Button></div>
        </div>
      )}
    </div>
  );
}
