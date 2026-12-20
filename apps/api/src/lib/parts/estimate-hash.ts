// 견적 계산의 입력 해시 (PRD §5.1 · R1-4): 같은 입력이면 같은 해시, 입력이 하나라도 바뀌면 다른 해시.
// 작품 버전 · 선택 조건(줄별 상태 · 가격 기준) · 매핑(BrickLink 번호 · 색) · 시세와 환율의 시점 · 계산 규칙 버전을 넣는다.
// 재고 버전 · ownedSubtracted 같은 구매 계획 쪽 입력은 extra로 더한다 (확장 지점 — 키 순서와 상관없이 같은 해시).
import { createHash } from 'node:crypto';

/** 계산 규칙 버전 — 배정 · 반올림 · 이유 분류 규칙이 바뀌면 올린다 (이 값이 바뀌면 같은 입력도 다른 해시) */
export const ESTIMATE_ENGINE_VERSION = 2;

export type HashInput = {
  scope: 'work' | 'plan' | 'lines';
  revisionId: string | null;
  basis: 'lowest' | 'average';
  currency: string;
  /** 줄마다: 원본 부품 · 색 · 수량 · 상태 · 정해진 BrickLink 번호 · 색 */
  lines: { part: string; color: number; qty: number; cond: string; item: string | null; blColor: number | null }[];
  /** 읽은 시세 칸마다 "품목:색:상태:본 시각" */
  quoteStamps: string[];
  fx: { rate: number; date: string | null; from: string } | null;
};

const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canon(x)]))
  : v;

/** 고른 것만의 해시: 시세 시각 · 환율을 뺀다. 계산하는 동안 시세가 채워져도 안 변하고, 기준 · 상태 · 줄 설정을 바꾸면 변한다 — 늦은 응답을 버릴지 가르는 열쇠 */
export function estimateSelectionHash(input: HashInput, extra?: Record<string, unknown>): string {
  const { quoteStamps: _q, fx: _f, ...rest } = input;
  return estimateInputHash({ ...rest, quoteStamps: [], fx: null }, extra);
}

export function estimateInputHash(input: HashInput, extra?: Record<string, unknown>): string {
  const lines = [...input.lines].sort((a, b) => (`${a.part}:${a.color}:${a.cond}` < `${b.part}:${b.color}:${b.cond}` ? -1 : 1));
  const body = canon({ v: ESTIMATE_ENGINE_VERSION, ...input, lines, quoteStamps: [...input.quoteStamps].sort(), extra: extra ?? null });
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
