// Media Lab 템플릿 통합 A (ko) — 시네마틱 쇼케이스(옛 Cinematic Reveal + Satisfying Build) · "Build the model first" · 옛 프로젝트 안내 (설계 D11 TPL01 · TPL02 · TPL06)
import type { Catalog } from '..';

export const mediaTplMerge: Catalog = {
  // 템플릿 (media-scene/templates — 목록 · 공개 화면)
  'Cinematic Showcase': '시네마틱 쇼케이스',
  'Open, build, reveal.': '천천히 돌며 시작하고, 조립한 뒤 완성된 모습이 나와요.',
  'Opens on a slow turn with the work name, builds the model, then turns to its other side with your name and the part count. Turn the build off for quick cuts of the finished model instead.':
    '작품 이름과 함께 천천히 돌며 시작하고, 모델을 조립한 뒤 반대쪽으로 돌며 내 이름과 부품 수를 띄워요. 조립을 끄면 완성된 모델의 짧은 컷으로 바뀌어요.',
  'Opening': '오프닝',
  'a slow turn with the work name': '작품 이름과 함께 천천히 돌아요',
  'the model builds up, or quick cuts of it': '모델이 쌓이거나, 완성된 모델이 짧은 컷으로 나와요',
  'a last turn with the title, your name and the part count': '제목, 내 이름, 부품 수와 함께 마지막으로 돌아요',
  'Without steps, this part shows quick cuts of the finished model. Turn on “Build the model first” for a build that shows the look, not the real order.':
    '단계가 없으면 이 부분은 완성된 모델의 짧은 컷이에요. ‘모델 먼저 조립하기’를 켜면 조립 장면이 나오지만, 실제 순서가 아니라 겉모습에 맞춘 조립이에요.',
  // Build 묶음 (Make it yours 맨 위 · 폰 템플릿 시트)
  'Build the model first': '모델 먼저 조립하기',
  'Reading your model…': '모델을 읽고 있어요…',
  'Skips the build. Shows quick cuts of the finished model instead.': '조립을 건너뛰고 완성된 모델의 짧은 컷이 나와요.',
  'Your file has build steps, so bricks arrive in the real order.': '파일에 조립 단계가 있어서 실제 순서대로 브릭이 쌓여요.',
  'Your file has no build steps, so this shows the look, not the real order.': '파일에 조립 단계가 없어서 실제 순서가 아니라 겉모습에 맞춰 조립해요.',
  'The model builds first': '모델을 먼저 조립해요',
  'Quick cuts instead of the build': '조립 대신 짧은 컷이 나와요',
  'Directions are used when the build is on.': '방향은 조립을 켰을 때 쓰여요.',
  'Build first': '먼저 조립',
  'Quick cuts': '짧은 컷',
  'Video length': '영상 길이',
  // 옛 프로젝트 안내 (한 번만)
  'This project used {name}': '{name} 템플릿으로 만든 편집 작업',
  'That template is now part of {name}, so it opens there. Your scenes, words and camera are exactly as you left them.':
    '그 템플릿은 이제 {name}에 들어가 있어서 여기서 열려요. 장면, 글자, 카메라는 그대로예요.',
  'That template was removed. It opens in {name}. Your scenes, words and highlights are exactly as you left them.':
    '그 템플릿이 없어져서 {name}에서 열려요. 장면, 글자, 강조는 그대로예요.',
};
