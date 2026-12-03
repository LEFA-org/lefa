import { Loader2 } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import type { CameraState, ModelViewer } from '@lefa/viewer';
import { useT } from '@/lib/i18n';

export type Background = 'studio_light' | 'studio_dark' | 'transparent';
const BG: Record<Background, string | null> = { studio_light: '#e9e7e3', studio_dark: '#1c1b19', transparent: null };

export type PreviewHandle = { camera: () => CameraState | null; snapshot: () => string | null; reset: () => void };

/** 스튜디오에서 쓰는 가벼운 3D 미리보기: 돌려 보고, 지금 시점 · 그림을 꺼낼 수 있다 (핀 · 포즈 없음) */
export function ModelPreview({ revisionId, background = 'studio_light', camera, handle, children, height = 320 }: {
  revisionId: string; background?: Background; camera?: CameraState | null; handle?: Ref<PreviewHandle>; children?: ReactNode; height?: number;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null); const viewer = useRef<ModelViewer | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [pct, setPct] = useState(0);
  useImperativeHandle(handle, () => ({
    camera: () => viewer.current?.getCamera() ?? null,
    // 저장한 시점(없으면 모델 크기로 정한 시점)으로 돌아간다
    reset: () => { const v = viewer.current; if (!v) return; v.setHome(camera ?? null); v.resetCamera(); },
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
  }), [background, camera]);
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null; setState('loading'); setPct(0);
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
        await v.load(`${base}/model.glb`, manifest, parts, rig, (f) => !cancelled && setPct(f));
        if (cancelled) return;
        if (camera) v.setCamera(camera, 0);
        setState('ready');
      } catch { if (!cancelled) setState('error'); }
    })();
    return () => { cancelled = true; v?.dispose(); viewer.current = null; };
    // 시점은 처음 불러올 때만 맞춘다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisionId]);
  return (
    <div className="lf-mp" style={{ height, background: BG[background] ?? 'var(--lf-checker, var(--color-bg-surface-2))' }} data-bg={background}>
      <div ref={host} className="lf-mp__canvas" />
      {state === 'loading' && <div className="lf-mp__state"><Loader2 size={18} className="lf-spin" />{t('Loading model · {pct}%', { pct: Math.round(pct * 100) })}</div>}
      {state === 'error' && <div className="lf-mp__state">{t('Couldn’t load the 3D model.')}</div>}
      {state === 'ready' && children && <div className="lf-mp__tools">{children}</div>}
    </div>
  );
}
