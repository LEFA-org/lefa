// editor 묶음 (ko) — S1 남은 것: Links 탭 줄 편집(WE04), 저장하지 못했을 때(WE06), 휴대폰 저장 막대(WEM02 · 03), 갤러리 동영상(IMP-02)
import type { Catalog } from '..';

export const editor: Catalog = {
  // Links 탭 (WE04 · WEM02)
  'Move {name}': '{name} 옮기기', 'Rebrickable, my store…': 'Rebrickable, 내 스토어…', 'Save links': '링크 저장',
  'unit:link needs fixing': '고칠 링크 {n}개', 'A work can have up to 8 sales and download links.': '작품 하나에 판매 · 다운로드 링크를 8개까지 걸 수 있어요.',
  // 저장하지 못했을 때 (WE06)
  'Couldn’t save your changes': '변경 사항을 저장하지 못했어요', 'Couldn’t save your changes.': '변경 사항을 저장하지 못했어요.',
  'Check your connection and try again. Your edits are still here.': '연결을 확인하고 다시 시도하세요. 고친 내용은 그대로 남아 있어요.',
  'Couldn’t save your links': '링크를 저장하지 못했어요', 'Couldn’t save your links.': '링크를 저장하지 못했어요.',
  '“{name}”: {reason} Fix it and save again. Your other links are unchanged.': '“{name}”: {reason} 고친 뒤 다시 저장하세요. 다른 링크는 바뀌지 않았어요.',
  'Your links are unchanged.': '링크는 바뀌지 않았어요.', 'Fix the link': '링크 고치기', 'Couldn’t save': '저장하지 못했어요', 'Saving…': '저장하는 중…',
  // 갤러리 동영상 (IMP-02)
  'A video can’t be the cover. Choose a photo.': '동영상은 표지가 될 수 없어요. 사진을 고르세요.',
  '{name}: videos can be MP4, MOV or WebM, up to {mb} MB.': '{name}: 동영상은 MP4, MOV, WebM으로 {mb}MB까지예요.',
  'Couldn’t upload. Check your connection and try again.': '올리지 못했어요. 연결을 확인하고 다시 시도하세요.',
  'Remove video': '동영상 삭제', 'Video removed': '동영상을 삭제했어요', 'Video added': '동영상을 추가했어요',
  'Move video {n} earlier': '{n}번째 동영상을 앞으로', 'Move video {n} later': '{n}번째 동영상을 뒤로', 'Add photos or videos': '사진이나 동영상 추가',
  'Photos: JPEG, PNG, WebP up to 20 MB. Videos: MP4, MOV or WebM up to {mb} MB. Drop files on Add. Drag them or use the arrows to change the order.':
    '사진: JPEG, PNG, WebP 20MB까지. 동영상: MP4, MOV, WebM {mb}MB까지. 파일을 추가 칸에 끌어다 놓으세요. 순서는 끌거나 화살표로 바꿀 수 있어요.',
};
