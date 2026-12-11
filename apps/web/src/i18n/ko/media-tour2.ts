// Media Lab 템플릿 통합 B (ko) — 모델 투어(옛 Hero Reveal + Detail Shorts + Gallery Walk) · Make it yours의 Tour 묶음 · 클로즈업 고르기 (설계 D11 TPL01 · TPL03 · TPL03b · TPLM02)
// 이름이 비슷한 media-tour.ts는 처음 쓰는 사람의 편집기 둘러보기다 (다른 것)
import type { Catalog } from '..';

export const mediaTour2: Catalog = {
  // 템플릿 (media-scene/templates — 목록 · 공개 화면 · 갤러리 카드)
  'Model Tour': '모델 투어',
  'The whole model, close-ups you pick, then the other side.': '모델 전체, 내가 고른 클로즈업, 그리고 반대쪽까지 보여줘요.',
  'Opens on the whole model, cuts close to the parts you pick, then shows its other side and ends on your name. Small models get a compact tour. Buildings and big scenes get a walk around the front, the far side and a wide view.':
    '모델 전체로 시작해서 내가 고른 부분을 가까이 보여주고, 반대쪽을 보여준 뒤 내 이름으로 끝나요. 작은 모델은 짧게 둘러보고, 건물이나 큰 장면은 앞, 반대쪽, 넓은 모습까지 천천히 둘러봐요.',
  'Whole model, close-ups, other side.': '모델 전체, 클로즈업, 반대쪽',
  // Tour 묶음 (Make it yours 맨 위)
  'Tour': '투어',
  'Layout': '구성',
  'Auto|tour layout': '자동',
  'Compact|tour layout': '컴팩트',
  'Walk|tour layout': '둘러보기',
  'Auto chose Compact for a model this size. Walk suits buildings and big scenes.': '이 크기의 모델이라 자동으로 컴팩트를 골랐어요. 둘러보기는 건물이나 큰 장면에 어울려요.',
  'Auto chose Walk for a wide, detailed model. Compact suits small models.': '넓고 부품이 많은 모델이라 자동으로 둘러보기를 골랐어요. 컴팩트는 작은 모델에 어울려요.',
  'Compact: whole model, close-ups, other side. Good for small models.': '컴팩트: 모델 전체, 클로즈업, 반대쪽을 보여줘요. 작은 모델에 좋아요.',
  'Walk: front, size, far side and a wide shot. Good for buildings and big scenes.': '둘러보기: 정면과 크기, 반대쪽, 넓은 모습을 보여줘요. 건물이나 큰 장면에 좋아요.',
  'Where to look closely': '가까이 볼 곳',
  'Close-ups': '클로즈업',
  'Fewer close-ups': '클로즈업 줄이기',
  'More close-ups': '클로즈업 늘리기',
  'Close-up {n}': '클로즈업 {n}',
  'auto|close-up pick': '자동',
  'yours|close-up pick': '직접 고름',
  'Change close-up {n}: {name}': '클로즈업 {n} 바꾸기: {name}',
  'One scene each, about {n} s, in this order. Press Change to pick another submodel.': '하나에 한 장면씩, 약 {n}초, 이 순서대로 나와요. 다른 서브모델을 고르려면 바꾸기를 누르세요.',
  'This model has just one close-up spot, so the tour shows one.': '이 모델은 클로즈업할 곳이 하나뿐이라 투어에 하나만 나와요.',
  'Longer videos fit more close-ups.': '영상이 길면 클로즈업을 더 넣을 수 있어요.',
  'Start with a close-up': '클로즈업부터 시작하기',
  'Opens on the first close-up, then shows the whole model.': '첫 클로즈업을 먼저 보여준 뒤 모델 전체를 보여줘요.',
  'Reading submodels from your 3D file…': '3D 파일에서 서브모델을 읽고 있어요…',
  'This model has no submodels or build steps to pick, so the tour shows the whole model only.': '이 모델에는 고를 서브모델이나 조립 단계가 없어서 투어가 모델 전체만 보여줘요.',
  'Add submodels or build steps in your 3D file to unlock close-ups.': '3D 파일에 서브모델이나 조립 단계를 넣으면 클로즈업을 쓸 수 있어요.',
  'Close-ups need a 3D model. This video uses photos, so there is nothing to look at closely. Add a model in Fine-tune to use them.':
    '클로즈업에는 3D 모델이 필요해요. 이 영상은 사진을 써서 가까이 볼 곳이 없어요. 쓰려면 세부 편집에서 모델을 넣으세요.',
  'Whole model only': '모델 전체만',
  '1 close-up': '클로즈업 1개',
  '{n} close-ups': '클로즈업 {n}개',
  // 고르기 팝오버 · 폰 시트 (TPL03 · TPLM02)
  'Pick the part of your model to look at. Best candidates first.': '가까이 볼 부분을 고르세요. 잘 어울리는 것부터 나와요.',
  'In close-up {n}': '클로즈업 {n}에 있어요',
  'Use the auto pick': '자동으로 고른 것 쓰기',
  'Showing {n} of {total} submodels. Small or hidden groups are left out.': '서브모델 {total}개 중 {n}개를 보여줘요. 작거나 가려진 묶음은 빠져요.',
  'Close-ups to choose from': '고를 수 있는 클로즈업',
  // 되돌리기 토스트
  'Tour layout: {name}': '투어 구성: {name}',
  'Close-ups: {n}': '클로즈업: {n}개',
  'The tour starts with a close-up': '투어가 클로즈업부터 시작해요',
  'The tour starts with the whole model': '투어가 모델 전체부터 시작해요',
  'Tour reset to auto': '투어를 자동으로 되돌렸어요',
  'Close-up {n}: {name}': '클로즈업 {n}: {name}',
  'Made as {layout}. Auto now picks {auto}.': '만든 구성: {layout}. 지금 자동으로 고르면 {auto} 구성이 돼요.',
  'Your camera views went back to Auto.': '직접 정한 카메라 시점은 자동으로 돌아갔어요.',
  // Details › Camera의 안내 (디테일 칸 스위치 대신 Tour의 클로즈업 수)
  '{name} isn’t a close-up right now, so this cut uses Auto for now. Add a close-up in Tour, or pick another detail.':
    '지금은 {name} 클로즈업이 빠져 있어서 이 컷은 잠시 자동으로 움직여요. 투어에서 클로즈업을 늘리거나 다른 디테일을 고르세요.',
  '{name} isn’t in the tour anymore, so this cut uses Auto for now. Pick another detail.':
    '투어에 {name} 클로즈업이 더는 없어서 이 컷은 잠시 자동으로 움직여요. 다른 디테일을 고르세요.',
};
