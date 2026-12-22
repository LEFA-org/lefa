// 글자는 모델 위에 얹힌다 (순수, DB 없음): 글자를 옮겨도 모델 구도(크기 · 자리)가 바뀌지 않는다 — 예전에는 옮긴 상자를 모델이 피해 가느라 모델이 줄었다 (cameraFraming → regionAvoiding).
// 사람이 옮기지 않은 템플릿 글자는 예전처럼 모델이 피한다 (옛 프로젝트의 모습 그대로)
import { describe, expect, it } from 'vitest';
import { addTextPreset, placeBox, resizeTextBox } from '../src/lib/media-scene/text-edit';
import { cameraAt, cameraFraming, projectBox, projectedAspect, regionAvoiding, tallZone, turntableRange, viewDir, sceneCameraKeys, sceneTextBoxes, sortedScenes, safeZoneRect, evaluate, buildProjectFromTemplate, type Bounds, type Box, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { casRegion } from '../src/lib/media-scene/evaluate';
import { framingBox, slotOf } from '../src/lib/media-scene/text-home';
import { homeBox, moveTextLine, moveTextTo, placeText, resetTextPosition, textClipAt } from '../src/lib/media-scene/text-move';
import { reflowSnapshot } from '../src/lib/media-scene/reflow';
import { addClip, addTrack, createClip, updateClip } from '../src/lib/media-scene/ops';
import { MEDIA_ASPECTS, type MediaAspect } from '../src/lib/media-config';
import { applyStyle } from '../src/lib/media-scene/style';
import { setAspect } from '../src/lib/media-quick';

const MODELS: Record<string, Bounds> = {
  car: { min: [-40, 0, -80], max: [40, 50, 80] },
  house: { min: [-75, 0, -75], max: [75, 160, 75] },
  tall: { min: [-30, 0, -30], max: [30, 300, 30] },
};
const SLUGS = ['cinematic-reveal', 'hero-reveal', 'instructions-promo-light', 'assembly-preview', 'cinematic-assembly'] as const; // 지운 Instructions Promo는 옛 프로젝트가 열릴 때의 모습으로 계속 본다 (Cinematic Assembly로 옮겨 감)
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

  it('Back to its place puts every template text back exactly where the template put it (the rule lives in one module now)', () => {
    for (const slug of ['cinematic-reveal', 'instructions-promo-light'] as const) {
      const s = buildAny(slug, '9:16', { link: true });
      for (const { t, c } of textClips(s)) {
        if (t.id === 'track-text-cta') continue; // 주소 줄은 부르는 쪽(fitEndingLink)이 줄 수 · 자리를 맞춘다 — E2E 142 · 145
        const moved = take(moveTextTo(s, c.id, '9:16', { ...c.box!, y: 0.3 }));
        const back = take(resetTextPosition(moved, c.id)).tracks.flatMap((x) => x.clips).find((x) => x.id === c.id)!;
        for (const k of ['x', 'y', 'w', 'h'] as const) expect(back.box![k], `${slug} ${t.id}/${c.id} ${k}`).toBeCloseTo(c.box![k], 6);
        expect(back.moved).toBeUndefined();
      }
    }
  });

  it('text you add yourself in a row of its own (not a template text row) never makes the model keep away — it is an overlay, before and after a move', () => {
    const b = MODELS.house!; const s = build('cinematic-reveal', '9:16');
    const row = take(addTrack(s, 'text', 'Notes')); const trackId = row.tracks.at(-1)!.id;
    const own = take(addClip(row, trackId, createClip({ id: 'note-1', type: 'text', startFrame: 2, durationFrames: 90, box: { x: 0.1, y: 0.3, w: 0.8, h: 0.05 }, text: { binding: 'custom', content: 'Look at this' }, textStyle: { size: 48, weight: 700, color: '#ffffff', align: 'center' } })));
    const withText = own; const box = { x: 0.1, y: 0.3, w: 0.8, h: 0.05 };
    expect(sceneTextBoxes(withText, sortedScenes(withText.scenes)[0]!, b).some((x) => x.clipId === 'note-1')).toBe(true); // 글자 상자로는 있다
    expect(sceneTextBoxes(withText, sortedScenes(withText.scenes)[0]!, b, true).some((x) => x.clipId === 'note-1')).toBe(false); // 구도는 피하지 않는다
    expect(keysOf(withText, b)).toEqual(keysOf(s, b));
    for (const y of [0.1, 0.4]) expect(keysOf(take(moveTextTo(withText, 'note-1', '9:16', { ...box, y })), b)).toEqual(keysOf(s, b));
    expect(keysOf(take(placeText(withText, 'note-1', placeBox('9:16', box, 'middle-center'))), b)).toEqual(keysOf(s, b));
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

// ── 글자를 어떻게 움직이든 (끌기 · 화살표 · Position 프리셋 · 크기 · 굵기 · 다른 비율에서 끌기 · 직접 쓴 글) 모델 구도는 움직이기 전과 같다 ──
// 숫자는 집 모양 모델(MODELS.house)에서 예전 코드로 잰 값 (가로 × 세로, 화면 비율) — 아래 테스트가 "예전 값 그대로"를 못 박는다
const SHAPES = MEDIA_ASPECTS;
const buildAny = (slug: (typeof SLUGS)[number], aspect: MediaAspect, o: { link?: boolean; cta?: string; title?: string } = {}): ProjectSnapshot => {
  const s = buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm1', photos: [], title: o.title ?? 'Gingerbread House', creator: 'Orion Pobursky', partCount: 812, ...(o.cta ? { cta: o.cta } : {}) }).snapshot;
  return o.link ? { ...s, work: { ...s.work, link: 'https://lefa.pics/r/gingerbread' } } : s;
};
const titleOf = (s: ProjectSnapshot) => textClips(s).find(({ c }) => c.text!.binding === 'title')!;
const patch = (s: ProjectSnapshot, id: string, p: Parameters<typeof updateClip>[2]) => take(updateClip(s, id, p));
const near = (a: Box, b: Box, tol: number) => (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(a[k] - b[k]) <= tol);
const sizeOf = (b: Box) => `${(b.w * 100).toFixed(1)}×${(b.h * 100).toFixed(1)}`;

const house = MODELS.house!;
describe('every way of moving or editing a text leaves the model alone', () => {

  it('Fine-tune Position presets (they clear Clip.moved): Middle center puts the title on the model and the model stays — 9:16 69.1×39.1 · 16:9 34.4×61.6', () => {
    for (const [a, want] of [['9:16', '69.1×39.1'], ['16:9', '34.4×61.6']] as const) {
      const s = buildAny('cinematic-reveal', a); const t = titleOf(s).c;
      const placed = take(placeText(s, t.id, placeBox(a, t.box!, 'middle-center')));
      expect(placed.tracks.flatMap((x) => x.clips).find((c) => c.id === t.id)!.moved, 'a Position preset must not mark the text as moved').toBeUndefined();
      expect(sizeOf(modelBoxes(s, house)[0]!), `${a} before`).toBe(want);
      expect(keysOf(placed, house), `${a} Middle center`).toEqual(keysOf(s, house));
      for (const place of ['top-left', 'top-center', 'middle-left', 'middle-right', 'bottom-right'] as const) {
        expect(keysOf(take(placeText(s, t.id, placeBox(a, t.box!, place))), house), `${a} ${place}`).toEqual(keysOf(s, house));
      }
    }
  });

  it('dragging a text while previewing another shape (a per-shape spot, no moved flag): 9:16 project → 16:9 34.8×62.4 · 1:1 67.3×68.6 · 4:5 75.0×62.2 stay — in the preview and in that shape’s export', () => {
    const s = buildAny('cinematic-reveal', '9:16'); const t = titleOf(s).c;
    for (const [a, want] of [['16:9', '34.8×62.4'], ['1:1', '67.3×68.6'], ['4:5', '75.0×62.2']] as const) {
      const base = reflowSnapshot(s, a);
      expect(sizeOf(modelBoxes(base, house)[0]!), `${a} before`).toBe(want);
      const dragged = take(moveTextTo(s, t.id, a, { ...titleOf(base).c.box!, y: 0.4 }));
      const view = reflowSnapshot(dragged, a); // 미리보기 · 그 비율로 내보내기가 보는 스냅샷
      expect(view.tracks.flatMap((x) => x.clips).find((c) => c.id === t.id)!.box!.y).toBeCloseTo(0.4, 9); // 글자는 끈 자리에 있다
      expect(keysOf(view, house), `${a} dragged to y=0.4`).toEqual(keysOf(base, house));
      expect(keysOf(dragged, house), 'the project shape is untouched').toEqual(keysOf(s, house));
    }
  });

  it('changing the size or weight of a text, then moving it: the model never moves — Instructions Promo 9:16 closing line 48 px bold, one Move up (67.0×33.8)', () => {
    const s = buildAny('instructions-promo-light', '9:16', { cta: 'Instructions on Lefa' });
    const cta = textClips(s).find(({ t }) => t.id === 'track-text-cta')!;
    const bigger = patch(s, cta.c.id, { textStyle: { ...cta.c.textStyle!, size: 48, weight: 700 }, box: resizeTextBox('9:16', cta.c.box!, cta.c.textStyle!.size, 48) });
    expect(keysOf(bigger, house), 'after the size and weight change').toEqual(keysOf(s, house));
    const up = take(moveTextLine(bigger, cta.c.id, -1));
    expect(keysOf(up, house), 'after Move up').toEqual(keysOf(s, house));
    // 같은 일을 제목에도 (글자 크기 칸 + 굵기, 그 뒤 끌기)
    const t = titleOf(s).c;
    const big = patch(s, t.id, { textStyle: { ...t.textStyle!, size: 140, weight: 400 }, box: resizeTextBox('9:16', t.box!, t.textStyle!.size, 140) });
    expect(keysOf(big, house), 'a bigger title').toEqual(keysOf(s, house));
    expect(keysOf(take(moveTextTo(big, t.id, '9:16', { ...big.tracks.flatMap((x) => x.clips).find((c) => c.id === t.id)!.box!, y: 0.3 })), house)).toEqual(keysOf(s, house));
  });

  it('a template text turned into your own words keeps counting at its template slot, so a 1% drag changes nothing (69.1×39.1)', () => {
    const s = buildAny('cinematic-reveal', '9:16'); const t = titleOf(s).c;
    const own = patch(s, t.id, { text: { binding: 'custom', content: 'My own title' } });
    expect(keysOf(own, house), 'the words changed').toEqual(keysOf(s, house));
    for (const dy of [0.01, -0.01, 0.2]) expect(keysOf(take(moveTextTo(own, t.id, '9:16', { ...t.box!, y: t.box!.y + dy })), house), `dy ${dy}`).toEqual(keysOf(s, house));
    expect(sizeOf(modelBoxes(own, house)[0]!)).toBe('69.1×39.1');
  });

  it('the address line (link slot) and the closing line count at the ending slot wherever they are dragged — with a published address, every shape', () => {
    for (const a of SHAPES) {
      const s = buildAny('cinematic-reveal', a, { link: true, cta: 'Get the instructions' });
      const links = textClips(s).filter(({ t }) => t.id === 'track-text-cta');
      expect(links.length, `${a}: the ending has an address or closing line`).toBeGreaterThan(0);
      for (const { c } of links) {
        for (const y of [0.1, 0.4, 0.8]) expect(keysOf(take(moveTextTo(s, c.id, a, { ...c.box!, y })), house), `${a} ${c.id} y=${y}`).toEqual(keysOf(s, house));
        expect(keysOf(take(placeText(s, c.id, placeBox(a, c.box!, 'middle-center'))), house), `${a} ${c.id} Middle center`).toEqual(keysOf(s, house));
      }
    }
  });

  it('every shape (1:1 · 4:5 · 9:16 · 16:9), every template, every style: drag · nudge · preset · own words never move the model', () => {
    for (const slug of SLUGS) for (const a of SHAPES) for (const style of [null, 'premium-product', 'cinematic-diorama'] as const) {
      let s = buildAny(slug, a, { link: true, cta: 'Get the instructions' });
      if (style) { const r = applyStyle(s, style); if (r.ok) s = r.snapshot; }
      const base = keysOf(s, house);
      for (const { t, c } of textClips(s)) {
        const tag = `${slug} ${a} ${style ?? 'no style'} ${t.id}/${c.id}`;
        expect(keysOf(take(moveTextTo(s, c.id, a, { ...c.box!, y: 0.35 })), house), `${tag} drag`).toEqual(base);
        expect(keysOf(take(moveTextTo(s, c.id, a, { ...c.box!, y: c.box!.y + 0.01 })), house), `${tag} nudge`).toEqual(base);
        expect(keysOf(take(placeText(s, c.id, placeBox(a, c.box!, 'middle-center'))), house), `${tag} preset`).toEqual(base);
        expect(keysOf(patch(s, c.id, { text: { binding: 'custom', content: 'Own words' } }), house), `${tag} own words`).toEqual(base);
      }
    }
  });
});

describe('text nobody touched frames exactly as before', () => {
  it('in the shape a project was built in, the framing box of every template text IS its box (pixel-identical to the old framing)', () => {
    for (const slug of SLUGS) for (const a of SHAPES) for (const style of [null, 'premium-product', 'cinematic-diorama'] as const) for (const longTitle of [false, true]) {
      let s = buildAny(slug, a, { link: true, cta: 'Get the instructions', ...(longTitle ? { title: 'The Great Gingerbread House of the Brick Winter Village' } : {}) });
      if (style) { const r = applyStyle(s, style); if (r.ok) s = r.snapshot; }
      for (const { t, c } of textClips(s)) {
        const fb = framingBox(s, t, c);
        if (!fb) continue; // 템플릿 글자 줄이 아닌 글자
        expect(near(fb, c.box!, 1e-9), `${slug} ${a} ${style ?? 'no style'} ${longTitle ? 'long' : 'short'} ${t.id}/${c.id}: ${JSON.stringify(fb)} vs ${JSON.stringify(c.box)}`).toBe(true);
      }
    }
  });

  it('seen through another shape (exported or previewed in another aspect ratio) the framing box of an untouched template text IS the box it is drawn at', () => {
    for (const slug of SLUGS) for (const from of SHAPES) for (const to of SHAPES) {
      if (from === to) continue;
      const view = reflowSnapshot(buildAny(slug, from, { link: true, cta: 'Get the instructions' }), to);
      for (const { t, c } of textClips(view)) {
        const fb = framingBox(view, t, c);
        if (!fb) continue;
        expect(near(fb, c.box!, 1e-9), `${slug} ${from}→${to} ${t.id}/${c.id}: ${JSON.stringify(fb)} vs ${JSON.stringify(c.box)}`).toBe(true);
      }
    }
  });

  it('the model region is exactly the old one — untouched projects in their own shape, previewed or exported in every other shape, and projects switched to another shape (576 cases × 3 models)', () => {
    const old = (v: ProjectSnapshot, sc: ReturnType<typeof modelScenes>[number], b: Bounds) => {
      const fr = cameraFraming(v, sc, b); const o = sc.cameraTrack.options;
      // cameraFraming과 같은 모델 가로 : 세로 (턴테이블 장면은 도는 범위에서 가장 넓게 보일 때)
      const tt = o.turntable && sc.cameraTrack.preset === 'orbit' ? turntableRange(v, sc) : null;
      const modelAspect = tt
        ? Math.max(...Array.from({ length: Math.ceil(Math.abs(tt.toDeg - tt.fromDeg) / 10) + 1 }, (_, i) => projectedAspect(fr.fitBounds!, viewDir(Math.min(tt.toDeg, tt.fromDeg + i * 10), o.elevationDeg))))
        : projectedAspect(fr.fitBounds!, viewDir(fr.azimuthDeg!, o.elevationDeg));
      return regionAvoiding(v.aspect, sceneTextBoxes(v, sc, b).map((x) => x.box), modelAspect, tallZone(v.aspect, modelAspect) ?? undefined);
    };
    let n = 0;
    for (const slug of SLUGS) for (const from of SHAPES) {
      const src = buildAny(slug, from, { link: true, cta: 'Get the instructions' });
      const cases: ProjectSnapshot[] = [src, ...SHAPES.filter((to) => to !== from).flatMap((to) => [reflowSnapshot(src, to), take(setAspect(src, to))])];
      for (const v of cases) for (const b of Object.values(MODELS)) for (const sc of modelScenes(v)) {
        const now = cameraFraming(v, sc, b).region!; const was = old(v, sc, b); n++;
        const cas = casRegion(v, sc, sceneTextBoxes(v, sc, b, true).length); // Cinematic Assembly의 글자 없는 9:16 장면만 일부러 다른 모델 자리 (CAS_CONFIG.region916)
        if (cas) { for (const k of ['x', 'y', 'w', 'h'] as const) expect(now[k], `${slug} ${from}→${v.aspect} ${sc.id} ${k}`).toBeCloseTo(cas[k], 9); continue; }
        for (const k of ['x', 'y', 'w', 'h'] as const) expect(now[k], `${slug} ${from}→${v.aspect} ${sc.id} ${k}`).toBeCloseTo(was[k], 9);
      }
    }
    expect(n).toBeGreaterThan(500);
  });
});
