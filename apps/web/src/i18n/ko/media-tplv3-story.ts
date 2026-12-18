// Media Lab 템플릿 개편 S14 (ko) — Build Story: 템플릿 이름 · 한 줄 · 설명 · 구간 · 선택(단계 표시 · 이전 부품 반투명 · 멈춤) (계약서 LEFA_Media_Template_Overhaul_Contract 3장 ⑧)
import type { Catalog } from '..';

export const mediaTplv3Story: Catalog = {
  'Build Story': '빌드 스토리',
  'Your real build, one step at a time.': '실제 조립 과정이 한 단계씩 나와요.',
  'Shows the finished model, then rebuilds it step by step in the real order from your file. The camera follows the part being added, calmly. You can show the step number, fade the earlier parts, or pause when a submodel is done. Only for files with build steps.':
    '완성된 모델을 보여 준 다음, 파일에 있는 실제 순서대로 한 단계씩 다시 조립해요. 카메라는 지금 놓이는 부품을 차분하게 따라가요. 단계 번호를 보이거나, 앞서 놓인 부품을 흐리게 하거나, 서브모델이 완성될 때 잠깐 멈출 수 있어요. 조립 단계가 있는 파일에서만 쓸 수 있어요.',
  // 구간 (카드 · 공개 화면의 요약)
  'Finished again': '다시 완성된 모습',
  'Builds it again in the real step order, with the camera on the part being added.': '실제 단계 순서대로 다시 조립하고, 카메라는 지금 놓이는 부품에 있어요.',
  'Returns to the finished model with your name.': '완성된 모델로 돌아오고 내 이름이 나와요.',
  // 트랙 이름
  'Fade earlier parts': '앞 부품 흐리게',
  // Make it yours · Motion 안의 Build story
  'Build story': '빌드 스토리',
  'The parts are added in the real build order from your file.': '부품은 파일에 있는 실제 조립 순서대로 놓여요.',
  'Your file has {n} steps. To fit the video, neighbouring steps are shown together ({g} groups, still in order).': '이 파일에는 단계가 {n}개 있어요. 영상에 맞추려고 이웃한 단계가 함께 나와요 (묶음 {g}개, 순서는 그대로예요).',
  'Show step numbers': '단계 번호 보이기',
  'Shows “Step 3 / 12” while each step is added.': '단계가 놓이는 동안 “Step 3 / 12”처럼 번호가 나와요.',
  'Step {n} / {total}': '{n} / {total}단계',
  'Parts already placed turn translucent when the next step starts, so the new one stands out.': '다음 단계가 시작되면 이미 놓인 부품이 반투명해져서 새 부품이 눈에 띄어요.',
  'Your file has {n} steps. Fading is off for builds this long.': '이 파일에는 단계가 {n}개 있어요. 이렇게 긴 조립에서는 흐리게 하기를 쓸 수 없어요.',
  'Pause when a submodel is done': '서브모델이 끝나면 멈추기',
  'Holds for a moment after each submodel is finished.': '서브모델이 하나 완성될 때마다 잠깐 멈춰요.',
  'Needs two or more submodels.': '서브모델이 둘 이상 있어야 해요.',
  'Build story updated': '빌드 스토리를 바꿨어요',
  'Step numbers on': '단계 번호 켬',
  'Earlier parts faded': '앞 부품 흐림',
  'Pauses on': '멈춤 켬',
};
