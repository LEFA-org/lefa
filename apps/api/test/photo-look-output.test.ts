// Photo Mode 환경 · 출력 (lib/photo/photo-look · photo-output): 순수, DB 없음
import { describe, expect, it } from 'vitest';
import { LIGHTING_LIMITS, LIGHTING_PRESETS, MEDIA_BACKGROUNDS } from '../src/lib/media-scene';
import {
  PHOTO_ASPECTS, PHOTO_BACKGROUND_PAINT, PHOTO_CONFIG, PHOTO_ENVIRONMENTS, PHOTO_QUALITIES, aspectSizeLabels, captureRegion, changeEnvironment, checkOutput, compileLook, defaultLook, frameRatio,
  canvasFovDeg, lightAnchor, photoOutputSize, regionFovDeg, sizeLabel, viewerQualityOf,
} from '../src/lib/photo';

describe('환경 4종 → Media Lab 타입', () => {
  it('설정의 조명 범위는 Media Lab 조명 범위와 같다 (영상에서 재현되는 범위)', () => {
    expect(PHOTO_CONFIG.lighting).toEqual(LIGHTING_LIMITS);
  });

  it('모든 환경은 영상 호환 배경 · 조명 프리셋으로 컴파일된다', () => {
    for (const env of PHOTO_ENVIRONMENTS) {
      const c = compileLook(defaultLook(env), 'realistic');
      expect(MEDIA_BACKGROUNDS).toContain(c.background);
      expect(MEDIA_BACKGROUNDS).toContain(c.mediaEnvironment.background);
      expect(LIGHTING_PRESETS).toContain(c.mediaEnvironment.lighting.preset);
      expect(c.lights.lights.length).toBeGreaterThan(0);
      expect(c.floor).toEqual({ visible: true, locked: false });
      expect(c.lights.floor).toBeDefined();
    }
    expect(compileLook(defaultLook('bright_studio'), 'clean').background).toBe('studio_light');
    expect(compileLook(defaultLook('dark_studio'), 'clean').background).toBe('studio_dark');
    expect(compileLook(defaultLook('soft_daylight'), 'clean').background).toBe('sky');
    expect(compileLook(defaultLook('solid'), 'clean').background).toBe(PHOTO_CONFIG.defaultSolid);
    expect(compileLook(defaultLook('solid', { solid: 'brick_red' }), 'clean').background).toBe('brick_red');
  });

  it('배경 칠하기 모양이 모든 배경에 있고, 투명이면 transparent', () => {
    for (const bg of MEDIA_BACKGROUNDS) expect(PHOTO_BACKGROUND_PAINT[bg]).toBeDefined();
    expect(compileLook(defaultLook('bright_studio'), 'clean').paint).toEqual({ type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' });
    expect(compileLook({ ...defaultLook('bright_studio'), transparent: true }, 'clean').paint).toEqual({ type: 'transparent' });
  });

  it('Clean = standard, Realistic = realistic', () => {
    expect(viewerQualityOf('clean')).toBe('standard');
    expect(viewerQualityOf('realistic')).toBe('realistic');
    expect(compileLook(defaultLook(), 'clean').viewerQuality).toBe('standard');
  });

  it('투명 배경: 바닥 · 그림자를 잠그고 조명은 유지하며, 해제하면 보관한 그림자 설정이 돌아온다', () => {
    const on = defaultLook('dark_studio');
    const t = compileLook({ ...on, transparent: true }, 'realistic');
    expect(t.background).toBe('transparent'); expect(t.floor).toEqual({ visible: false, locked: true }); expect(t.lights.floor).toBeUndefined();
    const plain = compileLook(on, 'realistic');
    expect(t.lights.lights).toEqual(plain.lights.lights); expect(t.lights.hemisphere).toEqual(plain.lights.hemisphere);
    const back = compileLook({ ...on, transparent: false }, 'realistic');
    expect(back).toEqual(plain);
    expect(compileLook({ ...on, shadow: false }, 'realistic').floor).toEqual({ visible: false, locked: false });
  });

  it('범위를 벗어난 밝기 · 방향은 영상과 같은 범위로 붙잡는다', () => {
    const c = compileLook({ ...defaultLook(), brightness: 50, azimuthDeg: 999 }, 'realistic');
    expect(c.mediaEnvironment.lighting.intensity).toBe(LIGHTING_LIMITS.intensity.max); expect(c.mediaEnvironment.lighting.azimuthDeg).toBe(LIGHTING_LIMITS.azimuthDeg.max);
  });

  it('빛은 월드에 고정된다: 정면이 다르면 방향이 돌고, 같은 정면이면 같다', () => {
    const a = compileLook(defaultLook(), 'realistic', 0).lights.lights[0]!.direction, b = compileLook(defaultLook(), 'realistic', 90).lights.lights[0]!.direction;
    expect(a).not.toEqual(b);
    expect(compileLook(defaultLook(), 'realistic', null)).toEqual(compileLook(defaultLook(), 'realistic', PHOTO_CONFIG.defaultFrontYawDeg));
    expect(lightAnchor(90).position[0]).toBeCloseTo(1, 6);
  });

  it('환경을 바꾸면 밝기 · 방향은 새 환경의 기본, 그림자 · 투명 · 단색은 유지', () => {
    const l = changeEnvironment({ ...defaultLook('bright_studio'), brightness: 1.7, shadow: false, transparent: true }, 'dark_studio');
    expect(l).toMatchObject({ environment: 'dark_studio', shadow: false, transparent: true, solid: null, brightness: PHOTO_CONFIG.environments.dark_studio.lighting.intensity });
    expect(changeEnvironment(defaultLook('solid', { solid: 'sunny' }), 'solid').solid).toBe('sunny');
  });
});

describe('출력 크기 (PRD §2.3 표)', () => {
  it('긴 변 2048 기준 표와 같다', () => {
    expect(photoOutputSize('1:1', 'default')).toEqual({ width: 2048, height: 2048 });
    expect(photoOutputSize('4:5', 'default')).toEqual({ width: 1638, height: 2048 });
    expect(photoOutputSize('16:9', 'default')).toEqual({ width: 2048, height: 1152 });
    expect(photoOutputSize('9:16', 'default')).toEqual({ width: 1152, height: 2048 });
  });

  it('현재 화면은 뷰어 장면 영역 비율로 산출한다 (범위를 벗어나면 붙잡는다)', () => {
    expect(photoOutputSize('current', 'default', 1.5)).toEqual({ width: 2048, height: 1365 });
    expect(photoOutputSize('current', 'default', 0.75)).toEqual({ width: 1536, height: 2048 });
    expect(frameRatio('current', 100)).toBe(PHOTO_CONFIG.currentRatio.max);
    expect(frameRatio('current', Number.NaN)).toBe(1);
  });

  it('가벼운 품질은 긴 변 1024, 고해상도는 설정의 3840', () => {
    expect(photoOutputSize('16:9', 'light')).toEqual({ width: 1024, height: 576 });
    expect(photoOutputSize('1:1', 'high')).toEqual({ width: 3840, height: 3840 });
    for (const q of PHOTO_QUALITIES) for (const a of PHOTO_ASPECTS) { const s = photoOutputSize(a, q, 1.3); expect(Math.max(s.width, s.height)).toBe(PHOTO_CONFIG.qualities[q].longSide); }
  });

  it('비율별 실제 크기 문자열', () => {
    expect(sizeLabel({ width: 2048, height: 1152 })).toBe('2048 × 1152');
    expect(aspectSizeLabels('default', 4 / 3)).toEqual({ current: '2048 × 1536', '1:1': '2048 × 2048', '4:5': '1638 × 2048', '16:9': '2048 × 1152', '9:16': '1152 × 2048' });
  });

  it('촬영 영역: 가운데 · 캔버스 안 · 비율 일치', () => {
    const canvas = { width: 800, height: 600 };
    expect(captureRegion(canvas, 'current').rect).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    const wide = captureRegion(canvas, '16:9').px; expect(wide).toEqual({ x: 0, y: 75, w: 800, h: 450 });
    const tall = captureRegion(canvas, '9:16').px; expect(tall.h).toBe(600); expect(tall.w / tall.h).toBeCloseTo(9 / 16, 9); expect(tall.x).toBeCloseTo((800 - tall.w) / 2, 9);
    const sq = captureRegion(canvas, '1:1').rect; expect(sq.w).toBeCloseTo(0.75, 9); expect(sq.h).toBe(1);
  });

  it('영역 시야각: 영역이 캔버스 전체면 그대로, 작으면 tan 비례로 좁아진다', () => {
    expect(regionFovDeg(40, 600, 600)).toBeCloseTo(40, 9);
    const f = regionFovDeg(40, 600, 450);
    expect(Math.tan((f * Math.PI) / 360)).toBeCloseTo(Math.tan((40 * Math.PI) / 360) * 0.75, 9);
    expect(canvasFovDeg(f, 600, 450)).toBeCloseTo(40, 9);
  });

  it('기기 한도: 실패 이유와 더 낮은 품질 제안 (고해상도는 꺼져 있다)', () => {
    expect(checkOutput('16:9', 'default')).toEqual({ ok: true });
    expect(checkOutput('1:1', 'default', { maxSide: 1500 })).toEqual({ ok: false, reason: 'side', suggest: 'light' });
    expect(checkOutput('1:1', 'default', { maxSide: 4096, maxPixels: 3_000_000 })).toEqual({ ok: false, reason: 'pixels', suggest: 'light' });
    expect(checkOutput('1:1', 'light', { maxSide: 512 })).toEqual({ ok: false, reason: 'side', suggest: null });
  });
});
