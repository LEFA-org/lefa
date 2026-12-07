// Media Lab 구도 (계획 3.1 · 3.2 — 모델 크기 · 글자 자리 · 작은 카메라 움직임) (ko) — media-export checks(글자-모델 겹침), media-scene templates(장면 설명)
import type { Catalog } from '..';

export const mediaFrame: Catalog = {
  // 내보내기 전 점검: 글자가 모델을 덮을 때
  '{label} covers the model': '{label} 글자가 모델을 가려요',
  'Text covers the model': '글자가 모델을 가려요',
  'Part of the model is behind this text. Move the text, or change the camera so the model sits beside it.': '모델 일부가 이 글자 뒤에 있어요. 글자를 옮기거나, 모델이 글자 옆에 오도록 카메라를 바꿔 주세요.',
  // 템플릿 장면 설명 (마지막 장면이 360° 회전 대신 반대쪽 3/4까지 돌아요)
  'a last turn with title and your name': '제목과 내 이름을 띄우고 마지막으로 한 번 더 돌아요',
  'Every brick lands in build order, then the finished model turns to its other side with its part count.': '브릭이 조립 순서대로 놓이고, 완성된 모델이 부품 수와 함께 반대쪽으로 돌아요.',
  'a quarter turn with the part count': '부품 수를 띄우고 4분의 1 바퀴 돌아요',
};
