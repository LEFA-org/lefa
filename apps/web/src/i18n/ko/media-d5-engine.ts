// Media Lab 편집기 D5 엔진 (ko): 템플릿 바꾸기 요약 · 긴 제목 점검 · 템플릿 잠금 까닭 · 변환 뒤 다시 적용 (api media-scene switch-summary · quality · template-state)
import type { Catalog } from '..';

export const mediaD5Engine: Catalog = {
  // 템플릿 바꾸기 알림 (결정 1) — 목록은 Intl.ListFormat으로 잇는다 (조사를 붙이지 않는다). music · camera · background는 media.ts
  'Kept: {list}.': '그대로 둔 것: {list}.',
  'Changed: {list}.': '바뀐 것: {list}.',
  'your text': '내 글',
  photos: '사진',
  videos: '영상',
  'photos and videos': '사진과 영상',
  logo: '로고',
  scenes: '장면',
  'text layout': '글자 자리',
  // 긴 제목 (결정 7)
  'Your title is long and will be cut': '제목이 길어서 잘려요',
  'It needs {need} lines and the title has room for {have}, so the end is replaced with “…”. Use a shorter work name to show all of it.':
    '{need}줄이 필요한데 제목 자리는 {have}줄이라 끝이 “…”로 바뀌어요. 다 보이게 하려면 작품 이름을 줄여 주세요.',
  // 템플릿 잠금 (Assembly Preview). "Needs build steps in the file"은 media-director
  'Needs a 3D model': '3D 모델이 있어야 해요',
  'The model is still converting': '모델을 아직 준비하고 있어요',
  'This file has {n} step.': '이 파일은 {n}단계예요.',
  'This file has {n} steps.': '이 파일은 {n}단계예요.',
  // 변환 뒤 다시 적용 (결정 9)
  'The model is ready. Apply the template again?': '모델이 준비됐어요. 템플릿을 다시 적용할까요?',
};
