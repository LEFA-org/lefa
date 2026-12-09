import { useEffect, useRef, useState } from 'react';
import { Progress } from 'ultima-ds';
import type { Manifest, PartsFile } from '@lefa/model-package';
import type { ModelViewer } from '@lefa/viewer';
import type { EdgeMode } from '@lefa/viewer/edge-look';
import type { Quality } from '@lefa/viewer/realism';
import { useT } from '@/lib/i18n';

/** 버전 비교 화면의 3D 한 칸 (04-08): 모델을 읽어 바뀐 부품에 색을 입힌다. 카메라 맞추기 · 초점은 부모가 viewer로. edges · quality: 두 칸이 같은 테두리 · 품질 (VE07) */
export function CompareStage({ revisionId, label, tints, onViewer, edges, quality }: { revisionId: string; label: string; tints: Map<string, string>; onViewer: (v: ModelViewer | null) => void; edges: EdgeMode; quality: Quality }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null); const viewer = useRef<ModelViewer | null>(null);
  const [progress, setProgress] = useState(0); const [ready, setReady] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null; const base = `/api/revisions/${revisionId}`;
    setReady(false); setError(null);
    (async () => {
      try {
        const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(); return r.json(); };
        const [manifest, parts] = await Promise.all([get('manifest.json') as Promise<Manifest>, get('parts.json') as Promise<PartsFile>]);
        if (cancelled || !host.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(host.current); viewer.current = v;
        await v.load(`${base}/model.glb`, manifest, parts, null, (f) => !cancelled && setProgress(f));
        if (cancelled) return;
        setReady(true); onViewer(v);
      } catch { if (!cancelled) setError(t('Couldn’t load this version. Check your connection and try again.')); }
    })();
    return () => { cancelled = true; onViewer(null); v?.dispose(); viewer.current = null; };
  }, [revisionId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready) viewer.current?.setTints(tints); }, [tints, ready]);
  useEffect(() => { if (ready) viewer.current?.setEdges(edges); }, [edges, ready]);
  useEffect(() => { if (ready) viewer.current?.setQuality(quality); }, [quality, ready]);
  return (
    <div className="lf-cmp__stage" aria-label={t('{label} 3D view', { label })}>
      <div ref={host} className="lf-cmp__canvas" />
      <span className="lf-cmp__label">{label}</span>
      {!ready && !error && <div className="lf-cmp__loading"><Progress value={Math.round(progress * 100)} aria-label={t('Loading {label}', { label })} /></div>}
      {error && <div className="lf-cmp__loading lf-caption">{error}</div>}
    </div>
  );
}
