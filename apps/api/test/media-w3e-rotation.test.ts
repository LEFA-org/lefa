// ML-117 부품 묶음 회전: 저장 칸 어댑터 · 한 덩어리 회전(부품 사이 거리 유지) · 끝에서 원래 자리 · 결정성 · 다른 종류로 돌아가기 (DB 없음)
import { describe, expect, it } from 'vitest';
import {
  addAnimation, animationKindPatch, createAnimationTrack, emptySnapshot, evaluate, updateAnimation, validateSnapshot,
  type AnimationTrack, type EvalContext, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { DEFAULT_GROUP_ROTATION, GROUP_ROTATION_NAME, groupRotationOf, groupRotationPatch, leaveGroupRotationPatch, setGroupRotation } from '../src/lib/media-scene/group-rotation';
import { gridModel } from './media-scene-fixture';

const model = gridModel();
const ctx: EvalContext = { models: { m: model } };
/** 3D 장면 하나(5초 · 30fps)에 트랙 하나 */
function project(track: Partial<AnimationTrack> = {}): ProjectSnapshot {
  const s = emptySnapshot({ aspect: '1:1', fps: 30, seconds: 5 });
  const a = createAnimationTrack({ id: 'rot', startFrame: 0, durationFrames: 121, targetIds: ['submodel:1'], easing: 'linear', ...groupRotationPatch({ axis: 'y', degrees: 360 }), ...track });
  return { ...s, assets: [{ id: 'm', kind: 'model' }], scenes: s.scenes.map((sc) => ({ ...sc, kind: 'model' as const, assetRefs: ['m'], animationTracks: [a] })) };
}
/** 부품의 지금 원점 = 원래 원점 + offset (뷰어는 부품 원점에서 돌리고 offset만큼 옮긴다) */
function placed(s: ProjectSnapshot, frame: number): Map<string, Vec3> {
  const st = evaluate(s, frame, ctx)!.model!.instances; const out = new Map<string, Vec3>();
  for (const i of model.instances) {
    const t = i.transform!; const o = st[i.id]?.offset ?? [0, 0, 0];
    out.set(i.id, [t[12]! + o[0], t[13]! + o[1], t[14]! + o[2]]);
  }
  return out;
}
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('group rotation adapter', () => {
  it('reads and writes the rotation through the existing track fields (no new schema field)', () => {
    expect(groupRotationOf({ keyframes: [], ...groupRotationPatch({ axis: 'x', degrees: -90 }) })).toEqual({ axis: 'x', degrees: -90 });
    expect(groupRotationOf({ kind: 'keyframes', keyframes: [], direction: 'below', spinDeg: 45 })).toEqual({ axis: 'y', degrees: -45 });
    expect(groupRotationOf({ kind: 'assemble', keyframes: [], direction: 'above', spinDeg: 90 })).toBeNull();
    expect(groupRotationOf({ kind: 'keyframes', keyframes: [{ targetId: 'a', property: 'offset', frame: 0, value: [0, 0, 0], easing: 'linear' }], direction: 'above', spinDeg: 0 })).toBeNull();
    expect(groupRotationPatch({ axis: 'z', degrees: 5000 }).spinDeg).toBe(720);
    expect(validateSnapshot(project()).ok).toBe(true);
  });

  it('turns an animation into a rotation and back in one scene update each', () => {
    const s0 = emptySnapshot({ aspect: '1:1', fps: 30, seconds: 5 });
    let s: ProjectSnapshot = { ...s0, assets: [{ id: 'm', kind: 'model' }], scenes: s0.scenes.map((sc) => ({ ...sc, kind: 'model' as const, assetRefs: ['m'] })) };
    const add = addAnimation(s, 'scene-1', 'assemble', 0); expect(add.ok).toBe(true); if (!add.ok) return;
    s = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, animationTracks: add.value })) };
    const r = setGroupRotation(s, 'scene-1', add.id!, {}); expect(r.ok).toBe(true); if (!r.ok) return;
    const a = r.value[0]!;
    expect(groupRotationOf(a)).toEqual(DEFAULT_GROUP_ROTATION); expect(a.name).toBe(GROUP_ROTATION_NAME); expect(a.keyframes).toEqual([]);
    s = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, animationTracks: r.value })) };
    const r2 = setGroupRotation(s, 'scene-1', a.id, { axis: 'z', degrees: 90 }); expect(r2.ok && groupRotationOf(r2.value[0]!)).toEqual({ axis: 'z', degrees: 90 });
    expect(setGroupRotation(s, 'scene-1', 'nope', {})).toEqual({ ok: false, reason: 'not-found' });
    expect(setGroupRotation(s, 'scene-1', a.id, { degrees: Number.NaN })).toEqual({ ok: false, reason: 'out-of-range' });
    const locked = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, animationTracks: [{ ...a, locked: true }] })) };
    expect(setGroupRotation(locked, 'scene-1', a.id, { degrees: 10 })).toEqual({ ok: false, reason: 'locked' });
    // 조립으로 돌아가면 돌기는 0, 이름은 조립의 기본 이름
    const back = updateAnimation(s, 'scene-1', a.id, { ...animationKindPatch(a, 'assemble'), ...leaveGroupRotationPatch(a, 'assemble') });
    expect(back.ok && back.value[0]).toMatchObject({ kind: 'assemble', spinDeg: 0, name: 'Build up', direction: 'above' });
    expect(leaveGroupRotationPatch(back.ok ? back.value[0]! : a, 'explode')).toEqual({});
  });
});

describe('group rotation evaluation', () => {
  const s = project();
  it('moves the group as one rigid piece about its centre: distances inside the group stay, the rest stays put', () => {
    const rest = placed(s, 0); const mid = placed(s, 30); // 90°
    const group = model.instances.filter((i) => i.submodel === 1).map((i) => i.id);
    const others = model.instances.filter((i) => i.submodel !== 1).map((i) => i.id);
    for (const a of group) for (const b of group) expect(dist(mid.get(a)!, mid.get(b)!)).toBeCloseTo(dist(rest.get(a)!, rest.get(b)!), 6);
    for (const id of others) expect(mid.get(id)).toEqual(rest.get(id));
    const st = evaluate(s, 30, ctx)!.model!.instances;
    expect(Object.keys(st).sort()).toEqual([...group].sort());
    // 위 축 90°: 높이는 그대로, 부품이 실제로 움직였다
    for (const id of group) expect(mid.get(id)![1]).toBeCloseTo(rest.get(id)![1], 6);
    expect(group.some((id) => dist(mid.get(id)!, rest.get(id)!) > 1)).toBe(true);
    // 묶음 가운데는 그 자리 (원점 상자 가운데: x 0, z -16)
    const centre = (m: Map<string, Vec3>) => { const ps = group.map((id) => m.get(id)!); return [0, 2].map((k) => (Math.min(...ps.map((p) => p[k]!)) + Math.max(...ps.map((p) => p[k]!))) / 2); };
    expect(centre(mid)[0]).toBeCloseTo(centre(rest)[0]!, 6); expect(centre(mid)[1]).toBeCloseTo(centre(rest)[1]!, 6);
  });

  it('the angle follows the timing: half way through a 360° linear turn is 180°, and the last frame is the original model', () => {
    const half = evaluate(s, 60, ctx)!.model!.instances;
    const q = Object.values(half)[0]!.rotation; expect(Math.abs(q[1])).toBeCloseTo(1, 6); // 180° 위 축
    expect(evaluate(s, 120, ctx)!.model!.instances).toEqual({});
    expect(evaluate(s, 149, ctx)!.model!.instances).toEqual({});
    expect(evaluate(project({ spinDeg: 0 }), 30, ctx)!.model!.instances).toEqual({});
  });

  it('is deterministic: every frame is the same whether you scrub or play from the start', () => {
    const fresh = () => project();
    const played = Array.from({ length: 150 }, (_, f) => evaluate(fresh(), f, ctx)!.model!.instances);
    for (const f of [119, 3, 77, 30, 0, 60]) expect(evaluate(fresh(), f, { models: { m: gridModel() } })!.model!.instances).toEqual(played[f]);
  });

  it('a negative angle turns the other way, and the x axis tips the group', () => {
    const cw = evaluate(project({ ...groupRotationPatch({ axis: 'y', degrees: -360 }) }), 30, ctx)!.model!.instances;
    const ccw = evaluate(s, 30, ctx)!.model!.instances;
    const id = Object.keys(ccw)[0]!;
    expect(cw[id]!.rotation[1]).toBeCloseTo(-ccw[id]!.rotation[1], 6);
    const tip = placed(project({ ...groupRotationPatch({ axis: 'x', degrees: 360 }) }), 30); const rest = placed(s, 0);
    expect(model.instances.filter((i) => i.submodel === 1).some((i) => Math.abs(tip.get(i.id)![1] - rest.get(i.id)![1]) > 1)).toBe(true);
  });
});
