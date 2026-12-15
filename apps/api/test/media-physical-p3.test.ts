// 실물 창작자 P3 (Technique Tutorial · Photo carousel): 부품 줄 → 칩 · 설명 줄 수 · 단계 → 장면 · 길이 · 한도 · 번호 · 순서 바꾸기 · Ending · 크레딧 · 슬라이드 ↔ 장면 · 한도. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { MEDIA_BACKGROUNDS } from '../src/lib/media-config';
import { P3_CONFIG } from '../src/lib/media-physical-p3-config';
import { contrastRatio, runQualityCheck } from '../src/lib/media-scene/quality';
import { reflowSnapshot } from '../src/lib/media-scene/reflow';
import {
  addSteps, applyTemplate, buildProjectFromTemplate, captionLines, captionOver, carouselSize, carouselSlides, chipText, evaluate, layoutChips, moveStep, parsePartsLine, partsChips, removeStep, renumberSteps,
  setEnding, setNumberStyle, setProjectBackground, setPhotoCredit, setStepCaption, setStepParts, setStepPhotos, setTimePerStep, sortedScenes, stepLayout, syncTechnique, techniqueOf, templateAvailability, validateSnapshot, moveScene, defaultFormat, duplicateScene, togglePhoto, firstPhotos, carouselEstimateMB,
  type ProjectSnapshot,
} from '../src/lib/media-scene';

const FPS = 30; const C = P3_CONFIG;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const secs = (s: ProjectSnapshot) => s.durationFrames / FPS;
const ok = (r: { ok: boolean; snapshot?: ProjectSnapshot }) => { expect(r.ok, JSON.stringify(r)).toBe(true); return (r as { snapshot: ProjectSnapshot }).snapshot; };
const make = (slug: 'technique-tutorial' | 'photo-carousel', n = 5, o: Record<string, unknown> = {}) =>
  buildProjectFromTemplate(slug, { aspect: slug === 'photo-carousel' ? '4:5' : '9:16', fps: FPS, hasModel: false, photos: ids(n), title: 'Gingerbread House', creator: 'Lefa Samples', ...o }).snapshot;
const tut = (n = 5, o: Record<string, unknown> = {}) => make('technique-tutorial', n, o);
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v)).toBe(true); };
const names = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((x) => x.name);
const content = (s: ProjectSnapshot, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id)?.text?.content;

describe('부품 줄 → 칩', () => {
  it('쉼표로 나누고 앞뒤 빈칸을 정리하고 빈 조각은 뺀다 (전각 쉼표도)', () => {
    expect(parsePartsLine(' 2× 1×2 plate ,, 4× 1×1 round tile， , 6 tiles、')).toEqual(['2× 1×2 plate', '4× 1×1 round tile', '6 tiles']);
    expect(parsePartsLine('')).toEqual([]); expect(parsePartsLine(' , , ')).toEqual([]);
  });
  it('칩 하나는 24자를 넘으면 …로 끊는다 (… 포함 24자)', () => {
    expect(chipText('a'.repeat(24))).toBe('a'.repeat(24));
    const long = chipText('b'.repeat(40)); expect(Array.from(long)).toHaveLength(C.parts.maxChars); expect(long.endsWith('…')).toBe(true);
    expect(Array.from(chipText('가'.repeat(30)))).toHaveLength(C.parts.maxChars);
  });
  it('그림에는 앞의 4개만 · 넘친 수를 알려 준다 · 쓴 줄은 그대로 남는다', () => {
    const p = partsChips('a, b, c, d, e, f'); expect(p.chips).toEqual(['a', 'b', 'c', 'd']); expect(p.over).toBe(2); expect(p.all).toHaveLength(6);
  });
  it('칩을 왼쪽 위부터 놓고 줄이 모자라면 다음 줄로, 두 줄을 넘는 칩은 빼 놓는다', () => {
    const { boxes, shown } = layoutChips('9:16', ['2× 1×2 tile', '4× 1×1 round plate']);
    expect(shown).toBe(2); expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x); expect(boxes[0]!.y).toBe(boxes[1]!.y);
    const wide = layoutChips('9:16', Array.from({ length: 4 }, () => 'x'.repeat(24)));
    expect(wide.boxes.every((b) => b.x + b.w <= 1 - C.layout.sideFrac + 1e-9)).toBe(true);
    expect(new Set(wide.boxes.map((b) => b.y)).size).toBeLessThanOrEqual(C.parts.maxRows);
  });
});

describe('설명 글자 수 · 줄 수', () => {
  it('60자를 넘은 만큼을 센다 (코드포인트 · 입력은 막지 않는다)', () => {
    expect(captionOver('a'.repeat(60))).toBe(0); expect(captionOver('a'.repeat(63))).toBe(3); expect(captionOver('가'.repeat(61))).toBe(1);
  });
  it('2줄(TBD)을 넘는지는 글꼴 넓이 표로 어림한다', () => {
    expect(captionLines('9:16', 'Add tiles row by row')).toBe(1);
    expect(captionLines('9:16', 'Overlap the plates like shingles so the roof sheds the snow nicely and evenly across')).toBeGreaterThan(C.caption.lines);
  });
});

describe('Technique Tutorial — 만들기', () => {
  it('사진 5장 = 단계 5개 · 장면 7개 (Title · Step 1~5 · Result) · 25초', () => {
    const s = tut(5); valid(s);
    expect(names(s)).toEqual(['Title', 'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5', 'Result']);
    expect(secs(s)).toBe(C.titleS + 5 * C.time.defaultS + C.resultS); expect(secs(s)).toBe(25);
    expect(s.templateSlug).toBe('technique-tutorial'); expect(s.aspect).toBe('9:16');
  });
  it('단계는 사진 순서대로 최대 8개 · 제목과 결과는 마지막 사진(완성)', () => {
    const s = tut(12); const t = techniqueOf(s)!;
    expect(t.steps).toHaveLength(C.steps.max); expect(t.steps.map((x) => x.photo)).toEqual(ids(8));
    expect(t.coverPhoto).toBe('p12'); expect(t.resultPhoto).toBe('p12');
    expect(secs(s)).toBe(2 + 8 * 4 + 3); expect(secs(setT(s, 5))).toBe(45);
  });
  it('사진이 한 장이어도 만든다 (9초 · 15초 아래는 막지 않는다) · 사진이 없어도 만든다 (빈 장면)', () => {
    const one = tut(1); valid(one); expect(secs(one)).toBe(9); expect(techniqueOf(one)!.steps).toHaveLength(1);
    const none = tut(0); valid(none);
  });
  it('모든 장면은 글자 아래 사진 칸(mediaBox)을 가진다 · 9:16은 위 14%(안전영역) 아래에서 글자가 시작한다', () => {
    const s = tut(3); const lay = stepLayout('9:16');
    expect(lay.numberBox.y).toBeCloseTo(0.14, 2);
    for (const sc of s.scenes) { expect(sc.mediaBox).toBeDefined(); expect(sc.mediaBox!.y).toBeLessThanOrEqual(C.layout.photoMaxTopFrac); expect(sc.mediaBox!.y + sc.mediaBox!.h).toBeCloseTo(1, 6); }
    const sq = stepLayout('4:5'); expect(sq.numberBox.y).toBeCloseTo(C.layout.topFrac, 6);
    // 단계 슬라이드의 사진 칸은 글자(번호 · 설명 · 칩 두 줄) 아래
    expect(lay.photoBox.y).toBeGreaterThan(lay.captionBox.y + lay.captionBox.h);
  });
  it('번호 글자는 순서에서 나온다 (Step n · step-number 바인딩) · 단계 글자 클립이 장면마다 하나', () => {
    const s = tut(3);
    expect(content(s, 'step-1-num')).toBe('step:1/3'); expect(content(s, 'step-3-num')).toBe('step:3/3');
    const num = s.tracks.find((t) => t.id === 'track-text-step-num')!; expect(num.clips).toHaveLength(3);
    const ev = evaluate(s, sortedScenes(s.scenes)[2]!.startFrame + 10, { format: defaultFormat })!;
    expect(ev.overlays.find((o) => o.clipId === 'step-2-num')!.text).toBe('Step 2');
  });
  it('작품 이름 · 만든 이는 제목과 결과 장면에만', () => {
    const s = tut(3); const [cover, , , , result] = sortedScenes(s.scenes);
    const at = (f: number) => evaluate(s, f, { format: defaultFormat })!.overlays.filter((o) => o.text).map((o) => o.text);
    expect(at(cover!.startFrame + 10)).toContain('Gingerbread House'); expect(at(result!.startFrame + 10)).toContain('Gingerbread House');
    expect(at(sortedScenes(s.scenes)[2]!.startFrame + 10)).not.toContain('Gingerbread House');
  });
});

describe('Photo carousel — 같은 장면 · 4:5 기본 · 장면 이름은 Cover', () => {
  it('Cover · Step n · Result, 같은 단계 · 장면 (영상으로도 캐러셀로도)', () => {
    const c = make('photo-carousel', 5); valid(c);
    expect(names(c)).toEqual(['Cover', 'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5', 'Result']); expect(c.aspect).toBe('4:5');
    expect(techniqueOf(c)!.carousel).toBe(true);
    expect(sortedScenes(c.scenes).map((x) => x.assetRefs[0])).toEqual(sortedScenes(tut(5).scenes).map((x) => x.assetRefs[0]));
  });
});

describe('단계 편집', () => {
  it('설명 · 부품을 쓰면 글자가 따라온다 · 읽으면 같은 글이 나온다 (부품은 쉼표 줄 그대로)', () => {
    let s = ok(setStepCaption(tut(3), 1, 'Add tiles row by row')); s = ok(setStepParts(s, 1, '6× 1×2 tile, 4× 1×1 round plate, a, b, c, d'));
    const st = techniqueOf(s)!.steps[1]!; expect(st.caption).toBe('Add tiles row by row'); expect(st.parts).toBe('6× 1×2 tile, 4× 1×1 round plate, a, b, c, d'); valid(s);
    expect(content(s, 'step-2-cap')).toBe('Add tiles row by row'); expect(content(s, 'step-2-part-1')).toBe('6× 1×2 tile'); expect(content(s, 'step-2-part-4')).toBe('b');
    expect(content(s, 'step-2-part-5')).toBeUndefined(); // 그림에는 앞의 4개만
    expect(techniqueOf(s)!.steps[0]!.caption).toBe('');
  });
  it('설명 · 부품은 사진과 함께 움직이고 번호는 순서에서 다시 나온다', () => {
    let s = ok(setStepCaption(tut(3), 0, 'first')); s = ok(setStepCaption(s, 2, 'third')); s = ok(setStepParts(s, 2, 'x'));
    s = ok(moveStep(s, 2, 0)); const t = techniqueOf(s)!;
    expect(t.steps.map((x) => x.caption)).toEqual(['third', 'first', '']); expect(t.steps.map((x) => x.photo)).toEqual(['p3', 'p1', 'p2']); expect(t.steps[0]!.parts).toBe('x');
    expect(names(s)).toEqual(['Title', 'Step 1', 'Step 2', 'Step 3', 'Result']); expect(content(s, 'step-3-num')).toBe('step:1/3'); expect(content(s, 'step-1-num')).toBe('step:2/3'); valid(s);
  });
  it('순서를 바꿔도 글자 시간이 장면에 맞는다 (번호 · 설명 · 칩이 자기 장면 위에)', () => {
    let s = ok(setStepCaption(tut(4), 3, 'last one')); s = ok(setStepParts(s, 3, 'a, b')); s = ok(moveStep(s, 3, 1));
    for (const sc of s.scenes) for (const t of s.tracks) for (const c of t.clips) {
      if (c.id.startsWith('step-') && sc.id === `scene-${c.id.split('-').slice(0, 2).join('-')}`) { expect(c.startFrame).toBe(sc.startFrame); expect(c.durationFrames).toBe(sc.durationFrames); }
    }
  });
  it('Add: 사진이 뒤에 단계로 붙고 8개 한도를 넘으면 거절 · Remove: 하나뿐이면 거절', () => {
    let s = tut(6); expect(secs(s)).toBe(29);
    s = ok(addSteps({ ...s, assets: [...s.assets, { id: 'n1', kind: 'image' }, { id: 'n2', kind: 'image' }, { id: 'n3', kind: 'image' }] }, ['n1', 'n2'])); expect(techniqueOf(s)!.steps).toHaveLength(8);
    expect(addSteps(s, ['n3']).ok).toBe(false);
    s = ok(removeStep(s, 0)); expect(techniqueOf(s)!.steps).toHaveLength(7); expect(names(s)).toContain('Step 7');
    expect(removeStep(tut(1), 0).ok).toBe(false);
    expect(addSteps(tut(3), ['nope']).ok).toBe(false); // 프로젝트에 없는 사진
  });
  it('번호 모양 3가지 · 시간 3 · 4 · 5초 (모든 단계 장면 길이가 같이) · 영상은 45초 안', () => {
    let s = tut(5);
    for (const [style, want] of [['plain', 'plain:1/5'], ['of', 'of:1/5'], ['step', 'step:1/5']] as const) { s = ok(setNumberStyle(s, style)); expect(content(s, 'step-1-num')).toBe(want); }
    const num = (st: 'plain' | 'of') => evaluate(ok(setNumberStyle(tut(5), st)), sortedScenes(tut(5).scenes)[1]!.startFrame + 5, { format: defaultFormat })!.overlays.find((o) => o.clipId === 'step-1-num')!.text;
    expect(num('plain')).toBe('1'); expect(num('of')).toBe('1 / 5');
    for (const t of C.time.options) { const x = ok(setTimePerStep(tut(5), t)); expect(secs(x)).toBe(2 + 5 * t + 3); expect(techniqueOf(x)!.timeS).toBe(t); valid(x); }
    expect(setTimePerStep(tut(5), 7).ok).toBe(false);
    expect(secs(ok(setTimePerStep(tut(8), 5)))).toBeLessThanOrEqual(C.cardRangeS.max);
  });
  it('사진 목록을 바꾸면 남는 사진의 설명이 따라가고 새 사진은 비어서 붙는다', () => {
    let s = ok(setStepCaption(tut(3), 1, 'keep me'));
    s = ok(setStepPhotos({ ...s, assets: [...s.assets, { id: 'p9', kind: 'image' }] }, ['p2', 'p1', 'p9']));
    expect(techniqueOf(s)!.steps.map((x) => [x.photo, x.caption])).toEqual([['p2', 'keep me'], ['p1', ''], ['p9', '']]);
    expect(setStepPhotos(s, ids(9).concat('x')).ok).toBe(false);
  });
  it('Fine-tune에서 장면을 옮긴 뒤에도 syncTechnique이 글자 · 번호를 장면에 맞춘다 (moveScene이 부른다)', () => {
    const s = ok(setStepCaption(tut(3), 2, 'third'));
    const r = ok(moveScene(s, 'scene-step-3', 1)); // Title 다음 자리로
    expect(techniqueOf(r)!.steps.map((x) => x.caption)).toEqual(['third', '', '']); expect(content(r, 'step-3-num')).toBe('step:1/3'); expect(names(r)).toEqual(['Title', 'Step 1', 'Step 2', 'Step 3', 'Result']);
    expect(syncTechnique(r)).toEqual(r);
  });
  it('renumberSteps: 장면 순서에서 번호 글자 · 장면 이름만 다시 맞춘다 (다른 것은 그대로)', () => {
    const s = tut(3); const swapped: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x.id === 'scene-step-1' ? { ...x, order: 2 } : x.id === 'scene-step-3' ? { ...x, order: 4 - 0 - 2 + 0 } : x)) };
    expect(renumberSteps(s)).toEqual(s); expect(renumberSteps(swapped)).not.toBe(swapped);
  });
});

describe('Ending · 크레딧', () => {
  it('Free technique(기본)는 주소 줄이 없고 Full instructions는 작품 주소 줄(work-link)을 더한다', () => {
    const s = tut(3); expect(techniqueOf(s)!.ending).toBe('free'); expect(s.tracks.some((t) => t.id === 'track-text-cta')).toBe(false);
    const full = ok(setEnding(s, 'instructions')); expect(techniqueOf(full)!.ending).toBe('instructions');
    const result = sortedScenes(full.scenes).at(-1)!; const at = result.startFrame + 5;
    expect(evaluate(full, at, { format: defaultFormat })!.overlays.some((o) => o.text?.startsWith('View on Lefa'))).toBe(false); // 비공개 작품(work.link 없음)이면 줄이 숨는다
    const linked = { ...full, work: { ...full.work, link: 'lefa.pics/r/abc123' } };
    expect(evaluate(linked, at, { format: defaultFormat })!.overlays.find((o) => o.clipId === 'res-link')!.text).toBe('View on Lefa\nlefa.pics/r/abc123');
    expect(techniqueOf(ok(setEnding(full, 'free')))!.ending).toBe('free'); valid(full);
  });
  it('크레딧 줄은 결과 장면(마지막)에만 · 단계를 바꿔도 따라 옮긴다 · 지우면 줄이 빠진다', () => {
    let s = ok(setPhotoCredit(tut(3), 'Model by Orion Pobursky · Technique by Me')); const result = () => sortedScenes(s.scenes).at(-1)!;
    const clip = () => s.tracks.find((t) => t.id === 'track-text-credit')!.clips[0]!;
    expect(clip().startFrame).toBe(result().startFrame); expect(clip().box!.y).toBeLessThan(0.5); // 위쪽 글자 쌓기 안
    s = ok(addSteps({ ...s, assets: [...s.assets, { id: 'q', kind: 'image' }] }, ['q'])); expect(clip().startFrame).toBe(result().startFrame); expect(clip().startFrame + clip().durationFrames).toBe(s.durationFrames);
    s = ok(setEnding(s, 'instructions')); expect(clip().box!.y).toBeGreaterThan(0.14); valid(s);
    s = ok(setPhotoCredit(s, '')); expect(s.tracks.some((t) => t.id === 'track-text-credit')).toBe(false);
  });
  it('결과 장면의 글자는 서로 겹치지 않고 사진 칸 위에 있다', () => {
    const s = ok(setEnding(ok(setPhotoCredit(tut(3), 'Model by Orion Pobursky')), 'instructions'));
    const result = sortedScenes(s.scenes).at(-1)!;
    const boxes = s.tracks.flatMap((t) => t.clips).filter((c) => c.text && c.startFrame >= result.startFrame && c.box && c.box.w > 0).map((c) => c.box!).sort((a, b) => a.y - b.y);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.h - 1e-9);
    expect(result.mediaBox!.y).toBeGreaterThanOrEqual(boxes.at(-1)!.y + boxes.at(-1)!.h - 1e-9);
  });
});

describe('캐러셀 슬라이드 ↔ 장면', () => {
  it('슬라이드 = 장면 하나씩 (표지 · 단계 · 결과) · 프레임은 장면 길이의 60% 시점', () => {
    const s = make('photo-carousel', 5); const { slides, left } = carouselSlides(s); const list = sortedScenes(s.scenes);
    expect(slides).toHaveLength(7); expect(left).toEqual([]); expect(slides.map((x) => x.sceneId)).toEqual(list.map((x) => x.id));
    slides.forEach((sl, i) => { const sc = list[i]!; expect(sl.frame).toBe(sc.startFrame + Math.floor(sc.durationFrames * 0.6)); expect(sl.frame).toBeLessThan(sc.startFrame + sc.durationFrames); });
  });
  it('10장을 넘는 프로젝트는 앞의 10장만 · 빠진 장면 이름을 알려 준다 (Technique 템플릿은 10장을 넘지 않는다)', () => {
    expect(carouselSlides(make('photo-carousel', 12)).slides).toHaveLength(10); // 8단계 + 표지 + 결과
    const many = { scenes: Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, name: `Scene ${i + 1}`, order: i, startFrame: i * 60, durationFrames: 60 })) } as unknown as Pick<ProjectSnapshot, 'scenes'>;
    const r = carouselSlides(many); expect(r.slides).toHaveLength(10); expect(r.left).toEqual(['Scene 11', 'Scene 12', 'Scene 13']);
  });
  it('슬라이드 크기: 4:5 = 1080 × 1350 · 1:1 = 1080 × 1080', () => {
    expect(carouselSize('4:5')).toEqual({ width: 1080, height: 1350 }); expect(carouselSize('1:1')).toEqual({ width: 1080, height: 1080 });
  });
  it('슬라이드 프레임이 장면의 글자(번호 · 설명)가 다 나온 뒤다', () => {
    const s = ok(setStepCaption(make('photo-carousel', 3), 0, 'Lay the base plates')); const sl = carouselSlides(s).slides[1]!;
    const f = evaluate(s, sl.frame, { format: defaultFormat })!;
    const cap = f.overlays.find((o) => o.clipId === 'step-1-cap')!; expect(cap.opacity).toBe(1); expect(f.overlays.find((o) => o.clipId === 'step-1-num')!.opacity).toBe(1);
  });
});

describe('템플릿 바꾸기 · 갤러리 잠금', () => {
  it('Technique Tutorial ↔ Photo carousel: 단계 · 설명 · 부품 · 번호 모양 · 시간 · Ending을 이어 간다', () => {
    let s = ok(setStepCaption(tut(4), 1, 'Keep this')); s = ok(setStepParts(s, 1, 'a, b')); s = ok(setNumberStyle(s, 'of')); s = ok(setTimePerStep(s, 5)); s = ok(setEnding(s, 'instructions'));
    const car = applyTemplate(s, 'photo-carousel', 'keep-content', {}).snapshot; const t = techniqueOf(car)!; valid(car);
    expect(t.carousel).toBe(true); expect(t.steps.map((x) => x.caption)).toEqual(['', 'Keep this', '', '']); expect(t.steps[1]!.parts).toBe('a, b'); expect(t.numberStyle).toBe('of'); expect(t.timeS).toBe(5); expect(t.ending).toBe('instructions');
    const back = techniqueOf(applyTemplate(car, 'technique-tutorial', 'keep-content', {}).snapshot)!; expect(back.carousel).toBe(false); expect(back.steps[1]!.caption).toBe('Keep this');
  });
  it('사진 한 장이면 둘 다 고를 수 있다 (사진이 없으면 "Needs 1 photo")', () => {
    for (const slug of ['technique-tutorial', 'photo-carousel'] as const) {
      expect(templateAvailability(slug, { hasSteps: null, modelState: null, hasModel: false, photos: 1 }).ok).toBe(true);
      expect(templateAvailability(slug, { hasSteps: null, modelState: null, hasModel: false, photos: 0 })).toMatchObject({ ok: false, reason: 'Needs 1 photo' });
    }
  });
  it('Build Timelapse → Technique Tutorial로 바꾸면 사진이 단계가 된다 · 이름 · 크레딧을 이어 간다', () => {
    const base = buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(5), title: 'T', creator: 'C' }).snapshot;
    const withCredit = ok(setPhotoCredit(base, 'Model by X'));
    const r = applyTemplate(withCredit, 'technique-tutorial', 'keep-content', {}).snapshot; valid(r);
    expect(techniqueOf(r)).not.toBeNull(); expect(techniqueOf(r)!.credit).toBe('Model by X');
  });
});
describe('사진이 단계 한도보다 많을 때 고르기', () => {
  const order = ids(12);
  it('togglePhoto: 더하고 빼고, 한도(8)에 닿으면 더 못 더하고, 결과는 목록(날짜) 순서', () => {
    let sel: string[] = [];
    for (const id of ['p5', 'p2', 'p9']) sel = togglePhoto(order, sel, id, C.steps.max);
    expect(sel).toEqual(['p2', 'p5', 'p9']); // 고른 순서가 아니라 목록 순서
    sel = togglePhoto(order, sel, 'p5', C.steps.max); expect(sel).toEqual(['p2', 'p9']); // 다시 누르면 뺀다
    for (const id of order) sel = togglePhoto(order, sel, id, C.steps.max);
    expect(sel).toHaveLength(C.steps.max); expect(sel).toEqual(order.filter((x) => sel.includes(x)));
    expect(togglePhoto(order, sel, order.find((x) => !sel.includes(x))!, C.steps.max)).toEqual(sel); // 한도에서 더하기는 그대로
    expect(togglePhoto(order, sel, sel[0]!, C.steps.max)).toHaveLength(C.steps.max - 1); // 한도에서도 빼기는 된다
    expect(togglePhoto(order, ['p1'], 'nope', 8)).toEqual(['p1']);
  });
  it('firstPhotos: 8장 이하면 전부, 넘으면 앞의 8장', () => {
    expect(firstPhotos(ids(5), C.steps.max)).toHaveLength(5); expect(firstPhotos(order, C.steps.max)).toEqual(ids(8));
  });
  it('고른 사진이 단계가 된다 · 제목과 결과는 고른 마지막 사진 · 사진 자산은 모두 남는다 (다시 고를 수 있게)', () => {
    const base = tut(12); expect(techniqueOf(base)!.steps.map((x) => x.photo)).toEqual(ids(8)); // 고르지 않으면 앞의 8장
    const r = applyTemplate(buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos: order, title: 'T', creator: 'C' }).snapshot, 'technique-tutorial', 'keep-content', { steps: ['p3', 'p7', 'p12'].map((photo) => ({ photo })) }).snapshot;
    valid(r); const t = techniqueOf(r)!;
    expect(t.steps.map((x) => x.photo)).toEqual(['p3', 'p7', 'p12']); expect(t.coverPhoto).toBe('p12'); expect(t.resultPhoto).toBe('p12'); expect(names(r)).toEqual(['Title', 'Step 1', 'Step 2', 'Step 3', 'Result']);
    expect(r.assets.filter((a) => a.kind === 'image')).toHaveLength(12);
    const chosen = ok(setStepPhotos(r, ['p1', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'])); expect(techniqueOf(chosen)!.steps).toHaveLength(8); expect(setStepPhotos(r, ids(9)).ok).toBe(false);
  });
});

describe('설명 · 부품 칸: 끝 빈칸 보존 (칸에서 단어 사이 빈칸을 칠 수 있다)', () => {
  it('"hello "를 쓰면 다시 읽어도 "hello "이고, 한 글자씩 쳐도 단어 사이 빈칸이 남는다', () => {
    let s = ok(setStepCaption(tut(2), 0, 'hello ')); expect(techniqueOf(s)!.steps[0]!.caption).toBe('hello ');
    let typed = tut(2); let text = '';
    for (const ch of 'Add tiles row') { text += ch; typed = ok(setStepCaption(typed, 0, techniqueOf(typed)!.steps[0]!.caption + ch)); }
    expect(techniqueOf(typed)!.steps[0]!.caption).toBe(text);
    s = ok(setStepParts(s, 0, '2× 1×2 plate, ')); expect(techniqueOf(s)!.steps[0]!.parts).toBe('2× 1×2 plate, ');
    s = ok(setStepParts(s, 0, '2× 1×2 plate, 4× ')); expect(techniqueOf(s)!.steps[0]!.parts).toBe('2× 1×2 plate, 4× ');
    valid(s); expect(content(s, 'step-1-cap')).toBe('hello '); // 그릴 때는 resolveText가 trim
    const f = evaluate(s, sortedScenes(s.scenes)[1]!.startFrame + 10, { format: defaultFormat })!;
    expect(f.overlays.find((o) => o.clipId === 'step-1-cap')!.text).toBe('hello');
  });
});

describe('Fine-tune에서 고친 단계 글자는 다시 만들어도 남는다', () => {
  const styled = () => {
    let s = ok(setStepParts(ok(setStepCaption(tut(4), 1, 'Keep')), 1, 'a, b'));
    s = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'step-1-num' ? { ...c, textStyle: { ...c.textStyle!, color: '#ff0000' } }
      : c.id === 'step-2-part-1' ? { ...c, textStyle: { ...c.textStyle!, size: 44 } } : c.id === 'step-2-cap' ? { ...c, textStyle: { ...c.textStyle!, weight: 400 as const }, opacity: 0.8 } : c)) })) };
    return s;
  };
  const clipOf = (s: ProjectSnapshot, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!;
  it('색 · 굵기 · 크기 · 투명도: 장면을 옮기거나 지우거나 시간 · 번호 모양을 바꿔도 이어받는다', () => {
    for (const next of [ok(moveScene(styled(), 'scene-step-3', 1)), ok(setTimePerStep(styled(), 5)), ok(setNumberStyle(styled(), 'plain')), ok(setStepCaption(styled(), 0, 'x'))]) {
      expect(clipOf(next, 'step-1-num').textStyle!.color).toBe('#ff0000'); expect(clipOf(next, 'step-2-part-1').textStyle!.size).toBe(44);
      expect(clipOf(next, 'step-2-cap').textStyle!.weight).toBe(400); expect(clipOf(next, 'step-2-cap').opacity).toBe(0.8);
    }
  });
  it('다른 비율로 바꿔도(reflowSnapshot · 4:5 내보내기) 남는다', () => {
    const r = reflowSnapshot(styled(), '4:5'); expect(r.aspect).toBe('4:5');
    expect(clipOf(r, 'step-1-num').textStyle!.color).toBe('#ff0000'); expect(clipOf(r, 'step-2-part-1').textStyle!.size).toBe(44);
  });
  it('직접 고친 칩 글자는 부품 줄이 그대로인 동안 남고, 부품 줄을 고치면 새로 만든다', () => {
    let s = styled(); s = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'step-2-part-1' ? { ...c, text: { binding: 'custom' as const, content: 'my chip' } } : c)) })) };
    expect(content(ok(setTimePerStep(s, 5)), 'step-2-part-1')).toBe('my chip');
    expect(content(ok(setStepParts(s, 1, 'x, y')), 'step-2-part-1')).toBe('x');
  });
  it('사람이 옮긴(moved) 글자: 그 비율에서 따로 둔 자리(boxes)를 쓰고, 없으면 옛 비율의 자리를 새 비율로 옮긴다', () => {
    const mine = { x: 0.2, y: 0.5, w: 0.5, h: 0.1 }; const own = { x: 0.1, y: 0.3, w: 0.4, h: 0.1 };
    let s = styled(); s = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'step-2-cap' ? { ...c, moved: true, box: mine, boxes: { '1:1': own } } : c)) })) };
    expect(clipOf(reflowSnapshot(s, '1:1'), 'step-2-cap').box).toEqual(own);
    const other = clipOf(reflowSnapshot(s, '4:5'), 'step-2-cap'); expect(other.moved).toBe(true); expect(other.box).not.toEqual(stepLayout('4:5').captionBox);
    expect(clipOf(ok(moveScene(s, 'scene-step-3', 1)), 'step-2-cap').box).toEqual(mine); // 같은 비율이면 그 자리 그대로
  });
});

describe('Fine-tune에서 단계 장면 복사', () => {
  it('번호 붙은 새 단계가 바로 뒤에 생기고 설명 · 부품도 같이 · 번호가 다시 매겨진다', () => {
    const s = ok(setStepParts(ok(setStepCaption(tut(3), 1, 'Twice')), 1, 'a, b'));
    const r = duplicateScene(s, 'scene-step-2'); const d = ok(r); const t = techniqueOf(d)!;
    expect(t.steps).toHaveLength(4); expect(t.steps.map((x) => x.caption)).toEqual(['', 'Twice', 'Twice', '']); expect(t.steps[2]!.parts).toBe('a, b');
    expect(names(d)).toEqual(['Title', 'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Result']); expect(content(d, 'step-1-num')).toBe('step:1/4'); valid(d);
    expect((r as { sceneId?: string }).sceneId).toMatch(/^scene-step-\d+$/);
  });
  it('단계가 8개면 복사를 막는다 · 표지 · 결과 복사는 보통 복사', () => {
    expect(duplicateScene(tut(8), 'scene-step-1').ok).toBe(false);
    const c = duplicateScene(tut(3), 'scene-result'); expect(c.ok).toBe(true); expect(techniqueOf((c as { snapshot: ProjectSnapshot }).snapshot)!.steps).toHaveLength(3);
  });
});

describe('슬라이드 프레임은 들어오는 전환이 끝난 뒤', () => {
  it('전환이 장면 길이의 60%보다 길면 전환이 끝난 프레임', () => {
    const s = make('photo-carousel', 3); const sc = sortedScenes(s.scenes)[1]!;
    const withT = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, transition: { type: 'cross-dissolve' as const, durationFrames: sc.durationFrames - 5 } } : x)) };
    expect(carouselSlides(withT).slides[1]!.frame).toBe(sc.startFrame + sc.durationFrames - 5); expect(carouselSlides(s).slides[1]!.frame).toBe(sc.startFrame + Math.floor(sc.durationFrames * 0.6));
  });
});

describe('캐러셀 파일 크기 어림 (실측 대비)', () => {
  // 실측: 슬라이드 10장짜리 Photo carousel(시드 사진 · 단계마다 설명 + 칩 2개)을 실제로 내보내 받은 zip의 크기 (MB)
  const measured = [['4:5', 'png', 16.02], ['4:5', 'jpg', 2.27], ['1:1', 'png', 12.34], ['1:1', 'jpg', 1.85]] as const;
  it.each(measured)('%s %s: 어림이 실제 zip 크기의 1.0~1.3배', (aspect, format, zipMB) => {
    const est = carouselEstimateMB(carouselSize(aspect), 10, format);
    expect(est / zipMB, `${aspect} ${format}: about ${est} MB vs ${zipMB} MB`).toBeGreaterThanOrEqual(1.0); expect(est / zipMB).toBeLessThanOrEqual(1.3);
  });
  it('슬라이드 수에 비례하고 최소 0.1 MB', () => {
    expect(carouselEstimateMB(carouselSize('4:5'), 1, 'jpg')).toBeLessThan(carouselEstimateMB(carouselSize('4:5'), 2, 'jpg') + 0.001); expect(carouselEstimateMB({ width: 1, height: 1 }, 1, 'jpg')).toBe(0.1);
  });
});

describe('품질 점검 · 스냅샷 규칙', () => {
  it('설명이 2줄을 넘으면 "The caption in step {n} is cut", 부품이 4개를 넘으면 "Step {n} lists more parts than fit" (권고만)', () => {
    let s = ok(setStepCaption(tut(3), 0, 'Overlap the plates like shingles so the roof sheds the snow nicely and evenly across'));
    s = ok(setStepParts(s, 1, 'a, b, c, d, e'));
    const items = runQualityCheck({ snapshot: s, aspect: s.aspect, bounds: null }).items.filter((x) => x.rule === 'title_long');
    expect(items.map((x) => [x.title, x.severity, x.params])).toEqual([
      ['The caption in step {n} is cut', 'advice', { n: 1, max: 60 }], ['Step {n} lists more parts than fit', 'advice', { n: 2, max: 4 }]]);
    expect(runQualityCheck({ snapshot: tut(3), aspect: '9:16', bounds: null }).items.filter((x) => x.rule === 'title_long')).toEqual([]);
  });
  it('mediaBox는 사진 장면만 가질 수 있다 · 범위 밖 상자는 거절', () => {
    const s = tut(2); expect(validateSnapshot({ ...s, scenes: s.scenes.map((x, i) => (i ? x : { ...x, kind: 'model' as const })) }).ok).toBe(false);
    expect(validateSnapshot({ ...s, scenes: s.scenes.map((x, i) => (i ? x : { ...x, mediaBox: { x: 0, y: 5, w: 1, h: 1 } })) }).ok).toBe(false);
    expect(validateSnapshot({ ...s, tracks: s.tracks.map((t) => (t.id === 'track-text-step-num' ? { ...t, clips: t.clips.map((c) => ({ ...c, text: { binding: 'nope' as never, content: '' } })) } : t)) }).ok).toBe(false);
  });
  it('evaluate의 media 상태가 그릴 칸(box)을 실어 나른다 · 칸이 없는 옛 장면은 그대로', () => {
    const s = tut(2); const f = evaluate(s, sortedScenes(s.scenes)[1]!.startFrame + 5, { format: defaultFormat })!;
    expect(f.media!.box).toEqual(stepLayout('9:16').photoBox);
    const old = { ...s, scenes: s.scenes.map(({ mediaBox: _b, ...x }) => { void _b; return x; }) };
    expect(evaluate(old, 10, { format: defaultFormat })!.media!.box).toBeUndefined();
  });
});
describe('단계 번호 알약 — 글자가 알약 색과 같아지지 않는다', () => {
  const pillOf = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === 'step-1-num')!.textStyle!;
  it.each(['technique-tutorial', 'photo-carousel'] as const)('%s: 어떤 배경으로 바꿔도 번호는 알약과 대비가 난다', (slug) => {
    let s = make(slug, 3);
    for (const bg of [...MEDIA_BACKGROUNDS, 'warm_paper' as const]) {
      s = ok(setProjectBackground(s, bg));
      const st = pillOf(s);
      expect(st.color, bg).not.toBe(st.background!.color);
      expect(contrastRatio(st.color, st.background!.color)!, bg).toBeGreaterThan(7);
    }
  });
  it('Build Timelapse에서 템플릿을 바꿔 와도 번호는 읽힌다 (템플릿 바꾸기 길)', () => {
    const from = buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(4), title: 'T', creator: 'C' }).snapshot;
    const s = applyTemplate(from, 'technique-tutorial', 'keep-content', {}).snapshot; const st = pillOf(s);
    expect(contrastRatio(st.color, st.background!.color)!).toBeGreaterThan(7);
  });
  it('품질 점검이 번호에 대비 경고("1:1")를 내지 않는다', () => {
    const s = ok(setProjectBackground(tut(3), 'sunny'));
    expect(runQualityCheck({ snapshot: s, aspect: s.aspect, bounds: null }).items.filter((x) => x.rule === 'text_contrast')).toEqual([]);
  });
});
const setT = (s: ProjectSnapshot, t: number) => ok(setTimePerStep(s, t));
