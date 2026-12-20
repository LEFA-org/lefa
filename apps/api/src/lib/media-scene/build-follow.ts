// 조립 컷의 카메라 따라가기 (조립 미리보기): 턴테이블 카메라의 거리는 완성 모델 전체로 정해져, 바닥만 놓인 컷에서는 모델이 화면의 10 ~ 20%로 작게 떠 있었다.
// 조립 컷(턴테이블로 이어진 장면 중 build-step 조립이 있는 것)은 지금까지 놓인 부품에 맞춰 거리를 정하고 부품이 놓이는 만큼 서서히 물러난다 — 컷 2 · 3 · 4가 하나의 카메라로 이어진다.
//  · 거리 = 턴테이블 거리(방위각만의 함수) × 비율 z ≤ 1. 비율은 키프레임마다 (그 때까지 놓인 부품을 맞추는 거리) / (다 놓인 모델을 맞추는 거리), 위 끝은 1 (모델이 다 놓이면 예전 그대로),
//    아래 끝은 minDistanceRatio. 놓인 부품은 늘어나기만 하므로 키프레임은 한 칸 뒤의 부품을 맞춘다 — 사이 프레임의 부품은 앞 · 뒤 키프레임이 모두 담는다.
//  · 비율이 변하는 빠르기는 maxChangePerSecond까지 (앞 · 뒤로 번져 미리 물러난다): z[k] = max over j of raw[j] · e^(−변화율 · |t[k] − t[j]|). 놓이는 단계가 한꺼번에 불어도 카메라가 튀지 않고, 부품은 늘 화면 안이다 (z ≥ raw).
//  · 컷 사이는 같은 곡선이라 이어진다. 글자 있는 컷(완성 · 엔딩)은 따라가지 않는다 — 놓인 부품이 모델 전체가 되면 비율이 1이라 그대로 이어진다.
//  · 매끄럽게: 키프레임은 0.1초마다, 비율 z와 바라보는 점 target을 시간으로 번지게 해 속도가 키프레임마다 뚝뚝 바뀌지 않는다 (부품이 한꺼번에 놓여도 · 비율이 오르다 멈춰도 속도가 이어진다).
//    target은 삼각 평균 두 번 (smoothSeconds), 그 번진 자리에서 놓인 부품이 화면 안에 드는지 다시 재 모자라면 필요한 비율을 올린다.
//    z는 변화율을 제한한 뒤 zoomSmoothSeconds만큼 앞 · 뒤로 펼치고(dilate) 같은 폭으로 번지게 한다 — 번진 값은 펼친 값 이상이라 늘 z ≥ 필요한 비율이다.
// 평가 · 키프레임 굳히기 · 뷰포트가 모두 camera framing의 build를 읽는다 (evaluate cameraFraming) — 미리보기와 내보내기가 같다
import { DIRECTION_CONFIG } from '../media-direction-config';
import { STORY_CONFIG } from '../media-story-config';
import { DEFAULT_CAMERA_OPTIONS, sortedScenes, type Bounds, type ProjectSnapshot, type Box, type Scene, type Vec3 } from './schema';
import { add, contentBounds, fitToBox, projectBox, scale, silhouettePad, viewDir, type BuildFollow, type CameraFraming } from './camera';
import { safeZoneRect } from './text';
import { turntableArcAt } from './camera-arc';
import { chained } from './turntable';

const C = DIRECTION_CONFIG.buildFollow;
const DIO = STORY_CONFIG.diorama.camera;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Diorama(stepZoom) Build 장면의 모델 자리 — 9:16에서만, 안전영역 아래 UI 띠까지 써서 모델이 화면 가운데에 크게 온다. 다른 비율 · 다른 장면은 null (글자를 피한 자리 그대로) */
export function dioramaRegion(aspect: ProjectSnapshot['aspect'], sc: Pick<Scene, 'cameraTrack'>): Box | null {
  return aspect === '9:16' && (sc.cameraTrack.options.stepZoom ?? 0) > 0 ? { ...DIO.region } : null;
}

/**
 * 서브어셈블리 사이의 긴 쉼 (Diorama): 조립 트랙이 하나도 돌지 않는 틈 가운데 restSeconds 이상인 것 → [쉼이 시작하는 프레임, 다음 조립이 시작하는 프레임] (장면 안 프레임, 오름차순).
 * 처음 트랙 앞 · 마지막 트랙 뒤는 쉼이 아니다. 쉼이 서브어셈블리의 경계라 카메라는 쉼마다 물러났다가 다음 서브어셈블리에 다시 다가간다
 */
export function restGaps(sc: Pick<Scene, 'animationTracks'>, fps: number): [number, number][] {
  const iv = sc.animationTracks.filter((a) => a.kind === 'assemble').map((a): [number, number] => [a.startFrame, a.startFrame + a.durationFrames]).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = []; let end = iv[0]?.[1] ?? 0;
  for (const [s0, e0] of iv.slice(1)) { if (s0 > end && (s0 - end) / fps >= DIO.restSeconds) out.push([end, s0]); end = Math.max(end, e0); }
  return out;
}

/** 조립 컷인지: 턴테이블로 이어진 장면에 실제 단계 순서(build-step)의 조립이 있다 */
export const isBuildScene = (sc: Scene) => chained(sc) && sc.animationTracks.some((a) => a.kind === 'assemble' && a.order === 'build-step');

export type BuildFollowInput = {
  /** 모델 전체의 윤곽 상자 · 부품 (여유를 재는 데 쓴다) */
  bounds: Bounds;
  instances: readonly { transform?: readonly number[] | null }[];
  /** 장면의 모델 구도 (build 없이): 모델 자리 · 시작 방위각 · 맞출 상자 */
  framing: (scene: Scene) => CameraFraming;
  /** 장면 안 localFrame에서 제자리에 놓인 부품 (날아오는 중인 부품 · 아직 놓이지 않은 부품은 뺀다) */
  placed: (scene: Scene, localFrame: number) => readonly { transform?: readonly number[] | null }[];
};

/** 장면 하나의 키프레임 자리: 0, step, 2·step … 끝 (끝은 늘 남긴다) */
export function buildSampleFrames(durationFrames: number, fps: number): number[] {
  const last = Math.max(0, durationFrames - 1); const step = Math.max(1, Math.round(C.sampleSeconds * fps));
  const out: number[] = []; for (let f = 0; f < last; f += step) out.push(f);
  out.push(last); return out;
}

/**
 * 비율을 앞 · 뒤로 번지게 해 변화율을 제한한다 (시간순 한 줄). raw ≤ 1이면 결과도 ≤ 1이고 늘 raw 이상이다.
 * 뒤 → 앞은 "곧 커질 비율에 미리 가 있게", 앞 → 뒤는 "너무 빨리 다가가지 않게"
 */
export function limitRate(seconds: readonly number[], raw: readonly number[], perSecond: number): number[] {
  const z = [...raw];
  for (let k = 1; k < z.length; k++) z[k] = Math.max(z[k]!, z[k - 1]! * Math.exp(-perSecond * (seconds[k]! - seconds[k - 1]!)));
  for (let k = z.length - 2; k >= 0; k--) z[k] = Math.max(z[k]!, z[k + 1]! * Math.exp(-perSecond * (seconds[k + 1]! - seconds[k]!)));
  return z;
}

/** 시간으로 번지게 하는 삼각 평균 (반폭 half초, 가장자리는 있는 곳만 평균한다). 값들의 볼록 결합이라 가장 작은 값 아래로도 가장 큰 값 위로도 가지 않는다 */
export function blur(seconds: readonly number[], values: readonly number[], half: number): number[] {
  if (!(half > 0)) return [...values];
  return values.map((_, k) => {
    let sum = 0, w = 0;
    for (let j = k; j >= 0; j--) { const d = Math.abs(seconds[j]! - seconds[k]!); if (d >= half) break; const x = 1 - d / half; sum += x * values[j]!; w += x; }
    for (let j = k + 1; j < values.length; j++) { const d = Math.abs(seconds[j]! - seconds[k]!); if (d >= half) break; const x = 1 - d / half; sum += x * values[j]!; w += x; }
    return sum / w;
  });
}
/** 두 번 번지게 한 것 (삼각 두 번 = 곡선이 이어지고 기울기도 이어진다): 한 점의 값은 앞 · 뒤 2 × half초 안의 값에서만 온다 */
export const smooth = (seconds: readonly number[], values: readonly number[], half: number) => blur(seconds, blur(seconds, values, half), half);
/** 앞 · 뒤 radius초 안의 가장 큰 값 */
export function dilate(seconds: readonly number[], values: readonly number[], radius: number): number[] {
  return values.map((_, k) => {
    let m = values[k]!;
    for (let j = k - 1; j >= 0 && seconds[k]! - seconds[j]! <= radius; j--) m = Math.max(m, values[j]!);
    for (let j = k + 1; j < values.length && seconds[j]! - seconds[k]! <= radius; j++) m = Math.max(m, values[j]!);
    return m;
  });
}

/** 조립 컷마다의 따라가기 (장면 id → build). 조립 컷이 없으면 빈 지도 */
export function buildFollow(snapshot: ProjectSnapshot, input: BuildFollowInput): Map<string, BuildFollow> {
  const out = new Map<string, BuildFollow>();
  const scenes = sortedScenes(snapshot.scenes).filter(isBuildScene);
  // 부품 자리를 모르면(transform이 없다) 놓인 부분을 잴 수 없다 — 따라가지 않고 예전 구도 그대로
  if (!scenes.length || !input.instances.some((i) => i.transform && i.transform.length >= 15)) return out;
  const pad = silhouettePad(input.bounds, input.instances);
  // 모델이 다 놓인 윤곽 — 비율의 기준 (같은 방법으로 잰 윤곽끼리 견주니 다 놓이면 비율이 정확히 1이다)
  const whole = contentBounds(input.instances, pad, input.bounds)!;
  type Sample = { scene: Scene; frame: number; seconds: number; raw: number; target: Vec3 };
  // 이어진 조립 컷끼리 한 줄로 번지게 한다 (사이에 다른 컷이 끼면 따로)
  const runs: Scene[][] = [];
  for (const sc of scenes) { const run = runs.at(-1); const prev = run?.at(-1); if (run && prev && prev.startFrame + prev.durationFrames === sc.startFrame) run.push(sc); else runs.push([sc]); }
  for (const run of runs) {
    // Diorama(stepZoom): 거리 · 바라보는 점을 더 빨리 따라간다 (다가갔다 물러나는 박자가 번져 사라지지 않게)
    const closeRun = run.some((sc) => (sc.cameraTrack.options.stepZoom ?? 0) > 0);
    const half = (closeRun ? DIO.smoothSeconds : C.smoothSeconds) / 2;
    const zoomSmooth = closeRun ? DIO.zoomSmoothSeconds : C.zoomSmoothSeconds; const maxChange = closeRun ? DIO.maxChangePerSecond : C.maxChangePerSecond;
    const samples: Sample[] = [];
    const dirs: Vec3[] = []; const hulls: Bounds[] = []; const outers: (Bounds | null)[] = []; const fits: number[] = []; const fovs: number[] = []; const areas: Box[] = [];
    // 장면마다 키프레임 자리에서 놓인 부품 (한 번만 잰다 — 놓인 부품은 늘어나기만 한다)
    const placedBy = new Map<Scene, ReturnType<BuildFollowInput['placed']>[]>();
    for (const sc of run) { const fr = buildSampleFrames(sc.durationFrames, snapshot.fps); placedBy.set(sc, fr.map((lf) => input.placed(sc, lf))); }
    // 놓인 부품이 아직 없는 처음 키프레임은 처음으로 놓인 부품의 윤곽을 따라간다. 한 칸 뒤까지 놓인 부품 (사이 프레임의 부품은 앞 · 뒤 키프레임이 모두 담는다)
    const placedHull = (sc: Scene, i: number) => { const pl = placedBy.get(sc)!; return contentBounds(pl[i + 1] ?? pl[i]!, pad, input.bounds); };
    const firstHull = run.flatMap((sc) => placedBy.get(sc)!.map((_, i) => placedHull(sc, i))).find((h): h is Bounds => !!h) ?? input.bounds;
    // 지금 놓이는 부품 (stepFocus — Build Story): 앞 · 뒤 focusWindowSeconds 사이에 새로 놓이는 부품. 비어 있으면(묶음 사이의 쉼) 마지막으로 놓인 부품이 이어 간다
    let lastNow: ReturnType<BuildFollowInput['placed']> = [];
    let lastClose: ReturnType<BuildFollowInput['placed']> = [];
    for (const sc of run) {
      lastClose = []; const gaps = restGaps(sc, snapshot.fps);
      const o = { ...DEFAULT_CAMERA_OPTIONS, ...sc.cameraTrack.options };
      const f = input.framing(sc);
      const R = f.region ?? safeZoneRect(snapshot.aspect); const S = f.reference ?? safeZoneRect(snapshot.aspect);
      const fill = o.fill ?? DIRECTION_CONFIG.fill.target; const last = Math.max(1, sc.durationFrames - 1);
      const cap = Math.max(fill, DIRECTION_CONFIG.fill.regionMax);
      const frames = buildSampleFrames(sc.durationFrames, snapshot.fps);
      const pl = placedBy.get(sc)!;
      const focusW = Math.max(0, Math.min(1, o.stepFocus ?? 0)); const win = Math.max(1, Math.round(STORY_CONFIG.camera.focusWindowSeconds / C.sampleSeconds));
      const zoomW = clamp01(o.stepZoom ?? 0);
      frames.forEach((lf, i) => {
        const hull = placedHull(sc, i);
        const az = (f.azimuthDeg ?? 35) + o.turnDeg * (lf / last);
        const dir = viewDir(az, o.elevationDeg + turntableArcAt(f.turntable, az).elevation); // 카메라 호(camera-arc)와 같은 고도 — 카메라 거리는 camera.ts가 호의 거리 곱을 더한다 (≥ 1이라 놓인 부품은 자리 안)
        const fit = (b: Bounds, shadow?: CameraFraming["shadow"]) => fitToBox(b, dir, o.fov, snapshot.aspect, { fill, region: R, reference: S, shadow });
        const wholeFit = fit(whole).distance; let h = hull ?? firstHull;
        let ratio = hull ? fit(hull).distance / wholeFit : 0;
        let tgt: Vec3 = fit(h, f.shadow).pose.target;
        let minRatio: number = C.minDistanceRatio; let closeHere = false;
        if (zoomW > 0) {
          // Diorama: 지금 만드는 서브어셈블리(마지막 쉼이 끝난 뒤 놓인 부품 + 곧 놓일 부품)에 다가가고, 서브어셈블리 사이의 쉼에서는 놓인 부품 전체가 보이게 물러난다
          // 서브어셈블리 안에서도 가장 최근 recentSeconds 동안 놓인 부품 둘레로 좁힌다 (넓게 걸친 서브어셈블리에서도 지금 놓는 자리에 다가간다)
          const segStart = gaps.filter((g) => g[1] <= lf).at(-1)?.[1] ?? 0; const recentFrom = Math.max(segStart, lf - Math.round(DIO.recentSeconds * snapshot.fps));
          const j = Math.max(0, frames.findIndex((x) => x >= recentFrom));
          const before = new Set(pl[j]!);
          const recent = (pl[Math.min(pl.length - 1, i + 1 + win)] ?? []).filter((p) => !before.has(p));
          if (recent.length) lastClose = recent;
          const closeHull = lastClose.length ? contentBounds(lastClose, pad, input.bounds) : null;
          if (closeHull && hull && !gaps.some((g) => lf >= g[0] && lf < g[1])) {
            closeHere = true; minRatio = DIO.minRatio;
            ratio = ratio + (fit(closeHull).distance / wholeFit - ratio) * zoomW; h = closeHull;
            const to = fit(closeHull, f.shadow).pose.target; tgt = [0, 1, 2].map((a) => tgt[a]! + (to[a]! - tgt[a]!) * Math.max(focusW, zoomW)) as Vec3;
          }
        }
        if (focusW > 0 && !closeHere) {
          const before = new Set(pl[Math.max(0, i + 1 - win)]!);
          const now = (pl[Math.min(pl.length - 1, i + 1 + win)] ?? []).filter((p) => !before.has(p));
          if (now.length) lastNow = now;
          const nowHull = lastNow.length ? contentBounds(lastNow, pad, input.bounds) : null;
          if (nowHull) {
            // 지금 놓이는 부품 쪽으로 옮기되, 모델 전체 거리에서도 놓인 부품이 자리 안에 들도록 (안 들면 반씩 줄인다)
            const to = fit(nowHull, f.shadow).pose.target; const A = { x: R.x + (R.w * (1 - cap)) / 2, y: R.y + (R.h * (1 - cap)) / 2, w: R.w * cap, h: R.h * cap };
            for (let w = focusW, n = 0; n < 4; w /= 2, n++) {
              const T: Vec3 = [0, 1, 2].map((a) => tgt[a]! + (to[a]! - tgt[a]!) * w) as Vec3;
              const b = projectBox({ position: add(T, scale(dir, wholeFit)), target: T, fov: o.fov }, h, snapshot.aspect);
              if (b && b.x >= A.x - 1e-9 && b.y >= A.y - 1e-9 && b.x + b.w <= A.x + A.w + 1e-9 && b.y + b.h <= A.y + A.h + 1e-9) { tgt = T; break; }
            }
          }
        }
        samples.push({ scene: sc, frame: lf, seconds: (sc.startFrame + lf) / snapshot.fps, raw: Math.min(1, Math.max(minRatio, ratio)), target: tgt });
        dirs.push(dir); hulls.push(h); outers.push(closeHere ? (hull ?? null) : null); fits.push(wholeFit); fovs.push(o.fov);
        areas.push({ x: R.x + (R.w * (1 - cap)) / 2, y: R.y + (R.h * (1 - cap)) / 2, w: R.w * cap, h: R.h * cap });
      });
    }
    const sec = samples.map((s) => s.seconds);
    // 바라보는 점: 시간으로 번지게 (놓이는 부품이 늘 때마다 윤곽 가운데가 옮겨 가는 것을 부드럽게)
    // Build Story(stepFocus): 카메라가 턴테이블 거리 대신 이 프레임 방위의 완성 모델 거리를 바닥으로 쓴다 (camera.ts floor)
    const focused = run.some((sc) => (sc.cameraTrack.options.stepFocus ?? 0) > 0);
    const target = [0, 1, 2].map((a) => smooth(sec, samples.map((s) => s.target[a]!), half));
    const tgt = (k: number): Vec3 => [target[0]![k]!, target[1]![k]!, target[2]![k]!];
    // 번진 자리에서 놓인 부품이 자리(region의 채움 상한) 안에 드는 가장 가까운 거리 비율: 모자라면 비율을 올린다
    const fitsAtT = (k: number, r: number, T: Vec3) => {
      const pos = add(T, scale(dirs[k]!, fits[k]! * r)); const A = areas[k]!;
      const b = projectBox({ position: pos, target: T, fov: fovs[k]! }, hulls[k]!, snapshot.aspect);
      if (!(!!b && b.x >= A.x - 1e-9 && b.y >= A.y - 1e-9 && b.x + b.w <= A.x + A.w + 1e-9 && b.y + b.h <= A.y + A.h + 1e-9)) return false;
      // Diorama: 다가가도 이미 놓인 부품은 화면 밖으로 잘리지 않는다 (글자 자리는 덮어도 된다 — 화면 가장자리 안쪽 frameMargin까지)
      const o = outers[k]; if (!o) return true;
      const all = projectBox({ position: pos, target: T, fov: fovs[k]! }, o, snapshot.aspect); const m = DIO.frameMargin;
      return !!all && all.x >= m && all.y >= m && all.x + all.w <= 1 - m && all.y + all.h <= 1 - m;
    };
    const fitsAt = (k: number, r: number) => fitsAtT(k, r, tgt(k));
    // 클래식은 완성 모델 거리(1)까지만. Diorama는 바라보는 점이 가까운 서브어셈블리에 가 있어서, 길쭉한 모델은 놓인 부품 전체를 담으려면 그보다 더 물러나야 할 수 있다
    const maxR = closeRun ? DIO.maxRatio : 1;
    const need = samples.map((s, k) => {
      if (fitsAt(k, s.raw)) return s.raw;
      if (!fitsAt(k, maxR)) return maxR;
      let lo = s.raw, hi = maxR; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (fitsAt(k, m)) hi = m; else lo = m; }
      return hi;
    });
    // 비율: 필요한 만큼 → 변화율 제한 → smoothSeconds만큼 앞 · 뒤로 펼친 뒤 같은 폭으로 번지게 (번진 값 ≥ 펼친 값 ≥ 필요한 값)
    const zoom = smooth(sec, dilate(sec, limitRate(sec, need, maxChange), zoomSmooth), zoomSmooth / 2);
    for (const sc of run) {
      const idx = samples.map((s, i) => (s.scene === sc ? i : -1)).filter((i) => i >= 0);
      out.set(sc.id, { frames: idx.map((i) => samples[i]!.frame), targets: idx.map(tgt), zoom: idx.map((i) => Math.min(maxR, zoom[i]!)), ...(focused ? { floor: idx.map((i) => fits[i]!) } : {}), ...(closeRun ? { exact: true as const } : {}) });
    }
  }
  return out;
}
