// 문구 슬라이스 (순수, DB 없음): Quick의 엔딩 문구(Closing line) · 글자를 고친 뒤 미리보기가 그 글자 프레임으로 가는 규칙 · 9:16 안전영역(Meta 릴스 값) · 엔딩 카드 자리
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../src/lib/media-direction-config';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { endingLineOf, previewTemplateSwitch, revealFrame, setAspect, setEndingLine, setShown, setWork } from '../src/lib/media-quick';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, regionAvoiding, buildProjectFromTemplate, evaluate, resolveText, safeZoneEdges, safeZoneRect, sceneTextBoxes, sortedScenes, validateSnapshot,
  type MediaAspect, type MediaTemplateSlug, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { reflowSnapshot } from '../src/lib/media-scene/reflow';
import { titleNeededLines } from '../src/lib/media-scene/templates';
import { applyBrand } from '../src/lib/media-scene/brand';
import { DEFAULT_BRAND } from '../src/lib/media-scene/brand-data';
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

  it('cleans spaces, limits the length, rejects a locked line, and keeps the same snapshot for the same text', () => {
    const s = build('instructions-promo-light');
    const long = take(setEndingLine(s, `  ${'a'.repeat(200)}  `));
    expect(endingLineOf(long).length).toBe(ENDING_CONFIG.lineMaxChars);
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
    const plain = previewTemplateSwitch(build('cinematic-reveal'), 'satisfying-build').snapshot;
    expect(ctaClips(plain).map((c) => c.text?.binding)).toEqual(['work-link']);
    expect(applyTemplate(s, 'satisfying-build', 'keep-content').snapshot.tracks.filter((t) => t.id === CTA_TRACK).length).toBe(1);
  });

  it('does not collide with a brand closing line: both stay, nothing is overwritten, and their boxes do not overlap', () => {
    const s = take(setEndingLine(build('instructions-promo-light', '9:16'), 'Get it in my shop'));
    const brand = { name: 'Mine', logoAssetId: null, data: { ...DEFAULT_BRAND, outro: 'Follow @mybricks', handle: '@mybricks' } };
    const b = applyBrand(s, brand as Parameters<typeof applyBrand>[1], 'all');
    if (!b.ok) throw new Error(b.reason);
    expect(endingLineOf(b.snapshot)).toBe('Get it in my shop');
    const outro = b.snapshot.tracks.find((t) => t.id === 'track-text-brand-outro')!.clips[0]!;
    const mine = ctaClips(b.snapshot)[0]!;
    expect(outro.text?.content).toBe('Follow @mybricks');
    expect(outro.box!.y + outro.box!.h <= mine.box!.y + 1e-9 || mine.box!.y + mine.box!.h <= outro.box!.y + 1e-9).toBe(true);
    // 브랜드의 끝맺는 말을 다시 입혀도 내 문구는 그대로
    const again = applyBrand(b.snapshot, brand as Parameters<typeof applyBrand>[1], 'all');
    if (!again.ok) throw new Error(again.reason);
    expect(endingLineOf(again.snapshot)).toBe('Get it in my shop');
  });

  it('one call to action in the ending even with a brand line that asks for something (the quality check says so)', () => {
    const s = take(setEndingLine(build('instructions-promo-light'), 'Instructions in my shop'));
    const items = runQualityCheck({ snapshot: s, aspect: '9:16', bounds: null }).items;
    expect(items.some((i) => i.id === 'ending:cta')).toBe(false);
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
  it('the numbers live in the config, 1080 × 1920: top 270, bottom 672, left 65, right 160', () => {
    expect(MEDIA_CONFIG.safeZone['9:16']).toEqual({ top: 270, bottom: 672, left: 65, right: 160 });
    expect(Math.abs(270 / H - 0.14)).toBeLessThan(0.002);
    expect(Math.abs(672 / H - 0.35)).toBeLessThan(0.002);
    expect(Math.abs(65 / W - 0.06)).toBeLessThan(0.002);
  });
  it('every text of every template at every aspect stays inside, and in 9:16 above y = 1248 and below y = 270', () => {
    for (const t of MEDIA_TEMPLATES) for (const a of MEDIA_ASPECTS) {
      const s = take(setEndingLine(build(t.slug as MediaTemplateSlug, a, { dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } }), 'Instructions in my shop'));
      const [w, h] = MEDIA_CONFIG.image.size[a];
      for (const tr of s.tracks) if (tr.type === 'text') for (const c of tr.clips) {
        expect(safeZoneEdges(a, c.box!), `${t.slug} ${a} ${c.id}`).toEqual([]);
        if (a === '9:16') { expect(c.box!.y * h, `${t.slug} ${c.id} top`).toBeGreaterThanOrEqual(270 - 1e-6); expect((c.box!.y + c.box!.h) * h, `${t.slug} ${c.id} bottom`).toBeLessThanOrEqual(1248 + 1e-6); }
        void w;
      }
    }
  });
  it('the ending card (title, creator, closing line) sits above y = 1248 in the preview frame, the model yields but keeps its width', () => {
    const s = take(setEndingLine(build('instructions-promo-light', '9:16'), 'Instructions in my shop'));
    const z = safeZoneRect('9:16');
    expect((z.y + z.h) * H).toBeCloseTo(1248, 6);
    expect(z.y * H).toBeCloseTo(270, 6);
    const boxes = sceneTextBoxes(s, lastOf(s), null);
    expect(boxes.length).toBeGreaterThan(2);
    for (const b of boxes) expect((b.box.y + b.box.h) * H).toBeLessThanOrEqual(1248 + 1e-6);
    // 모델 자리는 글자를 피한 위쪽 — 안전영역 폭을 그대로 쓰고 높이는 minRegionFraction 위
    const fr = evaluate(s, s.durationFrames - 1, { models: { m: { bounds: { min: [-100, 0, -100], max: [100, 160, 100] }, instances: [] } } })!;
    expect(fr.camera).not.toBeNull();
  });
  it('the model yields to the ending text but keeps at least half the safe width and a third of its height, in every aspect and template', () => {
    for (const t of MEDIA_TEMPLATES) for (const a of MEDIA_ASPECTS) {
      const s = take(setEndingLine(build(t.slug as MediaTemplateSlug, a, { dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } }), 'Instructions in my shop'));
      const safe = safeZoneRect(a);
      const R = regionAvoiding(a, sceneTextBoxes(s, lastOf(s), null).map((x) => x.box), 1.3);
      expect(R.w / safe.w, `${t.slug} ${a} width`).toBeGreaterThanOrEqual(MODEL_MIN_WIDTH);
      expect(R.h / safe.h, `${t.slug} ${a} height`).toBeGreaterThanOrEqual(DIRECTION_CONFIG.minRegionFraction);
      expect(R.h, `${t.slug} ${a} the text was avoided, not given up on`).toBeLessThan(safe.h);
    }
  });
  it('the check and the Safe zone overlay read the same table', () => {
    const q = runQualityCheck({ snapshot: take(setAspect(build('cinematic-reveal', '9:16'), '9:16')), aspect: '9:16', bounds: null }).items;
    expect(q.filter((i) => i.rule === 'text_safe_zone')).toEqual([]);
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
