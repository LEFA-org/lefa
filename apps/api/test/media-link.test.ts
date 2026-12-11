// 템플릿 통합 C (순수, DB 없음): 설명서 홍보의 끝 글 = 설명서 링크. "Add my instructions link"(채우기 · 뒤에 붙이기 · 빼기), 못 넣는 까닭, 끝 글 스위치 = 미리보기에서 지우기,
// 링크는 영상의 마지막 글, 위로 · 아래로, 샘플의 원작자 줄과 겹치지 않기 (설계 D11 TPL04 · TPL04b · TPLM03)
import { describe, expect, it } from 'vitest';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import {
  addInstructionsLink, closingLineState, endingLineOf, hasInstructionsLink, instructionsLinkState, removeInstructionsLink, removeText, setEndingLine, setEndingLineShown,
} from '../src/lib/media-quick';
import { MEDIA_TEMPLATES, applyTemplate, buildProjectFromTemplate, evaluate, sortedScenes, validateSnapshot, type MediaAspect, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { endingLineClip } from '../src/lib/media-scene/closing-line';
import { creditBand } from '../src/lib/media-scene/credit';
import { CTA_TRACK, endingSpan } from '../src/lib/media-scene/ending';
import { lineHeightFrac } from '../src/lib/media-scene/text-edit';
import { moveTextLine } from '../src/lib/media-scene/text-move';
import { fitEndingLink } from '../src/lib/media-scene/templates';

const ADDRESS = 'lefa.pics/r/gingerbread-house';
const LINE = `Instructions: ${ADDRESS}`;
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const build = (aspect: MediaAspect = '4:5', o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate('instructions-promo-light', { aspect, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Lefa Samples', partCount: 1461, ...o }).snapshot;
/** 공개한 내 작품 (서버가 불러올 때 work.link를 넣는다 — withWorkLink) */
const published = (s = build()) => fitEndingLink({ ...s, work: { ...s.work, link: ADDRESS } });
const ctaClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.id === CTA_TRACK).flatMap((t) => t.clips);
const lastTexts = (s: ProjectSnapshot) => evaluate(s, s.durationFrames - 1)!.overlays.filter((o) => o.kind === 'text');

describe('Instructions Promo: the template keeps its slug, shows the new name and the last scene name', () => {
  it('is “Instructions Promo” with a “Get the instructions” ending', () => {
    const t = MEDIA_TEMPLATES.find((x) => x.slug === 'instructions-promo-light')!;
    expect(t.name).toBe('Instructions Promo');
    expect(t.scenes.at(-1)!.name).toBe('Get the instructions');
    expect(sortedScenes(build().scenes).at(-1)!.name).toBe('Get the instructions');
  });
});

describe('Add my instructions link', () => {
  it('fills an empty closing line with the work address, as the last line of the video', () => {
    const s = published();
    expect(instructionsLinkState(s, {})).toBe('ready');
    const w = take(addInstructionsLink(s, LINE));
    expect(validateSnapshot(w).ok).toBe(true);
    expect(endingLineOf(w)).toBe(LINE);
    expect(hasInstructionsLink(w)).toBe(true);
    expect(instructionsLinkState(w, {})).toBe('added');
    // 같은 줄(행동 유도 줄)을 대신한다 — 주소 줄과 둘이 되지 않는다
    expect(ctaClips(w).map((c) => [c.id, c.text?.binding])).toEqual([['text-cta-1', 'custom']]);
    // 마지막 글: 엔딩 카드(마지막 장면)의 엔딩 구간에서 영상 끝까지 보인다
    const c = endingLineClip(w)!.clip; const span = endingSpan(w)!; const last = sortedScenes(w.scenes).at(-1)!;
    expect(c.startFrame + c.durationFrames).toBe(w.durationFrames);
    expect(c.startFrame).toBe(span.startFrame);
    expect(c.startFrame).toBeGreaterThanOrEqual(last.startFrame);
    expect(lastTexts(w).map((o) => o.text)).toContain(LINE);
    expect(lastTexts(w).some((o) => o.text?.startsWith('View on Lefa'))).toBe(false);
  });

  it('appends after text you wrote (never replaces it), with a dot or a space after a full stop', () => {
    const s = take(setEndingLine(published(), 'Free build guide for this house'));
    expect(endingLineOf(take(addInstructionsLink(s, LINE)))).toBe(`Free build guide for this house · ${LINE}`);
    const dot = take(setEndingLine(published(), 'Build it yourself.'));
    expect(endingLineOf(take(addInstructionsLink(dot, LINE)))).toBe(`Build it yourself. ${LINE}`);
  });

  it('does nothing when the address is already there (typed or added), and keeps the same snapshot', () => {
    const w = take(addInstructionsLink(published(), LINE));
    expect(take(addInstructionsLink(w, LINE))).toBe(w);
    const typed = take(setEndingLine(published(), `Get it at ${ADDRESS}`));
    expect(hasInstructionsLink(typed)).toBe(true);
    expect(take(addInstructionsLink(typed, LINE))).toBe(typed);
  });

  it('may go over the 80-character limit (red counter, export blocked) but never cuts the address off', () => {
    const near = take(setEndingLine(published(), 'a'.repeat(60)));
    const over = take(addInstructionsLink(near, LINE));
    expect(endingLineOf(over).endsWith(ADDRESS)).toBe(true);
    expect(closingLineState(over).over).toBe(true);
    const full = take(setEndingLine(published(), 'b'.repeat(ENDING_CONFIG.lineInputMaxChars - 10)));
    expect(addInstructionsLink(full, LINE)).toEqual({ ok: false, reason: 'too-long' });
  });

  it('Remove the link takes out only the link and keeps your words; alone, the line goes back to the address line', () => {
    const s = take(setEndingLine(published(), 'Free build guide for this house'));
    const w = take(addInstructionsLink(s, LINE));
    const back = take(removeInstructionsLink(w, LINE));
    expect(endingLineOf(back)).toBe('Free build guide for this house');
    const only = take(removeInstructionsLink(take(addInstructionsLink(published(), LINE)), LINE));
    expect(endingLineOf(only)).toBe('');
    expect(ctaClips(only).map((c) => c.text?.binding)).toEqual(['work-link']);
    // 사람이 고친 줄 — 단추의 글이 아니면 주소만 뺀다
    const edited = take(setEndingLine(published(), `Guide: ${ADDRESS}`));
    expect(endingLineOf(take(removeInstructionsLink(edited, LINE)))).toBe('Guide:');
  });

  it('is off with a reason when there is no page address: private, sample, uploaded, photos only, no ending', () => {
    const s = build();
    expect(instructionsLinkState(s, {})).toBe('private');
    expect(instructionsLinkState(s, { sample: true })).toBe('sample');
    expect(instructionsLinkState(s, { uploaded: true })).toBe('uploaded');
    expect(instructionsLinkState(s, null)).toBe('no-model');
    const photos = build('4:5', { hasModel: false, photos: ['p1'], modelAssetId: undefined });
    expect(instructionsLinkState(photos, null)).toBe('no-model');
    expect(instructionsLinkState({ ...published(), scenes: [] }, {})).toBe('no-ending');
    expect(addInstructionsLink(s, LINE)).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('Closing line is an ordinary text item: the switch = removing it in the preview', () => {
  it('off removes the line exactly like deleting it in the preview; on brings back the address line', () => {
    const s = take(addInstructionsLink(published(), LINE));
    const off = take(setEndingLineShown(s, false));
    expect(off).toEqual(take(removeText(s, endingLineClip(s)!.clip.id)));
    expect(ctaClips(off)).toEqual([]);
    expect(closingLineState(off).on).toBe(false);
    expect(take(setEndingLineShown(off, false))).toBe(off);
    const on = take(setEndingLineShown(off, true));
    expect(validateSnapshot(on).ok).toBe(true);
    expect(ctaClips(on).map((c) => c.text?.binding)).toEqual(['work-link']);
    expect(closingLineState(on).on).toBe(true);
    expect(take(setEndingLineShown(on, true))).toBe(on);
    // 지운 뒤에 단추를 누르면 줄을 다시 만들고 링크를 넣는다
    expect(endingLineOf(take(addInstructionsLink(off, LINE)))).toBe(LINE);
  });

  it('shows on/off by what the ending would show: private keeps the address place, sample and uploaded show nothing until you type', () => {
    expect(closingLineState(published()).on).toBe(true);
    expect(closingLineState(build(), true).on).toBe(true); // 비공개 — 공개하면 주소가 보인다
    expect(closingLineState(build(), false).on).toBe(false); // 샘플 · 올린 모델 — 보일 것이 없다
    expect(closingLineState(take(setEndingLine(build(), 'My shop')), false).on).toBe(true);
    // 모델이 없으면 켜도 그대로 (칸에 쓰면 생긴다)
    const photos = build('4:5', { hasModel: false, photos: ['p1'], modelAssetId: undefined });
    expect(take(setEndingLineShown(photos, true))).toBe(photos);
  });

  it('rejects a locked line', () => {
    const s = published();
    const locked = { ...s, tracks: s.tracks.map((t) => (t.id === CTA_TRACK ? { ...t, locked: true } : t)) };
    expect(setEndingLineShown(locked, false)).toEqual({ ok: false, reason: 'locked' });
  });

  it('Move up / Move down step the line by one line of its own size and mark it moved (the ending fit leaves it there)', () => {
    const s = take(addInstructionsLink(published(), LINE)); const c = endingLineClip(s)!.clip;
    const step = lineHeightFrac(s.aspect, c.textStyle!.size);
    const up = take(moveTextLine(s, c.id, -1)); const cu = endingLineClip(up)!.clip;
    expect(cu.box!.y).toBeCloseTo(c.box!.y - step, 9);
    expect(cu.moved).toBe(true);
    expect(fitEndingLink(up)).toBe(up);
    expect(endingLineClip(take(moveTextLine(up, c.id, 1)))!.clip.box!.y).toBeCloseTo(c.box!.y, 9);
    expect(moveTextLine(s, 'nope', 1)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('a link you added stays the last line after switching templates', () => {
    const s = take(addInstructionsLink(published(), LINE));
    const sw = applyTemplate(s, 'cinematic-reveal', 'keep-content').snapshot;
    expect(endingLineOf(sw)).toBe(LINE);
    const c = endingLineClip(sw)!.clip;
    expect(c.startFrame + c.durationFrames).toBe(sw.durationFrames);
  });
});

describe('the link stays readable above the sample credit line', () => {
  it('a long closing line is lifted above the CC BY credit band in every format (preview and export share evaluate)', () => {
    for (const a of MEDIA_ASPECTS) {
      const s = take(setEndingLine(build(a), `Free step-by-step guide for this gingerbread house · ${LINE}`));
      const id = endingLineClip(s)!.clip.id;
      const fs = evaluate(s, s.durationFrames - 1, { credit: true })!;
      const o = fs.overlays.find((x) => x.clipId === id)!;
      const band = creditBand(a);
      expect(o.box!.y + o.box!.h, a).toBeLessThanOrEqual(band.y + 1e-9);
    }
  });
});
