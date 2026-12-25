// Media Lab 조립 템플릿 · 조립 스타일 (ko) — 조립 재설계 S2 (플래그 MEDIA_ASSEMBLY_V1). 이름 · 한 줄 · 설명 · 구간 요약 · 스타일 이름과 설명 · 안내
import type { Catalog } from '..';

export const mediaAssembly: Catalog = {
  // 템플릿 카드 · 상세 ('Assembly'는 장면 이름으로 이미 있다 — media.ts)
  'Pick how your model comes together.': '모델이 조립되는 방식을 골라요.',
  'Opens on a close-up of the finished model, builds it up in the style you pick, and ends on the finished model with your name. Pick how it comes together: by the manual, one step at a time, or laid out on the floor and built up beside it.':
    '완성한 모델의 한 부분을 가까이서 담으며 시작해요. 이어서 고른 스타일로 모델을 조립하고, 마지막은 완성한 모델과 내 이름으로 끝나요. 설명서처럼 한 단계씩 쌓거나, 부품을 바닥에 펼쳐 두고 옆에서 조립하게 할 수 있어요.',
  'The model comes together in the style you pick.': '고른 스타일로 모델이 조립돼요.',
  // 조립 스타일 (Make it yours › Motion)
  'Assembly style': '조립 스타일',
  'By the manual': '설명서처럼',
  'Parts go in the way a person builds from the instructions: one at a time along their own axis, then pressed in.': '설명서를 보고 조립하듯 부품을 하나씩 제 축을 따라 넣고 눌러 끼워요.',
  'Spread and gather': '퍼져서 모이기',
  'One step at a time, the key parts one by one.': '한 단계씩, 중요한 부품은 하나씩 나와요.',
  'Every part is laid out on the floor, then built up beside it.': '부품을 바닥에 펼쳐 두고 옆에서 조립해요.',
  'Assembly style: {name}': '조립 스타일: {name}',
  // 조립 속도 슬라이더 ('Assembly speed'는 media-seq에 있다)
  'Slower': '느리게',
  'Faster': '빠르게',
  'About {n}s of assembly': '조립 약 {n}초',
  'The target length sets the assembly speed.': '목표 길이에 맞춰 조립 속도가 정해져요.',
  'At this length, parts may overlap as they fly in.': '이 길이에서는 부품이 날아오며 서로 겹쳐 보일 수 있어요.',
  'Assembly speed: {value}': '조립 속도: {value}',
  'This model has no build steps, so it’s built from the bottom up.': '이 모델에는 조립 단계가 없어서 아래에서 위로 쌓는 순서로 나와요.',
};
