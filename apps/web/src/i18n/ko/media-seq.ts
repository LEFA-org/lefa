// Media Lab 조립 시퀀스 모듈 (ko) — 종류 이름 · 설명 · 설정 이름표 · 선택지 (assembly-sequence 레지스트리의 label)
import type { Catalog } from '..';

export const mediaSeq: Catalog = {
  Sequential: '하나씩 조립',
  Exploded: '분해도에서 조립',
  'Parts appear one by one, or in small bursts, and snap into place.': '부품이 하나씩, 또는 몇 개씩 나타나 제자리에 딱 맞물려요.',
  'Parts hover in a tidy exploded layout, then gather into place group by group.': '부품이 가지런한 분해도로 떠 있다가, 묶음마다 차례로 모여 제자리에 맞물려요.',
  Floating: '공중에서 조립',
  Submodel: '서브모델',
  'Parts drift calmly in the air above the model, then glide together and settle into place.': '부품이 모델 위 공중에서 차분히 떠 있다가, 부드럽게 모여 제자리에 내려앉아요.',
  'Each submodel is built on its own, then the finished pieces join the main body.': '서브모델을 하나씩 따로 조립한 뒤, 완성된 덩어리가 몸체에 결합해요.',
  // 설정 이름표
  'Assembly speed': '조립 속도',
  'Part-to-part delay': '부품 사이 간격',
  'Starting layout': '시작 모습',
  'Spread distance': '펼치는 거리',
  'Approach direction': '들어오는 방향',
  'Part spin': '부품 회전',
  'Parts moving at once': '동시에 움직이는 부품 수',
  'Motion curve': '움직임 곡선',
  'Snap feel': '맞물리는 느낌',
  'Highlight on parts': '부품 강조',
  'Play in reverse': '거꾸로 재생',
  'Parts to include': '넣을 부품',
  // 선택지
  'Appear near the spot': '제자리 근처에서 나타나기',
  'Exploded layout': '분해도로 시작',
  'Drop in from above': '위에서 내려오기',
  'Rise from below': '아래에서 올라오기',
  'Slide in from the left': '왼쪽에서 들어오기',
  'Slide in from the right': '오른쪽에서 들어오기',
  'Come in from the front': '앞에서 들어오기',
  'Come in from behind': '뒤에서 들어오기',
  'Fly in from the sides': '옆에서 날아오기',
};
