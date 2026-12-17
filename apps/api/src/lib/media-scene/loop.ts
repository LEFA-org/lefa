// Infinite Loop (템플릿 개편 S4): 6초 루프의 장면 · 이음새 검사 · 음악 맞춤. 순수 — 템플릿 엔진(templates.ts) · 품질 점검 · 화면이 같이 쓴다.
// 원칙: 끝 프레임(D − 1)에서 다음 바퀴의 첫 프레임(0)으로 넘어갈 때의 변화가 평소 한 프레임의 변화와 같아야 한다 (loopSeam).
//  - Orbit: 카메라가 한 바퀴 — turnDeg = 360 · (D − 1) / D, linear. 끝 프레임의 방위각이 첫 프레임보다 한 칸(360 / D도) 모자라서 다음 프레임이 바로 첫 프레임이다. 고도 · 거리는 내내 같다 (카메라 호 없음)
//  - Expand & Collapse: 카메라는 고정. 부품이 벌어졌다 다시 붙는다 (기존 explode 트랙 — 시작 · 끝 프레임은 부품이 원래 자리: evaluate trackProgress)
//  - Build & Break: 카메라 고정. 앞 장면 Break = 완성 모델이 부서졌다 붙고, 뒤 장면 Build = 처음부터 다시 쌓는다 (explode → assemble). 시작 · 끝 모두 완성 모델이다
// 글자 없음. 엔딩 기본 끔 · 점검 예외는 템플릿 메타(templates.ts)가 말한다. 새 스키마 필드 없음 — Variant는 장면 모양으로 알아본다 (loopVariantOf)
import { LOOP_CONFIG, LOOP_VARIANTS, type LoopVariant } from '../media-loop-config';
import { DIRECTION_CONFIG } from '../media-direction-config';
import { assemblyMotionOf, evaluate, modelInfoOf, type EvalContext, type FrameState, type ModelInfo } from './evaluate';
import { createAnimationTrack, createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, sortedScenes, type AnimationTrack, type Bounds, type CameraPresetOptions, type Environment, type ProjectSnapshot, type Scene, type Track } from './schema';

export { LOOP_VARIANTS, LOOP_SHOWN_VARIANTS, type LoopVariant } from '../media-loop-config';
/** 모르는 값 · 다른 템플릿의 Variant 이름은 기본(Orbit)으로 — 템플릿을 바꿔도 남는 direction.motion.variant가 이 템플릿의 것이 아닐 수 있다 */
export const loopVariantFrom = (v: unknown): LoopVariant => ((LOOP_VARIANTS as readonly unknown[]).includes(v) ? (v as LoopVariant) : LOOP_CONFIG.defaultVariant);

/** 이 스냅샷의 Variant — 장면 모양으로 안다 (분해 트랙 = Expand & Collapse, 분해 · 조립 두 장면 = Build & Break, 나머지 = Orbit) */
export function loopVariantOf(s: Pick<ProjectSnapshot, 'scenes'>): LoopVariant {
  const sc = sortedScenes(s.scenes);
  if (sc.length >= 2 && sc[0]!.animationTracks.some((a) => a.kind === 'explode') && sc[1]!.animationTracks.some((a) => a.kind === 'assemble')) return 'build-break';
  if (sc.some((x) => x.animationTracks.some((a) => a.kind === 'explode'))) return 'expand-collapse';
  return 'orbit';
}

export type LoopBuild = { fps: number; totalFrames: number; modelId: string; environment: Environment; variant: LoopVariant; seed: number; hasBuildSteps: boolean; model?: ModelInfo | null };
const names: Record<LoopVariant, string[]> = { orbit: ['Orbit'], 'expand-collapse': ['Expand and collapse'], 'build-break': ['Break', 'Build'] };
/** Variant의 장면 이름 (카드 · 편집기가 읽는다) */
export const loopSceneNames = (v: LoopVariant): readonly string[] => names[v];

/** 루프의 장면들 (한 번에 이어 붙인 것: 첫 장면 시작 0, 마지막 장면 끝 = totalFrames) */
export function buildLoopScenes(o: LoopBuild): Scene[] {
  const D = Math.max(2, o.totalFrames);
  const base = { kind: 'model' as const, assetRefs: [o.modelId], environment: o.environment, mediaMotion: null, transition: { type: 'cut' as const, durationFrames: 0 } };
  const cam = (c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
  const still = (elevationDeg: number) => cam({ elevationDeg, turnDeg: 0, easing: 'linear' });
  const motion = assemblyMotionOf(o.model);
  const track = (id: string, kind: 'explode' | 'assemble', start: number, dur: number, extra: Partial<AnimationTrack> = {}): AnimationTrack =>
    createAnimationTrack({ id, kind, startFrame: start, durationFrames: dur, unit: motion.unit, seed: o.seed, ...extra });
  if (o.variant === 'orbit') {
    // 한 바퀴: 첫 프레임 방위각(영웅 각도) → 마지막 프레임 = 한 바퀴 − 한 칸. 이징은 linear, 고도는 내내 같다 (turntable 표시 · 카메라 호 없음)
    return [createScene({ ...base, id: 'scene-1', name: names.orbit[0]!, order: 0, startFrame: 0, durationFrames: D,
      cameraTrack: cam({ turnDeg: (LOOP_CONFIG.orbitSign * 360 * (D - 1)) / D, easing: 'linear', elevationDeg: DIRECTION_CONFIG.turntable.elevationDeg }) })];
  }
  if (o.variant === 'expand-collapse') {
    const E = LOOP_CONFIG.expand;
    return [createScene({ ...base, id: 'scene-1', name: names['expand-collapse'][0]!, order: 0, startFrame: 0, durationFrames: D, cameraTrack: still(E.elevationDeg),
      animationTracks: [track('scene-1-anim-1', 'explode', 0, D, { direction: 'outward', distanceStuds: 24, distanceFit: E.distanceFit, easing: 'ease-in-out', spinDeg: E.spinDeg })] })];
  }
  const B = LOOP_CONFIG.buildBreak;
  const d1 = Math.min(D - 1, Math.max(1, Math.round(D * B.breakShare))); const d2 = D - d1;
  // 두 장면의 카메라가 같아야 이음새(Build의 끝 → Break의 처음)에서 크기가 튀지 않는다: 카메라는 분해 장면만 부품이 벌어지는 만큼 물러나 맞추니 (evaluate motionBounds)
  // 뒤 장면에도 마지막 프레임 하나에 같은 거리의 분해 트랙을 둔다 — 한 프레임짜리는 부품을 움직이지 않고 (p = 1) 구도만 같게 맞춘다
  const exp = { direction: 'outward' as const, distanceStuds: 24, distanceFit: B.distanceFit, easing: 'ease-in-out' as const, spinDeg: B.spinDeg };
  const steps = o.hasBuildSteps;
  return [
    createScene({ ...base, id: 'scene-1', name: names['build-break'][0]!, order: 0, startFrame: 0, durationFrames: d1, cameraTrack: still(B.elevationDeg),
      animationTracks: [track('scene-1-anim-1', 'explode', 0, d1, { ...exp, order: 'seeded' })] }),
    createScene({ ...base, id: 'scene-2', name: names['build-break'][1]!, order: 1, startFrame: d1, durationFrames: d2, cameraTrack: still(B.elevationDeg),
      animationTracks: [
        track('scene-2-anim-1', 'assemble', 0, d2, { ...motion, order: steps ? 'build-step' : 'bottom-up', distanceStuds: 40, easing: 'ease-out', dimOthers: 0.6 }),
        track('scene-2-fit', 'explode', d2 - 1, 1, { ...exp, name: 'Camera fit', order: 'seeded' }),
      ] }),
  ];
}

// ── 이음새 ──
export type LoopSeam = {
  /** 이음새(끝 프레임 → 첫 프레임)의 변화 · 평소 한 프레임 변화(중앙값) — 모델 상자 대각선에 대한 비율. ratio = seam / step */
  seam: number; step: number; ratio: number; max: number;
  /** ratio가 max 이하이거나, 이음새가 거의 움직이지 않으면 true */
  ok: boolean;
};
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const DIAG = (m: ModelInfo | null | undefined) => { const b = m?.bounds; return b ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1 : 1; };

/**
 * 두 프레임의 차이 (0 = 같은 그림): 카메라 위치 · 바라보는 점 · 시야각 + 움직이는 부품(가장 많이 어긋난 부품 하나), 전부 모델 상자 대각선에 대한 비율.
 * 부품 하나가 사라지거나 나타나면 상자 대각선의 절반만큼 어긋난 것으로 본다. 사진 장면 · 카메라 없는 프레임은 0
 */
export function frameDelta(a: FrameState, b: FrameState, diag: number): number {
  let d = 0;
  if (a.camera && b.camera) d += (dist(a.camera.position, b.camera.position) + dist(a.camera.target, b.camera.target)) / diag + Math.abs(a.camera.fov - b.camera.fov) / 100;
  if (a.model && b.model) {
    let part = 0;
    const ids = new Set([...Object.keys(a.model.instances), ...Object.keys(b.model.instances)]);
    for (const id of ids) {
      const x = a.model.instances[id], y = b.model.instances[id];
      const ox = x?.offset ?? [0, 0, 0], oy = y?.offset ?? [0, 0, 0];
      const vis = (x?.visible ?? true) === (y?.visible ?? true) ? 0 : 0.5;
      part = Math.max(part, dist(ox, oy) / diag + vis);
    }
    d += part;
  }
  return d;
}

const median = (xs: number[]) => { const s = [...xs].sort((p, q) => p - q); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : 0; };

/**
 * 루프 이음새: 프레임 D − 1 → 0의 변화가 평소 한 프레임 변화의 seamMaxRatio배 이하인가 (평소 = 한 프레임씩 넘어가는 모든 변화의 중앙값 — 장면을 가르는 컷 하나가 평소 값을 키우지 않게).
 * 평소 변화가 0이면(아무것도 움직이지 않는다) 이음새도 거의 움직이지 않을 때만 통과. 같은 입력이면 같은 결과 — 미리보기 · 내보내기 · 점검이 모두 evaluate를 쓰니 같은 판단이다.
 * ctx.models가 없으면 카메라만 잰다 (부품은 모델 정보가 있어야 움직이는 것을 안다). 프레임이 둘 미만이면 null
 */
export function loopSeam(s: ProjectSnapshot, ctx: EvalContext = {}): LoopSeam | null {
  const D = s.durationFrames;
  if (D < 3) return null;
  const sc = sortedScenes(s.scenes).find((x) => x.kind === 'model');
  const model = sc ? ctx.models?.[sc.assetRefs[0] ?? ''] ?? null : null;
  const diag = DIAG(model);
  const frames: FrameState[] = [];
  for (let f = 0; f < D; f++) { const st = evaluate(s, f, ctx); if (!st) return null; frames.push(st); }
  const steps = frames.slice(1).map((st, i) => frameDelta(frames[i]!, st, diag));
  const seam = frameDelta(frames[D - 1]!, frames[0]!, diag);
  const step = median(steps);
  const max = LOOP_CONFIG.seamMaxRatio;
  const ratio = step > LOOP_CONFIG.seamStillEpsilon ? seam / step : seam > LOOP_CONFIG.seamStillEpsilon ? Infinity : 0;
  return { seam, step, ratio, max, ok: ratio <= max };
}

/** loopSeam을 모델 정보 대신 모델 상자(bounds)만 아는 곳(내보내기 화면 · 품질 점검)에서: 카메라 구도는 같고, 부품이 움직이는 모습은 모델 정보가 있어야 안다 */
export function loopSeamIn(s: ProjectSnapshot, o: { bounds?: Bounds | null; models?: Record<string, ModelInfo> }): LoopSeam | null {
  const sc = sortedScenes(s.scenes).find((x) => x.kind === 'model' && x.assetRefs[0]);
  return loopSeam(s, { models: o.models ?? (sc && o.bounds ? { [sc.assetRefs[0]!]: modelInfoOf(o.bounds, []) } : {}) });
}

/**
 * 음악을 루프 길이에 맞춘다 (단순하게): 루프보다 길면 자르고, 짧은 파일은 처음부터 되풀이해 채우고(Clip.loop의 기본값 — 음악 클립은 loop를 끄지 않는 한 되풀이한다), 끝에서 소리를 줄이지 않는다 (줄이면 이음새가 들린다). 음악 클립이 없으면 같은 배열
 */
export function fitLoopMusic(tracks: readonly Track[], totalFrames: number): Track[] {
  return tracks.map((t) => (t.type !== 'audio' ? t : { ...t, clips: t.clips.map((c) => {
    const d = Math.min(c.durationFrames, totalFrames); const start = Math.max(0, Math.min(c.startFrame, totalFrames - d));
    return { ...c, startFrame: start, durationFrames: d, outFrame: c.inFrame + d, fadeInFrames: 0, fadeOutFrames: LOOP_CONFIG.audio.fadeOutFrames };
  }) }));
}
