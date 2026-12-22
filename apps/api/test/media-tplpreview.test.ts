// 템플릿 미리보기(고르기 전에 보는 짧은 반복 재생)의 순수한 부분: 반복 구간 고르기 · 이음매 알파 · 동시 재생 수 제한 · 차례 돌리기 · 움직임 줄이기 · 탭 숨김 (DB 없음)
import { describe, expect, it } from 'vitest';
import { TPLPREVIEW_CONFIG } from '../../web/src/lib/media-tplpreview-config';
import { chooseActive, fadeAlpha, frameAt, loopMsOf, LoopGroup, loopSize, nextIntervalMs, pickLoopWindow, playMode, type LoopCard, type LoopSource } from '../../web/src/lib/media/tplpreview-core';
import { buildProjectFromTemplate, isLoopTemplate, listedTemplates, sortedScenes, type MediaTemplateSlug } from '../src/lib/media-scene';
import { gridModel, rng } from './media-scene-fixture';

const FPS = 30; const C = TPLPREVIEW_CONFIG.loopSeconds;
const model = (start: number, dur: number) => ({ kind: 'model' as const, startFrame: start * FPS, durationFrames: dur * FPS });
const media = (start: number, dur: number) => ({ kind: 'media' as const, startFrame: start * FPS, durationFrames: dur * FPS });
const src = (total: number, scenes: LoopSource['scenes']): LoopSource => ({ fps: FPS, durationFrames: total * FPS, scenes });

describe('pickLoopWindow', () => {
  it('takes a window of the target length inside the model scenes, after the opening of the model span', () => {
    const w = pickLoopWindow(src(20, [model(0, 3), model(3, 10), model(13, 7)]), { seamless: false });
    expect(w.frames).toBe(Math.round(C.target * FPS)); expect(w.seamless).toBe(false);
    expect(w.startFrame).toBeGreaterThan(0); expect(w.startFrame + w.frames).toBeLessThanOrEqual(20 * FPS);
    expect(w.startFrame).toBe(Math.round((20 * FPS - w.frames) * TPLPREVIEW_CONFIG.startBias));
  });
  it('leaves out title and ending cards that are not model scenes', () => {
    const w = pickLoopWindow(src(20, [media(0, 4), model(4, 12), media(16, 4)]), { seamless: false });
    expect(w.startFrame).toBeGreaterThanOrEqual(4 * FPS); expect(w.startFrame + w.frames).toBeLessThanOrEqual(16 * FPS);
  });
  it('uses a short model span whole when it is between the minimum and the target', () => {
    const w = pickLoopWindow(src(12, [media(0, 3), model(3, 6.5), media(9.5, 2.5)]), { seamless: false });
    expect(w.frames).toBe(Math.round(6.5 * FPS)); expect(w.startFrame).toBe(3 * FPS);
  });
  it('plays a very short project whole, and never past its end', () => {
    const w = pickLoopWindow(src(4, [model(0, 4)]), { seamless: false });
    expect(w).toMatchObject({ startFrame: 0, frames: 4 * FPS });
    const e = pickLoopWindow(src(7, [model(0, 1.5), model(1.5, 5.5)]), { seamless: false });
    expect(e.startFrame + e.frames).toBeLessThanOrEqual(7 * FPS);
  });
  it('a loop template plays from the start (no fade) up to the maximum', () => {
    const w = pickLoopWindow(src(12, [model(0, 12)]), { seamless: true });
    expect(w).toMatchObject({ startFrame: 0, frames: C.max * FPS, seamless: true });
    expect(pickLoopWindow(src(5, [model(0, 5)]), { seamless: true }).frames).toBe(5 * FPS);
  });
  it('every listed template gives a 6 to 8 second window inside its project (real scenes, built from a model)', () => {
    const info = gridModel({ steps: true });
    for (const t of listedTemplates({ v3: true }).filter((x) => !x.photoFirst)) {
      const s = buildProjectFromTemplate(t.slug as MediaTemplateSlug, { aspect: '9:16', hasModel: true, modelAssetId: 'model', model: info, title: 'T', creator: 'C', partCount: info.instances.length, hasBuildSteps: true }).snapshot;
      const w = pickLoopWindow({ fps: s.fps, durationFrames: s.durationFrames, scenes: sortedScenes(s.scenes) }, { seamless: isLoopTemplate(t.slug) });
      const sec = w.frames / w.fps;
      expect(w.startFrame, t.slug).toBeGreaterThanOrEqual(0);
      expect(w.startFrame + w.frames, t.slug).toBeLessThanOrEqual(s.durationFrames);
      expect(sec <= C.max + 1e-6 && (sec >= C.min - 1e-6 || s.durationFrames / s.fps < C.min), `${t.slug}: ${sec}s of ${s.durationFrames / s.fps}s`).toBe(true);
    }
  });
});

describe('frameAt · fadeAlpha', () => {
  const w = pickLoopWindow(src(20, [model(0, 20)]), { seamless: false });
  it('wraps around the window and counts the loops', () => {
    const len = loopMsOf(w);
    expect(frameAt(w, 0)).toEqual({ frame: w.startFrame, loop: 0, inMs: 0 });
    const a = frameAt(w, len * 1.5); expect(a.loop).toBe(1); expect(a.frame).toBeGreaterThanOrEqual(w.startFrame); expect(a.frame).toBeLessThan(w.startFrame + w.frames);
    expect(frameAt(w, len - 1).frame).toBe(w.startFrame + w.frames - 1);
    expect(frameAt(w, len).frame).toBe(w.startFrame); // 다음 바퀴의 처음
    expect(frameAt(w, -50).frame).toBe(w.startFrame);
  });
  it('fades in and out at the seam only, and not at all for a seamless loop', () => {
    const len = loopMsOf(w); const f = TPLPREVIEW_CONFIG.fadeSeconds * 1000;
    expect(fadeAlpha(w, 0)).toBe(0); expect(fadeAlpha(w, len)).toBe(0);
    expect(fadeAlpha(w, f / 2)).toBeCloseTo(0.5, 5); expect(fadeAlpha(w, len - f / 2)).toBeCloseTo(0.5, 5);
    expect(fadeAlpha(w, len / 2)).toBe(1); expect(fadeAlpha(w, f)).toBe(1);
    expect(fadeAlpha({ ...w, seamless: true }, 0)).toBe(1);
    // 같은 값이 이음매 양쪽에 대칭이라 끝 → 처음에서 밝기가 튀지 않는다
    expect(fadeAlpha(w, 40)).toBeCloseTo(fadeAlpha(w, len - 40), 5);
  });
});

describe('nextIntervalMs · playMode · loopSize', () => {
  it('keeps the base interval when painting is fast and stretches it (up to the max) when painting is slow', () => {
    expect(nextIntervalMs(10, 15)).toBeCloseTo(1000 / 15, 5);
    expect(nextIntervalMs(TPLPREVIEW_CONFIG.slowPaintMs, 15)).toBeCloseTo(1000 / 15, 5);
    expect(nextIntervalMs(120, 15)).toBeCloseTo(180, 5);
    expect(nextIntervalMs(10_000, 15)).toBe(TPLPREVIEW_CONFIG.maxIntervalMs);
  });
  it('reduced motion never autoplays — only one loop after the person presses play; a hidden tab or a pause stops', () => {
    expect(playMode({ reduced: true, tabHidden: false, userPaused: false, userPlayed: false })).toBe('off');
    expect(playMode({ reduced: true, tabHidden: false, userPaused: false, userPlayed: true })).toBe('once');
    expect(playMode({ reduced: true, tabHidden: true, userPaused: false, userPlayed: true })).toBe('off');
    expect(playMode({ reduced: false, tabHidden: false, userPaused: false, userPlayed: false })).toBe('auto');
    expect(playMode({ reduced: false, tabHidden: true, userPaused: false, userPlayed: false })).toBe('off');
    expect(playMode({ reduced: false, tabHidden: false, userPaused: true, userPlayed: false })).toBe('off');
  });
  it('sizes the short side like the thumbnails do', () => {
    expect(loopSize('4:5', 240)).toEqual({ width: 240, height: 300 }); expect(loopSize('9:16', 240)).toEqual({ width: 240, height: 427 }); expect(loopSize('16:9', 180)).toEqual({ width: 320, height: 180 });
  });
});

const card = (o: Partial<LoopCard> = {}): LoopCard => ({ order: 0, visible: true, hovered: false, pinned: false, asked: false, paused: false, reduced: false, once: false, loops: 0, failed: false, active: false, ...o });
describe('chooseActive · LoopGroup', () => {
  it('moves only visible cards and never more than the maximum', () => {
    const m = new Map<string, LoopCard>(['a', 'b', 'c', 'd', 'e'].map((id, i) => [id, card({ order: i, visible: i !== 1 })]));
    expect(chooseActive(m, 2, { rotate: true, tabHidden: false })).toEqual(['a', 'c']);
    expect(chooseActive(m, 0, { rotate: true, tabHidden: false })).toEqual([]);
  });
  it('gives the hovered card the first slot, then the pinned one', () => {
    const m = new Map<string, LoopCard>([['a', card({ order: 0 })], ['b', card({ order: 1, pinned: true })], ['c', card({ order: 2, hovered: true })]]);
    expect(chooseActive(m, 1, { rotate: false, tabHidden: false })).toEqual(['c']);
    expect(chooseActive(m, 2, { rotate: false, tabHidden: false })).toEqual(['c', 'b']);
  });
  it('skips failed, paused and hidden-tab cards; a reduced-motion card moves only after play was pressed', () => {
    const m = new Map<string, LoopCard>([['f', card({ failed: true })], ['p', card({ order: 1, paused: true })], ['r', card({ order: 2, reduced: true })], ['ok', card({ order: 3 })]]);
    expect(chooseActive(m, 4, { rotate: true, tabHidden: false })).toEqual(['ok']);
    m.set('r', card({ order: 2, reduced: true, once: true }));
    expect(chooseActive(m, 4, { rotate: true, tabHidden: false })).toEqual(['r', 'ok']);
    expect(chooseActive(m, 4, { rotate: true, tabHidden: true })).toEqual([]);
  });
  it('hands the slot to a card that has played less after a loop, and keeps a moving card when the loops are even', () => {
    const g = new LoopGroup({ max: 2, rotate: true });
    for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) g.set(id, { order: i, visible: true });
    expect([...g.active()].sort()).toEqual(['a', 'b']);
    g.loopDone('a'); expect([...g.active()].sort()).toEqual(['b', 'c']);
    g.loopDone('b'); expect([...g.active()].sort()).toEqual(['c', 'd']);
    g.loopDone('c'); g.loopDone('d'); expect([...g.active()].sort()).toEqual(['c', 'd']); // 모두 한 바퀴씩 — 같으면 움직이던 카드가 그대로 (자주 바뀌지 않는다)
    g.loopDone('c'); g.loopDone('d'); expect([...g.active()].sort()).toEqual(['a', 'b']); // 두 바퀴째가 되면 덜 돈 카드에게
    // 둘만 보이면 (자리가 둘이라) 바뀌지 않는다
    const h = new LoopGroup({ max: 2, rotate: true }); h.set('x', { visible: true }); h.set('y', { visible: true }); h.loopDone('x'); expect([...h.active()].sort()).toEqual(['x', 'y']);
  });
  it('the editor policy (one slot, no rotation) follows hover, then the selected card, and does not rotate', () => {
    const g = new LoopGroup({ max: 1, rotate: false });
    g.set('a', { order: 0, visible: true }); g.set('b', { order: 1, visible: true, pinned: true }); g.set('c', { order: 2, visible: true });
    expect(g.active()).toEqual(['b']);
    g.loopDone('b'); expect(g.active()).toEqual(['b']);
    g.set('c', { hovered: true }); expect(g.active()).toEqual(['c']);
    g.set('c', { hovered: false }); expect(g.active()).toEqual(['b']);
  });
  it('a card whose play button the person pressed takes the slot even from the selected card (touch has no hover), and gives it back when paused', () => {
    const g = new LoopGroup({ max: 1, rotate: false });
    g.set('sel', { order: 0, visible: true, pinned: true }); g.set('other', { order: 1, visible: true });
    expect(g.active()).toEqual(['sel']);
    g.set('other', { asked: true }); expect(g.active()).toEqual(['other']);
    g.set('other', { asked: false, paused: true }); expect(g.active()).toEqual(['sel']);
    const m = new Map<string, LoopCard>([['a', card({ order: 0, pinned: true, active: true })], ['b', card({ order: 1, asked: true })], ['c', card({ order: 2, hovered: true })]]);
    expect(chooseActive(m, 2, { rotate: false, tabHidden: false })).toEqual(['b', 'c']);
  });
  it('a reduced-motion card plays exactly one loop after play, then stops; a hidden tab stops everything and resumes', () => {
    const g = new LoopGroup({ max: 1, rotate: true });
    g.set('a', { visible: true, reduced: true }); expect(g.active()).toEqual([]);
    g.set('a', { once: true }); expect(g.active()).toEqual(['a']);
    g.loopDone('a'); expect(g.active()).toEqual([]);
    const h = new LoopGroup({ max: 2, rotate: true }); h.set('a', { visible: true }); expect(h.active()).toEqual(['a']);
    h.setTabHidden(true); expect(h.active()).toEqual([]); h.setTabHidden(false); expect(h.active()).toEqual(['a']);
  });
  it('notifies subscribers only when the set changes (or a loop ends)', () => {
    const g = new LoopGroup({ max: 1, rotate: false }); let n = 0; g.subscribe(() => { n++; });
    g.set('a', { visible: true }); expect(n).toBe(1);
    g.set('a', { visible: true }); expect(n).toBe(1);
    g.set('b', { visible: false }); expect(n).toBe(1);
    g.remove('a'); expect(n).toBe(2);
  });
  it('never has more cards moving than the maximum, whatever happens (random events)', () => {
    const r = rng(7); const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    for (const max of [1, 2, 3]) {
      const g = new LoopGroup({ max, rotate: max > 1 });
      for (let i = 0; i < 400; i++) {
        const id = ids[Math.floor(r() * ids.length)]!; const k = r();
        if (k < 0.3) g.set(id, { visible: r() > 0.3 }); else if (k < 0.45) g.set(id, { hovered: r() > 0.5 }); else if (k < 0.55) g.set(id, { paused: r() > 0.5 });
        else if (k < 0.65) g.set(id, { failed: r() > 0.8 }); else if (k < 0.8) g.loopDone(id); else if (k < 0.9) g.setTabHidden(r() > 0.5); else g.remove(id);
        expect(g.active().length).toBeLessThanOrEqual(max);
        for (const a of g.active()) { const c = g.card(a)!; expect(c.visible && !c.failed && !c.paused).toBe(true); }
      }
    }
  });
});

describe('template order in the lists', () => {
  it('Cinematic Assembly comes first and Cinematic Showcase after it; Exploded and Dynamic Assembly (once they exist) sit between them', () => {
    const slugs = listedTemplates({ v3: true }).filter((t) => !t.photoFirst).map((t) => t.slug as string);
    const want = ['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly', 'cinematic-reveal'].filter((s) => slugs.includes(s));
    expect(want.length).toBeGreaterThanOrEqual(2);
    expect(want.map((s) => slugs.indexOf(s))).toEqual([...want.map((s) => slugs.indexOf(s))].sort((a, b) => a - b));
    expect(slugs[0]).toBe('cinematic-assembly');
    // 그 앞의 둘 말고는 "기타" — 쇼케이스 앞에 끼는 것은 위 목록의 Exploded · Dynamic뿐이다
    const before = slugs.slice(0, slugs.indexOf('cinematic-reveal'));
    expect(before.every((s) => ['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly'].includes(s))).toBe(true);
    expect(listedTemplates({ v3: false }).map((t) => t.slug).slice(0, 3)).toEqual(['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly']);
  });
});
