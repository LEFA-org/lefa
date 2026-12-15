// 韓国語の後続 UI 変更 (スタジオ · 運営): 分析の日付行の「1日の基準」ヘルプ · 特典の使用量の値と単位 · 運営 Media のタブ名
// インポートの失敗一覧は行を分けただけ(<ul>)で新しい文言はない
import type { Catalog } from '..';

export const studioUiC: Catalog = {
  'Days start at midnight UTC.': '1日は日本時間の午前9時(UTC 0時)に始まります。',
  '{n} of {total}|meter': '{n}/{total}',
  'videos|meter unit': '動画', 'images|meter unit': '画像', 'links|meter unit': 'リンク',
  'Jobs|export': '書き出しジョブ', 'Jobs|count': '書き出し',
};
