// 눌러 끼우기 (AnimationTrack.seat · insert — Guided): 순수 계산. evaluate가 가져다 쓴다 (이 파일은 evaluate를 가져오지 않는다 — 순환 없음). 필드가 없는 트랙은 여기를 거치지 않아 예전 결과와 비트 단위로 같다.
//
// 끼우는 축: 인스턴스 transform(열 우선 4×4 — model-package parts.json)의 로컬 열이 부품의 축이다. litor-pack은 LDraw를 y-up으로 바꿔 내서 부품의 스터드 쪽이 로컬 +Y다
// (확인: Gingerbread House 1461부품 중 바로 선 부품 890개가 "세계 위 = 로컬 +Y", 부품 상자 로컬 y가 [0, 몸 높이 + 스터드 1.6mm] — test/media-guided-axis). 그래서 스터드 축 = 열 4..6 (세계에서 스터드가 향하는 쪽), 부호는 +.
// 부품은 스터드 쪽(+축)에서 들어와 −축으로 눌려 끼워진다: 오프셋 = +축 × 남은 거리.
import type { Vec3 } from '../schema';

/** 스터드 축 = transform의 로컬 Y 열 (세계 좌표) — 단위 벡터. transform을 모르거나 퇴화면 null */
export function studAxis(t: readonly number[] | null | undefined): Vec3 | null {
  if (!t || t.length < 16) return null;
  const x = t[4]!, y = t[5]!, z = t[6]!; const l = Math.hypot(x, y, z);
  return l > 1e-9 ? [x / l, y / l, z / l] : null;
}

/**
 * 부품 자신의 로컬 축 6방향 (세계 좌표 단위 벡터): 스터드 축 +Y → 반대(−Y: 스터드가 위의 부품에 꽂히는 부품은 아래에서 올라온다) → 옆 네 방향 (세계 위에 가까운 것 먼저, 같으면 열 순서).
 * 막힘 검사(approach)가 이 순서대로 보고 막히지 않는 첫 방향을 쓴다. transform을 모르면 null
 */
export function insertAxes(t: readonly number[] | null | undefined): Vec3[] | null {
  const y = studAxis(t); if (!y) return null;
  const col = (o: number): Vec3 | null => { const x = t![o]!, yy = t![o + 1]!, z = t![o + 2]!; const l = Math.hypot(x, yy, z); return l > 1e-9 ? [x / l, yy / l, z / l] : null; };
  const side: Vec3[] = [];
  for (const o of [0, 8]) { const v = col(o); if (v) { side.push(v, [-v[0], -v[1], -v[2]]); } }
  side.sort((a, b) => b[1] - a[1]); // Array.prototype.sort는 안정 정렬 — 같으면 열 순서
  return [y, [-y[0], -y[1], -y[2]], ...side];
}

export type SeatSpec = { hoverMm: number; alignFrames: number; pressFrames: number; creep?: number };
/**
 * 한 부품의 비행 하나의 남은 거리 (mm — 끼우는 축 쪽으로 제자리에서 떨어진 길이)와 남은 회전 비율 (1 = 처음 자세, 0 = 끼울 자세).
 * flight = 비행 길이(프레임) · tf = 출발 뒤 프레임 (0..flight) · L = 시작 거리(mm) · carryEase = 운반 구간의 곡선 (0..1 → 0..1)
 *  운반 [0, C]: L → hoverMm, 곡선대로 (끝에서 속도가 0) · 정렬 [C, C+A]: hover → hover × (1 − creep) (부드럽게 · 거의 멈춘 듯) · 누르기 [C+A, flight]: 가속해 0 (끝에서 정확히 0)
 * 구간이 비행보다 길면 정렬은 비행의 1/4, 누르기는 2/5까지로 줄인다 (운반이 반 이상 남게). hover는 시작 거리의 절반을 넘지 않는다
 */
export function seatRemaining(seat: SeatSpec, flight: number, tf: number, L: number, carryEase: (x: number) => number): { remain: number; turn: number } {
  const F = Math.max(1e-6, flight);
  const A = Math.min(seat.alignFrames, F * 0.25), P = Math.min(seat.pressFrames, F * 0.4), C = Math.max(1e-6, F - A - P);
  const hover = Math.min(seat.hoverMm, L * 0.5); const creep = seat.creep ?? 0;
  const t = Math.max(0, Math.min(F, tf));
  if (t < C) { const e = carryEase(t / C); return { remain: hover + (L - hover) * (1 - e), turn: 1 - e }; }
  const rest = hover * (1 - (A > 0 ? creep : 0));
  if (t < C + A) { const s = (t - C) / A; const m = s * s * (3 - 2 * s); return { remain: hover - (hover - rest) * m, turn: 0 }; }
  const u = Math.min(1, (t - C - A) / Math.max(1e-6, P));
  return { remain: rest * (1 - u * u), turn: 0 };
}

/**
 * 거쳐 가는 점이 있는 덩어리(AnimationTrack.lump.via)의 남은 오프셋: t = 옮기기 진행 0..1. 앞 1 − press는 offset → via 점들을 길이에 비례해(부드럽게 출발 · 멈춤), 뒤 press는 마지막 점 → 제자리(가속해 눌러 끼움 — seatRemaining의 누르기와 같은 곡선).
 * 트랙의 곡선을 읽지 않는다 — 한 덩어리의 트랙들이 같은 프레임에 같은 값을 내야 한다
 */
export function lumpPath(offset: Vec3, via: readonly Vec3[], press: number, t: number): Vec3 {
  const x = Math.max(0, Math.min(1, t)); const last = via[via.length - 1]!; const carry = 1 - press;
  if (x >= 1) return [0, 0, 0];
  if (x >= carry) { const u = (x - carry) / press; const k = 1 - u * u; return [last[0] * k, last[1] * k, last[2] * k]; }
  const u = x / carry; const pts = [offset, ...via]; const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1], p[2] - pts[i]![2]));
  let left = u * u * (3 - 2 * u) * len.reduce((a, b) => a + b, 0);
  for (let i = 0; i < len.length; i++) {
    if (left > len[i]! && i < len.length - 1) { left -= len[i]!; continue; }
    const f = len[i]! > 0 ? Math.min(1, left / len[i]!) : 1; const a = pts[i]!, b = pts[i + 1]!;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
  return [...last];
}
