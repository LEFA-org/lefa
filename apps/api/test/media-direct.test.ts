// 슬라이스 B — 미리보기 직접 조작의 순수 로직 (순수, DB 없음): 회전 정규화 · 돌린 상자의 손잡이 · 누른 곳 · 크기 조절(최소 · 최대 · 비율 · 고정 모서리) · 각도 붙기 · 가운데 붙기
import { describe, expect, it } from 'vitest';
import { DIRECT_CONFIG } from '../src/lib/media-direct-config';
import {
  angleFromPointer, boxPx, buildProjectFromTemplate, elementLimits, evaluate, hugBox, insideShift, layoutExtent, layoutText, rotateSideFor, scaleBoxAbout, shadowOffset, textSizeCap, handlePoints, hitBox, normalizeDeg, pickAt, resizeCorner, resizeSide, rotatePoint, scaleFromCorner, snapAngle, snapMove,
  stepRotation, textLimits, validateSnapshot, type Box, type Corner, type ProjectSnapshot, type TextExtent,
} from '../src/lib/media-scene';
import { migrateSnapshot } from '../src/lib/media-scene/schema';
import { LINE_HEIGHT } from '../src/lib/media-export/render-plan';

const D = { width: 540, height: 960 }; // 미리보기 상자(px)
const close = (a: { x: number; y: number }, b: { x: number; y: number }, digits = 6) => { expect(a.x).toBeCloseTo(b.x, digits); expect(a.y).toBeCloseTo(b.y, digits); };
const BOX: Box = { x: 0.3, y: 0.4, w: 0.3, h: 0.1 };
const world = (box: Box, rot: number, c: Corner) => handlePoints(box, D, rot)[c];
const OPP: Record<Corner, Corner> = { nw: 'se', ne: 'sw', se: 'nw', sw: 'ne' };

describe('rotation field', () => {
  const base = (): ProjectSnapshot => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'T', creator: 'C', partCount: 1 }).snapshot;
  const withRot = (s: ProjectSnapshot, r: unknown): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t, i) => (i === 0 ? { ...t, clips: t.clips.map((c, j) => (j === 0 ? { ...c, rotationDeg: r as number } : c)) } : t)) });
  const rotOf = (x: unknown) => (x as ProjectSnapshot).tracks[0]!.clips[0]!.rotationDeg;

  it('normalises to -180..180: wraps, drops non-numbers and zero, leaves a good value as the same object', () => {
    expect([190, -190, 360, 540, 180, -180, 45, -90.5].map(normalizeDeg)).toEqual([-170, 170, 0, 180, 180, 180, 45, -90.5]);
    const s = base();
    expect(rotOf(migrateSnapshot(withRot(s, 190)))).toBe(-170);
    expect(rotOf(migrateSnapshot(withRot(s, 720)))).toBeUndefined();
    for (const bad of ['x', null, NaN, Infinity, {}, []]) expect(rotOf(migrateSnapshot(withRot(s, bad))), String(bad)).toBeUndefined();
    const good = withRot(s, 45);
    expect(migrateSnapshot(good)).toBe(good);
    expect(migrateSnapshot(s)).toBe(s); // 돌린 것이 없으면 같은 객체 (예전 스냅샷 그대로)
  });

  it('validateSnapshot accepts a rotated clip and returns it normalised; old snapshots stay valid', () => {
    const s = base();
    expect(validateSnapshot(s).ok).toBe(true);
    const r = validateSnapshot(withRot(s, 200));
    expect(r.ok).toBe(true); if (r.ok) expect(rotOf(r.snapshot)).toBe(-160);
    const ok = validateSnapshot(withRot(s, 30)); expect(ok.ok).toBe(true); if (ok.ok) expect(rotOf(ok.snapshot)).toBe(30);
  });
});

describe('evaluate carries the rotation to the overlay (preview CSS and export canvas read the same value)', () => {
  it('rotationDeg is on the overlay only when the clip is turned, for text and elements alike, frame by frame', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'T', creator: 'C', partCount: 1 }).snapshot;
    const t = s.tracks.find((x) => x.type === 'text')!.clips[0]!; const f = t.startFrame + 1;
    const turned: ProjectSnapshot = { ...s, tracks: s.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === t.id ? { ...c, rotationDeg: -30 } : c)) })) };
    const ov = (x: ProjectSnapshot) => evaluate(x, f)!.overlays.find((o) => o.clipId === t.id)!;
    expect(ov(turned).rotationDeg).toBe(-30); expect(ov(s)).not.toHaveProperty('rotationDeg');
    expect(ov(turned)).toEqual({ ...ov(s), rotationDeg: -30 }); // 그 밖의 값은 그대로
  });
});

describe('rotated box geometry', () => {
  it('handle points follow the rotation about the box centre; the turn handle sits above the top edge', () => {
    const { cx, cy, w, h } = boxPx(BOX, D);
    const p0 = handlePoints(BOX, D, 0);
    close(p0.nw, { x: cx - w / 2, y: cy - h / 2 }); close(p0.se, { x: cx + w / 2, y: cy + h / 2 });
    close(p0.rotate, { x: cx, y: cy - h / 2 - DIRECT_CONFIG.handle.rotateGapPx });
    const p90 = handlePoints(BOX, D, 90); // 시계 방향 90°: 위 → 오른쪽
    close(p90.rotate, { x: cx + h / 2 + DIRECT_CONFIG.handle.rotateGapPx, y: cy });
    close(p90.ne, rotatePoint(p0.ne, { x: cx, y: cy }, 90));
  });

  it('a point in the unrotated corner but outside the rotated box is not a hit; inside the rotated body is', () => {
    const { cx, cy, w } = boxPx(BOX, D);
    const far = { x: cx + w / 2 - 2, y: cy + 8 }; // 오른쪽 끝 근처
    expect(hitBox(far, BOX, D, 0)).toBe(true);
    expect(hitBox(far, BOX, D, 90)).toBe(false); // 90°로 서면 그 자리는 상자 밖
    expect(hitBox({ x: cx, y: cy + w / 2 - 4 }, BOX, D, 90)).toBe(true); // 돌려서 길어진 위아래
    expect(hitBox({ x: cx + w / 2 + 10, y: cy }, BOX, D, 0, 12)).toBe(true); // 누르는 자리를 넓히면
  });

  it('picks the top item; the selected item wins under the pointer (so it can be dragged); clicking again cycles down', () => {
    const items = [{ id: 'low', box: { x: 0.2, y: 0.2, w: 0.4, h: 0.2 }, z: 1 }, { id: 'high', box: { x: 0.3, y: 0.25, w: 0.4, h: 0.2 }, z: 5 }];
    const p = { x: 0.4 * D.width, y: 0.3 * D.height };
    expect(pickAt(p, items, D)).toBe('high');
    expect(pickAt(p, items, D, { current: 'low' })).toBe('low');
    expect(pickAt(p, items, D, { current: 'high', cycle: true })).toBe('low');
    expect(pickAt(p, items, D, { current: 'low', cycle: true })).toBe('high');
    expect(pickAt({ x: 1, y: 1 }, items, D)).toBeNull(); // 빈 곳 → 장면
    expect(pickAt({ x: 0.22 * D.width, y: 0.22 * D.height }, items, D, { current: 'high', cycle: true })).toBe('low'); // 아래 것만 있는 자리
  });
});

describe('resize', () => {
  const free = { minW: 10, maxW: 1000, minH: 10, maxH: 1000 };
  it.each([0, 30, -75, 90])('a corner drag keeps the OPPOSITE corner fixed in the picture, at rotation %i°', (rot) => {
    for (const corner of ['nw', 'ne', 'se', 'sw'] as Corner[]) {
      const target = world(BOX, rot, corner); const pointer = { x: target.x + 18, y: target.y + 11 };
      for (const keepRatio of [true, false]) {
        const r = resizeCorner({ box: BOX, d: D, rotationDeg: rot, corner, pointer, keepRatio, limits: free });
        close(world(r.box, rot, OPP[corner]), world(BOX, rot, OPP[corner]), 5);
      }
    }
  });

  it('keeps the proportion when asked, follows the pointer when free, and never flips', () => {
    const { w, h } = boxPx(BOX, D); const se = world(BOX, 0, 'se');
    const kept = resizeCorner({ box: BOX, d: D, corner: 'se', pointer: { x: se.x + 60, y: se.y + 5 }, keepRatio: true, limits: free });
    const kb = boxPx(kept.box, D); expect(kb.w / kb.h).toBeCloseTo(w / h, 9); expect(kb.w).toBeCloseTo(w * (1 + (60 * w + 5 * h) / (w * w + h * h)), 6); // 끈 자리를 대각선에 비춘 만큼
    const fr = resizeCorner({ box: BOX, d: D, corner: 'se', pointer: { x: se.x + 60, y: se.y + 5 }, keepRatio: false, limits: free });
    const fb = boxPx(fr.box, D); expect(fb.w).toBeCloseTo(w + 60, 6); expect(fb.h).toBeCloseTo(h + 5, 6);
    // 반대쪽을 넘어 끌어도 뒤집히지 않고 한도(최소)에서 멈춘다
    const flip = resizeCorner({ box: BOX, d: D, corner: 'se', pointer: { x: 0, y: 0 }, keepRatio: false, limits: free });
    const b = boxPx(flip.box, D); expect(b.w).toBe(10); expect(b.h).toBe(10); expect(flip.limited).toBe('min');
  });

  it('stops at the largest and smallest size and says which (no error): text size 16–200, elements 5%–60% of the short side', () => {
    const box: Box = { x: 0.2, y: 0.4, w: 0.5, h: 0.05 }; const size = 64;
    const lim = textLimits(box, D, size, DIRECT_CONFIG.text.minSize, DIRECT_CONFIG.text.maxSize);
    const se = world(box, 0, 'se');
    const big = resizeCorner({ box, d: D, corner: 'se', pointer: { x: se.x + 5000, y: se.y + 5000 }, keepRatio: true, limits: lim });
    expect(big.limited).toBe('max'); expect(big.scale).toBeCloseTo(Math.min(DIRECT_CONFIG.text.maxSize / size, D.width / boxPx(box, D).w), 9); // 글자 크기 최대 또는 화면 폭 중 먼저 닿는 쪽
    expect(big.box.w).toBeLessThanOrEqual(1 + 1e-9);
    const small = resizeCorner({ box, d: D, corner: 'se', pointer: world(box, 0, 'nw'), keepRatio: true, limits: lim });
    expect(small.limited).toBe('min'); expect(small.scale).toBeCloseTo(DIRECT_CONFIG.text.minSize / size, 9);
    const el = elementLimits(D); const short = Math.min(D.width, D.height);
    expect([el.minW, el.maxW, el.minH, el.maxH]).toEqual([0.05 * short, 0.6 * short, 0.05 * short, 0.6 * short]);
    const sq: Box = { x: 0.3, y: 0.3, w: 0.3, h: 0.3 * (D.width / D.height) };
    const huge = resizeCorner({ box: sq, d: D, corner: 'se', pointer: { x: 5000, y: 5000 }, keepRatio: true, limits: el });
    expect(boxPx(huge.box, D).w).toBeCloseTo(0.6 * short, 6); expect(huge.limited).toBe('max');
  });

  it('a side handle changes the width only and keeps the other side fixed (also rotated); the minimum width holds', () => {
    for (const rot of [0, 40]) {
      const r = resizeSide({ box: BOX, d: D, rotationDeg: rot, side: 'e', pointer: { x: world(BOX, rot, 'ne').x + 30 * Math.cos((rot * Math.PI) / 180), y: world(BOX, rot, 'ne').y + 30 * Math.sin((rot * Math.PI) / 180) }, minW: 40, maxW: 900 });
      close(handlePoints(r.box, D, rot).w, handlePoints(BOX, D, rot).w, 5);
      expect(boxPx(r.box, D).w).toBeCloseTo(boxPx(BOX, D).w + 30, 5); expect(boxPx(r.box, D).h).toBeCloseTo(boxPx(BOX, D).h, 9);
    }
    const tiny = resizeSide({ box: BOX, d: D, side: 'w', pointer: { x: 99999, y: 0 }, minW: 40, maxW: 900 });
    expect(boxPx(tiny.box, D).w).toBe(40); expect(tiny.limited).toBe('min');
  });

  it('scaleFromCorner scales about the fixed opposite corner', () => {
    const r = scaleFromCorner(BOX, D, 20, 'nw', 1.5);
    close(world(r, 20, 'se'), world(BOX, 20, 'se'), 6); expect(boxPx(r, D).w).toBeCloseTo(boxPx(BOX, D).w * 1.5, 6);
  });
});

describe('text corner resize stays on screen and valid (review fix)', () => {
  const base = (): ProjectSnapshot => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'T', creator: 'C', partCount: 1 }).snapshot;
  const withBox = (s: ProjectSnapshot, box: Box): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((tr, i) => (i === 0 ? { ...tr, clips: tr.clips.map((c, j) => (j === 0 ? { ...c, box } : c)) } : tr)) });
  it('dragging a flat wide caption corner ~100px down no longer jumps to the largest size: the box stays within the screen and validateSnapshot accepts it', () => {
    const box: Box = { x: 0.1, y: 0.6, w: 0.8, h: 0.02 }; const size = 36;
    const lim = textLimits(box, D, size, DIRECT_CONFIG.text.minSize, DIRECT_CONFIG.text.maxSize);
    const se = world(box, 0, 'se');
    const r = resizeCorner({ box, d: D, corner: 'se', pointer: { x: se.x, y: se.y + 100 }, keepRatio: true, limits: lim });
    expect(r.box.w).toBeLessThanOrEqual(1 + 1e-9); expect(r.box.h).toBeLessThanOrEqual(1 + 1e-9);
    expect(r.scale).toBeLessThan(DIRECT_CONFIG.text.maxSize / size); // 납작한 상자의 세로 이동이 크기를 몇 배로 키우지 않는다
    const v = validateSnapshot(withBox(base(), r.box)); expect(v.ok, JSON.stringify(v.ok ? '' : v.issues)).toBe(true);
    // 대각선에 비춘 크기: 가로로 +50px 끌면 그만큼(+50/270)
    const wide = resizeCorner({ box: { x: 0.1, y: 0.6, w: 0.5, h: 0.05 }, d: D, corner: 'se', pointer: { x: world({ x: 0.1, y: 0.6, w: 0.5, h: 0.05 }, 0, 'se').x + 40, y: world({ x: 0.1, y: 0.6, w: 0.5, h: 0.05 }, 0, 'se').y }, keepRatio: true, limits: free0() });
    expect(wide.scale).toBeGreaterThan(1); expect(wide.scale).toBeLessThan(1.2);
  });
  it('the keyboard size cap keeps the box within the screen width', () => {
    const box: Box = { x: 0.1, y: 0.6, w: 0.8, h: 0.05 };
    const cap = textSizeCap(box, D, 36, DIRECT_CONFIG.text.maxSize);
    expect(cap).toBe(Math.floor((36 * D.width) / boxPx(box, D).w)); expect(cap).toBeLessThan(DIRECT_CONFIG.text.maxSize);
    expect(boxPx(box, D).w * (cap / 36)).toBeLessThanOrEqual(D.width + 1e-6);
  });
  it('the turn handle flips below the box when it would be cut off at the top', () => {
    expect(rotateSideFor({ x: 0.3, y: 0.5, w: 0.3, h: 0.05 }, D)).toBe('top');
    expect(rotateSideFor({ x: 0.3, y: 0.01, w: 0.3, h: 0.05 }, D)).toBe('bottom');
    expect(handlePoints({ x: 0.3, y: 0.01, w: 0.3, h: 0.05 }, D, 0, 28, 'bottom').rotate.y).toBeGreaterThan(boxPx({ x: 0.3, y: 0.01, w: 0.3, h: 0.05 }, D).cy);
  });
});
const free0 = () => ({ minW: 1, maxW: 5000, minH: 1, maxH: 5000 });

describe('shadow of a turned text (canvas follows the CSS text-shadow)', () => {
  it('the offset turns with the text and grows with the scale: 180° puts the shadow above, as the preview does', () => {
    const o0 = shadowOffset(0, 10, 0); expect(o0.x).toBeCloseTo(0, 9); expect(o0.y).toBeCloseTo(10, 9);
    const o180 = shadowOffset(0, 10, 180); expect(o180.x).toBeCloseTo(0, 9); expect(o180.y).toBeCloseTo(-10, 9);
    const o90 = shadowOffset(0, 10, 90); expect(o90.x).toBeCloseTo(-10, 9); expect(o90.y).toBeCloseTo(0, 9);
    const big = shadowOffset(3, 4, 30, 2); expect(Math.hypot(big.x, big.y)).toBeCloseTo(10, 9);
  });
});

describe('turn and snap', () => {
  it('angle from the pointer: 0° is up, clockwise; snaps every 15° (Alt = free) and 0 sticks', () => {
    const c = { x: 100, y: 100 };
    expect([{ x: 100, y: 0 }, { x: 200, y: 100 }, { x: 100, y: 200 }, { x: 0, y: 100 }].map((p) => Math.round(angleFromPointer(c, p)))).toEqual([0, 90, 180, -90]);
    expect(snapAngle(-14.2)).toEqual({ deg: -15, snapped: true }); expect(snapAngle(7.4)).toEqual({ deg: 0, snapped: true });
    expect(snapAngle(-14.2, 15, true)).toEqual({ deg: -14.2, snapped: false });
    expect(snapAngle(187)).toEqual({ deg: 180, snapped: true });
    expect(snapAngle(180).deg).toBe(180);
  });
  it('keyboard steps: 1°, Shift 15°, wrapping through ±180', () => {
    expect(stepRotation(0, 1, false)).toBe(1); expect(stepRotation(0, -1, true)).toBe(-15); expect(stepRotation(175, 1, true)).toBe(-165); expect(stepRotation(-179, -1, false)).toBe(180);
  });

  it('moving a box snaps its centre or safe-zone edge within the tolerance, not outside it, and not when switched off', () => {
    const safe: Box = { x: 0.05, y: 0.1, w: 0.9, h: 0.5 };
    const near: Box = { x: 0.35 + 5 / D.width, y: 0.3, w: 0.3, h: 0.05 }; // 가운데에서 5px
    const r = snapMove(near, D, safe); expect(r.box.x + r.box.w / 2).toBeCloseTo(0.5, 9); expect(r.guides).toContainEqual({ axis: 'x', at: 0.5, label: 'Centre' });
    const far: Box = { x: 0.35 + 30 / D.width, y: 0.3, w: 0.3, h: 0.05 }; expect(snapMove(far, D, safe).box.x).toBe(far.x);
    expect(snapMove(near, D, safe, { enabled: false })).toEqual({ box: near, guides: [] });
    const edge: Box = { x: safe.x + 3 / D.width, y: 0.3, w: 0.3, h: 0.05 };
    const e = snapMove(edge, D, safe); expect(e.box.x).toBeCloseTo(safe.x, 9); expect(e.guides[0]!.label).toBe('Safe zone');
    const bottom: Box = { x: 0.1, y: safe.y + safe.h - 0.05 - 2 / D.height, w: 0.3, h: 0.05 };
    expect(snapMove(bottom, D, safe).guides.some((g) => g.axis === 'y' && g.label === 'Safe zone')).toBe(true);
  });
});

describe('the selection frame hugs the drawn text (a wide box with short left-aligned text must not stick out of the preview)', () => {
  // 화면 폭의 93% 상자, 글자는 왼쪽에 140px 넓이 한 줄
  const WIDE: Box = { x: 0.035, y: 0.2, w: 0.93, h: 0.05 };
  const EXT: TextExtent = { x: 0, y: 0, w: 140, h: boxPx(WIDE, D).h };
  it('layoutExtent is the span of the drawn lines (or the background box), null for an empty text', () => {
    const m = (t: string) => t.length * 10;
    const lay = layoutText('Icarus', { w: 500, h: 60 }, { align: 'left' }, 40, m);
    expect(layoutExtent(lay, 40)).toEqual({ x: 0, y: 0, w: 60, h: 40 * LINE_HEIGHT });
    const centre = layoutText('Icarus', { w: 500, h: 60 }, { align: 'center' }, 40, m);
    expect(layoutExtent(centre, 40)!.x).toBeCloseTo((500 - 60) / 2, 9);
    expect(layoutExtent(layoutText('', { w: 500, h: 60 }, { align: 'left' }, 40, m), 40)).toBeNull();
    const bg = layoutText('Icarus', { w: 500, h: 60 }, { align: 'left', background: { color: '#000000', opacity: 0.5, corners: 'round' } }, 40, m);
    expect(layoutExtent(bg, 40)).toEqual({ x: bg.bg!.x, y: bg.bg!.y, w: bg.bg!.w, h: bg.bg!.h });
  });
  it('hugBox is the text span, and a box without an extent stays as it is', () => {
    const h = hugBox(WIDE, D, 0, EXT); const p = boxPx(h, D);
    expect(h.x).toBeCloseTo(WIDE.x, 9); expect(h.y).toBeCloseTo(WIDE.y, 9); expect(p.w).toBeCloseTo(140, 9); expect(p.h).toBeCloseTo(boxPx(WIDE, D).h, 9);
    expect(hugBox(WIDE, D, 33, null)).toBe(WIDE);
  });
  it('a rotated text frame sits where the turned text is: the text centre turns about the BOX centre, as the exported picture does', () => {
    const { cx, cy, w } = boxPx(WIDE, D); const rot = 40;
    const h = boxPx(hugBox(WIDE, D, rot, EXT), D);
    close({ x: h.cx, y: h.cy }, rotatePoint({ x: cx - w / 2 + 70, y: cy }, { x: cx, y: cy }, rot));
  });
  it('insideShift pulls a frame back into the preview from any side, also rotated; a frame already inside does not move', () => {
    expect(insideShift({ x: 0.1, y: 0.1, w: 0.2, h: 0.05 }, D)).toEqual({ x: 0, y: 0 });
    const right = insideShift({ x: 0.9, y: 0.1, w: 0.2, h: 0.05 }, D); expect(right.x).toBeCloseTo(-0.1 * D.width, 9); expect(right.y).toBe(0);
    const left = insideShift({ x: -0.1, y: -0.02, w: 0.2, h: 0.05 }, D); expect(left.x).toBeCloseTo(0.1 * D.width, 9); expect(left.y).toBeCloseTo(0.02 * D.height, 9);
    const b: Box = { x: 0.8, y: 0.9, w: 0.3, h: 0.05 };
    for (const rot of [0, 35, 90, -120]) {
      const s = insideShift(b, D, rot); const moved = { ...b, x: b.x + s.x / D.width, y: b.y + s.y / D.height };
      const p = handlePoints(moved, D, rot); for (const c of [p.nw, p.ne, p.se, p.sw]) { expect(c.x).toBeGreaterThanOrEqual(-1e-9); expect(c.x).toBeLessThanOrEqual(D.width + 1e-9); expect(c.y).toBeGreaterThanOrEqual(-1e-9); expect(c.y).toBeLessThanOrEqual(D.height + 1e-9); }
    }
  });
  it('moving the text far right keeps the frame (and so the hit box) inside the preview, though the wide box would stick out', () => {
    const raw = { ...WIDE, x: 0.9 }; // 글자를 오른쪽 끝까지 끈 결과 (상자는 화면 밖으로 0.83 넘친다)
    expect(raw.x + raw.w).toBeGreaterThan(1.5);
    const sh = insideShift(hugBox(raw, D, 0, EXT), D, 0); const b = { ...raw, x: raw.x + sh.x / D.width };
    const f = boxPx(hugBox(b, D, 0, EXT), D); expect(f.cx + f.w / 2).toBeCloseTo(D.width, 9);
    expect(hitBox({ x: D.width - 5, y: f.cy }, hugBox(b, D, 0, EXT), D, 0)).toBe(true);
    expect(hitBox({ x: D.width - 200, y: f.cy }, hugBox(b, D, 0, EXT), D, 0)).toBe(false); // 글자 왼쪽의 빈 상자 자리는 누르는 자리가 아니다
  });
  it('scaleBoxAbout keeps the anchor fixed and scales the box (and its centre distance) by k; the frame corner stays put', () => {
    const frame = hugBox(WIDE, D, 0, EXT); const anchor = handlePoints(frame, D, 0).se;
    const b = scaleBoxAbout(WIDE, D, anchor, 1.5);
    expect(boxPx(b, D).w).toBeCloseTo(boxPx(WIDE, D).w * 1.5, 9);
    const ext2: TextExtent = { x: 0, y: 0, w: EXT.w * 1.5, h: EXT.h * 1.5 }; // 글자도 1.5배
    close(handlePoints(hugBox(b, D, 0, ext2), D, 0).se, anchor, 6);
  });
  it('textLimits with a frame caps the scale by the text size range and by the BOX staying on screen, not by the narrow frame', () => {
    const frame = hugBox(WIDE, D, 0, EXT); const size = 48;
    const lim = textLimits(WIDE, D, size, DIRECT_CONFIG.text.minSize, DIRECT_CONFIG.text.maxSize, frame);
    const f = boxPx(frame, D); const b = boxPx(WIDE, D);
    const hi = DIRECT_CONFIG.text.maxSize / size;
    expect(lim.maxW).toBeCloseTo(f.w * Math.min(hi, D.width / b.w), 9); expect(lim.maxH).toBeCloseTo(f.h * Math.min(hi, D.height / b.h), 9); expect(lim.minW).toBeCloseTo(f.w * (DIRECT_CONFIG.text.minSize / size), 9);
    expect(textLimits(WIDE, D, size, 16, 200)).toEqual(textLimits(WIDE, D, size, 16, 200, WIDE)); // frame을 안 주면 상자 자신
    const se = handlePoints(frame, D, 0).se;
    const big = resizeCorner({ box: frame, d: D, corner: 'se', pointer: { x: se.x + 5000, y: se.y + 5000 }, keepRatio: true, limits: lim });
    expect(big.limited).toBe('max'); expect(boxPx(WIDE, D).w * big.scale).toBeLessThanOrEqual(D.width + 1e-6);
  });
});
