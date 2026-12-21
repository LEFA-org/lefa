// 템플릿 통합 C (순수, DB 없음): 설명서 홍보의 끝 글 = 설명서 링크. "Add my instructions link"(채우기 · 뒤에 붙이기 · 빼기), 못 넣는 까닭, 끝 글 스위치 = 미리보기에서 지우기,
// 링크는 영상의 마지막 글, 위로 · 아래로, 샘플의 원작자 줄과 겹치지 않기 (설계 D11 TPL04 · TPL04b · TPLM03)
import { describe, expect, it } from 'vitest';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import {
  addInstructionsLink, closingLineState, endingLineOf, hasInstructionsLink, instructionsLinkState, removeInstructionsLink, removeText, setEndingLine, setEndingLineShown,
} from '../src/lib/media-quick';
import { MEDIA_TEMPLATES, applyTemplate, buildProjectFromTemplate, evaluate, resolveTemplateSlug, retiredTemplateOf, sortedScenes, sourceTemplate, validateSnapshot, type MediaAspect, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { endingLineClip } from '../src/lib/media-scene/closing-line';
import { creditBand } from '../src/lib/media-scene/credit';
import { CTA_TRACK, endingSpan } from '../src/lib/media-scene/ending';
import { lineHeightFrac } from '../src/lib/media-scene/text-edit';
import { moveTextLine } from '../src/lib/media-scene/text-move';
import { fitEndingLink } from '../src/lib/media-scene/templates';
import { runQualityCheck } from '../src/lib/media-scene/quality';

const ADDRESS = 'lefa.pics/r/gingerbread-house';
const LINE = `Instructions: ${ADDRESS}`;
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const build = (aspect: MediaAspect = '4:5', o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate('instructions-promo-light', { aspect, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Lefa Samples', partCount: 1461, ...o }).snapshot;
/** 공개한 내 작품 (서버가 불러올 때 work.link를 넣는다 — withWorkLink) */
const published = (s = build()) => fitEndingLink({ ...s, work: { ...s.work, link: ADDRESS } });
const ctaClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.id === CTA_TRACK).flatMap((t) => t.clips);
const lastTexts = (s: ProjectSnapshot) => evaluate(s, s.durationFrames - 1)!.overlays.filter((o) => o.kind === 'text');

describe('Instructions Promo is retired: it is no longer listed, opens as Cinematic Assembly, and still rebuilds as it was', () => {
  it('is not in the list, aliases to Cinematic Assembly, and its old “Get the instructions” ending is rebuilt the same', () => {
    expect(MEDIA_TEMPLATES.some((x) => (x.slug as string) === 'instructions-promo-light')).toBe(false);
    expect(resolveTemplateSlug('instructions-promo-light')).toBe('cinematic-assembly');
    expect(retiredTemplateOf('instructions-promo-light')).toMatchObject({ slug: 'instructions-promo-light', name: 'Instructions Promo', to: 'cinematic-assembly' });
    const t = sourceTemplate('instructions-promo-light')!;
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
    const back = take(removeInstructionsLink(w));
    expect(endingLineOf(back)).toBe('Free build guide for this house');
    const only = take(removeInstructionsLink(take(addInstructionsLink(published(), LINE))));
    expect(endingLineOf(only)).toBe('');
    expect(ctaClips(only).map((c) => c.text?.binding)).toEqual(['work-link']);
    // 주소 앞의 라벨도 같이 뺀다 — 다른 화면 언어(ko · ja)로 넣은 줄도 접두어가 남지 않는다
    for (const label of ['Guide:', '설명서:', '説明書：']) {
      const typed = take(setEndingLine(published(), `Free guide · ${label} ${ADDRESS}`));
      expect(endingLineOf(take(removeInstructionsLink(typed))), label).toBe('Free guide');
    }
    // 링크가 글 가운데 있으면 구분자가 둘로 남지 않는다
    const middle = take(setEndingLine(published(), `Build it · ${LINE} · have fun`));
    expect(endingLineOf(take(removeInstructionsLink(middle)))).toBe('Build it · have fun');
    // 주소가 없으면 같은 스냅샷
    const plain = take(setEndingLine(published(), 'Thanks'));
    expect(take(removeInstructionsLink(plain))).toBe(plain);
  });

  it('matches the address as a whole word, and never puts a second address of the same work in', () => {
    // 주소 뒤에 글자가 이어지면 다른 주소 (…/r/gingerbread-house2 는 이 작품이 아니다)
    const other = take(setEndingLine(published(), `See ${ADDRESS}2`));
    expect(hasInstructionsLink(other)).toBe(false);
    const short = 'lefa.pics/r/k7mz2q';
    const s = fitEndingLink({ ...build(), work: { ...build().work, link: short } });
    expect(hasInstructionsLink(take(setEndingLine(s, `Get it: ${short}`)))).toBe(true);
    expect(hasInstructionsLink(take(setEndingLine(s, `Get it: ${short}x`)))).toBe(false);
    // 같은 작품의 긴 주소가 이미 있으면 그것을 짧은 주소로 바꾼다 — 주소가 둘이 되지 않는다
    const long = 'lefa.pics/projects/3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
    const w = take(addInstructionsLink(take(setEndingLine(s, `Guide · Instructions: ${long}`)), `Instructions: ${short}`));
    expect(endingLineOf(w)).toBe(`Guide · Instructions: ${short}`);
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

describe('a link that no longer opens (unpublished or deleted work)', () => {
  const short = 'lefa.pics/r/k7mz2q';
  it('closingLineState flags an old work address when the work is no longer public or the address is another one', () => {
    const pub = fitEndingLink({ ...build(), work: { ...build().work, link: short } });
    const added = take(addInstructionsLink(pub, `Instructions: ${short}`));
    expect(closingLineState(added).staleLink).toBe(false);
    const unpublished = { ...added, work: { ...added.work } }; delete unpublished.work.link;
    expect(closingLineState(unpublished).staleLink).toBe(true);
    expect(closingLineState({ ...added, work: { ...added.work, link: 'lefa.pics/r/x9x9x9' } }).staleLink).toBe(true);
    // 다른 사이트의 /r/ 주소(레딧 등) · 주소 없는 글은 아니다
    expect(closingLineState(take(setEndingLine(build(), 'See reddit.com/r/lego'))).staleLink).toBe(false);
    expect(closingLineState(take(setEndingLine(build(), 'Thanks for watching'))).staleLink).toBe(false);
    // Remove the link는 옛 주소도 뺀다
    expect(endingLineOf(take(removeInstructionsLink(unpublished)))).toBe('');
  });

  it('the export check advises (does not block) on a closing line whose link no longer opens', () => {
    const pub = fitEndingLink({ ...build('9:16'), work: { ...build('9:16').work, link: short } });
    const added = take(addInstructionsLink(pub, `Instructions: ${short}`));
    const check = (s: ProjectSnapshot) => runQualityCheck({ snapshot: s, aspect: s.aspect, bounds: null }).items.filter((i) => i.id === 'ending:stale-link');
    expect(check(added)).toEqual([]);
    const unpublished = { ...added, work: { ...added.work } }; delete unpublished.work.link;
    expect(check(unpublished).map((i) => [i.rule, i.severity])).toEqual([['ending', 'advice']]);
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
