// Media Lab 템플릿 개편 S3 (ko) — Exploded View: 템플릿 이름 · 한 줄 · 설명 · Variant · 구간 · 필요한 것 (계약서 LEFA_Media_Template_Overhaul_Contract 3장)
import type { Catalog } from '..';

export const mediaTplv3Exploded: Catalog = {
  'Exploded View': '분해 뷰',
  'Parts pull apart, then snap back.': '부품이 벌어졌다가 제자리로 돌아와요.',
  'Shows the finished model, pulls its parts apart, moves the camera in between them, then puts every part back and returns to the first view. Choose how it comes apart: from the center, in layers, side to side, or by submodel.':
    '완성된 모델을 보여 준 뒤 부품을 벌리고, 카메라가 부품 사이로 다가가요. 모든 부품이 제자리로 돌아오면 처음 화면으로 끝나요. 벌어지는 방식은 중심에서, 층별로, 좌우로, 서브모델별로 고를 수 있어요.',
  // Variant
  Radial: '방사형',
  Vertical: '위아래',
  Horizontal: '좌우',
  Submodel: '서브모델',
  // 구간 (카드 · 공개 화면의 요약)
  'Pull apart': '벌어짐',
  Inspect: '살펴보기',
  Return: '재결합',
  'The parts move apart.': '부품이 서서히 벌어져요.',
  'The camera moves in between the parts.': '카메라가 벌어진 부품 사이로 다가가요.',
  'The parts come back together.': '부품이 차례로 제자리에 돌아와요.',
  'Returns to the first view with your name.': '처음 화면으로 돌아가고 내 이름이 나와요.',
  // 필요한 것
  'Submodels, for the Submodel look': '서브모델 (서브모델 방식에 필요해요)',
  'Without them, the parts are grouped by where they sit in the model.': '없으면 모델 안의 위치에 따라 부품을 나눠서 벌려요.',
  'Photos alone can’t show parts moving apart.': '사진만으로는 부품이 벌어지는 모습을 보여 줄 수 없어요.',
  // 트랙 이름
  Reassemble: '재결합',
};
