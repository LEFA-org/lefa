// Media Lab: 작품의 3D 모델을 뷰어에 불러온다 (편집 화면의 미리보기와 만드는 탭이 같은 길로). 권한은 서버의 /api/revisions/:id/* 가 본다
import type { Manifest, PartsFile } from '@lefa/model-package';
import type { CameraState, ModelViewer } from '@lefa/viewer';
import type { ModelExtras } from '@api/lib/media-scene';
import { withSilhouette } from '@api/lib/media-scene/camera';
import type { Bounds } from './render';

/**
 * instances: parts.json의 부품 (Media Lab v2 장면 평가 — 조립 · 분해 순서와 원래 자리).
 * extras: 색 · 부품 종류 · 서브모델 표와 analysis.json 가시성 — 디렉터가 디테일을 고를 때 (modelInfoOf의 셋째 인자)
 */
export type LoadedModel = { viewer: ModelViewer; bounds: Bounds; parts: number; home: CameraState; instances: PartsFile['instances']; extras: ModelExtras };

type ModelFiles = { manifest: Manifest; parts: PartsFile; analysis: { visibility?: { instances?: Record<string, number> } } | null };
/** 모델 패키지의 설명 파일 (manifest · parts · analysis) — 뷰어 없이 읽는다 */
async function modelFiles(revisionId: string, signal?: AbortSignal): Promise<ModelFiles> {
  const base = `/api/revisions/${revisionId}`;
  const get = async (f: string) => {
    const r = await fetch(`${base}/${f}`, { signal });
    if (!r.ok) throw new Error(r.status === 403 ? 'The owner has not shared this 3D model.' : 'Couldn’t load the 3D model. Check your connection and try again.');
    return r.json();
  };
  const manifest = (await get('manifest.json')) as Manifest;
  const has = (p: string) => manifest.files.some((f) => f.path === p);
  const [parts, analysis] = await Promise.all([get('parts.json') as Promise<PartsFile>, has('analysis.json') ? get('analysis.json').catch(() => null) : null]) as [PartsFile, ModelFiles['analysis']];
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return { manifest, parts, analysis };
}
/** 모델 상자 + 윤곽(bounds.hull — 구도 · 점검이 쓴다). 뷰어로 불러온 것(loadModel)과 정보만 읽은 것(loadModelData)이 같은 값 · 같은 모양이다 */
const boundsOf = ({ manifest, parts }: ModelFiles): Bounds => withSilhouette(manifest.model.bounds as Bounds, parts.instances);
const extrasOf = ({ parts, analysis }: ModelFiles): ModelExtras => ({ colors: parts.colors, parts: parts.parts, submodels: parts.submodels ?? [], visibility: analysis?.visibility?.instances ?? null });

/**
 * 모델 정보만 (3D 뷰어 · GLB 없이): 미리보기가 모델을 불러오지 않을 때(모델 장면이 없는 프로젝트) 템플릿을 만들 부품 · 단계 · 서브모델.
 * loadModel과 같은 파일 · 같은 값이라 modelInfoOf로 같은 ModelInfo가 된다
 */
export async function loadModelData(revisionId: string, signal?: AbortSignal): Promise<Pick<LoadedModel, 'bounds' | 'instances' | 'extras'>> {
  const f = await modelFiles(revisionId, signal);
  return { bounds: boundsOf(f), instances: f.parts.instances, extras: extrasOf(f) };
}

export async function loadModel(host: HTMLElement, revisionId: string, opts: { camera?: CameraState | null; onProgress?: (f: number) => void; signal?: AbortSignal } = {}): Promise<LoadedModel> {
  const base = `/api/revisions/${revisionId}`;
  const files = await modelFiles(revisionId, opts.signal);
  const { manifest, parts, analysis } = files;
  const { ModelViewer } = await import('@lefa/viewer');
  const viewer = new ModelViewer(host);
  try {
    await viewer.load(`${base}/model.glb`, manifest, parts, null, opts.onProgress, analysis?.visibility?.instances ?? null);
  } catch (e) { viewer.dispose(); throw e; }
  // 주인이 Showcase에서 정한 기본 시점 (맞지 않으면 모델 크기로 정한 시점)
  viewer.setHome(opts.camera ?? null);
  viewer.resetCamera(0);
  return { viewer, bounds: boundsOf(files), parts: manifest.counts.instances, home: viewer.getCamera(), instances: parts.instances,
    extras: extrasOf(files) };
}

/** 한 시점에서 같은 거리로 앞 · 옆 · 위 (Camera: Front · Side · Top). 위는 살짝 비스듬히 (OrbitControls가 정확히 위를 싫어한다) */
export function presetCamera(home: CameraState, which: 'front' | 'side' | 'top'): CameraState {
  const [tx, ty, tz] = home.target; const [px, py, pz] = home.position;
  const d = Math.hypot(px - tx, py - ty, pz - tz);
  const dir = which === 'front' ? [0, 0.18, 1] : which === 'side' ? [1, 0.18, 0] : [0, 1, 0.02];
  const n = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
  return { ...home, position: [tx + (dir[0]! / n) * d, ty + (dir[1]! / n) * d, tz + (dir[2]! / n) * d] };
}

/** 줌 슬라이더 (0 ~ 100, 50 = 기본 거리): 기본 거리의 2배 ~ 절반. 보는 방향은 그대로 */
export function zoomCamera(c: CameraState, home: CameraState, zoom: number): CameraState {
  const base = Math.hypot(...home.position.map((v, i) => v - home.target[i]!) as [number, number, number]);
  const f = 2 ** ((50 - zoom) / 50);
  const v = c.position.map((p, i) => p - c.target[i]!); const len = Math.hypot(...v) || 1;
  return { ...c, position: c.target.map((t, i) => t + (v[i]! / len) * base * f) as CameraState['position'] };
}
