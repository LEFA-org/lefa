// 이미지 모드 (Media 이미지 모드, 순수 · DB 없음): 처음 모습 · 이미지 규칙 검사 · 글자가 프레임 0에서 보이게 맞추기
import { describe, expect, it } from 'vitest';
import { checkStill, evaluate, stillNormalize, stillSnapshot, STILL_FRAME, STILL_SECONDS, validateSnapshot, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { addQuickScene, setAspect, setShown, setWork } from '../src/lib/media-quick';
import { outputSize } from '../src/lib/media-layout';
import { MEDIA_CONFIG } from '../src/lib/media-config';

const seed = (over: Partial<Parameters<typeof stillSnapshot>[0]> = {}) => stillSnapshot({ aspect: '4:5', photoAssetId: 'p1', title: 'Red Castle', creator: 'Ada', ...over });
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const textsAt = (s: ProjectSnapshot) => evaluate(s, STILL_FRAME)!.overlays.filter((o) => o.kind === 'text');

describe('stillSnapshot', () => {
  it('한 장면 · 최소 길이 · 움직임과 전환 없음, 검증을 통과한다', () => {
    const s = seed();
    expect(s.scenes).toHaveLength(1);
    expect(s.durationFrames).toBe(STILL_SECONDS * s.fps);
    const sc = s.scenes[0]!;
    expect(sc).toMatchObject({ kind: 'media', assetRefs: ['p1'], mediaMotion: null, transition: { type: 'cut', durationFrames: 0 }, animationTracks: [] });
    expect(sc.cameraTrack.preset).toBeNull();
    expect(s.tracks).toEqual([]);
    expect(checkStill(s)).toEqual([]);
    expect(validateSnapshot(s).ok).toBe(true);
  });
  it('사진 없이 모델만 있으면 카메라가 돌지 않는 3D 정지 한 컷', () => {
    const s = seed({ photoAssetId: null, modelAssetId: 'm1' });
    expect(s.assets).toEqual([{ id: 'm1', kind: 'model' }]);
    expect(s.scenes[0]).toMatchObject({ kind: 'model', assetRefs: ['m1'], mediaMotion: null });
    expect(s.scenes[0]!.cameraTrack.options.turnDeg).toBe(0);
    expect(checkStill(s)).toEqual([]);
    expect(validateSnapshot(s).ok).toBe(true);
    // 사진이 있으면 사진이 먼저 (사용자가 고른 것)
    expect(seed({ modelAssetId: 'm1' }).scenes[0]).toMatchObject({ kind: 'media', assetRefs: ['p1'] });
  });
  it('사진이 없으면 빈 장면, 그래도 규칙에 맞는다', () => {
    const s = seed({ photoAssetId: null });
    expect(s.assets).toEqual([]);
    expect(checkStill(s)).toEqual([]);
    expect(validateSnapshot(s).ok).toBe(true);
  });
  it('STILL_FRAME에서 그린 사진은 확대 없이 처음 그대로 (같은 입력 = 같은 결과)', () => {
    const a = evaluate(seed(), STILL_FRAME); const b = evaluate(seed(), STILL_FRAME);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a?.kind).toBe('media');
  });
  it('내보내기 크기는 비율마다 MEDIA_CONFIG.image.size', () => {
    for (const a of ['9:16', '1:1', '4:5', '16:9'] as const) expect(outputSize('image', a)).toEqual({ width: MEDIA_CONFIG.image.size[a][0], height: MEDIA_CONFIG.image.size[a][1] });
  });
});

describe('checkStill', () => {
  it('장면을 늘리거나 길이를 바꾸면 이유를 돌려준다', () => {
    const two = take(addQuickScene(seed()));
    expect(checkStill(two).length).toBeGreaterThan(0);
    const longer = { ...seed(), durationFrames: seed().durationFrames * 2 };
    expect(checkStill(longer)).toContain('An image has a fixed length.');
  });
  it('전환 · 모델 애니메이션 · 음원이 있으면 거절한다', () => {
    const s = seed(); const sc = s.scenes[0]!;
    expect(checkStill({ ...s, scenes: [{ ...sc, transition: { type: 'fade', durationFrames: 10 } }] })).toContain('An image has no transitions.');
    expect(checkStill({ ...s, tracks: [{ id: 't', type: 'audio', name: 'Music', zIndex: 0, clips: [], hidden: false, locked: false } as never] })).toContain('An image has no sound.');
  });
});

describe('stillNormalize', () => {
  it('Words에서 켠 글자는 들어오는 움직임이 있어도 프레임 0에서 보인다', () => {
    const on = take(setShown(seed(), 'title', true));
    // 영상이라면 15% 뒤에 시작하고 페이드로 들어와 프레임 0에서는 안 보인다
    expect(textsAt(on)).toHaveLength(0);
    const fixed = stillNormalize(on);
    const t = textsAt(fixed);
    expect(t).toHaveLength(1);
    expect(t[0]!.opacity).toBe(1);
    expect(validateSnapshot(fixed).ok).toBe(true);
    expect(checkStill(fixed)).toEqual([]);
  });
  it('이미 맞으면 같은 스냅샷 (참조가 같다)', () => {
    const fixed = stillNormalize(take(setShown(seed(), 'creator', true)));
    expect(stillNormalize(fixed)).toBe(fixed);
  });
  it('비율 · 작품 정보를 고쳐도 한 장면이 유지된다', () => {
    const a = stillNormalize(take(setAspect(take(setShown(seed(), 'title', true)), '16:9')));
    expect(a.aspect).toBe('16:9'); expect(a.scenes).toHaveLength(1);
    const b = stillNormalize(take(setWork(a, { title: 'New name' })));
    expect(textsAt(b)[0]!.text).toContain('New name');
  });
});
