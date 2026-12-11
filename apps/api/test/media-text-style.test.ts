// 슬라이스 C — 글자 모양(외곽선 · 그림자 · 배경 상자 · 글꼴) · 글자 움직임(In · Out · Loop) · 글자 카드 (순수, DB 없음).
// 움직임은 프레임 결정이어야 한다 (어디로 스크럽해도 같은 그림), 예전 페이드는 그대로 읽혀야 한다, 새 선택 필드는 검증이 받고 나쁜 값은 막는다
import { describe, expect, it } from 'vitest';
import {
  TEXT_ANIM_CONFIG, TEXT_CARD_IDS, TEXT_CARDS, TEXT_FONTS, TEXT_LOOKS, TEXT_LOOK_IDS, TEXT_STYLE_CONFIG, MAX_EXTRA_FONTS, DEFAULT_FONT_ID,
} from '../src/lib/media-text-style-config';
import {
  addTextCard, applyLook, buildProjectFromTemplate, cardLines, drawWeight, effectiveAnim, evaluate, fontById, fontStack, layoutText, letterAlpha, lookOf, maxAnimFrames, NO_MOTION, remapFps,
  resolveFontWeight, safeZoneEdges, setAnimSlot, setLoopSlot, splitClip, textMotion, typedCount, validateSnapshot, type Clip, type ProjectSnapshot, type TextStyle,
} from '../src/lib/media-scene';
import { applyTemplate } from '../src/lib/media-scene/templates';
import { runQualityCheck, textBackdrop } from '../src/lib/media-scene/quality';
import { reflowSnapshot } from '../src/lib/media-scene/reflow';
import { boxLines, textLinesNeeded } from '../src/lib/media-scene/text-edit';
import { estimateTextWidth } from '../src/lib/media-scene/text-measure';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { TEXT_CARD_LIMITS } from '../src/lib/media-text-style-config';

const base = (o: { link?: string | null; creator?: string | null; partCount?: number | null } = {}): ProjectSnapshot => {
  const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'Gingerbread House', creator: 'Lefa Samples', partCount: 1461, ...o }).snapshot;
  return o.link === undefined ? { ...s, work: { ...s.work, link: 'lefa.pics/r/gingerbread-house' } } : { ...s, work: { ...s.work, link: o.link } };
};
const clips = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips);
const textClip = (s: ProjectSnapshot) => clips(s).find((c) => c.type === 'text' && c.text?.binding === 'title')!;
const withClip = (s: ProjectSnapshot, id: string, patch: Partial<Clip>): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) })) });
const ok = (s: unknown) => { const r = validateSnapshot(s); if (!r.ok) throw new Error(JSON.stringify(r.issues)); return r.snapshot; };
/** 클립 모양만 있는 가짜 (textMotion · effectiveAnim이 읽는 필드) */
const fake = (o: Partial<Pick<Clip, 'startFrame' | 'durationFrames' | 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'>> = {}) => ({ startFrame: 30, durationFrames: 120, fadeInFrames: 0, fadeOutFrames: 0, ...o });
/** evaluate가 예전부터 쓰던 페이드 식 */
const oldFade = (c: { startFrame: number; durationFrames: number; fadeInFrames: number; fadeOutFrames: number }, frame: number) => {
  const into = frame - c.startFrame, left = c.startFrame + c.durationFrames - 1 - frame; let k = 1;
  if (c.fadeInFrames > 0 && into < c.fadeInFrames) k = Math.min(k, (into + 1) / (c.fadeInFrames + 1));
  if (c.fadeOutFrames > 0 && left < c.fadeOutFrames) k = Math.min(k, (left + 1) / (c.fadeOutFrames + 1));
  return k;
};

describe('text look fields (stroke · shadow · background · family)', () => {
  const styled = (st: Record<string, unknown>) => { const s = base(); const c = textClip(s); return withClip(s, c.id, { textStyle: { ...c.textStyle!, ...st } as TextStyle }); };

  it('accepts the new optional fields, and old styles without them stay valid', () => {
    expect(validateSnapshot(base()).ok).toBe(true);
    const full = styled({ stroke: { width: 3, color: '#e5674f' }, shadow: { color: '#000000a6', blur: 14, dx: 0, dy: 4 }, background: { color: '#ffffff', opacity: 0.94, corners: 'round' }, family: 'noto-serif' });
    expect(validateSnapshot(full).ok).toBe(true);
    // 모르는 글꼴 id도 받는다 (글꼴을 나중에 빼도 저장된 프로젝트가 열린다) — 그릴 때 기본 글꼴
    expect(validateSnapshot(styled({ family: 'removed-later' })).ok).toBe(true);
    expect(fontById('removed-later').id).toBe(DEFAULT_FONT_ID);
  });

  it('rejects bad colours, sizes and font ids with a path', () => {
    const bad: [Record<string, unknown>, string][] = [
      [{ stroke: { width: 3, color: 'red' } }, 'stroke.color'],
      [{ stroke: { width: 0, color: '#e5674f' } }, 'stroke.width'],
      [{ stroke: { width: TEXT_STYLE_CONFIG.stroke.width.max + 1, color: '#e5674f' } }, 'stroke.width'],
      [{ shadow: { color: '#000', blur: 14, dx: 0, dy: 4 } }, 'shadow.color'],
      [{ shadow: { color: '#000000', blur: -1, dx: 0, dy: 4 } }, 'shadow.blur'],
      [{ shadow: { color: '#000000', blur: 1, dx: 999, dy: 4 } }, 'shadow.dx'],
      [{ background: { color: '#ffffff', opacity: 2, corners: 'round' } }, 'background.opacity'],
      [{ background: { color: '#ffffff', opacity: 0.01, corners: 'round' } }, 'background.opacity'],
      [{ background: { color: '#ffffff', opacity: 1, corners: 'triangle' } }, 'background.corners'],
      [{ family: 'Noto Serif!' }, 'family'],
      [{ family: 7 }, 'family'],
    ];
    for (const [st, path] of bad) {
      const r = validateSnapshot(styled(st));
      expect(r.ok, JSON.stringify(st)).toBe(false);
      if (!r.ok) expect(r.issues.some((i) => i.path.endsWith(path)), `${JSON.stringify(st)} → ${r.issues.map((i) => i.path).join(', ')}`).toBe(true);
    }
  });

  it('Looks: apply, recognise, and fall back to Custom after any edit; font · size · alignment are never touched', () => {
    const st: TextStyle = { size: 72, weight: 700, color: '#ffffff', align: 'center', family: 'noto-serif' };
    expect(lookOf(st)).toBe('clean');
    for (const id of TEXT_LOOK_IDS) {
      const next = applyLook(st, id);
      expect(lookOf(next), id).toBe(id);
      expect([next.size, next.weight, next.align, next.family]).toEqual([72, 700, 'center', 'noto-serif']);
    }
    const box = applyLook(st, 'caption-box');
    expect(box.color).toBe(TEXT_LOOKS['caption-box'].color); expect(box.background?.corners).toBe('round');
    // 외곽선 → 그림자 Look으로 바꾸면 이전 외곽선은 사라진다
    const swapped = applyLook(applyLook(st, 'outline'), 'soft-shadow');
    expect(swapped.stroke).toBeUndefined(); expect(swapped.shadow).toBeDefined();
    // 한 칸이라도 고치면 Custom
    expect(lookOf({ ...applyLook(st, 'outline'), stroke: { ...TEXT_LOOKS.outline.stroke!, width: 4 } })).toBe('custom');
    expect(lookOf({ ...applyLook(st, 'caption-box'), color: '#ff0000' })).toBe('custom');
    for (const id of TEXT_LOOK_IDS) expect(validateSnapshot(withClip(base(), textClip(base()).id, { textStyle: applyLook(textClip(base()).textStyle!, id) })).ok, id).toBe(true);
  });

  it('fonts: at most the allowed extra families, each with a licence, and a weight the family really has', () => {
    const extra = TEXT_FONTS.filter((f) => f.id !== DEFAULT_FONT_ID);
    expect(extra.length).toBeLessThanOrEqual(MAX_EXTRA_FONTS);
    for (const f of TEXT_FONTS) { expect(f.license.id).toBe('OFL-1.1'); expect(f.license.holder.length).toBeGreaterThan(0); expect(f.weights.length).toBeGreaterThan(0); }
    const one = fontById('black-han-sans');
    expect([400, 500, 700].map((w) => resolveFontWeight(one, w))).toEqual([400, 400, 400]);
    expect(resolveFontWeight(fontById('noto-serif'), 500)).toBe(400); // 같은 거리면 가는 쪽
    expect(drawWeight({ weight: 700, family: 'nanum-pen-script' })).toBe(400);
    expect(drawWeight({ weight: 500 })).toBe(500);
    expect(fontStack(undefined)).toBe('"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif'); // 예전 글꼴 문자열 그대로
    expect(fontStack('noto-serif').startsWith('"Noto Serif KR", "Noto Serif JP", "Wanted Sans Variable"')).toBe(true);
  });
});

describe('animation: frame-deterministic, composes with the old fade', () => {
  it('a clip without textAnim reads its old fade as In/Out Fade — same opacity as always', () => {
    const c = fake({ fadeInFrames: 12, fadeOutFrames: 9 });
    const a = effectiveAnim(c);
    expect(a.in).toEqual({ preset: 'fade', frames: 12 }); expect(a.out).toEqual({ preset: 'fade', frames: 9 }); expect([a.legacyIn, a.legacyOut]).toEqual([true, true]);
    for (let f = c.startFrame; f < c.startFrame + c.durationFrames; f++) expect(textMotion(c, f, 30).alpha, `frame ${f}`).toBeCloseTo(oldFade(c, f), 12);
    // evaluate()도 같다: 오버레이 투명도 = 예전 식 (textAnim이 없으면 식 자체가 예전 그대로)
    const s = base(); const t = textClip(s); const w = withClip(s, t.id, { fadeInFrames: 10, fadeOutFrames: 6, opacity: 0.8 });
    const tc = clips(w).find((x) => x.id === t.id)!;
    for (const f of [tc.startFrame, tc.startFrame + 4, tc.startFrame + 10, tc.startFrame + tc.durationFrames - 3, tc.startFrame + tc.durationFrames - 1]) {
      const o = evaluate(w, f)!.overlays.find((x) => x.clipId === t.id)!;
      expect(o.opacity).toBeCloseTo(0.8 * oldFade(tc, f), 12); expect(o.motion).toBeUndefined();
    }
  });

  it('every frame is a pure function of (clip, frame): scrubbing in any order gives the same value', () => {
    const c = fake({ durationFrames: 90, textAnim: { in: { preset: 'rise', frames: 18, dir: 'below' }, out: { preset: 'slide', frames: 12, dir: 'left' }, loop: { preset: 'sway', cycleFrames: 24 } } });
    const order = Array.from({ length: 100 }, (_, i) => 20 + i);
    const forward = order.map((f) => textMotion(c, f, 30));
    const shuffled = [...order].sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101));
    const back = new Map(shuffled.map((f) => [f, textMotion(c, f, 30)] as const));
    order.forEach((f, i) => expect(back.get(f)).toEqual(forward[i]));
    // 클립 밖은 움직임 없음
    expect(textMotion(c, 29, 30)).toEqual(NO_MOTION); expect(textMotion(c, 30 + 90, 30)).toEqual(NO_MOTION);
  });

  it('In animates from hidden to settled and Out mirrors it; the opacity is the smaller of the two', () => {
    const c = fake({ durationFrames: 60, textAnim: { in: { preset: 'rise', frames: 15 }, out: { preset: 'fade', frames: 10 } }, fadeOutFrames: 10 });
    const first = textMotion(c, 30, 30), mid = textMotion(c, 37, 30), settled = textMotion(c, 60, 30), last = textMotion(c, 89, 30);
    expect(first.alpha).toBeGreaterThan(0); expect(first.alpha).toBeLessThan(mid.alpha); expect(first.dy).toBeGreaterThan(mid.dy); // 아래에서 올라온다
    expect(settled).toEqual(NO_MOTION);
    expect(last.alpha).toBeCloseTo(1 / 11, 12); // Out Fade = 예전 페이드 식
    // 새 슬롯이 있으면 그 슬롯의 예전 페이드 길이는 무시한다
    expect(effectiveAnim(c).in).toMatchObject({ preset: 'rise', frames: 15 });
    expect(textMotion(fake({ durationFrames: 60, fadeInFrames: 50, textAnim: { in: { preset: 'pop', frames: 6 } } }), 40, 30).alpha).toBe(1);
  });

  it('each preset ends exactly settled, and typewriter / letters reveal in order', () => {
    for (const preset of TEXT_ANIM_CONFIG && (['fade', 'rise', 'pop', 'typewriter', 'slide', 'letters'] as const)) {
      const c = fake({ durationFrames: 100, textAnim: { in: { preset, frames: 20 }, out: { preset, frames: 20 } } });
      expect(textMotion(c, 30 + 20, 30), preset).toEqual(NO_MOTION); // In이 끝난 첫 프레임
      expect(textMotion(c, 30 + 50, 30), preset).toEqual(NO_MOTION);
      expect(textMotion(c, 30, 30).alpha, preset).toBeGreaterThanOrEqual(0);
    }
    expect([0, 0.25, 0.5, 1].map((p) => typedCount(p, 8))).toEqual([0, 2, 4, 8]);
    const a = [0, 1, 2, 3, 4].map((i) => letterAlpha(0.4, i, 5));
    expect(a).toEqual([...a].sort((x, y) => y - x)); // 앞 글자가 먼저
    expect(letterAlpha(0, 3, 5)).toBe(0); expect(letterAlpha(1, 4, 5)).toBe(1);
    const tw = textMotion(fake({ durationFrames: 100, textAnim: { in: { preset: 'typewriter', frames: 20 } } }), 40, 30);
    expect(tw.reveal).toMatchObject({ kind: 'type' }); expect(tw.reveal!.progress).toBeCloseTo(11 / 21, 12);
  });

  it('Loop moves only between In and Out, starts and ends at rest, repeats every cycle', () => {
    const c = fake({ durationFrames: 240, textAnim: { in: { preset: 'fade', frames: 20 }, out: { preset: 'fade', frames: 20 }, loop: { preset: 'float', cycleFrames: 30 } }, fadeInFrames: 0 });
    const during = (f: number) => textMotion(c, f, 30).dy;
    expect(during(30 + 5)).toBe(0); // In 안
    expect(during(30 + 239 - 5)).toBe(0); // Out 안
    const peak = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(during(30 + 60 + i))));
    expect(peak).toBeGreaterThan(0.01); expect(peak).toBeLessThanOrEqual(TEXT_ANIM_CONFIG.loop.floatEm + 1e-9);
    expect(during(30 + 100)).toBeCloseTo(during(30 + 130), 9); // 한 바퀴 뒤 같은 값
    // 다른 Loop 프리셋: 크기 · 기울기
    expect(textMotion(fake({ durationFrames: 240, textAnim: { loop: { preset: 'pulse', cycleFrames: 30 } } }), 30 + 60 + 7, 30).scale).not.toBe(1);
    expect(textMotion(fake({ durationFrames: 240, textAnim: { loop: { preset: 'sway', cycleFrames: 30 } } }), 30 + 60 + 7, 30).rotate).not.toBe(0);
  });

  it('a slot is cut to half the clip so In and Out never overlap, and stays valid after trimming', () => {
    const c = fake({ durationFrames: 40, textAnim: { in: { preset: 'rise', frames: 1800 }, out: { preset: 'rise', frames: 1800 } } });
    expect(effectiveAnim(c).in!.frames).toBe(20); expect(effectiveAnim(c).out!.frames).toBe(20); expect(maxAnimFrames(40)).toBe(20);
    expect(effectiveAnim(c).in!.frames + effectiveAnim(c).out!.frames).toBeLessThanOrEqual(40); // 둘이 클립 안에서 겹치지 않는다
    expect(textMotion(c, 30 + 19, 30).dy).toBeGreaterThanOrEqual(0); // In의 마지막 프레임까지 Out은 시작하지 않는다
    const s = base(); const t = textClip(s);
    expect(validateSnapshot(withClip(s, t.id, { textAnim: { in: { preset: 'rise', frames: 90 }, loop: { preset: 'float', cycleFrames: 40 } } })).ok).toBe(true);
  });

  it('validation rejects bad animation values', () => {
    const s = base(); const t = textClip(s);
    const bad: [unknown, string][] = [
      [{ in: { preset: 'spin', frames: 10 } }, 'in.preset'], [{ in: { preset: 'rise', frames: 0 } }, 'in.frames'], [{ in: { preset: 'rise', frames: 1.5 } }, 'in.frames'],
      [{ out: { preset: 'rise', frames: TEXT_ANIM_CONFIG.maxFrames + 1 } }, 'out.frames'], [{ in: { preset: 'rise', frames: 5, dir: 'up' } }, 'in.dir'],
      [{ loop: { preset: 'float', cycleFrames: 0 } }, 'loop.cycleFrames'], [{ loop: { preset: 'wobble', cycleFrames: 10 } }, 'loop.preset'], ['rise', 'textAnim'],
    ];
    for (const [a, path] of bad) {
      const r = validateSnapshot(withClip(s, t.id, { textAnim: a as never }));
      expect(r.ok, JSON.stringify(a)).toBe(false);
      if (!r.ok) expect(r.issues.some((i) => i.path.endsWith(path)), JSON.stringify(a)).toBe(true);
    }
  });

  it('UI patches: Fade is stored as the old fade field, other presets as textAnim; None clears; the other slot is kept', () => {
    const c = { ...fake({ durationFrames: 120 }), textAnim: undefined as Clip['textAnim'] };
    const fade = setAnimSlot(c, 'in', { preset: 'fade', frames: 18 });
    expect(fade).toMatchObject({ fadeInFrames: 18, fadeOutFrames: 0 }); expect(fade.textAnim).toBeUndefined();
    const rise = setAnimSlot({ ...c, ...fade }, 'in', { preset: 'rise', frames: 18, dir: 'above' });
    expect(rise.fadeInFrames).toBe(0); expect(rise.textAnim).toEqual({ in: { preset: 'rise', frames: 18, dir: 'above' } });
    const both = setAnimSlot({ ...c, ...rise }, 'out', { preset: 'fade', frames: 9 });
    expect(both).toMatchObject({ fadeOutFrames: 9, textAnim: { in: { preset: 'rise', frames: 18, dir: 'above' } } });
    const noIn = setAnimSlot({ ...c, ...both }, 'in', null);
    expect(noIn.textAnim).toBeUndefined(); expect(noIn.fadeOutFrames).toBe(9);
    // 길이는 클립의 절반까지
    expect(setAnimSlot(c, 'in', { preset: 'rise', frames: 999 }).textAnim!.in!.frames).toBe(60);
    const loop = setLoopSlot(rise, { preset: 'pulse', cycleFrames: 24 });
    expect(loop.textAnim).toEqual({ in: { preset: 'rise', frames: 18, dir: 'above' }, loop: { preset: 'pulse', cycleFrames: 24 } });
    expect(setLoopSlot({ textAnim: { loop: { preset: 'pulse', cycleFrames: 24 } } }, null).textAnim).toBeUndefined();
  });

  it('evaluate() puts the motion on the overlay only while it moves; opacity carries the alpha', () => {
    const s = base(); const t = textClip(s);
    const w = withClip(s, t.id, { textAnim: { in: { preset: 'slide', frames: 12, dir: 'left' } } });
    const tc = clips(w).find((x) => x.id === t.id)!;
    const early = evaluate(w, tc.startFrame + 2)!.overlays.find((o) => o.clipId === t.id)!;
    expect(early.motion).toBeDefined(); expect(early.motion!.dx).toBeLessThan(0); expect(early.opacity).toBeLessThan(1);
    expect(evaluate(w, tc.startFrame + 30)!.overlays.find((o) => o.clipId === t.id)!.motion).toBeUndefined();
    // 같은 프레임을 두 번 · 거꾸로 불러도 같다
    expect(evaluate(w, tc.startFrame + 2)).toEqual(evaluate(w, tc.startFrame + 2));
  });

  it('remapFps scales the animation lengths; splitting a clip gives In to the left half and Out to the right', () => {
    const s = base(); const t = textClip(s);
    const w = withClip(s, t.id, { textAnim: { in: { preset: 'rise', frames: 15 }, out: { preset: 'pop', frames: 9 }, loop: { preset: 'float', cycleFrames: 30 } } });
    const r = remapFps(w, 60).snapshot; const c = clips(r).find((x) => x.id === t.id)!;
    expect(c.textAnim).toEqual({ in: { preset: 'rise', frames: 30 }, out: { preset: 'pop', frames: 18 }, loop: { preset: 'float', cycleFrames: 60 } });
    expect(validateSnapshot(r).ok).toBe(true);
    const at = clips(w).find((x) => x.id === t.id)!;
    const sp = splitClip(w, t.id, at.startFrame + Math.floor(at.durationFrames / 2));
    if (!sp.ok) throw new Error(sp.reason);
    const [left, right] = [clips(sp.snapshot).find((x) => x.id === t.id)!, clips(sp.snapshot).find((x) => x.id === sp.newClipId)!];
    expect(left.textAnim).toEqual({ in: { preset: 'rise', frames: 15 }, loop: { preset: 'float', cycleFrames: 30 } });
    expect(right.textAnim).toEqual({ out: { preset: 'pop', frames: 9 }, loop: { preset: 'float', cycleFrames: 30 } });
    expect(validateSnapshot(sp.snapshot).ok).toBe(true);
  });
});

describe('layout: one function for preview and export', () => {
  const measure = (px: number) => (s: string) => s.length * px * 0.6;
  it('without a background box it is exactly the old layout: lines from the box top, 1.3 line height, left / centre / right', () => {
    const px = 40; const l = layoutText('Gingerbread House', { w: 600, h: 80 }, { align: 'center' }, px, measure(px));
    expect(l.bg).toBeNull(); expect(l.lines).toHaveLength(1);
    expect(l.lines[0]!.x).toBeCloseTo((600 - l.lines[0]!.w) / 2, 9); expect(l.lines[0]!.y).toBe(0);
    const r = layoutText('Hi', { w: 600, h: 80 }, { align: 'right' }, px, measure(px));
    expect(r.lines[0]!.x + r.lines[0]!.w).toBeCloseTo(600, 9);
    const left = layoutText('Hi', { w: 600, h: 80 }, { align: 'left' }, px, measure(px));
    expect(left.lines[0]!.x).toBe(0);
  });

  it('a background box hugs the text inside the text box: padding never leaves the box, so safe-zone and clamp maths stay the same', () => {
    const px = 48; const st = { align: 'left' as const, background: { color: '#ffffff', opacity: 1, corners: 'round' as const } };
    const l = layoutText('Gingerbread House and a very long second part of the title', { w: 500, h: px * 1.3 * 2 }, st, px, measure(px));
    expect(l.bg).not.toBeNull();
    const b = l.bg!;
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(500 + 1e-9); expect(b.y).toBe(0); expect(b.h).toBeCloseTo(l.lines.length * px * 1.3, 9);
    expect(l.lines.length).toBeLessThanOrEqual(2);
    for (const line of l.lines) { expect(line.x).toBeGreaterThanOrEqual(b.x - 1e-9); expect(line.x + line.w).toBeLessThanOrEqual(b.x + b.w + 1e-9); }
    expect(b.r).toBeCloseTo(TEXT_STYLE_CONFIG.background.radiusEm * px, 9);
    for (const [corners, r] of [['square', 0], ['pill', b.h / 2]] as const) expect(layoutText('Hi', { w: 500, h: 80 }, { align: 'left', background: { ...st.background, corners } }, px, measure(px)).bg!.r).toBeCloseTo(corners === 'pill' ? (px * 1.3) / 2 : r, 9);
  });

  it('char counts are continuous across lines (letter-by-letter and typewriter index the same characters in both renderers)', () => {
    const px = 40; const l = layoutText('aaa bbb ccc ddd', { w: 130, h: px * 1.3 * 4 }, { align: 'left' }, px, measure(px));
    expect(l.lines.length).toBeGreaterThan(1);
    expect(l.lines.map((x) => x.first)).toEqual(l.lines.map((_, i) => l.lines.slice(0, i).reduce((n, x) => n + x.count, 0)));
    expect(l.chars).toBe(l.lines.reduce((n, x) => n + x.count, 0));
  });
});

describe('text cards', () => {
  it('each card adds its linked-text clips in one snapshot, as ordinary valid clips on free tracks', () => {
    const s = base();
    for (const id of TEXT_CARD_IDS) {
      const r = addTextCard(s, id, 30, { color: '#ffffff' });
      if (!r.ok) throw new Error(`${id}: ${r.reason}`);
      expect(r.clipIds, id).toHaveLength(TEXT_CARDS[id].lines.length); expect(r.dropped).toEqual([]);
      ok(r.snapshot);
      const made = r.clipIds.map((cid) => clips(r.snapshot).find((c) => c.id === cid)!);
      expect(made.map((c) => c.text!.binding)).toEqual(TEXT_CARDS[id].lines.map((l) => l.binding));
      expect(made.every((c) => c.type === 'text' && c.text!.content === '' && c.targetIds.length === 0)).toBe(true);
      // 안전영역 안, 서로 겹치지 않는 자리 (위에서 아래로 쌓인다)
      for (const c of made) expect(safeZoneEdges(s.aspect, c.box!), `${id}: ${c.text!.binding}`).toEqual([]);
      for (let i = 1; i < made.length; i++) expect(made[i]!.box!.y).toBeGreaterThanOrEqual(made[i - 1]!.box!.y + made[i - 1]!.box!.h - 1e-9);
      // 같은 때 겹치는 클립은 서로 다른 줄에 (한 줄 안에서는 겹치지 않는다)
      expect(new Set(r.trackIds).size).toBe(made.length);
      // 원래 스냅샷은 그대로 (한 번에 되돌리기)
      expect(clips(s).length + made.length).toBe(clips(r.snapshot).length);
    }
  });

  it('Lower third carries its looks and animation; the Title card starts staggered', () => {
    const r = addTextCard(base(), 'lower-third', 30);
    if (!r.ok) throw new Error(r.reason);
    const [a, b] = r.clipIds.map((cid) => clips(r.snapshot).find((c) => c.id === cid)!) as [Clip, Clip];
    expect(lookOf(a.textStyle!)).toBe('caption-box'); expect(lookOf(b.textStyle!)).toBe('label');
    expect(a.textAnim?.in?.preset).toBe('slide'); expect(b.startFrame).toBeGreaterThan(a.startFrame);
    expect(a.startFrame).toBe(30);
  });

  it('a private work (no address) drops only the address line from the Ending card — and says so', () => {
    const s = base({ link: null });
    const r = addTextCard(s, 'ending-card', 30);
    if (!r.ok) throw new Error(r.reason);
    expect(r.dropped).toEqual(['work-link']); expect(r.clipIds).toHaveLength(2);
    expect(clips(r.snapshot).filter((c) => c.text?.binding === 'work-link')).toHaveLength(clips(s).filter((c) => c.text?.binding === 'work-link').length);
    expect(cardLines(s, 'title-card').dropped).toEqual([]);
    expect(cardLines(s, 'ending-card').dropped).toEqual(['work-link']);
    ok(r.snapshot);
  });

  it('adds nothing when no line has a value', () => {
    const s = base({ creator: null, partCount: null, link: null });
    const none = { ...s, work: { ...s.work, title: null } };
    expect(addTextCard(none, 'lower-third', 10)).toMatchObject({ ok: false, reason: 'empty' });
    expect(addTextCard({ ...s, work: { ...s.work, title: null, creator: 'x' } }, 'lower-third', 10)).toMatchObject({ ok: false, reason: 'empty' }); // 제목 · 부품 수가 없다
  });

  it('the linked text follows the work: the card clips resolve the current title and parts count', () => {
    const r = addTextCard(base(), 'lower-third', 30);
    if (!r.ok) throw new Error(r.reason);
    const first = clips(r.snapshot).find((c) => c.id === r.clipIds[0])!;
    const f = evaluate(r.snapshot, first.startFrame + 40)!;
    expect(f.overlays.filter((o) => o.kind === 'text').map((o) => o.text)).toEqual(expect.arrayContaining(['Gingerbread House', '1,461 parts']));
    const renamed = { ...r.snapshot, work: { ...r.snapshot.work, title: 'Gingerbread Cottage' } };
    expect(evaluate(renamed, first.startFrame + 40)!.overlays.some((o) => o.text === 'Gingerbread Cottage')).toBe(true);
  });

  it('works in every aspect and at the end of the video (clip is pulled back to fit)', () => {
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const s = base(); const sw = aspect === s.aspect ? s : ok(reflowSnapshot(s, aspect));
      const r = addTextCard(sw, 'ending-card', sw.durationFrames - 2);
      if (!r.ok) throw new Error(`${aspect}: ${r.reason}`);
      ok(r.snapshot);
    }
  });
});

describe('per-aspect text boxes with larger text', () => {
  it('a styled text (stroke · shadow · box · font) reflows to every aspect and stays valid; the box with its padding stays inside the text box', () => {
    const s = base(); const t = textClip(s);
    const styled = withClip(s, t.id, { textStyle: { ...applyLook(t.textStyle!, 'caption-box'), family: 'noto-serif', shadow: { color: '#000000a6', blur: 14, dx: 0, dy: 4 } } });
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const v = aspect === styled.aspect ? styled : reflowSnapshot(styled, aspect);
      const c = clips(v).find((x) => x.id === t.id)!;
      expect(c.textStyle).toMatchObject({ family: 'noto-serif', background: { corners: 'round' } });
      const px = (c.textStyle!.size * Math.min(...({ '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] }[aspect]))) / 1080;
      const lay = layoutText('Gingerbread House', { w: c.box!.w * ({ '9:16': 1080, '4:5': 1080, '1:1': 1080, '16:9': 1920 }[aspect]), h: c.box!.h * ({ '9:16': 1920, '4:5': 1350, '1:1': 1080, '16:9': 1080 }[aspect]) }, c.textStyle!, px, (x) => x.length * px * 0.55);
      expect(lay.bg!.x + lay.bg!.w).toBeLessThanOrEqual(c.box!.w * ({ '9:16': 1080, '4:5': 1080, '1:1': 1080, '16:9': 1920 }[aspect]) + 1e-6);
    }
  });

  it('the quality check counts a background box or a thick outline as the backdrop for the contrast rule', () => {
    expect(textBackdrop({ size: 60, weight: 700, color: '#ffffff', align: 'left' })).toBeNull();
    expect(textBackdrop({ size: 60, weight: 700, color: '#161616', align: 'left', background: { color: '#ffffff', opacity: 0.94, corners: 'round' } })).toBe('#ffffff');
    expect(textBackdrop({ size: 60, weight: 700, color: '#ffffff', align: 'left', background: { color: '#ffffff', opacity: 0.3, corners: 'round' } })).toBeNull(); // 거의 투명한 상자는 배경이 아니다
    expect(textBackdrop({ size: 60, weight: 700, color: '#ffffff', align: 'left', stroke: { width: 3, color: '#161616' } })).toBe('#161616');
    expect(textBackdrop({ size: 60, weight: 700, color: '#ffffff', align: 'left', stroke: { width: 1, color: '#161616' } })).toBeNull();
    // 밝은 배경 위 흰 글자는 "읽기 어려움" → 외곽선이나 상자로 풀린다
    const s = base(); const t = textClip(s);
    const light = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, environment: { ...sc.environment, background: 'studio_light' as const } })) };
    const white = withClip(light, t.id, { textStyle: { ...t.textStyle!, color: '#ffffff' } });
    const has = (x: ProjectSnapshot) => runQualityCheck({ snapshot: x, aspect: x.aspect, bounds: null }).items.some((i) => i.rule === 'text_contrast' && i.targetId === t.id);
    expect(has(white)).toBe(true);
    expect(has(withClip(light, t.id, { textStyle: { ...t.textStyle!, color: '#ffffff', stroke: { width: 3, color: '#161616' } } }))).toBe(false);
    expect(has(withClip(light, t.id, { textStyle: { ...t.textStyle!, color: '#161616', background: { color: '#ffffff', opacity: 1, corners: 'square' } } }))).toBe(false);
  });

  it('switching templates keeps the look the person added (outline · shadow · box · font) and the animation of replaced template text', () => {
    const s = base(); const t = textClip(s);
    const custom = withClip(s, t.id, { textStyle: { ...applyLook(t.textStyle!, 'outline'), family: 'noto-serif' }, textAnim: { in: { preset: 'pop', frames: 9 } } });
    const r = applyTemplate(custom, 'instructions-promo-light', 'keep-content', {});
    const next = clips(r.snapshot).filter((c) => c.text?.binding === 'title');
    expect(next.length).toBeGreaterThan(0);
    // 새 템플릿의 제목이 사람이 더한 모양(글꼴 · 외곽선)과 움직임을 이어받는다 — 색은 새 배경에 맞춰 다시 정한다
    const carried = next.find((c) => c.textStyle?.family === 'noto-serif')!;
    expect(carried.textStyle).toMatchObject({ family: 'noto-serif', stroke: TEXT_LOOKS.outline.stroke });
    expect(carried.textAnim).toEqual({ in: { preset: 'pop', frames: 9 } });
    ok(r.snapshot);
  });
});

describe('review fixes', () => {
  it('Looks are recognised whatever order the stored keys come back in (jsonb reorders them), and hex case', () => {
    const st: TextStyle = { size: 72, weight: 700, color: '#FFFFFF', align: 'left' };
    for (const id of TEXT_LOOK_IDS) {
      const n = applyLook(st, id);
      // 키 순서를 거꾸로 · 안쪽 키도 거꾸로 다시 만든다
      const rev = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, v && typeof v === 'object' ? rev(v as object) : v])) as T;
      expect(lookOf(rev(n)), id).toBe(id);
    }
    expect(lookOf({ ...applyLook(st, 'caption-box'), background: { opacity: 0.94, corners: 'round', color: '#FFFFFF' } })).toBe('caption-box');
  });

  it('a long work title fits the lower-third box in both 9:16 and 1:1 — no “…” — with the background box padding counted', () => {
    for (const aspect of ['9:16', '1:1'] as const) {
      const s0 = base(); const s = { ...(aspect === s0.aspect ? s0 : reflowSnapshot(s0, aspect)), work: { ...s0.work, title: 'Gingerbread House Winter', partCount: 1461 } };
      for (const id of ['lower-third', 'title-card'] as const) {
        const r = addTextCard(s, id, 30, { color: '#ffffff' });
        if (!r.ok) throw new Error(`${aspect} ${id}: ${r.reason}`);
        const c = clips(r.snapshot).find((x) => x.id === r.clipIds[0])!; const st = c.textStyle!;
        const [w, h] = MEDIA_CONFIG.image.size[aspect]; const px = (st.size * Math.min(w, h)) / 1080;
        const lay = layoutText('Gingerbread House Winter', { w: c.box!.w * w, h: c.box!.h * h }, st, px, (x) => estimateTextWidth(x, px, st.weight));
        expect(lay.lines.map((l) => l.text).join(' ').replace(/\s+/g, ' '), `${aspect} ${id}`).toBe('Gingerbread House Winter');
        expect(lay.lines.some((l) => l.text.endsWith('…'))).toBe(false);
        expect(boxLines(aspect, c.box!, st.size)).toBeGreaterThanOrEqual(lay.lines.length);
      }
    }
    // 배경 상자는 글자를 안쪽으로 밀어 줄을 늘린다 — 같은 글자 · 폭에서 상자가 있으면 줄이 같거나 더 많다
    const st = { size: 56, weight: 700 as const };
    const plain = textLinesNeeded('9:16', 'Gingerbread House Winter', 0.8 * 0.9, st);
    const boxed = textLinesNeeded('9:16', 'Gingerbread House Winter', 0.8 * 0.9, { ...st, background: { color: '#ffffff', opacity: 1, corners: 'round' } });
    expect(boxed).toBeGreaterThanOrEqual(plain);
  });

  it('inserting cards again and again stops at the text-row limit and says why; room already in existing rows is still used', () => {
    let s = base(); let ok = 0; let last: ReturnType<typeof addTextCard> | null = null;
    for (let i = 0; i < 12; i++) {
      const r = addTextCard(s, 'ending-card', 30); last = r;
      if (!r.ok) break; s = r.snapshot; ok++;
    }
    expect(last).toMatchObject({ ok: false, reason: 'full' });
    expect(ok).toBeGreaterThan(0); expect(ok).toBeLessThan(12);
    expect(s.tracks.filter((t) => t.type === 'text').length).toBeLessThanOrEqual(Math.max(TEXT_CARD_LIMITS.maxTextTracks, 0) + 2); // 템플릿이 이미 두던 줄 + 한도
    expect(validateSnapshot(s).ok).toBe(true);
  });

  it('a legacy fade longer than half the clip still plays in full (old pictures never change) while the new slots are cut', () => {
    const c = fake({ durationFrames: 40, fadeInFrames: 30 });
    expect(effectiveAnim(c).in!.frames).toBe(30);
    for (let f = c.startFrame; f < c.startFrame + 40; f++) expect(textMotion(c, f, 30).alpha).toBeCloseTo(oldFade(c, f), 12);
  });
});

