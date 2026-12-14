// Media Lab v2 · Quick Create 빈 곳 (ja) — components/media/quick/{Storyboard,SizeInput,ChangeTemplate} · editor/TextPanel 크기 안내
import type { Catalog } from '..';

export const mediaW1c: Catalog = {
  // 목적 Blank (ChangeTemplate)
  'Start again from one plain scene?': 'シンプルなシーン1つからやり直しますか？',
  'Starting blank keeps your content, and replaces the scenes with one plain scene.': '内容はそのままで、シーンだけをシンプルなシーン1つに置き換えます。',
  'Start blank': '空のシーンで始める',
  'Started again from one plain scene': 'シンプルなシーン1つからやり直しました',
  // 크기 (SizeInput)
  Width: '幅', Height: '高さ', Unit: '単位',
  'Size of the model': 'モデルのサイズ',
  'Typed in: {size}': '入力したサイズ: {size}',
  'Measured from the 3D model: {size}. Type it in to change it.': '3Dモデルから測ったサイズ: {size}。変えるときは入力してください。',
  'Not in your file. Type it in to show it.': 'ファイルにサイズがありません。入力すると動画に表示されます。',
  'Use the size from the 3D model': '3Dモデルから測ったサイズを使う',
  'Typed in for this project. Clear the boxes to use the size from the 3D model.': 'このプロジェクトで入力したサイズです。欄を空にすると3Dモデルから測ったサイズを使います。',
  'Measured from the 3D model. Type it in below to change it.': '3Dモデルから測ったサイズです。変えるときは下に入力してください。',
  'Type the size in below to show it. Until then the text stays hidden.': '下にサイズを入力すると表示されます。それまでこのテキストは表示されません。',
  // 스토리보드 (Storyboard)
  'Slow zoom in': 'ゆっくりズームイン', 'Slow zoom out': 'ゆっくりズームアウト', Still: '静止',
  'Add a scene after this one': 'このシーンの後に追加',
  'Settings for {name}': '{name}の設定',
  'Scene length': 'シーンの長さ', Shorter: '短く', Longer: '長く', Seconds: '秒', seconds: '秒',
  'From {min} to {max} seconds. The whole video gets longer or shorter with it.': '{min}〜{max}秒です。動画全体の長さも一緒に変わります。',
  'Your own keyframes': '自分で作ったキーフレーム',
  'Picking a preset replaces the camera keyframes from the Advanced editor.': 'プリセットを選ぶと、微調整で作ったカメラのキーフレームが置き換わります。',
};
