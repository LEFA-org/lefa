// 정해 둔 순서로 늘어놓기 — 데이터베이스를 쓰지 않는 순수한 부분이다 (웹도 쓴다 — 서버 전용 import 금지)

/** 정한 순서(ids)대로, 순서에 없는 것은 뒤에 원래 순서대로 (프로필의 컬렉션 순서 · Studio › Portfolio) */
export function byOrder<T extends { id: string }>(list: T[], ids: string[]): T[] {
  const at = new Map(ids.map((id, i) => [id, i]));
  return list.map((x, i) => ({ x, k: at.get(x.id) ?? ids.length + i })).sort((a, b) => a.k - b.k).map((r) => r.x);
}
