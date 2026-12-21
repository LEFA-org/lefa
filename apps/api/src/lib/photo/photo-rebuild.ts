// 촬영 설정(ShotSnapshot) → Media Lab 이미지 장면 (D30 "다시 그리기"): 같은 설정을 Media Lab 장면 그래프의 카메라 자세 · 환경으로 옮기는 순수 함수와 재현 가능 판정.
// 같은 모델 · 같은 카메라 · 같은 비율이면 구도 · 재질 · 배경은 촬영과 같다. 달라지는 것은 빛의 기준뿐이다: 촬영은 정면 기준의 고정된 가상 카메라(lightAnchor)를 기준으로 방향을 재고,
// Media Lab은 지금 카메라 기준(+ 영웅 각도로 되돌리는 light-follow)이라 같은 숫자를 그대로 옮기면 그림자가 다른 쪽으로 떨어진다. lightAzimuthFor가 그 차이를 방위에 더해 같은 월드 방향으로 맞춘다.
// 순수 — DB · node 모듈 없음. 숫자는 photo-look-config · media-direction-config.
import { cameraAzimuth, lightShiftDeg } from '../media-scene/light-follow';
import { wrapAzimuth } from '../media-scene/lighting';
import { PHOTO_IMAGE_PROJECT_CONFIG, type PhotoSourceMode, type PhotoSourceReason } from '../photo-results-config';
import { aspectRatio, CAMERA_TARGET, DEFAULT_CAMERA_OPTIONS, type AssetRef, type CameraPose, type Environment, type MediaAspect, type ProjectSnapshot, type Scene } from '../media-scene/schema';
import { heroAzimuth } from '../media-scene/direction';
import { DEFAULT_MEDIA_CLIP } from '../media-scene/media-clip';
import { stillSnapshot } from '../media-scene/still';
import { backgroundOf, compileLook } from './photo-look';
import type { ShotSnapshot } from './shot-snapshot';

/** Media Lab 이미지의 비율 4종 중 이 촬영의 비율: 고정 비율이면 그것, '현재 화면'이면 4종 중 1.5% 안에 드는 것, 아니면 null (프레임이 달라 같은 구도를 재현할 수 없다) */
export const MEDIA_ASPECTS: readonly MediaAspect[] = ['9:16', '16:9', '1:1', '4:5'];
export const ASPECT_TOLERANCE = 0.015;
export function exactAspect(s: Pick<ShotSnapshot, 'frame'>): MediaAspect | null {
  if (s.frame.aspect !== 'current') return s.frame.aspect;
  return MEDIA_ASPECTS.find((a) => Math.abs(s.frame.ratio - aspectRatio(a)) / aspectRatio(a) <= ASPECT_TOLERANCE) ?? null;
}
/** 가장 가까운 4종 (배경 사진 모드에서 프로젝트 비율을 고를 때) — 로그 비율 거리 */
export const nearestAspect = (ratio: number): MediaAspect => MEDIA_ASPECTS.reduce((best, a) => (Math.abs(Math.log(ratio / aspectRatio(a))) < Math.abs(Math.log(ratio / aspectRatio(best))) ? a : best), MEDIA_ASPECTS[0]!);

/**
 * Media Lab 장면으로 같은 그림이 나오지 않는 촬영 (재현 실험 · 보고): 직교 카메라(등각) · 기울기(roll) · "깨끗하게(Clean)" 재질(Media Lab 뷰어는 늘 Realistic) ·
 * 그림자 끔 · 투명 배경(Media Lab 바닥 그림자는 끌 수 없다) · 4종에 안 드는 "현재 화면" 비율. 그 밖에는 같은 그림이다. null = 다시 그릴 수 있다
 */
export function notReproducible(s: ShotSnapshot): string | null {
  if (s.camera.projection.kind !== 'perspective') return 'orthographic';
  if (Math.abs(s.camera.rollDeg) > 0.01) return 'roll';
  if (s.material !== 'realistic') return 'material';
  if (!s.look.shadow) return 'shadow-off';
  if (s.look.transparent) return 'transparent';
  if (!exactAspect(s)) return 'aspect';
  return null;
}

/**
 * 촬영의 빛 방위(look.azimuthDeg)를 Media Lab 환경의 방위로: 같은 월드 방향이 되게. 촬영은 정면(frontYawDeg, 모르면 0)에서 보는 가상 카메라 기준으로 방위를 재고
 * (photo-look lightAnchor), Media Lab은 지금 카메라 기준 + 영웅 각도 되돌림(lightShiftDeg)이다. 월드 방향 = 카메라 방위 + az + shift 이므로
 * az_media = az_photo + 촬영 기준 방위 − 카메라 방위 − shift. 수직으로 내려다보는 카메라(방위 없음)는 Media Lab이 방위 0으로 본다. 결과는 -180..180
 */
export function lightAzimuthFor(azPhotoDeg: number, camera: Pick<CameraPose, 'position' | 'target'>, frontYawDeg: number | null, heroDeg: number): number {
  const anchor = frontYawDeg ?? 0; // = lightAnchor(frontYawDeg)의 방위 (정면 정보가 없으면 모델 기본 축)
  const camAz = cameraAzimuth(camera.position, camera.target);
  const shift = lightShiftDeg(camAz, heroDeg);
  return wrapAzimuth(azPhotoDeg + anchor - (camAz ?? 0) - shift);
}

/** 다시 그린 장면의 카메라 자세 · 환경. heroDeg = 이 프로젝트 장면의 영웅 각도 (media-scene heroAzimuth). 다시 그릴 수 없는 촬영이면 null */
export function rebuildLook(s: ShotSnapshot, heroDeg: number): { pose: CameraPose; environment: Environment } | null {
  if (notReproducible(s) || s.camera.projection.kind !== 'perspective') return null;
  const pose: CameraPose = { position: [...s.camera.position], target: [...s.camera.target], fov: s.camera.projection.fovDeg };
  const c = compileLook(s.look, s.material, s.model.frontYawDeg);
  const lighting = { ...c.mediaEnvironment.lighting, azimuthDeg: lightAzimuthFor(c.mediaEnvironment.lighting.azimuthDeg, pose, s.model.frontYawDeg, heroDeg) };
  return { pose, environment: { background: c.mediaEnvironment.background, lighting } };
}


// ── 장면 만들기 (순수): 촬영 → 이미지 프로젝트의 장면 그래프
export type PhotoSceneInput = {
  shot: ShotSnapshot; mode: 'rebuild' | 'backdrop'; aspect: MediaAspect;
  /** rebuild: 모델 파일 행 id · backdrop: 사진 파일 행 id */ assetId: string;
  /** backdrop: 촬영한 사진의 가로 / 세로 (비율이 프로젝트 비율과 다르면 잘리지 않게 fit) */ photoRatio: number | null;
  title: string | null; creator: string | null;
};

/**
 * 이미지 프로젝트의 처음 장면 그래프: rebuild = 모델 장면 하나 (카메라 자세 키프레임 하나 + 환경), backdrop = 사진 장면 하나 (촬영 PNG). 다시 그릴 수 없는 설정이면 rebuild는 null.
 * 새 프로젝트에서도 · 다시 촬영에서도 같은 함수를 쓴다 (다시 촬영은 이것의 assets · 장면만 가져다 쓴다)
 */
export function photoSnapshot(i: PhotoSceneInput): ProjectSnapshot | null {
  if (i.mode === 'rebuild') {
    const base = stillSnapshot({ aspect: i.aspect, photoAssetId: null, modelAssetId: i.assetId, title: i.title, creator: i.creator });
    const rb = rebuildLook(i.shot, heroAzimuth(base));
    if (!rb) return null;
    const scene: Scene = { ...base.scenes[0]!, environment: rb.environment,
      cameraTrack: { preset: null, options: { ...DEFAULT_CAMERA_OPTIONS, fov: rb.pose.fov }, keyframes: [{ targetId: CAMERA_TARGET, property: 'pose', frame: 0, value: rb.pose, easing: 'linear' }] } };
    return { ...base, scenes: [scene] };
  }
  const base = stillSnapshot({ aspect: i.aspect, photoAssetId: i.assetId, modelAssetId: null, title: i.title, creator: i.creator });
  const bg = backgroundOf(i.shot.look);
  const fits = i.photoRatio !== null && Math.abs(i.photoRatio - aspectRatio(i.aspect)) / aspectRatio(i.aspect) > ASPECT_TOLERANCE;
  const scene: Scene = { ...base.scenes[0]!, environment: { background: bg, lighting: base.scenes[0]!.environment.lighting }, ...(fits ? { mediaClip: { ...DEFAULT_MEDIA_CLIP, fit: 'fit' as const } } : {}) };
  return { ...base, scenes: [scene] };
}

/** 다시 촬영: 지금 프로젝트의 사진 장면(모델 또는 배경 사진)만 새것으로 바꾼다. 글자 · 얹은 그림 · 보정 · 후처리 · 이름 · 로고는 그대로 (장면 id · 길이도) */
export function swapPhoto(old: ProjectSnapshot, next: ProjectSnapshot): ProjectSnapshot {
  const o = old.scenes[0]!; const n = next.scenes[0]!;
  const used = new Set(o.assetRefs);
  const kept: AssetRef[] = old.assets.filter((a) => !used.has(a.id));
  return { ...old, assets: [...next.assets, ...kept], scenes: [{ ...n, environment: o.environment.backgroundImage ? { ...n.environment, backgroundImage: o.environment.backgroundImage } : n.environment, id: o.id, name: o.name, order: o.order, startFrame: o.startFrame, durationFrames: o.durationFrames }] };
}

/**
 * 어떻게 시작할까 (순수): rebuild가 되면 mode rebuild, 아니면 backdrop + 까닭. 사진 파일이 없는데 다시 그릴 수도 없으면 null (IMAGE_MISSING).
 * 까닭의 우선순위: 모델 접근 불가(unavailable) → 버전이 바뀜(model_changed) → 재현 불가(not_reproducible · 설정이 꺼진 것 포함). projectAspect = 다시 촬영일 때 지금 프로젝트의 비율
 */
export function decideMode(s: { shot: ShotSnapshot; hasFile: boolean; revisionId: string | null; revisionReady: boolean; currentRevisionId: string | null }, o: { rebuildDefault?: boolean; projectAspect?: MediaAspect } = {}): { mode: PhotoSourceMode; reason?: PhotoSourceReason } | null {
  const on = o.rebuildDefault ?? PHOTO_IMAGE_PROJECT_CONFIG.rebuildDefault;
  let reason: PhotoSourceReason | null = null;
  if (!s.revisionId || !s.revisionReady || !s.currentRevisionId) reason = 'unavailable';
  else if (s.revisionId !== s.currentRevisionId) reason = 'model_changed';
  else if (!on || notReproducible(s.shot) || (o.projectAspect && exactAspect(s.shot) !== o.projectAspect)) reason = 'not_reproducible';
  if (!reason) return { mode: 'rebuild' };
  return s.hasFile ? { mode: 'backdrop', reason } : null;
}

