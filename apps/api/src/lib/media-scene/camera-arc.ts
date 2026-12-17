// 카메라 호 (렌더 기초): 돌기만 하던 orbit의 고도와 거리가 시간에 따라 완만하게 변한다 — 새 스키마 필드 없이, 이미 있는 표시(options.turntable)와 방위 범위(turntableRange)만으로 정한다.
// 순수. camera.ts fittedKeyframes(경로)와 build-follow.ts(조립 컷 따라가기)가 같은 식을 읽는다 — 미리보기와 내보내기는 같은 키프레임이라 한 곳이 곧 둘이다.
// 거리 곱(distance)은 늘 ≥ 1: 맞춤 거리(채우는 비율 목표)보다 가까워지지 않으니 어느 프레임에서도 모델이 자리를 넘지 않는다. 고도는 아래 · 위로 몇 도만 — 카메라가 바닥이나 모델 안으로 들어가지 않는 범위
import { DIRECTION_CONFIG } from '../media-direction-config';

export type Arc = { /** 기본 고도에 더하는 각 (도) */ elevation: number; /** 맞춤 거리에 곱하는 값 (≥ 1) */ distance: number };
export const NO_ARC: Arc = { elevation: 0, distance: 1 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * 턴테이블: 영상 전체 진행(u = 0..1) 위의 호. 코사인이라 양 끝에서 기울기가 0 — 시작 · 끝이 부드럽고 (이징), 이어진 장면은 같은 방위에서 같은 값이라 컷에서 튀지 않는다.
 * 낮고 가까운 곳(맞춤 거리)에서 시작해 가운데에서 높아지며 조금 물러났다가 돌아온다 (들숨 · 날숨) — 첫 장면과 마지막 장면이 모델이 가장 크게 보이는 때다
 */
export function turntableArc(u: number): Arc {
  const A = DIRECTION_CONFIG.arc.turntable;
  const w = Math.cos(2 * Math.PI * A.cycles * clamp01(u));
  return { elevation: -A.elevationDeg * w, distance: 1 + A.distance * (0.5 - 0.5 * w) };
}

/** 방위각 → 턴테이블의 진행 (이어진 장면 전체가 도는 방위 범위에서) */
export function turntableProgress(range: { fromDeg: number; toDeg: number }, azDeg: number): number {
  const span = range.toDeg - range.fromDeg;
  return Math.abs(span) < 1e-6 ? 0 : clamp01((azDeg - range.fromDeg) / span);
}

/** 턴테이블 장면이 아니면(range 없음) 호 없음 */
export function turntableArcAt(range: { fromDeg: number; toDeg: number } | null | undefined, azDeg: number): Arc {
  return range ? turntableArc(turntableProgress(range, azDeg)) : NO_ARC;
}

/**
 * 장면 하나의 호 (쇼케이스처럼 장면마다 따로 도는 orbit): 장면 진행(p = 경로 0..1)에서 고도가 올라갔다 내려오고(양 끝은 템플릿이 정한 고도 그대로),
 * 거리는 멀리서 시작해 천천히 다가온다 (ease-in-out — 끝 = 맞춤 거리)
 */
export function sceneArc(p: number): Arc {
  const A = DIRECTION_CONFIG.arc.scene; const x = clamp01(p);
  const eased = x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  return { elevation: A.elevationDeg * Math.sin(Math.PI * x), distance: 1 + A.push * (1 - eased) };
}
