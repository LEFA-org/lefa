// Wave 2 · 3을 합친 뒤의 스냅샷 (DB 없음): 숨기기 · X-ray · 라벨(W3-H) · 부품 묶음 회전(W3-E) · 브랜드(W3-A) · 비율별 자리(W2-3) · 얹은 것(W1)이
// 한 스냅샷에 함께 있어도 migrateSnapshot → validateSnapshot → evaluate를 두 비율에서 그대로 지나간다. 얼린 내보내기 판(freezeSnapshot)도 브랜드 · 자리를 지킨다
import { describe, expect, it } from 'vitest';
import { freezeSnapshot } from '../src/lib/media-export-jobs';
import {
  ALL_PARTS, addElement, addPartEffect, addPartLabel, buildProjectFromTemplate, createAnimationTrack, evaluate, isLabel, migrateSnapshot, partEffectOf, validateSnapshot,
  type EvalContext, type MediaAspect, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { applyBrand } from '../src/lib/media-scene/brand';
import { validateBrandData, DEFAULT_BRAND, type AppliedBrand } from '../src/lib/media-scene/brand-data';
import { groupRotationOf, groupRotationPatch } from '../src/lib/media-scene/group-rotation';
import { reflowSnapshot, setAspectBox } from '../src/lib/media-scene/reflow';
import { gridModel } from './media-scene-fixture';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const ctx: EvalContext = { models: { m: gridModel() } };
const brand = (): AppliedBrand => {
  const v = validateBrandData({ ...DEFAULT_BRAND, colors: ['#F2C94C'], handle: '@brickmaker', outro: 'Instructions on Lefa' });
  if (!v.ok) throw new Error('bad brand');
  return { presetId: '7d4f4c2e-6a59-4d36-9d1e-1f1d2b0f6a11', name: 'Yellow brand', data: v.data, logoAssetId: 'logo' };
};

/** 한 스냅샷에 W1 · W2-3 · W3-A · W3-E · W3-H가 만든 것을 다 담는다 */
function everything(): { s: ProjectSnapshot; overlayId: string; labelId: string } {
  let s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, logoAssetId: 'logo', title: 'Elephant', creator: 'Mira', partCount: 48 }).snapshot;
  const b = applyBrand(s, brand(), 'unchanged'); if (!b.ok) throw new Error(b.reason); s = b.snapshot;
  const el = addElement(s, { shape: 'rect', name: 'Badge' }); s = take(el);
  const overlayId = el.clipId!;
  s = take(setAspectBox(s, overlayId, '16:9', { x: 0.7, y: 0.1, w: 0.2, h: 0.2 }));
  const sc = s.scenes.find((x) => x.kind === 'model')!;
  const hide = addPartEffect(s, sc.id, 'hide', 0, ['000']); if (!hide.ok) throw new Error('hide');
  s = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: hide.value } : x)) };
  const xray = addPartEffect(s, sc.id, 'xray', 0, []); if (!xray.ok) throw new Error('xray');
  const turn = createAnimationTrack({ id: 'turn', startFrame: 0, durationFrames: 30, targetIds: ['submodel:1'], easing: 'linear', ...groupRotationPatch({ axis: 'y', degrees: 90 }) });
  s = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: [...xray.value, turn] } : x)) };
  const label = addPartLabel(s, sc.startFrame, ['001'], 'Trunk'); s = take(label);
  const labelId = label.clipId!;
  s = take(setAspectBox(s, labelId, '1:1', { x: 0.1, y: 0.1, w: 0.3, h: 0.1 }));
  return { s, overlayId, labelId };
}

describe('wave 2 + 3 in one snapshot', () => {
  it('keeps every part through migrate → validate → evaluate in two aspects', () => {
    const { s, overlayId, labelId } = everything();
    const sc = s.scenes.find((x) => x.kind === 'model')!;
    const tracks = sc.animationTracks;
    // W3-H 효과와 W3-E 회전은 같은 keyframes 종류 — 서로 헷갈리지 않는다
    expect(tracks.map((a) => [partEffectOf(a), groupRotationOf(a)?.axis ?? null]).filter(([e, r]) => e || r)).toEqual([['hide', null], ['xray', null], [null, 'y']]);
    expect(tracks.find((a) => partEffectOf(a) === 'xray')!.keyframes[0]!.targetId).toBe(ALL_PARTS);
    const label = s.tracks.flatMap((t) => t.clips).find((c) => c.id === labelId)!;
    expect(isLabel(label) && label.targetIds).toEqual(['001']);
    expect(s.brand?.presetId).toBe(brand().presetId);

    // 저장 → 읽기 (JSON), 지금 판은 그대로 · 예전 판(v1, 비율별 자리 없음)도 트랙을 잃지 않는다
    const stored = JSON.parse(JSON.stringify(s)) as ProjectSnapshot;
    expect(migrateSnapshot(stored)).toBe(stored);
    const v1 = JSON.parse(JSON.stringify({ ...stored, schemaVersion: 1, tracks: stored.tracks.map((t) => ({ ...t, clips: t.clips.map(({ boxes: _b, ...c }) => c) })) }));
    const up = migrateSnapshot(v1) as ProjectSnapshot;
    expect(up.scenes).toEqual(stored.scenes);
    expect(up.brand).toEqual(stored.brand);
    expect(up.tracks.flatMap((t) => t.clips).find((c) => c.id === labelId)!.targetIds).toEqual(['001']);

    const v = validateSnapshot(stored);
    expect(v.ok ? v.warnings.filter((i) => i.severity === 'error') : v.issues).toEqual([]);
    if (!v.ok) return;
    expect(v.snapshot).toEqual(stored);

    for (const aspect of ['9:16', '16:9'] as MediaAspect[]) {
      const view = reflowSnapshot(v.snapshot, aspect);
      expect(validateSnapshot(view).ok, aspect).toBe(true);
      const f = evaluate(view, sc.startFrame + 10, ctx)!;
      const inst = Object.entries(f.model!.instances);
      // 숨긴 부품은 보이지 않고, 나머지는 X-ray 불투명도, 회전한 묶음은 제자리에서 돈다
      expect(inst.find(([id]) => id === '000')![1].visible, aspect).toBe(false);
      expect(inst.filter(([id]) => id !== '000').every(([, x]) => x.visible && typeof x.opacity === 'number'), aspect).toBe(true);
      const overlay = f.overlays.find((o) => o.clipId === overlayId)!;
      expect(overlay.kind, aspect).toBe('shape');
      if (aspect === '16:9') expect(overlay.box, aspect).toEqual({ x: 0.7, y: 0.1, w: 0.2, h: 0.2 });
      const lab = f.overlays.find((o) => o.clipId === labelId)!;
      expect(lab.text, aspect).toBe('Trunk');
      expect(lab.leader, aspect).not.toBeUndefined();
    }
  });

  it('the frozen export snapshot keeps the brand, the places per aspect and the effect tracks', () => {
    const { s, overlayId } = everything();
    const fz = freezeSnapshot(JSON.parse(JSON.stringify(s)));
    if (!fz.ok) throw new Error(fz.error);
    expect(fz.snapshot.brand).toEqual(s.brand);
    expect(fz.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === overlayId)!.boxes).toEqual({ '16:9': { x: 0.7, y: 0.1, w: 0.2, h: 0.2 } });
    expect(fz.snapshot.scenes).toEqual(s.scenes);
    expect(JSON.parse(fz.json)).toEqual(fz.snapshot);
  });
});
