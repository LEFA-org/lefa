// 이미지 모드 조명 (F-L1): 같은 environment.lighting — 새 데이터 없음. 이미지 장면의 기본 조명은 영상과 같고(되돌리기 기준), 이미지의 밝기 범위(0%~300%)는 스키마 안,
// 미리보기와 내보내기가 읽는 evaluate()의 lights가 조명 값을 그대로 따른다. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIGHTING, IMAGE_LIGHTING_LIMITS, LIGHTING_LIMITS, evaluate, isDefaultLighting, lightRig, stillSnapshot, updateScene, validateSnapshot, wrapAzimuth, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const B = { min: [-156, 0, -105.5] as [number, number, number], max: [156, 243, 105.5] as [number, number, number] };
const image = () => stillSnapshot({ aspect: '4:5', photoAssetId: null, modelAssetId: 'm1', title: 'Gingerbread House', creator: 'Lefa Samples' });
const frameOf = (s: ProjectSnapshot) => evaluate(s, 0, { models: { m1: { bounds: B, instances: [], submodels: [] } } as never })!;
const light = (s: ProjectSnapshot, patch: Partial<typeof DEFAULT_LIGHTING>) => {
  const sc = s.scenes[0]!;
  return take(updateScene(s, sc.id, { environment: { ...sc.environment, lighting: { ...sc.environment.lighting, ...patch } } }));
};

describe('이미지 조명: 기본값', () => {
  it('새 이미지는 영상과 같은 기본 조명(Studio 3-point · 100% · 35°)이라 되돌리기가 꺼져 있다', () => {
    const l = image().scenes[0]!.environment.lighting;
    expect(l).toEqual(DEFAULT_LIGHTING);
    expect(isDefaultLighting(l)).toBe(true);
  });
  it('기본 조명의 lights는 lightRig(기본값)과 정확히 같다 — 조명을 손대지 않은 이미지는 예전 그대로', () => {
    const f = frameOf(image());
    expect(f.lights).toEqual(lightRig(DEFAULT_LIGHTING, f.camera ? { position: f.camera.position, target: f.camera.target } as never : null, { heroDeg: undefined, background: image().scenes[0]!.environment.background }));
  });
});

describe('이미지 조명: 범위', () => {
  it('이미지의 밝기는 0%~300%(스키마 0..3 전체), 방향은 영상과 같은 -180°~180°', () => {
    expect(IMAGE_LIGHTING_LIMITS.intensity).toEqual({ min: 0, max: 3 });
    expect(IMAGE_LIGHTING_LIMITS.azimuthDeg).toEqual({ min: -180, max: 180 });
    expect(LIGHTING_LIMITS.intensity).toEqual({ min: 0.2, max: 2 }); // 영상 Scene 패널은 그대로
  });
  it('범위의 양 끝 값도 저장 검증을 통과한다', () => {
    for (const intensity of [IMAGE_LIGHTING_LIMITS.intensity.min, IMAGE_LIGHTING_LIMITS.intensity.max]) {
      const v = validateSnapshot(JSON.parse(JSON.stringify(light(image(), { intensity, azimuthDeg: 180 }))));
      expect(v.ok, JSON.stringify(v)).toBe(true);
    }
  });
  it('-180°~180° 슬라이더 값은 wrapAzimuth를 지나도 그대로다 (-180은 180과 같은 방향)', () => {
    expect([-180, -120, 0, 40, 180].map(wrapAzimuth)).toEqual([180, -120, 0, 40, 180]);
  });
});

describe('이미지 조명: 미리보기 · 내보내기가 읽는 evaluate()의 lights', () => {
  const lights = (s: ProjectSnapshot) => frameOf(s).lights!;
  it('밝기는 모든 빛의 세기를 비례로 바꾸고 방향은 그대로다 (0%면 빛이 꺼진다)', () => {
    const base = lights(image()); const bright = lights(light(image(), { intensity: 1.6 })); const dark = lights(light(image(), { intensity: 0 }));
    bright.lights.forEach((l, i) => { expect(l.intensity).toBeCloseTo(base.lights[i]!.intensity * 1.6, 9); expect(l.direction).toEqual(base.lights[i]!.direction); });
    expect(bright.hemisphere.intensity).toBeCloseTo(base.hemisphere.intensity * 1.6, 9);
    expect(dark.lights.every((l) => l.intensity === 0) && dark.hemisphere.intensity === 0 && dark.environment === 0).toBe(true);
    expect(lights(light(image(), { intensity: 3 })).lights[0]!.intensity).toBeCloseTo(base.lights[0]!.intensity * 3, 9);
  });
  it('빛 방향은 방향광만 돌리고 세기는 그대로다', () => {
    const base = lights(image()); const turned = lights(light(image(), { azimuthDeg: -120 }));
    turned.lights.forEach((l, i) => { expect(l.intensity).toBe(base.lights[i]!.intensity); expect(l.direction).not.toEqual(base.lights[i]!.direction); });
    expect(turned.hemisphere).toEqual(base.hemisphere);
  });
  it('프리셋을 바꿔도 밝기 · 방향 값은 남고, 같은 값이면 같은 빛이다 (결정적)', () => {
    const s = light(image(), { preset: 'dramatic', intensity: 1.6, azimuthDeg: 40 });
    expect(s.scenes[0]!.environment.lighting).toEqual({ preset: 'dramatic', intensity: 1.6, azimuthDeg: 40 });
    expect(JSON.stringify(lights(s))).toBe(JSON.stringify(lights(light(image(), { preset: 'dramatic', intensity: 1.6, azimuthDeg: 40 }))));
    expect(JSON.stringify(lights(s))).not.toBe(JSON.stringify(lights(image())));
  });
  it('되돌리기(기본값으로)는 처음 이미지와 같은 lights를 만든다', () => {
    const edited = light(image(), { preset: 'soft', intensity: 2.5, azimuthDeg: -60 });
    expect(isDefaultLighting(edited.scenes[0]!.environment.lighting)).toBe(false);
    const back = light(edited, DEFAULT_LIGHTING);
    expect(isDefaultLighting(back.scenes[0]!.environment.lighting)).toBe(true);
    expect(JSON.stringify(lights(back))).toBe(JSON.stringify(lights(image())));
  });
});
