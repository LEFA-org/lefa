// 공통 (머리 · 아래 탭 · 계정 메뉴 · 자주 쓰는 버튼 · 단위) — 한국어
import type { Catalog } from '..';

export const shell: Catalog = {
  // 머리 · 탭 · 메뉴
  Explore: '둘러보기', Creators: '창작자', Studio: '스튜디오', Library: '보관함', Notifications: '알림', 'Notifications, {n} unread': '알림, 안 읽음 {n}개',
  Search: '검색', Profile: '프로필', 'Lefa home': 'Lefa 홈', Main: '주 메뉴', Tabs: '탭', Account: '계정',
  'Your profile': '내 프로필', Orders: '주문', Ops: '운영', Settings: '설정', 'Log out': '로그아웃', 'Log in': '로그인', 'Sign up': '가입하기',
  Theme: '테마', System: '시스템', Light: '라이트', Dark: '다크', Language: '언어',
  Appearance: '화면', 'System follows your device’s light or dark setting.': '시스템은 기기의 라이트 · 다크 설정을 따라요.',
  'Lefa’s menus and screens. What people write stays as they wrote it.': 'Lefa의 메뉴와 화면 언어예요. 사람들이 쓴 글은 쓴 그대로 보여요.',
  // 자주 쓰는 버튼
  Save: '저장', Cancel: '취소', Delete: '삭제', Edit: '편집', Close: '닫기', Back: '뒤로', Next: '다음', Done: '완료', Continue: '계속', 'Try again': '다시 시도',
  Remove: '삭제', 'Remove|list': '빼기', Add: '추가', Upload: '올리기', Download: '내려받기', Share: '공유', Copy: '복사', Copied: '복사했어요', Open: '열기', More: '더 보기', 'Show more': '더 보기',
  Report: '신고', Block: '차단', Unblock: '차단 해제', Follow: '팔로우', Following: '팔로잉', Like: '좋아요', Publish: '공개', Published: '공개됨', Draft: '초안',
  'Loading…': '불러오는 중…', 'Something went wrong.': '문제가 생겼어요.', 'Page not found': '페이지를 찾을 수 없어요',
  // 단위
  'unit:piece': '{n}개', 'unit:kind': '{n}종', 'unit:part': '부품 {n}개', 'unit:line': '{n}줄', 'unit:lot': '{n}로트', 'unit:item': '{n}개',
  'unit:comment': '댓글 {n}개', 'unit:like': '좋아요 {n}개', 'unit:save': '저장 {n}개', 'unit:follower': '팔로워 {n}명', 'unit:creator': '창작자 {n}명', 'unit:person': '{n}명',
  'unit:work': '작품 {n}개', 'unit:post': '게시물 {n}개', 'unit:photo': '사진 {n}장', 'unit:version': '버전 {n}개', 'unit:collection': '컬렉션 {n}개',
  'unit:day': '{n}일', 'unit:hour': '{n}시간', 'unit:minute': '{n}분', 'unit:step': '{n}단계', 'unit:pin': '핀 {n}개', 'unit:reply': '답글 {n}개', 'unit:view': '조회 {n}회',
  'unit:file': '파일 {n}개', 'unit:result': '결과 {n}개', 'unit:notification': '알림 {n}개', 'unit:group': '묶음 {n}개', 'unit:time': '{n}번',
};
