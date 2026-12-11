// 모델 버전 바꾸기 (ML-119): 같은 작품의 다른 버전으로 바꿀 때 장면 그래프를 새 모델에 맞춘다. 순수 — 서버(lib/media-model-versions)가 바꾸기 전 확인 화면과 실제 바꾸기에 같은 것을 쓴다.
//  - 모델 자산 id를 새 파일 행 id로 바꿔 끼운다 (자산 목록 · 장면 assetRefs)
//  - 새 모델에 없는 대상(부품 id · 'submodel:<n>' · 'step:<n>')은 뺀다. 대상이 다 없어진 애니메이션 · 라벨은 통째로 지운다 (모델 전체로 바뀌지 않게) — 모두 removed에 적어 미리 보인다
//  - 서브모델별 방향(directions)도 새 모델에 없는 서브모델의 것은 빼고 알린다. 새 모델에 서브모델 정보가 없으면 서브모델 단위 트랙은 부품 단위로 되돌린다
//  - 저장한 카메라 키프레임은 모델 상자에 맞춰 둔 것이라, 상자가 달라지면 그 장면을 알린다 (새 상자가 화면 밖으로 나가는 키프레임이 있으면 cutOff). 프리셋 카메라는 저절로 다시 맞는다
import { boxInView, clipPlanes } from './camera';
import { ALL_PARTS, type ModelInstanceInfo } from './evaluate';
import type { AnimationTrack, Bounds, CameraPose, Clip, ProjectSnapshot, Scene } from './schema';

export type SwapModel = { bounds: Bounds | null; instances: Pick<ModelInstanceInfo, 'id' | 'step' | 'submodel'>[] };
/** 대상을 잃는 것: whole = 통째로 지워진다, 아니면 targets만 빠진다 */
export type SwapRemoval = {
  kind: 'animation' | 'label'; id: string; name: string; sceneId: string | null; sceneName: string | null; targets: string[]; whole: boolean;
  /** targets 중 서브모델별 방향(directions)의 열쇠로만 잃는 수 — 있을 때만 (그 방향은 트랙 방향으로 돌아간다) */
  directions?: number;
};
export type SwapReport = {
  removed: SwapRemoval[];
  /** 저장한 카메라 키프레임이 있는 장면 (상자가 달라졌을 때만). cutOff = 새 모델이 화면 밖으로 나가는 키프레임이 있다 */
  camera: { sceneId: string; name: string; keyframes: number; cutOff: boolean }[];
  /** 카메라 경로(Quick "Camera path")의 끝 디테일 묶음이 새 모델에 없어 끊기는 장면 — 그 컷은 Auto로 돌고 편집기는 "Needs a look" */
  cameraPaths: { sceneId: string; name: string }[];
  bounds: { before: Bounds | null; after: Bounds | null; changed: boolean };
  parts: { before: number | null; after: number; gone: number | null; added: number | null };
};

/** 상자가 달라졌다고 보는 차이 (mm) — 반올림 잡음은 넘긴다 */
const BOUNDS_EPS = 0.5;
export function boundsChanged(a: Bounds | null, b: Bounds | null): boolean {
  if (!a || !b) return a !== b;
  return [0, 1, 2].some((i) => Math.abs(a.min[i]! - b.min[i]!) > BOUNDS_EPS || Math.abs(a.max[i]! - b.max[i]!) > BOUNDS_EPS);
}

/** 이 대상이 새 모델에 있는지 */
export function targetAlive(m: SwapModel): (target: string) => boolean {
  const ids = new Set(m.instances.map((i) => i.id));
  const subs = new Set(m.instances.map((i) => i.submodel).filter((x): x is number => typeof x === 'number'));
  const steps = new Set(m.instances.map((i) => i.step).filter((x): x is number => typeof x === 'number'));
  return (t) => t === ALL_PARTS || ids.has(t)
    || (t.startsWith('submodel:') && subs.has(Number(t.slice(9))))
    || (t.startsWith('step:') && steps.has(Number(t.slice(5))));
}

/**
 * from → to로 바꾼 스냅샷과 무엇이 바뀌는지. from 모델을 모르면(버전이 지워졌다) 부품 · 상자 비교는 null로 두고, 저장한 카메라가 있는 장면은 모두 알린다
 */
export function swapModel(s: ProjectSnapshot, fromAssetId: string, toAssetId: string, from: SwapModel | null, to: SwapModel): { snapshot: ProjectSnapshot; report: SwapReport } {
  const alive = targetAlive(to);
  const removed: SwapRemoval[] = [];
  const camera: SwapReport['camera'] = [];
  const cameraPaths: SwapReport['cameraPaths'] = [];
  const changed = !from || boundsChanged(from.bounds, to.bounds);
  const ref = (id: string) => (id === fromAssetId ? toAssetId : id);
  const usesModel = (sc: Scene) => sc.kind === 'model' && sc.assetRefs.includes(fromAssetId);

  // 새 버전에 서브모델 정보가 하나도 없으면 서브모델 단위 조립 · 분해는 부품 단위로 되돌린다 (서브모델 조립의 "바깥쪽"은 위에서로 — 템플릿 기본값 evaluate assemblyMotionOf와 같게)
  const noSubs = to.instances.every((i) => typeof i.submodel !== 'number');
  const remapTrack = (sc: Scene, a: AnimationTrack): AnimationTrack | null => {
    const kept = remapTargets(sc, a);
    if (!kept || !noSubs || kept.unit !== 'submodel' || (kept.kind !== 'assemble' && kept.kind !== 'explode')) return kept;
    return { ...kept, unit: 'part', ...(kept.kind === 'assemble' && kept.direction === 'outward' ? { direction: 'above' as const } : {}) };
  };
  const remapTargets = (sc: Scene, a: AnimationTrack): AnimationTrack | null => {
    const deadTargets = a.targetIds.filter((x) => !alive(x));
    const deadKeys = a.keyframes.filter((k) => !alive(k.targetId));
    // 서브모델별 방향 (directions): 새 모델에 없는 서브모델의 것은 뺀다 — 빠지는 서브모델도 목록에 보인다
    const deadDirs = Object.keys(a.directions ?? {}).filter((k) => !alive(k));
    if (!deadTargets.length && !deadKeys.length && !deadDirs.length) return a;
    const targetIds = a.targetIds.filter(alive); const keyframes = a.keyframes.filter((k) => alive(k.targetId));
    // 대상이 있던 것이 다 없어지면 (빈 대상 = 모델 전체가 되니) 통째로, 키프레임만으로 움직이던 것이 키프레임을 다 잃어도 통째로
    const whole = (a.targetIds.length > 0 && !targetIds.length) || (a.keyframes.length > 0 && !keyframes.length);
    // 방향의 열쇠로만 잃는 서브모델 수 (같은 서브모델이 대상이기도 하면 부품을 잃는 쪽으로 센다)
    const onlyDirs = deadDirs.filter((k) => !deadTargets.includes(k) && !deadKeys.some((x) => x.targetId === k)).length;
    removed.push({ kind: 'animation', id: a.id, name: a.name, sceneId: sc.id, sceneName: sc.name, targets: [...new Set([...deadTargets, ...deadKeys.map((k) => k.targetId), ...deadDirs])], whole, ...(onlyDirs ? { directions: onlyDirs } : {}) });
    if (whole) return null;
    const next: AnimationTrack = { ...a, targetIds, keyframes };
    if (deadDirs.length) {
      const directions = Object.fromEntries(Object.entries(a.directions!).filter(([k]) => alive(k)));
      if (Object.keys(directions).length) next.directions = directions; else delete next.directions;
    }
    return next;
  };

  // 카메라 경로(Quick "Camera path")의 끝 디테일 묶음이 새 모델에 없으면 오류 상태로 (그 컷은 Auto로 돈다 — 화면은 "Needs a look"). 다시 생기면 푼다
  // Quick "Camera"(D10)의 시작 · 끝 시점이 고른 디테일도 같다
  const remapPath = (sc: Scene): Scene['cameraTrack'] => {
    const path = sc.cameraTrack.options.path; const to = path?.to;
    if (!path) return sc.cameraTrack;
    let next = path; let broken = false;
    if (to?.kind === 'spot') {
      const dead = to.focus.targetIds.some((x) => !alive(x)); broken ||= dead;
      if (dead !== !!to.gone) { const { gone: _g, ...rest } = to; void _g; next = { ...next, to: dead ? { ...rest, gone: true } : rest }; }
    }
    for (const k of ['start', 'end'] as const) {
      const d = path[k]?.detail; if (!d) continue;
      const dead = d.focus.targetIds.some((x) => !alive(x)); broken ||= dead;
      if (dead !== !!d.gone) { const { gone: _g, ...rest } = d; void _g; next = { ...next, [k]: { ...path[k]!, detail: dead ? { ...rest, gone: true } : rest } }; }
    }
    if (broken) cameraPaths.push({ sceneId: sc.id, name: sc.name });
    return next === path ? sc.cameraTrack : { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, path: next } };
  };
  const scenes = s.scenes.map((sc) => {
    if (!usesModel(sc)) return sc;
    const keys = sc.cameraTrack.keyframes.filter((k) => k.property === 'pose');
    if (keys.length && changed) {
      const cutOff = !!to.bounds && keys.some((k) => { const p = k.value as CameraPose; return !boxInView(p, to.bounds!, s.aspect, clipPlanes(p, to.bounds!).near).inView; });
      camera.push({ sceneId: sc.id, name: sc.name, keyframes: keys.length, cutOff });
    }
    return { ...sc, assetRefs: sc.assetRefs.map(ref), animationTracks: sc.animationTracks.map((a) => remapTrack(sc, a)).filter((a): a is AnimationTrack => !!a), cameraTrack: remapPath(sc) };
  });

  // 라벨 (부품을 가리키는 글자): 장면과 상관없이 같은 모델의 부품을 가리킨다
  const sceneAt = (f: number) => s.scenes.find((sc) => f >= sc.startFrame && f < sc.startFrame + sc.durationFrames) ?? null;
  const tracks = s.tracks.map((t) => {
    if (t.type !== 'text') return t;
    let touched = false;
    const clips = t.clips.flatMap((c): Clip[] => {
      if (!c.targetIds.length) return [c];
      const dead = c.targetIds.filter((x) => !alive(x));
      if (!dead.length) return [c];
      touched = true;
      const keep = c.targetIds.filter(alive);
      removed.push({ kind: 'label', id: c.id, name: c.text?.content ?? '', sceneId: sceneAt(c.startFrame)?.id ?? null, sceneName: sceneAt(c.startFrame)?.name ?? null, targets: dead, whole: !keep.length });
      return keep.length ? [{ ...c, targetIds: keep }] : [];
    });
    return touched ? { ...t, clips } : t;
  });

  const has = s.assets.some((a) => a.id === toAssetId);
  const assets = s.assets.flatMap((a) => (a.id !== fromAssetId ? [a] : has ? [] : [{ id: toAssetId, kind: a.kind }]));
  const ids = from ? new Set(from.instances.map((i) => i.id)) : null; const toIds = new Set(to.instances.map((i) => i.id));
  return {
    snapshot: { ...s, assets, scenes, tracks },
    report: {
      removed, camera, cameraPaths,
      bounds: { before: from?.bounds ?? null, after: to.bounds, changed },
      parts: { before: from ? from.instances.length : null, after: to.instances.length, gone: ids ? [...ids].filter((x) => !toIds.has(x)).length : null, added: ids ? [...toIds].filter((x) => !ids.has(x)).length : null },
    },
  };
}
