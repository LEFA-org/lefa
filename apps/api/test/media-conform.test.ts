// 엔딩 문구 · 안전영역을 승인된 설계(ED18 · ED20 · ED26 · ED27)에 맞춘 것 (순수, DB 없음):
// 글자 수 카운터 · 안전영역 한 줄(closingLineState) · 한도 초과의 내보내기 막힘(checks · from-snapshot) · 한 줄 문구가 제목 바로 위(fitEndingLink) · 원작자 표기가 안전영역 안(evaluate credit) · Move up
import { describe, expect, it } from 'vitest';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { closingLineState, endingLineOf, setEndingLine, setWork } from '../src/lib/media-quick';
import { endingLineClip } from '../src/lib/media-scene/closing-line';
import { buildProjectFromTemplate, evaluate, safeZoneEdges, safeZoneRect, type Box, type MediaAspect, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { creditBand } from '../src/lib/media-scene/credit';
import { CTA_TRACK } from '../src/lib/media-scene/ending';
import { applyQualityFix, safeZoneHitsAt } from '../src/lib/media-scene/quality';
import { fitEndingLink, linkBox, linkNeededLines, linkPlacedAbove, SLOT_STYLE } from '../src/lib/media-scene/templates';
import { lineHeightFrac } from '../src/lib/media-scene/text-edit';
import { checkInput, runExportChecks } from '../src/lib/media-export';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const build = (aspect: MediaAspect = '9:16', o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate('instructions-promo-light', { aspect, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Lefa Samples', partCount: 1461, ...o }).snapshot;
const pub = (s: ProjectSnapshot): ProjectSnapshot => ({ ...s, work: { ...s.work, link: 'lefa.pics/r/abc123' } });
const cta = (s: ProjectSnapshot) => endingLineClip(s)!.clip;
const A = (n: number) => 'a'.repeat(n);

describe('closingLineState (design ED20: counter, safe zone line, what an empty line shows)', () => {
  it('counts characters against the limit; the limit is in the settings file', () => {
    expect(ENDING_CONFIG.lineMaxChars).toBe(80);
    const s = take(setEndingLine(build(), 'Get the build guide at lefa.pics/gingerbread-house'));
    expect(closingLineState(s)).toMatchObject({ ending: true, chars: 50, max: 80, over: false });
    const at = take(setEndingLine(build(), A(80))); expect(closingLineState(at)).toMatchObject({ chars: 80, over: false });
    const over = take(setEndingLine(build(), A(103))); expect(closingLineState(over)).toMatchObject({ chars: 103, max: 80, over: true });
  });
  it('counts code points: an emoji is one character', () => {
    expect(closingLineState(take(setEndingLine(build(), '👍👍👍'))).chars).toBe(3);
  });
  it('typed text that fits the safe zone reports its lines; an over-the-limit line keeps what was typed', () => {
    const s = take(setEndingLine(build(), 'Get the build guide at lefa.pics/gingerbread-house'));
    const st = closingLineState(s);
    expect(st.zone).toMatchObject({ fits: true, edges: [], tooTall: false });
    expect(st.lines).toBe(linkNeededLines('9:16', endingLineOf(s), cta(s).textStyle!));
    expect(st.lines).toBeGreaterThanOrEqual(1);
    const over = take(setEndingLine(build(), A(103)));
    expect(endingLineOf(over).length).toBe(103);
  });
  it('warns when the box leaves the safe zone, and when the text needs more lines than the box allows', () => {
    const s = take(setEndingLine(build(), 'Get the build guide'));
    const moved = { ...s, tracks: s.tracks.map((t) => (t.id !== CTA_TRACK ? t : { ...t, clips: t.clips.map((c) => ({ ...c, box: { ...c.box!, y: c.box!.y + 0.2 } })) })) };
    const st = closingLineState(moved);
    expect(st.zone).toMatchObject({ fits: false, edges: ['bottom'] });
    // 긴 한 낱말은 안전영역 폭에서 여러 줄로 나뉜다
    const tall = take(setEndingLine(build(), A(ENDING_CONFIG.lineInputMaxChars)));
    expect(closingLineState(tall).lines).toBeGreaterThan(ENDING_CONFIG.linkLines);
    expect(closingLineState(tall).zone).toMatchObject({ fits: false, tooTall: true });
  });
  it('empty: the work address when public, nothing when the work is private, nothing for a project without a model', () => {
    expect(closingLineState(pub(build()))).toMatchObject({ chars: 0, lines: 0, zone: null, fallback: 'address', address: 'lefa.pics/r/abc123' });
    expect(closingLineState(build())).toMatchObject({ fallback: 'private', address: null }); // 모델은 있는데 주소가 없다 = 공개하지 않은 작품
    expect(closingLineState(build(), false).fallback).toBe('none'); // 샘플 · 올린 파일: 공개할 작품이 없다
    const photos = buildProjectFromTemplate('instructions-promo-light', { aspect: '9:16', hasModel: false, photos: ['p1'], title: 'T', creator: 'C' }).snapshot;
    expect(closingLineState(photos).fallback).toBe('none');
  });
  it('no scenes means no ending card to write on', () => {
    const s = build();
    expect(closingLineState({ ...s, scenes: [] }).ending).toBe(false);
  });
});

describe('export is blocked until the closing line is within the limit (checks + from-snapshot)', () => {
  const ctx = (aspect: MediaAspect) => ({ aspect, requested: { format: 'mp4' as const, quality: '1080p' as const, fps: 30 }, assets: [{ id: 'm', kind: 'model' as const, name: 'M', status: 'ready' as const }],
    model: null, rightsConfirmed: true, capability: null, usage: null });
  const run = (s: ProjectSnapshot) => runExportChecks(checkInput(s, ctx(s.aspect)));
  it('a line over the limit is an error that blocks starting, with the numbers and a way to the editor', () => {
    const r = run(take(setEndingLine(build(), A(103))));
    const item = r.items.find((x) => x.check === 'closing_line')!;
    expect(item).toMatchObject({ state: 'error', params: { chars: 103, max: 80 }, action: { kind: 'fix_text' } });
    expect(r.canStart).toBe(false);
    expect(r.blocker?.text).toBe('Shorten the closing line first.');
  });
  it('at the limit, shorter, or empty there is no such item and export can start', () => {
    for (const text of [A(80), 'Short one', '']) {
      const r = run(take(setEndingLine(build(), text)));
      expect(r.items.some((x) => x.check === 'closing_line'), text).toBe(false);
      expect(r.canStart, text).toBe(true);
    }
  });
});

describe('a short closing line sits right above the title (design ED26 "Proposed": text is anchored to the bottom)', () => {
  const lh = (a: MediaAspect, size: number) => lineHeightFrac(a, size);
  it('one line is one line high, and its bottom edge touches the title’s top edge', () => {
    const s = take(setEndingLine(build(), 'lefa.pics/gingerbread'));
    const c = cta(s); const title = s.tracks.flatMap((t) => t.clips).find((x) => x.text?.binding === 'title' && x.startFrame >= c.startFrame - 1)!;
    expect(c.box!.h).toBeCloseTo(lh('9:16', SLOT_STYLE.sub.size)); // 한 줄 높이
    expect(c.box!.y + c.box!.h).toBeCloseTo(title.box!.y);
  });
  it('two lines are two lines high with the same bottom edge; the work address line is “View on Lefa” + address', () => {
    const one = take(setEndingLine(build(), 'lefa.pics/gingerbread'));
    const two = take(setEndingLine(build(), 'Get the build guide at lefa.pics/gingerbread-house and the full parts list too'));
    expect(cta(two).box!.h).toBeGreaterThan(cta(one).box!.h);
    expect(cta(two).box!.y + cta(two).box!.h).toBeCloseTo(cta(one).box!.y + cta(one).box!.h);
    const link = fitEndingLink(pub(build()));
    expect(cta(link).box!.h).toBeCloseTo(lh('9:16', SLOT_STYLE.sub.size) * 2); // View on Lefa / 주소 — 3줄 상자가 아니다
  });
  it('every aspect keeps the box inside the safe zone and height between one line and linkLines', () => {
    for (const a of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const s = take(setEndingLine(build(a), 'Instructions in my shop'));
      const c = cta(s);
      expect(safeZoneEdges(a, c.box!), a).toEqual([]);
      expect(c.box!.h, a).toBeLessThanOrEqual(lh(a, SLOT_STYLE.sub.size) * ENDING_CONFIG.linkLines + 1e-9);
      expect(c.box!.h, a).toBeGreaterThanOrEqual(lh(a, SLOT_STYLE.sub.size) - 1e-9);
    }
  });
  it('recognises a template-placed box of any height (user height) and leaves a moved one alone', () => {
    const s = build();
    const c = cta(s); const shorter = { ...c.box!, y: c.box!.y + (c.box!.h * 2) / 3, h: c.box!.h / 3 }; // 아래 끝 그대로, 높이만 다르다
    expect(linkPlacedAbove('9:16', c.box!)).toBe('title');
    expect(linkPlacedAbove('9:16', shorter)).toBe('title');
    expect(linkPlacedAbove('9:16', { ...c.box!, y: c.box!.y + 0.01 })).toBeNull();
    expect(linkPlacedAbove('9:16', { ...c.box!, h: linkBox('9:16', 'sub').h * 2 })).toBeNull();
    const moved = { ...s, tracks: s.tracks.map((t) => (t.id !== CTA_TRACK ? t : { ...t, clips: t.clips.map((x) => ({ ...x, box: { ...x.box!, y: x.box!.y + 0.05 } })) })) };
    expect(fitEndingLink(moved)).toBe(moved);
  });
  it('a longer work name (two title lines) lifts the closing line with it, keeping the bottom anchored on the title', () => {
    const s = take(setEndingLine(build(), 'lefa.pics/gingerbread'));
    const long = take(setWork(s, { title: 'Gingerbread House with Winter Market and Skating Rink' }));
    const c = cta(long); const title = long.tracks.flatMap((t) => t.clips).find((x) => x.text?.binding === 'title')!;
    expect(c.box!.y + c.box!.h).toBeCloseTo(title.box!.y);
  });
});

describe('sample credit line: the text above it moves up inside the safe zone (evaluate credit)', () => {
  const lastFrame = (s: ProjectSnapshot) => s.durationFrames - 1;
  const texts = (s: ProjectSnapshot, credit: boolean) => evaluate(s, lastFrame(s), credit ? { credit: true } : {})!.overlays.filter((o) => o.kind === 'text' && o.box);
  it('without a credit nothing moves; with one the bottom text clears the band at every aspect, and all text stays inside the safe zone', () => {
    for (const a of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const s = pub(take(setEndingLine(build(a), 'Get it at my shop')));
      const plain = texts(s, false); const lifted = texts(s, true);
      const band = creditBand(a); const z = safeZoneRect(a);
      // 크레딧이 없으면 아무것도 움직이지 않는다: 그려지는 상자가 저장된 클립 상자 그대로
      const stored = new Map(s.tracks.flatMap((tr) => tr.clips.map((c) => [c.id, c.box] as const)));
      for (const o of plain) expect(o.box, `${a} ${o.clipId} stored`).toEqual(stored.get(o.clipId));
      expect(Math.max(...plain.map((o) => o.box!.y + o.box!.h)), a).toBeGreaterThan(band.y); // 줄 높이만큼 겹쳤을 자리
      for (const o of lifted) {
        expect(o.box!.y + o.box!.h, `${a} ${o.clipId}`).toBeLessThanOrEqual(band.y + 1e-9);
        expect(o.box!.y, `${a} ${o.clipId}`).toBeGreaterThanOrEqual(z.y - 1e-9);
        expect(safeZoneEdges(a, o.box!), `${a} ${o.clipId}`).toEqual([]);
      }
      // 서로 겹치지 않고(y 구간), 크레딧 띠와도 겹치지 않는다 (가로로 겹치는 상자끼리)
      const hitY = (p: Box, q: Box) => p.y < q.y + q.h - 1e-9 && q.y < p.y + p.h - 1e-9;
      const hitX = (p: Box, q: Box) => p.x < q.x + q.w - 1e-9 && q.x < p.x + p.w - 1e-9;
      for (let i = 0; i < lifted.length; i++) {
        expect(hitX(lifted[i]!.box!, band) && hitY(lifted[i]!.box!, band), `${a} ${lifted[i]!.clipId} overlaps the credit band`).toBe(false);
        for (let j = i + 1; j < lifted.length; j++) {
          const p = lifted[i]!.box!, q = lifted[j]!.box!;
          expect(hitX(p, q) && hitY(p, q), `${a} ${lifted[i]!.clipId} / ${lifted[j]!.clipId}`).toBe(false);
        }
      }
    }
  });
  it('9:16 1080 × 1920: the credit band starts one line (+ gap) above y = 1248, so the lowest text ends there and the credit line stays above 1248', () => {
    const [, h] = MEDIA_CONFIG.image.size['9:16'];
    const s = pub(take(setEndingLine(build('9:16'), 'Get it at my shop')));
    const bottoms = texts(s, true).map((o) => (o.box!.y + o.box!.h) * h);
    const want = 1248 - (MEDIA_CONFIG.sample.creditBand.sizePx * 1.3 + MEDIA_CONFIG.sample.creditBand.gapPx);
    expect(Math.max(...bottoms)).toBeCloseTo(want, 1);
  });
});

describe('Move up (preview banner) uses the same judgement and fix as the quality check', () => {
  it('finds the text outside the safe zone at this frame, names it, and clamp_text moves it back in with the stack together', () => {
    const s0 = take(setEndingLine(build(), 'lefa.pics/gingerbread'));
    const down = { ...s0, tracks: s0.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, box: { ...c.box!, y: c.box!.y + 0.14 } })) })) };
    const f = down.durationFrames - 1;
    const hits = safeZoneHitsAt(down, '9:16', f);
    expect(new Set(hits.map((h) => h.what))).toEqual(new Set(['title', 'closing', 'other'])); // 제목 · 엔딩 문구 · 만든 이(둘째 줄)
    expect(hits.every((h) => h.edges.length === 1 && h.edges[0] === 'bottom')).toBe(true);
    expect(hits[0]!.item.fix).toMatchObject({ kind: 'clamp_text' });
    const fixed = take(applyQualityFix(down, hits[0]!.item.fix!, { aspect: '9:16', bounds: null }));
    expect(safeZoneHitsAt(fixed, '9:16', f)).toEqual([]);
    // 같은 때 보이는 글자 상자끼리 겹치지 않고(가로 · 세로 구간), 위아래 순서는 그대로 (제목 · 둘째 줄 · 주소 줄이 한꺼번에 올라간다)
    const shown = (x: ProjectSnapshot) => x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.startFrame <= f && f < c.startFrame + c.durationFrames);
    const after = shown(fixed);
    for (let i = 0; i < after.length; i++) for (let j = i + 1; j < after.length; j++) {
      const p = after[i]!.box!, q = after[j]!.box!;
      const overlap = p.x < q.x + q.w - 1e-9 && q.x < p.x + p.w - 1e-9 && p.y < q.y + q.h - 1e-9 && q.y < p.y + p.h - 1e-9;
      expect(overlap, `${after[i]!.id} / ${after[j]!.id}`).toBe(false);
    }
    const order = (x: ProjectSnapshot) => shown(x).sort((p, q) => p.box!.y - q.box!.y).map((c) => c.id);
    expect(order(fixed)).toEqual(order(down));
  });
  it('nothing to move when everything is inside', () => {
    expect(safeZoneHitsAt(take(setEndingLine(build(), 'lefa.pics/gingerbread')), '9:16', build().durationFrames - 1)).toEqual([]);
  });
});
