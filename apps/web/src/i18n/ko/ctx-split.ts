// 같은 영어가 화면마다 뜻이 달라 ctx 키로 나눈 것 (ko). 값이 맨 키와 같아도 일본어와 짝을 맞추고, 나중에 따로 고칠 수 있게 나눈다
import type { Catalog } from '..';

export const ctxSplit: Catalog = {
  'Exports|parts': '내보내기', // 부품 목록 내보내기 (PartsEditor · 통계)
  'Result|import': '결과', // 가져오기 기록 표의 열
  'View|button': '보기', // 버전 표의 버튼
  'Linked work|post': '연결된 작품', // 게시물 페이지의 연결된 작품 카드
};
