// 촬영 환경 · 재질 (PM-05 · PM-06): ShotLook(환경 4종 + 밝기 · 빛 방향 · 그림자 · 투명) → 기존 Media Lab 타입(LightRig · MediaBackground · 바닥 그림자)으로 컴파일한다.
// 영상과 호환되는 범위만 쓴다 (배경 = MEDIA_BACKGROUNDS, 조명 = LIGHTING_PRESETS + 밝기 · 방위) — 그러면 P1에서 한 컷을 영상 첫 장면으로 넘길 수 있다.
// 순수: 미리보기와 촬영이 같은 함수를 부른다 (CLAUDE.md §3). 값은 모두 photo-look-config.ts (TBD)
import { LIGHTING_LIMITS, lightRig, type LightRig } from '../media-scene/lighting';
import type { CameraPose, Environment } from '../media-scene/schema';
import type { MediaBackground } from '../media-config';
import { PHOTO_BACKGROUND_PAINT, PHOTO_CONFIG, type PhotoEnvironment, type PhotoMaterial, type PhotoPaint, type PhotoSolid } from './photo-look-config';
import type { ShotLook } from './shot-snapshot';

/** 뷰어 재질 모드 (packages/viewer realism.ts Quality와 같은 이름) */
export type ViewerQuality = 'standard' | 'realistic';

/** Realistic = 지금 그대로, Clean = 지금의 standard (광택 끔 · 반사 약하게). AO는 P2 */
export const viewerQualityOf = (m: PhotoMaterial): ViewerQuality => (m === 'clean' ? 'standard' : 'realistic');

/** 환경을 고른 직후의 값 (밝기 · 빛 방향은 환경의 기본). keep = 환경을 바꿔도 유지하는 출력 옵션 (그림자 · 투명) */
export function defaultLook(environment: PhotoEnvironment = 'bright_studio', keep: { shadow?: boolean; transparent?: boolean; solid?: PhotoSolid | null } = {}): ShotLook {
  const e = PHOTO_CONFIG.environments[environment];
  return {
    environment, solid: environment === 'solid' ? (keep.solid ?? PHOTO_CONFIG.defaultSolid) : null,
    brightness: e.lighting.intensity, azimuthDeg: e.lighting.azimuthDeg,
    shadow: keep.shadow ?? PHOTO_CONFIG.defaultShadow, transparent: keep.transparent ?? false,
  };
}

/** 환경 바꾸기: 환경의 기본 밝기 · 방향으로 돌아가고 그림자 · 투명 옵션과 단색은 유지한다 (카메라 · 선택 부품은 look 밖이라 그대로) */
export const changeEnvironment = (look: ShotLook, environment: PhotoEnvironment): ShotLook => defaultLook(environment, { shadow: look.shadow, transparent: look.transparent, solid: look.solid });

/** 이 환경이 칠하는 배경 (투명 출력과 별개: 투명이 꺼졌을 때의 배경) */
export function backgroundOf(look: ShotLook): MediaBackground {
  const e = PHOTO_CONFIG.environments[look.environment];
  return e.background ?? look.solid ?? PHOTO_CONFIG.defaultSolid;
}

/**
 * 정면 기준 빛의 자리: 빛은 월드에 고정된다 (카메라를 돌려도 면의 명암이 같다). 정면이 보이는 방위(frontYawDeg)에서 모델을 보는 가상의 카메라를 기준으로
 * 빛 방향(azimuthDeg)을 잰다 — Media Lab의 "영웅 각도 카메라"와 같다. 정면을 모르면 모델 기본 축(PHOTO_CONFIG.defaultFrontYawDeg)
 */
export function lightAnchor(frontYawDeg: number | null): CameraPose {
  const az = ((frontYawDeg ?? PHOTO_CONFIG.defaultFrontYawDeg) * Math.PI) / 180;
  return { position: [Math.sin(az), 0, Math.cos(az)], target: [0, 0, 0], fov: 40 };
}

export type CompiledLook = {
  /** 이 장면을 그릴 때 뒤에 칠할 배경 — 투명 출력이면 'transparent' */
  background: MediaBackground;
  /** 위 배경을 칠하는 모양 (뷰어가 PNG 배경을 직접 칠한다) */
  paint: PhotoPaint;
  /** 뷰어 setLights에 넘길 빛 목록. 바닥 그림자(floor)는 floor.visible이 참일 때만 들어 있다 */
  lights: LightRig;
  /** 바닥(그림자만 받는 면): 투명 배경이거나 그림자를 껐으면 보이지 않는다 */
  floor: { visible: boolean; locked: boolean };
  viewerQuality: ViewerQuality;
  /** Media Lab Environment와 같은 값 — 영상 호환 (P1에서 한 컷을 첫 장면으로 넘길 때) */
  mediaEnvironment: Environment;
};

/**
 * ShotLook + 재질 → 뷰어가 그릴 값. 투명 배경은 바닥과 그림자를 함께 제거하고(floor.locked) 조명은 유지한다 — 해제하면 보관한 shadow 값이 그대로 돌아온다.
 * 밝기 · 방위는 영상과 같은 범위로 붙잡는다. frontYawDeg = ShotModel.frontYawDeg (빛의 기준)
 */
export function compileLook(look: ShotLook, material: PhotoMaterial, frontYawDeg: number | null = null): CompiledLook {
  const e = PHOTO_CONFIG.environments[look.environment];
  const intensity = Math.min(LIGHTING_LIMITS.intensity.max, Math.max(LIGHTING_LIMITS.intensity.min, Number.isFinite(look.brightness) ? look.brightness : e.lighting.intensity));
  const azimuthDeg = Math.min(LIGHTING_LIMITS.azimuthDeg.max, Math.max(LIGHTING_LIMITS.azimuthDeg.min, Number.isFinite(look.azimuthDeg) ? look.azimuthDeg : e.lighting.azimuthDeg));
  const lighting = { preset: e.lighting.preset, intensity, azimuthDeg };
  const bg = backgroundOf(look);
  const visible = look.shadow && !look.transparent;
  const rig = lightRig(lighting, lightAnchor(frontYawDeg), { background: bg });
  const { floor: _floor, ...rest } = rig; void _floor;
  return {
    background: look.transparent ? 'transparent' : bg,
    paint: PHOTO_BACKGROUND_PAINT[look.transparent ? 'transparent' : bg],
    lights: visible && rig.floor ? { ...rest, floor: rig.floor } : rest,
    floor: { visible, locked: look.transparent },
    viewerQuality: viewerQualityOf(material),
    mediaEnvironment: { background: look.transparent ? 'transparent' : bg, lighting },
  };
}
