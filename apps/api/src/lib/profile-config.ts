// 공개 프로필의 숫자 — 여기 한 곳에만 둔다. 모두 TBD (사람이 정한다)

export const PROFILE = {
  /** 공개한 작품이 이 수 이하이면 위의 "Featured"를 숨긴다: 어차피 아래 "Works" 첫 화면에 전부 보여서 같은 카드가 두 번 나온다.
   *  고정은 3개까지라 3 이하이면 고정한 것은 언제나 아래 목록의 부분집합이다. 더 크게 잡으면 작품이 조금 더 있어도 숨는다 */
  hideFeaturedAtMostWorks: 3, // TBD
} as const;
