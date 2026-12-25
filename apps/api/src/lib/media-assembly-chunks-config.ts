// "조립 덩어리 나누기" 화면(Media Lab · 조립 템플릿 — MEDIA_ASSEMBLY_V1)의 숫자 · 순수 함수. 서버 전용 import 금지 — 웹이 그대로 읽고, 단위 테스트가 이 파일을 본다.
// 숫자는 모두 임시값(TBD 2026-12-25)이에요. 컴포넌트에 박지 않고 여기에만 둬요.
//
// 이 화면은 엔진(media-scene/assembly-sequence/groups · assembly-speed)의 편집 함수를 그대로 부른다 — 여기는 화면이 따로 필요한 것만 있다:
//   색 · 번호표(덩어리마다), 지금 카메라 → 고정 각도, "고쳤는가"(추천과 같은가), 부품이 든 덩어리 찾기, 번호표를 달 대표 부품.
import { ASSEMBLY_GROUPS_CONFIG as G } from './media-assembly-groups-config';
import type { AssemblyGroup, AssemblyGroupView } from './media-scene/assembly-sequence/types';

export const CHUNKS_UI_CONFIG = {
  placeholder: true,
  /**
   * 덩어리마다 3D에 입히는 색 (차례대로 돌려 쓴다). Ultima에는 범주를 가르는 색 토큰이 없어서 여기 둔다 — 번호표 · 이름이 늘 같이 있어 색만으로 구분하지 않는다.
   * 여덟을 넘으면 처음 색으로 돌아가요 (덩어리 수 상한 maxGroups = 24)
   */
  tints: ['#2fb3be', '#f2a63a', '#e5533f', '#8b6df5', '#3f8cf6', '#4db468', '#e5619f', '#d6bf3a'] as readonly string[],
  /** 부품 고르기 · 팝업이 열린 동안 고른 덩어리 밖의 부품을 흐리게 하는 정도 (0 ~ 1) */
  dimOthers: 0.72,
  /** 덩어리를 고르면 나머지 부품이 비치는 정도 (0 = 안 보임 · 1 = 그대로). 안쪽이 비쳐 보이되 고른 덩어리가 또렷하도록 낮게 */
  ghostOpacity: 0.12,
  /** 덩어리를 고르면 나머지 번호표의 불투명도 */
  ghostBadgeOpacity: 0.35,
  /** 고정 각도의 방위 · 높이를 적는 자릿수 (소수 첫째 자리) */
  angleDecimals: 1,
  /** 번호표 지름 (px) · 서로 이만큼은 떨어지게 밀어낸다 (겹치면 모델이 가려진다). 고른 덩어리 것은 한 칸 크다 */
  badge: { desktop: 28, phone: 20, selectedExtra: 4, gap: 2, iterations: 12 },
  /** 폰에서 모델을 영역에 크게 잡는 배율 (뷰어가 처음 잡은 거리 × 이 값 — 작을수록 가깝다) */
  phoneZoom: 0.92,
} as const;

/** i번째(0부터) 덩어리의 3D 색 */
export const chunkTint = (i: number): string => CHUNKS_UI_CONFIG.tints[((i % CHUNKS_UI_CONFIG.tints.length) + CHUNKS_UI_CONFIG.tints.length) % CHUNKS_UI_CONFIG.tints.length]!;

const wrapYaw = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const round = (n: number) => { const k = 10 ** CHUNKS_UI_CONFIG.angleDecimals; return Math.round(n * k) / k; };

/**
 * 지금 카메라(뷰어의 position · target) → 덩어리에 고정할 각도. 엔진이 읽는 방위 · 높이와 같다: 방위 = atan2(x, z) (0 = 앞 · 90 = 오른쪽), 높이 = 위로 올려다본 각.
 * 방위는 −180 ~ 180으로 접고 높이는 고정 각도의 범위(ASSEMBLY_GROUPS_CONFIG.elevationDeg)로 자른다. 카메라가 목표에 붙어 있으면(거리 0) null
 */
export function viewAnglesOf(camera: { position: readonly number[]; target: readonly number[] }): { yawDeg: number; elevationDeg: number } | null {
  const [dx, dy, dz] = [camera.position[0]! - camera.target[0]!, camera.position[1]! - camera.target[1]!, camera.position[2]! - camera.target[2]!];
  const len = Math.hypot(dx, dy, dz); if (!(len > 1e-9)) return null;
  const el = (Math.asin(Math.max(-1, Math.min(1, dy / len))) * 180) / Math.PI;
  return { yawDeg: round(wrapYaw((Math.atan2(dx, dz) * 180) / Math.PI)), elevationDeg: round(Math.max(G.elevationDeg.min, Math.min(G.elevationDeg.max, el))) };
}

/** 추천과 같은가: 덩어리 수 · 각 덩어리의 부품과 순서 · 각도 · 속도가 모두 같다 (id · 이름은 보지 않는다 — 합친 뒤 나눠 같은 모양이 되어도 같은 것) */
export function sameAsRecommended(groups: readonly AssemblyGroup[], recommended: readonly AssemblyGroup[]): boolean {
  if (groups.length !== recommended.length) return false;
  return groups.every((g, i) => { const r = recommended[i]!; return g.speed === r.speed && viewKey(g.view) === viewKey(r.view) && g.parts.length === r.parts.length && g.parts.every((p, k) => p === r.parts[k]); });
}
const viewKey = (v: AssemblyGroupView): string => (v === 'auto' ? 'auto' : `${v.yawDeg}|${v.elevationDeg}`);

/** 부품이 든 덩어리의 자리(0부터). 어느 덩어리에도 없으면 −1 */
export function groupIndexOfPart(groups: readonly AssemblyGroup[], partId: string): number { return groups.findIndex((g) => g.parts.includes(partId)); }
/** 부품 id → 덩어리 자리 표 (3D에 색을 입힐 때) */
export function partGroupIndex(groups: readonly AssemblyGroup[]): Map<string, number> { const m = new Map<string, number>(); groups.forEach((g, i) => { for (const p of g.parts) if (!m.has(p)) m.set(p, i); }); return m; }
/** 부품이 없는 덩어리는 지운다 (부품을 모두 옮기고 난 뒤) — 엔진은 빈 덩어리를 건너뛰지만 화면에는 남기지 않는다 */
export const withoutEmpty = (groups: readonly AssemblyGroup[]): AssemblyGroup[] => groups.filter((g) => g.parts.length > 0);
/** 덩어리들의 부품 수 합 */
export const partTotal = (groups: readonly AssemblyGroup[]): number => groups.reduce((n, g) => n + g.parts.length, 0);

/**
 * 덩어리 번호표를 달 부품: 덩어리 부품들의 가운데에 가장 가까운 부품 (위치는 부품의 transform 이동값 · 없으면 첫 부품).
 * 부품 하나 위에 달려 3D에서 따라다닌다 — 보이지 않는 쪽이면 뷰어가 흐리게 알려 준다 (ScreenPin.behind)
 */
export function labelPartOf(group: Pick<AssemblyGroup, 'parts'>, position: (id: string) => readonly [number, number, number] | null): string | null {
  const pts = group.parts.map((id) => ({ id, p: position(id) })).filter((x): x is { id: string; p: readonly [number, number, number] } => !!x.p);
  if (!pts.length) return group.parts[0] ?? null;
  const c = [0, 1, 2].map((k) => pts.reduce((s, x) => s + x.p[k]!, 0) / pts.length);
  let best = pts[0]!; let bd = Infinity;
  for (const x of pts) { const d = (x.p[0] - c[0]!) ** 2 + (x.p[1] - c[1]!) ** 2 + (x.p[2] - c[2]!) ** 2; if (d < bd) { bd = d; best = x; } }
  return best.id;
}

/**
 * 카메라를 같은 목표 · 같은 거리 · 같은 시야로 두고 방위 · 높이만 바꾼 자세 (viewAnglesOf의 반대): 고정 각도의 덩어리를 고르면 화면이 그 각도로 간다.
 * 높이는 정확히 위 · 아래를 피한다 (OrbitControls가 싫어한다)
 */
export function cameraFromAngles(camera: { position: readonly number[]; target: readonly number[]; fov: number }, yawDeg: number, elevationDeg: number): { position: [number, number, number]; target: [number, number, number]; fov: number } {
  const [tx, ty, tz] = [camera.target[0]!, camera.target[1]!, camera.target[2]!];
  const dist = Math.hypot(camera.position[0]! - tx, camera.position[1]! - ty, camera.position[2]! - tz) || 1;
  const y = (yawDeg * Math.PI) / 180; const e = (Math.max(-89, Math.min(89, elevationDeg)) * Math.PI) / 180;
  return { position: [tx + dist * Math.sin(y) * Math.cos(e), ty + dist * Math.sin(e), tz + dist * Math.cos(y) * Math.cos(e)], target: [tx, ty, tz], fov: camera.fov };
}

/**
 * 번호표 자리 펴기: 화면 좌표의 번호표들이 minDist 안에서 겹치면 서로 밀어낸다 (모델이 가려지지 않게). 고른 번호표(fixed)는 그 자리에 두고 나머지가 비킨다.
 * 같은 자리에 겹쳐 있으면 번호 순서대로 부채꼴로 흩는다. 입력은 건드리지 않고 새 배열을 돌려준다 (순서 그대로).
 */
export function spreadBadges(points: readonly { x: number; y: number }[], minDist: number, fixed: number | null = null, iterations: number = CHUNKS_UI_CONFIG.badge.iterations): { x: number; y: number }[] {
  const p = points.map((q) => ({ x: q.x, y: q.y }));
  for (let it = 0; it < iterations; it++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      let dx = p[j]!.x - p[i]!.x, dy = p[j]!.y - p[i]!.y; let d = Math.hypot(dx, dy);
      if (d >= minDist) continue;
      if (d < 1e-6) { const a = (j * 2.399963) % (2 * Math.PI); dx = Math.cos(a); dy = Math.sin(a); d = 1; }
      const push = minDist - d; const ux = dx / d, uy = dy / d; moved = true;
      if (i === fixed) { p[j]!.x += ux * push; p[j]!.y += uy * push; }
      else if (j === fixed) { p[i]!.x -= ux * push; p[i]!.y -= uy * push; }
      else { p[i]!.x -= (ux * push) / 2; p[i]!.y -= (uy * push) / 2; p[j]!.x += (ux * push) / 2; p[j]!.y += (uy * push) / 2; }
    }
    if (!moved) break;
  }
  return p;
}

/** 저장된 덩어리를 지금 모델에 맞춰 보인다: 모델에 없는 부품은 빼고, 어느 덩어리에도 없는 부품은 마지막 덩어리로 (planGroups의 마지막 덩어리 규칙) */
export function foldIntoLast(saved: AssemblyGroup[] | null, now: AssemblyGroup[]): AssemblyGroup[] | null {
  if (!saved?.length) return saved;
  const known = new Set(now.flatMap((g) => g.parts)); const seen = new Set<string>();
  const kept = saved.map((g) => ({ ...g, parts: g.parts.filter((id) => known.has(id) && !seen.has(id) && !!seen.add(id)) }));
  const extra = [...known].filter((id) => !seen.has(id));
  if (extra.length) { const last = kept.length - 1; kept[last] = { ...kept[last]!, parts: [...kept[last]!.parts, ...extra] }; }
  const rest = kept.filter((g) => g.parts.length);
  return rest.length ? rest : saved;
}

/** 고른 덩어리(keep) 밖의 부품 → 비치는 상태 (뷰어 setInstanceStates). 제자리 · 보임 · opacity만 — 부품은 움직이지 않는다 */
export function ghostStates(allIds: readonly string[], keep: readonly string[], opacity: number = CHUNKS_UI_CONFIG.ghostOpacity): Record<string, { offset: [number, number, number]; rotation: [number, number, number, number]; visible: true; opacity: number }> {
  const kept = new Set(keep); const out: Record<string, { offset: [number, number, number]; rotation: [number, number, number, number]; visible: true; opacity: number }> = {};
  for (const id of allIds) if (!kept.has(id)) out[id] = { offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: true, opacity };
  return out;
}
