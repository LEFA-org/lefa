// Parts タブ 価格の状態2種類(新品 · 新品と中古を含む)と相場の更新 (2026-12-22)
// 更新は「購入費用を見る」の下にあり、作品ごとに1時間に1回だけ押せます (サーバーが数えます — 間隔は estimate-lookup-config の ESTIMATE_REFRESH, TBD)
import type { Catalog } from '..';

export const studioPartsRefresh: Catalog = {
  'New and used': '新品と中古を含む',
  'Refresh prices': '相場を更新',
  'Refresh prices from BrickLink': 'BrickLinkから相場を更新',
  'You can refresh again in {n} min': 'あと{n}分でもう一度更新できます',
  'You can refresh the prices once every {n} min.': '相場の更新は{n}分に1回できます。',
  'Gets the latest prices again. You can do this once every {n} min.': '最新の相場をもう一度取得します。{n}分に1回できます。',
  'You refreshed the prices a moment ago.': 'さきほど相場を更新したばかりです。',
};
