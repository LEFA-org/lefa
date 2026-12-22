// Parts 탭 가격 상태 두 가지(새것 · 새것과 중고 포함)와 시세 새로고침 (2026-12-22)
// 새로고침은 "내 구매 비용 보기" 아래에 있고, 작품마다 한 시간에 한 번만 눌려요 (서버가 세요 — 간격은 estimate-lookup-config의 ESTIMATE_REFRESH, TBD)
import type { Catalog } from '..';

export const studioPartsRefresh: Catalog = {
  'New and used': '새것과 중고 포함',
  'Refresh prices': '시세 새로고침',
  'Refresh prices from BrickLink': 'BrickLink에서 시세 새로고침',
  'You can refresh again in {n} min': '{n}분 뒤에 다시 할 수 있어요',
  'You can refresh the prices once every {n} min.': '시세 새로고침은 {n}분에 한 번 할 수 있어요.',
  'Gets the latest prices again. You can do this once every {n} min.': '최신 시세를 다시 받아 와요. {n}분에 한 번 할 수 있어요.',
  'You refreshed the prices a moment ago.': '방금 시세를 새로고침했어요.',
};
