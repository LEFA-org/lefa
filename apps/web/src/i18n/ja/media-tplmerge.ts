// Media Lab テンプレート統合 A (ja) — シネマティックショーケース(旧 Cinematic Reveal + Satisfying Build) · "Build the model first" · 旧プロジェクトの案内 (設計 D11 TPL01 · TPL02 · TPL06)
import type { Catalog } from '..';

export const mediaTplMerge: Catalog = {
  // テンプレート (media-scene/templates — 一覧 · 公開ページ)
  'Cinematic Showcase': 'シネマティックショーケース',
  'Open, build, reveal.': 'ゆっくり回って始まり、組み立ててからお披露目します。',
  'Opens on a slow turn with the work name, builds the model, then turns to its other side with your name and the part count. Turn the build off for quick cuts of the finished model instead.':
    '作品名とともにゆっくり回って始まり、モデルを組み立ててから反対側へ回り、あなたの名前とパーツ数を見せます。組み立てをオフにすると、完成したモデルの短いカットになります。',
  'Opening': 'オープニング',
  'a slow turn with the work name': '作品名とともにゆっくり回る',
  'the model builds up, or quick cuts of it': 'モデルが組み上がる、または完成したモデルの短いカット',
  'a last turn with the title, your name and the part count': 'タイトル、あなたの名前、パーツ数とともに最後に回る',
  'Without steps, this part shows quick cuts of the finished model. Turn on “Build the model first” for a build that shows the look, not the real order.':
    '組み立て手順がないと、この部分は完成したモデルの短いカットになります。「まずモデルを組み立てる」をオンにすると、実際の順番ではなく見た目だけの組み立てになります。',
  // Build グループ (Make it yours の一番上 · スマホのテンプレートシート)
  'Build the model first': 'まずモデルを組み立てる',
  'Reading your model…': 'モデルを読み込んでいます…',
  'Skips the build. Shows quick cuts of the finished model instead.': '組み立てを省き、完成したモデルの短いカットを見せます。',
  'Your file has build steps, so bricks arrive in the real order.': 'ファイルに組み立て手順があるので、実際の順番でブロックが組み上がります。',
  'Your file has no build steps, so this shows the look, not the real order.': 'ファイルに組み立て手順がないので、実際の順番ではなく見た目だけを見せます。',
  'The model builds first': '先にモデルを組み立てます',
  'Quick cuts instead of the build': '組み立ての代わりに短いカットを見せます',
  'Directions are used when the build is on.': '方向は組み立てがオンのときに使われます。',
  'Build first': '先に組み立て',
  'Quick cuts': '短いカット',
  'Video length': '動画の長さ',
  // 旧プロジェクトの案内 (一度だけ)
  'This project used {name}': 'このプロジェクトは{name}で作られました',
  'That template is now part of {name}, so it opens there. Your scenes, words and camera are exactly as you left them.':
    'そのテンプレートは{name}にまとまったので、こちらで開きます。シーン、文字、カメラはそのままです。',
  'That template was removed. It opens in {name}. Your scenes, words and highlights are exactly as you left them.':
    'そのテンプレートはなくなりました。代わりに{name}で開きます。シーン、文字、ハイライトはそのままです。',
};
