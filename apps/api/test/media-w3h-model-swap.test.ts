// 모델 버전 바꾸기 (ML-119)의 장면 맞추기 (순수, DB 없음): 자산 id 바꿔 끼우기 · 없어진 부품 대상 빼기 · 다 잃은 것은 통째로 · 라벨 · 카메라 경고
import { describe, expect, it } from 'vitest';
import {
  ALL_PARTS, addPartLabel, boundsChanged, buildProjectFromTemplate, createAnimationTrack, materializeCamera, swapModel, targetAlive, validateSnapshot,
  type ProjectSnapshot, type SwapModel,
} from '../src/lib/media-scene';
import { gridModel } from './media-scene-fixture';

const project = (): ProjectSnapshot =>
  buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'old', hasBuildSteps: true, title: 'Elephant', creator: 'Mira', partCount: 48 }).snapshot;
const v1: SwapModel = gridModel();
/** v2: 맨 위 층(step 3)이 없어지고 서브모델 2를 쓰지 않는다 — 부품 '0xx'(앞쪽 반)만 남는 셈. 새 부품 하나 */
const v2: SwapModel = { bounds: { min: [-32, 0, -32], max: [32, 19.2, 0] }, instances: [...gridModel().instances.filter((i) => i.step !== 3 && i.submodel === 1), { id: 'new', step: 2, submodel: 1 }] };

describe('swapModel', () => {
  it('knows which targets still exist: part ids, sub-models, steps and the whole-model marker', () => {
    const alive = targetAlive(v2);
    expect(['000', 'submodel:1', 'step:2', ALL_PARTS, 'new'].every(alive)).toBe(true);
    expect(['200', 'submodel:2', 'step:3', 'nope'].some(alive)).toBe(false);
    expect(boundsChanged(v1.bounds, v1.bounds)).toBe(false);
    expect(boundsChanged(v1.bounds, { min: [-32, 0, -32], max: [32, 28.9, 32] })).toBe(false); // 0.1 mm는 잡음
    expect(boundsChanged(v1.bounds, v2.bounds)).toBe(true);
  });

  it('remaps the model asset id, drops removed part ids, removes what loses every target, and lists each one', () => {
    const s = project();
    const sc = s.scenes[1]!;
    const tracks = [
      createAnimationTrack({ id: 'a-whole', kind: 'assemble', durationFrames: 30, targetIds: [] }), // 모델 전체 — 그대로
      createAnimationTrack({ id: 'a-some', kind: 'highlight', durationFrames: 30, targetIds: ['000', '200', 'submodel:2'] }), // 일부만 잃는다
      createAnimationTrack({ id: 'a-gone', kind: 'highlight', name: 'Top', durationFrames: 30, targetIds: ['step:3'] }), // 다 잃는다 → 통째로
      createAnimationTrack({ id: 'a-keys', kind: 'keyframes', name: 'Hide', durationFrames: 30, targetIds: ['200'], keyframes: [{ targetId: '200', property: 'visible', frame: 0, value: false, easing: 'linear' }] }),
      createAnimationTrack({ id: 'a-xray', kind: 'keyframes', name: 'X-ray', durationFrames: 30, targetIds: [], keyframes: [{ targetId: ALL_PARTS, property: 'opacity', frame: 0, value: 0.3, easing: 'linear' }] }),
    ];
    let snap: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: tracks } : x)) };
    const l1 = addPartLabel(snap, sc.startFrame, ['000'], 'Stays'); if (!l1.ok) throw new Error('label');
    const l2 = addPartLabel(l1.snapshot, sc.startFrame + 100, ['300'], 'Goes'); if (!l2.ok) throw new Error('label');
    snap = l2.snapshot;
    expect(validateSnapshot(snap).ok).toBe(true);

    const { snapshot: out, report } = swapModel(snap, 'old', 'fresh', v1, v2);
    expect(validateSnapshot(out).ok).toBe(true);
    expect(out.assets.filter((a) => a.kind === 'model')).toEqual([{ id: 'fresh', kind: 'model' }]);
    expect(out.scenes.filter((x) => x.kind === 'model').every((x) => x.assetRefs.includes('fresh') && !x.assetRefs.includes('old'))).toBe(true);
    const after = out.scenes.find((x) => x.id === sc.id)!.animationTracks;
    expect(after.map((a) => a.id)).toEqual(['a-whole', 'a-some', 'a-xray']);
    expect(after.find((a) => a.id === 'a-some')!.targetIds).toEqual(['000']);
    expect(report.removed).toEqual([
      { kind: 'animation', id: 'a-some', name: 'Highlight', sceneId: sc.id, sceneName: sc.name, targets: ['200', 'submodel:2'], whole: false },
      { kind: 'animation', id: 'a-gone', name: 'Top', sceneId: sc.id, sceneName: sc.name, targets: ['step:3'], whole: true },
      { kind: 'animation', id: 'a-keys', name: 'Hide', sceneId: sc.id, sceneName: sc.name, targets: ['200'], whole: true },
      { kind: 'label', id: l2.clipId, name: 'Goes', sceneId: sc.id, sceneName: sc.name, targets: ['300'], whole: true },
    ]);
    const labels = out.tracks.flatMap((t) => t.clips).filter((c) => c.targetIds.length);
    expect(labels.map((c) => c.id)).toEqual([l1.clipId]);
    expect(report.parts).toEqual({ before: 48, after: 17, gone: 32, added: 1 });
    expect(report.bounds.changed).toBe(true);
    // 원래 스냅샷은 바꾸지 않는다
    expect(snap.assets.some((a) => a.id === 'old')).toBe(true);
  });

  it('warns about scenes with saved camera keyframes when the model size changes, and says when the new model would be cut off', () => {
    const s = project(); const sc = s.scenes[0]!;
    const fixed = materializeCamera(s, sc.id, v1.bounds!); if (!fixed.ok) throw new Error('camera');
    // 같은 크기면 알릴 것이 없다
    expect(swapModel(fixed.snapshot, 'old', 'fresh', v1, { ...v1 }).report.camera).toEqual([]);
    const smaller = swapModel(fixed.snapshot, 'old', 'fresh', v1, v2).report.camera;
    expect(smaller).toEqual([{ sceneId: sc.id, name: sc.name, keyframes: fixed.snapshot.scenes[0]!.cameraTrack.keyframes.length, cutOff: false }]);
    const huge: SwapModel = { bounds: { min: [-400, 0, -400], max: [400, 600, 400] }, instances: v1.instances };
    expect(swapModel(fixed.snapshot, 'old', 'fresh', v1, huge).report.camera[0]!.cutOff).toBe(true);
    // 프리셋 카메라(키프레임 없음)는 알리지 않는다
    expect(swapModel(s, 'old', 'fresh', v1, huge).report.camera).toEqual([]);
    // 예전 버전을 읽을 수 없으면(지워졌다) 비교는 모르고, 저장한 카메라가 있는 장면은 모두 알린다
    const unknown = swapModel(fixed.snapshot, 'old', 'fresh', null, v1).report;
    expect(unknown.parts).toEqual({ before: null, after: 48, gone: null, added: null });
    expect(unknown.camera).toHaveLength(1);
  });

  it('reusing a file row that is already in the list does not add it twice', () => {
    const s = project();
    const both = { ...s, assets: [...s.assets, { id: 'fresh', kind: 'model' as const }] };
    expect(swapModel(both, 'old', 'fresh', v1, v1).snapshot.assets.filter((a) => a.kind === 'model')).toEqual([{ id: 'fresh', kind: 'model' }]);
  });
});
