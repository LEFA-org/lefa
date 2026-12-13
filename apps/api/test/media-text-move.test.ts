// 슬라이스 TM: 글자를 자유롭게 옮기고 지우기 — 안전영역은 안내일 뿐. 옮긴 글자(Clip.moved)는 템플릿 · 비율 · 스타일 · 불러오기 · 엔딩 맞춤이 다시 놓지 않는다 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { TEXT_EDIT_CONFIG } from '../src/lib/media-editor-text-config';
import { previewTemplateSwitch, removeText, restoreRemovedText, setAspect, setShown, setWork, shownBindings } from '../src/lib/media-quick';
import { buildProjectFromTemplate, evaluate, safeZoneEdges, safeZoneRect, validateSnapshot, type Box, type Clip, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { migrateLegacyZone } from '../src/lib/media-scene/legacy-zone';
import { applyQualityFix, fixAllQuality, runQualityCheck } from '../src/lib/media-scene/quality';
import { applyStyle } from '../src/lib/media-scene/style';
import { boxLines, clampBoxOnScreen, lineHeightFrac, placeBox } from '../src/lib/media-scene/text-edit';
import { moveTextTo, placeText, resetTextPosition, textClipAt } from '../src/lib/media-scene/text-move';

const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 812 }).snapshot;
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const clips = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips);
const clip = (s: ProjectSnapshot, id: string) => clips(s).find((c) => c.id === id) ?? null;
const firstTitle = (s: ProjectSnapshot) => clips(s).filter((c) => c.text?.binding === 'title').sort((a, b) => a.startFrame - b.startFrame)[0]!;
const close = (a: Box | null, b: Box | null) => { expect(a).not.toBeNull(); for (const k of ['x', 'y', 'w', 'h'] as const) expect(a![k]).toBeCloseTo(b![k], 6); };
/** 안전영역 아래 띠 안 (아래 35% 근처) — 안전영역 밖 */
const lowBox = (c: Clip): Box => ({ ...c.box!, y: 0.9 });

describe('moving text (guide only)', () => {
  it('moves a template title below the safe zone and keeps it there; only leaving the screen is stopped', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, lowBox(t)));
    const c = clip(m, t.id)!;
    expect(c.moved).toBe(true); expect(c.box!.y).toBeCloseTo(0.9, 9);
    expect(safeZoneEdges(m.aspect, c.box!)).toEqual(['bottom']);
    expect(validateSnapshot(m).ok).toBe(true);
    // 화면 밖으로: 상자의 keepOnScreen만큼은 남는다
    const off = clip(take(moveTextTo(s, t.id, s.aspect, { ...t.box!, x: 3, y: 3 })), t.id)!.box!;
    expect(off.x).toBeCloseTo(1 - t.box!.w * TEXT_EDIT_CONFIG.keepOnScreen, 9); expect(off.y).toBeCloseTo(1 - t.box!.h * TEXT_EDIT_CONFIG.keepOnScreen, 9);
    close(clampBoxOnScreen({ x: 0.2, y: 0.95, w: 0.5, h: 0.04 }), { x: 0.2, y: 0.95, w: 0.5, h: 0.04 });
  });

  it('refuses locked text and non-text clips', () => {
    const s = base(); const t = firstTitle(s);
    const locked = { ...s, tracks: s.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === t.id ? { ...c, locked: true } : c)) })) };
    expect(moveTextTo(locked, t.id, s.aspect, lowBox(t))).toMatchObject({ ok: false, reason: 'locked' });
    expect(moveTextTo(s, 'nope', s.aspect, lowBox(t))).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('a moved title survives style, name edits, reload and the ending fit — even a 1% nudge inside the style slack', () => {
    const s = base(); const t = firstTitle(s);
    const far = take(moveTextTo(s, t.id, s.aspect, lowBox(t)));
    const nudged = take(moveTextTo(s, t.id, s.aspect, { ...t.box!, x: t.box!.x + 0.01 }));
    for (const m of [far, nudged]) {
      const want = clip(m, t.id)!.box!;
      // 스타일: 자리(x · y)는 그대로, 크기 · 높이는 새 스타일 것 / 긴 이름: 자리는 그대로, 높이만 두 줄
      const styled = clip(take(applyStyle(m, 'cinematic-diorama')), t.id)!;
      expect(styled.box!.x).toBeCloseTo(want.x, 9); expect(styled.box!.y).toBeCloseTo(want.y, 9); expect(styled.moved).toBe(true);
      expect(styled.box!.h).toBeCloseTo(lineHeightFrac('9:16', styled.textStyle!.size) * boxLines('9:16', want, t.textStyle!.size), 9);
      const named = clip(take(setWork(m, { title: 'A much longer name that needs two lines in the title slot' })), t.id)!.box!;
      expect(named.y).toBeCloseTo(want.y, 9); expect(named.h).toBeCloseTo(want.h * 2, 9);
      close(clip(migrateLegacyZone(m), t.id)!.box, want);
      // 저장 · 불러오기 (JSON) 뒤에도 표시가 남는다
      const back = validateSnapshot(JSON.parse(JSON.stringify(m)));
      expect(back.ok && clip(back.snapshot, t.id)?.moved).toBe(true);
    }
    // 옮기지 않은 템플릿 글자는 예전처럼 스타일 자리로 간다
    const styled = take(applyStyle(s, 'cinematic-diorama'));
    expect(clip(styled, t.id)!.box).not.toEqual(t.box);
  });

  it('switching shape keeps a moved title outside the safe zone and coming back restores the exact spot', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, lowBox(t)));
    const wide = take(setAspect(m, '16:9'));
    const w = clip(wide, t.id)!;
    expect(w.moved).toBe(true); expect(safeZoneEdges('16:9', w.box!)).toContain('bottom');
    // 9:16 아래 띠(안전영역 아래 ~ 화면 끝)의 같은 비율 자리 — 16:9에서도 안전영역 아래, 화면 안
    const z = safeZoneRect('16:9'); expect(w.box!.y + w.box!.h).toBeGreaterThan(z.y + z.h); expect(w.box!.y + w.box!.h).toBeLessThanOrEqual(1 + 1e-9);
    close(w.boxes!['9:16']!, clip(m, t.id)!.box);
    expect(validateSnapshot(wide).ok).toBe(true);
    const back = take(setAspect(wide, '9:16'));
    close(clip(back, t.id)!.box, clip(m, t.id)!.box);
    expect(clip(back, t.id)!.boxes?.['9:16']).toBeUndefined();
    // 오간 뒤 다시 옮기면 다른 비율에 남은 자리를 버린다 — 16:9도 새 자리에서 다시 놓인다 (예전 자리로 가지 않는다)
    const again = take(moveTextTo(back, t.id, '9:16', { ...t.box!, y: t.box!.y - 0.01 }));
    expect(clip(again, t.id)!.boxes).toBeUndefined();
    expect(safeZoneEdges('16:9', clip(take(setAspect(again, '16:9')), t.id)!.box!)).toEqual([]);
    // 옮기지 않은 글자는 여전히 새 안전영역 안으로
    const other = clips(wide).filter((c) => c.type === 'text' && c.box && !c.moved);
    expect(other.length).toBeGreaterThan(0);
    for (const c of other) expect(safeZoneEdges('16:9', c.box!)).toEqual([]);
  });

  it('switching template carries the moved spot to the new template’s same text', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, lowBox(t)));
    const r = previewTemplateSwitch(m, 'hero-reveal');
    const nt = firstTitle(r.snapshot);
    expect(nt.moved).toBe(true); close(nt.box, clip(m, t.id)!.box);
    expect(r.kept).toContain('text');
    // 옮기지 않았으면 새 템플릿의 자리
    const plain = firstTitle(previewTemplateSwitch(s, 'hero-reveal').snapshot);
    expect(plain.moved).toBeUndefined(); expect(safeZoneEdges('9:16', plain.box!)).toEqual([]);
  });

  it('the safe-zone check stays as advice and its Move up fix still works', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, lowBox(t)));
    const item = runQualityCheck({ snapshot: m, aspect: m.aspect, bounds: null }).items.find((i) => i.id === `text_safe_zone:${t.id}`);
    expect(item).toMatchObject({ severity: 'advice', fix: { kind: 'clamp_text', clipId: t.id } });
    // "모두 고치기"는 일부러 밖에 둔 글자를 밀지 않고, 항목별 Fix(Move up)는 민다
    close(clip(fixAllQuality({ snapshot: m, aspect: m.aspect, bounds: null }).snapshot, t.id)!.box, clip(m, t.id)!.box);
    expect(safeZoneEdges('9:16', clip(take(applyQualityFix(m, item!.fix!, { aspect: m.aspect, bounds: null })), t.id)!.box!)).toEqual([]);
  });
});

describe('moved text inside the safe zone keeps the 9:16 layout in other shapes', () => {
  it('a 9:16 title nudged 1% up still sits in the lower half of the safe zone in 16:9 and 1:1 (not over the model)', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, { ...t.box!, y: t.box!.y - 0.01 }));
    for (const a of ['16:9', '1:1'] as const) {
      const b = clip(take(setAspect(m, a)), t.id)!.box!; const z = safeZoneRect(a);
      expect(b.y + b.h / 2, a).toBeGreaterThan(z.y + z.h / 2); expect(safeZoneEdges(a, b), a).toEqual([]);
      // 옮기지 않은 것과 거의 같은 자리
      expect(Math.abs(b.y - clip(take(setAspect(s, a)), t.id)!.box!.y), a).toBeLessThan(0.05);
    }
  });
});

describe('back to its place', () => {
  it('puts a moved title back in the template slot and clears the moved mark and per-shape spots', () => {
    const s = base(); const t = firstTitle(s);
    const wide = take(setAspect(take(moveTextTo(s, t.id, s.aspect, lowBox(t))), '16:9'));
    const back = take(setAspect(take(resetTextPosition(wide, t.id)), '9:16'));
    const c = clip(back, t.id)!;
    expect(c.moved).toBeUndefined(); expect(c.boxes).toBeUndefined(); expect(safeZoneEdges('9:16', c.box!)).toEqual([]);
    // 바로 그 비율에서 되돌리면 템플릿 자리 그대로
    close(clip(take(resetTextPosition(take(moveTextTo(s, t.id, s.aspect, lowBox(t))), t.id)), t.id)!.box, t.box);
  });

  it('puts the creator and the part count back on their slots; own text goes back inside the safe zone', () => {
    const s = take(setShown(base(), 'part-count', true));
    for (const b of ['creator', 'part-count'] as const) {
      const c = clips(s).find((x) => x.text?.binding === b)!;
      const m = take(moveTextTo(s, c.id, s.aspect, { ...c.box!, x: 0.3, y: 0.5 }));
      close(clip(take(resetTextPosition(m, c.id)), c.id)!.box, c.box);
    }
    const z = safeZoneRect('9:16');
    const own: Clip = { ...firstTitle(s), id: 'own', text: { binding: 'custom', content: 'Hello' }, box: { x: 0.01, y: 0.95, w: 0.4, h: 0.03 }, moved: true };
    const withOwn = { ...s, tracks: [...s.tracks, { id: 'track-mine', type: 'text' as const, name: 'Mine', zIndex: 30, locked: false, hidden: false, clips: [own] }] };
    const r = clip(take(resetTextPosition(withOwn, 'own')), 'own')!.box!;
    expect(r.x).toBeGreaterThanOrEqual(z.x - 1e-9); expect(r.y + r.h).toBeLessThanOrEqual(z.y + z.h + 1e-9);
  });
});

describe('removing text', () => {
  it('a bound title removes only the picked clip; the last one turns off like the Words switch and comes back when turned on', () => {
    const s = base(); const t = firstTitle(s);
    const one = removeText(s, t.id);
    expect(one.ok && !('off' in one && one.off)).toBe(true);
    expect(clip(take(one), t.id)).toBeNull(); expect(shownBindings(take(one)).title).toBe(true);
    const r = removeText(take(one), firstTitle(take(one)).id);
    expect(r).toMatchObject({ ok: true, off: 'title' });
    const off = take(r);
    expect(clips(off).some((c) => c.text?.binding === 'title')).toBe(false); expect(shownBindings(off).title).toBe(false);
    expect(shownBindings(take(setShown(off, 'title', true))).title).toBe(true);
  });

  it('own text is deleted as one clip; locked text is refused', () => {
    const s = base();
    const own: Clip = { ...firstTitle(s), id: 'own', text: { binding: 'custom', content: 'Hello' } };
    const withOwn = { ...s, tracks: [...s.tracks, { id: 'track-mine', type: 'text' as const, name: 'Mine', zIndex: 30, locked: false, hidden: false, clips: [own] }] };
    const r = removeText(withOwn, 'own');
    expect(r.ok && !('off' in r && r.off)).toBe(true);
    expect(clip(take(r), 'own')).toBeNull(); expect(shownBindings(take(r)).title).toBe(true);
    const locked = { ...withOwn, tracks: withOwn.tracks.map((t) => (t.id === 'track-mine' ? { ...t, locked: true } : t)) };
    expect(removeText(locked, 'own')).toMatchObject({ ok: false, reason: 'locked' });
  });
});

describe('finding the text under a click', () => {
  it('returns the text drawn on top where two overlap, and nothing on empty space or at a frame without it', () => {
    const s = base(); const t = firstTitle(s);
    const frame = t.startFrame + t.fadeInFrames + 1;
    const b = evaluate(s, frame)!.overlays.find((o) => o.clipId === t.id)!.box!;
    expect(textClipAt(s, frame, b.x + 0.01, b.y + b.h / 2)).toBe(t.id);
    expect(textClipAt(s, frame, 0.5, 0.02)).toBeNull();
    expect(textClipAt(s, Math.max(0, t.startFrame - 1), b.x + 0.01, b.y + b.h / 2)).not.toBe(t.id);
    // 같은 자리에 나중에 그려지는(위 줄) 글자
    const own: Clip = { ...t, id: 'own-top', text: { binding: 'custom', content: 'On top' } };
    const top = { ...s, tracks: [...s.tracks, { id: 'track-top', type: 'text' as const, name: 'Top', zIndex: 99, locked: false, hidden: false, clips: [own] }] };
    expect(textClipAt(top, frame, b.x + 0.01, b.y + b.h / 2)).toBe('own-top');
  });
});

describe('Undo from the remove toast', () => {
  it('puts back only the removed text when something else changed after the removal', () => {
    const s = base(); const t = firstTitle(s);
    const after = take(removeText(s, t.id));
    const later = take(setWork(after, { creator: 'Someone else' }));
    const back = take(restoreRemovedText(later, s, after));
    expect(clip(back, t.id)).not.toBeNull(); expect(back.work.creator).toBe('Someone else');
    expect(take(restoreRemovedText(back, s, after))).toBe(back);
  });
});

describe('follow-up: other shapes, auto spots, restore order', () => {
  it('a long name after a shape trip re-fits the moved title in the shape it comes back to (9:16 → 16:9 → two-line name → 9:16)', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(moveTextTo(s, t.id, s.aspect, lowBox(t))); const was = clip(m, t.id)!.box!;
    const wide = take(setAspect(m, '16:9'));
    const named = take(setWork(wide, { title: 'A much longer name that needs two lines in the title slot' }));
    const back = clip(take(setAspect(named, '9:16')), t.id)!.box!;
    expect(back.y).toBeCloseTo(was.y, 9); expect(back.h).toBeCloseTo(lineHeightFrac('9:16', t.textStyle!.size) * 2, 9);
  });

  it('a style re-fits every per-shape spot of a moved title, and never cuts lines a person added', () => {
    const s = base(); const t = firstTitle(s);
    const m = take(setAspect(take(moveTextTo(s, t.id, s.aspect, lowBox(t))), '16:9'));
    const styled = clip(take(applyStyle(m, 'cinematic-diorama')), t.id)!;
    expect(styled.boxes!['9:16']!.h).toBeCloseTo(lineHeightFrac('9:16', styled.textStyle!.size), 9);
    const three = take(moveTextTo(s, t.id, s.aspect, { ...lowBox(t), h: t.box!.h * 3 }));
    expect(clip(take(setWork(three, { title: 'Short' })), t.id)!.box!.h).toBeCloseTo(t.box!.h * 3, 9);
  });

  it('moving again drops only the spots the shape switch left by itself; a spot a person set in another shape stays', () => {
    const s = base(); const t = firstTitle(s);
    const wide = take(setAspect(take(moveTextTo(s, t.id, s.aspect, lowBox(t))), '16:9'));
    expect(clip(wide, t.id)!.autoBoxes).toEqual(['9:16']);
    expect(validateSnapshot(wide).ok).toBe(true);
    expect(validateSnapshot({ ...wide, tracks: wide.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === t.id ? { ...c, autoBoxes: ['5:4' as never] } : c)) })) }).ok).toBe(false);
    // 1:1은 사람이 직접 둔 자리 (다른 비율에서 옮기면 옮긴 표시는 그대로 · 붙이지도 않는다)
    const square = { x: 0.1, y: 0.2, w: 0.5, h: 0.05 };
    const own = take(moveTextTo(wide, t.id, '1:1', square));
    close(clip(own, t.id)!.boxes!['1:1']!, square);
    const plain = take(moveTextTo(s, t.id, '1:1', square)); expect(clip(plain, t.id)!.moved).toBeUndefined();
    const again = clip(take(moveTextTo(own, t.id, '16:9', { ...clip(own, t.id)!.box!, y: 0.3 })), t.id)!;
    expect(again.boxes?.['9:16']).toBeUndefined(); close(again.boxes!['1:1']!, square); expect(again.autoBoxes).toBeUndefined();
  });

  it('Undo from the toast puts the text back in its old place in the track order', () => {
    const s = base(); const t = firstTitle(s);
    const tr = s.tracks.find((x) => x.clips.some((c) => c.id === t.id))!;
    const after = take(removeText(s, t.id));
    const back = take(restoreRemovedText(take(setWork(after, { creator: 'X' })), s, after));
    expect(back.tracks.find((x) => x.id === tr.id)!.clips.map((c) => c.id)).toEqual(tr.clips.map((c) => c.id));
    // 줄째 사라졌으면 원래 줄 순서 자리
    const solo = { ...s, tracks: [...s.tracks.slice(0, 1), { id: 'track-solo', type: 'text' as const, name: 'Solo', zIndex: 40, locked: false, hidden: false, clips: [{ ...t, id: 'solo', text: { binding: 'custom' as const, content: 'Hi' } }] }, ...s.tracks.slice(1)] };
    const gone = { ...solo, tracks: solo.tracks.filter((x) => x.id !== 'track-solo') };
    expect(take(restoreRemovedText(gone, solo, gone)).tracks.map((x) => x.id)).toEqual(solo.tracks.map((x) => x.id));
  });
});

describe('follow-up 2: auto spots across a template switch, Position preset', () => {
  it('a template switch keeps the auto mark, so dragging again in 16:9 is what 9:16 follows (not the old 0.9 spot)', () => {
    const s = base(); const t = firstTitle(s);
    const wide = take(setAspect(take(moveTextTo(s, t.id, s.aspect, { ...t.box!, y: 0.9 })), '16:9'));
    const switched = previewTemplateSwitch(wide, 'hero-reveal').snapshot;
    const nt = firstTitle(switched);
    expect(nt.autoBoxes).toEqual(['9:16']);
    const dragged = take(moveTextTo(switched, nt.id, '16:9', { ...nt.box!, y: 0.1 }));
    const back = clip(take(setAspect(dragged, '9:16')), nt.id)!.box!;
    expect(back.y).toBeLessThan(0.5); expect(safeZoneEdges('9:16', back)).toEqual([]);
  });

  it('a Position preset clears the moved mark and the auto spots, keeping a spot a person set in another shape', () => {
    const s = base(); const t = firstTitle(s);
    const wide = take(setAspect(take(moveTextTo(s, t.id, s.aspect, { ...t.box!, y: 0.9 })), '16:9'));
    const square = { x: 0.1, y: 0.2, w: 0.5, h: 0.05 };
    const own = take(moveTextTo(wide, t.id, '1:1', square));
    const placed = clip(take(placeText(own, t.id, placeBox('16:9', clip(own, t.id)!.box!, 'bottom-left'))), t.id)!;
    expect(placed.moved).toBeUndefined(); expect(placed.autoBoxes).toBeUndefined(); expect(placed.boxes?.['9:16']).toBeUndefined(); close(placed.boxes!['1:1']!, square);
    const placedSnap = take(placeText(own, t.id, placeBox('16:9', clip(own, t.id)!.box!, 'bottom-left')));
    expect(safeZoneEdges('9:16', clip(take(setAspect(placedSnap, '9:16')), t.id)!.box!)).toEqual([]);
    expect(placeText(own, 'nope', square)).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('moveTextTo raw (Quick: the caller already fitted the drawn text on screen)', () => {
  it('raw keeps a wide box that sticks out (only the saved range -1..2 holds); the default still keeps 25% on screen; both mark the text as moved', () => {
    const s = base(); const c = clip(s, 'text-title-1')!;
    const far: Box = { ...c.box!, x: 0.9 };
    const raw = take(moveTextTo(s, c.id, s.aspect, far, { raw: true })); expect(clip(raw, c.id)!.box!.x).toBe(0.9); expect(clip(raw, c.id)!.moved).toBe(true);
    const dflt = take(moveTextTo(s, c.id, s.aspect, far)); expect(clip(dflt, c.id)!.box!.x).toBeLessThan(0.9); // 25%는 화면 안에
    const wild = take(moveTextTo(s, c.id, s.aspect, { ...c.box!, x: 5, y: -4 }, { raw: true })); expect(clip(wild, c.id)!.box!.x).toBe(2); expect(clip(wild, c.id)!.box!.y).toBe(-1);
    expect(validateSnapshot(wild).ok).toBe(true);
  });
});
