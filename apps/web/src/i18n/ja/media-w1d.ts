// Media Lab v2 · プロジェクトの状態 · 入口 · エラー画面 (ja) — ko/media-w1d.ts と同じキー
import type { Catalog } from '..';

export const mediaW1d: Catalog = {
  // 状態バッジ · 絞り込み (MLS01 · MLS04 · MLE01)
  'Preparing files': 'ファイルを準備中', Exported: '書き出し済み', Restore: '復元',
  'All your projects are archived.': 'すべてのプロジェクトがアーカイブ済みです。', 'See archived projects': 'アーカイブしたプロジェクトを見る',
  'Project archived': 'プロジェクトをアーカイブしました', 'Project restored': 'プロジェクトを復元しました',
  'This project is archived': 'このプロジェクトはアーカイブ済みです',
  'It’s hidden from your Media list. You can still open, edit and export it.': 'メディアの一覧には表示されませんが、これまでどおり開いて編集したり書き出したりできます。',
  // Needs attention (MLST)
  'The 3D model couldn’t be read': '3Dモデルを読み込めませんでした',
  'Photos and text still work. Check the files to see why, or replace the model in the work.': '写真とテキストはそのまま使えます。「ファイルを確認」で原因を確かめるか、作品のモデルを差し替えてください。',
  'The 3D model is no longer available': '3Dモデルが使えなくなりました',
  'The model version this project used was removed. Photos and text still work.': 'このプロジェクトが使っていたモデルのバージョンが削除されました。写真とテキストはそのまま使えます。',
  'The last export didn’t finish': '前回の書き出しが完了しませんでした',
  'Nothing was saved and it didn’t count toward your limit. See what happened, then try again.': '何も保存されておらず、上限の回数にも含まれていません。詳細を確認してから、もう一度お試しください。',
  'See what happened': '詳細を見る', 'Export it': '書き出す',
  // Linked work is private (MLST)
  'This work isn’t public yet': 'この作品はまだ公開されていません',
  'You can make and download videos from it. A shareable link isn’t created until the work is public, or you add an external link.': '動画は作成してダウンロードできます。作品を公開するか外部リンクを追加するまで、共有リンクは作られません。',
  // No access · オフライン (MLST)
  'You can’t open this project': 'このプロジェクトは開けません',
  'It may have been deleted, or it belongs to another account. Private projects, models, exports and jobs can only be opened by their owner.': '削除されたか、別のアカウントのものかもしれません。非公開のプロジェクト、モデル、書き出したファイル、ジョブは所有者だけが開けます。',
  'Back to my Media': 'メディアに戻る', 'You’re offline': 'インターネットに接続されていません', 'This page didn’t load': 'このページを読み込めませんでした',
  'Your projects are safe. Connect to the internet and try again.': 'プロジェクトのデータは失われていません。インターネットに接続してから、もう一度お試しください。',
  'Your projects are safe. Try again in a moment.': 'プロジェクトのデータは失われていません。少ししてからもう一度お試しください。',
  // Feature not on phones (MLST)
  'Copy a link to open on my computer': 'パソコンで開くリンクをコピー',
  'Couldn’t copy the link. Open Media on your computer instead.': 'リンクをコピーできませんでした。パソコンでメディアを開いてください。',
  // 作品ページ · 作品エディター · 以前のジョブ画面からの入口
  'Make a video': '動画を作る', 'Open project': 'プロジェクトを開く', 'Make a video project from this work': 'この作品で動画プロジェクトを作る',
  'You already have a video project for {title}': '{title}の動画プロジェクトがすでにあります',
  'Open it to keep going, or make a new one below.': '開いて続きを作るか、下から新しく作成できます。',
  '{title} has no 3D model or photos yet': '{title}にはまだ3Dモデルも写真もありません',
  'Add a model or photos to the work first, or start from something else below.': '先に作品にモデルか写真を追加するか、下のほかの方法で始めてください。',
};
