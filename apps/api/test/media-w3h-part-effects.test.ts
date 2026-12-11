// 부품 숨기기 · X-ray · 라벨 (ML-102): 효과 애니메이션(스키마의 keyframes 종류 그대로) · evaluate의 보임 · 불투명도 상태 · 라벨 선의 화면 위치 · 상자 놓기 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import {
  ALL_PARTS, PART_EFFECT_CONFIG, addPartEffect, addPartLabel, anchorOf, buildProjectFromTemplate, createAnimationTrack, evaluate, isLabel, labelBox, leaderLine, leaderPx,
  partEffectOf, previewBadge, projectPoint, resolveTargets, safeZoneEdges, safeZoneRect, sceneFrameView, updatePartEffect, updatePartLabel, validateSnapshot,
  type CameraPose, type EvalContext, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { gridModel } from './media-scene-fixture';

const project = (): ProjectSnapshot =>
  buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Elephant', creator: 'Mira', partCount: 48 }).snapshot;
const ctx: EvalContext = { models: { m: gridModel() } };
/** 장면 하나(첫 장면)의 애니메이션을 바꾼 스냅샷 */
const withTracks = (s: ProjectSnapshot, tracks: ProjectSnapshot['scenes'][number]['animationTracks']): ProjectSnapshot =>
  ({ ...s, scenes: s.scenes.map((sc, i) => (i === 0 ? { ...sc, animationTracks: tracks } : sc)) });
const ok = <T>(r: { ok: true; value: T } | { ok: false }) => { if (!r.ok) throw new Error('rejected'); return r.value; };
const pos = (id: string): Vec3 => { const t = gridModel().instances.find((i) => i.id === id)!.transform!; return [t[12]!, t[13]!, t[14]!]; };

describe('hide and X-ray as keyframes animations', () => {
  it('hide needs a target, keeps the schema valid and hides only those parts while it runs', () => {
    // 30초 — 첫 장면(4.5초)에 새 효과(기본 길이)가 10프레임부터 들어간다 (쇼케이스 첫 장면은 20초에 3초)
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Elephant', creator: 'Mira', partCount: 48, durationS: 30 }).snapshot; const sc = s.scenes[0]!;
    expect(addPartEffect(s, sc.id, 'hide', 0, [])).toEqual({ ok: false, reason: 'out-of-range' }); // 모델 전체를 숨기면 장면이 빈다
    const r = addPartEffect(s, sc.id, 'hide', 10, ['000', 'submodel:2']);
    const tracks = ok(r); const a = tracks[tracks.length - 1]!;
    expect(a).toMatchObject({ kind: 'keyframes', name: 'Hide', startFrame: 10, targetIds: ['000', 'submodel:2'] });
    expect(a.keyframes.map((k) => [k.targetId, k.property, k.value])).toEqual([['000', 'visible', false], ['submodel:2', 'visible', false]]);
    expect(partEffectOf(a)).toBe('hide');
    const next = withTracks(s, tracks);
    expect(validateSnapshot(next).ok).toBe(true);
    const during = evaluate(next, 20, ctx)!.model!.instances;
    const hidden = Object.entries(during).filter(([, x]) => !x.visible).map(([id]) => id).sort();
    const expected = resolveTargets(gridModel(), ['000', 'submodel:2']).map((i) => i.id).sort();
    expect(hidden).toEqual(expected);
    expect(Object.values(during).every((x) => x.opacity === undefined)).toBe(true);
    // 앞 · 끝에서는 원래 모습 (끝 프레임 = start + duration - 1)
    expect(evaluate(next, 9, ctx)!.model!.instances).toEqual({});
    expect(evaluate(next, a.startFrame + a.durationFrames - 1, ctx)!.model!.instances).toEqual({});
  });

  it('X-ray with no target covers the whole model through ALL_PARTS and carries the opacity to the viewer', () => {
    const s = project(); const sc = s.scenes[0]!;
    const tracks = ok(addPartEffect(s, sc.id, 'xray', 0, []));
    const a = tracks[0]!;
    expect(a.targetIds).toEqual([]);
    expect(a.keyframes).toEqual([{ targetId: ALL_PARTS, property: 'opacity', frame: 0, value: PART_EFFECT_CONFIG.xrayOpacity, easing: 'linear' }]);
    expect(resolveTargets(gridModel(), [ALL_PARTS])).toHaveLength(48);
    const next = withTracks(s, tracks);
    expect(validateSnapshot(next).ok).toBe(true);
    const f = evaluate(next, 5, ctx)!;
    const states = Object.values(f.model!.instances);
    expect(states).toHaveLength(48);
    expect(states.every((x) => x.visible && x.opacity === PART_EFFECT_CONFIG.xrayOpacity)).toBe(true);
    // 뷰어로 가는 값도 같다 (미리보기 · 내보내기 공통 sceneFrameView)
    expect(Object.values(sceneFrameView(f)!.instances!).every((x) => x.opacity === PART_EFFECT_CONFIG.xrayOpacity)).toBe(true);
    expect(previewBadge(next, f, null)).toEqual({ kind: 'xray', parts: 48 });
  });

  it('hide wins over X-ray on the same part, and two X-rays keep the more see-through one', () => {
    const s = project(); const sc = s.scenes[0]!;
    const base = { startFrame: 0, durationFrames: 60 };
    const tracks = [
      createAnimationTrack({ id: 'x1', kind: 'keyframes', ...base, targetIds: [], keyframes: [{ targetId: ALL_PARTS, property: 'opacity', frame: 0, value: 0.5, easing: 'linear' }] }),
      createAnimationTrack({ id: 'x2', kind: 'keyframes', ...base, targetIds: ['001'], keyframes: [{ targetId: '001', property: 'opacity', frame: 0, value: 0.2, easing: 'linear' }] }),
      createAnimationTrack({ id: 'h', kind: 'keyframes', ...base, targetIds: ['002'], keyframes: [{ targetId: '002', property: 'visible', frame: 0, value: false, easing: 'linear' }] }),
    ];
    const next = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: tracks } : x)) };
    const i = evaluate(next, 10, ctx)!.model!.instances;
    expect(i['000']).toMatchObject({ visible: true, opacity: 0.5 });
    expect(i['001']).toMatchObject({ visible: true, opacity: 0.2 });
    expect(i['002']!.visible).toBe(false);
  });

  it('changing the effect rewrites the keyframes, keeps the name in step, clamps the opacity and refuses hiding the whole model', () => {
    const s = project(); const sc = s.scenes[0]!;
    const tracks = ok(addPartEffect(s, sc.id, 'xray', 0, ['step:1']));
    const s2 = withTracks(s, tracks); const id = tracks[0]!.id;
    const toHide = ok(updatePartEffect(s2, sc.id, id, { effect: 'hide' }))[0]!;
    expect(toHide).toMatchObject({ name: 'Hide', targetIds: ['step:1'] });
    expect(partEffectOf(toHide)).toBe('hide');
    const faint = ok(updatePartEffect(s2, sc.id, id, { opacity: 0 }))[0]!;
    expect(faint.keyframes[0]!.value).toBe(PART_EFFECT_CONFIG.xrayRange.min);
    expect(updatePartEffect(withTracks(s, [{ ...tracks[0]!, targetIds: [] }]), sc.id, id, { effect: 'hide' })).toEqual({ ok: false, reason: 'out-of-range' });
    // 손으로 만든 다른 키프레임 애니메이션(회전 등)은 효과가 아니다
    expect(partEffectOf(createAnimationTrack({ id: 'k', kind: 'keyframes', durationFrames: 10, keyframes: [{ targetId: '000', property: 'offset', frame: 0, value: [0, 1, 0], easing: 'linear' }] }))).toBeNull();
    expect(updatePartEffect(s2, sc.id, 'nope', { opacity: 0.5 })).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('label anchors', () => {
  const pose: CameraPose = { position: [0, 0, 500], target: [0, 0, 0], fov: 40 };
  it('projects like the viewer camera: the target is the centre, +x is right, +y is up, behind the camera is null', () => {
    expect(projectPoint(pose, '1:1', [0, 0, 0])).toEqual({ x: 0.5, y: 0.5 });
    const r = projectPoint(pose, '1:1', [50, 0, 0])!; const u = projectPoint(pose, '1:1', [0, 50, 0])!;
    expect(r.x).toBeGreaterThan(0.5); expect(r.y).toBeCloseTo(0.5);
    expect(u.y).toBeLessThan(0.5); expect(u.x).toBeCloseTo(0.5);
    // 세로 화면에서는 같은 가로 거리가 더 멀리 간다 (가로 시야가 좁다)
    expect(projectPoint(pose, '9:16', [50, 0, 0])!.x).toBeGreaterThan(r.x);
    // 세로 시야각의 끝 = 화면 위 끝
    const top = Math.tan((20 * Math.PI) / 180) * 500;
    expect(projectPoint(pose, '1:1', [0, top, 0])!.y).toBeCloseTo(0, 6);
    expect(projectPoint(pose, '1:1', [0, 0, 900])).toBeNull();
    expect(anchorOf([], pose, '1:1')).toBeNull();
    expect(anchorOf([[-10, 0, 0], [10, 0, 0]], pose, '1:1')).toEqual({ x: 0.5, y: 0.5 });
  });

  it('draws the line from the nearest box edge, and not at all when the point is inside the box or off screen', () => {
    const box = { x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
    expect(leaderLine(box, { x: 0.6, y: 0.5 })).toEqual({ from: { x: 0.4, y: 0.2 }, to: { x: 0.6, y: 0.5 } });
    expect(leaderLine(box, { x: 0.2, y: 0.5 })).toEqual({ from: { x: 0.2, y: 0.2 }, to: { x: 0.2, y: 0.5 } });
    expect(leaderLine(box, { x: 0.2, y: 0.15 })).toBeNull();
    expect(leaderLine(box, { x: 1.2, y: 0.5 })).toBeNull();
    expect(leaderLine(box, null)).toBeNull();
    // 같은 비율의 두께: 미리보기(작은 상자)와 1080 출력이 같아 보인다
    expect(leaderPx({ width: 1080, height: 1920 }).width / 1080).toBeCloseTo(leaderPx({ width: 540, height: 960 }).width / 540);
  });

  it('puts a new label box beside the part and always inside the safe zone (9:16 has a tall caption area)', () => {
    for (const anchor of [{ x: 0.9, y: 0.05 }, { x: 0.05, y: 0.95 }, { x: 0.5, y: 0.5 }, null]) {
      const b = labelBox('9:16', anchor);
      expect(safeZoneEdges('9:16', b)).toEqual([]);
      if (anchor && anchor.x > 0.5) expect(b.x + b.w).toBeLessThanOrEqual(anchor.x); // 오른쪽 점이면 왼쪽에
    }
    const z = safeZoneRect('9:16'); const mid = labelBox('9:16', { x: 0.3, y: 0.5 });
    expect(mid.y + mid.h).toBeLessThan(0.5); expect(mid.x).toBeGreaterThan(0.3); expect(mid.x).toBeGreaterThanOrEqual(z.x);
  });

  it('a label is a text clip with targets; evaluate points it at the part in this frame, follows the part when it moves, and drops the line when the part is hidden', () => {
    const s = project(); const sc = s.scenes[0]!;
    const r = addPartLabel(s, 0, ['000'], '  Trunk  ', { anchor: { x: 0.4, y: 0.6 }, color: '#ffffff' });
    if (!r.ok) throw new Error('rejected');
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    const track = r.snapshot.tracks.find((t) => t.id === r.trackId)!;
    const clip = track.clips.find((c) => c.id === r.clipId)!;
    expect(isLabel(clip)).toBe(true);
    expect(clip).toMatchObject({ type: 'text', targetIds: ['000'], text: { binding: 'custom', content: 'Trunk' }, startFrame: 0, durationFrames: PART_EFFECT_CONFIG.labelSeconds * s.fps });
    expect(addPartLabel(s, 0, [], 'x').ok).toBe(false);
    expect(addPartLabel(s, 0, ['000'], '   ').ok).toBe(false);

    const f = evaluate(r.snapshot, 30, ctx)!;
    const ov = f.overlays.find((o) => o.clipId === r.clipId)!;
    const anchor = projectPoint(f.camera!, s.aspect, pos('000'))!;
    expect(ov.leader).toEqual(leaderLine(clip.box!, anchor));
    expect(ov.leader!.to.x).toBeCloseTo(anchor.x, 9);
    // 글자만 있는 클립은 선이 없다 (leader 필드 자체가 없다)
    expect(f.overlays.filter((o) => o.clipId !== r.clipId).every((o) => !('leader' in o))).toBe(true);

    // 부품이 움직이면 (분해) 선 끝도 따라간다
    const moved = withTracks(r.snapshot, [createAnimationTrack({ id: 'ex', kind: 'explode', startFrame: 0, durationFrames: 60, targetIds: [], direction: 'above', distanceStuds: 3 })]);
    const fm = evaluate(moved, 30, ctx)!;
    const off = fm.model!.instances['000']!.offset;
    const to = projectPoint(fm.camera!, s.aspect, [pos('000')[0] + off[0], pos('000')[1] + off[1], pos('000')[2] + off[2]])!;
    expect(fm.overlays.find((o) => o.clipId === r.clipId)!.leader?.to.y).toBeCloseTo(to.y, 9);
    expect(to.y).toBeLessThan(anchor.y); // 위로 올라갔다

    // 가리키는 부품을 숨기면 선이 없다 · 모델 정보가 없으면 선이 없다
    const hid = withTracks(r.snapshot, ok(addPartEffect(r.snapshot, sc.id, 'hide', 0, ['000'])));
    expect(evaluate(hid, 30, ctx)!.overlays.find((o) => o.clipId === r.clipId)!.leader).toBeNull();
    expect(evaluate(r.snapshot, 30, {})!.overlays.find((o) => o.clipId === r.clipId)!.leader).toBeNull();
  });

  it('edits a label’s text and target, and refuses to empty them', () => {
    const r = addPartLabel(project(), 0, ['000'], 'Trunk');
    if (!r.ok) throw new Error('rejected');
    const e = updatePartLabel(r.snapshot, r.clipId!, { text: 'Ear', targetIds: ['submodel:1'] });
    if (!e.ok) throw new Error('rejected');
    expect(e.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === r.clipId)).toMatchObject({ text: { content: 'Ear' }, targetIds: ['submodel:1'] });
    expect(updatePartLabel(r.snapshot, r.clipId!, { targetIds: [] })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(updatePartLabel(r.snapshot, r.clipId!, { text: ' ' })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(updatePartLabel(r.snapshot, 'missing', { text: 'x' })).toEqual({ ok: false, reason: 'not-found' });
  });
});
