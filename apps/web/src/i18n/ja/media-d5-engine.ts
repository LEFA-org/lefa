// Media Lab エディター D5 エンジン (ja): テンプレート切り替えの要約 · 長いタイトルのチェック · テンプレートが選べない理由 · 変換後の再適用
import type { Catalog } from '..';

export const mediaD5Engine: Catalog = {
  'Kept: {list}.': 'そのまま: {list}。',
  'Changed: {list}.': '変わったもの: {list}。',
  'your text': '入力したテキスト',
  photos: '写真',
  videos: '動画',
  'photos and videos': '写真と動画',
  logo: 'ロゴ',
  scenes: 'シーン',
  'text layout': 'テキストの配置',
  'Your title is long and will be cut': 'タイトルが長いため途中で切れます',
  'It needs {need} lines and the title has room for {have}, so the end is replaced with “…”. Use a shorter work name to show all of it.':
    '{need}行必要ですが、タイトル枠は{have}行のため末尾が「…」になります。すべて表示するには作品名を短くしてください。',
  'Needs a 3D model': '3Dモデルが必要です',
  'The model is still converting': 'モデルはまだ準備中です',
  'This file has {n} step.': 'このファイルの組み立て手順は{n}個です。',
  'This file has {n} steps.': 'このファイルの組み立て手順は{n}個です。',
  'The model is ready. Apply the template again?': 'モデルの準備ができました。テンプレートをもう一度適用しますか？',
};
