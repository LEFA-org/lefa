// 글자는 모델 위에 얹힌다 (순수, DB 없음): 글자를 옮겨도 모델 구도(크기 · 자리)가 바뀌지 않는다 — 예전에는 옮긴 상자를 모델이 피해 가느라 모델이 줄었다 (cameraFraming → regionAvoiding).
// 사람이 옮기지 않은 템플릿 글자는 예전처럼 모델이 피한다 (옛 프로젝트의 모습 그대로)
import { describe, expect, it } from 'vitest';
import { addTextPreset } from '../src/lib/media-scene/text-edit';
import { cameraAt, cameraFraming, projectBox, sceneCameraKeys, sceneTextBoxes, sortedScenes, safeZoneRect, evaluate, buildProjectFromTemplate, type Bounds, type Box, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { framingBox, slotOf } from '../src/lib/media-scene/text-home';
import { homeBox, moveTextTo, resetTextPosition, textClipAt } from '../src/lib/media-scene/text-move';
import { setAspect } from '../src/lib/media-quick';

const MODELS: Record<string, Bounds> = {
  car: { min: [-40, 0, -80], max: [40, 50, 80] },
  house: { min: [-75, 0, -75], max: [75, 160, 75] },
  tall: { min: [-30, 0, -30], max: [30, 300, 30] },
};
const SLUGS = ['cinematic-reveal', 'hero-reveal', 'instructions-promo-light', 'assembly-preview'] as const;
const ASPECTS = ['9:16', '16:9', '1:1'] as const;
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const build = (slug: (typeof SLUGS)[number], aspect: (typeof ASPECTS)[number]) =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm1', photos: [], title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 812 }).snapshot;
const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.filter((c) => c.text && c.box).map((c) => ({ t, c })));
const modelScenes = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((sc) => sc.kind === 'model');
/** 모델 장면마다 카메라 키프레임 — 같으면 모델 크기 · 자리가 모든 프레임에서 같다 */
const keysOf = (s: ProjectSnapshot, b: Bounds) => modelScenes(s).map((sc) => sceneCameraKeys(s, sc, b));
/** 각 모델 장면 가운데 프레임에서 모델이 화면에 놓인 상자 */
const modelBoxes = (s: ProjectSnapshot, b: Bounds): Box[] => modelScenes(s).map((sc) => projectBox(cameraAt(sceneCameraKeys(s, sc, b), Math.round((sc.durationFrames - 1) / 2))!, b, s.aspect)!);
const area = (b: Box) => b.w * b.h;
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

describe('moving text never re-frames the model', () => {
  it('keeps every model scene exactly as it was when any template text is dragged over the model (all templates · shapes · model shapes)', () => {
    for (const slug of SLUGS) for (const aspect of ASPECTS) for (const [name, b] of Object.entries(MODELS)) {
      const s = build(slug, aspect); const base = keysOf(s, b);
      for (const { c } of textClips(s)) {
        for (const spot of [{ y: 0.4 }, { y: 0.05 }, { y: 0.9 }, { x: 0.3, y: 0.3 }]) {
          const moved = take(moveTextTo(s, c.id, aspect, { ...c.box!, ...spot }));
          expect(keysOf(moved, b), `${slug} ${aspect} ${name} ${c.id} → ${JSON.stringify(spot)}`).toEqual(base);
        }
      }
    }
  });

  it('measured: the model box on the screen is identical before and after a drag over it (Gingerbread-like house · 9:16 Cinematic Showcase)', () => {
    const s = build('cinematic-reveal', '9:16'); const b = MODELS.house!;
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const before = modelBoxes(s, b)[0]!;
    const moved = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 0.45 })); // 모델 한가운데
    const after = modelBoxes(moved, b)[0]!;
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(after[k]).toBeCloseTo(before[k], 9);
    // 글자 상자는 모델 상자와 실제로 겹친다 (글자가 모델 위에 있다)
    const t = (moved.tracks.flatMap((x) => x.clips).find((c) => c.id === title.id))!.box!;
    expect(overlap(t, after) / area(t)).toBeGreaterThan(0.5);
  });

  it('leaves the model as it is while text is resized, widened or kept off the safe zone after a move', () => {
    const b = MODELS.house!; const s = build('cinematic-reveal', '9:16'); const base = keysOf(s, b);
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const big = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 0.4, h: 0.2 }));
    const bigger = { ...big, tracks: big.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === title.id ? { ...c, textStyle: { ...c.textStyle!, size: 160 }, rotationDeg: 20 } : c)) })) };
    expect(keysOf(bigger, b)).toEqual(base);
    const off = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 3, x: 3 })); // 화면 밖으로는 남겨 둔 만큼만
    expect(keysOf(off, b)).toEqual(base);
  });

  it('keeps the model still after a reset, and through a round trip of aspects (the saved spot comes back exactly)', () => {
    const b = MODELS.car!; const s = build('cinematic-reveal', '9:16');
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const moved = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 0.4 }));
    expect(keysOf(take(resetTextPosition(moved, title.id)), b)).toEqual(keysOf(s, b)); // 원래 자리로 — 구도는 처음부터 같았다
    // 오간 뒤: 안 옮긴 글자는 오가며 조금 다시 놓인다 (비율 바꾸기의 reflow) — 그 왕복과 견줘 모델이 1% 안에서 같다
    const trip = (x: ProjectSnapshot) => take(setAspect(take(setAspect(x, '16:9')), '9:16'));
    const was = modelBoxes(trip(s), b); modelBoxes(trip(moved), b).forEach((n, i) => { for (const k of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(n[k] - was[i]![k]), `round trip scene ${i} ${k}`).toBeLessThan(0.01); });
    // 처음부터 그 비율로 만든 프로젝트에서도 (다른 비율에서 따로 옮긴 자리 · 그 비율에서 옮긴 글자)
    const wide = build('cinematic-reveal', '16:9');
    const w = textClips(wide).find(({ c }) => c.text!.binding === 'title')!.c;
    expect(keysOf(take(moveTextTo(wide, w.id, '16:9', { ...w.box!, y: 0.3 })), b)).toEqual(keysOf(wide, b));
    expect(keysOf(take(moveTextTo(moved, title.id, '16:9', { ...title.box!, y: 0.3 })), b)).toEqual(keysOf(moved, b));
  });

  it('after the project is switched to another shape the model moves by under 1% of the frame — the reflow of an unmoved text is only approximately its slot', () => {
    const b = MODELS.car!; const s = build('cinematic-reveal', '9:16');
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const moved = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 0.4 }));
    for (const a of ['16:9', '1:1'] as const) {
      const was = modelBoxes(take(setAspect(s, a)), b); const now = modelBoxes(take(setAspect(moved, a)), b);
      now.forEach((n, i) => { for (const k of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(n[k] - was[i]![k]), `${a} scene ${i} ${k}`).toBeLessThan(0.01); });
    }
  });
});

describe('text nobody moved is avoided by the model exactly as before', () => {
  it('framing boxes of unmoved text equal the text boxes (old projects frame the same)', () => {
    for (const slug of SLUGS) for (const aspect of ASPECTS) {
      const s = build(slug, aspect);
      for (const sc of modelScenes(s)) expect(sceneTextBoxes(s, sc, MODELS.house!, true), `${slug} ${aspect}`).toEqual(sceneTextBoxes(s, sc, MODELS.house!));
    }
  });

  it('the model still keeps clear of the template title band when nothing was moved (the layout the template promises)', () => {
    const s = build('cinematic-reveal', '9:16'); const sc = modelScenes(s)[0]!;
    const region = cameraFraming(s, sc, MODELS.house!).region!;
    const safe = safeZoneRect('9:16'); const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c.box!;
    expect(region.h).toBeLessThan(safe.h);
    expect(region.y + region.h).toBeLessThanOrEqual(title.y + 1e-9);
  });
});

describe('where the model stands is decided by the template slot, not by the move', () => {
  it('a moved template text counts at its template slot (size from the style, not from the clip)', () => {
    const s = build('cinematic-reveal', '9:16');
    for (const { t, c } of textClips(s)) {
      const moved = take(moveTextTo(s, c.id, '9:16', { ...c.box!, y: 0.4 }));
      const m = moved.tracks.find((x) => x.id === t.id)!.clips.find((x) => x.id === c.id)!;
      const slot = slotOf(t, c);
      const fb = framingBox(moved, t, m);
      if (slot) expect(fb, `${t.id}/${c.id}`).toEqual(framingBox(s, t, c) ?? c.box);
      else expect(fb).toBeNull();
    }
  });

  it('home box (Back to its place) is the same as the template box — the rule moved to one module', () => {
    const s = build('instructions-promo-light', '9:16');
    for (const { t, c } of textClips(s)) {
      const h = homeBox(s, t, c)!;
      for (const k of ['x', 'y', 'w', 'h'] as const) expect(h[k], `${c.id}`).toBeCloseTo(c.box![k], 6);
    }
  });

  it('text you add yourself is avoided until you move it, then it simply sits on the model (the one-time change, documented)', () => {
    const b = MODELS.house!; const s = build('cinematic-reveal', '9:16');
    const added = addTextPreset(s, 'caption', sortedScenes(s.scenes)[0]!.startFrame + 2, {}); expect(added.ok).toBe(true);
    const id = added.clipId!;
    const withText = { ...take(added), tracks: take(added).tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, text: { binding: 'custom' as const, content: 'Look at this' } } : c)) })) };
    const box = withText.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!.box!;
    // 더한 직후(안 옮김): 모델이 피한다 — 옛 프로젝트와 같다
    expect(sceneTextBoxes(withText, sortedScenes(withText.scenes)[0]!, b, true).some((x) => x.clipId === id)).toBe(true);
    // 옮기면: 모델은 더 이상 그 글자를 피하지 않는다 (글자 없는 구도와 같다)
    const moved = take(moveTextTo(withText, id, '9:16', { ...box, y: 0.4 }));
    expect(sceneTextBoxes(moved, sortedScenes(moved.scenes)[0]!, b, true).some((x) => x.clipId === id)).toBe(false);
    expect(keysOf(moved, b)).toEqual(keysOf(s, b));
  });
});

describe('text is drawn over the model', () => {
  it('the dragged text keeps the box it was dropped at (nothing pushes it back) and is hit-tested above the model', () => {
    const s = build('cinematic-reveal', '9:16');
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const drop: Box = { ...title.box!, y: 0.45 };
    const moved = take(moveTextTo(s, title.id, '9:16', drop));
    const f = title.startFrame + 5;
    const fs = evaluate(moved, f, {})!;
    const o = fs.overlays.find((x) => x.clipId === title.id)!;
    expect(o.box).toEqual(moved.tracks.flatMap((t) => t.clips).find((c) => c.id === title.id)!.box);
    expect(o.box!.y).toBeCloseTo(0.45, 9);
    expect(textClipAt(moved, f, drop.x + drop.w / 2, drop.y + drop.h / 2)).toBe(title.id);
  });

  it('every overlay is drawn after the model: the scene frame has no layer above the overlays, and text overlays keep their track order', () => {
    const s = build('cinematic-reveal', '9:16');
    const title = textClips(s).find(({ c }) => c.text!.binding === 'title')!.c;
    const moved = take(moveTextTo(s, title.id, '9:16', { ...title.box!, y: 0.45 }));
    const fs = evaluate(moved, title.startFrame + 5, {})!;
    const zs = fs.overlays.map((o) => o.zIndex);
    expect([...zs].sort((a, b) => a - b)).toEqual(zs);
    expect(fs.overlays.some((o) => o.kind === 'text' && o.clipId === title.id)).toBe(true);
    // 장면(모델 · 카메라)은 오버레이가 아니다 — 그리는 쪽(미리보기 · 내보내기)이 장면을 먼저, 오버레이를 그 위에 그린다 (E2E 149가 화면 · 내보낸 그림으로 확인)
    expect(fs.kind).toBe('model'); expect(fs.camera).not.toBeNull();
  });
});
