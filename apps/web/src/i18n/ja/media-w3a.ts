// Media Lab v2 · ブランドプリセット (W3A · ML-105) (ja) — components/media/{BrandPresets,BrandApply}, routes/studio-media-brands, 新規プロジェクト "Use brand", エディター · Quick "Apply brand"
import type { Catalog } from '..';

export const mediaW3a: Catalog = {
  // My Media › Brand
  Brand: 'ブランド', 'Brand presets': 'ブランドプリセット', 'Brand preset': 'ブランドプリセット', 'Your brand presets': 'あなたのブランドプリセット',
  'Brand presets keep your look the same across videos and images.': 'ブランドプリセットで、動画や画像の見た目をそろえられます。',
  'Save your logo, colours and closing line once, then use them in every video.': 'ロゴ、色、締めの一言を一度保存すれば、どの動画にも使えます。',
  'New brand preset': '新しいブランドプリセット', 'Edit brand preset': 'ブランドプリセットを編集', 'Save brand preset': 'ブランドプリセットを保存',
  'Brand preset made': 'ブランドプリセットを作成しました', 'Brand preset saved': 'ブランドプリセットを保存しました',
  'No brand presets yet': 'ブランドプリセットはまだありません',
  'A brand preset keeps your logo, colours, text style and closing line. Apply it in the editor or when you start a project.': 'ブランドプリセットには、ロゴ、色、文字のスタイル、締めの一言が入ります。エディターやプロジェクト作成時に適用できます。',
  'You can keep up to {n} brand presets. Delete one to add another.': 'ブランドプリセットは{n}件まで保存できます。追加するには1件削除してください。',
  'Delete {name}?': '「{name}」を削除しますか?', 'Deleted {name}': '「{name}」を削除しました',
  'Projects that already use it keep their look and logo.': 'このプリセットを使ったプロジェクトの見た目とロゴはそのまま残ります。',
  '{weight} titles': 'タイトル {weight}', 'unit:colour': '{n}色',
  // 作成 · 編集
  Colours: '色', Titles: 'タイトル', 'Closing line': '締めの一言', 'Other text': 'その他の文字', 'Text style': '文字のスタイル', 'Line up': '揃え',
  'Add a colour': '色を追加', 'Remove colour {n}': '色{n}を削除', 'Current logo': '現在のロゴ', 'Remove the logo': 'ロゴを外す',
  'A PNG with a see-through background works best. Up to {mb} MB.': '背景が透明なPNGがおすすめです。{mb}MBまで。',
  'Only fonts that look the same in the preview and the exported file.': 'プレビューと書き出したファイルで同じに見えるフォントだけです。',
  'Handle or credit line': 'アカウント名またはクレジット', 'Shown small at the end, like @yourname.': '最後に小さく表示されます(例: @yourname)。',
  'Shown at the end of the video, like where to get the instructions.': '動画の最後に表示されます(例: 説明書の入手先)。',
  'The last scene of a video with this brand.': 'このブランドを使った動画の最後のシーンです。',
  'Your work name': '作品名', 'your name': 'あなたの名前',
  // サーバーからのメッセージ
  'That brand preset wasn’t found.': 'そのブランドプリセットが見つかりません。',
  'Give the brand preset a name (up to 40 characters).': 'ブランドプリセットの名前を入力してください(40文字まで)。',
  'Choose one to three colours.': '色を1〜3つ選んでください。', 'Choose a font from the list.': '一覧からフォントを選んでください。',
  'Choose a weight from the list.': '一覧から太さを選んでください。', 'Choose how text lines up.': '文字の揃えを選んでください。',
  'Keep the handle or credit line to 60 characters.': 'アカウント名やクレジットは60文字までです。',
  'Keep the closing line to 80 characters.': '締めの一言は80文字までです。',
  // 新規プロジェクト "Use brand"
  'Use brand': 'ブランドを使う', 'Make a brand preset': 'ブランドプリセットを作る', 'Saved looks you can reuse across videos.': '動画をまたいで使える、保存した見た目です。',
  'Uses its colours, text style, logo and closing line. You can change them in the editor.': 'このプリセットの色、文字のスタイル、ロゴ、締めの一言を使います。エディターで変更できます。',
  'Uses its colours, text style and closing line. Your logo above is used instead of the brand logo.': 'このプリセットの色、文字のスタイル、締めの一言を使います。ロゴはブランドのロゴではなく、上で選んだロゴを使います。',
  // エディター · Quick "Apply brand"
  'Apply brand': 'ブランドを適用', 'Applied {name}': '「{name}」を適用しました', 'Apply {name}?': '「{name}」を適用しますか?',
  'Sets the colours, text style, logo and closing line. You can undo it.': '色、文字のスタイル、ロゴ、締めの一言をまとめて設定します。元に戻せます。',
  'Uses {name}. Text you changed stays unless you choose otherwise.': '「{name}」を使用中。自分で変えた文字は、選ばない限りそのままです。',
  'You changed 1 thing that this brand also sets.': 'このブランドが設定する項目のうち、1か所を変更しています。',
  'You changed {n} things that this brand also sets.': 'このブランドが設定する項目のうち、{n}か所を変更しています。',
  'Only unchanged text': '変更していない文字だけ', 'Apply to all text': 'すべての文字に適用',
  '“Only unchanged text” keeps your own colours, text and logo. “Apply to all text” uses the brand everywhere.': '「変更していない文字だけ」は自分で選んだ色、文字、ロゴを残します。「すべての文字に適用」はすべてにブランドを使います。',
  'The brand couldn’t be applied. Undo your last change and try again.': 'ブランドを適用できませんでした。直前の編集を元に戻して、もう一度お試しください。',
};
