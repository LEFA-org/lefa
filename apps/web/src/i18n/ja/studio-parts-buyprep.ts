// Parts タブ「BrickLinkで購入の準備」(PRD v1 S4 · 作業06): 自分の購入リスト · 作品全体 · 入手しにくいパーツを先に — ファイルの選択とダウンロード前の照合
import type { Catalog } from '..';

export const studioPartsBuyprep: Catalog = {
  'Prepare to buy on BrickLink': 'BrickLinkで購入の準備',
  'Choosing shops and checking shipping happen on BrickLink.': 'ショップの選択と送料の確認はBrickLinkで行います。',
  'What to put in the file': 'ファイルに入れる内容',
  'My purchase list': '自分の購入リスト',
  'What you still need after your own parts, with the new or used choices from Studio.': '手持ちのパーツを引いた残りの数量です。Studioで決めた新品と中古も含まれます。',
  'Whole work': '作品全体',
  'Every part of the work. Your own parts are not subtracted.': '作品に使われているすべてのパーツです。手持ちのパーツは引きません。',
  'Hard-to-find parts first': '入手しにくいパーツを先に',
  'Your purchase list in two files: the hard-to-find parts, and the rest.': '自分の購入リストを、入手しにくいパーツと残りの2つのファイルに分けます。',
  'Export checked lines only': '確認した項目だけ書き出す',
  '{n} lines aren’t confirmed yet. Fix them in the table, or leave them out of this file.': 'まだ確認していない行が{n}行あります。表で解決するか、このファイルから外せます。',
  'Counting…': '集計中です',
  '{n} lines ({pieces}) are left out of this file and listed at its end.': '{n}行（{pieces}）はこのファイルから外れ、ファイルの末尾に記載されます。',
  'Get the hard-to-find parts (XML)': '入手しにくいパーツを入手（XML）',
  'Get the rest (XML)': '残りを入手（XML）',
  'Together the two files make your purchase list. Importing them with the whole-work file doubles the quantities.': '2つのファイルを合わせると自分の購入リストになります。作品全体のファイルと一緒に取り込むと数量が重複します。',
  '{amount} confirmed so far': '確認済みの金額 {amount}',
  '{n} of the pieces to buy are not priced yet. The total above leaves them out.': '購入するパーツのうち{n}個は、まだ価格を確認できていません。上の金額には含まれていません。',
  '{n} lines have no price yet. The total above leaves them out.': 'まだ価格のない行が{n}行あります。上の金額には含まれていません。',
};
