// 사진·3D 탭의 구역 (D31): ?tab=showcase&section=photos|model. 주소에 없으면 — 사진이 하나라도 있으면 사진, 사진 없이 모델만 있으면 3D 모델.
// 모르는 값은 없는 것과 같다. 순수 함수라 화면 없이 시험한다.
export type ShowcaseSectionKey = 'photos' | 'model';
export const SECTIONS: readonly ShowcaseSectionKey[] = ['photos', 'model'];

export function sectionOf(asked: string | null, o: { hasModel: boolean; photos: number }): ShowcaseSectionKey {
  if (asked === 'photos' || asked === 'model') return asked;
  return o.photos === 0 && o.hasModel ? 'model' : 'photos';
}

/** 주소의 section을 바꾼 새 쿼리. 바꿀 때는 늘 적어 둔다 (처음 기본값이 사진 수에 따라 달라지므로, 돌아왔을 때 다른 구역이 되지 않게) */
export function withSection(sp: URLSearchParams, next: ShowcaseSectionKey): URLSearchParams {
  const q = new URLSearchParams(sp); q.set('tab', 'showcase'); q.set('section', next); return q;
}
