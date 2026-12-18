// Detail Edit (템플릿 개편 S12 · 계약서 3장 ④): 박자에 맞춘 9초 릴스 — 모델은 정지하고 카메라만 움직인다. 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다.
//
// 컷 구성: Hook(완성 모델 순간 노출) → Detail 1~3(0.75초 클로즈업) → Side pass(옆면을 낮게 통과) → Descent(위에서 내려오는 카메라) → Reveal(전체 공개) → Loop back(처음 프레임으로 이어짐).
// 효과는 둘만: Beat Sync(컷 시각을 박자 격자에 맞춘다 — detailPlan) + Whip Pan(컷 사이를 가로로 훑는 push 전환). 조립 · 분해 · 글자 장면은 없다 (작품 이름 · 부품 수 · 만든 이는 숨긴 글자 줄로만 둔다).
// 새 스키마 필드 없음: 카메라 프리셋(orbit · focus · dolly) + Hook · Loop back · Descent 세 컷의 굳힌 키프레임 + 전환 kind push. 효과음(S8)은 템플릿 기본 켬.
// 장면 최소 길이는 0.5초(SCENE_LIMITS.minSceneSeconds — 이 템플릿 때문에 1 → 0.5로 전역 변경). 숫자는 모두 ../media-detail-config (TBD)
import { DETAIL_CONFIG as C, DETAIL_ROLES, DETAIL_SLUG, type DetailRole } from '../media-detail-config';
import { DIRECTION_CONFIG } from '../media-direction-config';
import { TPLV3_SHELL_CONFIG } from '../media-tplv3-shell-config';
import { cameraAt, fitToBox, interpolatePose, length, sub, viewDir } from './camera';
import { cinematicSpots } from './cinematic';
import { heroAzimuth } from './direction';
import { focusOptions, type DetailGroup } from './director';
import { sceneCameraKeys, type ModelInfo } from './evaluate';
import { createScene } from './ops';
import { modelProfile } from './model-facts';
import { CAMERA_TARGET, DEFAULT_CAMERA_OPTIONS, maxTransitionFrames, editMinSceneFrames, secondsToFrames, sortedScenes, type CameraPose, type CameraPreset, type CameraPresetOptions, type Keyframe, type MediaAspect, type MediaBackground, type ProjectSnapshot, type Scene } from './schema';
import { safeZoneRect } from './text';
import { makeTransition } from './transition';

export { DETAIL_SLUG, DETAIL_ROLES, type DetailRole };
export const isDetailEdit = (slug: string | null | undefined): boolean => slug === DETAIL_SLUG;

/** 장면 이름 (영어 = 번역 키). 디테일은 "Detail n" 또는 클로즈업한 서브모델 이름 */
export const DETAIL_SCENE_NAMES = { hook: 'Hook', detail: 'Detail', side: 'Side pass', descent: 'Descent', reveal: 'Reveal', link: 'Loop back' } as const;

const FRONT = -DIRECTION_CONFIG.heroOffsetDeg; // 영웅 각도에서 본 정면의 방위

// ── 박자 격자 (Beat Sync) ──
/** 컷이 놓일 수 있는 간격 (프레임, 소수 가능 — 24fps에서 3.0 · 25fps에서 3.125 …): 박자 하나(60 / bpm초)를 perBeat칸으로 */
export const beatGridFrames = (fps: number, bpm: number = C.beat.bpm, perBeat: number = C.beat.perBeat): number => (fps * 60) / (bpm * perBeat);

/**
 * 컷 목록과 길이 (프레임): 기본 길이로 컷 끝을 정하고 박자 격자에 반올림한 뒤, 컷마다 장면 최소 길이를 지킨다. 합은 정확히 totalFrames.
 * 디테일 컷 수가 줄면(details < maxDetails) 그만큼 뺀 시간이 비율로 모든 컷에 나뉜다
 */
export function detailPlan(totalFrames: number, fps: number, details: number = C.maxDetails, grid: number = beatGridFrames(fps)): { role: DetailRole; frames: number }[] {
  const k = Math.max(0, Math.min(C.maxDetails, details));
  const roles: DetailRole[] = ['hook', ...Array.from({ length: k }, () => 'detail' as const), 'side', 'descent', 'reveal', 'link'];
  const secs = roles.map((r) => C.seconds[r]); const sum = secs.reduce((a, b) => a + b, 0);
  const min = editMinSceneFrames(fps); const n = roles.length;
  let acc = 0;
  const ends = secs.map((x, i) => {
    acc += x; if (i === n - 1) return totalFrames;
    const raw = (acc / sum) * totalFrames;
    return Math.round(grid > 0 ? Math.round(raw / grid) * grid : raw);
  });
  // 컷마다 최소 길이: 앞에서부터 올리고 뒤에서부터 내린다 (마지막 끝은 totalFrames 그대로)
  for (let i = 0; i < n - 1; i++) ends[i] = Math.max(ends[i]!, (i ? ends[i - 1]! : 0) + min);
  for (let i = n - 2; i >= 0; i--) ends[i] = Math.min(ends[i]!, ends[i + 1]! - min);
  return roles.map((role, i) => ({ role, frames: ends[i]! - (i ? ends[i - 1]! : 0) }));
}

// ── 장면 ──
export type DetailBuild = {
  fps: number; totalFrames: number; aspect: MediaAspect; background: MediaBackground; modelId: string; model: ModelInfo | null;
  /** 고른 정면 (디테일 카메라가 모델 안으로 들어가는지 볼 때) */
  frontYawDeg?: number | null;
};

/**
 * 장면들 (한 번에 이어 붙인 것: 첫 장면 시작 0, 마지막 장면 끝 = totalFrames). 글자는 templates.ts가 Reveal 장면에만 (숨긴 줄로) 얹는다.
 * Hook · Loop back · Descent의 카메라는 모델 정보가 있을 때만 withDetailCamera가 굳힌다 (없으면 프리셋)
 */
export function detailEditScenes(o: DetailBuild): Scene[] {
  const spots = cinematicSpots(o.model, C.maxDetails);
  const plan = detailPlan(o.totalFrames, o.fps, C.maxDetails);
  const profile = modelProfile(o.model);
  const wide = (profile?.aspect.widthToHeight ?? 1) >= C.turn.side.wideAspect;
  // 추천 Mood(Midnight)의 빛을 처음부터 입혀 둔다 — 사람이 Mood를 바꾸면 look-motion이 이 모습에서 다시 칠한다 (Pure · Motorsport)
  const environment: Scene['environment'] = { background: o.background, lighting: { ...TPLV3_SHELL_CONFIG.atmosphere.midnight!.lighting } };
  const cam = (preset: CameraPreset, c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset, options: { ...DEFAULT_CAMERA_OPTIONS, fov: C.fov, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
  const orbit = (fill: number, elevationDeg: number, turnDeg: number, yawOffsetDeg: number, easing: CameraPresetOptions['easing'] = 'ease-in-out') => cam('orbit', { fill, elevationDeg, turnDeg, yawOffsetDeg, easing });
  /** 클로즈업: 후보가 있으면 focus (그쪽 방위로, 모델 밖으로 고도를 올린다 — director focusOptions), 없으면 전체 모델에 다가가는 dolly */
  const closeUp = (spot: DetailGroup | undefined, dur: number, turn: number): Scene['cameraTrack'] => {
    if (!spot || !o.model) return cam('dolly', { fill: C.fill.close, elevationDeg: C.elevationDeg.detail, push: C.push.detail * 2, yawOffsetDeg: FRONT + 20, easing: 'ease-out' });
    return { preset: 'focus', options: { ...focusOptions({ bounds: o.model.bounds }, spot, { camera: { motion: 'focus', yaw: 'spot', yawDeltaDeg: turn, push: C.push.detail, elevationDeg: C.elevationDeg.detail } }, o.aspect, dur, o.frontYawDeg ?? null), fov: C.fov }, keyframes: [] };
  };
  // Hook · Loop back: 같은 속도로 같은 쪽(−)으로 도는 두 장면 — Loop back이 Hook의 시작 방위에서 한 칸 모자란 곳에서 끝나서 다음 프레임이 곧 첫 프레임이다
  const step = C.loopDegPerSec / o.fps;
  let at = 0; let detail = 0;
  return plan.map(({ role, frames }, index): Scene => {
    const base = { id: `scene-${index + 1}`, order: index, startFrame: at, durationFrames: frames, kind: 'model' as const, assetRefs: [o.modelId], mediaMotion: null, environment };
    let cameraTrack: Scene['cameraTrack']; let name: string = DETAIL_SCENE_NAMES[role];
    switch (role) {
      case 'hook': cameraTrack = orbit(C.fill.hook, C.elevationDeg.hook, -step * (frames - 1), C.yaw.hook, 'linear'); break;
      case 'detail': {
        const n = detail++; const spot = spots[n];
        cameraTrack = closeUp(spot, frames, n % 2 ? -C.turn.detail : C.turn.detail);
        name = spot?.name ?? `${DETAIL_SCENE_NAMES.detail} ${n + 1}`;
        break;
      }
      case 'side': {
        // 옆면(정면 + 90°) 가운데를 중심으로 낮게 지나간다 — 가로로 긴 모델은 넓게, 키 큰 모델은 좁게
        const turn = wide ? C.turn.side.wide : C.turn.side.narrow;
        cameraTrack = orbit(C.fill.side, C.elevationDeg.side, turn, FRONT + 90 - turn / 2); break;
      }
      case 'descent': cameraTrack = orbit(C.fill.descent, 55, 30, FRONT + 135); break; // 모델 정보가 없을 때의 대신 (있으면 withDetailCamera가 굳힌다)
      case 'reveal': cameraTrack = orbit(C.fill.reveal, C.elevationDeg.reveal, -C.turn.reveal, C.yaw.reveal, 'ease-out'); break;
      case 'link': cameraTrack = orbit(C.fill.link, C.elevationDeg.link, -step * (frames - 1), C.yaw.hook + step * frames, 'linear'); break;
    }
    // Whip Pan: Loop back을 뺀 모든 컷의 들어오는 전환 (같은 방향 push) — 한 영상에 전환은 이 하나뿐이다. 앞 장면 · 이 장면의 절반을 넘지 않는다 (Loop back은 하드 컷으로 이어진다)
    const prev = plan[index - 1]?.frames ?? frames;
    const whip = index > 0 && role !== 'link' ? Math.max(1, Math.min(secondsToFrames(C.whip.seconds, o.fps), Math.floor(frames / 2), Math.floor(prev / 2), maxTransitionFrames(o.fps))) : 0;
    const transition = whip ? makeTransition('push', whip, 'left') : { type: 'cut' as const, durationFrames: 0 };
    at += frames;
    return createScene({ ...base, name, cameraTrack, transition });
  });
}

// ── 굳히는 카메라: Hook · Loop back (같은 거리) · Descent (위에서 내려옴) ──
const azElOf = (p: CameraPose): { az: number; el: number } => {
  const v = sub(p.position, p.target); const d = Math.max(1e-9, length(v));
  return { az: (Math.atan2(v[0], v[2]) * 180) / Math.PI, el: (Math.asin(Math.max(-1, Math.min(1, v[1] / d))) * 180) / Math.PI };
};
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const keyOf = (frame: number, value: CameraPose): Keyframe => ({ targetId: CAMERA_TARGET, property: 'pose', frame, value, easing: 'linear' });
const withCamera = (s: ProjectSnapshot, id: string, keyframes: Keyframe[]): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, cameraTrack: { ...x.cameraTrack, keyframes } } : x)) });

/**
 * 모델 정보로 세 컷의 카메라를 굳힌다 (프리셋은 컷마다 자기 방위 범위로 거리를 맞추고 고도가 일정해서 아래 둘을 못 만든다):
 *  - Hook · Loop back: 같은 고도 · 채우는 비율 · 거리(두 컷의 방위 범위 전체에서 가장 먼 거리)로, 방위각이 같은 속도로 이어진다. 그래서 마지막 프레임 다음이 곧 첫 프레임 — 이음새가 평소 한 칸과 같다
 *    (프리셋이면 컷마다 자기 구간의 거리를 맞춰 모델이 길쭉할수록 두 컷의 크기가 어긋난다. Feel이 도는 각을 곱해도 이 컷은 그대로다)
 *  - Descent: 고도 descentFrom°(거의 위)에서 Reveal의 처음 고도까지 내려오고, 방위는 Side pass가 끝난 방위에서 Reveal의 처음 방위로 가장 짧게 돈다.
 *    끝은 Reveal의 처음 자세로 이어 붙인다 (마지막 blendShare 구간에서 섞고 마지막 프레임은 정확히 그 자세)
 * 비율 · 모델 버전이 바뀌면 템플릿을 다시 적용해야 맞는다 (굳은 카메라는 비율을 따라가지 않는다). 모델 정보가 없으면 그대로 (프리셋)
 */
export function withDetailCamera(s: ProjectSnapshot, model: ModelInfo | null | undefined): ProjectSnapshot {
  if (!model || !isDetailEdit(s.templateSlug)) return s;
  const sc = sortedScenes(s.scenes); const find = (name: string) => sc.findIndex((x) => x.name === name);
  const bounds = model.bounds; const aspect = s.aspect; const region = safeZoneRect(aspect);
  let out = s;
  // Hook · Loop back
  const hook = sc[0]; const link = sc.at(-1);
  if (hook && link && hook !== link && hook.name === DETAIL_SCENE_NAMES.hook && link.name === DETAIL_SCENE_NAMES.link) {
    const step = C.loopDegPerSec / s.fps; const az0 = heroAzimuth(s) + C.yaw.hook; const el = C.elevationDeg.hook; const fill = C.fill.hook;
    const fit = (az: number, distance?: number) => fitToBox(bounds, viewDir(az, el), C.fov, aspect, { fill, region, ...(distance !== undefined ? { distance } : {}), lowerBias: DIRECTION_CONFIG.vertical.lowerBias });
    const lo = az0 - step * (hook.durationFrames - 1); const hi = az0 + step * link.durationFrames; const n = Math.max(2, Math.ceil(hi - lo));
    let D = 0; for (let i = 0; i <= n; i++) D = Math.max(D, fit(lerp(lo, hi, i / n)).distance);
    const keys = (len: number, azAt: (f: number) => number) => Array.from({ length: len }, (_, f) => keyOf(f, fit(azAt(f), D).pose)); // 프레임마다 (원호를 현으로 근사하지 않는다)
    out = withCamera(out, hook.id, keys(hook.durationFrames, (f) => az0 - step * f));
    out = withCamera(out, link.id, keys(link.durationFrames, (f) => az0 + step * (link.durationFrames - f)));
  }
  // Descent
  const i = find(DETAIL_SCENE_NAMES.descent); const prev = sc[i - 1]; const d = sc[i]; const next = sc[i + 1];
  if (i >= 1 && prev && d && next && d.kind === 'model') {
    const poseP = cameraAt(sceneCameraKeys(out, prev, bounds), prev.durationFrames - 1); const poseN = cameraAt(sceneCameraKeys(out, next, bounds), 0);
    if (poseP && poseN) {
      const from = azElOf(poseP); const to = azElOf(poseN);
      const azTo = from.az + ((((to.az - from.az) % 360) + 540) % 360) - 180; // 가장 짧은 쪽으로
      const last = Math.max(1, d.durationFrames - 1); const K = C.descent;
      const frames: number[] = []; for (let x = 0; x < last; x += K.keyEvery) frames.push(x); frames.push(last);
      out = withCamera(out, d.id, frames.map((x) => {
        const p = x / last; const e = smooth(p);
        const mine = fitToBox(bounds, viewDir(lerp(from.az, azTo, e), lerp(C.elevationDeg.descentFrom, to.el, e)), C.fov, aspect, { fill: lerp(C.fill.descent, C.fill.reveal, e), region }).pose;
        return keyOf(x, x === last ? poseN : interpolatePose(mine, poseN, smooth((p - (1 - K.blendShare)) / K.blendShare)));
      }));
    }
  }
  return out;
}
