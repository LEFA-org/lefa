// highlight 트랙의 선택 필드 look · strength: 저장 검증과 그대로 넘김 (그리는 쪽은 packages/viewer/test/highlight-look.test.ts). 순수 — DB 없음
import { describe, expect, it } from 'vitest';
import { createAnimationTrack, createScene, emptySnapshot, validateSnapshot, type AnimationTrack, type ProjectSnapshot } from '../src/lib/media-scene';

const one = (a: object, frames = 90): ProjectSnapshot => {
  const sc = createScene({ id: 's', name: 'S', order: 0, startFrame: 0, durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: [createAnimationTrack({ id: 'a', kind: 'highlight', durationFrames: frames, targetIds: ['0'], ...(a as Partial<AnimationTrack>) })] });
  return { ...emptySnapshot({ aspect: '1:1', seconds: frames / 30 }), assets: [{ id: 'm', kind: 'model' }], scenes: [sc] };
};
const errorPaths = (s: ProjectSnapshot) => { const r = validateSnapshot(s); return r.ok ? [] : r.issues.filter((i) => i.severity === 'error').map((i) => i.path); };

describe('highlight look', () => {
  it('old tracks (no look, no strength) still validate', () => { expect(errorPaths(one({}))).toEqual([]); });
  it('accepts cinematic with a strength inside 0..1', () => {
    expect(errorPaths(one({ look: 'cinematic' }))).toEqual([]);
    expect(errorPaths(one({ look: 'cinematic', strength: 0 }))).toEqual([]);
    expect(errorPaths(one({ look: 'cinematic', strength: 0.5 }))).toEqual([]);
    expect(errorPaths(one({ look: 'cinematic', strength: 1 }))).toEqual([]);
  });
  it('rejects unknown looks and out-of-range strengths', () => {
    expect(errorPaths(one({ look: 'neon' }))).toEqual(['scenes[0].animationTracks[0].look']);
    expect(errorPaths(one({ strength: 1.5 }))).toEqual(['scenes[0].animationTracks[0].strength']);
    expect(errorPaths(one({ strength: -0.1 }))).toEqual(['scenes[0].animationTracks[0].strength']);
  });
  it('rejects null, non-finite and non-numeric values (a look-less track stays valid)', () => {
    expect(errorPaths(one({ look: null }))).toEqual(['scenes[0].animationTracks[0].look']);
    for (const strength of [NaN, Infinity, -Infinity, null, '0.5']) expect(errorPaths(one({ look: 'cinematic', strength }))).toEqual(['scenes[0].animationTracks[0].strength']);
  });
  it('createAnimationTrack keeps the fields', () => { expect(createAnimationTrack({ id: 'a', kind: 'highlight', durationFrames: 30, look: 'cinematic', strength: 0.7 })).toMatchObject({ look: 'cinematic', strength: 0.7 }); });
});
