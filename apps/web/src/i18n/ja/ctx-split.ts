// 같은 영어가 화면마다 뜻이 달라 ctx 키로 나눈 것 (ja). 근거: 일본어 검수 문서의 용어(Parts는 エクスポート, Media Lab은 書き出し)와 예전에 덮어써진 값
import type { Catalog } from '..';

export const ctxSplit: Catalog = {
  'Remove|list': '外す', // 목록에서 빼기 (게시물 사진)
  'Remove {name}|list': '{name}を外す', // 목록에서 빼기 (외부 링크 · 모델 파일 …)
  'Title|sort': 'タイトル順', // 정렬 기준
  'Exports|parts': 'エクスポート', // 부품 목록 내보내기 (PartsEditor · 통계). Media Lab의 Exports는 書き出し
  'Result|import': '結果', // 가져오기 기록 표의 열 (Media Lab의 Result는 仕上がり)
  'View|button': '見る', // 버전 표의 버튼 (옆의 '3Dで見る'과 맞춤). 맨 키 View는 도구 모음 이름 表示
  'Linked work|post': '関連作品', // 게시물 페이지의 연결된 작품 카드
};
