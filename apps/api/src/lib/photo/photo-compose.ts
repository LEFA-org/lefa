// 구도 추천 · 렌즈 · 접사 · 전체 보기 (PM-02 · 03 · 04). 순수 — 모델 상자 · 현재 카메라 · 프레임 비율만 받는다. 숫자는 photo-look-config.ts (TBD).
import { add, length, normalize, scale, sub } from '../media-scene/camera';
import type { Bounds, Vec3 } from '../media-scene/schema';
import {
  PHOTO_COMPOSITIONS, PHOTO_CONFIG, PHOTO_LENSES, type PhotoComposition, type PhotoLens,
} from './photo-look-config';
import { anglesOf, angleBetween, centerOf, dirOf, fitOrthographic, fitPerspective, modelPoints, type Margins } from './photo-frame';
import type { ShotCamera } from './shot-snapshot';

const wrap180 = (d: number) => { const w = ((((d + 180) % 360) + 360) % 360) - 180; return w === -180 ? 180 : w; };

// ── 정면 ──
export type FrontSource = 'given' | 'view' | 'last' | 'default';
export type FrontInput = {
  /** 변환본 · 사용자가 정한 정면 (카메라 방위) — 있으면 그대로 */
  frontYawDeg: number | null | undefined;
  /** 지금 카메라 (임시 정면은 현재 시선의 수평 방향) */
  position: Vec3; target: Vec3;
  /** 마지막으로 유효했던 정면(수직 시선일 때 쓴다) */
  lastValidYawDeg?: number | null;
};
/**
 * 정면 정하기 (PRD §2.1-2): 정보가 있으면 그것, 없으면 현재 시선의 수평 방향을 임시 정면으로, 수직으로 내려다보면 마지막 유효 방향, 그것도 없으면 모델 기본 축
 */
export function resolveFront(i: FrontInput): { yawDeg: number; source: FrontSource } {
  if (typeof i.frontYawDeg === 'number' && Number.isFinite(i.frontYawDeg)) return { yawDeg: wrap180(i.frontYawDeg), source: 'given' };
  const v = sub(i.position, i.target);
  const { azDeg, elDeg } = anglesOf(length(v) > 1e-9 ? v : [0, 0, 1]);
  if (length(v) > 1e-9 && Math.abs(elDeg) < PHOTO_CONFIG.compose.verticalViewDeg) return { yawDeg: wrap180(azDeg), source: 'view' };
  if (typeof i.lastValidYawDeg === 'number' && Number.isFinite(i.lastValidYawDeg)) return { yawDeg: wrap180(i.lastValidYawDeg), source: 'last' };
  return { yawDeg: PHOTO_CONFIG.defaultFrontYawDeg, source: 'default' };
}

// ── 추천 구도 ──
export type Composition = {
  id: PhotoComposition;
  /** 처음 보이는 3개(initial)인지, 요청 시 만드는 더보기(more)인지 */
  group: 'initial' | 'more';
  camera: ShotCamera;
  /** 가장자리 여백 (프레임 변의 비율, 가장 좁은 쪽) — 늘 minMargin 이상 */
  margin: number;
  margins: Margins;
  /** 현재 시점과의 각도 (도) */
  angleFromCurrentDeg: number;
  /** 현재 구도와 거의 같다 (후순위로 밀렸다) */
  similarToCurrent: boolean;
};
export type SuggestInput = {
  /** 모델 상자 (mm). hull이 있으면 그 윤곽으로 맞춘다 */
  bounds: Bounds;
  /** 프레임 비율 (가로 / 세로) — 화면비마다 다시 계산한다 */
  ratio: number;
  /** 지금 카메라 */
  current: { position: Vec3; target: Vec3 };
  /** 정면 (없으면 현재 시선으로 임시 정면) */
  frontYawDeg?: number | null;
  lastValidYawDeg?: number | null;
  /** 원근 후보의 세로 시야각 (기본: 표준 렌즈) */
  fovDeg?: number;
  /** 'initial' = 처음 3개만, 'all' = 6개 (더보기 요청) */
  upTo?: 'initial' | 'all';
};
export type Suggestions = { front: { yawDeg: number; source: FrontSource }; items: Composition[] };

const floorOf = (b: Bounds) => b.min[1];
const diagonal = (b: Bounds) => length(sub(b.max, b.min));

/**
 * 추천 구도 (PM-02): 사선 전경 · 낮은 시점 · 측면(처음 3개) + 위 · 후면 · 등각(더보기, 직교). 후보마다 카메라에 투영한 모델 경계 기준 각 변 최소 여백을 지키고(fitMargin),
 * 화면비마다 거리를 다시 맞춘다 (길거나 높은 모델도 안 잘린다). 현재 시점과 거의 같은 후보는 뒤로 보낸다 (그래도 목록에는 남는다) — 앞의 initialCount개가 처음에 렌더할 후보다.
 * 정면 정보가 없으면 현재 시선의 수평 방향을 임시 정면으로 (resolveFront). 정면이 바뀌면 이 함수만 다시 부르면 된다 (현재 카메라는 건드리지 않는다)
 */
export function suggestCompositions(i: SuggestInput): Suggestions {
  const C = PHOTO_CONFIG.compose;
  const front = resolveFront({ frontYawDeg: i.frontYawDeg, position: i.current.position, target: i.current.target, lastValidYawDeg: i.lastValidYawDeg });
  const fovDeg = Math.min(PHOTO_CONFIG.fovDeg.max, Math.max(PHOTO_CONFIG.fovDeg.min, i.fovDeg ?? PHOTO_CONFIG.lenses.standard.fovDeg));
  const pts = modelPoints(i.bounds); const center = centerOf(pts);
  const ratio = Math.max(0.05, i.ratio);
  const curDir = normalize(sub(i.current.position, i.current.target));
  const clearance = floorOf(i.bounds) + diagonal(i.bounds) * C.floorClearanceFrac;

  const make = (id: PhotoComposition): Omit<Composition, 'group'> => {
    const v = C.views[id]; const az = front.yawDeg + v.azOffsetDeg; let el = v.elevationDeg;
    const solve = (e: number) => {
      const dir = dirOf(az, e);
      return v.projection === 'orthographic'
        ? { dir, kind: 'orthographic' as const, fit: fitOrthographic({ points: pts, dir, ratio, margin: C.fitMargin, center }) }
        : { dir, kind: 'perspective' as const, fit: fitPerspective({ points: pts, dir, ratio, margin: C.fitMargin, center, fovDeg }) };
    };
    let s = solve(el);
    // 낮은 시점이 바닥 밑으로 내려가지 않게: 카메라 높이가 바닥 여유보다 낮으면 고도를 올려 다시 맞춘다
    for (let k = 0; k < 6 && s.fit.position[1] < clearance - 1e-6 && el < 89; k++) {
      el = Math.min(89, el + Math.max(0.25, ((clearance - s.fit.position[1]) / Math.max(1e-6, s.fit.distance)) * (180 / Math.PI)));
      s = solve(el);
    }
    const camera: ShotCamera = s.kind === 'orthographic'
      ? { position: s.fit.position, target: s.fit.target, rollDeg: 0, projection: { kind: 'orthographic', height: (s.fit as { height: number }).height } }
      : { position: s.fit.position, target: s.fit.target, rollDeg: 0, projection: { kind: 'perspective', fovDeg } };
    const angle = angleBetween(s.dir, curDir);
    return { id, camera: roundCamera(camera), margin: s.fit.margins.min, margins: s.fit.margins, angleFromCurrentDeg: angle, similarToCurrent: angle < C.similarAngleDeg };
  };

  // 기본 순서(처음 3개 → 더보기)를 지키되, 현재와 거의 같은 후보는 뒤로 (안정 정렬)
  const made = PHOTO_COMPOSITIONS.map(make).map((c, idx) => ({ c, idx }));
  made.sort((x, y) => Number(x.c.similarToCurrent) - Number(y.c.similarToCurrent) || x.idx - y.idx);
  const items: Composition[] = made.map(({ c }, n) => ({ ...c, group: n < C.initialCount ? 'initial' : 'more' }));
  return { front, items: i.upTo === 'all' ? items : items.slice(0, C.initialCount) };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const roundCamera = (c: ShotCamera): ShotCamera => ({ ...c, position: c.position.map(r3) as Vec3, target: c.target.map(r3) as Vec3 });

// ── 렌즈 (PM-03) ──
export const lensFov = (lens: PhotoLens): number => PHOTO_CONFIG.lenses[lens].fovDeg;
/** 시야각에 가장 가까운 렌즈 이름 (표시용) */
export function lensOf(fovDeg: number): PhotoLens {
  return PHOTO_LENSES.reduce((best, l) => (Math.abs(lensFov(l) - fovDeg) < Math.abs(lensFov(best) - fovDeg) ? l : best), PHOTO_LENSES[0]);
}
/**
 * 렌즈 바꾸기 (원근 카메라): 중심 피사체(바라보는 점)의 화면 크기를 유지하도록 거리를 함께 조정한다 — d' = d × tan(fov/2) / tan(fov'/2).
 * 바라보는 점 · 방향 · 롤은 그대로. minDistance(예: 모델 경계구 반지름)보다 가까워지면 거기서 멈춘다 (clamped true — 광각이 모델 안으로 들어가지 않게)
 */
export function applyLens(cam: ShotCamera, lens: PhotoLens | number, minDistance = 0): { camera: ShotCamera; lens: PhotoLens; clamped: boolean } | null {
  if (cam.projection.kind !== 'perspective') return null; // 직교에서는 렌즈를 숨긴다
  const to = typeof lens === 'number' ? Math.min(PHOTO_CONFIG.fovDeg.max, Math.max(PHOTO_CONFIG.fovDeg.min, lens)) : lensFov(lens);
  const dv = sub(cam.position, cam.target); const d = length(dv);
  const want = d * (Math.tan((cam.projection.fovDeg * Math.PI) / 360) / Math.tan((to * Math.PI) / 360));
  const nd = Math.max(want, minDistance); const clamped = nd !== want;
  const position = add(cam.target, scale(normalize(dv), nd)).map(r3) as Vec3;
  return { camera: { ...cam, position, projection: { kind: 'perspective', fovDeg: Math.round(to * 100) / 100 } }, lens: typeof lens === 'number' ? lensOf(to) : lens, clamped };
}

// ── 전체 보기 · 접사 (PM-03 · 04) ──
/**
 * 전체 보기: 현재 방향 · 렌즈를 유지한 채 모델 전체를 여백 안에 맞춘다 (롤은 0으로 — 수평 맞춤과 같은 결과). 직교면 보이는 높이를 맞춘다
 */
export function frameAll(bounds: Bounds, cam: ShotCamera, ratio: number): ShotCamera {
  const pts = modelPoints(bounds); const dir = sub(cam.position, cam.target); const center = centerOf(pts);
  const margin = PHOTO_CONFIG.frameAllMargin;
  if (cam.projection.kind === 'orthographic') { const f = fitOrthographic({ points: pts, dir, ratio, margin, center }); return roundCamera({ position: f.position, target: f.target, rollDeg: 0, projection: { kind: 'orthographic', height: f.height } }); }
  const f = fitPerspective({ points: pts, dir, ratio, margin, center, fovDeg: cam.projection.fovDeg });
  return roundCamera({ position: f.position, target: f.target, rollDeg: 0, projection: cam.projection });
}

/**
 * 접사 거리 제안 (PM-04): 선택한 부품 상자(partBounds)가 프레임을 closeUp.fill만큼 채우도록 현재 방향 · 렌즈에서 거리를 정하고 부품 가운데를 바라본다.
 * 더 가까이 갈 수 없는 거리(closeUp.minDistanceMm)와 부품이 카메라 앞에 완전히 들어오는 거리 중 큰 값. 직교면 보이는 높이만 줄인다.
 * 가려진 내부를 노출하지 않는다 — 카메라 방향은 그대로다. 부품 상자가 없으면(부품 id 없음) 쓰지 않고 recenterOn을 쓴다
 */
export function suggestCloseUp(partBounds: Bounds, cam: ShotCamera, ratio: number): ShotCamera {
  const pts = modelPoints(partBounds); const dir = sub(cam.position, cam.target); const center = centerOf(pts);
  const margin = Math.min(0.45, Math.max(0, (1 - PHOTO_CONFIG.closeUp.fill) / 2));
  if (cam.projection.kind === 'orthographic') {
    const f = fitOrthographic({ points: pts, dir, ratio, margin, center });
    return roundCamera({ position: f.position, target: f.target, rollDeg: cam.rollDeg, projection: { kind: 'orthographic', height: f.height } });
  }
  const f = fitPerspective({ points: pts, dir, ratio, margin, center, fovDeg: cam.projection.fovDeg, minDistance: PHOTO_CONFIG.closeUp.minDistanceMm });
  return roundCamera({ position: f.position, target: f.target, rollDeg: cam.rollDeg, projection: cam.projection });
}

/** 부품 식별자가 없을 때: 교차 지점으로 회전 중심만 옮긴다 (카메라가 같은 방향 · 거리로 평행 이동) */
export function recenterOn(cam: ShotCamera, point: Vec3): ShotCamera {
  const delta = sub(point, cam.target);
  return roundCamera({ ...cam, position: add(cam.position, delta), target: [...point] as Vec3 });
}
