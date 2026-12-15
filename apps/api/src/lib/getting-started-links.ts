// Studio 첫 화면의 "Upload 3D file" · "Add photos"가 가는 곳 (QA P1). 순수 값만 — 웹도 읽는다.
// 이어 가던 초안(firstId: 가장 최근에 만든 예시 아닌 작품 — gettingStarted().projectId)이 있으면 두 버튼 모두 그 초안으로, 없으면 둘 다 새 작품 만들기로.
// 이 안내는 어떤 작품에도 사진 · 준비된 3D가 없을 때만 보이므로(1단계), 이어 가는 초안에는 지금 덮어쓸 3D 모델이 없다.
// 둘 다 그 초안의 사진·3D 탭(Showcase — 사진과 3D를 올리는 자리, Studio IA v2)을 열 뿐이고 아무것도 바꾸지 않는다.
export function startLinks(firstId: string | null): { model: string; photos: string } {
  return firstId
    ? { model: `/studio/projects/${firstId}?tab=showcase`, photos: `/studio/projects/${firstId}?tab=showcase` }
    : { model: '/studio/projects/new?model=1', photos: '/studio/projects/new' };
}
