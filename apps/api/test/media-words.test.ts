// 문구 슬라이스 (순수, DB 없음): Quick의 엔딩 문구(Closing line) · 글자를 고친 뒤 미리보기가 그 글자 프레임으로 가는 규칙 · 9:16 안전영역(Meta 릴스 값) · 엔딩 카드 자리
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../src/lib/media-direction-config';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { endingLineOf, previewTemplateSwitch, revealFrame, setAspect, setEndingLine, setShown, setWork } from '../src/lib/media-quick';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, projectBox, buildProjectFromTemplate, evaluate, resolveText, safeZoneEdges, safeZoneRect, sceneTextBoxes, sortedScenes, validateSnapshot,
  type Bounds, type MediaAspect, type MediaTemplateSlug, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { reflowSnapshot } from '../src/lib/media-scene/reflow';
import { titleNeededLines } from '../src/lib/media-scene/templates';
import { applyBrand } from '../src/lib/media-scene/brand';
import { DEFAULT_BRAND, validateBrandData } from '../src/lib/media-scene/brand-data';
import { CTA_TRACK, yieldedLinks } from '../src/lib/media-scene/ending';
import { runQualityCheck } from '../src/lib/media-scene/quality';

/** 엔딩에서 모델 자리가 안전영역 폭에서 남기는 최소 비율 (글자는 위 · 아래로 피하므로 폭은 그대로여야 한다) */
const MODEL_MIN_WIDTH = 0.5;
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const build = (slug: MediaTemplateSlug, aspect: MediaAspect = '9:16', o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o }).snapshot;
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); if (!v.ok) throw new Error(JSON.stringify(v.issues.slice(0, 3))); return v; };
const lastOf = (s: ProjectSnapshot) => sortedScenes(s.scenes).at(-1)!;
const endTexts = (s: ProjectSnapshot) => evaluate(s, s.durationFrames - 1)!.overlays.filter((o) => o.kind === 'text').map((o) => o.text);
const ctaClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.id === CTA_TRACK).flatMap((t) => t.clips);

describe('Closing line (the ending call to action, written in Quick)', () => {
  it('reads empty at first, writes custom text on the ending line, and the address line steps aside', () => {
    const s = build('instructions-promo-light', '4:5', { durationS: 20 });
    expect(endingLineOf(s)).toBe('');
    expect(ctaClips(s).map((c) => c.text?.binding)).toEqual(['work-link']);
    const w = take(setEndingLine({ ...s, work: { ...s.work, link: 'lefa.pics/projects/x' } }, 'Get the instructions at my shop'));
    valid(w);
    expect(endingLineOf(w)).toBe('Get the instructions at my shop');
    expect(ctaClips(w)).toHaveLength(1); // 주소 줄과 문구가 둘 다 보이는 일은 없다 — 같은 줄을 대신한다
    expect(ctaClips(w)[0]!.id).toBe('text-cta-1');
    expect(endTexts(w)).toContain('Get the instructions at my shop');
    expect(endTexts(w).some((t) => t?.startsWith('View on Lefa'))).toBe(false);
  });

  it('wins even when the words do not look like a call to action, against another address line', () => {
    const s0 = build('cinematic-reveal');
    const withLink = { ...s0, work: { ...s0.work, link: 'lefa.pics/projects/x' } };
    // 사람이 Fine-tune에서 같은 때 보이는 주소 줄을 하나 더 만든 경우: 행동 유도 줄의 글은 정규식에 걸리지 않아도 이긴다
    const extra = { ...withLink, tracks: [...withLink.tracks, { ...withLink.tracks.find((t) => t.id === CTA_TRACK)!, id: 'track-text-extra', clips: withLink.tracks.find((t) => t.id === CTA_TRACK)!.clips.map((c) => ({ ...c, id: 'link-extra' })) }] };
    expect(yieldedLinks(extra).size).toBe(0);
    const w = take(setEndingLine(extra, 'Thanks for watching'));
    expect(yieldedLinks(w).has('link-extra')).toBe(true);
    expect(sceneTextBoxes(w, lastOf(w), null).some((b) => b.clipId === 'link-extra')).toBe(false);
  });

  it('empty goes back to the work address line (model) or removes the line (photos only), and the box is fitted', () => {
    const s = build('cinematic-reveal');
    const w = take(setEndingLine(s, 'Visit my shop'));
    const back = take(setEndingLine(w, '   '));
    expect(ctaClips(back).map((c) => [c.id, c.text?.binding, c.text?.content])).toEqual([['text-cta-1', 'work-link', '']]);
    expect(back).toEqual(s);
    const photos = build('cinematic-reveal', '9:16', { hasModel: false, photos: ['p1'], modelAssetId: undefined });
    expect(ctaClips(photos)).toEqual([]);
    const made = take(setEndingLine(photos, 'My shop'));
    valid(made);
    expect(ctaClips(made).map((c) => c.text?.content)).toEqual(['My shop']);
    expect(ctaClips(take(setEndingLine(made, ''))).length).toBe(0);
    expect(take(setEndingLine(photos, ''))).toBe(photos);
  });

  it('counts the limit in characters, not code units: an emoji at the cut is kept whole', () => {
    const s = build('instructions-promo-light');
    const v = endingLineOf(take(setEndingLine(s, `${'a'.repeat(ENDING_CONFIG.lineInputMaxChars - 1)}👍b`)));
    expect(Array.from(v).length).toBe(ENDING_CONFIG.lineInputMaxChars);
    expect(v.endsWith('👍')).toBe(true);
    expect(/[\ud800-\udfff]/.test(v.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''))).toBe(false); // 짝 잃은 서로게이트 없음
  });
  it('cleans spaces, keeps what was typed past the limit up to the input cap, rejects a locked line, and keeps the same snapshot for the same text', () => {
    const s = build('instructions-promo-light');
    const long = take(setEndingLine(s, `  ${'a'.repeat(400)}  `));
    expect(endingLineOf(long).length).toBe(ENDING_CONFIG.lineInputMaxChars);
    const over = take(setEndingLine(s, 'b'.repeat(ENDING_CONFIG.lineMaxChars + 23)));
    expect(endingLineOf(over).length).toBe(ENDING_CONFIG.lineMaxChars + 23); // 한도를 넘어도 쓴 것은 그대로 (내보내기만 막힌다)
    expect(endingLineOf(take(setEndingLine(s, 'a   b')))).toBe('a b');
    const same = take(setEndingLine(s, 'x'));
    expect(take(setEndingLine(same, 'x'))).toBe(same);
    const locked = { ...same, tracks: same.tracks.map((t) => (t.id === CTA_TRACK ? { ...t, locked: true } : t)) };
    expect(setEndingLine(locked, 'y')).toEqual({ ok: false, reason: 'locked' });
  });

  it('follows the aspect, the work name length and Quick text switches (the box stays above the title)', () => {
    for (const a of MEDIA_ASPECTS) {
      let s = take(setEndingLine(build('instructions-promo-light', a), 'Instructions in my shop'));
      s = take(setWork(s, { title: 'A very long work name that needs two lines in the title place of this video' }));
      s = take(setShown(s, 'creator', false));
      valid(s);
      for (const t of ['title', 'part-count'] as const) s = take(setShown(s, t, false));
      const c = ctaClips(s)[0]!;
      expect(safeZoneEdges(a, c.box!), a).toEqual([]);
    }
  });

  it('survives a template switch: the words stay, move to the new ending, and no address line is added next to them', () => {
    const s = take(setEndingLine(build('instructions-promo-light'), 'Get it in my shop'));
    for (const to of MEDIA_TEMPLATES.map((t) => t.slug).filter((x) => x !== 'instructions-promo-light')) {
      const next = previewTemplateSwitch(s, to).snapshot;
      expect(endingLineOf(next), to).toBe('Get it in my shop');
      const cta = ctaClips(next);
      expect(cta.map((c) => c.text?.binding), to).toEqual(['custom']);
      const last = lastOf(next);
      expect(cta[0]!.startFrame >= last.startFrame && cta[0]!.startFrame + cta[0]!.durationFrames === last.startFrame + last.durationFrames, to).toBe(true);
      expect(next.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'work-link'), to).toEqual([]);
      valid(next);
    }
    // 직접 쓰지 않은 엔딩은 그대로 새 템플릿의 주소 줄
    const plain = previewTemplateSwitch(build('cinematic-reveal'), 'hero-reveal').snapshot;
    expect(ctaClips(plain).map((c) => c.text?.binding)).toEqual(['work-link']);
    expect(applyTemplate(s, 'hero-reveal', 'keep-content').snapshot.tracks.filter((t) => t.id === CTA_TRACK).length).toBe(1);
  });

  // 브랜드(끝맺는 말 + 손잡이)와 Quick의 엔딩 문구는 한 줄을 나눠 쓴다: 엔딩 행동 유도는 하나, 사람이 쓴 글이 이긴다
  const BRAND = (o: Partial<typeof DEFAULT_BRAND> = {}) => {
    const v = validateBrandData({ ...DEFAULT_BRAND, outro: 'Follow @mybricks', handle: '@mybricks', ...o }); if (!v.ok) throw new Error('brand');
    return { presetId: null, name: 'Mine', data: v.data, logoAssetId: null };
  };
  const brand = (s: ProjectSnapshot, mode: 'all' | 'unchanged', o: Partial<typeof DEFAULT_BRAND> = {}) => { const r = applyBrand(s, BRAND(o), mode); if (!r.ok) throw new Error(r.reason); return r; };
  const withLink = (s: ProjectSnapshot) => ({ ...s, work: { ...s.work, link: 'lefa.pics/r/abc123' } });
  const callsToAction = (s: ProjectSnapshot) => runQualityCheck({ snapshot: withLink(s), aspect: '9:16', bounds: null }).items.filter((i) => i.id === 'ending:cta');

  it('a brand closing line fills the one closing line slot (no second line), the handle stays a separate name tag', () => {
    const b = brand(build('instructions-promo-light'), 'unchanged');
    expect(endingLineOf(b.snapshot)).toBe('Follow @mybricks');
    expect(ctaClips(b.snapshot)).toHaveLength(1);
    expect(b.snapshot.tracks.some((t) => t.id === 'track-text-brand-outro')).toBe(false);
    expect(b.snapshot.tracks.find((t) => t.id === 'track-text-brand-handle')!.clips).toHaveLength(1);
    // 엔딩에 보이는 행동 유도는 하나 (손잡이는 세지 않고, 주소 줄은 물러나 있다)
    const view = withLink(b.snapshot);
    const shown = sceneTextBoxes(view, lastOf(view), null).map((x) => view.tracks.flatMap((t) => t.clips).find((c) => c.id === x.clipId)!);
    expect(shown.filter((c) => c.text?.binding === 'work-link')).toEqual([]);
    expect(callsToAction(b.snapshot)).toEqual([]);
    valid(b.snapshot);
  });

  it('the person’s own closing line wins over the brand: typed before or after, “unchanged” keeps it, only “all” overwrites', () => {
    const typedFirst = brand(take(setEndingLine(build('instructions-promo-light'), 'Get it in my shop')), 'unchanged');
    expect(endingLineOf(typedFirst.snapshot)).toBe('Get it in my shop');
    expect(typedFirst.skipped).toBe(1); // 사람이 쓴 글 하나만 건너뛴다
    expect(callsToAction(typedFirst.snapshot)).toEqual([]);
    // 브랜드를 먼저 입히고 Quick에서 고치면 덮어쓴다, 다시 입혀도('unchanged') 그대로
    const brandFirst = brand(build('instructions-promo-light'), 'unchanged').snapshot;
    const typed = take(setEndingLine(brandFirst, 'Instructions in my shop'));
    expect(endingLineOf(typed)).toBe('Instructions in my shop');
    expect(endingLineOf(brand(typed, 'unchanged').snapshot)).toBe('Instructions in my shop');
    expect(callsToAction(typed)).toEqual([]);
    expect(endingLineOf(brand(typed, 'all').snapshot)).toBe('Follow @mybricks');
    // 같은 브랜드를 다시 입히면 그대로, 브랜드의 글이 바뀌면 지난번 브랜드가 채운 줄은 새 글로
    expect(endingLineOf(brand(brandFirst, 'unchanged').snapshot)).toBe('Follow @mybricks');
    expect(endingLineOf(brand(brandFirst, 'unchanged', { outro: 'Shop in bio' }).snapshot)).toBe('Shop in bio');
    // 비운 글(주소 줄로 돌아간 것)에는 브랜드가 채운다
    expect(endingLineOf(brand(take(setEndingLine(typed, '')), 'unchanged').snapshot)).toBe('Follow @mybricks');
  });

  it('brand outro + handle + the person’s words: one call to action, the quality check has no “too many” advice, in all templates', () => {
    for (const t of MEDIA_TEMPLATES.filter((x) => !x.photoFirst)) {
      const s = brand(take(setEndingLine(build(t.slug as MediaTemplateSlug, '9:16'), 'Instructions at my shop')), 'unchanged').snapshot;
      expect(callsToAction(s), t.slug).toEqual([]);
      expect(ctaClips(s).length, t.slug).toBe(1);
      const view = withLink(s);
      const texts = sceneTextBoxes(view, lastOf(view), null).map((x) => view.tracks.flatMap((tr) => tr.clips).find((c) => c.id === x.clipId)!);
      expect(texts.filter((c) => c.text?.binding === 'custom' && c.id !== 'brand-handle-1').map((c) => c.text!.content), t.slug).toEqual(['Instructions at my shop']);
    }
  });
});

describe('the preview shows the text you just changed', () => {
  const s0 = build('cinematic-reveal');
  it('does not move when the text is already showing at the playhead', () => {
    const f = s0.durationFrames - 1;
    expect(revealFrame(s0, (c) => c.text?.binding === 'title', f)).toBeNull();
  });
  it('goes to the frame where the nearest matching text is fully in when the playhead is outside', () => {
    const s = take(setShown(take(setShown(s0, 'dimensions', false)), 'dimensions', true));
    const clip = s.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'dimensions')!;
    const f = revealFrame({ ...s, work: { ...s.work, dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } } }, (c) => c.id === clip.id, 0);
    expect(f).toBe(clip.startFrame + clip.fadeInFrames);
    expect(evaluate({ ...s, work: { ...s.work, dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } } }, f!)!.overlays.some((o) => o.text?.includes('10'))).toBe(true);
  });
  it('title typed at the first frame: shows at the opening title, and an empty value (hidden) does not move', () => {
    const s = take(setWork(s0, { title: 'Moon base' }));
    const f = revealFrame(s, (c) => c.text?.binding === 'creator', s.durationFrames - 1);
    expect(f).toBeNull(); // 엔딩에서 만든 이가 보이고 있다
    const f2 = revealFrame(s, (c) => c.text?.binding === 'creator', 0);
    expect(f2).not.toBeNull();
    expect(resolveText({ binding: 'creator', content: '' }, s.work)).not.toBeNull();
    const empty = take(setWork(s, { creator: '' }));
    expect(revealFrame(empty, (c) => c.text?.binding === 'creator', 0)).toBeNull();
  });
  it('a newly shown text lands in the last scene, and the reveal frame is inside it', () => {
    const s = take(setShown(s0, 'dimensions', false));
    const on = take(setShown({ ...s, work: { ...s.work, dimensions: { length: 4, width: 4, height: 4, unit: 'cm' } } }, 'dimensions', true));
    const f = revealFrame(on, (c) => c.text?.binding === 'dimensions', 0)!;
    const last = lastOf(on);
    expect(f >= last.startFrame && f < last.startFrame + last.durationFrames).toBe(true);
  });
  it('the closing line is visible from its reveal frame', () => {
    const s = take(setEndingLine(build('instructions-promo-light'), 'My shop'));
    const f = revealFrame(s, (_c, t) => t.id === CTA_TRACK, 0)!;
    expect(endTextsAt(s, f)).toContain('My shop');
  });
});
const endTextsAt = (s: ProjectSnapshot, f: number) => evaluate(s, f)!.overlays.filter((o) => o.kind === 'text').map((o) => o.text);

describe('9:16 safe zone follows the Instagram Reels UI (Meta ad guide: top 14%, bottom 35%, sides 6%)', () => {
  const [W, H] = MEDIA_CONFIG.image.size['9:16'];
  it('the numbers live in the config, 1080 × 1920 (design ED26): top 269, bottom 672, left 65, right 65 → x 65–1015, y 269–1248', () => {
    expect(MEDIA_CONFIG.safeZone['9:16']).toEqual({ top: 269, bottom: 672, left: 65, right: 65 });
    expect(Math.abs(269 / H - 0.14)).toBeLessThan(0.002);
    expect(W - 65).toBe(1015); expect(H - 672).toBe(1248);
    expect(Math.abs(672 / H - 0.35)).toBeLessThan(0.002);
    expect(Math.abs(65 / W - 0.06)).toBeLessThan(0.002);
  });
  it('every text of every template at every aspect stays inside, and in 9:16 above y = 1248 and below y = 269', () => {
    for (const t of MEDIA_TEMPLATES.filter((x) => !x.photoFirst)) for (const a of MEDIA_ASPECTS) {
      const s = take(setEndingLine(build(t.slug as MediaTemplateSlug, a, { dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } }), 'Instructions in my shop'));
      const [w, h] = MEDIA_CONFIG.image.size[a];
      for (const tr of s.tracks) if (tr.type === 'text') for (const c of tr.clips) {
        expect(safeZoneEdges(a, c.box!), `${t.slug} ${a} ${c.id}`).toEqual([]);
        if (a === '9:16') { expect(c.box!.y * h, `${t.slug} ${c.id} top`).toBeGreaterThanOrEqual(269 - 1e-6); expect((c.box!.y + c.box!.h) * h, `${t.slug} ${c.id} bottom`).toBeLessThanOrEqual(1248 + 1e-6); }
        void w;
      }
    }
  });
  it('the ending card text sits above y = 1248, and the model keeps at least half the safe width without covering any text, in every template and aspect', () => {
    const bounds = { min: [-190, 0, -120], max: [190, 230, 120] } as Bounds;
    for (const t of MEDIA_TEMPLATES.filter((x) => !x.photoFirst && !x.loop && x.slug !== 'detail-edit')) for (const a of MEDIA_ASPECTS) { // 루프 · Detail Edit(S12)는 글자 · 엔딩 줄이 없다
      const s = take(setEndingLine(build(t.slug as MediaTemplateSlug, a, { dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } }), 'Instructions in my shop'));
      const safe = safeZoneRect(a);
      const boxes = sceneTextBoxes(s, lastOf(s), null).map((x) => x.box);
      expect(boxes.length, `${t.slug} ${a}`).toBeGreaterThan(2);
      if (a === '9:16') for (const b of boxes) expect((b.y + b.h) * H, `${t.slug} text bottom`).toBeLessThanOrEqual(1248 + 1e-6);
      const fs = evaluate(s, s.durationFrames - 1, { models: { m: { bounds, instances: [] } } })!;
      const m = projectBox(fs.camera!, bounds, a, fs.camera!.near)!;
      if (a === '9:16') expect(m.w / safe.w, `${t.slug} model width`).toBeGreaterThanOrEqual(MODEL_MIN_WIDTH);
      expect(Math.max(m.w / safe.w, m.h / safe.h), `${t.slug} ${a} model fill`).toBeGreaterThanOrEqual(ENDING_CONFIG.minFill);
      expect(m.x >= 0 && m.y >= 0 && m.x + m.w <= 1 && m.y + m.h <= 1, `${t.slug} ${a} model in frame`).toBe(true);
      for (const b of boxes) {
        const ox = Math.max(0, Math.min(m.x + m.w, b.x + b.w) - Math.max(m.x, b.x)), oy = Math.max(0, Math.min(m.y + m.h, b.y + b.h) - Math.max(m.y, b.y));
        expect((ox * oy) / (b.w * b.h), `${t.slug} ${a} model covers text`).toBeLessThan(DIRECTION_CONFIG.overlap.minFraction);
      }
    }
  });
  it('the quality check reads the new 9:16 numbers: 10 px above the top line is outside, on the line is inside', () => {
    const s = build('cinematic-reveal', '9:16');
    const at = (y: number): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t) => (t.id === 'track-text-title' ? { ...t, clips: t.clips.map((c) => ({ ...c, box: { ...c.box!, y } })) } : t)) });
    const ids = (x: ProjectSnapshot) => runQualityCheck({ snapshot: x, aspect: '9:16', bounds: null }).items.filter((i) => i.rule === 'text_safe_zone').map((i) => i.id);
    expect(ids(at(259 / H))).toEqual(['text_safe_zone:text-title-1', 'text_safe_zone:text-title-2']);
    expect(ids(at(269 / H))).toEqual([]);
  });
});

describe('a long work name in another aspect (boxes are measured per aspect)', () => {
  const LONG = 'Gingerbread House with Winter Market';
  it('reflowing into a narrower aspect gives the title the lines it needs there, not the lines it needed in the project aspect', () => {
    const wide = take(setWork(build('cinematic-reveal', '16:9'), { title: LONG }));
    const need = (a: MediaAspect) => Math.min(2, titleNeededLines(a, LONG));
    expect(need('9:16')).toBeGreaterThan(need('16:9'));
    const view = reflowSnapshot(wide, '9:16');
    const title = view.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'title')!;
    const [, h] = MEDIA_CONFIG.image.size['9:16'];
    const lines = Math.round((title.box!.h * h) / (title.textStyle!.size * 1.3 * (Math.min(...MEDIA_CONFIG.image.size['9:16']) / 1080)));
    expect(lines).toBe(need('9:16'));
    expect(safeZoneEdges('9:16', title.box!)).toEqual([]);
  });
  it('a title the person moved or resized keeps its own height', () => {
    const wide = take(setWork(build('cinematic-reveal', '16:9'), { title: LONG }));
    const moved = { ...wide, tracks: wide.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.text?.binding === 'title' ? { ...c, box: { ...c.box!, y: c.box!.y - 0.07 } } : c)) })) };
    const a = reflowSnapshot(moved, '9:16').tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'title')!;
    const b = reflowSnapshot(wide, '9:16').tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'title')!;
    expect(a.box!.h).toBeLessThanOrEqual(b.box!.h + 1e-9);
  });
});

describe('a newly shown detail text does not sit on another one', () => {
  it('the second detail text on the ending goes below the first one, inside the safe zone', () => {
    const s0 = build('hero-reveal', '9:16', { dimensions: { length: 12, width: 8, height: 6, unit: 'cm' } });
    const base = take(setShown(take(setShown(s0, 'dimensions', false)), 'part-count', false));
    const on = take(setShown(take(setShown(base, 'dimensions', true)), 'part-count', true));
    expect(on.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'part-count' || c.text?.binding === 'dimensions').length).toBe(2);
    const last = lastOf(on);
    const boxes = sceneTextBoxes(on, last, null).filter((b) => on.tracks.flatMap((t) => t.clips).find((c) => c.id === b.clipId)!.text?.binding !== 'title');
    for (const a of boxes) for (const b of boxes) if (a !== b) expect(a.box.y >= b.box.y + b.box.h - 1e-9 || b.box.y >= a.box.y + a.box.h - 1e-9 || a.box.x >= b.box.x + b.box.w || b.box.x >= a.box.x + a.box.w, `${a.clipId} on ${b.clipId}`).toBe(true);
    for (const b of boxes) expect(safeZoneEdges('9:16', b.box)).toEqual([]);
    valid(on);
  });
});
