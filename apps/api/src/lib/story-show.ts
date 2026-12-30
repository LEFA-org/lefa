// 작품 전용 랜딩 · 전시 모드 (/projects/:id/show)의 순수 부분: 장면 순서, 스크롤 → 장면, 카메라 섞기, 무대 틀.
// DB · 화면을 모르는 값과 식만 둔다 (화면과 로더가 함께 쓰고 단위 테스트가 바로 돈다).
import type { StoryFiles } from './story';
import { STORY_SPACE_LIMITS, type PublicPoint, type PublicSpace } from './story-space-config';

type Vec3 = [number, number, number];
/** 뷰어 화면 틀 (화면에 대한 비율). 모델은 이 안에 구도를 잡고, 그림은 화면 전체에 그린다 */
export type Rect = { x: number; y: number; w: number; h: number };

/** 화면의 색 · 모델이 놓이는 자리 · 손짓의 문턱. 전부 임시값(TBD — 주인이 정한다). 앱 테마와 무관한 랜딩 자체 색 */
export const SHOW_CONFIG = {
  bg: { hero: '#152433', scenes: ['#2a1d1c', '#122b2a', '#171f36'], build: '#1b1b1e', free: '#e9e8e6', author: '#161412' },
  /** 이보다 좁거나 세로로 긴 화면은 좁은 구도 (글이 아래) */
  narrowWidth: 859,
  frames: {
    wide: {
      hero: { x: 0.08, y: 0.24, w: 0.84, h: 0.62 }, sceneLeft: { x: 0.05, y: 0.1, w: 0.54, h: 0.8 }, sceneRight: { x: 0.43, y: 0.1, w: 0.52, h: 0.8 },
      build: { x: 0.42, y: 0.1, w: 0.54, h: 0.8 }, free: { x: 0.14, y: 0.2, w: 0.72, h: 0.62 }, exhibit: { x: 0.3, y: 0.09, w: 0.66, h: 0.68 },
    },
    narrow: {
      hero: { x: 0.02, y: 0.29, w: 0.96, h: 0.45 }, sceneLeft: { x: 0.03, y: 0.08, w: 0.94, h: 0.44 }, sceneRight: { x: 0.03, y: 0.08, w: 0.94, h: 0.44 },
      build: { x: 0.03, y: 0.09, w: 0.94, h: 0.45 }, free: { x: 0.03, y: 0.22, w: 0.94, h: 0.48 }, exhibit: { x: 0.03, y: 0.08, w: 0.94, h: 0.4 },
    },
  },
  /** 첫 화면: 모델 틀은 작품명 아래에서 시작한다. gap = 작품명과 띄우는 정도 (p · g의 아래 획에 닿지 않게), minH = 틀의 가장 작은 높이 (화면 높이에 대한 비율) */
  heroTitle: { gap: 0.03, minH: 0.28 },
  /** 손가락이 가로로 이만큼(px) 가면 직접 돌리기 — 세로 스크롤은 세지 않는다 */
  dragPx: 10,
  /** 직접 보는 중에 이만큼(px) 스크롤하면 연출로 돌아간다 */
  resumeScrollPx: 60,
} as const; // TBD

/** 첫 화면의 틀: 작품명(몇 줄이든)을 가리지 않게 그 아래부터. titleBottom = 작품명 아래 끝 (화면 높이에 대한 비율) */
export function belowTitle(frame: Rect, titleBottom: number): Rect {
  const bottom = frame.y + frame.h;
  const y = Math.max(0, Math.min(bottom - SHOW_CONFIG.heroTitle.minH, titleBottom + SHOW_CONFIG.heroTitle.gap));
  return { ...frame, y, h: bottom - y };
}

export type ShowImage = { url: string; width: number; height: number };
export type ShowScene = {
  id: string; title: string; description: string; alt: string;
  image: ShowImage | null;
  /** 3D를 볼 수 있는 장면만 */
  live?: PublicPoint['live'];
  holdMs: number; transitionMs: number;
};

/** 작가가 정한 장면: 투어가 있으면 그 순서(투어에 넣은 것), 없으면 포인트 순서 */
export function showScenes(space: PublicSpace | undefined, files: StoryFiles): ShowScene[] {
  if (!space) return [];
  const byId = new Map(space.points.map((p) => [p.id, p]));
  const order = space.tour
    ? space.tour.steps.flatMap((s) => { const point = byId.get(s.pointId); return point ? [{ point, holdMs: s.holdMs, transitionMs: s.transitionMs }] : []; })
    : space.points.map((point) => ({ point, holdMs: STORY_SPACE_LIMITS.holdDefaultMs, transitionMs: STORY_SPACE_LIMITS.transitionDefaultMs }));
  return order.map(({ point, holdMs, transitionMs }) => {
    const f = files[point.captureId];
    return {
      id: point.id, title: point.title, description: point.description, alt: point.alt,
      image: f ? { url: f.url, width: f.width ?? 4, height: f.height ?? 3 } : null,
      ...(point.live ? { live: point.live } : {}), holdMs, transitionMs,
    };
  });
}

/** ?point=<id>의 장면 번호. 없거나 모르는 id면 -1 (처음부터) */
export const sceneAt = (scenes: { id: string }[], id: string | null | undefined) => (id ? scenes.findIndex((s) => s.id === id) : -1);

/** 조립: 단계마다 그때까지 보이는 부품 수 (단계가 없는 부품은 처음부터 보인다) */
export function buildCounts(steps: { index: number; total: number }[], allParts: number): { index: number; count: number }[] {
  const loose = allParts - (steps.at(-1)?.total ?? allParts);
  return steps.map((s) => ({ index: s.index, count: s.total + loose }));
}
/** 조립 구역의 진행(0~1) → 몇 번째 단계 (0부터). 끝에 닿기 조금 앞에서 다 쌓인다 */
export const stepAt = (progress: number, steps: number) => Math.max(0, Math.min(steps - 1, Math.floor((progress / 0.92) * (steps - 1) + 0.5)));

export type Box = { top: number; height: number };
/** from → to 사이 t (0~1). 구역에 머무는 동안은 from = to */
export type ScrollAt = { from: number; to: number; t: number; progress: number };
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
/**
 * 화면 가운데가 어느 구역에 있는지. 구역마다 머무는 범위 [위 + 화면/2, 아래 − 화면/2]가 있고, 그 사이는 다음 구역으로 가는 길이다.
 * progress = 머무는 범위 안에서의 진행 (조립 구역이 쓴다)
 */
export function scrollAt(boxes: Box[], scrollY: number, viewport: number): ScrollAt {
  const center = scrollY + viewport / 2;
  const hold = boxes.map((b) => {
    const a = b.top + viewport / 2; const z = b.top + b.height - viewport / 2;
    return z >= a ? [a, z] as const : [b.top + b.height / 2, b.top + b.height / 2] as const;
  });
  for (let i = 0; i < hold.length; i++) {
    const [a, z] = hold[i]!;
    if (center <= z) {
      if (center >= a || i === 0) return { from: i, to: i, t: 0, progress: z > a ? clamp01((center - a) / (z - a)) : 0 };
      const prev = hold[i - 1]![1];
      const x = clamp01((center - prev) / Math.max(1, a - prev));
      return { from: i - 1, to: i, t: x * x * (3 - 2 * x), progress: 0 };
    }
  }
  const last = Math.max(0, hold.length - 1);
  return { from: last, to: last, t: 0, progress: 1 };
}

/** 뷰어 카메라 (ViewState를 펼친 것). zoom = 직교 확대율, null = 원근 */
export type Pose = { position: Vec3; target: Vec3; fov: number; roll: number; zoom: number | null };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const unit = (v: Vec3): Vec3 => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 방향을 구면으로 섞는다 — 반대편 장면으로 갈 때 모델을 뚫고 지나가지 않게 (정반대면 위아래 축으로 돈다) */
function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  if (d > 0.9995) return unit([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
  // a에서 b쪽으로 직각인 방향
  let side: Vec3 = [b[0] - a[0] * d, b[1] - a[1] * d, b[2] - a[2] * d];
  if (len(side) < 1e-3) side = Math.abs(a[1]) < 0.99 ? [a[2], 0, -a[0]] : [1, 0, 0];
  const s = unit(side); const angle = Math.acos(d) * t;
  return [a[0] * Math.cos(angle) + s[0] * Math.sin(angle), a[1] * Math.cos(angle) + s[1] * Math.sin(angle), a[2] * Math.cos(angle) + s[2] * Math.sin(angle)];
}
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const target = [0, 1, 2].map((i) => mix(a.target[i]!, b.target[i]!, t)) as Vec3;
  const off = (p: Pose): Vec3 => [p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]];
  const oa = off(a); const ob = off(b);
  const dir = slerp(unit(oa), unit(ob), t); const dist = mix(len(oa), len(ob), t);
  const roll = a.roll + ((((b.roll - a.roll + 180) % 360) + 360) % 360 - 180) * t;
  const zoom = a.zoom !== null && b.zoom !== null ? mix(a.zoom, b.zoom, t) : t < 0.5 ? a.zoom : b.zoom;
  return { position: [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist], target, fov: mix(a.fov, b.fov, t), roll, zoom };
}

/** 모델 상자의 여덟 모서리 */
export const boxCorners = (b: { min: number[]; max: number[] }): Vec3[] =>
  Array.from({ length: 8 }, (_, k) => [0, 1, 2].map((i) => (k & (1 << i) ? b.max[i]! : b.min[i]!)) as Vec3);

/**
 * 점들(부품 상자의 모서리)이 틀(세로 시야각 fov · 화면비 aspect)에 다 들어오는 가장 가까운 자리.
 * dir = 보는 점에서 카메라 쪽. 보는 점은 화면에 비친 모습이 가운데에 오게 옮긴다 (원근 때문에 상자의 가운데와 다르다)
 */
export function fitPoints(points: Vec3[], dir: Vec3, fov: number, aspect: number, margin = 1.04): { position: Vec3; target: Vec3 } {
  const centre = [0, 1, 2].map((i) => points.reduce((n, p) => n + p[i]!, 0) / points.length) as Vec3;
  const back = unit(dir);
  const flat = Math.hypot(back[0], back[2]);
  const right: Vec3 = flat < 1e-6 ? [1, 0, 0] : [back[2] / flat, 0, -back[0] / flat];
  const up: Vec3 = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
  const tanV = Math.tan((fov * Math.PI) / 360) / margin;
  const tanH = tanV * aspect;
  // 축마다: 가까운 점일수록 크게 비친다 — 양 끝이 틀의 가장자리에 닿는 거리와 옮길 만큼
  let hi = -Infinity; let lo = Infinity; let top = -Infinity; let bottom = Infinity;
  for (const p of points) {
    const rel = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]] as Vec3;
    const x = dot(rel, right); const y = dot(rel, up); const z = dot(rel, back);
    hi = Math.max(hi, x + tanH * z); lo = Math.min(lo, x - tanH * z);
    top = Math.max(top, y + tanV * z); bottom = Math.min(bottom, y - tanV * z);
  }
  const distance = Math.max((hi - lo) / (2 * tanH), (top - bottom) / (2 * tanV));
  const target = [0, 1, 2].map((i) => centre[i]! + (right[i]! * (hi + lo)) / 2 + (up[i]! * (top + bottom)) / 2) as Vec3;
  return { target, position: [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance] };
}

/** 단추로 돌리기: 보는 점 둘레로 옆(yaw) · 위아래(pitch)로 (도). 바로 위 · 아래는 넘지 않는다 */
export function orbit<C extends { position: Vec3; target: Vec3 }>(c: C, yaw: number, pitch: number): C {
  const off: Vec3 = [c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]];
  const r = len(off) || 1;
  const theta = Math.atan2(off[0], off[2]) + (yaw * Math.PI) / 180;
  const phi = Math.max(0.09, Math.min(Math.PI - 0.09, Math.acos(Math.max(-1, Math.min(1, off[1] / r))) - (pitch * Math.PI) / 180));
  return { ...c, position: [c.target[0] + r * Math.sin(phi) * Math.sin(theta), c.target[1] + r * Math.cos(phi), c.target[2] + r * Math.sin(phi) * Math.cos(theta)] };
}

export const mixRect =(a: Rect, b: Rect, t: number): Rect => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });
/** #rrggbb 두 색을 섞는다 */
export function mixColor(a: string, b: string, t: number): string {
  const at = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(mix(at(a, i), at(b, i), t)).toString(16).padStart(2, '0')).join('')}`;
}
