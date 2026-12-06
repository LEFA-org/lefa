// 작품 라이선스 목록 — Studio의 고르기(웹 ProjectFields)와 저장(actions/studio)이 같은 목록을 쓴다. 순수 모듈 (웹도 그대로 읽는다).
// CC BY 2.0은 남의 CC BY 2.0 작품(LDraw OMR 모델 등)을 그대로 올릴 때 — 다른 판으로 바꿔 달 권리가 없다
export const LICENSES = ['All rights reserved', 'CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC BY 2.0', 'CC0 (public domain)'];
export const DEFAULT_LICENSE = 'All rights reserved';

/**
 * 저장할 라이선스: 목록에 있는 것, 또는 지금 값 그대로 (목록 밖의 예전 값 · 시드 값은 고르기 칸에 남아 다시 보내진다).
 * 비었으면 기본값, 그 밖의 모르는 값은 받지 않고 지금 값을 둔다
 */
export function licenseOf(raw: unknown, current: string | null | undefined): string {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (!v) return DEFAULT_LICENSE;
  if (LICENSES.includes(v) || v === current) return v;
  return current || DEFAULT_LICENSE;
}
