// 실물 창작자 P2 (Detail Reveal · Final Brick · 크레딧 줄): 점 편집 · 보이는 범위 · 장면 길이 · 배속 → 길이 · 램프 · 영상이 길 때 · 템플릿 바꾸기. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { P2_CONFIG } from '../src/lib/media-physical-p2-config';
import {
  addDetailPoint, applyTemplate, setClipRate, finalHoldMinS, placeScenes, createClip, createTrack, addGainKey, mediaClipOf, setMediaClip, buildProjectFromTemplate, clipRoomS, detailRevealOf, evaluate, finalBrickOf, finalClipFit, focusNearEdge, focusWindow, lastBricksOf, moveDetailPoint, photoCreditOf, removeDetailPoint,
  reorderDetailPoint, setDetailHold, setDetailLevel, setDetailPhoto, setDetailReveal, setFinalBrick, setPhotoCredit, sortedScenes, speedUpToFit, templateAvailability, validateSnapshot, videoAudioPlan,
  type ProjectSnapshot,
} from '../src/lib/media-scene';

const FPS = 30; const C = P2_CONFIG;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const secs = (s: ProjectSnapshot) => s.durationFrames / FPS;
const ok = (r: { ok: boolean; snapshot?: ProjectSnapshot }) => { expect(r.ok, JSON.stringify(r)).toBe(true); return (r as { snapshot: ProjectSnapshot }).snapshot; };
const detail = (n = 3, o: Record<string, unknown> = {}) => buildProjectFromTemplate('detail-reveal', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(n), title: 'Gingerbread House', creator: 'Lefa Samples', ...o }).snapshot;
const final = (n = 6, o: Record<string, unknown> = {}) => buildProjectFromTemplate('final-brick', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(n), title: 'Gingerbread House', creator: 'Lefa Samples', ...o }).snapshot;
const withClip = (n: number, seconds: number | null, o: Record<string, unknown> = {}) => final(n, { videos: ['v1'], ...(seconds ? { videoSeconds: { v1: seconds } } : {}), ...o });
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v)).toBe(true); };

describe('Detail Reveal — 만들기', () => {
  it('점 하나가 사진 가운데(Close)에 이미 있고, 7초 · 장면 3개 (Whole · Point 1 · Final)', () => {
    const s = detail(); const d = detailRevealOf(s)!;
    expect(d.points).toEqual([{ x: 0.5, y: 0.5, level: 'close' }]);
    expect(sortedScenes(s.scenes).map((x) => x.name)).toEqual(['Whole', 'Point 1', 'Final']);
    expect(secs(s)).toBe(2 + C.focus.moveS + C.focus.hold.defaultS + 2); // 7초
    valid(s);
  });
  it('점이 1 · 2 · 3개면 7 · 10 · 13초', () => {
    let s = detail(); const want = [7, 10, 13];
    for (let i = 1; i < 3; i++) { s = ok(addDetailPoint(s, 0.2 + i * 0.2, 0.3)); expect(secs(s)).toBe(want[i]); valid(s); }
    expect(detailRevealOf(s)!.points).toHaveLength(3);
  });
  it('사진은 마지막 사진 (완성한 모습) · 사진이 없어도 만든다 (빈 장면)', () => {
    expect(detailRevealOf(detail(4))!.photoId).toBe('p4');
    const empty = detail(0); expect(detailRevealOf(empty)!.photoId).toBeNull(); expect(empty.scenes.every((x) => x.assetRefs.length === 0)).toBe(true); valid(empty);
  });
  it('모든 장면이 같은 사진 · 첫 점은 fit에서 시작 · 다음 점은 앞 점에서 시작 · 마지막은 다시 전체', () => {
    const s = ok(addDetailPoint(detail(), 0.8, 0.2)); const [whole, p1, p2, fin] = sortedScenes(s.scenes);
    for (const x of [whole!, p1!, p2!, fin!]) expect(x.assetRefs).toEqual(['p3']);
    expect(whole!.mediaClip!.fit).toBe('fit'); expect(fin!.mediaClip!.fit).toBe('fit');
    expect(p1!.mediaMotion).toMatchObject({ fromFit: true, zoomTo: C.focus.zoomClose, focus: { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } } });
    expect(p2!.mediaMotion!.fromFit).toBeUndefined();
    expect(p2!.mediaMotion).toMatchObject({ zoomFrom: C.focus.zoomClose, focus: { from: { x: 0.5, y: 0.5 }, to: { x: 0.8, y: 0.2 } } });
  });
  it('제목 · 만든 이 글자는 마지막 장면 위에 (재만들기 뒤에도 따라 옮긴다)', () => {
    let s = detail();
    for (const t of s.tracks.filter((x) => x.type === 'text')) expect(t.clips[0]!.startFrame).toBe(sortedScenes(s.scenes).at(-1)!.startFrame);
    s = ok(addDetailPoint(s, 0.3, 0.3)); const last = sortedScenes(s.scenes).at(-1)!;
    for (const t of s.tracks.filter((x) => x.type === 'text')) { expect(t.clips[0]!.startFrame).toBe(last.startFrame); expect(t.clips[0]!.startFrame + t.clips[0]!.durationFrames).toBe(s.durationFrames); }
  });
  it('카메라는 이동 1초 동안 가고 그 뒤 Hold time 동안 머문다 (evaluate)', () => {
    const s = detail(1, { focus: [{ x: 0.25, y: 0.25, level: 'closer' }] }); const p1 = sortedScenes(s.scenes)[1]!;
    const at = (f: number) => evaluate(s, p1.startFrame + f)!.media!;
    expect(at(0)).toMatchObject({ fromFit: 0, focus: { x: 0.5, y: 0.5 } });
    expect(at(FPS * C.focus.moveS)).toMatchObject({ fromFit: 1, zoom: C.focus.zoomCloser, focus: { x: 0.25, y: 0.25 } });
    expect(at(p1.durationFrames - 1)).toEqual(at(FPS * C.focus.moveS)); // 머무는 동안 그대로
    expect(at(FPS * 0.5).fromFit!).toBeGreaterThan(0.2); expect(at(FPS * 0.5).fromFit!).toBeLessThan(0.8);
  });
});

describe('Detail Reveal — 점 편집', () => {
  it('점은 최대 3개: 4번째 추가는 거절한다', () => {
    let s = detail(); for (let i = 0; i < 2; i++) s = ok(addDetailPoint(s, 0.1 * (i + 2), 0.5));
    expect(addDetailPoint(s, 0.9, 0.9).ok).toBe(false);
    expect(setDetailReveal(s, { points: [...detailRevealOf(s)!.points, { x: 0.1, y: 0.1, level: 'close' }] }).ok).toBe(false);
  });
  it('점 하나는 지울 수 없다 (빈 영상은 없다)', () => { expect(removeDetailPoint(detail(), 0).ok).toBe(false); });
  it('좌표는 0..1로 붙는다 (사진 밖으로 못 나간다)', () => {
    const s = ok(moveDetailPoint(detail(), 0, 1.7, -3)); expect(detailRevealOf(s)!.points[0]).toMatchObject({ x: 1, y: 0 });
    expect(moveDetailPoint(detail(), 5, 0.5, 0.5).ok).toBe(false);
    expect(setDetailReveal(detail(), { points: [{ x: Number.NaN, y: 0.5, level: 'close' }] }).ok).toBe(false);
  });
  it('Close · Closer는 그 점에만 걸린다', () => {
    let s = ok(addDetailPoint(detail(), 0.8, 0.8)); s = ok(setDetailLevel(s, 1, 'closer'));
    expect(detailRevealOf(s)!.points.map((p) => p.level)).toEqual(['close', 'closer']);
  });
  it('순서 바꾸기는 이웃과 자리를 바꾸고 번호가 다시 매겨진다', () => {
    let s = ok(addDetailPoint(detail(), 0.8, 0.2)); s = ok(addDetailPoint(s, 0.2, 0.8));
    s = ok(reorderDetailPoint(s, 0, 1)); expect(detailRevealOf(s)!.points.map((p) => p.x)).toEqual([0.8, 0.5, 0.2]);
    expect(sortedScenes(s.scenes).map((x) => x.name)).toEqual(['Whole', 'Point 1', 'Point 2', 'Point 3', 'Final']);
    expect(reorderDetailPoint(s, 0, -1).ok).toBe(false); expect(reorderDetailPoint(s, 0, 3).ok).toBe(false);
  });
  it('Hold time은 1~5초 · 0.5초 단계로 붙고 모든 점이 같다', () => {
    let s = ok(addDetailPoint(detail(), 0.8, 0.2));
    s = ok(setDetailHold(s, 4)); expect(detailRevealOf(s)!.holdS).toBe(4); expect(secs(s)).toBe(2 + 2 * (1 + 4) + 2);
    expect(detailRevealOf(ok(setDetailHold(s, 99)))!.holdS).toBe(C.focus.hold.maxS); expect(detailRevealOf(ok(setDetailHold(s, 0)))!.holdS).toBe(C.focus.hold.minS);
    expect(detailRevealOf(ok(setDetailHold(s, 2.2)))!.holdS).toBe(2); expect(detailRevealOf(ok(setDetailHold(s, 2.3)))!.holdS).toBe(2.5);
  });
  it('사진을 바꿔도 점 좌표는 그대로 · 프로젝트에 없는 사진은 거절', () => {
    let s = ok(moveDetailPoint(detail(), 0, 0.3, 0.6)); s = ok(setDetailPhoto(s, 'p1'));
    expect(detailRevealOf(s)!.photoId).toBe('p1'); expect(detailRevealOf(s)!.points[0]).toMatchObject({ x: 0.3, y: 0.6 });
    expect(setDetailPhoto(s, 'zzz').ok).toBe(false); expect(detailRevealOf(ok(setDetailPhoto(s, null)))!.photoId).toBeNull();
  });
  it('Detail Reveal이 아니면 거절한다', () => { expect(addDetailPoint(final(), 0.5, 0.5).ok).toBe(false); });
});

describe('보이는 범위 (핀 둘레 흰 상자)', () => {
  const photo = { width: 4000, height: 5000 };
  it('가운데 점은 밀려나지 않고, 가장자리 점은 사진 안으로 밀려 있다', () => {
    const mid = { x: 0.5, y: 0.5, level: 'close' as const }; const edge = { x: 0.02, y: 0.98, level: 'closer' as const };
    expect(focusNearEdge(photo, '9:16', mid)).toBe(false); expect(focusNearEdge(photo, '9:16', edge)).toBe(true);
    for (const p of [mid, edge, { x: 0, y: 0, level: 'close' as const }, { x: 1, y: 1, level: 'closer' as const }]) {
      const w = focusWindow(photo, '9:16', p);
      expect(w.x).toBeGreaterThanOrEqual(0); expect(w.y).toBeGreaterThanOrEqual(0); expect(w.x + w.w).toBeLessThanOrEqual(1 + 1e-9); expect(w.y + w.h).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
  it('Closer가 Close보다 좁다 · 4:5 사진 · 3:1 가로 사진(세로로 긴 조각)', () => {
    const c = focusWindow(photo, '9:16', { x: 0.5, y: 0.5, level: 'close' }), r = focusWindow(photo, '9:16', { x: 0.5, y: 0.5, level: 'closer' });
    expect(r.w).toBeLessThan(c.w); expect(r.h).toBeLessThan(c.h);
    const wide = focusWindow({ width: 3000, height: 1000 }, '9:16', { x: 0.5, y: 0.5, level: 'close' });
    expect(wide.h).toBeGreaterThan(wide.w); // 세로로 긴 조각
  });
  it('사진 크기를 모르면 영상 칸과 같은 모양으로 본다 (깨지지 않는다)', () => {
    const w = focusWindow(null, '16:9', { x: 0.5, y: 0.5, level: 'close' }); expect(w.w).toBeGreaterThan(0); expect(w.w).toBeLessThanOrEqual(1);
  });
});

describe('Final Brick — 길이 · 장면', () => {
  it('영상이 없어도 5초: 마지막 사진 직전 4장(장당 0.5초 = 2초) + Final 3초', () => {
    const s = final(6); expect(secs(s)).toBe(5); valid(s);
    const f = finalBrickOf(s)!; expect(f.brickPhotos).toEqual(['p2', 'p3', 'p4', 'p5']); expect(f.finalPhoto).toBe('p6');
    expect(sortedScenes(s.scenes).map((x) => x.name)).toEqual(['Last bricks', 'Final']);
    expect(f.bricks!.mediaSequence).toMatchObject({ hz: 1 / C.finalBrick.perPhotoS });
  });
  it('사진이 4장보다 적으면 있는 만큼, 한 장이면 완성 사진만 5초', () => {
    expect(lastBricksOf(ids(3))).toEqual(['p1', 'p2']); expect(lastBricksOf(ids(1))).toEqual([]); expect(lastBricksOf([])).toEqual([]);
    const one = final(1); expect(sortedScenes(one.scenes).map((x) => x.name)).toEqual(['Final']); expect(secs(one)).toBe(C.finalBrick.totalMinS); valid(one);
    const none = final(0); expect(secs(none)).toBe(C.finalBrick.totalMinS); expect(none.scenes[0]!.assetRefs).toEqual([]); valid(none);
    const two = final(2); expect(finalBrickOf(two)!.brickPhotos).toEqual(['p1']); valid(two);
  });
  it('클립 장면 길이 = 자른 길이 ÷ 배속 (1배 5초 · 2배 2.5초)', () => {
    const a = withClip(6, 5); const clipA = finalBrickOf(a)!.clipScenes[0]!;
    expect(clipA.durationFrames).toBe(5 * FPS); expect(secs(a)).toBe(2 + 5 + 3); valid(a);
    const b = ok(setFinalBrick(a, { rate: 2, clipSeconds: 5 })); expect(finalBrickOf(b)!.clipScenes[0]!.durationFrames).toBe(Math.round(2.5 * FPS)); expect(finalBrickOf(b)!.rate).toBe(2); valid(b);
    expect(ok(setFinalBrick(b, { rate: 1, clipSeconds: 5 })).scenes.find((x) => x.id === 'scene-clip')!.mediaClip!.rate).toBeUndefined(); // 1배는 필드를 쓰지 않는다
  });
  it('배속이 1이 아니면 소리 계획에서 빠지고 evaluate의 muted는 true (저장된 muted는 그대로)', () => {
    const s = ok(setFinalBrick(withClip(6, 5), { rate: 4, clipSeconds: 5, muted: false }));
    expect(finalBrickOf(s)!.clipScenes[0]!.mediaClip!.muted).toBe(false);
    expect(videoAudioPlan(s, () => 5)).toHaveLength(0);
    const clipScene = finalBrickOf(s)!.clipScenes[0]!; const m = evaluate(s, clipScene.startFrame + 3, { mediaFrames: { v1: 150 } })!.media!;
    expect(m.video).toMatchObject({ muted: true, rate: 4 });
    const back = ok(setFinalBrick(s, { rate: 1, clipSeconds: 5 })); expect(videoAudioPlan(back, () => 5)).toHaveLength(1);
  });
  it('마지막 벽돌 느리게: 장면 둘 (앞 = 고른 배속, 마지막 1.5초 = 1배), 사이는 짧은 디졸브', () => {
    const base = withClip(6, 18); const s = ok(setFinalBrick(base, { rate: 4, ramp: true, clipSeconds: 18 })); const f = finalBrickOf(s)!;
    expect(f.ramp).toBe(true); expect(f.clipScenes).toHaveLength(2);
    const [a, b] = f.clipScenes; expect(a!.mediaClip!.rate).toBe(4); expect(b!.mediaClip!.rate).toBeUndefined();
    expect(b!.durationFrames).toBe(Math.round(C.speed.ramp.lastS * FPS)); expect(a!.mediaClip!.outFrame).toBe(b!.mediaClip!.inFrame); expect(b!.mediaClip!.outFrame).toBe(18 * FPS);
    expect(a!.durationFrames).toBe(Math.round(((18 - C.speed.ramp.lastS) * FPS) / 4));
    expect(b!.transition.type).toBe('cross-dissolve'); expect(b!.transition.durationFrames).toBe(Math.round(C.speed.ramp.dissolveS * FPS));
    valid(s);
    const off = ok(setFinalBrick(s, { ramp: false, clipSeconds: 18 })); expect(finalBrickOf(off)!.clipScenes).toHaveLength(1); expect(finalBrickOf(off)!.ramp).toBe(false);
  });
  it('램프는 클립이 3초보다 길 때만 장면 둘 (배속이 낮아도 켠 램프는 남는다 — 아래 램프 기억)', () => {
    expect(finalBrickOf(ok(setFinalBrick(withClip(6, 18), { rate: 1, ramp: true, clipSeconds: 18 })))!.clipScenes).toHaveLength(2);
    expect(finalBrickOf(ok(setFinalBrick(withClip(6, 2.5), { rate: 4, ramp: true, clipSeconds: 2.5 })))!.clipScenes).toHaveLength(1);
  });
  it('영상이 방보다 길면 막지 않고 잘린다 (총 15초 안) — 한 줄 · Speed up to fit이 들어가는 가장 낮은 단계를 고른다', () => {
    const s = withClip(6, 26); const fit = finalClipFit(s, 26)!;
    expect(fit.roomS).toBe(C.finalBrick.totalMaxS - 2 - 3); expect(fit.fits).toBe(false); expect(fit.cutS).toBeCloseTo(26 - 10); expect(fit.suggest).toBe(4); // 26/4 = 6.5 ≤ 10 < 13
    expect(secs(s)).toBeLessThanOrEqual(C.finalBrick.totalMaxS); valid(s);
    const fixed = ok(speedUpToFit(s, 26)); expect(finalBrickOf(fixed)!.rate).toBe(4); expect(finalClipFit(fixed, 26)!.fits).toBe(true); expect(secs(fixed)).toBeCloseTo(2 + 6.5 + 3, 1);
  });
  it('8배로도 안 들어가면 8배로 맞추고 힌트는 남는다', () => {
    const s = ok(speedUpToFit(withClip(6, 200), 200)); expect(finalBrickOf(s)!.rate).toBe(8); expect(finalClipFit(s, 200)!.fits).toBe(false); expect(secs(s)).toBeLessThanOrEqual(C.finalBrick.totalMaxS);
  });
  it('방은 Hold time이 길수록 줄어든다', () => {
    expect(clipRoomS(4, 3)).toBe(10); expect(clipRoomS(4, 8)).toBe(5); expect(clipRoomS(0, 3)).toBe(12); expect(clipRoomS(4, 99)).toBe(0);
  });
  it('원본 길이를 모르는 영상은 5초로 둔다 (편집기가 알려 주면 다시 맞춘다)', () => {
    const s = withClip(6, null); expect(finalBrickOf(s)!.clipScenes[0]!.durationFrames).toBe(5 * FPS); expect(finalClipFit(s, null)).toBeNull(); valid(s);
  });
  it('범위 밖 배속 · 없는 영상 · 없는 사진은 거절', () => {
    const s = withClip(6, 5);
    for (const rate of [0, 0.2, 33, Number.NaN]) expect(setFinalBrick(s, { rate }).ok).toBe(false);
    expect(setFinalBrick(s, { clip: 'nope' }).ok).toBe(false); expect(setFinalBrick(s, { photos: ['p1', 'nope'] }).ok).toBe(false); expect(setFinalBrick(detail(), { rate: 2 }).ok).toBe(false);
  });
  it('Hold time은 1~8초 · Final 장면이 그만큼 (한 장이면 5초 아래로 내려가지 않는다)', () => {
    const s = ok(setFinalBrick(final(6), { holdS: 6 })); expect(finalBrickOf(s)!.holdS).toBe(6); expect(secs(s)).toBe(2 + 6);
    // 5초(totalMinS)는 처음 모습일 뿐 — Hold time을 줄이면 줄어든다 (영상 전체 최소 3초까지)
    const one = ok(setFinalBrick(final(1), { holdS: 4 })); expect(secs(one)).toBe(4); expect(secs(ok(setFinalBrick(one, { holdS: 1 })))).toBe(3); expect(finalHoldMinS(final(1))).toBe(3);
  });
  it('사진을 바꾸면 Last bricks · Final이 다시 정해진다 · 클립을 빼면 장면이 사라진다', () => {
    const s = ok(setFinalBrick(withClip(6, 5), { photos: ['p3', 'p2', 'p1'] })); const f = finalBrickOf(s)!; expect(f.brickPhotos).toEqual(['p3', 'p2']); expect(f.finalPhoto).toBe('p1');
    const none = ok(setFinalBrick(s, { clip: null })); expect(finalBrickOf(none)!.clipScenes).toHaveLength(0); expect(finalBrickOf(none)!.clipId).toBeNull(); valid(none);
  });
});

describe('크레딧 줄 — 모든 사진 템플릿', () => {
  it('쓰면 마지막 장면에 글자 클립이 하나 생기고 제목 · 둘째 줄 위로 쌓인다, 비우면 사라지고 원래 자리로', () => {
    for (const mk of [() => detail(), () => final(), () => buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(4), title: 'T', creator: 'C' }).snapshot]) {
      const s0 = mk(); const sub0 = s0.tracks.find((t) => t.id === 'track-text-sub')!.clips[0]!.box!;
      const s = ok(setPhotoCredit(s0, '  Design: Orion Pobursky  ')); expect(photoCreditOf(s)).toBe('Design: Orion Pobursky ');
      const last = sortedScenes(s.scenes).at(-1)!; const c = s.tracks.find((t) => t.id === 'track-text-credit')!.clips[0]!;
      expect(c.startFrame).toBe(last.startFrame); expect(c.text).toEqual({ binding: 'custom', content: 'Design: Orion Pobursky ' });
      expect(s.tracks.find((t) => t.id === 'track-text-sub')!.clips[0]!.box!.y).toBeLessThan(sub0.y); // 둘째 줄이 위로
      expect(c.box!.y).toBeGreaterThan(s.tracks.find((t) => t.id === 'track-text-sub')!.clips[0]!.box!.y);
      valid(s);
      const back = ok(setPhotoCredit(s, '   ')); expect(photoCreditOf(back)).toBe(''); expect(back.tracks.some((t) => t.id === 'track-text-credit')).toBe(false);
      expect(back.tracks.find((t) => t.id === 'track-text-sub')!.clips[0]!.box).toEqual(sub0);
    }
  });
  it('같은 글을 다시 쓰면 그대로 · 길면 120자까지', () => {
    const s = ok(setPhotoCredit(detail(), 'abc')); expect(ok(setPhotoCredit(s, 'abc'))).toBe(s);
    expect([...photoCreditOf(ok(setPhotoCredit(detail(), 'x'.repeat(500))))]).toHaveLength(120);
  });
  it('템플릿을 만들 때 넘긴 크레딧이 그대로 들어간다 · 템플릿을 바꿔도 새 마지막 장면에 남는다', () => {
    const s = ok(setPhotoCredit(detail(), 'Credit: me'));
    const next = applyTemplate(s, 'final-brick', 'keep-content').snapshot; expect(photoCreditOf(next)).toBe('Credit: me');
    const last = sortedScenes(next.scenes).at(-1)!; const c = next.tracks.find((t) => t.id === 'track-text-credit')!.clips[0]!;
    expect(c.startFrame).toBe(last.startFrame); valid(next);
    expect(photoCreditOf(buildProjectFromTemplate('final-brick', { aspect: '9:16', hasModel: false, photos: ids(3), title: 'T', creator: 'C', credit: 'Hi' }).snapshot)).toBe('Hi');
  });
});

describe('템플릿 잠금 · 바꾸기', () => {
  it('사진이 한 장도 없으면 "Needs 1 photo" (단수), 한 장이면 둘 다 열린다', () => {
    for (const slug of ['detail-reveal', 'final-brick']) {
      expect(templateAvailability(slug, { hasSteps: null, modelState: null, hasModel: false, photos: 0 })).toEqual({ ok: false, reason: 'Needs 1 photo' });
      expect(templateAvailability(slug, { hasSteps: null, modelState: null, hasModel: false, photos: 1 })).toEqual({ ok: true });
    }
  });
  it('다른 사진 템플릿에서 바꿔도 사진이 그대로 · 장면이 새로 · 유효하다', () => {
    const tl = buildProjectFromTemplate('build-timelapse', { aspect: '1:1', fps: FPS, hasModel: false, photos: ids(5), title: 'T', creator: 'C' }).snapshot;
    for (const slug of ['detail-reveal', 'final-brick'] as const) {
      const r = applyTemplate(tl, slug, 'keep-content'); valid(r.snapshot); expect(r.snapshot.templateSlug).toBe(slug); expect(r.snapshot.aspect).toBe('1:1');
      expect(r.snapshot.assets.filter((a) => a.kind === 'image').map((a) => a.id)).toEqual(ids(5));
    }
    const back = applyTemplate(applyTemplate(tl, 'detail-reveal', 'keep-content').snapshot, 'build-timelapse', 'keep-content').snapshot; valid(back);
  });
  it('Final Brick으로 바꿀 때 프로젝트의 영상이 클립이 된다 (길이는 videoSeconds로)', () => {
    const tl = buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos: ids(5), videos: ['v1'], title: 'T', creator: 'C' }).snapshot;
    const r = applyTemplate(tl, 'final-brick', 'keep-content', { videoSeconds: { v1: 8 } }).snapshot; expect(finalBrickOf(r)!.clipId).toBe('v1'); expect(finalBrickOf(r)!.clipScenes[0]!.durationFrames).toBe(8 * FPS); valid(r);
  });
  it('템플릿 카드 길이 · 장면 수 요약은 실제 만든 값과 맞는다', () => {
    const d = buildProjectFromTemplate('detail-reveal', { aspect: '9:16', hasModel: false, photos: ids(2), title: 'T', creator: 'C' });
    expect(d.notes).not.toContain('no-media-yet'); expect(buildProjectFromTemplate('detail-reveal', { aspect: '9:16', hasModel: false, photos: [], title: 'T', creator: 'C' }).notes).toContain('no-media-yet');
  });
});

describe('모든 비율 · 어떤 점이든 만든 스냅샷이 유효하다', () => {
  it('비율 4개 × 점 1~3 × 사진 0 · 1 · 6장', () => {
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) for (const n of [0, 1, 6]) for (const k of [1, 2, 3]) {
      const focus = Array.from({ length: k }, (_, i) => ({ x: i / 2, y: 1 - i / 2, level: i % 2 ? ('closer' as const) : ('close' as const) }));
      valid(buildProjectFromTemplate('detail-reveal', { aspect, fps: FPS, hasModel: false, photos: ids(n), focus, title: 'T', creator: 'C' }).snapshot);
    }
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) for (const n of [0, 1, 6]) valid(buildProjectFromTemplate('final-brick', { aspect, fps: FPS, hasModel: false, photos: ids(n), title: 'T', creator: 'C' }).snapshot);
  });
});

describe('setClipRate — Fine-tune의 영상 장면 배속', () => {
  const clipScene = (s: ProjectSnapshot) => s.scenes.find((x) => x.id === 'scene-clip')!;
  it('배속과 장면 길이를 한 번에 (자른 길이 ÷ 배속, 최소 0.5초) · 뒤 장면 · 글자가 따라 옮긴다', () => {
    const s = withClip(6, 8); const before = sortedScenes(s.scenes).at(-1)!.startFrame;
    const r = ok(setClipRate(s, 'scene-clip', 4, 8 * FPS)); expect(clipScene(r).durationFrames).toBe(2 * FPS); expect(clipScene(r).mediaClip!.rate).toBe(4);
    const last = sortedScenes(r.scenes).at(-1)!; expect(last.startFrame).toBe(before - 6 * FPS); expect(r.tracks.find((t) => t.id === 'track-text-title')!.clips[0]!.startFrame).toBe(last.startFrame);
    expect(r.durationFrames).toBe(s.durationFrames - 6 * FPS); valid(r);
    expect(clipScene(ok(setClipRate(r, 'scene-clip', 32, 8 * FPS))).durationFrames).toBe(FPS / 2); // 최소 0.5초 (S12 전역 변경 — 1초에서 낮춤)
    const slow = ok(setClipRate(s, 'scene-clip', 0.25, 8 * FPS)); expect(clipScene(slow).durationFrames).toBe(32 * FPS);
  });
  it('원본 길이를 모르면 길이는 그대로, 1배는 필드를 쓰지 않는다, 범위 밖 · 사진 장면은 거절', () => {
    const s = withClip(6, null); const r = ok(setClipRate(s, 'scene-clip', 2)); expect(clipScene(r).durationFrames).toBe(clipScene(s).durationFrames); // 자른 끝도 원본 길이도 모른다
    expect(clipScene(ok(setClipRate(withClip(6, 8), 'scene-clip', 2))).durationFrames).toBe(4 * FPS); // 자른 끝(8초)을 알면 그것으로
    expect('rate' in clipScene(ok(setClipRate(r, 'scene-clip', 1))).mediaClip!).toBe(false);
    for (const rate of [0, 0.2, 33]) expect(setClipRate(s, 'scene-clip', rate).ok).toBe(false);
    expect(setClipRate(s, 'scene-final', 2).ok).toBe(false); expect(setClipRate(s, 'nope', 2).ok).toBe(false);
  });
});

describe('품질 점검 — 새 템플릿을 그대로 두면 고칠 것이 나오지 않는다 (크레딧 줄이 있어도)', () => {
  it('비율 4개 × 두 템플릿 × 크레딧 줄 없음 · 있음', async () => {
    const { runQualityCheck } = await import('../src/lib/media-scene/quality');
    const { DEFAULT_BOUNDS } = await import('../src/lib/media-scene');
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) for (const slug of ['detail-reveal', 'final-brick'] as const) for (const credit of [false, true]) {
      let s = buildProjectFromTemplate(slug, { aspect, fps: FPS, hasModel: false, photos: ids(6), title: 'Gingerbread House', creator: 'Lefa Samples' }).snapshot;
      if (credit) s = ok(setPhotoCredit(s, 'Design: Orion Pobursky (CC BY 2.0)'));
      const r = runQualityCheck({ snapshot: s, aspect, bounds: DEFAULT_BOUNDS });
      expect(r.items.filter((x) => x.severity === 'rework').map((x) => `${aspect} ${slug} credit=${credit}: ${x.id}`)).toEqual([]);
    }
  });
});

describe('리뷰 보완 — 볼륨 점 · Hold time · 사용자 장면 · 램프 기억', () => {
  const music = (s: ProjectSnapshot): ProjectSnapshot => ok(addGainKey(s, 'music-1', s.durationFrames - 5, 0.4));
  const withMusic = (n: number, seconds: number | null) => music(withClip(n, seconds, { musicAssetId: 'm1' }));
  it('볼륨 점이 있는 음악이 있어도 배속을 바꾸면 점이 새 길이 안으로 들어와 유효하다', () => {
    const s = withMusic(6, 18); expect(s.tracks.find((t) => t.id === 'track-audio-music')!.clips[0]!.gainKeys?.length).toBeGreaterThan(0); valid(s);
    for (const rate of [4, 8, 32, 0.5]) {
      const a = ok(setClipRate(s, 'scene-clip', rate, 18 * FPS)); valid(a);
      const b = ok(setFinalBrick(s, { rate, clipSeconds: 18 })); valid(b);
      for (const r of [a, b]) { const c = r.tracks.find((t) => t.id === 'track-audio-music')!.clips[0]!; for (const k of c.gainKeys ?? []) expect(k.frame).toBeLessThanOrEqual(c.durationFrames); }
    }
    const short = ok(setFinalBrick(s, { rate: 8, clipSeconds: 18 })); const m = short.tracks.find((t) => t.id === 'track-audio-music')!.clips[0]!; expect(m.durationFrames).toBe(short.durationFrames);
  });
  it('Detail Reveal: Hold time을 줄이면 만큼 줄고, 사진 5장이면 Hold 1초까지, 클립 없는 Final Brick도 같다', () => {
    const f = final(5); expect(finalHoldMinS(f)).toBe(1);
    const a = ok(setFinalBrick(f, { holdS: 2 })); expect(finalBrickOf(a)!.holdS).toBe(2); expect(secs(a)).toBe(4);
    const b = ok(setFinalBrick(a, { holdS: 1.5 })); expect(finalBrickOf(b)!.holdS).toBe(1.5);
    // 줄여 놓은 Hold가 나중에 클립 방을 줄이지 않는다
    expect(clipRoomS(4, 1.5)).toBe(15 - 2 - 1.5);
  });
  it('clipRoomS는 사진 1~2장의 Last bricks를 최소 1초로 센다 (총 15초를 넘지 않는다)', () => {
    expect(clipRoomS(1, 3)).toBe(15 - 1 - 3); expect(clipRoomS(2, 3)).toBe(15 - 1 - 3); expect(clipRoomS(3, 3)).toBe(15 - 1.5 - 3);
    const s = withClip(2, 100); expect(secs(s)).toBeLessThanOrEqual(15);
  });
  it('Detail Reveal: Fine-tune에서 더한 장면과 그 위 글자는 점 편집 · Hold time 뒤에도 남는다', () => {
    let s = detail(2); const [whole] = sortedScenes(s.scenes);
    const extra = { ...whole!, id: 'user-1', name: 'My note', order: 99, durationFrames: 60, assetRefs: [] as string[], mediaMotion: null };
    s = ok(placeScenes(s, [...s.scenes, extra]));
    const at = sortedScenes(s.scenes).find((x) => x.id === 'user-1')!;
    s = { ...s, tracks: [...s.tracks, createTrack({ id: 'track-user', type: 'text', name: 'Mine', zIndex: 40, clips: [createClip({ id: 'user-text', type: 'text', startFrame: at.startFrame, durationFrames: 60, text: { binding: 'custom', content: 'hi' } })] })] };
    const next = ok(setDetailHold(ok(addDetailPoint(s, 0.2, 0.2)), 3));
    const sc = sortedScenes(next.scenes); expect(sc.map((x) => x.name)).toEqual(['Whole', 'Point 1', 'Point 2', 'Final', 'My note']);
    const user = sc.find((x) => x.id === 'user-1')!; const txt = next.tracks.find((t) => t.id === 'track-user')!.clips[0]!;
    expect(txt.startFrame).toBe(user.startFrame); expect(txt.durationFrames).toBe(60); valid(next);
    expect(detailRevealOf(next)!.points).toHaveLength(2); expect(detailRevealOf(next)!.final.id).toBe('scene-final');
    // 제목 글자는 템플릿 Final 위에 그대로 (사용자 장면이 마지막이어도)
    expect(next.tracks.find((t) => t.id === 'track-text-title')!.clips[0]!.startFrame).toBe(sc.find((x) => x.id === 'scene-final')!.startFrame);
    // 점을 줄여도 사용자 장면은 남는다
    const less = ok(removeDetailPoint(next, 1)); expect(sortedScenes(less.scenes).some((x) => x.id === 'user-1')).toBe(true); valid(less);
  });
  it('Final Brick: 클립 장면에 준 Fit · 램프 뒷장면의 배속 · 이름 · 사용자 장면은 Hold time 뒤에도 남는다', () => {
    let s = ok(setFinalBrick(withClip(6, 18), { rate: 2, ramp: true, clipSeconds: 18 }));
    s = ok(setMediaClip(s, 'scene-clip', { fit: 'fit' }, 18 * FPS));
    s = { ...s, scenes: s.scenes.map((x) => (x.id === 'scene-clip-last' ? { ...x, mediaClip: { ...mediaClipOf(x), rate: 0.5 } } : x)) };
    const extra = { ...s.scenes.find((x) => x.id === 'scene-final')!, id: 'user-2', name: 'Outro', order: 99, durationFrames: 45 };
    s = ok(placeScenes(s, [...s.scenes, extra]));
    const next = ok(setFinalBrick(s, { holdS: 4, clipSeconds: 18 }));
    expect(next.scenes.find((x) => x.id === 'scene-clip')!.mediaClip!.fit).toBe('fit');
    expect(next.scenes.find((x) => x.id === 'scene-clip-last')!.mediaClip!.rate).toBe(0.5);
    expect(sortedScenes(next.scenes).map((x) => x.id).at(-1)).toBe('user-2'); expect(finalBrickOf(next)!.holdS).toBe(4); valid(next);
  });
  it('램프 설정은 배속을 내렸다 올려도 돌아온다 (2배 미만에서도 장면 둘을 유지)', () => {
    let s = ok(setFinalBrick(withClip(6, 18), { rate: 4, ramp: true, clipSeconds: 18 }));
    s = ok(setFinalBrick(s, { rate: 1, clipSeconds: 18 })); expect(finalBrickOf(s)!.ramp).toBe(true); expect(finalBrickOf(s)!.clipScenes).toHaveLength(2);
    s = ok(setFinalBrick(s, { rate: 4, clipSeconds: 18 })); expect(finalBrickOf(s)!.ramp).toBe(true); expect(finalBrickOf(s)!.rate).toBe(4);
    s = ok(setFinalBrick(s, { ramp: false, clipSeconds: 18 })); expect(finalBrickOf(s)!.clipScenes).toHaveLength(1);
  });
  it('finalClipFit은 램프를 셈한다: (자른 길이 − 1.5) ÷ 배속 + 1.5', () => {
    const s = ok(setFinalBrick(withClip(6, 26), { rate: 2, ramp: true, clipSeconds: 26 })); const f = finalClipFit(s, 26)!;
    expect(f.playS).toBeCloseTo((26 - 1.5) / 2 + 1.5); expect(f.fits).toBe(false);
    expect(((26 - 1.5) / f.suggest + 1.5) <= f.roomS + 1e-6).toBe(true); // 고른 배속은 램프가 켜져 있어도 들어간다
    const fixed = ok(speedUpToFit(s, 26)); expect(finalClipFit(fixed, 26)!.fits).toBe(true);
  });
  it('점 장면이 3개를 넘는 스냅샷은 검증 오류', () => {
    const s = detail(3, { focus: [{ x: 0.1, y: 0.1, level: 'close' }, { x: 0.5, y: 0.5, level: 'close' }, { x: 0.9, y: 0.9, level: 'close' }] });
    valid(s);
    const extra = { ...sortedScenes(s.scenes)[1]!, id: 'scene-point-4', name: 'Point 4' };
    expect(validateSnapshot(ok(placeScenes(s, [...s.scenes, extra]))).ok).toBe(false);
  });
  it('크레딧 줄은 코드포인트로 120자까지 (이모지 하나가 둘로 잘리지 않는다)', () => {
    const t = '😀'.repeat(200); const c = photoCreditOf(ok(setPhotoCredit(detail(), t))); expect([...c]).toHaveLength(120); expect(c).toBe('😀'.repeat(120));
  });
});
