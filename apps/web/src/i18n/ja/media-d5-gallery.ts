// Media LabエディターD5ギャラリー (ja):テンプレートカードの一行・変換中の案内・メモ・「再適用」— components/media/editor-shell/gallery
import type { Catalog } from '..';

export const mediaD5Gallery: Catalog = {
  // 見出し (ED01 · ED04)
  'Shown with your model. Pick one to start.': 'あなたのモデルで描いたプレビューです。選んで始めましょう。',
  'Template · {name}': 'テンプレート · {name}',
  'Your model is still converting. You can pick a template now.': 'モデルを準備中ですが、テンプレートは先に選べます。',
  'Render comes when your model is ready.': 'モデルの準備ができたら描画します。',
  // テンプレートカードの新しい一行 (旧 taglineとは別物)
  'A slow orbit, then one clean reveal.': 'ゆっくり回り込み、最後に全体をすっきり見せます。',
  'Bricks land in order, then it turns.': 'ブロックが順番に組み上がり、そのあと回転します。',
  'Your cover, the facts, and where to get it.': '表紙、情報、手に入る場所を見せます。',
  'Parts spread apart, then one group stands out.': 'パーツが広がり、ひとまとまりが際立ちます。',
  'The model up front, two details, then the back.': '正面、細部2か所、そして背面を見せます。',
  'Three close-ups, then the whole model.': 'クローズアップ3つのあと、全体を見せます。',
  'A walk around the model, from front to far side.': '正面から反対側まで、モデルのまわりを歩くように見せます。',
  'Builds the way you actually built it.': '実際の組み立て順のまま見せます。',
  // シーン数 (カード「20 s · 3 scenes」)
  '1 scene': '1シーン',
  '{n} scenes': '{n}シーン',
  // 変換後の再適用 (決定9) — 問いの文は media-d5-engine
  'Apply template again': 'もう一度適用',
  'Export|media': '書き出し',
  // すぐに適用するトースト (決定1)
  'Template changed to {name}': 'テンプレートを{name}に変えました',
  // 現在のテンプレートのメモ行 (選択したカードの下)
  'Made from your photos: each photo gets its own scene.': 'アップロードした写真で作りました。写真1枚につき1シーンです。',
  'Nothing is in the video yet. Add a 3D model or photos.': 'まだ何もありません。3Dモデルか写真を入れてください。',
  // 「Your file has no build steps, so this part shows …」は media-ending
  'Your file has no submodels or build steps to pick details from, so the detail cuts are skipped.':
    'サブモデルも組み立て手順もないため、細部カットは省略しました。',
  // 写真だけのプロジェクトのシーン名 (engine templates · director — 13以降はキーがなく英語で出ます)
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Photo ${i + 1}`, `写真${i + 1}`])),
};
