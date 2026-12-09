// 테두리 (Edges · 설계 LEFA_viewer_realism_plan §2): 부품의 단단한 모서리에 그리는 어두운 선의 단계 · 굵기 · 색과, 어느 단계를 보여 줄지 정하는 규칙.
// three를 쓰지 않는 순수 함수만 둔다 — 웹 화면(@lefa/viewer/edge-look)이 three 없이 가져다 쓰고, 테스트가 WebGL 없이 돈다.
// 선 셰이더(edges.ts)의 색 계산은 edgeColor()와 같은 식이다. 한쪽을 고치면 다른 쪽도 고친다

/** 끔 · 얇게 · 또렷하게 */
export type EdgeMode = 'off' | 'thin' | 'bold';
export const EDGE_MODES: readonly EdgeMode[] = ['off', 'thin', 'bold'];
/** 작품 주인도 보는 사람도 고르지 않았을 때 (작품 페이지 · 게시물 · 조립 단계 · Studio 미리보기). 프로그램으로 만드는 뷰어(Media Lab · 성능 측정)는 'off' */
export const DEFAULT_EDGES: EdgeMode = 'thin';
export const isEdgeMode = (v: unknown): v is EdgeMode => v === 'off' || v === 'thin' || v === 'bold';

/** 이 각도(도)보다 꺾인 모서리만 선으로 — 둥근 면(스터드 옆면)의 이음매는 뺀다 — TBD */
export const EDGE_ANGLE = 38;
/** 삼각형이 이보다 많은 모델은 처음에 테두리를 끈다 (FULL_DETAIL_TRIANGLES와 같은 값: 이미 튜브를 빼고 그릴 만큼 무거운 모델) — TBD */
export const EDGE_HEAVY_TRIANGLES = 2_000_000;

/**
 * 단계마다의 모습 — TBD (사람 눈으로 다시 볼 것).
 * width: 선 굵기 (CSS px, 화면 배율을 곱해 기기 픽셀로). shade: 선 색 = 부품 색(선형) × shade. opacity: 선의 불투명도
 */
export const EDGE_LOOK: Record<Exclude<EdgeMode, 'off'>, { width: number; shade: number; opacity: number }> = {
  thin: { width: 1, shade: 0.4, opacity: 0.9 },
  bold: { width: 2, shade: 0.25, opacity: 1 },
};
/** 선 색의 바닥 (선형 RGB 채널마다). 검은 부품의 선이 부품보다 조금 밝거나 같게 — 검정 위에서는 은은하게 보인다 — TBD */
export const EDGE_FLOOR = 0.035;

type RGB = [number, number, number];
/** 부품 색(선형 RGB 0..1) → 선 색: 같은 색조로 어둡게, 채널마다 바닥을 둔다. 셰이더: max(color * shade, vec3(floor)) */
export function edgeColor(rgb: readonly [number, number, number], mode: Exclude<EdgeMode, 'off'>): RGB {
  const { shade } = EDGE_LOOK[mode];
  return rgb.map((c) => Math.max(Math.min(1, Math.max(0, c)) * shade, EDGE_FLOOR)) as RGB;
}

/** 선 굵기 (기기 픽셀): CSS px × 화면 배율, 적어도 1픽셀. 끄면 0 */
export function edgeWidthPx(mode: EdgeMode, pixelRatio: number): number {
  if (mode === 'off') return 0;
  const r = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return Math.max(1, EDGE_LOOK[mode].width * r);
}

/** 이 기기에 저장하는 키 (localStorage) */
export const EDGES_STORAGE_KEY = 'lefa:edges';
type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } | null | undefined;
/** 이 기기에서 고른 단계. 저장소를 못 쓰거나(사생활 보호 모드 · 막힘) 이상한 값이면 null */
export function readEdgeChoice(store: Store): EdgeMode | null {
  try { const v = store?.getItem(EDGES_STORAGE_KEY); return isEdgeMode(v) ? v : null; } catch { return null; }
}
/** 고른 단계를 이 기기에 기억한다. 못 하면 조용히 넘어간다 (화면은 그대로 바뀐다) */
export function writeEdgeChoice(store: Store, mode: EdgeMode): void {
  try { store?.setItem(EDGES_STORAGE_KEY, mode); } catch { /* 저장소를 못 쓰는 브라우저 */ }
}

/** 처음 보여 줄 단계: 이 기기에서 고른 것 → 작품 주인이 정한 기본값 → 얇게 */
export function resolveEdges(choice: unknown, ownerDefault: unknown): EdgeMode {
  return isEdgeMode(choice) ? choice : isEdgeMode(ownerDefault) ? ownerDefault : DEFAULT_EDGES;
}

/**
 * 지금 그릴 단계: 아주 큰 모델(heavy)이면 끈다 — 보는 사람이 "Turn on anyway"를 눌렀거나 직접 고른 뒤(forced)에는 고른 대로.
 * autoOff: 큰 모델이라 꺼 둔 상태 (화면이 이유와 켜기 링크를 보여 준다). 고른 것이 끔이면 알릴 것이 없다
 */
export function shownEdges(chosen: EdgeMode, heavy: boolean, forced: boolean): { mode: EdgeMode; autoOff: boolean } {
  const autoOff = heavy && !forced && chosen !== 'off';
  return { mode: autoOff ? 'off' : chosen, autoOff };
}
export const isHeavyModel = (triangles: number) => triangles > EDGE_HEAVY_TRIANGLES;
