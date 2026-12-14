// Media Lab · サブモデルごとの組み立て方向 (ja) — components/media/quick/SubmodelDirections · editor-shell/build-section · editor/ModelDirections
// よくある語(自動 · デフォルト · 方向)は他の画面と衝突しないよう 'build' コンテキストのキー(t.ctx)で使う
import type { Catalog } from '..';

export const mediaSubdir: Catalog = {
  // 行の見出し · 方向名
  'Auto|build': '自動', 'Default|build': 'デフォルト', 'Reset all|build': 'すべて戻す',
  'Above|build': '上', 'Below|build': '下', 'Left|build': '左', 'Right|build': '右', 'Front|build': '手前', 'Back|build': '奥', 'Outward|build': '外側',
  'from the centre': '中心から',
  'Auto · {name}': '自動 · {name}',
  '{n} set by you': '自分で設定({n}件)',
  'Each submodel flies in from…': 'サブモデルが飛んでくる方向',
  'Customize per submodel': 'サブモデルごとに設定',
  '{n} of {total} set': '{total}件中{n}件を設定',
  'Submodel {n}': 'サブモデル{n}',
  'Set by you|build': '自分で設定',
  'Find a submodel': 'サブモデルを探す',
  'No submodel has that name.': 'その名前のサブモデルはありません。',
  'Showing {n} of {total}. Scroll or search to find the rest.': '{total}件中{n}件を表示しています。残りはスクロールか検索で探せます。',
  '{name}: {direction}': '{name}: {direction}',
  '{name} flies in from…': '{name}が飛んでくる方向',
  'Pick where the part starts before it snaps into place.': 'パーツが所定の位置にはまる前に、どこから出発するかを選びます。',
  // 状態
  'Couldn’t read the submodels from your 3D model.': '3Dモデルからサブモデルを読み込めませんでした。',
  'Reading submodels from your file…': 'ファイルからサブモデルを読み込んでいます…',
  'This model is one piece, so every brick flies in the same way. Nothing to customize.': 'このモデルは一体なので、すべてのブロックが同じように飛んできます。設定できる項目はありません。',
  'Order follows the file’s build steps. Direction only changes where each submodel comes from.': '順番はファイルの組み立て手順に従います。方向は、各サブモデルがどこから飛んでくるかだけを変えます。',
  'Turn on the visual build above to choose where each submodel flies in from.': '上の「組み立てる様子を見せる」をオンにすると、サブモデルごとに飛んでくる方向を選べます。',
  'Submodels you set keep their own direction.': '自分で設定したサブモデルは、上の方向を変えてもそのまま残ります。',
  'Some directions are for submodels this model does not have. Reset all clears them.': 'このモデルにないサブモデルの方向が残っています。「すべて戻す」で消えます。',
  // モデルのバージョン切り替え確認画面
  'Submodel directions you set go back to Default': '自分で設定したサブモデルの方向がデフォルトに戻ります',
  'Those submodels are not in the new version.': '新しいバージョンにないサブモデルです。',
};
