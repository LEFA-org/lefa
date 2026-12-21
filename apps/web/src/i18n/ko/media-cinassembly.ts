// Media Lab Cinematic Assembly (ko) — 템플릿 이름 · 한 줄 · 설명 · 구간 요약 · 필요한 것 · Make it yours(하이라이트 세기 · 카메라 거리)
import type { Catalog } from '..';

export const mediaCinassembly: Catalog = {
  'Cinematic Assembly': '시네마틱 조립',
  'Parts appear, light up and snap together.': '부품이 하나씩 나타나 빛을 받고 딱 맞물려요.',
  'Opens on a close-up of the finished model, then each part appears, lights up and snaps into place while the camera follows the build, and ends on a slow reveal with your name. The order comes from your build steps when the file has them.':
    '완성한 모델의 한 부분을 가까이서 담으며 시작해요. 이어서 부품이 하나씩 나타나 빛을 받고 제자리에 딱 맞물리고, 카메라가 조립을 따라가요. 마지막은 천천히 물러나며 완성한 모델과 내 이름이 나와요. 파일에 조립 단계가 있으면 그 순서를 따라요.',
  // 구간 (카드 · 공개 화면의 요약)
  'A close-up of one detail of the finished model.': '완성한 모델의 디테일 한 곳이 가까이 나와요.',
  'Parts appear one by one and snap together while the camera follows.': '부품이 하나씩 나타나 맞물리고, 카메라가 따라가요.',
  'The camera pulls back to the finished model with your name.': '카메라가 물러나며 완성한 모델과 내 이름이 나와요.',
  // 필요한 것
  'With steps, parts follow the real build order. Without them, parts are shown from the bottom up, which is a guess and not the real order.': '조립 단계가 있으면 실제 조립 순서를 따라요. 없으면 아래에서 위로 쌓는데, 실제 순서가 아니라 보기 좋게 짐작한 순서예요.',
  // Make it yours
  'Part highlight': '부품 강조',
  'Subtle': '은은하게', 'Normal': '보통', 'Strong': '강하게',
  'How strongly the part that is moving in is lit while the rest dims.': '들어오는 부품을 얼마나 밝게 비추고 나머지를 얼마나 어둡게 할지 정해요.',
  'Camera distance': '카메라 거리',
  'Near': '가까이',
  'Near keeps the camera nearer to the parts being added.': '가까이를 고르면 카메라가 조립 중인 부품 쪽으로 더 다가가요.',
  'Subtle highlight': '약한 강조', 'Strong highlight': '강한 강조', 'Near camera': '가까운 카메라',
  'Cinematic Assembly updated': '시네마틱 조립을 바꿨어요',
};
