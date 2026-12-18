// Media Lab v2 · 保存したキット (旧ブランドプリセット, W3A · ML-105) (ja) — components/media/{BrandPresets,BrandApply}, routes/studio-media-brands, 新規プロジェクト "Use a saved kit", エディター · Quick "Use this kit"
import type { Catalog } from '..';

export const mediaW3a: Catalog = {
  // My Media › Saved kits
  'Saved kits': '保存したキット', 'Saved kit': '保存したキット', 'Your saved kits': 'あなたのキット',
  'A saved kit keeps your logo and colours the same across videos and images. You can make a video without one.': 'ロゴと色をキットに保存すると、動画や画像の見た目をそろえられます。キットがなくても動画は作れます。',
  'Optional: save your logo, colours and closing line once, then reuse them in every video.': '必須ではありません。ロゴ、色、締めの一言を一度保存すれば、どの動画にも使えます。',
  'Save a new kit': '新しいキットを保存', 'Edit saved kit': 'キットを編集', 'Save kit': 'キットを保存',
  'Kit saved': 'キットを保存しました', 'Kit updated': 'キットを更新しました',
  'No saved kits yet': '保存したキットはまだありません',
  'A saved kit keeps your logo, colours, text style and closing line. Use it in the editor or when you start a project. It’s optional.': 'キットには、ロゴ、色、文字のスタイル、締めの一言が入ります。エディターやプロジェクト作成時に使えます。なくても大丈夫です。',
  'You can keep up to {n} saved kits. Delete one to add another.': 'キットは{n}件まで保存できます。追加するには1件削除してください。',
  'Delete {name}?': '「{name}」を削除しますか？', 'Deleted {name}': '「{name}」を削除しました',
  'Projects that already use it keep their look and logo.': 'このキットを使ったプロジェクトの見た目とロゴはそのまま残ります。',
  '{weight} titles': '{weight}のタイトル', 'unit:colour': '{n}色',
  // 作成 · 編集
  Colours: '色', Titles: 'タイトル', 'Closing line': '締めの一言', 'Other text': 'その他のテキスト', 'Text style': '文字のスタイル', 'Line up': '揃え',
  'Add a colour': '色を追加', 'Remove colour {n}': '色{n}を削除', 'Current logo': '現在のロゴ', 'Remove the logo': 'ロゴを外す',
  'A PNG with a see-through background works best. Up to {mb} MB.': '背景が透明なPNGがおすすめです。{mb}MBまで。',
  'Only fonts that look the same in the preview and the exported file.': 'プレビューと書き出したファイルで同じに見えるフォントだけです。',
  'Handle or credit line': 'アカウント名またはクレジット表記', 'Shown small at the end, like @yourname.': '最後に小さく表示されます(例: @yourname)。',
  'The last scene of a video that uses this kit.': 'このキットを使った動画の最後のシーンです。',
  'Your work name': '作品名', 'your name': 'あなたの名前',
  // サーバーからのメッセージ
  'That saved kit wasn’t found.': 'そのキットが見つかりません。',
  'Give the kit a name (up to 40 characters).': 'キットの名前を入力してください(40文字まで)。',
  'Choose one to three colours.': '色を1〜3つ選んでください。', 'Choose a font from the list.': '一覧からフォントを選んでください。',
  'Choose a weight from the list.': '一覧から太さを選んでください。', 'Choose how text lines up.': '文字の揃えを選んでください。',
  'Keep the handle or credit line to 60 characters.': 'アカウント名やクレジット表記は60文字までです。',
  'Keep the closing line to 80 characters.': '締めの一言は80文字までです。',
  // 新規プロジェクト "Use a saved kit"
  'Use a saved kit': '保存したキットを使う', 'Save a kit': 'キットを保存', 'Optional. Your logo, colours and closing line, saved to reuse.': '必須ではありません。ロゴ、色、締めの一言を保存しておけます。',
  'Uses its colours, text style, logo and closing line. You can change them in the editor.': 'このキットの色、文字のスタイル、ロゴ、締めの一言を使います。エディターで変更できます。',
  // エディター · Quick "Use this kit"
  'Use this kit': 'このキットを使う', 'Applied {name}': '「{name}」を適用しました', 'Apply {name}?': '「{name}」を適用しますか？',
  'Sets the colours, text style, logo and closing line. You can undo it.': '色、文字のスタイル、ロゴ、締めの一言をまとめて設定します。元に戻せます。',
  'Uses {name}. Text you changed stays unless you choose otherwise.': '「{name}」を使っています。自分で変更したテキストは、別の方法を選ばない限りそのまま残ります。',
  'You changed 1 thing that this kit also sets.': 'このキットが設定する項目のうち、1か所を変更しています。',
  'You changed {n} things that this kit also sets.': 'このキットが設定する項目のうち、{n}か所を変更しています。',
  'Only unchanged text': '変更していないテキストだけ', 'Apply to all text': 'すべてのテキストに適用',
  '“Only unchanged text” keeps your own colours, text and logo. “Apply to all text” uses the kit everywhere.': '「変更していないテキストだけ」は自分で選んだ色、テキスト、ロゴを残します。「すべてのテキストに適用」はすべてにキットを適用します。',
  'The kit couldn’t be applied. Undo your last change and try again.': 'キットを適用できませんでした。直前の編集を元に戻して、もう一度お試しください。',
};
