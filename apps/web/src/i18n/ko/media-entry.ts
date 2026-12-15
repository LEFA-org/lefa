// Studio IA v2 S6 · 작품에서 Media Lab으로 (D22 D1 · D2 · D3): 새 작업 Setup의 출처 줄 · v2가 꺼졌을 때의 안내 · 목록의 탭 · 작품 필터 · 작품 이름 / 독립 작업
import type { Catalog } from '..';

export const mediaEntry: Catalog = {
  // 목적 (media-entry-config ENTRY_PRESETS — 'Cover image'는 계정 화면의 '커버 이미지'와 겹쳐서 문맥을 붙인다)
  'Cover image|media entry': '표지 이미지',
  'Gallery image|media entry': '갤러리 이미지',
  'Promo video|media entry': '홍보 영상',
  // 새 작업 Setup의 출처 줄
  'From {work}': '“{work}” 작품에서',
  '{photos} you picked': '고른 {photos}',
  'All {photos} in this work': '이 작품의 {photos} 전부',
  'The 3D model of this work': '이 작품의 3D 모델',
  'Uses what’s already in your work, so nothing is uploaded again. The result goes into this work only when you apply it.': '작품에 있는 것을 그대로 써서 다시 올리지 않아요. 결과는 적용할 때만 이 작품에 들어가요.',
  // Media Lab v2가 꺼져 있을 때 작품에서 온 주소
  'This isn’t available yet': '아직 준비 중인 기능',
  'Editing from a work in Media Lab is coming soon. Nothing was made and your work hasn’t changed.': '작품에서 미디어 랩으로 바로 편집하는 기능은 곧 열려요. 아무것도 만들지 않았고 작품도 그대로예요.',
  'Back to your work': '작품으로 돌아가기',
  'Back to your works': '내 작품 목록으로 돌아가기',
  'Back to {work}': '“{work}” 작품으로 돌아가기',
  'The photos you picked aren’t in this work anymore. Reload and pick again.': '고른 사진이 이 작품에 더 이상 없어요. 새로고침한 뒤 다시 골라 주세요.',
  // 목록 (탭 · 보조 링크 · 작품 필터 · 카드)
  'Edit jobs': '편집 작업',
  'Results': '결과물',
  'Brands': '브랜드',
  'Work: {name}': '작품: {name}',
  'Clear work filter': '작품 필터 해제',
  'Standalone': '독립 작업',
  'Continue|edit job': '이어서 하기',
  'Continue editing {title}': '“{title}” 이어서 편집하기',
};
