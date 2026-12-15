// Media Lab 장면 이름 (ko): 템플릿 이름만 영어, 장면 이름은 한국어. 장면 이름 자리(sceneName · 편집기 묶음 요약)만 t.ctx(키, 'scene')으로 읽는다.
// 맨 키(Timelapse · Final · Before · After · Ending)는 그대로다: 묶음 · 탭 이름(영어), 촬영 안내 · 글자 서식의 Before/After, 세그먼트 탭 Ending
import type { Catalog } from '..';

export const mediaSceneNames: Catalog = {
  'Timelapse|scene': '타임랩스',
  'Final|scene': '마무리',
  'Before|scene': '비포',
  'After|scene': '애프터',
  'Ending|segment': '엔딩',
};
