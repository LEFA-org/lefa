// Media Lab 템플릿 개편 S4 (ko) — Infinite Loop: 템플릿 카드 · Loop 묶음(Variant · 루프 점검) · 품질 점검 · 내보내기 패널의 엔딩 안내와 이음새 확인 (설계 F9 · F9b · F9c · F9d)
import type { Catalog } from '..';

export const mediaTplV3Loop: Catalog = {
  // 템플릿 (media-scene/templates — 목록 · 공개 화면 · 카드)
  'Infinite Loop': '무한 루프',
  'A short clip that repeats forever.': '끝나면 처음으로 이어져서 계속 반복되는 짧은 영상이에요.',
  'A six-second clip whose last frame leads straight into the first, so it repeats without a jump. Pick Orbit, Expand and collapse, or Build and break. No text, and no ending card by default.':
    '마지막 장면이 첫 장면으로 바로 이어지는 6초 영상이라 끊김 없이 반복돼요. 한 바퀴, 펼쳤다 모으기, 쌓았다 부수기 중에서 고를 수 있어요. 글자와 엔딩 카드는 기본으로 없어요.',
  'The camera circles the model once and meets itself. Other variants pull the parts apart or build them again.': '카메라가 모델을 한 바퀴 돌아서 처음 자리로 돌아와요. 다른 방식은 부품을 펼치거나 다시 쌓아요.',
  'Photos alone can’t make a loop.': '사진만으로는 루프를 만들 수 없어요.',
  'Expand and collapse': '펼쳤다 모으기',
  'Build and break': '쌓았다 부수기',
  Break: '부수기',
  // Loop 묶음
  Variant: '방식',
  'The camera circles once and meets itself.': '카메라가 한 바퀴 돌아서 처음 자리로 돌아와요.',
  'Parts spread out and pull back in.': '부품이 펼쳐졌다가 다시 모여요.',
  'The model breaks apart, then builds again.': '모델이 부서졌다가 다시 쌓여요.',
  'Loop variant: {name}': '루프 방식: {name}',
  'Loop check': '루프 점검',
  Seamless: '매끄러워요',
  'Check the seam': '이음새 확인',
  'The last frame leads smoothly into the first.': '마지막 프레임이 첫 프레임으로 매끄럽게 이어져요.',
  'The last frame jumps to the first, so the loop shows a hitch. Try Orbit, or make the move shorter.': '마지막 프레임에서 첫 프레임으로 넘어갈 때 튀어서 반복하면 끊겨 보여요. 한 바퀴로 바꾸거나 움직임을 줄여 보세요.',
  'Change at the seam: {ratio}× a normal frame step (limit {max}×, TBD)': '이음새의 변화: 보통 한 프레임 변화의 {ratio}배 (한도 {max}배, TBD)',
  // 품질 점검 · 내보내기 패널
  'The loop shows a hitch at the seam': '루프 이음새가 끊겨 보여요',
  'The loop closes smoothly': '루프 이음새가 자연스러워요',
  'The ending card comes after the last frame, so the end doesn’t lead into the start. Turn the ending off to keep the loop.': '엔딩 카드가 마지막 프레임 뒤에 붙어서 끝이 처음으로 이어지지 않아요. 루프를 지키려면 엔딩을 꺼 주세요.',
  'The last frame jumps to the first. Try Orbit, or make the move shorter.': '마지막 프레임에서 첫 프레임으로 넘어갈 때 튀어요. 한 바퀴로 바꾸거나 움직임을 줄여 보세요.',
  'Loops start with the ending off. With an ending, the end no longer leads into the start.': '루프 영상은 엔딩이 꺼져 있어요. 엔딩을 붙이면 끝에서 처음으로 이어지지 않아요.',
  'The ending breaks the loop. It will look like a jump when the video repeats.': '엔딩이 붙으면 끝에서 처음으로 이어지지 않아요. 영상이 반복될 때 끊겨 보여요.',
};
