// 작품 랜딩 · 전시 모드의 3D 무대: 뷰어(packages/viewer)를 올리고, 못 올리면 'failed' — 화면은 같은 순서의 캡처와 글로 선다.
// model이 없으면(캡처만 공개 · 볼 수 없음) /api/revisions/* 를 한 번도 부르지 않는다.
import { useEffect, useState, type RefObject } from 'react';
import type { AnalysisFile, Manifest, PartsFile, RigFile } from '@lefa/model-package';
import type { ModelViewer } from '@lefa/viewer';
import { isHeavyModel } from '@lefa/viewer/edge-look';
import { useViewerQuality } from '@/lib/viewer-quality';
import { boxCorners, fitPoints, type Pose } from '@api/lib/story-show';
import type { load } from '@api/loaders/project-show';

export type ShowData = Awaited<ReturnType<typeof load>>;
export type ViewerLib = typeof import('@lefa/viewer');
/**
 * home = 주인이 정한 첫 시점(없으면 뷰어의 처음 방향), start = 작가가 정한 투어의 첫 시점 (없으면 home).
 * fitHome = 정한 시점이 없어 틀의 화면비에 맞춰 다가간다
 */
export type Stage = { viewer: ModelViewer; lib: ViewerLib; home: Pose; start: Pose; fitHome: boolean; points: [number, number, number][] };
export type StageStatus = 'none' | 'loading' | 'ready' | 'failed';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** CSS(show.css)의 좁은 구도와 같은 조건 */
export const NARROW_QUERY = '(max-width: 859px), (orientation: portrait)';

/** 정한 시점(장면이 아닌 자리: 첫 화면 · 조립 · 직접 보기 · 캡처 장면)을 화면비 aspect인 틀에 담는다 */
export function restPose(stage: Stage, which: 'home' | 'start', aspect: number): Pose {
  const p = stage[which];
  // 첫 화면은 작품명을 비켜야 해서 보는 방향만 따르고 거리는 늘 틀에 맞춘다
  if (which === 'start' || stage.fitHome) {
    const dir: [number, number, number] = [p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]];
    return { ...p, zoom: null, ...fitPoints(stage.points, dir, p.fov, aspect) };
  }
  // 작가 · 주인이 고른 시점은 정사각 틀에 담는다 (틀이 좁으면 넓게)
  return { ...p, fov: Math.min(100, stage.lib.viewFov(p.fov, aspect, 1)) };
}

export function useShowViewer(model: ShowData['model'], host: RefObject<HTMLDivElement | null>): { status: StageStatus; stage: Stage | null } {
  const [state, setState] = useState<{ status: StageStatus; stage: Stage | null }>({ status: model ? 'loading' : 'none', stage: null });
  const quality = useViewerQuality();
  const revisionId = model?.revisionId;
  useEffect(() => {
    if (!model) { setState({ status: 'none', stage: null }); return; }
    let cancelled = false; let viewer: ModelViewer | null = null; let canvas: HTMLCanvasElement | null = null;
    const close = () => { canvas?.removeEventListener('webglcontextlost', lost); viewer?.dispose(); viewer = null; };
    // 오래 틀어 두면 그래픽 장치가 3D를 걷어 갈 수 있다 — 캡처와 글로 이어 간다
    const lost = () => { cancelled = true; close(); setState({ status: 'failed', stage: null }); };
    setState({ status: 'loading', stage: null });
    (async () => {
      try {
        const base = `/api/revisions/${model.revisionId}`;
        const get = async <T,>(f: string): Promise<T> => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.json() as Promise<T>; };
        const manifest = await get<Manifest>('manifest.json');
        const opt = <T,>(f: string) => (manifest.files.some((x) => x.path === f) ? get<T>(f).catch(() => null) : Promise.resolve(null));
        const [parts, rig, analysis, lib] = await Promise.all([get<PartsFile>('parts.json'), opt<RigFile>('rig.json'), opt<AnalysisFile>('analysis.json'), import('@lefa/viewer')]);
        if (cancelled || !host.current) return;
        viewer = new lib.ModelViewer(host.current); // WebGL을 못 쓰면 여기서 던진다
        canvas = host.current.querySelector('canvas'); canvas?.addEventListener('webglcontextlost', lost);
        viewer.reducedMotion = reducedMotion();
        // 휠 · 두 손가락은 화면을 넘기는 데 쓴다 (확대는 단추로). 옮기기는 구도를 깨서 끈다
        viewer.controls.enableZoom = false; viewer.controls.enablePan = false;
        const heavy = isHeavyModel(manifest.counts.triangles); quality.setHeavy(heavy);
        await viewer.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
        if (cancelled) return;
        viewer.setEdges(heavy ? 'off' : model.edges ?? 'thin');
        const chosen = !!model.camera && viewer.setHome(model.camera);
        viewer.resetCamera(0);
        const home: Pose = { ...viewer.getCamera(), roll: 0, zoom: null };
        const s = model.start;
        const points = viewer.partCorners();
        setState({ status: 'ready', stage: { viewer, lib, home, points: points.length ? points : boxCorners(manifest.model.bounds), fitHome: !chosen, start: s ? { position: s.position, target: s.target, fov: s.fov, roll: s.roll, zoom: null } : home } });
      } catch {
        close();
        if (!cancelled) setState({ status: 'failed', stage: null });
      }
    })();
    return () => { cancelled = true; close(); };
  }, [revisionId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { state.stage?.viewer.setQuality(quality.effective); }, [state.stage, quality.effective]);
  return state;
}
