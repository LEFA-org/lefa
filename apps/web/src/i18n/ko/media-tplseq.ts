// Media Lab Exploded Assembly · Dynamic Assembly (ko) — 템플릿 이름 · 한 줄 · 설명 · 구간 요약 · 필요한 것 · 장면 이름 · 장면 속성 "Assembly sequence" · Make it yours(분해 거리 · 끝에 흩어지기)
import type { Catalog } from '..';

export const mediaTplseq: Catalog = {
  // 템플릿 카드 · 상세
  'Exploded Assembly': '퍼져서 조립',
  'Parts spread out in space, then gather into place.': '부품이 공중에 퍼져 있다가 하나둘 제자리로 모여요.',
  'Parts spread out, then gather into place.': '부품이 퍼져 있다가 제자리로 모여요.',
  'Opens on a close-up of the finished model, then the parts hover spread out in space and gather into place group by group while the camera moves around the model, and ends on the finished model with your name. You can end by letting it fall apart again.':
    '완성한 모델의 한 부분을 가까이서 담으며 시작해요. 이어서 부품이 공중에 퍼진 채 떠 있다가 묶음마다 차례로 제자리에 모이고, 카메라가 모델 둘레를 돌며 따라가요. 마지막은 완성한 모델과 내 이름이 나와요. 원하면 마지막에 부품이 다시 흩어지게 끝낼 수도 있어요.',
  'Parts hover spread out, then gather into place group by group.': '부품이 퍼진 채 떠 있다가 묶음마다 차례로 제자리에 모여요.',
  'The finished model appears with your name.': '완성한 모델과 내 이름이 나와요.',
  'With steps, parts gather in the real build order. Without them, parts gather from the bottom up, which is a guess and not the real order.': '조립 단계가 있으면 실제 조립 순서대로 모여요. 없으면 아래에서 위로 모이는데, 실제 순서가 아니라 보기 좋게 짐작한 순서예요.',
  'Dynamic Assembly': '다이내믹 조립',
  'Each scene builds a different way.': '장면마다 다른 방식으로 조립돼요.',
  'Opens on a close-up of the finished model, then builds it in a few scenes, each with its own way of assembling that fits your model, then slows down for the last big part and ends on a reveal with your name. You can change how any scene builds.':
    '완성한 모델의 한 부분을 가까이서 담으며 시작해요. 이어서 몇 장면에 걸쳐 모델에 맞는 서로 다른 방식으로 조립하고, 마지막 큰 부품에서는 속도를 늦춘 뒤 완성한 모델과 내 이름으로 끝나요. 장면마다 조립 방식은 바꿀 수 있어요.',
  'A few build scenes, each with its own assembly style.': '조립 장면이 몇 개 이어지고, 장면마다 조립 방식이 달라요.',
  // Hook · Reveal 구간 요약 · Dynamic Assembly의 필요한 것 (지운 Cinematic Assembly 카탈로그에서 가져왔다)
  'A close-up of one detail of the finished model.': '완성한 모델의 디테일 한 곳이 가까이 나와요.',
  'The camera pulls back to the finished model with your name.': '카메라가 물러나며 완성한 모델과 내 이름이 나와요.',
  'With steps, parts follow the real build order. Without them, parts are shown from the bottom up, which is a guess and not the real order.': '조립 단계가 있으면 실제 조립 순서를 따라요. 없으면 아래에서 위로 쌓는데, 실제 순서가 아니라 보기 좋게 짐작한 순서예요.',
  // 하이라이트 세기 · 분해 거리 선택지 (지운 Cinematic Assembly 카탈로그에서 가져왔다)
  'Subtle': '은은하게', 'Normal': '보통', 'Strong': '강하게',
  'Near': '가까이',
  // 장면 이름 (Dynamic Assembly의 조립 장면 · 아직 놓이지 않은 부품 줄)
  'Opening build': '첫 조립', 'Middle build': '중간 조립', 'Final part': '마지막 부품', 'Not placed yet': '아직 놓이지 않음',
  // 장면 속성: Assembly sequence
  'Assembly sequence': '조립 방식',
  'Assembly sequence updated': '조립 방식을 바꿨어요',
  'Couldn’t change how this scene builds': '이 장면의 조립 방식을 바꾸지 못했어요',
  'Couldn’t read the 3D model, so the sequence can’t be changed here.': '3D 모델을 읽지 못해서 여기서는 조립 방식을 바꿀 수 없어요.',
  'Reading the 3D model. You can change the sequence in a moment.': '3D 모델을 읽는 중이에요. 잠시 뒤에 조립 방식을 바꿀 수 있어요.',
  'Reset all': '모두 되돌리기',
  '{name}: reset': '{name}: 되돌리기',
  'Choose submodels': '서브모델 고르기',
  'Far': '멀리',
  'Sharp stop': '또렷하게 멈춤', 'Long slow stop': '길게 감속',
  // Make it yours: Exploded Assembly
  'How far the parts spread out before they gather into place.': '부품이 얼마나 멀리 퍼졌다가 제자리로 모일지 정해요.',
  'End with it falling apart': '끝에서 다시 흩어지기',
  'After the finished model, the parts spread out again.': '완성한 모델을 보여 준 뒤 부품이 다시 퍼져요.',
  'Close spread': '가깝게 펼치기', 'Wide spread': '멀리 펼치기', 'Falls apart at the end': '끝에서 흩어짐',
  'Exploded Assembly updated': '퍼져서 조립을 바꿨어요',
};
