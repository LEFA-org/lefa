// 스튜디오 작품 화면 개요 탭의 제작 기록 카드 (D23 FT-BL, ko): 제목 · 설명 · 쓰기 단추 · 빈 상태. 해요체, 변수 뒤 조사 자리표시 없음
// 'Build Log' · 'Draft' · 'Published' · 'Only me' · 'See all' · 'No text'는 기존 키를 그대로 쓴다
import type { Catalog } from '..';

export const studioBuildlog: Catalog = {
  'Build Log · {n}': '제작 기록 · {n}개',
  'Progress posts linked to this work. Published ones show on its page, newest first.': '이 작품에 연결한 진행 게시물이며, 공개한 글은 작품 페이지에 최신순으로 보여요.',
  'Write a build log entry': '제작 기록 쓰기',
  'See all · {n}': '모두 보기 · {n}개',
  'No build log yet': '아직 제작 기록 없음',
  'Post as you build. Photos and notes you publish show on the work page.': '만들면서 틈틈이 올리면 공개한 사진과 메모가 작품 페이지에 보여요.',
  'Build Log entries': '제작 기록 목록',
};
