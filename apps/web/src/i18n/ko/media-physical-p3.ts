// Media Lab 실물 창작자 P3 (ko) — Technique Tutorial · Photo carousel (단계 설명 · 부품 줄 · 슬라이드 내보내기). 해요체, 변수 뒤 조사 자리표시 없음. 템플릿 이름은 P1 · P2 선례대로 영어 그대로
import type { Catalog } from '..';

export const mediaPhysicalP3: Catalog = {
  // 템플릿 카드 · 이름
  'Technique Tutorial': 'Technique Tutorial',
  'Photo carousel': 'Photo carousel',
  'Step photos with short captions': '단계 사진에 짧은 설명을 붙여요',
  'Step slides to post as images': '단계 슬라이드를 이미지로 올려요',
  'A title, one scene for each step with a number, a short caption and the parts used, then the result with your credit. Each photo you add becomes one step.': '제목, 단계마다 번호와 짧은 설명과 쓴 부품이 든 장면 하나, 그리고 크레딧이 든 결과로 이어져요. 사진 한 장이 단계 하나가 돼요.',
  'The same step slides as Technique Tutorial, made to post as pictures. Export them together as a .zip or one by one. Made on your device and counted as one image.': 'Technique Tutorial과 같은 단계 슬라이드를 이미지로 올리기 좋게 만들어요. .zip으로 한꺼번에 받거나 한 장씩 받을 수 있어요. 내 기기에서 만들고 이미지 1개로 세어요.',
  'One photo for each step. Add a short caption to each one.': '단계마다 사진 한 장이 필요해요. 단계마다 짧은 설명을 붙여요.',
  'One photo for each step. Slides are exported as images.': '단계마다 사진 한 장이 필요해요. 슬라이드는 이미지로 내보내요.',
  'the finished build and your name': '완성한 작품과 이름',
  'a step photo with a number, a caption and the parts': '번호와 설명과 부품이 든 단계 사진',
  'the result with your credit': '크레딧이 든 결과',
  // 장면 이름 · 글자 줄 이름
  'Title': '제목',
  'Cover': '표지',
  'Result': '결과',
  'Step 1': '단계 1', // 템플릿 카드의 장면 이름 (실제 장면 이름은 Step {n})
  'Step {n}': '단계 {n}',
  'Step numbers': '단계 번호',
  'Step captions': '단계 설명',
  'Step parts 1': '단계 부품 1',
  'Step parts 2': '단계 부품 2',
  'Step parts 3': '단계 부품 3',
  'Step parts 4': '단계 부품 4',
  'Step parts (text)': '단계 부품 (글)',
  'Step number': '단계 번호',
  // 품질 점검
  'The caption in step {n} is cut': '단계 {n}의 설명이 잘려요',
  'The picture shows two lines. Shorten it to {max} characters or fewer.': '그림에는 두 줄까지만 보여요. {max}자 이하로 줄여 보세요.',
  'Step {n} lists more parts than fit': '단계 {n}의 부품이 다 들어가지 않아요',
  'Only the first {max} appear in the picture.': '그림에는 앞의 {max}개만 나와요.',
};
