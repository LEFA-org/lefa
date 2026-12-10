// "서로 다른 부품"은 한 가지로 센다: (부품 번호, 색)이 다르면 다른 부품. 부품 목록 · 구매 계획이 한 줄로 세는 단위와 같아서,
// 작품 페이지 표 · 스튜디오 · 부품 탭 · 3D 뷰어 캡션이 같은 숫자를 보인다. (manifest.counts.unique_parts는 색을 안 가르는 번호 수라 화면에 쓰지 않는다)
export function countKinds(parts: { instances: readonly { part: number; color: number }[] }): number {
  return new Set(parts.instances.map((i) => `${i.part}:${i.color}`)).size;
}
