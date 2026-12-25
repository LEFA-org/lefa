// Media Lab 조립 덩어리 나누기 화면 (ko) — "조립" 템플릿 (MEDIA_ASSEMBLY_V1). 처음 만들 때 열리는 화면 · 조립 패널의 다시 열기 단추 · 속도 슬라이더 아래 안내
import type { Catalog } from '..';

export const mediaChunks: Catalog = {
  // 화면 이름 · 머리말
  'Split assembly into chunks': '조립 덩어리 나누기',
  'Assembly chunks': '조립 덩어리',
  'These are the parts built one at a time. Skip this and we’ll build it the recommended way.': '따로 조립할 부분이에요. 그냥 넘기면 추천대로 만들어요.',
  '{n} recommended · {parts}': '추천 {n}개 · {parts}',
  '{chunks} · {parts} · edited': '{chunks} · {parts} · 고침',
  'unit:chunk': '덩어리 {n}개',
  'Reset to recommended': '추천으로 되돌리기',
  'Chunk {n}': '덩어리 {n}',
  // 3D 화면
  'The {chunks} we recommend, shown in color': '추천 {chunks}를 색으로 나눠 놓았어요',
  'Tap a part to move it to another chunk': '부품을 누르면 다른 덩어리로 옮길 수 있어요',
  '{name} · angle fixed': '{name} · 각도 고정',
  // 덩어리 줄
  'Auto · {speed}': '자동 · {speed}',
  'Fixed · {speed}': '고정 · {speed}',
  'Fixed angle': '각도 고정',
  'Lock the current angle': '지금 각도로 고정',
  'The camera holds the angle you see now. Even if some parts can’t be seen from it, it won’t turn to show them.': '지금 미리보기에서 보는 각도로 고정해요. 이 각도에서 안 보이는 부품이 있어도 카메라를 돌리지 않아요.',
  'Fix it at this angle again': '지금 보는 각도로 다시 고정',
  'Build earlier': '먼저 조립하기',
  'Build later': '나중에 조립하기',
  'Split up': '나누기',
  'Merge down': '아래와 합치기',
  'Has a warning': '경고가 있어요',
  'It’s built before its support, so it may look like it starts in mid-air. Move it lower in the list.': '받침보다 먼저 놓여요. 받침 없이 공중에서 시작하는 것처럼 보일 수 있어요. 아래로 내려 주세요.',
  // 부품 옮기기 · 나누기
  '{parts} selected': '{parts} 선택',
  '{part} in {chunk}': '{chunk}에 있는 {part}',
  'Move to chunk': '옮길 덩어리',
  'Already here': '지금 여기',
  'Tap the parts to split off · {n} selected': '나눌 부품을 눌러 보세요. {n}개 골랐어요',
  'Make a new chunk': '새 덩어리로',
  'You can have up to {n} chunks.': '덩어리는 최대 {n}개까지 만들 수 있어요.',
  'Leave at least one part behind.': '한 개는 남겨 주세요.',
  // 아래 단추
  'Build with the recommendation': '추천대로 만들기',
  'Build this way': '이대로 만들기',
  'You can split again later from the Assembly panel.': '나중에 조립 패널에서 다시 나눌 수 있어요.',
  'Your changes are used for the video.': '고친 대로 영상을 만들어요.',
  'There’s a warning. You can still build it this way.': '경고가 1개 있어요. 그대로 만들 수도 있어요.',
  'There are {n} warnings. You can still build it this way.': '경고가 {n}개 있어요. 그대로 만들 수도 있어요.',
  // 되돌리기 토스트
  'Assembly chunks: {chunks}': '조립 덩어리: {chunks}',
  'Assembly chunks: recommended': '조립 덩어리: 추천대로',
  // 조립 패널
  'Split into chunks · {n}': '덩어리 나누기 · {n}개',
  'Set the build order and camera angle for each chunk. This reopens the screen you saw when you first made it.': '조립 순서와 카메라 각도를 덩어리별로 정해요. 처음 만들 때 보인 화면을 다시 열어요.',
  'This model is long, so it can’t go slower than {value}.': '이 모델은 길어서 {value}보다 더 느리게는 만들 수 없어요.',
};
