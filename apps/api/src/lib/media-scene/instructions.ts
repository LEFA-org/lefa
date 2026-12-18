// Instructions Promo (템플릿 개편 S13 · 계약서 3장 ⑦): 설명서를 알리는 15초 영상. 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다.
//
// 구성: Hero(가장 매력적인 완성 모델) → Detail(주요 디테일) → Build(실제 조립 과정의 일부) → Cover(작품 표지) → Facts(부품 수 · 크기) → Closing(완성 모델 + 끝맺는 문구).
// 원칙: 실제로 있는 정보만 보인다. 조립 단계가 없으면 Build, 표지 사진이 없으면 Cover, 부품 수 · 크기를 모르면 Facts 구간을 그 시간만큼의 디테일 컷으로 바꾼다 (지어낸 조립 · 지어낸 숫자를 보이지 않는다).
// 설명서 PDF 쪽 그림 · 쪽 수는 저장돼 있지 않아 쓰지 않는다 (PDF 파일만 있고 쪽을 그림으로 만들지 않는다).
// 새 스키마 필드 없음: 기존 프리셋 카메라(orbit · focus · dolly) · assemble 트랙(targetIds = 마지막 단계들) · 사진 장면(mediaMotion)만 쓴다. 숫자는 모두 ../media-instructions-config (TBD)
import { INSTRUCTIONS_CONFIG as C, INSTRUCTIONS_DEFAULT_CTA } from '../media-instructions-config';
import { CHECK_CONFIG, DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { cinematicSpots } from './cinematic';
import { focusOptions, type DetailGroup } from './director';
import type { ModelInfo } from './evaluate';
import { protectInfo, protectLast } from './ending';
import { createAnimationTrack, createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, minSceneFrames, secondsToFrames, type CameraPreset, type CameraPresetOptions, type MediaAspect, type MediaBackground, type Scene } from './schema';

/** 장면 역할 */
export const INSTRUCTIONS_ROLES = ['hero', 'detail', 'build', 'cover', 'facts', 'closing'] as const;
export type InstructionsRole = (typeof INSTRUCTIONS_ROLES)[number];
/** 장면 이름 (영어 = 번역 키) */
export const INSTRUCTIONS_SCENE_NAMES = { hero: 'Hero', detail: 'Close-up', build: 'Build', cover: 'Cover', facts: 'Facts', closing: 'Get the instructions' } as const;

/** 끝맺는 문구: 비었으면 기본, 길면 잘라 쓴다 (코드포인트 — 이모지가 둘로 잘리지 않게) */
export function instructionsCta(cta: string | null | undefined): string {
  const v = Array.from((cta ?? '').replace(/\s+/g, ' ').trim());
  return v.length ? v.slice(0, C.ctaMaxChars).join('') : INSTRUCTIONS_DEFAULT_CTA;
}

// ── 있는 정보 ──
/** 이 영상이 쓸 수 있는 정보 (장면 구성이 이것으로 정해진다) */
export type InstructionsFacts = {
  /** 실제 조립 단계로 일부를 보일 수 있다 (단계가 둘 이상) */
  build: boolean;
  /** 표지로 쓸 사진이 있다 */
  cover: boolean;
  /** 부품 수 · 크기 중 보일 것이 있다 */
  facts: boolean;
};

/**
 * 실제 조립 과정의 일부: 마지막 단계부터 거꾸로 부품 수의 C.build.share쯤 되도록 단계를 모은다 (적어도 한 단계, 한 장면에서 움직이는 부품은 C.build.maxParts까지 — 첫 단계가 이미 넘으면 그 단계만).
 * 앞 단계의 부품은 이미 놓여 있다 (조립 트랙은 targetIds만 움직인다). 조립 단계가 둘보다 적으면 null — 지어낸 순서를 보이지 않는다.
 * 첫 단계는 남긴다 (모든 부품이 날아오면 빈 무대로 시작한다)
 */
export function buildSlice(model: ModelInfo | null | undefined): { targetIds: string[]; steps: number[]; parts: number } | null {
  if (!model) return null;
  const per = new Map<number, number>();
  for (const i of model.instances) if (typeof i.step === 'number') per.set(i.step, (per.get(i.step) ?? 0) + 1);
  const steps = [...per.keys()].sort((a, b) => a - b);
  if (steps.length < 2) return null;
  const total = model.instances.length;
  const want = Math.max(1, Math.min(Math.round(total * C.build.share), C.build.maxParts));
  const picked: number[] = []; let parts = 0;
  for (let k = steps.length - 1; k >= 1; k--) { // 첫 단계(k = 0)는 놓아 둔다
    const n = per.get(steps[k]!)!;
    if (picked.length && parts + n > C.build.maxParts) break;
    picked.push(steps[k]!); parts += n;
    if (parts >= want) break;
  }
  picked.reverse();
  return { targetIds: picked.map((s) => `step:${s}`), steps: picked, parts };
}

// ── 구성 ──
/**
 * 컷 목록과 길이 (프레임): 정보가 없는 구간은 같은 시간의 디테일 컷으로 (Build → 디테일 둘 · Cover · Facts → 디테일 하나씩). 비율대로 나누고 끝점을 반올림해 합이 정확히 total.
 * 최소 길이 · 엔딩 목표 길이를 지킨다. 아주 짧으면 C.dropOrder 순서로 컷을 뺀다
 */
export function instructionsPlan(totalFrames: number, fps: number, has: InstructionsFacts): { role: InstructionsRole; frames: number }[] {
  const min = minSceneFrames(fps); const ending = secondsToFrames(ENDING_CONFIG.targetSeconds, fps); const S = C.seconds;
  type Cut = { role: InstructionsRole; s: number; filler?: 'build' | 'cover' | 'facts' };
  const cuts: Cut[] = [
    { role: 'hero', s: S.hero },
    ...Array.from({ length: C.detailCuts }, (): Cut => ({ role: 'detail', s: S.detail })),
    ...(has.build ? [{ role: 'build', s: S.build } as Cut] : Array.from({ length: Math.round(S.build / S.detail) }, (): Cut => ({ role: 'detail', s: S.detail, filler: 'build' }))),
    ...(has.cover ? [{ role: 'cover', s: S.cover } as Cut] : [{ role: 'detail', s: S.cover, filler: 'cover' } as Cut]),
    ...(has.facts ? [{ role: 'facts', s: S.facts } as Cut] : [{ role: 'detail', s: S.facts, filler: 'facts' } as Cut]),
    { role: 'closing', s: S.closing },
  ];
  let list = cuts;
  const fits = (n: number) => totalFrames >= n * min + Math.max(0, ending - min);
  for (const drop of C.dropOrder) {
    if (list.length <= 2 || fits(list.length)) break;
    const i = list.map((c) => c.role).lastIndexOf(drop); if (i >= 0) list = list.filter((_, j) => j !== i);
  }
  while (list.length > 2 && totalFrames < list.length * min) list = list.filter((_, j) => j !== list.length - 2); // 마지막 안전장치: Closing 앞의 컷부터
  const sum = list.reduce((n, c) => n + c.s, 0);
  let acc = 0; const ends = list.map((c) => { acc += c.s; return Math.round((acc / sum) * totalFrames); });
  const lens = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < lens.length; i++) while (lens[i]! < min) { const j = lens.indexOf(Math.max(...lens)); if (lens[j]! <= min) break; lens[j]!--; lens[i]!++; }
  // 글자가 있는 장면(Facts · Closing)은 점검 rhythm의 최소(2초)까지 — 10초 같은 짧은 영상에서 1초대가 되지 않게 (다른 장면에서 빌린다)
  const protectedLens = protectInfo(protectLast(lens, min, ending), list.map((c) => c.role === 'facts' || c.role === 'closing'), min, secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, fps), ending);
  return list.map((c, i) => ({ role: c.role, frames: protectedLens[i]! }));
}

// ── 장면 ──
export type InstructionsBuild = {
  fps: number; totalFrames: number; aspect: MediaAspect; background: MediaBackground; modelId: string; model: ModelInfo | null; seed: number;
  /** 표지로 쓸 사진 자산 id (없으면 표지 구간은 디테일 컷) */
  coverId: string | null;
  /** 부품 수 · 크기 중 보일 것이 있다 */
  facts: boolean;
  /** 고른 정면 (디테일 카메라가 모델 안으로 들어가는지 볼 때) */
  frontYawDeg?: number | null;
};
const FRONT = -DIRECTION_CONFIG.heroOffsetDeg;

/** 이 입력으로 쓸 수 있는 정보 */
export const instructionsFactsOf = (o: Pick<InstructionsBuild, 'model' | 'coverId' | 'facts'>): InstructionsFacts => ({ build: !!buildSlice(o.model), cover: !!o.coverId, facts: o.facts });

/** 장면들 (한 번에 이어 붙인 것: 첫 장면 시작 0, 마지막 장면 끝 = totalFrames). 글자는 templates.ts가 역할을 보고 얹는다 */
export function instructionsScenes(o: InstructionsBuild): { scene: Scene; role: InstructionsRole }[] {
  const has = instructionsFactsOf(o);
  const plan = instructionsPlan(o.totalFrames, o.fps, has);
  const detailCount = plan.filter((p) => p.role === 'detail').length;
  const spots = cinematicSpots(o.model, detailCount);
  const slice = buildSlice(o.model);
  const environment: Scene['environment'] = { background: o.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const cam = (preset: CameraPreset, c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset, options: { ...DEFAULT_CAMERA_OPTIONS, fov: C.fov, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
  const orbit = (fill: number, elevationDeg: number, turnDeg: number, yawOffsetDeg: number, easing: CameraPresetOptions['easing'] = 'ease-in-out') => cam('orbit', { fill, elevationDeg, turnDeg, yawOffsetDeg, easing });
  /** 디테일: 후보가 있으면 focus (그쪽 방위 · 모델 밖으로 고도를 올린다), 없으면 컷마다 다른 쪽에서 전체 모델에 다가가는 dolly */
  const closeUp = (spot: DetailGroup | undefined, dur: number, k: number): Scene['cameraTrack'] => {
    if (!spot || !o.model) return cam('dolly', { fill: C.fill.close, elevationDeg: C.elevationDeg.detail, push: C.push.detail * 2, yawOffsetDeg: FRONT + C.fallbackYaw[k % C.fallbackYaw.length]!, easing: 'ease-out' });
    return { preset: 'focus', options: { ...focusOptions({ bounds: o.model.bounds }, spot, { camera: { motion: 'focus', yaw: 'spot', yawDeltaDeg: k % 2 ? -C.turn.detail : C.turn.detail, push: C.push.detail, elevationDeg: C.elevationDeg.detail } }, o.aspect, dur, o.frontYawDeg ?? null), fov: C.fov }, keyframes: [] };
  };
  let at = 0; let detail = 0;
  return plan.map(({ role, frames }, index) => {
    const base = { id: `scene-${index + 1}`, order: index, startFrame: at, durationFrames: frames, name: INSTRUCTIONS_SCENE_NAMES[role] as string, environment, transition: { type: 'cut' as const, durationFrames: 0 } };
    let scene: Scene;
    switch (role) {
      case 'hero': scene = createScene({ ...base, kind: 'model', assetRefs: [o.modelId], cameraTrack: orbit(C.fill.hero, C.elevationDeg.hero, -C.turn.hero, C.yaw.hero, 'ease-out') }); break;
      case 'detail': {
        const k = detail++;
        scene = createScene({ ...base, name: spots[k]?.name ?? INSTRUCTIONS_SCENE_NAMES.detail, kind: 'model', assetRefs: [o.modelId], cameraTrack: closeUp(spots[k], frames, k) });
        break;
      }
      case 'build': {
        // 마지막 단계들의 부품이 실제 단계 순서대로 붙는다 (앞 단계는 놓여 있다). 카메라는 위에서 약간 내려다보며 느리게 돈다
        const start = Math.round(C.build.from * (frames - 1)); const end = Math.max(start, Math.round(C.build.to * (frames - 1)));
        scene = createScene({
          ...base, kind: 'model', assetRefs: [o.modelId], cameraTrack: orbit(C.fill.build, C.elevationDeg.build, C.turn.build, C.yaw.build, 'linear'),
          animationTracks: [createAnimationTrack({ id: `${base.id}-anim-1`, kind: 'assemble', order: 'build-step', unit: 'part', direction: 'above', distanceStuds: C.build.distanceStuds, easing: 'ease-out', dimOthers: C.build.dimOthers, seed: o.seed,
            startFrame: start, durationFrames: end - start + 1, targetIds: slice?.targetIds ?? [], maxMovingParts: C.build.maxParts })],
        });
        break;
      }
      case 'cover':
        scene = createScene({ ...base, kind: 'media', assetRefs: o.coverId ? [o.coverId] : [], cameraTrack: { preset: null, options: { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target }, keyframes: [] }, mediaMotion: { zoomFrom: C.coverZoom.from, zoomTo: C.coverZoom.to, easing: 'ease-in-out' } });
        break;
      case 'facts': scene = createScene({ ...base, kind: 'model', assetRefs: [o.modelId], cameraTrack: orbit(C.fill.facts, C.elevationDeg.facts, C.turn.facts, C.yaw.facts) }); break;
      case 'closing': scene = createScene({ ...base, kind: 'model', assetRefs: [o.modelId], cameraTrack: orbit(C.fill.closing, C.elevationDeg.closing, C.turn.closing, C.yaw.closing, 'ease-out') }); break;
    }
    at += frames;
    return { scene, role };
  });
}
