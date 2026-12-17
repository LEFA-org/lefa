// 이미지 모드 3D 소스의 시점 (순수 · DB 없음): 각도 칩 3개 · 크기(fill) · 이미지의 3D 장면만 · 미리보기와 내보내기가 같은 evaluate · 검증 통과
import { describe, expect, it } from 'vitest';
import {
  buildProjectFromTemplate, evaluate, nearestStillAngle, setStillView, STILL_ANGLES, STILL_FRAME, stillAngleElevation, stillFillFromPercent, stillFillPercent, stillModelScene, stillSnapshot, stillViewOf,
  validateSnapshot, type CameraPose, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { IMAGE_CAMERA_CONFIG } from '../src/lib/media-image-camera-config';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';

const model = (): ProjectSnapshot => stillSnapshot({ aspect: '4:5', photoAssetId: null, modelAssetId: 'm1', title: 'Cabin', creator: 'Ada' });
const photo = (): ProjectSnapshot => stillSnapshot({ aspect: '4:5', photoAssetId: 'p1', title: 'Cabin', creator: 'Ada' });
const video = (): ProjectSnapshot => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'm1', title: 'Cabin', hasBuildSteps: true }).snapshot;
const cam = (s: ProjectSnapshot) => evaluate(s, STILL_FRAME)!.camera!;
const dist = (c: CameraPose) => Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]);

describe('칩과 처음 값', () => {
  it('칩은 Low · Level · Above 순서, 각도는 설정에서 오고 Above가 처음 (예전 고정값 15°)', () => {
    expect(STILL_ANGLES.map((a) => a.name)).toEqual(['Low', 'Level', 'Above']);
    expect(STILL_ANGLES.map((a) => a.elevationDeg)).toEqual([-10, 4, 15]);
    expect(IMAGE_CAMERA_CONFIG.defaultAngle).toBe('above');
    expect(stillViewOf(model())).toEqual({ elevationDeg: stillAngleElevation('above'), fill: DIRECTION_CONFIG.fill.target });
  });
  it('지금 고도에 가장 가까운 칩이 골라진다 (직접 고친 값 · 범위 밖도)', () => {
    expect(nearestStillAngle(-10)).toBe('low'); expect(nearestStillAngle(4)).toBe('level'); expect(nearestStillAngle(15)).toBe('above');
    expect(nearestStillAngle(-60)).toBe('low'); expect(nearestStillAngle(89)).toBe('above');
    expect(nearestStillAngle(10)).toBe('above'); expect(nearestStillAngle(9)).toBe('level'); expect(nearestStillAngle(8)).toBe('level'); expect(nearestStillAngle(1)).toBe('level');
  });
  it('슬라이더 퍼센트: 범위 · 단계 안으로, 숫자가 아니면 처음 값', () => {
    const { minPct, maxPct, stepPct } = IMAGE_CAMERA_CONFIG.fill;
    expect(stillFillPercent(0.9)).toBe(90); expect(stillFillPercent(0.72)).toBe(70); expect(stillFillPercent(0.1)).toBe(minPct); expect(stillFillPercent(2)).toBe(maxPct);
    expect(stillFillPercent(0.9) % stepPct).toBe(0);
    expect(stillFillFromPercent(75)).toBe(0.75); expect(stillFillFromPercent(5)).toBe(minPct / 100); expect(stillFillFromPercent(500)).toBe(maxPct / 100);
    expect(stillFillFromPercent(Number.NaN)).toBe(IMAGE_CAMERA_CONFIG.fill.initial);
  });
});

describe('setStillView', () => {
  it('고도와 fill만 바뀌고 나머지는 그대로, 검증을 통과한다', () => {
    const s = model(); const n = setStillView(s, { elevationDeg: -10, fill: 0.7 });
    expect(n).not.toBe(s);
    const o = n.scenes[0]!.cameraTrack.options;
    expect(o).toMatchObject({ elevationDeg: -10, fill: 0.7, turnDeg: 0 });
    expect(n.scenes[0]!.cameraTrack.preset).toBe('orbit'); expect(n.scenes[0]!.cameraTrack.keyframes).toEqual([]);
    expect({ ...n, scenes: [] }).toEqual({ ...s, scenes: [] });
    expect(validateSnapshot(n).ok).toBe(true);
    expect(s.scenes[0]!.cameraTrack.options.elevationDeg).toBe(15); // 원본은 그대로 (불변)
  });
  it('하나만 주면 다른 하나는 그대로', () => {
    const a = setStillView(model(), { elevationDeg: 4 }); expect(stillViewOf(a)).toEqual({ elevationDeg: 4, fill: DIRECTION_CONFIG.fill.target });
    const b = setStillView(model(), { fill: 0.8 }); expect(stillViewOf(b)).toEqual({ elevationDeg: 15, fill: 0.8 });
  });
  it('같은 값이면 같은 스냅샷 (편집 기록에 빈 단계가 안 생긴다)', () => {
    const s = model();
    expect(setStillView(s, {})).toBe(s); expect(setStillView(s, { elevationDeg: 15 })).toBe(s); expect(setStillView(s, { fill: DIRECTION_CONFIG.fill.target })).toBe(s);
  });
  it('범위 밖 · 숫자 아님은 안으로 / 무시', () => {
    const { minPct, maxPct } = IMAGE_CAMERA_CONFIG.fill;
    expect(stillViewOf(setStillView(model(), { fill: 0.1 }))!.fill).toBe(minPct / 100);
    expect(stillViewOf(setStillView(model(), { fill: 3 }))!.fill).toBe(maxPct / 100);
    expect(stillViewOf(setStillView(model(), { elevationDeg: 500 }))!.elevationDeg).toBe(89);
    const s = model(); expect(setStillView(s, { elevationDeg: Number.NaN, fill: Number.NaN })).toBe(s);
  });
  it('사진 이미지 · 영상은 같은 스냅샷을 돌려주고 시점이 없다', () => {
    for (const s of [photo(), video()]) { expect(setStillView(s, { elevationDeg: -10, fill: 0.7 })).toBe(s); expect(stillViewOf(s)).toBeNull(); expect(stillModelScene(s)).toBeNull(); }
  });
});

describe('미리보기와 내보내기가 같은 evaluate', () => {
  it('고도를 낮추면 카메라가 내려가고, fill을 줄이면 멀어진다 (같은 모델 상자)', () => {
    const base = cam(model());
    const low = cam(setStillView(model(), { elevationDeg: -10 })); const above = cam(setStillView(model(), { elevationDeg: 15 }));
    expect(low.position[1]).toBeLessThan(base.position[1]); expect(above.position[1]).toBeCloseTo(base.position[1], 6);
    const small = cam(setStillView(model(), { fill: 0.6 })); const big = cam(setStillView(model(), { fill: 0.95 }));
    expect(dist(small)).toBeGreaterThan(dist(base)); expect(dist(big)).toBeLessThan(dist(base));
  });
  it('같은 입력 = 같은 결과', () => {
    const a = setStillView(model(), { elevationDeg: 4, fill: 0.75 });
    expect(JSON.stringify(evaluate(a, STILL_FRAME))).toBe(JSON.stringify(evaluate(structuredClone(a), STILL_FRAME)));
  });
});
