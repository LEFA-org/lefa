// Media Lab 편집기 D5 갤러리 (ko): 템플릿 카드 한 줄 · 변환 중 안내 · 메모 · "다시 적용" 동작 — components/media/editor-shell/gallery
import type { Catalog } from '..';

export const mediaD5Gallery: Catalog = {
  // 머리말 (ED01 · ED04)
  'Shown with your model. Pick one to start.': '내 모델로 그린 미리보기예요. 골라서 시작해 보세요.',
  'Template · {name}': '템플릿 · {name}',
  'Your model is still converting. You can pick a template now.': '모델을 아직 준비하고 있어요. 그래도 템플릿은 지금 골라도 돼요.',
  'Render comes when your model is ready.': '모델이 준비되면 미리보기가 나와요.',
  // 템플릿 카드의 새 한 줄 (옛 tagline과 달라요)
  'A slow orbit, then one clean reveal.': '천천히 돌다가 한 번에 모습을 드러내요.',
  'Bricks land in order, then it turns.': '브릭이 차례로 쌓인 뒤 한 바퀴 돌아요.',
  'Your cover, the facts, and where to get it.': '표지와 정보, 구할 수 있는 곳이 나와요.',
  'Parts spread apart, then one group stands out.': '부품을 벌려 보고 하나를 부각해요.',
  'The model up front, two details, then the back.': '앞면과 디테일 두 곳, 뒷면까지 나와요.',
  'Three close-ups, then the whole model.': '디테일 세 컷, 그리고 전체 모습이에요.',
  'A walk around the model, from front to far side.': '앞면부터 뒷면까지 모델을 둘러봐요.',
  'Builds the way you actually built it.': '실제 조립 순서 그대로 나와요.',
  // 장면 수 (카드 "20 s · 3 scenes")
  '1 scene': '장면 1개',
  '{n} scenes': '장면 {n}개',
  // 변환 뒤 다시 적용 (결정 9) — 물음 문장은 media-d5-engine
  'Apply template again': '다시 적용',
  'Export|media': '내보내기',
  // 바로 적용 토스트 (결정 1)
  'Template changed to {name}': '{name} 템플릿으로 바꿨어요',
  // 지금 템플릿의 메모 한 줄 (선택된 카드 아래)
  'Made from your photos: each photo gets its own scene.': '올린 사진으로 만들었어요. 사진 한 장이 장면 하나예요.',
  'Nothing is in the video yet. Add a 3D model or photos.': '아직 영상에 아무것도 없어요. 3D 모델이나 사진을 넣어 보세요.',
  // "Your file has no build steps, so this part shows …"는 media-ending
  'Your file has no submodels or build steps to pick details from, so the detail cuts are skipped.':
    '파일에 디테일을 고를 서브모델이나 조립 단계가 없어서 디테일 컷은 건너뛰었어요.',
  // 사진만 있는 프로젝트의 장면 이름 (engine templates · director — Media 13은 없는 키라 영어로 보여요)
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Photo ${i + 1}`, `사진 ${i + 1}`])),
};
