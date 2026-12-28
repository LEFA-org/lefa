// 公開・アカウント画面の手直し: ファイル選択・購入リストの自動名・パーツの確認理由
import type { Catalog } from '..';

export const uiFixPublic: Catalog = {
  'Choose a file': 'ファイルを選択',
  'No file chosen': 'ファイルが選ばれていません',
  'My wanted parts': '集めたいパーツ',
  '{title} — missing parts (v{v})': '{title} — 足りないパーツ (v{v})',
  'BrickLink {id} matches more than one LDraw part ({parts})': 'BrickLink {id} に当てはまる LDraw パーツが複数あります（{parts}）',
  'BrickLink {id} matches more than one LDraw part': 'BrickLink {id} に当てはまる LDraw パーツが複数あります',
  'BrickLink {id} isn’t in the LDraw library': 'BrickLink {id} は LDraw ライブラリにありません',
  'BrickLink colour {n} has no LDraw match': 'BrickLink の色 {n} に当てはまる LDraw の色がありません',
  'Rebrickable colour {n} has no LDraw match': 'Rebrickable の色 {n} に当てはまる LDraw の色がありません',
  'colour “{value}” isn’t a colour number': '“{value}” は色番号ではありません',
  'part {id} isn’t in the LDraw library': 'パーツ {id} は LDraw ライブラリにありません',
  'no colour given': '色の指定がありません',
  'BrickLink condition is “any” (not new or used) — saved as new, confirm it': 'BrickLink の状態が “any”（新品・中古の指定なし）なので、新品として保存しました。確認してください',
};
