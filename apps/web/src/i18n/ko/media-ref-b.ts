// Media Lab 한국어 후속 · 호출부 정리 (B1 ~ B3 리팩터 목록): 영어 어순으로 조각을 이어 붙이던 곳을 완성 문장 키로 바꿨다.
// 수에 따라 단수 · 복수 키를 나눈 것은 영어 화면이 그대로("1 file" · "3 files")여야 해서다. 서버가 보내는 영어 문장은 그대로 두고 이름이 없을 때만 다른 키를 고른다
import type { Catalog } from '..';

export const mediaRefB: Catalog = {
  // 내보내기 점검: 파일 이름이 없으면 {name} 없는 문장 (서버 media-export/checks)
  'This file was removed from Media. Replace it or delete the clip.': '이 파일이 미디어에서 삭제됐어요. 파일을 바꾸거나 클립을 삭제해 주세요.',
  'This file is still uploading': '이 파일을 아직 올리는 중이에요',
  'We can’t use this video clip': '이 영상 클립을 쓸 수 없어요',
  'This video clip is too large': '이 영상 클립이 너무 커요',
  'This video clip starts after its end': '이 영상 클립의 시작이 끝보다 뒤예요',
  // 파일 확인 화면 제목
  '{n} file couldn’t be added': '파일 {n}개를 넣지 못했어요',
  '{n} files couldn’t be added': '파일 {n}개를 넣지 못했어요',
  'Your model is ready, with {n} note': '모델이 준비됐어요. 참고할 점이 {n}개 있어요',
  'Your model is ready, with {n} notes': '모델이 준비됐어요. 참고할 점이 {n}개 있어요',
  // 타임라인 복사 · 붙여넣기 토스트
  'Copied text clip': '글자 클립을 복사했어요',
  'Copied element': '요소를 복사했어요',
  'Copied music clip': '음악 클립을 복사했어요',
  'Pasted text clip': '글자 클립을 붙여넣었어요',
  'Pasted element': '요소를 붙여넣었어요',
  'Pasted music clip': '음악 클립을 붙여넣었어요',
  // 글자 카드를 넣은 토스트
  'Title card added': '제목 카드를 넣었어요',
  'Lower third added': '하단 자막을 넣었어요',
  'Ending card added': '엔딩 카드를 넣었어요',
  // 비트 · 음악
  'Moved {n} scene end to the beat. Undo puts them back.': '장면 끝 {n}곳을 비트에 맞췄어요. 되돌리기를 누르면 원래대로 돌아가요.',
  'Moved {n} scene ends to the beat. Undo puts them back.': '장면 끝 {n}곳을 비트에 맞췄어요. 되돌리기를 누르면 원래대로 돌아가요.',
  '{n} beats · about {bpm} BPM · from the first {s} seconds of the file': '파일 앞부분 {s}초에서 비트 {n}개를 찾았어요 (약 {bpm} BPM)',
  '{name} · Muted': '{name} · 소리 끔',
  // 모델 투어
  'Made as Compact. Auto now picks Walk.': '컴팩트 구성으로 만들었고, 지금 자동으로 고르면 둘러보기 구성이 돼요.',
  'Made as Walk. Auto now picks Compact.': '둘러보기 구성으로 만들었고, 지금 자동으로 고르면 컴팩트 구성이 돼요.',
  'Close-up {n} is now {name}': '클로즈업 {n}번을 바꿨어요: {name}',
  'In close-up {n}|badge': '클로즈업 {n}에 쓰는 중',
  // 캐러셀 슬라이드 이동줄 (<0> = 굵게, <1> = 흐리게)
  '<0>Slide {n}</0> <1>of {total} · {name}</1>': '<0>슬라이드 {n}</0><1>/{total} · {name}</1>',
  // 장면 이름 Ending(서버)과 갈라 둔 탭 이름
  'Ending|segment': '엔딩',
};
