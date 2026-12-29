// 영상 프리셋의 상태 (snapshot.film — 선택 필드, 판 올림 없음). 글자 · 장면은 스냅샷 그대로이고, 여기에는 영상에 안 나오는 것만: 확인한 자막 · 영상 속 날짜
/** confirmed: 조각 → 확인할 때의 자막 (지금 자막과 같아야 확인한 것 — 고치면 저절로 풀린다). dates: 조각 → 일지 날짜(source)와 영상에 쓰는 날짜(value). 일지 원본은 바꾸지 않는다 */
export type FilmState = { locale?: 'en' | 'ko' | 'ja'; confirmed?: Record<string, string>; dates?: Record<string, { source: string | null; value: string | null }> };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function filmStateOk(v: unknown): boolean {
  if (!rec(v)) return false;
  if (v.locale !== undefined && !['en', 'ko', 'ja'].includes(v.locale as string)) return false;
  if (v.confirmed !== undefined && !(rec(v.confirmed) && Object.entries(v.confirmed).length <= 12 && Object.values(v.confirmed).every((x) => typeof x === 'string' && x.length <= 600))) return false;
  const day = (x: unknown) => x === null || (typeof x === 'string' && DAY.test(x));
  return v.dates === undefined || (rec(v.dates) && Object.entries(v.dates).length <= 12 && Object.values(v.dates).every((d) => rec(d) && day(d.source) && day(d.value)));
}
