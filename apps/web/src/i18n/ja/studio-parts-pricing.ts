// Parts タブ見積もりの「確認した範囲」表示 (PRD P0): 価格バーの確認数 · 未確認の理由 · 数量基準の部品価格 · 平均価格ベースの概算 · 再調査の案内
import type { Catalog } from '..';

export const studioPartsPricing: Catalog = {
  'Parts price by quantity': '数量基準の部品価格',
  'Fills the quantity you need from the cheapest listings found, lowest unit price first. Shipping and each shop’s order conditions aren’t included.': '調べた出品のうち単価が低いものから必要な数を埋めた金額です。送料とショップごとの注文条件は含まれません。',
  'The average price of all the listings right now, weighted by quantity. Shown as an estimate based on the average.': '現在の出品全体の数量加重平均価格です。平均価格ベースの概算として表示します。',
  'Estimate based on the average price': '平均価格ベースの概算',
  'Shipping isn’t included.': '送料は含まれません。',
  'Prices confirmed: {n}/{m} pieces': '価格確認 {n}/{m}個',
  '{n} pieces not confirmed': '{n}個は未確認',
  'Confirmed so far: {amount}': '確認できた分の金額: {amount}',
  'Short on stock: {n} pieces': '在庫不足 {n}個',
  'Unit prices not confirmed: {n} pieces': '単価未確認 {n}個',
  'Not looked up yet: {n} pieces': '未調査 {n}個',
  'Needs a part number or colour: {n} pieces': '番号か色の確認が必要 {n}個',
  'Lowest listed price, for reference only: {amount}': '参考の最安単価 {amount}',
  'Partly confirmed': '一部のみ確認',
  'Pieces without a confirmed price': '価格を確認できなかったもの',
  'They’re left out of the sum, not counted as 0.': '合計から除き、0として数えていません。',
  'No used listing was found for this line. The new price is shown next to it for comparison.': 'この行の中古出品は見つかりませんでした。比べられるよう、隣に新品の価格を表示しています。',
  'All listings together have {have}, but you need {need}. The missing pieces aren’t in the price.': '出品をすべて合わせても{have}個しかなく、{need}個が必要です。足りない分は金額に含めていません。',
  'Some unit prices couldn’t be checked yet. Try again after {time}.': '一部の単価をまだ確認できていません。{time}以降にもう一度お試しください。',
  'This time {n}/{m} kinds were confirmed.': '今回は{n}/{m}種を確認しました。',
  'You can look up the remaining {n} again.': '残りの{n}種はもう一度調べられます。',
  '{n} kinds can’t be filled by looking them up again.': '{n}種は再度調べても埋まりません。',
  'Try again after {time}.': '{time}以降にもう一度お試しください。',
};
