// Media Lab 이미지 모드 글자 패널 (FT-MI-T0~TM1 · D25): 글자 레이어를 고르면 오른쪽 칸이 글꼴 · 글자 색 패널로 바뀐다. 영어 문장이 키 (영어 카탈로그는 없다)
import type { Catalog } from '..';

export const mediaImageText: Catalog = {
  'Whole image': '이미지 전체',
  'Text layer': '글자 레이어',
  'Text · {name}': '글자 · {name}',
  'Text look': '글자 모양',
  // 기존 'Weight'는 "무게"로 번역돼 있어 글자 굵기는 문맥 키로 나눈다
  'Weight|font weight': '굵기',
  'Text colour': '글자 색',
  'Custom colour': '직접 고르기',
  'Colour code': '색 번호',
  'Type # and 6 letters or digits, like #F2C94C.': '#와 6자리 숫자·영문으로 입력해 주세요. 예: #F2C94C',
  'Your kit colours': '내 키트 색',
  'Colours from your saved kit.': '저장해 둔 키트의 색이에요',
  'Kit colour {n}': '키트 색 {n}',
  'Changes here apply to this text only. Press Esc to go back to the whole image.': '바꾼 것은 이 글자에만 적용돼요. Esc를 누르면 이미지 전체로 돌아가요.',
  // 글꼴 목록 (사이드바 안 화면)
  'Choose a font': '글꼴 고르기',
  'A little town built from bricks': '브릭으로 만든 나의 작은 마을',
  'Korean · English': '한글 · 영문',
  'Korean · English · Japanese': '한글 · 영문 · 일본어',
  'Default|font': '기본',
  'Text the font doesn’t have is shown in the default font or a system font.': '글꼴에 없는 글자는 기본 글꼴이나 시스템 글꼴로 나와요.',
  'View font licences': '글꼴 저작권 보기',
  'Use the arrow keys to move and Enter to choose. Esc goes back to the Text panel.': '화살표 키로 옮기고 Enter로 골라요. Esc를 누르면 글자 패널로 돌아가요.',
};
