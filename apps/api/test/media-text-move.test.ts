// 슬라이스 TM: 글자를 자유롭게 옮기고 지우기 — 안전영역은 안내일 뿐. 옮긴 글자(Clip.moved)는 템플릿 · 비율 · 스타일 · 불러오기 · 엔딩 맞춤이 다시 놓지 않는다 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { TEXT_EDIT_CONFIG } from '../src/lib/media-editor-text-config';
import { previewTemplateSwitch, removeText, setAspect, setShown, setWork, shownBindings } from '../src/lib/media-quick';
import { buildProjectFromTemplate, evaluate, safeZoneEdges, safeZoneRect, validateSnapshot, type Box, type Clip, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { migrateLegacyZone } from '../src/lib/media-scene/legacy-zone';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { applyStyle } from '../src/lib/media-scene/style';
import { clampBoxOnScreen } from '../src/lib/media-scene/text-edit';
import { moveTextTo, resetTextPosition, textClipAt } from '../src/lib/media-scene/text-move';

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
      const want = clip(m, t.id)!.box;
      close(clip(take(applyStyle(m, 'cinematic-diorama')), t.id)!.box, want);
      close(clip(take(setWork(m, { title: 'A much longer name that needs two lines in the title slot' })), t.id)!.box, want);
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
    // 화면에서 같은 비율 자리 (9:16의 아래 띠는 16:9에서도 아래 — 화면 밖으로 밀려나지 않는다)
    const was = clip(m, t.id)!.box!; expect(w.box!.y + w.box!.h / 2).toBeCloseTo(was.y + was.h / 2, 6); expect(w.box!.y + w.box!.h).toBeLessThanOrEqual(1);
    close(w.boxes!['9:16']!, clip(m, t.id)!.box);
    expect(validateSnapshot(wide).ok).toBe(true);
    const back = take(setAspect(wide, '9:16'));
    close(clip(back, t.id)!.box, clip(m, t.id)!.box);
    expect(clip(back, t.id)!.boxes?.['9:16']).toBeUndefined();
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
  it('a bound title turns off like the Words switch and comes back when turned on', () => {
    const s = base(); const t = firstTitle(s);
    const r = removeText(s, t.id);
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
