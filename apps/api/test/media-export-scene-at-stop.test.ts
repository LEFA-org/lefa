// 출력이 멈춘 프레임 → 편집기의 장면 (PRD v3.1 R06 "문제가 난 장면으로")
import { describe, expect, it } from 'vitest';
import { sceneAtStop, stoppedAt, stoppedAtNote } from '../src/lib/media-export/render-plan';

const scenes = [{ id: 'a', startFrame: 0, durationFrames: 90 }, { id: 'b', startFrame: 90, durationFrames: 60 }];

describe('sceneAtStop', () => {
  it('converts the output frame to the project frame rate', () => {
    expect(sceneAtStop(scenes, 0, 30, 30)).toBe('a');
    expect(sceneAtStop(scenes, 90, 30, 30)).toBe('b');
    expect(sceneAtStop(scenes, 150, 60, 30)).toBe('a'); // 60fps 150번째 = 30fps 75번째
    expect(sceneAtStop(scenes, 200, 60, 30)).toBe('b');
  });
  it('gives nothing past the project’s scenes (the added ending)', () => {
    expect(sceneAtStop(scenes, 150, 30, 30)).toBeNull();
  });
  it('reads the frame from a failure message', () => {
    expect(sceneAtStop(scenes, stoppedAt(`boom.${stoppedAtNote(100, 150)}`)!.frame, 30, 30)).toBe('b');
  });
});
