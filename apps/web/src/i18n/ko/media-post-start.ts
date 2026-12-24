// Media Lab 내보내기 패널 완료 화면의 "Write a post with it" (ko) — 만든 이미지·영상이 붙은 새 게시물로 이어 주는 단추 · 안내 · 거절 문구. 서버(lib/media-outputs startPostFromOutput)가 돌려주는 영어 문장도 여기서 옮긴다.
// 해요체, 변수 뒤 조사 자리표시 없음 ('Write a progress post'는 media-physical-p1에 있다)
import type { Catalog } from '..';

export const mediaPostStart: Catalog = {
  'Write a post with it': '이 결과로 게시물 쓰기',
  'Write a showcase post': '전시 게시물 쓰기',
  'Write a general post': '일반 게시물 쓰기',
  'Opens a new post with this image attached. Nothing is public until you press Publish.': '이 이미지가 붙은 새 게시물이 열려요. 공개 버튼을 누르기 전에는 아무것도 공개되지 않아요.',
  'Opens a new post with this video attached. Nothing is public until you press Publish.': '이 영상이 붙은 새 게시물이 열려요. 공개 버튼을 누르기 전에는 아무것도 공개되지 않아요.',
  'It saves a copy to your account first.': '먼저 계정에 사본을 보관해요.',
  'Couldn’t save it to your account': '계정에 보관하지 못했어요',
  'Couldn’t open the post. Check your connection and try again.': '게시물을 열지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
  // 서버 거절 문구
  'This video is larger than 100 MB.': '이 영상은 100 MB보다 커서 게시물에 쓸 수 없어요.',
  'This was made from a sample model, so it can’t be used in a post.': '샘플 모델로 만든 결과라서 게시물에 쓸 수 없어요.',
  'We can’t tell what this was made from, so it can’t be used in a post.': '무엇으로 만들었는지 알 수 없어서 게시물에 쓸 수 없어요.',
};
