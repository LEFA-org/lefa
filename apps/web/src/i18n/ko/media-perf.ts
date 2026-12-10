// Media Lab 편집기 — 모델 정보를 기다리는 템플릿 바꾸기 (조립 미리보기 끊김 슬라이스): 갤러리 카드의 기다림 안내 · 모델을 읽지 못했을 때 — components/media/editor-shell
import type { Catalog } from '..';

export const mediaPerf: Catalog = {
  'Your model is still loading. This template applies as soon as it’s ready.': '모델을 아직 불러오고 있어요. 다 되면 이 템플릿을 바로 적용해요.',
  'Couldn’t read your 3D model, so the template stayed the same.': '3D 모델을 읽지 못해서 템플릿을 바꾸지 않았어요.',
  'We couldn’t find build steps in your 3D model, so the template stayed the same.': '3D 모델에서 조립 단계를 찾지 못해서 템플릿을 바꾸지 않았어요.',
  'Your 3D model is taking too long to load, so the template stayed the same.': '3D 모델을 불러오는 데 너무 오래 걸려서 템플릿을 바꾸지 않았어요.',
  'Pick the template again in a moment.': '잠시 뒤에 템플릿을 다시 골라 주세요.',
};
