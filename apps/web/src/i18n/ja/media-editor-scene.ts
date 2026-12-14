// Media Lab v2 エディター · Scene パネル · 左のレール · 名前の変更 · 書き出しメニュー (ja) — components/media/editor/{ScenePanel,Rail,ProjectBar}
import type { Catalog } from '..';

export const mediaEditorScene: Catalog = {
  // Scene パネル
  'Scene name': 'シーン名', Timing: 'タイミング', 'Starts at': '開始', Shows: '表示するもの', 'A file that’s no longer here': '見つからないファイル', 'Nothing yet': 'まだありません',
  '{name} v{n}': '{name} v{n}', 'A read-only copy of v{n}. Your work isn’t changed.': 'v{n}の読み取り専用のコピーです。作品は変わりません。',
  'A read-only copy. Your work isn’t changed.': '読み取り専用のコピーです。作品は変わりません。',
  'This project has no 3D model or photos ready yet.': 'このプロジェクトには、使える3Dモデルや写真がまだありません。',
  'Template look': 'テンプレートの見た目', 'Your own': '自分で調整した見た目',
  'Uses the template’s background, camera move and transition for this scene only. Text, music and other scenes stay.': 'このシーンだけにテンプレートの背景、カメラの動き、トランジションを使います。テキスト、音楽、ほかのシーンはそのままです。',
  Duration: '長さ', 'Show the safe zone in this scene': 'このシーンでセーフゾーンを表示',
  'Only changes the preview. It isn’t in the video.': 'プレビューだけの表示です。動画には入りません。',
  'Turn on Safe zone above the preview first.': '先にプレビューの上のセーフゾーンをオンにしてください。',
  // レール
  'Your text, music and photos stay when you change the template. You’ll be asked first.': 'テンプレートを変えても、テキスト、音楽、写真はそのままです。変える前に確認します。',
  'Your text, music and photos stay when you change the template. You can undo it.': 'テンプレートを変えても、テキスト、音楽、写真はそのままです。あとで元に戻せます。',
  'Adding puts it in {scene}.': '追加すると{scene}に入ります。', '3D model · read-only copy': '3Dモデル · 読み取り専用のコピー', 'In this scene': 'このシーンで使用中',
  'Add {name} to {scene}': '{name}を{scene}に追加', 'Add to scene': 'シーンに追加',
  'How each scene comes in.': 'シーンごとのトランジションを選びます。', '{n}. {name}': '{n}. {name}', 'Add a second scene to choose how it comes in.': 'シーンをもう1つ追加すると、トランジションを選べます。',
  // 上のバー
  'Export options': '書き出し方法', 'More ways to export': 'ほかの方法で書き出す', 'Export video': '動画を書き出す', 'Export this frame': 'このフレームを画像で書き出す',
  'Save your changes first, then rename.': '先に変更を保存してから、名前を変えてください。',
  // 概要
  'Open editor': 'エディターを開く',
};
