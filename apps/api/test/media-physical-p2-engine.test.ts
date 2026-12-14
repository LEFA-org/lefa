// 실물 창작자 P2a (엔진): 초점(focus) · 사진 전체에서 시작(fromFit) · 움직임 길이(moveFrames) · 영상 배속(rate). 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { mediaRect, coverRect, containRect } from '../src/lib/media-export/render-plan';
import { maxMediaZoom, photoDecodeSize } from '../src/lib/media-export/photo-decode';
import { P2_CONFIG } from '../src/lib/media-physical-p2-config';
import {
  buildProjectFromTemplate, clipPlayFrames, clipRateOf, evaluate, mediaSourceFrame, setMediaClip, validateSnapshot, videoAudioPlan,
  type MediaClip, type MediaMotion, type ProjectSnapshot, type Scene,
} from '../src/lib/media-scene';

const FPS = 30;
/** 사진 한 장 장면 하나 (90프레임) + 영상 한 개 자산 */
function base(scene: Partial<Scene> = {}): ProjectSnapshot {
  const s = buildProjectFromTemplate('before-after', { aspect: '9:16', fps: FPS, hasModel: false, photos: ['p1', 'p2'], title: 'T', creator: 'C' }).snapshot;
  const sc = { ...s.scenes[0]!, startFrame: 0, durationFrames: 90, ...scene };
  return { ...s, durationFrames: 90, scenes: [sc], tracks: [], assets: [{ id: 'p1', kind: 'image' }, { id: 'v1', kind: 'video' }] };
}
const mediaAt = (s: ProjectSnapshot, f: number, ctx = {}) => evaluate(s, f, ctx)!.media!;

describe('mediaRect — 그리는 자리 (미리보기 = 내보내기)', () => {
  const dst = { x: 0, y: 0, w: 900, h: 1600 }; const wide = { width: 3000, height: 1000 };
  it('초점도 fromFit도 없으면 예전 coverRect · containRect 그대로', () => {
    expect(mediaRect(wide, dst, { fit: 'fill', zoom: 1.08 })).toEqual(coverRect(wide, dst, 1.08));
    expect(mediaRect(wide, dst, { fit: 'fit', zoom: 1 })).toEqual(containRect(wide, dst, 1));
  });
  it('초점이 가운데이고 fill이면 coverRect와 같다', () => {
    const r = mediaRect(wide, dst, { fit: 'fill', zoom: 2, focus: { x: 0.5, y: 0.5 } }); const c = coverRect(wide, dst, 2);
    expect(r.x).toBeCloseTo(c.x); expect(r.y).toBeCloseTo(c.y); expect(r.w).toBeCloseTo(c.w);
  });
  it('초점이 가장자리면 보이는 범위를 사진 안으로 밀어 넣는다 (사진 밖이 보이지 않는다)', () => {
    for (const focus of [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0.02, y: 0.98 }]) {
      const r = mediaRect(wide, dst, { fit: 'fill', zoom: 2, focus });
      expect(r.x).toBeLessThanOrEqual(dst.x + 1e-6); expect(r.x + r.w).toBeGreaterThanOrEqual(dst.x + dst.w - 1e-6);
      expect(r.y).toBeLessThanOrEqual(dst.y + 1e-6); expect(r.y + r.h).toBeGreaterThanOrEqual(dst.y + dst.h - 1e-6);
    }
  });
  it('초점이 안쪽이면 그 점이 상자 가운데에 온다', () => {
    const r = mediaRect(wide, dst, { fit: 'fill', zoom: 2, focus: { x: 0.5, y: 0.5 } });
    const at = (f: { x: number; y: number }) => ({ x: r.x + f.x * r.w, y: r.y + f.y * r.h });
    expect(at({ x: 0.5, y: 0.5 }).x).toBeCloseTo(450); expect(at({ x: 0.5, y: 0.5 }).y).toBeCloseTo(800);
    const q = mediaRect(wide, dst, { fit: 'fill', zoom: 2, focus: { x: 0.6, y: 0.5 } });
    expect(q.x + 0.6 * q.w).toBeCloseTo(450);
  });
  it('fromFit 0 = 사진 전체가 보이는 크기 (가운데), 1 = fill의 zoom배', () => {
    const photo = { width: 4000, height: 5000 }; const frame = { x: 0, y: 0, w: 1600, h: 900 };
    const whole = mediaRect(photo, frame, { fit: 'fill', zoom: 2, fromFit: 0, focus: { x: 0.5, y: 0.5 } });
    expect(whole).toEqual(containRect(photo, frame, 1));
    const end = mediaRect(photo, frame, { fit: 'fill', zoom: 2, fromFit: 1, focus: { x: 0.5, y: 0.5 } });
    expect(end.w).toBeCloseTo(coverRect(photo, frame, 2).w);
    const mid = mediaRect(photo, frame, { fit: 'fill', zoom: 2, fromFit: 0.5, focus: { x: 0.5, y: 0.5 } });
    expect(mid.w).toBeGreaterThan(whole.w); expect(mid.w).toBeLessThan(end.w);
  });
  it('사진이 상자보다 작은 쪽은 가운데에 남긴다 (4:5 사진 · 3:1 사진의 전체 장면)', () => {
    for (const photo of [{ width: 800, height: 1000 }, { width: 3000, height: 1000 }]) {
      const frame = { x: 0, y: 0, w: 1600, h: 900 };
      const r = mediaRect(photo, frame, { fit: 'fill', zoom: 2, fromFit: 0, focus: { x: 0.9, y: 0.1 } });
      expect(r.w <= frame.w ? r.x + r.w / 2 : frame.w / 2).toBeCloseTo(r.w <= frame.w ? frame.w / 2 : frame.w / 2);
      if (r.w < frame.w) expect(r.x).toBeCloseTo((frame.w - r.w) / 2);
      if (r.h < frame.h) expect(r.y).toBeCloseTo((frame.h - r.h) / 2);
    }
  });
  it('크기를 모르는 사진은 상자 그대로 (0으로 나누지 않는다)', () => {
    expect(mediaRect({ width: 0, height: 0 }, dst, { fit: 'fill', zoom: 2, focus: { x: 0.3, y: 0.3 } })).toEqual(dst);
  });
});

describe('evaluate — 초점 · fromFit · 움직임 길이', () => {
  const motion: MediaMotion = { zoomFrom: 1, zoomTo: 2, easing: 'linear', focus: { from: { x: 0.5, y: 0.5 }, to: { x: 0.2, y: 0.8 } }, fromFit: true, moveFrames: 30 };
  const s = base({ mediaMotion: motion, assetRefs: ['p1'] });
  it('처음 moveFrames 동안 움직이고 그 뒤는 끝 모습으로 머문다', () => {
    const a = mediaAt(s, 0), b = mediaAt(s, 15), c = mediaAt(s, 30), d = mediaAt(s, 59);
    expect(a.focus).toEqual({ x: 0.5, y: 0.5 }); expect(a.fromFit).toBe(0);
    expect(b.focus!.x).toBeCloseTo(0.35); expect(b.fromFit).toBeCloseTo(0.5);
    expect(c.focus).toEqual({ x: 0.2, y: 0.8 }); expect(c.fromFit).toBe(1);
    expect(d).toEqual(c); // 머무는 동안 같은 모습
  });
  it('fromFit이면 zoom은 끝 배율(fill에 대한)이다', () => { expect(mediaAt(s, 5).zoom).toBe(2); });
  it('초점 · fromFit · moveFrames가 없으면 예전과 같은 상태 (키가 늘지 않는다)', () => {
    const old = base({ mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'linear' }, assetRefs: ['p1'] });
    expect(Object.keys(mediaAt(old, 10)).sort()).toEqual(['assetId', 'fit', 'video', 'zoom']);
    expect(mediaAt(old, 89).zoom).toBeCloseTo(1.08);
  });
  it('같은 프레임은 같은 값 (스크럽해도 같다)', () => { expect(mediaAt(s, 17)).toEqual(mediaAt(s, 17)); });
});

describe('영상 배속 (rate)', () => {
  const clip = (o: Partial<MediaClip> = {}): MediaClip => ({ fit: 'fill', inFrame: 0, outFrame: null, end: 'hold', muted: false, ...o });
  it('rate가 없거나 1이면 예전과 같은 원본 프레임', () => {
    for (let f = 0; f < 90; f += 7) expect(mediaSourceFrame(clip({ rate: 1 }), f, 90)).toBe(mediaSourceFrame(clip(), f, 90));
    expect(mediaSourceFrame(clip(), 40, 90)).toBe(40);
  });
  it('장면 프레임에 배속을 곱한다 (자르기 시작 더하기)', () => {
    expect(mediaSourceFrame(clip({ rate: 4, inFrame: 10 }), 5, 300)).toBe(30);
    expect(mediaSourceFrame(clip({ rate: 0.5 }), 9, 300)).toBe(4); // 느리게: 같은 프레임이 두 번
    expect(mediaSourceFrame(clip({ rate: 0.5 }), 8, 300)).toBe(4);
  });
  it('끝을 넘으면 hold는 마지막 프레임 · loop는 처음부터', () => {
    expect(mediaSourceFrame(clip({ rate: 8 }), 100, 90)).toBe(89);
    expect(mediaSourceFrame(clip({ rate: 8, end: 'loop' }), 12, 90)).toBe((12 * 8) % 90);
  });
  it('32배 · 0.25배 가장자리 값도 정수 프레임이고 범위 안', () => {
    for (const rate of [0.25, 32]) for (const f of [0, 1, 29, 599]) { const r = mediaSourceFrame(clip({ rate }), f, 900); expect(Number.isInteger(r)).toBe(true); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(899); }
  });
  it('clipRateOf는 이상한 값을 범위 안으로 (0 · 음수 · NaN으로 나누지 않는다)', () => {
    expect(clipRateOf({})).toBe(1); expect(clipRateOf({ rate: 0 })).toBe(P2_CONFIG.speed.fine.min); expect(clipRateOf({ rate: -3 })).toBe(P2_CONFIG.speed.fine.min);
    expect(clipRateOf({ rate: 1e9 })).toBe(P2_CONFIG.speed.fine.max); expect(clipRateOf({ rate: Number.NaN })).toBe(1);
  });
  it('장면이 재생되는 길이 = 자른 길이 ÷ 배속', () => {
    expect(clipPlayFrames(clip({ inFrame: 30, outFrame: 330 }), 900)).toBe(300);
    expect(clipPlayFrames(clip({ rate: 4, inFrame: 30, outFrame: 330 }), 900)).toBe(75);
    expect(clipPlayFrames(clip({ rate: 0.5, outFrame: 300 }), 900)).toBe(600);
    expect(clipPlayFrames(clip({ rate: 32, outFrame: 10 }), null)).toBe(1); // 최소 1프레임
    expect(clipPlayFrames(clip(), null)).toBeNull();
  });
  it('evaluate: 원본 시각이 배속으로 가고, 배속이 1이 아니면 소리는 꺼진다 (저장된 muted는 그대로)', () => {
    const mk = (mc: MediaClip) => base({ assetRefs: ['v1'], mediaClip: mc, mediaMotion: null });
    const at1 = mediaAt(mk(clip({ muted: false })), 30, { mediaFrames: { v1: 900 } }).video!;
    expect(at1).toEqual({ sourceFrame: 30, seconds: 1, muted: false });
    const at4 = mediaAt(mk(clip({ muted: false, rate: 4 })), 30, { mediaFrames: { v1: 900 } }).video!;
    expect(at4).toMatchObject({ sourceFrame: 120, seconds: 4, muted: true, rate: 4 });
    const s = mk(clip({ muted: false, rate: 4 })); expect(s.scenes[0]!.mediaClip!.muted).toBe(false);
  });
  it('소리 계획은 배속이 1이 아닌 장면을 뺀다 (내보내기 믹스 · 미리보기 같은 규칙)', () => {
    const plan = (mc: MediaClip) => videoAudioPlan(base({ assetRefs: ['v1'], mediaClip: mc, mediaMotion: null }), () => 10);
    expect(plan(clip({ muted: false }))).toHaveLength(1);
    expect(plan(clip({ muted: false, rate: 2 }))).toHaveLength(0);
    expect(plan(clip({ muted: false, rate: 0.5 }))).toHaveLength(0);
    expect(plan(clip({ muted: false, rate: 1 }))).toHaveLength(1);
  });
  it('setMediaClip: 1배는 필드를 쓰지 않고, 범위 밖은 거절한다', () => {
    const s = base({ assetRefs: ['v1'], mediaClip: clip(), mediaMotion: null }); const id = s.scenes[0]!.id;
    const r2 = setMediaClip(s, id, { rate: 2 }); expect(r2.ok && r2.snapshot.scenes[0]!.mediaClip!.rate).toBe(2);
    const back = setMediaClip((r2 as { snapshot: ProjectSnapshot }).snapshot, id, { rate: 1 }); expect(back.ok && 'rate' in back.snapshot.scenes[0]!.mediaClip!).toBe(false);
    for (const rate of [0, 0.2, 33, Number.NaN]) expect(setMediaClip(s, id, { rate }).ok).toBe(false);
  });
});

describe('검증 — 옛 스냅샷은 그대로 맞고, 새 필드는 범위를 지킨다', () => {
  const ok = (s: ProjectSnapshot) => validateSnapshot(s);
  it('옛 모양은 맞다', () => { expect(ok(base({ mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' }, assetRefs: ['p1'] })).ok).toBe(true); });
  it('새 필드가 든 모양도 맞다', () => {
    const s = base({ assetRefs: ['p1'], mediaMotion: { zoomFrom: 1, zoomTo: 3, easing: 'ease-in-out', focus: { from: { x: 0.5, y: 0.5 }, to: { x: 0, y: 1 } }, fromFit: true, moveFrames: 30 }, mediaClip: { fit: 'fill', inFrame: 0, outFrame: null, end: 'hold', muted: true, rate: 0.25 } });
    expect(ok(s).ok).toBe(true);
  });
  it('범위 밖 · 모양 틀림은 거절한다', () => {
    const bad = (motion: Record<string, unknown>) => ok(base({ assetRefs: ['p1'], mediaMotion: { zoomFrom: 1, zoomTo: 2, easing: 'linear', ...motion } as MediaMotion })).ok;
    expect(bad({ focus: { from: { x: 1.2, y: 0.5 }, to: { x: 0.5, y: 0.5 } } })).toBe(false);
    expect(bad({ focus: { from: { x: 0.5, y: -0.1 }, to: { x: 0.5, y: 0.5 } } })).toBe(false);
    expect(bad({ focus: { from: { x: 0.5 }, to: { x: 0.5, y: 0.5 } } })).toBe(false);
    expect(bad({ fromFit: 'yes' })).toBe(false); expect(bad({ moveFrames: 0 })).toBe(false); expect(bad({ moveFrames: 1.5 })).toBe(false);
    const rate = (r: unknown) => ok(base({ assetRefs: ['v1'], mediaClip: { fit: 'fill', inFrame: 0, outFrame: null, end: 'hold', muted: true, rate: r } as MediaClip })).ok;
    expect(rate(0)).toBe(false); expect(rate(0.2)).toBe(false); expect(rate(33)).toBe(false); expect(rate('2')).toBe(false); expect(rate(0.25)).toBe(true); expect(rate(32)).toBe(true);
  });
  it('설정의 확대 단계는 스키마의 zoom 범위(0.5~3) 안이다', () => {
    expect(P2_CONFIG.focus.zoomClose).toBeLessThanOrEqual(3); expect(P2_CONFIG.focus.zoomCloser).toBeLessThanOrEqual(3);
  });
});

describe('P0 큰 사진 풀기와의 관계 — fit 사진을 Closer로 확대해도 예전보다 흐려지지 않는다', () => {
  const photo = { width: 4000, height: 3000 }; const out = { width: 1080, height: 1920 };
  it('fromFit 장면의 zoomTo가 풀 크기에 들어간다 (zoomFrom은 안 쓴다)', () => {
    const z = maxMediaZoom([{ mediaMotion: { zoomFrom: 99, zoomTo: P2_CONFIG.focus.zoomCloser, fromFit: true } }]);
    expect(z).toBe(P2_CONFIG.focus.zoomCloser);
  });
  it('Closer(3배)에서 풀 가로가 확대 없는 것보다 크거나 원본 크기다', () => {
    const flat = photoDecodeSize(photo, out, 1); const closer = photoDecodeSize(photo, out, P2_CONFIG.focus.zoomCloser);
    const w = (x: { width: number } | null) => x?.width ?? photo.width;
    expect(w(closer)).toBeGreaterThanOrEqual(w(flat));
    // 그려지는 가로 = 풀 가로 × (그릴 배율). 풀린 그림으로 그릴 때 늘려 그리지 않는다 (원본 화소 이상으로 키우지 않음)
    const drawW = Math.max(out.width / photo.width, out.height / photo.height) * P2_CONFIG.focus.zoomCloser * photo.width;
    expect(w(closer)).toBeGreaterThanOrEqual(Math.min(photo.width, drawW) - 1);
  });
});
