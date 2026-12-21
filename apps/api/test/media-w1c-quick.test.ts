// Media Lab v2 · Quick Create 빈 곳 (W1C, DB 없음): 크기 글자(모델 상자 · 직접 입력 · 단위), 비율 바꾸기 · 다른 비율 내보내기의 글자 reflow,
// 스토리보드 장면 더하기 · 복제 · 지우기 · 길이 · 장면 설정, "Blank" 목적
import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS } from '../src/lib/media-scene/schema';
import {
  addQuickScene, duplicateQuickScene, maxSceneSeconds, previewTemplateSwitch, removeQuickScene, renameQuickScene, sceneMotionOf, sceneSeconds, setAspect, setLength, setMusic,
  setQuickSceneLength, setSceneCamera, setSceneMotion, setSceneSource, setShown, setSize, setSizeUnit, shownBindings, typeSize,
} from '../src/lib/media-quick';
import {
  availableBindings, buildProjectFromTemplate, convertSize, evaluate, modelSize, projectModelBounds, safeZoneEdges, safeZoneRect, sizedWork, sortedScenes, validateSnapshot,
  type Box, type MediaAspect, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { reflowSnapshot, reflowTextBox, reflowTextBoxes } from '../src/lib/media-scene/reflow';
import { boxLines, lineHeightFrac, textBox } from '../src/lib/media-scene/text-edit';
import { checkInput } from '../src/lib/media-export/from-snapshot';
import { gridModel } from './media-scene-fixture';

const base = (aspect: MediaAspect = '9:16') => buildProjectFromTemplate('cinematic-reveal', { aspect, hasModel: true, modelAssetId: 'm1', photos: ['p1'], title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 812, buildFirst: true }).snapshot; // 보여주기용 조립(장면 셋) — 단계 없는 모델의 기본은 외관 몽타주 (영상 연출 3.5)
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); if (!v.ok) throw new Error(JSON.stringify(v.issues.slice(0, 3))); return v; };
const model = gridModel(); // 64 × 28.8 × 64 mm
const ctx = { models: { m1: model } };
const textAt = (s: ProjectSnapshot, frame: number, c: { models?: typeof ctx.models } = {}) => evaluate(s, frame, c)!.overlays.map((o) => o.text);
const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
/** 그 바인딩의 마지막 글자 (Reveal 장면의 제목 · 창작자) */
const lastText = (s: ProjectSnapshot, b: string) => textClips(s).filter((c) => c.text?.binding === b).sort((x, y) => x.startFrame - y.startFrame).at(-1)!;

describe('size text (ML-019)', () => {
  it('measures the model box: longer side, shorter side, height, rounded to the unit', () => {
    expect(modelSize(model.bounds, 'cm')).toEqual({ length: 6.4, width: 6.4, height: 2.9, unit: 'cm' });
    expect(modelSize(model.bounds, 'studs')).toEqual({ length: 8, width: 8, height: 4, unit: 'studs' });
    expect(modelSize({ min: [0, 0, 0], max: [100, 50, 300] }, 'mm')).toEqual({ length: 300, width: 100, height: 50, unit: 'mm' });
    expect(modelSize({ min: [0, 0, 0], max: [254, 25.4, 127] }, 'in')).toEqual({ length: 10, width: 5, height: 1, unit: 'in' });
    expect(modelSize({ min: [0, 0, 0], max: [0, 10, 10] }, 'cm')).toBeNull(); // 빈 상자
    expect(convertSize({ length: 10, width: 5, height: 1, unit: 'in' }, 'cm')).toEqual({ length: 25.4, width: 12.7, height: 2.5, unit: 'cm' });
  });

  it('shows the measured size in preview and export alike, and hides it without a model or typed value', () => {
    const s = take(setShown(base(), 'dimensions', true));
    const end = s.durationFrames - 1;
    expect(textAt(s, end)).not.toContainEqual(expect.stringContaining('×')); // 모델 정보가 없으면 숨는다 — 지어내지 않는다
    expect(textAt(s, end, ctx)).toContain('6.4 × 6.4 × 2.9 cm');
    // 단위를 바꾸면 같은 상자를 그 단위로
    const studs = take(setSizeUnit(s, 'studs'));
    expect(textAt(studs, end, ctx)).toContain('8 × 8 × 4 studs');
    expect(projectModelBounds(s, ctx.models)).toBe(model.bounds);
    expect(availableBindings(sizedWork(s.work, model.bounds)).dimensions).toBe(true);
    valid(studs);
  });

  it('a typed size wins over the model; clearing it goes back to the model; partial input keeps the model value', () => {
    let s = take(setShown(base(), 'dimensions', true));
    const end = s.durationFrames - 1;
    s = take(setSize(s, { length: 30, width: 0, height: 0 }));
    expect(s.work.dimensions).toEqual({ length: 30, width: 0, height: 0, unit: 'cm' });
    expect(textAt(s, end, ctx)).toContain('6.4 × 6.4 × 2.9 cm'); // 셋이 다 차기 전에는 모델 값
    s = take(setSize(s, { length: 30, width: 12.34, height: 20 }));
    expect(textAt(s, end, ctx)).toContain('30 × 12.3 × 20 cm');
    expect(textAt(s, end)).toContain('30 × 12.3 × 20 cm'); // 모델 없이도
    // 단위를 바꾸면 같은 크기로 바꿔 적는다
    expect(take(setSizeUnit(s, 'mm')).work.dimensions).toEqual({ length: 300, width: 123, height: 200, unit: 'mm' });
    s = take(setSize(s, null));
    expect(s.work.dimensions).toEqual({ length: 0, width: 0, height: 0, unit: 'cm' });
    expect(textAt(s, end, ctx)).toContain('6.4 × 6.4 × 2.9 cm');
    expect(setSize(s, { length: Number.NaN, width: -1, height: 5 }).ok && take(setSize(s, { length: Number.NaN, width: -1, height: 5 })).work.dimensions).toEqual({ length: 0, width: 0, height: 5, unit: 'cm' });
    valid(s);
  });

  it('typing all three values turns the size text on in the same step', () => {
    const s = base();
    expect(shownBindings(s).dimensions).toBe(false);
    const half = take(typeSize(s, { length: 10, width: 0, height: 0 }));
    expect(shownBindings(half).dimensions).toBe(false);
    const full = take(typeSize(half, { length: 10, width: 8, height: 6 }));
    expect(shownBindings(full).dimensions).toBe(true);
    expect(textAt(full, full.durationFrames - 1)).toContain('10 × 8 × 6 cm');
    valid(full);
  });
});

describe('text reflow for another aspect (ML-023 · ML-110)', () => {
  it('keeps every text box inside the new safe zone, for every pair of aspects', () => {
    for (const from of ASPECTS) for (const to of ASPECTS) {
      let s = base(from);
      for (const b of ['part-count', 'dimensions'] as const) s = take(setShown(s, b, true));
      const r = reflowSnapshot(s, to);
      expect(r.aspect).toBe(to);
      for (const c of textClips(r)) expect(safeZoneEdges(to, c.box!), `${from} → ${to} ${c.id}`).toEqual([]);
      expect(valid(r).warnings.filter((w) => w.code === 'safe-zone')).toEqual([]);
    }
  });

  it('is deterministic, keeps line counts, and returns the same snapshot for the same aspect', () => {
    const s = base('9:16');
    expect(reflowSnapshot(s, '9:16')).toBe(s);
    expect(reflowSnapshot(s, '16:9')).toEqual(reflowSnapshot(s, '16:9'));
    const r = reflowSnapshot(s, '16:9');
    for (const c of textClips(s)) {
      const n = textClips(r).find((x) => x.id === c.id)!;
      expect(boxLines('16:9', n.box!, n.textStyle!.size)).toBe(boxLines('9:16', c.box!, c.textStyle!.size));
    }
  });

  it('keeps bottom text at the bottom, top text at the top, and the stack order without overlap', () => {
    const s = base('9:16');
    for (const to of ['16:9', '1:1', '4:5'] as MediaAspect[]) {
      const r = reflowSnapshot(s, to); const z = safeZoneRect(to);
      const title = lastText(r, 'title').box!;
      const creator = lastText(r, 'creator').box!;
      expect(creator.y + creator.h).toBeCloseTo(z.y + z.h, 9); // 둘째 줄은 아래 끝
      expect(title.y + title.h).toBeLessThanOrEqual(creator.y + 1e-9); // 제목은 그 위, 겹치지 않게
    }
    const top = textBox('9:16', 40, 1, 'top-right');
    const moved = reflowTextBox(top, 40, '9:16', '16:9'); const z = safeZoneRect('16:9');
    expect(moved.y).toBeCloseTo(z.y, 9); expect(moved.x + moved.w).toBeCloseTo(z.x + z.w, 9);
    expect(moved.h).toBeCloseTo(lineHeightFrac('16:9', 40), 9);
  });

  it('pushes stacked text apart, and if it can’t fit, still never leaves the safe zone', () => {
    const z = safeZoneRect('9:16'); const lh = lineHeightFrac('9:16', 120);
    // 아래쪽에 위아래로 붙은 큰 글자 넷 (같은 때)
    const items = [0, 1, 2, 3].map((i) => ({ id: `t${i}`, size: 120, startFrame: 0, durationFrames: 30, box: { x: z.x, y: z.y + z.h - (4 - i) * lh, w: z.w, h: lh } as Box }));
    for (const to of ['16:9', '1:1'] as MediaAspect[]) {
      const out = reflowTextBoxes(items, '9:16', to); const zz = safeZoneRect(to);
      for (const b of out) expect(safeZoneEdges(to, b)).toEqual([]);
      for (let i = 1; i < out.length; i++) expect(out[i]!.y).toBeGreaterThanOrEqual(out[i - 1]!.y - 1e-9); // 순서
      const fits = out.reduce((a, b) => a + b.h, 0) <= zz.h + 1e-9;
      if (fits) for (let i = 1; i < out.length; i++) expect(out[i]!.y).toBeGreaterThanOrEqual(out[i - 1]!.y + out[i - 1]!.h - 1e-9);
    }
    // 같은 때 보이지 않는 글자는 서로 밀지 않는다
    const apart = items.map((x, i) => ({ ...x, startFrame: i * 30 }));
    const solo = reflowTextBoxes(apart, '9:16', '16:9');
    apart.forEach((x, i) => expect(solo[i]).toEqual(reflowTextBox(x.box, x.size, '9:16', '16:9')));
  });

  it('Quick’s aspect switch and the export check use the same reflow', () => {
    const s = base('9:16');
    expect(take(setAspect(s, '16:9'))).toEqual(reflowSnapshot(s, '16:9'));
    // 내보내기 확인: 9:16 프로젝트를 16:9로 내보내도 글자가 안전영역 안 (예전엔 9:16 자리 그대로라 밖으로 나갔다)
    const input = checkInput(s, { aspect: '16:9', requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [], model: null, rightsConfirmed: true, capability: null, usage: null });
    const moved = reflowSnapshot(s, '16:9');
    expect(input.text.map((t) => t.box)).toEqual(textClips(moved).map((c) => ({ x: c.box!.x, y: c.box!.y, width: c.box!.w, height: c.box!.h })));
  });
});

describe('Quick storyboard (N4.4c)', () => {
  const names = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((x) => x.name);
  const titleClip = (s: ProjectSnapshot) => lastText(s, 'title');

  it('adds a scene after the chosen one and keeps text with its scene', () => {
    const s = take(setMusic(base(), 'a1'));
    const reveal = sortedScenes(s.scenes)[2]!;
    const r = addQuickScene(s, sortedScenes(s.scenes)[0]!.id);
    const n = take(r);
    expect(names(n)).toEqual(['Opening', 'Scene 4', 'Build', 'Reveal']);
    expect(n.durationFrames).toBe(s.durationFrames + 3 * s.fps);
    // 제목은 여전히 Reveal 장면 안의 같은 자리
    const nr = n.scenes.find((x) => x.id === reveal.id)!;
    expect(titleClip(n).startFrame - nr.startFrame).toBe(titleClip(s).startFrame - reveal.startFrame);
    // 끝까지 가던 음원은 새 끝까지
    const music = n.tracks.find((t) => t.type === 'audio')!.clips[0]!;
    expect(music.startFrame + music.durationFrames).toBe(n.durationFrames);
    expect(r.sceneId).toBeTruthy();
    valid(n);
    // 끝에 더하기 (고른 장면 없음)
    expect(names(take(addQuickScene(s)))).toEqual(['Opening', 'Build', 'Reveal', 'Scene 4']);
  });

  it('duplicates and deletes scenes; text in a deleted scene moves on instead of vanishing', () => {
    const s = base();
    const [orbit, assembly, reveal] = sortedScenes(s.scenes);
    const d = take(duplicateQuickScene(s, orbit!.id));
    expect(names(d)).toEqual(['Opening', 'Opening copy', 'Build', 'Reveal']);
    valid(d);
    // Reveal(제목 · 창작자가 있는 장면)을 지우면 글자는 남는다
    const before = textClips(s).length;
    const r = take(removeQuickScene(s, reveal!.id));
    expect(names(r)).toEqual(['Opening', 'Build']);
    expect(textClips(r)).toHaveLength(before);
    for (const c of textClips(r)) expect(c.startFrame + c.durationFrames).toBeLessThanOrEqual(r.durationFrames);
    valid(r);
    expect(textAt(r, r.durationFrames - 1)).toContain('Steampunk Elephant');
    // 중간 장면 지우기: 뒤 장면의 글자는 같이 당겨진다
    const m = take(removeQuickScene(s, assembly!.id));
    const nr = m.scenes.find((x) => x.id === reveal!.id)!;
    expect(titleClip(m).startFrame - nr.startFrame).toBe(titleClip(s).startFrame - reveal!.startFrame);
    valid(m);
    // 장면 하나만 남으면 지우지 않는다
    const one = take(removeQuickScene(r, sortedScenes(r.scenes)[0]!.id));
    expect(removeQuickScene(one, one.scenes[0]!.id)).toEqual({ ok: false, reason: 'last-scene' });
    expect(removeQuickScene(s, 'nope')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('changes one scene’s length within the limits and moves later text with it', () => {
    const s = base();
    const [orbit, , reveal] = sortedScenes(s.scenes);
    const n = take(setQuickSceneLength(s, orbit!.id, 2.4)); // 0.5초 단위로
    expect(sceneSeconds(n, n.scenes.find((x) => x.id === orbit!.id)!)).toBe(2.5);
    expect(n.durationFrames).toBe(s.durationFrames - 0.5 * s.fps); // 쇼케이스 첫 장면 3초 → 2.5초
    const nr = n.scenes.find((x) => x.id === reveal!.id)!;
    expect(titleClip(n).startFrame - nr.startFrame).toBe(titleClip(s).startFrame - reveal!.startFrame);
    valid(n);
    expect(setQuickSceneLength(s, orbit!.id, 0.2)).toEqual({ ok: false, reason: 'too-short' });
    expect(maxSceneSeconds(s, orbit!)).toBe(SCENE_LIMITS.maxTotalSeconds - 17); // 한도 − 20 + 3
    expect(setQuickSceneLength(s, orbit!.id, SCENE_LIMITS.maxTotalSeconds - 14)).toEqual({ ok: false, reason: 'too-long' });
    // 지금 장면들로 전체 길이 고르기도 그대로 된다
    valid(take(setLength(n, 30)));
  });

  it('per-scene settings: name, camera preset, photo motion and what the scene shows', () => {
    const s = base();
    const orbit = sortedScenes(s.scenes)[0]!;
    expect(names(take(renameQuickScene(s, orbit.id, '  Close  up ')))[0]).toBe('Close up ');
    expect(take(renameQuickScene(s, orbit.id, '   '))).toBe(s);
    const cam = take(setSceneCamera(s, orbit.id, 'top'));
    expect(cam.scenes.find((x) => x.id === orbit.id)!.cameraTrack).toMatchObject({ preset: 'top', keyframes: [] });
    // 사진으로 바꾸면 사진 장면 + 천천히 확대, 움직임을 바꾸고, 모델로 되돌릴 수 있다
    let p = take(setSceneSource(s, orbit.id, 'p1'));
    let sc = p.scenes.find((x) => x.id === orbit.id)!;
    expect([sc.kind, sc.assetRefs, sceneMotionOf(sc)]).toEqual(['media', ['p1'], 'zoom-in']);
    p = take(setSceneMotion(p, orbit.id, 'still'));
    expect(sceneMotionOf(p.scenes.find((x) => x.id === orbit.id)!)).toBe('still');
    p = take(setSceneMotion(p, orbit.id, 'zoom-out'));
    expect(sceneMotionOf(p.scenes.find((x) => x.id === orbit.id)!)).toBe('zoom-out');
    valid(p);
    p = take(setSceneSource(p, orbit.id, 'm1'));
    sc = p.scenes.find((x) => x.id === orbit.id)!;
    expect([sc.kind, sc.mediaMotion]).toEqual(['model', null]);
    expect(setSceneSource(s, orbit.id, 'missing').ok).toBe(false);
    valid(p);
  });
});

describe('Blank purpose', () => {
  it('replaces the scenes with one plain scene and keeps content, length and background', () => {
    const s = take(setMusic(base(), 'a1'));
    const r = previewTemplateSwitch(s, 'blank');
    expect(r.snapshot.templateSlug).toBeNull();
    expect(r.snapshot.scenes).toHaveLength(1);
    expect(r.snapshot.scenes[0]).toMatchObject({ kind: 'model', assetRefs: ['m1'], durationFrames: s.durationFrames });
    expect(r.snapshot.scenes[0]!.environment.background).toBe(sortedScenes(s.scenes)[0]!.environment.background);
    expect(r.snapshot.tracks).toBe(s.tracks);
    expect(r.kept).toEqual(expect.arrayContaining(['text', 'music', 'assets', 'work-info', 'background']));
    expect(r.reset).toEqual(['scenes', 'camera', 'model-animation', 'transitions']);
    valid(r.snapshot);
    // 사진만 있으면 사진 장면
    const photos = buildProjectFromTemplate('cinematic-reveal', { aspect: '4:5', hasModel: false, photos: ['p1', 'p2'] }).snapshot;
    expect(previewTemplateSwitch(photos, 'blank').snapshot.scenes[0]).toMatchObject({ kind: 'media', assetRefs: ['p1'] });
  });
});
